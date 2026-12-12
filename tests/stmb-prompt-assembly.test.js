import { beforeAll, describe, expect, it, jest } from '@jest/globals';

jest.unstable_mockModule('../public/scripts/stmb-core.js', () => ({
    compiledSceneToText: scene => (scene?.messages || []).map(message => `${message.name}: ${message.mes}`).join('\n'),
    identifyManagedMemoryEntries: entries => Object.values(entries || {}).map(entry => ({
        comment: entry.comment,
        content: entry.content,
        key: entry.key || [],
    })),
}));

jest.unstable_mockModule('../public/scripts/extensions.js', () => ({
    extension_settings: { STMemoryBooks: { moduleSettings: {} } },
}));

jest.unstable_mockModule('../public/scripts/extensions/regex/engine.js', () => ({
    getRegexScripts: () => [
        { replace: text => text.replaceAll('Tracker', 'Report') },
        { replace: text => text.replace('\n=== END RESPONSE FORMAT ===', '') },
    ],
    runRegexScript: (script, text) => script.replace(text),
}));

jest.unstable_mockModule('../public/scripts/stmb-sideprompt-macros.js', () => ({
    applySidePromptMacros: text => String(text || ''),
}));

jest.unstable_mockModule('../public/scripts/stmb-summary-prompt-manager.js', () => ({
    getRequiredSummaryPromptText: () => 'Create a memory for {{char}} and {{user}}.',
}));

let buildMemoryPromptText;
let buildSidePromptText;
let hasCompleteSidePromptFormat;

beforeAll(async () => {
    ({ buildMemoryPromptText, buildSidePromptText, hasCompleteSidePromptFormat } = await import('../public/scripts/stmb-prompt-assembly.js'));
});

describe('STMB prompt additional context assembly', () => {
    const compiledScene = {
        metadata: { userName: 'User', characterName: 'Character' },
        messages: [{ name: 'User', mes: 'Hello' }],
    };
    const contextEntries = [{
        title: 'Town Notes',
        content: 'The town is called Brightfall.',
        lorebookName: 'Lore',
        uid: '7',
    }];

    it('leaves memory prompts unchanged when no additional context is selected', () => {
        const prompt = buildMemoryPromptText(compiledScene, { promptText: 'Prompt' }, { entries: {} }, {
            moduleSettings: { defaultMemoryCount: 0 },
        });

        expect(prompt).not.toContain('=== ADDITIONAL CONTEXT FOR REFERENCE ===');
        expect(prompt).toContain('=== SCENE TRANSCRIPT ===');
    });

    it('preserves the complete default memory prompt', () => {
        const prompt = buildMemoryPromptText(compiledScene, { promptText: 'Prompt' }, {
            entries: {
                1: { comment: 'Previous', content: 'Old memory', key: ['old'] },
            },
        }, {
            moduleSettings: { defaultMemoryCount: 1 },
        }, contextEntries);

        expect(prompt).toBe([
            'Prompt', '',
            '=== ADDITIONAL CONTEXT FOR REFERENCE ===',
            'These lorebook entries are reference material only. Do NOT rewrite or summarize them unless directly relevant to the requested output.', '',
            'Reference 1 - Town Notes (Lore #7):', 'The town is called Brightfall.', '', '=== END ADDITIONAL CONTEXT ===', '',
            '=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===',
            'These are previous memories for context only. Do NOT include them in your new memory:', '',
            'Context 1 - Previous:', 'Old memory', 'Keywords: old', '',
            '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===', '',
            '=== SCENE TRANSCRIPT ===', 'User: Hello', '', '=== END SCENE ===',
        ].join('\n'));
    });

    it('moves the transcript ahead of previous memories and skips empty context', () => {
        const prompt = buildMemoryPromptText(compiledScene, { promptText: 'Prompt' }, {
            entries: { 1: { comment: 'Previous', content: 'Old memory' } },
        }, {
            moduleSettings: { defaultMemoryCount: 1, promptBlockOrders: { summary: ['unknown', 'sceneTranscript', 'sceneTranscript', 'previousMemories'] } },
        });
        expect(prompt.startsWith('=== SCENE TRANSCRIPT ===')).toBe(true);
        expect(prompt.match(/=== SCENE TRANSCRIPT ===/g)).toHaveLength(1);
        expect(prompt).toContain('=== END SCENE ===\n\n=== PREVIOUS SCENE CONTEXT');
        expect(prompt).toContain('PROCESS ONLY THE SCENE TRANSCRIPT');
        expect(prompt).not.toContain('ADDITIONAL CONTEXT');
    });

    it('preserves the complete default side prompt', () => {
        const { finalPrompt, resolvedFormat } = buildSidePromptText('Update tracker', 'Prior', compiledScene, 'Format', [
            { title: 'Previous', content: 'Old memory', keywords: ['old'] },
        ], {}, contextEntries);
        expect(resolvedFormat).toBe('Format');
        expect(finalPrompt).toBe([
            'Update tracker', '=== PRIOR ENTRY ===', 'Prior',
            '=== ADDITIONAL CONTEXT FOR REFERENCE ===',
            'These lorebook entries are reference material only. Do NOT rewrite or summarize them unless directly relevant to the requested output.', '',
            'Reference 1 - Town Notes (Lore #7):', 'The town is called Brightfall.', '', '=== END ADDITIONAL CONTEXT ===', '',
            '=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===',
            'These are previous memories for context only. Do NOT include them in your new output.', '',
            'Context 1 - Previous:', 'Old memory', 'Keywords: old', '',
            '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===', '',
            '=== SCENE TEXT ===', 'User: Hello',
            '=== RESPONSE FORMAT ===', 'Format',
        ].join('\n'));
    });

});

describe('STMB side prompt response format', () => {
    const format = 'Use this format:\n=== Tracker ===\n(Tracker details)\n=== End Tracker ===';

    it.each([
        ['=== Tracker ===\r\nNew details\r\n===END TRACKER===', true],
        ['=== Tracker ===\nNew details', false],
        ['New details\n=== End Tracker ===', false],
        ['=== End Tracker ===\nNew details\n=== Tracker ===', false],
        ['=== Tracker ===\nPrior details\n=== End Tracker ===\n=== Tracker ===\nPartial update', false],
    ])('checks both tracker markers in order in %j', (response, complete) => {
        expect(hasCompleteSidePromptFormat(response, format)).toBe(complete);
    });

    it('supports a plain closing marker and allows formats without paired markers', () => {
        expect(hasCompleteSidePromptFormat('=== Tracker ===\nNew details\n===', '=== Tracker ===\n(details)\n===')).toBe(true);
        expect(hasCompleteSidePromptFormat('New details', '=== Tracker ===\n(details)')).toBe(true);
    });

    it.each(['[day]', '{{day}}', '<day>'])('requires a footer after the final tracker header with %s', placeholder => {
        const exampleFormat = `=== Tracker for ${placeholder} ===\n(details)\n=== End ===`;
        const complete = '=== Tracker for Monday ===\nComplete\n=== End ===';
        const partial = '===TRACKER FOR  Tuesday===\nPartial';
        expect(hasCompleteSidePromptFormat(complete, exampleFormat)).toBe(true);
        expect(hasCompleteSidePromptFormat(partial, exampleFormat)).toBe(false);
        expect(hasCompleteSidePromptFormat(`${complete}\n${partial}`, exampleFormat)).toBe(false);
        expect(hasCompleteSidePromptFormat(`${complete}\n${partial}\n=== End ===`, exampleFormat)).toBe(true);
        expect(hasCompleteSidePromptFormat('=== Other Tracker ===\nDetails\n=== End ===', exampleFormat)).toBe(false);
    });

    it('matches the full header around multiple placeholders', () => {
        const exampleFormat = '=== [day] + <shift> (Tracker) ===\n(details)\n=== End ===';
        const complete = '=== Monday + Swing Shift (Tracker) ===\nComplete\n=== End ===';
        expect(hasCompleteSidePromptFormat(`${complete}\n=== Tuesday + Morning Shift (Tracker) ===`, exampleFormat)).toBe(false);
        expect(hasCompleteSidePromptFormat(`${complete}\n=== Tuesday + Morning Shift (Notes) ===`, exampleFormat)).toBe(true);
    });

    it('reserves the literal footer when the header consists of a placeholder', () => {
        const exampleFormat = '=== [day] ===\n(details)\n=== End ===';
        expect(hasCompleteSidePromptFormat('=== Monday ===\nComplete\n=== End ===', exampleFormat)).toBe(true);
        expect(hasCompleteSidePromptFormat('=== End ===', exampleFormat)).toBe(false);
    });

    it('pairs identical opening and closing markers', () => {
        const exampleFormat = '=== Tracker ===\n(details)\n=== Tracker ===';
        expect(hasCompleteSidePromptFormat(exampleFormat, exampleFormat)).toBe(true);
        expect(hasCompleteSidePromptFormat(`${exampleFormat}\n=== Tracker ===\nPartial update`, exampleFormat)).toBe(false);
    });

    it.each([undefined, ['responseFormat', 'sceneText', 'instructions']])('validates the response format after outgoing regex with order %j', async blockOrder => {
        const { extension_settings } = await import('../public/scripts/extensions.js');
        const settings = extension_settings.STMemoryBooks.moduleSettings;
        settings.useRegex = true;
        settings.selectedRegexOutgoing = ['idx:0'];
        try {
            const scene = { messages: [{ name: 'User', mes: 'Hello' }] };
            const { finalPrompt, resolvedFormat } = buildSidePromptText('Update the tracker', '', scene, format, [], {}, [], blockOrder);
            expect(finalPrompt).toContain('=== End Report ===');
            if (blockOrder) {
                expect(finalPrompt).toContain('=== End Report ===\n=== END RESPONSE FORMAT ===\n=== SCENE TEXT ===');
                expect(finalPrompt).toMatch(/User: Hello\n=== INSTRUCTIONS ===\nUpdate the tracker$/u);
            }
            expect(resolvedFormat).toBe(format.replaceAll('Tracker', 'Report'));
            expect(hasCompleteSidePromptFormat('=== Report ===\nNew details\n=== End Report ===', resolvedFormat)).toBe(true);
            expect(hasCompleteSidePromptFormat('=== Report ===\nPartial update', resolvedFormat)).toBe(false);
        } finally {
            delete settings.useRegex;
            delete settings.selectedRegexOutgoing;
        }
    });

    it('skips format validation when outgoing regex removes the closing boundary', async () => {
        const { extension_settings } = await import('../public/scripts/extensions.js');
        const settings = extension_settings.STMemoryBooks.moduleSettings;
        settings.useRegex = true;
        settings.selectedRegexOutgoing = ['idx:1'];
        try {
            const { finalPrompt, resolvedFormat } = buildSidePromptText('Instructions', '', {}, format, [], {}, [], ['responseFormat']);
            expect(finalPrompt).toContain('=== End Tracker ===\n=== INSTRUCTIONS ===\nInstructions');
            expect(resolvedFormat).toBe('');
        } finally {
            delete settings.useRegex;
            delete settings.selectedRegexOutgoing;
        }
    });
});
