import { CONNECT_API_MAP } from '../script.js';
import { extension_settings } from './extensions.js';
import { ChatCompletionService } from './custom-request.js';
import { t, translate } from './i18n.js';
import { oai_settings, proxies } from './openai.js';
import { getAdditionalParameters, getSavedClaudeCacheMode } from './chat-completion-parameters.js';
import { getPresetManager } from './preset-manager.js';
import {
    mergeConnectionProfilePayloadOverrides,
    resolveConnectionProfileModel,
    resolveConnectionProfileTemperature,
} from './connection-profile-request-policy.js';

const REQUEST_OVERRIDE_KEYS = Object.freeze([
    'additional_parameters',
    'azure_base_url',
    'azure_deployment_name',
    'azure_api_version',
    'custom_include_body',
    'custom_exclude_body',
    'custom_include_headers',
    'vertexai_auth_mode',
    'vertexai_region',
    'vertexai_express_project_id',
    'google_api_mode',
    'gemini_service_tier',
    'gemini_cache_write_mode',
    'openai_cache_mode',
    'zai_endpoint',
]);

function getConnectionManagerSettings() {
    return extension_settings.connectionManager || { profiles: [] };
}

function validateProfile(profile) {
    if (!profile) {
        throw new Error(translate('Could not find connection profile.'));
    }
    if (!profile.api) {
        throw new Error(translate('Select a connection profile that has an API.'));
    }

    const apiMap = CONNECT_API_MAP[profile.api];
    if (!apiMap) {
        throw new Error(`Unknown API type ${profile.api}.`);
    }
    if (apiMap.selected !== 'openai' || !apiMap.source) {
        throw new Error(`API type ${apiMap.selected} does not support chat completions.`);
    }
    return apiMap;
}

function resolveRequestModel(...candidates) {
    try {
        return resolveConnectionProfileModel(...candidates);
    } catch {
        throw new Error(translate('Enter a model ID or select a connection profile with a saved model ID.'));
    }
}

function getPresetTemperature(presetName) {
    if (!presetName) {
        return undefined;
    }
    const preset = getPresetManager(ChatCompletionService.TYPE)?.getCompletionPresetByName(presetName);
    const temperature = Number(preset?.temperature);
    return Number.isFinite(temperature) && temperature >= 0 ? temperature : undefined;
}

/** Captures the cache choices belonging to this profile's preset. */
function getPresetProviderOptions(presetName) {
    const preset = presetName ? getPresetManager(ChatCompletionService.TYPE)?.getCompletionPresetByName(presetName) : null;
    return Object.freeze({
        automatic_prompt_cache_mode: getSavedClaudeCacheMode(preset),
        automatic_prompt_cache_ttl: preset?.automatic_prompt_cache_ttl ?? '5m',
    });
}

function copyRequestOverrides(profile, provider) {
    const source = profile?.['request-overrides'];
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        return getAdditionalParameters({}, provider);
    }
    const overrides = Object.fromEntries(REQUEST_OVERRIDE_KEYS
        .filter(key => key !== 'additional_parameters')
        .filter(key => source[key] !== undefined)
        .map(key => [key, structuredClone(source[key])]));
    return { ...overrides, ...getAdditionalParameters(source, provider) };
}

/**
 * Builds a non-secret, immutable request snapshot from a saved connection profile.
 */
export function createConnectionProfileRequestSnapshot(profileId, overrides = {}) {
    const profile = getConnectionManagerSettings().profiles?.find(item => item.id === profileId);
    const apiMap = validateProfile(profile);
    const model = resolveRequestModel(overrides.model, profile.model);
    const profileTemperature = getPresetTemperature(profile.preset);
    const temperature = resolveConnectionProfileTemperature(overrides.temperature, profileTemperature);
    const proxy = profile.proxy ? proxies.find(item => item.name === profile.proxy) : null;

    return Object.freeze({
        profileId: String(profile.id),
        profileName: String(profile.name || ''),
        source: String(apiMap.source),
        google_503_retries: apiMap.source === 'makersuite' ? oai_settings.google_503_retries : undefined,
        model,
        temperature,
        presetName: String(profile.preset || ''),
        apiUrl: String(profile['api-url'] || ''),
        secretId: String(profile['secret-id'] || ''),
        proxyName: String(profile.proxy || ''),
        proxyUrl: String(proxy?.url || ''),
        promptPostProcessing: String(profile['prompt-post-processing'] || ''),
        requestOverrides: Object.freeze(copyRequestOverrides(profile, apiMap.source)),
        providerOptions: getPresetProviderOptions(profile.preset),
    });
}

/**
 * Returns connection profiles that can make background chat-completion requests.
 */
export function getSupportedConnectionProfiles() {
    return (getConnectionManagerSettings().profiles || []).filter(profile => {
        try {
            validateProfile(profile);
            return true;
        } catch {
            return false;
        }
    });
}

/**
 * Applies a saved snapshot to request data without changing the active UI connection.
 */
export function applyConnectionProfileSnapshot(generateData, snapshot, overrides = {}) {
    if (!snapshot || typeof snapshot !== 'object') {
        throw new Error('Connection profile request snapshot is missing.');
    }

    const model = resolveRequestModel(overrides.model, snapshot.model);
    const temperature = resolveConnectionProfileTemperature(overrides.temperature, snapshot.temperature);
    const proxy = snapshot.proxyName ? proxies.find(item => item.name === snapshot.proxyName) : null;
    if (snapshot.proxyName && !proxy) {
        throw new Error(t`Proxy preset '${snapshot.proxyName}' not found`);
    }

    const providerOptions = snapshot.providerOptions ?? {};
    const source = snapshot.source;
    return mergeConnectionProfilePayloadOverrides({
        ...generateData,
        ...structuredClone(snapshot.requestOverrides || {}),
        chat_completion_source: source,
        google_503_retries: source === 'makersuite' ? snapshot.google_503_retries ?? 3 : undefined,
        model,
        temperature,
        automatic_prompt_cache_mode: getSavedClaudeCacheMode(providerOptions),
        automatic_prompt_cache_ttl: providerOptions.automatic_prompt_cache_ttl ?? '5m',
        service_tier: source === 'makersuite' ? (snapshot.requestOverrides?.gemini_service_tier ?? providerOptions.gemini_service_tier) || undefined : undefined,
        gemini_cache_write_mode: source === 'makersuite' ? (snapshot.requestOverrides?.gemini_cache_write_mode === 'on' ? 'on' : 'off') : undefined,
        openai_cache_mode: source === 'openai' ? (snapshot.requestOverrides?.openai_cache_mode === 'on' ? 'on' : 'off') : undefined,
        google_api_mode: ['makersuite', 'vertexai'].includes(source) ? snapshot.requestOverrides?.google_api_mode ?? providerOptions.google_api_mode ?? 'latest' : undefined,
        custom_url: snapshot.apiUrl || undefined,
        reverse_proxy: snapshot.proxyUrl || undefined,
        proxy_password: proxy?.password || undefined,
        custom_prompt_post_processing: snapshot.promptPostProcessing || undefined,
        secret_id: snapshot.secretId || undefined,
    }, overrides.extraRequestFields);
}

/**
 * Sends a request through a saved connection profile without applying it globally.
 */
export async function sendConnectionProfileRequest(profileId, prompt, maxTokens, custom = {}, overridePayload = {}) {
    const options = {
        stream: false,
        signal: null,
        extractData: true,
        includePreset: true,
        ...custom,
    };
    const { model, temperature, ...extraRequestFields } = overridePayload || {};
    const snapshot = createConnectionProfileRequestSnapshot(profileId, {
        model,
        temperature,
    });

    const messages = Array.isArray(prompt) ? prompt : [{ role: 'user', content: prompt }];
    const data = applyConnectionProfileSnapshot({
        stream: options.stream,
        messages,
        max_tokens: maxTokens,
    }, snapshot, { model, temperature, extraRequestFields });

    try {
        return await ChatCompletionService.processRequest(data, {
            presetName: options.includePreset && snapshot.temperature === undefined
                ? snapshot.presetName
                : undefined,
        }, options.extractData, options.signal);
    } catch (error) {
        throw new Error(`${t`API request failed`}: ${error?.message || error}`, { cause: error });
    }
}

export const CONNECTION_PROFILE_REQUEST_OVERRIDE_KEYS = REQUEST_OVERRIDE_KEYS;
