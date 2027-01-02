import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { Response } from 'node-fetch';
import { runGoogleJob, missingGoogleParts } from '../src/google-background.js';
import { beginGoogleJob, checkpointGoogleJob, claimGoogleJob, claimScheduledGenerationJob, closeGenerationJobStore, createGenerationJob,
    getGenerationEventsAfter, getGenerationJob, listActiveGenerationJobs, markGenerationJobRunning, pendingGoogleJobs,
    requestGenerationCancellation } from '../src/generation-job-store.js';

const id = 'job', handle = 'alice';
const options = { id, handle, key: 'dummy', version: 'v1beta', body: { model: 'test', store: true, service_tier: 'flex' } };
const created = { id: 'test-id', status: 'in_progress' };
const completed = { ...created, status: 'completed', steps: [
    { type: 'user_input', content: [{ type: 'text', text: 'synthetic-private' }] },
    { type: 'model_output', content: [{ type: 'text', text: 'Hello' }] },
] };
const json = value => new Response(JSON.stringify(value));
const stream = (...events) => new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''));
const current = () => getGenerationJob(id, handle);
const previousRoot = globalThis.DATA_ROOT;

beforeEach(() => {
    globalThis.DATA_ROOT = mkdtempSync(join(tmpdir(), 'google-job-'));
    createGenerationJob({ id, userHandle: handle, requestFingerprint: 'test' });
    markGenerationJobRunning(id, handle);
});
afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    closeGenerationJobStore();
    rmSync(globalThis.DATA_ROOT, { recursive: true, force: true });
    globalThis.DATA_ROOT = previousRoot;
});

it('ignores automatic aborts only after a checkpoint exists', () => {
    beginGoogleJob(id, handle, { stream: true });
    expect(requestGenerationCancellation(id, handle, 'automatic_abort')).toMatchObject({ ignored: true });
    expect(current()).toMatchObject({ state: 'running', cancelRequestedAt: null, google: { managed: true } });
    expect(requestGenerationCancellation(id, handle, 'user_stop').state).toBe('cancel_requested');
});

it('finishes a foreground fallback during shutdown', async () => {
    const { generationShutdown } = await import('../src/generation-drain.js');
    const fetchImpl = jest.fn().mockResolvedValueOnce(new Response('{"error":{"message":"background is not supported"}}', { status: 400 }))
        .mockImplementationOnce(async () => {
            generationShutdown.draining = true;
            return json(created);
        }).mockResolvedValueOnce(json(completed));
    try {
        await runGoogleJob({ ...options, fetchImpl });
        expect(current()).toMatchObject({ state: 'completed', google: { managed: true, mode: 'foreground' } });
    } finally { generationShutdown.draining = false; }
});

it('recovers a disconnected stream from the same ID and publishes the exact suffix once', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', step: { type: 'model_output' }, index: 0 },
        { event_type: 'step.delta', index: 0, delta: { text: 'Hel' }, event_id: 'abc' },
    )).mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toMatch(/interactions\/test-id$/);
    expect(fetchImpl.mock.calls[1][1].method).toBe('GET');
    expect(current().state).toBe('completed');
    const events = getGenerationEventsAfter(id, handle, 0).events;
    expect(events.map(e => e.eventBlock)).toEqual([expect.stringContaining('"Hel"'), expect.stringContaining('"lo"'), 'data: [DONE]']);
    expect(JSON.stringify(events).includes('synthetic-private')).toBe(false);
});

it('verifies a Continue prefill after reopening the job without the original prompt', async () => {
    const prefill = { type: 'model_output', content: [{ type: 'text', text: 'Earlier answer' }] };
    const input = [completed.steps[0], prefill];
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', step: { type: 'model_output' }, index: 0 },
        { event_type: 'step.delta', index: 0, delta: { text: 'Hel' } },
    )).mockResolvedValueOnce(json({ ...completed, steps: [input[0], completed.steps[1], completed.steps[1]] }));
    await runGoogleJob({ ...options, body: { ...options.body, input, stream: true }, fetchImpl });
    expect(current()).toMatchObject({ state: 'deferred', google: { status: 'mismatch' }, lastEventSequence: 1 });
    closeGenerationJobStore();
    const existing = claimGoogleJob(id, handle, Date.now(), 'check');
    expect(JSON.stringify(existing).includes('Earlier answer')).toBe(false);
    fetchImpl.mockResolvedValueOnce(json({ ...completed, steps: [...input, completed.steps[1]] }));
    await runGoogleJob({ id, handle, key: options.key, existing, purpose: 'check', fetchImpl });
    expect(current().state).toBe('completed');
    expect(getGenerationEventsAfter(id, handle, 0).events.map(e => e.eventBlock))
        .toEqual([expect.stringContaining('"Hel"'), expect.stringContaining('"lo"'), 'data: [DONE]']);
});

it('keeps an output-only answer that repeats the assistant prefill', async () => {
    const body = { ...options.body, input: completed.steps };
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created))
        .mockResolvedValueOnce(json({ ...completed, steps: [completed.steps[1]] }));
    await runGoogleJob({ ...options, body, fetchImpl });
    expect(current().result.choices[0].message.content).toBe('Hello');
});

it('defers an ambiguous lone assistant step when the input also contains only that step', async () => {
    const input = [completed.steps[1]];
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created)).mockResolvedValueOnce(json({ ...completed, steps: input }));
    await runGoogleJob({ ...options, body: { ...options.body, input }, fetchImpl });
    expect(current()).toMatchObject({ state: 'deferred', google: { status: 'mismatch' }, result: null });
});

it('excludes assistant-only input from the answer and continuation history', async () => {
    const input = [{ type: 'model_output', content: [{ type: 'text', text: 'Earlier answer' }] }];
    const complete = jest.fn();
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created))
        .mockResolvedValueOnce(json({ ...completed, steps: [...input, completed.steps[1]] }));
    await runGoogleJob({ ...options, body: { ...options.body, input }, conversation: { complete }, fetchImpl });
    expect(current().result.choices[0].message.content).toBe('Hello');
    expect(complete).toHaveBeenCalledWith({ ...completed, steps: [completed.steps[1]] });
});

it('resumes from initial text and publishes each summary and answer part once', async () => {
    const start = { event_type: 'step.start', event_id: 'first/start', index: 0, step: {
        type: 'thought', summary: [{ type: 'text', text: 'R' }],
    } };
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created }, start,
    )).mockResolvedValueOnce(json(created)).mockResolvedValueOnce(stream(
        start,
        { event_type: 'step.delta', index: 0, delta: { type: 'thought_summary', content: { type: 'text', text: 'S' } } },
        { event_type: 'step.stop', index: 0 },
        { event_type: 'step.start', index: 1, step: { type: 'model_output', content: [
            { type: 'text', text: 'He' }, { type: 'text', text: 'l' },
        ] } },
        { event_type: 'step.delta', index: 1, delta: { text: 'lo' } },
        { event_type: 'interaction.completed', interaction: { ...created, status: 'completed' } },
    ));
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl, wait: async () => {} });
    expect(fetchImpl.mock.calls[2][0]).toContain('last_event_id=first%2Fstart');
    expect(current()).toMatchObject({ state: 'completed', lastEventSequence: 6 });
    const { events } = getGenerationEventsAfter(id, handle, 0);
    expect(events.slice(0, -1).map(e => JSON.parse(e.eventBlock.slice(6)).candidates[0].content.parts)).toEqual([
        [{ text: 'R', thought: true }], [{ text: 'S', thought: true }], [{ text: 'He' }], [{ text: 'l' }], [{ text: 'lo' }],
    ]);
});

it.each([
    { type: 'user_input', content: [{ type: 'text', text: 'synthetic-private' }] },
    { type: 'model_output', content: [{ type: 'text', text: 'partial' }, { type: 'image' }] },
])('falls back without checkpointing unsupported initial content (case %#)', async step => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', index: 0, step, event_id: 'unsupported' },
        { event_type: 'interaction.completed', interaction: { ...created, status: 'completed' } },
    )).mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl });
    expect(current()).toMatchObject({ state: 'completed', lastEventSequence: 2 });
    const { events } = getGenerationEventsAfter(id, handle, 0);
    expect(events.map(e => e.eventBlock)).toEqual([expect.stringContaining('"Hello"'), 'data: [DONE]']);
});

it.each([[], ['R'], ['R', 'S']])('matches a signed thought before recovering just the answer suffix (case %#)', async (...texts) => {
    const summary = texts.map(text => ({ type: 'text', text }));
    const thought = { type: 'thought', summary, signature: 'dummy' };
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', index: 0, step: { type: 'thought' } },
        ...summary.map(content => ({ event_type: 'step.delta', index: 0, delta: { type: 'thought_summary', content } })),
        { event_type: 'step.delta', index: 0, delta: { type: 'thought_signature', signature: thought.signature } },
        { event_type: 'step.stop', index: 0 },
        { event_type: 'step.start', index: 1, step: { type: 'model_output' } },
        { event_type: 'step.delta', index: 1, delta: { text: 'Hel' } },
    )).mockResolvedValueOnce(json({ ...completed, steps: [thought, completed.steps[1]] }));
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl });
    expect(current().state).toBe('completed');
    const { events } = getGenerationEventsAfter(id, handle, 0);
    expect(events.slice(0, -1).map(e => JSON.parse(e.eventBlock.slice(6)).candidates[0].content.parts[0])).toEqual([
        ...texts.map(text => ({ text, thought: true })),
        { text: '', thought: true, thoughtSignature: thought.signature }, { text: 'Hel' }, { text: 'lo' },
    ]);
});

it('rejects changed or misplaced signatures and accepts a previously combined signed part', () => {
    const signature = { text: '', thought: true, thoughtSignature: 'dummy' };
    expect(missingGoogleParts([signature], [{ ...signature, thoughtSignature: 'different' }])).toBeNull();
    expect(missingGoogleParts([signature], [{ ...signature, thought: false }])).toBeNull();
    expect(missingGoogleParts([{ ...signature, text: 'R' }], [{ text: 'R', thought: true }, signature])).toEqual([]);
});

it.each([
    ['interaction.failed', 'failed', 'model_output', 'unfinished', true],
    ['interaction.completed', 'failed', 'model_output', 'unfinished', true],
    ['interaction.completed', 'failed', 'model_output', '   ', undefined],
    ['interaction.completed', 'failed', 'thought', 'reasoning', undefined],
    ['interaction.completed', 'cancelled', 'model_output', 'unfinished', undefined],
])('classifies saved parts when %s with status %s omits steps (case %#)', async (eventType, status, type, text, expected) => {
    const streamId = 'stream-job';
    createGenerationJob({ id: streamId, userHandle: handle, requestFingerprint: 'stream', recovery: {
        type: 'normal', chatIdentity: { chatId: 'synthetic' }, stream: true, createdAt: Date.now(), startedAt: Date.now(),
        anchorMessageUuid: '11111111-1111-4111-8111-111111111111', outputMessageUuid: '22222222-2222-4222-8222-222222222222',
    } });
    markGenerationJobRunning(streamId, handle);
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', step: { type }, index: 0 },
        { event_type: 'step.delta', index: 0, delta: { text } },
        { event_type: eventType, interaction: { ...created, status } },
    ));
    await runGoogleJob({ ...options, id: streamId, body: { ...options.body, stream: true }, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    closeGenerationJobStore();
    const job = getGenerationJob(streamId, handle);
    expect(job).toMatchObject({ state: 'failed', result: null, google: { status } });
    expect(job.recovery.hasPartialReply).toBe(expected);
    expect(getGenerationEventsAfter(streamId, handle, 0).events.filter(e => e.eventBlock.includes(JSON.stringify(text)))).toHaveLength(1);
    expect(job.google).not.toHaveProperty('hasPartialReply');
    expect(listActiveGenerationJobs(handle).find(row => row.id === streamId)).toMatchObject({
        state: 'failed', google: { holdsSlot: false, canRelease: false, releaseAt: null },
    });
    requestGenerationCancellation(streamId, handle, 'discard');
    expect(listActiveGenerationJobs(handle).map(row => row.id)).toEqual([id]);
});

it('finalizes a failed stream carrying the first interaction ID without a lookup or retry', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream({
        event_type: 'interaction.failed', interaction: { ...created, status: 'failed', error: { status: 'UNAVAILABLE' } },
    }));
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, retryLimit: 1, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(current()).toMatchObject({ state: 'failed', google: { mode: 'background', status: 'failed', holdsSlot: false } });
});

it.each([false, true])('reconciles paused output across restart and manual checks (stream %s)', async streaming => {
    const jobId = 'paused';
    createGenerationJob({ id: jobId, userHandle: handle, requestFingerprint: 'paused', recovery: {
        type: 'normal', chatIdentity: { chatId: 'synthetic' }, stream: streaming, createdAt: Date.now(), startedAt: Date.now(),
        anchorMessageUuid: '11111111-1111-4111-8111-111111111111', outputMessageUuid: '22222222-2222-4222-8222-222222222222',
    } });
    markGenerationJobRunning(jobId, handle);
    const paused = { ...completed, status: 'requires_action' };
    await runGoogleJob({ ...options, id: jobId, body: { ...options.body, stream: streaming }, fetchImpl: async () => streaming
        ? stream({ event_type: 'interaction.created', interaction: created }, { event_type: 'interaction.completed', interaction: paused })
        : json(paused) });
    closeGenerationJobStore();
    const check = async response => {
        const existing = claimGoogleJob(jobId, handle, Date.now(), 'check');
        await runGoogleJob({ ...options, id: jobId, existing, purpose: 'check', fetchImpl: async () => json(response) });
        return getGenerationJob(jobId, handle);
    };
    const answer = text => ({ ...paused, steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] });
    expect((await check(paused)).google.status).toBe('requires_action');
    expect(await check(created)).toMatchObject({ state: 'deferred', google: { status: 'in_progress', canCheck: true } });
    expect((await check(answer('Hello world'))).google.status).toBe('requires_action');
    for (const text of ['Hello', 'Different']) {
        const job = await check({ ...answer(text), status: 'failed' });
        expect(job).toMatchObject({ state: 'deferred', google: { status: 'mismatch' } });
    }
    const job = await check({ ...created, status: 'failed' });
    expect(job).toMatchObject({ state: 'failed', recovery: { hasPartialReply: true } });
    if (streaming) {
        const blocks = getGenerationEventsAfter(jobId, handle, 0).events;
        const parts = blocks.filter(e => e.eventBlock.includes('candidates'))
            .map(e => JSON.parse(e.eventBlock.slice(6)).candidates[0].content.parts[0].text);
        expect(parts.join('')).toBe('Hello world');
    } else {
        expect(job.result.choices[0].message.content).toBe('Hello world');
        expect(job.result.error).toBeDefined();
    }
});

it('resumes with the committed opaque cursor and ignores a replayed delta', async () => {
    const delta = { event_type: 'step.delta', index: 0, delta: { text: 'Hel' }, event_id: 'a/b' };
    const fetchImpl = jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', step: { type: 'model_output' }, index: 0 }, delta,
    )).mockResolvedValueOnce(json(created)).mockResolvedValueOnce(stream(delta,
        { ...delta, delta: { text: 'lo' }, event_id: 'c' },
        { event_type: 'interaction.completed', interaction: { ...created, status: 'completed' } }));
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl });
    expect(fetchImpl.mock.calls[2][0]).toContain('last_event_id=a%2Fb');
    expect(current()).toMatchObject({ state: 'completed', lastEventSequence: 3 });
});

it('keeps Flex on explicit foreground fallback and never exposes raw inputs', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(new Response('{"error":{"message":"background is not supported"}}', { status: 400 }))
        .mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, o]) => JSON.parse(o.body))).toEqual([
        { ...options.body, background: true }, { ...options.body, background: false },
    ]);
    expect(current().google.mode).toBe('foreground');
    expect(JSON.stringify(current()).includes('synthetic-private')).toBe(false);
});

it('retains only the failed non-streaming answer after lookup and reopening the job store', async () => {
    const complete = jest.fn();
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created)).mockResolvedValueOnce(json({
        ...completed, status: 'failed', error: { message: 'synthetic provider error' },
        steps: [
            { type: 'model_output', content: [{ type: 'text', text: 'previous answer' }] },
            ...completed.steps,
            { type: 'thought', summary: [{ type: 'text', text: 'synthetic thought' }] },
            { type: 'function_call', name: 'synthetic tool' },
        ],
    }));
    await runGoogleJob({ ...options, conversation: { complete }, fetchImpl });
    closeGenerationJobStore();
    expect(current().state).toBe('failed');
    expect(listActiveGenerationJobs(handle)).toEqual([]);
    expect(current().result).toEqual({
        error: { message: 'Generation failed.' }, x_sillytavern: { googleStatus: 'failed' },
        choices: [{ message: { content: 'Hello' } }],
    });
    expect(complete).not.toHaveBeenCalled();
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'GET']);
});

it.each(['failed', 'cancelled'])('does not offer a thought or whitespace as a %s reply', async status => {
    const steps = [{ type: 'thought', summary: [{ type: 'text', text: 'thought' }] },
        { type: 'model_output', content: [{ type: 'text', text: '   ' }] }];
    await runGoogleJob({ ...options, fetchImpl: async () => json({ ...created, status, steps }) });
    expect(current().result).toEqual({ error: { message: 'Generation failed.' }, x_sillytavern: { googleStatus: status } });
});

it('defers a failed image-only interaction during text validation', async () => {
    const steps = [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: 'AA==' }] }];
    await runGoogleJob({ ...options, fetchImpl: async () => json({ ...created, status: 'failed', steps }) });
    expect(current()).toMatchObject({ state: 'deferred', google: { status: 'mismatch' }, result: null });
});

const unavailable = () => new Response('{"error":{}}', { status: 503, headers: { 'Retry-After': '0' } });

/** Make native GET deadlines follow the same clock as the job watchdog. */
function useJobClock() {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms);
        return controller.signal;
    });
}

/** Reach stream resumption with a committed output prefix. */
function interruptedStream() {
    useJobClock();
    return jest.fn().mockResolvedValueOnce(stream(
        { event_type: 'interaction.created', interaction: created },
        { event_type: 'step.start', step: { type: 'model_output' }, index: 0 },
        { event_type: 'step.delta', index: 0, delta: { text: 'Hel' }, event_id: 'a' },
    )).mockResolvedValueOnce(json(created));
}

/** Simulate an open HTTP response whose body remains bound to the actual fetch signal. */
async function openResumedStream() {
    const body = new PassThrough();
    const fetchImpl = interruptedStream().mockImplementationOnce(async (_, { signal }) => {
        signal.addEventListener('abort', () => body.destroy(signal.reason), { once: true });
        return new Response(body);
    });
    const task = runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl });
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchImpl.mock.calls[2][0]).toContain('?stream=true&last_event_id=a');
    return { body, task, fetchImpl };
}

it('keeps resumed output alive through active and silent periods beyond 30 seconds', async () => {
    const { body, task, fetchImpl } = await openResumedStream();
    for (const text of ['l', 'o']) {
        await jest.advanceTimersByTimeAsync(16000);
        body.write('data: ' + JSON.stringify({ event_type: 'step.delta', index: 0, delta: { text }, event_id: text }) + '\n\n');
    }
    await jest.advanceTimersByTimeAsync(31000);
    expect(current().state).toBe('running');
    body.end('data: ' + JSON.stringify({ event_type: 'interaction.completed', interaction: completed }) + '\n\n');
    await task;
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(current()).toMatchObject({ state: 'completed', lastEventSequence: 4 });
    const { events } = getGenerationEventsAfter(id, handle, 0);
    expect(events.slice(0, -1).map(e => JSON.parse(e.eventBlock.slice(6)).candidates[0].content.parts[0].text)).toEqual(['Hel', 'l', 'o']);
    expect(events.at(-1).eventBlock).toBe('data: [DONE]');
});

it('gives each resumed GET its own header deadline and pauses after a stalled retry', async () => {
    const fetchImpl = interruptedStream()
        .mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(unavailable()), 20000)))
        .mockImplementationOnce((_, { signal }) => new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }));
    const task = runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl, retryLimit: 2 });
    await jest.advanceTimersByTimeAsync(49999);
    expect(current()).toMatchObject({ state: 'running', googleRetry: { attempt: 1, limit: 2 } });
    expect(fetchImpl.mock.calls[2][1].signal.reason?.name).not.toBe('TimeoutError');
    expect(fetchImpl.mock.calls[3][1].signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await task;
    expect(current().state).toBe('deferred');
    expect(fetchImpl).toHaveBeenCalledTimes(4);
});

it('keeps the 30-second deadline on a stalled ordinary GET body', async () => {
    useJobClock();
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created))
        .mockImplementationOnce(async (_, { signal }) => ({
            ok: true, json: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
        }));
    const task = runGoogleJob({ ...options, fetchImpl });
    await jest.advanceTimersByTimeAsync(29999);
    expect(current().state).toBe('running');
    await jest.advanceTimersByTimeAsync(1);
    await task;
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(current().state).toBe('deferred');
});

it.each(['Stop', 'takeover', 'inactivity'])('still aborts the resumed body on %s', async reason => {
    const { body, task, fetchImpl } = await openResumedStream();
    if (reason === 'Stop') {
        requestGenerationCancellation(id, handle, 'user_stop');
        fetchImpl.mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({ ...created, status: 'cancelled' }));
    } else if (reason === 'takeover') {
        expect(claimGoogleJob(id, handle, current().updatedAt)).toMatchObject({ cursor: 'a' });
    } else {
        await jest.advanceTimersByTimeAsync(15 * 60_000 - 250);
    }
    await jest.advanceTimersByTimeAsync(250);
    await task;
    expect(body.destroyed).toBe(true);
    if (reason === 'Stop') {
        expect(fetchImpl.mock.calls[3][0]).toMatch(/test-id\/cancel$/);
        expect(fetchImpl.mock.calls[3][1].signal.reason?.name).not.toBe('TimeoutError');
        expect(fetchImpl.mock.calls[4][1].signal.reason?.name).not.toBe('TimeoutError');
        expect(current().state).toBe('cancelled');
    } else {
        expect(fetchImpl).toHaveBeenCalledTimes(3);
        expect(current()).toMatchObject({ state: reason === 'takeover' ? 'running' : 'deferred', lastEventSequence: 1 });
    }
});

it('retains retry progress after a managed response succeeds and the job store reopens', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, retryLimit: 3, fetchImpl });
    closeGenerationJobStore();
    expect(current()).toMatchObject({
        state: 'completed', google: { managed: true, mode: 'background', status: 'completed' },
        googleRetry: { attempt: 1, limit: 3 },
    });
});

it('fails the job when HTTP 503 retries are exhausted before an interaction ID is assigned', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(unavailable());
    await runGoogleJob({ ...options, retryLimit: 1, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST']);
    expect(current()).toMatchObject({
        state: 'failed',
        googleRetry: { attempt: 1, limit: 1 },
        result: { error: { code: 'GOOGLE_503_EXHAUSTED', upstream_status: 503, retry_count: 1 } },
    });
});

it('shares the configured 503 budget across submission and lookup without replaying an accepted prompt', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(json(created))
        .mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, retryLimit: 2, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST', 'GET', 'GET']);
    expect(current()).toMatchObject({ state: 'deferred', googleRetry: { attempt: 2, limit: 2 } });
});

it.each([500, 502, 503])('does not independently retry lookup HTTP %i when retries are disabled', async status => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created)).mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, retryLimit: 0, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(current().state).toBe('deferred');
});

it('retains the remaining lookup retry budget across worker takeover', async () => {
    const { generationShutdown } = await import('../src/generation-drain.js');
    const fetchImpl = jest.fn().mockResolvedValueOnce(unavailable()).mockImplementationOnce(async () => {
        generationShutdown.draining = true;
        return json(created);
    }).mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(json(completed));
    try {
        await runGoogleJob({ ...options, retryLimit: 2, fetchImpl });
    } finally { generationShutdown.draining = false; }
    const existing = claimGoogleJob(id, handle, Date.now() - 45000);
    await runGoogleJob({ id, handle, key: options.key, existing, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST', 'GET', 'GET']);
    expect(current()).toMatchObject({ state: 'completed', googleRetry: { attempt: 2, limit: 2 } });
});

it.each([
    { event_type: 'error', error: { code: 'service_unavailable' } },
    { event_type: 'interaction.failed', interaction: { status: 'failed', error: { status: 'UNAVAILABLE' } } },
])('shares submission retries with an ID-less $event_type reporting unavailability', async event => {
    const failure = stream(event);
    const fetchImpl = jest.fn().mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(failure);
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, retryLimit: 1, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(current()).toMatchObject({ state: 'failed', result: { error: { code: 'GOOGLE_STREAM_UNAVAILABLE', retry_count: 1 } } });
});

it('interrupts the creation retry timer on Stop without resubmitting or leaving an uncertain job', async () => {
    const response = unavailable();
    response.headers.set('Retry-After', '60');
    const fetchImpl = jest.fn().mockResolvedValueOnce(response);
    const task = runGoogleJob({ ...options, retryLimit: 3, fetchImpl });
    await new Promise(resolve => setImmediate(resolve));
    expect(current().googleRetry).toEqual({ attempt: 1, limit: 3 });
    requestGenerationCancellation(id, handle, 'user_stop');
    await task;
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(current()).toMatchObject({ state: 'cancelled', googleRetry: { attempt: 1, limit: 3 } });
});

it.each(['in_progress', 'stalled'])('holds the slot after 25 seconds of %s cancellation checks', async status => {
    useJobClock();
    const start = Date.now();
    const fetchImpl = jest.fn().mockImplementationOnce(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        return json(created);
    }).mockResolvedValueOnce(json({})).mockImplementation(async (_, { signal }) => {
        if (status === 'stalled' && Date.now() - start === 24000) {
            return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
        }
        return json(created);
    });
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const task = runGoogleJob({ ...options, fetchImpl, wait });
    await jest.advanceTimersByTimeAsync(24999);
    expect(current().state).toBe('cancel_requested');
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST', ...Array(9).fill('GET')]);
    await jest.advanceTimersByTimeAsync(1);
    expect(current()).toMatchObject({ state: 'cancel_requested', google: { canRelease: true, holdsSlot: true } });
    createGenerationJob({ id: 'next', userHandle: handle, requestFingerprint: 'next' });
    expect(claimScheduledGenerationJob('next', handle, {}).claimed).toBe(false);
    if (status === 'stalled') {
        await jest.advanceTimersByTimeAsync(28999);
        expect(current().state).toBe('cancel_requested');
        await jest.advanceTimersByTimeAsync(1);
        await task;
        expect(current()).toMatchObject({ state: 'deferred', google: { status: 'unverified', holdsSlot: true } });
        expect(claimScheduledGenerationJob('next', handle, {}).claimed).toBe(false);
        requestGenerationCancellation(id, handle, 'release');
    } else {
        fetchImpl.mockResolvedValueOnce(json({ ...created, status: 'cancelled' }));
        await jest.advanceTimersByTimeAsync(2000);
        await task;
        expect(current().google.status).toBe('cancelled');
    }
    expect(claimScheduledGenerationJob('next', handle, {}).claimed).toBe(true);
});

it.each([500, 503])('does not repeat cancellation or verification after HTTP %i', async status => {
    const fetchImpl = jest.fn().mockImplementationOnce(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        return json(created);
    }).mockResolvedValueOnce(json({})).mockResolvedValueOnce(new Response(null, { status }));
    await runGoogleJob({ ...options, retryLimit: 3, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST', 'GET']);
    expect(current()).toMatchObject({ state: 'deferred', google: { status: 'unverified' } });
});

it.each([
    [400, 'Model is not supported'],
    [501, 'Endpoint not supported'],
    [404, 'Method not found'],
    [400, 'Feature unsupported'],
    [400, 'Interactions not supported'],
])('commits legacy fallback for HTTP %i %s', async (status, message) => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message } }), { status }));
    await expect(runGoogleJob({ ...options, fetchImpl })).resolves.toEqual({ kind: 'legacy', attempt: 0 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(current().state).toBe('running');
    expect(current().google?.managed).toBeFalsy();
});

it.each([
    [499, ''],
    [499, '{"error":{"message":"Model is not supported"}}'],
    [501, '{"error":{"message":"Request outcome unknown"}}'],
])('defers HTTP %i with no ID and no definitive rejection (%s)', async (status, payload) => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(payload, { status }));
    await runGoogleJob({ ...options, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(current().state).toBe('deferred');
});

it.each(['requires_action','incomplete','requires_continuation','failed','cancelled'])('never chains %s', async status => {
    const complete = jest.fn();
    await runGoogleJob({ ...options, conversation: { complete }, fetchImpl: async () => json({ ...completed, status }) });
    expect(complete).not.toHaveBeenCalled();
    expect(current().google.status).toBe(status);
});

it('cancels a late ID only after user Stop and verifies termination', async () => {
    const fetchImpl = jest.fn().mockImplementationOnce(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        return json(created);
    }).mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({ ...created, status: 'cancelled' }));
    await runGoogleJob({ ...options, fetchImpl });
    expect(fetchImpl.mock.calls[1][0]).toMatch(/test-id\/cancel$/);
    expect(fetchImpl.mock.calls[2][1].method).toBe('GET');
    expect(current()).toMatchObject({ state: 'cancelled', google: { status: 'cancelled' } });
});

it('fences obsolete owners, rolls back failed event batches and survives previous deadlines', () => {
    let now = Date.now();
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const first = beginGoogleJob(id, handle, { stream: true });
    expect(() => checkpointGoogleJob(id, handle, first, { cursor: 'bad' }, ['partial', null])).toThrow();
    expect(current().lastEventSequence).toBe(0);
    const saved = checkpointGoogleJob(id, handle, first, { interactionId: 'test-id', cursor: 'opaque' }, ['text']);
    now += 46000;
    expect(claimGoogleJob(id, 'other', now - 45000)).toBeNull();
    const next = claimGoogleJob(id, handle, now - 45000);
    expect(next.cursor).toBe('opaque');
    expect(claimGoogleJob(id, handle, now - 45000)).toBeNull();
    expect(checkpointGoogleJob(id, handle, saved, {}, ['duplicate'])).toBe(false);
    expect(current().lastEventSequence).toBe(1);
    now += 24 * 3600_000;
    expect(pendingGoogleJobs(now - 45000)).toHaveLength(1);
    expect(current()).toMatchObject({ state: 'running', google: { holdsSlot: true } });
    expect(claimGoogleJob(id, handle, now - 45000).interactionId).toBe('test-id');
});

it('refuses ambiguous output and preserves exact Unicode and thought boundaries', () => {
    expect(missingGoogleParts([{ text: '猫 ' }], [{ text: '猫 犬' }])).toEqual([{ text: '犬' }]);
    expect(missingGoogleParts([{ text: '猫 ', thought: true }], [{ text: '猫 犬' }])).toBeNull();
    expect(missingGoogleParts([{ text: '猫 ' }], [{ text: '猫' }])).toBeNull();
});


it('hands off a delayed ID during shutdown and retrieves without resubmitting or cancelling', async () => {
    const { generationShutdown } = await import('../src/generation-drain.js');
    const fetchImpl = jest.fn().mockImplementationOnce(async () => {
        generationShutdown.draining = true;
        return json(created);
    });
    try {
        await runGoogleJob({ ...options, fetchImpl });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally { generationShutdown.draining = false; }
    const existing = claimGoogleJob(id, handle, Date.now() - 45000);
    expect(existing.interactionId).toBe(created.id);
    fetchImpl.mockResolvedValueOnce(json(completed));
    await runGoogleJob({ id, handle, key: options.key, existing, fetchImpl });
    expect(fetchImpl.mock.calls[1][1].method).toBe('GET');
    expect(current().state).toBe('completed');
});

it('defers a lost response and allows one manual check without resubmitting', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created)).mockResolvedValueOnce(new Response('', { status: 403 }));
    await runGoogleJob({ ...options, fetchImpl });
    expect(listActiveGenerationJobs(handle)).toMatchObject([
        { id, state: 'deferred', google: { status: 'lookup_failed', holdsSlot: true, canRelease: true } },
    ]);
    expect(pendingGoogleJobs(Date.now())).toEqual([]);
    const existing = claimGoogleJob(id, handle, Date.now(), 'check');
    expect(claimGoogleJob(id, handle, Date.now(), 'check')).toBeNull();
    fetchImpl.mockResolvedValueOnce(json(created));
    await runGoogleJob({ id, handle, key: options.key, existing, purpose: 'check', fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(current()).toMatchObject({ state: 'deferred', google: { canCheck: true, holdsSlot: true } });
    const check = claimGoogleJob(id, handle, Date.now(), 'check');
    await runGoogleJob({ id, handle, key: 'rotated', existing: check, purpose: 'check', fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(current().google.status).toBe('unavailable');
});

it('fences a stale submission without an ID and allows only its owner to release', () => {
    const first = beginGoogleJob(id, handle, {});
    pendingGoogleJobs(current().updatedAt);
    expect(current()).toMatchObject({ state: 'deferred', google: {
        status: 'submission_unconfirmed', holdsSlot: true, canCheck: false, canRelease: true,
    } });
    expect(listActiveGenerationJobs(handle)[0].google).toEqual(current().google);
    expect(requestGenerationCancellation(id, 'other', 'release')).toBeNull();
    expect(requestGenerationCancellation(id, handle, 'release').google.status).toBe('locally_released');
    expect(requestGenerationCancellation(id, handle, 'release').state).toBe('cancelled');
    expect(checkpointGoogleJob(id, handle, first, { interactionId: created.id })).toBe(false);
});

it('hands off Stop before dispatch when shutdown interrupts a lookup', async () => {
    const { generationShutdown } = await import('../src/generation-drain.js');
    useJobClock();
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created)).mockImplementationOnce(async (_, { signal }) => {
        requestGenerationCancellation(id, handle, 'user_stop');
        generationShutdown.draining = true;
        await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
        signal.throwIfAborted();
    }).mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({ ...created, status: 'cancelled' }));
    try {
        const task = runGoogleJob({ ...options, fetchImpl });
        await jest.advanceTimersByTimeAsync(250);
        await task;
    } finally { generationShutdown.draining = false; }
    const existing = claimGoogleJob(id, handle, Date.now() - 45000);
    expect(existing.cancelDispatched).toBeUndefined();
    await runGoogleJob({ ...options, existing, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'GET', 'POST', 'GET']);
    expect(current().google.status).toBe('cancelled');
});

it.each([
    [400, 'ended'], [503, 'ended'], [500, 'submission_unconfirmed'], ['completed', 'ended'], ['cancelled', 'cancelled'],
])('handles late creation outcome %s after Stop', async (outcome, status) => {
    const fetchImpl = jest.fn(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        return typeof outcome === 'number' ? new Response('{}', { status: outcome }) : json({ ...completed, status: outcome });
    });
    const conversation = { complete: jest.fn() };
    await runGoogleJob({ ...options, fetchImpl, conversation, retryLimit: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(current().google).toMatchObject({ status, holdsSlot: outcome === 500 });
    expect(current().result).toBeNull();
    expect(conversation.complete).not.toHaveBeenCalled();
});

it('settles Stop on an explicit streaming rejection without starting a retry', async () => {
    const fetchImpl = jest.fn(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        return stream({ event_type: 'error', error: { code: 'service_unavailable' } });
    });
    await runGoogleJob({ ...options, body: { ...options.body, stream: true }, fetchImpl, retryLimit: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(current()).toMatchObject({ state: 'cancelled', google: { status: 'ended', holdsSlot: false } });
});

it('allows an ID after 25 seconds and uses independent cancellation and verification timers', async () => {
    useJobClock();
    const fetchImpl = jest.fn().mockImplementationOnce(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        await new Promise(resolve => setTimeout(resolve, 26000));
        return json(created);
    }).mockImplementationOnce(async () => {
        await new Promise(resolve => setTimeout(resolve, 9000));
        return json({});
    }).mockImplementationOnce(async () => {
        await new Promise(resolve => setTimeout(resolve, 29000));
        return json({ ...created, status: 'cancelled' });
    });
    const task = runGoogleJob({ ...options, fetchImpl });
    await jest.advanceTimersByTimeAsync(24999);
    expect(requestGenerationCancellation(id, handle, 'release')).toBeNull();
    await jest.advanceTimersByTimeAsync(1);
    expect(current().google.canRelease).toBe(true);
    await jest.advanceTimersByTimeAsync(39000);
    await task;
    expect(current().google.status).toBe('cancelled');
    expect(fetchImpl.mock.calls[2][1].signal.reason?.name).not.toBe('TimeoutError');
});

it('retries Stop after a missing recovery credential without resetting the original Stop time', async () => {
    let recovery;
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(created)).mockImplementationOnce(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        recovery = claimGoogleJob(id, handle, current().updatedAt);
        throw new Error('Lost lookup connection');
    });
    await runGoogleJob({ ...options, fetchImpl });
    const { cancelRequestedAt } = current();
    await runGoogleJob({ id, handle, existing: recovery, key: undefined, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(current()).toMatchObject({ state: 'deferred', google: { status: 'unverified', canRetryCancellation: true } });
    expect(listActiveGenerationJobs(handle)[0].google).toEqual(current().google);

    closeGenerationJobStore();
    jest.spyOn(Date, 'now').mockReturnValue(cancelRequestedAt + 1000);
    expect(requestGenerationCancellation(id, handle, 'user_stop')).toMatchObject({
        state: 'cancel_requested', firstStop: false, startCancellation: true, cancelRequestedAt,
    });
    const existing = claimGoogleJob(id, handle, Date.now() - 45000, 'cancel');
    expect(existing.interactionId).toBe(created.id);
    fetchImpl.mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({ ...created, status: 'cancelled' }));
    await runGoogleJob({ ...options, existing, purpose: 'cancel', fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'GET', 'POST', 'GET']);
    expect(fetchImpl.mock.calls[2][0]).toMatch(/test-id\/cancel$/);
    expect(current()).toMatchObject({ state: 'cancelled', cancelRequestedAt });
});

it('preserves paused output and sends only one cancel across manual verification', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(json({ ...completed, status: 'requires_action' }))
        .mockResolvedValueOnce(json({})).mockResolvedValueOnce(new Response(null, { status: 500 }))
        .mockResolvedValueOnce(json(completed));
    await runGoogleJob({ ...options, fetchImpl });
    expect(current().result.choices[0].message.content).toBe('Hello');
    expect(current().google).toMatchObject({ canCheck: true, canRelease: true });
    expect(requestGenerationCancellation(id, handle, 'user_stop').startCancellation).toBe(true);
    expect(requestGenerationCancellation(id, handle, 'user_stop').startCancellation).toBe(false);
    for (const purpose of ['cancel', 'check']) {
        const existing = claimGoogleJob(id, handle, Date.now() - 45000, purpose);
        await runGoogleJob({ ...options, existing, purpose, fetchImpl });
        if (purpose === 'cancel') {
            expect(requestGenerationCancellation(id, handle, 'user_stop')).toMatchObject({
                state: 'deferred', startCancellation: false, google: { canRetryCancellation: false },
            });
        }
    }
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST', 'GET', 'GET']);
    expect(current()).toMatchObject({ state: 'cancelled', result: null, google: { status: 'ended' } });
});

it('takes over verification without sending a second cancellation', async () => {
    const fetchImpl = jest.fn().mockImplementationOnce(async () => {
        requestGenerationCancellation(id, handle, 'user_stop');
        return json(created);
    }).mockResolvedValueOnce(json({}));
    let existing;
    fetchImpl.mockImplementationOnce(async () => {
        existing = claimGoogleJob(id, handle, current().updatedAt);
        return json(completed);
    });
    await runGoogleJob({ ...options, fetchImpl });
    expect(current().state).toBe('cancel_requested');
    fetchImpl.mockResolvedValueOnce(json({ ...created, status: 'cancelled' }));
    await runGoogleJob({ ...options, existing, fetchImpl });
    expect(fetchImpl.mock.calls.map(([, opts]) => opts.method)).toEqual(['POST', 'POST', 'GET', 'GET']);
    expect(current().google.status).toBe('cancelled');
});

it.each([true, false])('bounds a hung creation without replaying the prompt (stream %s)', async streaming => {
    useJobClock();
    const fetchImpl = jest.fn((_, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }));
    const task = runGoogleJob({ ...options, body: { ...options.body, stream: streaming }, fetchImpl });
    await jest.advanceTimersByTimeAsync((streaming ? 15 : 30) * 60_000 - 1);
    expect(current().state).toBe('running');
    await jest.advanceTimersByTimeAsync(1);
    await task;
    expect(current().google).toMatchObject({ status: 'submission_unconfirmed', canRelease: true, holdsSlot: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it('retains reserved capacity and counts a paused job at admission', async () => {
    const limits = { maxConcurrentGlobal: 2, reservedFirstGenerationSlots: 1, maxConcurrentPerUser: 1, maxQueuedPerUser: 0 };
    createGenerationJob({ id: 'reserved', userHandle: 'bob', requestFingerprint: 'reserved' });
    expect(claimScheduledGenerationJob('reserved', 'bob', limits).job.slotType).toBe('reserved');
    await runGoogleJob({ ...options, id: 'reserved', handle: 'bob', fetchImpl: async () => json({ ...created, status: 'requires_action' }) });
    expect(getGenerationJob('reserved', 'bob')).toMatchObject({ state: 'deferred', slotType: 'reserved' });
    expect(() => createGenerationJob({ id: 'extra', userHandle: 'bob', requestFingerprint: 'extra', limits })).toThrow('Per-user');
    createGenerationJob({ id: 'next', userHandle: 'carol', requestFingerprint: 'next' });
    expect(claimScheduledGenerationJob('next', 'carol', limits).claimed).toBe(false);
    requestGenerationCancellation('reserved', 'bob', 'release');
    expect(claimScheduledGenerationJob('next', 'carol', limits).job.slotType).toBe('reserved');
});

it('allows exactly one of twelve replacement processes to take the same stale lease', async () => {
    const first = beginGoogleJob(id, handle, { stream: true });
    const saved = checkpointGoogleJob(id, handle, first, { interactionId: created.id, cursor: 'a' });
    const cutoff = current().updatedAt;
    const moduleUrl = new URL('../src/generation-job-store.js', import.meta.url).href;
    const program = `
        globalThis.DATA_ROOT = process.env.SYNTHETIC_ROOT;
        const store = await import(${JSON.stringify(moduleUrl)});
        const job = store.claimGoogleJob('job', 'alice', ${cutoff});
        process.stdout.write(job ? 'won' : 'lost');
        store.closeGenerationJobStore();
    `;
    const claims = await Promise.all(Array.from({ length: 12 }, () => promisify(execFile)(
        process.execPath, ['--input-type=module', '-e', program],
        { env: { ...process.env, SYNTHETIC_ROOT: globalThis.DATA_ROOT }, windowsHide: true },
    )));
    expect(claims.filter(result => result.stdout === 'won')).toHaveLength(1);
    expect(checkpointGoogleJob(id, handle, saved, {}, ['stale'])).toBe(false);
}, 30000);
