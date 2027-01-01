import express from 'express';
import { areCombineSourcesCurrent, unionClipKeywords } from '../../public/scripts/stmb-combine-clips-policy.js';
import { DEFAULT_CLIP_FORMAT, readFormattedClip, renderClipFormat, validateClipFormat, withClipFormatData, withoutClipFormatData } from '../../public/scripts/stmb-clip-format-policy.js';
import { commitStmbConsolidation, hasValidConsolidationSources, listStmbConsolidationRecoveries, readStmbConsolidationRecovery, writeStmbConsolidationRecovery, reviewStmbConsolidationSources } from '../stmb-consolidation-commit.js';
import { isSummaryTarget } from '../../public/scripts/stmb-tiers.js';
import { fingerprintStmbSource } from '../../public/scripts/stmb-source.js';
import { hashStmbRollbackState } from '../stmb-rollback.js';
import { withStmbMemoryTransaction, resolveStmbOperations } from '../stmb-operation-service.js';
import { getStmbSidePromptHistoryGroup, stampStmbSidePromptRollback, updateStmbSidePromptArchiveState } from '../stmb-rollback.js';
import { SIDE_PROMPT_HISTORY_KEY, formatSidePromptVersionTitle, resolveSidePromptHistory, sidePromptHistoryError, validateSidePromptHistoryRequest } from '../../public/scripts/stmb-sideprompt-history.js';
import { getStmbMemoryRole } from '../../public/scripts/stmb-group-policy.js';
import { resolveLogicalChatReference, resolveSqliteLogicalChatReference } from './chats.js';
import { stableHashString } from '../../public/scripts/hashing.js';
import { applyStloCharacterFilters } from '../../public/scripts/stlo-utils.js';
import { withChatSaveLock } from '../chat-storage.js';
import { AIKOBOTS_MESSAGE_UUID_KEY, isValidAikobotsUuid } from '../../public/scripts/chat-identities.js';
import { matchesClipReviewTargetIdentity } from '../../public/scripts/stmb-clip-review-policy.js';

import {
    applyLorebookSettings,
    createManagedLorebookEntryData,
    getNextManagedMemorySequenceNumber,
    parseSequenceFromTitle,
    compileScene,
    STMB_MANAGED_FLAG,
} from '../../public/scripts/stmb-core.js';
import {
    createManagedSummaryEntryData,
    getNextSummaryNumber,
    migrateLorebookSummarySchema,
    getSummaryTierLabel,
    verifySummarySourceFingerprints,
} from '../../public/scripts/stmb-summary.js';
import {
    applyRegenerationReplacement,
    buildRegenerationIndexes,
    getRegenerationEligibility,
    getRegenerationEntryByUid,
    hashRegenerationEntry,
} from '../../public/scripts/stmb-regeneration.js';
import {
    assertLorebookCheckoutForManagement,
    getCanonicalLorebookName,
    getLorebookForManagement,
    LorebookRepositoryError,
    withLorebookManagementTransaction,
} from '../lorebook-repository.js';
import { isReservedRecommendedTemplateSource } from '../recommended-chat-template-store.js';
import {
    deleteStmbContextSetting,
    duplicateStmbContextSetting,
    getStmbContextSetting,
    listOwnedStmbContextSourceEntries,
    listStmbContextSettings,
    migrateStmbContextSettingsLorebookReference,
    resolveStmbContextSettingEntries,
    STMB_CONTEXT_NONE_KEY,
    upsertStmbContextSetting,
} from '../stmb-context-settings.js';
import { isActiveSessionError, sendActiveSessionRequired } from '../active-session-store.js';
import {
    readStmbSidePrompts,
    saveStmbSidePrompts,
    StmbSidePromptsRepositoryError,
} from '../stmb-side-prompts-repository.js';

export const router = express.Router();

for (const action of ['submit', 'list', 'get', 'action']) {
    router.post('/jobs/' + action, async (request, response) => {
        try {
            const { handleStmbJobs } = await import('../stmb-job-worker.js');
            return response.send(await handleStmbJobs(request, action));
        } catch {
            return response.status(409).send({ error: { type: 'StmbOperationConflict', message: 'Memory Books job unavailable.' } });
        }
    });
}

router.post('/operations', async (request, response) => {
    try {
        const state = await resolveStmbChatState(request, request.body.chatRef);
        assertSqliteChatStorageAvailable(state);
        await request.activeSessionOperation?.assertAllowed();
        return response.send(await resolveStmbOperations(request, state.sqlitePath));
    } catch (error) {
        return sendSanitizedStmbError(response, error, { logLabel: '[STMB] Operation recovery failed', type: 'StmbOperationError', message: 'Memory Books recovery could not complete.' });
    }
});

function sendStmbError(response, error) {
    if (isActiveSessionError(error)) {
        return sendActiveSessionRequired(response);
    }

    if (error instanceof LorebookRepositoryError) {
        return response.status(error.status).send({
            error: {
                type: error.type,
                message: error.message,
            },
        });
    }

    if (error instanceof StmbSidePromptsRepositoryError) {
        return response.status(error.status).send({
            error: {
                type: error.type,
                message: error.message,
            },
        });
    }

    if (Number.isInteger(error?.status)) {
        const payload = {
            type: String(error?.type || 'StmbRequestError'),
            message: String(error?.message || 'STMB request failed'),
        };
        for (const key of ['code', 'missingRanges', 'requestedStart', 'requestedEnd', 'lastAvailableMessageId', 'totalLogicalMessages', 'storageMode', 'storageHealthy']) {
            if (error?.[key] !== undefined) {
                payload[key] = error[key];
            }
        }

        return response.status(error.status).send({ error: payload });
    }

    console.error('[STMB] Unexpected error', error);
    return response.status(500).send({
        error: {
            type: 'StmbInternalError',
            message: String(error?.message || error),
        },
    });
}

/**
 * Sends known STMB errors normally while hiding unexpected failure details.
 */
function sendSanitizedStmbError(response, error, { logLabel, type, message }) {
    if (!(error instanceof LorebookRepositoryError) && !Number.isInteger(error?.status) && !isActiveSessionError(error)) {
        console.error(logLabel, String(error?.name || 'Error'));
        return response.status(500).send({
            error: {
                type,
                message,
            },
        });
    }

    return sendStmbError(response, error);
}

function normalizeStorage(value) {
    return value === 'secure' ? 'secure' : (value === 'user' ? 'user' : null);
}

function createStmbRequestError(status, type, message, extra = {}) {
    const error = new Error(String(message || 'STMB request failed'));
    error.status = Number(status) || 500;
    error.type = String(type || 'StmbRequestError');
    Object.assign(error, extra);
    return error;
}

/** Defensively clips reported gaps to the endpoint's requested window; SQLite range reads are already scoped. */
function intersectRanges(ranges = [], start, end) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) {
        return [];
    }

    return (Array.isArray(ranges) ? ranges : [])
        .map(range => ({
            start: Math.max(start, Number(range?.start)),
            end: Math.min(end, Number(range?.end)),
        }))
        .filter(range => Number.isInteger(range.start) && Number.isInteger(range.end) && range.start <= range.end);
}

function countRangeMessages(messages = [], start, end) {
    let visibleMessageCount = 0;
    let capturableMessageCount = 0;

    for (let index = start; index <= end && index < messages.length; index++) {
        const message = messages[index];
        if (!message) {
            continue;
        }
        if (!message.is_system) {
            visibleMessageCount++;
        }

        const content = String(message.mes || '').replace(/\r\n/g, '\n').trim();
        if (content && !message.is_system) {
            capturableMessageCount++;
        }
    }

    return { visibleMessageCount, capturableMessageCount };
}

function normalizeSceneEndpointRequest(body = {}) {
    const sceneStart = body.sceneStart === undefined ? null : Number(body.sceneStart);
    const sceneEnd = body.sceneEnd === undefined ? null : Number(body.sceneEnd);
    return {
        chatRef: body.chatRef,
        sceneStart,
        sceneEnd,
        sceneStartUuid: String(body.sceneStartUuid || '').trim(),
        sceneEndUuid: String(body.sceneEndUuid || '').trim(),
        skipSystemMessages: body.skipSystemMessages !== false,
        allowPartial: Boolean(body.allowPartial),
        chatId: String(body.chatId || ''),
        groupId: String(body.groupId || ''),
        characterName: String(body.characterName || ''),
        userName: String(body.userName || ''),
        groupName: String(body.groupName || ''),
        isGroupChat: Boolean(body.isGroupChat || body.groupId),
        collectNarratorCast: body.collectNarratorCast === true,
        groupParticipants: (Array.isArray(body.groupParticipants) ? body.groupParticipants : [])
            .slice(0, 100)
            .map(item => ({
                key: String(item?.key || '').slice(0, 512),
                avatar: String(item?.avatar || '').slice(0, 512),
                memberId: String(item?.memberId || '').slice(0, 512),
                name: String(item?.name || '').slice(0, 512),
                characterFilterName: String(item?.characterFilterName || '').slice(0, 512),
            })),
    };
}

function normalizeRangeInfoRequest(body = {}) {
    const rangeStart = body.rangeStart === undefined || body.rangeStart === null || body.rangeStart === ''
        ? null
        : Number(body.rangeStart);
    const rangeEnd = body.rangeEnd === undefined || body.rangeEnd === null || body.rangeEnd === ''
        ? null
        : Number(body.rangeEnd);
    return {
        chatRef: body.chatRef,
        rangeStart,
        rangeEnd,
    };
}

function getResolvedRangeInfo(chatState, requestedStart = null, requestedEnd = null) {
    const totalLogicalMessages = Number(chatState?.totalMessages) || 0;
    const lastAvailableMessageId = Number.isInteger(chatState?.lastAvailableMessageId)
        ? chatState.lastAvailableMessageId
        : -1;
    const normalizedStart = Number.isInteger(requestedStart)
        ? requestedStart
        : (totalLogicalMessages > 0 ? 0 : null);
    const normalizedEnd = Number.isInteger(requestedEnd)
        ? requestedEnd
        : (lastAvailableMessageId >= 0 ? lastAvailableMessageId : null);
    const missingRanges = normalizedStart === null || normalizedEnd === null
        ? []
        : intersectRanges(chatState?.missingRanges, normalizedStart, normalizedEnd);
    const counts = normalizedStart === null || normalizedEnd === null || normalizedStart > normalizedEnd
        ? { visibleMessageCount: 0, capturableMessageCount: 0 }
        : countRangeMessages(chatState?.messages, normalizedStart, normalizedEnd);

    return {
        totalLogicalMessages,
        lastAvailableMessageId,
        storageMode: String(chatState?.storageMode || 'full'),
        storageHealthy: chatState?.storageHealthy !== false,
        rangeStart: normalizedStart,
        rangeEnd: normalizedEnd,
        missingRanges,
        visibleMessageCount: counts.visibleMessageCount,
        capturableMessageCount: counts.capturableMessageCount,
    };
}

function resolveStmbChatState(request, chatRef) {
    return resolveSqliteLogicalChatReference(request.user.directories, chatRef);
}

function assertSqliteChatStorageAvailable(chatState) {
    if (chatState?.sqliteMissing) {
        throw createStmbRequestError(404, 'StmbChatStorageUnavailable', 'SQLite chat storage is not available for this chat.', {
            totalLogicalMessages: 0,
            lastAvailableMessageId: -1,
            storageMode: 'sqlite',
            storageHealthy: false,
        });
    }
}

async function resolveStmbChatStateForRange(request, chatRef, rangeStart = null, rangeEnd = null) {
    return resolveSqliteLogicalChatReference(request.user.directories, chatRef, {
        rangeStart,
        rangeEnd,
        includeMessages: true,
    });
}

/** Resolves and loads a stable UUID-bounded SQLite chat range. */
async function resolveStmbChatStateForUuidRange(request, chatRef, rangeStartUuid, rangeEndUuid) {
    return resolveSqliteLogicalChatReference(request.user.directories, chatRef, {
        rangeStartUuid,
        rangeEndUuid,
        includeMessages: true,
    });
}

/** Adds persisted UUID boundaries when the authoritative chat storage provides them. */
async function addAuthoritativeSceneBoundaryUuids(request, sceneContext, chatRef) {
    const sceneStart = Number(sceneContext?.sceneStart);
    const sceneEnd = Number(sceneContext?.sceneEnd);
    if (!Number.isInteger(sceneStart) || !Number.isInteger(sceneEnd) || sceneStart < 0 || sceneEnd < sceneStart || !chatRef) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'A valid chat reference and scene range are required to save a memory.');
    }

    let chatState = await resolveStmbChatStateForRange(request, chatRef, sceneStart, sceneEnd);
    if (chatState?.sqliteMissing) {
        chatState = await resolveLogicalChatReference(request.user.directories, chatRef);
    }

    const sceneStartMessage = chatState.messages?.[sceneStart];
    const sceneEndMessage = chatState.messages?.[sceneEnd];
    if (!sceneStartMessage || !sceneEndMessage) {
        throw createStmbRequestError(409, 'StmbMessageIdentityUnavailable', 'The scene message identities could not be resolved. Reload the chat and try again.');
    }

    const sceneStartUuid = chatState.messages?.[sceneStart]?.[AIKOBOTS_MESSAGE_UUID_KEY];
    const sceneEndUuid = chatState.messages?.[sceneEnd]?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (chatState.storageMode === 'jsonl' && (!isValidAikobotsUuid(sceneStartUuid) || !isValidAikobotsUuid(sceneEndUuid))) {
        return { ...sceneContext };
    }
    if (!isValidAikobotsUuid(sceneStartUuid) || !isValidAikobotsUuid(sceneEndUuid)) {
        throw createStmbRequestError(409, 'StmbMessageIdentityUnavailable', 'The scene message identities could not be resolved. Reload the chat and try again.');
    }
    return { ...sceneContext, sceneStartUuid, sceneEndUuid };
}

/** Resolve a captured range from the original chat for a server-owned memory job. */
export async function captureStmbJobScene(request, scene) {
    return resolveCapturedScene(request, normalizeSceneEndpointRequest(scene));
}

async function resolveCapturedScene(request, normalizedRequest) {
    const hasUuidRange = Boolean(normalizedRequest.sceneStartUuid || normalizedRequest.sceneEndUuid);
    if (hasUuidRange && (!isValidAikobotsUuid(normalizedRequest.sceneStartUuid) || !isValidAikobotsUuid(normalizedRequest.sceneEndUuid))) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'sceneStartUuid and sceneEndUuid must be valid message identities.');
    }
    if (!hasUuidRange && (!Number.isInteger(normalizedRequest.sceneStart) || !Number.isInteger(normalizedRequest.sceneEnd))) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'sceneStart and sceneEnd are required.');
    }

    if (!hasUuidRange && (normalizedRequest.sceneStart < 0 || normalizedRequest.sceneEnd < 0 || normalizedRequest.sceneStart > normalizedRequest.sceneEnd)) {
        throw createStmbRequestError(400, 'StmbInvalidRange', 'Start message cannot be greater than end message.');
    }

    const chatState = hasUuidRange
        ? await resolveStmbChatStateForUuidRange(
            request,
            normalizedRequest.chatRef,
            normalizedRequest.sceneStartUuid,
            normalizedRequest.sceneEndUuid,
        )
        : await resolveStmbChatStateForRange(
            request,
            normalizedRequest.chatRef,
            normalizedRequest.sceneStart,
            normalizedRequest.sceneEnd,
        );
    assertSqliteChatStorageAvailable(chatState);
    if (hasUuidRange && chatState.rangeIdentityMissing) {
        throw createStmbRequestError(409, 'StmbMessageIdentityUnavailable', 'The original scene message identities could not be resolved.');
    }
    const sceneStart = hasUuidRange ? chatState.resolvedRangeStart : normalizedRequest.sceneStart;
    const sceneEnd = hasUuidRange ? chatState.resolvedRangeEnd : normalizedRequest.sceneEnd;
    if (!Number.isInteger(sceneStart) || !Number.isInteger(sceneEnd) || sceneStart < 0 || sceneEnd < sceneStart) {
        throw createStmbRequestError(409, 'StmbMessageIdentityUnavailable', 'The original scene message identities no longer form a valid range.');
    }
    const totalLogicalMessages = Number(chatState?.totalMessages) || 0;

    if (totalLogicalMessages === 0) {
        throw createStmbRequestError(400, 'StmbNoMessages', 'There are no messages in this chat yet.', {
            totalLogicalMessages,
            lastAvailableMessageId: -1,
            storageMode: chatState?.storageMode,
            storageHealthy: chatState?.storageHealthy,
        });
    }

    if (sceneEnd >= totalLogicalMessages) {
        throw createStmbRequestError(
            400,
            'StmbRangeOutOfBounds',
            `Message IDs out of range. Valid range: 0-${Math.max(totalLogicalMessages - 1, 0)}`,
            {
                requestedStart: sceneStart,
                requestedEnd: sceneEnd,
                totalLogicalMessages,
                lastAvailableMessageId: chatState?.lastAvailableMessageId ?? -1,
                storageMode: chatState?.storageMode,
                storageHealthy: chatState?.storageHealthy,
            },
        );
    }

    const missingRanges = intersectRanges(chatState?.missingRanges, sceneStart, sceneEnd);
    if (!normalizedRequest.allowPartial && missingRanges.length > 0) {
        const firstMissing = missingRanges[0];
        throw createStmbRequestError(
            409,
            'StmbRangeUnavailable',
            `Cannot capture messages ${sceneStart}-${sceneEnd} because messages ${firstMissing.start}-${firstMissing.end} are unavailable in chat storage.`,
            {
                code: 'MISSING_CHAT_SEGMENT',
                missingRanges,
                requestedStart: sceneStart,
                requestedEnd: sceneEnd,
                totalLogicalMessages,
                lastAvailableMessageId: chatState?.lastAvailableMessageId ?? -1,
                storageMode: chatState?.storageMode,
                storageHealthy: chatState?.storageHealthy,
            },
        );
    }

    const compiledScene = compileScene(
        chatState.messages,
        {
            sceneStart,
            sceneEnd,
            chatId: normalizedRequest.chatId,
            characterName: normalizedRequest.characterName,
            userName: normalizedRequest.userName,
            groupName: normalizedRequest.groupName,
            stmbPromptTarget: normalizedRequest.isGroupChat ? 'group' : 'character',
        },
        {
            skipSystemMessages: normalizedRequest.skipSystemMessages,
            groupParticipants: normalizedRequest.groupParticipants,
            collectNarratorCast: normalizedRequest.collectNarratorCast,
        },
    );
    const sceneStartUuid = chatState.messages?.[sceneStart]?.[AIKOBOTS_MESSAGE_UUID_KEY];
    const sceneEndUuid = chatState.messages?.[sceneEnd]?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (!isValidAikobotsUuid(sceneStartUuid) || !isValidAikobotsUuid(sceneEndUuid)) {
        throw createStmbRequestError(409, 'StmbMessageIdentityUnavailable', 'The scene message identities could not be resolved.');
    }
    compiledScene.metadata.sceneStartUuid = sceneStartUuid;
    compiledScene.metadata.sourceFingerprint = fingerprintStmbSource(chatState.messages.slice(sceneStart, sceneEnd + 1));
    compiledScene.metadata.sceneEndUuid = sceneEndUuid;

    return {
        compiledScene,
        capture: {
            requestedStart: sceneStart,
            requestedEnd: sceneEnd,
            capturedStart: compiledScene?.metadata?.sceneStart ?? sceneStart,
            capturedEnd: compiledScene?.metadata?.sceneEnd ?? sceneEnd,
            sceneStartUuid,
            sceneEndUuid,
            totalLogicalMessages,
            lastAvailableMessageId: chatState?.lastAvailableMessageId ?? -1,
            hiddenMessagesSkipped: compiledScene?.metadata?.hiddenMessagesSkipped ?? 0,
            messagesSkipped: compiledScene?.metadata?.messagesSkipped ?? 0,
            missingRanges,
            isPartial: missingRanges.length > 0,
            storageMode: String(chatState?.storageMode || 'full'),
            storageHealthy: chatState?.storageHealthy !== false,
            chatRevision: Math.max(0, Math.trunc(Number(chatState?.header?.chat_revision) || 0)),
        },
    };
}

function ensureEntriesObject(lorebookData) {
    if (!lorebookData.entries || typeof lorebookData.entries !== 'object' || Array.isArray(lorebookData.entries)) {
        lorebookData.entries = {};
    }

    return lorebookData.entries;
}

function getFreeWorldEntryUid(lorebookData) {
    const entries = ensureEntriesObject(lorebookData);
    const MAX_UID = 1_000_000;

    for (let uid = 0; uid < MAX_UID; uid++) {
        if (uid in entries) {
            continue;
        }
        return uid;
    }

    throw new Error('Could not allocate a free lorebook entry uid');
}

/** Allocate an ordinary entry under the lorebook management lock. */
export function createLorebookEntry(lorebookData) {
    const uid = getFreeWorldEntryUid(lorebookData);
    const entry = { uid };
    lorebookData.entries[uid] = entry;
    return entry;
}

const RESERVED_LOREBOOK_ENTRY_UPDATE_FIELDS = new Set(['uid', 'comment', 'content', 'STMB_operationId', 'STMB_clipJobId', 'STMB_compactionId', 'STMB_sidePromptJobId', 'STMB_regenerationJobId', 'STMB_sidePromptHistory']);

function findReservedLorebookEntryUpdateField(updates = {}) {
    for (const key of Object.keys(updates || {})) {
        if (RESERVED_LOREBOOK_ENTRY_UPDATE_FIELDS.has(key)) {
            return key;
        }
    }

    return null;
}

function getInvalidLorebookEntryUpdate(fieldGroups = {}) {
    for (const [groupName, updates] of Object.entries(fieldGroups || {})) {
        if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return { groupName, key: 'settings' };
        if (Object.hasOwn(updates, 'position') && (!Number.isInteger(updates.position) || ![0, 1, 2, 3, 5, 6, 7].includes(updates.position))) return { groupName, key: 'position' };
        if (Object.hasOwn(updates, 'order') && (!Number.isInteger(updates.order) || updates.order < 0 || updates.order > 9999)) return { groupName, key: 'order' };
        if (updates.STMB_sidePromptRegeneration && updates.STMB_sidePromptRegeneration.version !== 1) return { groupName, key: 'STMB_sidePromptRegeneration' };
        const key = findReservedLorebookEntryUpdateField(updates);
        if (key) {
            return { groupName, key };
        }
    }

    return null;
}

/** Apply an ordinary side-prompt entry or version to the locked book. */
export function upsertLorebookEntryByTitleData(lorebookData, {
    title,
    content = '',
    defaults = {},
    metadataUpdates = {},
    entryOverrides = {},
    allowRollback = false,
    sidePromptHistory = null,
}) {
    const history = sidePromptHistory ? resolveSidePromptHistory(lorebookData, sidePromptHistory) : null;
    if (history && !String(content).trim()) throw sidePromptHistoryError(400);
    let entry = history ? history.latest : Object.values(lorebookData.entries).find(candidate => String(candidate?.comment || '') === title);
    const versioned = history && (sidePromptHistory.append || history.versions.length > 0);
    const group = history ? getStmbSidePromptHistoryGroup(sidePromptHistory) : undefined;
    if (versioned && history.legacy) {
        const legacy = history.legacy;
        updateStmbSidePromptArchiveState(legacy, () => {
            legacy[SIDE_PROMPT_HISTORY_KEY] = makeSidePromptHistoryMetadata(sidePromptHistory, 1);
            legacy.comment = formatSidePromptVersionTitle(sidePromptHistory.titleBase, 1);
            legacy.group = group;
        }, allowRollback);
        history.versions.push(legacy);
    }
    const sequence = versioned
        ? (history.versions.at(-1)?.[SIDE_PROMPT_HISTORY_KEY].sequence || 0) + (sidePromptHistory.append ? 1 : 0)
        : 0;
    if (versioned && (!Number.isSafeInteger(sequence) || sequence < 1)) throw sidePromptHistoryError();
    if (versioned && sidePromptHistory.append) entry = null;
    const priorEntry = entry ? structuredClone(entry) : null;
    let created = false;
    if (!entry) {
        entry = createLorebookEntry(lorebookData);
        entry.vectorized = Boolean(defaults.vectorized);
        entry.selective = Boolean(defaults.selective);
        if (typeof defaults.order === 'number') entry.order = defaults.order;
        if (typeof defaults.position === 'number') entry.position = defaults.position;
        entry.key = Array.isArray(entry.key) ? entry.key : [];
        entry.keysecondary = Array.isArray(entry.keysecondary) ? entry.keysecondary : [];
        entry.disable = false;
        created = true;
    }

    entry.comment = versioned
        ? (sidePromptHistory.append ? formatSidePromptVersionTitle(sidePromptHistory.titleBase, sequence) : entry.comment)
        : title;
    entry.content = content;
    for (const [key, value] of Object.entries(metadataUpdates)) {
        if (RESERVED_LOREBOOK_ENTRY_UPDATE_FIELDS.has(key)) {
            continue;
        }
        entry[key] = value;
    }
    for (const [key, value] of Object.entries(entryOverrides)) {
        if (RESERVED_LOREBOOK_ENTRY_UPDATE_FIELDS.has(key)) {
            continue;
        }
        entry[key] = value;
    }

    if (versioned) {
        entry[SIDE_PROMPT_HISTORY_KEY] = makeSidePromptHistoryMetadata(sidePromptHistory, sequence);
        entry.group = group;
        entry.disable = false;
        for (const previous of history.versions) {
            if (previous !== entry) updateStmbSidePromptArchiveState(previous, () => {
                previous.disable = true;
                previous.group = group;
            }, allowRollback);
        }
    }
    if (allowRollback) stampStmbSidePromptRollback(entry, priorEntry);
    return { created, entry };
}

/** Stores only the stream identity and allocated sequence on each version. */
function makeSidePromptHistoryMetadata(history, sequence) {
    const { templateKey, chatKey, titleBase, titleSource } = history;
    return { version: 1, templateKey, chatKey, titleBase, titleSource, sequence };
}

/** Apply the same entry defaults to direct and background STMB writes. */
export function initializeLorebookEntryDefaults(entry, defaults = {}) {
    entry.vectorized = Boolean(defaults.vectorized);
    entry.selective = Boolean(defaults.selective);
    if (typeof defaults.order === 'number') entry.order = defaults.order;
    if (typeof defaults.position === 'number') entry.position = defaults.position;
    entry.key = Array.isArray(entry.key) ? entry.key : [];
    entry.keysecondary = Array.isArray(entry.keysecondary) ? entry.keysecondary : [];
    entry.disable = false;
}

function findLorebookEntryByUid(lorebookData, uid) {
    const uidText = String(uid);
    const directEntry = lorebookData?.entries?.[uidText];
    if (directEntry && typeof directEntry === 'object') {
        return directEntry;
    }

    return Object.values(lorebookData?.entries || {})
        .find(entry => entry && String(entry.uid) === uidText) || null;
}

function getLorebookContext(request) {
    const lorebookName = String(request.body?.lorebookName || '').trim();
    if (!lorebookName) {
        return null;
    }

    const storage = normalizeStorage(request.body?.storage);
    if (storage === 'user' && isReservedRecommendedTemplateSource(request.user?.profile?.handle, lorebookName)) {
        return null;
    }

    return {
        lorebookName,
        storage,
    };
}

function normalizeNarratorIdentityList(value, label) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 100) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} must be an array with no more than 100 items.`);
    }
    const normalized = [...new Set(value.map(item => String(item || '').trim()).filter(Boolean))];
    if (normalized.some(item => item.length > 200)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} contains an invalid identity.`);
    }
    return normalized;
}

function normalizeGroupMemoryWriteTarget(value, label, user) {
    const lorebookName = String(value?.lorebookName || '').trim();
    const memoryObject = value?.memoryObject;
    if (!lorebookName || !memoryObject || typeof memoryObject !== 'object' || Array.isArray(memoryObject)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} must include lorebookName and memoryObject.`);
    }
    const title = String(memoryObject.title || '').trim();
    const content = String(memoryObject.content || '').trim();
    if (!title || !content) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} memoryObject requires title and content.`);
    }
    if (value.storage !== undefined && !['user', 'secure'].includes(value.storage)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} storage must be "user" or "secure".`);
    }
    if ((value.storage || 'user') === 'user' && isReservedRecommendedTemplateSource(user?.profile?.handle, lorebookName)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} cannot use a designated blank lorebook template.`);
    }
    if (memoryObject.keywords !== undefined && !Array.isArray(memoryObject.keywords)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} memoryObject keywords must be an array.`);
    }
    if (value.characterFilterNames !== undefined && !Array.isArray(value.characterFilterNames)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} characterFilterNames must be an array.`);
    }
    if (value.usePrimaryTitle !== undefined && typeof value.usePrimaryTitle !== 'boolean') {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} usePrimaryTitle must be a boolean.`);
    }
    return {
        lorebookName,
        storage: value.storage || 'user',
        memoryObject: {
            title,
            content,
            keywords: Array.isArray(memoryObject.keywords)
                ? memoryObject.keywords.map(item => String(item || '').trim()).filter(Boolean).slice(0, 100)
                : [],
        },
        characterFilterNames: [...new Set((Array.isArray(value.characterFilterNames) ? value.characterFilterNames : [])
            .map(item => String(item || '').trim()).filter(Boolean))].slice(0, 100),
        usePrimaryTitle: value.usePrimaryTitle !== false,
        narratorParticipantIds: normalizeNarratorIdentityList(value.narratorParticipantIds, `${label} narratorParticipantIds`),
        narratorOwnerIds: normalizeNarratorIdentityList(value.narratorOwnerIds, `${label} narratorOwnerIds`),
    };
}

/** Apply request limits to both interactive and queued replacements. */
export function normalizeRegenerationRequest(body, user) {
    const lorebookName = String(body?.lorebookName || '').trim();
    const storage = normalizeStorage(body?.storage);
    const uid = body?.uid === undefined || body?.uid === null ? '' : String(body.uid).trim();
    const expectedTargetHash = String(body?.expectedTargetHash || '').trim().toLowerCase();
    const replacement = body?.replacement;
    const replacementMode = String(body?.replacementMode || 'full').trim();
    if (!lorebookName || !uid || !/^[a-f0-9]{8}$/i.test(expectedTargetHash) || !replacement || typeof replacement !== 'object' || Array.isArray(replacement)) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'lorebookName, uid, replacement, and expectedTargetHash are required.');
    }
    if (storage !== 'user') {
        throw createStmbRequestError(403, 'StmbRegenerationStorageNotAllowed', 'Regeneration is available only for ordinary user lorebooks.');
    }
    if (isReservedRecommendedTemplateSource(user?.profile?.handle, lorebookName)) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'A designated blank lorebook template cannot be regenerated.');
    }
    if (!['full', 'content-only'].includes(replacementMode)) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'replacementMode must be "full" or "content-only".');
    }

    const title = String(replacement.title || '').trim();
    const content = String(replacement.content || '').trim();
    if (!content || content.length > 1_000_000 || (replacementMode === 'full' && (!title || title.length > 1000))) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'replacement title and content are required and must be within size limits.');
    }
    if (replacementMode === 'full' && (!Array.isArray(replacement.keywords) || replacement.keywords.length > 100)) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'replacement keywords must be an array with no more than 100 items.');
    }
    const keywords = replacementMode === 'full'
        ? replacement.keywords.map(value => String(value || '').trim()).filter(Boolean)
        : [];
    if (keywords.some(value => value.length > 500)) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'replacement keywords must be within size limits.');
    }

    if (Array.isArray(body?.sourceUids) && body.sourceUids.length > 10_000) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'sourceUids contains too many items.');
    }
    const sourceUids = Array.isArray(body?.sourceUids)
        ? [...new Set(body.sourceUids.map(value => String(value ?? '').trim()).filter(Boolean))]
        : [];
    const sourceHashes = body?.sourceHashes && typeof body.sourceHashes === 'object' && !Array.isArray(body.sourceHashes)
        ? Object.fromEntries(Object.entries(body.sourceHashes).map(([key, value]) => [String(key), String(value || '').trim().toLowerCase()]))
        : {};
    if (Object.keys(sourceHashes).length > 10_000 || Object.values(sourceHashes).some(value => !/^[a-f0-9]{8}$/i.test(value))) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'sourceHashes contains an invalid hash.');
    }
    const expectedChatRevision = body?.expectedChatRevision === undefined || body?.expectedChatRevision === null
        ? null
        : Number(body.expectedChatRevision);

    return {
        lorebookName,
        storage,
        uid,
        expectedTargetHash,
        sourceUids,
        sourceHashes,
        replacement: { title, content, keywords },
        replacementMode,
        chatRef: body?.chatRef,
        expectedChatRevision: Number.isInteger(expectedChatRevision) && expectedChatRevision >= 0 ? expectedChatRevision : null,
        currentChatId: String(body?.currentChatId || '').trim(),
    };
}

function normalizeGroupStloTarget(value, label, user) {
    const lorebookName = String(value?.lorebookName || '').trim();
    const storage = normalizeStorage(value?.storage);
    if (!lorebookName || !storage || !Array.isArray(value?.characterNames)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} requires lorebookName, storage, and characterNames.`);
    }
    if (storage === 'user' && isReservedRecommendedTemplateSource(user?.profile?.handle, lorebookName)) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} cannot use a designated blank lorebook template.`);
    }
    const characterNames = [...new Set(value.characterNames
        .map(item => String(item || '').trim())
        .filter(Boolean))].slice(0, 100);
    if (characterNames.length === 0) {
        throw createStmbRequestError(400, 'StmbBadRequest', `${label} requires at least one character name.`);
    }
    return { lorebookName, storage, characterNames };
}

/** Revalidate entry identity, sequence and consolidation sources before a replacement. */
export function assertRegenerationEntryState(lorebookData, requestData) {
    const indexes = buildRegenerationIndexes(lorebookData);
    const target = getRegenerationEntryByUid(lorebookData, requestData.uid, indexes);
    if (!target || hashRegenerationEntry(target) !== requestData.expectedTargetHash) {
        throw createStmbRequestError(409, 'StmbRegenerationTargetChanged', 'The memory entry changed before regeneration could be saved.');
    }
    const eligibility = getRegenerationEligibility(target, lorebookData, indexes);
    if (!eligibility.eligible) {
        throw createStmbRequestError(409, 'StmbRegenerationEligibilityChanged', 'The memory entry is no longer eligible for regeneration.');
    }
    if (eligibility.kind === 'sidePrompt' && requestData.replacementMode !== 'content-only') {
        throw createStmbRequestError(400, 'StmbBadRequest', 'Side-prompt regeneration requires content-only replacement.');
    }
    if (eligibility.kind !== 'sidePrompt' && requestData.replacementMode !== 'full') {
        throw createStmbRequestError(400, 'StmbBadRequest', 'Memory regeneration requires a full replacement.');
    }
    if (eligibility.kind !== 'sidePrompt' && parseSequenceFromTitle(requestData.replacement.title) !== eligibility.sequenceNumber) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'The replacement title must preserve the original sequence number.');
    }

    const actualSourceUids = [...(eligibility.sourceUids || [])].map(String).sort();
    const expectedSourceUids = [...requestData.sourceUids].map(String).sort();
    if (actualSourceUids.length !== expectedSourceUids.length || actualSourceUids.some((uid, index) => uid !== expectedSourceUids[index])) {
        throw createStmbRequestError(409, 'StmbRegenerationSourcesChanged', 'The consolidation source set changed before regeneration could be saved.');
    }
    for (const sourceUid of actualSourceUids) {
        const source = getRegenerationEntryByUid(lorebookData, sourceUid, indexes);
        if (!source || hashRegenerationEntry(source) !== requestData.sourceHashes[sourceUid]) {
            throw createStmbRequestError(409, 'StmbRegenerationSourcesChanged', 'A consolidation source changed before regeneration could be saved.');
        }
    }
    return { target, eligibility };
}

router.get('/side-prompts', async (request, response) => {
    try {
        const result = readStmbSidePrompts(request.user);
        if (!result.document) return response.sendStatus(404);
        return response.send(result);
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.put('/side-prompts', async (request, response) => {
    try {
        await request.activeSessionOperation?.assertAllowed();
        const result = await saveStmbSidePrompts(request.user, request.body?.document, request.body?.revision);
        return response.send({ revision: result.revision });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

function getCanonicalMemoryNumber(entry) {
    if (entry?.[STMB_MANAGED_FLAG] !== true || entry?.stmbSummary === true) return null;
    const direct = Number(entry?.STMB_canonicalMemoryNumber ?? entry?.STMB_memoryNumber);
    if (Number.isFinite(direct) && direct > 0) return Math.trunc(direct);
    const parsed = parseSequenceFromTitle(entry?.comment || entry?.title || '');
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
}

function allocateCanonicalMemoryNumber(lorebooks) {
    let maximum = 0;
    for (const item of lorebooks) {
        for (const entry of Object.values(item?.data?.entries || {})) {
            const number = getCanonicalMemoryNumber(entry);
            if (number && number > maximum) maximum = number;
        }
    }
    return maximum + 1;
}

function createCanonicalInclusionGroup(sceneContext, canonicalNumber) {
    const rawName = String(sceneContext?.groupName || sceneContext?.characterName || sceneContext?.chatId || 'Chat').trim();
    const name = rawName
        .replace(/[^\p{L}\p{N}_-]+/gu, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'Chat';
    return `${name}-Memory-${String(canonicalNumber).padStart(3, '0')}`;
}

function createCanonicalEntryMetadata(inclusionGroup, canonicalLorebookName, canonicalEntryUid, canonicalNumber, isCanonical) {
    return {
        STMB_canonical: Boolean(isCanonical),
        STMB_canonicalLorebook: canonicalLorebookName,
        STMB_canonicalEntryUid: canonicalEntryUid,
        STMB_canonicalMemoryNumber: canonicalNumber,
        STMB_inclusionGroup: inclusionGroup,
    };
}

function restoreManagedInclusionGroup(entry) {
    const inclusionGroup = String(entry?.STMB_inclusionGroup || '').trim();
    if (inclusionGroup) entry.group = inclusionGroup;
}

router.post('/context-settings/list', (request, response) => {
    try {
        return response.send({
            ok: true,
            settings: listStmbContextSettings(request.user),
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/owned-entries', (request, response) => {
    try {
        return response.send({
            ok: true,
            entries: listOwnedStmbContextSourceEntries(request.user),
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/get', (request, response) => {
    try {
        const setting = getStmbContextSetting(request.user, request.body?.key);
        if (!setting) {
            return response.status(404).send({
                error: {
                    type: 'StmbContextSettingNotFound',
                    message: 'Context setting was not found.',
                },
            });
        }

        return response.send({ ok: true, setting });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/upsert', async (request, response) => {
    try {
        const setting = await upsertStmbContextSetting(request.user, request.body?.setting);
        return response.send({ ok: true, key: setting.key, setting });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/duplicate', async (request, response) => {
    try {
        const setting = await duplicateStmbContextSetting(request.user, request.body?.key);
        return response.send({ ok: true, key: setting.key, setting });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/delete', async (request, response) => {
    try {
        return response.send({
            ok: true,
            ...(await deleteStmbContextSetting(request.user, request.body?.key)),
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/resolve', (request, response) => {
    try {
        const key = String(request.body?.key || '').trim();
        if (!key || key === STMB_CONTEXT_NONE_KEY) {
            return response.send({ ok: true, entries: [], warnings: [] });
        }

        const setting = getStmbContextSetting(request.user, key);
        if (!setting) {
            return response.send({
                ok: true,
                entries: [],
                warnings: [{
                    reason: 'StmbContextSettingNotFound',
                    message: 'Context setting was not found.',
                }],
            });
        }

        return response.send({
            ok: true,
            key: setting.key,
            ...resolveStmbContextSettingEntries(request.user, setting),
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/context-settings/migrate-lorebook-reference', async (request, response) => {
    try {
        return response.send({
            ok: true,
            ...(await migrateStmbContextSettingsLorebookReference(request.user, request.body)),
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/chat-range-info', async (request, response) => {
    try {
        const normalizedRequest = normalizeRangeInfoRequest(request.body);
        if (normalizedRequest.rangeStart !== null && (!Number.isInteger(normalizedRequest.rangeStart) || normalizedRequest.rangeStart < 0)) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'rangeStart must be a non-negative integer.');
        }
        if (normalizedRequest.rangeEnd !== null && (!Number.isInteger(normalizedRequest.rangeEnd) || normalizedRequest.rangeEnd < 0)) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'rangeEnd must be a non-negative integer.');
        }
        if (normalizedRequest.rangeStart === null && normalizedRequest.rangeEnd !== null) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'rangeStart is required when rangeEnd is provided.');
        }
        if (normalizedRequest.rangeStart !== null && normalizedRequest.rangeEnd !== null && normalizedRequest.rangeStart > normalizedRequest.rangeEnd) {
            throw createStmbRequestError(400, 'StmbInvalidRange', 'Start message cannot be greater than end message.');
        }

        const metadataState = await resolveStmbChatState(request, normalizedRequest.chatRef);
        assertSqliteChatStorageAvailable(metadataState);
        const totalLogicalMessages = Number(metadataState?.totalMessages) || 0;
        const lastAvailableMessageId = Number.isInteger(metadataState?.lastAvailableMessageId)
            ? metadataState.lastAvailableMessageId
            : -1;

        if (totalLogicalMessages > 0 && normalizedRequest.rangeEnd !== null && normalizedRequest.rangeEnd > lastAvailableMessageId) {
            throw createStmbRequestError(
                400,
                'StmbRangeOutOfBounds',
                `Message IDs out of range. Valid range: 0-${lastAvailableMessageId}`,
                {
                    requestedStart: normalizedRequest.rangeStart,
                    requestedEnd: normalizedRequest.rangeEnd,
                    totalLogicalMessages,
                    lastAvailableMessageId,
                    storageMode: metadataState?.storageMode,
                    storageHealthy: metadataState?.storageHealthy,
                },
            );
        }

        const rangeEndForRead = normalizedRequest.rangeEnd !== null
            ? normalizedRequest.rangeEnd
            : lastAvailableMessageId;
        const shouldReadRange = totalLogicalMessages > 0
            && normalizedRequest.rangeStart !== null
            && normalizedRequest.rangeStart <= rangeEndForRead;
        const chatState = shouldReadRange
            ? await resolveStmbChatStateForRange(request, normalizedRequest.chatRef, normalizedRequest.rangeStart, rangeEndForRead)
            : metadataState;

        const resolvedRangeInfo = getResolvedRangeInfo(chatState, normalizedRequest.rangeStart, normalizedRequest.rangeEnd);
        return response.send({
            ok: true,
            totalLogicalMessages,
            lastAvailableMessageId,
            storageMode: resolvedRangeInfo.storageMode,
            storageHealthy: resolvedRangeInfo.storageHealthy,
            rangeStart: resolvedRangeInfo.rangeStart,
            rangeEnd: resolvedRangeInfo.rangeEnd,
            missingRanges: resolvedRangeInfo.missingRanges,
            visibleMessageCount: resolvedRangeInfo.visibleMessageCount,
            capturableMessageCount: resolvedRangeInfo.capturableMessageCount,
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/capture-scene', async (request, response) => {
    try {
        const normalizedRequest = normalizeSceneEndpointRequest(request.body);
        const result = await resolveCapturedScene(request, normalizedRequest);
        return response.send({
            ok: true,
            compiledScene: result.compiledScene,
            capture: result.capture,
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

/** Run the same attributed memory write for a browser request or a claimed job. */
export async function saveStmbMemory(request) {
    const lorebookContext = getLorebookContext(request);
    const memoryObject = request.body?.memoryObject;
    const requestedSceneContext = request.body?.sceneContext;
    const profile = request.body?.profile || {};

    if (!lorebookContext || !memoryObject || !requestedSceneContext) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'A memory and source are required.');
    }

    const sceneContext = await addAuthoritativeSceneBoundaryUuids(request, requestedSceneContext, request.body?.chatRef);
    const chatState = request.body.operation ? await resolveStmbChatState(request, request.body.chatRef) : null;
    return await withStmbMemoryTransaction(request, chatState?.sqlitePath, async transaction => {
        const { data: lorebookData, metadata } = await getLorebookForManagement(
            request.user,
            lorebookContext.lorebookName,
            false,
            lorebookContext.storage,
        );
        ensureEntriesObject(lorebookData);
        const orderClampNotifications = [];

        const sequenceNumber = getNextManagedMemorySequenceNumber(
            lorebookData.entries,
            profile?.titleFormat || sceneContext?.titleFormat || null,
        );
        const entryPayload = createManagedLorebookEntryData(memoryObject, sceneContext, profile, sequenceNumber);
        const entry = createLorebookEntry(lorebookData);
        Object.assign(entry, entryPayload);
        applyLorebookSettings(entry, profile, {
            orderNumber: parseSequenceFromTitle(entry.comment || entry.title || '') || 1,
            orderNumberLabel: 'memory',
            onOrderClamped: notification => orderClampNotifications.push(notification),
        });

        await request.activeSessionOperation?.assertAllowed();
        const savedMetadata = await transaction.save(request.user, metadata.name, lorebookData, metadata.storage);
        return {
            ok: true,
            lorebookName: savedMetadata.name,
            storage: savedMetadata.storage,
            entry,
            sequenceNumber,
            orderClampNotifications,
        };
    });
}

router.post('/save-memory', async (request, response) => {
    try {
        return response.send(await saveStmbMemory(request));
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/sync-group-stlo', async (request, response) => {
    let targets;
    try {
        if (!Array.isArray(request.body?.targets) || request.body.targets.length > 100) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'targets must be an array with no more than 100 items.');
        }
        targets = request.body.targets.map((target, index) => normalizeGroupStloTarget(target, `targets[${index}]`, request.user));
    } catch (error) {
        return sendSanitizedStmbError(response, error, {
            logLabel: '[STMB] Group STLO metadata sync failed',
            type: 'StmbGroupStloSyncFailed',
            message: 'The STLO metadata could not be updated.',
        });
    }

    try {
        const updatedCount = await withLorebookManagementTransaction(async transaction => {
            const books = [];
            const resolvedKeys = new Set();
            for (const target of targets) {
                const loaded = await getLorebookForManagement(request.user, target.lorebookName, false, target.storage);
                if (!loaded?.data) {
                    throw createStmbRequestError(404, 'StmbLorebookNotFound', 'A configured group character lorebook was not found.');
                }
                assertLorebookCheckoutForManagement(request.user, loaded.metadata);
                const resolvedKey = `${loaded.metadata.storage}:${loaded.metadata.name}`;
                if (resolvedKeys.has(resolvedKey)) {
                    throw createStmbRequestError(400, 'StmbDuplicateGroupLorebook', 'Each STLO target lorebook must be unique.');
                }
                resolvedKeys.add(resolvedKey);
                const originalData = structuredClone(loaded.data);
                const change = applyStloCharacterFilters(loaded.data, target.characterNames);
                books.push({
                    data: loaded.data,
                    metadata: loaded.metadata,
                    originalData,
                    changed: change.changed,
                });
            }

            await request.activeSessionOperation?.assertAllowed();
            const savedBooks = [];
            try {
                for (const book of books.filter(item => item.changed)) {
                    await request.activeSessionOperation?.assertAllowed();
                    await transaction.save(request.user, book.metadata.name, book.data, book.metadata.storage);
                    savedBooks.push(book);
                }
            } catch (error) {
                let rollbackFailed = false;
                for (const book of savedBooks.reverse()) {
                    try {
                        await transaction.save(request.user, book.metadata.name, book.originalData, book.metadata.storage);
                    } catch {
                        rollbackFailed = true;
                    }
                }
                if (rollbackFailed) {
                    throw createStmbRequestError(
                        500,
                        'StmbGroupStloRollbackFailed',
                        'The STLO metadata update failed and could not be fully rolled back. Manual review is required.',
                    );
                }
                throw error;
            }
            return books.filter(item => item.changed).length;
        });
        return response.send({ ok: true, updatedCount });
    } catch (error) {
        return sendSanitizedStmbError(response, error, {
            logLabel: '[STMB] Group STLO metadata sync failed',
            type: 'StmbGroupStloSyncFailed',
            message: 'The STLO metadata could not be updated.',
        });
    }
});

/** Apply linked group and Narrator writes through the shared chat operation journal. */
export async function saveStmbGroupMemory(request) {
    let primary;
    let targets;
    let routingMode;
    let sceneContext = request.body?.sceneContext;
    const profile = request.body?.profile || {};
    {
        const rawTargets = request.body?.targets;
        if (rawTargets !== undefined && !Array.isArray(rawTargets)) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'targets must be an array.');
        }
        if (Array.isArray(rawTargets) && rawTargets.length > 100) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'No more than 100 group memory targets are allowed.');
        }
        if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'profile must be an object.');
        }
        routingMode = String(request.body?.routingMode || 'group').trim();
        if (!['group', 'narrator'].includes(routingMode)) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'routingMode must be "group" or "narrator".');
        }
        primary = normalizeGroupMemoryWriteTarget(request.body?.primary, 'primary', request.user);
        targets = (rawTargets || [])
            .map((target, index) => normalizeGroupMemoryWriteTarget(target, `targets[${index}]`, request.user));
        if (!sceneContext || typeof sceneContext !== 'object' || Array.isArray(sceneContext)) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'sceneContext is required.');
        }
        const names = new Set(routingMode === 'narrator' ? [primary.lorebookName] : []);
        for (const target of targets) {
            if (names.has(target.lorebookName)) {
                throw createStmbRequestError(400, 'StmbDuplicateGroupLorebook', 'Each group memory target lorebook must be unique.');
            }
            names.add(target.lorebookName);
        }
        if (routingMode === 'narrator') {
            if ([primary, ...targets].some(target => target.storage !== 'user')) {
                throw createStmbRequestError(403, 'StmbNarratorStorageNotAllowed', 'Narrator Mode requires ordinary user lorebooks.');
            }
            const participantIds = new Set(primary.narratorParticipantIds);
            const ownerIds = targets.flatMap(target => target.narratorOwnerIds);
            if (targets.some(target => target.narratorOwnerIds.length !== 1)
                || ownerIds.length !== new Set(ownerIds).size
                || ownerIds.some(ownerId => !participantIds.has(ownerId))) {
                throw createStmbRequestError(400, 'StmbBadRequest', 'Narrator Mode character-copy routing is invalid.');
            }
        }
    }

    {
        sceneContext = await addAuthoritativeSceneBoundaryUuids(request, sceneContext, request.body?.chatRef);
        const chatState = request.body.operation ? await resolveStmbChatState(request, request.body.chatRef) : null;
        const result = await withStmbMemoryTransaction(request, chatState?.sqlitePath, async transaction => {
            const requested = [primary, ...targets];
            const lorebooks = [];
            const resolvedLorebookKeys = new Map();
            const characterKeys = new Set();
            for (const target of requested) {
                const requestedKey = `${target.storage}:${getCanonicalLorebookName(target.lorebookName)}`;
                const cachedBook = resolvedLorebookKeys.get(requestedKey);
                const loaded = cachedBook || await getLorebookForManagement(
                    request.user,
                    target.lorebookName,
                    false,
                    target.storage,
                );
                if (!loaded?.data) {
                    throw createStmbRequestError(404, 'StmbLorebookNotFound', 'A configured group memory lorebook was not found.');
                }
                assertLorebookCheckoutForManagement(request.user, loaded.metadata);
                const resolvedKey = `${loaded.metadata.storage}:${loaded.metadata.name}`;
                if (resolvedLorebookKeys.has(resolvedKey) && routingMode === 'narrator') {
                    throw createStmbRequestError(400, 'StmbDuplicateGroupLorebook', 'Each group memory target lorebook must be unique.');
                }
                const shared = resolvedLorebookKeys.get(resolvedKey);
                if (target !== primary) {
                    if (characterKeys.has(resolvedKey)) throw createStmbRequestError(400, 'StmbDuplicateGroupLorebook', 'Each character target must be unique.');
                    characterKeys.add(resolvedKey);
                }
                if (shared && (loaded.metadata.storage !== 'user' || Object.values(shared.data.entries || {}).some(entry => entry.stmemorybooks && !getStmbMemoryRole(entry)))) {
                    throw createStmbRequestError(409, 'StmbAmbiguousMemoryRole', 'Shared books require ordinary entries with explicit memory ownership.');
                }
                ensureEntriesObject(loaded.data);
                const book = {
                    request: target,
                    data: shared?.data || loaded.data,
                    metadata: loaded.metadata,
                    originalData: shared?.originalData || structuredClone(loaded.data),
                };
                if (shared && shared !== lorebooks[0]) throw createStmbRequestError(400, 'StmbDuplicateGroupLorebook', 'Each character target must be unique.');
                if (!shared) resolvedLorebookKeys.set(resolvedKey, book);
                lorebooks.push(book);
            }

            const canonicalNumber = allocateCanonicalMemoryNumber(lorebooks);
            const inclusionGroup = createCanonicalInclusionGroup(sceneContext, canonicalNumber);
            const primaryBook = lorebooks[0];
            const primarySequence = getNextManagedMemorySequenceNumber(
                primaryBook.data.entries,
                profile?.titleFormat || sceneContext?.titleFormat || null,
            );
            const primaryPayload = createManagedLorebookEntryData(
                primary.memoryObject,
                sceneContext,
                profile,
                primarySequence,
                {
                    characterFilterNames: routingMode === 'group' ? primary.characterFilterNames : [],
                    inclusionGroup,
                    entryMetadata: {
                        STMB_memoryRole: 'group',
                        ...createCanonicalEntryMetadata(
                            inclusionGroup,
                            primaryBook.metadata.name,
                            null,
                            canonicalNumber,
                            true,
                        ),
                        ...(routingMode === 'narrator' ? {
                            STMB_narratorParticipantIds: primary.narratorParticipantIds,
                        } : {}),
                    },
                },
            );
            const primaryEntry = createLorebookEntry(primaryBook.data);
            Object.assign(primaryEntry, primaryPayload);
            primaryEntry.STMB_canonicalEntryUid = primaryEntry.uid;
            const orderClampNotifications = [];
            applyLorebookSettings(primaryEntry, profile, {
                orderNumber: parseSequenceFromTitle(primaryEntry.comment || '') || primarySequence,
                orderNumberLabel: 'memory',
                onOrderClamped: notification => orderClampNotifications.push(notification),
            });
            restoreManagedInclusionGroup(primaryEntry);

            const created = [{
                lorebookName: primaryBook.metadata.name,
                storage: primaryBook.metadata.storage,
                entry: primaryEntry,
            }];
            for (let index = 1; index < lorebooks.length; index++) {
                const book = lorebooks[index];
                const target = book.request;
                if (routingMode === 'group') applyStloCharacterFilters(book.data, target.characterFilterNames);
                const sequence = getNextManagedMemorySequenceNumber(
                    book.data.entries,
                    profile?.titleFormat || sceneContext?.titleFormat || null,
                );
                const payload = createManagedLorebookEntryData(
                    target.memoryObject,
                    sceneContext,
                    profile,
                    sequence,
                    {
                        entryTitle: target.usePrimaryTitle ? primaryEntry.comment : null,
                        characterFilterNames: routingMode === 'group' ? target.characterFilterNames : [],
                        inclusionGroup,
                        entryMetadata: {
                            STMB_memoryRole: 'character',
                            ...createCanonicalEntryMetadata(
                                inclusionGroup,
                                primaryBook.metadata.name,
                                primaryEntry.uid,
                                canonicalNumber,
                                false,
                            ),
                            ...(routingMode === 'narrator' ? {
                                STMB_narratorOwnerIds: target.narratorOwnerIds,
                            } : {}),
                        },
                    },
                );
                const entry = createLorebookEntry(book.data);
                Object.assign(entry, payload);
                applyLorebookSettings(entry, profile, {
                    orderNumber: parseSequenceFromTitle(entry.comment || '') || sequence,
                    orderNumberLabel: 'memory',
                    onOrderClamped: notification => orderClampNotifications.push(notification),
                });
                restoreManagedInclusionGroup(entry);
                created.push({ lorebookName: book.metadata.name, storage: book.metadata.storage, entry });
            }

            await request.activeSessionOperation?.assertAllowed();
            const savedBooks = [];
            try {
                for (const book of resolvedLorebookKeys.values()) {
                    await request.activeSessionOperation?.assertAllowed();
                    await transaction.save(request.user, book.metadata.name, book.data, book.metadata.storage);
                    savedBooks.push(book);
                }
            } catch (error) {
                let rollbackFailed = false;
                for (const book of savedBooks.reverse()) {
                    try {
                        await transaction.save(request.user, book.metadata.name, book.originalData, book.metadata.storage);
                    } catch {
                        rollbackFailed = true;
                    }
                }
                if (rollbackFailed) {
                    throw createStmbRequestError(
                        500,
                        'StmbGroupMemoryRollbackFailed',
                        'The group memory write failed and could not be fully rolled back. Manual review is required.',
                    );
                }
                throw error;
            }

            return {
                canonicalNumber,
                inclusionGroup,
                orderClampNotifications,
                entries: created.map(item => ({
                    lorebookName: item.lorebookName,
                    storage: item.storage,
                    uid: item.entry.uid,
                    title: item.entry.comment,
                    characterFilterNames: item.entry.characterFilter?.names || [],
                })),
            };
        });
        return { ok: true, ...result };
    }
}

router.post('/save-group-memory', async (request, response) => {
    try {
        return response.send(await saveStmbGroupMemory(request));
    } catch (error) {
        if (error.status === 400 || error.status === 403) return sendStmbError(response, error);
        return sendSanitizedStmbError(response, error, {
            logLabel: '[STMB] Group memory save failed',
            type: 'StmbGroupMemoryWriteFailed',
            message: 'The group memory could not be saved.',
        });
    }
});

router.post('/regenerate-entry', async (request, response) => {
    let requestData;
    try {
        requestData = normalizeRegenerationRequest(request.body, request.user);
    } catch (error) {
        return sendStmbError(response, error);
    }

    try {
        const result = await withLorebookManagementTransaction(async transaction => {
            let { data: lorebookData, metadata } = await getLorebookForManagement(
                request.user,
                requestData.lorebookName,
                false,
                'user',
            );
            if (!lorebookData || metadata.storage !== 'user') {
                throw createStmbRequestError(403, 'StmbRegenerationStorageNotAllowed', 'Regeneration is available only for ordinary user lorebooks.');
            }
            ensureEntriesObject(lorebookData);
            const initialState = assertRegenerationEntryState(lorebookData, requestData);

            const saveReplacement = async ({ reread = false } = {}) => {
                if (reread) {
                    const fresh = await getLorebookForManagement(
                        request.user,
                        requestData.lorebookName,
                        false,
                        'user',
                    );
                    if (!fresh?.data || fresh.metadata?.storage !== 'user') {
                        throw createStmbRequestError(409, 'StmbRegenerationTargetChanged', 'The memory entry changed before regeneration could be saved.');
                    }
                    lorebookData = fresh.data;
                    metadata = fresh.metadata;
                    ensureEntriesObject(lorebookData);
                }
                const { target, eligibility } = assertRegenerationEntryState(lorebookData, requestData);
                applyRegenerationReplacement(target, requestData.replacement, {
                    lorebookData,
                    sourceUids: eligibility.sourceUids,
                    contentOnly: eligibility.kind === 'sidePrompt',
                });
                if (request.body.groupPolicy?.characterAware === false && eligibility.kind !== 'sidePrompt'
                    && !target.STMB_narratorOwnerIds && !target.STMB_narratorParticipantIds) delete target.characterFilter;
                await request.activeSessionOperation?.assertAllowed();
                await transaction.save(request.user, metadata.name, lorebookData, 'user');
                return {
                    ok: true,
                    lorebookName: metadata.name,
                    storage: 'user',
                    uid: target.uid,
                };
            };

            if (initialState.eligibility.kind === 'consolidation') {
                return await saveReplacement();
            }
            if (!requestData.chatRef || requestData.expectedChatRevision === null || !requestData.currentChatId) {
                throw createStmbRequestError(400, 'StmbBadRequest', 'Chat-backed regeneration requires chatRef, currentChatId, and expectedChatRevision.');
            }
            const storedChatId = initialState.eligibility.kind === 'sidePrompt'
                ? String(initialState.eligibility.snapshot?.chatId || '').trim()
                : String(initialState.target.STMB_chatId || '').trim();
            if (storedChatId && storedChatId !== requestData.currentChatId) {
                throw createStmbRequestError(409, 'StmbRegenerationChatChanged', 'The memory does not belong to the current chat.');
            }

            const unlockedChatState = await resolveStmbChatState(request, requestData.chatRef);
            assertSqliteChatStorageAvailable(unlockedChatState);
            return await withChatSaveLock(unlockedChatState.sqlitePath, async () => {
                const chatState = initialState.eligibility.kind === 'sidePrompt'
                    ? await resolveStmbChatStateForUuidRange(
                        request,
                        requestData.chatRef,
                        initialState.eligibility.snapshot.sceneStartUuid,
                        initialState.eligibility.snapshot.sceneEndUuid,
                    )
                    : await resolveStmbChatStateForRange(
                        request,
                        requestData.chatRef,
                        initialState.eligibility.sceneStart,
                        initialState.eligibility.sceneEnd,
                    );
                assertSqliteChatStorageAvailable(chatState);
                if (chatState.rangeIdentityMissing) {
                    throw createStmbRequestError(409, 'StmbRegenerationChatChanged', 'The original message range is no longer available.');
                }
                if (initialState.eligibility.kind === 'sidePrompt' && (
                    !Number.isInteger(chatState.resolvedRangeStart)
                    || !Number.isInteger(chatState.resolvedRangeEnd)
                    || chatState.resolvedRangeStart < 0
                    || chatState.resolvedRangeEnd < chatState.resolvedRangeStart
                )) {
                    throw createStmbRequestError(409, 'StmbRegenerationChatChanged', 'The original message range is no longer available.');
                }
                const currentRevision = Math.max(0, Math.trunc(Number(chatState?.header?.chat_revision) || 0));
                if (currentRevision !== requestData.expectedChatRevision) {
                    throw createStmbRequestError(409, 'StmbRegenerationChatChanged', 'The chat changed before regeneration could be saved.');
                }
                if (
                    (initialState.eligibility.kind === 'sidePrompt'
                        ? chatState.resolvedRangeEnd
                        : initialState.eligibility.sceneEnd) >= Number(chatState?.totalMessages || 0) ||
                    (Array.isArray(chatState?.missingRanges) && chatState.missingRanges.length > 0)
                ) {
                    throw createStmbRequestError(409, 'StmbRegenerationChatChanged', 'The original message range is no longer available.');
                }
                return await saveReplacement({ reread: true });
            });
        });
        return response.send(result);
    } catch (error) {
        return sendSanitizedStmbError(response, error, {
            logLabel: '[STMB] Entry regeneration failed',
            type: 'StmbRegenerationFailed',
            message: 'The memory entry could not be regenerated.',
        });
    }
});

router.post('/commit-summaries', async (request, response) => {
    try {
        const result = await withLorebookManagementTransaction(transaction => commitSummaryBatch(request, transaction, request.body));
        return response.send(result);
    } catch (error) {
        return sendSanitizedStmbError(response, error, { logLabel: '[STMB] Consolidation commit failed', type: 'StmbConsolidationCommitFailed', message: 'Consolidation could not be saved.' });
    }
});

/** Shares validation, authorization and the exact receipt-backed write with recovery retries. */
export async function commitSummaryBatch(request, transaction, input, ordinaryOnly = false) {
    const allowedFields = new Set(['batchId', 'batchCreatedAt', 'lorebookName', 'storage', 'summaryCandidates', 'groupPolicy', 'targetTier', 'titleFormat', 'migrated', 'disableOriginals', 'summaryEntrySettings', 'sourceFingerprints', 'sourceIds', 'recovery']);
    if (!input || Object.keys(input).some(key => !allowedFields.has(key))) throw createStmbRequestError(400, 'StmbBadRequest', 'Invalid consolidation request.');
    const recovery = input.recovery;
    if (recovery != null) {
        const scene = recovery.sceneContext;
        const ref = scene?.chatRef;
        const validText = value => typeof value === 'string' && value.length > 0 && value.length <= 512;
        if (!/^[\w-]{1,100}$/.test(recovery.runId || '')
            || Object.keys(recovery).some(key => !['runId', 'sceneContext'].includes(key))
            || (scene !== null && (!scene || !validText(scene.chatId) || Object.keys(scene).some(key => !['chatId', 'chatRef', 'groupId'].includes(key))
            || !ref || Object.keys(ref).some(key => !['type', 'chatId', 'fileName', 'avatarUrl'].includes(key))
            || !(ref.type === 'character' && validText(ref.avatarUrl) && ref.fileName === scene.chatId
                || ref.type === 'group' && ref.chatId === scene.chatId && validText(scene.groupId))))) {
            throw createStmbRequestError(400, 'StmbBadRequest', 'Invalid consolidation recovery context.');
        }
    }
    const lorebookContext = getLorebookContext({ user: request.user, body: input });
    const summaryCandidates = Array.isArray(input.summaryCandidates) ? input.summaryCandidates : null;
    const titleFormat = input.titleFormat;
    const migrated = Boolean(input.migrated);
    const disableOriginals = Boolean(input.disableOriginals);
    const summaryEntrySettings = input.summaryEntrySettings || {};
    const sourceFingerprints = input.sourceFingerprints
        && typeof input.sourceFingerprints === 'object'
        && !Array.isArray(input.sourceFingerprints)
        ? input.sourceFingerprints
        : null;
    const sourceIds = Array.isArray(input.sourceIds) ? input.sourceIds.map(String) : null;

    if (!lorebookContext || !summaryCandidates?.length || !isSummaryTarget(input.targetTier)) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'lorebookName, summaryCandidates, and targetTier are required.');
    }
    const targetTier = Number(input.targetTier);

    const { data: lorebookData, metadata } = await getLorebookForManagement(
        request.user,
        lorebookContext.lorebookName,
        false,
        lorebookContext.storage,
        { rejectSecureShadow: Boolean(request.stmbJobId) },
    );
    if (ordinaryOnly && metadata.storage !== 'user') throw createStmbRequestError(409, 'StmbConsolidationCommitConflict', 'Consolidation recovery requires review. Reload the lorebook and review saved summaries before starting again.');
    ensureEntriesObject(lorebookData);
    await request.activeSessionOperation?.assertAllowed();
    let needsSave = false;
    const result = await commitStmbConsolidation({
        userHandle: request.user.profile.handle,
        metadata,
        data: lorebookData,
        input,
        build: () => {
            const schemaMigrated = migrateLorebookSummarySchema(lorebookData);
            const members = summaryCandidates.flatMap(candidate => candidate?.memberIds || []);
            if (members.some(uid => !sourceFingerprints?.[uid])) {
                throw createStmbRequestError(400, 'StmbBadRequest', 'Missing consolidation source fingerprint.');
            }
            verifySummarySourceFingerprints(lorebookData, sourceFingerprints, [...(sourceIds ?? Object.keys(sourceFingerprints || {})), ...members]);
            if (!hasValidConsolidationSources(lorebookData, input)) {
                throw createStmbRequestError(409, 'StmbConsolidationCommitConflict', 'Invalid consolidation sources.');
            }

            let nextSummaryNumber = getNextSummaryNumber(lorebookData, targetTier);
            const createdEntries = [];
            const orderClampNotifications = [];

            for (const summaryCandidate of summaryCandidates) {
                const entry = createLorebookEntry(lorebookData);
                const entryPayload = createManagedSummaryEntryData(summaryCandidate, {
                    targetTier,
                    titleFormat,
                    sequenceNumber: nextSummaryNumber,
                    sourceEntries: Object.values(lorebookData.entries),
                    includeSourceUids: metadata.storage === 'user',
                });
                Object.assign(entry, entryPayload);
                if (input.groupPolicy?.characterAware === false && !entry.STMB_narratorOwnerIds && !entry.STMB_narratorParticipantIds) delete entry.characterFilter;
                applyLorebookSettings(entry, summaryEntrySettings, {
                    orderNumber: nextSummaryNumber,
                    orderNumberLabel: getSummaryTierLabel(targetTier).toLowerCase(),
                    onOrderClamped: notification => orderClampNotifications.push(notification),
                });
                restoreManagedInclusionGroup(entry);

                if (disableOriginals) {
                    const sourceIds = new Set((summaryCandidate.memberIds || []).map(String));
                    for (const sourceEntry of Object.values(lorebookData.entries)) {
                        if (sourceEntry && sourceIds.has(String(sourceEntry.uid))) {
                            sourceEntry.disable = true;
                            sourceEntry.disabledBySummaryId = entry.uid;
                        }
                    }
                }

                createdEntries.push(structuredClone(entry));
                nextSummaryNumber++;
            }

            needsSave = createdEntries.length > 0 || migrated || schemaMigrated;
            return { createdEntries, orderClampNotifications };
        },
        save: async () => {
            if (!needsSave) return;
            await request.activeSessionOperation?.assertAllowed();
            await transaction.save(request.user, metadata.name, lorebookData, metadata.storage);
        },
    });
    return { ok: true, lorebookName: metadata.name, storage: metadata.storage, ...result,
        recoveryId: metadata.storage === 'user' && result.createdEntries.length > 0 ? input.batchId : null };
}

/** Projects only currently authorized ordinary-book recovery details. */
function consolidationRecoveryView(record) {
    return {
        id: record.id, lorebookName: record.lorebookName, state: record.state, createdAt: record.createdAt,
        targetTier: record.input.targetTier, recovery: record.input.recovery || null,
        summaries: (record.input.summaryCandidates || []).map(candidate => ({ title: String(candidate.title || ''), summary: String(candidate.summary || '') })),
    };
}

router.post('/consolidation-recovery', async (request, response) => {
    try {
        const { action, id, reviewToken } = request.body || {};
        if (!['list', 'review', 'accept', 'resume', 'complete', 'dismiss'].includes(action)) throw createStmbRequestError(400, 'StmbBadRequest', 'Invalid consolidation recovery action.');
        if (action === 'accept' && (typeof reviewToken !== 'string' || !/^[a-f0-9]{64}$/.test(reviewToken))) throw createStmbRequestError(400, 'StmbBadRequest', 'Invalid consolidation review.');
        const result = await withLorebookManagementTransaction(async transaction => {
            const handle = request.user.profile.handle;
            const authorize = async record => {
                const loaded = await getLorebookForManagement(request.user, record.lorebookName, false, 'user');
                if (loaded.metadata.storage !== 'user') throw createStmbRequestError(409, 'StmbConsolidationCommitConflict', 'Consolidation recovery requires review. Reload the lorebook and review saved summaries before starting again.');
                assertLorebookCheckoutForManagement(request.user, loaded.metadata);
                return loaded;
            };
            if (action === 'list') {
                const records = [];
                for (const record of listStmbConsolidationRecoveries(handle)) {
                    try { await authorize(record); records.push(consolidationRecoveryView(record)); }
                    catch { records.push({ id: record.id, state: 'unavailable' }); }
                }
                return { ok: true, records };
            }
            const record = readStmbConsolidationRecovery(handle, id);
            if (!record) throw createStmbRequestError(404, 'StmbRecoveryMissing', 'This consolidation recovery record is unavailable.');
            const loaded = await authorize(record);
            await request.activeSessionOperation?.assertAllowed();
            if (action === 'review') return { ok: true, record: consolidationRecoveryView(record),
                ...reviewStmbConsolidationSources(handle, record, loaded.data) };
            if (action === 'accept') reviewStmbConsolidationSources(handle, record, loaded.data, reviewToken);
            if (action === 'resume' || action === 'accept') {
                if (['completed', 'dismissed', 'needsReview', 'sourceChanged'].includes(record.state)) throw createStmbRequestError(409, 'StmbConsolidationCommitConflict', 'Consolidation recovery requires review. Reload the lorebook and review saved summaries before starting again.');
                try {
                    const saved = await commitSummaryBatch(request, transaction, record.input, true);
                    return { ...saved, record: consolidationRecoveryView(readStmbConsolidationRecovery(handle, id)) };
                } catch (error) {
                    if (error?.status === 409 && error?.type !== 'StmbConsolidationSourceChanged') {
                        record.state = 'needsReview';
                        record.updatedAt = Date.now();
                        writeStmbConsolidationRecovery(handle, record);
                    }
                    throw error;
                }
            }
            if (action === 'complete' && !['saved', 'completed'].includes(record.state)) throw createStmbRequestError(409, 'StmbConsolidationCommitConflict', 'Consolidation recovery requires review. Reload the lorebook and review saved summaries before starting again.');
            if (!['completed', 'dismissed'].includes(record.state)) {
                record.state = action === 'complete' ? 'completed' : 'dismissed';
                record.updatedAt = Date.now();
                writeStmbConsolidationRecovery(handle, record);
            }
            return { ok: true };
        });
        return response.send(result);
    } catch (error) {
        if (isActiveSessionError(error)) return sendActiveSessionRequired(response);
        const safeError = createStmbRequestError(Number.isInteger(error?.status) ? error.status : 500,
            error?.type === 'StmbConsolidationCommitConflict' ? error.type : 'StmbConsolidationRecoveryFailed', 'Consolidation recovery could not finish.');
        return sendSanitizedStmbError(response, safeError, { logLabel: '[STMB] Consolidation recovery failed', type: safeError.type, message: safeError.message });
    }
});

router.post('/upsert-entry-by-title', async (request, response) => {
    const lorebookContext = getLorebookContext(request);
    const title = String(request.body?.title || '').trim();
    const content = request.body?.content != null ? String(request.body.content) : '';
    const defaults = request.body?.defaults || {};
    const metadataUpdates = request.body?.metadataUpdates || {};
    const entryOverrides = request.body?.entryOverrides || {};
    const invalidUpdate = getInvalidLorebookEntryUpdate({ metadataUpdates, entryOverrides });

    if (!lorebookContext || !title) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: 'lorebookName and title are required.',
            },
        });
    }

    if (invalidUpdate) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: `${invalidUpdate.groupName}.${invalidUpdate.key} is reserved. Use the title/content request fields and server-assigned uid instead.`,
            },
        });
    }

    try {
        if (request.body.sidePromptHistory != null) validateSidePromptHistoryRequest(request.body.sidePromptHistory);
        return await withLorebookManagementTransaction(async transaction => {
            const { data: lorebookData, metadata } = await getLorebookForManagement(
                request.user,
                lorebookContext.lorebookName,
                false,
                lorebookContext.storage,
            );
            ensureEntriesObject(lorebookData);

            const { created, entry } = upsertLorebookEntryByTitleData(lorebookData, {
                allowRollback: metadata.storage === 'user',
                sidePromptHistory: request.body.sidePromptHistory,
                title,
                content,
                defaults,
                metadataUpdates,
                entryOverrides,
            });

            await request.activeSessionOperation?.assertAllowed();
            const savedMetadata = await transaction.save(request.user, metadata.name, lorebookData, metadata.storage);
            return response.send({
                ok: true,
                lorebookName: savedMetadata.name,
                storage: savedMetadata.storage,
                created,
                entry,
            });
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

/** Validate and save a reviewed combination under the repository lock. */
export async function combineStmbClipEntries(request) {
    const input = request.body;
    // Explicit storage prevents repository fallback to a protected book.
    if (input?.storage !== 'user' || typeof input.lorebookName !== 'string') {
        throw createStmbRequestError(400, 'StmbBadRequest', 'An ordinary user lorebook is required.');
    }
    const context = getLorebookContext(request);
    const headline = typeof input.title === 'string' ? input.title.trim() : '';
    const draft = typeof input.draft === 'string' ? input.draft.trim() : '';
    const format = input.format === undefined ? DEFAULT_CLIP_FORMAT : input.format;
    const placement = input.entrySettings;
    if (!context || !headline || /[\u0000-\u001F\u007F]/.test(headline)
        || headline.includes('[STMB Clip]') || headline.includes('===') || !draft
        || typeof input.disableOriginals !== 'boolean' || !Array.isArray(input.sources)
        || input.sources.length < 2 || input.sources.some(source => !source || typeof source.uid !== 'string')
        || new Set(input.sources.map(source => source.uid)).size !== input.sources.length
        || (placement !== undefined && (placement === null || typeof placement !== 'object' || Array.isArray(placement)
            || typeof placement.enabled !== 'boolean' || (placement.enabled && (
            ![0, 1, 2, 3, 5, 6, 7].includes(placement.position)
            || !['auto', 'manual', 'reverse'].includes(placement.orderMode)
            || (placement.position === 7 && !String(placement.outletName || '').trim())
            || (placement.orderMode === 'manual' && (!Number.isInteger(placement.orderValue) || placement.orderValue < 0 || placement.orderValue > 9999))
        ))))) {
        throw createStmbRequestError(400, 'StmbBadRequest', 'Invalid Clip combination request.');
    }
    try { validateClipFormat(format); }
    catch { throw createStmbRequestError(400, 'StmbBadRequest', 'Invalid Clip format.'); }
    return await withLorebookManagementTransaction(async transaction => {
        // Recheck reserved status under the same lock as the read and save.
        if (!getLorebookContext(request)) throw createStmbRequestError(400, 'StmbBadRequest', 'An ordinary user lorebook is required.');
        const { data, metadata } = request.stmbJobId
            ? await getLorebookForManagement(request.user, context.lorebookName, false, 'user', { rejectSecureShadow: true })
            : await getLorebookForManagement(request.user, context.lorebookName, false, 'user');
        if (metadata.storage !== 'user') throw createStmbRequestError(400, 'StmbBadRequest', 'An ordinary user lorebook is required.');
        const entries = Object.values(data.entries || {});
        if (request.stmbJobId) {
            const previous = entries.find(item => item.STMB_operationId === request.stmbJobId);
            if (previous) return { ok: true, entry: previous };
            if (hashStmbRollbackState(data) !== request.expectedBookVersion) throw new Error('Changed source');
        }
        const title = `${headline} [STMB Clip]`;
        if (entries.some(entry => String(entry.comment || '').trimEnd() === title)) {
            throw createStmbRequestError(409, 'StmbDuplicateEntryTitle', 'A Clip with this title already exists.');
        }
        if (!areCombineSourcesCurrent(input.sources, entries)) {
            throw createStmbRequestError(409, 'StmbCombineSourcesChanged', 'A selected Clip changed. Generate the draft again.');
        }
        const byUid = new Map(entries.map(entry => [String(entry.uid), entry]));
        const sources = input.sources.map(source => byUid.get(source.uid));
        const keywords = unionClipKeywords(sources);
        const entry = createLorebookEntry(data);
        initializeLorebookEntryDefaults(entry, { vectorized: true, selective: true, order: 100, position: 0 });
        entry.comment = title;
        entry.content = renderClipFormat(format, headline, draft);
        entry.key = keywords;
        entry.constant = false;
        if (placement?.enabled) {
            entry.position = placement.position;
            entry.outletName = placement.position === 7 ? String(placement.outletName).trim() : '';
            if (placement.orderMode === 'manual') entry.order = placement.orderValue;
            if (placement.orderMode === 'reverse') entry.order = 9999;
        }
        const now = new Date().toISOString();
        entry.data = { extensions: { aikobots: {
            topical_clip: {
                version: 2, topic: headline, keywords, source_memory_book: metadata.name,
                last_successful_run_at: now, last_source_snapshot: [], last_message_source: null,
            },
            combined_clips: { version: 1, source_uids: input.sources.map(source => source.uid), combined_at: now },
        } } };
        if (input.format !== undefined) entry.data = withClipFormatData(entry.data, format, headline);
        if (request.stmbJobId) entry.STMB_operationId = request.stmbJobId;
        if (input.disableOriginals) sources.forEach(source => { source.disable = true; });
        await request.activeSessionOperation?.assertAllowed();
        await transaction.save(request.user, metadata.name, data, 'user');
        return { ok: true, lorebookName: metadata.name, storage: 'user', entry };
    });
}

router.post('/combine-clips', async (request, response) => {
    try {
        return response.send(await combineStmbClipEntries(request));
    } catch (error) {
        return sendSanitizedStmbError(response, error, {
            logLabel: '[STMB] Clip combination failed', type: 'StmbInternalError', message: 'Failed to save combined Clip.',
        });
    }
});

router.post('/create-entry', async (request, response) => {
    const lorebookContext = getLorebookContext(request);
    const title = String(request.body?.title || '').trim();
    const content = request.body?.content != null ? String(request.body.content) : '';
    const defaults = request.body?.defaults || {};
    const metadataUpdates = request.body?.metadataUpdates || {};
    const entryOverrides = request.body?.entryOverrides || {};
    const invalidUpdate = getInvalidLorebookEntryUpdate({ metadataUpdates, entryOverrides });

    if (!lorebookContext || !title) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: 'lorebookName and title are required.',
            },
        });
    }

    if (invalidUpdate) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: `${invalidUpdate.groupName}.${invalidUpdate.key} is reserved. Use the title/content request fields and server-assigned uid instead.`,
            },
        });
    }

    try {
        return await withLorebookManagementTransaction(async transaction => {
            const { data: lorebookData, metadata } = await getLorebookForManagement(
                request.user,
                lorebookContext.lorebookName,
                false,
                lorebookContext.storage,
            );
            ensureEntriesObject(lorebookData);

            const duplicate = Object.values(lorebookData.entries)
                .find(entry => String(entry?.comment || '') === title);
            if (duplicate) {
                return response.status(409).send({
                    error: {
                        type: 'StmbDuplicateEntryTitle',
                        message: 'A lorebook entry with this title already exists.',
                    },
                });
            }

            const entry = createLorebookEntry(lorebookData);
            initializeLorebookEntryDefaults(entry, defaults);
            entry.comment = title;
            entry.content = content;
            for (const [key, value] of Object.entries(metadataUpdates)) {
                entry[key] = value;
            }
            for (const [key, value] of Object.entries(entryOverrides)) {
                entry[key] = value;
            }
            await request.activeSessionOperation?.assertAllowed();
            const savedMetadata = await transaction.save(request.user, metadata.name, lorebookData, metadata.storage);
            return response.send({
                ok: true,
                lorebookName: savedMetadata.name,
                storage: savedMetadata.storage,
                created: true,
                entry,
            });
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/update-entry-by-uid', async (request, response) => {
    const lorebookContext = getLorebookContext(request);
    const uid = request.body?.uid;
    const hasTitle = request.body?.title !== undefined;
    const hasContent = request.body?.content !== undefined;
    const title = hasTitle ? String(request.body.title || '').trim() : '';
    const content = hasContent ? String(request.body.content ?? '') : null;
    const expectedContentHash = request.body?.expectedContentHash === undefined || request.body?.expectedContentHash === null
        ? ''
        : String(request.body.expectedContentHash || '').trim();
    const expectedTitle = request.body?.expectedTitle === undefined || request.body?.expectedTitle === null
        ? ''
        : String(request.body.expectedTitle || '');
    const expectedClipType = String(request.body?.expectedClipType || '').trim();
    const expectedDisabled = request.body?.expectedDisabled;
    const clipFormat = request.body?.clipFormat;
    const metadataUpdates = request.body?.metadataUpdates || {};
    const entryOverrides = request.body?.entryOverrides || {};
    const invalidUpdate = getInvalidLorebookEntryUpdate({ metadataUpdates, entryOverrides });

    if (!lorebookContext || uid === undefined || uid === null || uid === '') {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: 'lorebookName and uid are required.',
            },
        });
    }

    if (hasTitle && !title) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: 'title cannot be empty when provided.',
            },
        });
    }

    if (invalidUpdate) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: `${invalidUpdate.groupName}.${invalidUpdate.key} is reserved. Use the title/content request fields and server-assigned uid instead.`,
            },
        });
    }

    if (expectedClipType && !['ordinary', 'topical'].includes(expectedClipType)) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: 'expectedClipType must be "ordinary" or "topical".',
            },
        });
    }

    if (expectedDisabled !== undefined && typeof expectedDisabled !== 'boolean') {
        return response.status(400).send({ error: { type: 'StmbBadRequest', message: 'expectedDisabled must be a boolean.' } });
    }
    if (clipFormat !== undefined && clipFormat !== null
        && (typeof clipFormat !== 'object' || Array.isArray(clipFormat)
            || typeof clipFormat.template !== 'string' || typeof clipFormat.title !== 'string')) {
        return response.status(400).send({ error: { type: 'StmbBadRequest', message: 'Invalid Clip format metadata.' } });
    }
    if (clipFormat?.template) {
        try { validateClipFormat(clipFormat.template); }
        catch { return response.status(400).send({ error: { type: 'StmbBadRequest', message: 'Invalid Clip format.' } }); }
    }

    try {
        return await withLorebookManagementTransaction(async transaction => {
            const { data: lorebookData, metadata } = await getLorebookForManagement(
                request.user,
                lorebookContext.lorebookName,
                false,
                lorebookContext.storage,
            );
            ensureEntriesObject(lorebookData);

            const entry = findLorebookEntryByUid(lorebookData, uid);
            if (!entry) {
                return response.status(404).send({
                    error: {
                        type: 'StmbEntryNotFound',
                        message: 'Lorebook entry was not found.',
                    },
                });
            }

            if ((expectedDisabled !== undefined && Boolean(entry.disable) !== expectedDisabled)
                || (expectedDisabled === undefined && entry.disable && entryOverrides.disable === false)) {
                return response.status(409).send({ error: {
                    type: 'StmbEntryDisabledChanged', code: 'TOPICAL_CLIP_TARGET_CHANGED',
                    message: 'Clip activation changed after draft generation.',
                } });
            }

            if (expectedContentHash && stableHashString(String(entry.content || '')) !== expectedContentHash) {
                return response.status(409).send({
                    error: {
                        type: 'StmbEntryContentChanged',
                        code: 'TOPICAL_CLIP_TARGET_CHANGED',
                        message: 'Lorebook entry content changed after draft generation.',
                    },
                });
            }

            if (!matchesClipReviewTargetIdentity(entry, expectedTitle, expectedClipType)) {
                return response.status(409).send({
                    error: {
                        type: 'StmbEntryIdentityChanged',
                        code: 'CLIP_REVIEW_TARGET_CHANGED',
                        message: 'Lorebook entry identity changed after review generation.',
                    },
                });
            }

            if (hasTitle) {
                const duplicate = Object.values(lorebookData.entries)
                    .find(candidate => candidate !== entry && String(candidate?.comment || '') === title);
                if (duplicate) {
                    return response.status(409).send({
                        error: {
                            type: 'StmbDuplicateEntryTitle',
                            message: 'A lorebook entry with this title already exists.',
                        },
                    });
                }
                entry.comment = title;
            }
            if (hasContent) {
                entry.content = content;
            }
            for (const [key, value] of Object.entries(metadataUpdates)) {
                entry[key] = value;
            }
            for (const [key, value] of Object.entries(entryOverrides)) {
                entry[key] = value;
            }
            if (clipFormat === null) entry.data = withoutClipFormatData(entry.data);
            else if (clipFormat !== undefined) {
                entry.data = withClipFormatData(entry.data, clipFormat.template, clipFormat.title);
                if (!readFormattedClip(entry)) {
                    return response.status(400).send({ error: { type: 'StmbBadRequest', message: 'Clip format does not match content.' } });
                }
            }
            if (hasContent && entry.data?.extensions?.aikobots?.clip_format && !readFormattedClip(entry)) {
                entry.data = withoutClipFormatData(entry.data);
            }

            await request.activeSessionOperation?.assertAllowed();
            const savedMetadata = await transaction.save(request.user, metadata.name, lorebookData, metadata.storage);
            return response.send({
                ok: true,
                lorebookName: savedMetadata.name,
                storage: savedMetadata.storage,
                entry,
            });
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});

router.post('/upsert-entries-batch', async (request, response) => {
    const lorebookContext = getLorebookContext(request);
    const items = Array.isArray(request.body?.items) ? request.body.items : null;

    if (!lorebookContext || !items) {
        return response.status(400).send({
            error: {
                type: 'StmbBadRequest',
                message: 'lorebookName and items are required.',
            },
        });
    }

    for (const item of items) {
        if (!String(item?.title || '').trim()) {
            return response.status(400).send({
                error: {
                    type: 'StmbBadRequest',
                    message: 'Every batch item requires a title.',
                },
            });
        }

        const invalidUpdate = getInvalidLorebookEntryUpdate({
            metadataUpdates: item?.metadataUpdates || {},
            entryOverrides: item?.entryOverrides || {},
        });
        if (invalidUpdate) {
            return response.status(400).send({
                error: {
                    type: 'StmbBadRequest',
                    message: `Batch item "${String(item?.title || '').trim()}": ${invalidUpdate.groupName}.${invalidUpdate.key} is reserved. Use the title/content item fields and server-assigned uid instead.`,
                },
            });
        }
    }

    try {
        for (const item of items) {
            if (item.sidePromptHistory != null) validateSidePromptHistoryRequest(item.sidePromptHistory);
        }
        return await withLorebookManagementTransaction(async transaction => {
            const { data: lorebookData, metadata } = await getLorebookForManagement(
                request.user,
                lorebookContext.lorebookName,
                false,
                lorebookContext.storage,
            );
            ensureEntriesObject(lorebookData);

            const results = [];
            for (const item of items) {
                const result = upsertLorebookEntryByTitleData(lorebookData, {
                    allowRollback: metadata.storage === 'user',
                    sidePromptHistory: item.sidePromptHistory,
                    title: String(item.title || '').trim(),
                    content: item.content != null ? String(item.content) : '',
                    defaults: item.defaults || {},
                    metadataUpdates: item.metadataUpdates || {},
                    entryOverrides: item.entryOverrides || {},
                });
                results.push(result);
            }

            await request.activeSessionOperation?.assertAllowed();
            const savedMetadata = await transaction.save(request.user, metadata.name, lorebookData, metadata.storage);
            return response.send({
                ok: true,
                lorebookName: savedMetadata.name,
                storage: savedMetadata.storage,
                results,
            });
        });
    } catch (error) {
        return sendStmbError(response, error);
    }
});
