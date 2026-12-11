const DEFAULT_PROMPT_BLOCK_ORDERS = Object.freeze({
    summary: Object.freeze(['instructions', 'additionalContext', 'previousMemories', 'sceneTranscript']),
    sidePrompt: Object.freeze(['instructions', 'priorEntry', 'additionalContext', 'previousMemories', 'sceneText', 'responseFormat']),
    consolidation: Object.freeze(['instructions', 'acceptedSummaries', 'previousSummary', 'sourceEntries']),
});

/** Resolves a saved order, ignoring unknown or repeated blocks and adding missing ones. */
export function resolvePromptBlockOrder(type, savedOrder) {
    const defaults = DEFAULT_PROMPT_BLOCK_ORDERS[type];
    if (!Array.isArray(savedOrder)) return defaults;
    return [...new Set([...savedOrder.filter(block => defaults.includes(block)), ...defaults])];
}
