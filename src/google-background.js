import { createHmac } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import fetch from 'node-fetch';
import { createGoogleGenerationFetch } from './google-generation-retry.js';
import { fromGoogleInteraction, isGoogleUnavailable, isGoogleInteractionsUnsupported } from './google-interactions.js';
import { beginGoogleJob, checkpointGoogleJob, getGenerationEventsAfter, googleOwnerState } from './generation-job-store.js';
import { generationShutdown } from './generation-drain.js';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,512}$/.test(value) && !['.', '..'].includes(value);
const keyTag = (key, id) => createHmac('sha256', key).update(id).digest('hex');
const done = 'data: [DONE]';
const block = value => 'data: ' + JSON.stringify(value);
const output = parts => block({ candidates: [{ content: { parts } }] });
const failed = { error: { message: 'Generation failed.' } };
const stopTimeoutMs = 25000;

/** Reconstruct only published model parts, ignoring application metadata and progress. */
function savedParts(id, handle) {
    const parts = [];
    let sequence = 0;
    while (true) {
        const page = getGenerationEventsAfter(id, handle, sequence);
        for (const event of page.events) {
            sequence = event.sequence;
            if (!event.eventBlock.startsWith('data: ')) continue;
            const data = JSON.parse(event.eventBlock.slice(6));
            parts.push(...(data.candidates?.[0]?.content?.parts || []));
        }
        if (sequence >= page.job.lastEventSequence) return parts;
    }
}

/** Match the exact streamed prefix, including thought transitions and signatures. */
export function missingGoogleParts(saved, complete) {
    const remainder = complete.map(part => ({ ...part }));
    for (const part of saved) {
        let text = part.text;
        if (typeof text !== 'string') return null;
        while (text.length) {
            const next = remainder[0];
            if (typeof next?.text !== 'string' || !!next.thought !== !!part.thought || !next.text) return null;
            const n = Math.min(next.text.length, text.length);
            if (text.slice(0, n) !== next.text.slice(0, n)) return null;
            text = text.slice(n);
            next.text = next.text.slice(n);
            if (!next.text && !next.thoughtSignature) remainder.shift();
        }
        if (part.thoughtSignature) {
            if (remainder[0]?.text !== '' || remainder[0]?.thoughtSignature !== part.thoughtSignature) return null;
            remainder.shift();
        }
    }
    return remainder;
}

/** Decode a complete SSE frame before acknowledging its opaque event ID. */
async function* googleEvents(response) {
    const decoder = new TextDecoder();
    let pending = '';
    for await (const chunk of response.body) {
        pending += decoder.decode(chunk, { stream: true });
        const frames = pending.split(/\r?\n\r?\n/);
        pending = frames.pop();
        for (const frame of frames) {
            const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n');
            if (data && data.trim() !== '[DONE]') yield JSON.parse(data);
        }
    }
}

/**
 * Run a text-only stored interaction, or recover its exact ID without access to the original prompt.
 * Only a committed legacy fallback returns { kind: 'legacy', attempt } to continue the retry budget.
 */
export async function runGoogleJob({ id, handle, key, version, body, headers, secretId, metadata, conversation,
    existing, manual = false, fetchImpl = fetch, wait = delay, retryLimit = 0, cacheUsage }) {
    let job = existing || beginGoogleJob(id, handle, {
        keyTag: keyTag(key, id), version, model: body.model, tier: body.service_tier, stream: body.stream,
        secretId, metadata, retryLimit,
    });
    const owner = () => googleOwnerState(id, handle, job.epoch);
    function save(changes, blocks, state, result) {
        const next = checkpointGoogleJob(id, handle, job, changes, blocks, state, result);
        if (!next) throw new Error('Generation ownership changed.');
        if (next !== true) job = next;
    }
    function defer(status = 'deferred') {
        save({ status: owner()?.stop ? 'unverified' : status, checkUntil: 0, epoch: job.epoch + 1 }, [], 'deferred');
    }
    if (!key || keyTag(key, id) !== job.keyTag || !/^v\d+(?:beta\d*|alpha\d*)?$/.test(job.version)) {
        defer('unavailable');
        return;
    }
    const base = 'https://generativelanguage.googleapis.com/' + job.version + '/interactions';
    const auth = { 'x-goog-api-key': key, 'Content-Type': 'application/json' };
    const deadline = manual ? job.checkUntil : job.deadline;
    const controller = new AbortController();
    const limit = manual ? 0 : job.retryLimit ?? job.googleRetry?.limit ?? retryLimit;
    const fetchGoogle = createGoogleGenerationFetch(limit, controller.signal, (attempt, limit) => {
        const googleRetry = { attempt, limit };
        save({ googleRetry }, job.stream ? [block({ x_sillytavern: { googleRetry } })] : []);
    }, {
        initialAttempt: job.googleRetry?.attempt ?? 0,
        fetchImpl: async (url, { resumeStream }) => {
            const lease = owner();
            if (!lease || lease.stop) throw new Error('Generation stopped.');
            const options = { method: 'GET', headers: auth, redirect: 'error' };
            if (!resumeStream) {
                return fetchImpl(url, { ...options, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]) });
            }
            // Bound each attempt through headers only. The job still owns the live stream.
            const headersDeadline = new AbortController();
            const signal = AbortSignal.any([controller.signal, headersDeadline.signal]);
            const timer = setTimeout(() => headersDeadline.abort(), 30000);
            try {
                return await fetchImpl(url, { ...options, signal });
            } finally {
                clearTimeout(timer);
            }
        },
    });
    const handingOff = () => generationShutdown.draining && !manual && job.mode === 'background' && !!job.interactionId;
    let stopping = !!owner()?.stop;
    let lastHeartbeat = Date.now();
    let creating = !existing;
    let cancelling = false;
    let stoppingAt = null;
    const watch = setInterval(() => {
        try {
            const lease = owner();
            stopping ||= !!lease?.stop;
            if (stopping) stoppingAt ??= Date.now();
            if (!lease || Date.now() >= deadline || (stopping && (job.mode === 'foreground' || Date.now() - stoppingAt >= stopTimeoutMs))
                || (!creating && (handingOff() || (stopping && !cancelling)))) controller.abort();
            if (lease && Date.now() - lastHeartbeat >= 15000) {
                save({ heartbeat: Date.now() });
                lastHeartbeat = Date.now();
            }
        } catch { controller.abort(); }
    }, 250);
    const lookup = (cursor) => {
        const suffix = cursor ? '?stream=true&last_event_id=' + encodeURIComponent(cursor) : '';
        return fetchGoogle(base + '/' + encodeURIComponent(job.interactionId) + suffix, { resumeStream: Boolean(cursor) });
    };
    /** Persist the ID even when Stop races the creation acknowledgement. */
    function accept(interaction, mode) {
        if (!validId(interaction?.id) || (job.interactionId && interaction.id !== job.interactionId)
            || (interaction.model && interaction.model !== job.model)) throw new Error('Interaction mismatch.');
        if (!job.interactionId) {
            save({ interactionId: interaction.id, mode: interaction.background === false ? 'foreground' : mode, status: 'in_progress' });
            creating = false;
            if (job.stream && job.metadata && !owner()?.stop) save({}, [block({ x_sillytavern: job.metadata })]);
        }
    }
    /** A completed SSE envelope may still carry a partial or paused status. */
    function finish(interaction, streamed = false) {
        accept(interaction, job.mode);
        const status = interaction.status;
        if (status === 'in_progress') return false;
        if (!['completed', 'incomplete', 'requires_action', 'requires_continuation', 'failed', 'cancelled'].includes(status)) {
            defer();
            return true;
        }
        const saved = job.stream ? savedParts(id, handle) : [];
        // A stored GET can include input steps. Never send them or tool payloads to the client.
        const raw = interaction.steps || [];
        const steps = raw.slice(raw.findLastIndex(step => step.type === 'user_input') + 1)
            .filter(step => ['model_output', 'thought'].includes(step.type));
        const reply = fromGoogleInteraction({ steps, usage: interaction.usage });
        let parts = reply.responseContent.parts;
        if (!parts.length && streamed) parts = saved;
        const suffix = missingGoogleParts(saved, parts);
        if (!suffix || parts.some(part => typeof part.text !== 'string')) {
            defer('mismatch');
            return true;
        }
        const hasText = parts.some(part => !part.thought && part.text);
        const success = hasText && ['completed', 'incomplete', 'requires_continuation'].includes(status);
        // The Google client consumes one text part per SSE block.
        const blocks = suffix.map(part => output([part]));
        if (status !== 'completed') blocks.push(block({ x_sillytavern: { googleStatus: status } }));
        if (!success) blocks.push(block(failed));
        const result = { ...(success ? reply : failed), x_sillytavern: { ...job.metadata, googleStatus: status } };
        // Keep only the translated answer alongside the error, never input, thoughts or tool steps.
        if (!job.stream && status === 'failed' && reply.choices[0].message.content.trim()) {
            result.choices = reply.choices;
        }
        // Stream replay reads the validated parts from events, even when the final SSE envelope omitted them.
        const hasPartialReply = job.stream && status === 'failed' && parts.some(part => !part.thought && part.text.trim());
        save({ status, hasPartialReply }, job.stream ? [...blocks, done] : [], success ? 'completed' : 'failed', job.stream ? null : result);
        const tokens = interaction.usage?.total_cached_tokens;
        if (success && Number.isSafeInteger(tokens) && cacheUsage && job.metadata?.promptSnapshotKey) {
            void cacheUsage(tokens).catch(() => {});
        }
        if (success && status === 'completed' && conversation) {
            const text = parts.filter(part => !part.thought).map(part => part.text).join('');
            conversation.complete({ id: interaction.id, status, steps: steps.length ? steps :
                [{ type: 'model_output', content: [{ type: 'text', text }] }] });
        }
        return true;
    }

    /** Only text steps are eligible. Checkpoint each translated event before reading the next. */
    async function consume(response, mode) {
        try {
            for await (const event of googleEvents(response)) {
                if (event.event_type === 'interaction.created') {
                    accept(event.interaction, mode);
                    continue;
                }
                if (!job.interactionId && (event.event_type === 'error' || event.event_type === 'interaction.failed')) {
                    if (event.interaction?.id) accept(event.interaction, mode);
                    else if (isGoogleUnavailable(event.error ?? event.interaction?.error)) return 'unavailable';
                    return false;
                }
                if (!job.interactionId) throw new Error('Missing interaction ID.');
                if (event.event_type === 'interaction.completed') return finish(event.interaction, true);
                if (event.event_type === 'error' || event.event_type === 'interaction.failed') return false;
                if (event.event_id && job.cursor === event.event_id) continue;
                const changes = {};
                const blocks = [];
                if (event.event_type === 'step.start') {
                    changes.index = event.index;
                    changes.type = ['model_output', 'thought'].includes(event.step?.type) ? event.step.type : null;
                    if (event.step?.content?.length || event.step?.summary?.length) return false;
                } else if (event.event_type === 'step.delta') {
                    if (event.index !== job.index) return false;
                    const delta = event.delta;
                    const text = delta?.text ?? delta?.content?.text;
                    if (job.type && typeof text === 'string' && text) {
                        blocks.push(output([{ text, ...(job.type === 'thought' ? { thought: true } : {}) }]));
                    }
                    if (job.type === 'model_output' && delta?.type === 'thought_signature' && typeof delta.signature === 'string') {
                        blocks.push(output([{ text: '', thoughtSignature: delta.signature }]));
                    }
                } else if (event.event_type === 'step.stop') {
                    changes.type = null;
                } else continue;
                if (typeof event.event_id === 'string' && event.event_id.length <= 1024) changes.cursor = event.event_id;
                else if (blocks.length) changes.noResume = true;
                save(changes, blocks);
            }
            return false;
        } finally { response.body?.destroy(); }
    }

    /** Share HTTP and pre-acceptance stream retries. Stop can interrupt this wait safely. */
    async function retryCreation(response) {
        creating = false;
        if (await fetchGoogle.retry(response.headers.get('retry-after'))) return true;
        const failure = { error: { message: 'Google AI Studio is temporarily unavailable. Please try again manually.',
            code: job.stream ? 'GOOGLE_STREAM_UNAVAILABLE' : 'GOOGLE_503_EXHAUSTED', upstream_status: 503,
            retry_count: job.googleRetry?.attempt || 0 } };
        save({ status: 'failed' }, job.stream ? [block(failure), done] : [], 'failed', failure);
        return false;
    }

    /** Only a definitive rejection may retry a creation request. */
    async function create() {
        let background = true;
        let reset = false;
        while (owner()?.state === 'running' && Date.now() < deadline && !controller.signal.aborted) {
            creating = true;
            const response = await fetchImpl(base, { method: 'POST', headers, redirect: 'error',
                body: JSON.stringify({ ...body, background }), signal: controller.signal });
            if (response.ok) {
                const mode = background ? 'background' : 'foreground';
                if (job.stream) {
                    const outcome = await consume(response, mode);
                    if (outcome !== 'unavailable') return outcome;
                    if (await retryCreation(response)) continue;
                    return true;
                }
                const interaction = await response.json();
                accept(interaction, mode);
                return finish(interaction);
            }
            const payload = await response.json().catch(() => null);
            if (payload?.id || payload?.interaction?.id) {
                accept(payload.interaction || payload, background ? 'background' : 'foreground');
                return false;
            }
            const error = payload?.error;
            const message = String(error?.message || '');
            if (response.status === 400 && background && /background/i.test(message)
                && /not supported|unsupported|incompatible|not allowed/i.test(message)) {
                background = false;
                save({ mode: 'foreground' });
                continue;
            }
            if (!reset && body.previous_interaction_id && [400,404,410].includes(response.status)
                && /(?:previous_interaction_id|interaction)[^.]{0,100}(?:expired|not found|does not exist)/i.test(message)) {
                conversation.reset();
                reset = true;
                continue;
            }
            if (isGoogleInteractionsUnsupported(response.status, message)) {
                const attempt = job.googleRetry?.attempt ?? 0;
                save({}, [], 'fallback');
                return { kind: 'legacy', attempt };
            }
            if (response.status === 503) {
                if (await retryCreation(response)) continue;
                return true;
            }
            if ([400,401,403,404,429].includes(response.status)) {
                save({ status: 'failed' }, job.stream ? [block(failed), done] : [], 'failed', failed);
                return true;
            }
            return false;
        }
        return false;
    }

    try {
        if (!existing) {
            const completed = await create().catch(() => false);
            if (completed) return completed;
            if (!creating && !job.interactionId && owner()?.stop) {
                save({ status: 'ended' }, job.stream ? [done] : [], 'cancelled');
                return;
            }
            creating = false;
        }
        while (owner() && Date.now() < deadline && !handingOff()) {
            if (owner()?.stop || !job.interactionId) break;
            try {
                const response = await lookup();
                if (response.ok) {
                    const interaction = await response.json();
                    if (finish(interaction)) return;
                    if (!manual && job.stream && job.mode === 'background' && job.cursor && !job.noResume) {
                        const resumed = await lookup(job.cursor);
                        if (resumed.ok && await consume(resumed, job.mode)) return;
                        if (!resumed.ok) {
                            resumed.body?.destroy();
                            break;
                        }
                    }
                } else {
                    response.body?.destroy();
                    break;
                }
            } catch { break; }
            if (manual || controller.signal.aborted) break;
            // Only a successful, still-running interaction needs another status poll.
            await wait(Math.min(3000, Math.max(0, deadline - Date.now())), undefined, { signal: controller.signal }).catch(() => {});
        }
        if (!owner()) return;
        if (owner()?.stop && job.interactionId) {
            cancelling = true;
            // Stop may already have aborted the lookup. Bound cancellation independently.
            const cancelDeadline = Math.min(deadline, Date.now() + stopTimeoutMs);
            let cancelAccepted;
            while (!handingOff() && owner()) {
                const remaining = cancelDeadline - Date.now();
                if (remaining <= 0) break;
                try {
                    const url = base + '/' + encodeURIComponent(job.interactionId);
                    const opts = { headers: auth, redirect: 'error', signal: AbortSignal.timeout(Math.min(10000, remaining)) };
                    if (cancelAccepted === undefined) {
                        const cancel = await fetchImpl(url + '/cancel', { ...opts, method: 'POST' });
                        cancelAccepted = cancel.ok;
                        cancel.body?.destroy();
                        if (Date.now() >= cancelDeadline) break;
                    }
                    const check = await fetchImpl(url, { ...opts, method: 'GET' });
                    if (check.ok) {
                        const result = await check.json();
                        accept(result, job.mode);
                        if (['cancelled','completed','failed','incomplete','requires_continuation'].includes(result.status)) {
                            save({ status: result.status === 'cancelled' ? 'cancelled' : 'ended' }, job.stream ? [done] : [], 'cancelled');
                            return;
                        }
                        if (!cancelAccepted || result.status !== 'in_progress') break;
                    } else {
                        check.body?.destroy();
                        break;
                    }
                } catch { break; }
                const pause = Math.min(3000, cancelDeadline - Date.now());
                if (manual || handingOff() || pause <= 0) break;
                await wait(pause);
            }
        }
        if (owner() && handingOff()) {
            save({ released: true, epoch: job.epoch + 1, interactionId: job.interactionId });
        } else if (owner()) defer();
    } finally {
        clearInterval(watch);
        controller.abort();
    }
}
