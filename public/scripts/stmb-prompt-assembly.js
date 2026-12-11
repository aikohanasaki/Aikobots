import { filterStmbMemoryRole, hasStmbSharedRoles } from './stmb-group-policy.js';
import {
    compiledSceneToText,
    identifyManagedMemoryEntries,
} from './stmb-core.js';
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

export function fetchPreviousMemories(worldInfo, count) {
    if (!Number.isFinite(Number(count)) || Number(count) <= 0) {
        return [];
    }

    return identifyManagedMemoryEntries(worldInfo?.entries || {})
        .slice(-Math.max(0, Math.min(7, Math.trunc(Number(count)))))
        .map(entry => ({
            title: entry.comment || 'Memory',
            content: entry.content || '',
            keywords: Array.isArray(entry.key) ? entry.key : [],
        }));
}

function normalizeAdditionalContextEntries(entries = []) {
    return (Array.isArray(entries) ? entries : [])
        .map(entry => ({
            title: String(entry?.title || entry?.comment || 'Context').trim() || 'Context',
            content: String(entry?.content || '').trim(),
            lorebookName: String(entry?.lorebookName || '').trim(),
            uid: String(entry?.uid ?? '').trim(),
        }))
        .filter(entry => entry.content);
}

export function appendAdditionalContextSection(parts, entries = []) {
    const contextEntries = normalizeAdditionalContextEntries(entries);
    if (!Array.isArray(parts) || contextEntries.length === 0) {
        return;
    }

    parts.push('=== ADDITIONAL CONTEXT FOR REFERENCE ===');
    parts.push('These lorebook entries are reference material only. Do NOT rewrite or summarize them unless directly relevant to the requested output.');
    parts.push('');
    contextEntries.forEach((entry, index) => {
        const source = entry.lorebookName
            ? ` (${entry.lorebookName}${entry.uid ? ` #${entry.uid}` : ''})`
            : '';
        parts.push(`Reference ${index + 1} - ${entry.title}${source}:`);
        parts.push(entry.content);
        parts.push('');
    });
    parts.push('=== END ADDITIONAL CONTEXT ===');
    parts.push('');
}

export function buildMemoryPromptMessages(compiledScene, profile, worldInfo, stmbSettings = {}, additionalContextEntries = []) {
    return [{ role: 'user', content: buildMemoryPromptText(compiledScene, profile, worldInfo, stmbSettings, additionalContextEntries) }];
}

export function buildMemoryPromptText(compiledScene, profile, worldInfo, stmbSettings = {}, additionalContextEntries = []) {
    const promptTarget = String(compiledScene?.metadata?.stmbPromptTarget || profile?.stmbPromptTarget || '').trim().toLowerCase();
    let basePrompt = typeof profile?.promptText === 'string' && profile.promptText.trim()
        ? profile.promptText
        : getRequiredSummaryPromptText(profile?.preset, stmbSettings);
    if (profile?.useGroupSpecificPrompts && promptTarget === 'group') {
        basePrompt = typeof profile?.groupPromptText === 'string' && profile.groupPromptText.trim()
            ? profile.groupPromptText
            : getRequiredSummaryPromptText(profile?.groupPreset || 'group', stmbSettings);
    } else if (profile?.useGroupSpecificPrompts && (promptTarget === 'character' || promptTarget === 'char')) {
        basePrompt = typeof profile?.characterPromptText === 'string' && profile.characterPromptText.trim()
            ? profile.characterPromptText
            : getRequiredSummaryPromptText(profile?.characterPreset || 'char', stmbSettings);
    }
    const presetPrompt = String(basePrompt || '')
        .replace(/\{\{\s*user\s*\}\}/gi, String(compiledScene?.metadata?.userName || 'User'))
        .replace(/\{\{\s*char\s*\}\}/gi, String(compiledScene?.metadata?.characterName || 'Character'))
        .replace(/\{\{\s*group\s*\}\}/gi, String(compiledScene?.metadata?.groupName || compiledScene?.metadata?.characterName || 'Group'));
    const memoryCount = Number(stmbSettings?.moduleSettings?.defaultMemoryCount) || 0;
    const entries = Object.values(worldInfo?.entries || {});
    const role = promptTarget === 'character' ? 'character' : 'group';
    const filtered = filterStmbMemoryRole(entries, role, hasStmbSharedRoles(entries), compiledScene?.metadata?.characterFilterNames || []);
    const previousMemories = fetchPreviousMemories({ ...worldInfo, entries: Object.fromEntries(filtered.map(entry => [entry.uid, entry])) }, memoryCount);
    const messageLines = Array.isArray(compiledScene?.messages)
        ? compiledScene.messages
            .map(message => {
                const speaker = String(message?.name || 'Unknown').trim() || 'Unknown';
                const content = String(message?.mes || '').trim();
                return content ? `${speaker}: ${content}` : null;
            })
            .filter(Boolean)
        : [];
    const sceneLines = [];
    const contextEntries = normalizeAdditionalContextEntries(additionalContextEntries?.length ? additionalContextEntries : compiledScene?.additionalContextEntries);

    appendAdditionalContextSection(sceneLines, contextEntries);

    if (previousMemories.length > 0) {
        sceneLines.push('=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===');
        sceneLines.push('These are previous memories for context only. Do NOT include them in your new memory:');
        sceneLines.push('');
        previousMemories.forEach((memory, index) => {
            sceneLines.push(`Context ${index + 1} - ${memory.title || 'Memory'}:`);
            sceneLines.push(String(memory.content || ''));
            if (Array.isArray(memory.keywords) && memory.keywords.length > 0) {
                sceneLines.push(`Keywords: ${memory.keywords.join(', ')}`);
            }
            sceneLines.push('');
        });
        sceneLines.push('=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===');
        sceneLines.push('');
    }

    sceneLines.push('=== SCENE TRANSCRIPT ===');
    sceneLines.push(...messageLines);
    sceneLines.push('');
    sceneLines.push('=== END SCENE ===');

    return `${presetPrompt}\n\n${sceneLines.join('\n')}`;
}

/** Assembles the prompt and retains the response format sent to the model for validation. */
export function buildSidePromptText(templatePrompt, priorContent, compiledScene, responseFormat, previousMemories = [], runtimeMacros = {}, additionalContextEntries = []) {
    const parts = [];
    parts.push(applySidePromptMacros(templatePrompt, runtimeMacros));
    if (priorContent && String(priorContent).trim()) {
        parts.push('\n=== PRIOR ENTRY ===\n');
        parts.push(String(priorContent));
    }
    const contextLines = [];
    appendAdditionalContextSection(contextLines, additionalContextEntries?.length ? additionalContextEntries : compiledScene?.additionalContextEntries);
    if (contextLines.length > 0) {
        parts.push('\n');
        parts.push(contextLines.join('\n'));
    }
    if (previousMemories.length > 0) {
        parts.push('\n=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===\n');
        parts.push('These are previous memories for context only. Do NOT include them in your new output.\n\n');
        previousMemories.forEach((memory, index) => {
            parts.push(`Context ${index + 1} - ${memory.title || 'Memory'}:\n`);
            parts.push(`${memory.content || ''}\n`);
            if (Array.isArray(memory.keywords) && memory.keywords.length > 0) {
                parts.push(`Keywords: ${memory.keywords.join(', ')}\n`);
            }
            parts.push('\n');
        });
        parts.push('=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===\n');
    }
    parts.push('\n=== SCENE TEXT ===\n');
    parts.push(compiledSceneToText(compiledScene));
    const formatSeparator = '\n=== RESPONSE FORMAT ===\n';
    let resolvedFormat = '';
    if (responseFormat && String(responseFormat).trim()) {
        parts.push(formatSeparator);
        resolvedFormat = applySidePromptMacros(responseFormat, runtimeMacros).trim();
        parts.push(resolvedFormat);
    }
    const prompt = parts.join('');
    const finalPrompt = applyConfiguredStmbRegex(prompt, 'selectedRegexOutgoing', 'STMB sideprompt outgoing regex');
    if (resolvedFormat && finalPrompt !== prompt) {
        const formatIndex = finalPrompt.lastIndexOf(formatSeparator);
        // If a regex removes the separator or makes it ambiguous, the format cannot be isolated reliably.
        const hasFormatSection = formatIndex !== -1 && formatIndex === finalPrompt.indexOf(formatSeparator)
            && prompt.indexOf(formatSeparator) === prompt.lastIndexOf(formatSeparator);
        resolvedFormat = hasFormatSection ? finalPrompt.slice(formatIndex + formatSeparator.length) : '';
    }
    return { finalPrompt, resolvedFormat };
}

/** Matches literal header parts with at least one character per placeholder. */
function matchesPlaceholderHeader(value, parts) {
    const suffix = parts.at(-1);
    if (!value.startsWith(parts[0]) || !value.endsWith(suffix)) return false;

    let offset = parts[0].length;
    for (const part of parts.slice(1, -1)) {
        const index = value.indexOf(part, offset + 1);
        if (index === -1) return false;
        offset = index + part.length;
    }
    return offset < value.length - suffix.length;
}

/** Checks tracker header and footer order when the format specifies both. */
export function hasCompleteSidePromptFormat(text, responseFormat) {
    if (!text.trim()) return true;

    const marker = /^===(?:(.+)===)?$/u;
    const formatLines = responseFormat.trim().split(/\r?\n/u).map(line => line.trim());
    const footer = formatLines.at(-1).match(marker);
    const header = formatLines.slice(0, -1).map(line => line.match(marker)).find(match => match?.[1]);
    if (!header || !footer) return true;

    const placeholder = /\[[^[\]\n]+\]|\{\{[^{}\n]+\}\}|<\w[^<>\n]*>/u;
    if (placeholder.test(footer[1] ?? '')) return true;

    const normalize = match => (match[1] ?? '').replace(/\s+/gu, ' ').trim().toLowerCase();
    const responseMarkers = text.split(/\r?\n/u).map(line => line.trim().match(marker)).filter(Boolean).map(normalize);
    const footerMarker = normalize(footer);
    const footerIndex = responseMarkers.lastIndexOf(footerMarker);
    const headerMarker = normalize(header);
    const headerParts = headerMarker.split(placeholder);
    if (headerParts.length > 1) {
        const headerIndex = responseMarkers.findLastIndex(value => value !== footerMarker && matchesPlaceholderHeader(value, headerParts));
        return headerIndex !== -1 && footerIndex > headerIndex;
    }

    if (headerMarker === footerMarker) {
        const markerCount = responseMarkers.filter(value => value === headerMarker).length;
        return markerCount > 0 && markerCount % 2 === 0;
    }
    const headerIndex = responseMarkers.lastIndexOf(headerMarker);
    return headerIndex !== -1 && footerIndex > headerIndex;
}
