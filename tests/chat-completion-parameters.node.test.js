import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { ADDITIONAL_PARAMETER_KEYS, getAdditionalParameters, getSavedClaudeCacheMode, isDirectOpenAIRequest, setAdditionalParameters } from '../public/scripts/chat-completion-parameters.js';
import { applyAdditionalParameters } from '../src/endpoints/backends/chat-completion-parameters.js';
import { mergeConnectionProfilePayloadOverrides } from '../public/scripts/connection-profile-request-policy.js';
import { applyStmbProfileConnection } from '../public/scripts/stmb-core.js';
import { applyStmbRequestTransport } from '../public/scripts/stmb-request-transport.js';
import { getClaudeCacheMode } from '../src/prompt-cache-usage.js';

const openaiSource = fs.readFileSync(new URL('../public/scripts/openai.js', import.meta.url), 'utf8');
const actualSettingsToUpdate = vm.runInNewContext(openaiSource.slice(openaiSource.indexOf('export const settingsToUpdate ='), openaiSource.indexOf('const default_settings =')).replace('export ', '') + '; settingsToUpdate');

/** Loads an existing browser function with only its browser dependencies stubbed. */
function browserFunction(source, start, end, name, context) {
    return vm.runInNewContext(source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))).replace(/^export /gm, '') + `\n${name}`, { getSavedClaudeCacheMode, updateGoogleSamplingControls() {}, ...context });
}

test('failed Z.AI status checks only change status for the requested endpoint', async () => {
    for (const failFetch of [false, true]) {
        for (const [source, endpoint] of [['zai', 'common'], ['zai', 'coding'], ['openai', 'common']]) {
            const settings = { chat_completion_source: 'zai', zai_endpoint: 'common' };
            const statuses = [];
            let requestedEndpoint;
            let completed = 0;
            const check = browserFunction(openaiSource, 'async function runStatusOpen(', 'async function getStatusOpen(', 'runStatusOpen', {
                oai_settings: settings,
                chat_completion_sources: { ZAI: 'zai', OPENAI: 'openai', CLAUDE: 'claude' },
                providerConfigs: {}, isCurrentStatusCheck: () => true,
                getRequestHeaders: () => ({}),
                fetch: async (_url, options) => {
                    requestedEndpoint = JSON.parse(options.body).zai_endpoint;
                    Object.assign(settings, { chat_completion_source: source, zai_endpoint: endpoint });
                    if (failFetch) throw new Error('Synthetic network failure');
                    return { ok: false, statusText: 'Synthetic HTTP failure' };
                },
                console: { error() {} }, setOnlineStatus: status => statuses.push(status),
                updateFeatureSupportFlags() {}, resultCheckStatus() { completed++; },
            });
            await check(1, new AbortController());
            assert.equal(requestedEndpoint, 'common');
            assert.deepEqual(statuses, source === 'zai' && endpoint === 'common' ? ['no_connection'] : []);
            assert.equal(completed, 1);
        }
    }
});

test('regular Generate selects the output token field for its actual endpoint', async () => {
    const settings = { openai_max_tokens: 512, openai_model: 'synthetic', azure_openai_model: 'synthetic', gemini_cache_write_mode: 'off', openai_cache_mode: 'off' };
    const build = browserFunction(openaiSource, 'async function buildOpenAIGenerateData(', 'async function sendOpenAIRequest(', 'buildOpenAIGenerateData', {
        oai_settings: settings, chat_completion_sources: { OPENAI: 'openai', CUSTOM: 'custom', AZURE_OPENAI: 'azure_openai', MAKERSUITE: 'makersuite', VERTEXAI: 'vertexai' },
        power_user: {}, name1: '', name2: '', openai_max_stop_strings: 4,
        assertClaudeModelAvailable() {}, beginOpenAIResponseMetadata() {}, storeServerAssemblyPromptContext() {},
        getCustomStoppingStrings: () => [], getGroupNames: () => [], getReasoningEffort() {}, getVerbosity() {},
        getEffectivePromptPostProcessing() {}, ToolManager: { canPerformToolCalls: () => false },
        validateReverseProxy() {}, eventSource: { emit() {} }, event_types: {}, getAdditionalParameters, isDirectOpenAIRequest,
    });
    for (const [source, model, endpoint, expected] of [
        ['openai', 'synthetic', '', 'max_completion_tokens'],
        ['custom', 'synthetic', 'https://api.openai.com/v1', 'max_completion_tokens'],
        ['custom', 'synthetic', 'https://example.invalid/v1', 'max_tokens'],
        ['openai', 'synthetic', 'https://example.invalid/v1', 'max_tokens'],
        ['azure_openai', 'gpt-5', '', 'max_completion_tokens'],
        ['azure_openai', 'synthetic', '', 'max_tokens'],
        ['makersuite', 'gemini-4-neon', '', 'max_tokens'],
        ['vertexai', 'gemini-4-neon', '', 'max_tokens'],
    ]) {
        Object.assign(settings, { chat_completion_source: source, reverse_proxy: source === 'openai' ? endpoint : '', custom_url: endpoint });
        const { generateData } = await build('normal', { promptContext: { model } });
        assert.equal(generateData[expected], 512);
        assert.equal(Object.hasOwn(generateData, expected === 'max_tokens' ? 'max_completion_tokens' : 'max_tokens'), false);
        assert.equal(generateData.gemini_cache_write_mode, source === 'makersuite' ? 'off' : undefined);
        assert.equal(generateData.openai_cache_mode, source === 'openai' ? 'off' : undefined);
    }
});

test('saved presets apply cache mode and subsequent settings without confirmation', async () => {
    for (const legacy of [false, true]) {
        let selected = 'First';
        let saves = 0;
        const applications = [];
        const completed = [];
        const settings = { automatic_prompt_cache_mode: 'inherit', reasoning_effort: 'low', gemini_service_tier: 'flex', google_api_mode: 'preserve_compatibility', gemini_cache_write_mode: 'off' };
        const context = {
            structuredClone, oai_settings: settings,
            openai_settings: [
                { automatic_prompt_cache: true, ...(legacy ? {} : { automatic_prompt_cache_mode: 'automatic' }), reasoning_effort: 'high', gemini_service_tier: 'priority', google_api_mode: 'stateful', gemini_cache_write_mode: 'default' },
            ],
            openai_setting_names: { First: 0 },
            settingsToUpdate: {
                automatic_prompt_cache_mode: ['#cache', 'automatic_prompt_cache_mode', false, false],
                reasoning_effort: ['#reasoning', 'reasoning_effort', false, false],
                gemini_service_tier: actualSettingsToUpdate.gemini_service_tier,
                google_api_mode: actualSettingsToUpdate.google_api_mode,
                gemini_cache_write_mode: actualSettingsToUpdate.gemini_cache_write_mode,
            },
            $: () => ({ find: () => ({ text: () => selected }), prop() { return this; }, val() { return this; }, trigger() { return this; } }),
            event_types: { OAI_PRESET_CHANGED_BEFORE: 'before', PRESET_CHANGED: 'changed' },
            eventSource: { emit(type, payload) {
                if (type === 'before') return { finally(callback) {
                    const application = callback();
                    applications.push(application);
                    return application;
                } };
                if (type === 'changed') completed.push(payload.name);
                return Promise.resolve();
            } },
            Popup: { show: { confirm: () => assert.fail('preset must not ask for confirmation') } },
            saveOpenAIPreset() {},
            resetAutomaticCacheComparisons() {}, updateAutomaticCacheControls() {},
            saveSettingsDebounced() { saves++; },
        };
        const apply = browserFunction(openaiSource, 'function onSettingsPresetChange()', '\nfunction getMaxContextOpenAI', 'onSettingsPresetChange', context);
        apply();
        assert.equal(settings.automatic_prompt_cache_mode, 'automatic');
        assert.equal(settings.reasoning_effort, 'high');
        assert.equal(settings.gemini_service_tier, 'flex');
        assert.equal(settings.google_api_mode, 'preserve_compatibility');
        assert.equal(settings.gemini_cache_write_mode, 'off');
        await applications[0];
        assert.deepEqual(completed, ['First']);
        assert.equal(saves, 1);
    }
});

test('accepting a cache cost warning persists Off and suppresses automatic caching', async () => {
    const settings = { automatic_prompt_cache_mode: 'automatic', automatic_prompt_cache_ttl: '1h', chat_completion_source: 'claude' };
    let selected;
    let saves = 0;
    const context = {
        oai_settings: settings,
        getCurrentPromptInspectionChatScope: () => 'synthetic-chat', getChatCompletionModel: () => 'claude-sonnet-4-6',
        Popup: { show: { confirm: async () => 1 } }, POPUP_RESULT: { AFFIRMATIVE: 1 },
        t: strings => strings.join(''),
        $: () => ({ val(value) { selected = value; return this; } }),
        resetAutomaticCacheComparisons() {}, updateAutomaticCacheControls() {}, saveSettingsDebounced() { saves++; },
    };
    const warn = browserFunction(openaiSource, 'async function showAutomaticCacheWarning(', '\nexport function initOpenAI', 'showAutomaticCacheWarning', context);
    await warn('cost', { chatScope: 'synthetic-chat', provider: 'claude', model: 'claude-sonnet-4-6', ttl: '1h' });
    assert.equal(settings.automatic_prompt_cache_mode, 'off');
    assert.equal(selected, 'off');
    assert.equal(saves, 1);
    assert.equal(getClaudeCacheMode({ ...settings, model: 'claude-sonnet-4-6' }, true).mode, 'off');
});

test('provider parameters survive JSON round trips without inheriting legacy custom values', () => {
    const settings = { custom_include_body: 'legacy: true' };
    setAdditionalParameters(settings, 'openai', { custom_include_body: 'temperature: 0.3' });
    setAdditionalParameters(settings, 'claude', { custom_include_headers: 'anthropic-beta: example' });
    const restored = JSON.parse(JSON.stringify(settings));
    assert.equal(getAdditionalParameters(restored, 'custom').custom_include_body, 'legacy: true');
    assert.equal(getAdditionalParameters(restored, 'openai').custom_include_body, 'temperature: 0.3');
    assert.equal(getAdditionalParameters(restored, 'claude').custom_include_body, '');
    assert.equal(getAdditionalParameters(restored, 'makersuite').custom_include_headers, '');
    setAdditionalParameters(restored, 'openai', {});
    assert.equal(getAdditionalParameters(restored, 'claude').custom_include_headers, 'anthropic-beta: example');
    assert.equal(getAdditionalParameters(settings, 'openai').custom_include_body, 'temperature: 0.3');
});

test('applying connection profiles preserves absent parameters and restores explicitly saved values', async () => {
    const manager = fs.readFileSync(new URL('../public/scripts/extensions/connection-manager/index.js', import.meta.url), 'utf8');
    for (const source of ['azure', 'custom']) {
        const settings = { chat_completion_source: source };
        const parameters = Object.fromEntries(ADDITIONAL_PARAMETER_KEYS.map(key => [key, 'example: true']));
        setAdditionalParameters(settings, source, parameters);
        let saves = 0;
        const apply = browserFunction(manager, 'export async function applyConnectionProfile(', '\n/**', 'applyConnectionProfile', {
            ADDITIONAL_PARAMETER_KEYS, getAdditionalParameters, setAdditionalParameters, oai_settings: settings,
            ConnectionManagerSpinner: class { static abort() {} start() {} stop() {} },
            CC_COMMANDS: [], TC_COMMANDS: [], saveSettingsDebounced() { saves++; },
            waitForCurrentOpenAIConnection: async () => {}, online_status: 'connected',
            $: () => ({ val() {} }),
        });
        const legacyOverrides = { azure_deployment_name: 'example' };
        if (source !== 'custom') Object.assign(legacyOverrides, { custom_include_body: 'custom_only: true' });
        await apply({ mode: 'cc', 'request-overrides': legacyOverrides });
        assert.deepEqual(getAdditionalParameters(settings, source), parameters);
        assert.equal(saves, 1);
        await apply({ mode: 'cc', 'request-overrides': { additional_parameters: { claude: {} } } });
        assert.deepEqual(getAdditionalParameters(settings, source), parameters);
        assert.equal(saves, 2);
        for (const body of ['', 'restored: true']) {
            const values = { custom_include_body: body };
            const overrides = source === 'custom' ? values : { additional_parameters: { [source]: values } };
            await apply({ mode: 'cc', 'request-overrides': overrides });
            assert.deepEqual(getAdditionalParameters(settings, source), {
                custom_include_body: body, custom_exclude_body: '', custom_include_headers: '',
            });
        }
        assert.equal(saves, 6);
    }
});

test('normal profile activation restores Google options and clears the previous tier', async () => {
    const manager = fs.readFileSync(new URL('../public/scripts/extensions/connection-manager/index.js', import.meta.url), 'utf8');
    const settings = {};
    const controls = {};
    const apply = browserFunction(manager, 'export async function applyConnectionProfile(', '\n/**', 'applyConnectionProfile', {
        ADDITIONAL_PARAMETER_KEYS, getAdditionalParameters, setAdditionalParameters, oai_settings: settings,
        ConnectionManagerSpinner: class { static abort() {} start() {} stop() {} },
        CC_COMMANDS: [], TC_COMMANDS: [], saveSettingsDebounced() {},
        waitForCurrentOpenAIConnection: async () => {}, online_status: 'connected',
        $: selector => ({ val(value) { controls[selector] = value; } }),
    });
    for (const source of ['makersuite', 'vertexai']) {
        settings.chat_completion_source = source;
        for (const [tier, mode] of [['flex', 'preserve_compatibility'], ['', 'latest'], ['priority', 'stateful']]) {
            const cacheWriteMode = source === 'makersuite' && tier === 'flex' ? 'on' : 'off';
            await apply({ mode: 'cc', 'request-overrides': { gemini_service_tier: tier, google_api_mode: mode, gemini_cache_write_mode: cacheWriteMode } });
            assert.equal(settings.gemini_service_tier, tier);
            assert.equal(settings.google_api_mode, mode);
            assert.equal(controls['#gemini_service_tier'], tier);
            assert.equal(controls['#google_api_mode'], mode);
            assert.equal(settings.gemini_cache_write_mode, cacheWriteMode);
            assert.equal(controls['#gemini_cache_write_mode'], cacheWriteMode);
        }
        if (source === 'makersuite') await apply({ mode: 'cc', 'request-overrides': { gemini_cache_write_mode: 'off' } });
        await apply({ mode: 'cc' });
        assert.equal(settings.gemini_service_tier, '');
        assert.equal(settings.google_api_mode, 'latest');
        assert.equal(settings.gemini_cache_write_mode, 'off');
        assert.equal(settings.openai_cache_mode, 'off');
    }
});

test('YAML overrides are shallow, exclusions win, and headers replace case-insensitively', () => {
    const result = applyAdditionalParameters({
        custom_include_body: '- temperature: 0.2\n- nested: {replacement: true}\n  removed: true',
        custom_exclude_body: '- removed\n- model',
        custom_include_headers: 'authorization: replacement\nX-Example: enabled',
    }, { body: { model: 'example', temperature: 1, nested: { original: true } }, headers: { Authorization: 'original' } });
    assert.deepEqual(JSON.parse(result.body), { temperature: 0.2, nested: { replacement: true } });
    assert.deepEqual(Object.fromEntries(result.headers), { authorization: 'replacement', 'x-example': 'enabled' });
});

test('empty and malformed YAML preserve existing requests; invalid headers do not echo values', () => {
    for (const value of ['', '[invalid']) {
        const result = applyAdditionalParameters({ custom_include_body: value, custom_exclude_body: value, custom_include_headers: value }, {
            body: { model: 'example', stream: true }, headers: { Authorization: 'example' },
        });
        assert.deepEqual(JSON.parse(result.body), { model: 'example', stream: true });
        assert.deepEqual(Object.fromEntries(result.headers), { authorization: 'example' });
    }
    assert.throws(() => applyAdditionalParameters({ custom_include_headers: 'X-Example: "invalid\\nvalue"' }, {
        body: {}, headers: {},
    }), { message: 'Invalid additional request header.' });
});

test('completion preset save/load preserves independent parameter maps without aliasing', async () => {
    const settings = { preset_settings_openai: 'Example', gemini_service_tier: 'flex', google_api_mode: 'stateful', gemini_cache_write_mode: 'off' };
    const applications = [];
    setAdditionalParameters(settings, 'openai', { custom_include_body: 'example: true' });
    let saved;
    const context = {
        structuredClone, oai_settings: settings, openai_settings: [{}], openai_setting_names: { Example: 0 },
        getRequestHeaders: () => ({}),
        fetch: async (_url, options) => {
            saved = JSON.parse(options.body).preset;
            return { ok: true, json: async () => ({ name: 'Example' }) };
        },
        $: () => ({ prop() { return this; }, trigger() { return this; }, find: () => ({ text: () => 'Example' }) }),
        eventSource: { emit: () => ({ finally(callback) { const application = callback(); applications.push(application); return application; } }) },
        event_types: {}, saveSettingsDebounced() {},
        resetAutomaticCacheComparisons() {}, updateAutomaticCacheControls() {},
        settingsToUpdate: { additional_parameters: ['', 'additional_parameters', false, true] },
    };
    context.saveOpenAIPreset = browserFunction(openaiSource, 'async function saveOpenAIPreset(', '\nfunction onLogitBiasPresetChange', 'saveOpenAIPreset', context);
    await context.saveOpenAIPreset('Example', settings, false);
    assert.deepEqual(saved.additional_parameters, settings.additional_parameters);
    assert.equal(saved.gemini_service_tier, undefined);
    assert.equal(saved.google_api_mode, undefined);
    assert.equal(saved.gemini_cache_write_mode, undefined);
    const apply = browserFunction(openaiSource, 'function onSettingsPresetChange()', '\nfunction getMaxContextOpenAI', 'onSettingsPresetChange', context);
    context.openai_settings[0] = saved;
    setAdditionalParameters(settings, 'openai', {});
    await apply();
    await applications.at(-1);
    assert.equal(getAdditionalParameters(settings, 'openai').custom_include_body, 'example: true');
    settings.additional_parameters.openai.custom_include_body = 'changed: true';
    assert.equal(saved.additional_parameters.openai.custom_include_body, 'example: true');
    context.openai_settings[0] = {};
    await apply();
    await applications.at(-1);
    assert.equal(getAdditionalParameters(settings, 'openai').custom_include_body, 'changed: true');
    context.openai_settings[0] = { additional_parameters: {} };
    await apply();
    await applications.at(-1);
    assert.equal(getAdditionalParameters(settings, 'openai').custom_include_body, '');
});

test('connection profile capture and request snapshots isolate background requests', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/connection-profile-request.js', import.meta.url), 'utf8');
    const manager = fs.readFileSync(new URL('../public/scripts/extensions/connection-manager/index.js', import.meta.url), 'utf8');
    const keys = vm.runInNewContext(source.slice(source.indexOf('const REQUEST_OVERRIDE_KEYS'), source.indexOf('\nfunction getConnectionManagerSettings')) + '\nREQUEST_OVERRIDE_KEYS');
    const settings = { chat_completion_source: 'claude', custom_include_body: 'legacy: true', gemini_service_tier: 'flex', google_api_mode: 'preserve_compatibility' };
    const parameters = {
        custom_include_body: 'claude_option: true',
        custom_exclude_body: '- temperature',
        custom_include_headers: 'X-Example: enabled',
    };
    setAdditionalParameters(settings, 'claude', parameters);
    setAdditionalParameters(settings, 'openai', { custom_include_body: 'openai_option: true' });
    const capture = browserFunction(manager, 'function captureRequestOverrides(', '\n/**', 'captureRequestOverrides', {
        REQUEST_OVERRIDE_KEYS: keys, ADDITIONAL_PARAMETER_KEYS, getAdditionalParameters, oai_settings: settings, structuredClone,
    });
    const profile = {};
    capture(profile);
    assert.deepEqual(Object.keys(profile['request-overrides'].additional_parameters), ['claude']);
    assert.equal(profile['request-overrides'].custom_include_body, undefined);
    const copy = browserFunction(source, 'function copyRequestOverrides(', '\n/**', 'copyRequestOverrides', {
        REQUEST_OVERRIDE_KEYS: keys, getAdditionalParameters, structuredClone,
    });
    const requestOverrides = copy(profile, 'claude');
    assert.equal(requestOverrides.gemini_service_tier, 'flex');
    assert.equal(requestOverrides.google_api_mode, 'preserve_compatibility');
    const apply = browserFunction(source, 'export function applyConnectionProfileSnapshot(', '\n/**', 'applyConnectionProfileSnapshot', {
        structuredClone, resolveRequestModel: value => value, resolveConnectionProfileTemperature: value => value,
        proxies: [], mergeConnectionProfilePayloadOverrides,
    });
    const payload = apply({ custom_include_body: 'active_provider: true' }, { model: 'example', source: 'claude', requestOverrides });
    assert.equal(payload.custom_include_body, 'claude_option: true');
    assert.equal(payload.additional_parameters, undefined);
    profile['request-overrides'].additional_parameters.claude.custom_include_body = 'changed: true';
    assert.equal(requestOverrides.custom_include_body, 'claude_option: true');
    assert.equal(copy({ 'request-overrides': { custom_include_body: 'legacy: true' } }, 'openai').custom_include_body, '');
    Object.assign(settings, { chat_completion_source: 'makersuite', gemini_cache_write_mode: 'off' });
    capture(profile);
    assert.equal(copy(profile, 'makersuite').gemini_cache_write_mode, 'off');
    Object.assign(settings, { chat_completion_source: 'openai', openai_cache_mode: 'on' });
    capture(profile);
    const openai = { source: 'openai', model: 'gpt-5.6', requestOverrides: copy(profile, 'openai') };
    assert.equal(applyStmbRequestTransport(apply({}, openai)).openai_cache_mode, 'on');
    assert.equal(apply({ openai_cache_mode: 'on' }, { ...openai, requestOverrides: {} }).openai_cache_mode, 'off');
    assert.equal(copy({ 'request-overrides': { custom_include_body: 'legacy: true' } }, 'custom').custom_include_body, 'legacy: true');

    const apiSource = fs.readFileSync(new URL('../public/scripts/stmb-api.js', import.meta.url), 'utf8');
    let dispatched;
    const generate = browserFunction(apiSource, 'async function generateStmbProviderResponse(', '\nfunction getStmbStreamingChunkError', 'generateStmbProviderResponse', {
        applyStmbRequestTransport,
        getStmbProviderKey: () => 'example', STMB_RATE_LIMIT_RETRY_DELAYS_MS: [], waitForStmbProviderCooldown: async () => {},
        normalizeStmbClientError: error => error, isStmbRateLimitError: () => false,
        getRequestHeaders: () => ({}),
        fetch: async (url, options) => {
            assert.equal(url, '/api/backends/chat-completions/generate');
            dispatched = JSON.parse(options.body);
            return { ok: true, body: {}, text: async () => '{"choices":[{"message":{"content":"OK"}}]}' };
        },
        consumeChatCompletionStream: async () => ({ text: 'OK', state: {}, lastChunk: {} }),
        buildStmbStreamingResponse: text => ({ choices: [{ message: { content: text } }] }),
    });
    for (const streaming of [false, true]) {
        for (const configured of [false, true]) {
            const snapshot = {
                model: 'example', source: 'claude',
                requestOverrides: configured ? requestOverrides : copy({}, 'claude'),
            };
            const generateData = applyStmbProfileConnection({
                messages: [{ role: 'user', content: 'Summarize this example.' }],
                custom_include_body: 'active_provider: true',
                custom_include_headers: 'X-Active: must-not-carry-over',
                custom_exclude_body: '- max_tokens',
            }, { streaming, connectionSnapshot: snapshot }, { applyConnectionProfileSnapshot: apply });
            const result = await generate({ generateData });
            assert.equal(result.choices[0].message.content, 'OK');
            assert.equal(dispatched.stream, streaming);
            assert.equal(dispatched.chat_completion_source, 'claude');
            for (const key of ADDITIONAL_PARAMETER_KEYS) {
                assert.equal(dispatched[key], configured ? parameters[key] : '');
            }
        }
    }
});

test('STMB saved profile options override active settings and older snapshots disable caching', () => {
    const source = fs.readFileSync(new URL('../public/scripts/connection-profile-request.js', import.meta.url), 'utf8');
    const preset = { automatic_prompt_cache_mode: 'automatic', automatic_prompt_cache_ttl: '1h', gemini_service_tier: 'flex' };
    const getOptions = browserFunction(source, 'function getPresetProviderOptions(', '\nfunction copyRequestOverrides', 'getPresetProviderOptions', {
        getPresetManager: () => ({ getCompletionPresetByName: () => preset }), ChatCompletionService: { TYPE: 'openai' }, Object,
    });
    const apply = browserFunction(source, 'export function applyConnectionProfileSnapshot(', '\n/**', 'applyConnectionProfileSnapshot', {
        structuredClone, resolveRequestModel: value => value, resolveConnectionProfileTemperature: value => value,
        proxies: [], mergeConnectionProfilePayloadOverrides,
    });
    const active = { automatic_prompt_cache_mode: 'off', automatic_prompt_cache_ttl: '5m', service_tier: 'priority' };
    const providerOptions = getOptions('Saved');
    assert.equal(providerOptions.gemini_service_tier, undefined);
    assert.equal(providerOptions.google_api_mode, undefined);
    const snapshot = { source: 'makersuite', model: 'synthetic-gemini', requestOverrides: { gemini_service_tier: 'flex', google_api_mode: 'preserve_compatibility', gemini_cache_write_mode: 'off' }, providerOptions };
    const selected = applyStmbProfileConnection(active, { connectionSnapshot: snapshot, skipCaching: false }, { applyConnectionProfileSnapshot: apply });
    assert.equal(selected.automatic_prompt_cache_mode, 'automatic');
    assert.equal(selected.automatic_prompt_cache_ttl, '1h');
    assert.equal(selected.service_tier, 'flex');
    assert.equal(selected.google_api_mode, 'preserve_compatibility');
    assert.equal(apply(active, { ...snapshot, requestOverrides: { gemini_service_tier: '' } }).service_tier, undefined);
    assert.equal(apply(active, { ...snapshot, source: 'vertexai' }).service_tier, undefined);
    assert.equal(apply(active, { ...snapshot, source: 'vertexai' }).gemini_cache_write_mode, undefined);
    const older = apply(active, { ...snapshot, requestOverrides: {}, providerOptions: undefined });
    assert.equal(older.automatic_prompt_cache_mode, 'off');
    assert.equal(older.automatic_prompt_cache_ttl, '5m');
    assert.equal(older.service_tier, undefined);
    assert.equal(older.gemini_cache_write_mode, 'off');
    assert.equal(applyStmbRequestTransport(selected).service_tier, 'flex');
    assert.equal(applyStmbRequestTransport(selected).google_api_mode, 'preserve_compatibility');
    assert.equal(applyStmbRequestTransport(selected).gemini_cache_write_mode, 'off');
    const queued = apply(active, { ...snapshot, requestOverrides: {}, providerOptions: { gemini_service_tier: 'priority', google_api_mode: 'stateful' } });
    assert.equal(queued.service_tier, 'priority');
    assert.equal(queued.google_api_mode, 'stateful');
});

test('preset export retains parameters only when sensitive connection settings are included', async () => {
    for (const [stripSensitive, includeConnection] of [[false, true], [true, true], [false, false]]) {
        let exported;
        class Popup {
            static show = { confirm: async () => stripSensitive ? 1 : 0 };
            async show() {}
        }
        const preset = { additional_parameters: { openai: { custom_include_headers: 'X-Example: enabled' } }, gemini_service_tier: 'flex', google_api_mode: 'stateful', gemini_cache_write_mode: 'off' };
        const context = {
            structuredClone, oai_settings: { preset_settings_openai: 'Example' }, openai_settings: [preset], openai_setting_names: { Example: 0 },
            sensitiveFields: ['additional_parameters'], settingsToUpdate: { additional_parameters: ['', 'additional_parameters', false, true] },
            Popup, POPUP_RESULT: { AFFIRMATIVE: 1, CANCELLED: 2 }, POPUP_TYPE: {}, DOMPurify: { sanitize: value => value },
            t: strings => strings.join(''), translate: value => value, $: value => value,
            renderTemplateAsync: async () => ({ find: () => ({ val: () => String(includeConnection) }) }),
            eventSource: { emit: async () => {} }, event_types: {}, download: value => { exported = JSON.parse(value); },
        };
        const run = browserFunction(openaiSource, 'async function onExportPresetClick()', '\nasync function onLogitBiasPresetImportFileChange', 'onExportPresetClick', context);
        await run();
        assert.equal(Boolean(exported.additional_parameters), !stripSensitive && includeConnection);
        assert.equal(exported.gemini_service_tier, undefined);
        assert.equal(exported.google_api_mode, undefined);
        assert.equal(exported.gemini_cache_write_mode, undefined);
        assert.ok(preset.additional_parameters, 'Export must not mutate the saved preset');
    }
});

test('the shared dialog edits only the provider that opened it and includes the localized notice', async () => {
    const template = fs.readFileSync(new URL('../public/scripts/templates/customEndpointAdditionalParameters.html', import.meta.url), 'utf8');
    assert.match(template, /data-i18n="additional_parameters_notice"/);
    const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const button = html.match(/<[^>]+id="customize_additional_parameters"[^>]*>/)[0];
    assert.doesNotMatch(button, /data-source=/);
    for (const locale of ['de-de', 'fr-fr', 'ja-jp', 'pt-pt', 'ru-ru']) {
        const strings = JSON.parse(fs.readFileSync(new URL(`../public/locales/${locale}.json`, import.meta.url), 'utf8'));
        assert.ok(strings.additional_parameters_notice);
    }
    const settings = { chat_completion_source: 'openai' };
    const inputs = new Map();
    const dialog = { find(selector) {
        const input = { val(value) { if (value === undefined) return this.value; this.value = value; return this; }, on(_event, callback) { this.callback = callback; } };
        inputs.set(selector, input);
        return input;
    } };
    const open = browserFunction(openaiSource, 'async function onCustomizeParametersClick()', '\n/**', 'onCustomizeParametersClick', {
        ADDITIONAL_PARAMETER_KEYS, getAdditionalParameters, setAdditionalParameters, oai_settings: settings,
        renderTemplateAsync: async () => dialog, $: value => value, saveSettingsDebounced() {}, callGenericPopup: async () => {}, POPUP_TYPE: {},
    });
    await open();
    settings.chat_completion_source = 'claude';
    const input = inputs.get('#custom_include_body');
    input.val('example: true');
    input.callback.call(input);
    assert.equal(getAdditionalParameters(settings, 'openai').custom_include_body, 'example: true');
    assert.equal(getAdditionalParameters(settings, 'claude').custom_include_body, '');
});
