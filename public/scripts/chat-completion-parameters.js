/** Only explicit selections opt in. Older presets saved "inherit" by default. */
export function getSavedClaudeCacheMode(settings) {
    const mode = settings?.automatic_prompt_cache_mode;
    if (mode === 'server' || mode === 'automatic') return mode;
    return !mode && settings?.automatic_prompt_cache === true ? 'automatic' : 'off';
}

export const ADDITIONAL_PARAMETER_KEYS = Object.freeze([
    'custom_include_body',
    'custom_exclude_body',
    'custom_include_headers',
]);

/** Identifies requests sent to OpenAI's own API, including custom connections to it. */
export function isDirectOpenAIRequest({ chat_completion_source, reverse_proxy, custom_url }) {
    const provider = String(chat_completion_source || '').toLowerCase();
    if (provider === 'openai' && !reverse_proxy) return true;
    const endpoint = provider === 'openai' ? reverse_proxy : provider === 'custom' ? custom_url : undefined;
    if (!endpoint) return false;
    try {
        const url = new URL(endpoint);
        return url.protocol === 'https:' && url.host === 'api.openai.com';
    } catch {
        return false;
    }
}

/** Resolves only the selected provider's parameters, preserving legacy custom settings. */
export function getAdditionalParameters(settings, source = settings.chat_completion_source) {
    const values = source === 'custom'
        ? settings
        : Object.hasOwn(settings.additional_parameters ?? {}, source)
            ? settings.additional_parameters[source]
            : null;
    return Object.fromEntries(ADDITIONAL_PARAMETER_KEYS.map(key => [key, typeof values?.[key] === 'string' ? values[key] : '']));
}

/** Saves a provider's parameters without changing any other provider's values. */
export function setAdditionalParameters(settings, source, values) {
    const parameters = Object.fromEntries(ADDITIONAL_PARAMETER_KEYS.map(key => [key, typeof values?.[key] === 'string' ? values[key] : '']));
    if (source === 'custom') {
        Object.assign(settings, parameters);
    } else {
        settings.additional_parameters = { ...settings.additional_parameters, [source]: parameters };
    }
}
