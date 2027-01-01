import { t, translate } from './i18n.js';
import {
    DOMPurify,
} from '../lib.js';
import { playMessageSound } from './power-user.js';
import { Popup, POPUP_RESULT, POPUP_TYPE } from './popup.js';
import { resolvePromptBlockOrder } from './stmb-prompt-order.js';
import { normalizeSummaryMinChildren, parseSummaryJsonResponse } from './stmb-summary.js';
import { escapeHtml, getSortableDelay, withGoBackButton } from './utils.js';

const STMB_POPUP_RESULTS = Object.freeze({
    ADVANCED: POPUP_RESULT.CUSTOM1,
    SAVE_PROFILE: POPUP_RESULT.CUSTOM2,
    SETTINGS: POPUP_RESULT.CUSTOM3,
    RETRY: POPUP_RESULT.CUSTOM4,
});
const activePreviewPopups = new Set();

/** Edits a draft block order and returns it only on Save. */
export async function showStmbPromptOrderPopup(type, savedOrder) {
    const defaults = resolvePromptBlockOrder(type);
    const labels = {
        instructions: translate('Instructions', 'STMemoryBooks_PromptOrder_Instructions'),
        additionalContext: translate('Additional Context', 'STMemoryBooks_PromptOrder_AdditionalContext'),
        previousMemories: translate('Previous Memories', 'STMemoryBooks_PromptOrder_PreviousMemories'),
        sceneTranscript: translate('Scene Transcript', 'STMemoryBooks_PromptOrder_SceneTranscript'),
        priorEntry: translate('Prior Entry', 'STMemoryBooks_PromptOrder_PriorEntry'),
        sceneText: translate('Scene Text', 'STMemoryBooks_PromptOrder_SceneText'),
        responseFormat: translate('Response Format', 'STMemoryBooks_PromptOrder_ResponseFormat'),
        acceptedSummaries: translate('Accepted Summaries', 'STMemoryBooks_PromptOrder_AcceptedSummaries'),
        previousSummary: translate('Previous Summary', 'STMemoryBooks_PromptOrder_PreviousSummary'),
        sourceEntries: translate('Source Entries', 'STMemoryBooks_PromptOrder_SourceEntries'),
    };
    const moveUp = escapeHtml(translate('Move up'));
    const moveDown = escapeHtml(translate('Move down'));
    const popup = new Popup(`
        <h3>${escapeHtml(translate('Prompt Block Order', 'STMemoryBooks_PromptOrder_Title'))}</h3>
        <p>${escapeHtml(translate('This order applies to every prompt of this type.', 'STMemoryBooks_PromptOrder_Help'))}</p>
        <div role="list" data-stmb-prompt-blocks></div>
        <button type="button" class="menu_button" data-stmb-prompt-order-reset>${escapeHtml(translate('Reset to Default', 'STMemoryBooks_PromptOrder_Reset'))}</button>
    `, POPUP_TYPE.CONFIRM, '', {
        okButton: translate('Save'),
        cancelButton: translate('Cancel'),
        onClose: () => {
            if (sortable.sortable('instance')) sortable.sortable('destroy');
        },
    });
    const list = popup.dlg.querySelector('[data-stmb-prompt-blocks]');
    const sortable = $(list);

    const updateMoveButtons = () => {
        for (const row of list.children) {
            row.querySelector('[data-stmb-move="up"]').disabled = !row.previousElementSibling;
            row.querySelector('[data-stmb-move="down"]').disabled = !row.nextElementSibling;
        }
    };
    const renderRows = order => {
        list.innerHTML = order.map(block => `
            <div class="flex-container alignitemscenter gap10px marginTop5" role="listitem" data-stmb-block="${block}">
                <span class="fa-solid fa-grip-lines drag-handle" aria-hidden="true"></span>
                <span id="stmb-prompt-block-${block}" class="flex1">${escapeHtml(labels[block])}</span>
                <button type="button" class="menu_button" data-stmb-move="up" aria-label="${moveUp}" title="${moveUp}" aria-describedby="stmb-prompt-block-${block}"><span class="fa-solid fa-arrow-up" aria-hidden="true"></span></button>
                <button type="button" class="menu_button" data-stmb-move="down" aria-label="${moveDown}" title="${moveDown}" aria-describedby="stmb-prompt-block-${block}"><span class="fa-solid fa-arrow-down" aria-hidden="true"></span></button>
            </div>
        `).join('');
        updateMoveButtons();
    };
    renderRows(resolvePromptBlockOrder(type, savedOrder));
    popup.dlg.querySelector('[data-stmb-prompt-order-reset]').addEventListener('click', () => renderRows(defaults));
    list.addEventListener('click', event => {
        const button = event.target.closest('[data-stmb-move]');
        if (!button) return;
        const row = button.closest('[data-stmb-block]');
        const up = button.dataset.stmbMove === 'up';
        const neighbor = up ? row.previousElementSibling : row.nextElementSibling;
        if (!neighbor) return;
        if (up) neighbor.before(row);
        else neighbor.after(row);
        updateMoveButtons();
        const focusButton = button.disabled ? row.querySelector(`[data-stmb-move="${up ? 'down' : 'up'}"]`) : button;
        focusButton.focus({ preventScroll: true });
    });

    const shown = popup.show();
    sortable.sortable({ delay: getSortableDelay(), handle: '.drag-handle', update: updateMoveButtons });
    const result = await shown;
    return result === POPUP_RESULT.AFFIRMATIVE ? Array.from(list.children, row => row.dataset.stmbBlock) : null;
}

function safePlayMessageSound() {
    try {
        playMessageSound();
    } catch (error) {
        console.warn('STMB popup sound failed', error);
    }
}

function keywordsToString(keywords) {
    if (Array.isArray(keywords)) {
        return keywords
            .map(keyword => String(keyword || '').trim())
            .filter(Boolean)
            .join(', ');
    }

    return String(keywords || '').trim();
}

function parseKeywords(keywordText) {
    return String(keywordText || '')
        .split(/[,\n]+/)
        .map(keyword => keyword.trim())
        .filter(Boolean);
}

/**
 * Shows the mandatory editable before/after review for a regeneration.
 * @returns {Promise<{action:'cancel'|'replace', title?:string, content?:string, keywords?:string[]}>}
 */
export async function showRegenerationReviewPopup({
    originalEntry,
    generatedTitle,
    generatedContent,
    generatedKeywords,
    formatTitle,
    linkedLorebooks = [],
    contentOnly = false,
    saveDraft,
} = {}) {
    const initialFinalTitle = formatTitle?.(generatedTitle) || String(generatedTitle || '').trim();
    const linkedWarning = linkedLorebooks.length > 0
        ? `<div class="stmb-regeneration-linked-warning"><strong data-i18n="Linked group copies are not modified.">Linked group copies are not modified.</strong> <span data-i18n="Only this entry will be replaced. Linked books:">Only this entry will be replaced. Linked books:</span> ${escapeHtml(linkedLorebooks.join(', '))}</div>`
        : '';
    const editableIdentityFields = contentOnly ? '' : `
                    <label for="stmb-regeneration-title" data-i18n="Semantic title">Semantic title</label>
                    <input id="stmb-regeneration-title" class="text_pole" value="${escapeHtml(String(generatedTitle || ''))}">
                    <label for="stmb-regeneration-final-title" data-i18n="Final formatted title">Final formatted title</label>
                    <input id="stmb-regeneration-final-title" class="text_pole" value="${escapeHtml(initialFinalTitle)}" readonly>`;
    const editableKeywords = contentOnly ? '' : `
                    <label for="stmb-regeneration-keywords" data-i18n="Keywords">Keywords</label>
                    <input id="stmb-regeneration-keywords" class="text_pole" value="${escapeHtml(keywordsToString(generatedKeywords))}">`;
    const reviewHeadingKey = contentOnly ? 'Review regenerated side prompt' : 'Review regenerated memory';
    const reviewHeading = translate(reviewHeadingKey);
    const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-regeneration-review">
            <h3 data-i18n="${reviewHeadingKey}">${reviewHeading}</h3>
            <p data-i18n="Approval is required before anything is overwritten.">Approval is required before anything is overwritten.</p>
            ${linkedWarning}
            <div class="stmb-regeneration-columns">
                <section class="stmb-regeneration-column">
                    <h4 data-i18n="Before">Before</h4>
                    <label data-i18n="Title">Title</label>
                    <input class="text_pole" value="${escapeHtml(String(originalEntry?.comment || ''))}" readonly>
                    <label data-i18n="Content">Content</label>
                    <textarea class="text_pole stmb-regeneration-content" readonly>${escapeHtml(String(originalEntry?.content || ''))}</textarea>
                    <label data-i18n="Keywords">Keywords</label>
                    <input class="text_pole" value="${escapeHtml(keywordsToString(originalEntry?.key))}" readonly>
                </section>
                <section class="stmb-regeneration-column">
                    <h4 data-i18n="After">After</h4>
                    ${editableIdentityFields}
                    <label for="stmb-regeneration-content" data-i18n="Content">Content</label>
                    <textarea id="stmb-regeneration-content" class="text_pole stmb-regeneration-content">${escapeHtml(String(generatedContent || ''))}</textarea>
                    ${editableKeywords}
                </section>
            </div>
        </div>
    `), POPUP_TYPE.TEXT, '', {
        okButton: translate('Replace Entry'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
    });
    const titleInput = popup.dlg?.querySelector('#stmb-regeneration-title');
    const finalTitleInput = popup.dlg?.querySelector('#stmb-regeneration-final-title');
    const originalTitle = String(originalEntry?.comment || '').trim();
    const originalKeywords = () => Array.isArray(originalEntry?.key) ? [...originalEntry.key] : [];
    titleInput?.addEventListener('input', () => {
        if (finalTitleInput) finalTitleInput.value = formatTitle?.(titleInput.value) || titleInput.value;
    });

    activePreviewPopups.add(popup);
    try {
        const flushDraft = trackStmbDraft(popup, () => ({
            title: contentOnly ? originalTitle : titleInput.value,
            content: popup.dlg.querySelector('#stmb-regeneration-content').value,
            keywords: contentOnly
                ? originalKeywords()
                : parseKeywords(popup.dlg.querySelector('#stmb-regeneration-keywords').value),
        }), saveDraft);
        const result = await popup.show();
        await flushDraft();
        if (result !== POPUP_RESULT.AFFIRMATIVE) {
            return { action: 'cancel' };
        }
        const title = contentOnly ? originalTitle : String(finalTitleInput?.value || '').trim();
        const content = String(popup.dlg?.querySelector('#stmb-regeneration-content')?.value || '').trim();
        if (!title || !content) {
            toastr.error(translate('Title and content are required.'), 'STMB');
            return { action: 'cancel' };
        }
        return {
            action: 'replace',
            title,
            content,
            keywords: contentOnly
                ? originalKeywords()
                : parseKeywords(popup.dlg?.querySelector('#stmb-regeneration-keywords')?.value),
        };
    } finally {
        activePreviewPopups.delete(popup);
    }
}

function truncatePreviewText(text, maxLength = 180) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    if (value.length <= maxLength) {
        return value;
    }
    return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

function renderConsolidationPreviewSourceList(sources = []) {
    if (!sources.length) {
        return '<div class="opacity70p" data-i18n="No assigned source memories found.">No assigned source memories found.</div>';
    }

    return sources.map(source => `
        <div class="marginBot10">
            <strong>${escapeHtml(source.title)}</strong>
            <div class="opacity70p fontsize90p">${escapeHtml(source.excerpt)}</div>
        </div>
    `).join('');
}

export async function showConsolidationPreviewPopup({
    summaryCandidates,
    selectedEntries,
    targetLabel = 'Summary',
    sourceLabel = 'Memory',
    ambiguousAssignments = false,
    lockedCount = 0,
    pendingCount = 0,
    saveDraft,
} = {}) {
    const candidates = Array.isArray(summaryCandidates) ? summaryCandidates : [];
    const sources = Array.isArray(selectedEntries) ? selectedEntries : [];
    if (candidates.length === 0) {
        return { action: 'cancel' };
    }

    const sourceMap = new Map(
        sources
            .filter(entry => entry && entry.uid !== undefined && entry.uid !== null)
            .map(entry => [String(entry.uid), entry]),
    );
    const allowIndividualActions = !ambiguousAssignments;
    const cardsHtml = candidates.map((candidate, index) => {
        const memberIds = Array.isArray(candidate?.memberIds)
            ? candidate.memberIds.map(id => String(id))
            : [];
        const sourceItems = memberIds.map(id => {
            const entry = sourceMap.get(String(id));
            return {
                title: String(entry?.comment || entry?.title || `${sourceLabel} ${id}`).trim(),
                excerpt: truncatePreviewText(entry?.content || ''),
            };
        });
        return `
            <div class="world_entry_form_control stmb-consolidation-preview-card" data-summary-index="${index}">
                <h4>${escapeHtml(translate(targetLabel))} ${index + 1}</h4>
                ${allowIndividualActions ? `
                    <div class="flex flexFlowRow gap10px marginBot10">
                        <label class="checkbox_label">
                            <input type="radio" name="stmb-consolidation-action-${index}" value="accept" checked>
                            <span data-i18n="Accept this summary">Accept this summary</span>
                        </label>
                        <label class="checkbox_label">
                            <input type="radio" name="stmb-consolidation-action-${index}" value="reject">
                            <span data-i18n="Reject this summary and leave its memories unsaved">Reject this summary and leave its memories unsaved</span>
                        </label>
                    </div>
                ` : ''}
                <label>
                    <h4 data-i18n="Summary Title:">Summary Title:</h4>
                    <input type="text" class="text_pole stmb-consolidation-preview-title" value="${escapeHtml(String(candidate?.title || '').trim())}" placeholder="Summary title" data-i18n="[placeholder]Summary title">
                </label>
                <label>
                    <h4 data-i18n="Summary Content:">Summary Content:</h4>
                    <textarea class="text_pole textarea_compact stmb-consolidation-preview-content" rows="8" placeholder="Summary content" data-i18n="[placeholder]Summary content">${escapeHtml(String(candidate?.summary || '').trim())}</textarea>
                </label>
                <label>
                    <h4 data-i18n="Keywords:">Keywords:</h4>
                    <small class="opacity50p" data-i18n="Separate keywords with commas">Separate keywords with commas</small>
                    <input type="text" class="text_pole stmb-consolidation-preview-keywords" value="${escapeHtml(keywordsToString(candidate?.keywords))}" placeholder="keyword1, keyword2, keyword3" data-i18n="[placeholder]keyword1, keyword2, keyword3">
                </label>
                <details class="marginTop10">
                    <summary data-i18n="Assigned source memories">Assigned source memories</summary>
                    <div class="padding10 marginTop5 stmb-box">${renderConsolidationPreviewSourceList(sourceItems)}</div>
                </details>
            </div>
        `;
    }).join('');

    const html = `
        <div class="stmb-consolidation-preview-popup">
            <h3 data-i18n="Consolidation Preview">Consolidation Preview</h3>
            <div class="world_entry_form_control">
                <small class="marginBot10" data-i18n="Review generated summaries before saving. You can edit title, summary, and keywords.">Review generated summaries before saving. You can edit title, summary, and keywords.</small>
            </div>
            ${ambiguousAssignments ? `
                <div class="info-block warning marginBot10">
                    Multiple consolidations returned more than one summary, but memory assignments were not clearly stated. Individual accept/reject is unavailable; approve or regenerate the whole batch.
                </div>
            ` : ''}
            ${lockedCount ? `<div class="info-block marginBot10"><span data-i18n="Already accepted summaries:">Already accepted summaries:</span> ${Number(lockedCount) || 0}</div>` : ''}
            <div class="stmb-consolidation-preview-list">${cardsHtml}</div>
            ${pendingCount ? `<div class="info-block marginTop10"><span data-i18n="Pending source memories after this round:">Pending source memories after this round:</span> ${Number(pendingCount) || 0}</div>` : ''}
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: ambiguousAssignments ? translate('Save Entire Batch') : translate('Finish Review and Save'),
        cancelButton: translate('Cancel'),
        allowVerticalScrolling: true,
        wide: true,
        large: true,
        onClosing: popupInstance => {
            if (popupInstance.result !== POPUP_RESULT.AFFIRMATIVE) {
                return true;
            }

            const popupDialog = popupInstance?.dlg;
            if (!popupDialog) {
                return true;
            }

            for (const card of Array.from(popupDialog.querySelectorAll('.stmb-consolidation-preview-card') || [])) {
                const index = Number(card.dataset.summaryIndex);
                const original = candidates[index];
                if (!original) {
                    continue;
                }

                const title = card.querySelector('.stmb-consolidation-preview-title')?.value?.trim() || '';
                const summary = card.querySelector('.stmb-consolidation-preview-content')?.value?.trim() || '';
                if (!title) {
                    toastr.error(translate('Summary title cannot be empty'), 'STMB');
                    return false;
                }
                if (!summary) {
                    toastr.error(translate('Summary content cannot be empty'), 'STMB');
                    return false;
                }
            }

            return true;
        },
        customButtons: [{
            text: translate('Regenerate Batch'),
            result: STMB_POPUP_RESULTS.RETRY,
            classes: ['menu_button', 'whitespacenowrap'],
            action: null,
        }],
    });

    const readDraft = () => {
        const acceptedCandidates = [];
        const rejectedCandidates = [];
        for (const card of Array.from(popup.dlg?.querySelectorAll('.stmb-consolidation-preview-card') || [])) {
            const index = Number(card.dataset.summaryIndex);
            const original = candidates[index];
            if (!original) {
                continue;
            }

            const title = card.querySelector('.stmb-consolidation-preview-title')?.value?.trim() || '';
            const summary = card.querySelector('.stmb-consolidation-preview-content')?.value?.trim() || '';
            const keywordsText = card.querySelector('.stmb-consolidation-preview-keywords')?.value?.trim() || '';

            const editedCandidate = {
                ...original,
                title,
                summary,
                keywords: parseKeywords(keywordsText),
                memberIds: Array.isArray(original.memberIds)
                    ? original.memberIds.map(id => String(id))
                    : [],
            };
            const action = ambiguousAssignments
                ? 'accept'
                : card.querySelector(`input[name="stmb-consolidation-action-${index}"]:checked`)?.value || 'accept';
            if (action === 'reject') {
                rejectedCandidates.push(editedCandidate);
            } else {
                acceptedCandidates.push(editedCandidate);
            }
        }

        return {
            action: 'apply',
            acceptedCandidates,
            rejectedCandidates,
        };
    };
    activePreviewPopups.add(popup);
    try {
        const shown = popup.show();
        const flushDraft = trackStmbDraft(popup, readDraft, saveDraft);
        const result = await shown;
        await flushDraft();
        if (result === STMB_POPUP_RESULTS.RETRY) {
            return { action: 'retryAll' };
        }
        if (result !== POPUP_RESULT.AFFIRMATIVE) {
            return { action: 'cancel' };
        }

        return readDraft();
    } finally {
        activePreviewPopups.delete(popup);
    }
}

function renderProfileOptions(profiles = [], selectedIndex = 0) {
    return profiles.map((profile, index) => `<option value="${index}" ${index === selectedIndex ? 'selected' : ''}>${escapeHtml(String(profile?.name || t`Profile ${index + 1}`))}</option>`).join('');
}

function applyProfileDisplay(dialog, profiles, profileIndex, { editablePrompt = false } = {}) {
    const profile = profiles[profileIndex] || profiles[0] || {};
    const promptText = String(profile?.effectivePrompt || '').trim();
    const modelText = String(profile?.profileModel || translate('Current SillyTavern model'));
    const temperatureText = String(profile?.profileTemperature ?? translate('Current SillyTavern temperature'));

    const promptEl = dialog.querySelector(editablePrompt ? '#stmb-advanced-prompt' : '#stmb-confirm-prompt');
    if (promptEl) {
        if (editablePrompt) promptEl.value = promptText;
        else promptEl.textContent = promptText || '(none)';
    }

    const modelEl = dialog.querySelector(editablePrompt ? '#stmb-advanced-profile-model' : '#stmb-confirm-profile-model');
    if (modelEl) modelEl.textContent = modelText;
    const tempEl = dialog.querySelector(editablePrompt ? '#stmb-advanced-profile-temp' : '#stmb-confirm-profile-temp');
    if (tempEl) tempEl.textContent = String(temperatureText);
}

export async function showAutoSummaryDecisionPopup() {
    const html = `
        <div class="stmb-auto-summary-popup">
            <h4 data-i18n="Auto-Summary Ready">Auto-Summary Ready</h4>
            <div class="world_entry_form_control">
                <p data-i18n="Auto-summary is enabled but there is no assigned lorebook for this chat.">Auto-summary is enabled but there is no assigned lorebook for this chat.</p>
                <p data-i18n="Would you like to select a lorebook for memory storage, or postpone this auto-summary?">Would you like to select a lorebook for memory storage, or postpone this auto-summary?</p>
                <label for="stmb-postpone-messages" data-i18n="Postpone for how many messages?">Postpone for how many messages?</label>
                <select id="stmb-postpone-messages" class="text_pole" style="width:100%">
                    <option value="10" data-i18n="10 messages">10 messages</option>
                    <option value="20" data-i18n="20 messages">20 messages</option>
                    <option value="30" data-i18n="30 messages">30 messages</option>
                    <option value="40" data-i18n="40 messages">40 messages</option>
                    <option value="50" data-i18n="50 messages">50 messages</option>
                </select>
            </div>
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: translate('Select Lorebook'),
        cancelButton: translate('Postpone'),
        allowVerticalScrolling: true,
    });

    const result = await popup.show();
    const postponeMessages = Number(popup.dlg?.querySelector('#stmb-postpone-messages')?.value ?? 10);

    if (result === POPUP_RESULT.AFFIRMATIVE) {
        return { action: 'select', postponeMessages };
    }

    return {
        action: 'postpone',
        postponeMessages: Number.isFinite(postponeMessages) ? postponeMessages : 10,
    };
}

export async function showLorebookPickerPopup(lorebookNames = [], options = {}) {
    const items = Array.isArray(lorebookNames)
        ? lorebookNames.map(name => String(name || '').trim()).filter(Boolean)
        : [];

    const html = `
        <div class="stmb-lorebook-picker-popup">
            <h4>${escapeHtml(String(options?.title || 'Select Lorebook'))}</h4>
            <div class="world_entry_form_control">
                ${items.length > 0
        ? `
                        <label for="stmb-lorebook-picker" data-i18n="Lorebook">Lorebook</label>
                        <select id="stmb-lorebook-picker" class="text_pole" style="width:100%">
                            ${items.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}
                        </select>
                    `
        : `<div class="opacity70p">${escapeHtml(String(options?.emptyMessage || 'No existing lorebooks are available.'))}</div>`
}
            </div>
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: translate('Select'),
        cancelButton: translate('Cancel'),
        allowVerticalScrolling: true,
    });

    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE || items.length === 0) {
        return null;
    }

    return String(popup.dlg?.querySelector('#stmb-lorebook-picker')?.value || '').trim() || null;
}

export async function showLorebookRecoveryPopup(data = {}) {
    const manualMode = Boolean(data?.manualMode);
    const lorebookName = String(data?.lorebookName || '').trim();
    const allowCreate = Boolean(data?.allowCreate);
    const hasExistingLorebooks = Boolean(data?.hasExistingLorebooks);
    const reason = String(data?.reason || 'unassigned');
    const retryText = String(data?.retryText || '').trim();

    let problemText = '';
    if (reason === 'unassigned') {
        problemText = manualMode
            ? 'No manual lorebook is currently selected for this chat.'
            : 'No chat-bound lorebook is currently selected.';
    } else if (reason === 'loadFailed') {
        problemText = manualMode
            ? `The configured manual lorebook "${escapeHtml(lorebookName)}" could not be loaded.`
            : `The chat-bound lorebook "${escapeHtml(lorebookName)}" could not be loaded.`;
    } else {
        problemText = manualMode
            ? `The configured manual lorebook "${escapeHtml(lorebookName)}" was not found.`
            : `The chat-bound lorebook "${escapeHtml(lorebookName)}" was not found.`;
    }

    let actionText = '';
    if (allowCreate && hasExistingLorebooks) {
        actionText = 'Create a replacement lorebook or select an existing one, then retry memory generation.';
    } else if (allowCreate) {
        actionText = 'Create a new lorebook to continue.';
    } else if (hasExistingLorebooks) {
        actionText = manualMode
            ? 'Select an existing lorebook for this chat, then retry memory generation.'
            : 'Select an existing lorebook in SillyTavern, then retry memory generation.';
    } else {
        actionText = 'No existing lorebooks are available to select.';
    }

    const html = `
        <div class="stmb-lorebook-recovery-popup">
            <h4 data-i18n="Memory Lorebook Missing">Memory Lorebook Missing</h4>
            <div class="world_entry_form_control">
                <p>${problemText}</p>
                <p>${actionText}</p>
                ${hasExistingLorebooks && retryText ? `<p>${escapeHtml(retryText)}</p>` : ''}
            </div>
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: translate('Cancel'),
        leftAlign: true,
        customButtons: [
            ...(allowCreate ? [{
                text: translate('Create New Lorebook'),
                result: POPUP_RESULT.CUSTOM1,
                appendAtEnd: true,
            }] : []),
            ...(hasExistingLorebooks ? [{
                text: translate('Select Existing Lorebook'),
                result: POPUP_RESULT.CUSTOM2,
                appendAtEnd: true,
            }] : []),
        ],
    });

    const result = await popup.show();
    if (result === POPUP_RESULT.CUSTOM1 && allowCreate) {
        return { action: 'create' };
    }
    if (result === POPUP_RESULT.CUSTOM2 && hasExistingLorebooks) {
        return { action: 'select' };
    }
    return { action: 'cancel' };
}

export async function showAutoConsolidationPromptPopup(data = {}) {
    const html = `
        <div class="stmb-auto-consolidation-popup">
            <h3 data-i18n="Consolidation Available">Consolidation Available</h3>
            <p>${t`You now have ${escapeHtml(String(data?.eligibleCount ?? 0))} eligible ${escapeHtml(String(data?.sourcePlural || 'entries'))}. That meets the minimum of ${escapeHtml(String(data?.requiredMin ?? 0))} needed to create a ${escapeHtml(String(data?.targetLabel || 'summary'))}.`}</p>
            <p class="opacity70p" data-i18n="Open Consolidate Memories now?">Open Consolidate Memories now?</p>
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: translate('Open Consolidation'),
        cancelButton: translate('Later'),
        allowVerticalScrolling: true,
    });

    const result = await popup.show();
    return result === POPUP_RESULT.AFFIRMATIVE;
}

export async function showSummaryConsolidationOptionsPopup(data = {}) {
    const targetTier = Number(data?.initialTargetTier ?? 1);
    const tierOptions = Array.isArray(data?.tierOptions) ? data.tierOptions : [];
    let tierConfigs = Array.isArray(data?.tierConfigs) ? data.tierConfigs : [];
    let tierConfigMap = new Map(tierConfigs.map(config => [Number(config?.value), config]));
    let presets = Array.isArray(data?.presets) ? data.presets : [];
    const lorebooks = Array.isArray(data?.lorebooks) ? data.lorebooks : [];
    let selectedLorebookName = String(data?.selectedLorebookName || '').trim();
    const initialEntrySettings = data?.summaryEntrySettings && typeof data.summaryEntrySettings === 'object'
        ? data.summaryEntrySettings
        : {};
    let hasLorebook = data?.hasLorebook !== false;
    let isLorebookLoading = false;
    const readInt = (value, fallback) => {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
            return Math.trunc(parsed);
        }
        return Math.trunc(Number(fallback) || 0);
    };
    const getTierConfig = tier => tierConfigMap.get(Number(tier)) || {
        value: Number(tier) || targetTier,
        label: `Tier ${Number(tier) || targetTier}`,
        sourceLabel: 'Memory',
        sourcePlural: 'Memories',
        requiredMin: Number(data?.requiredMin ?? 5),
        candidates: [],
    };
    const getSelectedPresetPromptText = selectedKey => {
        const normalizedKey = String(selectedKey || data?.defaultPresetKey || 'arc_default');
        const preset = presets.find(option => String(option.value) === normalizedKey);
        return String(preset?.prompt || '');
    };
    const renderPresetOptions = (selectedKey = null) => presets
        .map(option => `<option value="${escapeHtml(String(option.value))}" ${String(option.value) === String(selectedKey || data?.defaultPresetKey || 'arc_default') ? 'selected' : ''}>${escapeHtml(String(option.label))}</option>`)
        .join('');
    const html = `
        <div class="stmb-summary-consolidation-popup">
            <h3 data-i18n="Consolidate Memories">Consolidate Memories</h3>
            ${hasLorebook ? '' : `
                <div class="world_entry_form_control opacity70p">
                    <div data-i18n="No memory lorebook is currently assigned.">No memory lorebook is currently assigned.</div>
                    <div data-i18n="Choose a Memory Book below to run consolidation without changing the chat assignment.">Choose a Memory Book below to run consolidation without changing the chat assignment.</div>
                </div>
            `}
            <div class="world_entry_form_control">
                <label for="stmb-summary-lorebook" data-i18n="Memory Book to consolidate">Memory Book to consolidate</label>
                <select id="stmb-summary-lorebook" class="text_pole" style="width:100%">
                    <option value="" ${selectedLorebookName ? '' : 'selected'} disabled data-i18n="Select a Memory Book...">Select a Memory Book...</option>
                    ${lorebooks.map(name => `<option value="${escapeHtml(String(name))}" ${String(name) === selectedLorebookName ? 'selected' : ''}>${escapeHtml(String(name))}</option>`).join('')}
                </select>
                <small class="opacity70p" data-i18n="Choose the Memory Book whose eligible entries should be consolidated. This choice applies only to this run.">Choose the Memory Book whose eligible entries should be consolidated. This choice applies only to this run.</small>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-tier" data-i18n="Summary Tier">Summary Tier</label>
                <select id="stmb-summary-tier" class="text_pole" style="width:100%">
                    ${tierOptions.map(option => `<option value="${escapeHtml(String(option.value))}" ${Number(option.value) === targetTier ? 'selected' : ''}>${escapeHtml(String(option.label))}</option>`).join('')}
                </select>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-preset" data-i18n="Preset">Preset</label>
                <div class="flex-container flexGap10" style="align-items:center;">
                    <select id="stmb-summary-preset" class="text_pole" style="width:100%">
                        ${renderPresetOptions()}
                    </select>
                    ${data?.allowPresetRebuild ? '<button id="stmb-summary-preset-rebuild" class="menu_button whitespacenowrap" type="button" data-i18n="Rebuild from built-ins">Rebuild from built-ins</button>' : ''}
                </div>
            </div>
            <div class="world_entry_form_control">
                <label data-i18n="Effective prompt">Effective prompt</label>
                <pre id="stmb-summary-effective-prompt" class="text_pole" style="white-space:pre-wrap; max-height:220px; overflow:auto;"></pre>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-required-min" data-i18n="Minimum eligible source entries">Minimum eligible source entries</label>
                <input id="stmb-summary-required-min" type="number" min="1" step="1" class="text_pole" style="width:100%" value="${escapeHtml(String(data?.requiredMin ?? 5))}">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-max-items-per-pass" data-i18n="Maximum source entries per pass">Maximum source entries per pass</label>
                <input id="stmb-summary-max-items-per-pass" type="number" min="1" max="100" step="1" class="text_pole" style="width:100%" value="${escapeHtml(String(data?.maxItemsPerPass ?? 15))}">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-token-target" data-i18n="Token Budget">Token Budget</label>
                <input id="stmb-summary-token-target" type="number" min="1000" max="150000" step="100" class="text_pole" style="width:100%" value="${escapeHtml(String(data?.tokenTarget ?? 30000))}">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-max-passes" data-i18n="Automatic summary attempts">Automatic summary attempts</label>
                <input id="stmb-summary-max-passes" type="number" min="1" max="50" step="1" class="text_pole" style="width:100%" value="${escapeHtml(String(data?.maxPasses ?? 10))}">
            </div>
            <div class="world_entry_form_control">
                <h4 class="stmb-section-title" data-i18n="Lorebook Entry Settings">Lorebook Entry Settings</h4>
                <small class="opacity70p" data-i18n="These settings control how generated summaries are saved into the lorebook.">These settings control how generated summaries are saved into the lorebook.</small>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-entry-const-vect" data-i18n="Activation Mode">Activation Mode</label>
                <select id="stmb-summary-entry-const-vect" class="text_pole" style="width:100%">
                    <option value="link" ${String(initialEntrySettings.constVectMode || 'link') === 'link' ? 'selected' : ''} data-i18n="Vectorized (Default)">Vectorized (Default)</option>
                    <option value="blue" ${String(initialEntrySettings.constVectMode || '') === 'blue' ? 'selected' : ''} data-i18n="Constant">Constant</option>
                    <option value="green" ${String(initialEntrySettings.constVectMode || '') === 'green' ? 'selected' : ''} data-i18n="Normal">Normal</option>
                </select>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-summary-entry-position" data-i18n="Insertion Position">Insertion Position</label>
                <select id="stmb-summary-entry-position" class="text_pole" style="width:100%">
                    <option value="0" ${Number(initialEntrySettings.position ?? 0) === 0 ? 'selected' : ''} data-i18n="↑Char">↑Char</option>
                    <option value="1" ${Number(initialEntrySettings.position ?? 0) === 1 ? 'selected' : ''} data-i18n="↓Char">↓Char</option>
                    <option value="5" ${Number(initialEntrySettings.position ?? 0) === 5 ? 'selected' : ''} data-i18n="↑EM">↑EM</option>
                    <option value="6" ${Number(initialEntrySettings.position ?? 0) === 6 ? 'selected' : ''} data-i18n="↓EM">↓EM</option>
                    <option value="2" ${Number(initialEntrySettings.position ?? 0) === 2 ? 'selected' : ''} data-i18n="↑AN">↑AN</option>
                    <option value="3" ${Number(initialEntrySettings.position ?? 0) === 3 ? 'selected' : ''} data-i18n="↓AN">↓AN</option>
                    <option value="7" ${Number(initialEntrySettings.position ?? 0) === 7 ? 'selected' : ''} data-i18n="Outlet">Outlet</option>
                </select>
            </div>
            <div id="stmb-summary-entry-outlet-name-container" class="world_entry_form_control ${Number(initialEntrySettings.position ?? 0) === 7 ? '' : 'displayNone'}">
                <label for="stmb-summary-entry-outlet-name" data-i18n="Outlet Name">Outlet Name</label>
                <input id="stmb-summary-entry-outlet-name" class="text_pole" style="width:100%" value="${escapeHtml(String(initialEntrySettings.outletName || ''))}">
            </div>
            <div class="world_entry_form_control">
                <label><strong data-i18n="Insertion Order">Insertion Order</strong></label>
                <div style="display:flex; flex-direction:column; gap:6px; margin-top:6px">
                    <label class="checkbox_label">
                        <input type="radio" name="stmb-summary-order-mode" value="auto" ${String(initialEntrySettings.orderMode || 'auto') === 'auto' ? 'checked' : ''}>
                        <span data-i18n="Auto (uses summary #)">Auto (uses summary #)</span>
                    </label>
                    <label class="checkbox_label">
                        <input type="radio" name="stmb-summary-order-mode" value="reverse" ${String(initialEntrySettings.orderMode || '') === 'reverse' ? 'checked' : ''}>
                        <span data-i18n="Reverse (only use with Outlets)">Reverse (only use with Outlets)</span>
                        <input id="stmb-summary-reverse-start" type="number" min="100" max="9999" step="1" class="text_pole ${String(initialEntrySettings.orderMode || '') === 'reverse' ? '' : 'displayNone'}" style="margin-left:auto; width:110px" value="${escapeHtml(String(initialEntrySettings.reverseStart ?? 9999))}">
                    </label>
                    <label class="checkbox_label">
                        <input type="radio" name="stmb-summary-order-mode" value="manual" ${String(initialEntrySettings.orderMode || '') === 'manual' ? 'checked' : ''}>
                        <span data-i18n="Manual">Manual</span>
                        <input id="stmb-summary-order-value" type="number" min="0" max="9999" step="1" class="text_pole ${String(initialEntrySettings.orderMode || '') === 'manual' ? '' : 'displayNone'}" style="margin-left:auto; width:110px" value="${escapeHtml(String(initialEntrySettings.orderValue ?? 100))}">
                    </label>
                </div>
            </div>
            <div class="world_entry_form_control">
                <label><strong data-i18n="Recursion Settings">Recursion Settings</strong></label>
                <div class="buttons_block justifyCenter">
                    <label class="checkbox_label">
                        <input id="stmb-summary-entry-prevent-recursion" type="checkbox" ${initialEntrySettings.preventRecursion ? 'checked' : ''}>
                        <span data-i18n="Prevent Recursion">Prevent Recursion</span>
                    </label>
                    <label class="checkbox_label">
                        <input id="stmb-summary-entry-delay-recursion" type="checkbox" ${initialEntrySettings.delayUntilRecursion ? 'checked' : ''}>
                        <span data-i18n="Delay Until Recursion">Delay Until Recursion</span>
                    </label>
                </div>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label">
                    <input id="stmb-summary-disable-originals" type="checkbox" ${data?.disableOriginals !== false ? 'checked' : ''}>
                    <span data-i18n="Disable selected source entries after creating summaries">Disable selected source entries after creating summaries</span>
                </label>
            </div>
            <div class="world_entry_form_control">
                <div id="stmb-summary-lock-status" class="opacity70p marginBot5"></div>
                <div class="flex-container flexGap10 marginBot5">
                    <button id="stmb-summary-select-all" class="menu_button" type="button" data-i18n="Select All">Select All</button>
                    <button id="stmb-summary-deselect-all" class="menu_button" type="button" data-i18n="Deselect All">Deselect All</button>
                </div>
                <div id="stmb-summary-source-list" style="max-height:300px; overflow-y:auto; border:1px solid var(--SmartHover2); padding:6px"></div>
                <small id="stmb-summary-tip" class="opacity70p" data-i18n="Tip: uncheck source entries that should not be included.">Tip: uncheck source entries that should not be included.</small>
            </div>
        </div>
    `;

    const popupOptions = {
        okButton: translate('Run'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        onClosing: popupInstance => {
            if (popupInstance.result !== POPUP_RESULT.AFFIRMATIVE) {
                return true;
            }

            const popupDialog = popupInstance?.dlg;
            if (!popupDialog) {
                return true;
            }

            if (!hasLorebook) {
                toastr.error(translate('Assign a lorebook before running consolidation'), 'STMB');
                return false;
            }
            if (isLorebookLoading) return false;

            const requiredMin = commitRequiredMin();
            const selectedCount = Array.from(popupDialog.querySelectorAll('.stmb-summary-source-item') || [])
                .filter(input => input.checked)
                .length;

            if (selectedCount < requiredMin) {
                const config = getActiveTierConfig();
                toastr.error(t`Select at least ${requiredMin} ${String(config.sourcePlural || 'source entries').toLowerCase()} before running consolidation`, 'STMB');
                return false;
            }

            return true;
        },
        onClose: () => {
            try {
                persistSelections();
            } catch (error) {
                console.warn('STMB consolidation popup persistence failed', error);
            }
        },
    };
    const popup = new Popup(
        DOMPurify.sanitize(html),
        POPUP_TYPE.TEXT,
        '',
        data?.showGoBack ? withGoBackButton(popupOptions) : popupOptions,
    );

    const dialog = popup.dlg;
    const getCurrentTier = () => Number(dialog?.querySelector('#stmb-summary-tier')?.value ?? targetTier);
    const getActiveTierConfig = () => getTierConfig(getCurrentTier());
    const requiredInput = dialog?.querySelector('#stmb-summary-required-min');
    const readRequiredMin = () => normalizeSummaryMinChildren(requiredInput?.value, getActiveTierConfig().requiredMin ?? data?.requiredMin ?? 5);
    /** Write the normalized minimum only on blur or submission so edits can temporarily be empty. */
    const commitRequiredMin = () => {
        const requiredMin = readRequiredMin();
        if (requiredInput) {
            requiredInput.value = String(requiredMin);
        }
        return requiredMin;
    };
    const getCurrentPresetKey = () => String(dialog?.querySelector('#stmb-summary-preset')?.value || data?.defaultPresetKey || 'arc_default');
    const syncEffectivePrompt = () => {
        const promptEl = dialog?.querySelector('#stmb-summary-effective-prompt');
        if (promptEl) {
            promptEl.textContent = getSelectedPresetPromptText(getCurrentPresetKey()) || '(none)';
        }
    };
    const readSummaryEntrySettings = () => ({
        constVectMode: String(dialog?.querySelector('#stmb-summary-entry-const-vect')?.value || initialEntrySettings.constVectMode || 'link'),
        position: readInt(dialog?.querySelector('#stmb-summary-entry-position')?.value, initialEntrySettings.position ?? 0),
        outletName: String(dialog?.querySelector('#stmb-summary-entry-outlet-name')?.value || '').trim(),
        orderMode: String(dialog?.querySelector('input[name="stmb-summary-order-mode"]:checked')?.value || initialEntrySettings.orderMode || 'auto'),
        orderValue: readInt(dialog?.querySelector('#stmb-summary-order-value')?.value, initialEntrySettings.orderValue ?? 100),
        reverseStart: readInt(dialog?.querySelector('#stmb-summary-reverse-start')?.value, initialEntrySettings.reverseStart ?? 9999),
        preventRecursion: Boolean(dialog?.querySelector('#stmb-summary-entry-prevent-recursion')?.checked),
        delayUntilRecursion: Boolean(dialog?.querySelector('#stmb-summary-entry-delay-recursion')?.checked),
    });
    const persistSelections = () => {
        if (typeof data?.onPersist !== 'function') {
            return null;
        }
        const payload = {
            targetTier: getCurrentTier(),
            requiredMin: readRequiredMin(),
            summaryEntrySettings: readSummaryEntrySettings(),
        };
        data.onPersist(payload);
        return payload;
    };
    const syncEntrySettingsVisibility = () => {
        const position = readInt(dialog?.querySelector('#stmb-summary-entry-position')?.value, initialEntrySettings.position ?? 0);
        const orderMode = String(dialog?.querySelector('input[name="stmb-summary-order-mode"]:checked')?.value || initialEntrySettings.orderMode || 'auto');
        dialog?.querySelector('#stmb-summary-entry-outlet-name-container')?.classList.toggle('displayNone', position !== 7);
        dialog?.querySelector('#stmb-summary-reverse-start')?.classList.toggle('displayNone', orderMode !== 'reverse');
        dialog?.querySelector('#stmb-summary-order-value')?.classList.toggle('displayNone', orderMode !== 'manual');
    };
    const renderTierState = ({ preserveSelection = false } = {}) => {
        const config = getActiveTierConfig();
        const requiredMin = readRequiredMin();
        const listEl = dialog?.querySelector('#stmb-summary-source-list');
        const tipEl = dialog?.querySelector('#stmb-summary-tip');
        const statusEl = dialog?.querySelector('#stmb-summary-lock-status');
        const selectedBefore = preserveSelection
            ? new Set(Array.from(dialog?.querySelectorAll('.stmb-summary-source-item') || []).filter(input => input.checked).map(input => String(input.value)))
            : null;

        if (tipEl) {
            tipEl.textContent = t`Tip: uncheck ${String(config.sourcePlural || 'source entries').toLowerCase()} that should not be included.`;
        }
        if (statusEl) {
            statusEl.textContent = isLorebookLoading
                ? translate('Loading Memory Book...')
                : t`Need ${requiredMin} eligible ${String(config.sourcePlural || 'source entries').toLowerCase()}, have ${(config.candidates || []).length}.`;
            statusEl.className = !isLorebookLoading && (config.candidates || []).length < requiredMin
                ? 'info-block warning marginBot5'
                : 'info-block marginBot5';
        }
        if (listEl) {
            listEl.innerHTML = '';
            for (const candidate of isLorebookLoading ? [] : (config.candidates || [])) {
                const row = document.createElement('label');
                row.className = 'flex-container flexGap10';
                row.style.alignItems = 'center';
                row.style.margin = '2px 0';
                row.innerHTML = `<input type="checkbox" class="stmb-summary-source-item" value="${escapeHtml(String(candidate.uid))}" ${selectedBefore ? (selectedBefore.has(String(candidate.uid)) ? 'checked' : '') : 'checked'}> <span>${escapeHtml(String(candidate.title || candidate.comment || `#${candidate.uid}`))}</span>`;
                listEl.appendChild(row);
            }
        }

        const selectedCount = Array.from(dialog?.querySelectorAll('.stmb-summary-source-item') || []).filter(input => input.checked).length;
        if (popup.okButton) {
            const locked = selectedCount < requiredMin;
            const disabled = isLorebookLoading || locked || !hasLorebook;
            popup.okButton.disabled = disabled;
            popup.okButton.style.opacity = disabled ? '0.5' : '';
            popup.okButton.title = isLorebookLoading
                ? translate('Loading Memory Book...')
                : !hasLorebook
                    ? 'Assign a lorebook before running consolidation'
                    : locked
                        ? `Need at least ${requiredMin} selected ${String(config.sourcePlural || 'source entries').toLowerCase()}`
                        : '';
        }
    };
    let lorebookLoadSequence = 0;
    dialog?.querySelector('#stmb-summary-lorebook')?.addEventListener('change', async event => {
        const nextLorebookName = String(event.target.value || '').trim();
        if (!nextLorebookName || nextLorebookName === selectedLorebookName || typeof data?.onLorebookChange !== 'function') return;

        const previousLorebookName = selectedLorebookName;
        const loadSequence = ++lorebookLoadSequence;
        isLorebookLoading = true;
        renderTierState();
        try {
            const nextState = await data.onLorebookChange(nextLorebookName);
            if (loadSequence !== lorebookLoadSequence) return;
            tierConfigs = Array.isArray(nextState?.tierConfigs) ? nextState.tierConfigs : [];
            tierConfigMap = new Map(tierConfigs.map(config => [Number(config?.value), config]));
            selectedLorebookName = nextLorebookName;
            hasLorebook = nextState?.hasLorebook !== false;
        } catch {
            if (loadSequence !== lorebookLoadSequence) return;
            event.target.value = previousLorebookName;
            toastr.error(
                translate('Could not load Memory Book "{{name}}".').replace('{{name}}', nextLorebookName),
                'STMB',
            );
        } finally {
            if (loadSequence === lorebookLoadSequence) {
                isLorebookLoading = false;
                renderTierState();
            }
        }
    });
    const refreshPresetOptions = (selectedKey = null) => {
        const presetSelect = dialog?.querySelector('#stmb-summary-preset');
        if (!presetSelect) {
            return;
        }
        presetSelect.innerHTML = renderPresetOptions(selectedKey);
        syncEffectivePrompt();
    };
    dialog?.querySelector('#stmb-summary-preset')?.addEventListener('change', syncEffectivePrompt);

    dialog?.querySelector('#stmb-summary-tier')?.addEventListener('change', () => {
        const config = getActiveTierConfig();
        if (requiredInput) {
            requiredInput.value = String(config.requiredMin ?? data?.requiredMin ?? 5);
        }
        renderTierState();
        persistSelections();
    });
    requiredInput?.addEventListener('input', () => {
        renderTierState({ preserveSelection: true });
    });
    requiredInput?.addEventListener('blur', () => {
        commitRequiredMin();
        persistSelections();
    });
    dialog?.querySelector('#stmb-summary-select-all')?.addEventListener('click', event => {
        event.preventDefault();
        dialog?.querySelectorAll('.stmb-summary-source-item').forEach(input => {
            input.checked = true;
        });
        renderTierState({ preserveSelection: true });
    });
    dialog?.querySelector('#stmb-summary-deselect-all')?.addEventListener('click', event => {
        event.preventDefault();
        dialog?.querySelectorAll('.stmb-summary-source-item').forEach(input => {
            input.checked = false;
        });
        renderTierState({ preserveSelection: true });
    });
    dialog?.addEventListener('change', event => {
        if (event.target?.matches?.('.stmb-summary-source-item')) {
            renderTierState({ preserveSelection: true });
            return;
        }
        if (event.target?.matches?.([
            '#stmb-summary-entry-const-vect',
            '#stmb-summary-entry-position',
            '#stmb-summary-entry-outlet-name',
            '#stmb-summary-reverse-start',
            '#stmb-summary-order-value',
            '#stmb-summary-entry-prevent-recursion',
            '#stmb-summary-entry-delay-recursion',
            'input[name="stmb-summary-order-mode"]',
        ].join(', '))) {
            syncEntrySettingsVisibility();
            persistSelections();
        }
    });
    if (data?.allowPresetRebuild && typeof data?.onPresetRebuild === 'function') {
        dialog?.querySelector('#stmb-summary-preset-rebuild')?.addEventListener('click', async event => {
            event.preventDefault();
            const selectedKey = String(dialog?.querySelector('#stmb-summary-preset')?.value || data?.defaultPresetKey || 'arc_default');
            try {
                const nextPresets = await data.onPresetRebuild();
                if (Array.isArray(nextPresets)) {
                    presets = nextPresets;
                    refreshPresetOptions(selectedKey);
                }
            } catch (error) {
                toastr.error(error?.message || 'Failed to rebuild presets', 'STMB');
            }
        });
    }

    syncEntrySettingsVisibility();
    syncEffectivePrompt();
    renderTierState();

    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return { action: 'cancel' };
    }

    const selectedEntryIds = Array.from(dialog?.querySelectorAll('.stmb-summary-source-item') || [])
        .filter(input => input.checked)
        .map(input => String(input.value));

    return {
        action: 'run',
        lorebookName: selectedLorebookName,
        targetTier: getCurrentTier(),
        presetKey: getCurrentPresetKey(),
        promptText: getSelectedPresetPromptText(getCurrentPresetKey()),
        requiredMin: readRequiredMin(),
        maxItemsPerPass: readInt(dialog?.querySelector('#stmb-summary-max-items-per-pass')?.value, data?.maxItemsPerPass ?? 15),
        tokenTarget: readInt(dialog?.querySelector('#stmb-summary-token-target')?.value, data?.tokenTarget ?? 30000),
        maxPasses: readInt(dialog?.querySelector('#stmb-summary-max-passes')?.value, data?.maxPasses ?? 10),
        disableOriginals: Boolean(dialog?.querySelector('#stmb-summary-disable-originals')?.checked),
        selectedEntryIds,
        summaryEntrySettings: readSummaryEntrySettings(),
    };
}

export async function showConfirmationPopup(data) {
    const profiles = Array.isArray(data?.profiles) ? data.profiles : [];
    const selectedIndex = Number.isInteger(data?.selectedProfileIndex) ? data.selectedProfileIndex : 0;
    const html = `
        <div class="stmb-confirm-popup">
            <h3 data-i18n="Create Memory">Create Memory</h3>
            <div class="world_entry_form_control opacity70p">
                <div><span data-i18n="Scene:">Scene:</span> ${escapeHtml(String(data?.sceneStart ?? '?'))}-${escapeHtml(String(data?.sceneEnd ?? '?'))}</div>
                <div><span data-i18n="Messages:">Messages:</span> ${escapeHtml(String(data?.messageCount ?? '?'))}</div>
                <div><span data-i18n="Estimated tokens:">Estimated tokens:</span> ${escapeHtml(String(data?.estimatedTokens ?? '?'))}</div>
            </div>
            ${data?.showWarning ? `<div class="world_entry_form_control"><strong data-i18n="Warning:">Warning:</strong> ${t`Large scene exceeds the warning threshold of ${escapeHtml(String(data?.tokenThreshold ?? '?'))} tokens.`}</div>` : ''}
            <div class="world_entry_form_control">
                <label for="stmb-confirm-profile-select" data-i18n="Profile">Profile</label>
                <select id="stmb-confirm-profile-select" class="text_pole" style="width:100%">
                    ${renderProfileOptions(profiles, selectedIndex)}
                </select>
            </div>
            <div class="world_entry_form_control opacity70p">
                <div><span data-i18n="Profile model:">Profile model:</span> <span id="stmb-confirm-profile-model"></span></div>
                <div><span data-i18n="Profile temperature:">Profile temperature:</span> <span id="stmb-confirm-profile-temp"></span></div>
                <div><span data-i18n="Current UI provider:">Current UI provider:</span> ${escapeHtml(String(data?.currentApi || translate('Unknown')))}</div>
                <div><span data-i18n="Current UI model:">Current UI model:</span> ${escapeHtml(String(data?.currentModel || translate('Unknown')))}</div>
                <div><span data-i18n="Current UI temperature:">Current UI temperature:</span> ${escapeHtml(String(data?.currentTemperature ?? 0.7))}</div>
            </div>
            <div class="world_entry_form_control">
                <label data-i18n="Effective prompt">Effective prompt</label>
                <pre id="stmb-confirm-prompt" class="text_pole" style="white-space:pre-wrap; max-height:220px; overflow:auto;"></pre>
            </div>
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: translate('Create Memory'),
        cancelButton: translate('Cancel'),
        allowVerticalScrolling: true,
        customButtons: [
            {
                text: translate('Settings...'),
                result: STMB_POPUP_RESULTS.SETTINGS,
                classes: ['menu_button', 'whitespacenowrap'],
            },
            {
                text: translate('Advanced Options...'),
                result: STMB_POPUP_RESULTS.ADVANCED,
                classes: ['menu_button', 'whitespacenowrap'],
            },
        ],
    });

    const dialog = popup.dlg;
    const profileSelect = dialog.querySelector('#stmb-confirm-profile-select');
    const updateSelectedProfile = () => applyProfileDisplay(dialog, profiles, Number(profileSelect?.value ?? selectedIndex), { editablePrompt: false });
    profileSelect?.addEventListener('change', updateSelectedProfile);
    updateSelectedProfile();

    const result = await popup.show();
    if (result === STMB_POPUP_RESULTS.SETTINGS) {
        return { action: 'settings' };
    }
    if (result === STMB_POPUP_RESULTS.ADVANCED) {
        return {
            action: 'advanced',
            profileIndex: Number(profileSelect?.value ?? selectedIndex),
        };
    }
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return { action: 'cancel' };
    }

    return {
        action: 'confirm',
        profileIndex: Number(profileSelect?.value ?? selectedIndex),
    };
}

export async function showAdvancedOptionsPopup(data) {
    const profiles = Array.isArray(data?.profiles) ? data.profiles : [];
    const selectedIndex = Number.isInteger(data?.selectedProfileIndex) ? data.selectedProfileIndex : 0;
    const baseEstimatedTokens = Number.isFinite(Number(data?.estimatedTokens))
        ? Math.max(0, Math.trunc(Number(data.estimatedTokens)))
        : 0;
    const tokenThreshold = Number.isFinite(Number(data?.tokenThreshold))
        ? Math.max(1000, Math.trunc(Number(data.tokenThreshold)))
        : 30000;
    const html = `
        <div class="stmb-advanced-popup">
            <h3 data-i18n="Advanced Options">Advanced Options</h3>
            <div class="world_entry_form_control opacity70p">
                <div><span data-i18n="Scene:">Scene:</span> ${escapeHtml(String(data?.sceneStart ?? '?'))}-${escapeHtml(String(data?.sceneEnd ?? '?'))}</div>
                <div><span data-i18n="Messages:">Messages:</span> ${escapeHtml(String(data?.messageCount ?? '?'))}</div>
                <div><span data-i18n="Available memories:">Available memories:</span> ${escapeHtml(String(data?.availableMemories ?? 0))}</div>
                <div><span data-i18n="Base tokens:">Base tokens:</span> ${escapeHtml(String(baseEstimatedTokens))}</div>
                <div><span data-i18n="Total estimated tokens:">Total estimated tokens:</span> <span id="stmb-advanced-total-tokens">${escapeHtml(String(baseEstimatedTokens))}</span></div>
                <div id="stmb-advanced-token-warning" class="${baseEstimatedTokens > tokenThreshold ? '' : 'displayNone'}"><strong data-i18n="Warning:">Warning:</strong> ${t`Large scene exceeds the warning threshold of ${escapeHtml(String(tokenThreshold))} tokens.`}</div>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-advanced-profile-select" data-i18n="Profile">Profile</label>
                <select id="stmb-advanced-profile-select" class="text_pole" style="width:100%">
                    ${renderProfileOptions(profiles, selectedIndex)}
                </select>
            </div>
            <div class="world_entry_form_control opacity70p">
                <div><span data-i18n="Profile model:">Profile model:</span> <span id="stmb-advanced-profile-model"></span></div>
                <div><span data-i18n="Profile temperature:">Profile temperature:</span> <span id="stmb-advanced-profile-temp"></span></div>
                <div><span data-i18n="Current UI provider:">Current UI provider:</span> ${escapeHtml(String(data?.currentApi || translate('Unknown')))}</div>
                <div><span data-i18n="Current UI model:">Current UI model:</span> ${escapeHtml(String(data?.currentModel || translate('Unknown')))}</div>
                <div><span data-i18n="Current UI temperature:">Current UI temperature:</span> ${escapeHtml(String(data?.currentTemperature ?? 0.7))}</div>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-advanced-prompt" data-i18n="Effective prompt">Effective prompt</label>
                <textarea id="stmb-advanced-prompt" class="text_pole" style="width:100%; min-height:220px; white-space:pre-wrap;"></textarea>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-advanced-memory-count" data-i18n="Context memories">Context memories</label>
                <input id="stmb-advanced-memory-count" type="number" min="0" max="7" step="1" class="text_pole" style="width:100%" value="${escapeHtml(String(data?.defaultMemoryCount ?? 0))}">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-advanced-model-override" data-i18n="Model override for this run">Model override for this run</label>
                <input id="stmb-advanced-model-override" class="text_pole" value="${escapeHtml(String(data?.modelOverride || ''))}" placeholder="Use saved profile model" data-i18n="[placeholder]Use saved profile model">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-advanced-temperature-override" data-i18n="Temperature override for this run">Temperature override for this run</label>
                <input id="stmb-advanced-temperature-override" type="number" min="0" max="2" step="0.1" class="text_pole" value="${data?.temperatureOverride !== null && data?.temperatureOverride !== undefined ? escapeHtml(String(data.temperatureOverride)) : ''}" placeholder="Use saved profile temperature" data-i18n="[placeholder]Use saved profile temperature">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-advanced-profile-name" data-i18n="New profile name">New profile name</label>
                <input id="stmb-advanced-profile-name" class="text_pole" style="width:100%" value="${escapeHtml(String(data?.suggestedProfileName || ''))}">
            </div>
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        okButton: translate('Create Memory'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        onClosing: popupInstance => {
            const dialog = popupInstance?.dlg;
            if (!dialog) return true;

            if (popupInstance.result === STMB_POPUP_RESULTS.SAVE_PROFILE) {
                const profileName = String(dialog.querySelector('#stmb-advanced-profile-name')?.value || '').trim();
                if (!profileName) {
                    toastr.error(translate('Please enter a profile name'), 'STMB');
                    return false;
                }
                const promptText = String(dialog.querySelector('#stmb-advanced-prompt')?.value || '').trim();
                if (!promptText) {
                    toastr.error(translate('Prompt cannot be empty'), 'STMB');
                    return false;
                }
            }

            if (popupInstance.result === POPUP_RESULT.AFFIRMATIVE) {
                const promptText = String(dialog.querySelector('#stmb-advanced-prompt')?.value || '').trim();
                if (!promptText) {
                    toastr.error(translate('Prompt cannot be empty'), 'STMB');
                    return false;
                }
                const shouldSave = dialog.querySelector('.popup_button_ok')?.dataset.shouldSave === 'true';
                if (shouldSave) {
                    const profileName = String(dialog.querySelector('#stmb-advanced-profile-name')?.value || '').trim();
                    if (!profileName) {
                        toastr.error(translate('Please enter a profile name or use "Create Memory" to proceed without saving'), 'STMB');
                        return false;
                    }
                }
            }

            return true;
        },
        customButtons: [
            {
                text: translate('Settings...'),
                result: STMB_POPUP_RESULTS.SETTINGS,
                classes: ['menu_button', 'whitespacenowrap'],
            },
            {
                text: translate('Save as New Profile'),
                result: STMB_POPUP_RESULTS.SAVE_PROFILE,
                classes: ['menu_button', 'whitespacenowrap'],
            },
        ],
    });

    const dialog = popup.dlg;
    const profileSelect = dialog.querySelector('#stmb-advanced-profile-select');
    const totalTokensEl = dialog.querySelector('#stmb-advanced-total-tokens');
    const tokenWarningEl = dialog.querySelector('#stmb-advanced-token-warning');
    const originalSettings = {
        profileIndex: Number(profileSelect?.value ?? selectedIndex),
        promptText: String(profiles[selectedIndex]?.effectivePrompt || ''),
        memoryCount: Number(data?.defaultMemoryCount ?? 0),
        modelOverride: String(data?.modelOverride || ''),
        temperatureOverride: data?.temperatureOverride ?? null,
    };
    const updateSelectedProfile = (updateBaseline = false) => {
        const nextProfileIndex = Number(profileSelect?.value ?? selectedIndex);
        applyProfileDisplay(dialog, profiles, nextProfileIndex, { editablePrompt: true });
        if (updateBaseline) {
            originalSettings.profileIndex = nextProfileIndex;
            originalSettings.promptText = String(profiles[nextProfileIndex]?.effectivePrompt || '');
        }
    };
    updateSelectedProfile();

    const createButton = dialog.querySelector('.popup_button_ok');
    const updateCreateButtonState = () => {
        const currentProfileIndex = Number(profileSelect?.value ?? selectedIndex);
        const currentPrompt = String(dialog.querySelector('#stmb-advanced-prompt')?.value || '');
        const currentMemoryCount = Number(dialog.querySelector('#stmb-advanced-memory-count')?.value ?? data?.defaultMemoryCount ?? 0);
        const currentModelOverride = String(dialog.querySelector('#stmb-advanced-model-override')?.value || '');
        const rawTemperatureOverride = String(dialog.querySelector('#stmb-advanced-temperature-override')?.value ?? '').trim();
        const currentTemperatureOverride = rawTemperatureOverride === '' ? null : Number(rawTemperatureOverride);
        const hasChanges = currentProfileIndex !== originalSettings.profileIndex
            || currentPrompt !== originalSettings.promptText
            || currentMemoryCount !== originalSettings.memoryCount
            || currentModelOverride !== originalSettings.modelOverride
            || currentTemperatureOverride !== originalSettings.temperatureOverride;

        if (!createButton) {
            return;
        }

        if (hasChanges) {
            createButton.textContent = translate('Save Profile & Create Memory');
            createButton.title = translate('Save the modified settings as a new profile and create the memory');
            createButton.dataset.shouldSave = 'true';
        } else {
            createButton.textContent = translate('Create Memory');
            createButton.title = translate('Create memory using the selected profile settings');
            createButton.dataset.shouldSave = 'false';
        }
    };

    profileSelect?.addEventListener('change', () => {
        updateSelectedProfile(true);
        updateCreateButtonState();
        updateTokenEstimate().catch(error => {
            console.warn('STMB advanced token estimate update failed', error);
        });
    });
    dialog.querySelector('#stmb-advanced-prompt')?.addEventListener('input', updateCreateButtonState);
    dialog.querySelector('#stmb-advanced-prompt')?.addEventListener('change', () => {
        updateTokenEstimate().catch(error => {
            console.warn('STMB advanced token estimate update failed', error);
        });
    });
    dialog.querySelector('#stmb-advanced-memory-count')?.addEventListener('input', () => {
        updateCreateButtonState();
        updateTokenEstimate().catch(error => {
            console.warn('STMB advanced token estimate update failed', error);
        });
    });
    dialog.querySelector('#stmb-advanced-model-override')?.addEventListener('input', updateCreateButtonState);
    dialog.querySelector('#stmb-advanced-temperature-override')?.addEventListener('input', updateCreateButtonState);
    updateCreateButtonState();

    let tokenEstimateRequestId = 0;
    const updateTokenEstimate = async () => {
        const estimateTokenTotal = typeof data?.estimateTokenTotal === 'function'
            ? data.estimateTokenTotal
            : null;
        const requestId = ++tokenEstimateRequestId;
        const memoryCount = Number(dialog.querySelector('#stmb-advanced-memory-count')?.value ?? data?.defaultMemoryCount ?? 0);

        const applyEstimate = estimatedTokens => {
            const normalizedTokens = Number.isFinite(Number(estimatedTokens))
                ? Math.max(0, Math.trunc(Number(estimatedTokens)))
                : baseEstimatedTokens;
            if (totalTokensEl) {
                totalTokensEl.textContent = String(normalizedTokens);
            }
            if (tokenWarningEl) {
                tokenWarningEl.classList.toggle('displayNone', normalizedTokens <= tokenThreshold);
            }
        };

        if (!estimateTokenTotal) {
            applyEstimate(baseEstimatedTokens);
            return;
        }

        if (totalTokensEl) {
            totalTokensEl.textContent = translate('Calculating...');
        }

        try {
            const estimatedTokens = await estimateTokenTotal({
                profileIndex: Number(profileSelect?.value ?? selectedIndex),
                promptText: String(dialog.querySelector('#stmb-advanced-prompt')?.value || ''),
                memoryCount: Number.isFinite(memoryCount) ? memoryCount : Number(data?.defaultMemoryCount ?? 0),
                modelOverride: String(dialog.querySelector('#stmb-advanced-model-override')?.value || '').trim(),
                temperatureOverride: String(dialog.querySelector('#stmb-advanced-temperature-override')?.value ?? '').trim(),
            });
            if (requestId !== tokenEstimateRequestId) {
                return;
            }
            applyEstimate(estimatedTokens);
        } catch (error) {
            if (requestId !== tokenEstimateRequestId) {
                return;
            }
            console.warn('STMB advanced token estimate failed', error);
            applyEstimate(baseEstimatedTokens);
        }
    };

    const buildResult = action => ({
        action,
        profileIndex: Number(profileSelect?.value ?? selectedIndex),
        promptText: String(dialog.querySelector('#stmb-advanced-prompt')?.value || ''),
        memoryCount: Number(dialog.querySelector('#stmb-advanced-memory-count')?.value ?? data?.defaultMemoryCount ?? 0),
        modelOverride: String(dialog.querySelector('#stmb-advanced-model-override')?.value || '').trim(),
        temperatureOverride: (() => {
            const value = String(dialog.querySelector('#stmb-advanced-temperature-override')?.value ?? '').trim();
            const temperature = Number(value);
            return value === '' || !Number.isFinite(temperature) ? null : Math.max(0, Math.min(2, temperature));
        })(),
        newProfileName: String(dialog.querySelector('#stmb-advanced-profile-name')?.value || '').trim(),
    });

    await updateTokenEstimate();

    const result = await popup.show();
    if (result === STMB_POPUP_RESULTS.SETTINGS) {
        return { action: 'settings' };
    }
    if (result === STMB_POPUP_RESULTS.SAVE_PROFILE) {
        return buildResult('save_profile');
    }
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return { action: 'cancel' };
    }

    return buildResult(createButton?.dataset.shouldSave === 'true' ? 'save_and_confirm' : 'confirm');
}

/** Debounce review edits and flush the last change before a decision. */
export function trackStmbDraft(popup, readDraft, save) {
    if (!save) return async () => {};
    let timer;
    let pending = Promise.resolve();
    const saveDraft = () => {
        clearTimeout(timer);
        timer = null;
        const draft = readDraft();
        pending = pending.then(() => save(draft)).catch(() => {
            toastr.error(translate('Could not save draft.'), 'STMB');
        });
    };
    popup.dlg.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(saveDraft, 500);
    });
    return async () => {
        if (timer) saveDraft();
        await pending;
    };
}

export async function showMemoryPreviewPopup(memoryResult, sceneData, profileSettings, options = {}) {
    if (!memoryResult || typeof memoryResult !== 'object') {
        console.error('STMB invalid memoryResult passed to showMemoryPreviewPopup');
        return { action: 'cancel' };
    }

    if (!sceneData || typeof sceneData !== 'object') {
        console.error('STMB invalid sceneData passed to showMemoryPreviewPopup');
        return { action: 'cancel' };
    }

    if (!profileSettings || typeof profileSettings !== 'object') {
        console.error('STMB invalid profileSettings passed to showMemoryPreviewPopup');
        return { action: 'cancel' };
    }

    if (!Number.isInteger(sceneData.sceneStart) || !Number.isInteger(sceneData.sceneEnd) || !Number.isInteger(sceneData.messageCount)) {
        console.error('STMB sceneData missing required numeric properties for showMemoryPreviewPopup', sceneData);
        return { action: 'cancel' };
    }

    try {
        const title = String(
            memoryResult.extractedTitle
            ?? memoryResult.title
            ?? 'Memory',
        ).trim() || 'Memory';
        const content = String(
            memoryResult.content
            ?? memoryResult.summary
            ?? '',
        ).trim();
        const keywordsText = keywordsToString(
            memoryResult.suggestedKeys
            ?? memoryResult.keywords
            ?? [],
        );

        const html = `
            <div class="stmb-preview-popup">
                <h3 data-i18n="Review Memory">Review Memory</h3>
                <div class="world_entry_form_control opacity70p">
                    <div><span data-i18n="Profile:">Profile:</span> ${escapeHtml(String(profileSettings.name || translate('Current SillyTavern Settings')))}</div>
                    <div><span data-i18n="Scene:">Scene:</span> ${escapeHtml(String(sceneData.sceneStart))}-${escapeHtml(String(sceneData.sceneEnd))}</div>
                    <div><span data-i18n="Messages:">Messages:</span> ${escapeHtml(String(sceneData.messageCount))}</div>
                </div>
                <div class="world_entry_form_control">
                    <label for="stmb-preview-title" data-i18n="Title">Title</label>
                    <input id="stmb-preview-title" class="text_pole" style="width:100%" value="${escapeHtml(title)}" ${options.lockTitle ? 'readonly' : ''}>
                </div>
                <div class="world_entry_form_control">
                    <label for="stmb-preview-content" data-i18n="Content">Content</label>
                    <textarea id="stmb-preview-content" class="text_pole" style="width:100%; min-height:220px; white-space:pre-wrap;">${escapeHtml(content)}</textarea>
                </div>
                <div class="world_entry_form_control">
                    <label for="stmb-preview-keywords" data-i18n="Keywords">Keywords</label>
                    <textarea id="stmb-preview-keywords" class="text_pole" style="width:100%; min-height:90px; white-space:pre-wrap;">${escapeHtml(keywordsText)}</textarea>
                </div>
            </div>
        `;

        safePlayMessageSound();
        const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
            okButton: translate('Edit & Save'),
            cancelButton: translate('Cancel'),
            wide: true,
            allowVerticalScrolling: true,
            onClosing: popupInstance => {
                if (popupInstance.result !== POPUP_RESULT.AFFIRMATIVE) {
                    return true;
                }

                const titleValue = String(popupInstance.dlg.querySelector('#stmb-preview-title')?.value || '').trim();
                const contentValue = String(popupInstance.dlg.querySelector('#stmb-preview-content')?.value || '').trim();
                if (!contentValue) {
                    toastr.error(translate('Memory content cannot be empty'), 'STMB');
                    return false;
                }
                if (!options.lockTitle && !titleValue) {
                    toastr.error(translate('Memory title cannot be empty'), 'STMB');
                    return false;
                }
                return true;
            },
            customButtons: options.allowRetry === false
                ? []
                : [
                    {
                        text: translate('Retry Generation'),
                        result: STMB_POPUP_RESULTS.RETRY,
                        classes: ['menu_button', 'whitespacenowrap'],
                    },
                ],
        });

        const readDraft = () => ({
            title: options.lockTitle ? title : popup.dlg.querySelector('#stmb-preview-title').value,
            content: popup.dlg.querySelector('#stmb-preview-content').value,
            keywords: parseKeywords(popup.dlg.querySelector('#stmb-preview-keywords').value),
        });
        const flushDraft = trackStmbDraft(popup, readDraft, options.saveDraft);
        activePreviewPopups.add(popup);
        try {
            const result = await popup.show();
            await flushDraft();
            if (result === STMB_POPUP_RESULTS.RETRY) {
                return { action: 'retry' };
            }
            if (result !== POPUP_RESULT.AFFIRMATIVE) {
                return { action: 'cancel' };
            }

            const titleValue = String(popup.dlg.querySelector('#stmb-preview-title')?.value || '').trim();
            const contentValue = String(popup.dlg.querySelector('#stmb-preview-content')?.value || '').trim();
            const keywordsValue = String(popup.dlg.querySelector('#stmb-preview-keywords')?.value || '').trim();

            return {
                action: 'edit',
                memoryData: {
                    ...memoryResult,
                    extractedTitle: options.lockTitle ? title : titleValue,
                    title: options.lockTitle ? title : titleValue,
                    content: contentValue,
                    suggestedKeys: parseKeywords(keywordsValue),
                    keywords: parseKeywords(keywordsValue),
                },
            };
        } finally {
            activePreviewPopups.delete(popup);
        }
    } catch (error) {
        console.error('STMB failed to show memory preview popup', error);
        return { action: 'cancel' };
    }
}

export function closeActiveMemoryPreviewPopups() {
    for (const popup of Array.from(activePreviewPopups)) {
        try {
            popup.completeCancelled();
        } catch (error) {
            console.warn('STMB failed to close preview popup', error);
        }
    }
}

export function showFailedAIResponsePopup(error, { onApply } = {}) {
    try {
        const rawResponse = typeof error?.rawResponse === 'string' ? error.rawResponse : '';
        const providerBody = typeof error?.providerBody === 'string' ? error.providerBody : '';
        const code = String(error?.code || '').trim();
        const message = String(error?.message || 'Unknown error').trim();
        const canApply = Boolean(rawResponse) && typeof onApply === 'function';

        const html = `
            <div class="stmb-failed-response-popup">
                <h3 data-i18n="Review Failed AI Response">Review Failed AI Response</h3>
                <div class="world_entry_form_control">
                    <div><strong data-i18n="Error:">Error:</strong> ${escapeHtml(message)}</div>
                    ${code ? `<div><strong data-i18n="Code:">Code:</strong> ${escapeHtml(code)}</div>` : ''}
                </div>
                ${rawResponse ? `
                    <div class="world_entry_form_control">
                        <h4 data-i18n="Raw AI Response">Raw AI Response</h4>
                        <textarea id="stmb-corrected-raw" class="text_pole" style="width:100%; min-height:220px; max-height:360px; white-space:pre; overflow:auto;">${escapeHtml(rawResponse)}</textarea>
                        <div class="buttons_block gap10px">
                            <button id="stmb-copy-raw" class="menu_button" data-i18n="Copy Raw">Copy Raw</button>
                            <button id="stmb-apply-corrected-raw" class="menu_button" ${canApply ? '' : 'disabled'} data-i18n="Create Memory from corrected JSON">Create Memory from corrected JSON</button>
                        </div>
                        ${canApply ? '' : '<div class="opacity70p" data-i18n="Unable to apply corrected JSON because the original generation context is missing.">Unable to apply corrected JSON because the original generation context is missing.</div>'}
                    </div>
                ` : '<div class="world_entry_form_control opacity70p" data-i18n="No raw response was captured.">No raw response was captured.</div>'}
                ${providerBody ? `
                    <div class="world_entry_form_control">
                        <h4 data-i18n="Provider Error Body">Provider Error Body</h4>
                        <pre class="text_pole" style="white-space:pre-wrap; max-height:200px; overflow:auto;"><code>${escapeHtml(providerBody)}</code></pre>
                        <div class="buttons_block gap10px">
                            <button id="stmb-copy-provider" class="menu_button" data-i18n="Copy Provider Body">Copy Provider Body</button>
                        </div>
                    </div>
                ` : ''}
            </div>
        `;

        safePlayMessageSound();
        const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
            wide: true,
            large: true,
            allowVerticalScrolling: true,
            okButton: false,
            cancelButton: translate('Close'),
        });

        const dlg = popup.dlg;
        const applyButton = dlg.querySelector('#stmb-apply-corrected-raw');
        const closeButton = dlg.querySelector('.popup_button_cancel');
        let isApplying = false;

        dlg.querySelector('#stmb-copy-raw')?.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(rawResponse);
                toastr.success(translate('Copied raw response'), 'STMB');
            } catch {
                toastr.error(translate('Copy failed'), 'STMB');
            }
        });
        dlg.querySelector('#stmb-copy-provider')?.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(providerBody);
                toastr.success(translate('Copied provider body'), 'STMB');
            } catch {
                toastr.error(translate('Copy failed'), 'STMB');
            }
        });
        applyButton?.addEventListener('click', async () => {
            if (!canApply || isApplying) {
                return;
            }

            const correctedRaw = String(dlg.querySelector('#stmb-corrected-raw')?.value ?? rawResponse);
            isApplying = true;
            applyButton.disabled = true;
            if (closeButton) {
                closeButton.disabled = true;
            }

            try {
                const applied = await onApply(correctedRaw);
                if (applied && popup.dlg?.open) {
                    await popup.completeCancelled();
                }
            } catch (applyError) {
                console.error('STMB manual memory repair failed', applyError);
                toastr.error(String(applyError?.message || 'Failed to create memory from corrected JSON'), 'STMB');
            } finally {
                if (popup.dlg?.open) {
                    isApplying = false;
                    applyButton.disabled = !canApply;
                    if (closeButton) {
                        closeButton.disabled = false;
                    }
                }
            }
        });

        void popup.show();
    } catch (popupError) {
        console.error('STMB failed to show failed AI response popup', popupError);
    }
}

function splitKeywords(keywordText) {
    return String(keywordText || '')
        .split(/[,\n]+/)
        .map(keyword => keyword.trim())
        .filter(Boolean);
}

function extractSummaryFieldsFromText(raw) {
    const text = String(raw || '');

    try {
        const parsed = parseSummaryJsonResponse(text);
        const firstSummary = Array.isArray(parsed?.summaries) ? parsed.summaries[0] : null;
        if (firstSummary) {
            return {
                title: String(firstSummary.title || '').trim(),
                summary: String(firstSummary.summary || '').trim(),
                keywords: Array.isArray(firstSummary.keywords) ? firstSummary.keywords : [],
            };
        }
    } catch {
        // Fall back to heuristic extraction for malformed responses.
    }

    let title = '';
    let summary = '';
    let keywords = [];

    const titleLine = text.match(/(?:^|\n)\s*(?:title|arc\s*title|summary\s*title)\s*[:-]\s*(.+)\s*$/im)
        || text.match(/(?:^|\n)\s*#{1,6}\s*(.+)\s*$/m);
    if (titleLine) {
        title = String(titleLine[1] || '')
            .trim()
            .replace(/^["']|["']$/g, '');
    }

    const summaryMatch = text.match(
        /(?:^|\n)\s*(?:summary|arc\s*summary|content)\s*[:-]\s*([\s\S]*?)(?=\n\s*(?:keywords?|tags?)\s*[:-]|\n\s*$)/im,
    );
    if (summaryMatch) {
        summary = String(summaryMatch[1] || '').trim();
    } else if (title) {
        const afterTitle = text.split(title).slice(1).join(title);
        const paragraphs = afterTitle
            .split(/\n\s*\n/g)
            .map(paragraph => paragraph.trim())
            .filter(Boolean);
        if (paragraphs.length > 0) {
            summary = paragraphs[0];
        }
    }

    const keywordSection = text.match(
        /(?:^|\n)\s*(?:keywords?|tags?)\s*[:-]\s*([\s\S]*)$/im,
    );
    if (keywordSection) {
        keywords = splitKeywords(keywordSection[1]);
    } else {
        const bulletish = text
            .split(/\r?\n/)
            .filter(line => /^\s*(?:[-*•]|\d+\.)\s+/.test(line))
            .slice(0, 60)
            .join('\n');
        if (bulletish) {
            keywords = splitKeywords(bulletish);
        }
    }

    return { title, summary, keywords };
}

export function showFailedSummaryResponsePopup(error, { onApply } = {}) {
    const rawResponse = String(error?.retryRawResponse || error?.rawResponse || '').trim();
    const originalRawResponse = String(error?.rawResponse || '').trim();
    const code = String(error?.code || '').trim();
    const message = String(error?.message || 'Unknown error').trim();
    const canApply = rawResponse && typeof onApply === 'function';
    const prefill = rawResponse ? extractSummaryFieldsFromText(rawResponse) : null;

    const html = `
        <div class="stmb-failed-summary-popup">
            <h3 data-i18n="Review Failed Summary Response">Review Failed Summary Response</h3>
            <div class="world_entry_form_control">
                <div><strong data-i18n="Error:">Error:</strong> ${escapeHtml(message)}</div>
                ${code ? `<div><strong data-i18n="Code:">Code:</strong> ${escapeHtml(code)}</div>` : ''}
            </div>
            ${rawResponse ? `
                <div class="world_entry_form_control">
                    <h4 data-i18n="Raw Summary Response">Raw Summary Response</h4>
                    <textarea id="stmb-summary-corrected-raw" class="text_pole" style="width:100%; min-height:220px; max-height:360px; white-space:pre; overflow:auto;">${escapeHtml(rawResponse)}</textarea>
                    <div class="buttons_block gap10px">
                        <button id="stmb-summary-copy-raw" class="menu_button" data-i18n="Copy Raw">Copy Raw</button>
                        <button id="stmb-summary-extract-fields" class="menu_button" data-i18n="Extract Title/Summary/Keywords">Extract Title/Summary/Keywords</button>
                        <button id="stmb-summary-fill-json" class="menu_button" data-i18n="Fill JSON">Fill JSON</button>
                        <button id="stmb-summary-apply-corrected-raw" class="menu_button" ${canApply ? '' : 'disabled'} data-i18n="Create Summary from corrected JSON">Create Summary from corrected JSON</button>
                    </div>
                    ${canApply ? '' : '<div class="opacity70p" data-i18n="Unable to apply corrected JSON because the original consolidation context is missing.">Unable to apply corrected JSON because the original consolidation context is missing.</div>'}
                </div>
                <div class="world_entry_form_control">
                    <h4 data-i18n="Extractable Fields">Extractable Fields</h4>
                    <div class="opacity70p" data-i18n="Use Extract to populate fields from the raw response, then Fill JSON to generate valid summary JSON.">Use Extract to populate fields from the raw response, then Fill JSON to generate valid summary JSON.</div>
                    <div class="world_entry_form_control">
                        <label for="stmb-summary-field-title" data-i18n="Title">Title</label>
                        <input id="stmb-summary-field-title" class="text_pole" style="width:100%" value="${escapeHtml(String(prefill?.title || ''))}">
                    </div>
                    <div class="world_entry_form_control">
                        <label for="stmb-summary-field-summary" data-i18n="Summary">Summary</label>
                        <textarea id="stmb-summary-field-summary" class="text_pole" style="width:100%; min-height:120px; white-space:pre-wrap;">${escapeHtml(String(prefill?.summary || ''))}</textarea>
                    </div>
                    <div class="world_entry_form_control">
                        <label for="stmb-summary-field-keywords" data-i18n="Keywords (one per line or comma-separated)">Keywords (one per line or comma-separated)</label>
                        <textarea id="stmb-summary-field-keywords" class="text_pole" style="width:100%; min-height:90px; white-space:pre-wrap;">${escapeHtml(Array.isArray(prefill?.keywords) ? prefill.keywords.join('\n') : '')}</textarea>
                    </div>
                </div>
                ${originalRawResponse && originalRawResponse !== rawResponse ? `
                    <details class="world_entry_form_control">
                        <summary class="opacity70p" data-i18n="Show original (pre-retry) response">Show original (pre-retry) response</summary>
                        <textarea class="text_pole" style="width:100%; min-height:160px; max-height:260px; white-space:pre; overflow:auto;">${escapeHtml(originalRawResponse)}</textarea>
                    </details>
                ` : ''}
            ` : '<div class="world_entry_form_control opacity70p" data-i18n="No raw response was captured.">No raw response was captured.</div>'}
        </div>
    `;

    safePlayMessageSound();
    const popup = new Popup(DOMPurify.sanitize(html), POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: translate('Close'),
    });

    const dlg = popup.dlg;
    const applyButton = dlg.querySelector('#stmb-summary-apply-corrected-raw');
    const closeButton = dlg.querySelector('.popup_button_cancel');
    let isApplying = false;

    dlg.querySelector('#stmb-summary-copy-raw')?.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(rawResponse);
            toastr.success(translate('Copied raw response'), 'STMB');
        } catch {
            toastr.error(translate('Copy failed'), 'STMB');
        }
    });
    dlg.querySelector('#stmb-summary-extract-fields')?.addEventListener('click', () => {
        const rawValue = String(dlg.querySelector('#stmb-summary-corrected-raw')?.value ?? rawResponse);
        const extracted = extractSummaryFieldsFromText(rawValue);
        dlg.querySelector('#stmb-summary-field-title').value = String(extracted.title || '');
        dlg.querySelector('#stmb-summary-field-summary').value = String(extracted.summary || '');
        dlg.querySelector('#stmb-summary-field-keywords').value = Array.isArray(extracted.keywords) ? extracted.keywords.join('\n') : '';
        if (!extracted.title && !extracted.summary && (!Array.isArray(extracted.keywords) || extracted.keywords.length === 0)) {
            toastr.warning(translate('Could not extract summary fields from the raw response'), 'STMB');
            return;
        }
        toastr.success(translate('Extracted fields from raw response'), 'STMB');
    });
    dlg.querySelector('#stmb-summary-fill-json')?.addEventListener('click', () => {
        const title = String(dlg.querySelector('#stmb-summary-field-title')?.value || '').trim();
        const summary = String(dlg.querySelector('#stmb-summary-field-summary')?.value || '').trim();
        const keywords = splitKeywords(dlg.querySelector('#stmb-summary-field-keywords')?.value || '');
        if (!title || !summary) {
            toastr.warning(translate('Title and Summary are required to build a summary.'), 'STMB');
            return;
        }

        const payload = {
            summaries: [{ title, summary, keywords, member_ids: [] }],
            unassigned_items: [],
        };
        const rawEl = dlg.querySelector('#stmb-summary-corrected-raw');
        if (rawEl) {
            rawEl.value = JSON.stringify(payload, null, 2);
        }
        toastr.success(translate('Filled JSON from fields'), 'STMB');
    });
    applyButton?.addEventListener('click', async () => {
        if (!canApply || isApplying) {
            return;
        }

        const correctedRaw = String(dlg.querySelector('#stmb-summary-corrected-raw')?.value ?? rawResponse);
        isApplying = true;
        applyButton.disabled = true;
        if (closeButton) {
            closeButton.disabled = true;
        }

        try {
            const applied = await onApply(correctedRaw);
            if (!applied) {
                return;
            }
            toastr.success(translate('Summary created from corrected JSON'), 'STMB');
            await popup.completeCancelled();
        } catch (applyError) {
            console.error('STMB manual summary repair failed', applyError);
            toastr.error(String(applyError?.message || 'Failed to create summary from corrected JSON'), 'STMB');
        } finally {
            if (popup.dlg?.open) {
                isApplying = false;
                applyButton.disabled = !canApply;
                if (closeButton) {
                    closeButton.disabled = false;
                }
            }
        }
    });

    void popup.show();
}
