import { filterStmbMemoryRole, hasStmbSharedRoles } from './stmb-group-policy.js';
import { identifyManagedMemoryEntries } from './stmb-core.js';
import { resolvePromptBlockOrder } from './stmb-prompt-order.js';

export const PREVIOUS_CONTEXT_END_BELOW = '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===';
export const PREVIOUS_CONTEXT_END = '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE TRANSCRIPT ===';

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

/** Assembles the memory prompt with the configured order of context and transcript blocks. */
export function assembleMemoryPromptText(compiledScene, profile, worldInfo, stmbSettings = {}, additionalContextEntries = [], getRequiredSummaryPromptText = null) {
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
