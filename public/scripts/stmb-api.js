import { extractMessageFromData, getRequestHeaders, queueAcknowledgedChatRevisionRequest } from '../script.js';
import { getStreamingReply } from './openai.js';
import EventSourceStream from './sse-stream.js';
import { parseStructuredMemoryResponse } from './stmb-core.js';
import { parseSummaryJsonResponse } from './stmb-summary.js';
import { consumeChatCompletionStream } from './chat-completion-stream.js';
import { applyStmbRequestTransport } from './stmb-request-transport.js';
import { translate } from './i18n.js';
import { createAikobotsUuid } from './chat-identities.js';

const STMB_RATE_LIMIT_RETRY_DELAYS_MS = [3000, 8000];
const stmbGenerationCooldowns = new Map();

/** Localizes STMB save/history failures without exposing entry metadata in the UI. */
export function localizeSidePromptHistoryError(error) {
    if (error?.type === 'StmbConsolidationSourceChanged') error.message = translate('Consolidation sources changed. Open Pending Actions in Memory Books to review and save the generated summaries.');
    if (error?.type === 'StmbSourceChanged') error.message = translate('Consolidation sources changed. Review the current lorebook before starting a new consolidation.');
    if (error?.type === 'StmbConsolidationCommitConflict') error.message = translate('Consolidation recovery requires review. Reload the lorebook and review saved summaries before starting again.');
    if (error?.type === 'StmbConsolidationCommitFailed') error.message = translate('Consolidation could not be saved.');
    if (error?.type === 'StmbSidePromptHistoryConflict') error.message = translate('Side-prompt history is ambiguous. No changes were saved.');
    if (error?.type === 'StmbSidePromptHistoryInvalid') error.message = translate('Invalid side-prompt history request.');
    return error;
}

/** Lists content-free durable STMB operations for one chat. */
export function getStmbOperations(chatRef) { return postStmb('operations', { chatRef }); }

/** Account-scoped job requests. Review content is retrieved separately from the list. */
export function requestStmbJob(action, payload = {}) { return postStmb('jobs/' + action, payload); }

/** Lists or resolves an accepted ordinary-book consolidation without generating it again. */
export function resolveStmbConsolidationRecovery(action = 'list', id = null, reviewToken = null) {
    return postStmb('consolidation-recovery', { action, ...(id ? { id } : {}), ...(reviewToken ? { reviewToken } : {}) });
}

/** Captures the source and marker before generation begins. */
export function prepareStmbOperation(payload) { return postStmb('operations', { ...payload, action: 'prepare' }); }

/** Cancels only work the server can prove has not begun writing, including after a chat switch. */
export function cancelUnstartedStmbOperation(chatRef, id) { return postStmb('operations', { chatRef, id, action: 'cancel-unstarted' }); }

/** Create and bind a book in the original chat, even if navigation wins the race. */
export async function bindStmbLorebook(payload, isCurrent, onAcknowledged) {
    const result = await dispatchStmbOperation('operations', { ...payload, action: 'bind' }, { isCurrent, onAcknowledged });
    if (result.responseData?.operation?.kind !== 'binding' || result.responseData.operation.state !== 'applied') {
        throw new Error(getStmbRecoveryErrorMessage(result.errorData?.error));
    }
    return { ...result.responseData, requiresChatReload: result.outcome === 'saved_requires_sync' };
}

/** Resolves progress in the same acknowledged revision queue as other chat mutations. */
export async function resolveStmbOperation(chatRef, id, action = 'retry', isCurrent = () => true, onAcknowledged = null) {
    const result = await dispatchStmbOperation('operations', { chatRef, id, action }, { isCurrent, onAcknowledged });
    if (result.outcome === 'saved_requires_sync') return { ...result.responseData, requiresChatReload: true };
    if (result.outcome && !['saved', 'failed'].includes(result.outcome)) {
        const code = 'StmbRecoveryRevisionChanged';
        throw Object.assign(new Error(getStmbRecoveryErrorMessage({ code })), { code });
    }
    if (!result.response.ok) {
        const error = result.errorData?.error;
        throw Object.assign(new Error('Memory Books recovery could not complete.'), {
            code: error?.code, type: error?.type, status: result.response.status,
        });
    }
    return result.responseData;
}

/** Only the original view can supply a revision or mirror the acknowledgement. */
async function dispatchStmbOperation(path, payload, { signal, isCurrent = () => true, onAcknowledged, onSaved }) {
    const detached = async () => {
        const operationId = createAikobotsUuid();
        if (signal?.aborted) throw new DOMException('Generation canceled', 'AbortError');
        const response = await fetch(`/api/stmb/${path}`, {
            method: 'POST', headers: getRequestHeaders(),
            body: JSON.stringify({ ...payload, operation_id: operationId }),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) return { response, errorData: data };
        if (!Number.isSafeInteger(data?.chat_revision) || (payload.operation && data.operation?.id !== payload.operation.id)) {
            return { outcome: 'uncertain' };
        }
        onSaved?.(data);
        return { outcome: 'saved_requires_sync', responseData: data };
    };
    if (!isCurrent()) return detached();
    let dispatched = false;
    let acknowledged = false;
    const result = await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId, saveSessionId }) => {
        if (signal?.aborted) throw new DOMException('Generation canceled', 'AbortError');
        if (!isCurrent()) return null;
        dispatched = true;
        return {
            url: `/api/stmb/${path}`,
            body: { ...payload, base_revision: baseRevision, operation_id: operationId, save_session_id: saveSessionId },
            onAcknowledged: (data, { baseRevision }) => {
                acknowledged = true;
                onSaved?.(data);
                let current = isCurrent() && (data.chat_revision === baseRevision || (data.previous_revision === baseRevision && data.chat_revision === baseRevision + 1));
                if (current && data.chat_revision !== baseRevision) current = onAcknowledged?.(data) !== false;
                data.requiresChatReload = !current;
                return current;
            },
        };
    });
    if (!acknowledged && result.outcome === 'saved_requires_sync' && result.responseData?.operation?.id === payload.operation?.id) {
        onSaved?.(result.responseData);
    }
    if (!dispatched && result.outcome === 'blocked' && !isCurrent()) return detached();
    return result;
}

/** Maps recovery failures to localized guidance without displaying server text or entry metadata. */
export function getStmbRecoveryErrorMessage(error) {
    switch (error?.code) {
        case 'StmbRecoveryViewStaleAfterSave':
            return translate('The memory was saved, but this chat view is out of date. Reopen the chat before continuing.');
        case 'StmbRecoveryRevisionChanged':
            return translate('The chat has a newer saved version. Reopen the chat, then retry the pending operation.');
        case 'StmbRecoverySourceChanged':
            return translate('The source messages were changed, removed, or moved. This operation cannot safely resume. Review the current memories before discarding the pending operation and generating again.');
        case 'StmbRecoveryProgressChanged':
            return translate('Memory progress or message-deletion history changed after this operation began. Review the current memories and processed-message marker before discarding the pending operation.');
        case 'StmbRecoveryOperationMissing':
            return translate('This pending operation no longer exists. Reopen pending operations to refresh the list.');
        case 'StmbRecoverySavedEntriesChanged':
            return translate('The saved memory entries are missing, changed, or incomplete. Retry cannot safely recreate them. Review the current memories before discarding the pending operation.');
        case 'StmbRecoveryOwnershipUnclear':
            return translate('Rollback cannot safely identify the memories and summaries affected by the deletion. Review them manually before discarding the pending operation.');
        case 'StmbRecoverySnapshotUnavailable':
            return translate('A Side Prompt has no usable restoration snapshot. Restore it manually if needed, then discard the pending operation.');
        case 'StmbRecoverySidePromptChanged':
            return translate('A Side Prompt was edited after its saved update. Rollback stopped to avoid overwriting those edits. Review it before discarding the pending operation.');
        case 'StmbRecoveryBookChanged':
            return translate('A lorebook changed after rollback began. Recovery stopped to avoid overwriting newer edits. Review the current memories before discarding the pending operation.');
    }
    switch (error?.type) {
        case 'LorebookCheckoutRequired':
            return translate('A required lorebook must be checked out before recovery can continue. Check it out, then retry.');
        case 'LorebookNotFound':
        case 'LorebookAccessDenied':
            return translate('A required lorebook is unavailable or you do not have access. Check your lorebook access before retrying.');
    }
    return translate('Recovery did not finish. Reopen the chat and retry. If it fails again, contact an administrator. Some steps may already be saved; Discard only abandons the remaining work.');
}

async function postStmb(path, payload) {
    const response = await fetch(`/api/stmb/${path}`, {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const message = data?.error?.message || `STMB request failed: ${response.status}`;
        const error = new Error(message);
        if (data?.error && typeof data.error === 'object') {
            Object.assign(error, data.error);
        }
        throw localizeSidePromptHistoryError(error);
    }

    return data;
}

export async function saveStmbMemoryEntry(payload, options = {}) {
    if (payload.operation) return saveStmbOperation('save-memory', payload, options);
    const { signal = null } = options;
    return signal ? postStmbWithSignal('save-memory', payload, signal) : postStmb('save-memory', payload);
}

/**
 * Atomically saves one group memory and its character-lorebook copies.
 * @param {object} payload Validated group-memory request payload.
 * @param {{signal?: AbortSignal|null}} [options] Request options.
 * @returns {Promise<object>}
 */
export async function saveStmbGroupMemoryEntries(payload, options = {}) {
    if (payload.operation) return saveStmbOperation('save-group-memory', payload, options);
    const { signal = null } = options;
    return signal ? postStmbWithSignal('save-group-memory', payload, signal) : postStmb('save-group-memory', payload);
}

/** A dispatched memory write is acknowledged even if generation is canceled while saving. */
async function saveStmbOperation(path, payload, { signal, isCurrent, onAcknowledged, onSaved } = {}) {
    const result = await dispatchStmbOperation(path, payload, { signal, isCurrent, onAcknowledged, onSaved });
    if (result.outcome === 'saved_requires_sync') {
        if (!result.responseData?.operation || result.responseData.operation.id !== payload.operation.id) {
            throw new Error(getStmbRecoveryErrorMessage({ code: 'StmbRecoveryRevisionChanged' }));
        }
        return { ...result.responseData, requiresChatReload: true };
    }
    if (result.outcome && !['saved', 'failed'].includes(result.outcome)) {
        const code = 'StmbRecoveryRevisionChanged';
        throw Object.assign(new Error(getStmbRecoveryErrorMessage({ code })), { code });
    }
    if (!result.response.ok) {
        const error = result.errorData?.error;
        throw Object.assign(new Error(getStmbRecoveryErrorMessage(error)), { code: error?.code, type: error?.type, status: result.response.status });
    }
    return result.responseData;
}

/**
 * Merges manual-group character filters into target STLO metadata.
 * @param {object} payload Lorebook targets and character names.
 * @param {{signal?: AbortSignal|null}} [options] Request options.
 * @returns {Promise<{ok:boolean, updatedCount:number}>}
 */
export async function syncStmbGroupStloMetadata(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('sync-group-stlo', payload, signal) : postStmb('sync-group-stlo', payload);
}

export async function getStmbChatRangeInfo(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('chat-range-info', payload, signal) : postStmb('chat-range-info', payload);
}

export async function captureStmbScene(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('capture-scene', payload, signal) : postStmb('capture-scene', payload);
}

export async function generateStmbMemory(payload, options = {}) {
    const { signal = null, onRateLimitWait = null } = options;
    const providerResponse = await generateStmbProviderResponse(payload, signal, onRateLimitWait);

    try {
        return {
            ok: true,
            memory: parseStructuredMemoryResponse(providerResponse),
            providerResponse,
        };
    } catch (error) {
        throw decorateStmbParseError(error, providerResponse);
    }
}

export async function generateStmbSummary(payload, options = {}) {
    const { signal = null, onRateLimitWait = null, responseShape = 'summary' } = options;
    const providerResponse = await generateStmbProviderResponse(payload, signal, onRateLimitWait);

    try {
        return {
            ok: true,
            parsed: parseSummaryJsonResponse(providerResponse, { responseShape }),
            providerResponse,
        };
    } catch (error) {
        throw decorateStmbParseError(error, providerResponse);
    }
}

export async function generateStmbText(payload, options = {}) {
    const { signal = null, onRateLimitWait = null } = options;
    const providerResponse = await generateStmbProviderResponse(payload, signal, onRateLimitWait);
    return {
        ok: true,
        text: extractProviderText(providerResponse),
        providerResponse,
    };
}

export async function commitStmbSummaries(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('commit-summaries', payload, signal) : postStmb('commit-summaries', payload);
}

/**
 * Atomically replaces one eligible ordinary-user memory entry.
 * @param {object} payload Regeneration replacement and optimistic-lock data.
 * @param {{signal?: AbortSignal|null}} [options] Request options.
 * @returns {Promise<object>}
 */
export async function regenerateStmbEntry(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('regenerate-entry', payload, signal) : postStmb('regenerate-entry', payload);
}

export async function upsertStmbEntryByTitle(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('upsert-entry-by-title', payload, signal) : postStmb('upsert-entry-by-title', payload);
}

export async function createStmbEntry(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('create-entry', payload, signal) : postStmb('create-entry', payload);
}

/** Saves a combined Clip and optional source disabling in one server transaction. */
export async function combineStmbClips(payload) {
    return postStmb('combine-clips', payload);
}

export async function updateStmbEntryByUid(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('update-entry-by-uid', payload, signal) : postStmb('update-entry-by-uid', payload);
}

export async function upsertStmbEntriesBatch(payload, options = {}) {
    const { signal = null } = options;
    return signal ? postStmbWithSignal('upsert-entries-batch', payload, signal) : postStmb('upsert-entries-batch', payload);
}

export async function listStmbContextSettings() {
    return postStmb('context-settings/list', {});
}

export async function listStmbContextSourceEntries() {
    return postStmb('context-settings/owned-entries', {});
}

export async function getStmbContextSetting(key) {
    return postStmb('context-settings/get', { key });
}

export async function upsertStmbContextSetting(setting) {
    return postStmb('context-settings/upsert', { setting });
}

export async function duplicateStmbContextSetting(key) {
    return postStmb('context-settings/duplicate', { key });
}

export async function deleteStmbContextSetting(key) {
    return postStmb('context-settings/delete', { key });
}

export async function resolveStmbContextSetting(key) {
    return postStmb('context-settings/resolve', { key });
}

export async function migrateStmbContextSettingsLorebookReference(payload) {
    return postStmb('context-settings/migrate-lorebook-reference', payload);
}

async function postStmbWithSignal(path, payload, signal) {
    const response = await fetch(`/api/stmb/${path}`, {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(payload),
        signal,
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const message = data?.error?.message || `STMB request failed: ${response.status}`;
        const error = new Error(message);
        if (data?.error && typeof data.error === 'object') {
            Object.assign(error, data.error);
        }
        throw localizeSidePromptHistoryError(error);
    }

    return data;
}

async function generateStmbProviderResponse(payload, signal = null, onRateLimitWait = null) {
    const generateData = payload?.generateData;
    if (!generateData || typeof generateData !== 'object') {
        throw new Error('generateData is required.');
    }

    const requestBody = applyStmbRequestTransport(generateData);
    const providerKey = getStmbProviderKey(requestBody);

    for (let attempt = 0; attempt <= STMB_RATE_LIMIT_RETRY_DELAYS_MS.length; attempt++) {
        await waitForStmbProviderCooldown(providerKey, signal, onRateLimitWait);

        try {
            return requestBody.stream === true
                ? await sendStmbStreamingRequest(requestBody, signal)
                : await sendStmbNonStreamingRequest(requestBody, signal);
        } catch (error) {
            const normalized = normalizeStmbClientError(error);
            if (!isStmbRateLimitError(normalized) || attempt >= STMB_RATE_LIMIT_RETRY_DELAYS_MS.length) {
                throw normalized;
            }

            const retryDelayMs = getStmbRetryDelayMs(normalized, attempt);
            const activeCooldown = stmbGenerationCooldowns.get(providerKey);
            const cooldownUntil = Math.max(
                Date.now() + retryDelayMs,
                Number(activeCooldown?.until || 0),
            );
            stmbGenerationCooldowns.set(providerKey, { until: cooldownUntil });
        }
    }

    throw new Error('STMB generation failed.');
}

async function sendStmbStreamingRequest(requestBody, signal = null) {
    const response = await fetch('/api/backends/chat-completions/generate', {
        method: 'POST',
        headers: getRequestHeaders(),
        cache: 'no-cache',
        body: JSON.stringify(requestBody),
        signal,
    });

    if (!response.ok) {
        const text = await response.text();
        throw createStmbStreamingError(response, safeJsonParse(text), `Got response status ${response.status}`);
    }

    if (!response.body) {
        throw new Error('STMB streaming response body is missing.');
    }

    const { text, state, lastChunk } = await consumeChatCompletionStream(response, {
        createEventStream: () => new EventSourceStream(),
        createState: () => ({ reasoning: '', image: '' }),
        getReply: (parsed, streamState) => getStreamingReply(parsed, streamState, {
            chatCompletionSource: requestBody.chat_completion_source,
            overrideShowThoughts: false,
        }),
        allowSwipe: () => false,
        handleChunkError: parsed => getStmbStreamingChunkError(response, parsed),
        handleChunk: parsed => {
            if (Array.isArray(parsed?.choices) && parsed?.choices?.[0]?.index > 0) {
                return { skip: true };
            }
        },
    });
    return buildStmbStreamingResponse(text, lastChunk, state, requestBody);
}

async function sendStmbNonStreamingRequest(requestBody, signal = null) {
    const response = await fetch('/api/backends/chat-completions/generate', {
        method: 'POST',
        headers: getRequestHeaders(),
        cache: 'no-cache',
        body: JSON.stringify({ ...requestBody, stream: false }),
        signal,
    });

    const text = await response.text();
    const data = safeJsonParse(text);
    if (!response.ok) {
        throw createStmbStreamingError(response, data, `Got response status ${response.status}`);
    }

    return data ?? buildStmbStreamingResponse(text, null, null, requestBody);
}

function safeJsonParse(value) {
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}

function getStmbStreamingChunkError(response, data) {
    if (!data || typeof data !== 'object') {
        return null;
    }
    if (data.error || data.message || data.detail) {
        return createStmbStreamingError(response, data);
    }
    return null;
}

function createStmbStreamingError(response, data = null, fallbackMessage = null) {
    const message = String(
        data?.error?.message
        || data?.message
        || data?.detail?.error?.message
        || fallbackMessage
        || response?.statusText
        || 'STMB generation failed.',
    );

    const error = new Error(message);
    if (data && typeof data === 'object') {
        Object.assign(error, data);
        if (data.error && typeof data.error === 'object') {
            Object.assign(error, data.error);
        }
        if (data.detail && typeof data.detail === 'object') {
            Object.assign(error, data.detail);
        }
        if (data.detail?.error && typeof data.detail.error === 'object') {
            Object.assign(error, data.detail.error);
        }
    }

    const responseStatus = Number(response?.status || 0);
    if (responseStatus >= 400) {
        if (!Number.isFinite(Number(error.status))) {
            error.status = responseStatus;
        }
        if (!Number.isFinite(Number(error.upstream_status))) {
            error.upstream_status = responseStatus;
        }
        if (!error.code && responseStatus === 429) {
            error.code = '429';
        }
    }

    const retryAfterMs = getStmbRetryAfterMs(response, data);
    if (retryAfterMs > 0 && !Number.isFinite(Number(error.retry_after_ms))) {
        error.retry_after_ms = retryAfterMs;
    }

    return error;
}

function getStmbRetryAfterMs(response, data = null) {
    const parsedRetryAfterMs = Number(
        data?.retry_after_ms
        ?? data?.error?.retry_after_ms
        ?? data?.detail?.retry_after_ms
        ?? data?.detail?.error?.retry_after_ms,
    );
    if (Number.isFinite(parsedRetryAfterMs) && parsedRetryAfterMs > 0) {
        return parsedRetryAfterMs;
    }

    const retryAfterHeader = String(response?.headers?.get('retry-after') || '').trim();
    if (!retryAfterHeader) {
        return 0;
    }

    const retryAfterSeconds = Number(retryAfterHeader);
    if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
        return Math.round(retryAfterSeconds * 1000);
    }

    const retryAfterTime = Date.parse(retryAfterHeader);
    if (Number.isFinite(retryAfterTime)) {
        return Math.max(0, retryAfterTime - Date.now());
    }

    return 0;
}

function buildStmbStreamingResponse(text, lastChunk, state, requestBody) {
    const response = {
        choices: [{
            message: { content: text },
            finish_reason: lastChunk?.choices?.[0]?.finish_reason ?? lastChunk?.finish_reason ?? null,
        }],
    };

    if (requestBody?.model) {
        response.model = requestBody.model;
    }
    if (typeof state?.reasoning === 'string' && state.reasoning) {
        response.reasoning = state.reasoning;
    }
    if (typeof state?.image === 'string' && state.image) {
        response.image = state.image;
    }
    if (lastChunk?.stop_reason !== undefined) {
        response.stop_reason = lastChunk.stop_reason;
    }
    if (lastChunk?.truncated === true) {
        response.truncated = true;
    }

    return response;
}

function extractProviderText(providerResponse) {
    if (typeof providerResponse === 'string') {
        return providerResponse;
    }
    if (!providerResponse || typeof providerResponse !== 'object') {
        return String(providerResponse ?? '');
    }

    const extracted = extractMessageFromData(providerResponse, 'openai');
    if (typeof extracted === 'string' && extracted) {
        return extracted;
    }
    if (Array.isArray(extracted)) {
        const joined = extracted.map(part => typeof part?.text === 'string' ? part.text : '').join('');
        if (joined) {
            return joined;
        }
    }

    const geminiParts = providerResponse?.candidates?.[0]?.content?.parts;
    if (Array.isArray(geminiParts)) {
        return geminiParts
            .map(part => typeof part?.text === 'string' ? part.text : '')
            .join('');
    }

    return '';
}

function serializeProviderBody(providerResponse) {
    if (typeof providerResponse === 'string' && providerResponse.trim()) {
        return providerResponse.trim();
    }

    const extracted = extractProviderText(providerResponse);
    if (typeof extracted === 'string' && extracted.trim()) {
        return extracted.trim();
    }

    try {
        return JSON.stringify(providerResponse ?? {}, null, 2);
    } catch {
        return String(providerResponse ?? '').trim();
    }
}

function normalizeStmbClientError(error) {
    if (error instanceof Error) {
        return error;
    }

    const message = String(error?.error?.message || error?.message || 'STMB generation failed.');
    const normalized = new Error(message);
    if (error && typeof error === 'object') {
        Object.assign(normalized, error);
        if (error.error && typeof error.error === 'object') {
            Object.assign(normalized, error.error);
        }
    }
    return normalized;
}

function decorateStmbParseError(error, providerResponse) {
    const normalized = normalizeStmbClientError(error);
    if (!normalized.rawResponse) {
        normalized.rawResponse = serializeProviderBody(providerResponse);
    }
    if (!normalized.providerBody) {
        normalized.providerBody = serializeProviderBody(providerResponse);
    }
    return normalized;
}

function getStmbProviderKey(generateData = {}) {
    return JSON.stringify({
        provider: String(generateData?.chat_completion_source || ''),
        endpoint: String(generateData?.custom_url || generateData?.reverse_proxy || ''),
        model: String(generateData?.model || ''),
    });
}

async function waitForStmbProviderCooldown(providerKey, signal = null, onRateLimitWait = null) {
    for (;;) {
        if (signal?.aborted) {
            throw normalizeStmbClientError(signal.reason ?? 'stmb-stop');
        }

        const cooldown = stmbGenerationCooldowns.get(providerKey);
        const delayMs = Math.max(0, Number(cooldown?.until || 0) - Date.now());
        if (delayMs <= 0) {
            if (cooldown) {
                stmbGenerationCooldowns.delete(providerKey);
            }
            return;
        }

        onRateLimitWait?.({
            delayMs,
            providerKey,
        });
        await delayWithAbort(delayMs, signal);
    }
}

async function delayWithAbort(delayMs, signal = null) {
    const waitMs = Math.max(0, Math.trunc(Number(delayMs) || 0));
    if (waitMs <= 0) {
        return;
    }

    await new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            cleanup();
            resolve();
        }, waitMs);

        const onAbort = () => {
            cleanup();
            reject(normalizeStmbClientError(signal?.reason ?? 'stmb-stop'));
        };
        const cleanup = () => {
            clearTimeout(timeoutId);
            signal?.removeEventListener?.('abort', onAbort);
        };

        if (signal?.aborted) {
            cleanup();
            reject(normalizeStmbClientError(signal.reason ?? 'stmb-stop'));
            return;
        }

        signal?.addEventListener?.('abort', onAbort, { once: true });
    });
}

function isStmbRateLimitError(error) {
    return Number(error?.upstream_status) === 429
        || Number(error?.status) === 429
        || String(error?.code || '').trim() === '429';
}

function getStmbRetryDelayMs(error, attempt) {
    const retryAfterMs = Number(error?.retry_after_ms);
    if (Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
        return retryAfterMs;
    }

    return STMB_RATE_LIMIT_RETRY_DELAYS_MS[Math.max(0, Math.min(STMB_RATE_LIMIT_RETRY_DELAYS_MS.length - 1, Number(attempt) || 0))];
}
