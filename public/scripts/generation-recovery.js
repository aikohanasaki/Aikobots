import { fetchGenerationResponse, readGenerationJson } from './generation-transport.js';

const STORAGE_KEY = 'aikobots.pending-generations.v2';
const LEGACY_STORAGE_KEY = 'aikobots.pending-generation.v1';
const CANCELLATION_KEY = 'aikobots.pending-generation-cancellations.v1';
const cancellationIntents = new Map();
const cancellationRequests = new Map();
const reportedCancellations = new Set();
const MAX_PENDING_AGE_MS = 7 * 24 * 60 * 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RECOVERABLE_TYPES = new Set(['normal', 'regenerate', 'continue', 'swipe']);

/** Immutable startup requests retained only in page memory; never serialize or log this map. */
export const pendingGenerationAdmissions = new Map();

function getDefaultStorage() {
    try {
        return globalThis.sessionStorage;
    } catch {
        return null;
    }
}

/** Validates and strips a content-free recovery record received from local or server storage. */
export function normalizePendingGeneration(value, now = Date.now(), { fromServer = false } = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }

    const generationId = String(value.generationId || '');
    const type = String(value.type || 'normal');
    const chatIdentity = value.chatIdentity;
    const createdAt = Number(value.createdAt);
    const anchorMessageUuid = String(value.anchorMessageUuid || '');
    const outputMessageUuid = String(value.outputMessageUuid || '');
    if (!UUID_PATTERN.test(generationId)
        || !chatIdentity || typeof chatIdentity !== 'object' || Array.isArray(chatIdentity)
        || !String(chatIdentity.chatId || '')
        || !UUID_PATTERN.test(anchorMessageUuid)
        || !RECOVERABLE_TYPES.has(type)
        || (['normal', 'regenerate'].includes(type) && !UUID_PATTERN.test(outputMessageUuid))
        || (!['normal', 'regenerate'].includes(type) && outputMessageUuid)
        || !Number.isFinite(createdAt) || createdAt <= 0 || (!fromServer && now - createdAt > MAX_PENDING_AGE_MS)) {
        return null;
    }

    const swipeTarget = value.swipeTarget && typeof value.swipeTarget === 'object'
        ? {
            messageId: Number(value.swipeTarget.messageId),
            swipeId: Number(value.swipeTarget.swipeId),
            swipeUuid: String(value.swipeTarget.swipeUuid || ''),
            previousSwipeId: Number(value.swipeTarget.previousSwipeId),
        }
        : null;
    if (swipeTarget && (!Number.isInteger(swipeTarget.messageId) || swipeTarget.messageId < 0
        || !Number.isInteger(swipeTarget.swipeId) || swipeTarget.swipeId < 0
        || !UUID_PATTERN.test(swipeTarget.swipeUuid)
        || !Number.isInteger(swipeTarget.previousSwipeId) || swipeTarget.previousSwipeId < 0)) {
        return null;
    }
    if ((type === 'swipe') !== Boolean(swipeTarget)) {
        return null;
    }

    return {
        generationId,
        type,
        chatIdentity: {
            groupId: String(chatIdentity.groupId || ''),
            characterId: String(chatIdentity.characterId || ''),
            characterAvatar: String(chatIdentity.characterAvatar || ''),
            chatId: String(chatIdentity.chatId),
        },
        anchorMessageUuid,
        outputMessageUuid,
        createdAt,
        startedAt: Number.isFinite(Number(value.startedAt)) ? Number(value.startedAt) : createdAt,
        stream: value.stream !== false,
        canMultiSwipe: Boolean(value.canMultiSwipe),
        ...(value.state === 'failed' && value.hasPartialReply === true ? { hasPartialReply: true } : {}),
        ...(typeof value.chatCompletionSource === 'string' && /^[a-z_]+$/.test(value.chatCompletionSource) ? { chatCompletionSource: value.chatCompletionSource } : {}),
        ...(value.model === null || (typeof value.model === 'string' && value.model.length <= 1024) ? { model: value.model } : {}),
        serverRequestId: typeof value.serverRequestId === 'string' ? value.serverRequestId : '',
        forceChid: value.forceChid !== null && value.forceChid !== undefined && Number.isInteger(Number(value.forceChid))
            ? Number(value.forceChid)
            : null,
        swipeTarget,
        ...(['queued', 'running', 'deferred', 'cancel_requested', 'completed', 'failed', 'cancelled'].includes(value.state) ? { state: value.state } : {}),
    };
}

/** Matches a recovery route by stable character avatar, with index fallback for legacy records only. */
export function isSameGenerationRecoveryChatIdentity(recoveryIdentity, currentIdentity) {
    if (!recoveryIdentity || !currentIdentity
        || recoveryIdentity.groupId !== currentIdentity.groupId
        || recoveryIdentity.chatId !== currentIdentity.chatId) {
        return false;
    }
    if (recoveryIdentity.groupId) {
        return true;
    }
    return recoveryIdentity.characterAvatar
        ? recoveryIdentity.characterAvatar === currentIdentity.characterAvatar
        : recoveryIdentity.characterId === currentIdentity.characterId;
}

/** Returns whether a recovery job has reached a terminal state with no output left to apply. */
export function isTerminalGenerationRecovery(record) {
    return (record?.state === 'failed' && !record.hasPartialReply) || record?.state === 'cancelled';
}

/** Finds older failed recoveries superseded by a successful chat mutation. */
export function getSupersededFailedGenerationIds(successfulRecovery, recoveries = []) {
    if (!successfulRecovery?.chatIdentity) {
        return [];
    }
    // A stale copy of the same job can omit the partial reply flag.
    const partialIds = new Set(recoveries.filter(job => job?.hasPartialReply === true).map(job => job.generationId));
    return recoveries
        .filter(recovery => recovery?.state === 'failed'
            && !partialIds.has(recovery.generationId)
            && recovery.generationId !== successfulRecovery.generationId
            && Number(recovery.createdAt) <= Number(successfulRecovery.createdAt)
            && isSameGenerationRecoveryChatIdentity(recovery.chatIdentity, successfulRecovery.chatIdentity))
        .map(recovery => recovery.generationId);
}

/** Returns every valid pending generation, migrating the legacy single record once. */
export function listPendingGenerations(storage = getDefaultStorage(), now = Date.now()) {
    if (!storage) {
        return [];
    }

    try {
        let values = [];
        const raw = storage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            values = Array.isArray(parsed?.jobs) ? parsed.jobs : [];
        } else {
            const legacyRaw = storage.getItem(LEGACY_STORAGE_KEY);
            if (legacyRaw) {
                values = [JSON.parse(legacyRaw)];
            }
        }
        const normalized = values.map(value => normalizePendingGeneration(value, now)).filter(Boolean);
        storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, jobs: normalized }));
        storage.removeItem(LEGACY_STORAGE_KEY);
        return normalized;
    } catch {
        try {
            storage.removeItem(STORAGE_KEY);
            storage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
            // Storage is unavailable; there is nothing recoverable to return.
        }
        return [];
    }
}

/** Stores or updates one content-free page-reload-resumable generation. */
export function savePendingGeneration(value, storage = getDefaultStorage()) {
    if (!storage) {
        return null;
    }

    const normalized = normalizePendingGeneration(value);
    if (!normalized) {
        return null;
    }

    try {
        const pending = listPendingGenerations(storage);
        // A worker returning an older recovery record can omit the locally captured model.
        if (normalized.model === undefined) {
            const previous = pending.find(job => job.generationId === normalized.generationId);
            if (previous?.model !== undefined && previous.chatCompletionSource === normalized.chatCompletionSource
                && previous.anchorMessageUuid === normalized.anchorMessageUuid
                && isSameGenerationRecoveryChatIdentity(previous.chatIdentity, normalized.chatIdentity)) {
                normalized.model = previous.model;
            }
        }
        const jobs = pending.filter(job => job.generationId !== normalized.generationId);
        jobs.push(normalized);
        jobs.sort((left, right) => left.createdAt - right.createdAt || left.generationId.localeCompare(right.generationId));
        storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, jobs }));
        return normalized;
    } catch {
        return null;
    }
}

/** Persists an admitted detached job before exposing it to foreground navigation. */
export function recordGenerationAdmission(value, onGenerationReady, storage = getDefaultStorage()) {
    const normalized = savePendingGeneration(value, storage);
    if (normalized) {
        onGenerationReady?.(normalized.generationId);
    }
    return normalized;
}

/** Returns the oldest valid pending generation for compatibility with single-job callers. */
export function getPendingGeneration(storage = getDefaultStorage(), now = Date.now()) {
    return listPendingGenerations(storage, now)[0] || null;
}

/** Clears the pending generation when it still belongs to the supplied job ID. */
export function clearPendingGeneration(generationId = null, storage = getDefaultStorage()) {
    if (generationId) pendingGenerationAdmissions.delete(generationId);
    else pendingGenerationAdmissions.clear();
    if (!storage) {
        return;
    }

    try {
        if (generationId) {
            const jobs = listPendingGenerations(storage).filter(job => job.generationId !== generationId);
            storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, jobs }));
        } else {
            storage.removeItem(STORAGE_KEY);
            storage.removeItem(LEGACY_STORAGE_KEY);
        }
    } catch {
        // Storage is best-effort; generation cancellation and chat writes remain authoritative.
    }
}

/** Returns cancelled or cancellation-pending IDs, including confirmations that suppress stale discovery. */
export function listPendingGenerationCancellations(storage = getDefaultStorage()) {
    try {
        const records = JSON.parse(storage?.getItem(CANCELLATION_KEY) || '[]');
        for (const record of Array.isArray(records) ? records : []) {
            if (record?.intent === 'release') continue;
            if (UUID_PATTERN.test(record?.id) && Number.isFinite(record?.createdAt)) {
                const previous = cancellationIntents.get(record.id);
                if (previous?.intent === 'user_stop' && record.intent !== 'user_stop') continue;
                cancellationIntents.set(record.id, {
                    intent: ['user_stop', 'discard'].includes(record.intent) ? record.intent : 'automatic_abort',
                    createdAt: record.createdAt,
                    confirmed: cancellationIntents.get(record.id)?.confirmed === true || record.confirmed === true,
                });
            }
        }
    } catch {
        // Keep in-memory intents if browser storage is unavailable.
    }
    for (const [id, intent] of cancellationIntents) {
        if (Date.now() - intent.createdAt > MAX_PENDING_AGE_MS) cancellationIntents.delete(id);
    }
    return [...cancellationIntents.keys()];
}

/** Persists only job IDs and timestamps; cancellation never stores prompt contents. */
function persistCancellationIntents(storage) {
    try {
        storage?.setItem(CANCELLATION_KEY, JSON.stringify([...cancellationIntents].map(([id, intent]) => ({ id, ...intent }))));
    } catch {
        // Retry from memory while this page remains open.
    }
}

/** One explicit lookup shared by the recovery notice and the account panel. */
export async function checkGenerationResponse(id, headers) {
    const result = await fetchGenerationResponse(`/api/backends/chat-completions/generations/${encodeURIComponent(id)}/check`,
        { method: 'POST', headers }, { timeoutMs: 35_000 });
    if (!result.ok) throw new Error('Generation check unavailable.');
}

/** Translate only known, content-free provider states. */
export function googleRecoveryMessage(google, t) {
    switch (google?.status) {
        case 'submission_unconfirmed': return t`Google may still be generating. Check Google AI Studio if project logs are available. Missing logs do not prove the job stopped. Release the slot in My Generation Jobs.`;
        case 'requires_action': return t`Google requires additional input.`;
        case 'unavailable': return t`The original Google credential is unavailable.`;
        case 'mismatch': return t`Google output does not match the saved reply.`;
        case 'lookup_failed': return t`Google status could not be verified.`;
        case 'unverified':
        case 'stopping': return t`Google has not confirmed cancellation. Check My Generation Jobs.`;
        default: return '';
    }
}

/** Release is a single confirmed action. Only a status read may follow uncertain delivery. */
async function releaseGenerationSlot(id, getHeaders, fetchImpl, storage) {
    const url = `/api/backends/chat-completions/generations/${id}`;
    let job;
    try {
        const response = await fetchImpl(url + '/cancel', {
            method: 'POST', headers: getHeaders(), body: JSON.stringify({ intent: 'release' }), signal: AbortSignal.timeout(10_000),
        });
        if (response.ok) job = await readGenerationJson(response);
    } catch { /* The server may have committed before the response was lost. */ }
    if (job?.id !== id || job.google?.status !== 'locally_released') {
        try {
            const response = await fetchGenerationResponse(url, { headers: getHeaders() }, { fetchImpl });
            if (!response.ok) return false;
            job = await readGenerationJson(response);
        } catch { return false; }
    }
    if (job?.id !== id || job.state !== 'cancelled' || job.google?.status !== 'locally_released') return false;
    pendingGenerationAdmissions.delete(id);
    cancellationIntents.set(id, { intent: 'user_stop', confirmed: true, createdAt: Date.now() });
    persistCancellationIntents(storage);
    clearPendingGeneration(id, storage);
    return true;
}

/** Retains cancellation and recovery until the server confirms a durable cancellation or terminal state. */
export function cancelGenerationWithConfirmation(generationId, { getHeaders, fetchImpl = fetch, storage = getDefaultStorage(), reason, t, notify, intent } = {}) {
    if (!UUID_PATTERN.test(generationId)) return Promise.resolve(false);
    if (intent === 'release') {
        const key = generationId + '/release';
        if (cancellationRequests.has(key)) return cancellationRequests.get(key);
        const release = releaseGenerationSlot(generationId, getHeaders, fetchImpl, storage);
        cancellationRequests.set(key, release);
        void release.finally(() => cancellationRequests.delete(key));
        return release;
    }
    pendingGenerationAdmissions.delete(generationId);
    if (reason !== undefined) reportGenerationCancellation(generationId, reason, { t, notify });
    listPendingGenerationCancellations(storage);
    const previous = cancellationIntents.get(generationId);
    intent ??= reason?.generationCancellationCode === 'USER_STOP' ? 'user_stop' : previous?.intent ?? 'automatic_abort';
    if (previous?.intent === 'user_stop' && intent === 'automatic_abort') intent = 'user_stop';
    if (previous?.confirmed && previous.intent === intent) return Promise.resolve(true);
    const requestKey = generationId + '/' + intent;
    if (cancellationRequests.has(requestKey)) return cancellationRequests.get(requestKey);
    cancellationIntents.set(generationId, { createdAt: Date.now(), confirmed: false, intent });
    persistCancellationIntents(storage);
    const request = (async () => {
        try {
            const response = await fetchImpl(`/api/backends/chat-completions/generations/${generationId}/cancel`, {
                method: 'POST', headers: getHeaders(), body: JSON.stringify({ intent }), signal: AbortSignal.timeout(10_000),
            });
            if (!response.ok) return false;
            const result = await response.json();
            if (result?.id !== generationId || cancellationIntents.get(generationId)?.intent !== intent
                || cancellationIntents.get(generationId)?.confirmed) return false;
            if (result.ignored) {
                cancellationIntents.delete(generationId);
                persistCancellationIntents(storage);
                return false;
            }
            if (result?.google?.managed && (['cancel_requested', 'deferred'].includes(result.state) || result.google.status === 'unverified')) {
                if (t) (notify ?? toastr.warning)(googleRecoveryMessage(result.google, t) || t`Google has not confirmed cancellation. Check My Generation Jobs.`);
                return false;
            }
            if (!['cancelled', 'cancel_requested', 'completed', 'failed'].includes(result.state)) return false;
            if (result.google?.managed && result.state === 'cancelled' && t) {
                if (result.google.status === 'cancelled') (notify ?? toastr.info)(t`Google confirmed cancellation.`);
                else if (result.google.status === 'locally_released') (notify ?? toastr.info)(t`Slot released locally. Google may still be generating and billing.`);
                else if (result.google.status === 'ended') (notify ?? toastr.info)(t`Google had already finished.`);
                else (notify ?? toastr.warning)(t`Google has not confirmed cancellation. Check My Generation Jobs.`);
            }
            cancellationIntents.set(generationId, { createdAt: Date.now(), confirmed: true, intent });
            persistCancellationIntents(storage);
            clearPendingGeneration(generationId, storage);
            return true;
        } catch {
            return false;
        }
    })();
    cancellationRequests.set(requestKey, request);
    void request.finally(() => cancellationRequests.delete(requestKey));
    return request;
}

/** Reports a fixed cancellation or uncertain-start diagnostic once per generation in this page. */
export function reportGenerationCancellation(generationId, reason, { t, notify = (message, title, options) => globalThis.toastr.error(message, title, options) }) {
    if (reason?.generationParked || reason?.generationCancellationCode === 'USER_STOP') return null;
    let code = reason?.generationCancellationCode;
    let message;
    switch (code) {
        case 'START_INVALID_REPLY': message = t`Aikobots’ generation-start confirmation could not be read. The job may still be running. Reload this chat to recover.`; break;
        case 'START_TIMEOUT':
        case 'START_CONNECTION':
        case 'START_HTTP_408':
        case 'START_HTTP_5XX':
        case 'START_NOT_ADMITTED': message = t`Aikobots did not confirm acceptance of the generation snapshot. The job may still be running. Reload this chat to recover.`; break;
        case 'START_REVISION_MISMATCH': message = t`The generation-start confirmation referenced a different chat revision. Cancellation requested.`; break;
        case 'START_ID_MISMATCH': message = t`The generation-start confirmation referenced a different generation. Cancellation requested.`; break;
        case 'RECOVERY_ANCHOR_CHANGED': message = t`The saved recovery anchor no longer matches the last chat message. Cancellation requested.`; break;
        case 'RECOVERY_SWIPE_CHANGED': message = t`The saved recovery swipe target no longer matches its anchor message. Cancellation requested.`; break;
        case 'SESSION_LOCKED': message = t`This tab became read-only during generation. Cancellation requested.`; break;
        case 'SCRIPT_STOP': message = t`A script requested that generation stop. Cancellation requested.`; break;
        default:
            code = 'APPLICATION_ABORT';
            message = t`The application aborted generation without a specific cancellation reason. Cancellation requested.`;
    }
    const recoveryPending = ['START_TIMEOUT', 'START_CONNECTION', 'START_HTTP_408', 'START_HTTP_5XX', 'START_INVALID_REPLY', 'START_NOT_ADMITTED'].includes(code);
    const referenceId = recoveryPending && UUID_PATTERN.test(generationId) ? generationId : '';
    const error = Object.assign(new Error(`[${code}] ${message}`), {
        generationCancellationCode: code,
        generationCancellationReported: true,
        ...(recoveryPending ? { generationRecoveryAvailable: true, generationId } : {}),
    });
    if (!reportedCancellations.has(generationId)) {
        reportedCancellations.add(generationId);
        const notice = notify(error.message, recoveryPending ? t`Generation recovery pending` : t`Generation cancellation requested`, {
            timeOut: referenceId ? 0 : 10000,
            extendedTimeOut: referenceId ? 0 : 20000,
            closeButton: true,
            tapToDismiss: !referenceId,
        });
        if (referenceId && notice) {
            const label = document.createElement('label');
            label.textContent = t`Reference ID (select and copy)`;
            const input = document.createElement('input');
            input.className = 'text_pole';
            input.type = 'text';
            input.readOnly = true;
            input.value = referenceId;
            input.addEventListener('click', () => input.select());
            label.append(input);
            notice.find('.toast-message').append(label);
        }
    }
    return error;
}
