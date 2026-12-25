import { EventEmitter } from 'node:events';

import {
    appendGenerationEvents,
    setGenerationJobResponseHeaders,
    setGenerationJobResult,
    setGenerationGoogleRetry,
    touchGenerationJob,
} from './generation-job-store.js';

const EVENT_FLUSH_INTERVAL_MS = 80;
const EVENT_FLUSH_BATCH_SIZE = 32;

const SAFE_RESPONSE_HEADERS = new Set([
    'content-type',
    'x-request-id',
    'x-st-messages-count',
    'x-st-first-included-message-id',
]);

function getSafeHeaders(headers) {
    return Object.fromEntries([...headers].filter(([name]) => SAFE_RESPONSE_HEADERS.has(name)));
}

/**
 * Minimal Express response sink that durably records provider output for replay.
 */
export class GenerationJobResponse extends EventEmitter {
    constructor(id, userHandle, stream) {
        super();
        this.id = id;
        this.userHandle = userHandle;
        this.stream = Boolean(stream);
        this.socket = new EventEmitter();
        this.statusCode = 200;
        this.statusMessage = 'OK';
        this.headersSent = false;
        this.writableEnded = false;
        this.failed = false;
        this.hasDoneEvent = false;
        this.buffer = '';
        this.headers = new Map();
        this.pendingEvents = [];
        this.flushTimer = null;
    }

    flushPendingEvents() {
        if (this.flushTimer) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
        if (this.pendingEvents.length > 0) {
            // Events stay queued if the write throws, so the next flush retries them in order.
            appendGenerationEvents(this.id, this.userHandle, this.pendingEvents);
            this.pendingEvents = [];
        }
    }

    /** A timer has no caller to catch errors; the next write or end() retries and reports them. */
    #flushFromTimer() {
        this.flushTimer = null;
        try {
            this.flushPendingEvents();
        } catch (error) {
            console.warn('Could not save streamed generation events, will retry.', error?.code || error?.message);
        }
    }

    status(code) {
        this.statusCode = Number(code) || 500;
        this.failed ||= this.statusCode >= 400;
        return this;
    }

    setHeader(name, value) {
        this.headers.set(String(name).toLowerCase(), String(value));
        return this;
    }

    getHeader(name) {
        return this.headers.get(String(name).toLowerCase());
    }

    flushHeaders() {
        this.headersSent = true;
        setGenerationJobResponseHeaders(this.id, this.userHandle, getSafeHeaders(this.headers));
    }

    flush() {}

    /** Records progress while the client polls for the final JSON response. */
    setGoogleRetry(attempt, limit) {
        setGenerationGoogleRetry(this.id, this.userHandle, attempt, limit);
    }

    write(chunk) {
        if (this.writableEnded) {
            return false;
        }

        this.headersSent = true;
        this.buffer += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk ?? '');
        this.#drainEvents(false);
        return true;
    }

    send(payload) {
        if (this.writableEnded) {
            return this;
        }

        this.headersSent = true;
        setGenerationJobResponseHeaders(this.id, this.userHandle, getSafeHeaders(this.headers));
        this.failed ||= this.statusCode >= 400 || Boolean(payload?.error);
        if (this.stream) {
            this.#appendEvent(`data: ${JSON.stringify(payload)}`);
            this.flushPendingEvents();
        } else {
            setGenerationJobResult(this.id, this.userHandle, payload);
        }
        this.writableEnded = true;
        this.emit('finish');
        return this;
    }

    json(payload) {
        return this.send(payload);
    }

    sendStatus(code) {
        return this.status(code).send({ error: true });
    }

    end(chunk) {
        if (chunk !== undefined) {
            this.write(chunk);
        }
        if (this.writableEnded) {
            return this;
        }

        this.#drainEvents(true);
        this.flushPendingEvents();
        setGenerationJobResponseHeaders(this.id, this.userHandle, getSafeHeaders(this.headers));
        this.writableEnded = true;
        this.emit('finish');
        return this;
    }

    ensureDoneEvent() {
        if (!this.stream || this.hasDoneEvent) {
            return;
        }

        if (this.buffer.trim()) {
            this.#appendEvent(this.buffer.trim());
            this.buffer = '';
        }
        this.#appendEvent('data: [DONE]');
        this.flushPendingEvents();
    }

    #drainEvents(flushRemainder) {
        this.buffer = this.buffer.replace(/\r\n/g, '\n');
        let delimiter;
        while ((delimiter = this.buffer.indexOf('\n\n')) !== -1) {
            const block = this.buffer.slice(0, delimiter).trim();
            this.buffer = this.buffer.slice(delimiter + 2);
            if (block.split('\n').some(line => line.startsWith('data:'))) {
                this.#appendEvent(block);
            } else {
                touchGenerationJob(this.id, this.userHandle);
            }
        }

        if (flushRemainder && this.buffer.trim()) {
            this.#appendEvent(this.buffer.trim());
            this.buffer = '';
        }
    }

    #appendEvent(block) {
        const data = block.split('\n')
            .filter(line => line.startsWith('data:'))
            .map(line => line.slice(5).trimStart())
            .join('\n');
        this.hasDoneEvent ||= data === '[DONE]';
        if (data && data !== '[DONE]') {
            try {
                this.failed ||= Boolean(JSON.parse(data)?.error);
            } catch {
                // The existing stream parser remains responsible for malformed provider data.
            }
        }
        this.pendingEvents.push(block);
        if (this.hasDoneEvent || this.pendingEvents.length >= EVENT_FLUSH_BATCH_SIZE) {
            this.flushPendingEvents();
        } else if (!this.flushTimer) {
            this.flushTimer = setTimeout(() => this.#flushFromTimer(), EVENT_FLUSH_INTERVAL_MS);
            this.flushTimer.unref?.();
        }
    }
}
