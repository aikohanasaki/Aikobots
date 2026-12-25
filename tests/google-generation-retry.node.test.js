import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Response } from 'node-fetch';
import { streamGoogleInteraction } from '../src/google-interactions.js';
import { createGoogleGenerationFetch, parseRetryAfterHeader } from '../src/google-generation-retry.js';

test('shares five retries across Google API calls and honors Retry-After exactly', async () => {
    const statuses = [503, 400, 503, 503, 503, 503, 503];
    const delays = ['90', '0', '2.5', '10', '1'];
    const waits = [];
    const progress = [];
    const send = createGoogleGenerationFetch(5, new AbortController().signal, (attempt, limit) => {
        progress.push(attempt);
        assert.equal(limit, 5);
    }, {
        fetchImpl: async () => new Response(null, { status: statuses.shift(), headers: { 'Retry-After': delays[progress.length] ?? '0' } }),
        wait: async ms => { waits.push(ms); },
    });
    assert.equal((await send('interactions')).status, 400);
    await assert.rejects(send('generateContent'), { code: 'GOOGLE_503_EXHAUSTED', upstreamStatus: 503 });
    assert.deepEqual(statuses, []);
    assert.deepEqual(progress, [1, 2, 3, 4, 5]);
    assert.deepEqual(waits, [90_000, 2500, 10_000, 1000]);
    const future = new Date(Date.now() + 60000).toUTCString();
    assert.ok(parseRetryAfterHeader(future) > 58000);
});

test('keeps exponential backoff jittered below 60 seconds without Retry-After', async t => {
    const waits = [];
    const send = createGoogleGenerationFetch(7, new AbortController().signal, () => {}, {
        wait: async ms => { waits.push(ms); },
    });
    const random = t.mock.method(Math, 'random', () => 0);
    for (let i = 0; i < 6; i++) await send.retry();
    random.mock.mockImplementation(() => 0.99999);
    await send.retry();
    assert.deepEqual(waits, [2000, 4000, 8000, 16_000, 32_000, 48_000, 59_999]);
});

test('falls back to normal backoff for malformed or unrepresentable Retry-After values', async () => {
    for (const header of ['1e308', '0x10', '-1', '9007199254741']) {
        assert.equal(parseRetryAfterHeader(header), null);
    }
    assert.equal(parseRetryAfterHeader('2.5'), 2500);

    let calls = 0;
    const send = createGoogleGenerationFetch(1, new AbortController().signal, () => {}, {
        fetchImpl: async () => ++calls === 1
            ? new Response(null, { status: 503, headers: { 'Retry-After': '1e308' } })
            : new Response(null),
        wait: async ms => { assert.ok(ms >= 2000 && ms < 2500); },
    });
    assert.equal((await send('interactions')).status, 200);
    assert.equal(calls, 2);
});

test('shares five retries across HTTP and empty Interactions streams, and preserves partial output', async () => {
    for (const mode of ['exhausted', 'partial', 'success']) {
        const partial = mode === 'partial';
        const event = object => 'data: ' + JSON.stringify(object) + '\n\n';
        const failed = event({ event_type: 'error', error: { code: 503 } });
        const output = event({ event_type: 'step.start', index: 0, step: { type: 'model_output' } }) + event({ event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'synthetic' } });
        let calls = 0;
        const progress = [];
        const send = createGoogleGenerationFetch(5, new AbortController().signal, attempt => progress.push(attempt), {
            fetchImpl: async () => {
                calls++;
                if (calls === 1) return new Response(null, { status: 503 });
                if (mode === 'success' && calls === 6) return new Response(output + event({ event_type: 'interaction.completed', interaction: { status: 'completed' } }));
                return new Response((partial ? output : '') + failed);
            },
            wait: async () => {},
        });
        const response = streamGoogleInteraction(await send('interactions'), undefined, {
            retry: send.retry, refetch: () => send('interactions'),
        });
        if (mode === 'success') assert.match(await response.text(), /synthetic/);
        else await assert.rejects(async () => { for await (const chunk of response.body) void chunk; }, { upstreamStatus: 503 });
        assert.equal(calls, partial ? 2 : 6);
        assert.deepEqual(progress, partial ? [1] : [1, 2, 3, 4, 5]);
    }
});

test('stopping during backoff cancels the timer and prevents another provider call', async () => {
    const controller = new AbortController();
    let calls = 0;
    const send = createGoogleGenerationFetch(3, controller.signal, () => queueMicrotask(() => controller.abort()), {
        fetchImpl: async () => {
            calls++;
            return new Response(null, { status: 503 });
        },
    });
    await assert.rejects(send('interactions'), { name: 'AbortError' });
    assert.equal(calls, 1);
});

test('returns gateway failures, rate limits, and successful streams without entering backoff', async () => {
    for (const status of [502, 429, 200]) {
        const response = new Response('synthetic', { status });
        const send = createGoogleGenerationFetch(3, new AbortController().signal, assert.fail, {
            fetchImpl: async () => response,
        });
        assert.equal(await send('generateContent'), response);
        assert.equal(response.bodyUsed, false);
    }
});
