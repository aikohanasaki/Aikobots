import { beforeAll, describe, expect, it, jest } from '@jest/globals';

jest.unstable_mockModule('../public/lib.js', () => {
    function moment() {
        return {
            diff: () => 0,
            format: () => '',
            utc: function () { return this; },
            utcOffset: function () { return this; },
        };
    }

    moment.duration = () => ({
        humanize: () => '',
    });

    return {
        Handlebars: {
            registerHelper: jest.fn(),
        },
        moment,
        seedrandom: () => () => 0,
        droll: {
            validate: formula => formula === '1d1',
            roll: () => ({ total: 1 }),
        },
    };
});

jest.unstable_mockModule('../public/script.js', () => ({
    chat: [],
    chat_metadata: {},
    main_api: '',
    getMaxContextSize: () => 0,
    getCurrentChatId: () => 'test-chat',
    substituteParams: value => value,
    eventSource: {
        on: jest.fn(),
    },
    event_types: {},
    extension_prompts: {},
}));

jest.unstable_mockModule('../public/scripts/utils.js', () => ({
    timestampToMoment: () => ({ diff: () => 0 }),
    isDigitsOnly: value => /^\d+$/.test(value),
    getStringHash: value => String(value).length,
    escapeRegex: value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    uuidv4: () => 'test-nonce',
}));

jest.unstable_mockModule('../public/scripts/variables.js', () => ({
    getVariableMacros: () => [],
}));

jest.unstable_mockModule('../public/scripts/RossAscends-mods.js', () => ({
    isMobile: () => false,
}));

jest.unstable_mockModule('../public/scripts/constants.js', () => ({
    inject_ids: {
        CUSTOM_WI_OUTLET: key => `custom-wi-outlet-${key}`,
    },
}));

let evaluateMacros;
let evaluatePromptMacros;
let resolveHistoryMacroValues;
let chat;

beforeAll(async () => {
    ({ evaluateMacros } = await import('../public/scripts/macros.js'));
    ({ evaluatePromptMacros, resolveHistoryMacroValues } = await import('../src/prompting/macro-evaluator.js'));
    ({ chat } = await import('../public/script.js'));
});

describe('evaluateMacros', () => {
    it('stops at unloaded history and resolves server macros from the complete snapshot', () => {
        chat.length = 3;
        chat[2] = { is_user: true, mes: 'latest' };
        try {
            expect(evaluateMacros('{{lastCharMessage}}/{{idle_duration}}', {})).toBe('/just now');
            const messages = [{ mes: 'older character' }, { is_system: true, mes: 'system' }, chat[2]];
            const values = resolveHistoryMacroValues(messages, { now: '2026-01-01T00:00:00Z' }, Number);
            expect(values).toMatchObject({ lastCharMessage: 'older character', lastUserMessage: 'latest', lastMessageId: '2' });
        } finally {
            chat.length = 0;
        }
    });
    it('preserves history filters and idle duration when resolving on the server', () => {
        const now = Date.parse('2026-01-01T00:05:00Z');
        const messages = [
            { is_user: true, mes: 'user', send_date: now - 300000 },
            { mes: 'finished character' },
            { is_system: true, mes: 'system' },
            { mes: '', swipes: ['old swipe'], swipe_id: 1 },
        ];
        expect(resolveHistoryMacroValues(messages, { now, locale: 'en' }, Number)).toMatchObject({
            lastCharMessage: 'finished character', lastUserMessage: 'user', lastMessageId: '2',
            lastSwipeId: 1, currentSwipeId: 2, idle_duration: '5 minutes',
        });
    });

    it('does not log macro input or the exception payload', () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            evaluateMacros('synthetic-private {{user}}', { user: () => { throw new Error('synthetic-secret'); } });
            expect(warn.mock.calls).toEqual([['Macro content could not be replaced.']]);
        } finally {
            warn.mockRestore();
        }
    });

    it('supports the base ST double-colon roll syntax', () => {
        expect(evaluateMacros('{{roll::1d1}}', {})).toBe('1');
        expect(evaluatePromptMacros('{{roll::1d1}}')).toBe('1');
    });

    it('strips deprecated banned macros independently', () => {
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

        expect(evaluateMacros('keep {{banned "one"}} middle {{banned "two"}} tail', {}))
            .toBe('keep  middle  tail');
        expect(warnSpy).toHaveBeenCalledTimes(1);

        warnSpy.mockRestore();
    });
});
