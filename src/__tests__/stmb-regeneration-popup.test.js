import { afterEach, expect, it, jest } from '@jest/globals';

const Popup = jest.fn();
jest.unstable_mockModule('../../public/scripts/popup.js', () => ({
    Popup, POPUP_RESULT: { AFFIRMATIVE: 1 }, POPUP_TYPE: { TEXT: 1 },
}));
jest.unstable_mockModule('../../public/lib.js', () => ({ DOMPurify: { sanitize: html => html } }));
jest.unstable_mockModule('../../public/scripts/i18n.js', () => ({ t: jest.fn(), translate: text => text }));
jest.unstable_mockModule('../../public/scripts/power-user.js', () => ({ playMessageSound: jest.fn() }));
jest.unstable_mockModule('../../public/scripts/utils.js', () => ({
    escapeHtml: text => text, getSortableDelay: jest.fn(), withGoBackButton: jest.fn(),
}));

const { showRegenerationReviewPopup } = await import('../../public/scripts/stmb-popups.js');

afterEach(() => jest.useRealTimers());

it.each([
    ['autosave', 500, 1, 'replace'],
    ['immediate cancel', 0, 0, 'cancel'],
])('preserves the original title and keywords on content-only %s', async (_, delay, decision, action) => {
    jest.useFakeTimers();
    const saveDraft = jest.fn();
    const dlg = new EventTarget();
    dlg.querySelector = selector => selector === '#stmb-regeneration-content' ? { value: 'Edited' } : null;
    Popup.mockImplementationOnce(() => ({
        dlg,
        async show() {
            dlg.dispatchEvent(new Event('input'));
            await jest.advanceTimersByTimeAsync(delay);
            expect(saveDraft).toHaveBeenCalledTimes(delay ? 1 : 0);
            return decision;
        },
    }));

    const result = await showRegenerationReviewPopup({
        originalEntry: { comment: 'Original', key: ['a,b', 'c'] },
        generatedContent: 'Generated', contentOnly: true, saveDraft,
    });

    const draft = { title: 'Original', keywords: ['a,b', 'c'], content: 'Edited' };
    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(saveDraft).toHaveBeenCalledWith(draft);
    expect(result).toEqual(action === 'replace' ? { action, ...draft } : { action });
});
