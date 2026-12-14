import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { applyStmbGroupPolicy, captureStmbGroupPolicy } from '../../public/scripts/stmb-group-policy.js';

jest.unstable_mockModule('../../public/scripts/stmb-core.js', () => ({
    compiledSceneToText: scene => (scene?.messages || []).map(message => `${message.name}: ${message.mes}`).join('\n'),
    identifyManagedMemoryEntries: () => [],
}));

jest.unstable_mockModule('../../public/scripts/extensions.js', () => ({
    extension_settings: { STMemoryBooks: { moduleSettings: {} } },
}));

jest.unstable_mockModule('../../public/scripts/extensions/regex/engine.js', () => ({
    getRegexScripts: () => [],
    runRegexScript: (_script, text) => text,
}));

jest.unstable_mockModule('../../public/scripts/stmb-sideprompt-macros.js', () => ({
    applySidePromptMacros: text => String(text || ''),
}));

jest.unstable_mockModule('../../public/scripts/stmb-summary-prompt-manager.js', () => ({
    getRequiredSummaryPromptText: () => 'Fallback prompt.',
}));

let buildMemoryPromptText;

beforeAll(async () => {
    ({ buildMemoryPromptText } = await import('../../public/scripts/stmb-prompt-assembly.js'));
});

describe('STMB group prompt assembly', () => {
    it.each([
        [false, 'character', 'Streamline'],
        [false, 'group', 'Streamline'],
        [true, 'character', 'Character summary'],
        [true, 'group', 'Group summary'],
    ])('uses the selected method unless in a group (isGroupChat=%s, target=%s)', (isGroupChat, target, expected) => {
        const scene = { metadata: { stmbPromptTarget: target }, messages: [] };
        const profile = applyStmbGroupPolicy({
            useGroupSpecificPrompts: true,
            promptText: 'Streamline',
            characterPromptText: 'Character summary',
            groupPromptText: 'Group summary',
        }, scene, captureStmbGroupPolicy({}, { isGroupChat }));

        expect(buildMemoryPromptText(scene, profile, { entries: {} })).toContain(expected);
        expect(scene.metadata.stmbPromptTarget).toBe(target);
    });

    it('selects snapshotted group prompts and substitutes the group macro', () => {
        const prompt = buildMemoryPromptText({
            metadata: {
                userName: 'User',
                characterName: 'Character',
                groupName: 'The Party',
                stmbPromptTarget: 'group',
            },
            messages: [{ name: 'User', mes: 'Hello' }],
        }, {
            useGroupSpecificPrompts: true,
            groupPromptText: 'Remember {{group}} with {{char}} and {{user}}.',
        }, { entries: {} });

        expect(prompt).toContain('Remember The Party with Character and User.');
    });
});
