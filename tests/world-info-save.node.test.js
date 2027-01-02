import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { setStloSettingsOnLorebook } from '../public/scripts/stlo-utils.js';

const source = fs.readFileSync(new URL('../public/scripts/world-info.js', import.meta.url), 'utf8');
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

/** Run the editor save paths with manually triggered timers and synthetic server responses. */
function createEditor() {
    const timers = new Map();
    const requests = [];
    const context = vm.createContext({
        structuredClone, worldInfoCache: new Map(), persistedWorldInfoCache: new Map(),
        debounce_timeout: { relaxed: 0 },
        debounce(callback) {
            const schedule = (...args) => timers.set(schedule, () => callback(...args));
            return schedule;
        },
        cancelDebounce: schedule => timers.delete(schedule),
        getRequestHeaders: () => ({}), getLorebookStorageForRequest: () => 'user',
        stripTransientWorldInfoMetadata: data => data, maybeWarnSecureShadowing() {},
        eventSource: { emit() {} }, event_types: {}, t: strings => strings[0], toastr: { error() {} },
        fetch: (_url, { body }) => new Promise(resolve => requests.push({
            ...JSON.parse(body),
            succeed: version => resolve({ ok: true, json: async () => ({ version }) }),
            conflict: () => resolve({ ok: false, json: async () => ({ error: { type: 'LorebookVersionConflict' } }) }),
        })),
    });
    vm.runInContext([
        section('const saveWorldDebouncedByName', 'const saveSettingsDebounced'),
        section('const worldInfoSaveTokens', 'export function getForcedActivationEntriesSnapshot'),
        section('async function _save(', 'async function renameWorldInfo(').replace('export ', ''),
        'Object.assign(globalThis, { worldInfoVersions, pendingWorldInfoEdits });',
    ].join('\n'), context);
    return { ...context, requests, runTimer: name => timers.get(context.getSaveWorldDebounced(name))() };
}

/** Run the ordering dialog's save block with a validated priority selection. */
function saveOrdering(editor, data) {
    const submit = section('const nextData = structuredClone(data);', 'toastr.success(successMessage, successTitle)');
    return vm.runInNewContext(`(async () => { ${submit} })()`, {
        ...editor, name: 'Book', data, onSave: null, setStloSettingsOnLorebook,
        prioritySelect: { value: '2' }, orderAdjustmentEnabledInput: { checked: false },
        onlyWhenSpeakingInput: { checked: false }, randomTrimInput: { checked: false },
        selectedBudgetMode: 'default', validatedBudget: null, characterOverrides: {},
        setSubmittingState() {},
    });
}

test('ordering checks the editor version and the next entry edit uses the saved version', async () => {
    const editor = createEditor();
    const data = { entries: { 0: { uid: 0, order: 1 } } };
    editor.setPersistedWorldInfoSnapshot('Book', data, 'v0');
    const ordering = saveOrdering(editor, data);
    assert.equal(editor.requests[0].expectedVersion, 'v0');
    editor.requests[0].succeed('v1');
    await ordering;

    data.entries[0].order = 2;
    await editor.saveWorldInfo('Book', data);
    const edit = editor.runTimer('Book');
    assert.equal(editor.requests[1].expectedVersion, 'v1');
    assert.equal(editor.requests[1].data.stlo.priority, 2);
    assert.equal(editor.requests[1].data.entries[0].order, 2);
    editor.requests[1].succeed('v2');
    await edit;
});

test('an ordering conflict preserves the original settings and version', async () => {
    const editor = createEditor();
    const data = { entries: {}, stlo: { priority: 4 } };
    editor.setPersistedWorldInfoSnapshot('Book', data, 'v0');
    const ordering = saveOrdering(editor, data);
    editor.requests[0].conflict();
    assert.equal(await ordering, false);
    assert.equal(data.stlo.priority, 4);
    assert.equal(editor.worldInfoVersions.get(data), 'v0');
    assert.equal(editor.pendingWorldInfoEdits.get('Book').stlo.priority, 2);
});

test('Duplicate creates an independent copy without sending the loaded source version', async () => {
    const editor = createEditor();
    const data = { entries: { 0: { uid: 0, order: 1 } }, extensions: { preserved: true } };
    editor.setPersistedWorldInfoSnapshot('Book', data, 'source-version');
    const world_names = ['Book'];
    let duplicate;
    let selected;
    vm.runInNewContext([
        section('async function createNewWorldInfo(', 'async function getSortedEntriesOnServer('),
        section('$(\'#world_duplicate\').off(\'click\').on(\'click\', async', '// Check if a sortable instance exists'),
    ].join('\n'), {
        ...editor, data, world_names, isReadOnlySharedLorebook: false,
        getFreeWorldName: () => 'Copy', Popup: { show: { input: () => 'Copy' } },
        hasTrailingJsonLorebookSuffix: () => false, getSanitizedFilename: name => name,
        checkOverwriteExistingData: (_type, names, name, options) => !options.interactive && !names.includes(name),
        deleteWorldInfoOnOverwrite: assert.fail,
        updateWorldInfoList: () => world_names.push('Copy'),
        $: selector => selector === '#world_duplicate'
            ? { off() { return this; }, on(_event, handler) { duplicate = handler; } }
            : { val(index) { selected = index; return this; }, trigger() {} },
    });
    const copying = duplicate();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(editor.requests.length, 1);
    const request = editor.requests[0];
    assert.equal(request.name, 'Copy');
    assert.equal(Object.hasOwn(request, 'expectedVersion'), false);
    assert.equal(request.createOnly, true);
    assert.deepEqual(request.data, data);
    request.succeed('copy-version');
    await copying;
    assert.equal(selected, 1);
    assert.equal(editor.worldInfoVersions.get(data), 'source-version');
    const copy = editor.worldInfoCache.get('Copy');
    assert.equal(editor.worldInfoVersions.get(copy), 'copy-version');
    assert.notEqual(copy.entries, data.entries);
    await duplicate();
    assert.equal(editor.requests.length, 1);
});

test('an immediate save waits for autosave and reads the current editor snapshot and version together', async () => {
    const editor = createEditor();
    const data = { entries: { 0: { order: 1 } } };
    editor.worldInfoVersions.set(data, 'v0');
    await editor.saveWorldInfo('Book', data);
    const autosave = editor.runTimer('Book');
    data.entries[0].order = 2;
    const sorted = editor.saveWorldInfo('Book', data, true);
    assert.equal(editor.requests.length, 1);
    assert.equal(editor.requests[0].expectedVersion, 'v0');
    assert.equal(editor.requests[0].data.entries[0].order, 1);

    const other = editor.saveWorldInfo('Other', { entries: {} }, true);
    assert.equal(editor.requests[1].name, 'Other');
    editor.requests[1].succeed('other-version');
    await other;

    data.entries[0].order = 3;
    await editor.saveWorldInfo('Book', data);
    editor.requests[0].succeed('v1');
    await autosave;
    assert.equal(editor.persistedWorldInfoCache.get('Book').entries[0].order, 1);
    assert.equal(editor.requests[2].expectedVersion, 'v1');
    assert.equal(editor.requests[2].data.entries[0].order, 3);
    editor.requests[2].succeed('v2');
    await sorted;

    const latest = editor.runTimer('Book');
    assert.equal(editor.requests[3].expectedVersion, 'v2');
    editor.requests[3].succeed('v3');
    await latest;
    assert.equal(editor.pendingWorldInfoEdits.has('Book'), false);
});

test('a separate draft keeps its own version and a conflict leaves it pending without retry', async () => {
    const editor = createEditor();
    const original = { entries: {} };
    const draft = structuredClone(original);
    for (const data of [original, draft]) editor.worldInfoVersions.set(data, 'v0');
    const first = editor.saveWorldInfo('Book', original, true);
    const second = editor.saveWorldInfo('Book', draft, true);
    editor.requests[0].succeed('v1');
    await first;
    assert.equal(editor.requests[1].expectedVersion, 'v0');
    editor.requests[1].conflict();
    await assert.rejects(second, { type: 'LorebookVersionConflict' });
    assert.equal(editor.pendingWorldInfoEdits.get('Book'), draft);
    assert.equal(editor.requests.length, 2);
});

test('a rejected save does not block an already queued save with a fresh version', async () => {
    const editor = createEditor();
    const stale = { entries: {} };
    const fresh = { entries: {} };
    editor.worldInfoVersions.set(stale, 'v0');
    editor.worldInfoVersions.set(fresh, 'v1');
    const first = editor.saveWorldInfo('Book', stale, true);
    const second = editor.saveWorldInfo('Book', fresh, true);
    editor.requests[0].conflict();
    await assert.rejects(first, { type: 'LorebookVersionConflict' });
    assert.equal(editor.pendingWorldInfoEdits.get('Book'), fresh);
    assert.equal(editor.requests[1].expectedVersion, 'v1');
    editor.requests[1].succeed('v2');
    await second;
    assert.equal(editor.worldInfoVersions.get(fresh), 'v2');
    assert.equal(editor.pendingWorldInfoEdits.has('Book'), false);
});
