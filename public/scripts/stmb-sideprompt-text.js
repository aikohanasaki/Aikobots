import { compiledSceneToText } from './stmb-core.js';
import { appendAdditionalContextSection, PREVIOUS_CONTEXT_END, PREVIOUS_CONTEXT_END_BELOW } from './stmb-memory-prompt.js';
import { resolvePromptBlockOrder } from './stmb-prompt-order.js';

const FORMAT_START = '\n=== RESPONSE FORMAT ===\n';
const FORMAT_END = '\n=== END RESPONSE FORMAT ===';

/** Assembles the prompt and retains the response format sent to the model for validation. */
export function renderSidePromptText(instructions, priorContent, compiledScene, responseFormat, previousMemories = [], additionalContextEntries = [], blockOrder, transform = text => text) {
    const order = resolvePromptBlockOrder('sidePrompt', blockOrder);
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
    let resolvedFormat = hasResponseFormat ? responseFormat.trim() : '';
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
    const finalPrompt = transform(prompt);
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
