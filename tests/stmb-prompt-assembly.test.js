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
    getRegexScripts: () => [{ replace: text => text.replaceAll('Tracker', 'Report') }],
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

    it('injects memory additional context before previous memories and scene transcript', () => {
        const prompt = buildMemoryPromptText(compiledScene, { promptText: 'Prompt' }, {
            entries: {
                1: { comment: 'Previous', content: 'Old memory', key: ['old'] },
            },
        }, {
            moduleSettings: { defaultMemoryCount: 1 },
        }, contextEntries);

        expect(prompt.indexOf('=== ADDITIONAL CONTEXT FOR REFERENCE ===')).toBeGreaterThan(-1);
        expect(prompt.indexOf('=== ADDITIONAL CONTEXT FOR REFERENCE ===')).toBeLessThan(prompt.indexOf('=== PREVIOUS SCENE CONTEXT'));
        expect(prompt.indexOf('=== PREVIOUS SCENE CONTEXT')).toBeLessThan(prompt.indexOf('=== SCENE TRANSCRIPT ==='));
    });

    it('injects side prompt additional context before scene text', () => {
        const { finalPrompt: prompt } = buildSidePromptText('Update tracker', '', compiledScene, '', [], {}, contextEntries);

        expect(prompt.indexOf('=== ADDITIONAL CONTEXT FOR REFERENCE ===')).toBeGreaterThan(-1);
        expect(prompt.indexOf('=== ADDITIONAL CONTEXT FOR REFERENCE ===')).toBeLessThan(prompt.indexOf('=== SCENE TEXT ==='));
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

    it('validates the response format after the configured outgoing regex', async () => {
        const { extension_settings } = await import('../public/scripts/extensions.js');
        const settings = extension_settings.STMemoryBooks.moduleSettings;
        settings.useRegex = true;
        settings.selectedRegexOutgoing = ['idx:0'];
        try {
            const { finalPrompt, resolvedFormat } = buildSidePromptText('Update the tracker', '', {}, format);
            expect(finalPrompt).toContain('=== End Report ===');
            expect(hasCompleteSidePromptFormat('=== Report ===\nNew details\n=== End Report ===', resolvedFormat)).toBe(true);
            expect(hasCompleteSidePromptFormat('=== Report ===\nPartial update', resolvedFormat)).toBe(false);
        } finally {
            delete settings.useRegex;
            delete settings.selectedRegexOutgoing;
        }
    });
});
