import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, expect, it, jest } from '@jest/globals';
import * as nodeFetch from 'node-fetch';
import * as secrets from '../src/endpoints/secrets.js';
import * as claude from '../src/claude.js';
import * as google from '../src/endpoints/google.js';
import { CHAT_COMPLETION_SOURCES } from '../src/constants.js';
import { toGoogleInteraction, fromGoogleInteraction, streamGoogleInteraction } from '../src/google-interactions.js';

const fetchMock = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ ...nodeFetch, default: fetchMock }));
jest.unstable_mockModule('../src/endpoints/secrets.js', () => ({ ...secrets, readRequestSecret: () => 'test-key' }));
jest.unstable_mockModule('../src/claude.js', () => ({ ...claude, resolveClaudeCatalog: async () => null }));
jest.unstable_mockModule('../src/endpoints/google.js', () => ({ ...google, getVertexAIAuth: async () => ({ authHeader: 'Bearer test-key', authType: 'express' }) }));

let generate;
let status;
beforeAll(async () => {
    const module = await import('../src/endpoints/backends/chat-completions.js');
    generate = module.handleChatCompletionsGenerate;
    status = module.router.stack.find(layer => layer.route?.path === '/status').route.stack[0].handle;
});
beforeEach(() => {
    fetchMock.mockReset();
    for (const method of ['debug', 'info', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

/** Calls the model discovery route with mocked provider transport and a synthetic key. */
async function discoverZai(endpoint) {
    const response = { setHeader() {}, send: jest.fn() };
    await status({ body: { chat_completion_source: 'zai', zai_endpoint: endpoint, reverse_proxy: 'https://example.invalid', proxy_password: 'dummy-proxy-key' } }, response);
    return response.send.mock.calls[0][0];
}

it.each([['common', 'api/paas'], ['coding', 'api/coding/paas']])('discovers Z.AI models on the %s endpoint using the saved key', async (endpoint, base) => {
    fetchMock.mockResolvedValue(new nodeFetch.Response(JSON.stringify({ data: [{ id: 'glm-test-new' }, { id: null }, {}, null] })));
    expect(await discoverZai(endpoint)).toEqual({ data: [{ id: 'glm-test-new' }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`https://api.z.ai/${base}/v4/models`);
    expect(fetchMock.mock.calls[0][1]).toEqual({ method: 'GET', headers: { Authorization: 'Bearer test-key' } });
});

it('preserves the Z.AI model discovery bypass when the catalog is unavailable', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response('', { status: 503 }));
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ data: [] })));
    fetchMock.mockRejectedValueOnce(new Error('Synthetic connection failure'));
    for (let attempt = 0; attempt < 3; attempt++) {
        expect(await discoverZai('coding')).toEqual({ error: true, bypass: true, data: [] });
    }
});

/** Runs the real dispatcher with an in-memory request/response and mocked provider transport. */
async function run(source, stream, parameters = {}) {
    const request = {
        body: {
            chat_completion_source: source, model: 'test-model', stream, max_tokens: 100, seed: 42, stop: [],
            messages: [{ role: 'user', content: 'Hello' }], temperature: ['makersuite', 'vertexai'].includes(source) ? 1 : 0.7,
            custom_url: 'https://example.invalid/v1',
            azure_base_url: 'https://example.invalid', azure_deployment_name: 'test', azure_api_version: 'test',
            ...parameters,
        },
        socket: new EventEmitter(), user: { profile: { handle: 'test-user' }, directories: {} },
    };
    const response = {
        socket: new EventEmitter(), headersSent: false, writableEnded: false, statusCode: 200, chunks: [],
        setHeader() {}, flush() {},
        flushHeaders() { this.headersSent = true; },
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        write(chunk) { this.chunks.push(chunk); },
        end() { this.writableEnded = true; },
    };
    await generate(request, response);
    return response;
}

function success(stream) {
    return new nodeFetch.Response(stream ? Readable.from([Buffer.from('data: [DONE]\n\n')]) : JSON.stringify({
        choices: [{ message: { content: 'OK' } }], content: [{ type: 'text', text: 'OK' }],
        candidates: [{ content: { parts: [{ text: 'OK' }] } }],
    }), { status: 200 });
}

function googleSuccess(url, stream) {
    if (!String(url).endsWith('/interactions')) return success(stream);
    return new nodeFetch.Response(stream
        ? Readable.from([Buffer.from('event: step.start\ndata: {"event_type":"step.start","index":0,"step":{"type":"model_output"}}\n\nevent: step.delta\ndata: {"event_type":"step.delta","index":0,"delta":{"type":"text","text":"OK"}}\n\nevent: interaction.completed\ndata: {"event_type":"interaction.completed","interaction":{"status":"completed"}}\n\n')])
        : JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'OK' }] }] }), { status: 200 });
}

for (const source of Object.values(CHAT_COMPLETION_SOURCES)) {
    if (source === CHAT_COMPLETION_SOURCES.COMETAPI) continue;
    for (const stream of [false, true]) {
        it(`${source}: applies final body/header overrides (stream=${stream})`, async () => {
            fetchMock.mockImplementation(async url => googleSuccess(url, stream));
            const response = await run(source, stream, {
                custom_include_body: 'temperature: 0.2\nextra_option: true\nremove_me: true',
                custom_exclude_body: '- temperature\n- remove_me\n- model',
                custom_include_headers: 'content-type: application/example\nX-Example: enabled',
            });
            expect(fetchMock).toHaveBeenCalledTimes(1);
            const config = fetchMock.mock.calls[0][1];
            const body = JSON.parse(config.body);
            expect(body.extra_option).toBe(true);
            expect(body).not.toHaveProperty('temperature');
            expect(body).not.toHaveProperty('remove_me');
            if (['makersuite', 'vertexai'].includes(source)) expect(body.model).toBe('test-model');
            else expect(body).not.toHaveProperty('model');
            expect(config.headers.raw()['content-type']).toEqual(['application/example']);
            expect(config.headers.get('X-Example')).toBe('enabled');
            expect(response.statusCode).toBe(200);
            if (stream) expect(response.chunks.join('')).toContain('[DONE]');
            else expect(response.body.choices[0].message.content).toBe('OK');
        });
    }

    it(`${source}: empty overrides leave the outbound request unchanged`, async () => {
        fetchMock.mockImplementation(async url => googleSuccess(url, false));
        await run(source, false);
        const baseline = fetchMock.mock.calls[0][1];
        await run(source, false, { custom_include_body: '', custom_exclude_body: '', custom_include_headers: '' });
        const actual = fetchMock.mock.calls[1][1];
        expect(actual.body).toBe(baseline.body);
        expect(actual.headers.raw()).toEqual(baseline.headers.raw());
    });
}

it('preserves the existing CometAPI disablement', async () => {
    const response = await run('cometapi', false, { custom_include_body: 'example: true' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(503);
});

it.each([false, true])('passes Gemini service tiers at the top level (stream=%s)', async stream => {
    fetchMock.mockImplementation(async url => googleSuccess(url, stream));
    for (const tier of ['standard', 'flex', 'priority', '', undefined]) {
        const response = await run('makersuite', stream, { service_tier: tier });
        const body = JSON.parse(fetchMock.mock.calls.at(-1)[1].body);
        if (tier) expect(body.service_tier).toBe(tier);
        else expect(body).not.toHaveProperty('service_tier');
        expect(body.generation_config).not.toHaveProperty('service_tier');
        expect(response.statusCode).toBe(200);
    }
});

it('rejects invalid Gemini service tiers without echoing input or contacting the provider', async () => {
    for (const tier of ['invalid-tier', null, {}, ['priority']]) {
        const response = await run('makersuite', false, { service_tier: tier });
        expect(response.statusCode).toBe(400);
        expect(response.body.error.message).toBe('Invalid Gemini service tier.');
        expect(JSON.stringify(response.body)).not.toContain('invalid-tier');
    }
    expect(fetchMock).not.toHaveBeenCalled();
});

it('does not pass the AI Studio service tier to Vertex AI', async () => {
    fetchMock.mockImplementation(async url => googleSuccess(url, false));
    await run('vertexai', false, { service_tier: 'priority' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('service_tier');
});

it.each([
    ['gemini-helium', 'minimal', 'low', 'medium', 'high', 'xhigh'],
    ['gemini-4-neon', 'low', 'low', 'medium', 'high', 'xhigh'],
    ['gemini-4-hydrogen', 'low', 'low', 'medium', 'high', 'xhigh'],
    ['gemini-4-carbon', 'low', 'low', 'medium', 'high', 'high'],
    ['gemini-3.7-flash', 'low', 'low', 'medium', 'high', 'high'],
    ['gemini-3.8-flash', 'low', 'low', 'medium', 'high', 'high'],
    ['gemini-3.6-flash', 'minimal', 'low', 'medium', 'high', 'high'],
    ['gemini-3.5-flash-lite', 'minimal', 'low', 'medium', 'high', 'high'],
    ['gemini-3.1-pro-preview', 'low', 'low', 'medium', 'high', 'high'],
    ['gemini-3.1-flash-lite', 'minimal', 'low', 'medium', 'high', 'high'],
    ['gemini-3-pro-preview', 'low', 'low', 'low', 'high', 'high'],
    ['gemini-3-flash-preview', 'minimal', 'low', 'medium', 'high', 'high'],
    ['gemini-robotics-er-2-preview', 'minimal', 'low', 'medium', 'high', 'high'],
    ['gemini-nano-banana-3', 'minimal', 'minimal', 'medium', 'high', 'high'],
    ['gemini-nano-banana-2.1', 'minimal', 'minimal', 'medium', 'high', 'high'],
    ['gemini-3.1-flash-image', 'minimal', 'minimal', 'high', 'high', 'high'],
    ['gemini-3.1-flash-lite-image', 'minimal', 'minimal', 'high', 'high', 'high'],
    ['gemini-2.5-flash', 'minimal', 'low', 'medium', 'high', 'high'],
    ['gemini-2.5-pro', 'low', 'low', 'medium', 'high', 'high'],
    ['gemini-2.5-flash-lite', 'low', 'low', 'medium', 'high', 'high'],
])('maps all thinking efforts for %s to supported Interactions levels', async (model, ...levels) => {
    const efforts = ['min', 'low', 'medium', 'high', 'max', 'auto', undefined];
    for (const [index, reasoning_effort] of efforts.entries()) {
        fetchMock.mockImplementation(async url => googleSuccess(url, false));
        const response = await run('makersuite', false, { model, reasoning_effort, max_tokens: 4096 });
        expect(response.statusCode).toBe(200);
        const [url, options] = fetchMock.mock.calls.at(-1);
        expect(url).toMatch(/\/interactions$/);
        const body = JSON.parse(options.body);
        expect(body.model).toBe(model);
        expect(body.generation_config.thinking_level).toBe(levels[index]);
        expect(body.generation_config).not.toHaveProperty('thinking_budget');
        expect(body.generation_config).not.toHaveProperty('thinking_summaries');
    }
});

it.each([false, true])('sends the selected thinking independently of summaries on both Google APIs (stream=%s)', async stream => {
    fetchMock.mockImplementation(async url => googleSuccess(url, stream));
    await run('vertexai', stream, { model: 'gemini-3.1-pro-preview', reasoning_effort: 'low', include_reasoning: true });
    expect(fetchMock.mock.calls.at(-1)[0]).toMatch(/\/interactions$/);
    expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body).generation_config).toMatchObject({ thinking_level: 'low', thinking_summaries: 'auto' });

    await run('makersuite', stream, { model: 'gemini-helium', reasoning_effort: 'max', include_reasoning: false, google_api_mode: 'preserve_compatibility', reverse_proxy: 'https://proxy.invalid' });
    expect(fetchMock.mock.calls.at(-1)[0]).toContain(stream ? ':streamGenerateContent' : ':generateContent');
    expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body).generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'XHIGH', includeThoughts: false });
});

it.each([
    ['gemini-2.5-flash', 'min', 0, false],
    ['gemini-2.5-flash-lite', 'low', 512, true],
    ['gemini-2.5-pro', 'min', 128, true],
])('preserves legacy %s thinking budgets on Vertex AI', async (model, reasoning_effort, thinkingBudget, includeThoughts) => {
    fetchMock.mockImplementation(async url => googleSuccess(url, false));
    const response = await run('vertexai', false, { model, reasoning_effort, include_reasoning: true });
    expect(response.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain(':generateContent');
    expect(JSON.parse(options.body).generationConfig.thinkingConfig).toEqual({ thinkingBudget, includeThoughts });
});

it('preserves an explicit Flash-Lite budget when AI Studio falls back to GenerateContent', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ error: { message: 'Interactions unsupported for this model' } }), { status: 400 }))
        .mockImplementationOnce(async url => googleSuccess(url, false));
    const response = await run('makersuite', false, { model: 'gemini-2.5-flash-lite', reasoning_effort: 'medium', max_tokens: 4096 });
    expect(response.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).generation_config.thinking_level).toBe('medium');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).generationConfig.thinkingConfig).toEqual({ thinkingBudget: 1024, includeThoughts: false });
});

it('keeps genuine legacy 2.5 proxy budgets and omits unsupported thinking configurations', async () => {
    fetchMock.mockImplementation(async url => googleSuccess(url, false));
    const connection = { google_api_mode: 'preserve_compatibility', reverse_proxy: 'https://proxy.invalid' };
    await run('makersuite', false, { ...connection, model: 'gemini-2.5-flash-preview-09-2025', reasoning_effort: 'low', max_tokens: 4000 });
    expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body).generationConfig.thinkingConfig).toEqual({ thinkingBudget: 400, includeThoughts: false });
    for (const model of ['gemini-2.0-flash', 'gemini-2.5-flash-image', 'gemini-3.1-flash-lite-preview-tts', 'gemini-new-model']) {
        await run('makersuite', false, { ...connection, model, reasoning_effort: 'high', include_reasoning: true });
        expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body).generationConfig).not.toHaveProperty('thinkingConfig');
    }
    await run('makersuite', false, { ...connection, model: 'gemini-2.5-flash-lite', reasoning_effort: 'auto' });
    expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body).generationConfig.thinkingConfig).toEqual({ includeThoughts: false });
});

it('rejects malformed Google reasoning effort without echoing it or contacting Google', async () => {
    const response = await run('makersuite', false, { model: 'gemini-helium', reasoning_effort: { value: 'synthetic-invalid-effort' } });
    expect(response.statusCode).toBe(400);
    expect(response.body.error.message).toBe('Invalid Google reasoning effort.');
    expect(JSON.stringify(response.body)).not.toContain('synthetic-invalid-effort');
    expect(fetchMock).not.toHaveBeenCalled();
});

it('keeps legacy Google response metadata out of logs and client responses', async () => {
    fetchMock.mockResolvedValue(new nodeFetch.Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'OK' }] } }],
        providerMetadata: 'SYNTHETIC_SECURE_ENTRY',
    })));
    const response = await run('vertexai', false, { model: 'gemini-2.5-pro', reasoning_effort: 'low' });
    expect(response.body.choices[0].message.content).toBe('OK');
    for (const method of ['debug', 'info', 'warn', 'error']) {
        expect(JSON.stringify(console[method].mock.calls)).not.toContain('SYNTHETIC_SECURE_ENTRY');
    }
    expect(JSON.stringify(response.body)).not.toContain('SYNTHETIC_SECURE_ENTRY');
});

it.each([false, true])('disables Gemini 4 cache writes across Interactions and GenerateContent fallback (stream=%s)', async stream => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ error: { message: 'Interactions unsupported for this model' } }), { status: 400 }))
        .mockImplementationOnce(async url => googleSuccess(url, stream));
    const response = await run('makersuite', stream, {
        model: 'gemini-4-neon', gemini_cache_write_mode: 'off', reasoning_effort: 'max', include_reasoning: true,
        custom_include_body: 'cache_control: { mode: auto }\ncacheControl: { mode: AUTO }',
        custom_exclude_body: '- cache_control\n- cacheControl',
    });
    expect(response.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [[interactionUrl, interactionOptions], [generateUrl, generateOptions]] = fetchMock.mock.calls;
    expect(interactionUrl).toMatch(/\/interactions$/);
    expect(generateUrl).toContain(stream ? ':streamGenerateContent' : ':generateContent');
    const interactionBody = JSON.parse(interactionOptions.body);
    const generateBody = JSON.parse(generateOptions.body);
    expect(interactionBody.cache_control).toEqual({ mode: 'off' });
    expect(interactionBody.generation_config).toMatchObject({ thinking_level: 'xhigh', thinking_summaries: 'auto' });
    expect(interactionBody).not.toHaveProperty('cacheControl');
    expect(generateBody.cacheControl).toEqual({ mode: 'OFF' });
    expect(generateBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'XHIGH', includeThoughts: true });
    expect(generateBody).not.toHaveProperty('cache_control');
});

it.each([undefined, 'default'])('disables Gemini writes for missing and legacy cache settings (%s)', async mode => {
    fetchMock.mockImplementation(async url => googleSuccess(url, false));
    await run('makersuite', false, { model: 'gemini-4-neon', gemini_cache_write_mode: mode });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).cache_control).toEqual({ mode: 'off' });
});

it.each([
    ['makersuite', 'gemini-4-neon', 'on'],
    ['makersuite', 'gemini-3.8-flash', 'off'],
    ['vertexai', 'gemini-4-neon', 'off'],
])('omits app cache control for %s %s with mode %s', async (source, model, mode) => {
    fetchMock.mockImplementation(async url => googleSuccess(url, false));
    const response = await run(source, false, { model, gemini_cache_write_mode: mode });
    expect(response.statusCode).toBe(200);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).not.toHaveProperty('cache_control');
    expect(sent).not.toHaveProperty('cacheControl');
});

it('rejects malformed Gemini cache modes without contacting the provider or echoing the supplied value', async () => {
    const response = await run('makersuite', false, { model: 'gemini-4-neon', gemini_cache_write_mode: { mode: 'synthetic-value' } });
    expect(response.statusCode).toBe(400);
    expect(response.body.error.message).toBe('Invalid Gemini cache write mode.');
    expect(fetchMock).not.toHaveBeenCalled();
});

it('uses stateless Interactions by default and keeps only model output', async () => {
    fetchMock.mockResolvedValue(new nodeFetch.Response(JSON.stringify({
        status: 'completed', steps: [
            { type: 'user_input', content: [{ type: 'text', text: 'SYNTHETIC_SECURE_ENTRY' }] },
            { type: 'thought', summary: [{ type: 'text', text: 'summary' }] },
            { type: 'model_output', content: [{ type: 'text', text: 'Answer' }] },
        ],
    }), { status: 200 }));
    const response = await run('makersuite', false, {
        model: 'gemini-new-model', messages: [{ role: 'user', content: 'SYNTHETIC_SECURE_ENTRY' }],
        custom_include_body: 'store: true\nprevious_interaction_id: external\nbackground: true',
    });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/interactions$/);
    expect(JSON.parse(options.body)).toMatchObject({ model: 'gemini-new-model', store: false });
    expect(JSON.parse(options.body)).not.toHaveProperty('previous_interaction_id');
    expect(JSON.parse(options.body)).not.toHaveProperty('background');
    expect(JSON.stringify(response.body)).not.toContain('SYNTHETIC_SECURE_ENTRY');
    expect(response.body.choices[0].message.content).toBe('Answer');
});

it('routes older models and compatibility proxies directly to generateContent', async () => {
    fetchMock.mockImplementation(async () => success(false));
    await run('makersuite', false, { model: 'gemini-2.0-flash' });
    await run('makersuite', false, { model: 'gemini-3-flash', google_api_mode: 'preserve_compatibility', reverse_proxy: 'https://proxy.invalid' });
    expect(fetchMock.mock.calls[0][0]).toContain(':generateContent');
    expect(fetchMock.mock.calls[1][0]).toContain(':generateContent');
});

it.each([false, true])('continues opted-in Google conversations and rebuilds missing provider history (stream=%s)', async stream => {
    const previousRoot = globalThis.DATA_ROOT;
    const root = mkdtempSync(path.join(os.tmpdir(), 'google-route-test-'));
    globalThis.DATA_ROOT = root;
    try {
        fetchMock.mockImplementation(async () => new nodeFetch.Response(stream
            ? 'data: {"event_type":"step.start","index":0,"step":{"type":"model_output"}}\n\n'
                + 'data: {"event_type":"step.delta","index":0,"delta":{"type":"text","text":"OK"}}\n\n'
                + 'data: {"event_type":"interaction.completed","interaction":{"id":"dummy-id","status":"completed"}}\n\n'
            : JSON.stringify({ id: 'dummy-id', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'OK' }] }] })));
        const parameters = {
            model: 'gemini-4-neon',
            google_api_mode: 'stateful',
            reasoning_effort: 'low',
            prompt_context: { promptInspection: { chatScope: 'dummy-chat', mesId: 1, swipeId: 0 } },
            messages: [{ role: 'user', content: 'SYNTHETIC_SECURE_ENTRY' }],
            custom_include_body: 'previous_interaction_id: untrusted\nstore: false',
        };
        await run('makersuite', stream, parameters);
        expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body)).toMatchObject({ store: true, generation_config: { thinking_level: 'low' } });
        const next = { ...parameters, gemini_cache_write_mode: 'off', reasoning_effort: 'max', messages: [...parameters.messages, { role: 'assistant', content: 'OK' }, { role: 'user', content: 'Next' }] };
        const response = await run('makersuite', stream, next);
        const sent = JSON.parse(fetchMock.mock.calls.at(-1)[1].body);
        expect(sent.previous_interaction_id).toBe('dummy-id');
        expect(sent.generation_config.thinking_level).toBe('xhigh');
        expect(sent.cache_control).toEqual({ mode: 'off' });
        expect(sent.input).toEqual([{ type: 'user_input', content: [{ type: 'text', text: 'Next' }] }]);
        expect(JSON.stringify(response.body ?? response.chunks)).not.toContain('SYNTHETIC_SECURE_ENTRY');
        // Rebuild the original prefix so the next request exercises an expired provider ID.
        await run('makersuite', stream, parameters);
        fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ error: { message: 'Previous interaction not found' } }), { status: 404 }));
        await run('makersuite', stream, next);
        const rebuilt = JSON.parse(fetchMock.mock.calls.at(-1)[1].body);
        expect(rebuilt.previous_interaction_id).toBeUndefined();
        expect(rebuilt.generation_config.thinking_level).toBe('xhigh');
        expect(rebuilt.input).toHaveLength(3);
        expect(rebuilt.cache_control).toEqual({ mode: 'off' });
    } finally {
        globalThis.DATA_ROOT = previousRoot;
        rmSync(root, { recursive: true, force: true });
    }
});

it('preserves custom sampling only in compatibility mode', async () => {
    fetchMock.mockImplementation(async () => success(false));
    await run('makersuite', false, { model: 'gemini-3-flash', temperature: 0.4, google_api_mode: 'preserve_compatibility' });
    expect(fetchMock.mock.calls[0][0]).toContain(':generateContent');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).generationConfig.temperature).toBe(0.4);
});

it.each(['latest', 'stateful'])('enforces fixed Interactions sampling for %s mode, including payload overrides', async mode => {
    for (const source of ['makersuite', 'vertexai']) {
        fetchMock.mockImplementation(async url => googleSuccess(url, false));
        const response = await run(source, false, {
            model: 'gemini-new-model', google_api_mode: mode,
            temperature: 0.4, top_p: 0.6, top_k: 40, presence_penalty: 0.7, frequency_penalty: 0.8,
            custom_include_body: 'temperature: 0.3\ntop_p: 0.2\ntop_k: 25\npresence_penalty: 0.6\nfrequency_penalty: 0.5\ngeneration_config:\n  temperature: 0.3\n  top_p: 0.2\n  top_k: 25\n  presence_penalty: 0.6\n  frequency_penalty: 0.5\n  max_output_tokens: 100',
        });
        const [url, options] = fetchMock.mock.calls.at(-1);
        expect(url).toMatch(/\/interactions$/);
        expect(response.statusCode).toBe(200);
        const sent = JSON.parse(options.body);
        for (const key of ['temperature', 'top_p', 'top_k', 'presence_penalty', 'frequency_penalty']) {
            expect(sent).not.toHaveProperty(key);
            expect(sent.generation_config).not.toHaveProperty(key);
        }
        expect(sent.generation_config.max_output_tokens).toBe(100);
    }
});

it('retries only definitive unsupported Interactions responses once with the original prompt', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ error: { message: 'Interactions unsupported for this model' } }), { status: 400 }))
        .mockResolvedValueOnce(success(false));
    const response = await run('makersuite', false, { model: 'gemini-new-model', messages: [{ role: 'user', content: 'Original text' }] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).input[0].content[0].text).toBe('Original text');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).contents[0].parts[0].text).toBe('Original text');
    expect(response.body.choices[0].message.content).toBe('OK');
});

it.each([['latest', true], ['preserve_compatibility', false]])('recovers from an upstream 503 in %s mode', async (mode, stream) => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response('synthetic discarded body', { status: 503 }))
        .mockImplementationOnce(async url => googleSuccess(url, stream));
    const result = await run('makersuite', stream, {
        model: 'gemini-4-neon', gemini_cache_write_mode: 'off', google_api_mode: mode, google_503_retries: 1,
        reverse_proxy: mode === 'preserve_compatibility' ? 'https://proxy.invalid' : undefined,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]).toEqual(fetchMock.mock.calls[0]);
    const [url, options] = fetchMock.mock.calls[1];
    if (mode === 'latest') {
        expect(url).toMatch(/\/interactions$/);
        expect(JSON.parse(options.body).cache_control).toEqual({ mode: 'off' });
    } else {
        expect(url).toContain(':generateContent');
        expect(JSON.parse(options.body).cacheControl).toEqual({ mode: 'OFF' });
    }
    if (stream) {
        expect(result.chunks.join('')).toContain('"googleRetry":{"attempt":1,"limit":1}');
        expect(result.chunks.join('')).toContain('[DONE]');
    } else {
        expect(result.body.choices[0].message.content).toBe('OK');
    }
});

it.each([[502, 0], [503, 0], [502, 10]])('preserves provider diagnostics for %s with a limit of %s', async (status, limit) => {
    expect((await run('makersuite', false, { google_503_retries: 11 })).statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({
        error: { code: 'SYNTHETIC_PROVIDER_ERROR', message: 'Synthetic provider error.' },
    }), { status }));
    const result = await run('makersuite', false, { model: 'gemini-2.0-flash', google_503_retries: limit });
    expect(fetchMock.mock.calls[0][0]).toContain(':generateContent');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.body.error).toMatchObject({ code: 'SYNTHETIC_PROVIDER_ERROR', upstream_status: status });
});

it('reports zero retries for an Interactions HTTP 503 when retries are disabled', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response('synthetic-private-error', { status: 503 }));
    const result = await run('makersuite', false, { model: 'gemini-4-neon', google_503_retries: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.body.error).toMatchObject({ code: 'GOOGLE_503_EXHAUSTED', upstream_status: 503, retry_count: 0, retryable: false });
    expect(JSON.stringify(result.body)).not.toContain('synthetic-private-error');
});

it.each([
    ['error', { code: 503 }, 0],
    ['interaction.failed', { status: 'UNAVAILABLE' }, 0],
    ['error', { code: 'service_unavailable' }, 1],
])('forwards a sanitized Google 503 inside an open %s stream (%j) without resubmitting', async (event_type, fields, retries) => {
    const error = { ...fields, message: 'synthetic-private-error' };
    const event = event_type === 'error' ? { event_type, error } : { event_type, interaction: { status: 'failed', error } };
    if (retries) fetchMock.mockResolvedValueOnce(new nodeFetch.Response(null, { status: 503 }));
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(`data: ${JSON.stringify(event)}\n\n`));
    const result = await run('makersuite', true, { model: 'gemini-4-neon', google_api_mode: 'latest', google_503_retries: retries });
    expect(fetchMock).toHaveBeenCalledTimes(retries + 1);
    expect(result.chunks.join('')).toContain('GOOGLE_STREAM_UNAVAILABLE');
    expect(result.chunks.join('')).toContain(`"retry_count":${retries}`);
    expect(result.chunks.join('')).not.toContain('synthetic-private-error');
    expect(result.writableEnded).toBe(true);
});

it('does not repeat an Interactions POST after a 502', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(null, { status: 502 }));
    const result = await run('makersuite', true, { model: 'gemini-new-model', google_503_retries: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/interactions$/);
    expect(result.chunks.join('')).toContain('Google Interactions request failed.');
    expect(result.chunks.join('')).not.toContain('googleRetry');
});

it('does not retry an authentication error', async () => {
    fetchMock.mockResolvedValue(new nodeFetch.Response(JSON.stringify({ error: { message: 'SYNTHETIC_SECURE_ENTRY' } }), { status: 401 }));
    const response = await run('makersuite', false, { model: 'gemini-new-model', messages: [{ role: 'user', content: 'SYNTHETIC_SECURE_ENTRY' }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(response.body)).not.toContain('SYNTHETIC_SECURE_ENTRY');
});

it('maps multimodal prompts and distinct same-name tool calls without losing their IDs', () => {
    const originalMessages = [
        { role: 'assistant', tool_calls: [{ id: 'first', function: { name: 'lookup' } }, { id: 'second', function: { name: 'lookup' } }] },
        { role: 'tool', tool_call_id: 'first' }, { role: 'tool', tool_call_id: 'second' },
    ];
    const interaction = toGoogleInteraction({
        contents: [
            { role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: 'ZHVtbXk=' } }] },
            { role: 'model', parts: [{ functionCall: { name: 'lookup', args: { x: 1 } } }, { functionCall: { name: 'lookup', args: { x: 2 } } }] },
            { role: 'user', parts: [{ functionResponse: { name: 'lookup', response: { content: 'one' } } }, { functionResponse: { name: 'lookup', response: { content: 'two' } } }] },
        ], generationConfig: { maxOutputTokens: 100, temperature: 1, topP: 1 }, safetySettings: [],
    }, 'gemini-new-model', false, originalMessages);
    expect(interaction.input[0].content[0]).toMatchObject({ type: 'audio', mime_type: 'audio/wav' });
    expect(interaction.input.filter(step => step.type === 'function_call').map(step => step.id)).toEqual(['first', 'second']);
    expect(interaction.input.filter(step => step.type === 'function_result').map(step => step.call_id)).toEqual(['first', 'second']);
});

it('maps structured and image output requests to Interactions response formats', () => {
    const base = { contents: [{ role: 'user', parts: [{ text: 'Draw a square' }] }], safetySettings: [], generationConfig: { maxOutputTokens: 100, temperature: 1, topP: 1 } };
    const structured = toGoogleInteraction({ ...base, generationConfig: { ...base.generationConfig, responseMimeType: 'application/json', responseSchema: { type: 'object' } } }, 'gemini-new-model', false);
    const image = toGoogleInteraction({ ...base, generationConfig: { ...base.generationConfig, responseModalities: ['text', 'image'] } }, 'gemini-new-model', false);
    expect(structured.response_format).toMatchObject({ type: 'text', mime_type: 'application/json' });
    expect(image.response_format).toEqual([{ type: 'text' }, { type: 'image' }]);
});

it('normalizes generated reasoning, images, and tool calls without echoing input', () => {
    const result = fromGoogleInteraction({ steps: [
        { type: 'user_input', content: [{ type: 'text', text: 'SYNTHETIC_SECURE_ENTRY' }] },
        { type: 'thought', summary: [{ type: 'text', text: 'Reasoning summary' }] },
        { type: 'model_output', content: [{ type: 'text', text: 'Reply' }, { type: 'image', data: 'ZHVtbXk=', mime_type: 'image/png' }] },
        { type: 'function_call', name: 'lookup', arguments: { x: 1 }, signature: 'dummy-signature' },
    ] });
    expect(JSON.stringify(result)).not.toContain('SYNTHETIC_SECURE_ENTRY');
    expect(result.responseContent.parts).toEqual([
        { text: 'Reasoning summary', thought: true }, { text: 'Reply' },
        { inlineData: { data: 'ZHVtbXk=', mimeType: 'image/png' } },
        { functionCall: { name: 'lookup', args: { x: 1 } }, thoughtSignature: 'dummy-signature' },
    ]);
});

it('does not mark an interrupted Interactions stream complete', async () => {
    const source = new nodeFetch.Response(Readable.from([Buffer.from('data: {"event_type":"step.delta","index":0,"delta":{"type":"text","text":"partial"}}\n\n')]));
    const onComplete = jest.fn();
    const translated = streamGoogleInteraction(source, onComplete);
    await expect(async () => { for await (const _ of translated.body) { /* consume */ } }).rejects.toThrow('before completion');
    expect(onComplete).not.toHaveBeenCalled();
});

it.each([
    ['claude', 'claude-sonnet-4-6'],
    ['openrouter', 'anthropic/claude-sonnet-4-6'],
    ['electronhub', 'claude-sonnet-4-6'],
])('%s applies explicit automatic caching and rejects invalid modes', async (source, model) => {
    fetchMock.mockImplementation(async () => success(false));
    await run(source, false, { model, automatic_prompt_cache_mode: 'automatic', automatic_prompt_cache_ttl: '1h' });
    expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body).cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
    await run(source, false, { model, automatic_prompt_cache_mode: 'off' });
    expect(JSON.parse(fetchMock.mock.calls.at(-1)[1].body)).not.toHaveProperty('cache_control');
    const calls = fetchMock.mock.calls.length;
    const invalid = await run(source, false, { model, automatic_prompt_cache_mode: 'invalid' });
    expect(invalid.statusCode).toBe(400);
    const invalidTtl = await run(source, false, { model, automatic_prompt_cache_mode: 'automatic', automatic_prompt_cache_ttl: '2h' });
    expect(invalidTtl.statusCode).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
});

it('disables OpenAI cache reads and writes even with explicit breakpoints and overrides', async () => {
    fetchMock.mockImplementation(async () => success(false));
    await run('openai', false, {
        model: 'gpt-5.6', openai_cache_mode: 'off',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello', prompt_cache_breakpoint: { mode: 'explicit' } }] }],
        custom_include_body: 'prompt_cache_options: {mode: implicit}\nprompt_cache_retention: 24h',
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.prompt_cache_options).toEqual({ mode: 'explicit' });
    expect(body).not.toHaveProperty('prompt_cache_retention');
    expect(body.messages[0].content).toEqual([{ type: 'text', text: 'Hello' }]);
});

it.each([
    ['openai', 'gpt-6.2-sol', 'off', true],
    ['openai', 'gpt-5.5', 'off', false],
    ['openai', 'gpt-5.6', 'on', false],
    ['openai', 'gpt-5.6', undefined, true],
    ['custom', 'gpt-5.6', 'off', false],
])('applies cache opt-out only to supported requests (%s %s %s)', async (source, model, mode, disabled) => {
    fetchMock.mockImplementation(async () => success(true));
    await run(source, true, { model, openai_cache_mode: mode });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).prompt_cache_options).toEqual(disabled ? { mode: 'explicit' } : undefined);
});

it('rejects invalid OpenAI cache settings before dispatch', async () => {
    const response = await run('openai', false, { openai_cache_mode: {} });
    expect(response.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
});

it('retains overrides and headers through structured-output fallback', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ error: { message: 'response_format json_schema not supported' } }), { status: 400 }))
        .mockImplementation(async () => success(false));
    await run('openai', false, {
        json_schema: { name: 'example', value: { type: 'object', properties: {} } },
        custom_include_body: 'extra_option: true', custom_exclude_body: '- temperature', custom_include_headers: 'X-Example: enabled',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const config = fetchMock.mock.calls[1][1];
    expect(JSON.parse(config.body)).toMatchObject({ extra_option: true, response_format: { type: 'json_object' } });
    expect(JSON.parse(config.body)).not.toHaveProperty('temperature');
    expect(config.headers.get('X-Example')).toBe('enabled');
});

it.each([false, true])('retains sanitized provider errors (stream=%s)', async stream => {
    fetchMock.mockImplementation(async () => new nodeFetch.Response(JSON.stringify({ error: { message: 'Invalid parameter body: omitted-example' } }), { status: 400 }));
    const response = await run('openai', stream, { custom_include_body: 'example: true' });
    const output = JSON.stringify(response.body ?? response.chunks);
    expect(output).toContain('body omitted');
    expect(output).not.toContain('omitted-example');
});

/** Run the detached dispatcher with a real job sink and read back its durable output. */
async function runDetachedGemini(stream, retryLimit, parameters = {}) {
    const { GenerationJobResponse } = await import('../src/generation-job-response.js');
    const store = await import('../src/generation-job-store.js');
    const root = mkdtempSync(path.join(os.tmpdir(), 'google-detached-'));
    const previous = globalThis.DATA_ROOT;
    globalThis.DATA_ROOT = root;
    try {
        const id = 'synthetic-job';
        const userHandle = 'test-user';
        store.createGenerationJob({ id, userHandle, requestFingerprint: 'test' });
        store.markGenerationJobRunning(id, userHandle);
        const sink = new GenerationJobResponse(id, userHandle, stream);
        await generate({
            socket: sink.socket, user: { profile: { handle: userHandle }, directories: {} },
            body: {
                chat_completion_source: 'makersuite', model: 'gemini-4-neon', google_api_mode: 'stateful',
                service_tier: 'flex', stream, google_503_retries: retryLimit, temperature: 1, max_tokens: 100, stop: [],
                prompt_context: { promptInspection: { chatScope: 'synthetic', mesId: 1, swipeId: 0 } },
                messages: [{ role: 'user', content: 'synthetic' }],
                ...parameters,
            },
        }, sink);
        return store.getGenerationEventsAfter(id, userHandle, 0);
    } finally {
        store.closeGenerationJobStore();
        globalThis.DATA_ROOT = previous;
        rmSync(root, { recursive: true, force: true });
    }
}

it('dispatches eligible detached Gemini work in background and retrieves the same Flex interaction', async () => {
    const accepted = { id: 'synthetic-id', status: 'in_progress' };
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify(accepted)))
        .mockResolvedValueOnce(new nodeFetch.Response(JSON.stringify({ ...accepted, status: 'completed',
            steps: [{ type: 'model_output', content: [{ type: 'text', text: 'reply' }] }] })));
    const { job } = await runDetachedGemini(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ store: true, background: true, service_tier: 'flex' });
    expect(fetchMock.mock.calls[1][1].method).toBe('GET');
    expect(job).toMatchObject({
        state: 'completed', google: { mode: 'background' }, result: { choices: [{ message: { content: 'reply' } }] },
    });
});

it('recovers only newly generated text after a stateful Continue stream disconnects', async () => {
    const accepted = { id: 'synthetic-id', status: 'in_progress' };
    const frames = [
        { event_type: 'interaction.created', interaction: accepted },
        { event_type: 'step.start', index: 0, step: { type: 'model_output' } },
        { event_type: 'step.delta', index: 0, delta: { text: 'Hel' } },
    ];
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response(frames.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('')))
        .mockImplementationOnce(async () => {
            const { input } = JSON.parse(fetchMock.mock.calls[0][1].body);
            return nodeFetch.Response.json({ ...accepted, status: 'completed', steps: [
                ...input, { type: 'model_output', content: [{ type: 'text', text: 'Hello' }] },
            ] });
        });
    const { job, events } = await runDetachedGemini(true, 0, {
        type: 'continue', messages: [{ role: 'user', content: 'synthetic' }, { role: 'assistant', content: 'Earlier answer' }],
    });
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request).toMatchObject({ store: true, background: true, stream: true });
    expect(request.input.at(-1)).toEqual({ type: 'model_output', content: [{ type: 'text', text: 'Earlier answer' }] });
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'GET']);
    expect(fetchMock.mock.calls[1][0]).toMatch(/interactions\/synthetic-id$/);
    expect(job.google.status).toBe('completed');
    expect(job.state).toBe('completed');
    expect(events.at(-1).eventBlock).toBe('data: [DONE]');
    expect(events.slice(0, -1).flatMap(e => JSON.parse(e.eventBlock.slice(6)).candidates?.[0].content.parts ?? []))
        .toEqual([{ text: 'Hel' }, { text: 'lo' }]);
});

it('keeps a consumed retry when legacy fallback succeeds immediately', async () => {
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response('{}', { status: 503, headers: { 'Retry-After': '0' } }))
        .mockResolvedValueOnce(new nodeFetch.Response('{"error":{"message":"Interactions not supported"}}', { status: 400 }))
        .mockResolvedValueOnce(success(false));
    const { job } = await runDetachedGemini(false, 1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(job).toMatchObject({
        google: { mode: 'legacy' }, googleRetry: { attempt: 1, limit: 1 },
        result: { choices: [{ message: { content: 'OK' } }] },
    });
});

it('never falls back to legacy generation after an uncertain submission', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Synthetic disconnect'));
    const { job } = await runDetachedGemini(false, 2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(job).toMatchObject({ state: 'deferred', google: { managed: true } });
});

it.each([
    [false, 1, 1], [true, 1, 1], [false, 2, 1], [true, 2, 1], [false, 1, 0], [false, 0, 0],
])('shares retries through legacy fallback (stream=%s, limit=%i, consumed=%i)', async (stream, limit, consumed) => {
    const unavailable = () => new nodeFetch.Response('{}', { status: 503, headers: { 'Retry-After': '0' } });
    if (consumed) fetchMock.mockResolvedValueOnce(unavailable());
    fetchMock.mockResolvedValueOnce(new nodeFetch.Response('{"error":{"message":"Interactions not supported"}}', { status: 400 }))
        .mockImplementation(async () => unavailable());
    const { job, events } = await runDetachedGemini(stream, limit);
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toHaveLength(limit + 2);
    expect(urls.slice(0, consumed + 1).every(url => url.endsWith('/interactions'))).toBe(true);
    expect(urls.slice(consumed + 1).every(url => url.includes(stream ? ':streamGenerateContent' : ':generateContent'))).toBe(true);
    expect(job.google).toMatchObject({ managed: false, mode: 'legacy' });
    const failure = { upstream_status: 503, retry_count: limit, retryable: false };
    if (stream) {
        const data = events.map(event => JSON.parse(event.eventBlock.slice(6)));
        expect(data.flatMap(block => block.x_sillytavern?.googleRetry ?? [])).toEqual(
            Array.from({ length: limit }, (_, index) => ({ attempt: index + 1, limit })),
        );
        expect(data.at(-1).error).toMatchObject(failure);
    } else {
        expect(job.googleRetry).toEqual(limit ? { attempt: limit, limit } : null);
        expect(job.result.error).toMatchObject(failure);
    }
});
