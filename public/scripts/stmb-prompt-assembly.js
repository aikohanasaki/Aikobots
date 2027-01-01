import { renderSidePromptText } from './stmb-sideprompt-text.js';
export { hasCompleteSidePromptFormat } from './stmb-sideprompt-text.js';
import { assembleMemoryPromptText, fetchPreviousMemories, appendAdditionalContextSection } from './stmb-memory-prompt.js';
export { fetchPreviousMemories, appendAdditionalContextSection };
import { extension_settings } from './extensions.js';
import { getRegexScripts, runRegexScript } from './extensions/regex/engine.js';
import { applySidePromptMacros } from './stmb-sideprompt-macros.js';

import { getRequiredSummaryPromptText } from './stmb-summary-prompt-manager.js';




function cloneRegexScriptEnabled(script) {
    try {
        const clone = { ...script };
        clone.disabled = false;
        return clone;
    } catch {
        return script;
    }
}

export function applyStmbSelectedRegex(text, selectedKeys, logLabel = 'STMB selected regex') {
    if (typeof text !== 'string') return text;
    if (!Array.isArray(selectedKeys) || selectedKeys.length === 0) return text;

    try {
        const allScripts = getRegexScripts({ allowedOnly: false }) || [];
        const indices = selectedKeys
            .map(key => Number(String(key).replace(/^idx:/, '')))
            .filter(index => Number.isInteger(index) && index >= 0 && index < allScripts.length);

        let output = text;
        for (const index of indices) {
            output = runRegexScript(cloneRegexScriptEnabled(allScripts[index]), output);
        }
        return output;
    } catch (error) {
        console.warn(`${logLabel} application failed`, error);
        return text;
    }
}

function applyConfiguredStmbRegex(text, selectedKeysName, logLabel) {
    const moduleSettings = extension_settings?.STMemoryBooks?.moduleSettings;
    if (!moduleSettings?.useRegex) return text;
    return applyStmbSelectedRegex(text, moduleSettings?.[selectedKeysName], logLabel);
}

export function applyStmbIncomingRegex(text) {
    return applyConfiguredStmbRegex(text, 'selectedRegexIncoming', 'STMB sideprompt incoming regex');
}

export function buildMemoryPromptMessages(compiledScene, profile, worldInfo, stmbSettings = {}, additionalContextEntries = []) {
    return [{ role: 'user', content: buildMemoryPromptText(compiledScene, profile, worldInfo, stmbSettings, additionalContextEntries) }];
}

/** Resolve browser presets when a profile has no captured prompt. */
export function buildMemoryPromptText(compiledScene, profile, worldInfo, stmbSettings = {}, additionalContextEntries = []) {
    return assembleMemoryPromptText(compiledScene, profile, worldInfo, stmbSettings, additionalContextEntries, getRequiredSummaryPromptText);
}

/** Resolve browser macros before assembling the shared prompt and checking the response format. */
export function buildSidePromptText(templatePrompt, priorContent, compiledScene, responseFormat, previousMemories = [], runtimeMacros = {}, additionalContextEntries = [], blockOrder) {
    return renderSidePromptText(applySidePromptMacros(templatePrompt, runtimeMacros), priorContent, compiledScene,
        responseFormat ? applySidePromptMacros(responseFormat, runtimeMacros) : '', previousMemories, additionalContextEntries,
        blockOrder, prompt => applyConfiguredStmbRegex(prompt, 'selectedRegexOutgoing', 'STMB sideprompt outgoing regex'));
}
