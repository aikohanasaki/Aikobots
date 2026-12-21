import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/scripts/generation-locks.js', import.meta.url), 'utf8');

function setup() {
    const listeners = new Map();
    const controls = new Map();
    const rows = new Map();
    const context = vm.createContext({
        characters: [{ avatar: 'synthetic.png', name: 'Synthetic' }],
        this_chid: 0,
        selected_group: null,
        is_group_generating: false,
        groups: [{ id: 'group', members: ['synthetic.png'] }],
        chat_metadata: { aikobots_generation_locks: { overrides: { temp_openai: 0.4 } } },
        customs: { generationLocks: {
            characters: { 'synthetic.png': { overrides: { temp_openai: 0.7 } } },
            groups: { group: { overrides: { temp_openai: 0.6 } } },
        } },
        power_user: { generationLocks: { enabled: true } },
        oai_settings: { temp_openai: 1 },
        extension_settings: {},
        main_api: 'openai',
        saveSettingsDebounced() {},
        event_types: new Proxy({}, { get: (_, key) => key }),
        eventSource: { on: (event, handler) => listeners.set(event, handler) },
        t: (strings, ...values) => strings.reduce((result, value, i) => result + value + (values[i] ?? ''), ''),
        document: { createElement: () => ({}) },
        Popup: { show: { confirm: async () => { throw new Error('Unexpected confirmation'); } } },
        $: selector => ({
            length: 1,
            prop() { return this; },
            val() { return this; },
            trigger() { return this; },
            on: (event, handler) => controls.set(selector + ':' + event, handler),
            empty: () => rows.set(selector, []),
            append: row => rows.get(selector).push(row.textContent),
            show() {},
            hide() {},
        }),
    });
    vm.runInContext(source.replace(/^import\s[\s\S]*?;\r?\n/gm, '').replaceAll('export ', ''), context);
    // Count actual resolution independently of passive saved-record rendering.
    vm.runInContext('let resolutions = 0; const originalResolve = resolveGenerationLock; resolveGenerationLock = options => { resolutions++; return originalResolve(options); };', context);
    context.initGenerationLocks();
    return { context, listeners, controls, rows, count: () => vm.runInContext('resolutions', context) };
}

test('navigation and profile refresh display saved locks without resolving or applying them', async () => {
    const { context, listeners, rows, count } = setup();
    assert.equal(count(), 0);
    context.oai_settings.temp_openai = 0.9;
    context.selected_group = 'group';
    for (const event of ['CHAT_CHANGED', 'GROUP_UPDATED', 'CONNECTION_PROFILE_UPDATED']) {
        await listeners.get(event)();
    }
    assert.equal(count(), 0);
    assert.equal(context.oai_settings.temp_openai, 0.9);
    assert.deepEqual(rows.get('#generation_locks_status'), ['Saved chat lock: Temp: 0.4', 'Saved group lock: Temp: 0.6']);
    assert.ok(rows.get('#generation_locks_group_members').includes('Synthetic: Temp: 0.7'));
    assert.equal(listeners.has('GENERATION_STARTED'), false);
    assert.equal(listeners.has('GROUP_MEMBER_DRAFTED'), false);
});

test('only actual generation or Apply Now resolves and applies a lock', async () => {
    const { context, listeners, controls, count } = setup();
    const generate = listeners.get('GENERATION_AFTER_COMMANDS');
    await generate('normal', {}, true);
    await generate('normal', { isGenerationRecovery: true }, false);
    assert.equal(count(), 0);
    for (const type of ['normal', 'regenerate', 'swipe', 'continue', 'impersonate', 'quiet']) {
        context.oai_settings.temp_openai = 1;
        await generate(type, {}, false);
        assert.equal(context.oai_settings.temp_openai, 0.4);
    }
    context.selected_group = 'group';
    await generate('normal', {}, false);
    assert.equal(count(), 6);
    context.is_group_generating = true;
    context.power_user.generationLocks.useIndividualCharacterSettingsInGroups = true;
    await generate('normal', {}, false);
    assert.equal(context.oai_settings.temp_openai, 0.7);
    context.selected_group = null;
    context.power_user.generationLocks.enabled = false;
    context.power_user.generationLocks.defaultApplyMode = 'off';
    await generate('normal', {}, false);
    assert.equal(context.oai_settings.temp_openai, 0.7);
    await controls.get('#generation_locks_apply_now:click')();
    assert.equal(context.oai_settings.temp_openai, 0.4);
});

test('Ask can decline application and Off skips automatic application', async () => {
    const { context, listeners } = setup();
    const generate = listeners.get('GENERATION_AFTER_COMMANDS');
    context.power_user.generationLocks.defaultApplyMode = 'ask';
    context.Popup.show.confirm = async () => 0;
    await generate('normal', {}, false);
    assert.equal(context.oai_settings.temp_openai, 1);
    context.power_user.generationLocks.defaultApplyMode = 'off';
    await generate('normal', {}, false);
    assert.equal(context.oai_settings.temp_openai, 1);
});
