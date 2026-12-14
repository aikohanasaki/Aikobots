import { Headers } from 'node-fetch';
import { CHAT_COMPLETION_SOURCES } from '../../constants.js';
import { mergeObjectWithYaml, excludeKeysByYaml } from '../../util.js';

/** Applies advanced overrides to a provider-native request and serializes its body. */
export function applyAdditionalParameters(parameters, config) {
    mergeObjectWithYaml(config.body, parameters.custom_include_body);
    excludeKeysByYaml(config.body, parameters.custom_exclude_body);

    if (parameters.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI && parameters.openai_cache_mode !== 'on') {
        const version = /^gpt-(\d+)(?:\.(\d+))?(?:-|$)/i.exec(config.body.model);
        if (version && (Number(version[1]) >= 6 || (version[1] === '5' && Number(version[2]) >= 6))) {
            // Explicit mode without breakpoints skips both reads and writes, even with advanced overrides.
            config.body.prompt_cache_options = { mode: 'explicit' };
            delete config.body.prompt_cache_retention;
            for (const message of Array.isArray(config.body.messages) ? config.body.messages : []) {
                if (!Array.isArray(message?.content)) continue;
                for (const part of message.content) delete part?.prompt_cache_breakpoint;
            }
        }
    }

    const overrides = Object.create(null);
    mergeObjectWithYaml(overrides, parameters.custom_include_headers);
    const headers = new Headers(config.headers);
    try {
        for (const [name, value] of Object.entries(overrides)) {
            headers.set(name, value);
        }
    } catch {
        // Header validation errors must not echo values.
        throw new Error('Invalid additional request header.');
    }

    return { ...config, headers, body: JSON.stringify(config.body) };
}
