import { createHmac } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import fetch from 'node-fetch';
import { createGoogleGenerationFetch } from './google-generation-retry.js';
import { fromGoogleInteraction, isGoogleUnavailable, isGoogleInteractionsUnsupported } from './google-interactions.js';
import { generationDeadline } from '../public/scripts/generation-transport.js';
import { GOOGLE_STATUS_TIMEOUT_MS, beginGoogleJob, checkpointGoogleJob, getGenerationEventsAfter, googleOwnerState } from './generation-job-store.js';
import { generationShutdown } from './generation-drain.js';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,512}$/.test(value) && !['.', '..'].includes(value);
const keyTag = (key, id) => createHmac('sha256', key).update(id).digest('hex');
const done = 'data: [DONE]';
const block = value => 'data: ' + JSON.stringify(value);
const output = parts => block({ candidates: [{ content: { parts } }] });
const failed = { error: { message: 'Generation failed.' } };
const STREAM_IDLE_MS = 15 * 60_000;
const CREATION_TIMEOUT_MS = 30 * 60_000;
const POLL_MS = 3000;
const CANCEL_TIMEOUT_MS = 10_000;

/** Identify the exact text-only assistant steps without retaining prompt text across workers. */
function prefillTag(key, id, steps) {
    if (!steps.every(step => step.type === 'model_output' && Array.isArray(step.content) && step.content.length === 1
        && step.content[0]?.type === 'text' && typeof step.content[0].text === 'string')) return null;
    return keyTag(key, JSON.stringify([id, steps.map(step => step.content[0].text)]));
}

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

/** Use the same text blocks and single trailing signature for step starts and recovered steps. */
function streamParts(steps) {
    const parts = [];
    for (const step of steps) {
        const thought = step.type === 'thought';
        if (!thought && step.type !== 'model_output') return null;
        const flags = thought ? { thought: true } : {};
        const content = (thought ? step.summary : step.content) ?? [];
        if (!Array.isArray(content) || (thought ? step.content : step.summary)?.length) return null;
        for (const item of content) {
            if (item?.type !== 'text' || typeof item.text !== 'string') return null;
            if (item.text) parts.push({ text: item.text, ...flags });
        }
        if (step.signature) {
            if (typeof step.signature !== 'string') return null;
            parts.push({ text: '', ...flags, thoughtSignature: step.signature });
        }
    }
    return parts;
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
            const next = remainder[0];
            if (next?.text !== '' || !!next.thought !== !!part.thought || next.thoughtSignature !== part.thoughtSignature) return null;
            remainder.shift();
        }
    }
    return remainder;
}

/** Decode a complete SSE frame before acknowledging its opaque event ID. */
async function* googleEvents(response, activity) {
    const decoder = new TextDecoder();
    let pending = '';
    for await (const chunk of response.body) {
        activity();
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
    existing, purpose = 'recovery', fetchImpl = fetch, wait = delay, retryLimit = 0, cacheUsage }) {
    const manual = purpose === 'check';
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
    function defer(status = 'lookup_failed') {
        if (!job.interactionId) status = 'submission_unconfirmed';
        else if (owner()?.stop) status = 'unverified';
        save({ status, checkUntil: 0, epoch: job.epoch + 1 }, [], 'deferred');
    }
    if (!key || keyTag(key, id) !== job.keyTag || !/^v\d+(?:beta\d*|alpha\d*)?$/.test(job.version)) {
        defer('unavailable');
        return;
    }
    const base = 'https://generativelanguage.googleapis.com/' + job.version + '/interactions';
    const auth = { 'x-goog-api-key': key, 'Content-Type': 'application/json' };
    const verification = new AbortController();
    let transport;
    /** Keep the deadline through body consumption, with a separate idle timer for SSE. */
    async function request(url, options, signal, timeout, streaming = false) {
        transport?.close();
        transport = generationDeadline(signal, timeout);
        const response = await fetchImpl(url, { ...options, signal: transport.signal });
        if (streaming) transport.reset(STREAM_IDLE_MS);
        return response;
    }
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
            return request(url, { method: 'GET', headers: auth, redirect: 'error' },
                controller.signal, GOOGLE_STATUS_TIMEOUT_MS, resumeStream);
        },
    });
    const handingOff = () => generationShutdown.draining && !manual && job.mode === 'background' && !!job.interactionId;
    let lastHeartbeat = Date.now();
    let creating = !existing;
    let cancelling = false;
    const watch = setInterval(() => {
        try {
            const lease = owner();
            if (!lease || handingOff()) verification.abort();
            if (!lease || (!creating && (handingOff() || (lease.stop && !cancelling)))) controller.abort();
            if (lease && Date.now() - lastHeartbeat >= 15000) {
                save({ heartbeat: Date.now() });
                lastHeartbeat = Date.now();
            }
        } catch { controller.abort(); verification.abort(); }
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
            // Use the accepted input after any previous_interaction_id reset.
            let prefill;
            if (body.input?.at(-1)?.type === 'model_output') {
                const start = body.input.findLastIndex(step => step.type === 'user_input') + 1;
                const tail = body.input.slice(start);
                prefill = { count: tail.length, afterUser: start > 0, tag: prefillTag(key, id, tail) };
            }
            save({ interactionId: interaction.id, mode: interaction.background === false ? 'foreground' : mode, status: 'in_progress', prefill });
            creating = false;
            if (job.stream && job.metadata && !owner()?.stop) save({}, [block({ x_sillytavern: job.metadata })]);
        }
    }
    /** A validated terminal status settles Stop without publishing the reply. */
    function confirmStopped(status) {
        if (!['cancelled', 'completed', 'failed', 'incomplete', 'requires_continuation'].includes(status)) return false;
        save({ status: status === 'cancelled' ? 'cancelled' : 'ended' }, job.stream ? [done] : [], 'cancelled');
        return true;
    }

    /** A completed SSE envelope may still carry a partial or paused status. */
    function finish(interaction, streamed = false) {
        accept(interaction, job.mode);
        if (owner()?.stop) return confirmStopped(interaction.status);
        const status = interaction.status;
        if (status === 'in_progress') return false;
        if (!['completed', 'incomplete', 'requires_action', 'requires_continuation', 'failed', 'cancelled'].includes(status)) {
            defer();
            return true;
        }
        const saved = job.stream ? savedParts(id, handle) : [];
        // A stored GET can include input steps. Never send them or tool payloads to the client.
        const raw = interaction.steps || [];
        let start = raw.findLastIndex(step => step.type === 'user_input') + 1;
        const prefill = job.prefill;
        // If the submitted input had a user step, its absence identifies an output-only response.
        if (prefill && (start > 0 || !prefill.afterUser)) {
            const echo = raw.slice(start, start + prefill.count);
            const matches = prefill.tag && echo.length === prefill.count && prefillTag(key, id, echo) === prefill.tag;
            // With no user step, a lone matching assistant step could itself be the answer.
            if ((start > 0 && !matches) || (start === 0 && matches && raw.length === prefill.count)) {
                defer('mismatch');
                return true;
            }
            if (matches) start += prefill.count;
        }
        const steps = raw.slice(start).filter(step => ['model_output', 'thought'].includes(step.type));
        const reply = job.stream ? null : fromGoogleInteraction({ steps, usage: interaction.usage });
        let parts = job.stream ? streamParts(steps) : reply.responseContent.parts;
        if (parts?.length === 0 && (streamed || status === 'requires_action' || status === 'failed')) parts = saved;
        const suffix = parts && missingGoogleParts(saved, parts);
        if (!suffix || parts.some(part => typeof part.text !== 'string')) {
            defer('mismatch');
            return true;
        }
        const hasText = parts.some(part => !part.thought && part.text);
        const success = hasText && ['completed', 'incomplete', 'requires_continuation'].includes(status);
        // The Google client consumes one text part per SSE block.
        const blocks = suffix.map(part => output([part]));
        if (status === 'requires_action') {
            const partial = !job.stream && reply.choices[0].message.content.trim() ? { choices: reply.choices } : null;
            save({ status, checkUntil: 0, epoch: job.epoch + 1 }, job.stream ? blocks : [], 'deferred', partial);
            return true;
        }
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
        if (job.status !== status) return true;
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
            for await (const event of googleEvents(response, () => transport.reset(STREAM_IDLE_MS))) {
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
                if (event.event_type === 'interaction.failed' && event.interaction?.status === 'failed' && owner()?.stop) {
                    return finish(event.interaction, true);
                }
                if (event.event_type === 'error' || event.event_type === 'interaction.failed') return false;
                if (event.event_id && job.cursor === event.event_id) continue;
                const changes = {};
                const blocks = [];
                if (event.event_type === 'step.start') {
                    changes.index = event.index;
                    changes.type = ['model_output', 'thought'].includes(event.step?.type) ? event.step.type : null;
                    if (changes.type) {
                        const parts = streamParts([event.step]);
                        if (!parts) return false;
                        for (const part of parts) blocks.push(output([part]));
                    } else if (event.step?.content?.length || event.step?.summary?.length) return false;
                } else if (event.event_type === 'step.delta') {
                    if (event.index !== job.index) return false;
                    const delta = event.delta;
                    const text = delta?.text ?? delta?.content?.text;
                    const flags = job.type === 'thought' ? { thought: true } : {};
                    if (job.type && typeof text === 'string' && text) {
                        blocks.push(output([{ text, ...flags }]));
                    }
                    if (job.type && delta?.type === 'thought_signature' && typeof delta.signature === 'string' && delta.signature) {
                        blocks.push(output([{ text: '', ...flags, thoughtSignature: delta.signature }]));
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
        if (owner()?.stop) {
            confirmStopped('failed');
            return false;
        }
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
        while (owner()?.state === 'running' && !controller.signal.aborted) {
            creating = true;
            const response = await request(base, { method: 'POST', headers, redirect: 'error',
                body: JSON.stringify({ ...body, background }) }, controller.signal,
            job.stream ? STREAM_IDLE_MS : CREATION_TIMEOUT_MS, job.stream);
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
                const interaction = payload.interaction || payload;
                accept(interaction, background ? 'background' : 'foreground');
                return owner()?.stop ? confirmStopped(interaction.status) : false;
            }
            const error = payload?.error;
            const message = String(error?.message || '');
            const rejected = [400, 401, 403, 404, 429].includes(response.status);
            const unsupported = isGoogleInteractionsUnsupported(response.status, message);
            if (owner()?.stop) {
                if (rejected || unsupported || response.status === 503) return confirmStopped('failed');
                return false;
            }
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
            if (unsupported) {
                const attempt = job.googleRetry?.attempt ?? 0;
                save({}, [], 'fallback');
                return { kind: 'legacy', attempt };
            }
            if (response.status === 503) {
                if (await retryCreation(response)) continue;
                return true;
            }
            if (rejected) {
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
        while (owner() && !handingOff()) {
            if (owner()?.stop || !job.interactionId) break;
            try {
                const response = await lookup();
                if (response.ok) {
                    const interaction = await response.json();
                    if (finish(interaction)) return;
                    if (manual) {
                        defer(interaction.status);
                        return;
                    }
                    if (job.stream && job.mode === 'background' && job.cursor && !job.noResume) {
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
            if (controller.signal.aborted || owner()?.stop) break;
            // Only a successful, still-running interaction needs another status poll.
            await wait(POLL_MS, undefined, { signal: controller.signal }).catch(() => {});
        }
        if (!owner()) return;
        if (owner()?.stop && job.interactionId && !handingOff() && !verification.signal.aborted) {
            cancelling = true;
            const url = base + '/' + encodeURIComponent(job.interactionId);
            const opts = { headers: auth, redirect: 'error' };
            try {
                if (!manual && !job.cancelDispatched) {
                    // Commit before dispatch. A replacement can verify even if the POST outcome was lost.
                    save({ cancelDispatched: Date.now() });
                    const cancel = await request(url + '/cancel', { ...opts, method: 'POST' }, verification.signal, CANCEL_TIMEOUT_MS);
                    cancel.body?.destroy();
                    if (!cancel.ok) {
                        defer('unverified');
                        return;
                    }
                }
                while (!verification.signal.aborted && owner()) {
                    const check = await request(url, { ...opts, method: 'GET' }, verification.signal, GOOGLE_STATUS_TIMEOUT_MS);
                    if (!check.ok) {
                        check.body?.destroy();
                        break;
                    }
                    const result = await check.json();
                    accept(result, job.mode);
                    if (confirmStopped(result.status)) return;
                    if (manual || result.status !== 'in_progress') break;
                    await wait(POLL_MS, undefined, { signal: verification.signal });
                }
            } catch { /* A failed cancellation or verification requires manual intervention. */ }
        }
        if (owner() && handingOff()) {
            save({ released: true, epoch: job.epoch + 1, interactionId: job.interactionId });
        } else if (owner()) defer();
    } finally {
        clearInterval(watch);
        transport?.close();
        verification.abort();
        controller.abort();
    }
}
