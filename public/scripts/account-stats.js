import { getRequestHeaders } from '../script.js';
import { getCurrentLocale, t, translate } from './i18n.js';
import { Popup, POPUP_TYPE } from './popup.js';
import { renderTemplateAsync } from './templates.js';

const API = '/api/stats/report';
const PENDING_KEY = 'accountStatsPendingJob';
let status;
let statusError = '';
let submitError = '';
let submitting = false;
let refreshing = false;
let pollTimer;
let revision = 0;
let renderPanel;
let trackedJob = sessionStorage.getItem(PENDING_KEY);

function isPending(value) {
    return value?.state === 'queued' || value?.state === 'running';
}

function followStatus(next) {
    status = next;
    statusError = '';
    if (isPending(next)) {
        trackedJob = next.jobId;
        sessionStorage.setItem(PENDING_KEY, trackedJob);
    } else if (trackedJob) {
        if (next?.jobId === trackedJob && next.reportId === trackedJob) {
            toastr.success(t`Statistics report is ready. Click to download JSON.`, '', {
                onclick: () => { window.location.href = `${API}/download`; },
            });
        } else if (next?.jobId === trackedJob && next.state === 'failed') {
            toastr.error(t`Statistics report could not be generated.`);
        }
        trackedJob = null;
        sessionStorage.removeItem(PENDING_KEY);
    }
}

/** Schedules a status read while pending and refreshes eligibility when the cooldown ends. */
function updatePanel() {
    clearTimeout(pollTimer);
    renderPanel?.();
    if (trackedJob) {
        pollTimer = setTimeout(refreshStatus, statusError ? 15_000 : 4_000);
    } else if (renderPanel && statusError) {
        pollTimer = setTimeout(refreshStatus, 15_000);
    } else if (renderPanel && status?.nextEligibleAt > Date.now()) {
        pollTimer = setTimeout(updatePanel, status.nextEligibleAt - Date.now());
    }
}

async function refreshStatus() {
    if (refreshing || submitting) return;
    refreshing = true;
    const currentRevision = revision;
    try {
        const response = await fetch(`${API}/status`);
        if (response.status === 401 && currentRevision === revision) {
            followStatus(null);
        }
        if (!response.ok) throw new Error();
        const next = await response.json();
        if (currentRevision === revision) followStatus(next);
    } catch {
        if (currentRevision === revision) statusError = t`Statistics status is temporarily unavailable.`;
    } finally {
        refreshing = false;
        updatePanel();
    }
}

/** Resumes a pending report after a page reload. */
export function resumeAccountStats() {
    if (trackedJob) void refreshStatus();
}

/** Opens the account report controls and loads the latest saved snapshot on demand. */
export async function openAccountStats() {
    const result = await Promise.all([
        renderTemplateAsync('userStatsReport'),
        import(/* webpackChunkName: "account-stats-presentation" */ './account-stats-presentation.js'),
        import(/* webpackChunkName: "account-stats-dashboard" */ './account-stats-dashboard.js'),
    ]).catch(() => null);
    if (!result || !result[0]) {
        toastr.error(t`Statistics status is temporarily unavailable.`);
        return;
    }
    const [html, { createStatsSnapshot, createStatsFormatters, getStatsRange, selectStatsScope }, { createStatsDashboard }] = result;
    const template = $(html);
    const form = template.find('form').addBack('form').get(0);
    const { rangePreset, startDate, endDate, scope } = form.elements;
    const submit = form.querySelector('button[type="submit"]');
    const link = form.querySelector('.accountStatsDownload');
    const panelStatus = form.querySelector('.accountStatsStatus');
    const saved = form.querySelector('.accountStatsSaved');
    const scopeLabel = form.querySelector('.accountStatsScope');
    const retry = form.querySelector('.accountStatsRetry');
    const main = form.querySelector('.stats-main');
    const wrappedEntry = form.querySelector('.stats-wrapped-entry');
    const wrappedRoot = form.querySelector('.wrapped-container');
    const format = createStatsFormatters(getCurrentLocale());
    const dashboard = createStatsDashboard(form.querySelector('.stats-dashboard'), format);
    let wrapped;
    let openingWrapped = false;
    const popup = new Popup(template, POPUP_TYPE.TEXT, '', { large: true, allowVerticalScrolling: true, leftAlign: true, okButton: translate('Close') });
    const returnToDashboard = () => {
        wrapped?.close();
        main.hidden = false;
        (presentation.snapshot ? wrappedEntry : rangePreset).focus();
    };
    const drawSnapshot = () => {
        const { snapshot, state } = presentation;
        if (!wrappedRoot.hidden && !wrapped.matches(snapshot, scope.value)) returnToDashboard();
        scopeLabel.hidden = !snapshot;
        retry.hidden = state !== 'error';
        dashboard.update(snapshot, scope.value);
        const lines = [];
        if (snapshot) {
            const { range, generatedAt } = snapshot;
            const dates = range.startDate
                ? format.range(range.startDate, range.endDate)
                : translate('All time');
            const { totals, completeness, lorebooks } = selectStatsScope(snapshot, scope.value);
            lines.push(t`Saved report for ${dates} · Generated ${format.timestamp(generatedAt)}`);
            if (!completeness.chatsComplete) lines.push(t`Chat statistics are incomplete.`);
            if (!lorebooks.complete) lines.push(t`Lorebook statistics are incomplete.`);
            if (!totals.messages && completeness.chatsComplete) lines.push(t`No chat activity in this scope.`);
        }
        if (state === 'empty') lines.push(t`No saved statistics report yet.`);
        if (state === 'loading') lines.push(t`Loading saved statistics…`);
        if (state === 'error') lines.push(t`The saved statistics report could not be loaded.`);
        const message = lines.join(' ');
        if (saved.textContent !== message) saved.textContent = message;
    };
    const presentation = createStatsSnapshot(async signal => {
        const response = await fetch(`${API}/download`, { signal });
        if (response.status === 401 && !signal.aborted) {
            revision++;
            followStatus(null);
            statusError = t`Statistics status is temporarily unavailable.`;
            updatePanel();
        }
        if (!response.ok) throw new Error('Could not read statistics report');
        return response.json();
    }, drawSnapshot);
    wrappedEntry.addEventListener('click', async () => {
        const snapshot = presentation.snapshot;
        if (openingWrapped || !snapshot) return;
        const selectedScope = scope.value;
        const selectedScopeLabel = scope.selectedOptions[0].textContent;
        openingWrapped = true;
        wrappedEntry.setAttribute('aria-busy', 'true');
        try {
            if (!wrapped) {
                const { createStatsWrapped } = await import(/* webpackChunkName: "account-stats-wrapped" */ './account-stats-wrapped.js');
                if (!form.isConnected || !presentation.snapshot) return;
                wrapped = createStatsWrapped(wrappedRoot, {
                    format,
                    renderRankings: dashboard.renderRankings,
                    posterRows: dashboard.posterRows,
                    onReturn: returnToDashboard,
                    onExit: () => popup.completeAffirmative(),
                });
            }
            main.hidden = true;
            if (presentation.snapshot !== snapshot || selectedScope !== scope.value) {
                returnToDashboard();
                return;
            }
            wrapped.open(snapshot, selectedScope, selectedScopeLabel);
        } catch {
            returnToDashboard();
            toastr.error(t`Aikobots Wrapped could not be opened.`);
        } finally {
            openingWrapped = false;
            wrappedEntry.removeAttribute('aria-busy');
        }
    });
    const updateDates = () => {
        const isCustom = rangePreset.value === 'custom';
        form.querySelector('.accountStatsDates').hidden = !isCustom;
        startDate.disabled = !isCustom;
        endDate.disabled = !isCustom;
        endDate.min = startDate.value;
    };
    rangePreset.addEventListener('change', updateDates);
    startDate.addEventListener('change', updateDates);
    scope.addEventListener('change', drawSnapshot);
    retry.querySelector('button').addEventListener('click', async () => {
        await refreshStatus();
        if (renderPanel === draw) void presentation.sync(status?.reportId ?? null, status?.reportGeneratedAt, true);
    });
    updateDates();

    submitError = '';
    const draw = () => {
        const cooldown = status?.nextEligibleAt > Date.now();
        submit.disabled = submitting || !status || Boolean(statusError) || isPending(status) || cooldown;
        link.hidden = !status?.reportId;
        if (status !== undefined) void presentation.sync(status?.reportId ?? null, status?.reportGeneratedAt);
        let message = statusError || submitError;
        if (!message) {
            if (submitting || status?.state === 'queued') message = t`Statistics report queued.`;
            else if (status?.state === 'running') message = t`Generating statistics report…`;
            else if (status?.state === 'failed') message = t`Statistics report could not be generated.`;
        }
        if (cooldown && !isPending(status)) {
            message = [message, t`You can generate another report after ${format.timestamp(status.nextEligibleAt)}.`].filter(Boolean).join(' ');
        }
        panelStatus.textContent = message;
    };
    renderPanel = draw;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submitting = true;
        revision++;
        submitError = '';
        updatePanel();
        try {
            const range = rangePreset.value === 'custom'
                ? { startDate: startDate.value, endDate: endDate.value }
                : getStatsRange(rangePreset.value);
            const response = await fetch(API, {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({
                    ...range,
                    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    locale: format.locale,
                }),
            });
            if (response.ok || response.status === 429) followStatus(await response.json());
            else if (response.status === 400) submitError = t`Choose a valid date range.`;
            else throw new Error();
        } catch {
            submitError = t`Statistics report could not be started.`;
        } finally {
            submitting = false;
            updatePanel();
        }
    });
    draw();
    void refreshStatus();
    try {
        await popup.show();
    } finally {
        wrapped?.close();
        presentation.dispose();
        if (renderPanel === draw) renderPanel = null;
        updatePanel();
    }
}
