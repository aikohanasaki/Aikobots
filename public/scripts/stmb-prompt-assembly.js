import { filterStmbMemoryRole, hasStmbSharedRoles } from './stmb-group-policy.js';
import {
    compiledSceneToText,
    identifyManagedMemoryEntries,
} from './stmb-core.js';
import { extension_settings } from './extensions.js';
import { getRegexScripts, runRegexScript } from './extensions/regex/engine.js';
import { applySidePromptMacros } from './stmb-sideprompt-macros.js';
import { resolvePromptBlockOrder } from './stmb-prompt-order.js';
import { getRequiredSummaryPromptText } from './stmb-summary-prompt-manager.js';

const PREVIOUS_CONTEXT_END_BELOW = '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===';
const PREVIOUS_CONTEXT_END = '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE TRANSCRIPT ===';
const FORMAT_START = '\n=== RESPONSE FORMAT ===\n';
const FORMAT_END = '\n=== END RESPONSE FORMAT ===';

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

/** Assembles the memory prompt with the configured order of context and transcript blocks. */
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
    const order = resolvePromptBlockOrder('summary', stmbSettings?.moduleSettings?.promptBlockOrders?.summary);
    const contextLines = [];
    const memoryLines = [];
    appendAdditionalContextSection(contextLines, additionalContextEntries?.length ? additionalContextEntries : compiledScene?.additionalContextEntries);

    if (previousMemories.length > 0) {
        memoryLines.push('=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===');
        memoryLines.push('These are previous memories for context only. Do NOT include them in your new memory:');
        memoryLines.push('');
        previousMemories.forEach((memory, index) => {
            memoryLines.push(`Context ${index + 1} - ${memory.title || 'Memory'}:`);
            memoryLines.push(String(memory.content || ''));
            if (Array.isArray(memory.keywords) && memory.keywords.length > 0) {
                memoryLines.push(`Keywords: ${memory.keywords.join(', ')}`);
            }
            memoryLines.push('');
        });
        const sceneFollows = order.indexOf('sceneTranscript') > order.indexOf('previousMemories');
        memoryLines.push(sceneFollows ? PREVIOUS_CONTEXT_END_BELOW : PREVIOUS_CONTEXT_END, '');
    }

    const transcript = ['=== SCENE TRANSCRIPT ===', ...messageLines, '', '=== END SCENE ==='];
    const blocks = {
        instructions: [presetPrompt, ''],
        additionalContext: contextLines,
        previousMemories: memoryLines,
        sceneTranscript: transcript,
    };
    const activeOrder = order.filter(block => blocks[block].length > 0);
    if (activeOrder.at(-1) !== 'sceneTranscript') transcript.push('');
    return activeOrder.flatMap(block => blocks[block]).join('\n');
}

/** Assembles the prompt and retains the response format sent to the model for validation. */
export function buildSidePromptText(templatePrompt, priorContent, compiledScene, responseFormat, previousMemories = [], runtimeMacros = {}, additionalContextEntries = [], blockOrder) {
    const order = resolvePromptBlockOrder('sidePrompt', blockOrder);
    const instructions = applySidePromptMacros(templatePrompt, runtimeMacros);
    let priorEntry = '';
    if (priorContent && String(priorContent).trim()) {
        priorEntry = `\n=== PRIOR ENTRY ===\n${priorContent}`;
    }
    const contextLines = [];
    appendAdditionalContextSection(contextLines, additionalContextEntries?.length ? additionalContextEntries : compiledScene?.additionalContextEntries);
    const memoryParts = [];
    if (previousMemories.length > 0) {
        memoryParts.push('\n=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===\n');
        memoryParts.push('These are previous memories for context only. Do NOT include them in your new output.\n\n');
        previousMemories.forEach((memory, index) => {
            memoryParts.push(`Context ${index + 1} - ${memory.title || 'Memory'}:\n`);
            memoryParts.push(`${memory.content || ''}\n`);
            if (Array.isArray(memory.keywords) && memory.keywords.length > 0) {
                memoryParts.push(`Keywords: ${memory.keywords.join(', ')}\n`);
            }
            memoryParts.push('\n');
        });
        const sceneFollows = order.indexOf('sceneText') > order.indexOf('previousMemories');
        memoryParts.push(sceneFollows ? PREVIOUS_CONTEXT_END_BELOW : PREVIOUS_CONTEXT_END, '\n');
    }
    const hasResponseFormat = Boolean(responseFormat && String(responseFormat).trim());
    let resolvedFormat = hasResponseFormat ? applySidePromptMacros(responseFormat, runtimeMacros).trim() : '';
    const blocks = {
        instructions,
        priorEntry,
        additionalContext: contextLines.length ? `\n${contextLines.join('\n')}` : '',
        previousMemories: memoryParts.join(''),
        sceneText: `\n=== SCENE TEXT ===\n${compiledSceneToText(compiledScene)}`,
        responseFormat: hasResponseFormat ? FORMAT_START + resolvedFormat : '',
    };
    const activeOrder = order.filter(block => blocks[block]);
    if (activeOrder.indexOf('instructions') > 0) blocks.instructions = `\n=== INSTRUCTIONS ===\n${instructions}`;
    const formatIsBounded = hasResponseFormat && activeOrder.at(-1) !== 'responseFormat';
    if (formatIsBounded) blocks.responseFormat += FORMAT_END;
    const prompt = activeOrder.map(block => blocks[block]).join('');
    const finalPrompt = applyConfiguredStmbRegex(prompt, 'selectedRegexOutgoing', 'STMB sideprompt outgoing regex');
    if (resolvedFormat && finalPrompt !== prompt) {
        resolvedFormat = readSidePromptFormat(prompt, formatIsBounded) === null
            ? ''
            : readSidePromptFormat(finalPrompt, formatIsBounded) ?? '';
    }
    return { finalPrompt, resolvedFormat };
}

/** Reads the response format only when its framing is intact and unambiguous. */
function readSidePromptFormat(prompt, bounded) {
    const start = prompt.indexOf(FORMAT_START);
    if (start === -1 || start !== prompt.lastIndexOf(FORMAT_START)) return null;
    const contentStart = start + FORMAT_START.length;
    if (!bounded) return prompt.slice(contentStart);

    const end = prompt.indexOf(FORMAT_END);
    if (end < contentStart || end !== prompt.lastIndexOf(FORMAT_END) || prompt[end + FORMAT_END.length] !== '\n') return null;
    return prompt.slice(contentStart, end);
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
