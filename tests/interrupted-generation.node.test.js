import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fromGoogleInteraction } from '../src/google-interactions.js';
import { waitForGenerationReadiness, waitForGenerationSettlement, settlePromiseBefore } from '../public/scripts/generation-readiness.js';
import { SimpleMutex } from '../public/scripts/util/SimpleMutex.js';
import { getSupersededFailedGenerationIds, normalizePendingGeneration } from '../public/scripts/generation-recovery.js';
import { getLatestChatWorkspaceRecovery } from '../public/scripts/chat-workspace-tabs.js';
import { generationResponseError, readGenerationJson, retryGenerationTransport } from '../public/scripts/generation-transport.js';

const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const groupChats = fs.readFileSync(new URL('../public/scripts/group-chats.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const reasoning = fs.readFileSync(new URL('../public/scripts/reasoning.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const openai = fs.readFileSync(new URL('../public/scripts/openai.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const fallback = 'Only reasoning tokens were returned. No response text was generated.';

// Exercise production stream consumption, reasoning, finalization and save ordering without browser boot.
function declaration(source, signature) {
    const start = source.indexOf(signature);
    assert.ok(start >= 0, signature);
    return source.slice(start, source.indexOf('\n}', start) + 2).replace(/^export /, '');
}

function setup({ type = 'normal', strip = false, saveFails = false, stale = false, prefixIncomplete = false } = {}) {
    const original = { mes: type === 'continue' ? 'Original. ' : '', extra: {}, uuid: 'message', swipes: ['Original. ', 'Other'], swipe_info: [{ uuid: 'first' }, { uuid: 'second' }], swipe_id: 0 };
    let saved = structuredClone(original);
    const calls = [];
    const context = {
        AbortController, Date, console: { error() {}, warn() {}, debug() {} },
        independentWrites: new Set(), independentWriteFailures: 0, finalEditSave: null,
        abortController: null, finalizingGenerationController: null, isActiveSessionLocked: false, settlePromiseBefore,
        currentChatFileNameLooksSqlite: () => true, getActiveChatRevisionKey: () => 'source',
        document: { querySelector: () => null }, HTMLElement: class {},
        power_user: { streaming_fps: 30, trim_sentences: true, auto_swipe: true, strip_ai_thinking_from_response: strip,
            allow_name1_display: true, allow_name2_display: true,
            reasoning: { auto_parse: true, prefix: '<think>', suffix: '</think>' } },
        chat: [structuredClone(original)], chatLoadState: {}, selected_group: null, scrollLock: true,
        getActiveChatIdentity: () => ({ groupId: '', characterId: '0', chatId: 'synthetic-chat' }),
        name1: 'User', name2: 'Assistant', t: strings => strings.join(''),
        getStoppingStrings: () => [], getRegexedString: text => text, regex_placement: {},
        trimSpaces: value => String(value || '').trim(),
        trimToEndSentence: text => text.slice(0, text.lastIndexOf('.') + 1),
        shouldStripAiThinkingFromResponses: () => strip,
        THINK_TAG_REGEX: /<think\b[^>]*>[\s\S]*?<\/think>/gi,
        ReasoningType: { Model: 'model', Parsed: 'parsed' },
        ReasoningState: { None: 'none', Thinking: 'thinking', Done: 'done' },
        isHiddenReasoningModel: () => false,
        countOccurrences: () => 0, isOdd: () => false,
        messageFormatting: text => text, formatGenerationTimer: () => ({}),
        Stopwatch: class { async tick(fn) { await fn(); } },
        getCompletedClaudeToolTurnBlocks: () => [],
        ToolManager: { hasToolCalls: calls => Boolean(calls?.length), parseToolCalls() {} },
        eventSource: { emit: async event => { calls.push(event); } },
        event_types: { MESSAGE_BEFORE_PERSIST: 'before-save', MESSAGE_RECEIVED: 'received', MESSAGE_PERSISTED: 'persisted' },
        validateSwipeTarget: () => ({ ok: !stale, message: context.chat[0], messageId: 0, swipeId: 1, reason: 'stale' }),
        rejectStaleSwipeTarget: async () => { throw new Error('stale target'); },
        ensureSwipeTargetSlot: () => ({ ok: true }),
        createSwipeInfoExtra: extra => structuredClone(extra),
        replaceSwipeInfoPreservingIdentity: (old, value) => ({ ...old, ...value }), uuidv4: () => 'new-id',
        AIKOBOTS_SWIPE_UUID_KEY: 'uuid', GENERATION_RECOVERY_MARKER_KEY: 'generation', isValidAikobotsUuid: () => true,
        chatElement: { find: () => null }, addCopyToCodeBlocks() {},
        consumeOpenAIResponseData: () => ({}), applyTimedWorldInfoToMessage() {},
        applyPromptInspectionResponseDataToMessage() {}, applyWorldInfoResponseDataToMessage() {},
        commitLatestPromptInspectorRecord: async () => {}, syncMesToSwipe() {}, saveLogprobsForActiveMessage() {},
        CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed' },
        saveSqliteReplyMutation: async mutation => {
            calls.push(mutation.mutation);
            if (saveFails) return 'failed';
            saved = structuredClone(context.chat[0]);
            context.chat[0] = structuredClone(saved);
            return 'saved';
        },
        reloadCurrentChat: async () => { context.chat[0] = structuredClone(saved); calls.push('reload'); },
        acknowledgeGenerationRecovery: async () => { calls.push('ack'); },
        clearPendingGeneration: () => { calls.push('clear'); },
        isPendingStreamingSqliteMutationActive: () => true,
        clearPendingStreamingSqliteMutation: () => {},
        pausedGenerationRecoveries: new Map(),
        toastr: { warning: () => { calls.push('pending-notice'); } },
        isChatSynchronized: () => true,
        unblockGeneration: () => { calls.push('unblock'); },
        playMessageSound() {}, generatedTextFiltered: () => true,
        swipe: async () => { throw new Error('must not auto-swipe'); },
    };
    vm.createContext(context);
    const helpers = ['stripThinkTagsFromString', 'clearStoredReasoningFields', 'stripThinkingFromMessage', 'prepareInterruptedResponse']
        .map(name => declaration(reasoning, `${name === 'prepareInterruptedResponse' ? 'export ' : ''}function ${name}(`));
    vm.runInContext(`${helpers.join('\n')}\n${declaration(script, 'function pauseGenerationRecovery(')}\n${declaration(reasoning, 'export class ReasoningHandler')}\n${declaration(script, 'export function cleanUpMessage(')}\n${declaration(script, 'class StreamingProcessor')}\nthis.Processor = StreamingProcessor;`, context);
    const processor = new context.Processor(type, new Date(), original.mes, { prefixIncomplete, prefixReasoningFormatted: '<think>old', prefixReasoning: 'old' }, { swipeUuid: 'second' });
    processor.messageId = 0;
    processor.messageDom = {};
    processor.messageTextDom = {};
    processor.reasoningHandler.updateDom = () => {};
    processor.setFirstSwipe = () => {};
    if (prefixIncomplete) processor.reasoningHandler.initContinue(processor.promptReasoning);
    return { processor, context, calls, original, saved: () => saved };
}

async function failStream(env, { text = '', state = {}, error = new Error('HTTP 503'), renderFailure = false } = {}) {
    env.processor.generator = async function* () {
        yield { text, state, toolCalls: [{ incomplete: true }] };
        throw error;
    };
    env.processor.generator.generationId = 'job';
    if (renderFailure) env.context.messageFormatting = () => { throw new Error('render failure'); };
    return env.processor.generate();
}

test('503 retains an unfinished answer through production finalization and reload', async () => {
    const env = setup();
    const error = Object.assign(new Error('HTTP 503'), { google503: true });
    const text = await failStream(env, { text: 'A useful unfinished sentence', error });
    assert.equal(env.processor.interrupted, true);
    assert.equal(env.processor.isStopped, false);
    assert.equal(env.calls.includes('ack'), false);
    await env.processor.onFinishStreaming(0, text);
    await env.context.reloadCurrentChat();
    assert.equal(env.context.chat[0].mes, text);
    assert.deepEqual(env.calls.filter(x => ['before-save', 'append', 'ack', 'received', 'persisted'].includes(x)), ['before-save', 'append', 'ack', 'received', 'persisted']);
});

test('reasoning-only errors honor stripping, including interrupted inline blocks', async () => {
    for (const strip of [false, true]) {
        for (const text of ['', '<think>Some reasoning', '<think>Some reasoning</think>']) {
            const env = setup({ strip });
            const result = await failStream(env, { text, state: text ? {} : { reasoning: 'Some reasoning', signature: 'signature' } });
            await env.processor.onFinishStreaming(0, result);
            if (strip) {
                assert.equal(env.saved().mes, fallback);
                assert.equal(env.saved().extra.reasoning, undefined);
                assert.equal(env.saved().extra.reasoning_signature, undefined);
            } else {
                assert.equal(env.saved().mes, '');
                assert.equal(env.saved().extra.reasoning, 'Some reasoning');
            }
        }
    }
});

test('mixed answer and reasoning strips reasoning without trimming the answer', async () => {
    const env = setup({ strip: true });
    const result = await failStream(env, { text: '<think>Some reasoning</think>Useful partial', state: { signature: 'signature' } });
    await env.processor.onFinishStreaming(0, result);
    assert.equal(env.saved().mes, 'Useful partial');
    assert.equal(env.saved().extra.reasoning_signature, undefined);
});

test('stripped reasoning detection handles custom delimiters and disabled auto-parsing', async () => {
    for (const autoParse of [false, true]) {
        const env = setup({ strip: true });
        env.context.power_user.reasoning.auto_parse = autoParse;
        const prefix = autoParse ? '[reason]' : '<think>';
        env.context.power_user.reasoning.prefix = prefix;
        env.context.power_user.reasoning.suffix = '[/reason]';
        const result = await failStream(env, { text: prefix + 'Some reasoning' });
        await env.processor.onFinishStreaming(0, result);
        assert.equal(env.saved().mes, fallback);
    }
});

test('Continue and swipe use existing messages and preserve other variants', async () => {
    for (const type of ['continue', 'swipe']) {
        const env = setup({ type });
        const result = await failStream(env, { text: 'More text' });
        await env.processor.onFinishStreaming(0, env.processor.continueMessage + result);
        assert.equal(env.saved().mes, type === 'continue' ? 'Original. More text' : 'More text');
        assert.equal(env.saved().uuid, 'message');
        assert.equal(env.saved().swipe_info[1].uuid, 'second');
        assert.equal(env.saved().swipes[type === 'continue' ? 1 : 0], type === 'continue' ? 'Other' : 'Original. ');
        assert.equal(env.calls.filter(x => x === 'update').length, 1);
    }
    const env = setup({ type: 'continue', strip: true, prefixIncomplete: true });
    const result = await failStream(env, { text: 'more reasoning' });
    await env.processor.onFinishStreaming(0, env.processor.continueMessage + result);
    assert.equal(env.saved().mes, 'Original. ' + fallback);
});

test('empty responses, render failures and recovery disconnects do not become saved answers', async () => {
    for (const options of [{ text: '' }, { text: '  ' }, { text: 'Useful', renderFailure: true },
        { text: 'Useful', error: Object.assign(new Error('reconnect'), { generationRecoveryAvailable: true }) }]) {
        const env = setup();
        await failStream(env, options);
        assert.equal(env.processor.interrupted, false);
        assert.equal(env.processor.isStopped, true);
        assert.equal(env.calls.includes('append'), false);
        assert.equal(env.calls.includes('ack'), false);
        assert.equal(env.calls.includes('clear'), false);
        assert.equal(env.context.pausedGenerationRecoveries.has('job'), true);
        assert.equal(env.processor.abortController.signal.reason.generationParked, true);
    }
    const env = setup({ type: 'continue', prefixIncomplete: true });
    await failStream(env);
    assert.equal(env.processor.interrupted, false, 'old reasoning cannot qualify an empty continuation');
});

test('normal completion and manual Stop retain their existing finalization behavior', async () => {
    for (const stopped of [false, true]) {
        const env = setup();
        env.context.power_user.auto_swipe = false;
        env.processor.generator = async function* () {
            yield { text: 'Complete. Incomplete', state: {}, toolCalls: [] };
            if (stopped) {
                env.processor.onStopStreaming();
                throw new Error('stopped');
            }
        };
        const result = await env.processor.generate();
        assert.equal(env.processor.interrupted, false);
        await env.processor.onFinishStreaming(0, result);
        assert.equal(env.saved().mes, 'Complete.');
    }
});

test('streamed persistence keeps the saved identity when a rendered listener navigates', async () => {
    const env = setup();
    env.context.power_user.auto_swipe = false;
    let activeIdentity = { groupId: '', characterId: '0', chatId: 'chat-A' };
    env.context.getActiveChatIdentity = () => ({ ...activeIdentity });
    env.context.event_types.CHARACTER_MESSAGE_RENDERED = 'rendered';
    let persistedIdentity;
    env.context.eventSource.emit = async (event, _id, _type, identity) => {
        if (event === 'rendered') activeIdentity = { ...activeIdentity, chatId: 'chat-B' };
        if (event === 'persisted') persistedIdentity = identity;
    };
    const result = await failStream(env, { text: 'Useful' });
    await env.processor.onFinishStreaming(0, result);
    assert.equal(activeIdentity.chatId, 'chat-B');
    assert.equal(persistedIdentity.chatId, 'chat-A');
});

test('failed persistence and stale swipes never acknowledge or overwrite saved output', async () => {
    const env = setup({ saveFails: true });
    const result = await failStream(env, { text: 'Useful' });
    assert.equal(await env.processor.onFinishStreaming(0, result), false);
    assert.equal(env.calls.includes('ack'), false);
    assert.equal(env.calls.includes('persisted'), false);
    assert.equal(env.context.pausedGenerationRecoveries.has('job'), true);
    assert.deepEqual(env.saved(), env.original);
    const stale = setup({ type: 'swipe', stale: true });
    await failStream(stale, { text: 'Useful' });
    assert.equal(stale.processor.interrupted, false);
    assert.deepEqual(stale.saved(), stale.original);
});

test('provider reasoning presence survives disabled reasoning display', () => {
    const env = setup({ strip: true });
    Object.assign(env.context, { oai_settings: { show_thoughts: false }, chat_completion_sources: { CUSTOM: 'custom' } });
    vm.runInContext(`${declaration(openai, 'export function getStreamingReply(')}\nthis.reply = getStreamingReply;`, env.context);
    const state = {};
    env.context.reply({ choices: [{ delta: { reasoning_content: 'Some reasoning' } }] }, state, { chatCompletionSource: 'custom' });
    assert.equal(state.receivedReasoning, true);
    assert.equal(state.reasoning, '');
});

test('detached streams use their original provider and unreadable output is never acknowledged', async () => {
    const claude = fs.readFileSync(new URL('../public/scripts/claude.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    for (const [source, active, chunks, expected] of [
        ['makersuite', 'claude', [
            { candidates: [{ content: { parts: [{ text: 'Gemini ' }] } }] },
            { candidates: [{ content: { parts: [{ text: 'reply.' }] } }] },
        ], 'Gemini reply.'],
        ['claude', 'makersuite', [{ delta: { text: 'Claude reply.' } }], 'Claude reply.'],
        ['openai', 'openai', [{ choices: [{ delta: { content: 'Same provider.' } }] }], 'Same provider.'],
        ['openai', 'makersuite', [{ choices: [{ delta: { content: 'OpenAI reply.' } }] }], 'OpenAI reply.'],
        [undefined, 'claude', [{ choices: [{ delta: { content: 'Legacy reply.' } }] }], 'Legacy reply.'],
        ['makersuite', 'claude', [{ unknown: true }], ''],
    ]) {
        const env = setup();
        const context = env.context;
        context.power_user.auto_swipe = false;
        Object.assign(context, {
            oai_settings: { chat_completion_source: active, stream_openai: false },
            beginOpenAIResponseMetadata: () => 'request',
            pendingGenerationAdmissions: new Map(),
            recordGenerationAdmission() {},
            createGoogleRetryNotice: () => ({ clear() {}, show() {} }),
            createResumableGenerationResponse: () => ({}),
            getRequestHeaders: () => ({}),
            attachOpenAIResponseMetadataOwner: target => target,
            parseChatCompletionLogprobs: () => null,
            consumeChatCompletionStream: async (_response, options) => {
                const state = options.createState();
                let text = '';
                for (const parsed of chunks) {
                    const action = options.handleChunk(parsed, { state });
                    text += options.getReply(parsed, state);
                    action.afterAccumulate({ text, state, swipes: [] });
                    context.oai_settings.chat_completion_source = 'custom';
                }
                return { text };
            },
        });
        vm.runInContext([
            declaration(openai, 'export const chat_completion_sources ='),
            declaration(claude, 'export function accumulateClaudeToolTurnBlock('),
            declaration(openai, 'function inferResponseSource('),
            declaration(openai, 'export function getStreamingReply('),
            declaration(openai, 'async function sendOpenAIRequest('),
        ].join('\n'), context);
        env.processor.generator = await context.sendOpenAIRequest('normal', [], new AbortController().signal, {
            generationRecovery: { generationId: 'job', serverRequestId: 'request', stream: true, chatCompletionSource: source },
        });
        const result = await env.processor.generate();
        if (expected) {
            assert.equal(result, expected);
            await env.processor.onFinishStreaming(0, result);
            assert.equal(env.saved().mes, expected);
            assert.ok(env.calls.indexOf('append') < env.calls.indexOf('ack'));
        } else {
            assert.equal(env.processor.detachedRecoveryPending, true);
            assert.deepEqual(env.saved(), env.original);
            assert.equal(env.calls.includes('ack'), false);
        }
    }
});

test('non-streaming recovery uses its saved provider and transport under a streaming profile', async () => {
    const context = vm.createContext({
        oai_settings: { chat_completion_source: 'makersuite', stream_openai: true },
        beginOpenAIResponseMetadata: () => 'request',
        pendingGenerationAdmissions: new Map(),
        recordGenerationAdmission() {},
        createGoogleRetryNotice: () => ({ clear() {}, show() {} }),
        applyAssemblyResponseMetadata() {}, applyTimedWorldInfoResponseData() {},
        checkQuotaError() {}, checkModerationError() {},
        waitForGenerationResult: async id => {
            assert.equal(id, 'job');
            return Response.json({ content: [{ type: 'text', text: 'Claude reply.' }] });
        },
        createResumableGenerationResponse: () => assert.fail('must not open a stream'),
        parseChatCompletionLogprobs: (_data, source) => { assert.equal(source, 'claude'); return null; },
        delay: async () => {}, saveLogprobsForActiveMessage() {},
        attachOpenAIResponseMetadataOwner: target => target,
    });
    vm.runInContext(declaration(openai, 'async function sendOpenAIRequest('), context);
    const data = await context.sendOpenAIRequest('normal', [], new AbortController().signal, {
        generationRecovery: { generationId: 'job', serverRequestId: 'request', stream: false, chatCompletionSource: 'claude' },
    });
    assert.equal(data.chatCompletionSource, 'claude');
    assert.equal(data.generationId, 'job');
    assert.equal(context.oai_settings.chat_completion_source, 'makersuite');

    // A new detached request captures the finalized settings before delivery or navigation.
    Object.assign(context, {
        structuredClone,
        uuidv4: () => 'job',
        getRequestHeaders: () => ({}),
        createDetachedGeneration: async (_url, _id, request, recovery) => {
            assert.equal(request.model, 'synthetic-model');
            assert.equal(recovery.model, request.model);
            assert.equal(recovery.chatCompletionSource, 'custom');
            return Response.json({ request_id: 'request', state: 'queued' });
        },
        recordGenerationAdmission: recovery => {
            assert.equal(recovery.model, 'synthetic-model');
            assert.equal(recovery.chatCompletionSource, 'custom');
        },
        parseChatCompletionLogprobs: () => null,
    });
    const fresh = await context.sendOpenAIRequest('normal', [], new AbortController().signal, {
        generationRecovery: { chatIdentity: { chatId: 'synthetic' } },
        preparedRequest: {
            generateData: { model: 'synthetic-model', chat_completion_source: 'custom', stream: false, prompt_context: { generationSource: {} } },
            stream: false, requestId: 'request',
        },
    });
    assert.equal(fresh.replyOrigin.api, 'custom');
    assert.equal(fresh.replyOrigin.model, 'synthetic-model');
});

const failedGoogleResult = {
    error: { message: 'Generation failed.' }, x_sillytavern: { googleStatus: 'failed' },
    choices: [{ message: { content: 'Hello' } }],
};

test('remote cancellation restores the chat without saving streamed text', () => checkGoogleStream(true));
test('a detached cancellation with only an error code exits before saving partial text', async () => {
    const env = setup();
    env.processor.generator = async function* () {
        yield { text: 'Unfinished', state: {} };
        throw Object.assign(new Error('Generation was cancelled.'), { code: 'generation_cancelled' });
    };
    env.processor.generator.generationId = 'job';
    await checkCancellationExit(env);
});

async function checkCancellationExit({ context, processor, calls, saved }) {
    const start = script.indexOf('let getMessage = await streamingProcessor.generate();');
    const end = script.indexOf('let messageChunk = cleanUpMessage(', start);
    assert.ok(start >= 0 && end > start);
    context.streamingProcessor = processor;
    await vm.runInContext(`(async () => {
        ${script.slice(start, end)}
        throw new Error('Cancellation reached reply finalization');
    })()`, context);
    assert.equal(context.streamingProcessor, null);
    assert.equal(processor.result, 'Unfinished');
    assert.equal(processor.isStopped, true);
    assert.equal(processor.detachedRecoveryCancelled, true);
    assert.equal(processor.isFinished, false);
    assert.equal(saved().mes, '');
    assert.deepEqual(calls.filter(call => ['append', 'ack', 'reload', 'pending-notice'].includes(call)), ['reload']);
}

test('separate Google thoughts qualify for the stripped fallback on a failed stream only', () => checkGoogleStream(false));

async function checkGoogleStream(cancelled) {
    const source = fs.readFileSync(new URL('../public/scripts/chat-completion-stream.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const env = setup({ strip: true });
    const { context, processor, calls, saved } = env;
    const recovery = { generationId: 'job', serverRequestId: 'request', state: 'failed', chatCompletionSource: 'makersuite' };
    const { error, x_sillytavern } = failedGoogleResult;
    const responseContent = { parts: [{ thought: true, text: 'Synthetic thought' }] };
    const frames = cancelled
        ? [{ candidates: [{ content: { parts: [{ text: 'Unfinished' }] } }] }, { error: { code: 'generation_cancelled', message: 'Generation was cancelled.' } }]
        : [{ candidates: [{ content: responseContent }] }, { x_sillytavern }, { error }];
    Object.assign(context, {
        oai_settings: { show_thoughts: false }, translate: text => text,
        beginOpenAIResponseMetadata: () => 'request', pendingGenerationAdmissions: new Map(),
        recordGenerationAdmission() {}, createGoogleRetryNotice: () => ({ clear() {} }),
        applyAssemblyResponseMetadata() {}, applyTimedWorldInfoResponseData() {}, checkQuotaError() {}, checkModerationError() {},
        getRequestHeaders: () => ({}), getEventSourceStream: () => new TransformStream(),
        createResumableGenerationResponse: () => ({ body: ReadableStream.from(frames.map(frame => ({ data: JSON.stringify(frame) }))) }),
        parseChatCompletionLogprobs: () => null,
        // Even if a failed result included separate thoughts, it would lack the required answer.
        waitForGenerationResult: async () => Response.json({
            error, x_sillytavern, choices: [{ message: { content: '' } }], responseContent,
        }, { status: 502 }),
    });
    context.toastr.error = message => assert.equal(message, cancelled ? 'Generation was cancelled.' : error.message);
    vm.runInContext([
        declaration(source, 'export async function consumeChatCompletionStream('),
        declaration(openai, 'export const chat_completion_sources ='),
        declaration(openai, 'function isTimeoutErrorCode('), declaration(openai, 'function isGoogle503('),
        declaration(openai, 'function formatProviderErrorMessage('), declaration(openai, 'export function tryParseStreamingError('),
        declaration(openai, 'function isFailedGooglePartial('), declaration(openai, 'function attachOpenAIResponseMetadataOwner('),
        declaration(openai, 'export function getStreamingReply('), declaration(openai, 'async function sendOpenAIRequest('),
    ].join('\n'), context);
    const replay = stream => context.sendOpenAIRequest('normal', [], processor.abortController.signal, {
        generationRecovery: { ...recovery, stream },
    });
    if (!cancelled) await assert.rejects(replay(false), { message: error.message });
    processor.generator = await replay(true);
    if (cancelled) {
        let cancellation;
        context.console.error = error => { cancellation = error; };
        await checkCancellationExit(env);
        assert.equal(cancellation.code, 'generation_cancelled');
        assert.equal(cancellation.name, 'AbortError');
        return;
    }
    const text = await processor.generate();
    assert.equal(processor.interrupted, true);
    await processor.onFinishStreaming(0, text);
    assert.equal(saved().mes, fallback);
    assert.equal(saved().extra.reasoning, undefined);
    assert.deepEqual(calls.filter(call => ['append', 'ack', 'reload'].includes(call)), ['append', 'ack']);
}

test('failed Google recovery requires an answer and saves it before acknowledgement', async () => {
    const separateOutput = {
        thought: { type: 'thought', summary: [{ type: 'text', text: 'Synthetic thought' }] },
        image: { type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: 'AA==' }] },
    };
    for (const outcome of ['saved', 'failed', 'filtered', 'inline reasoning', 'thought', 'image']) {
        const saveFails = outcome === 'failed';
        const inline = outcome === 'inline reasoning';
        const env = setup({ saveFails, strip: inline });
        let result = inline ? { ...failedGoogleResult, choices: [{ message: { content: '<think>Synthetic thought' } }] } : failedGoogleResult;
        if (separateOutput[outcome]) {
            const converted = fromGoogleInteraction({ steps: [separateOutput[outcome]] });
            assert.equal(converted.choices[0].message.content, '');
            result = { ...failedGoogleResult, ...converted };
        }
        const { context, calls } = env;
        const recovery = { generationId: 'job', serverRequestId: 'request', state: 'failed', stream: false,
            chatCompletionSource: 'makersuite', outputMessageUuid: 'output', hasPartialReply: true };
        Object.assign(context, {
            oai_settings: { chat_completion_source: 'makersuite' }, chat_completion_sources: { MAKERSUITE: 'makersuite' },
            beginOpenAIResponseMetadata: () => 'request', pendingGenerationAdmissions: new Map(),
            recordGenerationAdmission() {}, createGoogleRetryNotice: () => ({ clear() {} }),
            generationResponseError, readGenerationJson, retryGenerationTransport,
            getRequestHeaders: () => ({}),
            fetchGenerationResponse: async url => url.endsWith('/result')
                ? Response.json(result, { status: 502 })
                : Response.json({ id: recovery.generationId, state: recovery.state }),
            toastr: { ...context.toastr, error() {} },
            applyAssemblyResponseMetadata() {}, applyTimedWorldInfoResponseData() {}, checkQuotaError() {}, checkModerationError() {},
            main_api: 'openai', streamingProcessor: null, generationRecoveryContext: recovery, originalType: 'normal',
            type: 'normal', jsonSchema: null, extractTitleFromData: () => '', extractReasoningFromData: () => '',
            extractReasoningSignatureFromData: () => null, extractImagesFromData: () => [], extractMultiSwipeReasoning: () => [],
            isImpersonate: false, isContinue: false, canPerformToolCalls: true, temporaryGenerationAttempt: null,
            swipeTarget: null, abortController: null, transferGenerationToAutoContinue: () => assert.fail('auto-continue'),
            chat: [], AIKOBOTS_MESSAGE_UUID_KEY: 'uuid', generation_started: new Date(), this_chid: 0, characters: [],
            ensureMessageIdentity() {}, getMessageTimeStamp: () => 1, processImageAttachment() {},
            markChatRangeLoaded() {}, addOneMessage() {}, normalizeActiveChatIdentities() {}, statMesProcess() {},
        });
        const start = script.indexOf('    async function onSuccess(data) {');
        vm.runInContext([
            declaration(script, 'function interruptedReplyText('),
            declaration(openai, 'function isTimeoutErrorCode('), declaration(openai, 'function isGoogle503('),
            declaration(openai, 'function formatProviderErrorMessage('),
            declaration(openai, 'function isFailedGooglePartial('), declaration(openai, 'function attachOpenAIResponseMetadataOwner('),
            declaration(openai, 'async function waitForGenerationResult('), declaration(openai, 'async function readGenerationStatus('),
            declaration(openai, 'async function sendOpenAIRequest('), declaration(script, 'export function extractMessageFromData('),
            declaration(script, 'function extractMultiSwipes('), declaration(script, 'export async function saveReply('),
            script.slice(start, script.indexOf('    /**\n     * Exception handler for finishGenerating', start)),
        ].join('\n'), context);
        const request = context.sendOpenAIRequest('normal', [], new AbortController().signal, { generationRecovery: recovery });
        if (separateOutput[outcome]) {
            await assert.rejects(request, { message: failedGoogleResult.error.message });
            assert.ok(!calls.includes('append') && !calls.includes('ack'));
            continue;
        }
        const data = await request;
        assert.equal(data.chatCompletionSource, 'makersuite');
        if (outcome === 'filtered') {
            context.getRegexedString = () => '';
            await assert.rejects(context.onSuccess(data), error => error.generationResponseUnreadable);
            assert.ok(!calls.includes('append') && !calls.includes('ack'));
            continue;
        }
        await context.onSuccess(data);
        const saved = env.saved();
        assert.equal(saved.mes, saveFails ? '' : inline ? fallback : 'Hello');
        if (!saveFails) {
            assert.equal(saved.uuid, recovery.outputMessageUuid);
            assert.equal(saved.extra.api, 'makersuite');
        }
        assert.deepEqual(calls.filter(call => ['append', 'ack', 'reload'].includes(call)), saveFails ? ['append', 'reload'] : ['append', 'ack']);
    }
});

test('recovered replies persist request attribution in message and swipe metadata across profile changes', async () => {
    for (const stream of [true, false]) {
        for (const active of ['makersuite', 'custom']) {
            for (const model of ['gemini-4-neon', null, undefined]) {
                const env = setup();
                const context = env.context;
                const recovery = normalizePendingGeneration({
                    generationId: '11111111-1111-4111-8111-111111111111',
                    anchorMessageUuid: '22222222-2222-4222-8222-222222222222',
                    outputMessageUuid: '33333333-3333-4333-8333-333333333333',
                    chatIdentity: { chatId: 'synthetic', characterAvatar: 'synthetic.png' },
                    createdAt: Date.now(), stream, serverRequestId: 'request', chatCompletionSource: 'custom', model,
                    state: 'completed',
                });
                const reply = 'Synthetic reply.';
                context.power_user.auto_swipe = false;
                Object.assign(context, {
                    chat: [], chat_metadata: { tainted: true }, structuredClone,
                    AIKOBOTS_MESSAGE_UUID_KEY: 'uuid', generation_started: new Date(),
                    this_chid: 0, characters: [], main_api: 'openai',
                    oai_settings: { chat_completion_source: active, google_model: 'gemini-4-helium', custom_model: 'different-custom-model' },
                    providerConfigs: { makersuite: { modelSetting: 'google_model' }, custom: { modelSetting: 'custom_model' } },
                    beginOpenAIResponseMetadata: () => 'request', pendingGenerationAdmissions: new Map(),
                    recordGenerationAdmission() {}, createGoogleRetryNotice: () => ({ clear() {} }),
                    getRequestHeaders: () => ({}), createResumableGenerationResponse: () => ({}),
                    parseChatCompletionLogprobs: () => null,
                    consumeChatCompletionStream: async (_response, options) => {
                        const state = options.createState();
                        const chunk = { choices: [{ delta: { content: reply } }] };
                        const action = options.handleChunk(chunk, { state });
                        const text = options.getReply(chunk, state);
                        action.afterAccumulate({ text, state, swipes: [] });
                        return { text };
                    },
                    waitForGenerationResult: async () => Response.json({ choices: [{ message: { content: reply } }] }),
                    applyAssemblyResponseMetadata() {}, applyTimedWorldInfoResponseData() {}, checkQuotaError() {},
                    checkModerationError() {}, delay: async () => {},
                    deactivateSendButtons() {}, hideSwipeButtons() {}, scrollChatToBottom() {},
                    ensureMessageIdentity() {}, ensureSwipeIdentities() {}, getMessageTimeStamp: () => 1,
                    processImageAttachment() {}, markChatRangeLoaded() {}, addOneMessage() {},
                    normalizeActiveChatIdentities() {}, markPendingStreamingSqliteMutation() {}, statMesProcess() {},
                    streamingProcessor: null, generationRecoveryContext: recovery, originalType: 'normal',
                    type: 'normal', jsonSchema: null, extractTitleFromData: () => '',
                    extractReasoningFromData: () => '', extractReasoningSignatureFromData: () => null,
                    extractImagesFromData: () => [], extractMultiSwipeReasoning: () => [],
                    isImpersonate: false, isContinue: false, canPerformToolCalls: false,
                    temporaryGenerationAttempt: null, swipeTarget: null, abortController: null,
                    transferGenerationToAutoContinue: () => false,
                });
                const start = script.indexOf('    async function onSuccess(data) {');
                vm.runInContext([
                    ...['export const chat_completion_sources =', 'function attachOpenAIResponseMetadataOwner(',
                        'export function getChatCompletionModel(', 'export function getStreamingReply(', 'async function sendOpenAIRequest(']
                        .map(signature => declaration(openai, signature)),
                    ...['export function getGeneratingApi(', 'export function getGeneratingModel(',
                        'export function extractMessageFromData(', 'function extractMultiSwipes(', 'export async function saveReply(',
                        'export function syncMesToSwipe(', 'function synchronizeSwipeInfoExtra(']
                        .map(signature => declaration(script, signature)),
                    script.slice(start, script.indexOf('    /**\n     * Exception handler for finishGenerating', start)),
                ].join('\n'), context);
                const response = await context.sendOpenAIRequest('normal', [], new AbortController().signal, { generationRecovery: recovery });
                if (stream) {
                    env.processor.generator = response;
                    env.processor.messageId = -1;
                    const result = await env.processor.generate();
                    await env.processor.onFinishStreaming(env.processor.messageId, result);
                } else {
                    await context.onSuccess(response);
                }
                const saved = env.saved();
                assert.equal(saved.mes, reply);
                for (const extra of [saved.extra, saved.swipe_info[0].extra]) {
                    assert.equal(extra.api, 'custom');
                    assert.equal(extra.model, model === undefined ? '' : model);
                }
                assert.equal(context.oai_settings.chat_completion_source, active);

                // Exercise the remaining save branches with an existing reply and alternatives.
                if (model === 'gemini-4-neon' && active === 'makersuite' && !stream) {
                    context.parseReasoningInSwipes = () => {};
                    context.applyReasoningToSwipeInfoArray = () => {};
                    for (const type of ['continue', 'appendFinal', 'swipe', 'regenerate']) {
                        const previous = context.chat.at(-1);
                        Object.assign(previous.extra, { api: 'makersuite', model: 'gemini-4-helium' });
                        await context.saveReply({
                            type, getMessage: reply, replyOrigin: response.replyOrigin,
                            swipeTarget: type === 'swipe' ? {} : null, swipes: ['Synthetic alternative.'],
                        });
                        const message = context.chat.at(-1);
                        for (const extra of [message.extra, message.swipe_info[message.swipe_id].extra, message.swipe_info.at(-1).extra]) {
                            assert.equal(extra.api, 'custom');
                            assert.equal(extra.model, model);
                        }
                    }
                }
            }
        }
    }
});

test('unreadable non-streaming recovery pauses before placing or acknowledging a reply', async () => {
    const calls = [];
    const context = vm.createContext({
        streamingProcessor: null, jsonSchema: null, type: 'normal', main_api: 'openai',
        oai_settings: { chat_completion_source: 'makersuite', show_thoughts: false },
        chat_completion_sources: { MAKERSUITE: 'makersuite', CLAUDE: 'claude' },
        shouldStripAiThinkingFromResponses: () => true,
        extractTitleFromData: () => '', extractReasoningSignatureFromData: () => null,
        extractImagesFromData: () => [], extractMultiSwipes: () => [], extractMultiSwipeReasoning: () => [],
        ToolManager: { hasToolCalls: () => false },
        consumeOpenAIResponseData() {},
        pauseGenerationRecovery: id => calls.push(['pause', id]),
        reloadCurrentChat: async () => { calls.push(['reload']); },
        saveReply: () => assert.fail('must not place an unreadable reply'),
        acknowledgeGenerationRecovery: () => assert.fail('must not acknowledge an unreadable reply'),
    });
    const start = script.indexOf('    async function onSuccess(data) {');
    const end = script.indexOf('\n    /**\n     * Exception handler for finishGenerating', start);
    vm.runInContext([
        declaration(script, 'export function extractMessageFromData('),
        reasoning.slice(reasoning.indexOf('export function extractReasoningFromData('), reasoning.indexOf('\n/** Checks whether a provider returned reasoning')).replace('export function', 'function'),
        declaration(reasoning, 'export function hasReasoningFromData('),
        declaration(reasoning, 'function readProviderReasoning('),
        script.slice(start, end),
    ].join('\n'), context);
    assert.equal(context.hasReasoningFromData({ content: [{ type: 'thinking', thinking: 'Synthetic reasoning' }] }, { chatCompletionSource: 'claude' }), true);
    assert.equal(context.extractReasoningFromData({ content: [{ type: 'thinking', thinking: 'Synthetic reasoning' }] }, { chatCompletionSource: 'claude' }), '');
    await assert.rejects(context.onSuccess({ generationId: 'job', chatCompletionSource: 'claude' }), error =>
        error.generationResponseUnreadable === true && error.generationId === 'job');
    assert.deepEqual(calls, [['pause', 'job'], ['reload']]);
});

test('interrupted finalization excludes tool calls and auto-continue', () => {
    assert.match(script, /canPerformToolCalls && isStreamFinished && !streamingProcessor\.interrupted/);
    assert.match(script, /finishedStreamingProcessor\.interrupted \|\| !transferGenerationToAutoContinue/);
});

test('recovery retry reloads uncertain saves before acknowledging or replaying them', async () => {
    for (const type of ['normal', 'continue', 'swipe']) {
        for (const committed of [false, true]) {
            const calls = [];
            const warnings = [];
            const pending = { generationId: 'job', type, state: 'completed', chatIdentity: { chatId: 'chat' },
                anchorMessageUuid: 'anchor', outputMessageUuid: type === 'normal' ? 'output' : '',
                swipeTarget: type === 'swipe' ? { messageId: 0, swipeUuid: 'new-swipe' } : null };
            const anchor = { uuid: 'anchor', extra: {}, swipe_info: [] };
            const committedChat = type === 'normal' ? [anchor, { uuid: 'output' }]
                : [{ ...anchor, extra: type === 'continue' ? { generation: 'job' } : {},
                    swipe_info: type === 'swipe' ? [{ uuid: 'new-swipe' }] : [] }];
            const context = vm.createContext({
                isChatSynchronized: () => true,
                console: { warn: (...args) => warnings.push(args) },
                streamingProcessor: null, is_send_press: false, isActiveSessionLocked: false,
                chatLoadState: {}, chat: structuredClone(committedChat), // Optimistic local markers do not prove persistence.
                AIKOBOTS_MESSAGE_UUID_KEY: 'uuid', AIKOBOTS_SWIPE_UUID_KEY: 'uuid', GENERATION_RECOVERY_MARKER_KEY: 'generation',
                t: strings => strings.join(''), toastr: { warning() {} },
                findGenerationRecoveryForCurrentChat: async () => pending,
                getGenerationRecoveryChatIdentity: () => pending.chatIdentity,
                isSameGenerationRecoveryChatIdentity: (a, b) => a.chatId === b.chatId,
                reloadCurrentChat: async () => {
                    calls.push('reload');
                    context.chat = structuredClone(committed ? committedChat : [anchor]);
                    return true;
                },
                acknowledgeGenerationRecovery: async () => calls.push('ack'),
                cancelPendingGeneration: () => calls.push('cancel'),
                validateSwipeGenerationTarget: () => ({ ok: true }), clearSwipeGenerationTargetData() {},
                Generate: async (_type, options) => { calls.push('replay'); assert.equal(options.generationRecovery.generationId, 'job'); },
            });
            const start = script.indexOf('let pendingGenerationRecoveryPromise = null;');
            const end = script.indexOf('\neventSource.on(event_types.CHAT_CHANGED', start);
            vm.runInContext(declaration(script, 'function isGenerationRecoveryApplied(') + '\n' + script.slice(start, end), context);
            context.pauseGenerationRecovery('job');
            vm.runInContext("pausedGenerationRecoveries.set('job', null)", context);
            await context.resumePendingGenerationForCurrentChat();
            assert.deepEqual(calls, [], 'background discovery must not cause an infinite replay loop');
            await context.resumePendingGenerationForCurrentChat({ retry: true });
            assert.deepEqual(calls, ['reload', committed ? 'ack' : 'replay'], `${type}, committed=${committed}`);

            calls.length = 0;
            context.pauseGenerationRecovery('job');
            context.reloadCurrentChat = async () => false;
            await context.resumePendingGenerationForCurrentChat({ retry: true });
            assert.deepEqual(calls, [], 'failed or deferred reload cannot acknowledge, replay, or cancel');
            context.reloadCurrentChat = async () => { throw new Error('synthetic read failure'); };
            await context.resumePendingGenerationForCurrentChat({ retry: true });
            assert.deepEqual(calls, []);
            assert.deepEqual(warnings, [['Generation recovery attempt failed.']]);

            // A failed provider job can still contain unsaved partial output.
            pending.state = 'failed';
            context.reloadCurrentChat = async () => { context.chat = structuredClone([anchor]); return true; };
            await context.resumePendingGenerationForCurrentChat({ retry: true });
            assert.deepEqual(calls, ['replay']);
            pending.hasPartialReply = true;
            calls.length = 0;
            context.pauseGenerationRecovery('job');
            context.reloadCurrentChat = async () => {
                calls.push('reload');
                context.chat = structuredClone(committed ? committedChat : [anchor]);
                return true;
            };
            await context.resumePendingGenerationForCurrentChat({ retry: true });
            assert.deepEqual(calls, ['reload', committed ? 'ack' : 'replay']);
        }
    }
});

test('recovery toasts report server status without mutating jobs and preserve accessible retry', async () => {
    const fallback = 'Connection lost. The server may still be generating. Tap to reconnect.';
    const cases = [
        ['deferred', 'Recovery paused. Google may still be generating and billing. Check for response', true],
        ['checking', 'Recovery paused. Google may still be generating and billing.', false],
        ['queued', 'Connection interrupted. Your response is still pending. Tap to reconnect.', true],
        ['running', 'Connection interrupted. Your response is still pending. Tap to reconnect.', true],
        ['completed', 'Your response is ready. Tap to recover it.', true],
        ['cancel_requested', 'Generation cancellation is pending.', false],
        ['cancelled', fallback, false],
        ['failed', 'Generation failed.', false],
        ['partial', 'Generation failed. Your response is ready. Tap to recover it.', true],
        ['unknown', fallback, true],
        ['offline', fallback, true],
        ['404', fallback, true],
        ['503', fallback, true],
        ['invalid-json', fallback, true],
        ['wrong-id', fallback, true],
        ['cleared', fallback, true],
        ['replaced', fallback, true],
    ];
    for (const [state, expected, retryable] of cases) {
        const handlers = new Map();
        const attrs = {};
        const calls = [];
        let message;
        let onHidden;
        const abandon = { addEventListener(name, fn) { this[name] = fn; } };
        const label = {};
        let refresh;
        let serverState = state === 'partial' ? 'failed' : state === 'checking' ? 'deferred' : state;
        let resolveStatus;
        const status = new Promise(resolve => { resolveStatus = resolve; });
        const notice = {
            find(selector) {
                assert.equal(selector, '.toast-message');
                return this;
            },
            text(value) { if (value === undefined) return message; message = value; },
            prepend(element) { assert.equal(element, label); },
            append(button) { assert.equal(button, abandon); },
            attr(name, value) { Object.assign(attrs, typeof name === 'string' ? { [name]: value } : name); return this; },
            removeAttr(name) { delete attrs[name]; return this; },
            on(name, callback) { handlers.set(name, callback); return this; },
            off(namespace) {
                for (const name of handlers.keys()) if (name.endsWith(namespace)) handlers.delete(name);
                return this;
            },
            trigger(name) { handlers.get(`${name}.generationRecovery`)?.(); },
        };
        const context = vm.createContext({
            t: strings => strings.join(''),
            pausedGenerationRecoveries: new Map(),
            document: { createElement: tag => tag === 'button' ? abandon : label },
            setTimeout(callback) { refresh = callback; }, clearTimeout() {}, isActiveSessionLocked: false,
            clearPendingGeneration() {}, latestGenerationRecoveries: [{ generationId: 'job' }, { generationId: 'other' }],
            renderChatWorkspaceTabs() {}, POPUP_RESULT: { AFFIRMATIVE: 1 }, Popup: { show: { confirm: async () => 0 } },
            cancelGenerationWithConfirmation: async id => { calls.push(id); return true; },
            toastr: { warning(text, _title, options) {
                if (!options) {
                    calls.push(text);
                    return;
                }
                onHidden = options.onHidden;
                message = text;
                assert.equal(options.timeOut, 0);
                assert.equal(options.extendedTimeOut, 0);
                assert.equal(options.tapToDismiss, false);
                assert.equal(options.closeButton, true);
                return notice;
            }, clear(value) { assert.equal(value, notice); } },
            getRequestHeaders: () => ({ 'X-CSRF-Token': 'synthetic' }),
            fetchGenerationResponse: async (url, options) => {
                calls.push('lookup');
                assert.equal(url, '/api/backends/chat-completions/generations/job');
                assert.equal(options.cache, 'no-store');
                assert.equal(options.headers['X-CSRF-Token'], 'synthetic');
                assert.equal(options.method, undefined, 'only a GET is permitted');
                await status;
                if (state === 'offline') throw new Error('synthetic offline');
                return { ok: !['404', '503'].includes(state), json: async () => {
                    if (state === 'invalid-json') throw new SyntaxError('synthetic JSON');
                    return { id: state === 'wrong-id' ? 'other-job' : 'job',
                        recovery: { chatIdentity: { chatId: 'synthetic-chat' }, hasPartialReply: state === 'partial' },
                        google: serverState === 'deferred'
                            ? { managed: true, status: 'unverified', releaseAt: 1000, canCheck: state === 'deferred', canRetryCancellation: state === 'deferred' }
                            : { managed: true, status: 'requires_action', canCheck: false },
                        state: ['cleared', 'replaced'].includes(state) ? 'completed' : serverState };
                } };
            },
            googleRecoveryMessage: () => '',
            checkGenerationResponse: async id => {
                const response = await context.fetch('/api/backends/chat-completions/generations/' + id + '/check', { method: 'POST' });
                if (!response.ok) throw new Error();
            },
            resumePendingGenerationForCurrentChat: async options => { assert.equal(options.retry, true); assert.equal(options.generationId, 'job'); calls.push('retry'); },
        });
        vm.runInContext(declaration(script, 'function pauseGenerationRecovery(')
            + '\n' + declaration(script, 'function clearPausedGenerationRecovery('), context);
        context.pauseGenerationRecovery('job');
        assert.equal(message, fallback);
        assert.equal(abandon.hidden, true);
        context.pauseGenerationRecovery('job');
        assert.deepEqual(calls, ['lookup'], 'one lookup per pause');
        if (['cleared', 'replaced'].includes(state)) context.clearPausedGenerationRecovery('job');
        if (state === 'replaced') context.pausedGenerationRecoveries.set('job', {});
        resolveStatus();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(message, expected, state);
        assert.deepEqual(calls, ['lookup'], 'status alone never retries or mutates');
        if (['cancelled', 'cleared', 'replaced'].includes(state)) {
            onHidden();
            assert.equal(context.pausedGenerationRecoveries.has('job'), state === 'replaced');
            continue;
        }
        assert.equal(context.pausedGenerationRecoveries.has('job'), true);
        assert.equal(attrs.role, retryable ? 'button' : 'status');
        assert.equal(attrs.tabindex, retryable ? 0 : undefined);
        if (state === 'checking') {
            assert.equal(abandon.hidden, true);
            notice.trigger('click');
            serverState = 'completed';
            await refresh();
            assert.equal(attrs.role, 'button');
            assert.deepEqual(calls, ['lookup', 'lookup']);
            continue;
        }
        if (state === 'partial') {
            const selected = [];
            const newer = { generationId: 'job', chatIdentity: { chatId: 'synthetic-chat' }, anchorMessageUuid: 'original',
                createdAt: 2, state: 'failed', hasPartialReply: true };
            const older = { ...newer, generationId: 'older', createdAt: 1, state: 'deferred' };
            Object.assign(context, {
                isChatSynchronized: () => true, pendingGenerationRecoveryPromise: null, streamingProcessor: null,
                is_send_press: false, chatLoadState: {}, pendingGenerationAdmissions: new Map(),
                getGenerationRecoveryChatIdentity: () => newer.chatIdentity, isSameGenerationRecoveryChatIdentity: (a, b) => a.chatId === b.chatId,
                getServerGenerationRecoveries: async () => [older, newer], listPendingGenerations: () => [],
                listPendingGenerationCancellations: () => [], normalizePendingGeneration: record => record,
                savePendingGeneration: record => { selected.push(record.generationId); return record; },
                reloadCurrentChat: async () => true, isGenerationRecoveryApplied: () => false, chat: [], AIKOBOTS_MESSAGE_UUID_KEY: 'uuid',
                resolveGenerationConflict: async record => calls.push(record.generationId),
            });
            vm.runInContext(declaration(script, 'async function findGenerationRecoveryForCurrentChat(')
                + '\n' + declaration(script, 'async function resumePendingGenerationForCurrentChat('), context);
            for (const key of [null, 'Enter', ' ']) {
                if (key) handlers.get('keydown.generationRecovery')({ target: notice, currentTarget: notice, key, preventDefault() {} });
                else notice.trigger('click');
                await context.pendingGenerationRecoveryPromise;
                context.pausedGenerationRecoveries.set('job', notice);
            }
            assert.deepEqual(selected, ['job', 'job', 'job']);
            assert.deepEqual(calls.filter(call => call === 'job'), selected);
            const conflict = setupRecoveryConflict();
            conflict.context.characters = [{ avatar: 'other', name: 'Other' }];
            context.resolveGenerationConflict = conflict.context.resolveGenerationConflict;
            newer.chatIdentity.groupId = 'group';
            newer.chatIdentity.characterAvatar = 'missing';
            calls.length = 0;
            notice.trigger('click');
            await context.pendingGenerationRecoveryPromise;
            await new Promise(resolve => setImmediate(resolve));
            assert.deepEqual(calls, ['lookup']);
            assert.equal(conflict.replies(), undefined);
            assert.equal(abandon.hidden, false);
            assert.equal(abandon.textContent, 'Discard response');
            await abandon.click();
            assert.deepEqual(calls, ['lookup']);
            context.Popup.show.confirm = async () => 1;
            context.cancelGenerationWithConfirmation = async (id, options) => {
                assert.equal(options.intent, 'discard');
                calls.push(id);
                return true;
            };
            await abandon.click();
            assert.deepEqual(calls, ['lookup', 'job']);
            continue;
        }
        if (state === 'deferred') {
            assert.equal(abandon.hidden, false);
            assert.equal(abandon.textContent, 'Cancel');
            context.AbortSignal = AbortSignal;
            for (const statusCode of [500, 429, 503, 200]) {
                calls.length = 0;
                context.fetch = async (url, options) => {
                    calls.push(options.method, url);
                    return new Response(null, { status: statusCode });
                };
                notice.trigger('click');
                await new Promise(resolve => setImmediate(resolve));
                assert.deepEqual(calls, ['POST', '/api/backends/chat-completions/generations/job/check',
                    statusCode === 200 ? 'lookup' : 'Could not refresh generation jobs. Try Refresh again.']);
            }
            continue;
        }
        notice.trigger('click');
        for (const key of ['Enter', ' ']) handlers.get('keydown.generationRecovery')?.({
            target: notice, currentTarget: notice, key, preventDefault() { calls.push('prevent'); },
        });
        assert.deepEqual(calls, retryable ? ['lookup', 'retry', 'prevent', 'retry', 'prevent', 'retry'] : ['lookup']);
        if (state === 'queued') {
            serverState = 'cancelled';
            await refresh();
            assert.equal(context.pausedGenerationRecoveries.has('job'), false);
        } else if (['completed', 'running', 'failed'].includes(state)) {
            assert.equal(label.textContent, 'synthetic-chat');
            assert.equal(abandon.hidden, false);
            assert.equal(abandon.textContent, state === 'running' ? 'Cancel' : 'Discard response');
            await abandon.click();
            assert.equal(calls.includes('job'), false);
            context.Popup.show.confirm = async () => 1;
            await abandon.click();
            assert.equal(calls.at(-1), 'job');
            assert.equal(context.pausedGenerationRecoveries.has('job'), false);
            assert.equal(context.latestGenerationRecoveries[0].generationId, 'other');
        } else {
            onHidden();
            assert.equal(context.pausedGenerationRecoveries.has('job'), true, 'dismissal preserves the replay gate');
            assert.equal(context.pausedGenerationRecoveries.get('job'), null, 'dismissal releases the toast');
            calls.length = 0;
            context.pauseGenerationRecovery('job');
            assert.equal(context.pausedGenerationRecoveries.get('job'), notice);
            assert.deepEqual(calls, ['lookup'], 'a later pause displays a fresh notice');
            await new Promise(resolve => setImmediate(resolve));
        }
    }
});

test('recovery verifies omitted local jobs and never replays on a failed discovery', async () => {
    const cleared = [];
    const local = { generationId: 'job', chatIdentity: { chatId: 'chat' }, createdAt: Date.now() };
    const context = vm.createContext({
        getGenerationRecoveryChatIdentity: () => local.chatIdentity, listPendingGenerations: () => [local],
        getServerGenerationRecoveries: async () => null, retryRecoveryDiscovery: false,
        isSameGenerationRecoveryChatIdentity: (a, b) => a.chatId === b.chatId,
        listPendingGenerationCancellations: () => [], normalizePendingGeneration: record => record,
        savePendingGeneration() {}, clearPendingGeneration: id => cleared.push(id),
        getRequestHeaders: () => ({}), pendingGenerationAdmissions: new Map(), pausedGenerationRecoveries: new Map(),
    });
    vm.runInContext(declaration(script, 'async function findGenerationRecoveryForCurrentChat('), context);
    assert.equal(await context.findGenerationRecoveryForCurrentChat(), null);
    context.getServerGenerationRecoveries = async () => [];
    context.fetchGenerationResponse = async () => ({ ok: false, status: 404 });
    assert.equal(await context.findGenerationRecoveryForCurrentChat(), null);
    assert.deepEqual(cleared, []);
    context.fetchGenerationResponse = async () => Response.json({ id: 'job', recovery: local, state: 'completed' });
    assert.equal((await context.findGenerationRecoveryForCurrentChat()).state, 'completed');
    context.fetchGenerationResponse = async () => Response.json({ id: 'job', resolved_at: Date.now(), recovery: null });
    assert.equal(await context.findGenerationRecoveryForCurrentChat(), null);
    assert.deepEqual(cleared, ['job']);
    context.listPendingGenerations = () => [];
    context.getServerGenerationRecoveries = async () => [{ ...local, generationId: 'older' }];
    const status = { id: 'job', recovery: local, state: 'failed' };
    context.fetchGenerationResponse = async () => Response.json(status);
    assert.equal((await context.findGenerationRecoveryForCurrentChat('job')).generationId, 'job');
    status.recovery = { ...local, chatIdentity: { chatId: 'different' } };
    assert.equal(await context.findGenerationRecoveryForCurrentChat('job'), null);
    status.recovery = local;
    status.state = 'cancelled';
    assert.equal(await context.findGenerationRecoveryForCurrentChat('job'), null);
    status.state = 'completed';
    status.resolved_at = Date.now();
    assert.equal(await context.findGenerationRecoveryForCurrentChat('job'), null);
    context.fetchGenerationResponse = async () => ({ ok: false, status: 404 });
    assert.equal(await context.findGenerationRecoveryForCurrentChat('job'), null);
    assert.equal((await context.findGenerationRecoveryForCurrentChat()).generationId, 'older');
});

test('an empty Google 503 shows once without offering to discard or obscuring another failed job', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/chat-completion-stream.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const onError = script.indexOf('    async function onError(exception) {');
    for (const [stream, code, count, expected] of [
        [true, 'GOOGLE_503_EXHAUSTED', 10, /HTTP 503 .*before streaming started\. The request was retried 10 times/],
        [true, 'GOOGLE_STREAM_UNAVAILABLE', 0, /503 .*during streaming\. No automatic retries/],
        [true, 'GOOGLE_STREAM_UNAVAILABLE', 1, /503 .*during streaming\. The request was retried once/],
        [false, 'GOOGLE_503_EXHAUSTED', 0, /HTTP 503 .*before streaming started\. No automatic retries/],
    ]) {
        const { context, calls, processor, original, saved } = setup();
        const errors = [];
        const pending = { generationId: 'job', state: 'failed', serverRequestId: 'request', type: 'normal', stream,
            chatCompletionSource: 'makersuite', chatIdentity: { chatId: 'chat' }, anchorMessageUuid: 'message', createdAt: 1 };
        const jobs = [pending];
        const error = { code, upstream_status: 503, retry_count: count };
        const frames = Array.from({ length: count }, (_, i) => ({ x_sillytavern: { googleRetry: { attempt: i + 1, limit: count } } }));
        frames.push({ error });
        Object.assign(context, {
            type: 'normal', t: String.raw, translate: text => text, console: { log() {}, error() {}, warn() {} },
            streamingProcessor: null, is_send_press: false, isActiveSessionLocked: false, AIKOBOTS_MESSAGE_UUID_KEY: 'uuid',
            getGenerationRecoveryChatIdentity: () => pending.chatIdentity, isSameGenerationRecoveryChatIdentity: () => true,
            getServerGenerationRecoveries: async () => jobs, pendingGenerationRecoveryPromise: null,
            listPendingGenerations: () => [], listPendingGenerationCancellations: () => [], savePendingGeneration() {},
            pendingGenerationAdmissions: new Map(), recordGenerationAdmission() {}, beginOpenAIResponseMetadata: () => 'request',
            checkQuotaError() {}, checkModerationError() {}, applyAssemblyResponseMetadata() {}, applyTimedWorldInfoResponseData() {},
            attachOpenAIResponseMetadataOwner: target => target, getRequestHeaders: () => ({}),
            createGoogleRetryNotice: () => ({ show: () => calls.push('retry notice'), clear() {} }),
            getEventSourceStream: () => new TransformStream(),
            createResumableGenerationResponse: () => ({ body: ReadableStream.from(frames.map(frame => ({ data: JSON.stringify(frame) }))) }),
            waitForGenerationResult: async () => Response.json({ error }, { status: 502 }),
            Generate: async (type, options) => {
                calls.push('replay');
                processor.generator = await context.sendOpenAIRequest(type, [], processor.abortController.signal, options).catch(context.onError);
                await processor.generate();
            },
        });
        context.toastr.error = message => errors.push(message);
        vm.runInContext([
            declaration(source, 'export async function consumeChatCompletionStream('),
            declaration(openai, 'function isGoogle503('), declaration(openai, 'function formatProviderErrorMessage('),
            declaration(openai, 'function isFailedGooglePartial('),
            declaration(openai, 'export function tryParseStreamingError('), declaration(openai, 'async function sendOpenAIRequest('),
            script.slice(onError, script.indexOf('\n}', onError)),
            declaration(script, 'function isGenerationRecoveryApplied('), declaration(script, 'async function findGenerationRecoveryForCurrentChat('),
            declaration(script, 'async function resumePendingGenerationForCurrentChat('),
        ].join('\n'), context);
        await context.resumePendingGenerationForCurrentChat({ showPaused: true });
        await context.resumePendingGenerationForCurrentChat({ showPaused: true });
        await context.resumePendingGenerationForCurrentChat({ retry: true });
        assert.equal(errors.length, 1);
        assert.match(errors[0], expected);
        assert.deepEqual(calls, stream ? ['replay', 'unblock', 'reload'] : ['replay', 'unblock']);
        assert.deepEqual(saved(), original);
        jobs.push({ ...pending, generationId: 'later', createdAt: 2 });
        assert.equal((await context.findGenerationRecoveryForCurrentChat()).generationId, 'later');
    }
});

test('replayed Google retry events stay out of reply text and terminal notifications', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/chat-completion-stream.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const notices = [];
    const context = vm.createContext({
        createGoogleRetryNotice: () => ({ show: progress => notices.push(progress.attempt), clear() {} }),
    });
    vm.runInContext(declaration(source, 'export async function consumeChatCompletionStream('), context);
    for (const showGoogleRetry of [false, true]) {
        const events = [{ x_sillytavern: { googleRetry: { attempt: 1, limit: 3 } } }, { text: 'OK' }];
        const body = ReadableStream.from(events.map(event => ({ data: JSON.stringify(event) })));
        const result = await context.consumeChatCompletionStream({ body }, {
            showGoogleRetry, createEventStream: () => new TransformStream(), createState: () => ({}),
            getReply: parsed => parsed.text,
        });
        assert.equal(result.text, 'OK');
        assert.deepEqual(notices, showGoogleRetry ? [1] : []);
    }
});

test('recovery preview only reads the existing result or stream', async () => {
    const context = vm.createContext({
        getRequestHeaders: () => ({}), readGenerationJson: response => response.json(),
        fetchGenerationResponse: async (url, options) => {
            assert.equal(url, '/api/backends/chat-completions/generations/job/result');
            assert.equal(options.method, undefined);
            return Response.json({ text: 'reply' });
        },
        createResumableGenerationResponse: options => options.url,
        consumeChatCompletionStream: async (url, options) => {
            assert.equal(url, '/api/backends/chat-completions/generations/job/stream');
            assert.equal(options.showGoogleRetry, false);
            assert.equal(options.handleChunk({ x_sillytavern: {} }).skip, true);
            return { text: 'reply', swipes: [] };
        },
    });
    vm.runInContext(declaration(openai, 'export async function readRecoveredGeneration('), context);
    for (const stream of [true, false]) {
        const result = await context.readRecoveredGeneration({ generationId: 'job', stream });
        assert.equal(stream ? result.text : result.data.text, 'reply');
    }
});

test('conflict decisions require an explicit action and omit unavailable placement targets', async () => {
    const context = vm.createContext({
        document: { createElement: () => ({ append() {} }) }, POPUP_TYPE: {}, recoveryPopup: null,
        t: strings => strings.join(''), isActiveSessionLocked: false,
        Popup: class {
            constructor(content, type, value, options) {
                assert.equal(options.okButton, false);
                assert.equal(options.onClosing({ result: 0 }), false);
                assert.equal(options.onClosing({ result: null }), false);
                assert.equal(options.onClosing({ result: 2 }), true);
                assert.deepEqual(Array.from(options.customButtons, button => button.text), ['Add to end of chat', 'Discard response']);
            }
            show() { return 2; }
        },
    });
    vm.runInContext(declaration(script, 'async function chooseRecoveryPlacement('), context);
    assert.equal(await context.chooseRecoveryPlacement({ anchor: null }, ['reply'], { name: 'Example' }, 'normal'), 'append');
});

function setupRecoveryConflict() {
    const { context } = setup();
    context.power_user.trim_spaces = true;
    let replies;
    Object.assign(context, {
        requireChatRecovery: reason => assert.equal(reason, 'placement'),
        AbortSignal, PromptReasoning: { getLatestPrefix: () => '' },
        streamingProcessor: null, is_send_press: false, isActiveSessionLocked: false,
        pendingGenerationAdmissions: new Set(), hasActiveMessageEditSession: () => false,
        isSameGenerationRecoveryChatIdentity: () => true, getGenerationRecoveryChatIdentity: () => ({}),
        CHAT_SAVE_RESULT: { SAVED: 'saved' }, flushDebouncedChatSave: async () => 'saved',
        getRequestHeaders: () => ({}), fetchGenerationResponse: async () => Response.json({}),
        readRecoveredGeneration: async () => ({ text: ' world\n', swipes: ['\nnext\n'] }),
        chooseRecoveryPlacement: async (_, texts) => { replies = Array.from(texts); },
    });
    vm.runInContext(declaration(script, 'async function resolveGenerationConflict('), context);
    const pending = { generationId: 'job', state: 'completed', chatIdentity: {} };
    return { context, pending, replies: () => replies };
}

test('changed-chat recovery previews a failed Google stream once without thoughts or error metadata', async () => {
    const { context, pending, replies } = setupRecoveryConflict();
    const stream = fs.readFileSync(new URL('../public/scripts/chat-completion-stream.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const sse = fs.readFileSync(new URL('../public/scripts/sse-stream.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    Object.assign(pending, { state: 'failed', stream: true, hasPartialReply: true, chatCompletionSource: 'makersuite' });
    const part = (text, thought = false) => ({ candidates: [{ content: { parts: [{ text, thought }] } }] });
    const frames = [
        part('Synthetic thought', true), part('Hel'), { x_sillytavern: { googleRetry: { attempt: 1, limit: 5 } } },
        part('lo'), { x_sillytavern: failedGoogleResult.x_sillytavern }, { error: failedGoogleResult.error },
    ];
    const reads = [];
    Object.assign(context, {
        TextDecoderStream, TransformStream, MessageEvent, oai_settings: { show_thoughts: true },
        createGoogleRetryNotice: () => ({ clear() {}, show: () => assert.fail('Unexpected retry notice') }),
        fetchGenerationResponse: async (url, options) => {
            assert.equal(url, '/api/chats/generation-recovery');
            reads.push(JSON.parse(options.body).action);
            return Response.json({});
        },
        createResumableGenerationResponse: options => {
            reads.push(options.url);
            return new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join('') + 'data: [DONE]\n\n');
        },
    });
    vm.runInContext([
        declaration(sse, 'class EventSourceStream'), declaration(stream, 'export async function consumeChatCompletionStream('),
        declaration(openai, 'export const chat_completion_sources ='), declaration(openai, 'export function getStreamingReply('),
        declaration(openai, 'export async function readRecoveredGeneration('), declaration(script, 'function interruptedReplyText('),
    ].join('\n'), context);
    await context.resolveGenerationConflict(pending);
    assert.deepEqual(replies(), ['Hello']);
    assert.deepEqual(reads, ['preview', '/api/backends/chat-completions/generations/job/stream']);
});

test('changed-chat recovery previews only a verified failed Google answer from HTTP 502', async () => {
    const { context, pending, replies } = setupRecoveryConflict();
    Object.assign(pending, { state: 'failed', stream: false, hasPartialReply: true });
    Object.assign(context, {
        readGenerationJson: response => response.json(),
        fetchGenerationResponse: async url => url.endsWith('/result')
            ? Response.json(failedGoogleResult, { status: 502 }) : Response.json({}),
    });
    vm.runInContext([declaration(script, 'function interruptedReplyText('),
        declaration(openai, 'function isFailedGooglePartial('), declaration(openai, 'export async function readRecoveredGeneration('),
        declaration(script, 'export function extractMessageFromData(')].join('\n'), context);
    await context.resolveGenerationConflict(pending);
    assert.deepEqual(replies(), ['Hello']);
    for (const data of [{ ...failedGoogleResult, x_sillytavern: {} }, { ...failedGoogleResult, choices: [] }]) {
        context.fetchGenerationResponse = async () => Response.json(data, { status: 502 });
        await assert.rejects(context.readRecoveredGeneration(pending), /unavailable/);
    }
});

test('conflict recovery retries unreadable or incomplete output and only discards empty output after confirmation', async () => {
    const { context, pending } = setupRecoveryConflict();
    pending.chatIdentity.characterAvatar = 'alice';
    let reads = 0;
    let confirmations = 0;
    const actions = [];
    Object.assign(context, {
        characters: [{ avatar: 'alice', name: 'Alice' }],
        document: { createElement: () => ({ append() {} }) }, POPUP_TYPE: {}, recoveryPopup: null,
        readRecoveredGeneration: async () => {
            if (++reads === 1) throw new Error('Unavailable');
            if (reads === 2) return { text: 'reply', swipes: [' '] };
            return { data: { choices: [{ message: { content: null, tool_calls: [{}] } }] } };
        },
        Popup: class {
            static show = { confirm: () => ++confirmations === 2 };
            constructor(content, type, value, options) {
                assert.deepEqual(Array.from(options.customButtons, button => button.text),
                    reads < 3 ? ['Retry', 'Discard response'] : ['Discard response']);
            }
            show() { return 2; }
        },
        fetchGenerationResponse: async (_, options) => {
            const { action, texts } = JSON.parse(options.body);
            actions.push(action);
            assert.equal(texts, undefined);
            return Response.json({ can_swipe: true, can_insert: true, resolved: action === 'discard' });
        },
        queueChatRevisionOperation: operation => operation(), getChatSaveSessionId: () => 'session',
        clearPendingGeneration() {}, latestGenerationRecoveries: [], renderChatWorkspaceTabs() {}, reloadCurrentChat: () => false,
    });
    vm.runInContext(declaration(script, 'export function extractMessageFromData(') + '\n'
        + declaration(script, 'async function chooseRecoveryPlacement('), context);
    await context.resolveGenerationConflict(pending);
    assert.equal(reads, 3);
    assert.equal(confirmations, 2);
    assert.deepEqual(actions, ['preview', 'preview', 'preview', 'preview', 'discard']);
});

test('recovery trims ordinary replies but keeps continuation separators', async () => {
    const { context, pending, replies } = setupRecoveryConflict();
    await context.resolveGenerationConflict({ ...pending, type: 'continue' });
    assert.deepEqual(replies(), [' world', '\nnext']);
    await context.resolveGenerationConflict({ ...pending, type: 'normal' });
    assert.deepEqual(replies(), ['world', 'next']);
});

test('group recovery cleans replies as the recorded speaker without changing the active speaker', async () => {
    const { context, pending, replies } = setupRecoveryConflict();
    pending.chatIdentity = { groupId: 'group', characterAvatar: 'alice' };
    context.power_user.allow_name2_display = false;
    Object.assign(context, {
        selected_group: 'group', groups: [{ id: 'group', members: ['alice', 'bob'] }],
        characters: [{ avatar: 'alice', name: 'Alice' }, { avatar: 'bob', name: 'Bob' }],
        getCustomStoppingStrings: () => [], onlyUnique: () => true, escapeRegex: name => name,
        readRecoveredGeneration: async () => ({ text: 'Alice: Hello.\nBob: Hi.', swipes: ['Alice: Hi.'] }),
    });
    vm.runInContext(declaration(script, 'function cleanGroupMessage(') + '\n'
        + declaration(script, 'export function getStoppingStrings('), context);
    for (const name of ['Bob', '']) {
        context.name2 = name;
        await context.resolveGenerationConflict(pending);
        assert.deepEqual(replies(), ['Hello.', 'Hi.']);
        assert.equal(context.name2, name);
    }
    pending.chatIdentity.characterAvatar = 'missing';
    await assert.rejects(context.resolveGenerationConflict(pending), /Recovery speaker unavailable/);
});

test('unsafe recovery targets open conflict resolution without cancellation or edits', async () => {
    for (const reason of ['RECOVERY_ANCHOR_CHANGED', 'RECOVERY_SWIPE_CHANGED']) {
        const calls = [];
        const chat = [{ uuid: 'other' }, { uuid: 'anchor' }];
        const pending = { generationId: 'job', chatIdentity: {}, anchorMessageUuid: reason === 'RECOVERY_ANCHOR_CHANGED' ? 'stale' : 'anchor',
            swipeTarget: reason === 'RECOVERY_SWIPE_CHANGED' ? { messageId: 0 } : null };
        const context = vm.createContext({
            chat, chatLoadState: {}, AIKOBOTS_MESSAGE_UUID_KEY: 'uuid', streamingProcessor: null, is_send_press: false, isActiveSessionLocked: false,
            pendingGenerationRecoveryPromise: null, pausedGenerationRecoveries: new Map(),
            findGenerationRecoveryForCurrentChat: async () => pending,
            isSameGenerationRecoveryChatIdentity: () => true, getGenerationRecoveryChatIdentity: () => ({}),
            isGenerationRecoveryApplied: () => false, t: strings => strings.join(''), getRequestHeaders: () => ({}),
            isChatSynchronized: () => true,
            resolveGenerationConflict: async record => calls.push(record.generationId),
            console: { warn() { assert.fail('recovery must not throw'); } },
        });
        vm.runInContext(declaration(script, 'async function resumePendingGenerationForCurrentChat('), context);
        await context.resumePendingGenerationForCurrentChat();
        assert.deepEqual(calls, ['job']);
        assert.deepEqual(chat, [{ uuid: 'other' }, { uuid: 'anchor' }]);
    }
});

test('session takeover parks streaming and polling without cancelling or clearing recovery', async () => {
    for (const streaming of [true, false]) {
        const { context, processor, calls } = setup();
        Object.assign(context, {
            streamingProcessor: streaming ? processor : null, abortController: new AbortController(),
            ensureActiveSessionLockModal: () => ({}), chatSaveDirty: true, getActiveChatRevisionKey: () => 'source',
            updateActiveSessionReadOnlyControls() {}, activeSessionVerifyTimer: null, recoveryPopup: null,
            stopActiveSessionHeartbeat() {}, stopWorkspaceGenerationRefresh() {}, cancelTtsPlay() {},
            activeSessionDelivery: new AbortController(),
            is_send_press: true, isActiveSessionLocked: false,
            ACTIVE_SESSION_LOCK_MESSAGE: 'Read-only', translate: value => value,
            usesDetachedGeneration: true, generationId: 'job', getRequestHeaders: () => ({}),
            cancelGenerationWithConfirmation: () => calls.push('cancel'),
        });
        context.document.head = { append() {} };
        context.document.createElement = () => ({});
        context.document.querySelectorAll = () => [];
        const listener = openai.slice(openai.indexOf('const cancelGeneration = () =>'), openai.indexOf('const googleRetry = createGoogleRetryNotice()'));
        assert.ok(listener.includes("signal.addEventListener('abort'"));
        vm.runInContext([
            declaration(script, 'function parkGenerationDelivery('),
            declaration(script, 'function setActiveSessionLocked('),
            `function watchDelivery(signal) { ${listener} }`,
        ].join('\n'), context);
        if (streaming) {
            context.watchDelivery(AbortSignal.any([context.abortController.signal, processor.abortController.signal]));
            processor.generator = async function* () {
                yield { text: 'Partial' };
                context.setActiveSessionLocked(true);
                yield { text: 'Buffered' };
            };
            processor.generator.generationId = 'job';
            await processor.generate();
            assert.equal(processor.detachedRecoveryParked, true);
            assert.equal(processor.interrupted, false);
        } else {
            Object.assign(context, {
                foregroundGenerationPromise: null, foregroundGenerationId: '', foregroundGenerationReadiness: { notify() {} },
                takeDeferredTemporaryGenerationAttempt() {}, createTemporaryGenerationAttempt() {},
                finalizeTemporaryGenerationAttempt() {}, deferTemporaryGenerationAttempt() {},
                setGenerationPreflightIndicator() {}, beginMobileBackgroundAudioGeneration: () => () => {},
                generateInternal: async (_type, { signal }) => {
                    context.watchDelivery(signal);
                    context.foregroundGenerationId = 'job';
                    context.setActiveSessionLocked(true);
                    // Polling attaches the job ID to errors raised during a result fetch.
                    throw Object.assign(signal.reason, { generationId: 'job' });
                },
            });
            vm.runInContext(declaration(script, 'export async function Generate('), context);
            assert.equal((await context.Generate('normal')).generationParked, true);
        }
        assert.equal(context.isActiveSessionLocked, true);
        assert.equal(context.pausedGenerationRecoveries.has('job'), false);
        assert.deepEqual(calls.filter(call => ['cancel', 'clear', 'ack', 'append', 'reload'].includes(call)), []);
    }
});

test('programmatic stops preserve their cause on both abort signals', () => {
    for (const reason of ['SCRIPT_STOP', 'USER_STOP', 'APPLICATION_ABORT']) {
        const env = setup();
        const controller = new AbortController();
        const context = env.context;
        Object.assign(context, { streamingProcessor: env.processor, abortController: controller, hideStopButton() {} });
        vm.runInContext(declaration(script, 'export function stopGeneration('), context);
        if (reason === 'APPLICATION_ABORT') context.stopGeneration();
        else context.stopGeneration(reason);
        assert.equal(controller.signal.reason.generationCancellationCode, reason);
        assert.equal(env.processor.abortController.signal.reason.generationCancellationCode, reason);
        assert.equal(env.processor.abortController.signal.reason.name, 'AbortError');
    }
});

test('authoritative reload reports failure through its mutex for direct and group chats', async () => {
    for (const group of [false, true]) {
        let loaded = false;
        const context = vm.createContext({
            selected_group: group ? 'group' : null, this_chid: 0, chat: [],
            isChatSynchronized: () => true, resumeChatRecovery() {},
            deferredAuthoritativeReloadChatIdentity: null,
            deferChatReloadForMessageEdit: () => false, isLoaderVisible: () => true,
            preserveNeutralChat() {}, clearChat: async () => {}, refreshSwipeButtons() {},
            getChat: async () => loaded, getGroupChat: async () => loaded,
        });
        vm.runInContext(declaration(script, 'export async function reloadCurrentChatUnsafe(')
            + '\n' + declaration(script, 'export async function reloadCurrentChat('), context);
        context.reloadChatMutex = new SimpleMutex(context.reloadCurrentChatUnsafe);
        assert.equal(await context.reloadCurrentChat(), false);
        loaded = true;
        assert.equal(await context.reloadCurrentChat(), true);
        context.isChatSynchronized = () => false;
        assert.equal(await context.reloadCurrentChat({ flushPendingSave: false }), false);
        assert.equal(await context.reloadCurrentChatUnsafe({ discardMessageEdit: true }), false);
        context.isChatSynchronized = () => true;
        context.reloadChatMutex.isBusy = true;
        assert.equal(await context.reloadCurrentChat(), undefined);
    }
});

test('generation cleanup refreshes stale top-bar actions while preserving group and chat restrictions', () => {
    for (const mode of ['chat', 'group', 'no-chat']) {
        const buttons = Object.fromEntries(['chatManager', 'newChat', 'closeChat', 'renameChat', 'search', 'deleteChat']
            .map(name => [name, {}]));
        let stopDisplay = 'flex';
        const events = [];
        const context = vm.createContext({
            is_send_press: true, selected_group: mode === 'group' ? 'group' : null,
            is_group_generating: mode === 'group', isManageChatsActionPending: false,
            topChatButtons: buttons, getCurrentChatId: () => mode === 'no-chat' ? '' : 'synthetic-chat',
            hasActiveChatContext: () => mode !== 'no-chat',
            setTopChatActionDisabled: (button, disabled) => { button.disabled = Boolean(disabled); },
            streamingProcessor: null, abortController: new AbortController(), chat: [],
            event_types: { GENERATION_ENDED: 'ended', GENERATION_STOPPED: 'stopped' },
            eventSource: { emit: event => events.push(event) },
            $: () => ({ css: value => {
                if (typeof value === 'string') return stopDisplay;
                stopDisplay = value.display;
            } }),
            document: { body: { dataset: { generating: 'true' } } },
            setGenerationPreflightIndicator() {}, swipes: false, is_delete_mode: false,
            hasActiveMessageEditSession: () => false, shouldRestoreSwipeButtons: () => false,
        });
        vm.runInContext([
            'function isTopChatInteractionBusy(', 'function normalizeTopChatFileName(',
            'function setTopChatAvailabilityState(', 'function hideStopButton(',
            'export function stopGeneration(', 'export function activateSendButtons(',
        ].map(signature => declaration(script, signature)).join('\n'), context);

        context.stopGeneration('USER_STOP');
        // The debounced refresh runs before asynchronous final saving has finished.
        context.setTopChatAvailabilityState(mode !== 'no-chat');
        assert.equal(buttons.newChat.disabled, true);
        assert.equal(buttons.search.disabled, mode === 'no-chat');
        assert.equal(context.is_send_press, true);
        assert.equal(stopDisplay, 'none');

        context.activateSendButtons();
        assert.equal(context.is_send_press, false);
        assert.deepEqual(events, ['ended', 'stopped'], 'cleanup does not emit another completion event');
        assert.equal(buttons.chatManager.disabled, mode === 'group');
        assert.equal(buttons.newChat.disabled, mode === 'group');
        for (const name of ['closeChat', 'renameChat', 'deleteChat']) {
            assert.equal(buttons[name].disabled, mode !== 'chat', `${mode}: ${name}`);
        }
        assert.equal(buttons.search.disabled, mode === 'no-chat');
    }
});

test('Keep defers generation placement before flushing or acknowledging output', async () => {
    const { context, pending } = setupRecoveryConflict();
    context.isChatSynchronized = () => false;
    context.flushDebouncedChatSave = () => assert.fail('flushed during Keep');
    context.clearPendingGeneration = () => assert.fail('forgot pending output');
    await context.resolveGenerationConflict(pending);
});

test('recovery keeps drafts on dismissal, failed reads, and edits during replacement', async () => {
    for (const choice of [null, 0, 1]) {
        const state = { key: 'chat', reason: 'rejected', version: 0, drafts: new Set() };
        let reads = 0;
        let replacements = 0;
        const context = vm.createContext({
            recovery: state, getActiveChatRevisionKey: () => 'chat', getChatSaveRevision: () => 5,
            chatRevisionOperationQueue: Promise.resolve(), chat_metadata: {},
            showRecoveryWarning() {}, recoveryDrafts: () => ['text'], hasRecoveryWork: () => true,
            Popup: { show: { confirm: async () => choice } }, POPUP_RESULT: { AFFIRMATIVE: 1 },
            t: parts => parts.join(''), toastr: { error() {}, info() {}, success() {} },
            is_send_press: false, isPendingStreamingSqliteMutationActive: () => false,
            hasActiveSwipeOperation: () => false, messageEditSaveInFlight: false,
            getInitialChatDisplayCount: () => 10, chunkedPayloadIncludesLatestTail: () => true,
            fetchChunkedChat: async () => {
                if (++reads === 1) throw new Error('offline');
                if (reads === 2) state.version++;
                return { revisionChatKey: 'chat', chat_revision: 5, messages: [] };
            },
            validateChunkedChatPayload: payload => payload, isViewingLiveTail: () => true,
            reloadChatMutex: { update: async () => { replacements++; return true; } },
            reviewStmbOperations() {}, resumePendingGenerationForCurrentChat() {}, chat: [],
        });
        vm.runInContext(declaration(script, 'async function recoverChat('), context);
        await context.recoverChat(state);
        assert.equal(context.recovery, state);
        assert.equal(replacements, 0);
        if (choice !== 1) {
            assert.equal(state.kept, true);
            assert.equal(reads, 0);
        } else {
            assert.equal(reads, 1);
            await context.recoverChat(state, true);
            assert.equal(replacements, 0);
            await context.recoverChat(state, true);
            assert.equal(replacements, 1);
            assert.equal(context.recovery, null);
        }
    }
});

test('a required partial read retries once without adopting older or newer revisions', async () => {
    for (const incoming of [4, 6]) {
        let reads = 0;
        let recoveries = 0;
        const context = vm.createContext({
            getActiveChatRevisionKey: () => 'chat', getChatSaveRevision: () => 5,
            chatRevisionOperationQueue: Promise.resolve(),
            isChatSynchronized: () => true, requireChatRecovery: () => recoveries++,
            fetchChunkedChat: async () => {
                reads++;
                return { revisionChatKey: 'chat', header: { chat_revision: incoming } };
            },
        });
        vm.runInContext(declaration(script, 'function matchesChatRevision(') + '\n'
            + declaration(script, 'async function readCurrentRange('), context);
        assert.equal(await context.readCurrentRange({ count: 1 }), null);
        assert.equal(reads, 2);
        assert.equal(recoveries, 1);
    }
});

test('a range read overtaken by a successful edit or swipe waits for its acknowledgement', async () => {
    for (const incoming of [5, 6]) {
        let revision = 5;
        let finishWrite;
        let reads = 0;
        const context = vm.createContext({
            getActiveChatRevisionKey: () => 'chat', getChatSaveRevision: () => revision,
            chatRevisionOperationQueue: new Promise(resolve => { finishWrite = resolve; }),
            isChatSynchronized: () => true, requireChatRecovery: () => assert.fail('Unnecessary recovery'),
            fetchChunkedChat: async () => ({ revisionChatKey: 'chat', chat_revision: ++reads === 1 ? incoming : revision }),
        });
        vm.runInContext(declaration(script, 'function matchesChatRevision(') + '\n'
            + declaration(script, 'async function readCurrentRange('), context);
        // Both reads see the commit before the local acknowledgement arrives.
        if (incoming === 5) revision = 6;
        const read = context.readCurrentRange({ count: 1 });
        await Promise.resolve();
        revision = 6;
        finishWrite();
        assert.equal((await read).chat_revision, 6);
        assert.equal(reads, incoming === 6 ? 1 : 2);
    }
});

test('navigation requires confirmation for protected work and rechecks its destination and drafts', async () => {
    for (const outcome of ['cancel', 'leave', 'changed', 'missing destination', 'changed chat', 'destructive']) {
        let key = 'chat';
        let available = true;
        let clears = 0;
        let cancellations = 0;
        const state = { key, reason: 'uncertain', version: 0, drafts: new Set(['draft']), pendingRequest: { operationId: 'original' } };
        const context = vm.createContext({
            recovery: state, getActiveChatRevisionKey: () => key,
            isChatSynchronized: () => false, blockMessageEditNavigation: () => true,
            is_send_press: false, is_group_generating: false, isChatSaving: false, messageEditSaveInFlight: false,
            isPendingStreamingSqliteMutationActive: () => false, hasActiveSwipeOperation: () => false,
            reloadChatMutex: { isBusy: false }, chatRevisionOperationQueue: Promise.resolve(),
            waitForSqliteMessageUpdateSaveQueue: async () => {}, chat_metadata: {},
            recoveryDrafts: value => [...value.drafts],
            Popup: { show: { confirm: async () => {
                if (outcome === 'changed') state.drafts.add('new draft');
                if (outcome === 'missing destination') available = false;
                if (outcome === 'changed chat') key = 'other';
                return outcome === 'cancel' ? 0 : 1;
            } } },
            POPUP_RESULT: { AFFIRMATIVE: 1 }, t: parts => parts.join(''), toastr: { warning() {} },
            showRecoveryWarning() {}, cancelPendingSqliteAutoEditSave: () => cancellations++,
            clearChat: async options => {
                assert.equal(options.authorization, state);
                assert.equal(options.flushPendingSave, false);
                assert.equal(state.leaving, true);
                clears++;
            },
            deferredAuthoritativeReloadChatIdentity: {},
        });
        vm.runInContext(declaration(script, 'export async function clearChatForNavigation('), context);
        assert.equal(await context.clearChatForNavigation({ flushPendingSave: false,
            allowRecoveryDiscard: outcome !== 'destructive', validateDestination: () => available }), outcome === 'leave');
        assert.equal(clears, outcome === 'leave' ? 1 : 0);
        assert.equal(cancellations, clears);
        assert.equal(context.recovery, outcome === 'leave' ? null : state);
        assert.equal(state.pendingRequest.operationId, 'original');
    }
});

/** Pause navigation between stream cancellation and swipe cleanup. */
async function startSwipeNavigation(workspace = false, beforeNavigation = null) {
    const { context, processor, calls } = setup({ type: 'swipe' });
    const controller = processor.abortController;
    context.chat[0].swipe_id = 1;
    context.chat[0].mes = context.chat[0].swipes[1] = 'partial';
    context.document.body = { dataset: {} };
    Object.assign(context, {
        is_send_press: true, is_group_generating: false, foregroundGenerationId: 'job',
        foregroundGenerationReadiness: {}, waitForGenerationReadiness, waitForGenerationSettlement,
        streamingProcessor: processor, isChatSaving: false, chatSaveDirty: false,
        hasPendingDebouncedChatSave: () => false, hasPendingMetadataSave: () => false,
        pendingSqliteAutoEditMessage: null, messageEditSaveInFlight: false, pendingMessageUpdates: 0,
        isChatSynchronized: () => true, blockMessageEditNavigation: () => false,
        swipeState: 1, SWIPE_STATE: { SWIPING: 1, NONE: 0 }, willGenerateSwipe: true,
        showSwipeButtons: () => calls.push('released'), resumeChatRecovery() {}, setTimeout,
        resumeChatSaveAfterSwipeGeneration: () => calls.push('save'),
        clearChat: ({ flushPendingSave }) => calls.push(flushPendingSave ? 'flush' : 'clear'),
    });
    context.generation = context.foregroundGenerationPromise = new Promise(resolve => {
        controller.signal.addEventListener('abort', () => {
            context.is_send_press = false;
            context.chatLoadState.parkedStreamKey = 'source';
            resolve(controller.signal.reason);
        });
    });
    vm.runInContext([
        declaration(script, 'function hasActiveSwipeOperation('),
        declaration(script, 'function parkGenerationDelivery('),
        declaration(script, 'function blockParkingForPendingWrites('),
        declaration(script, 'async function settleParkingWrites('),
        declaration(script, 'function observeIndependentWrite('),
        declaration(script, 'async function openChatWorkspaceTab('),
        declaration(script, 'async function parkForegroundGeneration('),
        declaration(script, 'export function isGenerating('),
        declaration(script, 'export async function clearChatForNavigation('),
        'function recoverParkedStream() {}',
        script.slice(script.indexOf('    async function endSwipe('), script.indexOf('    async function standardSwipe(')),
    ].join('\n'), context);
    Object.assign(context, {
        isCurrentWorkspaceTab: () => false, rememberCurrentChatWorkspaceTab() {},
        normalizeTopChatFileName: id => id, openManageChatsOwnerChat: () => calls.push('open'),
    });
    beforeNavigation?.(context);
    const navigation = workspace
        ? context.openChatWorkspaceTab({ ownerType: 'group', ownerId: 'group', chatId: 'destination' })
        : context.clearChatForNavigation({ parkGeneration: true });
    if (beforeNavigation) return { context, calls, navigation };
    await context.generation;
    // The swipe animation can finish after foreground delivery has stopped.
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, []);
    return { context, calls, navigation };
}

test('parking waits for independent writes and preserves earlier failures', async () => {
    for (const result of ['saved', 'failed', 'rejected', 'replaced', 'timeout']) {
        const first = Promise.withResolvers();
        const second = Promise.withResolvers();
        const { context, calls, navigation } = await startSwipeNavigation(true, ctx => {
            ctx.CHAT_SAVE_RESULT = { SAVED: 'saved' };
            ctx.observeIndependentWrite(first.promise);
            ctx.observeIndependentWrite(second.promise);
            if (result === 'timeout') ctx.settlePromiseBefore = async () => false;
        });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(context.streamingProcessor.abortController.signal.aborted, false);
        if (result === 'replaced') context.foregroundGenerationId = 'another-job';
        if (result === 'rejected') first.reject(new Error('synthetic failure'));
        else first.resolve(result === 'failed' ? 'failed' : 'saved');
        second.resolve('saved');
        if (result === 'saved') {
            await context.generation;
            await context.endSwipe();
        }
        await navigation;
        assert.equal(calls.includes('open'), result === 'saved', result);
        assert.equal(context.streamingProcessor.abortController.signal.aborted, result === 'saved', result);
    }
});

test('parking waits for a second independent write started during settlement', async () => {
    const first = Promise.withResolvers();
    const second = Promise.withResolvers();
    const { context, navigation, calls } = await startSwipeNavigation(true, ctx => {
        ctx.CHAT_SAVE_RESULT = { SAVED: 'saved' };
        ctx.observeIndependentWrite(first.promise);
    });
    await new Promise(resolve => setImmediate(resolve));
    context.observeIndependentWrite(second.promise);
    first.resolve('saved');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(context.streamingProcessor.abortController.signal.aborted, false);
    second.resolve('saved');
    await context.generation;
    await context.endSwipe();
    await navigation;
    assert.ok(calls.includes('open'));
});

test('parking leaves a reply that entered finalization during an edit alone', async () => {
    const edit = Promise.withResolvers();
    const reply = Promise.withResolvers();
    const { context, navigation, calls } = await startSwipeNavigation(true, ctx => {
        ctx.CHAT_SAVE_RESULT = { SAVED: 'saved' };
        ctx.observeIndependentWrite(edit.promise);
        ctx.foregroundGenerationPromise = reply.promise;
        ctx.flushDebouncedChatSave = async () => 'saved';
        ctx.swipeState = 0;
    });
    await new Promise(resolve => setImmediate(resolve));
    context.streamingProcessor.isFinished = true;
    edit.resolve('saved');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(context.streamingProcessor.abortController.signal.aborted, false);
    assert.deepEqual(calls, []);
    context.is_send_press = false;
    reply.resolve();
    await navigation;
    assert.deepEqual(calls, ['open']);
});

test('parking waits for swipe cleanup without saving a materialized partial slot', async () => {
    const { context, calls, navigation } = await startSwipeNavigation();
    await context.endSwipe();
    assert.equal(await navigation, true);
    assert.equal(context.document.body.dataset.swiping, undefined);
    assert.deepEqual(calls, ['released', 'clear']);
});

test('navigation keeps edits and saves started during swipe cleanup', async () => {
    for (const change of ['draft', 'save']) {
        const { context, calls, navigation } = await startSwipeNavigation();
        if (change === 'draft') context.blockMessageEditNavigation = () => true;
        else context.chatSaveDirty = true;
        await context.endSwipe();
        assert.equal(await navigation, false, change);
        assert.deepEqual(calls, change === 'draft' ? ['released'] : ['released', 'pending-notice']);
    }
});

test('workspace switches retain saves and drafts created during swipe cleanup', async () => {
    for (const change of ['draft', 'dirty', 'targeted', 'none']) {
        const { context, calls, navigation } = await startSwipeNavigation(true);
        if (change === 'draft') context.blockMessageEditNavigation = () => true;
        if (change === 'dirty') context.chatSaveDirty = true;
        if (change === 'targeted') context.pendingMessageUpdates = 1;
        await context.endSwipe();
        await navigation;
        assert.equal(calls.includes('open'), change === 'none', change);
        assert.equal(calls.includes('save'), false);
        assert.equal(context.chatSaveDirty, change === 'dirty');
    }
});

test('portrait switches park without patron access and restore the source if the destination changes', async () => {
    for (const [sourceGroup, destination, streaming, replaceDestination] of [
        [null, 'character', true],
        ['source-group', 'character', false],
        [null, 'group', true],
        [null, 'character', true, true],
        ['source-group', 'group', true, true],
    ]) {
        const { context, processor, calls } = setup();
        const controller = processor.abortController;
        Object.assign(context, {
            characters: [{}, { avatar: 'target.png', chat: 'last' }], groups: [{ id: 'group', chat_id: 'last' }],
            this_chid: 0, selected_group: sourceGroup, is_group_generating: Boolean(sourceGroup),
            is_send_press: true, isChatSaving: false, isPatron: () => false,
            chatSaveDirty: true, hasPendingDebouncedChatSave: () => false, hasPendingMetadataSave: () => false,
            pendingSqliteAutoEditMessage: null, messageEditSaveInFlight: false, pendingMessageUpdates: 0,
            foregroundGenerationId: 'job', foregroundGenerationReadiness: {}, waitForGenerationReadiness, waitForGenerationSettlement,
            streamingProcessor: streaming ? processor : null, abortController: controller,
            getActiveChatRevisionKey: () => 'source', blockMessageEditNavigation: () => false,
            confirmCharacterEditorNavigation: async () => true, deferLoader: () => ({ clear: async () => {} }),
            clearChat: async ({ flushPendingSave }) => {
                assert.equal(flushPendingSave, false);
                assert.equal(context.is_send_press || context.is_group_generating, false);
                context.chatLoadState = {};
                calls.push('clear chat');
            },
            discardTemporaryCharacterChat() {}, cancelTtsPlay() {}, resetSelectedGroup() {}, setCharacterId() {},
            select_group_chats() {}, clearManualSpeakerQueue() {}, setCharacterName() {}, setEditedMessageId() {}, updateChatMetadata() {},
            unshallowCharacter: async () => {},
            stageRecoveryChatDestination: async () => ({ storageMode: 'sqlite', header: { chat_revision: 1 }, messages: [] }),
            loadCharacterChat: () => calls.push('character'), getGroupChat: () => calls.push('group'),
        });
        const stopped = new Promise(resolve => controller.signal.addEventListener('abort', resolve, { once: true }));
        processor.generator = async function* () {
            await stopped;
            if (replaceDestination) {
                context.characters[1] = { ...context.characters[1] };
                context.groups[0] = { ...context.groups[0] };
            }
            // Delivery can already have another token buffered when navigation parks the stream.
            yield { text: 'buffered' };
        };
        processor.generator.generationId = 'job';
        context.unblockGeneration = () => { context.is_send_press = false; };
        context.foregroundGenerationPromise = (streaming ? processor.generate() : stopped.then(context.unblockGeneration))
            .then(async () => {
                context.streamingProcessor = null;
                // Discovery can finish before the group wrapper settles and navigation revalidates.
                if (sourceGroup && replaceDestination) await context.resumePendingGenerationForCurrentChat();
                context.is_group_generating = false;
                calls.push('settled');
            });
        const pending = { generationId: 'job', type: 'normal', anchorMessageUuid: 'anchor', outputMessageUuid: 'message' };
        let refresh;
        Object.assign(context, {
            AIKOBOTS_MESSAGE_UUID_KEY: 'uuid', isActiveSessionLocked: false, recovery: null,
            pendingGenerationRecoveryPromise: null, findGenerationRecoveryForCurrentChat: async () => pending,
            getGenerationRecoveryChatIdentity: () => ({}), isSameGenerationRecoveryChatIdentity: () => true,
            setTimeout: callback => { refresh = callback; },
            showRecoveryWarning() {}, chatRevisionOperationQueue: Promise.resolve(), chat_metadata: {},
            recoveryDrafts: () => [], hasRecoveryWork: () => false, hasActiveSwipeOperation: () => false,
            clearPendingStreamingSqliteMutation: () => { context.isPendingStreamingSqliteMutationActive = () => false; },
            getChatSaveRevision: () => 1, getInitialChatDisplayCount: () => 10, isViewingLiveTail: () => true,
            fetchChunkedChat: async () => ({ revisionChatKey: 'source', chat_revision: 1, messages: [{ uuid: 'anchor' }] }),
            chunkedPayloadIncludesLatestTail: () => true, validateChunkedChatPayload: payload => payload,
            reloadChatMutex: new SimpleMutex(async ({ replacement }) => {
                calls.push('reload');
                context.chat = replacement.messages;
                context.chatLoadState = {};
                return true;
            }),
            reviewStmbOperations() {}, Generate: async () => calls.push('replay'),
        });
        context.toastr.success = () => {};
        context.toastr.error = () => calls.push('refresh failed');
        vm.runInContext([
            declaration(script, 'export function isChatSynchronized('),
            declaration(script, 'function requireChatRecovery('),
            declaration(script, 'async function recoverChat('),
            declaration(script, 'function isGenerationRecoveryApplied('),
            declaration(script, 'async function resumePendingGenerationForCurrentChat('),
            declaration(script, 'function recoverParkedStream('),
            declaration(script, 'function parkGenerationDelivery('),
            declaration(script, 'function blockParkingForPendingWrites('),
            declaration(script, 'async function settleParkingWrites('),
            declaration(script, 'async function parkForegroundGeneration('),
            declaration(script, 'export function isGenerating('),
            declaration(script, 'export async function clearChatForNavigation('),
            declaration(script, 'export async function selectCharacterById('),
            declaration(groupChats, 'export async function openGroupById('),
        ].join('\n'), context);
        const switchChat = () => destination === 'character' ? context.selectCharacterById(1) : context.openGroupById('group');
        await switchChat();
        assert.equal(controller.signal.aborted, false);
        assert.deepEqual(calls.splice(0), ['pending-notice']);
        context.chatSaveDirty = false;
        await switchChat();
        assert.equal(controller.signal.reason?.generationParked, true);
        assert.equal(controller.signal.reason.discardEphemeralMessage, true);
        if (streaming) assert.equal(processor.detachedRecoveryParked, true);
        if (replaceDestination) {
            assert.equal(context.isChatSynchronized(), false);
            await context.resumePendingGenerationForCurrentChat();
            assert.deepEqual(calls, ['settled'], 'the local output UUID must never acknowledge a parked job');
            const recover = context.recoverChat;
            let recoveryTask;
            context.recoverChat = state => { recoveryTask = recover(state); };
            const fetchTail = context.fetchChunkedChat;
            context.fetchChunkedChat = async () => { throw new Error('offline'); };
            refresh();
            await recoveryTask;
            await context.resumePendingGenerationForCurrentChat();
            assert.deepEqual(calls, ['settled', 'refresh failed']);
            context.fetchChunkedChat = fetchTail;
            await recover(context.recovery);
            await context.pendingGenerationRecoveryPromise;
            assert.deepEqual(calls, ['settled', 'refresh failed', 'reload', 'replay']);
            continue;
        }
        assert.equal(refresh, undefined);
        assert.deepEqual(calls, ['settled', 'clear chat', destination]);
    }
});

test('closing a failed tab also clears its earlier empty 503s and preserves uncertain output', async () => {
    const failed = { state: 'failed', chatIdentity: { chatId: 'chat' }, createdAt: 1 };
    const jobs = [
        { ...failed, generationId: 'empty' }, { ...failed, generationId: 'partial' },
        { ...failed, generationId: 'other', chatIdentity: { chatId: 'other' } },
        { ...failed, generationId: 'latest', createdAt: 2 },
    ];
    const context = vm.createContext({
        isChatSynchronized: () => true, isCurrentWorkspaceTab: () => false, is_send_press: false,
        latestGenerationRecoveries: jobs, listPendingGenerations: () => [], getWorkspaceTabRecovery: () => jobs.at(-1),
        getSupersededFailedGenerationIds, isValidAikobotsUuid: () => true, pausedGenerationRecoveries: new Map(),
        getRequestHeaders: () => ({}), fetchGenerationResponse: async () => ({ ok: true }),
        clearPendingGeneration() {}, removeChatWorkspaceTab() {}, renderChatWorkspaceTabs() {},
    });
    vm.runInContext([
        declaration(script, 'function pauseGenerationRecovery('), declaration(script, 'function clearPausedGenerationRecovery('),
        declaration(script, 'async function closeChatWorkspaceTab('), declaration(script, 'async function acknowledgeGenerationRecovery('),
    ].join('\n'), context);
    for (const id of ['empty', 'other', 'latest']) context.pauseGenerationRecovery(id, { emptyGoogle503: true });
    await context.closeChatWorkspaceTab({ key: 'chat' });
    assert.deepEqual(context.latestGenerationRecoveries.map(job => job.generationId), ['partial', 'other']);
    assert.deepEqual([...context.pausedGenerationRecoveries.keys()], ['other']);
});

test('tab closure preserves partial replies and later saves supersede only failures without a partial reply', async () => {
    for (const active of [false, true]) {
        for (const [serverPartial, localPartial] of [[false, true], [true, false], [false, false]]) {
            const chatIdentity = { chatId: 'chat', groupId: 'group' };
            const failed = { state: 'failed', chatIdentity, createdAt: 1, generationId: 'older' };
            const server = { ...failed, hasPartialReply: serverPartial };
            const local = { ...failed, hasPartialReply: localPartial };
            const resolved = [];
            let current = active;
            const context = vm.createContext({
                isChatSynchronized: () => true, isCurrentWorkspaceTab: () => current, is_send_press: false,
                listChatWorkspaceTabs: () => [], closeCurrentChat: async () => { current = false; },
                latestGenerationRecoveries: [server], listPendingGenerations: () => [local],
                getLatestChatWorkspaceRecovery, getSupersededFailedGenerationIds,
                isValidAikobotsUuid: () => true, pausedGenerationRecoveries: new Map(),
                getRequestHeaders: () => ({}), fetchGenerationResponse: async url => {
                    resolved.push(url.split('/').at(-2));
                    return { ok: true };
                },
                clearPendingGeneration() {}, removeChatWorkspaceTab() {}, renderChatWorkspaceTabs() {},
            });
            vm.runInContext([
                declaration(script, 'function recoveryMatchesWorkspaceTab('), declaration(script, 'function getWorkspaceTabRecovery('),
                declaration(script, 'function clearPausedGenerationRecovery('), declaration(script, 'async function closeChatWorkspaceTab('),
                declaration(script, 'async function acknowledgeGenerationRecovery('),
            ].join('\n'), context);
            // Closing the tab would resolve an empty failure before the later save.
            const hasPartialReply = serverPartial || localPartial;
            if (hasPartialReply) {
                await context.closeChatWorkspaceTab({ key: 'tab', ownerType: 'group', ownerId: 'group', chatId: 'chat' });
                assert.deepEqual(resolved, []);
            }
            context.latestGenerationRecoveries.push({ ...failed, state: 'completed', generationId: 'newer', createdAt: 2 });
            await context.acknowledgeGenerationRecovery('newer', { supersedeFailures: true });
            if (hasPartialReply) {
                assert.deepEqual(resolved, ['newer']);
                await context.acknowledgeGenerationRecovery('older', { supersedeFailures: true });
            }
            assert.deepEqual(resolved, ['newer', 'older']);
        }
    }
});

test('workspace tab closing leaves the tab and detached reply intact if navigation is cancelled', async () => {
    for (const leave of [false, true]) {
        let current = true;
        let removed = 0;
        const tab = { key: 'old' };
        const context = vm.createContext({
            isChatSynchronized: () => false, getWorkspaceTabRecovery: () => ({ state: 'failed', generationId: 'detached' }),
            isCurrentWorkspaceTab: () => current, is_send_press: false,
            listChatWorkspaceTabs: () => [tab, { key: 'next' }],
            openChatWorkspaceTab: async () => { if (leave) current = false; },
            acknowledgeGenerationRecovery: () => assert.fail('Discarding local edits must preserve detached generation recovery'),
            removeChatWorkspaceTab: key => { assert.equal(key, tab.key); removed++; },
            renderChatWorkspaceTabs() {},
        });
        vm.runInContext(declaration(script, 'async function closeChatWorkspaceTab('), context);
        await context.closeChatWorkspaceTab(tab);
        assert.equal(removed, leave ? 1 : 0);
    }
});

test('uncertain refresh explains why a pending save still prevents reconciliation', async () => {
    for (const [url, forcePush, revision] of [
        ['/api/chats/message/update', false, 5],
        ['/api/chats/save', true, 6],
        ['/api/stmb/operations', false, 6],
    ]) {
        const state = { key: 'chat', reason: 'uncertain', version: 0, drafts: new Set(),
            pendingRequest: { baseRevision: 5, requestBody: { force_push: forcePush }, request: { url } } };
        let warnings = 0;
        const context = vm.createContext({
            recovery: state, getActiveChatRevisionKey: () => 'chat', getChatSaveRevision: () => 5,
            chatRevisionOperationQueue: Promise.resolve(), chat_metadata: {},
            showRecoveryWarning() {}, recoveryDrafts: () => [], hasRecoveryWork: () => true,
            Popup: { show: { confirm: async () => 1 } }, POPUP_RESULT: { AFFIRMATIVE: 1 },
            t: parts => parts.join(''), toastr: { warning: () => warnings++, error: () => assert.fail('Unexpected refresh error') },
            is_send_press: false, isPendingStreamingSqliteMutationActive: () => false,
            hasActiveSwipeOperation: () => false, messageEditSaveInFlight: false,
            getInitialChatDisplayCount: () => 10, chunkedPayloadIncludesLatestTail: () => true,
            fetchChunkedChat: async () => ({ revisionChatKey: 'chat', chat_revision: revision, messages: [] }),
            validateChunkedChatPayload: payload => payload,
            reloadChatMutex: { update: () => assert.fail('Unverified write must remain protected') },
        });
        vm.runInContext(declaration(script, 'async function recoverChat('), context);
        await context.recoverChat(state, true);
        assert.equal(warnings, 1);
        assert.equal(context.recovery, state);
        assert.ok(state.pendingRequest);
    }
});

test('all export formats share an active-chat persistence barrier', async () => {
    const start = script.indexOf('async function flushManageChatsExport(');
    const end = script.indexOf('async function handleDeleteChat(', start);
    for (const scenario of ['active', 'inactive', 'different owner', 'orphan', 'failed', 'editing', 'deferred', 'changed chat', 'unsynchronized']) {
        for (const format of ['epub', 'html', 'txt', 'sqlite']) {
            let flushes = 0;
            let exports = 0;
            let key = 'chat';
            const active = { type: 'character', id: 1 };
            const owner = scenario === 'different owner' ? { type: 'character', id: 2 } : active;
            const row = { ownerContext: owner, rowType: scenario === 'orphan' ? 'orphan-character' : 'live-character', orphanKey: 'synthetic' };
            const context = vm.createContext({
                getCurrentManageChatsOwner: () => active, isSameManageChatsOwner: (a, b) => a.id === b.id && a.type === b.type,
                normalizeTopChatFileName: name => name.replace(/\.(sqlite|jsonl)$/i, ''),
                getCurrentChatId: () => 'active', getActiveChatRevisionKey: () => key,
                isChatSynchronized: () => scenario !== 'unsynchronized', hasActiveMessageEditSession: () => scenario === 'editing',
                is_send_press: false, is_group_generating: false, hasActiveSwipeOperation: () => false,
                isPendingStreamingSqliteMutationActive: () => false, isChatSaving: false, chatSaveDirty: scenario === 'deferred',
                hasPendingDebouncedChatSave: () => false, hasPendingMetadataSave: () => false, pendingSqliteAutoEditMessage: null,
                CHAT_SAVE_RESULT: { SAVED: 'saved' }, t: parts => parts.join(''),
                flushDebouncedChatSave: async () => {
                    flushes++;
                    if (scenario === 'changed chat') key = 'other';
                    return scenario === 'failed' ? 'failed' : 'saved';
                },
                exportManageChatsEpub: async () => exports++, exportManageChatsChatAsHtml: async () => exports++,
                exportManageChatsOwnerChat: async () => exports++, exportOrphanCharacterChat: async () => exports++,
            });
            vm.runInContext(script.slice(start, end), context);
            const call = context.exportManageChatsChat(row, scenario === 'inactive' ? 'other.sqlite' : 'active.sqlite', format);
            const success = ['active', 'inactive', 'different owner', 'orphan'].includes(scenario);
            if (success) await call;
            else await assert.rejects(call, /pending changes could not be saved/);
            assert.equal(exports, success ? 1 : 0, scenario);
            assert.equal(flushes, ['active', 'failed', 'deferred', 'changed chat'].includes(scenario) ? 1 : 0, scenario);
        }
    }
});

test('recovery translations retain their non-ASCII characters', () => {
    const keys = ['Retry pending save', 'This save may already have committed. Retrying may apply the original change.'];
    for (const locale of ['de-de', 'fr-fr', 'ja-jp', 'pt-pt', 'ru-ru']) {
        const translations = JSON.parse(fs.readFileSync(new URL(`../public/locales/${locale}.json`, import.meta.url), 'utf8'));
        for (const key of keys) {
            assert.equal(typeof translations[key], 'string');
            assert.doesNotMatch(translations[key], /[?\uFFFD]/u);
            if (locale !== 'de-de' || key === keys[1]) {
                assert.match(translations[key], /[^\x00-\x7F]/u);
            }
        }
    }
});

test('recovery waits for dispatched acknowledgements before fetching a replacement', async () => {
    let finishWrite;
    let finishSave;
    let revision = 5;
    let reads = 0;
    const state = { key: 'chat', reason: 'changed', version: 0, drafts: new Set(),
        settlingSave: new Promise(resolve => { finishSave = resolve; }) };
    const context = vm.createContext({
        recovery: state, getActiveChatRevisionKey: () => 'chat', getChatSaveRevision: () => revision,
        chatRevisionOperationQueue: new Promise(resolve => { finishWrite = resolve; }), chat_metadata: {},
        CHAT_SAVE_RESULT: { SAVED: 'saved' },
        showRecoveryWarning() {}, recoveryDrafts: () => [], hasRecoveryWork: () => false,
        t: parts => parts.join(''), toastr: { error() {}, info() {}, success() {} },
        is_send_press: false, isPendingStreamingSqliteMutationActive: () => false,
        hasActiveSwipeOperation: () => false, messageEditSaveInFlight: false,
        getInitialChatDisplayCount: () => 10, chunkedPayloadIncludesLatestTail: () => true,
        fetchChunkedChat: async () => {
            reads++;
            return { revisionChatKey: 'chat', chat_revision: revision, messages: [] };
        },
        validateChunkedChatPayload: payload => payload, isViewingLiveTail: () => true,
        reloadChatMutex: { update: async ({ replacement }) => {
            assert.equal(replacement.chat_revision, 6);
            return true;
        } },
        reviewStmbOperations() {}, resumePendingGenerationForCurrentChat() {}, chat: [],
    });
    vm.runInContext(declaration(script, 'async function recoverChat('), context);
    const refresh = context.recoverChat(state);
    await Promise.resolve();
    assert.equal(reads, 0);
    revision = 6;
    finishWrite();
    await Promise.resolve();
    assert.equal(reads, 0);
    finishSave('saved');
    await refresh;
    assert.equal(reads, 1);
    assert.equal(context.recovery, null);
});

test('first-save recovery completion stays with the saved chat after navigation', async () => {
    for (const destination of ['same chat', 'other character', 'other chat']) {
        const state = { key: '0:temporary', firstSaveFileName: 'saved', reason: 'saved_requires_sync', version: 0, drafts: new Set() };
        let finishRemote;
        let remoteStarted;
        const started = new Promise(resolve => { remoteStarted = resolve; });
        const updates = [];
        const events = [];
        let resumed = 0;
        let notifications = 0;
        const context = vm.createContext({
            recovery: state, this_chid: 0, characters: [{ chat: 'temporary', avatar: 'a.png' }, { chat: 'other', avatar: 'b.png' }],
            getActiveChatRevisionKey: () => `${context.this_chid}:${context.characters[context.this_chid].chat}`,
            getChatSaveRevision: () => 5, chatRevisionOperationQueue: Promise.resolve(), chat_metadata: {},
            showRecoveryWarning() {}, recoveryDrafts: () => [], hasRecoveryWork: () => false,
            t: parts => parts.join(''), toastr: { success: () => notifications++ },
            is_send_press: false, isPendingStreamingSqliteMutationActive: () => false,
            hasActiveSwipeOperation: () => false, messageEditSaveInFlight: false,
            getInitialChatDisplayCount: () => 10, chunkedPayloadIncludesLatestTail: () => true,
            fetchChunkedChat: async () => ({ revisionChatKey: state.key, chat_revision: 5, messages: [] }),
            validateChunkedChatPayload: payload => payload, isViewingLiveTail: () => true, chat: [],
            reloadChatMutex: { update: async () => {
                context.characters[0].chat = 'saved';
                state.key = context.getActiveChatRevisionKey();
                return true;
            } },
            clearTemporaryCharacterChat() {}, getRequestHeaders: () => ({}),
            fetch: async (url, options) => {
                assert.equal(url, '/api/characters/merge-attributes');
                assert.deepEqual(JSON.parse(options.body), { avatar: 'a.png', chat: 'saved' });
                remoteStarted();
                return new Promise(resolve => { finishRemote = resolve; });
            },
            $: () => ({ val: value => updates.push(value) }),
            eventSource: { emit: async event => events.push(event) }, event_types: { CHAT_CREATED: 'created' },
            reviewStmbOperations() {}, resumePendingGenerationForCurrentChat: () => resumed++,
        });
        vm.runInContext([
            'async function recoverChat(', 'async function finalizeFirstCharacterChatSave(', 'export async function updateRemoteChatName(',
        ].map(signature => declaration(script, signature)).join('\n'), context);
        const refresh = context.recoverChat(state);
        await started;
        assert.equal(context.recovery, null);
        if (destination === 'other character') context.this_chid = 1;
        if (destination === 'other chat') context.characters[0].chat = 'other';
        finishRemote({ ok: true });
        await refresh;
        const active = destination === 'same chat';
        assert.deepEqual(updates, active ? ['saved'] : []);
        assert.deepEqual(events, active ? ['created'] : []);
        assert.equal(resumed, Number(active));
        assert.equal(notifications, Number(active));
    }
});

test('failed direct and group replacement restores detached drafts and loaded state', async () => {
    for (const group of [null, 'group']) {
        const state = { key: 'chat' };
        const draft = { value: 'synthetic draft' };
        const original = [{ mes: 'synthetic message' }];
        let nodes = [draft];
        const context = vm.createContext({
            structuredClone, recovery: state, getActiveChatRevisionKey: () => 'chat',
            chat: original.slice(), chat_metadata: { marker: 5 }, chatLoadState: { tailCount: 1 },
            getChatSaveRevision: () => 5, setChatSaveRevision() {},
            activeChatRevisionIdentity: 'identity', activeChatRevisionOpaqueKey: 'chat',
            chat_create_date: '', activeMessageEditSession: { messageUuid: 'message' }, this_edit_mes_id: 0,
            visibleChatStartId: 0, visibleChatEndId: 0, chatSaveDirty: true, chatSaveRequestOptions: {},
            extension_prompts: {}, pendingSqliteAutoEditMessage: null, deferredAuthoritativeReloadChatIdentity: null,
            capturePendingMetadataSave: () => null, restorePendingMetadataSave() {},
            chatElement: {
                scrollTop: () => 0,
                children: () => ({ detach: () => { const previous = nodes; nodes = []; return previous; }, remove: () => { nodes = []; } }),
                append: previous => { nodes = previous; return { scrollTop() {} }; },
            },
            cancelPendingSqliteAutoEditSave() {}, deferChatReloadForMessageEdit: () => false,
            isLoaderVisible: () => true, preserveNeutralChat() {},
            clearChat: async () => {},
            selected_group: group, this_chid: 0, getGroupChat: async () => false, loadCharacterChat: async () => false,
        });
        vm.runInContext(declaration(script, 'export async function reloadCurrentChatUnsafe('), context);
        assert.equal(await context.reloadCurrentChatUnsafe({ replacement: {}, authorization: state }), false);
        assert.equal(context.chat[0], original[0]);
        assert.equal(nodes[0], draft);
        assert.equal(context.chat_metadata.marker, 5);
        assert.equal(context.this_edit_mes_id, 0);
    }
});

test('queued message updates preserve visibility applied before dispatch', async () => {
    const message = { mes: 'edited', is_system: false };
    const state = { ...message };
    let body;
    const context = vm.createContext({
        CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed' },
        t: parts => parts.join(''), getSqliteChatMutationEndpoint: () => '/update',
        getCurrentSqliteChatMutationOwnerFields: () => ({}), chat: [state],
        findMessageByAikobotsUuid: () => ({ ok: true, message: state }),
        getChatSaveSessionId: () => 'session', getConfiguredLongChatDisplayCount: () => 10,
        queueAcknowledgedChatRevisionRequest: async factory => {
            state.is_system = true;
            body = factory({ baseRevision: 6, operationId: 'operation' }).body;
            return { outcome: 'saved', response: { ok: true }, responseData: {} };
        },
    });
    vm.runInContext(declaration(script, 'async function saveSqliteChatMutation('), context);
    assert.equal(await context.saveSqliteChatMutation('update', { message_uuid: 'message', message }), 'saved');
    assert.equal(body.message.is_system, true);
    assert.equal(body.message.mes, 'edited');
    assert.equal(body.base_revision, 6);
    assert.equal(message.is_system, false);
});

test('deferred recovery remembers completion while the coordinator is busy', async () => {
    let resumed = 0;
    const state = { waiting: true, busy: true };
    const context = vm.createContext({ recovery: state, recoverChat: async () => { resumed++; } });
    vm.runInContext(declaration(script, 'function resumeChatRecovery('), context);
    context.resumeChatRecovery();
    assert.equal(state.resumeRequested, true);
    assert.equal(resumed, 0);
    state.busy = false;
    context.resumeChatRecovery();
    context.resumeChatRecovery();
    assert.equal(resumed, 1);
});


test('provider selection cannot cross an awaited Z.AI discovery', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/slash-commands.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    let finish;
    const context = vm.createContext({
        main_api: 'openai', oai_settings: { chat_completion_source: 'zai', zai_endpoint: 'common' },
        chat_completion_sources: { ZAI: 'zai' }, isTrueBoolean: Boolean,
        waitForCurrentOpenAIConnection: () => new Promise(resolve => { finish = resolve; }),
        getModelOptions: () => assert.fail('Changed provider must not receive the model'),
    });
    vm.runInContext(declaration(source, 'async function modelCallback('), context);
    const pending = context.modelCallback({}, 'glm-4.7');
    context.oai_settings.chat_completion_source = 'custom';
    finish();
    assert.equal(await pending, '');
});


test('hydration rejects legacy payloads and mismatched SQLite identities', () => {
    for (const storageMode of ['jsonl', 'sqlite']) {
        const local = { aikobots_message_uuid: 'local-identity', mes: 'local edit' };
        const context = vm.createContext({
            chat: [local], AIKOBOTS_MESSAGE_UUID_KEY: 'aikobots_message_uuid',
            getActiveChatRevisionKey: () => 'chat', isChatSynchronized: () => true,
            matchesChatRevision: () => true, validateChunkedChatPayload: response => response,
            resetChatLoadState() {}, normalizeActiveChatIdentities() {}, ensureMessageMediaIsArray() {},
            assignChunkMessagesByAbsoluteId: (chat, payload) => { chat[0] = payload.messages[0]; },
            mergeLoadedRange() {}, getContiguousLoadedTailStartId: () => 0, isChatFullyHydrated: () => true,
            getTotalChatMessages: () => 1, chatLoadState: {}, console: { warn() {} },
        });
        vm.runInContext(declaration(script, 'export function applyChunkedChatPayload('), context);
        const header = { chat_revision: 1 };
        const result = context.applyChunkedChatPayload({
            storageMode, header, messages: [{ mes: 'stored text' }], totalMessages: 1,
            loadedRangeStart: 0, loadedRangeEnd: 0, partialRead: true,
        }, { replace: true });
        assert.equal(result, false);
        assert.equal(context.chat[0], local);
    }
});


test('a staged group destination must still belong to the group on the server', async () => {
    const group = { id: 'group', chats: ['target'] };
    const owner = { ownerContext: { type: 'group', id: 'group' }, group, groupId: 'group', isGroup: true, avatarUrl: '' };
    const payload = { storageMode: 'sqlite', header: { chat_revision: 1 }, messages: [] };
    for (const available of [false, true]) {
        const context = vm.createContext({
            getManageChatsOwnerDetails: () => owner, getActiveChatRevisionKey: () => 'source',
            isUnsafeTemporaryChatFileName: () => false, getRequestHeaders: () => ({}),
            getInitialChatDisplayCount: () => 10, getConfiguredLongChatDisplayCount: () => 10,
            validateChunkedChatPayload: response => response,
            fetch: async url => ({ ok: true, json: async () => url === '/api/groups/all' ? [{ id: 'group', chats: available ? ['target'] : [] }] : payload }),
        });
        vm.runInContext(declaration(script, 'export async function stageRecoveryChatDestination('), context);
        assert.equal(await context.stageRecoveryChatDestination(owner.ownerContext, 'target'), available ? payload : null);
    }
});

test('direct owner selection retains the staged chat before discarding recovery', async () => {
    for (const type of ['character', 'group']) {
        for (const outcome of ['available', 'missing', 'changed', 'synchronized', 'managed']) {
            const character = { avatar: 'target.png', chat: 'target', shallow: true };
            const group = { id: 'group', chat_id: 'target' };
            const payload = { header: { chat_revision: 1 }, messages: [] };
            const calls = [];
            const context = vm.createContext({
                characters: [{}, character], groups: [group], this_chid: 0, selected_group: null,
                chat: [{ mes: 'retained draft' }], chat_metadata: {},
                isChatSaving: false, is_send_press: false, is_group_generating: false,
                isChatSynchronized: () => outcome === 'synchronized',
                blockMessageEditNavigation: () => false,
                getActiveChatRevisionKey: () => calls.includes('switch') ? 'destination' : 'source',
                confirmCharacterEditorNavigation: async () => true,
                deferLoader: () => ({ clear: async () => {} }),
                unshallowCharacter: async id => {
                    context.characters[id] = { ...character, shallow: false };
                },
                clearChatForNavigation: async ({ validateDestination }) => {
                    if (!validateDestination()) return false;
                    if (outcome !== 'synchronized' && (!await validateDestination(true) || !validateDestination())) return false;
                    calls.push('clear');
                    return true;
                },
                stageRecoveryChatDestination: async (owner, fileName) => {
                    assert.equal(owner.type, type);
                    assert.equal(fileName, 'target');
                    calls.push('stage');
                    if (outcome === 'changed') {
                        if (type === 'character') context.characters[1].chat = 'other';
                        else group.chat_id = 'other';
                    }
                    return outcome === 'missing' ? null : payload;
                },
                discardTemporaryCharacterChat() {}, cancelTtsPlay() {}, resetSelectedGroup() {},
                setCharacterId() { calls.push('switch'); },
                select_group_chats() {}, clearManualSpeakerQueue() {}, setCharacterName() {},
                setEditedMessageId() {}, updateChatMetadata() {},
                loadCharacterChat: async replacement => {
                    assert.equal(replacement, payload);
                    assert.equal(replacement.revisionChatKey, 'destination');
                    calls.push('render');
                },
                getChat: async () => calls.push('fetch'),
                getGroupChat: async (id, reload, replacement) => {
                    assert.equal(id, group.id);
                    if (replacement) assert.equal(replacement, payload);
                    calls.push(replacement ? 'render' : 'fetch');
                },
            });
            vm.runInContext(declaration(type === 'character' ? script : groupChats,
                type === 'character' ? 'export async function selectCharacterById(' : 'export async function openGroupById('), context);
            const options = outcome === 'managed' ? {
                loadChat: false,
                validateDestination: stage => { if (stage) calls.push('managed stage'); return true; },
            } : {};
            if (type === 'character') await context.selectCharacterById(1, options);
            else await context.openGroupById(group.id, options);
            assert.deepEqual(calls, {
                available: ['stage', 'clear', 'switch', 'render'],
                missing: ['stage'],
                changed: ['stage'],
                synchronized: ['stage', 'clear', 'switch', 'render'],
                managed: ['managed stage', 'clear', 'switch'],
            }[outcome]);
            assert.equal(context.chat.length, ['missing', 'changed'].includes(outcome) ? 1 : 0);
        }
    }
});
