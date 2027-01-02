import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';

import {
    findOverlappingManagedMemoryEntry,
    parseStructuredMemoryResponse,
    shouldBlockStmbMemoryPreparation,
} from '../public/scripts/stmb-core.js';

test('plain-text memory cleanup respects the queued regex selection and enable flag', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/stmb.js', import.meta.url), 'utf8');
    const functions = [
        'normalizeMemoryContextCount', 'buildMemoryRequestSettings', 'shouldSkipStructuredOutput',
        'cloneRegexScriptEnabled', 'applySelectedRegex', 'requestPlainTextMemory', 'requestStructuredMemory',
    ].map(name => {
        const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
        assert.notEqual(start, -1);
        return source.slice(start, source.indexOf('\n}', start) + 2);
    });
    const memory = { title: 'Test', content: 'Example.', keywords: ['test'] };
    const live = { useRegex: true, selectedRegexIncoming: ['idx:0'] };
    const moduleSettings = structuredClone(live);
    live.selectedRegexIncoming = [];
    const request = vm.runInNewContext(functions.join('\n') + '; requestStructuredMemory', {
        stmbSettings: { moduleSettings: live },
        getModuleSettings: () => live,
        firstRunInitSummaryPromptPresets: async () => {},
        buildMemoryPromptText: () => 'Prompt',
        buildStmbGenerateData: async () => ({}),
        generateStmbText: async () => ({ text: JSON.stringify(memory).replaceAll('"', '&quot;') }),
        assertNoProviderTruncation: () => {},
        getRegexScripts: () => [{ pattern: /&quot;/g }],
        runRegexScript: (script, text) => text.replace(script.pattern, '"'),
        parseStructuredMemoryResponse,
    });
    const options = { moduleSettings, worldInfoOverride: {}, contextSettingKey: 'test', additionalContextEntries: [] };
    for (const skipStructuredOutput of [true, false]) {
        assert.deepEqual(await request({}, { skipStructuredOutput }, 'test', 0, null, null, options), memory);
    }
    moduleSettings.useRegex = false;
    await assert.rejects(request({}, { skipStructuredOutput: true }, 'test', 0, null, null, options),
        { name: 'StmbStructuredParseError' });
});

test('explicit memories may prepare while queued jobs are active', () => {
    assert.equal(shouldBlockStmbMemoryPreparation({ hasActiveJob: true }), false);
    assert.equal(shouldBlockStmbMemoryPreparation({
        hasActiveJob: true,
        requiresIdleQueue: true,
    }), true);
});

test('active preparation and non-queue tasks still block memory preparation', () => {
    assert.equal(shouldBlockStmbMemoryPreparation({ preparationInProgress: true }), true);
    assert.equal(shouldBlockStmbMemoryPreparation({ hasActiveTask: true }), true);
});

test('memory preparation permits owned operations but preserves recovery for unowned work', async () => {
    const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const syncStart = script.indexOf('export function isChatSynchronized(');
    const syncEnd = script.indexOf('\n}', syncStart);
    assert.ok(syncStart >= 0 && syncEnd > syncStart);
    const syncDeclaration = script.slice(syncStart, syncEnd + 2).replace(/^export /, '');
    const source = fs.readFileSync(new URL('../public/scripts/stmb.js', import.meta.url), 'utf8');
    const start = source.indexOf('async function initiateMemoryCreation(');
    const end = source.indexOf('function getStmbCanonicalEntryNumber(', start);
    assert.ok(start >= 0 && end > start);
    const reviewStart = source.indexOf('export async function reviewStmbOperations(');
    const reviewEnd = source.indexOf('/** Opens the existing operation review', reviewStart);
    assert.ok(reviewStart >= 0 && reviewEnd > reviewStart);
    for (const owner of ['runningJobs', 'queue', 'recentHistory', 'otherChat', 'none']) {
        let prepared = 0;
        const notices = [];
        const jobs = { runningJobs: [], queue: [], recentHistory: [] };
        if (owner in jobs) jobs[owner].push({ payload: { operationId: 'active-operation' } });
        const stores = { 'current-chat': jobs };
        if (owner === 'otherChat') stores['other-chat'] = { runningJobs: [{ payload: { operationId: 'active-operation' } }], queue: [] };
        const context = vm.createContext({
            recovery: null,
            getActiveChatRevisionKey: () => 'current-chat',
            memoryPreparationInProgress: false,
            getStmbOperations: async () => ({ operations: [{ id: 'active-operation' }] }),
            getStmbChatKey: () => 'current-chat',
            getStmbJobStoreSnapshot: key => {
                assert.equal(key, 'current-chat');
                return stores[key];
            },
            buildStmbSceneContext: () => ({ chatRef: {} }),
            isSceneContextCurrent: () => true,
            translate: text => text,
            toastr: { info: text => notices.push(text) },
            resolveStmbOperation: () => assert.fail('Recovery must not resolve job-owned work while jobs are active'),
            assertRangeWithinCurrentChat: () => {},
            validateMemoryCreationContext: () => true,
            hasActiveStmbTasks: () => false,
            hasActiveStmbJobs: () => true,
            shouldBlockStmbMemoryPreparation,
            executeMemoryCreationFromRange: async () => { prepared++; return { queued: true }; },
        });
        vm.runInContext(syncDeclaration, context);
        vm.runInContext(source.slice(reviewStart, reviewEnd).replace('export ', ''), context);
        const initiate = vm.runInContext(source.slice(start, end) + '; initiateMemoryCreation', context);
        const options = { range: { sceneStart: 10, sceneEnd: 20 }, sceneContext: { chatRef: {} } };
        const owned = owner === 'runningJobs' || owner === 'queue';
        await initiate(options);
        assert.equal(prepared, owned ? 1 : 0, owner);
        assert.equal(notices.length, owned ? 0 : 1, owner);
        if (owned) {
            context.getStmbOperations = async () => ({ operations: [{ id: 'active-operation' }, { id: 'orphan' }] });
            await initiate(options);
            assert.equal(prepared, 1, 'unrelated unresolved work must still block preparation');
            assert.equal(notices.length, 1);
        }
        assert.match(notices[0], /Finish or cancel all running or queued jobs for this chat in Memory Books Jobs/);
        assert.match(notices[0], /Then retry Pending Memory Books operations/);
        let recovered = 0;
        context.resolveStmbOperation = async () => { recovered++; return { operations: [] }; };
        context.isSceneContextCurrent = () => true;
        context.refreshMemoryBoundaryUi = () => {};
        await vm.runInContext('reviewStmbOperations({ auto: true })', context);
        assert.equal(recovered, 0, 'active jobs must block automatic recovery');
        assert.equal(notices.length, 1, 'automatic review must stay quiet while busy');
        context.hasActiveStmbJobs = () => false;
        context.hasActiveStmbTasks = () => true;
        await vm.runInContext('reviewStmbOperations()', context);
        assert.equal(recovered, 0, 'active tasks must block manual recovery');
        assert.equal(notices.length, 2, 'active tasks must also explain blocked recovery');
        context.hasActiveStmbTasks = () => false;
        context.recovery = { key: 'current-chat' };
        await vm.runInContext('reviewStmbOperations({ auto: true })', context);
        assert.equal(recovered, 0, 'pending chat recovery must block automatic review');
        assert.equal(notices.length, 2, 'automatic review must stay quiet while unsynchronized');
        context.recovery = null;
        await vm.runInContext('reviewStmbOperations({ auto: true })', context);
        assert.equal(recovered, 1, 'automatic review must run once when the chat is synchronized again');
        assert.equal(notices.length, 2);
        await vm.runInContext('reviewStmbOperations()', context);
        assert.equal(recovered, 2, 'manual recovery must resume once jobs and tasks finish');
        assert.equal(notices.length, 2);
    }
});

test('an identical saved memory range is detected as an overlap', () => {
    const entry = {
        uid: 7,
        comment: '[001] - Existing Memory',
        stmemorybooks: true,
        STMB_start: 10,
        STMB_end: 20,
    };

    assert.deepEqual(
        findOverlappingManagedMemoryEntry({ 7: entry }, { sceneStart: 10, sceneEnd: 20 }),
        {
            entry,
            title: '[001] - Existing Memory',
            range: { start: 10, end: 20 },
        },
    );
});
