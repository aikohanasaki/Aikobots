import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { event_types } from '../public/scripts/events.js';
import { isSameChatIdentity } from '../public/scripts/chat-identities.js';
import { evaluateStmbAutoSummary } from '../public/scripts/stmb-auto-summary-policy.js';

const source = fs.readFileSync(new URL('../public/scripts/stmb.js', import.meta.url), 'utf8');
const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
const tasks = fs.readFileSync(new URL('../public/scripts/stmb-tasks.js', import.meta.url), 'utf8');
const jobs = fs.readFileSync(new URL('../public/scripts/stmb-jobs.js', import.meta.url), 'utf8');

/** Extracts production helpers without loading their browser-only imports. */
function extract(text, first, next) {
    const start = text.indexOf(first);
    const end = text.indexOf(next, start);
    assert.ok(start >= 0 && end > start);
    return text.slice(start, end).replace(/^export /gm, '');
}

test('persisted replies flush automatic checks without a full save and retain group/idle guards', async () => {
    const checksStart = source.indexOf('function queuePassiveStmbChecks(');
    const checksEnd = source.indexOf('function launchMemoryCreationInBackground(', checksStart);
    const hooksStart = source.indexOf('    eventSource.on(event_types.CHAT_SAVED,');
    const hooksEnd = source.indexOf('    stmbInitialized = true;', hooksStart);
    const receivedHook = extract(source, '    eventSource.on(event_types.MESSAGE_RECEIVED,', '    eventSource.on(event_types.USER_MESSAGE_RENDERED,');
    assert.ok(checksStart >= 0 && checksEnd > checksStart && hooksStart >= 0 && hooksEnd > hooksStart);
    for (const group of [false, true]) {
        const listeners = new Map();
        let automatic = 0;
        let trackers = 0;
        const pending = new Map();
        const errors = [];
        const state = { highestMemoryProcessed: -1 };
        const scene = { chatId: 'synthetic-chat' };
        const identity = { groupId: group ? 'group' : '', characterId: '0', chatId: scene.chatId };
        const context = vm.createContext({
            event_types, eventSource: {
                on: (event, callback) => listeners.set(event, callback),
                emit: event => listeners.get(event)?.(),
                once() {}, removeListener() {},
            }, AbortController, queueMicrotask,
            subscribeToStmbJobs() {},
            is_send_press: true, streamingProcessor: { isFinished: false },
            selected_group: group, pendingPassiveChecksByChat: pending, stmbSettings: {},
            chatElement: { find: () => ({ get: () => null }) },
            refreshMemoryBoundaryUi() {},
            getActiveChatIdentity: () => identity, isSameChatIdentity,
            buildStmbSceneContext: () => scene, buildCurrentChatSavePayload: () => scene,
            getStmbChatKey: value => value.chatId,
            isPassiveStmbFlushSuppressedForChat: () => false,
            evaluateTrackers: async () => { trackers++; },
            evaluateStmbAutoSummary,
            getModuleSettings: () => ({ autoSummaryEnabled: true, autoSummaryInterval: 2 }),
            getStmbState: () => state,
            fetchStmbChatRangeInfo: async () => ({ lastAvailableMessageId: 1 }),
            isSceneContextCurrent: () => true,
            resolveAutoSummaryLorebook: async () => ({ valid: true }),
            setSceneRange() {},
            initiateMemoryCreation: async ({ range }) => {
                assert.equal(context.is_send_press, true);
                assert.ok(context.streamingProcessor);
                assert.equal(range.sceneStart, 0);
                assert.equal(range.sceneEnd, 1);
                automatic++;
            },
            getMemoryReminderController: () => ({ check() {} }),
            console: { warn: (...args) => errors.push(args) },
        });
        vm.runInContext([
            tasks.slice(tasks.indexOf('const activeTasks')).replace(/^export /gm, ''),
            'const jobStores = new Map(); const durableJobs = [];',
            extract(jobs, 'function ensureChatStore(', 'function getLegacyRunningJob('),
            extract(jobs, 'export function hasActiveStmbJobs(', 'export function cancelActiveStmbJob('),
            extract(source, 'async function checkAutoSummaryTrigger(', 'function validateSceneMarkers('),
        ].join('\n'), context);
        vm.runInContext(source.slice(checksStart, checksEnd) + receivedHook + source.slice(hooksStart, hooksEnd), context);
        assert.ok(listeners.has(event_types.MESSAGE_PERSISTED));
        for (const staleIdentity of [undefined, { ...identity, chatId: 'chat-A' }, { ...identity, characterId: '1' }, { ...identity, groupId: 'other-group' }]) {
            listeners.get(event_types.MESSAGE_PERSISTED)(7, 'normal', staleIdentity);
            assert.equal(pending.size, 0);
            assert.equal(trackers, 0);
            assert.equal(automatic, 0);
        }
        listeners.get(event_types.MESSAGE_RECEIVED)(7, 'normal');
        listeners.get(event_types.CHAT_SAVED)(scene);
        await new Promise(setImmediate);
        const trackersBeforePersistence = trackers;
        listeners.get(event_types.MESSAGE_PERSISTED)(7, 'normal', identity);
        await new Promise(setImmediate);
        assert.equal(trackers, 1, `one reply must evaluate once (before persistence: ${trackersBeforePersistence})`);
        assert.equal(automatic, group ? 0 : 1);
        if (group) listeners.get(event_types.GROUP_WRAPPER_FINISHED)();
        await new Promise(setImmediate);
        assert.equal(automatic, 1);
        assert.equal(pending.size, 0, 'checks drain before foreground cleanup or another save');
        context.is_send_press = false;
        context.streamingProcessor = null;
        listeners.get(event_types.CHAT_SAVED)(scene);
        await new Promise(setImmediate);
        assert.equal(automatic, 1, 'a later full save must not repeat the consumed check');
        const task = vm.runInContext('createStmbTask("synthetic-task")', context);
        listeners.get(event_types.MESSAGE_PERSISTED)(7, 'normal', identity);
        assert.equal(automatic, 1, 'active work must still block automatic creation');
        assert.equal(pending.size, 1);
        assert.equal(trackers, 1);
        task.cleanup();
        for (const slot of ['queue', 'runningJobs']) {
            vm.runInContext(`ensureChatStore('synthetic-chat').${slot}.push({ id: 'synthetic-job' })`, context);
            listeners.get(event_types.MESSAGE_PERSISTED)(7, 'normal', identity);
            assert.equal(pending.size, 1);
            assert.equal(trackers, 1);
            assert.equal(automatic, 1, 'queued or running STMB jobs must block checks');
            vm.runInContext(`ensureChatStore('synthetic-chat').${slot}.length = 0`, context);
        }
        pending.clear();
        state.highestMemoryProcessed = 1;
        for (const type of ['normal', 'swipe', 'continue', 'append', 'appendFinal', undefined]) {
            listeners.get(event_types.MESSAGE_RECEIVED)(8, type);
            assert.equal(pending.size, 0, 'generated replies wait for persistence');
        }
        for (const type of ['first_message', 'command', 'extension']) {
            const before = trackers;
            listeners.get(event_types.MESSAGE_RECEIVED)(8, type);
            listeners.get(event_types.CHAT_SAVED)(scene);
            await new Promise(setImmediate);
            assert.equal(trackers, before + 1, `${type} still relies on CHAT_SAVED`);
        }
        assert.deepEqual(errors, []);
    }
});

test('pending checks resume after the last task or job finishes without another save', async () => {
    for (const blocker of ['task', 'job', 'both']) {
        const listeners = new Map();
        const pending = new Map();
        const scene = { chatId: 'synthetic-chat' };
        let trackers = 0;
        let summaries = 0;
        const context = vm.createContext({
            event_types, eventSource: {
                on: (event, callback) => listeners.set(event, callback),
                emit: event => listeners.get(event)?.(),
                once() {}, removeListener() {},
            }, AbortController, queueMicrotask,
            pendingPassiveChecksByChat: pending, stmbSettings: {}, selected_group: true,
            buildStmbSceneContext: () => scene, buildCurrentChatSavePayload: () => scene,
            getActiveChatIdentity: () => scene, isSameChatIdentity: (a, b) => a === b,
            getStmbChatKey: value => value.chatId,
            isPassiveStmbFlushSuppressedForChat: () => false,
            evaluateTrackers: async () => { trackers++; },
            checkAutoSummaryTrigger: async () => { summaries++; },
            getMemoryReminderController: () => ({ check() {} }),
            renderStmbJobsUi() {}, syncRenderTimer() {}, runNextJob: async () => {},
            cancelQueuedMemoryDependents() {}, markJobUpdated() {},
            removeFromQueueById() {}, cloneJobForView: job => ({ ...job }), sortRecentHistory() {},
        });
        vm.runInContext([
            tasks.slice(tasks.indexOf('const activeTasks')).replace(/^export /gm, ''),
            'const jobStores = new Map(); const durableJobs = []; const jobListeners = new Set(); const pendingApprovals = new Map();',
            extract(jobs, 'function ensureChatStore(', 'function getLegacyRunningJob('),
            extract(jobs, 'function notifyJobListeners(', 'function getCurrentChatKey('),
            extract(jobs, 'export function subscribeToStmbJobs(', 'export function enqueueStmbJob('),
            extract(jobs, 'export function hasActiveStmbJobs(', 'export function cancelActiveStmbJob('),
            extract(jobs, 'function finishRunningJob(', 'async function runNextJob('),
            extract(source, 'function queuePassiveStmbChecks(', 'function launchMemoryCreationInBackground('),
            extract(source, '    eventSource.on(event_types.CHAT_SAVED,', '    stmbInitialized = true;'),
        ].join('\n'), context);
        const task = blocker !== 'job' ? vm.runInContext('createStmbTask()', context) : null;
        if (blocker !== 'task') context.ensureChatStore(scene.chatId).runningJobs.push({ id: 'job' });
        listeners.get(event_types.MESSAGE_PERSISTED)(7, 'normal', scene);
        listeners.get(event_types.GROUP_WRAPPER_FINISHED)();
        await new Promise(setImmediate);
        assert.equal(pending.size, 1);
        assert.equal(trackers, 0);
        assert.equal(summaries, 0);
        task?.cleanup();
        await new Promise(setImmediate);
        if (blocker !== 'task') {
            assert.equal(pending.size, 1, 'remaining job must still block checks');
            context.finishRunningJob(scene.chatId, context.ensureChatStore(scene.chatId), { id: 'job', state: 'completed' });
        }
        await new Promise(setImmediate);
        assert.equal(pending.size, 0, `${blocker} completion must drain checks without CHAT_SAVED`);
        assert.equal(trackers, 1);
        assert.equal(summaries, 1, 'group completion must retain its summary check while busy');
        task?.cleanup();
        vm.runInContext('notifyJobListeners()', context);
        await new Promise(setImmediate);
        assert.equal(trackers, 1, 'completion notifications must not repeat consumed checks');
        assert.equal(summaries, 1);
    }
});

test('non-streaming replies notify persistence only after a successful save', async () => {
    const start = script.indexOf('        if (replyResult) {');
    const end = script.indexOf('        const isAborted', start);
    assert.ok(start >= 0 && end > start);
    for (const saved of [false, true]) {
        const calls = [];
        const identity = { groupId: '', characterId: '0', chatId: 'chat-A' };
        const context = vm.createContext({
            isChatSynchronized: () => true,
            replyResult: { messageId: 7, type: 'normal' }, generationId: 'synthetic-job', type: 'normal',
            getActiveChatIdentity: () => ({ ...identity }),
            event_types, eventSource: { emit: async (event, _id, _type, persistedIdentity) => {
                calls.push(event);
                if (event === event_types.MESSAGE_PERSISTED) assert.equal(persistedIdentity.chatId, 'chat-A');
            } },
            CHAT_SAVE_RESULT: { SAVED: 'saved' },
            saveSqliteReplyMutation: async () => { calls.push('save'); return saved ? 'saved' : 'failed'; },
            acknowledgeGenerationRecovery: async () => { calls.push('ack'); identity.chatId = 'chat-B'; },
            pauseGenerationRecovery() {}, reloadCurrentChat: async () => {}, unblockGeneration() {},
            streamingProcessor: null,
        });
        await vm.runInContext(`(async () => { ${script.slice(start, end)} })()`, context);
        assert.deepEqual(calls, saved
            ? [event_types.MESSAGE_BEFORE_PERSIST, 'save', 'ack', event_types.MESSAGE_PERSISTED]
            : [event_types.MESSAGE_BEFORE_PERSIST, 'save']);
    }
});
