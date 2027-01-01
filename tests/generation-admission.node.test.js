import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { materializeSwipeGenerationTarget, validateSwipeGenerationTarget } from '../public/scripts/chat-identities.js';
import { reportGenerationCancellation } from '../public/scripts/generation-recovery.js';

const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
const extensions = fs.readFileSync(new URL('../public/scripts/extensions.js', import.meta.url), 'utf8');
const openai = fs.readFileSync(new URL('../public/scripts/openai.js', import.meta.url), 'utf8');
const transport = fs.readFileSync(new URL('../public/scripts/generation-transport.js', import.meta.url), 'utf8');
const presets = fs.readFileSync(new URL('../public/scripts/world-info-locks.js', import.meta.url), 'utf8');

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

function section(source, start, end) {
    source = source.replace(/\r\n/g, '\n');
    const from = source.indexOf(start);
    const to = source.indexOf(end, from);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to).replaceAll('export ', '');
}

function makeContext() {
    const timers = new Map();
    let timerId = 0;
    const source = { generationType: 'normal', expectedRevision: 3, anchorMessageUuid: 'anchor', chatRef: { type: 'group', chatId: 'chat' } };
    const context = vm.createContext({
        Promise, structuredClone, AbortController, Response, JSON, DOMException,
        pendingGenerationAdmissions: new Map(), toastr: { info() {}, clear() {} },
        console: { debug() {}, warn() {} },
        CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed', DEFERRED: 'deferred' },
        isChatSynchronized: () => true,
        chatRevisionOperationQueue: Promise.resolve(),
        chat_metadata: {}, chat: [{ mes: 'original tail' }], generationPreparationMetadata: new WeakMap(),
        t: (strings, ...values) => strings.reduce((text, part, i) => text + part + (values[i] ?? ''), ''),
        reportGenerationCancellation: (id, reason, options) => reportGenerationCancellation(id, reason, { ...options, notify() {} }),
        setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
        clearTimeout: id => timers.delete(id),
        debounce_timeout: { relaxed: 1000 },
        getActiveChatRevisionKey: () => 'chat',
        getServerGenerationSource: () => {
            const captured = structuredClone(source);
            context.generationPreparationMetadata.set(captured, JSON.stringify([context.chat_metadata, context.chat.at(-1)]));
            return captured;
        },
        getContext: () => ({ chatId: 'chat', saveMetadata: () => context.queueChatRevisionOperation(() => { source.expectedRevision++; return 'saved'; }) }),
    });
    vm.runInContext(transport.replaceAll('export ', ''), context);
    const retryTransport = context.retryGenerationTransport;
    context.retryGenerationTransport = (operation, options) => retryTransport(operation, { ...options, retryWindowMs: 0 });
    context.generationPreparationMetadata.set(source, JSON.stringify([context.chat_metadata, context.chat.at(-1)]));
    vm.runInContext(section(extensions, 'let saveMetadataTimeout =', '/**\n * Provides an ability'), context);
    vm.runInContext(section(script, 'export function queueChatRevisionOperation(', 'function getSyncCurrentChatCooldownSeconds('), context);
    context.flushDebouncedChatSave = async () => {
        const result = await context.flushDebouncedMetadataSave();
        await vm.runInContext('chatRevisionOperationQueue', context);
        return result;
    };
    return { context, source, timers, retryTransport };
}

test('admission retries the exact request across a lost acknowledgement and releases saves between attempts', async () => {
    const { context, source, retryTransport } = makeContext();
    context.retryGenerationTransport = retryTransport;
    const bodies = [];
    let saved = false;
    Object.assign(context, {
        uuidv4: () => 'synthetic-nonce', getRequestHeaders: () => ({}),
        generationRetryDelay: async () => {
            await context.queueChatRevisionOperation(() => { saved = true; source.expectedRevision++; });
        },
        fetch: async (_url, options) => {
            bodies.push(options.body);
            if (bodies.length === 1) throw new TypeError('synthetic lost acknowledgement');
            assert.equal(saved, true);
            return Response.json({ id: 'job', snapshot_admitted: true, accepted_revision: 3 });
        },
    });
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    const result = await context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } });
    assert.equal(result.ok, true);
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0], bodies[1]);
    assert.equal(JSON.parse(bodies[1]).preparation.source.expectedRevision, 3);
    assert.equal(context.pendingGenerationAdmissions.size, 0);
});

test('Stop during admission backoff prevents another start request', async () => {
    const { context, source, retryTransport } = makeContext();
    context.retryGenerationTransport = retryTransport;
    const controller = new AbortController();
    let requests = 0;
    Object.assign(context, {
        uuidv4: () => 'nonce', getRequestHeaders: () => ({}),
        generationRetryDelay: async () => { controller.abort(Object.assign(new Error(), { name: 'AbortError', generationCancellationCode: 'USER_STOP' })); },
        cancelGenerationWithConfirmation: async () => true,
        fetch: async () => { requests++; throw new TypeError('synthetic network failure'); },
    });
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    await assert.rejects(context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } }, null, controller.signal), { name: 'AbortError' });
    assert.equal(requests, 1);
    assert.equal(context.pendingGenerationAdmissions.size, 0);
});

test('manual startup recovery reuses the captured request after the automatic budget expires', async () => {
    const { context, source } = makeContext();
    const bodies = [];
    Object.assign(context, {
        uuidv4: () => 'nonce', getRequestHeaders: () => ({}),
        fetch: async (_url, options) => {
            bodies.push(options.body);
            if (bodies.length === 1) throw new TypeError('synthetic offline');
            return Response.json({ id: 'job', snapshot_admitted: true, accepted_revision: 3 });
        },
    });
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    await assert.rejects(context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } }), /START_CONNECTION/);
    source.expectedRevision++;
    assert.equal((await context.createDetachedGeneration('/generations', 'job', null)).ok, true);
    assert.equal(bodies[0], bodies[1]);
    assert.equal(context.pendingGenerationAdmissions.size, 0);
});

test('non-streaming polling recovers a stalled response body and retains the same job', async () => {
    const { context, timers, retryTransport } = makeContext();
    context.retryGenerationTransport = retryTransport;
    const entered = deferred();
    const urls = [];
    const googleRetries = [];
    Object.assign(context, {
        getRequestHeaders: () => ({}), generationRetryDelay: async () => {},
        fetch: async (url, { signal }) => {
            urls.push(url);
            if (urls.length === 1) {
                entered.resolve();
                return new Response(new ReadableStream({ start(controller) {
                    signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
                } }));
            }
            return Response.json(urls.length === 2 ? { id: 'job', state: 'running' } : { choices: [] }, { status: urls.length === 2 ? 202 : 200 });
        },
    });
    vm.runInContext(section(openai, 'async function waitForGenerationResult(', '/**\n * Extracts the reply'), context);
    const result = context.waitForGenerationResult('job', new AbortController().signal, undefined, undefined, value => googleRetries.push(value));
    await entered.promise;
    [...timers.values()][0]();
    assert.equal((await result).status, 200);
    assert.deepEqual(urls, Array(3).fill('/api/backends/chat-completions/generations/job/result'));
    assert.deepEqual(googleRetries, [undefined]);
    assert.equal(timers.size, 0);
});

test('a deferred Google result stops polling and returns control to recovery', async () => {
    const { context } = makeContext();
    const urls = [];
    const job = { state: 'deferred', google: { status: 'in_progress', canCheck: true } };
    context.getRequestHeaders = () => ({});
    context.generationRetryDelay = () => assert.fail('Deferred jobs must not wait for another poll');
    context.fetch = async url => {
        urls.push(url);
        return url.endsWith('/result')
            ? Response.json(job, { status: 409 })
            : Response.json({ id: 'job', ...job });
    };
    vm.runInContext(section(openai, 'async function waitForGenerationResult(', '/**\n * Extracts the reply'), context);
    await assert.rejects(context.waitForGenerationResult('job', new AbortController().signal), {
        message: 'Recovery paused. Google may still be generating and billing.',
        generationRecoveryAvailable: true, generationId: 'job', retryable: false,
    });
    assert.deepEqual(urls, ['/api/backends/chat-completions/generations/job/result', '/api/backends/chat-completions/generations/job']);
});

test('a confirmed provider failure is returned without another result attempt or a new generation', async () => {
    const { context, retryTransport } = makeContext();
    context.retryGenerationTransport = retryTransport;
    const urls = [];
    Object.assign(context, {
        getRequestHeaders: () => ({}),
        fetch: async url => {
            urls.push(url);
            return url.endsWith('/result')
                ? Response.json({ error: { message: 'Synthetic provider failure' } }, { status: 502 })
                : Response.json({ id: 'job', state: 'failed' });
        },
    });
    vm.runInContext(section(openai, 'async function waitForGenerationResult(', '/**\n * Extracts the reply'), context);
    const result = await context.waitForGenerationResult('job', new AbortController().signal);
    assert.equal(result.status, 502);
    assert.deepEqual(urls, ['/api/backends/chat-completions/generations/job/result', '/api/backends/chat-completions/generations/job']);
});

test('Generate bypasses the ping and reaches group generation, with Stop releasing the UI', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const entered = deferred();
    const requests = [];
    const errors = [];
    let preflight = false;
    let completed = false;
    let audioStopped = false;
    const messages = [{ mes: 'Synthetic existing message', is_user: true }];
    const context = vm.createContext({
        setTimeout, clearTimeout, AbortController, AbortSignal,
        isChatSynchronized: () => true, resumeChatRecovery() {},
        selected_group: 'synthetic-group', is_group_generating: false,
        isCurrentCharacterChatTemporary: () => false, hideSwipeButtons() {},
        generateGroupWrapper: (_dryRun, _type, { signal }) => new Promise((_resolve, reject) => {
            entered.resolve();
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
        console: { log() {}, error() {} },
        chat: structuredClone(messages), chat_metadata: {}, this_chid: 0,
        is_send_press: false, foregroundGenerationPromise: null, foregroundGenerationId: '',
        streamingProcessor: null, abortController: null,
        t: strings => strings.join(''), toastr: { error: message => errors.push(message) },
        takeDeferredTemporaryGenerationAttempt: () => null,
        createTemporaryGenerationAttempt: () => null,
        finalizeTemporaryGenerationAttempt: async () => {},
        setGenerationPreflightIndicator: value => { preflight = value; },
        foregroundGenerationReadiness: { notify() {} },
        beginMobileBackgroundAudioGeneration: () => () => { audioStopped = true; },
        enforceChatCompletionsOnlyMode() {}, blockIfEditing: () => false,
        setGenerationProgress() {}, activateSendButtons() {}, flushEphemeralStoppingStrings() {},
        waitForCurrentConnectionProfileTransition: async () => {},
        waitForWorldInfoPreset: async () => {},
        flushDebouncedChatSave: async () => 'saved', CHAT_SAVE_RESULT: { SAVED: 'saved' },
        unshallowCharacter: async () => {}, eventSource: { emit: async () => {} }, event_types: {},
        isDirtyingForegroundGeneration: () => true, hideStopButton() {},
        getRequestHeaders: () => ({}),
        fetch: (url, options) => {
            requests.push({ url, signal: options.signal });
            throw new Error('Generate must not ping the server.');
        },
    });
    // Execute complete production functions; only browser/services are stubbed.
    vm.runInContext(section(script, 'function canProceedAfterChatSave(', 'export async function queueGenerationAdmission('), context);
    vm.runInContext(section(script, 'async function generateInternal(', 'function getGenerationRecoveryChatIdentity('), context);
    vm.runInContext(section(script, 'export async function Generate(', 'export function getNextMessageId('), context);
    vm.runInContext(section(script, 'export async function pingServer()', 'function showStorageCheckWarning('), context);
    const result = context.Generate('normal').then(
        value => { completed = true; return value; },
        error => { completed = true; return error; },
    );
    try {
        await entered.promise;
        t.mock.timers.tick(120_000);
        await Promise.resolve();
        assert.equal(completed, false);
        assert.equal(context.is_send_press, true);
        assert.equal(preflight, true);
        assert.ok(context.foregroundGenerationPromise);
        assert.equal(audioStopped, false);
        assert.deepEqual(context.chat, messages);
        assert.deepEqual(errors, []);
        assert.deepEqual(requests, []);

        assert.equal(context.stopGeneration(), true);
        assert.equal(context.abortController.signal.aborted, true);
        await result;
        assert.equal(completed, true);
        assert.equal(context.is_send_press, false);
        assert.equal(preflight, false);
        assert.equal(requests.length, 0);
    } finally {
        context.abortController?.abort();
        await result;
    }
    assert.equal((await result).name, 'AbortError');
    assert.equal(context.is_send_press, false);
    assert.equal(preflight, false);
    assert.equal(context.foregroundGenerationPromise, null);
    assert.equal(audioStopped, true);
    assert.deepEqual(context.chat, messages);
});

test('admission errors display fixed specific messages without exposing response content', () => {
    const context = vm.createContext({
        t: strings => strings.join(''), translate: value => value,
        checkQuotaError() {}, checkModerationError() {},
        formatProviderErrorMessage: error => error.message,
        toastr: { error() {} },
    });
    vm.runInContext(section(openai, 'function isGoogle503(', 'function formatProviderErrorMessage(')
        + section(openai, 'export function tryParseStreamingError(', 'function getResponseErrorMessage('), context);
    for (const [code, message] of [
        ['generation_cancelled', 'Generation was cancelled.'],
        ['generation_user_limit_reached', 'Your generation queue is full. Wait for an existing generation to finish and try again.'],
        ['generation_queue_full', 'The generation queue is full. Please try again later.'],
        ['unknown', 'Generation could not start. Check the chat and try again.'],
    ]) {
        assert.throws(() => context.tryParseStreamingError({ status: 409 }, JSON.stringify({
            error: { code, stage: 'generation_admission', message: 'synthetic-sensitive-error' },
        })), error => error.message === message);
    }
});

test('a save requested during a new swipe waits through generation preflight and provider admission', async () => {
    const { context, source, timers } = makeContext();
    source.generationType = 'swipe';
    const message = context.chat[0];
    Object.assign(message, { swipe_id: 0, swipes: [message.mes], swipe_info: [{}] });
    const swipeTarget = { messageId: 0, messageRef: message, previousSwipeId: 0, swipeId: 1, swipeUuid: '11111111-1111-4111-8111-111111111111' };
    const writes = [];
    Object.assign(context, {
        SWIPE_STATE: { SWIPING: 1, NONE: 0 }, swipeState: 0, chatSaveTimeout: null,
        chatSaveDirty: false, chatSaveQueuePromise: null, chatSaveQueueTimer: null, chatSaveRequestOptions: {},
        chatSaveDeferredForSwipeGeneration: false, CHAT_SAVE_QUEUE_COALESCE_TIMEOUT: 1,
        isPendingStreamingSqliteMutationActive: () => false, waitForPendingStreamingSqliteMutation: async () => {},
        flushPendingSqliteMessageUpdateSave: async () => 'saved',
        saveChatOnce: async () => { writes.push(message.mes); return 'saved'; },
        console: { log() {}, debug() {} }, enforceChatCompletionsOnlyMode() {}, blockIfEditing: () => false,
        setGenerationProgress() {}, unblockGeneration() {}, ensureSwipes() {}, validateSwipeGenerationTarget,
        waitForCurrentConnectionProfileTransition: async () => {}, waitForWorldInfoPreset: async () => {},
        unshallowCharacter: async () => {}, this_chid: 0, eventSource: { emit() {} }, event_types: {},
        uuidv4: () => 'nonce', getRequestHeaders: () => ({}),
        fetch: async url => url === '/generations'
            ? Response.json({ id: 'job', snapshot_admitted: true, accepted_revision: 3 })
            : Response.json({ choices: [{ message: { content: 'completed swipe' } }] }),
    });
    context.toastr.error = () => {};
    vm.runInContext(section(script, 'async function drainChatSaveQueue()', '/**\n * Saves the chat to the server.'), context);
    vm.runInContext(section(script, 'function hasPendingDebouncedChatSave()', 'export async function clearChat('), context);
    vm.runInContext(section(script, 'function validateSwipeTarget(', 'function ensureSwipeTargetSlot('), context);
    vm.runInContext(section(script, 'async function generateInternal(', '    const isImpersonate =') + 'return true; }', context);
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    vm.runInContext(section(openai, 'async function waitForGenerationResult(', '/**\n * Extracts the reply'), context);

    assert.equal(await context.flushDebouncedChatSave(), 'saved');
    context.swipeState = 1;
    // A group member draft Quick Reply can await /forcesave before the member's Generate call.
    const hookSave = context.saveChatConditional();
    timers.get(context.chatSaveQueueTimer)();
    assert.equal(await hookSave, 'deferred');
    assert.equal(await context.flushDebouncedChatSave(), 'deferred');
    assert.equal(await context.generateInternal('swipe', { swipeTarget }), true);
    const generationSource = context.getServerGenerationSource();
    await assert.rejects(context.queueGenerationAdmission({ ...generationSource, generationType: 'normal' }, assert.fail), /could not be saved/);
    // A metadata save using the same queue must not hide a failed message update.
    const flushMetadata = context.flushDebouncedMetadataSave;
    context.flushDebouncedMetadataSave = () => context.saveChatConditional({ immediate: true });
    context.flushPendingSqliteMessageUpdateSave = async () => 'failed';
    await assert.rejects(context.queueGenerationAdmission(generationSource, assert.fail), /could not be saved/);
    context.flushPendingSqliteMessageUpdateSave = async () => 'saved';
    assert.equal(await context.generateInternal('swipe', { swipeTarget }), true);
    context.flushDebouncedMetadataSave = flushMetadata;
    await context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource } });
    const response = await context.waitForGenerationResult('job', new AbortController().signal);
    assert.deepEqual(writes, []);
    assert.equal(context.chatSaveDirty, true);
    assert.equal(materializeSwipeGenerationTarget(message, swipeTarget).ok, true);
    message.mes = message.swipes[1] = (await response.json()).choices[0].message.content;
    context.swipeState = 0;
    context.resumeChatSaveAfterSwipeGeneration();
    await context.chatSaveQueuePromise;
    assert.deepEqual(writes, ['completed swipe']);
});

test('deferred metadata precedes admission, and later saves wait only for snapshot acknowledgement', async () => {
    const { context, source } = makeContext();
    const original = context.getServerGenerationSource();
    context.saveMetadataDebounced();
    const entered = deferred();
    const acknowledged = deferred();
    const admission = context.queueGenerationAdmission(original, current => {
        assert.equal(current.expectedRevision, 4);
        entered.resolve();
        return acknowledged.promise;
    });
    await entered.promise;
    let saved = false;
    const laterSave = context.queueChatRevisionOperation(() => { saved = true; source.expectedRevision++; });
    await Promise.resolve();
    assert.equal(saved, false);
    acknowledged.resolve('admitted');
    assert.equal(await admission, 'admitted');
    await laterSave;
    assert.equal(saved, true);
    assert.equal(source.expectedRevision, 5);
});

test('in-flight metadata and newly scheduled metadata both finish, while failures remain retryable', async () => {
    const { context, timers } = makeContext();
    const first = deferred();
    let calls = 0;
    context.getContext = () => ({ chatId: 'chat', saveMetadata: () => ++calls === 1 ? first.promise : 'saved' });
    context.saveMetadataDebounced();
    [...timers.values()][0]();
    await Promise.resolve();
    context.saveMetadataDebounced();
    const flushed = context.flushDebouncedMetadataSave();
    first.resolve('saved');
    assert.equal(await flushed, 'saved');
    assert.equal(calls, 2);
    let fail = true;
    context.getContext = () => ({ chatId: 'chat', saveMetadata: () => fail ? 'failed' : 'saved' });
    context.saveMetadataDebounced();
    assert.equal(await context.flushDebouncedMetadataSave(), 'failed');
    fail = false;
    assert.equal(await context.flushDebouncedMetadataSave(), 'saved');
});

test('a metadata timer firing during chat recovery retains work until it can be saved or discarded', async () => {
    const { context, timers } = makeContext();
    let synchronized = true;
    let writes = 0;
    context.isChatSynchronized = () => synchronized;
    context.getContext = () => ({ chatId: 'chat', saveMetadata: () => { writes++; return 'saved'; } });
    context.saveMetadataDebounced();
    synchronized = false;
    [...timers.values()][0]();
    assert.equal(await context.flushDebouncedMetadataSave(), 'failed');
    assert.equal(writes, 0);
    assert.equal(context.hasPendingMetadataSave(), true);
    synchronized = true;
    assert.equal(await context.flushDebouncedMetadataSave(), 'saved');
    assert.equal(writes, 1);
    assert.equal(context.hasPendingMetadataSave(), false);
});

test('failed saves, changed anchors, cancellation and admission errors never strand the queue', async () => {
    for (const mode of ['save', 'anchor', 'cancel', 'admission', 'chat']) {
        const { context, source } = makeContext();
        const original = context.getServerGenerationSource();
        const controller = new AbortController();
        let called = false;
        if (mode === 'save') context.flushDebouncedChatSave = async () => 'failed';
        if (mode === 'anchor') source.anchorMessageUuid = 'changed';
        if (mode === 'cancel') controller.abort();
        if (mode === 'chat') context.flushDebouncedChatSave = async () => { context.getActiveChatRevisionKey = () => 'other'; return 'saved'; };
        await assert.rejects(context.queueGenerationAdmission(original, () => {
            called = true;
            throw new Error('Rejected');
        }, controller.signal));
        assert.equal(called, mode === 'admission');
        assert.equal(await context.queueChatRevisionOperation(() => 'released'), 'released');
    }
});

test('exhausted or invalid admission acknowledgements release the save queue without cancellation', async () => {
    const { context, source } = makeContext();
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    context.uuidv4 = () => 'nonce';
    context.getRequestHeaders = () => ({});
    const cancelled = [];
    context.cancelGenerationWithConfirmation = id => { cancelled.push(id); return new Promise(() => {}); };
    const bodies = [];
    context.fetch = async (_url, options) => {
        bodies.push(options.body);
        if (bodies.length === 1) throw new Error('Lost acknowledgement');
        return Response.json({ id: 'job', snapshot_admitted: true, accepted_revision: 3 });
    };
    await assert.rejects(context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } }), /START_CONNECTION/);
    assert.equal(bodies.length, 1);
    assert.equal(await context.queueChatRevisionOperation(() => 'saved'), 'saved');
    const requests = [];
    context.fetch = async url => { requests.push(url); return Response.json({ id: 'job' }); };
    await assert.rejects(context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } }), /START_NOT_ADMITTED/);
    assert.deepEqual(requests, ['/generations']);
    assert.deepEqual(cancelled, []);
});

test('Stop aborts admission immediately without waiting for cancellation, and failed preparation leaves no recovery record', async () => {
    const { context, source } = makeContext();
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    const controller = new AbortController();
    const requests = [];
    let recoveries = 0;
    let cancellations = 0;
    Object.assign(context, {
        uuidv4: () => 'nonce', getRequestHeaders: () => ({}), delay: async () => {},
        savePendingGeneration: () => recoveries++,
        cancelGenerationWithConfirmation: () => { cancellations++; return new Promise(() => {}); },
        fetch: async (url, options) => {
            requests.push({ url, body: options.body });
            if (requests.length === 1) { controller.abort({ generationCancellationCode: 'USER_STOP' }); throw new Error('Connection lost'); }
            return Response.json({ id: 'job', snapshot_admitted: true, accepted_revision: 3 });
        },
    });
    await assert.rejects(context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } }, {}, controller.signal));
    assert.equal(recoveries, 1);
    assert.equal(requests.length, 1);
    assert.equal(cancellations, 1);
    assert.equal(await context.queueChatRevisionOperation(() => 'saved'), 'saved');
    context.flushDebouncedChatSave = async () => 'failed';
    await assert.rejects(context.createDetachedGeneration('/generations', 'other', { prompt_context: { generationSource: source } }, {}));
    assert.equal(recoveries, 1);
});

test('a metadata change during preparation cannot be relabelled with a newer revision', async () => {
    const { context, source } = makeContext();
    const original = context.getServerGenerationSource();
    context.flushDebouncedChatSave = async () => {
        context.chat_metadata.world_info = 'synthetic-new-book';
        source.expectedRevision++;
        return 'saved';
    };
    let admitted = false;
    await assert.rejects(context.queueGenerationAdmission(original, () => { admitted = true; }), /chat changed/);
    assert.equal(admitted, false);
});

test('an admission with no response releases queued saves and preserves recovery without cancellation', async () => {
    const { context, source, timers } = makeContext();
    vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
    const started = deferred();
    let cancellations = 0;
    let savedRecovery;
    Object.assign(context, {
        uuidv4: () => 'nonce', getRequestHeaders: () => ({}),
        savePendingGeneration: record => { savedRecovery = record; },
        cancelGenerationWithConfirmation: () => { cancellations++; return new Promise(() => {}); },
        fetch: (_url, { signal }) => new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            started.resolve();
        }),
    });
    const admission = context.createDetachedGeneration('/generations', 'job', { prompt_context: { generationSource: source } }, { anchorMessageUuid: 'synthetic-anchor' });
    const rejected = assert.rejects(admission, error => error.generationCancellationCode === 'START_TIMEOUT'
        && error.generationRecoveryAvailable === true && error.generationId === 'job'
        && !error.message.includes('Cancellation requested'));
    await started.promise;
    const laterSave = context.queueChatRevisionOperation(() => 'saved');
    [...timers.values()][0]();
    await rejected;
    assert.equal(await laterSave, 'saved');
    assert.equal(cancellations, 0);
    assert.equal(savedRecovery.generationId, 'job');
    assert.equal(savedRecovery.anchorMessageUuid, 'synthetic-anchor');
    assert.equal(savedRecovery.state, 'queued');
});

test('startup cancellation diagnostics distinguish transport and acknowledgement failures without exposing content', async () => {
    const cases = [
        ['START_CONNECTION', () => { throw new Error('synthetic-private-sentinel'); }],
        ['START_INVALID_REPLY', () => new Response('synthetic-private-sentinel')],
        ['START_INVALID_REPLY', () => Response.json([])],
        ['START_ID_MISMATCH', () => Response.json({ id: 'synthetic-private-sentinel', snapshot_admitted: false, accepted_revision: -1 })],
        ['START_NOT_ADMITTED', id => Response.json({ id, accepted_revision: -1 })],
        ['START_REVISION_MISMATCH', id => Response.json({ id, snapshot_admitted: true, accepted_revision: -1 })],
        ...[408, 500, 502, 503, 504].map(status => [status === 408 ? 'START_HTTP_408' : 'START_HTTP_5XX', () => new Response('synthetic-private-sentinel', { status }), status]),
    ];
    for (const [index, [code, response]] of cases.entries()) {
        const { context, source } = makeContext();
        const id = `classification-${index}`;
        let cancellations = 0;
        let savedRecovery;
        Object.assign(context, {
            uuidv4: () => 'nonce', getRequestHeaders: () => ({}),
            savePendingGeneration: record => { savedRecovery = record; },
            cancelGenerationWithConfirmation: () => { cancellations++; return Promise.resolve(true); },
            fetch: async () => response(id),
        });
        vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
        let error;
        await assert.rejects(context.createDetachedGeneration('/generations', id, { prompt_context: { generationSource: source } }, { anchorMessageUuid: 'synthetic-anchor' }), caught => { error = caught; return true; });
        assert.equal(error.generationCancellationCode, code);
        assert.equal(error.generationCancellationReported, true);
        assert.equal(error.message.includes('synthetic-private-sentinel'), false);
        const recoveryPending = ['START_CONNECTION', 'START_HTTP_408', 'START_HTTP_5XX', 'START_INVALID_REPLY', 'START_NOT_ADMITTED'].includes(code);
        assert.equal(cancellations, recoveryPending ? 0 : 1);
        if (recoveryPending) {
            assert.equal(error.generationRecoveryAvailable, true);
            assert.equal(error.generationId, id);
            assert.equal(savedRecovery.generationId, id);
            assert.equal(savedRecovery.anchorMessageUuid, 'synthetic-anchor');
            assert.equal(savedRecovery.state, 'queued');
            assert.equal(error.message.includes('Cancellation requested'), false);
        }
        assert.equal(await context.queueChatRevisionOperation(() => 'released'), 'released');
    }
});

test('parent abort reasons win startup timeout classification and parked delivery remains silent', async () => {
    for (const reason of [
        { generationCancellationCode: 'SESSION_LOCKED' },
        { generationCancellationCode: 'SCRIPT_STOP' },
        { generationCancellationCode: 'USER_STOP' },
        { generationCancellationCode: 'APPLICATION_ABORT' },
        { generationParked: true },
        { generationParked: 'session_locked' },
    ]) {
        const { context, source, timers } = makeContext();
        const controller = new AbortController();
        const notifications = [];
        let cancellations = 0;
        const code = reason.generationCancellationCode;
        const parked = Boolean(reason.generationParked);
        const id = `precedence-${code ?? reason.generationParked}`;
        Object.assign(context, {
            uuidv4: () => 'nonce', getRequestHeaders: () => ({}),
            reportGenerationCancellation: (id, reason, options) => reportGenerationCancellation(id, reason, { ...options, notify: text => notifications.push(text) }),
            cancelGenerationWithConfirmation: () => { cancellations++; return Promise.resolve(true); },
            fetch: async () => {
                [...timers.values()].at(-1)();
                controller.abort(reason);
                throw new Error('synthetic-private-sentinel');
            },
        });
        vm.runInContext(section(openai, 'async function createDetachedGeneration(', '/** Bridges a reload'), context);
        await assert.rejects(context.createDetachedGeneration('/generations', id, { prompt_context: { generationSource: source } }, null, controller.signal), error => error === reason);
        assert.equal(cancellations, parked ? 0 : 1);
        assert.equal(context.pendingGenerationAdmissions.has(id), parked);
        assert.equal(notifications.length, parked || code === 'USER_STOP' ? 0 : 1);
        if (notifications.length) assert.ok(notifications[0].startsWith(`[${code}]`));
    }
});

test('preset readiness awaits loading and rejects stale context completion', async () => {
    const { context } = makeContext();
    const refreshed = deferred();
    let current = 'first';
    let applied = 0;
    Object.assign(context, {
        getPresetContextKey: () => current,
        refreshStandaloneUniverses: () => refreshed.promise,
        getContextLock: () => 'locked', findPreset: () => ({ name: 'locked' }),
        getPresetEligibleNames: () => [], applyWorldInfoPresetSelection: () => applied++,
        settings: {}, saveSettingsDebounced() {}, renderPresetSelect() {}, showNotification() {},
    });
    vm.runInContext('let contextRefreshTimer = null; let contextRefreshPromise = Promise.resolve(true); let presetApplicationPromise = Promise.resolve(true); let presetApplicationVersion = 0; let presetReadinessFailed = false;'
        + section(presets, 'function activatePreset(', 'function makeCheckbox('), context);
    context.scheduleContextRefresh();
    const ready = context.waitForWorldInfoPreset();
    assert.equal(applied, 0);
    refreshed.resolve(true);
    await ready;
    assert.equal(applied, 1);
    const second = deferred();
    context.refreshStandaloneUniverses = () => second.promise;
    context.scheduleContextRefresh();
    const stale = context.waitForWorldInfoPreset();
    current = 'second';
    second.resolve(true);
    await assert.rejects(stale, /chat changed/);
    assert.equal(applied, 1);
});

test('same-identity tail edits cannot adopt a newer revision with stale continuation text', async () => {
    const { context, source } = makeContext();
    const original = context.getServerGenerationSource();
    context.chat[0].mes = 'edited tail';
    source.expectedRevision++;
    let admitted = false;
    await assert.rejects(context.queueGenerationAdmission(original, () => { admitted = true; }), /chat changed/);
    assert.equal(admitted, false);
    assert.equal(await context.queueChatRevisionOperation(() => 'released'), 'released');
});

test('a missing locked preset falls back to no preset without blocking generation', async () => {
    const { context } = makeContext();
    const warnings = [];
    const errors = [];
    let renders = 0;
    let current = 'previous-chat';
    let selectedNames;
    Object.assign(context, {
        getPresetContextKey: () => current,
        getContextLock: () => 'synthetic-missing-preset', findPreset: () => null,
        refreshStandaloneUniverses: async () => true,
        getPresetEligibleNames: preset => preset?.worldList || [],
        applyWorldInfoPresetSelection: names => { selectedNames = names; },
        settings: {}, saveSettingsDebounced() {},
        renderPresetSelect: () => renders++,
        showNotification: (message, level) => warnings.push({ message, level }),
        toastr: { warning: message => warnings.push({ message, level: 'warning' }), error: message => errors.push(message) },
    });
    vm.runInContext('let contextRefreshTimer = null; let contextRefreshPromise = Promise.resolve(true); let presetApplicationPromise = Promise.resolve(true); let presetApplicationVersion = 0; let presetReadinessFailed = false;'
        + section(presets, 'function activatePreset(', 'function makeCheckbox('), context);
    await context.activatePreset({ name: 'previous', worldList: ['synthetic-previous-book'] }, { skipLockPrompt: true });
    current = 'current-chat';
    context.scheduleContextRefresh();
    await context.waitForWorldInfoPreset();
    await context.waitForWorldInfoPreset();
    assert.equal(context.settings.presetName, '');
    assert.deepEqual(selectedNames, []);
    assert.equal(renders, 2);
    assert.deepEqual(warnings, [{ message: 'The locked World Info preset no longer exists. Trying the default preset instead.', level: 'warning' }]);
    assert.deepEqual(errors, []);

    context.findPreset = () => ({ name: 'synthetic-missing-preset', worldList: ['synthetic-restored-book'] });
    context.scheduleContextRefresh();
    await context.waitForWorldInfoPreset();
    assert.equal(context.settings.presetName, 'synthetic-missing-preset');
    assert.deepEqual(selectedNames, ['synthetic-restored-book']);
});

test('a missing lock warns and waits for the default preset, retrying failed fallback application', async () => {
    const { context } = makeContext();
    const refreshed = deferred();
    const warnings = [];
    let available = false;
    let selectedNames = ['synthetic-previous-book'];
    Object.assign(context, {
        getPresetContextKey: () => 'current-chat',
        getContextLock: () => 'synthetic-missing-preset',
        findPreset: name => available && name === 'default' ? { name, worldList: ['synthetic-default-book'] } : null,
        refreshStandaloneUniverses: () => refreshed.promise,
        getPresetEligibleNames: preset => preset?.worldList || [],
        applyWorldInfoPresetSelection: names => { selectedNames = names; },
        settings: { presetName: 'previous', globalDefaultPreset: 'default', showLockNotifications: false },
        saveSettingsDebounced() {}, renderPresetSelect() {}, showNotification() {},
        toastr: { warning: message => warnings.push(message), error() {} },
    });
    vm.runInContext('let contextRefreshTimer = null; let contextRefreshPromise = Promise.resolve(true); let presetApplicationPromise = Promise.resolve(true); let presetApplicationVersion = 0; let presetReadinessFailed = false;'
        + section(presets, 'function activatePreset(', 'function makeCheckbox('), context);
    context.scheduleContextRefresh();
    await context.waitForWorldInfoPreset();
    assert.equal(context.settings.presetName, '');
    assert.deepEqual(selectedNames, []);
    available = true;
    context.scheduleContextRefresh();
    let ready = false;
    const pending = context.waitForWorldInfoPreset().then(() => { ready = true; });
    await Promise.resolve();
    assert.equal(ready, false);
    assert.deepEqual(selectedNames, []);
    refreshed.resolve(false);
    await assert.rejects(pending, /preset could not be applied/);
    context.refreshStandaloneUniverses = async () => true;
    await context.waitForWorldInfoPreset();
    assert.equal(context.settings.presetName, 'default');
    assert.deepEqual(selectedNames, ['synthetic-default-book']);
    assert.equal(context.getContextLock(), 'synthetic-missing-preset');
    assert.ok(warnings.includes('The locked World Info preset no longer exists. Trying the default preset instead.'));
});

test('a failed preset refresh is retried by the next generation attempt', async () => {
    const { context } = makeContext();
    let calls = 0;
    Object.assign(context, {
        getPresetContextKey: () => 'same-chat',
        refreshStandaloneUniverses: async () => ++calls > 1,
        getContextLock: () => 'locked', findPreset: () => ({ name: 'locked' }),
        getPresetEligibleNames: () => [], applyWorldInfoPresetSelection() {},
        settings: {}, saveSettingsDebounced() {}, renderPresetSelect() {}, showNotification() {},
        toastr: { warning() {} },
    });
    vm.runInContext('let contextRefreshTimer = null; let contextRefreshPromise = Promise.resolve(true); let presetApplicationPromise = Promise.resolve(true); let presetApplicationVersion = 0; let presetReadinessFailed = false;'
        + section(presets, 'function activatePreset(', 'function makeCheckbox('), context);
    context.scheduleContextRefresh();
    await assert.rejects(context.waitForWorldInfoPreset(), /preset could not be applied/);
    await context.waitForWorldInfoPreset();
    assert.equal(calls, 2);
});

test('Stop during preparation cannot be replaced by a fresh controller', async () => {
    const { context } = makeContext();
    const preparing = deferred();
    const controller = new AbortController();
    Object.assign(context, {
        console: { log() {} }, enforceChatCompletionsOnlyMode() {}, blockIfEditing: () => false,
        setGenerationProgress() {}, unblockGeneration() {},
        waitForCurrentConnectionProfileTransition: () => preparing.promise,
        waitForWorldInfoPreset: async () => {}, abortController: controller,
        streamingProcessor: null, hideStopButton() {}, eventSource: { emit() {} }, event_types: {},
    });
    const prefix = section(script, 'async function generateInternal(', '    const isImpersonate =');
    vm.runInContext(prefix + 'return signal.aborted; }', context);
    vm.runInContext(section(script, 'export function stopGeneration(', '/**\n * Unblocks the UI'), context);
    const pending = context.generateInternal('normal', { signal: controller.signal });
    context.stopGeneration();
    preparing.resolve();
    await assert.rejects(pending, reason => reason === controller.signal.reason);
    assert.equal(controller.signal.aborted, true);
    assert.equal(context.abortController, controller);
});

test('streaming retains preparation cancellation alongside processor cancellation', async () => {
    const { context } = makeContext();
    const preparation = new AbortController();
    const processor = new AbortController();
    let requestSignal;
    Object.assign(context, {
        AbortSignal, main_api: 'openai', abortController: new AbortController(),
        streamingProcessor: { abortController: processor },
        sendOpenAIRequest: async (_type, _data, signal) => { requestSignal = signal; },
    });
    vm.runInContext(section(script, 'export async function sendStreamingRequest(', '/**\n * Gets the generation endpoint'), context);
    await context.sendStreamingRequest('normal', {}, { signal: preparation.signal });
    preparation.abort();
    assert.equal(requestSignal.aborted, true);
    await assert.rejects(context.sendStreamingRequest('normal', {}, { signal: preparation.signal }));
});

test('recovery discovery cannot resume a job with pending or confirmed cancellation', async () => {
    const id = 'synthetic-cancelled-job';
    const context = vm.createContext({
        Set,
        isActiveSessionLocked: false,
        listPendingGenerationCancellations: () => [id],
        cancelGenerationWithConfirmation: async () => false,
        getRequestHeaders: () => ({}),
        normalizePendingGeneration: record => record,
        fetch: async () => ({ ok: true, json: async () => ({ jobs: [{ generation_id: id, state: 'running', recovery: {} }] }) }),
    });
    context.fetchGenerationResponse = context.fetch;
    vm.runInContext(section(script, 'async function getServerGenerationRecoveries(', '/** Detects a chat mutation'), context);
    assert.equal((await context.getServerGenerationRecoveries()).length, 0);
});

test('generation rechecks synchronization after queued preparation writes', async () => {
    const { context } = makeContext();
    const source = context.getServerGenerationSource();
    let synced = true;
    context.isChatSynchronized = () => synced;
    context.flushDebouncedChatSave = async () => {
        synced = false;
        return 'saved';
    };
    await assert.rejects(context.queueGenerationAdmission(source, () => assert.fail('admitted stale source')), /chat changed/);
});
