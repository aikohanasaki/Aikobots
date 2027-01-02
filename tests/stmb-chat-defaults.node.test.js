import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createDefaultStmbProfile, normalizeStmbSettings, getActiveStmbProfile, resolveStmbProfileIndex, resolveStmbConsolidationPromptKey } from '../public/scripts/stmb-core.js';

function settings() {
    return normalizeStmbSettings({ moduleSettings: { consolidationProfileKey: 'consolidation' }, defaultProfile: 1,
        profiles: [createDefaultStmbProfile(), { name: 'Global', profileKey: 'global' }, { name: 'Chat', profileKey: 'chat' }, { name: 'Consolidation', profileKey: 'consolidation' }],
    });
}

test('profile precedence preserves explicit zero, chat inheritance and consolidation bypass', () => {
    const config = settings();
    const state = { memoryProfileKey: 'chat' };
    assert.equal(resolveStmbProfileIndex(config, state), 2);
    assert.equal(resolveStmbProfileIndex(config, state, 0), 0);
    assert.equal(resolveStmbProfileIndex(config, {}), 1);
    assert.equal(resolveStmbProfileIndex(config, state, null, { consolidation: true }), 3);
    assert.equal(resolveStmbProfileIndex(config, { ...state, consolidationProfileKey: '' }, null, { consolidation: true }), 2);
    assert.equal(resolveStmbProfileIndex(config, { ...state, consolidationProfileKey: 'global' }, null, { consolidation: true }), 1);
    const missing = { memoryProfileKey: 'deleted', consolidationProfileKey: 'deleted' };
    assert.equal(resolveStmbProfileIndex(config, missing), 1);
    assert.equal(resolveStmbProfileIndex(config, missing, null, { consolidation: true }), 3);
    assert.equal(missing.memoryProfileKey, 'deleted');
});

test('profile identities survive normalization, export/import, rename and neighboring deletion', () => {
    const config = settings();
    const keys = config.profiles.map(profile => profile.profileKey);
    assert.deepEqual(normalizeStmbSettings(config).profiles.map(profile => profile.profileKey), keys);
    config.profiles[2].name = 'Renamed';
    config.profiles.splice(1, 1);
    assert.equal(getActiveStmbProfile(config, null, { memoryProfileKey: 'chat' }).name, 'Renamed');
    const imported = JSON.parse(JSON.stringify(config.profiles[1]));
    config.profiles.push(imported);
    const normalized = normalizeStmbSettings(config);
    assert.equal(normalized.profiles[1].profileKey, 'chat');
    assert.notEqual(normalized.profiles.at(-1).profileKey, 'chat');
    assert.equal(new Set(normalized.profiles.map(profile => profile.profileKey)).size, normalized.profiles.length);
});

test('chat prompt overrides fall back without losing missing keys or selecting specialized prompts', () => {
    const presets = [{ key: 'global' }, { key: 'chat' }, { key: 'regen', regenerationOnly: true }, { key: 'group', groupChatOnly: true }];
    assert.equal(resolveStmbConsolidationPromptKey({ consolidationPromptKey: 'chat' }, 'global', presets), 'chat');
    for (const key of [undefined, 'missing', 'regen', 'group']) {
        assert.equal(resolveStmbConsolidationPromptKey({ consolidationPromptKey: key }, 'global', presets), 'global');
    }
});

const source = readFileSync(new URL('../public/scripts/stmb.js', import.meta.url), 'utf8');
const persistence = source.slice(source.indexOf('async function persistChatDefault('), source.indexOf('/** Handle settings controls'));

function harness({ globalSave = true, metadataSave = 'saved' } = {}) {
    const config = settings();
    const chats = { a: { memoryProfileKey: 'chat', untouched: { progress: 42 } }, b: { memoryProfileKey: 'global' } };
    let active = 'a';
    const calls = [];
    const context = {
        stmbSettings: config, getModuleSettings: () => config.moduleSettings,
        buildStmbSceneContext: () => ({ chatRef: active }), isSceneContextCurrent: origin => origin.chatRef === active,
        getPersistedStmbState: () => chats[active], CHAT_SAVE_RESULT: { SAVED: 'saved' },
        saveMetadata: async () => { calls.push('metadata'); return metadataSave; },
        saveSettings: async () => { calls.push('global'); return typeof globalSave === 'function' ? globalSave(() => { active = 'b'; }) : globalSave; },
        translate: value => value, toastr: { warning: value => calls.push(value) },
    };
    const api = vm.runInNewContext(persistence + '; ({ persistChatDefault, promoteChatDefault })', context);
    return { ...api, config, chats, calls };
}

test('promotion saves global first then clears only this chat override', async () => {
    const h = harness();
    await h.promoteChatDefault('memoryProfileKey', 'chat', { chatRef: 'a' });
    assert.equal(h.config.defaultProfile, 2);
    assert.equal(Object.hasOwn(h.chats.a, 'memoryProfileKey'), false);
    assert.equal(h.chats.b.memoryProfileKey, 'global');
    assert.deepEqual(h.chats.a.untouched, { progress: 42 });
    assert.deepEqual(h.calls, ['global', 'metadata']);
});

test('failed saves preserve the chat override and do not clear a switched chat', async () => {
    const globalFailure = harness({ globalSave: false });
    await assert.rejects(globalFailure.promoteChatDefault('memoryProfileKey', 'chat', { chatRef: 'a' }));
    assert.equal(globalFailure.config.defaultProfile, 1);
    assert.equal(globalFailure.chats.a.memoryProfileKey, 'chat');
    assert.deepEqual(globalFailure.calls, ['global']);
    for (const options of [{ metadataSave: 'failed' }, { globalSave: switchChat => { switchChat(); return true; } }]) {
        const h = harness(options);
        await h.promoteChatDefault('memoryProfileKey', 'chat', { chatRef: 'a' });
        assert.equal(h.config.defaultProfile, 2);
        assert.equal(h.chats.a.memoryProfileKey, 'chat');
        assert.equal(h.chats.b.memoryProfileKey, 'global');
        assert.match(h.calls.at(-1), /override could not be cleared/);
    }
});

test('chat changes and inheritance preserve unrelated metadata', async () => {
    const h = harness();
    await h.persistChatDefault('consolidationProfileKey', 'consolidation');
    await h.persistChatDefault('memoryProfileKey', undefined);
    assert.equal(h.chats.a.consolidationProfileKey, 'consolidation');
    assert.equal(Object.hasOwn(h.chats.a, 'memoryProfileKey'), false);
    assert.deepEqual(h.chats.b, { memoryProfileKey: 'global' });
    assert.deepEqual(h.chats.a.untouched, { progress: 42 });
});

test('consolidation and Side Prompt promotion preserve explicit empty values and group defaults', async () => {
    for (const [key, value, field, group] of [
        ['consolidationProfileKey', '', 'consolidationProfileKey', false],
        ['consolidationPromptKey', 'chat-prompt', 'defaultArcPromptKey', false],
        ['sidePromptAfterMemorySetKey', '', 'defaultSoloSidePromptSetKey', false],
        ['sidePromptAfterMemorySetKey', 'group-set', 'defaultGroupSidePromptSetKey', true],
    ]) {
        const h = harness();
        h.chats.a[key] = value;
        await h.promoteChatDefault(key, value, { chatRef: 'a', isGroupChat: group });
        assert.equal(h.config.moduleSettings[field], value);
        assert.equal(Object.hasOwn(h.chats.a, key), false);
        assert.deepEqual(h.calls, ['global', 'metadata']);
    }
});

test('settings selectors distinguish inheritance, missing selections and the effective profile', () => {
    const config = settings();
    const state = { memoryProfileKey: 'chat', consolidationPromptKey: 'missing', consolidationProfileKey: '' };
    const start = source.indexOf('function getChatDefaultControls(');
    const end = source.indexOf('function refreshChatDefaultsControls(', start);
    const render = vm.runInNewContext(source.slice(start, end) + '; buildChatDefaultsControlsHtml', {
        stmbSettings: config, getPersistedStmbState: () => state, buildStmbSceneContext: () => ({ chatRef: 'a' }),
        getModuleSettings: () => config.moduleSettings, getProfileDisplayName: profile => profile.name,
        getChatMemoryProfile: (settings, index = null, consolidation = false) => getActiveStmbProfile(settings, index, state, { consolidation }),
        getDefaultArcPromptKey: () => 'global-prompt', getChatConsolidationPromptKey: () => 'global-prompt',
        listArcPromptPresets: () => [{ key: 'global-prompt', displayName: 'Global prompt' }],
        translate: value => value, escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    });
    const html = render();
    assert.match(html, /value="value:chat" selected/);
    assert.match(html, /value="value:" selected/);
    assert.match(html, /Missing selection; using fallback/);
    assert.match(html, /Effective selection: Chat/);
    assert.match(html, /data-stmb-promote="consolidationPromptKey" disabled/);
    delete state.memoryProfileKey;
    assert.match(render(), /value="inherit" selected/);
});

const sideSource = readFileSync(new URL('../public/scripts/stmb-sideprompts.js', import.meta.url), 'utf8');
const profileHelpers = sideSource.slice(sideSource.indexOf('function snapshotSidePromptProfile('), sideSource.indexOf('function formatRateLimitDelay('));

test('Side Prompt snapshots inherit the chat profile and retain explicit overrides', () => {
    const state = { memoryProfileKey: 'chat' };
    const api = vm.runInNewContext(profileHelpers + '; ({ snapshotSidePromptProfile })', {
        getActiveStmbProfile, getContext: () => ({ chatMetadata: { STMemoryBooks: state } }), STMB_METADATA_KEY: 'STMemoryBooks', structuredClone,
    });
    const config = settings();
    const queued = api.snapshotSidePromptProfile(config, {});
    assert.equal(queued.profileKey, 'chat');
    assert.equal(api.snapshotSidePromptProfile(config, { settings: { overrideProfileEnabled: true, overrideProfileIndex: 0 } }).profileKey, config.profiles[0].profileKey);
    state.memoryProfileKey = 'global';
    config.profiles[2].name = 'Later edit';
    assert.equal(queued.profileKey, 'chat');
    assert.equal(queued.name, 'Chat');
});

test('Side Prompt regeneration uses the connection selected at enqueue and rejects a different template', async () => {
    const regeneration = source.slice(source.indexOf('async function buildSidePromptRegenerationDraft('), source.indexOf('async function handleLorebookEntryCompaction('));
    for (const overrideProfileEnabled of [true, false]) {
        const config = settings();
        config.profiles[1].connectionProfileId = 'override';
        config.profiles[2].connectionProfileId = 'inherited';
        const template = { settings: { overrideProfileEnabled, overrideProfileIndex: 1 } };
        const snapshot = { templateKey: 'tracker', chatId: 'chat' };
        const requests = [];
        let job;
        const api = vm.runInNewContext(profileHelpers + regeneration + '; ({ handleLorebookEntryRegeneration, executeRegenerationJob })', {
            structuredClone, getActiveStmbProfile, stmbSettings: config, getModuleSettings: () => config.moduleSettings,
            buildStmbSceneContext: () => ({ chatId: 'chat' }), getStmbChatKey: () => 'chat', isSceneContextCurrent: () => true,
            hasActiveStmbTasks: () => false, hasActiveStmbJobs: () => false, getLorebookStorageForRequest: () => 'user',
            loadWorldInfo: async () => ({}), getRegenerationEntryByUid: () => ({}), hashRegenerationEntry: () => 'hash',
            getRegenerationEligibility: () => ({ eligible: true, kind: 'sidePrompt', snapshot }),
            getRegenerationDisabledMessage: () => 'target changed', findLinkedManualGroupEntries: async () => [],
            buildRegenerationJobInput: ({ lorebookName, entryUid }) => ({ lorebookName, payload: { entryUid } }),
            getTemplate: async key => key === 'tracker' ? template : null, getChatMemoryProfile: () => config.profiles[2],
            buildEffectiveMemoryProfile: structuredClone, createConnectionProfileRequestSnapshot: profileId => ({ profileId }),
            captureStmbGroupPolicy: () => ({}), getCurrentRegenerationLorebookNames: () => [],
            getCurrentNarratorConfig: () => ({}), getChatContextSettingKey: () => '', enqueueStmbJob: input => { job = input; },
            captureStmbSceneRange: async () => ({ compiledScene: { messages: [{}] } }),
            generateSidePromptFromSnapshot: async ({ profile }) => { requests.push(profile.connectionSnapshot.profileId); return 'draft'; },
            throwIfStmbAborted: () => {}, awaitStmbJobApproval: async () => null, isStmbAbortError: () => false,
            translate: value => value, toastr: { error: message => { if (!job) assert.fail(message); } },
        });
        await api.handleLorebookEntryRegeneration({ dataset: { lorebookName: 'book', entryUid: '1' } });
        template.settings.overrideProfileEnabled = !overrideProfileEnabled;
        config.profiles[1].connectionProfileId = config.profiles[2].connectionProfileId = 'later';
        const context = { job, setState() {}, patch() {} };
        await api.executeRegenerationJob(job, context);
        snapshot.templateKey = 'different';
        await assert.rejects(api.executeRegenerationJob(job, context), /target changed/);
        assert.deepEqual(requests, [overrideProfileEnabled ? 'override' : 'inherited']);
    }
});
