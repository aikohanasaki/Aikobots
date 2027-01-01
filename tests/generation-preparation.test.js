import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as nodeFetch from 'node-fetch';

import { beginGoogleJob, checkpointGoogleJob, createGenerationJob, finishGenerationJob, closeGenerationJobStore, getGenerationJob, markGenerationJobRunning, requestGenerationCancellation } from '../src/generation-job-store.js';
import { setConfigFilePath } from '../src/util.js';
import { getMessages, loadDb, setMessages } from '../src/sqlite-manager.js';

const CONFIG_PATH = fs.existsSync(path.resolve(process.cwd(), 'config.yaml'))
    ? path.resolve(process.cwd(), 'config.yaml')
    : path.resolve(process.cwd(), '..', 'config.yaml');

setConfigFilePath(CONFIG_PATH);

const providerFetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ ...nodeFetch, default: providerFetch }));
jest.unstable_mockModule('../src/extensions/server-runtime.js', () => ({ runServerGenerationExtensions: async () => ({ aborted: false }) }));
jest.unstable_mockModule('../src/prompting/chat-completion-assembly.js', () => ({
    assembleChatCompletionPrompt: async () => ({ chat: [{ role: 'user', content: 'synthetic' }], messagesCount: 1 }),
}));

let createGeneration;
let generationResult;
let streamGeneration;
let normalizeGenerationPreparation;
let admitGenerationSnapshot;

function makePreparation() {
    return {
        version: 1,
        nonce: '11111111-1111-4111-8111-111111111111',
        source: {
            generationType: 'normal',
            expectedRevision: 3,
            anchorMessageUuid: '22222222-2222-4222-8222-222222222222',
            chatRef: { type: 'group', chatId: 'missing-chat.sqlite' },
        },
        provider_request: { stream: true, model: 'test-model' },
        prompt_context: { coreChat: [], messages: [], worldInfoRequest: {} },
    };
}

class MockResponse {
    statusCode = 200;
    body = null;
    headers = new Map();

    status(value) {
        this.statusCode = value;
        return this;
    }

    setHeader(name, value) {
        this.headers.set(String(name).toLowerCase(), String(value));
    }

    send(value) {
        this.body = value;
        return this;
    }
}

beforeAll(async () => {
    const module = await import('../src/endpoints/backends/chat-completions.js');
    normalizeGenerationPreparation = module.normalizeGenerationPreparation;
    admitGenerationSnapshot = module.admitGenerationSnapshot;
    createGeneration = module.router.stack.find(layer =>
        layer.route?.path === '/generations'
        && layer.route.methods?.post,
    ).route.stack[0].handle;
    generationResult = module.router.stack.find(layer => layer.route?.path === '/generations/:id/result').route.stack[0].handle;
    streamGeneration = module.router.stack.find(layer => layer.route?.path === '/generations/:id/stream').route.stack[0].handle;
});

describe('server-first generation preparation', () => {
    let dataRoot;
    let previousDataRoot;

    beforeEach(() => {
        previousDataRoot = globalThis.DATA_ROOT;
        dataRoot = mkdtempSync(join(tmpdir(), 'aikobots-generation-preparation-'));
        globalThis.DATA_ROOT = dataRoot;
    });

    afterEach(() => {
        closeGenerationJobStore();
        globalThis.DATA_ROOT = previousDataRoot;
        rmSync(dataRoot, { recursive: true, force: true });
    });

    it('rejects prepared chat and lorebook content', () => {
        const withChat = makePreparation();
        withChat.prompt_context.coreChat.push({ mes: 'must not cross this boundary' });
        expect(() => normalizeGenerationPreparation(withChat)).toThrow('Chat or resolved lorebook content');

        const withLorebook = makePreparation();
        withLorebook.prompt_context.worldInfoRequest.sortedEntries = [{ content: 'must remain server-side' }];
        expect(() => normalizeGenerationPreparation(withLorebook)).toThrow('Chat or resolved lorebook content');
    });

    it('rejects the removed prepared-request contract', async () => {
        const response = new MockResponse();
        await createGeneration({
            body: {
                generation_id: '33333333-3333-4333-8333-333333333333',
                request: { stream: true, messages: [] },
            },
            user: { profile: { handle: 'alice' }, directories: {} },
        }, response);
        expect(response.statusCode).toBe(400);
        expect(response.body.error.code).toBe('invalid_generation_preparation');
    });

    it('rejects mismatched or unsupported recovery provider, model and transport metadata before admission', async () => {
        for (const recovery of [
            { chatCompletionSource: 'claude', stream: true },
            { chatCompletionSource: 'openai', stream: false },
            { chatCompletionSource: 'synthetic-unsupported-source', stream: true },
            { chatCompletionSource: 'openai', stream: true, model: 'synthetic-mismatched-model' },
        ]) {
            const preparation = makePreparation();
            preparation.provider_request.chat_completion_source = 'openai';
            const response = new MockResponse();
            await createGeneration({
                body: { generation_id: '33333333-3333-4333-8333-333333333333', preparation, recovery },
                user: { profile: { handle: 'alice' }, directories: {} },
            }, response);
            expect(response.statusCode).toBe(400);
            expect(response.body.error.code).toBe('invalid_generation_preparation');
            expect(JSON.stringify(response.body)).not.toContain('synthetic-unsupported-source');
            expect(JSON.stringify(response.body)).not.toContain('synthetic-mismatched-model');
        }
    });

    it('rejects an unavailable source before creating a job', async () => {
        const id = '44444444-4444-4444-8444-444444444444';
        const response = new MockResponse();
        await createGeneration({
            body: { generation_id: id, preparation: makePreparation(), recovery: null },
            requestId: 'server-first-request',
            user: {
                profile: { handle: 'alice', admin: true },
                directories: {
                    chats: join(dataRoot, 'chats'),
                    groupChats: join(dataRoot, 'group chats'),
                    files: join(dataRoot, 'files'),
                    extensions: join(dataRoot, 'extensions'),
                },
            },
        }, response);

        expect(response.statusCode).toBe(409);
        expect(response.body.error).toMatchObject({ code: 'generation_source_unavailable', request_id: 'server-first-request' });
        expect(getGenerationJob(id, 'alice')).toBeNull();
    });

    it('returns HTTP 409 with recovery status for a deferred non-streaming Google result', async () => {
        const id = '55555555-5555-4555-8555-555555555555';
        createGenerationJob({ id, userHandle: 'alice', requestFingerprint: 'synthetic' });
        markGenerationJobRunning(id, 'alice');
        const job = beginGoogleJob(id, 'alice', { stream: false });
        checkpointGoogleJob(id, 'alice', job, { mode: 'background', interactionId: 'synthetic-id', status: 'in_progress' }, [], 'deferred');

        const response = new MockResponse();
        await generationResult({ user: { profile: { handle: 'alice' } }, params: { id } }, response);
        expect(response.statusCode).toBe(409);
        expect(response.body).toEqual({
            state: 'deferred',
            google: expect.objectContaining({ status: 'in_progress', canCheck: true }),
        });
    });

    it.each(['user_stop', 'release'])('ends managed streaming with a cancellation error after %s', async intent => {
        const id = '55555555-5555-4555-8555-555555555555';
        createGenerationJob({ id, userHandle: 'alice', requestFingerprint: 'synthetic' });
        markGenerationJobRunning(id, 'alice');
        const job = beginGoogleJob(id, 'alice', { stream: true });
        checkpointGoogleJob(id, 'alice', job, { epoch: job.epoch + 1, status: 'submission_unconfirmed' },
            ['data: {"candidates":[{"content":{"parts":[{"text":"unfinished"}]}}]}'], 'deferred');
        requestGenerationCancellation(id, 'alice', intent);
        const response = new EventEmitter();
        response.setHeader = response.flushHeaders = () => {};
        response.write = jest.fn();
        response.end = jest.fn();
        await streamGeneration({ user: { profile: { handle: 'alice' } }, params: { id }, get: () => '', query: {} }, response);
        expect(response.write).not.toHaveBeenCalled();
        const frames = response.end.mock.calls[0][0].split('\n\n');
        expect(JSON.parse(frames[0].slice(6)).error.code).toBe('generation_cancelled');
        expect(frames[1]).toBe('data: [DONE]');
    });

    async function makeSource() {
        const preparation = normalizeGenerationPreparation(makePreparation());
        const request = { user: { profile: { handle: 'alice', admin: true }, directories: { groupChats: join(dataRoot, 'groups') } } };
        const filePath = join(request.user.directories.groupChats, preparation.source.chatRef.chatId);
        const db = await loadDb(filePath);
        setMessages(db, [{ is_group_chat_header: true, chat_metadata: {}, chat_revision: 3 }, { aikobots_message_uuid: preparation.source.anchorMessageUuid, mes: 'synthetic-source' }]);
        db.close();
        const options = {
            id: '55555555-5555-4555-8555-555555555555', userHandle: 'alice', requestId: 'snapshot-request',
            requestFingerprint: createHash('sha256').update(JSON.stringify({ version: preparation.version, nonce: preparation.nonce, source: preparation.source })).digest('hex'),
        };
        return { preparation, request, filePath, options };
    }

    it.each([
        ['normal', 'insert'], ['regenerate', 'insert'], ['continue', 'swipe'], ['swipe', 'swipe'],
        ['normal', 'append'], ['normal', 'discard'],
        ['normal', 'insert', 'failed'], ['normal', 'insert', 'failed', true],
        ['normal', 'append', 'failed'], ['normal', 'append', 'failed', true],
        ['normal', 'discard', 'failed'], ['normal', 'discard', 'failed', true],
        ['continue', 'swipe', 'failed'], ['continue', 'swipe', 'failed', true],
        ['swipe', 'swipe', 'failed'], ['swipe', 'swipe', 'failed', true],
    ])('serializes %s conflict decisions for %s and preserves later messages (case %#)', async (type, action, status = 'completed', stream = false) => {
        const { request, preparation, filePath, options } = await makeSource();
        const { appendSqliteMessage, router } = await import('../src/endpoints/chats.js');
        const route = router.stack.find(layer => layer.route?.path === '/generation-recovery').route.stack[0].handle;
        const id = options.id;
        const alternate = type === 'continue' || type === 'swipe';
        const anchor = { aikobots_message_uuid: preparation.source.anchorMessageUuid, mes: 'before', is_user: !alternate };
        if (type === 'swipe') {
            anchor.swipe_id = 1;
            anchor.swipes = ['first', 'before'];
            anchor.swipe_info = [
                { aikobots_swipe_uuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
                { aikobots_swipe_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
            ];
        }
        const later = { aikobots_message_uuid: '44444444-4444-4444-8444-444444444444', mes: 'later' };
        const db = await loadDb(filePath);
        const missing = action === 'append';
        setMessages(db, [{ is_group_chat_header: true, chat_metadata: {}, chat_revision: 3 }, ...(missing ? [] : [anchor])]);
        db.close();
        const chatId = 'missing-chat';
        createGenerationJob({ ...options, recovery: {
            type, chatIdentity: { chatId, groupId: '1', characterAvatar: 'example.png' },
            stream,
            anchorMessageUuid: anchor.aikobots_message_uuid, createdAt: Date.now(), startedAt: Date.now(),
            outputMessageUuid: alternate ? '' : '77777777-7777-4777-8777-777777777777',
            swipeTarget: type === 'swipe' ? { messageId: 0, swipeId: 1, previousSwipeId: 0, swipeUuid: '88888888-8888-4888-8888-888888888888' } : null,
        } });
        let reply = ' reply';
        if (status === 'failed') {
            const { runGoogleJob } = await import('../src/google-background.js');
            markGenerationJobRunning(id, 'alice');
            const fetchImpl = jest.fn();
            if (stream) {
                fetchImpl.mockResolvedValueOnce(new nodeFetch.Response([
                    { event_type: 'interaction.created', interaction: { id: 'synthetic-id', status: 'in_progress' } },
                    { event_type: 'step.start', index: 0, step: { type: 'model_output' } },
                    { event_type: 'step.delta', index: 0, delta: { text: ' re' } },
                ].map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('')));
            }
            fetchImpl.mockResolvedValueOnce(Response.json({ id: 'synthetic-id', status,
                steps: [{ type: 'model_output', content: [{ type: 'text', text: reply }] }] }));
            await runGoogleJob({ id, handle: 'alice', key: 'dummy', version: 'v1beta', body: { model: 'test', stream }, fetchImpl });
            closeGenerationJobStore();
            const job = getGenerationJob(id, 'alice');
            expect(job.state).toBe('failed');
            expect(job.recovery.hasPartialReply).toBe(true);
            expect(JSON.stringify(job.recovery)).not.toContain(reply);
            const response = new MockResponse();
            await generationResult({ ...request, params: { id } }, response);
            expect(response.statusCode).toBe(502);
            if (stream) {
                expect(job.result).toBeNull();
                expect(response.body.choices).toBeUndefined();
                const replay = new EventEmitter();
                const frames = [];
                replay.setHeader = replay.flushHeaders = replay.end = () => {};
                replay.write = frame => frames.push(frame);
                await streamGeneration({ ...request, params: { id }, get: () => '', query: {} }, replay);
                expect(frames.at(-1)).toContain('data: [DONE]');
                reply = frames.slice(0, -1).map(frame => JSON.parse(frame.split('data: ')[1]).candidates?.[0].content.parts[0].text).join('');
            } else {
                reply = response.body.choices[0].message.content;
            }
        } else {
            finishGenerationJob(id, 'alice', 'completed');
        }
        const saveSessionId = '11111111-1111-4111-8111-111111111111';
        await appendSqliteMessage({
            filePath, saveSessionId, displayCount: 1,
            requestBody: { message: later, base_revision: 3, save_session_id: saveSessionId },
        });
        const decide = async (action, revision) => {
            const response = new MockResponse();
            await route({ ...request, body: {
                generation_id: id, chat_id: chatId, group_id: '1', action,
                ...(action === 'preview' ? {} : { base_revision: revision, save_session_id: saveSessionId }),
                ...(['preview', 'discard'].includes(action) ? {} : { texts: [reply], name: 'Example' }),
            } }, response);
            return response;
        };
        const preview = await decide('preview');
        expect(preview.statusCode).toBe(200);
        expect(preview.body).toMatchObject({
            chat_revision: 4, anchor: missing ? null : 'before', can_insert: !missing && !alternate, can_swipe: alternate,
        });
        const revision = preview.body.chat_revision;
        if (missing) expect((await decide('insert', revision)).statusCode).toBe(400);
        expect((await decide('discard', 3)).statusCode).toBe(409);
        if (alternate) expect((await decide(action, 3)).statusCode).toBe(409);
        expect(getGenerationJob(id, 'alice').resolvedAt).toBeNull();
        const results = await Promise.all([decide(action, revision), decide(action, revision)]);
        expect(results.map(response => response.statusCode)).toEqual([200, 200]);
        expect(getGenerationJob(id, 'alice').resolvedAt).toBeTruthy();
        expect((await decide('append', revision + 1)).body.resolved).toBe(true);
        const saved = await loadDb(filePath);
        const messages = getMessages(saved).slice(1);
        saved.close();
        const expected = { insert: ['before', ' reply', 'later'], append: ['later', ' reply'], discard: ['before', 'later'], swipe: ['before', 'later'] };
        expect(messages.map(message => message.mes)).toEqual(expected[action]);
        expect(messages.find(message => message.mes === 'later')).toMatchObject(later);
        if (alternate) {
            expect(messages[0].aikobots_message_uuid).toBe(anchor.aikobots_message_uuid);
            expect(messages[0].swipe_info.at(-1).aikobots_swipe_uuid).toBe(type === 'continue' ? id : '88888888-8888-4888-8888-888888888888');
        }
        if (type === 'continue') expect(messages[0]).toMatchObject({ swipe_id: 0, swipes: ['before', 'before reply'] });
        if (type === 'swipe') {
            expect(messages[0]).toMatchObject({ swipe_id: 1, swipes: ['first', 'before', ' reply'] });
            expect(messages[0].swipe_info.slice(0, 2)).toEqual(anchor.swipe_info);
        }
    });

    it.each([
        ['live', false], ['before failure', false], ['during backoff', false],
        ['live', true], ['before failure', true], ['during backoff', true],
    ])('keeps the same Google retry budget with delivery %s (stream failure=%s)', async (mode, streamFailure) => {
        const { request, options } = await makeSource();
        const preparation = makePreparation();
        preparation.prompt_context = {};
        Object.assign(preparation.provider_request, {
            model: 'gemini-4-neon', chat_completion_source: 'makersuite', google_503_retries: 1,
            reverse_proxy: 'https://synthetic.invalid', proxy_password: 'dummy',
        });
        const first = Promise.withResolvers();
        const unavailable = () => streamFailure
            ? new nodeFetch.Response('data: ' + JSON.stringify({ event_type: 'error', error: { code: 503, message: 'synthetic-private-error' } }) + '\n\n')
            : new nodeFetch.Response('synthetic-private-error', { status: 503 });
        providerFetch.mockReset().mockReturnValueOnce(first.promise).mockImplementationOnce(unavailable);
        const admission = new MockResponse();
        await createGeneration({ ...request, body: { generation_id: options.id, preparation } }, admission);
        expect(admission.statusCode).toBe(202);

        const readStream = async park => {
            const response = new EventEmitter();
            let events = '';
            response.setHeader = response.end = () => {};
            response.flushHeaders = () => {
                if (park === 'before failure') response.emit('close');
                if (park) first.resolve(unavailable());
            };
            response.write = chunk => {
                events += chunk;
                if (park === 'during backoff' && chunk.includes('googleRetry')) response.emit('close');
            };
            await streamGeneration({ ...request, params: { id: options.id }, get: () => '', query: {} }, response);
            return events;
        };
        const live = await readStream(mode);
        const deadline = Date.now() + 5000;
        while (getGenerationJob(options.id, 'alice').state === 'running' && Date.now() < deadline) await delay(25);
        expect(getGenerationJob(options.id, 'alice').state).toBe('failed');
        const replay = await readStream();
        expect(live.includes('googleRetry')).toBe(mode !== 'before failure');
        expect(live.includes('[DONE]')).toBe(mode === 'live');
        expect(providerFetch).toHaveBeenCalledTimes(2);
        expect(replay.match(/googleRetry/g)).toHaveLength(1);
        expect(replay).toContain(streamFailure ? 'GOOGLE_STREAM_UNAVAILABLE' : 'GOOGLE_503_EXHAUSTED');
        expect(replay).toContain('"retry_count":1');
        expect(replay).not.toContain('synthetic-private-error');
    }, 15000);

    it('captures one snapshot before admission and acknowledges a retry after the source changes', async () => {
        const { preparation, request, filePath, options } = await makeSource();
        const admitted = await admitGenerationSnapshot(request, preparation, options);
        expect(admitted.created).toBe(true);
        expect(admitted.snapshot.messages.length).toBe(1);
        const db = await loadDb(filePath);
        setMessages(db, [{ is_group_chat_header: true, chat_metadata: {}, chat_revision: 4 }, { aikobots_message_uuid: preparation.source.anchorMessageUuid, mes: 'later-edit' }]);
        db.close();
        expect(admitted.snapshot.messages[0].mes === 'synthetic-source').toBe(true);
        const replay = await admitGenerationSnapshot(request, preparation, options, { readSnapshot: () => { throw new Error('Must not recapture'); } });
        expect(replay.created).toBe(false);
        const response = new MockResponse();
        await createGeneration({ ...request, body: { generation_id: options.id, preparation: makePreparation() } }, response);
        expect(response.statusCode).toBe(200);
        expect(response.body).toMatchObject({ snapshot_admitted: true, accepted_revision: 3, request_id: 'snapshot-request' });
        await expect(admitGenerationSnapshot(request, preparation, { ...options, id: '66666666-6666-4666-8666-666666666666' }))
            .rejects.toMatchObject({ status: 409, code: 'generation_source_changed' });
    });

    it('concurrent admissions publish one job only after the snapshot completes', async () => {
        const { preparation, request, options } = await makeSource();
        let release;
        let entered;
        const pending = new Promise(resolve => { release = resolve; });
        const started = new Promise(resolve => { entered = resolve; });
        let snapshots = 0;
        const readSnapshot = async () => { snapshots++; entered(); await pending; return { messages: [], promptContext: {} }; };
        const first = admitGenerationSnapshot(request, preparation, options, { readSnapshot });
        await started;
        const second = admitGenerationSnapshot(request, preparation, options, { readSnapshot });
        expect(getGenerationJob(options.id, 'alice')).toBeNull();
        release();
        const results = await Promise.all([first, second]);
        expect(results.filter(result => result.created)).toHaveLength(1);
        expect(snapshots).toBe(1);
    });

    it('a cancellation arriving during source preparation prevents late job publication', async () => {
        const { preparation, request, options } = await makeSource();
        await expect(admitGenerationSnapshot(request, preparation, options, {
            readSnapshot: async () => {
                expect(requestGenerationCancellation(options.id, 'alice')).toMatchObject({ id: options.id, state: 'cancelled' });
                return { messages: [], promptContext: {} };
            },
        })).rejects.toMatchObject({ status: 409, code: 'generation_cancelled' });
        expect(getGenerationJob(options.id, 'alice')).toBeNull();
        await expect(admitGenerationSnapshot(request, preparation, options)).rejects.toMatchObject({ code: 'generation_cancelled' });
        const response = new MockResponse();
        await createGeneration({ ...request, body: { generation_id: options.id, preparation: makePreparation() } }, response);
        expect(response.statusCode).toBe(409);
        expect(response.body.error).toMatchObject({ code: 'generation_cancelled', message: 'Generation was cancelled.' });
        expect(getGenerationJob(options.id, 'alice')).toBeNull();
    });

    it('waits for another worker to finish a save and rejects its newer revision', async () => {
        const { preparation, request, options, filePath } = await makeSource();
        const storageUrl = pathToFileURL(path.resolve('src/chat-storage.js')).href;
        const sqliteUrl = pathToFileURL(path.resolve('src/sqlite-manager.js')).href;
        const child = spawn(process.execPath, ['--input-type=module', '--eval', `
            const { withChatSaveLock } = await import(${JSON.stringify(storageUrl)});
            const { loadDb, getMessages, setMessages } = await import(${JSON.stringify(sqliteUrl)});
            await withChatSaveLock(process.env.TEST_CHAT_PATH, async () => {
                const release = new Promise(resolve => process.stdin.once('data', resolve));
                process.stdout.write('locked');
                await release;
                const db = await loadDb(process.env.TEST_CHAT_PATH);
                const messages = getMessages(db);
                messages[0].chat_revision++;
                setMessages(db, messages);
                db.close();
            });
            process.stdin.destroy();
        `], { env: { ...process.env, TEST_CHAT_PATH: filePath }, stdio: ['pipe', 'pipe', 'pipe'] });
        let stderr = '';
        child.stderr.on('data', chunk => { stderr += chunk; });
        const finished = new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('exit', code => code === 0 ? resolve() : reject(new Error(stderr)));
        });
        await Promise.race([new Promise(resolve => child.stdout.once('data', resolve)), finished.then(() => { throw new Error('Worker exited before locking'); })]);
        const admission = admitGenerationSnapshot(request, preparation, options);
        const rejected = expect(admission).rejects.toMatchObject({ status: 409, code: 'generation_source_changed' });
        expect(getGenerationJob(options.id, 'alice')).toBeNull();
        child.stdin.write('release');
        await Promise.all([finished, rejected]);
        expect(getGenerationJob(options.id, 'alice')).toBeNull();
    });

    it('another worker replays admission without reading or owning the sensitive snapshot', async () => {
        const { preparation, request, options } = await makeSource();
        await admitGenerationSnapshot(request, preparation, options);
        const endpointUrl = pathToFileURL(path.resolve('src/endpoints/backends/chat-completions.js')).href;
        const utilUrl = pathToFileURL(path.resolve('src/util.js')).href;
        const storeUrl = pathToFileURL(path.resolve('src/generation-job-store.js')).href;
        const child = spawn(process.execPath, ['--input-type=module', '--eval', `
            globalThis.DATA_ROOT = process.env.TEST_DATA_ROOT;
            const { setConfigFilePath } = await import(${JSON.stringify(utilUrl)});
            setConfigFilePath(${JSON.stringify(CONFIG_PATH)});
            const { admitGenerationSnapshot } = await import(${JSON.stringify(endpointUrl)});
            const result = await admitGenerationSnapshot({}, {}, JSON.parse(process.env.TEST_JOB_OPTIONS), {
                readSnapshot() { throw new Error('Replay must not read the source'); },
            });
            const { closeGenerationJobStore } = await import(${JSON.stringify(storeUrl)});
            closeGenerationJobStore();
            process.stdout.write(JSON.stringify({ created: result.created, snapshotPresent: Boolean(result.snapshot) }));
        `], { env: { ...process.env, TEST_DATA_ROOT: dataRoot, TEST_JOB_OPTIONS: JSON.stringify(options) }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '';
        let stderr = '';
        child.stdout.on('data', chunk => { output += chunk; });
        child.stderr.on('data', chunk => { stderr += chunk; });
        await new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('close', code => code === 0 ? resolve() : reject(new Error(stderr)));
        });
        expect(JSON.parse(output)).toEqual({ created: false, snapshotPresent: false });
    });

    it.each([
        ['generation_cancelled', 409, 'Generation was cancelled.'],
        ['generation_user_limit_reached', 429, 'Your generation queue is full. Wait for an existing generation to finish and try again.'],
        ['generation_queue_full', 503, 'The generation queue is full. Please try again later.'],
    ])('preserves %s with a fixed content-free message', async (code, status, message) => {
        const response = new MockResponse();
        await createGeneration({
            body: { generation_id: '33333333-3333-4333-8333-333333333333' },
            activeSessionOperation: { assertAllowed: () => { throw Object.assign(new Error('synthetic-sensitive-error'), { code, status }); } },
        }, response);
        expect(response.statusCode).toBe(status);
        expect(response.body.error).toMatchObject({ code, message, stage: 'generation_admission' });
        expect(JSON.stringify(response.body)).not.toContain('synthetic-sensitive-error');
        if (status === 503) expect(response.headers.get('retry-after')).toBe('1');
    });

    it('rejects mismatched retry ownership and returns content-free admission errors', async () => {
        const { preparation, request, options } = await makeSource();
        await admitGenerationSnapshot(request, preparation, options);
        await expect(admitGenerationSnapshot(request, preparation, { ...options, userHandle: 'bob' })).rejects.toMatchObject({ status: 409 });
        await expect(admitGenerationSnapshot(request, preparation, { ...options, requestFingerprint: 'different' })).rejects.toMatchObject({ status: 409 });
        const response = new MockResponse();
        await createGeneration({ ...request, activeSessionOperation: { assertAllowed: () => { throw Object.assign(new Error('synthetic-sensitive-error'), { status: 503 }); } }, body: { generation_id: options.id, preparation: makePreparation() } }, response);
        expect(response.statusCode).toBe(503);
        expect(JSON.stringify(response.body).includes('synthetic-sensitive-error')).toBe(false);
        expect(response.body.error.code).toBe('generation_admission_failed');
    });
});
