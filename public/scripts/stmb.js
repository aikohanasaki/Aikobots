import { SUMMARY_TARGETS, MAX_SUMMARY_TIER, normalizeAutoConsolidationTargetTiers, requireSummaryTarget } from './stmb-tiers.js';
import { saveConsolidationBatch, getConsolidationConsumedIds, buildConsolidationRecoveryContext } from './stmb-consolidation-commit.js';
import { captureStmbGroupPolicy, applyStmbGroupPolicy, filterStmbMemoryRole, getStmbMemoryRole, hasStmbSharedRoles } from './stmb-group-policy.js';
import { evaluateStmbAutoSummary } from './stmb-auto-summary-policy.js';
import { MEMORY_REMINDER_DEFAULTS, normalizeReminderInterval, createMemoryReminderController } from './stmb-memory-reminders.js';
import { getStmbOperations, resolveStmbOperation, prepareStmbOperation, cancelUnstartedStmbOperation, getStmbRecoveryErrorMessage, resolveStmbConsolidationRecovery } from './stmb-api.js';
import { CHAT_SAVE_RESULT, saveMetadata, saveSettings } from '../script.js';
import { requestStmbJob } from './stmb-api.js';
import {
    applyChunkedChatPayload,
    chat,
    chatElement,
    chat_metadata,
    eventSource,
    event_types,
    getCurrentChatId,
    getActiveChatIdentity,
    getFirstDisplayedMessageId,
    hasActiveMessageEditSession,
    isChatSynchronized,
    jumpToMessageWindow,
    name1,
    name2,
    reloadCurrentChat,
    refreshAfterStmbSave,
    renderMessageWindow,
    scrollChatElementIntoView,
    scrollChatToBottom,
    saveSettingsDebounced,
    toggleTopChatSidebar,
} from '../script.js';
import { DOMPurify } from '../lib.js';
import { getContext, saveMetadataDebounced } from './extensions.js';
import { power_user } from './power-user.js';
import {
    commitStmbSummaries,
    generateStmbMemory,
    generateStmbSummary,
    generateStmbText,
    listStmbContextSettings,
    migrateStmbContextSettingsLorebookReference,
    regenerateStmbEntry,
    saveStmbMemoryEntry,
    saveStmbGroupMemoryEntries,
    syncStmbGroupStloMetadata,
} from './stmb-api.js';
import { closeActiveMemoryPreviewPopups, showAdvancedOptionsPopup, showAutoConsolidationPromptPopup, showAutoSummaryDecisionPopup, showConfirmationPopup, showConsolidationPreviewPopup, showFailedSummaryResponsePopup, showLorebookPickerPopup, showMemoryPreviewPopup, showRegenerationReviewPopup, showStmbPromptOrderPopup, showSummaryConsolidationOptionsPopup } from './stmb-popups.js';
import { Popup, POPUP_RESULT, POPUP_TYPE } from './popup.js';
import { applyLocale, getCurrentLocale, t, translate } from './i18n.js';
import { getPromptTableSort, mountPromptTableSort } from './stmb-view-sort.js';
import { SlashCommandParser } from './slash-commands/SlashCommandParser.js';
import { SlashCommand } from './slash-commands/SlashCommand.js';
import { ARGUMENT_TYPE, SlashCommandArgument, SlashCommandNamedArgument } from './slash-commands/SlashCommandArgument.js';
import { SlashCommandEnumValue } from './slash-commands/SlashCommandEnumValue.js';
import { applyLoadedChatMessageVisibility, hideChatMessageRange } from './chats.js';
import { groups, selected_group } from './group-chats.js';
import { getRegexScripts, runRegexScript } from './extensions/regex/engine.js';
import { getLorebookStorageForRequest, isReservedTemplateWorldName, loadWorldInfo, METADATA_KEY, openLorebookOrderingDialog, registerStmbCompactionHandler, registerStmbRegenerationHandler, reloadEditor, world_names, worldInfoCache } from './world-info.js';
import { buildOpenAIGenerateData, oai_settings } from './openai.js';
import { SECRET_KEYS, secret_state } from './secrets.js';
import { buildMemoryPromptText } from './stmb-prompt-assembly.js';
import { resolvePromptBlockOrder } from './stmb-prompt-order.js';
import {
    applyDeletedMessageToSceneState,
    applyStmbConnectionProfileSelection,
    applyStmbProfileConnection,
    applyStmbMaxTokensToGenerateData,
    parseSceneRange,
    compiledSceneToText,
    createDefaultStmbProfile,
    findOverlappingManagedMemoryEntry,
    formatMemoryTitle,
    normalizeLorebookEntrySettings,
    normalizeStmbMemoryBoundaryMode,
    STMB_DEFAULT_MAX_TOKENS,
    STMB_DEFAULT_MEMORY_SCHEMA,
    STMB_DEFAULT_TITLE_FORMAT,
    STMB_DEFAULT_TITLE_FORMATS,
    STMB_MEMORY_BOUNDARY_MODES,
    STMB_MANAGED_FLAG,
    STMB_METADATA_KEY,
    compileScene,
    getActiveStmbProfile,
    resolveStmbProfileIndex,
    resolveStmbConsolidationPromptKey,
    getSceneMessageVisibilityStats,
    getStmbGroupParticipantConfirmationPolicy,
    getStmbProviderTruncationCode,
    getStmbConnectionProfileApiKeyError,
    identifyManagedMemoryEntries,
    normalizeStmbCharacterFilterNames,
    normalizeStmbSettings,
    parseStmbCatchupCommandArgs,
    parseSequenceFromTitle,
    parseStructuredMemoryResponse,
    resolveStmbAIReferenceManualLocale,
    resolveStmbChatCopyKind,
    resolveStmbProfileConnectionSummary,
    shouldBlockStmbMemoryPreparation,
    buildStmbCatchupChunks,
} from './stmb-core.js';
import { buildStmbSceneContext, captureStmbSceneRange, fetchStmbChatRangeInfo, getStmbChatKey, isPassiveStmbFlushSuppressedForChat } from './stmb-scene.js';
import { isMobile } from './RossAscends-mods.js';
import {
    CONSOLIDATION_REGENERATION_PRESET_KEY,
    GROUP_CHAT_CONSOLIDATION_PRESET_KEY,
    STMB_REGENERATION_RESPONSE_SCHEMA,
    STMB_SUMMARY_RESPONSE_SCHEMA,
    buildConsolidationKeywordPrompt,
    buildBriefsFromEntries,
    buildSummaryAnalysisPrompt,
    createSummaryCandidatesFromResponse,
    fingerprintLorebookEntry,
    getDefaultSummaryMinChildren,
    getDefaultSummaryTitleFormat,
    getSummaryTierLabel,
    groupSummarySources,
    getSourceTierForTarget,
    formatSummaryTitle,
    identifyEligibleSummarySourceEntries,
    identifyManagedSummaryEntries,
    migrateLorebookSummarySchema,
    normalizeSummaryMinChildren,
    parseConsolidationKeywordsResponse,
    parseSummaryJsonResponse,
    pluralizeSummaryLabel,
    resolveConsolidationCandidateKeywords,
    resolveSelectedSummarySourceEntries,
} from './stmb-summary.js';
import { stableHashString } from './hashing.js';
import { buildConsolidationWorkItemPrompt } from './stmb-consolidation-work-item-policy.js';
import { buildStmbGroupStloReconciliationTargets } from './stmb-group-stlo-policy.js';
import {
    buildRegenerationJobInput,
    buildRegenerationIndexes,
    getRegenerationEligibility,
    getRegenerationEntryByUid,
    hashRegenerationEntry,
    hasLinkedManualGroupMetadata,
    isCanonicalLinkedGroupMemory,
    isLinkedManualGroupEntry,
    isRegenerationSourceChatCurrent,
    selectPreviousRegenerationMemories,
} from './stmb-regeneration.js';
import {
    buildQueuedAfterMemorySidePromptJobs,
    prepareSidePromptSubmission,
    evaluateTrackers,
    firstRunInitSidePrompts,
    generateSidePromptFromSnapshot,
    runSidePrompt,
    runSidePromptSet,
    snapshotSidePromptProfile,
    toggleSidePromptEnabled,
} from './stmb-sideprompts.js';
import {
    firstRunInitArcPromptPresets,
    duplicateArcPromptPresetFile,
    exportArcPromptPresetsJsonFile,
    getCachedArcPromptDisplayName,
    getCachedArcPromptText,
    getRequiredArcPromptText,
    importArcPromptPresetsJsonFile,
    isGroupChatOnlyPreset,
    isRegenerationOnlyPreset,
    listCachedArcPromptPresets,
    recreateBuiltInArcPromptOverridesFile,
    removeArcPromptPresetFile,
    selectConsolidationDefaultPresetKey,
    upsertArcPromptPresetFile,
} from './stmb-arc-prompt-manager.js';
import {
    duplicateSummaryPromptPresetFile,
    exportSummaryPromptPresetsJsonFile,
    firstRunInitSummaryPromptPresets,
    getCachedSummaryPromptDisplayName,
    getCachedSummaryPromptText,
    getRequiredSummaryPromptText,
    importSummaryPromptPresetsJsonFile,
    listCachedSummaryPromptPresets,
    recreateBuiltInSummaryPromptOverridesFile,
    removeSummaryPromptPresetFile,
    upsertSummaryPromptPresetFile,
} from './stmb-summary-prompt-manager.js';
import {
    applySidePromptMacros,
    buildSidePromptMacroSuggestion,
    collectTemplateRuntimeMacros,
    extractMacroTokens,
    formatQuotedSidePromptName,
    isValidMacroToken,
    parseSidePromptCommandInput,
} from './stmb-sideprompt-macros.js';
import {
    duplicateTemplate,
    duplicateSet,
    exportSidePromptsJson,
    collectSetRuntimeMacros,
    getCachedSetSnapshot,
    getCachedTemplateSnapshot,
    getSet,
    getTemplate,
    importSidePromptsJson,
    listSets,
    listTemplates,
    recreateBuiltInSidePrompt,
    recreateBuiltInSidePrompts,
    removeSet,
    removeTemplate,
    upsertSet,
    upsertTemplate,
} from './stmb-sideprompts-manager.js';
import {
    CLIP_REVIEW_TEMPLATE_KEY,
    MEMORY_ASSISTANCE_MODE_OFF,
    getSelectedClipReviewUids,
    normalizeMemoryAssistanceMode,
} from './stmb-clip-review-policy.js';
import { escapeHtml, flashHighlight, withGoBackButton } from './utils.js';
import { createAikobotsUuid, isSameChatIdentity } from './chat-identities.js';
import { ensureResolvedLorebookName, isStmbLorebookHandledError } from './stmb-lorebook.js';
import { createStmbTask, getActiveStmbTaskCount, hasActiveStmbTasks, isStmbAbortError, stopAllStmbTasks, throwIfStmbAborted } from './stmb-tasks.js';
import { getTokenCountAsync } from './tokenizers.js';
import { cloneStloSettings } from './stlo-utils.js';
import { initStmbMacros, refreshStmbMacroCache } from './stmb-macros.js';
import {
    getCharacterMemoryBookLock,
    getCharacterMemoryBookLockStatus,
    moveCharacterMemoryBookLock,
    refreshCharacterMemoryBookLockName,
    removeCharacterMemoryBookLock,
    resolveManualGroupCharacterBindings,
    resolveManualLorebookForCharacter,
    setCharacterMemoryBookLock,
} from './stmb-character-memory-book-locks.js';
import {
    applyConnectionProfileSnapshot,
    createConnectionProfileRequestSnapshot,
    getSupportedConnectionProfiles,
} from './connection-profile-request.js';
import {
    configureStmbClipRuntime,
    reviewDurableClip,
    compactStmbEntry,
    hideFloatingClipButton,
    initializeFloatingClipButton,
    isReviewableCompactionEntry,
    refreshFloatingClipButtonSetting,
    showStmbEntryReviewPopup,
    showTopicalClipPopup,
} from './stmb-clips.js';
import {
    buildQueuedMemoryAssistanceJobs,
    prepareAssistanceSubmission,
    configureStmbClipReviewRuntime,
    showClipReviewSuggestionsPopup,
} from './stmb-clip-review.js';
import {
    awaitStmbJobApproval,
    cancelAllStmbJobs,
    enqueueStmbJob,
    getStmbJobStoreSnapshot,
    hasActiveStmbJobs,
    initStmbJobsUi,
    registerStmbJobExecutor,
    respondToStmbJobApproval,
    openStmbJobReview,
    refreshStmbJobs,
    getStmbBackgroundProvider,
    submitStmbJob,
    actOnStmbJob,
    subscribeToStmbJobs,
    updateStmbJobsForLorebookReference,
} from './stmb-jobs.js';
import {
    buildAdditionalContextSourceOptionsHtml,
    readAdditionalContextSourceSetting,
    resolveAdditionalContextEntriesForKey,
    getOrdinaryStmbContextKey,
    showStmbContextSettingsPopup,
    STMB_CONTEXT_NONE_KEY,
} from './stmb-context-settings.js';
import {
    buildNarratorCopyTargets,
    createNarratorMember,
    ensureNarratorConfig,
    getNarratorCastFromMessage,
    getNarratorParticipantNames,
    isNarratorModeActive,
    mergeNarratorLorebookEntries,
    migrateNarratorLorebookReference,
    normalizeMultiCharacterSnapshot,
    renameNarratorMember,
    setNarratorActiveCast,
    stampNarratorCast,
    validateNarratorBindings,
    validateNarratorMemberBinding,
} from './stmb-narrator-mode.js';

const $ = window.jQuery;
const STMB_AI_REFERENCE_MANUAL_DOWNLOAD_ROOT = 'https://github.com/aikohanasaki/SillyTavern-MemoryBooks/raw/refs/heads/main/userguides';
const STMB_AI_REFERENCE_MANUAL_TREE_URL = 'https://github.com/aikohanasaki/SillyTavern-MemoryBooks/tree/main/userguides';
let stmbSettings = normalizeStmbSettings();
let activeRootTask = null;
let memoryPreparationInProgress = false;
let stmbInitialized = false;
let sceneButtonsBound = false;
let slashCommandsRegistered = false;
let lastFailedSummaryContext = null;
let sidePromptNameCache = [];
let sidePromptSetNameCache = [];
let activeSettingsPopupDialog = null;
let narratorCastDrawer = null;
let narratorCastDrawerDragState = null;
let narratorGenerationSnapshot = null;
let narratorGenerationType = null;
let narratorGenerationChatKey = null;
const pendingPassiveChecksByChat = new Map();
const deferredPostSaveEffectsByChat = new Map();
let plannerStatusPollHandle = null;
let plannerStatusPollInFlight = false;
const handledPlannerTerminalJobUpdates = new Map();
const handledPlannerApprovalPrompts = new Map();
let plannerChatReloadPromise = null;
const activePlannerApprovalPrompts = new Set();
const OPEN_APPROVAL_EVENT = 'stmb:open-job-approval';
const PLANNER_ACTIVE_JOB_STATUSES = new Set(['pending', 'running', 'awaiting_approval']);
const PLANNER_TERMINAL_JOB_STATUSES = new Set(['completed', 'failed', 'canceled', 'rejected', 'skipped']);
const PLANNER_RECENT_JOB_WINDOW_MS = 15 * 60 * 1000;
const PLANNER_UI_MAX_ROWS = 12;
const DEFAULT_ARC_PROMPT_KEY = 'arc_default';
let latestPlannerJobs = [];
let plannerStatusUiInitialized = false;
let plannerStatusBadge = null;
const dismissedPlannerNotificationIds = new Set();
let memoryBoundaryButton = null;
let chatEndButton = null;
let floatingJumpButtonDragState = null;
const FLOATING_JUMP_BUTTON_SIZE = 36;
const FLOATING_JUMP_BUTTON_MARGIN = 12;
const FLOATING_JUMP_BUTTON_WAND_GAP = 8;
const MEMORY_BOUNDARY_BUTTON_DEFAULT_BOTTOM = 112;
const MEMORY_BOUNDARY_BUTTON_DEFAULT_RIGHT = 18;
const CHAT_END_BUTTON_DEFAULT_BOTTOM = 64;
const CHAT_END_BUTTON_DEFAULT_RIGHT = 18;

/** Returns the direct GitHub download URL for the current locale's AI Reference Manual. */
function getAIReferenceManualUrl(locale = getCurrentLocale()) {
    const manualLocale = resolveStmbAIReferenceManualLocale(locale);
    const filename = `Memory_Books_AI_Reference_Manual_${manualLocale}.md`;
    return `${STMB_AI_REFERENCE_MANUAL_DOWNLOAD_ROOT}/${filename}`;
}

const DURABLE_SYNC_STATE_KEYS = [
    'sceneStart',
    'sceneEnd',
    'highestMemoryProcessed',
    'highestMemoryProcessedManuallySet',
    'autoSummaryNextPromptAt',
    'memoryReminderState',
    'manualLorebook',
    'manualCharacterLorebooks',
    'narratorMode',
    'contextSettingKey',
    'autoConsolidationLastPromptCounts',
    'autoRollbackPolicy',
];

function getClientPlannerJobStatus(job = {}) {
    switch (String(job?.state || '')) {
        case 'queued':
            return 'pending';
        case 'awaiting_approval':
            return 'awaiting_approval';
        case 'completed':
            return 'completed';
        case 'failed':
            return 'failed';
        case 'canceled':
            return 'canceled';
        case 'rejected':
            return 'rejected';
        case 'skipped':
            return 'skipped';
        default:
            return 'running';
    }
}

function getClientPlannerJobKind(job = {}) {
    const type = String(job?.type || '');
    const approvalKind = String(job?.approvalRequest?.kind || '');
    const state = String(job?.state || '');

    if (['regenerationApproval', 'compactionApproval', 'topicalClipApproval'].includes(approvalKind)) return approvalKind;
    if (approvalKind === 'memoryApproval' || approvalKind === 'sidePromptApproval' || approvalKind === 'consolidationApproval'
        || approvalKind === 'memoryAssistanceSelection' || approvalKind === 'memoryAssistanceTokenWarning') {
        return approvalKind;
    }

    if (state === 'awaiting_approval') {
        if (type === 'sidePrompt' || type === 'sidePromptBatch') {
            return 'sidePromptApproval';
        }
        if (type === 'memory') {
            return 'memoryApproval';
        }
        if (type === 'consolidation') {
            return 'consolidationApproval';
        }
    }

    switch (type) {
        case 'memoryApproval':
            return 'memoryApproval';
        case 'sidePromptApproval':
            return 'sidePromptApproval';
        case 'consolidationApproval':
            return 'consolidationApproval';
        case 'sidePrompt':
        case 'sidePromptBatch':
            return 'sidePrompt';
        case 'consolidation':
            return 'consolidationCheck';
        case 'memoryAssistance':
            return 'memoryAssistance';
        case 'regeneration':
            return 'regeneration';
        case 'combineClips':
        case 'topicalClip':
        case 'compaction':
            return type;
        case 'memory':
        default:
            return 'memory';
    }
}

function mapClientJobToPlannerJob(job = {}) {
    const updatedAt = Number(job?.updatedAt || job?.finishedAt || job?.startedAt || job?.createdAt || Date.now());
    return {
        id: String(job?.id || ''),
        durable: job.durable,
        version: job.version,
        status: getClientPlannerJobStatus(job),
        kind: getClientPlannerJobKind(job),
        createdAt: Number(job?.createdAt || 0),
        startedAt: Number(job?.startedAt || 0),
        updatedAt,
        clientHandledAt: Number(job?.clientHandledAt || 0),
        error: job?.error ? structuredClone(job.error) : null,
        result: job.result,
        payload: job.payload,
        approvalRequest: job.approvalRequest,
        sceneContext: job.sceneContext,
    };
}

async function listStmbPlannerJobs() {
    const snapshot = getStmbJobStoreSnapshot();
    const jobs = [];

    for (const store of Object.values(snapshot || {})) {
        if (Array.isArray(store?.runningJobs) && store.runningJobs.length > 0) {
            jobs.push(...store.runningJobs.map(mapClientJobToPlannerJob));
        } else if (store?.runningJob) {
            jobs.push(mapClientJobToPlannerJob(store.runningJob));
        }
        if (Array.isArray(store?.queue)) {
            jobs.push(...store.queue.map(mapClientJobToPlannerJob));
        }
        if (Array.isArray(store?.recentHistory)) {
            jobs.push(...store.recentHistory.map(mapClientJobToPlannerJob));
        }
    }

    jobs.sort((left, right) => Number(right?.updatedAt || 0) - Number(left?.updatedAt || 0));
    return { jobs };
}

async function getStmbPlannerChatState({ sceneContext } = {}) {
    return {
        state: structuredClone({ ...getStmbState(resolveStmbStateChatKey(sceneContext)) }),
    };
}

async function respondStmbPlannerApproval(input = {}) {
    return respondToStmbJobApproval(input);
}

async function acknowledgeStmbPlannerJobs() {
    return { ok: true };
}


function applyServerPlannerStateToLocal(state = {}, chatScope = null) {
    const localState = getStmbState(chatScope);
    const hasServerState = DURABLE_SYNC_STATE_KEYS.some(key => Object.hasOwn(state, key));
    if (!hasServerState) {
        return;
    }

    for (const key of DURABLE_SYNC_STATE_KEYS) {
        if (Object.hasOwn(state, key)) {
            localState[key] = structuredClone(state[key]);
        } else {
            delete localState[key];
        }
    }
}

async function syncCurrentChatPlannerState(sceneContext = buildStmbSceneContext()) {
    const sceneChatKey = resolveStmbStateChatKey(sceneContext);
    try {
        const result = await getStmbPlannerChatState({ sceneContext });
        if (sceneChatKey !== getCurrentPlannerChatKey()) {
            return;
        }
        applyServerPlannerStateToLocal(result?.state || {}, sceneContext);
        renderAllSceneButtons();
        await refreshOpenSettingsPopupSceneState();
    } catch (error) {
        console.warn('STMB planner state sync failed', error);
    }
}

function getCurrentPlannerChatKey() {
    try {
        return getStmbChatKey(buildStmbSceneContext());
    } catch {
        return '';
    }
}

function isSceneContextCurrent(sceneContext = null) {
    const targetChatKey = sceneContext
        ? String(getStmbChatKey(sceneContext) || '').trim()
        : getCurrentPlannerChatKey();
    const currentChatKey = getCurrentPlannerChatKey();
    return Boolean(targetChatKey) && targetChatKey === currentChatKey;
}

function getPlannerJobChatKey(job = {}) {
    try {
        return getStmbChatKey(job?.sceneContext || {});
    } catch {
        return '';
    }
}

function isPlannerJobForCurrentChat(job = {}) {
    const currentChatKey = getCurrentPlannerChatKey();
    return Boolean(currentChatKey) && currentChatKey === getPlannerJobChatKey(job);
}

function isPlannerJobActive(job = {}) {
    return PLANNER_ACTIVE_JOB_STATUSES.has(String(job?.status || ''));
}

function isPlannerJobTerminal(job = {}) {
    return PLANNER_TERMINAL_JOB_STATUSES.has(String(job?.status || ''));
}

function getPlannerStatusTone(job = {}) {
    const status = String(job?.status || '');
    if (status === 'awaiting_approval') {
        return 'stmb-planner-status-tone-awaiting';
    }
    if (status === 'failed' || status === 'rejected') {
        return 'stmb-planner-status-tone-failed';
    }
    if (status === 'canceled' || status === 'skipped') {
        return 'stmb-planner-status-tone-canceled';
    }
    if (status === 'completed') {
        return 'stmb-planner-status-tone-completed';
    }
    if (isPlannerJobActive(job)) {
        return 'stmb-planner-status-tone-running';
    }
    return '';
}

function getPlannerStatusLabel(job = {}) {
    switch (String(job?.status || '')) {
        case 'pending':
            return 'Queued';
        case 'running':
            return 'Running';
        case 'awaiting_approval':
            return 'Awaiting approval';
        case 'completed':
            return 'Completed';
        case 'failed':
            return 'Failed';
        case 'canceled':
            return 'Canceled';
        case 'rejected':
            return 'Rejected';
        case 'skipped':
            return 'Skipped';
        default:
            return 'Queued';
    }
}

function summarizePlannerJobs(jobs = []) {
    const summary = {
        running: 0,
        queued: 0,
        awaitingApproval: 0,
        recentFailures: 0,
        recentTerminal: 0,
    };
    const cutoff = Date.now() - PLANNER_RECENT_JOB_WINDOW_MS;

    for (const job of Array.isArray(jobs) ? jobs : []) {
        const status = String(job?.status || '');
        const updatedAt = Number(job?.updatedAt || 0);

        if (status === 'running') {
            summary.running += 1;
            continue;
        }
        if (status === 'pending') {
            summary.queued += 1;
            continue;
        }
        if (status === 'awaiting_approval') {
            summary.awaitingApproval += 1;
            continue;
        }
        if (isPlannerJobTerminal(job) && updatedAt >= cutoff) {
            summary.recentTerminal += 1;
            if (status === 'failed' || status === 'rejected') {
                summary.recentFailures += 1;
            }
        }
    }

    summary.active = summary.running + summary.queued + summary.awaitingApproval;
    return summary;
}

function pruneDismissedPlannerNotifications(jobs = latestPlannerJobs) {
    if (dismissedPlannerNotificationIds.size === 0) {
        return;
    }

    const visibleTerminalIds = new Set(
        (Array.isArray(jobs) ? jobs : [])
            .filter(job => isPlannerJobTerminal(job))
            .map(job => String(job?.id || ''))
            .filter(Boolean),
    );

    for (const jobId of dismissedPlannerNotificationIds) {
        if (!visibleTerminalIds.has(jobId)) {
            dismissedPlannerNotificationIds.delete(jobId);
        }
    }
}

function getPlannerJobsForNotifications(jobs = latestPlannerJobs) {
    return (Array.isArray(jobs) ? jobs : []).filter(job => {
        if (!isPlannerJobTerminal(job)) {
            return true;
        }
        return !dismissedPlannerNotificationIds.has(String(job?.id || ''));
    });
}

function formatPlannerElapsed(job = {}) {
    const end = isPlannerJobActive(job)
        ? Date.now()
        : Number(job?.updatedAt || 0);
    const start = Number(job?.startedAt || job?.createdAt || 0);
    if (!(start > 0) || !(end >= start)) {
        return '';
    }

    const elapsedSeconds = Math.max(0, Math.floor((end - start) / 1000));
    if (elapsedSeconds < 60) {
        return `${elapsedSeconds}s`;
    }

    const minutes = Math.floor(elapsedSeconds / 60);
    const seconds = elapsedSeconds % 60;
    if (minutes < 60) {
        return `${minutes}m ${seconds}s`;
    }

    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes}m`;
}

function getPlannerJobChatLabel(job = {}) {
    if (isPlannerJobForCurrentChat(job)) {
        return 'This chat';
    }

    const sceneContext = job?.sceneContext && typeof job.sceneContext === 'object'
        ? job.sceneContext
        : {};
    const characterName = String(sceneContext?.characterName || '').trim();
    if (characterName) {
        return characterName;
    }

    const chatId = String(sceneContext?.chatId || '').trim();
    if (chatId) {
        return chatId;
    }

    return 'Other chat';
}

function getPlannerJobLorebookName(job = {}) {
    return String(
        job?.result?.lorebookName
        || job?.payload?.lorebookName
        || job?.payload?.storage?.lorebookName
        || '',
    ).trim();
}

function getPlannerJobsForUi(jobs = latestPlannerJobs) {
    const visibleJobs = getPlannerJobsForNotifications(jobs);
    const cutoff = Date.now() - PLANNER_RECENT_JOB_WINDOW_MS;
    const activeJobs = [];
    const recentTerminalJobs = [];

    for (const job of visibleJobs) {
        if (isPlannerJobActive(job)) {
            activeJobs.push(job);
            continue;
        }

        if (isPlannerJobTerminal(job) && Number(job?.updatedAt || 0) >= cutoff) {
            recentTerminalJobs.push(job);
        }
    }

    const statusRank = {
        awaiting_approval: 0,
        running: 1,
        pending: 2,
        failed: 3,
        rejected: 4,
        canceled: 5,
        skipped: 6,
        completed: 7,
    };
    const sortByPriority = (left, right) => {
        const leftRank = statusRank[String(left?.status || '')] ?? 99;
        const rightRank = statusRank[String(right?.status || '')] ?? 99;
        if (leftRank !== rightRank) {
            return leftRank - rightRank;
        }
        return Number(right?.updatedAt || right?.createdAt || 0) - Number(left?.updatedAt || left?.createdAt || 0);
    };

    activeJobs.sort(sortByPriority);
    recentTerminalJobs.sort(sortByPriority);

    return [...activeJobs, ...recentTerminalJobs].slice(0, PLANNER_UI_MAX_ROWS);
}

function getSharedSidebarElements() {
    const sidebar = document.getElementById('top_chat_sidebar');
    const container = document.getElementById('top_chat_sidebar_container');
    const loader = document.getElementById('top_chat_sidebar_loader');
    const title = sidebar?.querySelector('.dragTitle') || null;
    const chatButton = document.getElementById('top_chat_bar_toggle_sidebar');
    const plannerButton = document.getElementById('top_chat_bar_toggle_stmb_sidebar');
    const plannerIcon = plannerButton?.querySelector('.stmb-planner-status-icon') || null;
    return { sidebar, container, loader, title, chatButton, plannerButton, plannerIcon };
}

function isPlannerSidebarVisible() {
    const { sidebar } = getSharedSidebarElements();
    return Boolean(sidebar?.classList.contains('visible') && sidebar?.dataset?.sidebarMode === 'stmb');
}

function ensurePlannerStatusBadge(button) {
    let badge = button?.querySelector('.stmb-planner-status-badge');
    if (badge instanceof HTMLElement) {
        return badge;
    }

    badge = document.createElement('span');
    badge.className = 'stmb-planner-status-badge';
    badge.hidden = true;
    button?.appendChild(badge);
    return badge;
}

function syncPlannerToggleButton() {
    const { chatButton, plannerButton, plannerIcon } = getSharedSidebarElements();
    if (!(plannerButton instanceof HTMLElement)) {
        return;
    }

    const visibleJobs = getPlannerJobsForNotifications(latestPlannerJobs);
    const summary = summarizePlannerJobs(visibleJobs);
    const badgeCount = summary.active > 0 ? summary.active : summary.recentFailures;
    const plannerVisible = isPlannerSidebarVisible();
    const chatVisible = Boolean(chatButton instanceof HTMLElement
        && getSharedSidebarElements().sidebar?.classList.contains('visible')
        && getSharedSidebarElements().sidebar?.dataset?.sidebarMode === 'chat');

    plannerButton.className = 'top_chat_bar_button stmb-planner-status-button';
    plannerButton.title = plannerVisible ? 'Close Memory Books sidebar' : 'Open Memory Books sidebar';
    plannerButton.setAttribute('aria-label', plannerButton.title);
    plannerButton.setAttribute('aria-pressed', String(plannerVisible));
    plannerButton.classList.toggle('active', plannerVisible);
    plannerButton.classList.toggle('stmb-planner-status-attention', summary.awaitingApproval > 0);
    plannerButton.classList.toggle('stmb-planner-status-failed', summary.active === 0 && summary.recentFailures > 0);
    if (plannerIcon instanceof HTMLElement) {
        plannerIcon.className = 'fa-fw fa-solid fa-book stmb-planner-status-icon';
    }

    if (chatButton instanceof HTMLElement) {
        chatButton.classList.toggle('active', chatVisible);
    }

    plannerStatusBadge = ensurePlannerStatusBadge(plannerButton);
    plannerStatusBadge.hidden = badgeCount <= 0;
    plannerStatusBadge.textContent = badgeCount > 0 ? String(badgeCount) : '';
    plannerStatusBadge.classList.toggle('stmb-planner-status-badge-failed', summary.active === 0 && summary.recentFailures > 0);
    plannerStatusBadge.classList.toggle('stmb-planner-status-badge-attention', summary.awaitingApproval > 0);
}

function addPlannerNotificationDismissals() {
    for (const job of latestPlannerJobs) {
        if (isPlannerJobTerminal(job)) {
            const jobId = String(job?.id || '');
            if (jobId) {
                dismissedPlannerNotificationIds.add(jobId);
            }
        }
    }
}

function buildPlannerSidebarActionButton(label, action, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu_button';
    button.dataset.action = action;
    button.textContent = label;
    if (disabled) {
        button.disabled = true;
        button.classList.add('disabled');
    }
    return button;
}

function getFocusedPlannerSidebarAction(container) {
    if (!(container instanceof HTMLElement) || !(document.activeElement instanceof HTMLElement) || !container.contains(document.activeElement)) {
        return '';
    }

    const focusedAction = document.activeElement.closest('.stmb-top-chat-actions [data-action]');
    return focusedAction instanceof HTMLElement
        ? String(focusedAction.dataset.action || '')
        : '';
}

function findPlannerSidebarActionButton(container, action) {
    if (!(container instanceof HTMLElement) || !action) {
        return null;
    }

    for (const candidate of container.querySelectorAll('.stmb-top-chat-actions [data-action]')) {
        if (candidate instanceof HTMLButtonElement && String(candidate.dataset.action || '') === action) {
            return candidate;
        }
    }

    return null;
}

function createPlannerSidebarJobItem(job) {
    const item = document.createElement('div');
    item.className = `top_chat_sidebar_item stmb-top-chat-item ${getPlannerStatusTone(job)}`.trim();
    if (isPlannerApprovalJob(job)) {
        item.dataset.action = 'open-approval';
        item.dataset.jobId = String(job?.id || '');
        item.setAttribute('role', 'button');
        item.setAttribute('tabindex', '0');
        item.title = translate('Review approval request');
    }

    const nameRow = document.createElement('div');
    nameRow.className = 'top_chat_sidebar_name_row';

    const name = document.createElement('div');
    name.className = 'top_chat_sidebar_name';
    name.textContent = getPlannerJobLabel(job);
    name.title = getPlannerJobLabel(job);

    const status = document.createElement('small');
    status.className = 'stmb-top-chat-status';
    status.textContent = getPlannerStatusLabel(job);

    nameRow.append(name, status);

    const messageRow = document.createElement('div');
    messageRow.className = 'top_chat_sidebar_message_row';

    const message = document.createElement('div');
    message.className = 'top_chat_sidebar_message';
    const lorebookName = getPlannerJobLorebookName(job);
    const baseDetail = String(job?.error?.message || '').trim()
        || [getPlannerJobChatLabel(job), lorebookName ? `Lorebook: ${lorebookName}` : ''].filter(Boolean).join(' | ');
    message.textContent = baseDetail || 'No additional detail.';
    message.title = baseDetail || 'No additional detail.';

    const stats = document.createElement('div');
    stats.className = 'top_chat_sidebar_stats';

    const meta = document.createElement('small');
    meta.className = 'stmb-top-chat-meta';
    meta.textContent = [getPlannerJobChatLabel(job), formatPlannerElapsed(job)].filter(Boolean).join(' | ');

    stats.append(meta);
    messageRow.append(message, stats);

    item.append(nameRow, messageRow);
    return item;
}

function handlePlannerSidebarJobInteraction(event) {
    const item = event.target.closest?.('.stmb-top-chat-item[data-action="open-approval"]');
    if (!(item instanceof HTMLElement)) {
        return;
    }

    const jobId = String(item.dataset.jobId || '').trim();
    if (!jobId) {
        return;
    }

    openPlannerApprovalByJobId(jobId).catch(error => {
        console.warn('STMB approval popup failed from shared sidebar', error);
    });
}

function handlePlannerSidebarJobKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') {
        return;
    }

    const item = event.target.closest?.('.stmb-top-chat-item[data-action="open-approval"]');
    if (!(item instanceof HTMLElement)) {
        return;
    }

    event.preventDefault();
    handlePlannerSidebarJobInteraction(event);
}

function renderPlannerSidebarContent() {
    const { sidebar, container, loader, title } = getSharedSidebarElements();
    if (!(sidebar instanceof HTMLElement) || !(container instanceof HTMLElement) || !(loader instanceof HTMLElement) || !(title instanceof HTMLElement)) {
        return;
    }

    if (!isPlannerSidebarVisible()) {
        return;
    }

    const visibleJobs = getPlannerJobsForNotifications(latestPlannerJobs);
    const summary = summarizePlannerJobs(visibleJobs);
    const previousScrollTop = container.scrollTop;
    const focusedAction = getFocusedPlannerSidebarAction(container);
    const rows = getPlannerJobsForUi(visibleJobs);

    sidebar.dataset.sidebarMode = 'stmb';
    title.textContent = translate('Memory Books');
    container.innerHTML = '';
    loader.classList.add('displayNone');

    const summaryBlock = document.createElement('div');
    summaryBlock.className = 'top_chat_sidebar_empty stmb-top-chat-summary';
    summaryBlock.textContent = summary.active > 0
        ? `${summary.running} running | ${summary.queued} queued${summary.awaitingApproval > 0 ? ` | ${summary.awaitingApproval} awaiting approval` : ''}`
        : (summary.recentTerminal > 0
            ? `${summary.recentTerminal} recent job${summary.recentTerminal === 1 ? '' : 's'}`
            : 'No Memory Books jobs yet.');
    container.append(summaryBlock);

    const actions = document.createElement('div');
    actions.className = 'stmb-top-chat-actions';
    actions.append(
        buildPlannerSidebarActionButton('Open Memory Books', 'open-memory-books'),
        buildPlannerSidebarActionButton('Stop All', 'stop-all', summary.active === 0),
        buildPlannerSidebarActionButton('Clear Notifications', 'clear-notifications', summary.recentTerminal === 0),
        buildPlannerSidebarActionButton('Refresh', 'refresh-jobs'),
    );
    actions.addEventListener('click', event => {
        const actionButton = event.target.closest('[data-action]');
        if (!(actionButton instanceof HTMLElement) || actionButton.hasAttribute('disabled')) {
            return;
        }

        const action = String(actionButton.dataset.action || '');
        if (action === 'open-memory-books') {
            showMainEntryPopup().catch(error => {
                console.warn('STMB main entry popup failed from shared sidebar', error);
            });
            return;
        }

        if (action === 'stop-all') {
            stopStmbCommand().catch(error => {
                console.warn('STMB stop-all from shared sidebar failed', error);
            });
            return;
        }

        if (action === 'clear-notifications') {
            addPlannerNotificationDismissals();
            renderPlannerStatusUi();
            return;
        }

        if (action === 'refresh-jobs') {
            pollCurrentChatPlannerState().catch(error => {
                console.warn('STMB planner refresh failed from shared sidebar', error);
            });
        }
    });
    container.append(actions);

    if (rows.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'top_chat_sidebar_empty';
        empty.textContent = translate('No queued, running, or recent Memory Books jobs.');
        container.append(empty);
    } else {
        for (const job of rows) {
            const item = createPlannerSidebarJobItem(job);
            item.addEventListener('click', handlePlannerSidebarJobInteraction);
            item.addEventListener('keydown', handlePlannerSidebarJobKeydown);
            container.append(item);
        }
    }

    container.scrollTop = previousScrollTop;
    const nextFocusedAction = findPlannerSidebarActionButton(container, focusedAction);
    if (nextFocusedAction && !nextFocusedAction.disabled) {
        nextFocusedAction.focus();
    }
}

async function openPlannerSidebar() {
    await toggleTopChatSidebar(true);
    const { sidebar } = getSharedSidebarElements();
    if (!(sidebar instanceof HTMLElement)) {
        return;
    }

    sidebar.dataset.sidebarMode = 'stmb';
    renderPlannerStatusUi();
}


function handlePlannerSidebarButtonInteraction(event) {
    if (isPlannerSidebarVisible()) {
        event.preventDefault();
        openTopChatSidebarClosed().catch(error => {
            console.warn('Top sidebar close from Memory Books failed', error);
        });
        return;
    }

    event.preventDefault();
    openPlannerSidebar().catch(error => {
        console.warn('Top sidebar switch to Memory Books failed', error);
    });
}

async function openTopChatSidebarClosed() {
    const { sidebar } = getSharedSidebarElements();
    if (sidebar instanceof HTMLElement) {
        delete sidebar.dataset.sidebarMode;
    }
    await toggleTopChatSidebar(false);
    renderPlannerStatusUi();
}

function renderPlannerStatusUi() {
    if (!plannerStatusUiInitialized) {
        return;
    }

    syncPlannerToggleButton();
    renderPlannerSidebarContent();
}

function ensurePlannerStatusUi() {
    if (plannerStatusUiInitialized) {
        renderPlannerStatusUi();
        return;
    }

    const { chatButton, plannerButton, sidebar } = getSharedSidebarElements();
    if (!(chatButton instanceof HTMLElement)
        || !(sidebar instanceof HTMLElement)) {
        setTimeout(() => ensurePlannerStatusUi(), 250);
        return;
    }

    if (!(plannerButton instanceof HTMLElement)) {
        plannerStatusUiInitialized = true;
        return;
    }

    plannerButton.addEventListener('click', handlePlannerSidebarButtonInteraction);

    const observer = new MutationObserver(() => {
        renderPlannerStatusUi();
    });
    observer.observe(sidebar, { attributes: true, attributeFilter: ['class', 'data-sidebar-mode'] });

    eventSource.on(event_types.CHAT_CHANGED, () => {
        renderPlannerStatusUi();
    });

    plannerStatusUiInitialized = true;
    renderPlannerStatusUi();
}

function getPlannerReloadActionPayload(job = {}) {
    const result = job?.result && typeof job.result === 'object' ? job.result : {};
    const clientActions = Array.isArray(result?.clientActions) ? result.clientActions : [];
    const reloadAction = clientActions.find(action => String(action?.type || '') === 'reload_chat');
    return reloadAction?.payload && typeof reloadAction.payload === 'object'
        ? reloadAction.payload
        : null;
}

async function applyPlannerReloadPayload(payload = null) {
    if (hasActiveMessageEditSession()) {
        return reloadPlannerCurrentChat();
    }

    if (!payload || typeof payload !== 'object') {
        return reloadPlannerCurrentChat();
    }

    if (plannerChatReloadPromise) {
        return plannerChatReloadPromise;
    }

    plannerChatReloadPromise = (async () => {
        const previousChatLength = chat.length;
        const previousStartId = getFirstDisplayedMessageId();
        const previousCount = Math.max(
            1,
            chatElement.find('.mes').length || Number(payload?.displayCount) || 0,
        );
        const wasShowingLatest = Number.isFinite(previousStartId)
            ? previousStartId + previousCount >= previousChatLength
            : true;
        const nextView = wasShowingLatest
            ? 'tail'
            : (Number.isInteger(payload?.loadedRangeStart) && Number(previousStartId) < payload.loadedRangeStart ? 'history' : 'tail');

        applyChunkedChatPayload(payload, { replace: true, currentView: nextView });

        if (chat.length > 0) {
            const renderStart = wasShowingLatest
                ? Math.max(0, chat.length - previousCount)
                : Math.min(Math.max(0, Number(previousStartId) || 0), Math.max(0, chat.length - 1));
            await renderMessageWindow(renderStart, previousCount);
            if (nextView === 'tail') {
                scrollChatToBottom({ waitForFrame: true });
            }
            return;
        }

        await renderMessageWindow(0, previousCount);
    })().finally(() => {
        plannerChatReloadPromise = null;
    });

    return plannerChatReloadPromise;
}

/** Keep polling while a server-owned Clip is active, including after the source changes. */
export function pollStmbJobs() {
    ensurePlannerStatusPolling();
    void pollCurrentChatPlannerState();
}

async function pollCurrentChatPlannerState() {
    try {
        const sceneContext = buildStmbSceneContext();
        await refreshStmbJobs().catch(() => {});
        if (sceneContext.chatId && !isSceneContextCurrent(sceneContext)) return;
        const plannerState = await listStmbPlannerJobs();
        const jobs = Array.isArray(plannerState?.jobs) ? plannerState.jobs : [];
        latestPlannerJobs = jobs;
        pruneDismissedPlannerNotifications(jobs);
        renderPlannerStatusUi();
        pruneHandledPlannerTerminalJobs();
        const currentJobs = jobs;
        await refreshPlannerEffectsFromJobs(currentJobs);
        latestPlannerJobs = currentJobs;
        pruneDismissedPlannerNotifications(currentJobs);
        renderPlannerStatusUi();
        const hasActiveJobs = currentJobs.some(isPlannerJobActive);
        const hasRecentTerminal = currentJobs.some(job => ['completed', 'failed', 'canceled', 'rejected', 'skipped'].includes(String(job?.status || '')) && Number(job?.updatedAt || 0) > (Date.now() - 15_000));
        if (hasActiveJobs || hasRecentTerminal) {
            ensurePlannerStatusPolling();
            if (sceneContext.chatId) await syncCurrentChatPlannerState(sceneContext);
        } else {
            stopPlannerStatusPolling();
        }
        if (getStmbChatKey(sceneContext) === getStmbChatKey(buildStmbSceneContext())) {
            getMemoryReminderController().check({ notify: true });
        }
    } catch (error) {
        console.warn('STMB planner poll failed', error);
    }
}

function ensurePlannerStatusPolling() {
    if (plannerStatusPollHandle) {
        return;
    }

    plannerStatusPollHandle = setInterval(async () => {
        if (plannerStatusPollInFlight) {
            return;
        }

        plannerStatusPollInFlight = true;
        try {
            await pollCurrentChatPlannerState();
        } catch (error) {
            console.warn('STMB planner poll tick failed', error);
        } finally {
            plannerStatusPollInFlight = false;
        }
    }, 5000);
}

function stopPlannerStatusPolling() {
    if (!plannerStatusPollHandle) {
        return;
    }

    clearInterval(plannerStatusPollHandle);
    plannerStatusPollHandle = null;
}

function pruneHandledPlannerTerminalJobs(now = Date.now()) {
    for (const [jobId, updatedAt] of handledPlannerTerminalJobUpdates.entries()) {
        if (!Number.isFinite(updatedAt) || updatedAt < now - 3_600_000) {
            handledPlannerTerminalJobUpdates.delete(jobId);
        }
    }

    for (const [jobId, updatedAt] of handledPlannerApprovalPrompts.entries()) {
        if (!Number.isFinite(updatedAt) || updatedAt < now - 3_600_000) {
            handledPlannerApprovalPrompts.delete(jobId);
        }
    }
}

async function refreshCachedPlannerLorebook(lorebookName) {
    const normalizedName = String(lorebookName || '').trim();
    if (!normalizedName || !worldInfoCache.has(normalizedName)) {
        return;
    }

    worldInfoCache.delete(normalizedName);
    const data = await loadWorldInfo(normalizedName);
    if (!data) {
        return;
    }

    reloadEditor(normalizedName);
    await eventSource.emit(event_types.WORLDINFO_UPDATED, normalizedName, data);
}

async function reloadPlannerCurrentChat() {
    if (plannerChatReloadPromise) {
        return plannerChatReloadPromise;
    }

    plannerChatReloadPromise = reloadCurrentChat().finally(() => {
        plannerChatReloadPromise = null;
    });
    return plannerChatReloadPromise;
}

function buildPlannerApprovalProfile(profile = {}) {
    if (profile && typeof profile === 'object' && Object.keys(profile).length > 0) {
        return profile;
    }
    return { name: 'Queued STMB Job' };
}

function queueDeferredPostSaveEffects(sceneContext = null, effects = {}) {
    const chatKey = String(getStmbChatKey(sceneContext || buildStmbSceneContext()) || '').trim();
    if (!chatKey) {
        return;
    }

    const pending = deferredPostSaveEffectsByChat.get(chatKey) || {
        highestProcessedMessageId: null,
        clearSceneMarkers: false,
        hideRanges: [],
        autoConsolidationChecks: [],
    };

    if (Number.isInteger(Number(effects.highestProcessedMessageId))) {
        const nextHighest = Math.trunc(Number(effects.highestProcessedMessageId));
        pending.highestProcessedMessageId = pending.highestProcessedMessageId === null
            ? nextHighest
            : Math.max(Number(pending.highestProcessedMessageId) || 0, nextHighest);
    }

    if (effects.clearSceneMarkers === true) {
        pending.clearSceneMarkers = true;
    }

    if (Array.isArray(effects.hideRanges)) {
        for (const hideRange of effects.hideRanges) {
            const start = Math.trunc(Number(hideRange?.start));
            const end = Math.trunc(Number(hideRange?.end));
            if (!Number.isInteger(start) || !Number.isInteger(end) || end < start) {
                continue;
            }

            if (!pending.hideRanges.some(existing => existing.start === start && existing.end === end)) {
                pending.hideRanges.push({ start, end });
            }
        }
    }

    if (Array.isArray(effects.autoConsolidationChecks)) {
        for (const check of effects.autoConsolidationChecks) {
            const targetTier = requireSummaryTarget(check?.targetTier);
            const lorebookName = String(check?.lorebookName || '').trim();
            const dedupeKey = `${targetTier}:${lorebookName}`;
            if (!pending.autoConsolidationChecks.some(existing => `${existing.targetTier}:${existing.lorebookName}` === dedupeKey)) {
                pending.autoConsolidationChecks.push({ targetTier, lorebookName });
            }
        }
    }

    deferredPostSaveEffectsByChat.set(chatKey, pending);
}

async function flushDeferredPostSaveEffects(sceneContext = buildStmbSceneContext()) {
    const chatKey = String(getStmbChatKey(sceneContext || buildStmbSceneContext()) || '').trim();
    if (!chatKey || !isSceneContextCurrent(sceneContext)) {
        return;
    }

    const pending = deferredPostSaveEffectsByChat.get(chatKey);
    if (!pending) {
        return;
    }

    try {
        for (const hideRange of pending.hideRanges) {
            await hideChatMessageRange(hideRange.start, hideRange.end, false, null, true);
        }

        if (Number.isInteger(Number(pending.highestProcessedMessageId))) {
            setHighestProcessedMessageId(Math.trunc(Number(pending.highestProcessedMessageId)));
        }

        if (pending.clearSceneMarkers) {
            clearSceneMarkers();
        }

        for (const check of pending.autoConsolidationChecks) {
            await maybePromptAutoConsolidation(check.targetTier, {
                sceneContext,
                lorebookName: check.lorebookName,
            });
        }

        deferredPostSaveEffectsByChat.delete(chatKey);
    } catch (error) {
        deferredPostSaveEffectsByChat.set(chatKey, pending);
        console.warn('STMB deferred post-save effects failed', error);
    }
}

function buildMemoryApprovalRequest(memoryObject, compiledScene, range, profile) {
    return {
        kind: 'memoryApproval',
        memory: structuredClone(memoryObject || {}),
        sceneData: buildMemorySceneData(compiledScene, range),
        profile: buildPlannerApprovalProfile(profile),
        allowRetry: true,
        lockTitle: false,
    };
}

function isPlannerApprovalJob(job = {}) {
    return String(job?.status || '') === 'awaiting_approval'
        && ['memoryApproval', 'sidePromptApproval', 'consolidationApproval', 'memoryAssistanceSelection', 'memoryAssistanceTokenWarning', 'regenerationApproval', 'compactionApproval', 'topicalClipApproval'].includes(String(job?.kind || ''))
        && job?.approvalRequest
        && typeof job.approvalRequest === 'object';
}

async function openPlannerApprovalPopup(job = {}, { force = false } = {}) {
    if (!isPlannerApprovalJob(job)) {
        return false;
    }

    const jobId = String(job?.id || '');
    const updatedAt = Number(job?.updatedAt || 0);
    if (!jobId || activePlannerApprovalPrompts.has(jobId)) {
        return false;
    }
    if (!force && (handledPlannerApprovalPrompts.get(jobId) || 0) >= updatedAt) {
        return false;
    }

    handledPlannerApprovalPrompts.set(jobId, updatedAt || Date.now());
    activePlannerApprovalPrompts.add(jobId);
    let approvalRequest = job.approvalRequest;

    try {
        if (job.durable) {
            const review = await requestStmbJob('get', { id: jobId });
            job.version = review.version;
            approvalRequest = review;
            if (job.kind === 'topicalClipApproval') return await reviewDurableClip(job, review);
            if (job.kind === 'regenerationApproval') {
                const result = await showRegenerationReviewPopup({
                    originalEntry: review.entry, generatedTitle: review.memory.title, generatedContent: review.memory.content,
                    generatedKeywords: review.memory.keywords,
                    formatTitle: title => formatMemoryTitle(review.titleFormat, { ...review.sceneData, title,
                        sceneRange: `${review.sceneData.sceneStart}-${review.sceneData.sceneEnd}` }, review.sequenceNumber),
                    saveDraft: async memory => {
                        const saved = await actOnStmbJob(job, 'draft', memory);
                        job.version = saved.version;
                    },
                });
                if (result.action !== 'replace') return false;
                await actOnStmbJob(job, 'approve', result);
                return true;
            }
        }
        if (['regenerationApproval', 'compactionApproval', 'topicalClipApproval'].includes(job.kind)) {
            return await openStmbJobReview(jobId);
        }
        if (String(job?.kind || '') === 'memoryAssistanceTokenWarning') {
            const estimatedTokens = Math.max(0, Math.trunc(Number(approvalRequest.estimatedTokens) || 0));
            const threshold = Math.max(0, Math.trunc(Number(approvalRequest.threshold) || 0));
            const message = translate(
                'This Memory Assistance batch is estimated at {{estimatedTokens}} tokens, above the warning threshold of {{threshold}}.',
                'STMemoryBooks_ClipReview_TokenWarningMessage',
            ).replace('{{estimatedTokens}}', String(estimatedTokens)).replace('{{threshold}}', String(threshold));
            const popup = new Popup(DOMPurify.sanitize(`<h3>${escapeHtml(translate('Memory Assistance token warning', 'STMemoryBooks_ClipReview_TokenWarningTitle'))}</h3><p>${escapeHtml(message)}</p>`), POPUP_TYPE.CONFIRM, '', {
                okButton: translate('Run Once Anyway', 'STMemoryBooks_TopicalClip_RunOnceAnyway'),
                cancelButton: translate('Cancel'),
            });
            const result = await popup.show();
            if (result !== POPUP_RESULT.AFFIRMATIVE) return false;
            if (job.durable) return await actOnStmbJob(job, 'approve');
            await respondStmbPlannerApproval({ jobId, decision: 'approve' });
            return true;
        }

        if (String(job?.kind || '') === 'memoryAssistanceSelection') {
            const records = Array.isArray(approvalRequest.records) ? approvalRequest.records : [];
            const lorebookName = String(job?.payload?.lorebookName || '').trim() || 'This Memory Book';
            const selectionDescription = translate(
                '"{{lorebookName}}" contains more than five Clips. Select specific entries or query all of them.',
                'STMemoryBooks_ClipReview_SelectDescription',
            ).replace('{{lorebookName}}', lorebookName);
            const rows = records.map(record => `<label class="flex-container gap10px" style="align-items:flex-start;margin:5px 0"><input class="stmb-memory-assistance-choice" type="checkbox" value="${escapeHtml(record.uid)}"><span><strong>${escapeHtml(record.title)}</strong><br><small>${escapeHtml(record.type === 'topical' ? translate('Topical Clip', 'STMemoryBooks_TopicalClip_Title') : translate('Clip', 'STMemoryBooks_Compaction_TypeClip'))} · ${escapeHtml((record.topic ? [record.topic] : record.keywords || []).join(', '))} · ${Number(record.estimatedTokens || 0)} ${escapeHtml(translate('estimated tokens', 'STMemoryBooks_EstimatedTokens'))}</small></span></label>`).join('');
            const popup = new Popup(DOMPurify.sanitize(`<h3 data-i18n="STMemoryBooks_ClipReview_SelectTitle">${escapeHtml(translate('Choose Clips to review', 'STMemoryBooks_ClipReview_SelectTitle'))}</h3><p>${escapeHtml(selectionDescription)}</p><div style="max-height:420px;overflow-y:auto">${rows}</div>`), POPUP_TYPE.TEXT, '', {
                okButton: false,
                cancelButton: translate('Cancel'),
                customButtons: [
                    { text: translate('Query Selected', 'STMemoryBooks_ClipReview_QuerySelected'), result: POPUP_RESULT.CUSTOM1, appendAtEnd: true },
                    { text: translate('Query All', 'STMemoryBooks_ClipReview_QueryAll'), result: POPUP_RESULT.CUSTOM2, appendAtEnd: true },
                ],
                onClosing: closingPopup => {
                    if (closingPopup.result !== POPUP_RESULT.CUSTOM1) return true;
                    const selectedUids = getSelectedClipReviewUids(closingPopup.dlg?.querySelectorAll('.stmb-memory-assistance-choice') || []);
                    if (selectedUids.length > 0) return true;
                    toastr.warning(translate('Select at least one Clip, or choose Query All.', 'STMemoryBooks_ClipReview_SelectNone'), 'STMB');
                    return false;
                },
            });
            const result = await popup.show();
            if (result === POPUP_RESULT.CUSTOM2) {
                if (job.durable) return await actOnStmbJob(job, 'approve', { selectAll: true });
                await respondStmbPlannerApproval({ jobId, decision: 'approve', editedData: { selectAll: true } });
                return true;
            }
            if (result === POPUP_RESULT.CUSTOM1) {
                const selectedUids = getSelectedClipReviewUids(popup.dlg?.querySelectorAll('.stmb-memory-assistance-choice') || []);
                if (selectedUids.length > 0) {
                    if (job.durable) return await actOnStmbJob(job, 'approve', { selectedUids });
                    await respondStmbPlannerApproval({ jobId, decision: 'approve', editedData: { selectedUids } });
                    return true;
                }
            }
            return false;
        }

        if (String(job?.kind || '') === 'consolidationApproval') {
            const previewResult = await showConsolidationPreviewPopup({
                summaryCandidates: approvalRequest.summaryCandidates,
                selectedEntries: approvalRequest.selectedEntries,
                targetLabel: approvalRequest.targetLabel || 'Summary',
                sourceLabel: approvalRequest.sourceLabel || 'Memory',
                ambiguousAssignments: Boolean(approvalRequest.ambiguousAssignments),
                lockedCount: Number(approvalRequest.lockedCount || 0),
                pendingCount: Number(approvalRequest.pendingCount || 0),
                saveDraft: job.durable ? async memory => {
                    const saved = await actOnStmbJob(job, 'draft', memory);
                    job.version = saved.version;
                } : undefined,
            });

            if (previewResult?.action === 'retryAll') {
                if (job.durable) return await actOnStmbJob(job, 'retry');
                await respondStmbPlannerApproval({
                    jobId,
                    decision: 'retry',
                    editedData: { action: 'retryAll' },
                });
                return true;
            }
            if (previewResult?.action !== 'apply') return false;
            if (job.durable) return await actOnStmbJob(job, 'approve', previewResult);

            await respondStmbPlannerApproval({
                jobId,
                decision: 'approve',
                editedData: {
                    action: 'apply',
                    acceptedCandidates: Array.isArray(previewResult?.acceptedCandidates) ? previewResult.acceptedCandidates : [],
                    rejectedCandidates: Array.isArray(previewResult?.rejectedCandidates) ? previewResult.rejectedCandidates : [],
                },
            });
            return true;
        }

        const isSidePrompt = String(job?.kind || '') === 'sidePromptApproval';
        const previewResult = await showMemoryPreviewPopup(
            isSidePrompt
                ? {
                    extractedTitle: String(approvalRequest.title || ''),
                    title: String(approvalRequest.title || ''),
                    content: String(approvalRequest.content || ''),
                    suggestedKeys: [],
                    keywords: [],
                }
                : normalizePreviewMemory(approvalRequest.memory || {}),
            approvalRequest.sceneData || {
                sceneStart: Number(job?.payload?.range?.sceneStart || 0),
                sceneEnd: Number(job?.payload?.range?.sceneEnd || 0),
                messageCount: Number(job?.payload?.sceneData?.messageCount || 0),
            },
            buildPlannerApprovalProfile(approvalRequest.profile),
            {
                allowRetry: approvalRequest.allowRetry !== false,
                lockTitle: approvalRequest.lockTitle === true,
                saveDraft: job.durable ? async memory => {
                    const result = await actOnStmbJob(job, 'draft', memory);
                    job.version = result.version;
                } : undefined,
            },
        );

        if (previewResult?.action === 'retry') {
            if (job.durable) return await actOnStmbJob(job, 'retry');
            await respondStmbPlannerApproval({
                jobId,
                decision: 'retry',
            });
            return true;
        }

        if (previewResult?.action !== 'edit' || !previewResult.memoryData) return false;

        const approvalResponse = {
            jobId,
            decision: 'approve',
        };
        if (previewResult?.memoryData) {
            approvalResponse.editedData = isSidePrompt
                ? {
                    title: String(previewResult.memoryData.extractedTitle || previewResult.memoryData.title || approvalRequest.title || '').trim(),
                    content: String(previewResult.memoryData.content || '').trim(),
                }
                : {
                    title: String(previewResult.memoryData.extractedTitle || previewResult.memoryData.title || '').trim(),
                    content: String(previewResult.memoryData.content || '').trim(),
                    keywords: Array.isArray(previewResult.memoryData.suggestedKeys)
                        ? previewResult.memoryData.suggestedKeys.slice()
                        : Array.isArray(previewResult.memoryData.keywords)
                            ? previewResult.memoryData.keywords.slice()
                            : [],
                };
        }

        if (job.durable) await actOnStmbJob(job, 'approve', approvalResponse.editedData);
        else await respondStmbPlannerApproval(approvalResponse);
        return true;
    } catch (error) {
        handledPlannerApprovalPrompts.delete(jobId);
        throw error;
    } finally {
        activePlannerApprovalPrompts.delete(jobId);
    }
}

async function openPlannerApprovalByJobId(jobId) {
    const targetJobId = String(jobId || '').trim();
    if (!targetJobId) {
        return false;
    }

    const plannerState = await listStmbPlannerJobs();
    const jobs = Array.isArray(plannerState?.jobs) ? plannerState.jobs : [];
    const job = jobs.find(candidate => String(candidate?.id || '') === targetJobId);
    const opened = await openPlannerApprovalPopup(job, { force: true });
    const refreshedPlannerState = opened ? await listStmbPlannerJobs() : plannerState;
    const refreshedJobs = Array.isArray(refreshedPlannerState?.jobs) ? refreshedPlannerState.jobs : [];
    await refreshPlannerEffectsFromJobs(refreshedJobs);
    latestPlannerJobs = refreshedJobs;
    pruneDismissedPlannerNotifications(refreshedJobs);
    const hasActiveJobs = refreshedJobs.some(isPlannerJobActive);
    const hasRecentTerminal = refreshedJobs.some(job => isPlannerJobTerminal(job) && Number(job?.updatedAt || 0) > (Date.now() - 15_000));
    if (hasActiveJobs || hasRecentTerminal) {
        ensurePlannerStatusPolling();
    } else {
        stopPlannerStatusPolling();
    }
    renderPlannerStatusUi();
    return opened;
}



async function acknowledgePlannerJobHandled(job) {
    const jobId = String(job?.id || '');
    const updatedAt = Number(job?.updatedAt || 0);
    if (!jobId || !updatedAt) {
        return;
    }

    try {
        await acknowledgeStmbPlannerJobs({
            jobs: [{ jobId, updatedAt }],
        });
    } catch (error) {
        console.warn('STMB planner acknowledgement failed', error);
    }
}

async function showMemoryAssistanceUpdatedPopup(lorebookName) {
    const popup = new Popup(DOMPurify.sanitize(`
        <h3>${escapeHtml(translate('Memory suggestions updated', 'STMemoryBooks_ClipReview_UpdatedTitle'))}</h3>
        <p>${escapeHtml(translate('Memory suggestions have been updated.', 'STMemoryBooks_ClipReview_UpdatedMessage'))}</p>
    `), POPUP_TYPE.CONFIRM, '', {
        okButton: translate('Go to Suggestions', 'STMemoryBooks_ClipReview_GoToSuggestions'),
        cancelButton: translate('Dismiss', 'STMemoryBooks_ClipReview_Dismiss'),
    });
    if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return;
    await showClipReviewSuggestionsPopup({ lorebookName });
}

async function handlePlannerCompletedJob(job) {
    const result = job?.result && typeof job.result === 'object' ? job.result : {};
    const lorebookName = String(result?.lorebookName || job?.payload?.lorebookName || '').trim();
    const isCurrentChatJob = isPlannerJobForCurrentChat(job);
    if (job.durable && result.type === 'consolidation') await runPostConsolidationCommitFlow({
        created: result.created, normalizedTargetTier: result.targetTier, lorebookName, sceneContext: job.sceneContext,
    });
    if (job.durable && isCurrentChatJob && result.type === 'memory') refreshAfterStmbSave(result.chat_revision);
    if (job.durable && result.type === 'memory') await maybePromptAutoConsolidation(1, { sceneContext: job.sceneContext, lorebookName });
    if (lorebookName) {
        await refreshCachedPlannerLorebook(lorebookName);
        for (const target of new Set(result.lorebookNames || [])) {
            if (target !== lorebookName) await refreshCachedPlannerLorebook(target);
        }
    }

    if (Array.isArray(result?.orderClampNotifications) && result.orderClampNotifications.length > 0) {
        showOrderClampNotifications(result.orderClampNotifications);
    }

    if (result?.type === 'memory' && getModuleSettings().showNotifications) {
        toastr.success(t`Memory saved to "${lorebookName}"`, 'STMB');
    }

    if (result?.type === 'chatAutoHide' && result.applied) {
        if (!isCurrentChatJob) {
            return;
        }

        const reloadPayload = getPlannerReloadActionPayload(job);
        if (reloadPayload) {
            await applyPlannerReloadPayload(reloadPayload);
        } else {
            await reloadPlannerCurrentChat();
        }
    }

    if (result?.type === 'sidePrompt' && job?.payload?.trigger === 'onAfterMemory' && result.blank !== true && getModuleSettings().showNotifications) {
        toastr.success(t`SidePrompt "${String(result.title || 'Unknown')}" updated.`, 'STMB');
    }

    if (result?.type === 'memoryAssistance' && result.status !== 'skipped_secure' && getModuleSettings().showNotifications) {
        const withParams = (value, params = {}) => String(value).replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, name) => String(params[name] ?? ''));
        if (Number(result.declinedBatchCount || 0) > 0 || result.suggestionPassDeclined === true) {
            toastr.warning(translate('Memory Assistance completed with some requested work skipped.', 'STMemoryBooks_ClipReview_CompletedWithSkippedWork'), 'STMB');
        }
        if (result.status === 'failed_preserved') {
            toastr.error(translate('A Memory Assistance batch failed.', 'STMemoryBooks_ClipReview_BatchFailed'), 'STMB');
        } else if (result.status === 'automatic') {
            const appliedCount = Number(result.appliedCount || 0);
            const reviewCount = Number(result.reviewCount || 0);
            const appliedMessage = appliedCount === 1
                ? translate('Memory Assistance automatically applied 1 Clip update.', 'STMemoryBooks_ClipReview_AutomaticAppliedOne')
                : withParams(translate('Memory Assistance automatically applied {{count}} Clip updates.', 'STMemoryBooks_ClipReview_AutomaticAppliedMany'), { count: appliedCount });
            const reviewMessage = reviewCount === 1
                ? translate('1 Clip update awaits approval.', 'STMemoryBooks_ClipReview_AwaitingReviewOne')
                : reviewCount > 1
                    ? withParams(translate('{{count}} Clip updates await approval.', 'STMemoryBooks_ClipReview_AwaitingReviewMany'), { count: reviewCount })
                    : '';
            toastr.info([appliedMessage, reviewMessage].filter(Boolean).join(' '), 'STMB');
        } else {
            const candidateCount = Number(result.candidateCount || 0);
            const topicCount = Number(result.topicSuggestionCount || 0);
            const updateMessage = candidateCount === 1
                ? translate('1 suggested update', 'STMemoryBooks_ClipReview_SuggestedUpdateOne')
                : withParams(translate('{{count}} suggested updates', 'STMemoryBooks_ClipReview_SuggestedUpdateMany'), { count: candidateCount });
            const topicMessage = topicCount === 1
                ? translate('1 new topic', 'STMemoryBooks_ClipReview_NewTopicOne')
                : withParams(translate('{{count}} new topics', 'STMemoryBooks_ClipReview_NewTopicMany'), { count: topicCount });
            const message = result.mode === 'suggest'
                ? withParams(translate('Memory Assistance found {{topicMessage}}.', 'STMemoryBooks_ClipReview_FoundTopics'), { topicMessage })
                : result.mode === 'update_and_suggest'
                    ? withParams(translate('Memory Assistance found {{updateMessage}} and {{topicMessage}}.', 'STMemoryBooks_ClipReview_FoundUpdatesAndTopics'), { updateMessage, topicMessage })
                    : withParams(translate('Memory Assistance found {{updateMessage}}.', 'STMemoryBooks_ClipReview_FoundUpdates'), { updateMessage });
            toastr.info(message, 'STMB');
        }
        if (Number(result.candidateCount || 0) > 0 || Number(result.topicSuggestionCount || 0) > 0) {
            try {
                await showMemoryAssistanceUpdatedPopup(lorebookName);
            } catch (error) {
                console.warn('STMB Memory Assistance suggestions popup failed', error);
                toastr.error(translate('Failed to open Memory Assistance Suggestions', 'STMemoryBooks_ClipReview_OpenFailed'), 'STMB');
            }
        }
    }

    if (result?.type === 'consolidationCheck' && result.ready) {
        if (!isCurrentChatJob) {
            return;
        }

        const sourceLabel = getSummaryTierLabel(getSourceTierForTarget(result.targetTier)).toLowerCase();
        const sourcePlural = pluralizeSummaryLabel(sourceLabel);
        const targetLabel = getSummaryTierLabel(result.targetTier).toLowerCase();
        const shouldOpen = await showAutoConsolidationPromptPopup({
            eligibleCount: Number(result.eligibleCount) || 0,
            requiredMin: Number(result.requiredMin) || 0,
            sourcePlural,
            targetLabel,
        });
        if (shouldOpen) {
            await showSummaryConsolidationPopup({ initialTargetTier: Number(result.targetTier) || 1 });
        }
    }
}

function getPlannerJobLabel(job) {
    switch (String(job?.kind || '')) {
        case 'memory':
        case 'memoryGenerate':
        case 'memoryApproval':
        case 'memoryCommit':
            return 'Memory workflow';
        case 'sidePromptGenerate':
        case 'sidePromptApproval':
        case 'sidePromptCommit':
        case 'sidePrompt':
            return 'SidePrompt workflow';
        case 'consolidationApproval':
            return 'Consolidation review';
        case 'consolidationCheck':
            return 'Consolidation check';
        case 'memoryAssistanceSelection':
        case 'memoryAssistanceTokenWarning':
        case 'memoryAssistance':
            return 'Memory Assistance';
        case 'regeneration':
            return translate('Regenerate memory');
        case 'topicalClip':
            return translate('Topical Clip');
        case 'compaction':
            return translate('Compaction');
        case 'chatAutoHide':
            return 'Chat auto-hide';
        default:
            return 'STMB job';
    }
}

function isInternalPlannerDependencySkip(job) {
    if (String(job?.error?.type || '') === 'StmbPlannerDependencySkipped') {
        return true;
    }

    const message = String(job?.error?.message || '').trim();
    return /^Dependency [0-9a-f-]+ settled as (failed|canceled|rejected|skipped)$/i.test(message)
        || /^Missing dependency [0-9a-f-]+$/i.test(message);
}

function notifyPlannerTerminalStatus(job) {
    const status = String(job?.status || '');
    if (status === 'completed') {
        return;
    }

    const label = getPlannerJobLabel(job);
    const message = String(job?.error?.message || '').trim();

    if (status === 'canceled') {
        toastr.info(message || `${label} canceled.`, 'STMB');
        return;
    }

    if (status === 'rejected') {
        toastr.info(message || `${label} rejected.`, 'STMB');
        return;
    }

    if (status === 'skipped') {
        if (isInternalPlannerDependencySkip(job)) {
            return;
        }
        toastr.warning(message || `${label} skipped.`, 'STMB');
        return;
    }

    toastr.error(message || `${label} failed.`, 'STMB');
}

async function refreshPlannerEffectsFromJobs(jobs = []) {
    const now = Date.now();
    const terminalNotificationCutoff = now - PLANNER_RECENT_JOB_WINDOW_MS;
    pruneHandledPlannerTerminalJobs(now);

    for (const job of Array.isArray(jobs) ? jobs : []) {
        const status = String(job?.status || '');
        if (!['completed', 'failed', 'canceled', 'rejected', 'skipped'].includes(status)) {
            continue;
        }

        const jobId = String(job?.id || '');
        const updatedAt = Number(job?.updatedAt || 0);
        const clientHandledAt = Number(job?.clientHandledAt || 0);
        if (!jobId) {
            continue;
        }
        if (updatedAt > 0 && updatedAt < terminalNotificationCutoff) {
            handledPlannerTerminalJobUpdates.set(jobId, updatedAt || now);
            await acknowledgePlannerJobHandled(job);
            continue;
        }
        if (clientHandledAt >= updatedAt) {
            handledPlannerTerminalJobUpdates.set(jobId, updatedAt || now);
            continue;
        }
        if ((handledPlannerTerminalJobUpdates.get(jobId) || 0) >= updatedAt) {
            continue;
        }

        handledPlannerTerminalJobUpdates.set(jobId, updatedAt || now);
        if (status === 'completed') {
            await handlePlannerCompletedJob(job);
        } else {
            notifyPlannerTerminalStatus(job);
        }
        await acknowledgePlannerJobHandled(job);
    }
}

let stmbJobExecutorsRegistered = false;
const STMB_VOLATILE_STATE_KEYS = new Set([
    'autoSummaryNextPromptAt',
    'autoConsolidationLastPromptCounts',
    'autoConsolidationLastPromptKey', // Keep removing the old single prompt key from chat metadata.
]);
const stmbVolatileStateByChat = new Map();

function isManualSidePromptEnabled(template) {
    const commands = template?.triggers?.commands;
    return Array.isArray(commands) && commands.some(command => String(command).toLowerCase() === 'sideprompt');
}

async function refreshSidePromptCache() {
    try {
        const templates = await listTemplates();
        sidePromptNameCache = (templates || []).map(template => ({
            name: template.name,
            runtimeMacros: collectTemplateRuntimeMacros(template),
            manualEnabled: isManualSidePromptEnabled(template),
        }));
        const sets = await listSets();
        const settledSets = await Promise.allSettled((sets || []).map(async set => ({
            name: set.name,
            runtimeMacros: await collectSetRuntimeMacros(set),
        })));
        sidePromptSetNameCache = settledSets
            .filter(result => {
                if (result.status === 'fulfilled') return true;
                console.warn('STMB side prompt set cache refresh failed', result.reason);
                return false;
            })
            .map(result => result.value);
        await syncStmbRollbackPolicy();
    } catch (error) {
        console.warn('STMB side prompt cache refresh failed', error);
    }
}

window.addEventListener('stmb-sideprompts-updated', refreshSidePromptCache);

function findCachedSidePromptByName(name, entries = sidePromptNameCache) {
    const target = String(name || '').toLowerCase();
    return entries.find(entry => entry.name.toLowerCase() === target) || null;
}

function findCachedSidePromptSetByName(name, entries = sidePromptSetNameCache) {
    const target = String(name || '').toLowerCase();
    return entries.find(entry => entry.name.toLowerCase() === target) || null;
}

function getCurrentSidePromptAutocompleteEntries(options = {}) {
    const { manualOnly = false } = options;
    const liveEntries = getCachedTemplateSnapshot().map(template => ({
        name: template.name,
        runtimeMacros: collectTemplateRuntimeMacros(template),
        manualEnabled: isManualSidePromptEnabled(template),
    }));
    const entries = liveEntries.length > 0 ? liveEntries : sidePromptNameCache;
    return manualOnly ? entries.filter(entry => entry.manualEnabled) : entries;
}

function getCurrentSidePromptSetAutocompleteEntries() {
    return sidePromptSetNameCache.length > 0
        ? sidePromptSetNameCache
        : getCachedSetSnapshot().map(set => ({
            name: set.name,
            runtimeMacros: [],
        }));
}

function buildSidePromptNameSuggestions(rawInput, options = {}) {
    const { manualOnly = false } = options;
    const input = String(rawInput || '').trimStart();
    const filter = input.startsWith('"') || input.startsWith('\'')
        ? input.slice(1).toLowerCase()
        : input.toLowerCase();
    const entries = getCurrentSidePromptAutocompleteEntries({ manualOnly });

    return entries.map(entry => new SlashCommandEnumValue(
        formatQuotedSidePromptName(entry.name),
        entry.runtimeMacros.length
            ? `Required macros: ${entry.runtimeMacros.join(', ')}`
            : 'No required runtime macros',
        'name',
        '📝',
        () => !filter || entry.name.toLowerCase().includes(filter),
    ));
}

function buildSidePromptSetNameSuggestions(rawInput) {
    const input = String(rawInput || '').trimStart();
    const filter = input.startsWith('"') || input.startsWith('\'')
        ? input.slice(1).toLowerCase()
        : input.toLowerCase();
    const entries = getCurrentSidePromptSetAutocompleteEntries();

    return entries.map(entry => new SlashCommandEnumValue(
        formatQuotedSidePromptName(entry.name),
        entry.runtimeMacros.length
            ? `Required macros: ${entry.runtimeMacros.join(', ')}`
            : 'No required runtime macros',
        'name',
        '📚',
        () => !filter || entry.name.toLowerCase().includes(filter),
    ));
}

function buildSidePromptMacroSuggestions(rawInput, draft, entry) {
    const provided = new Set(Object.keys(draft.runtimeMacros || {}));
    const remaining = (entry?.runtimeMacros || []).filter(token => !provided.has(token));
    return remaining.map(token => new SlashCommandEnumValue(
        `${token}=""`,
        `Required macro for "${entry.name}"`,
        'macro',
        '{}',
        () => true,
        () => buildSidePromptMacroSuggestion(rawInput, draft, token),
        true,
    ));
}

const sidePromptTemplateEnumProvider = (executor, options = {}) => {
    const { manualOnly = false } = options;
    const rawInput = String(executor?.unnamedArgumentList?.[0]?.value || '');
    const draft = parseSidePromptCommandInput(rawInput, { allowIncomplete: true });
    const entries = getCurrentSidePromptAutocompleteEntries({ manualOnly });

    if (draft.nameClosed) {
        const entry = findCachedSidePromptByName(draft.name, entries);
        if (entry) {
            return buildSidePromptMacroSuggestions(rawInput, draft, entry);
        }
    }

    return buildSidePromptNameSuggestions(rawInput, { manualOnly });
};

const manualSidePromptTemplateEnumProvider = executor =>
    sidePromptTemplateEnumProvider(executor, { manualOnly: true });

const allSidePromptTemplateEnumProvider = executor =>
    sidePromptTemplateEnumProvider(executor, { manualOnly: false });

const sidePromptSetEnumProvider = (executor, options = {}) => {
    const { includeMacros = false } = options;
    const rawInput = String(executor?.unnamedArgumentList?.[0]?.value || '');
    const draft = parseSidePromptCommandInput(rawInput, { allowIncomplete: true });

    if (includeMacros && draft.nameClosed) {
        const entry = findCachedSidePromptSetByName(draft.name, getCurrentSidePromptSetAutocompleteEntries());
        if (entry) {
            return buildSidePromptMacroSuggestions(rawInput, draft, entry);
        }
    }

    return buildSidePromptSetNameSuggestions(rawInput);
};

function cloneRegexScriptEnabled(script) {
    try {
        const clone = { ...script };
        clone.disabled = false;
        return clone;
    } catch {
        return script;
    }
}

function applySelectedRegex(text, selectedKeys) {
    if (typeof text !== 'string') return text;
    if (!Array.isArray(selectedKeys) || selectedKeys.length === 0) return text;

    try {
        const allScripts = getRegexScripts({ allowedOnly: false }) || [];
        const indices = selectedKeys
            .map(key => Number(String(key).replace(/^idx:/, '')))
            .filter(index => Number.isInteger(index) && index >= 0 && index < allScripts.length);

        let output = text;
        for (const index of indices) {
            output = runRegexScript(cloneRegexScriptEnabled(allScripts[index]), output);
        }
        return output;
    } catch (error) {
        console.warn('STMB selected regex application failed', error);
        return text;
    }
}

async function getCurrentUiConnectionInfo() {
    const { generateData } = await buildOpenAIGenerateData('quiet', [{ role: 'user', content: 'ping' }]);
    return {
        api: String(generateData?.chat_completion_source || 'openai'),
        model: String(generateData?.model || ''),
        temperature: Number.isFinite(Number(generateData?.temperature)) ? Number(generateData.temperature) : 0.7,
    };
}

function getEffectivePromptText(profile, target = '') {
    const normalizedTarget = String(target || '').trim().toLowerCase();
    if (profile?.useGroupSpecificPrompts && normalizedTarget === 'group') {
        return getRequiredSummaryPromptText(profile?.groupPreset || 'group', stmbSettings);
    }
    if (profile?.useGroupSpecificPrompts && (normalizedTarget === 'character' || normalizedTarget === 'char')) {
        return getRequiredSummaryPromptText(profile?.characterPreset || 'char', stmbSettings);
    }
    if (typeof profile?.promptText === 'string' && profile.promptText.trim()) {
        return profile.promptText;
    }

    return getRequiredSummaryPromptText(profile?.preset, stmbSettings);
}

function buildEffectiveMemoryProfile(profile, policy = captureStmbGroupPolicy(getModuleSettings(), buildStmbSceneContext())) {
    const effectiveProfile = structuredClone(profile || getChatMemoryProfile(stmbSettings));
    applyStmbGroupPolicy(effectiveProfile, null, policy);
    const effectivePrompt = getEffectivePromptText(effectiveProfile);
    if (typeof effectivePrompt === 'string' && effectivePrompt.trim()) {
        effectiveProfile.promptText = effectivePrompt;
    }
    if (effectiveProfile.useGroupSpecificPrompts) {
        effectiveProfile.groupPromptText = getEffectivePromptText(effectiveProfile, 'group');
        effectiveProfile.characterPromptText = getEffectivePromptText(effectiveProfile, 'character');
    }
    return effectiveProfile;
}

function getProfileDisplayName(profile) {
    return profile?.isBuiltinCurrentST ? 'Current SillyTavern Settings' : String(profile?.name || 'Profile');
}

function getProfileModelDisplay(profile) {
    if (String(profile?.modelOverride || '').trim()) {
        return String(profile.modelOverride).trim();
    }
    if (profile?.connectionSnapshot?.model) {
        return String(profile.connectionSnapshot.model);
    }
    if (profile?.connectionProfileId) {
        const connectionProfile = getSupportedConnectionProfiles().find(item => item.id === profile.connectionProfileId);
        return String(connectionProfile?.model || translate('Model required'));
    }
    return profile?.connection?.api === 'current_st'
        ? translate('Current SillyTavern model')
        : String(profile?.connection?.model || translate('Current SillyTavern model'));
}

function getProfileTemperatureDisplay(profile) {
    if (profile?.temperatureOverride !== null && profile?.temperatureOverride !== undefined) {
        return profile.temperatureOverride;
    }
    if (profile?.connectionSnapshot?.temperature !== undefined) {
        return profile.connectionSnapshot.temperature;
    }
    return profile?.connection?.api === 'current_st'
        ? translate('Current SillyTavern temperature')
        : (profile?.connection?.temperature ?? translate('Connection profile preset/default'));
}

function getSettingsProfileConnectionSummary(profile, currentUiConnection) {
    const connectionProfile = profile?.connectionProfileId
        ? getSupportedConnectionProfiles().find(item => item.id === profile.connectionProfileId)
        : null;
    let connectionSnapshot = profile?.connectionSnapshot;
    if (profile?.connectionProfileId && !connectionSnapshot) {
        try {
            connectionSnapshot = createConnectionProfileRequestSnapshot(profile.connectionProfileId, {
                model: profile.modelOverride,
                temperature: profile.temperatureOverride,
            });
        } catch {
            // Keep the summary useful for incomplete profiles without exposing connection errors or secrets.
        }
    }
    return resolveStmbProfileConnectionSummary(profile, {
        currentUiConnection,
        connectionProfile,
        connectionSnapshot,
    });
}

function getConnectionProfileOptionsHtml(selectedId = '') {
    const profiles = getSupportedConnectionProfiles()
        .slice()
        .sort((left, right) => String(left.name || '').localeCompare(String(right.name || '')));
    return [
        '<option value="" data-i18n="Select a Connection Profile">Select a Connection Profile</option>',
        ...profiles.map(profile => `<option value="${escapeHtml(profile.id)}" ${profile.id === selectedId ? 'selected' : ''}>${escapeHtml(profile.name)}</option>`),
    ].join('');
}

/** Captures the non-secret connection data a queued job must keep stable. */
async function snapshotStmbProfileConnection(profile) {
    const effectiveProfile = structuredClone(profile || {});
    if (!effectiveProfile.connectionProfileId) {
        return effectiveProfile;
    }
    effectiveProfile.connectionSnapshot = createConnectionProfileRequestSnapshot(
        effectiveProfile.connectionProfileId,
        {
            model: effectiveProfile.modelOverride,
            temperature: effectiveProfile.temperatureOverride,
        },
    );
    effectiveProfile.connectionProfileName = effectiveProfile.connectionSnapshot.profileName;
    return effectiveProfile;
}

function getSettingsRegexOptions() {
    try {
        const scripts = getRegexScripts({ allowedOnly: false }) || [];
        return scripts.map((script, index) => {
            const key = `idx:${index}`;
            const name = String(script?.scriptName || 'Untitled');
            const disabled = Boolean(script?.disabled);
            return {
                key,
                label: `${name}${disabled ? ' (disabled)' : ''}`,
            };
        });
    } catch (error) {
        console.warn('STMB regex option enumeration failed', error);
        return [];
    }
}

function renderSettingsMultiOptions(options, selectedValues = []) {
    const selected = new Set((selectedValues || []).map(String));
    return options.map(option => `<option value="${escapeHtml(String(option.key))}" ${selected.has(String(option.key)) ? 'selected' : ''}>${escapeHtml(String(option.label || option.key))}</option>`).join('');
}

function renderSummaryTierOptions(selectedValues = []) {
    const selected = new Set((selectedValues || []).map(value => String(Number(value))));
    return SUMMARY_TARGETS.map(({ tier, key, label }) => {
        return `<option value="${tier}" ${selected.has(String(tier)) ? 'selected' : ''}>${escapeHtml(translate(label, 'STMemoryBooks_Tier_' + key))}</option>`;
    }).join('');
}

function renderMemoryBoundaryModeOptions(selectedMode) {
    const selected = normalizeStmbMemoryBoundaryMode(selectedMode);
    const options = [
        { value: STMB_MEMORY_BOUNDARY_MODES.OFF, label: 'Off' },
        { value: STMB_MEMORY_BOUNDARY_MODES.DIVIDER, label: 'Memory boundary' },
        { value: STMB_MEMORY_BOUNDARY_MODES.BUTTON, label: 'Jump button' },
        { value: STMB_MEMORY_BOUNDARY_MODES.BOTH, label: 'Memory boundary + jump button' },
    ];
    return options.map(option => `<option value="${escapeHtml(option.value)}" ${selected === option.value ? 'selected' : ''}>${escapeHtml(option.label)}</option>`).join('');
}

function getStmbSelectableLorebookNames() {
    return (Array.isArray(world_names) ? world_names : []).filter(name => !isReservedTemplateWorldName(name));
}

/** Mirrors acknowledged progress before another queued chat save can run. */
function applyStmbProgressResult(sceneContext, result) {
    if (!isSceneContextCurrent(sceneContext)) return false;
    if (result.operation?.kind === 'binding') return false;
    const state = getStmbState(sceneContext);
    if (result.previousProgress && ((state.highestMemoryProcessed ?? null) !== result.previousProgress.highest
        || (state.highestMemoryProcessedManuallySet === true) !== result.previousProgress.manuallySet)) return false;
    if (result.highestMemoryProcessed === null) delete state.highestMemoryProcessed;
    else state.highestMemoryProcessed = result.highestMemoryProcessed;
    if (result.highestMemoryProcessedManuallySet) state.highestMemoryProcessedManuallySet = true;
    else delete state.highestMemoryProcessedManuallySet;
    if (result.clearScene && (state.sceneStart ?? null) === result.sceneStartBefore && (state.sceneEnd ?? null) === result.sceneEndBefore) {
        delete state.sceneStart; delete state.sceneEnd;
    }
    for (const range of result.hideRanges || []) {
        applyLoadedChatMessageVisibility(range.start, range.end, true);
    }
    return true;
}

/** Finishes UI effects after the server has durably applied the memory and its progress. */
async function finishStmbSavedProgress(sceneContext, operationId, savedResult = null) {
    const result = savedResult || await resolveStmbOperation(sceneContext.chatRef, operationId, 'retry',
        () => isSceneContextCurrent(sceneContext), data => applyStmbProgressResult(sceneContext, data));
    if (result.requiresChatReload) {
        if (isSceneContextCurrent(sceneContext)) refreshAfterStmbSave(result.chat_revision);
        if (!result.memorySaved && result.operation?.kind !== 'binding') throw Object.assign(new Error(getStmbRecoveryErrorMessage({ code: 'StmbRecoveryRevisionChanged' })), { code: 'StmbRecoveryRevisionChanged' });
    }
    if (!isSceneContextCurrent(sceneContext) && result.retryRange) return;
    if (result.retryRange) {
        await initiateMemoryCreation({ range: result.retryRange, sceneContext });
        return;
    }
    if (result.postSaveLorebook) {
        await maybePromptAutoConsolidation(1, { sceneContext, lorebookName: result.postSaveLorebook });
        await resolveStmbOperation(sceneContext.chatRef, operationId, 'ack-effects', () => isSceneContextCurrent(sceneContext));
    }
    if (isSceneContextCurrent(sceneContext)) refreshMemoryBoundaryUi();
}

/** Shows durable pending work without reading entry content into the recovery UI. */
export async function reviewStmbOperations({ auto = false } = {}) {
    if (auto && !isChatSynchronized()) return;
    const origin = buildStmbSceneContext();
    if (!origin.chatRef) return;
    if (hasActiveStmbTasks() || hasActiveStmbJobs(getStmbChatKey(origin))) {
        if (!auto) toastr.info(translate('Recovery is blocked by active Memory Books work. Finish or cancel all running or queued jobs for this chat in Memory Books Jobs, and wait for active Memory Books tasks to finish. Then retry Pending Memory Books operations.'), 'STMB', { timeOut: 0, extendedTimeOut: 0, closeButton: true });
        return;
    }
    let result;
    try {
        result = await resolveStmbOperation(origin.chatRef, null, '', () => isSceneContextCurrent(origin), data => applyStmbProgressResult(origin, data));
        if (result.requiresChatReload) throw Object.assign(new Error(), { code: 'StmbRecoveryRevisionChanged' });
    }
    catch (error) {
        if (!auto && isSceneContextCurrent(origin)) toastr.error(getStmbRecoveryErrorMessage(error), 'STMB', { timeOut: 0, extendedTimeOut: 0, closeButton: true });
        return;
    }
    if (!isSceneContextCurrent(origin)) return;
    refreshMemoryBoundaryUi();
    for (const operation of result.operations || []) {
        if (auto && (['saved', 'applied'].includes(operation.state) || operation.kind === 'rollback' || operation.kind === 'binding')) {
            try { await finishStmbSavedProgress(origin, operation.id); continue; } catch { /* Show the conflict for review. */ }
        }
        const choice = await new Popup(DOMPurify.sanitize(`<h3>${escapeHtml(translate('Pending Memory Books operation'))}</h3><p>${escapeHtml(translate('A saved memory or rollback needs recovery. Retry to finish it, or discard to keep the current state.'))}</p>`), POPUP_TYPE.TEXT, '', {
            okButton: translate('Retry'), cancelButton: translate('Later'),
            customButtons: [{ text: translate('Discard'), result: POPUP_RESULT.CUSTOM1 }],
        }).show();
        if (!isSceneContextCurrent(origin)) return;
        if (choice !== POPUP_RESULT.AFFIRMATIVE && choice !== POPUP_RESULT.CUSTOM1) return;
        try {
            if (choice === POPUP_RESULT.CUSTOM1) await resolveStmbOperation(origin.chatRef, operation.id, 'discard', () => isSceneContextCurrent(origin));
            else await finishStmbSavedProgress(origin, operation.id);
        } catch (error) {
            if (isSceneContextCurrent(origin)) toastr.error(getStmbRecoveryErrorMessage(error), 'STMB', { timeOut: 0, extendedTimeOut: 0, closeButton: true });
        }
    }
}

/** Opens the existing operation review and durable ordinary-book consolidation recovery. */
async function showStmbPendingActions() {
    let records;
    try { records = (await resolveStmbConsolidationRecovery()).records || []; }
    catch { toastr.error(translate('Consolidation recovery could not finish.'), 'STMB'); return; }
    const rows = records.map(record => `<section class="info_block marginBot5" data-recovery-id="${escapeHtml(record.id)}">
        <strong>${escapeHtml(record.lorebookName || translate('Unavailable Memory Book'))}</strong>
        <p>${escapeHtml(record.state === 'unavailable' ? translate('Check your Memory Book access before recovery.')
        : record.state === 'sourceChanged' ? translate('Consolidation sources changed. Open Pending Actions in Memory Books to review and save the generated summaries.')
            : record.state === 'needsReview' ? translate('Consolidation recovery requires review. Reload the lorebook and review saved summaries before starting again.')
                : translate('An accepted consolidation save needs recovery.'))}</p>
        ${record.state === 'unavailable' ? '' : `<button type="button" class="menu_button" data-recovery-action="review">${escapeHtml(record.state === 'sourceChanged' ? translate('Review and save') : translate('Review details'))}</button>
        ${['needsReview', 'sourceChanged'].includes(record.state) ? '' : `<button type="button" class="menu_button" data-recovery-action="resume">${escapeHtml(translate('Resume'))}</button>`}
        <button type="button" class="menu_button" data-recovery-action="dismiss">${escapeHtml(translate('Dismiss after review'))}</button>`}
    </section>`).join('');
    const popup = new Popup(DOMPurify.sanitize(`<h3>${escapeHtml(translate('Pending Actions'))}</h3>
        <div class="buttons_block"><button type="button" class="menu_button" data-recovery-action="operations">${escapeHtml(translate('Pending Memory Books operations'))}</button>
        <button type="button" class="menu_button" data-recovery-action="jobs">${escapeHtml(translate('Memory Books Jobs'))}</button></div>
        <h4>${escapeHtml(translate('Consolidation saves'))}</h4>${rows || `<p>${escapeHtml(translate('No pending consolidation saves.'))}</p>`}`),
    POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: false, cancelButton: translate('Close') });
    const shown = popup.show();
    popup.dlg?.addEventListener('click', async event => {
        const button = event.target.closest('[data-recovery-action]');
        if (!button || button.disabled) return;
        const action = button.dataset.recoveryAction;
        if (action === 'operations') { await reviewStmbOperations(); return; }
        if (action === 'jobs') { await popup.completeCancelled(); await openPlannerSidebar(); return; }
        const row = button.closest('[data-recovery-id]');
        const record = records.find(item => item.id === row?.dataset.recoveryId);
        if (!record) return;
        if (action === 'review' && record.state !== 'sourceChanged') {
            const details = record.summaries.map(item => `<h4>${escapeHtml(item.title)}</h4><pre class="whitespacenormal">${escapeHtml(item.summary)}</pre>`).join('');
            await new Popup(DOMPurify.sanitize(details), POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: translate('Close') }).show();
            return;
        }
        if (hasActiveStmbTasks() || hasActiveStmbJobs()) {
            toastr.info(translate('Wait for active Memory Books jobs to finish before recovery.'), 'STMB');
            return;
        }
        const buttons = Array.from(row.querySelectorAll('button'));
        buttons.forEach(item => { item.disabled = true; });
        try {
            if (action === 'dismiss') {
                const choice = await Popup.show.confirm(translate('Dismiss after review'), translate('Discard remaining consolidation recovery? Saved summaries will be kept.'));
                if (choice !== POPUP_RESULT.AFFIRMATIVE) return;
                await resolveStmbConsolidationRecovery('dismiss', record.id);
            } else {
                let reviewToken = null;
                if (action === 'review') {
                    const review = await resolveStmbConsolidationRecovery('review', record.id);
                    const details = review.record.summaries.map(item => `<h4>${escapeHtml(item.title)}</h4><pre class="whitespacenormal">${escapeHtml(item.summary)}</pre>`).join('');
                    const sources = review.sources.map(item => `<h4>${escapeHtml(item.title || item.uid)}</h4><pre class="whitespacenormal">${escapeHtml(item.missing ? translate('Source entry no longer exists.') : item.content)}</pre>`).join('');
                    const warning = !review.canSave ? (review.sources.some(item => item.missing)
                        ? translate('A source entry was deleted. Review the generated summaries, then dismiss this save and start a new consolidation.')
                        : translate('Consolidation sources changed. Review the current lorebook before starting a new consolidation.'))
                        : review.disableOriginals ? translate('Saving accepts these summaries despite changed sources and disables their assigned source entries. Review the current sources below before saving.')
                            : translate('Saving accepts these summaries despite changed sources. Source entries will remain unchanged. Review the current sources below before saving.');
                    const choice = await new Popup(DOMPurify.sanitize(`<h3>${escapeHtml(translate('Review and save'))}</h3><p>${escapeHtml(warning)}</p>${details}<h3>${escapeHtml(translate('Current source entries'))}</h3>${sources}`), POPUP_TYPE.TEXT, '', {
                        wide: true, large: true, allowVerticalScrolling: true,
                        okButton: review.canSave ? translate('Save reviewed summaries') : false, cancelButton: translate('Cancel'),
                    }).show();
                    if (!review.canSave || choice !== POPUP_RESULT.AFFIRMATIVE) return;
                    reviewToken = review.reviewToken;
                    if (hasActiveStmbTasks() || hasActiveStmbJobs()) {
                        toastr.info(translate('Wait for active Memory Books jobs to finish before recovery.'), 'STMB');
                        return;
                    }
                }
                const saved = await resolveStmbConsolidationRecovery(reviewToken ? 'accept' : 'resume', record.id, reviewToken);
                record.state = saved.record.state;
                worldInfoCache.delete(record.lorebookName);
                await applyPostSummarySaveLorebookEffects(record.lorebookName);
                const origin = record.recovery?.sceneContext;
                if (origin && !isSceneContextCurrent(origin)) {
                    toastr.info(translate('Consolidation saved. Open its original chat to finish recovery.'), 'STMB');
                    return;
                }
                if (origin) await runPostConsolidationCommitFlow({ created: saved.createdEntries.length, normalizedTargetTier: record.targetTier, lorebookName: record.lorebookName, sceneContext: origin });
                await resolveStmbConsolidationRecovery('complete', record.id);
            }
            row.remove();
        } catch {
            toastr.error(translate('Consolidation recovery could not finish. Review the Memory Book and reopen Pending Actions.'), 'STMB');
        } finally { buttons.forEach(item => { item.disabled = false; }); }
    });
    await shown;
}

/** Announces unfinished accepted saves after reload without automatically mutating a lorebook. */
async function notifyPendingConsolidations() {
    try {
        const { records } = await resolveStmbConsolidationRecovery();
        if (records?.length) toastr.info(translate('A consolidation save needs recovery. Open Pending Actions in Memory Books.'), 'STMB', {
            timeOut: 0, extendedTimeOut: 0, closeButton: true, preventDuplicates: true,
            onclick: () => { void showStmbPendingActions(); },
        });
    } catch { /* The main panel offers an explicit retry after a transient loading failure. */ }
}

/** Acknowledges post-save effects without losing any unacknowledged batch identity. */
async function completeConsolidationCheckpoints(checkpoint) {
    if (checkpoint.recovery?.sceneContext && !isSceneContextCurrent(checkpoint.recovery.sceneContext)) return;
    for (const id of checkpoint.recoveryIds || []) await resolveStmbConsolidationRecovery('complete', id);
    checkpoint.recoveryIds = [];
}

/** Persists the active chat's rollback policy before its next acknowledged deletion. */
export async function syncStmbRollbackPolicy() {
    const origin = buildStmbSceneContext();
    if (!origin.chatRef) return;
    const settings = getModuleSettings();
    const state = getStmbState(origin);
    if (!settings.autoRollbackEnabled && !state.autoRollbackPolicy?.enabled) return;
    const templates = settings.autoRollbackEnabled ? await listTemplates() : [];
    if (!isSceneContextCurrent(origin)) return;
    const policy = {
        enabled: settings.autoRollbackEnabled === true,
        applyToBranches: settings.autoRollbackApplyToBranches === true,
        updateProgress: settings.autoRollbackUpdateLastProcessed !== false,
        deleteMemories: settings.autoRollbackDeleteLastMemory !== false,
        restoreSidePrompts: settings.autoRollbackRestorePreviousSidePrompts !== false,
        books: [...new Set([resolveLorebookName(), ...(state.autoRollbackPolicy?.books || []), ...Object.values(state.manualCharacterLorebooks || {}),
            ...Object.values(state.sidePromptLorebookOverrides || {}),
            ...(templates || []).map(template => state.sidePromptLorebookOverrides?.[template.key] ?? template.settings?.lorebook?.targetLorebookName),
            ...(state.narratorMode?.members || []).map(member => member.lorebookName)])]
            .filter(name => name && name !== '__memory__' && getLorebookStorageForRequest(name) === 'user'),
    };
    if (JSON.stringify(state.autoRollbackPolicy) === JSON.stringify(policy)) return;
    const previousPolicy = state.autoRollbackPolicy;
    state.autoRollbackPolicy = policy;
    try {
        if (await saveMetadata() !== CHAT_SAVE_RESULT.SAVED) {
            throw new Error(translate('Memory Books rollback settings could not be saved.'));
        }
    } catch (error) {
        if (state.autoRollbackPolicy === policy) state.autoRollbackPolicy = previousPolicy;
        throw error;
    }
}

function getStmbOrdinaryUserLorebookNames() {
    return getStmbSelectableLorebookNames().filter(name => getLorebookStorageForRequest(name) === 'user');
}

function getNarratorOrdinaryLorebookNames() {
    return getStmbOrdinaryUserLorebookNames();
}

function getCurrentNarratorConfig(sceneContext = buildStmbSceneContext()) {
    const { config, changed } = ensureNarratorConfig(getStmbState(sceneContext));
    if (changed) saveMetadataDebounced();
    return config;
}

function isCurrentNarratorModeActive(sceneContext = buildStmbSceneContext()) {
    return isNarratorModeActive({
        isGroupChat: Boolean(sceneContext?.isGroupChat),
        manualModeEnabled: getModuleSettings().manualModeEnabled === true,
        enabled: getCurrentNarratorConfig(sceneContext).enabled === true,
    });
}

function getNarratorCanonicalLorebookName(sceneContext = buildStmbSceneContext()) {
    return String(getStmbState(sceneContext).manualLorebook || '').trim();
}

function formatNarratorBindingIssue(issue) {
    if (issue?.type === 'canonical') return translate('A cast member cannot use the omniscient Memory Book.');
    if (issue?.type === 'duplicate') return translate('Every cast member must use a different Memory Book.');
    return translate('A declared cast Memory Book is missing.');
}

function getNarratorDrawerPosition() {
    const collapsed = getModuleSettings().narratorCastDrawerCollapsed !== false;
    const width = collapsed ? 48 : 280;
    const height = collapsed ? 48 : Math.min(420, Math.max(160, narratorCastDrawer?.offsetHeight || 260));
    const source = getModuleSettings().narratorCastDrawerPosition || {};
    return {
        left: Math.round(Math.min(Math.max(Number(source.left) || window.innerWidth - width - 72, 12), Math.max(12, window.innerWidth - width - 12))),
        top: Math.round(Math.min(Math.max(Number(source.top) || window.innerHeight - height - 170, 12), Math.max(12, window.innerHeight - height - 12))),
    };
}

function applyNarratorDrawerPosition() {
    if (!narratorCastDrawer) return;
    const position = getNarratorDrawerPosition();
    narratorCastDrawer.style.left = `${position.left}px`;
    narratorCastDrawer.style.top = `${position.top}px`;
}

function beginNarratorDrawerDrag(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (!narratorCastDrawer?.classList.contains('collapsed') && event.target.closest('button, input, label')) return;
    const rect = narratorCastDrawer.getBoundingClientRect();
    narratorCastDrawerDragState = {
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
    };
    const move = moveEvent => {
        if (!narratorCastDrawerDragState || !narratorCastDrawer) return;
        if (Math.hypot(moveEvent.clientX - narratorCastDrawerDragState.startX, moveEvent.clientY - narratorCastDrawerDragState.startY) > 4) {
            narratorCastDrawerDragState.moved = true;
        }
        narratorCastDrawer.style.left = `${Math.min(Math.max(moveEvent.clientX - narratorCastDrawerDragState.offsetX, 12), Math.max(12, window.innerWidth - narratorCastDrawer.offsetWidth - 12))}px`;
        narratorCastDrawer.style.top = `${Math.min(Math.max(moveEvent.clientY - narratorCastDrawerDragState.offsetY, 12), Math.max(12, window.innerHeight - narratorCastDrawer.offsetHeight - 12))}px`;
    };
    const up = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
        document.removeEventListener('pointercancel', up);
        narratorCastDrawer.dataset.dragged = narratorCastDrawerDragState?.moved ? 'true' : 'false';
        narratorCastDrawerDragState = null;
        const drawerRect = narratorCastDrawer.getBoundingClientRect();
        getModuleSettings().narratorCastDrawerPosition = { left: Math.round(drawerRect.left), top: Math.round(drawerRect.top) };
        saveSettingsDebounced();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
}

function refreshNarratorCastDrawer() {
    if (!isCurrentNarratorModeActive()) {
        narratorCastDrawer?.remove();
        narratorCastDrawer = null;
        return;
    }
    if (!narratorCastDrawer) {
        narratorCastDrawer = document.createElement('section');
        narratorCastDrawer.id = 'stmb-narrator-cast-drawer';
        narratorCastDrawer.className = 'stmb_narrator_cast_drawer';
        narratorCastDrawer.addEventListener('pointerdown', beginNarratorDrawerDrag);
        document.body.appendChild(narratorCastDrawer);
    }
    const config = getCurrentNarratorConfig();
    const collapsed = getModuleSettings().narratorCastDrawerCollapsed !== false;
    const active = new Set(config.activeCastIds);
    const members = config.members.filter(member => !member.retired);
    narratorCastDrawer.classList.toggle('collapsed', collapsed);
    narratorCastDrawer.innerHTML = collapsed
        ? `<button type="button" class="stmb-narrator-cast-expand interactable" title="${escapeHtml(translate('Active Cast'))}"><i class="fa-solid fa-users" aria-hidden="true"></i><span>${active.size}</span></button>`
        : `<header class="stmb-narrator-cast-header"><strong>${escapeHtml(translate('Active Cast'))} (${active.size})</strong><button type="button" class="menu_button stmb-narrator-cast-collapse" title="${escapeHtml(translate('Collapse'))}"><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button></header><div class="stmb-narrator-cast-list">${members.length ? members.map(member => `<label class="checkbox_label"><input type="checkbox" data-narrator-member-id="${escapeHtml(member.id)}" ${active.has(member.id) ? 'checked' : ''}><span>${escapeHtml(member.name)}</span></label>`).join('') : `<small class="opacity50p">${escapeHtml(translate('No cast members declared.'))}</small>`}</div><div class="buttons_block marginTop5 justifyCenter gap10px"><button type="button" class="menu_button interactable stmb-narrator-manage"><i class="fa-solid fa-gear" aria-hidden="true"></i> ${escapeHtml(translate('Manage Cast'))}</button></div>`;
    narratorCastDrawer.querySelector('.stmb-narrator-cast-expand, .stmb-narrator-cast-collapse')?.addEventListener('click', event => {
        event.stopPropagation();
        if (narratorCastDrawer.dataset.dragged === 'true') {
            narratorCastDrawer.dataset.dragged = 'false';
            return;
        }
        getModuleSettings().narratorCastDrawerCollapsed = !collapsed;
        saveSettingsDebounced();
        refreshNarratorCastDrawer();
    });
    narratorCastDrawer.querySelector('.stmb-narrator-manage')?.addEventListener('click', event => {
        event.stopPropagation();
        void showNarratorCastManager();
    });
    narratorCastDrawer.querySelectorAll('[data-narrator-member-id]').forEach(checkbox => {
        checkbox.addEventListener('change', () => {
            const selected = Array.from(narratorCastDrawer.querySelectorAll('[data-narrator-member-id]:checked')).map(input => input.dataset.narratorMemberId);
            setNarratorActiveCast(config, selected);
            saveMetadataDebounced();
            refreshNarratorCastDrawer();
        });
    });
    applyLocale(narratorCastDrawer);
    applyNarratorDrawerPosition();
}

function restoreNarratorCastFromTimeline(messageId = null) {
    if (!isCurrentNarratorModeActive()) return false;
    const message = messageId !== null && Number.isInteger(Number(messageId))
        ? chat[Number(messageId)]
        : [...chat].reverse().find(item => !item?.is_user && !item?.is_system && item?.extra?.STMemoryBooks?.narratorCast);
    if (!message?.extra?.STMemoryBooks?.narratorCast) return false;
    const changed = setNarratorActiveCast(getCurrentNarratorConfig(), getNarratorCastFromMessage(message));
    if (changed) saveMetadataDebounced();
    refreshNarratorCastDrawer();
    return changed;
}

async function showNarratorCastManager() {
    const origin = buildStmbSceneContext();
    const config = getCurrentNarratorConfig();
    const canonical = getNarratorCanonicalLorebookName();
    const books = getNarratorOrdinaryLorebookNames().filter(name => name !== canonical);
    const options = books.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    const rows = config.members.map(member => `<div class="stmb-narrator-manager-row"><input class="text_pole" data-narrator-name-for="${escapeHtml(member.id)}" value="${escapeHtml(member.name)}" aria-label="${escapeHtml(translate('Character name'))}"><select class="text_pole" data-narrator-book-for="${escapeHtml(member.id)}"><option value="">${escapeHtml(translate('Select Memory Book'))}</option>${books.map(name => `<option value="${escapeHtml(name)}" ${name === member.lorebookName ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select><button type="button" class="menu_button" data-retire-narrator-member="${escapeHtml(member.id)}">${escapeHtml(translate(member.retired ? 'Restore' : 'Retire'))}</button></div>`).join('');
    const content = DOMPurify.sanitize(`<h3>${escapeHtml(translate('Narrator Cast'))}</h3><p class="opacity50p">${escapeHtml(translate('Each declared character must use a unique Memory Book separate from the omniscient book.'))}</p><div class="stmb-narrator-manager-add"><input id="stmb-narrator-character-name" class="text_pole" type="text" placeholder="${escapeHtml(translate('Character name'))}"><select id="stmb-narrator-book" class="text_pole"><option value="">${escapeHtml(translate('Select Memory Book'))}</option>${options}</select><button type="button" id="stmb-narrator-add" class="menu_button">${escapeHtml(translate('Add'))}</button></div><div class="stmb-narrator-manager-list">${rows || `<small class="opacity50p">${escapeHtml(translate('No cast members declared.'))}</small>`}</div>`);
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', { wide: true, cancelButton: translate('Close'), okButton: false });
    popup.dlg.addEventListener('change', event => {
        if (!isSceneContextCurrent(origin)) { void popup.completeCancelled(); return; }
        const nameInput = event.target.closest('[data-narrator-name-for]');
        if (nameInput) {
            const member = config.members.find(item => item.id === nameInput.dataset.narratorNameFor);
            if (!renameNarratorMember(config, nameInput.dataset.narratorNameFor, nameInput.value)) {
                nameInput.value = member?.name || '';
                toastr.error(translate('That character name is invalid or already declared.'), 'STMB');
                return;
            }
            saveMetadataDebounced();
            refreshNarratorCastDrawer();
            return;
        }
        const select = event.target.closest('[data-narrator-book-for]');
        if (!select) return;
        const member = config.members.find(item => item.id === select.dataset.narratorBookFor);
        if (!member) return;
        const previous = member.lorebookName;
        member.lorebookName = String(select.value || '').trim();
        const validation = validateNarratorMemberBinding(config, member, canonical, getNarratorOrdinaryLorebookNames());
        if (!validation.valid) {
            member.lorebookName = previous;
            select.value = previous;
            toastr.error(formatNarratorBindingIssue(validation.issue), 'STMB');
            return;
        }
        saveMetadataDebounced();
    });
    popup.dlg.addEventListener('click', async event => {
        if (!isSceneContextCurrent(origin)) { await popup.completeCancelled(); return; }
        const retireButton = event.target.closest('[data-retire-narrator-member]');
        if (retireButton) {
            const member = config.members.find(item => item.id === retireButton.dataset.retireNarratorMember);
            if (!member) return;
            member.retired = !member.retired;
            setNarratorActiveCast(config, config.activeCastIds);
            saveMetadataDebounced();
            await popup.complete(POPUP_RESULT.CANCELLED);
            refreshNarratorCastDrawer();
            return showNarratorCastManager();
        }
        if (!event.target.closest('#stmb-narrator-add')) return;
        const name = String(popup.dlg.querySelector('#stmb-narrator-character-name')?.value || '').trim();
        const lorebookName = String(popup.dlg.querySelector('#stmb-narrator-book')?.value || '').trim();
        if (!name || !lorebookName) return toastr.error(translate('Enter a character name and select a Memory Book.'), 'STMB');
        if (config.members.some(member => member.name.localeCompare(name, undefined, { sensitivity: 'base' }) === 0)) return toastr.error(translate('That character is already declared.'), 'STMB');
        const candidate = createNarratorMember({ name, lorebookName });
        const validation = validateNarratorMemberBinding(config, candidate, canonical, getNarratorOrdinaryLorebookNames());
        if (!validation.valid) return toastr.error(formatNarratorBindingIssue(validation.issue), 'STMB');
        config.members.push(candidate);
        saveMetadataDebounced();
        await popup.complete(POPUP_RESULT.CANCELLED);
        refreshNarratorCastDrawer();
        return showNarratorCastManager();
    });
    await popup.show();
}

function getCurrentSoloCharacter(sceneContext = buildStmbSceneContext()) {
    if (sceneContext?.isGroupChat) return null;
    const characterKey = String(sceneContext?.chatRef?.avatarUrl || '').trim();
    if (!characterKey) return null;
    return { characterKey, characterName: String(sceneContext?.characterName || characterKey).trim() };
}

function getCurrentManualLorebookResolution(sceneContext = buildStmbSceneContext(), state = getStmbState(sceneContext)) {
    const character = getCurrentSoloCharacter(sceneContext);
    return resolveManualLorebookForCharacter({
        manualModeEnabled: Boolean(getModuleSettings().manualModeEnabled),
        isGroupChat: Boolean(sceneContext?.isGroupChat),
        characterKey: character?.characterKey,
        manualLorebook: state.manualLorebook,
        locks: stmbSettings.characterMemoryBookLocks,
    });
}

function formatCharacterLockText(text, values = {}) {
    return Object.entries(values).reduce(
        (result, [key, value]) => result.replaceAll(`{{${key}}}`, String(value ?? '')),
        translate(text),
    );
}

function renderCharacterMemoryBookLockButton({ characterKey, characterName, selectedLorebook, extraAttributes = '' }) {
    const status = getCharacterMemoryBookLockStatus(stmbSettings.characterMemoryBookLocks, characterKey, world_names);
    const lock = status.lock;
    const validSelection = Boolean(selectedLorebook && world_names.includes(selectedLorebook));
    const title = status.state === 'broken'
        ? formatCharacterLockText('Locked Memory Book "{{lorebookName}}" is missing. Unlock this character to repair the assignment.', { lorebookName: lock.lorebookName })
        : lock
            ? formatCharacterLockText('Unlock {{characterName}} from "{{lorebookName}}"', { characterName, lorebookName: lock.lorebookName })
            : validSelection
                ? formatCharacterLockText('Always use "{{lorebookName}}" as {{characterName}}\'s Memory Book', { characterName, lorebookName: selectedLorebook })
                : translate('Select a valid character Memory Book before locking.');
    const icon = status.state === 'broken' ? 'fa-triangle-exclamation' : lock ? 'fa-lock' : 'fa-lock-open';
    return `<button type="button" class="menu_button menu_button_icon fa-solid ${icon} stmb-character-memory-book-lock" data-character-key="${escapeHtml(characterKey)}" data-character-name="${escapeHtml(characterName)}" data-selected-lorebook="${escapeHtml(selectedLorebook)}" aria-pressed="${lock ? 'true' : 'false'}" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}" ${!lock && !validSelection ? 'disabled' : ''} ${extraAttributes}>${translate(lock ? 'Unlock' : 'Lock')}</button>`;
}

function getManualPrimaryLorebookNames(sceneContext = buildStmbSceneContext()) {
    if (!sceneContext?.isGroupChat) {
        const narratorConfig = getCurrentNarratorConfig(sceneContext);
        const assignedNarratorBooks = new Set(narratorConfig.members.map(member => member.lorebookName).filter(Boolean));
        const candidates = narratorConfig.enabled ? getNarratorOrdinaryLorebookNames() : getStmbSelectableLorebookNames();
        return candidates.filter(name => !assignedNarratorBooks.has(name));
    }
    return getStmbSelectableLorebookNames();
}

function renderManualGroupLorebookBindingsHtml(manualMode) {
    const sceneContext = buildStmbSceneContext();
    if (!sceneContext.isGroupChat) return '';
    if (!manualMode) return '<div id="stmb-settings-manual-group-lorebooks" class="displayNone"></div>';
    const members = getStmbGroupMembers(sceneContext);
    const localBindings = getManualCharacterLorebookBindings();
    const { bindings, locksByMemberKey } = resolveManualGroupCharacterBindings({
        manualModeEnabled: manualMode,
        members,
        chatBindings: localBindings,
        locks: stmbSettings.characterMemoryBookLocks,
    });
    if (members.length === 0) {
        return '<small class="opacity50p" data-i18n="No group members are available for manual lorebook setup.">No group members are available for manual lorebook setup.</small>';
    }
    const rows = members.map(member => {
        const current = String(bindings[member.key] || '');
        const localLorebook = String(localBindings[member.key] || '');
        const lock = locksByMemberKey[member.key];
        const currentConflicts = false;
        const options = [
            `<option value="" ${current ? '' : 'selected'} disabled data-i18n="None selected">None selected</option>`,
            ...(currentConflicts ? [`<option value="${escapeHtml(current)}" selected disabled>${escapeHtml(current)} (unavailable: group Memory Book)</option>`] : []),
            ...(current && !currentConflicts && !world_names.includes(current) ? [`<option value="${escapeHtml(current)}" selected>${t`Missing: ${escapeHtml(current)}`}</option>`] : []),
            ...getStmbSelectableLorebookNames()
                .filter(Boolean)
                .map(name => `<option value="${escapeHtml(name)}" ${name === current ? 'selected' : ''}>${escapeHtml(name)}</option>`),
        ].join('');
        return `<div class="stmb-manual-group-lorebook-row">
            <label class="stmb-manual-group-lorebook-label" for="stmb-member-lorebook-${escapeHtml(member.key)}">${escapeHtml(member.name)}</label>
            <select id="stmb-member-lorebook-${escapeHtml(member.key)}" class="text_pole stmb-manual-group-lorebook-select" data-member-key="${escapeHtml(member.key)}" ${lock ? `disabled title="${escapeHtml(translate('Unlock this character before changing their manual Memory Book.'))}"` : ''}>${options}</select>
            <div class="buttons_block gap10px">
                <button type="button" class="menu_button stmb-manual-group-lorebook-clear" data-member-key="${escapeHtml(member.key)}" ${!localLorebook || lock ? 'disabled' : ''} data-i18n="Clear">Clear</button>
                ${renderCharacterMemoryBookLockButton({ characterKey: member.avatar, characterName: member.name, selectedLorebook: localLorebook, extraAttributes: `data-member-key="${escapeHtml(member.key)}"` })}
            </div>
        </div>`;
    }).join('');
    return `<div id="stmb-settings-manual-group-lorebooks" class="marginTop10">
        <h4 data-i18n="Group Character Lorebooks">Group Character Lorebooks</h4>
        <small class="opacity50p" data-i18n="Select a lorebook for every group member. The same lorebook may be selected more than once.">Select a lorebook for every group member. The same lorebook may be selected more than once.</small>
        <div class="stmb-manual-group-lorebook-list">${rows}</div>
        <label class="checkbox_label marginTop5"><input type="checkbox" id="stmb-settings-auto-accept-group-participants" ${getModuleSettings().autoAcceptGroupParticipants ? 'checked' : ''}> <span data-i18n="Automatically accept detected memory participants">Automatically accept detected memory participants</span></label>
    </div>`;
}

function renderNarratorSettingsHtml(sceneContext, manualMode) {
    if (sceneContext?.isGroupChat) return '';
    const config = getCurrentNarratorConfig(sceneContext);
    return `<div class="world_entry_form_control stmb-narrator-settings">
        <label class="checkbox_label"><input type="checkbox" id="stmb-settings-narrator-mode-enabled" ${manualMode && config.enabled ? 'checked' : ''}><span data-i18n="Enable Narrator Mode">Enable Narrator Mode</span></label>
        <small class="opacity50p" data-i18n="Use one omniscient Memory Book and one unique Memory Book for each declared character.">Use one omniscient Memory Book and one unique Memory Book for each declared character.</small>
        <div id="stmb-settings-manage-narrator-cast-container" class="buttons_block marginTop5 ${config.enabled ? '' : 'displayNone'}">
            <button type="button" id="stmb-settings-manage-narrator-cast" class="menu_button interactable"><i class="fa-solid fa-users" aria-hidden="true"></i> <span data-i18n="Manage Cast">Manage Cast</span> (${config.members.filter(member => !member.retired).length})</button>
        </div>
    </div>`;
}

async function getSettingsPopupSceneData() {
    const markers = getSceneMarkers();
    const hasScene = Number.isInteger(markers.sceneStart) && Number.isInteger(markers.sceneEnd);
    const highestProcessed = getHighestProcessedMessageId();
    const data = {
        hasScene,
        highestProcessed,
        highestProcessedManuallySet: Boolean(markers.highestMemoryProcessedManuallySet),
        sceneStart: markers.sceneStart,
        sceneEnd: markers.sceneEnd,
        startSpeaker: '',
        endSpeaker: '',
        startExcerpt: '',
        endExcerpt: '',
        messageCount: 0,
        estimatedTokens: null,
        hiddenMessageCount: 0,
        totalMessageCount: 0,
    };

    if (!hasScene) {
        return data;
    }

    try {
        const range = getCurrentSceneRange();
        const visibilityStats = getSceneMessageVisibilityStats(chat, range.sceneStart, range.sceneEnd);
        data.hiddenMessageCount = visibilityStats.hiddenMessageCount;
        data.totalMessageCount = visibilityStats.totalMessageCount;
        const compiledScene = compileScene(chat, buildSceneRequest(range), {
            skipSystemMessages: !getModuleSettings().unhideBeforeMemory,
        });
        const startMessage = chat[range.sceneStart];
        const endMessage = chat[range.sceneEnd];
        const excerpt = message => {
            const content = String(message?.mes || '');
            return content.length > 140 ? `${content.slice(0, 140)}...` : content;
        };

        data.startSpeaker = String(startMessage?.name || 'Unknown');
        data.endSpeaker = String(endMessage?.name || 'Unknown');
        data.startExcerpt = excerpt(startMessage);
        data.endExcerpt = excerpt(endMessage);
        data.messageCount = compiledScene?.metadata?.messageCount ?? Math.max(0, range.sceneEnd - range.sceneStart + 1);
        data.estimatedTokens = await getTokenCountAsync(compiledSceneToText(compiledScene));
    } catch (error) {
        console.warn('STMB scene popup data compilation failed', error);
        data.messageCount = Math.max(0, Number(data.sceneEnd) - Number(data.sceneStart) + 1);
    }

    return data;
}

function buildDefaultSidePromptSetOptionsHtml(sets = [], selectedKey = '') {
    const normalizedKey = String(selectedKey || '').trim();
    const hasSelected = normalizedKey && sets.some(set => set.key === normalizedKey);
    return [
        `<option value="" ${!normalizedKey ? 'selected' : ''} data-i18n="Use individually-enabled side prompts">Use individually-enabled side prompts</option>`,
        ...(hasSelected || !normalizedKey ? [] : [`<option value="${escapeHtml(normalizedKey)}" selected>${t`Missing set: ${escapeHtml(normalizedKey)}`}</option>`]),
        ...sets.map(set => `<option value="${escapeHtml(set.key)}" ${normalizedKey === set.key ? 'selected' : ''}>${escapeHtml(set.name)}</option>`),
    ].join('');
}

/** Renders the shared reminder preferences in the relevant settings section. */
function renderMemoryReminderSettings(mode, settings) {
    const automatic = mode === 'automatic';
    const enabledKey = `${mode}MemoryReminders`;
    const intervalKey = `${mode}MemoryReminderInterval`;
    const label = automatic ? 'Turn on reminders for automatic memories' : 'Turn on reminders to make memories manually';
    const intervalLabel = automatic ? 'Automatic reminder interval (messages)' : 'Manual reminder interval (messages)';
    const help = automatic
        ? 'When auto-create is on, first remind at the message interval plus buffer plus this many messages, then repeat every this many additional messages. Always counts chat messages, even with token-triggered generation.'
        : 'When auto-create is off, remind after this many unprocessed chat messages, then repeat every this many additional messages.';
    return `<div class="world_entry_form_control">
        <label class="checkbox_label"><input type="checkbox" data-memory-reminder="${enabledKey}" ${settings[enabledKey] ? 'checked' : ''}><span data-i18n="STMemoryBooks_Reminder_${automatic ? 'Automatic' : 'Manual'}Enabled">${label}</span></label>
        <label><span data-i18n="STMemoryBooks_Reminder_${automatic ? 'Automatic' : 'Manual'}Interval">${intervalLabel}</span><input type="number" class="text_pole" data-memory-reminder="${intervalKey}" value="${escapeHtml(String(settings[intervalKey]))}" min="1" step="1"></label>
        <small class="opacity50p" data-i18n="STMemoryBooks_Reminder_${automatic ? 'Automatic' : 'Manual'}Help">${help}</small>
        ${automatic ? '' : '<small class="opacity50p" data-i18n="STMemoryBooks_Reminder_CommonHelp">Reminders stay visible until dismissed and work independently of Show notifications.</small>'}
    </div>`;
}

function buildSettingsPopupHtml(sceneData, currentUiConnection, regexOptions, sidePromptSets = []) {
    const settings = stmbSettings;
    const moduleSettings = getModuleSettings();
    const selectedProfileIndex = Number.isFinite(Number(settings.defaultProfile)) ? Number(settings.defaultProfile) : 0;
    const selectedProfile = getChatMemoryProfile(settings, selectedProfileIndex);
    const connectionSummary = getSettingsProfileConnectionSummary(selectedProfile, currentUiConnection);
    const currentTitleFormat = String(settings.titleFormat || STMB_DEFAULT_TITLE_FORMAT);
    const titleFormats = Array.isArray(STMB_DEFAULT_TITLE_FORMATS) ? STMB_DEFAULT_TITLE_FORMATS : [];
    const usesCustomTitleFormat = !titleFormats.includes(currentTitleFormat);
    const activeLorebook = resolveLorebookName();
    const manualMode = Boolean(moduleSettings.manualModeEnabled);
    const sceneContext = buildStmbSceneContext();
    const soloCharacter = getCurrentSoloCharacter(sceneContext);
    const rawManualLorebook = String(getStmbState(sceneContext).manualLorebook || '').trim();
    const summaryOrderMode = String(moduleSettings.summaryOrderMode || moduleSettings.summaryEntrySettings?.orderMode || 'auto').toLowerCase();
    const summaryOrderValue = Number.isFinite(Number(moduleSettings.summaryOrderValue))
        ? Math.trunc(Number(moduleSettings.summaryOrderValue))
        : Number(moduleSettings.summaryEntrySettings?.orderValue ?? 100);
    const summaryReverseStart = Number.isFinite(Number(moduleSettings.summaryReverseStart))
        ? Math.trunc(Number(moduleSettings.summaryReverseStart))
        : Number(moduleSettings.summaryEntrySettings?.reverseStart ?? 9999);
    const hasLorebookOrderDefaults = Boolean(moduleSettings.lorebookOrderDefaults);
    const aiReferenceManualUrl = getAIReferenceManualUrl();

    return `
        <div class="stmb-settings-popup">
            <h2 data-i18n="📕 Memory Books">📕 Memory Books</h2>
            <details class="stmb-help-drawer info-block hint">
                <summary>
                    <i class="fa-solid fa-circle-question" aria-hidden="true"></i>
                    <span data-i18n="STMemoryBooks_HelpAndGuides">Help &amp; Guides</span>
                </summary>
                <div class="stmb-help-drawer-content">
                    <p class="stmb-help-drawer-copy" data-i18n="STMemoryBooks_AIReferenceManualOption">Download the Memory Books AI Reference Manual, upload it to your preferred AI assistant, and ask it questions about Memory Books.</p>
                    <a class="menu_button menu_button_icon interactable stmb-help-drawer-link"
                        href="${aiReferenceManualUrl}"
                        target="_blank" rel="noopener noreferrer">
                        <i class="fa-solid fa-download" aria-hidden="true"></i>
                        <span data-i18n="STMemoryBooks_DownloadAIReferenceManual">Download AI Reference Manual (.md)</span>
                    </a>
                    <small class="stmb-help-languages">
                        <a href="${STMB_AI_REFERENCE_MANUAL_TREE_URL}"
                            target="_blank" rel="noopener noreferrer"
                            data-i18n="STMemoryBooks_BrowseGuideLanguages">Browse the guide in other languages</a>
                    </small>
                </div>
            </details>
            <div id="stmb-settings-scene-section">${buildSettingsPopupSceneSectionHtml(sceneData)}</div>

            <div id="stmb-settings-memory-status" class="info-block marginBot10">${buildSettingsPopupMemoryStatusHtml(sceneData)}</div>

            <section class="stmb-settings-subsection" data-stmb-settings-view="general">
            <h3 class="stmb-section-title" data-i18n="General Settings">General Settings</h3>
            ${renderMemoryReminderSettings('manual', moduleSettings)}
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-always-use-default" ${moduleSettings.alwaysUseDefault ? 'checked' : ''}> <span data-i18n="Always use default profile (no confirmation prompt)">Always use default profile (no confirmation prompt)</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-show-memory-previews" ${moduleSettings.showMemoryPreviews ? 'checked' : ''}> <span data-i18n="Show memory previews">Show memory previews</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-show-consolidation-previews" ${moduleSettings.showConsolidationPreviews ? 'checked' : ''}> <span data-i18n="Show consolidation previews">Show consolidation previews</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-show-notifications" ${moduleSettings.showNotifications ? 'checked' : ''}> <span data-i18n="Show notifications">Show notifications</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-show-floating-clip-button" ${moduleSettings.showFloatingClipButton !== false ? 'checked' : ''}> <span data-i18n="Show floating Clip button">Show floating Clip button</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-copy-memory-books-with-chat-copies" ${moduleSettings.copyMemoryBooksWithChatCopies !== false ? 'checked' : ''}> <span data-i18n="Copy Memory Books with branches and checkpoints">Copy Memory Books with branches and checkpoints</span></label>
                <label for="stmb-settings-memory-boundary-mode">
                    <span data-i18n="Memory boundary indicator">Memory boundary indicator</span>
                    <small class="opacity50p" data-i18n="Show a chat divider, a jump button, or both at the Memory Books processed boundary.">Show a chat divider, a jump button, or both at the Memory Books processed boundary.</small>
                    <select id="stmb-settings-memory-boundary-mode" class="text_pole">
                        ${renderMemoryBoundaryModeOptions(moduleSettings.memoryBoundaryMode)}
                    </select>
                </label>
                <label class="checkbox_label" title="Check this box to skip checking for overlapping memories/scenes." data-i18n="[title]Check this box to skip checking for overlapping memories/scenes."><input type="checkbox" id="stmb-settings-allow-scene-overlap" ${moduleSettings.allowSceneOverlap ? 'checked' : ''}> <span title="Check this box to skip checking for overlapping memories/scenes." data-i18n="[title]Check this box to skip checking for overlapping memories/scenes.;Allow scene overlap">Allow scene overlap</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-refresh-editor" ${moduleSettings.refreshEditor !== false ? 'checked' : ''}> <span data-i18n="Refresh lorebook editor after adding memories">Refresh lorebook editor after adding memories</span></label>
            </div>

            <div class="world_entry_form_control">
                <label for="stmb-settings-max-tokens" title="Maximum number of tokens to use for memory summaries." data-i18n="[title]Maximum number of tokens to use for memory summaries.;Max Response Tokens">Max Response Tokens</label>
                <input type="number" id="stmb-settings-max-tokens" class="text_pole" min="0" step="1" value="${escapeHtml(String(moduleSettings.maxTokens ?? STMB_DEFAULT_MAX_TOKENS))}" title="Maximum number of tokens to use for memory summaries." data-i18n="[title]Maximum number of tokens to use for memory summaries.">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-token-warning-threshold" title="Show confirmation dialog when estimated input tokens exceed this threshold. Default: 30,000." data-i18n="[title]Show confirmation dialog when estimated input tokens exceed this threshold. Default: 30,000.;Token Warning Threshold">Token Warning Threshold</label>
                <input type="number" id="stmb-settings-token-warning-threshold" class="text_pole" min="1000" max="200000" step="1000" value="${escapeHtml(String(moduleSettings.tokenWarningThreshold ?? 50000))}" title="Show confirmation dialog when estimated input tokens exceed this threshold. Default: 30,000." data-i18n="[title]Show confirmation dialog when estimated input tokens exceed this threshold. Default: 30,000.">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-default-memory-count" title="Default number of previous memories to include as context when creating new memories." data-i18n="[title]Default number of previous memories to include as context when creating new memories.;Default Previous Memories Count">Default Previous Memories Count</label>
                <input type="number" id="stmb-settings-default-memory-count" class="text_pole" min="0" max="7" step="1" value="${escapeHtml(String(moduleSettings.defaultMemoryCount ?? 0))}" title="Default number of previous memories to include as context when creating new memories." data-i18n="[title]Default number of previous memories to include as context when creating new memories.">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-default-solo-sideprompt-set" data-i18n="Default Side Prompt Set for Solo Chats">Default Side Prompt Set for Solo Chats</label>
                <select id="stmb-settings-default-solo-sideprompt-set" class="text_pole">
                    ${buildDefaultSidePromptSetOptionsHtml(sidePromptSets, moduleSettings.defaultSoloSidePromptSetKey)}
                </select>
                <small class="opacity50p" data-i18n="Used for after-memory side prompts when a solo chat has no per-chat override.">Used for after-memory side prompts when a solo chat has no per-chat override.</small>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-default-group-sideprompt-set" data-i18n="Default Side Prompt Set for Group Chats">Default Side Prompt Set for Group Chats</label>
                <select id="stmb-settings-default-group-sideprompt-set" class="text_pole">
                    ${buildDefaultSidePromptSetOptionsHtml(sidePromptSets, moduleSettings.defaultGroupSidePromptSetKey)}
                </select>
                <small class="opacity50p" data-i18n="Used for after-memory side prompts when a group chat has no per-chat override.">Used for after-memory side prompts when a group chat has no per-chat override.</small>
            </div>

            <h3 class="stmb-section-title" data-i18n="Token Saving (Hide/Unhide Messages)">Token Saving (Hide/Unhide Messages)</h3>
            <div class="world_entry_form_control">
                <label for="stmb-settings-auto-hide-mode" title="Choose what messages to automatically hide after creating a memory." data-i18n="[title]Choose what messages to automatically hide after creating a memory.;Auto-hide messages after adding memory">Auto-hide messages after adding memory</label>
                <select id="stmb-settings-auto-hide-mode" class="text_pole" title="Choose what messages to automatically hide after creating a memory." data-i18n="[title]Choose what messages to automatically hide after creating a memory.">
                    <option value="none" ${String(moduleSettings.autoHideMode || 'all').toLowerCase() === 'none' ? 'selected' : ''} data-i18n="Do not auto-hide">Do not auto-hide</option>
                    <option value="all" ${String(moduleSettings.autoHideMode || 'all').toLowerCase() === 'all' ? 'selected' : ''} data-i18n="Auto-hide all messages up to the last memory">Auto-hide all messages up to the last memory</option>
                    <option value="last" ${String(moduleSettings.autoHideMode || 'all').toLowerCase() === 'last' ? 'selected' : ''} data-i18n="Auto-hide only messages in the last memory">Auto-hide only messages in the last memory</option>
                </select>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-unhidden-entries-count" title="Number of recent messages to leave visible when auto-hiding (0 = hide all up to scene end)." data-i18n="[title]Number of recent messages to leave visible when auto-hiding (0 = hide all up to scene end).;Messages to leave unhidden">Messages to leave unhidden</label>
                <input type="number" id="stmb-settings-unhidden-entries-count" class="text_pole" min="0" max="50" step="1" value="${escapeHtml(String(moduleSettings.unhiddenEntriesCount ?? 2))}" title="Number of recent messages to leave visible when auto-hiding (0 = hide all up to scene end)." data-i18n="[title]Number of recent messages to leave visible when auto-hiding (0 = hide all up to scene end).">
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label" title="Include hidden messages when STMB captures a message range." data-i18n="[title]Include hidden messages when STMB captures a message range."><input type="checkbox" id="stmb-settings-unhide-before-memory" ${moduleSettings.unhideBeforeMemory ? 'checked' : ''}> <span title="Include hidden messages when STMB captures a message range." data-i18n="[title]Include hidden messages when STMB captures a message range.;Include hidden messages for memory generation">Include hidden messages for memory generation</span></label>
            </div>

            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-use-regex" ${moduleSettings.useRegex ? 'checked' : ''}> <span data-i18n="Use regex (advanced)">Use regex (advanced)</span></label>
            </div>
            <div id="stmb-settings-regex-section" class="world_entry_form_control" style="display:${moduleSettings.useRegex ? 'block' : 'none'}">
                <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                    <div id="stmb-settings-configure-regex" class="menu_button interactable" data-i18n="Configure regex…">Configure regex…</div>
                </div>
                <small id="stmb-settings-regex-summary" class="opacity50p">${t`Selected outgoing: ${escapeHtml(String((moduleSettings.selectedRegexOutgoing || []).length))} | selected incoming: ${escapeHtml(String((moduleSettings.selectedRegexIncoming || []).length))}`}</small>
            </div>

            </section>

            <h3 class="stmb-section-title" data-i18n="Current Lorebook Configuration">Current Lorebook Configuration</h3>
            <div class="info-block">
                <small class="opacity50p" data-i18n="Mode">Mode</small>
                <h5 id="stmb-settings-mode-badge">${translate(manualMode ? 'Manual' : 'Automatic (Chat-bound)')}</h5>
                <small class="opacity50p" data-i18n="Active Lorebook">Active Lorebook</small>
                <h5 id="stmb-settings-active-lorebook" class="${activeLorebook ? '' : 'opacity50p'}">${activeLorebook ? escapeHtml(activeLorebook) : translate('None selected')}</h5>
                <div id="stmb-settings-manual-buttons" class="buttons_block marginTop5 justifyCenter gap10px whitespacenowrap" style="display:${manualMode ? 'flex' : 'none'}">
                    <div id="stmb-settings-select-lorebook" class="menu_button interactable" data-i18n="Select Lorebook">Select Lorebook</div>
                    <div id="stmb-settings-clear-lorebook" class="menu_button interactable" data-i18n="Clear Selection">Clear Selection</div>
                    ${soloCharacter ? renderCharacterMemoryBookLockButton({ ...soloCharacter, selectedLorebook: rawManualLorebook }) : ''}
                </div>
                <div id="stmb-settings-automatic-info" class="marginTop5 ${manualMode ? 'displayNone' : ''}">
                    <small class="opacity50p">${activeLorebook ? t`Using chat-bound lorebook "${escapeHtml(activeLorebook)}"` : translate('No chat-bound lorebook. Memory creation will prompt for recovery when needed.')}</small>
                </div>
            </div>

            <div class="world_entry_form_control">
                <label class="checkbox_label" title="When enabled, you must specify a lorebook for memories instead of using the one bound to the chat." data-i18n="[title]When enabled, you must specify a lorebook for memories instead of using the one bound to the chat."><input type="checkbox" id="stmb-settings-manual-mode-enabled" ${manualMode ? 'checked' : ''} ${moduleSettings.autoCreateLorebook ? 'disabled' : ''}> <span title="When enabled, you must specify a lorebook for memories instead of using the one bound to the chat." data-i18n="[title]When enabled, you must specify a lorebook for memories instead of using the one bound to the chat.;Enable Manual Lorebook Mode">Enable Manual Lorebook Mode</span></label>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label" title="When enabled, automatically creates and binds a lorebook to the chat if none exists." data-i18n="[title]When enabled, automatically creates and binds a lorebook to the chat if none exists."><input type="checkbox" id="stmb-settings-auto-create-lorebook" ${moduleSettings.autoCreateLorebook ? 'checked' : ''} ${manualMode ? 'disabled' : ''}> <span title="When enabled, automatically creates and binds a lorebook to the chat if none exists." data-i18n="[title]When enabled, automatically creates and binds a lorebook to the chat if none exists.;Auto-create lorebook if none exists">Auto-create lorebook if none exists</span></label>
            </div>
            ${renderManualGroupLorebookBindingsHtml(manualMode)}
            ${renderNarratorSettingsHtml(sceneContext, manualMode)}
            <div class="world_entry_form_control marginTop10 marginBot10">
                <label for="stmb-settings-lorebook-name-template" title="Template for auto-created lorebook names. Supports {{char}}, {{user}}, {{chat}} placeholders." data-i18n="[title]STMemoryBooks_LorebookNameTemplateTooltip;Lorebook Name Template">Lorebook Name Template</label>
                <input type="text" id="stmb-settings-lorebook-name-template" class="text_pole" value="${escapeHtml(String(moduleSettings.lorebookNameTemplate || 'LTM - {{char}} - {{chat}}'))}" ${moduleSettings.autoCreateLorebook ? '' : 'disabled'} title="Template for auto-created lorebook names. Supports {{char}}, {{user}}, {{chat}} placeholders." data-i18n="[title]STMemoryBooks_LorebookNameTemplateTooltip">
            </div>
            <div class="world_entry_form_control">
                <h4 class="stmb-section-title margin5" data-i18n="Lorebook Order Defaults">Lorebook Order Defaults</h4>
                <div class="buttons_block marginTop10 justifyCenter gap10px whitespacenowrap">
                    <div id="stmb-settings-configure-lorebook-order-defaults" class="menu_button interactable" data-i18n="Configure Lorebook Order Defaults">Configure Lorebook Order Defaults</div>
                </div>
                <small id="stmb-settings-lorebook-order-defaults-summary" class="opacity50p">${hasLorebookOrderDefaults ? 'Defaults configured for newly auto-created memory books.' : 'No order defaults configured.'}</small>
            </div>

            <section class="stmb-settings-subsection" data-stmb-settings-view="automatic">
            <h3 class="stmb-section-title" data-i18n="Automatic Memories">Automatic Memories</h3>
            ${renderMemoryReminderSettings('automatic', moduleSettings)}
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" data-stmb-rollback="autoRollbackEnabled" ${moduleSettings.autoRollbackEnabled === true ? 'checked' : ''}><span data-i18n="Auto-rollback after message deletion">Auto-rollback after message deletion</span></label>
                <label class="checkbox_label"><input type="checkbox" data-stmb-rollback="autoRollbackApplyToBranches" ${moduleSettings.autoRollbackApplyToBranches === true ? 'checked' : ''} ${moduleSettings.autoRollbackEnabled === true ? '' : 'disabled'}><span data-i18n="Apply auto-rollback to branches/checkpoints">Apply auto-rollback to branches/checkpoints</span></label>
                <small data-i18n="Roll back new copies to their retained messages. Every affected Memory Book must have an independent copy.">Roll back new copies to their retained messages. Every affected Memory Book must have an independent copy.</small>
                <small data-i18n="Rollback deletes affected memories and summaries permanently. Side Prompts retain one restoration layer.">Rollback deletes affected memories and summaries permanently. Side Prompts retain one restoration layer.</small>
                <label class="checkbox_label"><input type="checkbox" data-stmb-rollback="autoRollbackUpdateLastProcessed" ${moduleSettings.autoRollbackUpdateLastProcessed !== false ? 'checked' : ''}><span data-i18n="Update last processed message">Update last processed message</span></label>
                <label class="checkbox_label"><input type="checkbox" data-stmb-rollback="autoRollbackDeleteLastMemory" ${moduleSettings.autoRollbackDeleteLastMemory !== false ? 'checked' : ''}><span data-i18n="Delete affected memories and summaries">Delete affected memories and summaries</span></label>
                <label class="checkbox_label"><input type="checkbox" data-stmb-rollback="autoRollbackRestorePreviousSidePrompts" ${moduleSettings.autoRollbackRestorePreviousSidePrompts !== false ? 'checked' : ''}><span data-i18n="Restore previous Side Prompts">Restore previous Side Prompts</span></label>
                <button type="button" class="menu_button" id="stmb-pending-operations" data-i18n="Pending Memory Books operations">Pending Memory Books operations</button>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label" title="Automatically run /nextmemory after a specified number of messages. Warning: enabling Auto-Summary may create one large memory from the existing backlog. Use /stmb-set-highest &lt;N|none&gt; to control the baseline." data-i18n="[title]STMemoryBooks_AutoSummaryTooltip"><input type="checkbox" id="stmb-settings-auto-summary-enabled" ${moduleSettings.autoSummaryEnabled ? 'checked' : ''}> <span title="Automatically run /nextmemory after a specified number of messages. Warning: enabling Auto-Summary may create one large memory from the existing backlog. Use /stmb-set-highest &lt;N|none&gt; to control the baseline." data-i18n="[title]STMemoryBooks_AutoSummaryTooltip;Auto-create memory summaries">Auto-create memory summaries</span></label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-auto-summary-trigger-mode" data-i18n="Auto-Summary Trigger">Auto-Summary Trigger</label>
                <select id="stmb-settings-auto-summary-trigger-mode" class="text_pole">
                    <option value="messages" ${moduleSettings.autoSummaryTriggerMode !== 'tokens' ? 'selected' : ''} data-i18n="Messages">Messages</option>
                    <option value="tokens" ${moduleSettings.autoSummaryTriggerMode === 'tokens' ? 'selected' : ''} data-i18n="Tokens">Tokens</option>
                </select>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-auto-summary-token-threshold" data-i18n="Auto-Summary Token Threshold">Auto-Summary Token Threshold</label>
                <input type="number" id="stmb-settings-auto-summary-token-threshold" class="text_pole" min="1" max="1000000" step="1" value="${escapeHtml(String(moduleSettings.autoSummaryTokenThreshold ?? 4000))}">
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-character-aware-memories" ${moduleSettings.characterAwareMemories !== false ? 'checked' : ''}> <span data-i18n="Character-aware group memories">Character-aware group memories</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-settings-separate-group-side-prompts" ${moduleSettings.useSeparateGroupSidePrompts !== false ? 'checked' : ''}> <span data-i18n="Use separate group Side Prompt defaults">Use separate group Side Prompt defaults</span></label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-auto-summary-interval" title="Number of messages after which to automatically create a memory summary." data-i18n="[title]Number of messages after which to automatically create a memory summary.;Auto-Summary Interval">Auto-Summary Interval</label>
                <input type="number" id="stmb-settings-auto-summary-interval" class="text_pole" min="5" max="200" step="1" value="${escapeHtml(String(moduleSettings.autoSummaryInterval ?? 50))}" title="Number of messages after which to automatically create a memory summary." data-i18n="[title]Number of messages after which to automatically create a memory summary.">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-auto-summary-buffer" title="Delay auto-summary by X messages (belated generation). Default 2, max 50." data-i18n="[title]Delay auto-summary by X messages (belated generation). Default 2, max 50.;Auto-Summary Buffer">Auto-Summary Buffer</label>
                <input type="number" id="stmb-settings-auto-summary-buffer" class="text_pole" min="0" max="50" step="1" value="${escapeHtml(String(moduleSettings.autoSummaryBuffer ?? 2))}" title="Delay auto-summary by X messages (belated generation). Default 2, max 50." data-i18n="[title]Delay auto-summary by X messages (belated generation). Default 2, max 50.">
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label" title="Shows a yes/no prompt when any selected summary tier has enough eligible source entries. Uses each tier's saved minimum." data-i18n="[title]Shows a yes/no prompt when any selected summary tier has enough eligible source entries. Uses each tier's saved minimum."><input type="checkbox" id="stmb-settings-auto-consolidation-prompt-enabled" ${moduleSettings.autoConsolidationPromptEnabled ? 'checked' : ''}> <span title="Shows a yes/no prompt when any selected summary tier has enough eligible source entries. Uses each tier's saved minimum." data-i18n="[title]Shows a yes/no prompt when any selected summary tier has enough eligible source entries. Uses each tier's saved minimum.;Prompt for consolidation when a tier is ready">Prompt for consolidation when a tier is ready</span></label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-auto-consolidation-target-tier" title="Choose which summary tiers should trigger the confirmation prompt." data-i18n="[title]Choose which summary tiers should trigger the confirmation prompt.;Auto-Consolidation Tiers">Auto-Consolidation Tiers</label>
                <select id="stmb-settings-auto-consolidation-target-tier" class="text_pole" multiple size="6" title="Choose which summary tiers should trigger the confirmation prompt." data-i18n="[title]Choose which summary tiers should trigger the confirmation prompt.">${renderSummaryTierOptions(normalizeAutoConsolidationTargetTiers(moduleSettings.autoConsolidationTargetTiers ?? moduleSettings.autoConsolidationTargetTier))}</select>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-settings-summary-order-mode" data-i18n="Default Summary Entry Order Mode">Default Summary Entry Order Mode</label>
                <select id="stmb-settings-summary-order-mode" class="text_pole">
                    <option value="auto" ${summaryOrderMode === 'auto' ? 'selected' : ''} data-i18n="Auto">Auto</option>
                    <option value="manual" ${summaryOrderMode === 'manual' ? 'selected' : ''} data-i18n="Manual">Manual</option>
                    <option value="reverse" ${summaryOrderMode === 'reverse' ? 'selected' : ''} data-i18n="Reverse">Reverse</option>
                </select>
            </div>
            <div id="stmb-settings-summary-order-value-row" class="world_entry_form_control" style="display:${summaryOrderMode === 'manual' ? 'block' : 'none'}">
                <label for="stmb-settings-summary-order-value" data-i18n="Manual Summary Entry Order">Manual Summary Entry Order</label>
                <input type="number" id="stmb-settings-summary-order-value" class="text_pole" min="0" max="9999" step="1" value="${escapeHtml(String(summaryOrderValue))}">
            </div>
            <div id="stmb-settings-summary-reverse-start-row" class="world_entry_form_control" style="display:${summaryOrderMode === 'reverse' ? 'block' : 'none'}">
                <label for="stmb-settings-summary-reverse-start" data-i18n="Reverse Summary Start Order">Reverse Summary Start Order</label>
                <input type="number" id="stmb-settings-summary-reverse-start" class="text_pole" min="100" max="9999" step="1" value="${escapeHtml(String(summaryReverseStart))}">
            </div>

            </section>

            ${buildChatDefaultsControlsHtml()}
            <h3 class="stmb-section-title" data-i18n="🧠 Memory Profiles">🧠 Memory Profiles</h3>
            <div class="world_entry_form_control">
                <label for="stmb-settings-title-format-select" title="Use [0], [00], [000] for plain auto-numbering; use [[0]], [[00]], [[000]] to keep square brackets. Available: {{title}}, {{scene}}, {{char}}, {{groupname}}, {{present}}, {{user}}, {{messages}}, {{profile}}, {{date}}, {{time}}." data-i18n="[title]STMemoryBooks_TitleFormatTooltip;Memory Title Format">Memory Title Format</label>
                <select id="stmb-settings-title-format-select" class="text_pole">
                    ${titleFormats.map(format => `<option value="${escapeHtml(format)}" ${!usesCustomTitleFormat && format === currentTitleFormat ? 'selected' : ''}>${escapeHtml(format)}</option>`).join('')}
                    <option value="custom" ${usesCustomTitleFormat ? 'selected' : ''} data-i18n="Custom Title Format...">Custom Title Format...</option>
                </select>
                <input type="text" id="stmb-settings-custom-title-format" class="text_pole marginTop5 ${usesCustomTitleFormat ? '' : 'displayNone'}" value="${escapeHtml(currentTitleFormat)}" placeholder="Enter custom format" title="Use [0], [00], [000] for plain auto-numbering; use [[0]], [[00]], [[000]] to keep square brackets. Available: {{title}}, {{scene}}, {{char}}, {{groupname}}, {{present}}, {{user}}, {{messages}}, {{profile}}, {{date}}, {{time}}." data-i18n="[placeholder]Enter custom format;[title]STMemoryBooks_TitleFormatTooltip">
            </div>

            <div class="world_entry_form_control">
                <label for="stmb-settings-profile-select" data-i18n="Profile">Profile</label>
                <select id="stmb-settings-profile-select" class="text_pole">
                    ${(settings.profiles || []).map((profile, index) => `<option value="${index}" ${index === selectedProfileIndex ? 'selected' : ''}>${escapeHtml(getProfileDisplayName(profile))}${index === settings.defaultProfile ? ` ${translate('(Default)')}` : ''}</option>`).join('')}
                </select>
            </div>
            <div id="stmb-settings-profile-summary" class="info-block marginBot10">
                <div class="marginBot5" data-i18n="Profile Settings:">Profile Settings:</div>
                <div id="stmb-settings-summary-connection-profile" class="${connectionSummary.usesConnectionProfile ? '' : 'displayNone'}"><span data-i18n="Using connection profile">Using connection profile</span> "<span id="stmb-settings-summary-connection-profile-name">${escapeHtml(connectionSummary.connectionProfileName)}</span>"</div>
                <div><span data-i18n="Provider">Provider</span>: <span id="stmb-settings-summary-api">${escapeHtml(connectionSummary.provider || translate('Unknown'))}</span></div>
                <div><span data-i18n="Model">Model</span>: <span id="stmb-settings-summary-model">${escapeHtml(String(connectionSummary.model || translate(connectionSummary.usesConnectionProfile ? 'Model required' : 'Current SillyTavern model')))}</span> <span id="stmb-settings-summary-model-override" class="${connectionSummary.modelIsOverride ? '' : 'displayNone'}" data-i18n="(override)">(override)</span></div>
                <div><span data-i18n="Temperature">Temperature</span>: <span id="stmb-settings-summary-temp">${escapeHtml(String(connectionSummary.temperature ?? translate(connectionSummary.usesConnectionProfile ? 'Connection profile preset/default' : 'Current SillyTavern temperature')))}</span> <span id="stmb-settings-summary-temp-override" class="${connectionSummary.temperatureIsOverride ? '' : 'displayNone'}" data-i18n="(override)">(override)</span></div>
                <div><span data-i18n="Title Format">Title Format</span>: <span id="stmb-settings-summary-title">${escapeHtml(String(selectedProfile?.titleFormat || settings.titleFormat || STMB_DEFAULT_TITLE_FORMAT))}</span></div>
                <details class="marginTop10">
                    <summary data-i18n="View Prompt">View Prompt</summary>
                    <div class="padding10 marginTop5 stmb-box">
                        <pre><code id="stmb-settings-summary-prompt">${escapeHtml(String(getEffectivePromptText(selectedProfile) || ''))}</code></pre>
                    </div>
                </details>
            </div>
            <div class="world_entry_form_control">
                <div class="marginBot5" data-i18n="👤 Profile Actions">👤 Profile Actions</div>
                <div class="buttons_block marginTop5 justifyCenter gap10px whitespacenowrap">
                    <div id="stmb-settings-profile-set-default" class="menu_button interactable" data-i18n="Set As Default">Set As Default</div>
                    <div id="stmb-settings-profile-new" class="menu_button interactable" data-i18n="New Profile">New Profile</div>
                    <div id="stmb-settings-profile-edit" class="menu_button interactable" data-i18n="Edit Profile">Edit Profile</div>
                    <div id="stmb-settings-profile-delete" class="menu_button interactable" data-i18n="Delete Profile">Delete Profile</div>
                </div>
            </div>
            <input type="file" id="stmb-settings-import-file" accept=".json" class="displayNone">
            <div class="world_entry_form_control">
                <div class="marginBot5" data-i18n="Import / Export Profiles">Import / Export Profiles</div>
                <div class="buttons_block marginTop5 justifyCenter gap10px whitespacenowrap">
                    <div id="stmb-settings-profile-export" class="menu_button interactable" data-i18n="Export Profiles">Export Profiles</div>
                    <div id="stmb-settings-profile-import" class="menu_button interactable" data-i18n="Import Profiles">Import Profiles</div>
                </div>
            </div>
            <h3 class="stmb-section-title" data-i18n="⚙️ Settings">⚙️ Settings</h3>
            <div class="buttons_block marginTop5 justifyCenter gap10px whitespacenowrap">
                <div id="stmb-settings-open-general-settings" class="menu_button interactable" data-i18n="General Settings">General Settings</div>
                <div id="stmb-settings-open-automatic-settings" class="menu_button interactable" data-i18n="Automatic Memories">Automatic Memories</div>
                <div id="stmb-settings-open-prompt-manager" class="menu_button interactable" data-i18n="Open Summary Prompt Manager">Open Summary Prompt Manager</div>
                <div id="stmb-settings-open-arc-prompt-manager" class="menu_button interactable" data-i18n="Open Consolidation Prompt Manager">Open Consolidation Prompt Manager</div>
                <div id="stmb-settings-open-sideprompt-manager" class="menu_button interactable" data-i18n="Open Side Prompt Manager">Open Side Prompt Manager</div>
            </div>
        </div>
    `;
}

function buildSettingsPopupSceneSectionHtml(sceneData) {
    if (!sceneData?.hasScene) {
        return `
            <div class="info-block warning marginBot10" data-i18n="No scene markers set. Use the inline scene buttons in chat messages to mark a start and end point.">
                No scene markers set. Use the inline scene buttons in chat messages to mark a start and end point.
            </div>
        `;
    }

    return `
        <div class="padding10 marginBot10">
            <div class="marginBot5" data-i18n="Current Scene:">Current Scene:</div>
            <div class="padding10 marginTop5 stmb-box">
                <pre><code><span data-i18n="Start: Message #">Start: Message #</span>${escapeHtml(String(sceneData.sceneStart))} (${escapeHtml(sceneData.startSpeaker || translate('Unknown'))})
${escapeHtml(sceneData.startExcerpt || '')}

<span data-i18n="End: Message #">End: Message #</span>${escapeHtml(String(sceneData.sceneEnd))} (${escapeHtml(sceneData.endSpeaker || translate('Unknown'))})
${escapeHtml(sceneData.endExcerpt || '')}

<span data-i18n="Messages:">Messages:</span> ${escapeHtml(String(sceneData.messageCount || 0))} | <span data-i18n="Estimated tokens:">Estimated tokens:</span> ${escapeHtml(String(sceneData.estimatedTokens ?? '?'))}</code></pre>
                ${sceneData.hiddenMessageCount * 2 > sceneData.totalMessageCount ? '<small class="opacity70p" data-i18n="More than 50% of the messages in this scene are hidden. Please make sure the scene selection is correct.">More than 50% of the messages in this scene are hidden. Please make sure the scene selection is correct.</small>' : ''}
            </div>
        </div>
    `;
}

function buildSettingsPopupMemoryStatusHtml(sceneData) {
    return Number.isInteger(sceneData?.highestProcessed)
        ? t`Memory Status: ${translate(sceneData.highestProcessedManuallySet ? 'last processed message manually set to' : 'processed up to message')} #${escapeHtml(String(sceneData.highestProcessed))}.`
        : translate('Memory Status: no memories have been processed for this chat yet.');
}

function syncSummaryOrderModuleSettings(moduleSettings, overrides = {}) {
    if (!moduleSettings || typeof moduleSettings !== 'object') {
        return normalizeLorebookEntrySettings(overrides);
    }

    const nextSummaryEntrySettings = normalizeLorebookEntrySettings({
        ...(moduleSettings.summaryEntrySettings || {}),
        orderMode: overrides.orderMode ?? moduleSettings.summaryOrderMode ?? moduleSettings.summaryEntrySettings?.orderMode,
        orderValue: overrides.orderValue ?? moduleSettings.summaryOrderValue ?? moduleSettings.summaryEntrySettings?.orderValue,
        reverseStart: overrides.reverseStart ?? moduleSettings.summaryReverseStart ?? moduleSettings.summaryEntrySettings?.reverseStart,
    }, moduleSettings.summaryEntrySettings || {});

    moduleSettings.summaryEntrySettings = { ...(moduleSettings.summaryEntrySettings || {}), ...nextSummaryEntrySettings };
    moduleSettings.summaryOrderMode = nextSummaryEntrySettings.orderMode;
    moduleSettings.summaryOrderValue = nextSummaryEntrySettings.orderValue;
    moduleSettings.summaryReverseStart = nextSummaryEntrySettings.reverseStart;
    moduleSettings.arcOrderMode = nextSummaryEntrySettings.orderMode;
    moduleSettings.arcOrderValue = nextSummaryEntrySettings.orderValue;
    moduleSettings.arcReverseStart = nextSummaryEntrySettings.reverseStart;
    return nextSummaryEntrySettings;
}

async function refreshOpenSettingsPopupSceneState() {
    const dialog = activeSettingsPopupDialog;
    if (!(dialog instanceof HTMLElement) || !dialog.isConnected) {
        if (activeSettingsPopupDialog === dialog) {
            activeSettingsPopupDialog = null;
        }
        return;
    }

    refreshChatDefaultsControls(dialog);
    const sceneData = await getSettingsPopupSceneData();
    const sceneSection = dialog.querySelector('#stmb-settings-scene-section');
    const memoryStatus = dialog.querySelector('#stmb-settings-memory-status');

    if (sceneSection) {
        sceneSection.innerHTML = DOMPurify.sanitize(buildSettingsPopupSceneSectionHtml(sceneData));
    }
    if (memoryStatus) {
        memoryStatus.innerHTML = DOMPurify.sanitize(buildSettingsPopupMemoryStatusHtml(sceneData));
    }
}

function refreshSettingsPopupCharacterLocks(dialog) {
    const sceneContext = buildStmbSceneContext();
    const manualMode = Boolean(getModuleSettings().manualModeEnabled);
    const groupSection = dialog.querySelector('#stmb-settings-manual-group-lorebooks');
    if (groupSection && sceneContext.isGroupChat) {
        groupSection.outerHTML = DOMPurify.sanitize(renderManualGroupLorebookBindingsHtml(manualMode));
        applyLocale(dialog);
        return;
    }

    const character = getCurrentSoloCharacter(sceneContext);
    if (!character) return;
    const state = getStmbState(sceneContext);
    const rawManualLorebook = String(state.manualLorebook || '').trim();
    const lock = getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, character.characterKey);
    const lockButton = dialog.querySelector('.stmb-character-memory-book-lock');
    if (lockButton) {
        lockButton.outerHTML = DOMPurify.sanitize(renderCharacterMemoryBookLockButton({ ...character, selectedLorebook: rawManualLorebook }));
    }
    for (const selector of ['#stmb-settings-select-lorebook', '#stmb-settings-clear-lorebook']) {
        const control = dialog.querySelector(selector);
        if (!control) continue;
        control.classList.toggle('interactable', !lock);
        control.setAttribute('aria-disabled', lock ? 'true' : 'false');
        control.title = lock ? translate('Unlock this character before changing their manual Memory Book.') : '';
    }
}

function updateSettingsPopupDynamicState(dialog, currentUiConnection) {
    refreshChatDefaultsControls(dialog);
    if (!dialog) {
        return;
    }

    const moduleSettings = getModuleSettings();
    const manualMode = Boolean(moduleSettings.manualModeEnabled);
    const activeLorebook = resolveLorebookName();
    const titleFormatSelect = dialog.querySelector('#stmb-settings-title-format-select');
    const customTitleInput = dialog.querySelector('#stmb-settings-custom-title-format');
    const profileSelect = dialog.querySelector('#stmb-settings-profile-select');
    const selectedProfile = getChatMemoryProfile(stmbSettings, Number(profileSelect?.value ?? stmbSettings.defaultProfile ?? 0));
    const automaticInfo = dialog.querySelector('#stmb-settings-automatic-info');
    const regexSection = dialog.querySelector('#stmb-settings-regex-section');
    const currentDefaultProfile = Number(stmbSettings.defaultProfile ?? 0);

    const modeBadge = dialog.querySelector('#stmb-settings-mode-badge');
    if (modeBadge) {
        modeBadge.textContent = manualMode ? 'Manual' : 'Automatic (Chat-bound)';
    }

    const activeLorebookEl = dialog.querySelector('#stmb-settings-active-lorebook');
    if (activeLorebookEl) {
        activeLorebookEl.textContent = activeLorebook || 'None selected';
        activeLorebookEl.classList.toggle('opacity50p', !activeLorebook);
    }

    const manualButtons = dialog.querySelector('#stmb-settings-manual-buttons');
    if (manualButtons) {
        manualButtons.style.display = manualMode ? 'flex' : 'none';
    }
    refreshSettingsPopupCharacterLocks(dialog);

    if (automaticInfo) {
        automaticInfo.classList.toggle('displayNone', manualMode);
        automaticInfo.innerHTML = `<small class="opacity50p">${manualMode
            ? ''
            : (activeLorebook
                ? t`Using chat-bound lorebook "${escapeHtml(activeLorebook)}"`
                : translate('No chat-bound lorebook. Memory creation will prompt for recovery when needed.'))}</small>`;
    }

    const manualModeCheckbox = dialog.querySelector('#stmb-settings-manual-mode-enabled');
    const autoCreateCheckbox = dialog.querySelector('#stmb-settings-auto-create-lorebook');
    const lorebookTemplateInput = dialog.querySelector('#stmb-settings-lorebook-name-template');
    const lorebookOrderDefaultsSummary = dialog.querySelector('#stmb-settings-lorebook-order-defaults-summary');
    if (manualModeCheckbox) {
        manualModeCheckbox.disabled = Boolean(moduleSettings.autoCreateLorebook);
    }
    if (autoCreateCheckbox) {
        autoCreateCheckbox.disabled = manualMode;
    }
    if (lorebookTemplateInput) {
        lorebookTemplateInput.disabled = !moduleSettings.autoCreateLorebook;
    }
    if (lorebookOrderDefaultsSummary) {
        lorebookOrderDefaultsSummary.textContent = moduleSettings.lorebookOrderDefaults
            ? 'Defaults configured for newly auto-created memory books.'
            : 'No order defaults configured.';
    }

    if (regexSection) {
        regexSection.style.display = moduleSettings.useRegex ? 'block' : 'none';
    }
    const summaryOrderMode = String(moduleSettings.summaryOrderMode || moduleSettings.summaryEntrySettings?.orderMode || 'auto').toLowerCase();
    const summaryOrderModeSelect = dialog.querySelector('#stmb-settings-summary-order-mode');
    const summaryOrderValueInput = dialog.querySelector('#stmb-settings-summary-order-value');
    const summaryReverseStartInput = dialog.querySelector('#stmb-settings-summary-reverse-start');
    const summaryOrderValueRow = dialog.querySelector('#stmb-settings-summary-order-value-row');
    const summaryReverseStartRow = dialog.querySelector('#stmb-settings-summary-reverse-start-row');
    if (summaryOrderModeSelect) {
        summaryOrderModeSelect.value = summaryOrderMode;
    }
    if (summaryOrderValueInput) {
        summaryOrderValueInput.value = String(moduleSettings.summaryOrderValue ?? moduleSettings.summaryEntrySettings?.orderValue ?? 100);
    }
    if (summaryReverseStartInput) {
        summaryReverseStartInput.value = String(moduleSettings.summaryReverseStart ?? moduleSettings.summaryEntrySettings?.reverseStart ?? 9999);
    }
    if (summaryOrderValueRow) {
        summaryOrderValueRow.style.display = summaryOrderMode === 'manual' ? 'block' : 'none';
    }
    if (summaryReverseStartRow) {
        summaryReverseStartRow.style.display = summaryOrderMode === 'reverse' ? 'block' : 'none';
    }
    const regexSummary = dialog.querySelector('#stmb-settings-regex-summary');
    if (regexSummary) {
        regexSummary.textContent = t`Selected outgoing: ${(moduleSettings.selectedRegexOutgoing || []).length} | selected incoming: ${(moduleSettings.selectedRegexIncoming || []).length}`;
    }

    const maxTokensInput = dialog.querySelector('#stmb-settings-max-tokens');
    if (maxTokensInput) {
        maxTokensInput.value = String(moduleSettings.maxTokens ?? STMB_DEFAULT_MAX_TOKENS);
    }

    if (customTitleInput && titleFormatSelect) {
        const usingCustom = titleFormatSelect.value === 'custom';
        customTitleInput.classList.toggle('displayNone', !usingCustom);
    }

    if (profileSelect) {
        Array.from(profileSelect.options).forEach(option => {
            const optionIndex = Number(option.value);
            const profile = stmbSettings.profiles?.[optionIndex];
            option.textContent = t`${getProfileDisplayName(profile)}${optionIndex === currentDefaultProfile ? ` ${translate('(Default)')}` : ''}`;
        });
    }

    const connectionSummary = getSettingsProfileConnectionSummary(selectedProfile, currentUiConnection);
    const connectionProfileRow = dialog.querySelector('#stmb-settings-summary-connection-profile');
    if (connectionProfileRow) {
        connectionProfileRow.classList.toggle('displayNone', !connectionSummary.usesConnectionProfile);
    }
    const connectionProfileNameEl = dialog.querySelector('#stmb-settings-summary-connection-profile-name');
    if (connectionProfileNameEl) {
        connectionProfileNameEl.textContent = connectionSummary.connectionProfileName;
    }
    const apiEl = dialog.querySelector('#stmb-settings-summary-api');
    if (apiEl) {
        apiEl.textContent = connectionSummary.provider || translate('Unknown');
    }
    const modelEl = dialog.querySelector('#stmb-settings-summary-model');
    if (modelEl) {
        modelEl.textContent = String(connectionSummary.model || translate(connectionSummary.usesConnectionProfile ? 'Model required' : 'Current SillyTavern model'));
    }
    const modelOverrideEl = dialog.querySelector('#stmb-settings-summary-model-override');
    if (modelOverrideEl) {
        modelOverrideEl.classList.toggle('displayNone', !connectionSummary.modelIsOverride);
    }
    const tempEl = dialog.querySelector('#stmb-settings-summary-temp');
    if (tempEl) {
        tempEl.textContent = String(connectionSummary.temperature ?? translate(connectionSummary.usesConnectionProfile ? 'Connection profile preset/default' : 'Current SillyTavern temperature'));
    }
    const tempOverrideEl = dialog.querySelector('#stmb-settings-summary-temp-override');
    if (tempOverrideEl) {
        tempOverrideEl.classList.toggle('displayNone', !connectionSummary.temperatureIsOverride);
    }
    const titleEl = dialog.querySelector('#stmb-settings-summary-title');
    if (titleEl) {
        titleEl.textContent = String(selectedProfile?.titleFormat || stmbSettings.titleFormat || STMB_DEFAULT_TITLE_FORMAT);
    }
    const promptEl = dialog.querySelector('#stmb-settings-summary-prompt');
    if (promptEl) {
        promptEl.textContent = String(getEffectivePromptText(selectedProfile) || '');
    }
}

function readSelectedValues(selectElement) {
    return Array.from(selectElement?.selectedOptions || []).map(option => String(option.value));
}

async function showRegexSelectionPopup() {
    const regexOptions = getSettingsRegexOptions();
    const moduleSettings = getModuleSettings();
    const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-regex-selection-popup">
            <h3 data-i18n="Regex selection">Regex selection</h3>
            <div class="world_entry_form_control">
                <small class="opacity70p" data-i18n="Selecting a regex here will run it REGARDLESS of whether it is enabled or disabled.">Selecting a regex here will run it REGARDLESS of whether it is enabled or disabled.</small>
            </div>
            <div class="world_entry_form_control">
                <h4 data-i18n="Run regex before sending to AI">Run regex before sending to AI</h4>
                <select id="stmb-regex-popup-outgoing" class="text_pole" multiple size="${Math.max(4, Math.min(10, regexOptions.length || 4))}" style="width:100%">
                    ${renderSettingsMultiOptions(regexOptions, moduleSettings.selectedRegexOutgoing)}
                </select>
            </div>
            <div class="world_entry_form_control">
                <h4 data-i18n="Run regex before adding to lorebook (before previews)">Run regex before adding to lorebook (before previews)</h4>
                <select id="stmb-regex-popup-incoming" class="text_pole" multiple size="${Math.max(4, Math.min(10, regexOptions.length || 4))}" style="width:100%">
                    ${renderSettingsMultiOptions(regexOptions, moduleSettings.selectedRegexIncoming)}
                </select>
            </div>
        </div>
    `), POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: translate('Save'),
        cancelButton: translate('Close'),
    });

    setTimeout(() => {
        try {
            if (window.jQuery && typeof window.jQuery.fn.select2 === 'function') {
                const $parent = window.jQuery(popup.dlg);
                window.jQuery('#stmb-regex-popup-outgoing').select2({
                    width: '100%',
                    placeholder: 'Select outgoing regex…',
                    closeOnSelect: false,
                    dropdownParent: $parent,
                });
                window.jQuery('#stmb-regex-popup-incoming').select2({
                    width: '100%',
                    placeholder: 'Select incoming regex…',
                    closeOnSelect: false,
                    dropdownParent: $parent,
                });
            }
        } catch (error) {
            console.warn('STMB regex selection Select2 initialization failed', error);
        }
    }, 0);

    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return false;
    }

    try {
        moduleSettings.selectedRegexOutgoing = readSelectedValues(popup.dlg?.querySelector('#stmb-regex-popup-outgoing'));
        moduleSettings.selectedRegexIncoming = readSelectedValues(popup.dlg?.querySelector('#stmb-regex-popup-incoming'));
        stmbSettings = normalizeStmbSettings(stmbSettings);
        saveSettingsDebounced();
        toastr.success(translate('Regex selections saved'), 'STMB');
        return true;
    } catch (error) {
        console.warn('STMB regex selection save failed', error);
        toastr.error(translate('Failed to save regex selections'), 'STMB');
        return false;
    }
}


const STMB_PROFILE_SECRET_KEYS = Object.freeze({
    ai21: SECRET_KEYS.AI21,
    aimlapi: SECRET_KEYS.AIMLAPI,
    azure_openai: SECRET_KEYS.AZURE_OPENAI,
    claude: SECRET_KEYS.CLAUDE,
    cohere: SECRET_KEYS.COHERE,
    cometapi: SECRET_KEYS.COMETAPI,
    deepseek: SECRET_KEYS.DEEPSEEK,
    electronhub: SECRET_KEYS.ELECTRONHUB,
    fireworks: SECRET_KEYS.FIREWORKS,
    groq: SECRET_KEYS.GROQ,
    makersuite: SECRET_KEYS.MAKERSUITE,
    mistralai: SECRET_KEYS.MISTRALAI,
    moonshot: SECRET_KEYS.MOONSHOT,
    nanogpt: SECRET_KEYS.NANOGPT,
    navy: SECRET_KEYS.NAVY,
    openai: SECRET_KEYS.OPENAI,
    openrouter: SECRET_KEYS.OPENROUTER,
    perplexity: SECRET_KEYS.PERPLEXITY,
    siliconflow: SECRET_KEYS.SILICONFLOW,
    vertexai: SECRET_KEYS.VERTEXAI,
    xai: SECRET_KEYS.XAI,
    zai: SECRET_KEYS.ZAI,
    zanity: SECRET_KEYS.ZANITY,
});
const STMB_PROFILE_KEYLESS_SOURCES = new Set(['custom', 'pollinations']);



function getProfilePresetKeys(settings = stmbSettings) {
    return listCachedSummaryPromptPresets(settings).map(preset => preset.key);
}

function getSummaryPromptDisplayName(key) {
    return getCachedSummaryPromptDisplayName(key, stmbSettings);
}

function listSummaryPromptPresets() {
    return listCachedSummaryPromptPresets(stmbSettings);
}

function getSummaryPromptText(key) {
    return getCachedSummaryPromptText(key, stmbSettings);
}

function emitSummaryPresetsUpdated() {
    try {
        window.dispatchEvent(new CustomEvent('stmb-presets-updated'));
    } catch {
        // noop
    }
}

async function upsertSummaryPromptPreset(key, prompt, displayName = null) {
    const nextKey = await upsertSummaryPromptPresetFile(key, prompt, displayName);
    emitSummaryPresetsUpdated();
    return nextKey;
}

async function duplicateSummaryPromptPreset(key) {
    const nextKey = await duplicateSummaryPromptPresetFile(key);
    emitSummaryPresetsUpdated();
    return nextKey;
}

async function removeSummaryPromptPreset(key) {
    await removeSummaryPromptPresetFile(key);
    emitSummaryPresetsUpdated();
}

async function recreateBuiltInSummaryPromptOverrides() {
    const result = await recreateBuiltInSummaryPromptOverridesFile();
    emitSummaryPresetsUpdated();
    return result;
}

async function exportSummaryPromptPresetsJson() {
    return await exportSummaryPromptPresetsJsonFile();
}

async function importSummaryPromptPresetsJson(text) {
    await importSummaryPromptPresetsJsonFile(text);
    emitSummaryPresetsUpdated();
}

function listArcPromptPresets() {
    return listCachedArcPromptPresets(stmbSettings);
}

function getArcPromptDisplayName(key) {
    return getCachedArcPromptDisplayName(key, stmbSettings);
}

function getArcPromptText(key) {
    return getCachedArcPromptText(key, stmbSettings);
}

/** Resolve the current chat at the point a new operation is prepared. */
function getChatMemoryProfile(settings, profileIndex = null, consolidation = false) {
    return getActiveStmbProfile(settings, profileIndex, getPersistedStmbState(), { consolidation });
}

/** General defaults never replace specialized group or regeneration prompts. */
function getChatConsolidationPromptKey() {
    return resolveStmbConsolidationPromptKey(getPersistedStmbState(), getDefaultArcPromptKey(), listArcPromptPresets());
}

/** Describe the three new selectors using the existing profile and preset registries. */
function getChatDefaultControls() {
    const profiles = stmbSettings.profiles.map(profile => ({ key: profile.profileKey, name: getProfileDisplayName(profile) }));
    return [
        { key: 'memoryProfileKey', label: translate('Memory Books profile for this chat'), globalKey: stmbSettings.profiles[stmbSettings.defaultProfile]?.profileKey, choices: profiles, effective: getChatMemoryProfile(stmbSettings).profileKey },
        { key: 'consolidationPromptKey', label: translate('Consolidation prompt for this chat'), globalKey: getDefaultArcPromptKey(), choices: listArcPromptPresets().filter(preset => !preset.regenerationOnly && !preset.groupChatOnly).map(preset => ({ key: preset.key, name: preset.displayName })), effective: getChatConsolidationPromptKey() },
        { key: 'consolidationProfileKey', label: translate('Consolidation profile for this chat'), globalKey: getModuleSettings().consolidationProfileKey || '', choices: [{ key: '', name: translate('Use Memory Books profile') }, ...profiles], effective: getChatMemoryProfile(stmbSettings, null, true).profileKey },
    ];
}

/** Render inheritance separately from an explicit chat choice. */
function buildChatDefaultsControlsHtml() {
    const state = getPersistedStmbState();
    const available = Boolean(buildStmbSceneContext().chatRef);
    return `<div id="stmb-chat-defaults">${getChatDefaultControls().map(control => {
        const inherited = !Object.hasOwn(state, control.key);
        const selected = inherited ? control.globalKey : state[control.key];
        const missing = !control.choices.some(choice => choice.key === selected);
        const effective = control.choices.find(choice => choice.key === control.effective)?.name || '';
        const globalName = control.choices.find(choice => choice.key === control.globalKey)?.name || translate('Missing selection; using fallback');
        const option = (key, name, isSelected) => `<option value="${escapeHtml(key)}" ${isSelected ? 'selected' : ''}>${escapeHtml(name)}</option>`;
        return `<div class="world_entry_form_control">
            <label for="stmb-chat-${control.key}">${escapeHtml(control.label)}</label>
            <select id="stmb-chat-${control.key}" data-stmb-chat-setting="${control.key}" class="text_pole" ${available ? '' : 'disabled'}>
                ${option('inherit', `${translate('Use global default')}: ${globalName}`, inherited)}
                ${!inherited && missing ? option(`value:${selected}`, translate('Missing selection; using fallback'), true) : ''}
                ${control.choices.map(choice => option(`value:${choice.key}`, choice.name, !inherited && choice.key === selected)).join('')}
            </select>
            <button type="button" class="menu_button" data-stmb-promote="${control.key}" ${!available || inherited || missing ? 'disabled' : ''}>${escapeHtml(translate('Make global default'))}</button>
            <small role="status">${escapeHtml(translate('Effective selection'))}: ${escapeHtml(effective)}${missing ? ` — ${escapeHtml(translate('Missing selection; using fallback'))}` : ''}</small>
        </div>`;
    }).join('')}</div>`;
}

function refreshChatDefaultsControls(dialog) {
    const controls = dialog?.querySelector('#stmb-chat-defaults');
    if (controls) controls.outerHTML = DOMPurify.sanitize(buildChatDefaultsControlsHtml());
}

/** Persist only metadata, rolling back this field if its save is rejected. */
async function persistChatDefault(key, value, origin = buildStmbSceneContext()) {
    if (!origin.chatRef || !isSceneContextCurrent(origin)) throw new Error('Chat changed');
    const state = getPersistedStmbState();
    const hadValue = Object.hasOwn(state, key);
    const previous = state[key];
    if (value === undefined) delete state[key];
    else state[key] = value;
    try {
        if (await saveMetadata() !== CHAT_SAVE_RESULT.SAVED) throw new Error('Metadata save failed');
    } catch (error) {
        if (state[key] === value) {
            if (hadValue) state[key] = previous;
            else delete state[key];
        }
        throw error;
    }
}

/** Promote in two acknowledged steps; a failed second step keeps the chat pinned. */
async function promoteChatDefault(key, value, origin) {
    const moduleSettings = getModuleSettings();
    const globalField = key === 'sidePromptAfterMemorySetKey'
        ? (origin.isGroupChat && moduleSettings.useSeparateGroupSidePrompts !== false ? 'defaultGroupSidePromptSetKey' : 'defaultSoloSidePromptSetKey')
        : key === 'consolidationPromptKey' ? 'defaultArcPromptKey' : 'consolidationProfileKey';
    const target = key === 'memoryProfileKey' ? stmbSettings : moduleSettings;
    const field = key === 'memoryProfileKey' ? 'defaultProfile' : globalField;
    const nextValue = key === 'memoryProfileKey' ? stmbSettings.profiles.findIndex(profile => profile.profileKey === value) : value;
    const previous = target[field];
    target[field] = nextValue;
    if (await saveSettings() !== true) {
        if (target[field] === nextValue) target[field] = previous;
        throw new Error('Settings save failed');
    }
    try {
        if (!isSceneContextCurrent(origin) || getPersistedStmbState()[key] !== value) throw new Error('Chat selection changed');
        await persistChatDefault(key, undefined, origin);
    } catch {
        toastr.warning(translate('Global default saved; the chat override could not be cleared.'), 'STMB');
    }
}

/** Handle settings controls without letting a delayed operation target another chat. */
async function changeChatDefaultControl(control, promote) {
    const key = promote ? control.dataset.stmbPromote : control.dataset.stmbChatSetting;
    const origin = buildStmbSceneContext();
    const state = getPersistedStmbState();
    const value = promote ? state[key] : control.value === 'inherit' ? undefined : control.value.slice(6);
    control.disabled = true;
    try {
        if (!origin.chatRef) throw new Error('No chat');
        const choices = key === 'sidePromptAfterMemorySetKey'
            ? [{ key: '' }, ...await listSets()]
            : getChatDefaultControls().find(item => item.key === key)?.choices || [];
        if (!isSceneContextCurrent(origin)) throw new Error('Chat changed');
        if (value !== undefined && !choices.some(choice => choice.key === value)) throw new Error('Missing selection');
        if (promote) {
            if (value === undefined) return;
            await promoteChatDefault(key, value, origin);
        } else {
            await persistChatDefault(key, value, origin);
        }
    } catch {
        toastr.error(translate('Chat setting could not be saved.'), 'STMB');
    } finally {
        control.disabled = false;
        refreshChatDefaultsControls(activeSettingsPopupDialog);
    }
}

function getDefaultArcPromptKey() {
    const configuredKey = String(getModuleSettings().defaultArcPromptKey || '').trim();
    return selectConsolidationDefaultPresetKey(configuredKey, listArcPromptPresets()) || DEFAULT_ARC_PROMPT_KEY;
}

function setDefaultArcPromptKey(key) {
    const normalizedKey = String(key || '').trim();
    if (!normalizedKey || isRegenerationOnlyPreset(normalizedKey) || isGroupChatOnlyPreset(normalizedKey) || !listArcPromptPresets().some(preset => preset.key === normalizedKey)) {
        throw new Error('Select a consolidation preset first');
    }
    stmbSettings.moduleSettings.defaultArcPromptKey = normalizedKey;
    stmbSettings = normalizeStmbSettings(stmbSettings);
    saveSettingsDebounced();
    return normalizedKey;
}

function buildArcPromptDefaultOptionsHtml(selectedKey = null) {
    const resolvedKey = String(selectedKey || getDefaultArcPromptKey());
    return listArcPromptPresets()
        .filter(preset => !preset.regenerationOnly && !preset.groupChatOnly)
        .map(preset => `<option value="${escapeHtml(preset.key)}" ${preset.key === resolvedKey ? 'selected' : ''}>${escapeHtml(preset.displayName)}</option>`)
        .join('');
}

function refreshArcPromptDefaultSelect(dialog) {
    const select = dialog?.querySelector('#stmb-apm-default-preset');
    if (!select) {
        return;
    }
    select.innerHTML = buildArcPromptDefaultOptionsHtml();
}

async function upsertArcPromptPreset(key, prompt, displayName = null) {
    return await upsertArcPromptPresetFile(key, prompt, displayName);
}

async function duplicateArcPromptPreset(key) {
    return await duplicateArcPromptPresetFile(key);
}

async function removeArcPromptPreset(key) {
    await removeArcPromptPresetFile(key);
}

async function exportArcPromptPresetsJson() {
    return await exportArcPromptPresetsJsonFile();
}

async function importArcPromptPresetsJson(text) {
    await importArcPromptPresetsJsonFile(text);
}

function buildSummaryPromptManagerRowsHtml(presets, selectedPresetKey = null) {
    if (!Array.isArray(presets) || presets.length === 0) {
        return `
            <table style="width: 100%; border-collapse: collapse;">
                <thead>
                    <tr>
                        <th data-i18n="STMemoryBooks_PromptManager_DisplayName">Display Name</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>
                            <div class="opacity50p" data-i18n="STMemoryBooks_PromptManager_NoPresets">No presets available</div>
                        </td>
                    </tr>
                </tbody>
            </table>
        `;
    }

    return `
        <table style="width: 100%; border-collapse: collapse;">
            <thead>
                <tr>
                    <th data-i18n="STMemoryBooks_PromptManager_DisplayName">Display Name</th>
                </tr>
            </thead>
            <tbody>
                ${presets.map(preset => `
                    <tr data-preset-key="${escapeHtml(preset.key)}" style="cursor: pointer; border-bottom: 1px solid var(--SmartThemeBorderColor); ${preset.key === selectedPresetKey ? 'background-color: var(--cobalt30a);' : ''}">
                        <td style="padding: 8px;">
                            <span class="stmb-preset-name">${escapeHtml(preset.displayName)}</span>
                            <span class="stmb-inline-actions textAlignRight whitespacenowrap" style="float: right; display: inline-flex; align-items:center; gap: 10px; flex-wrap: nowrap;">
                            <button class="menu_button stmb-action stmb-action-edit whitespacenowrap" data-action="edit" title="Edit" aria-label="Edit" data-i18n="[title]STMemoryBooks_Edit;[aria-label]STMemoryBooks_Edit" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            ${preset.regenerationOnly ? '' : `<button class="menu_button stmb-action stmb-action-duplicate whitespacenowrap" data-action="duplicate" title="Duplicate" aria-label="Duplicate" data-i18n="[title]STMemoryBooks_Duplicate;[aria-label]STMemoryBooks_Duplicate" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;">
                                <i class="fa-solid fa-copy"></i>
                            </button>`}
                            ${preset.groupChatOnly ? '' : `<button class="menu_button stmb-action stmb-action-delete whitespacenowrap" data-action="delete" title="Delete" aria-label="Delete" data-i18n="[title]STMemoryBooks_Delete;[aria-label]STMemoryBooks_Delete" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;">
                                <i class="fa-solid fa-trash"></i>
                            </button>`}
                            </span>
                            ${preset.regenerationOnly ? '<small class="opacity70p" style="display:block;margin-top:4px;" data-i18n="Used only by the lorebook editor Regenerate action.">Used only by the lorebook editor Regenerate action.</small>' : ''}
                            ${preset.groupChatOnly ? '<small class="opacity70p" style="display:block;margin-top:4px;" data-i18n="Used automatically for the canonical group lorebook when character lorebooks are also consolidated.">Used automatically for the canonical group lorebook when character lorebooks are also consolidated.</small>' : ''}
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function getPersistedSummaryPromptManagerTarget(targetProfileIndex = null) {
    const normalizedIndex = Number(targetProfileIndex);
    if (!Number.isInteger(normalizedIndex) || normalizedIndex < 0) {
        return null;
    }
    const profile = stmbSettings.profiles?.[normalizedIndex];
    if (!profile) {
        return null;
    }
    return {
        profile,
        profileIndex: normalizedIndex,
    };
}

function refreshSummaryPromptManagerList(dialog, selectedPresetKey = null, targetProfileIndex = null) {
    if (!dialog) {
        return;
    }
    const searchTerm = String(dialog.querySelector('#stmb-prompt-search')?.value || '').trim().toLowerCase();
    const presets = listSummaryPromptPresets().filter(preset => !searchTerm || preset.displayName.toLowerCase().includes(searchTerm));
    const list = dialog.querySelector('#stmb-preset-list');
    if (list) {
        list.innerHTML = buildSummaryPromptManagerRowsHtml(presets, selectedPresetKey);
        try {
            applyLocale(list);
        } catch {
            // noop
        }
        mountPromptTableSort(list.querySelector('table'), getPromptTableSort(dialog, 'summary'), ['name'], {
            name: row => row.querySelector('.stmb-preset-name')?.textContent.trim(),
        });
    }
    const applyButton = dialog.querySelector('#stmb-pm-apply');
    if (applyButton) {
        const resolvedTarget = getPersistedSummaryPromptManagerTarget(targetProfileIndex);
        applyButton.disabled = !selectedPresetKey || !resolvedTarget;
        if (resolvedTarget) {
            applyButton.removeAttribute('title');
        } else {
            applyButton.title = translate('Save the profile first to apply a preset');
        }
    }
}

async function openSummaryPromptEditPopup({ presetKey = null, duplicate = false } = {}) {
    const sourceKey = presetKey ? String(presetKey) : null;
    const sourcePrompt = sourceKey ? getSummaryPromptText(sourceKey) : '';
    const sourceDisplayName = sourceKey ? getSummaryPromptDisplayName(sourceKey) : '';
    const defaultDisplayName = duplicate
        ? `${sourceDisplayName} (Copy)`
        : (sourceDisplayName || 'My Custom Preset');
    const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-summary-prompt-editor">
            <h3 data-i18n="${sourceKey ? (duplicate ? 'STMemoryBooks_DuplicatePresetTitle' : 'STMemoryBooks_EditPresetTitle') : 'STMemoryBooks_CreateNewPresetTitle'}">${escapeHtml(sourceKey ? (duplicate ? translate('Duplicate Preset', 'STMemoryBooks_DuplicatePresetTitle') : translate('Edit Preset', 'STMemoryBooks_EditPresetTitle')) : translate('Create New Preset', 'STMemoryBooks_CreateNewPresetTitle'))}</h3>
            <div class="world_entry_form_control">
                <label for="stmb-pm-edit-display-name">
                    <h4 data-i18n="STMemoryBooks_DisplayNameTitle">Display Name:</h4>
                    <input id="stmb-pm-edit-display-name" class="text_pole" value="${escapeHtml(defaultDisplayName)}" data-i18n="[placeholder]STMemoryBooks_MyCustomPreset" placeholder="${escapeHtml(translate('My Custom Preset', 'STMemoryBooks_MyCustomPreset'))}">
                </label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-pm-edit-prompt">
                    <h4 data-i18n="STMemoryBooks_PromptTitle">Prompt:</h4>
                    <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-pm-edit-prompt" title="Expand the editor" data-i18n="[title]STMemoryBooks_ExpandEditor"></i>
                    <textarea id="stmb-pm-edit-prompt" class="text_pole textarea_compact" rows="10" data-i18n="[placeholder]STMemoryBooks_EnterPromptPlaceholder" placeholder="${escapeHtml(translate('Enter your prompt here...', 'STMemoryBooks_EnterPromptPlaceholder'))}">${escapeHtml(sourcePrompt)}</textarea>
                </label>
            </div>
        </div>
    `), POPUP_TYPE.TEXT, '', withGoBackButton({
        okButton: sourceKey && !duplicate ? translate('Save', 'STMemoryBooks_Save') : translate('Create', 'STMemoryBooks_Create'),
        cancelButton: translate('Cancel', 'STMemoryBooks_Cancel'),
    }));
    try {
        applyLocale(popup.dlg);
    } catch {
        // noop
    }

    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return null;
    }

    const displayName = String(popup.dlg?.querySelector('#stmb-pm-edit-display-name')?.value || '').trim();
    const prompt = String(popup.dlg?.querySelector('#stmb-pm-edit-prompt')?.value || '').trim();
    if (!prompt) {
        throw new Error(translate('Prompt cannot be empty', 'STMemoryBooks_PromptCannotBeEmpty'));
    }

    const nextKey = duplicate ? null : sourceKey;
    return await upsertSummaryPromptPreset(nextKey, prompt, displayName || null);
}

async function openArcPromptEditPopup({ presetKey = null, duplicate = false } = {}) {
    const sourceKey = presetKey ? String(presetKey) : null;
    const sourcePrompt = sourceKey ? getArcPromptText(sourceKey) : '';
    const sourceDisplayName = sourceKey ? getArcPromptDisplayName(sourceKey) : '';
    const defaultDisplayName = duplicate
        ? `${sourceDisplayName} (Copy)`
        : (sourceDisplayName || 'My Consolidation Preset');
    const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-arc-prompt-editor">
            <h3>${sourceKey ? (duplicate ? 'Duplicate Consolidation Preset' : 'Edit Consolidation Preset') : 'Create New Consolidation Preset'}</h3>
            <div class="world_entry_form_control">
                <label for="stmb-apm-edit-display-name" data-i18n="Display Name">Display Name</label>
                <input id="stmb-apm-edit-display-name" class="text_pole" value="${escapeHtml(defaultDisplayName)}">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-apm-edit-prompt" data-i18n="Prompt">Prompt</label>
                <textarea id="stmb-apm-edit-prompt" class="text_pole textarea_compact" rows="12">${escapeHtml(sourcePrompt)}</textarea>
            </div>
        </div>
    `), POPUP_TYPE.TEXT, '', withGoBackButton({
        okButton: sourceKey && !duplicate ? translate('Save') : translate('Create'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
    }));

    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return null;
    }

    const displayName = String(popup.dlg?.querySelector('#stmb-apm-edit-display-name')?.value || '').trim();
    const prompt = String(popup.dlg?.querySelector('#stmb-apm-edit-prompt')?.value || '').trim();
    if (!prompt) {
        throw new Error('Prompt cannot be empty');
    }

    const nextKey = duplicate ? null : sourceKey;
    return await upsertArcPromptPreset(nextKey, prompt, displayName || null);
}

async function applySummaryPromptPresetToSelectedProfile(presetKey, targetProfileIndex = null) {
    if (!presetKey) {
        throw new Error(translate('Select a preset first', 'STMemoryBooks_SelectPresetFirst'));
    }
    const target = getPersistedSummaryPromptManagerTarget(targetProfileIndex);
    if (!target) {
        throw new Error('Save the profile before applying a preset');
    }
    const { profile } = target;
    if (!profile) {
        throw new Error(translate('Selected profile not found', 'STMemoryBooks_SelectedProfileNotFound'));
    }
    profile.preset = String(presetKey);
    stmbSettings = normalizeStmbSettings(stmbSettings);
    saveSettingsDebounced();
    return true;
}

/** Opens the draft order editor and persists confirmed overrides in the current STMB settings. */
function bindStmbPromptOrderButton(popup, type) {
    popup.dlg.querySelector('[data-stmb-prompt-order]').addEventListener('click', async () => {
        const order = await showStmbPromptOrderPopup(type, getModuleSettings().promptBlockOrders?.[type]);
        if (!order) return;

        const settings = getModuleSettings();
        const saved = settings.promptBlockOrders;
        const overrides = saved && typeof saved === 'object' && !Array.isArray(saved) ? { ...saved } : {};
        const defaults = resolvePromptBlockOrder(type);
        if (defaults.every((block, index) => block === order[index])) {
            delete overrides[type];
        } else {
            overrides[type] = order;
        }
        if (Object.keys(overrides).length) settings.promptBlockOrders = overrides;
        else delete settings.promptBlockOrders;
        saveSettingsDebounced();
    });
}

async function showSummaryPromptManagerPopup({ onChange = null, targetProfileIndex = null, sortState = null } = {}) {
    try {
        await firstRunInitSummaryPromptPresets(stmbSettings);
        let selectedPresetKey = null;
        const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-summary-prompt-manager">
            <h3 data-i18n="STMemoryBooks_PromptManager_Title">${escapeHtml(translate('🧩 Summary Prompt Manager', 'STMemoryBooks_PromptManager_Title'))}</h3>
            <div class="world_entry_form_control">
                <p data-i18n="STMemoryBooks_PromptManager_Desc">${escapeHtml(translate('Manage your summary generation prompts. All presets are editable.', 'STMemoryBooks_PromptManager_Desc'))}</p>
            </div>
            <div class="world_entry_form_control">
                <input type="text" id="stmb-prompt-search" class="text_pole" placeholder="${escapeHtml(translate('Search presets...', 'STMemoryBooks_PromptManager_Search'))}" aria-label="${escapeHtml(translate('Search presets...', 'STMemoryBooks_PromptManager_Search'))}" data-i18n="[placeholder]STMemoryBooks_PromptManager_Search;[aria-label]STMemoryBooks_PromptManager_Search">
            </div>
            <div id="stmb-preset-list" class="padding10 marginBot10" style="max-height: 400px; overflow-y: auto;"></div>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                <button type="button" class="menu_button whitespacenowrap" data-stmb-prompt-order data-i18n="Advanced">${escapeHtml(translate('Advanced'))}</button>
                <button id="stmb-pm-new" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_New">${escapeHtml(translate('➕ New Preset', 'STMemoryBooks_PromptManager_New'))}</button>
                <button id="stmb-pm-export" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_Export">${escapeHtml(translate('📤 Export JSON', 'STMemoryBooks_PromptManager_Export'))}</button>
                <button id="stmb-pm-import" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_Import">${escapeHtml(translate('📥 Import JSON', 'STMemoryBooks_PromptManager_Import'))}</button>
                <button id="stmb-pm-recreate-builtins" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_RecreateBuiltins">${escapeHtml(translate('♻️ Recreate Built-in Prompts', 'STMemoryBooks_PromptManager_RecreateBuiltins'))}</button>
                <button id="stmb-pm-apply" class="menu_button whitespacenowrap" disabled data-i18n="STMemoryBooks_PromptManager_ApplyToProfile">${escapeHtml(translate('✅ Apply to Selected Profile', 'STMemoryBooks_PromptManager_ApplyToProfile'))}</button>
            </div>
            <small>${escapeHtml(translate('💡 When creating a new prompt, copy one of the other built-in prompts and then amend it. Don\'t change the "respond with JSON" instructions, 📕Memory Books uses that to process the returned result from the AI.', 'STMemoryBooks_PromptManager_Hint'))}</small>
            <input type="file" id="stmb-pm-import-file" accept=".json" style="display:none">
        </div>
        `), POPUP_TYPE.TEXT, '', withGoBackButton({
            wide: true,
            large: true,
            allowVerticalScrolling: true,
            okButton: false,
            cancelButton: translate('Close', 'STMemoryBooks_Close'),
        }));
        bindStmbPromptOrderButton(popup, 'summary');
        if (sortState) getPromptTableSort(popup.dlg, 'summary', sortState);
        try {
            applyLocale(popup.dlg);
        } catch {
            // noop
        }

        const notifyChange = async change => {
            if (typeof onChange === 'function') {
                await onChange(change);
            }
        };
        const reopenManager = async () => {
            const currentSort = getPromptTableSort(popup.dlg, 'summary');
            popup.completeAffirmative();
            await showSummaryPromptManagerPopup({ onChange, targetProfileIndex, sortState: currentSort });
        };

        popup.dlg?.addEventListener('click', async event => {
            const actionButton = event.target.closest('.stmb-action');
            if (actionButton) {
                const row = actionButton.closest('tr[data-preset-key]');
                selectedPresetKey = String(row?.dataset?.presetKey || '');
                try {
                    if (actionButton.classList.contains('stmb-action-edit')) {
                        const savedKey = await openSummaryPromptEditPopup({ presetKey: selectedPresetKey });
                        if (savedKey) {
                            toastr.success(translate('Preset updated successfully', 'STMemoryBooks_PresetUpdatedSuccessfully'), translate('Memory Books'));
                            await notifyChange();
                            await reopenManager();
                        }
                    } else if (actionButton.classList.contains('stmb-action-duplicate')) {
                        await duplicateSummaryPromptPreset(selectedPresetKey);
                        toastr.success(translate('Preset duplicated successfully', 'STMemoryBooks_PresetDuplicatedSuccessfully'), translate('Memory Books'));
                        await notifyChange();
                        await reopenManager();
                    } else if (actionButton.classList.contains('stmb-action-delete')) {
                        const displayName = getSummaryPromptDisplayName(selectedPresetKey);
                        const confirmPopup = new Popup(
                            t`<h3 data-i18n="STMemoryBooks_DeletePresetTitle">${escapeHtml(translate('Delete Preset', 'STMemoryBooks_DeletePresetTitle'))}</h3><p>${escapeHtml(translate('Are you sure you want to delete "{{name}}"?', 'STMemoryBooks_DeletePresetConfirm').replace('{{name}}', displayName))}</p>`,
                            POPUP_TYPE.CONFIRM,
                            '',
                            {
                                okButton: translate('Delete', 'STMemoryBooks_Delete'),
                                cancelButton: translate('Cancel', 'STMemoryBooks_Cancel'),
                            },
                        );
                        try {
                            applyLocale(confirmPopup.dlg);
                        } catch {
                            // noop
                        }
                        const confirm = await confirmPopup.show();
                        if (confirm !== POPUP_RESULT.AFFIRMATIVE) {
                            return;
                        }
                        await removeSummaryPromptPreset(selectedPresetKey);
                        toastr.success(translate('Preset deleted successfully', 'STMemoryBooks_PresetDeletedSuccessfully'), translate('Memory Books'));
                        await notifyChange();
                        await reopenManager();
                    }
                } catch (error) {
                    toastr.error(error?.message || translate('Prompt manager action failed', 'STMemoryBooks_PromptManagerActionFailed'), translate('Memory Books'));
                }
                return;
            }

            const row = event.target.closest('tr[data-preset-key]');
            if (row) {
                selectedPresetKey = String(row.dataset.presetKey || '');
                refreshSummaryPromptManagerList(popup.dlg, selectedPresetKey, targetProfileIndex);
                return;
            }

            if (event.target.closest('#stmb-pm-new')) {
                try {
                    selectedPresetKey = await openSummaryPromptEditPopup({});
                    if (selectedPresetKey) {
                        toastr.success(translate('Preset created successfully', 'STMemoryBooks_PresetCreatedSuccessfully'), translate('Memory Books'));
                        await notifyChange();
                        await reopenManager();
                    }
                } catch (error) {
                    toastr.error(error?.message || translate('Failed to create preset', 'STMemoryBooks_FailedToCreatePreset'), translate('Memory Books'));
                }
                return;
            }

            if (event.target.closest('#stmb-pm-export')) {
                try {
                    const blob = new Blob([await exportSummaryPromptPresetsJson()], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'stmb-summary-prompts.json';
                    link.click();
                    URL.revokeObjectURL(url);
                    toastr.success(translate('Prompts exported successfully', 'STMemoryBooks_PromptsExportedSuccessfully'), translate('Memory Books'));
                } catch (error) {
                    toastr.error(error?.message || translate('Failed to export prompts', 'STMemoryBooks_FailedToExportPrompts'), translate('Memory Books'));
                }
                return;
            }

            if (event.target.closest('#stmb-pm-import')) {
                popup.dlg?.querySelector('#stmb-pm-import-file')?.click();
                return;
            }

            if (event.target.closest('#stmb-pm-recreate-builtins')) {
                try {
                    const confirmPopup = new Popup(t`
                    <h3>${escapeHtml(translate('Recreate Built-in Prompts', 'STMemoryBooks_RecreateBuiltinsTitle'))}</h3>
                    <div class="info-block warning">
                        ${escapeHtml(translate('This will remove overrides for all built-in presets (summary, summarize, synopsis, sumup, minimal, northgate, aelemar, comprehensive). Any customizations to these built-ins will be lost. After this, built-ins will follow the current app locale.', 'STMemoryBooks_RecreateBuiltinsWarning'))}
                    </div>
                    <p class="opacity70p">${escapeHtml(translate('This does not affect your other custom presets.', 'STMemoryBooks_RecreateBuiltinsDoesNotAffectCustom'))}</p>
                `, POPUP_TYPE.CONFIRM, '', {
                        okButton: translate('Overwrite', 'STMemoryBooks_RecreateBuiltinsOverwrite'),
                        cancelButton: translate('Cancel', 'STMemoryBooks_Cancel'),
                    });
                    try {
                        applyLocale(confirmPopup.dlg);
                    } catch {
                        // noop
                    }
                    const confirm = await confirmPopup.show();
                    if (confirm !== POPUP_RESULT.AFFIRMATIVE) {
                        return;
                    }
                    const result = await recreateBuiltInSummaryPromptOverrides();
                    toastr.success(t`Recreated ${result.replaced || 0} built-in prompt overrides`, translate('Memory Books'));
                    await notifyChange();
                    await reopenManager();
                } catch (error) {
                    toastr.error(error?.message || translate('Failed to recreate built-in prompts', 'STMemoryBooks_FailedToRecreateBuiltins'), translate('Memory Books'));
                }
                return;
            }

            if (event.target.closest('#stmb-pm-apply')) {
                try {
                    const applied = await applySummaryPromptPresetToSelectedProfile(selectedPresetKey, targetProfileIndex);
                    if (applied) {
                        toastr.success(translate('Preset applied to profile', 'STMemoryBooks_PresetAppliedToProfile'), translate('Memory Books'));
                        await notifyChange({
                            type: 'apply',
                            presetKey: selectedPresetKey,
                            targetProfileIndex,
                        });
                    }
                } catch (error) {
                    toastr.error(error?.message || translate('Failed to apply preset', 'STMemoryBooks_FailedToApplyPreset'), translate('Memory Books'));
                }
            }
        });

        popup.dlg?.querySelector('#stmb-prompt-search')?.addEventListener('input', () => {
            refreshSummaryPromptManagerList(popup.dlg, selectedPresetKey, targetProfileIndex);
        });

        popup.dlg?.querySelector('#stmb-pm-import-file')?.addEventListener('change', async event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) {
                return;
            }
            try {
                await importSummaryPromptPresetsJson(await file.text());
                toastr.success(translate('Prompts imported successfully', 'STMemoryBooks_PromptsImportedSuccessfully'), translate('Memory Books'));
                await notifyChange();
                await reopenManager();
            } catch (error) {
                toastr.error(error?.message ? `${translate('Failed to import prompts', 'STMemoryBooks_FailedToImportPrompts')}: ${error.message}` : translate('Failed to import prompts', 'STMemoryBooks_FailedToImportPrompts'), translate('Memory Books'));
            }
        });

        refreshSummaryPromptManagerList(popup.dlg, selectedPresetKey, targetProfileIndex);
        try {
            applyLocale(popup.dlg);
        } catch {
            // noop
        }
        await popup.show();
    } catch (error) {
        console.error('Memory Books: Error showing prompt manager:', error);
        toastr.error(translate('Failed to open Summary Prompt Manager', 'STMemoryBooks_FailedToOpenSummaryPromptManager'), translate('Memory Books'));
    }
}

function refreshArcPromptManagerList(dialog, selectedPresetKey = null) {
    if (!dialog) {
        return;
    }
    const searchTerm = String(dialog.querySelector('#stmb-apm-search')?.value || '').trim().toLowerCase();
    const presets = listArcPromptPresets().filter(preset => !searchTerm || preset.displayName.toLowerCase().includes(searchTerm));
    const list = dialog.querySelector('#stmb-apm-list');
    if (list) {
        list.innerHTML = buildSummaryPromptManagerRowsHtml(presets, selectedPresetKey);
        mountPromptTableSort(list.querySelector('table'), getPromptTableSort(dialog, 'consolidation'), ['name'], {
            name: row => row.querySelector('.stmb-preset-name')?.textContent.trim(),
        });
    }
}

async function showArcPromptManagerPopup({ onChange = null } = {}) {
    await firstRunInitArcPromptPresets(stmbSettings);
    let selectedPresetKey = null;
    const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-arc-prompt-manager">
            <h3 data-i18n="Consolidation Prompt Manager">Consolidation Prompt Manager</h3>
            <div class="world_entry_form_control">
                <p data-i18n="Manage your consolidation analysis prompts. All presets are editable.">Manage your consolidation analysis prompts. All presets are editable.</p>
            </div>
            <div class="world_entry_form_control">
                <input type="text" id="stmb-apm-search" class="text_pole" placeholder="Search consolidation presets..." aria-label="Search consolidation presets" data-i18n="[placeholder]Search consolidation presets...;[aria-label]Search consolidation presets">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-apm-default-preset" data-i18n="Set Default">Set Default</label>
                <select id="stmb-apm-default-preset" class="text_pole" style="width:100%">
                    ${buildArcPromptDefaultOptionsHtml()}
                </select>
                <small data-i18n="Used as the default preset for Consolidate Memories and auto-consolidation.">Used as the default preset for Consolidate Memories and auto-consolidation.</small>
            </div>
            <div id="stmb-apm-list" class="padding10 marginBot10" style="max-height: 400px; overflow-y: auto;"></div>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                <button type="button" class="menu_button whitespacenowrap" data-stmb-prompt-order data-i18n="Advanced">${escapeHtml(translate('Advanced'))}</button>
                <button id="stmb-apm-new" class="menu_button whitespacenowrap" data-i18n="New Consolidation Preset">New Consolidation Preset</button>
                <button id="stmb-apm-export" class="menu_button whitespacenowrap" data-i18n="Export JSON">Export JSON</button>
                <button id="stmb-apm-import" class="menu_button whitespacenowrap" data-i18n="Import JSON">Import JSON</button>
                <button id="stmb-apm-recreate-builtins" class="menu_button whitespacenowrap" data-i18n="Recreate Built-in Consolidation Prompts">Recreate Built-in Consolidation Prompts</button>
            </div>
            <small data-i18n="These presets are used by Consolidate Memories and auto-consolidation.">These presets are used by Consolidate Memories and auto-consolidation.</small>
            <input type="file" id="stmb-apm-import-file" accept=".json" style="display:none">
        </div>
    `), POPUP_TYPE.TEXT, '', withGoBackButton({
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: translate('Close'),
    }));
    bindStmbPromptOrderButton(popup, 'consolidation');

    const notifyChange = async () => {
        try {
            window.dispatchEvent(new CustomEvent('stmb-arc-presets-updated'));
        } catch {
            // noop
        }
        if (typeof onChange === 'function') {
            await onChange();
        }
    };

    popup.dlg?.addEventListener('click', async event => {
        const actionButton = event.target.closest('.stmb-action');
        if (actionButton) {
            const row = actionButton.closest('tr[data-preset-key]');
            selectedPresetKey = String(row?.dataset?.presetKey || '');
            try {
                if (actionButton.classList.contains('stmb-action-edit')) {
                    const savedKey = await openArcPromptEditPopup({ presetKey: selectedPresetKey });
                    if (!savedKey) {
                        return;
                    }
                    toastr.success(translate('Consolidation preset updated successfully'), 'STMB');
                } else if (actionButton.classList.contains('stmb-action-duplicate')) {
                    await duplicateArcPromptPreset(selectedPresetKey);
                    toastr.success(translate('Consolidation preset duplicated successfully'), 'STMB');
                } else if (actionButton.classList.contains('stmb-action-delete')) {
                    const confirm = await Popup.show.confirm(t`Delete Consolidation Preset`, t`Are you sure you want to delete "${escapeHtml(getArcPromptDisplayName(selectedPresetKey))}"?`);
                    if (!confirm) {
                        return;
                    }
                    const wasDefault = selectedPresetKey === getDefaultArcPromptKey();
                    await removeArcPromptPreset(selectedPresetKey);
                    if (wasDefault && !listArcPromptPresets().some(preset => preset.key === selectedPresetKey)) {
                        setDefaultArcPromptKey(DEFAULT_ARC_PROMPT_KEY);
                    }
                    toastr.success(translate('Consolidation preset deleted successfully'), 'STMB');
                    selectedPresetKey = null;
                }
                refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
                refreshArcPromptDefaultSelect(popup.dlg);
                await notifyChange();
            } catch (error) {
                toastr.error(error?.message || 'Consolidation prompt manager action failed', 'STMB');
            }
            return;
        }

        const row = event.target.closest('tr[data-preset-key]');
        if (row) {
            selectedPresetKey = String(row.dataset.presetKey || '');
            refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
            return;
        }

        if (event.target.closest('#stmb-apm-new')) {
            try {
                selectedPresetKey = await openArcPromptEditPopup({});
                if (selectedPresetKey) {
                    toastr.success(translate('Consolidation preset created successfully'), 'STMB');
                    refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
                    refreshArcPromptDefaultSelect(popup.dlg);
                    await notifyChange();
                }
            } catch (error) {
                toastr.error(error?.message || 'Failed to create consolidation preset', 'STMB');
            }
            return;
        }

        if (event.target.closest('#stmb-apm-export')) {
            try {
                const blob = new Blob([await exportArcPromptPresetsJson()], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'stmb-arc-prompts.json';
                link.click();
                URL.revokeObjectURL(url);
                toastr.success(translate('Consolidation prompts exported successfully'), 'STMB');
            } catch (error) {
                toastr.error(error?.message || 'Failed to export consolidation prompts', 'STMB');
            }
            return;
        }

        if (event.target.closest('#stmb-apm-import')) {
            popup.dlg?.querySelector('#stmb-apm-import-file')?.click();
            return;
        }

        if (event.target.closest('#stmb-apm-recreate-builtins')) {
            const confirm = await Popup.show.confirm(
                translate('Recreate Built-in Consolidation Prompts'),
                t`This overwrites all built-in consolidation presets in your prompt file. Custom presets are not affected.`,
            );
            if (!confirm) {
                return;
            }
            const result = await recreateBuiltInArcPromptOverridesFile();
            selectedPresetKey = null;
            refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
            refreshArcPromptDefaultSelect(popup.dlg);
            toastr.success(t`Recreated ${result.replaced} built-in consolidation prompt overrides`, 'STMB');
            await notifyChange();
        }
    });

    popup.dlg?.querySelector('#stmb-apm-default-preset')?.addEventListener('change', async event => {
        try {
            const selectedKey = setDefaultArcPromptKey(event.target?.value);
            refreshArcPromptDefaultSelect(popup.dlg);
            toastr.success(t`Default consolidation preset set to "${getArcPromptDisplayName(selectedKey)}"`, 'STMB');
            await notifyChange();
        } catch (error) {
            refreshArcPromptDefaultSelect(popup.dlg);
            toastr.error(error?.message || 'Failed to set default consolidation preset', 'STMB');
        }
    });

    popup.dlg?.querySelector('#stmb-apm-search')?.addEventListener('input', () => {
        refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
    });

    popup.dlg?.querySelector('#stmb-apm-import-file')?.addEventListener('change', async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) {
            return;
        }
        try {
            await importArcPromptPresetsJson(await file.text());
            selectedPresetKey = null;
            refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
            refreshArcPromptDefaultSelect(popup.dlg);
            toastr.success(translate('Consolidation prompts imported successfully'), 'STMB');
            await notifyChange();
        } catch (error) {
            toastr.error(error?.message || 'Failed to import consolidation prompts', 'STMB');
        }
    });

    refreshArcPromptManagerList(popup.dlg, selectedPresetKey);
    await popup.show();
}

function getSidePromptTriggerBadges(template) {
    const badges = [];
    if (template?.enabled) {
        badges.push('Enabled');
    }
    if (template?.triggers?.onInterval && Number(template.triggers.onInterval.visibleMessages) >= 1) {
        badges.push(`Interval:${Math.max(1, Number(template.triggers.onInterval.visibleMessages))}`);
    }
    if (template?.triggers?.onAfterMemory?.enabled) {
        badges.push('AfterMemory');
    }
    if (isManualSidePromptEnabled(template)) {
        badges.push('Manual');
    }
    return badges;
}

function getSidePromptMacroToastOptions() {
    return {
        timeOut: 0,
        extendedTimeOut: 0,
        tapToDismiss: true,
        closeButton: true,
    };
}

function formatStrippedSidePromptTriggerLabel(triggerKey) {
    if (triggerKey === 'onInterval') {
        return 'Run on visible message interval';
    }
    if (triggerKey === 'onAfterMemory') {
        return 'Run automatically after memory';
    }
    return String(triggerKey || '');
}

function showSidePromptRuntimeMacroImportNormalizationToast(strippedDetails) {
    if (!Array.isArray(strippedDetails) || strippedDetails.length === 0) {
        return;
    }

    const details = strippedDetails
        .map(({ name, triggers }) => `"${String(name || 'Untitled Side Prompt')}" (${Array.isArray(triggers) ? triggers.map(formatStrippedSidePromptTriggerLabel).join(', ') : ''})`)
        .join('; ');

    toastr.warning(
        t`Stripped automatic triggers from imported side prompts because they contain custom runtime macros: ${details}.`,
        'STMB',
        getSidePromptMacroToastOptions(),
    );
}

function isStandardSidePromptKeywordMacro(token) {
    const unresolved = extractMacroTokens(applySidePromptMacros(String(token || '')));
    return !unresolved.includes(token);
}

function validateSidePromptKeywordsMacroConfig({ prompt, responseFormat, keywordsTemplate }) {
    const normalizedKeywords = String(keywordsTemplate || '').trim();
    if (!normalizedKeywords) {
        return { ok: true };
    }

    const allowedMacros = new Set([
        ...extractMacroTokens(prompt),
        ...extractMacroTokens(responseFormat),
    ]);
    const disallowedMacros = extractMacroTokens(normalizedKeywords).filter(token => !allowedMacros.has(token) && !isStandardSidePromptKeywordMacro(token));
    if (disallowedMacros.length === 0) {
        return { ok: true };
    }

    toastr.error(
        t`Lorebook Entry Keywords may only use ST standard macros or macros already defined in Prompt or Response Format: ${disallowedMacros.join(', ')}.`,
        'STMB',
    );
    return { ok: false, disallowedMacros };
}

function validateSidePromptRuntimeMacroTriggerConfig({ name, prompt, responseFormat, titleOverride, intervalOn, afterOn }) {
    const runtimeMacros = collectTemplateRuntimeMacros({
        prompt,
        responseFormat,
        settings: {
            lorebook: {
                entryTitleOverride: String(titleOverride || ''),
            },
        },
    });
    if (runtimeMacros.length === 0) {
        return { runtimeMacros, strippedAutoTriggers: [] };
    }

    const strippedAutoTriggers = [];
    if (intervalOn) strippedAutoTriggers.push('Run on visible message interval');
    if (afterOn) strippedAutoTriggers.push('Run automatically after memory');
    if (strippedAutoTriggers.length > 0) {
        const displayName = String(name || 'Untitled Side Prompt');
        const usage = `/sideprompt "${displayName}" ${runtimeMacros.map(token => `${token}="value"`).join(' ')}`;
        toastr.warning(
            t`Stripped ${strippedAutoTriggers.join(', ')} from "${displayName}" because it contains custom runtime macros: ${runtimeMacros.join(', ')}. Run it manually with ${usage}.`,
            'STMB',
            getSidePromptMacroToastOptions(),
        );
    }

    return { runtimeMacros, strippedAutoTriggers };
}


function buildSidePromptManagerRowsHtml(templates, selectedTemplateKey = null) {
    if (!Array.isArray(templates) || templates.length === 0) {
        return `
            <table style="width: 100%; border-collapse: collapse;">
                <thead>
                    <tr>
                        <th style="text-align:center;" data-i18n="Name">Name</th>
                        <th style="width: 240px; text-align:center;" data-i18n="Triggers">Triggers</th>
                        <th style="width: 190px; text-align:center;" data-i18n="Actions">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td colspan="3">
                            <div class="opacity50p" data-i18n="No side prompts available">No side prompts available</div>
                        </td>
                    </tr>
                </tbody>
            </table>
        `;
    }

    return `
        <table style="width: 100%; border-collapse: collapse;">
            <thead>
                <tr>
                    <th style="text-align:center;" data-i18n="Name">Name</th>
                    <th style="width: 240px; text-align:center;" data-i18n="Triggers">Triggers</th>
                    <th style="width: 190px; text-align:center;" data-i18n="Actions">Actions</th>
                </tr>
            </thead>
            <tbody>
                ${templates.map(template => `
                    <tr data-template-key="${escapeHtml(template.key)}" style="cursor: pointer; border-bottom: 1px solid var(--SmartThemeBorderColor); ${template.key === selectedTemplateKey ? 'background-color: var(--cobalt30a);' : ''}">
                        <td style="padding: 8px;">${escapeHtml(template.name || 'Untitled Side Prompt')}</td>
                        <td style="padding: 8px;">
                            ${template.specialKind === 'clipReview' ? `
                                <select class="text_pole stmb-sp-special-mode" aria-label="${escapeHtml(translate('Memory Assistance mode', 'STMemoryBooks_ClipReview_ModeLabel'))}" title="${escapeHtml(translate('Memory Assistance uses its own Off, Update, Suggest, Update and Suggest, and Automatic mode setting.', 'STMemoryBooks_ClipReview_SpecialToggleInfo'))}" data-i18n="[aria-label]STMemoryBooks_ClipReview_ModeLabel;[title]STMemoryBooks_ClipReview_SpecialToggleInfo">
                                    <option value="off" ${getModuleSettings().memoryAssistanceMode === 'off' ? 'selected' : ''}>${escapeHtml(translate('Off', 'STMemoryBooks_ClipReview_ModeOff'))}</option>
                                    <option value="update" ${getModuleSettings().memoryAssistanceMode === 'update' ? 'selected' : ''}>${escapeHtml(translate('Update', 'STMemoryBooks_ClipReview_ModeUpdate'))}</option>
                                    <option value="suggest" ${getModuleSettings().memoryAssistanceMode === 'suggest' ? 'selected' : ''}>${escapeHtml(translate('Suggest', 'STMemoryBooks_ClipReview_ModeSuggest'))}</option>
                                    <option value="update_and_suggest" ${getModuleSettings().memoryAssistanceMode === 'update_and_suggest' ? 'selected' : ''}>${escapeHtml(translate('Update and Suggest', 'STMemoryBooks_ClipReview_ModeUpdateAndSuggest'))}</option>
                                    <option value="automatic" ${getModuleSettings().memoryAssistanceMode === 'automatic' ? 'selected' : ''}>${escapeHtml(translate('Automatic', 'STMemoryBooks_ClipReview_ModeAutomatic'))}</option>
                                </select>` : getSidePromptTriggerBadges(template).length > 0
        ? getSidePromptTriggerBadges(template).map(badge => `<span class="badge" style="margin-right:6px;">${escapeHtml(badge)}</span>`).join('')
        : '<span class="opacity50p" data-i18n="None">None</span>'}
                        </td>
                        <td style="padding: 8px; text-align:right;">
                            <span class="stmb-sp-inline-actions whitespacenowrap" style="display: inline-flex; gap: 10px;">
                            ${template.specialKind === 'clipReview' ? '' : `<button type="button" class="menu_button stmb-sp-action stmb-sp-action-toggle whitespacenowrap ${template.enabled ? '' : 'opacity50p'}" data-action="toggle" title="${escapeHtml(translate(template.enabled ? 'Disable side prompt' : 'Enable side prompt', template.enabled ? 'STMemoryBooks_DisableSidePrompt' : 'STMemoryBooks_EnableSidePrompt'))}" aria-label="${escapeHtml(translate(template.enabled ? 'Disable side prompt' : 'Enable side prompt', template.enabled ? 'STMemoryBooks_DisableSidePrompt' : 'STMemoryBooks_EnableSidePrompt'))}" aria-pressed="${template.enabled ? 'true' : 'false'}" data-i18n="[title]${template.enabled ? 'STMemoryBooks_DisableSidePrompt' : 'STMemoryBooks_EnableSidePrompt'};[aria-label]${template.enabled ? 'STMemoryBooks_DisableSidePrompt' : 'STMemoryBooks_EnableSidePrompt'}" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0; ${template.enabled ? 'color:var(--active);' : ''}">
                                <i class="fa-solid fa-power-off" aria-hidden="true"></i>
                            </button>`}
                            <button class="menu_button stmb-sp-action stmb-sp-action-edit whitespacenowrap" data-action="edit" title="Edit" aria-label="Edit" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;" data-i18n="[title]Edit;[aria-label]Edit">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            ${template.specialKind === 'clipReview' ? `<button class="menu_button stmb-sp-action stmb-sp-action-reset whitespacenowrap" data-action="reset" title="${escapeHtml(translate('Reset Prompt', 'STMemoryBooks_ClipReview_ResetPrompt'))}" aria-label="${escapeHtml(translate('Reset Prompt', 'STMemoryBooks_ClipReview_ResetPrompt'))}" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;" data-i18n="[title]STMemoryBooks_ClipReview_ResetPrompt;[aria-label]STMemoryBooks_ClipReview_ResetPrompt"><i class="fa-solid fa-rotate-left"></i></button>` : `<button class="menu_button stmb-sp-action stmb-sp-action-duplicate whitespacenowrap" data-action="duplicate" title="Duplicate" aria-label="Duplicate" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;" data-i18n="[title]Duplicate;[aria-label]Duplicate">
                                <i class="fa-solid fa-copy"></i>
                            </button>
                            <button class="menu_button stmb-sp-action stmb-sp-action-delete whitespacenowrap" data-action="delete" title="Delete" aria-label="Delete" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0; color:var(--redColor);" data-i18n="[title]Delete;[aria-label]Delete">
                                <i class="fa-solid fa-trash"></i>
                            </button>`}
                            </span>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

async function refreshSidePromptManagerList(dialog, selectedTemplateKey = null) {
    if (!dialog) {
        return;
    }

    const searchTerm = String(dialog.querySelector('#stmb-sp-search')?.value || '').trim().toLowerCase();
    const templates = await listTemplates();
    const filtered = templates.filter(template => {
        if (!searchTerm) return true;
        const name = String(template?.name || '').toLowerCase();
        const badges = getSidePromptTriggerBadges(template).join(' ').toLowerCase();
        return name.includes(searchTerm) || badges.includes(searchTerm);
    });

    const list = dialog.querySelector('#stmb-sp-list');
    if (list) {
        list.innerHTML = buildSidePromptManagerRowsHtml(filtered, selectedTemplateKey);
        try {
            applyLocale(list);
        } catch {
            // noop
        }
        mountPromptTableSort(list.querySelector('table'), getPromptTableSort(dialog, 'side-prompts'), ['name', 'triggers'], {
            name: row => row.cells[0]?.textContent.trim(),
            triggers: row => row.cells[1]?.querySelector('select')?.selectedOptions[0]?.textContent.trim()
                ?? row.cells[1]?.textContent.trim(),
        });
    }
}

function buildAfterMemorySetModeHtml(sets = []) {
    const hasOverride = hasChatAfterMemorySetOverride();
    const selectedKey = getChatAfterMemorySetKey();
    const hasSelected = selectedKey && sets.some(set => set.key === selectedKey);
    const useGroupDefault = selected_group && getModuleSettings().useSeparateGroupSidePrompts !== false;
    const defaultKey = String((useGroupDefault
        ? getModuleSettings().defaultGroupSidePromptSetKey
        : getModuleSettings().defaultSoloSidePromptSetKey) || '').trim();
    const defaultSet = sets.find(set => set.key === defaultKey);
    const defaultLabel = defaultKey
        ? (defaultSet?.name || t`Missing set: ${defaultKey}`)
        : translate('individually-enabled side prompts');
    const options = [
        `<option value="inherit" ${!hasOverride ? 'selected' : ''}>${t`Use ${translate(useGroupDefault ? 'group' : 'solo')} default (${escapeHtml(defaultLabel)})`}</option>`,
        `<option value="individual" ${hasOverride && !selectedKey ? 'selected' : ''} data-i18n="Use individually-enabled side prompts">Use individually-enabled side prompts</option>`,
        ...(hasSelected || !selectedKey ? [] : [`<option value="set:${escapeHtml(selectedKey)}" selected>${t`Missing set: ${escapeHtml(selectedKey)}`}</option>`]),
        ...sets.map(set => `<option value="set:${escapeHtml(set.key)}" ${hasOverride && selectedKey === set.key ? 'selected' : ''}>${escapeHtml(set.name)}</option>`),
    ].join('');

    return `
        <div class="world_entry_form_control">
            <label for="stmb-sp-after-memory-set-mode">
                <h4 data-i18n="After-memory side prompt mode for this chat">After-memory side prompt mode for this chat</h4>
                <select id="stmb-sp-after-memory-set-mode" class="text_pole" ${buildStmbSceneContext().chatRef ? '' : 'disabled'}>${options}</select>
            </label>
            <button type="button" class="menu_button" data-stmb-promote="sidePromptAfterMemorySetKey" ${!buildStmbSceneContext().chatRef || !hasOverride || (selectedKey && !hasSelected) ? 'disabled' : ''}>${escapeHtml(translate('Make global default'))}</button>
            <small class="opacity70p" data-i18n="A per-chat selection overrides the default configured in General Settings.">A per-chat selection overrides the default configured in General Settings.</small>
        </div>
    `;
}

function buildSidePromptSetsRowsHtml(sets = []) {
    const rows = sets.map(set => `
        <tr data-set-key="${escapeHtml(set.key)}" style="border-bottom: 1px solid var(--SmartThemeBorderColor);">
            <td style="padding: 8px;">${escapeHtml(set.name || 'Untitled Side Prompt Set')}</td>
            <td style="padding: 8px; width: 80px;">${Number(set.items?.length || 0)}</td>
            <td style="padding: 8px; text-align:right; width: 140px;">
                <span class="stmb-sp-inline-actions whitespacenowrap" style="display: inline-flex; gap: 10px;">
                    <button class="menu_button stmb-sp-set-action stmb-sp-set-action-edit whitespacenowrap" title="Edit" aria-label="Edit" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;" data-i18n="[title]Edit;[aria-label]Edit"><i class="fa-solid fa-pen"></i></button>
                    <button class="menu_button stmb-sp-set-action stmb-sp-set-action-duplicate whitespacenowrap" title="Duplicate" aria-label="Duplicate" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0;" data-i18n="[title]Duplicate;[aria-label]Duplicate"><i class="fa-solid fa-copy"></i></button>
                    <button class="menu_button stmb-sp-set-action stmb-sp-set-action-delete whitespacenowrap" title="Delete" aria-label="Delete" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0; color:var(--redColor);" data-i18n="[title]Delete;[aria-label]Delete"><i class="fa-solid fa-trash"></i></button>
                </span>
            </td>
        </tr>
    `).join('');

    return `
        <div class="world_entry_form_control">
            <h4 data-i18n="Side Prompt Sets">Side Prompt Sets</h4>
            <small class="opacity70p" data-i18n="Sets run grouped side prompts manually or as the after-memory mode for this chat.">Sets run grouped side prompts manually or as the after-memory mode for this chat.</small>
            <div style="max-height: 220px; overflow-y: auto; margin-top: 8px;">
                <table style="width: 100%; border-collapse: collapse;">
                    <thead>
                        <tr>
                            <th style="text-align:left;" data-i18n="Name">Name</th>
                            <th style="width: 80px; text-align:left;" data-i18n="Items">Items</th>
                            <th style="width: 140px; text-align:right;" data-i18n="Actions">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows || '<tr><td colspan="3"><div class="opacity50p" data-i18n="No side prompt sets available">No side prompt sets available</div></td></tr>'}
                    </tbody>
                </table>
            </div>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap" style="margin-top: 8px;">
                <button id="stmb-sp-new-set" class="menu_button whitespacenowrap" data-i18n="New Set">New Set</button>
            </div>
        </div>
    `;
}

async function refreshSidePromptSetControls(dialog) {
    const container = dialog?.querySelector('#stmb-sp-set-controls');
    if (!container) {
        return;
    }
    const sets = await listSets();
    container.innerHTML = buildAfterMemorySetModeHtml(sets) + buildSidePromptSetsRowsHtml(sets);
    try {
        applyLocale(container);
    } catch {
        // noop
    }
    mountPromptTableSort(container.querySelector('table'), getPromptTableSort(dialog, 'side-prompt-sets'), ['name', 'items'], {
        name: row => row.cells[0]?.textContent.trim(),
        items: row => Number(row.cells[1]?.textContent.trim()) || 0,
    });
}

function buildSetEditorRowHtml(templates = [], item = {}) {
    const rowId = String(item.id || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const currentPromptKey = String(item.promptKey || '');
    const hasCurrentTemplate = currentPromptKey
        ? templates.some(template => template.key === currentPromptKey)
        : false;
    const options = [
        '<option value="" data-i18n="Select side prompt...">Select side prompt...</option>',
        ...(hasCurrentTemplate || !currentPromptKey
            ? []
            : [`<option value="${escapeHtml(currentPromptKey)}" selected>${t`[Missing] ${escapeHtml(currentPromptKey)}`}</option>`]),
        ...templates.map(template => `<option value="${escapeHtml(template.key)}" ${currentPromptKey === template.key ? 'selected' : ''}>${escapeHtml(template.name || template.key)}</option>`),
    ].join('');
    const macros = JSON.stringify(item.runtimeMacros || {}, null, 2);

    return `
        <tr data-set-item-id="${escapeHtml(rowId)}">
            <td style="padding: 6px; vertical-align: top;">
                <select class="text_pole stmb-sp-set-item-prompt">${options}</select>
            </td>
            <td style="padding: 6px; vertical-align: top;">
                <input class="text_pole stmb-sp-set-item-label" value="${escapeHtml(String(item.label || ''))}" placeholder="Optional entry title label" data-i18n="[placeholder]Optional entry title label">
            </td>
            <td style="padding: 6px; vertical-align: top;">
                <textarea class="text_pole stmb-sp-set-item-macros" rows="3" placeholder='{"{{topic}}":"value"}'>${escapeHtml(macros)}</textarea>
            </td>
            <td style="padding: 6px; vertical-align: top; text-align:right;">
                <button type="button" class="menu_button stmb-sp-set-item-remove" title="Remove" aria-label="Remove" style="display:inline-flex; align-items:center; justify-content:center; width:auto; min-width:0; margin:0; color:var(--redColor);" data-i18n="[title]Remove;[aria-label]Remove"><i class="fa-solid fa-trash"></i></button>
            </td>
        </tr>
    `;
}

function appendSetEditorRow(tbody, templates = [], item = {}) {
    if (!tbody) {
        return;
    }

    const template = document.createElement('template');
    template.innerHTML = DOMPurify.sanitize(`<table><tbody>${buildSetEditorRowHtml(templates, item)}</tbody></table>`);
    const row = template.content.querySelector('tr[data-set-item-id]');
    if (row) {
        tbody.append(row);
    }
}

function buildSidePromptSetEditorHtml(set = null, templates = []) {
    const rows = (set?.items?.length ? set.items : [{}])
        .map(item => buildSetEditorRowHtml(templates, item))
        .join('');
    return `
        <div class="stmb-sideprompt-set-editor-popup" style="max-height: min(72vh, 900px); overflow-y: auto; padding-right: 6px; contain: layout paint;">
            <h3>${set ? 'Edit Side Prompt Set' : 'New Side Prompt Set'}</h3>
            ${set?.key ? `<div class="world_entry_form_control"><small class="opacity50p">Key: <code>${escapeHtml(set.key)}</code></small></div>` : ''}
            <div class="world_entry_form_control">
                <label for="stmb-sp-set-editor-name">
                    <h4 data-i18n="Name:">Name:</h4>
                    <input id="stmb-sp-set-editor-name" class="text_pole" value="${escapeHtml(String(set?.name || ''))}" placeholder="My Side Prompt Set" data-i18n="[placeholder]My Side Prompt Set">
                </label>
            </div>
            <div class="world_entry_form_control">
                <h4 data-i18n="Set Items">Set Items</h4>
                <small class="opacity70p">Each row runs one side prompt. Runtime macros are JSON maps such as <code>{"{{topic}}":"trust"}</code>; values may reference macroset inputs.</small>
                <div style="overflow-x:auto; margin-top: 8px;">
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr>
                                <th style="text-align:left; min-width: 180px;" data-i18n="Side Prompt">Side Prompt</th>
                                <th style="text-align:left; min-width: 180px;" data-i18n="Label">Label</th>
                                <th style="text-align:left; min-width: 220px;" data-i18n="Runtime Macros JSON">Runtime Macros JSON</th>
                                <th style="width: 60px;"></th>
                            </tr>
                        </thead>
                        <tbody id="stmb-sp-set-editor-items">${rows}</tbody>
                    </table>
                </div>
                <div class="buttons_block justifyCenter gap10px whitespacenowrap" style="margin-top: 8px;">
                    <button type="button" id="stmb-sp-set-add-row" class="menu_button whitespacenowrap" data-i18n="Add Row">Add Row</button>
                </div>
            </div>
        </div>
    `;
}

function findLooseSetEditorControl(promptControl, selector) {
    const start = promptControl.closest('td') && !promptControl.closest('tr[data-set-item-id]')
        ? promptControl.closest('td')
        : promptControl;
    for (let node = start.nextElementSibling; node; node = node.nextElementSibling) {
        if (node.matches('.stmb-sp-set-item-prompt')) {
            return null;
        }
        if (node.matches(selector)) {
            return node;
        }

        const nestedPrompt = node.querySelector('.stmb-sp-set-item-prompt');
        if (nestedPrompt) {
            return null;
        }

        const nested = node.querySelector(selector);
        if (nested) {
            return nested;
        }
    }

    return null;
}

function readSetEditorItemFromPromptControl(promptControl) {
    const row = promptControl.closest('tr[data-set-item-id]');
    const labelControl = row?.querySelector('.stmb-sp-set-item-label')
        || findLooseSetEditorControl(promptControl, '.stmb-sp-set-item-label');
    const macrosControl = row?.querySelector('.stmb-sp-set-item-macros')
        || findLooseSetEditorControl(promptControl, '.stmb-sp-set-item-macros');
    const promptKey = String(promptControl.value || '').trim();
    const label = String(labelControl?.value || '').trim();
    const rawMacros = String(macrosControl?.value || '').trim();
    let runtimeMacros = {};
    if (rawMacros) {
        runtimeMacros = JSON.parse(rawMacros);
        if (!runtimeMacros || typeof runtimeMacros !== 'object' || Array.isArray(runtimeMacros)) {
            throw new Error('Runtime macros must be a JSON object.');
        }
        for (const [token, value] of Object.entries(runtimeMacros)) {
            if (!isValidMacroToken(token)) {
                throw new Error(`Invalid macro token "${token}". Use {{name}} format.`);
            }
            runtimeMacros[token] = String(value ?? '');
        }
    }

    return {
        id: String(row?.dataset.setItemId || '').trim(),
        promptKey,
        label,
        runtimeMacros,
    };
}

function readSetEditorItems(dialog) {
    const tbody = dialog?.querySelector('#stmb-sp-set-editor-items');
    const promptControls = Array.from(tbody?.querySelectorAll('.stmb-sp-set-item-prompt') || []);
    return promptControls
        .map(readSetEditorItemFromPromptControl)
        .filter(item => item.promptKey);
}

export async function openSidePromptSetEditorPopup({ setKey = null } = {}) {
    const set = setKey ? await getSet(setKey) : null;
    if (setKey && !set) {
        throw new Error(`Set "${setKey}" not found`);
    }

    const templates = (await listTemplates()).filter(template => template.specialKind !== 'clipReview');
    const popup = new Popup(DOMPurify.sanitize(buildSidePromptSetEditorHtml(set, templates)), POPUP_TYPE.TEXT, '', withGoBackButton({
        okButton: set ? translate('Save') : translate('Create'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: false,
        onClosing: async popupInstance => {
            if (popupInstance?.result !== POPUP_RESULT.AFFIRMATIVE) {
                return true;
            }

            try {
                const name = String(popupInstance.dlg?.querySelector('#stmb-sp-set-editor-name')?.value || '').trim();
                const items = readSetEditorItems(popupInstance.dlg);
                if (items.length === 0) {
                    throw new Error('Add at least one side prompt to the set.');
                }
                popupInstance.stmbSavedSetKey = await upsertSet({
                    key: set?.key || null,
                    name,
                    items,
                });
                await refreshSidePromptCache();
                window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                return true;
            } catch (error) {
                toastr.error(error?.message || 'Failed to save side prompt set', 'STMB');
                return false;
            }
        },
    }));

    popup.dlg?.addEventListener('click', event => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) {
            return;
        }
        if (target.closest('#stmb-sp-set-add-row')) {
            const tbody = popup.dlg?.querySelector('#stmb-sp-set-editor-items');
            appendSetEditorRow(tbody, templates, {});
            return;
        }
        const removeButton = target.closest('.stmb-sp-set-item-remove');
        if (removeButton) {
            const row = removeButton.closest('tr[data-set-item-id]');
            row?.remove();
        }
    });

    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return null;
    }
    return popup.stmbSavedSetKey || null;
}

function buildSidePromptProfileOptionsHtml(selectedIndex) {
    return (stmbSettings.profiles || []).map((profile, index) => `
        <option value="${index}" ${index === selectedIndex ? 'selected' : ''}>${escapeHtml(getProfileDisplayName(profile))}</option>
    `).join('');
}

function getSidePromptMemoryLorebookName() {
    return resolveLorebookName();
}

function getChatSidePromptLorebookOverrides() {
    const state = getPersistedStmbState();
    return state.sidePromptLorebookOverrides && typeof state.sidePromptLorebookOverrides === 'object'
        ? state.sidePromptLorebookOverrides
        : {};
}

function setChatSidePromptLorebookOverride(templateKey, lorebookName) {
    const key = String(templateKey || '').trim();
    if (!key) {
        return;
    }

    const state = getPersistedStmbState();
    if (!state.sidePromptLorebookOverrides || typeof state.sidePromptLorebookOverrides !== 'object') {
        state.sidePromptLorebookOverrides = {};
    }

    const target = String(lorebookName || '').trim();
    if (target) {
        state.sidePromptLorebookOverrides[key] = target;
    } else {
        delete state.sidePromptLorebookOverrides[key];
        if (Object.keys(state.sidePromptLorebookOverrides).length === 0) {
            delete state.sidePromptLorebookOverrides;
        }
    }
    saveMetadataDebounced();
}

function getChatAfterMemorySetKey() {
    const state = getPersistedStmbState();
    return String(state.sidePromptAfterMemorySetKey || '').trim();
}

function hasChatAfterMemorySetOverride() {
    return Object.hasOwn(getPersistedStmbState(), 'sidePromptAfterMemorySetKey');
}

function setChatAfterMemorySetKey(setKey, { inherit = false } = {}) {
    const state = getPersistedStmbState();
    if (inherit) {
        delete state.sidePromptAfterMemorySetKey;
    } else {
        state.sidePromptAfterMemorySetKey = String(setKey || '').trim();
    }
    saveMetadataDebounced();
}

function getSidePromptLorebookTargetInfo(template = null) {
    const key = String(template?.key || '').trim();
    const chatOverrides = getChatSidePromptLorebookOverrides();
    const hasChatOverride = key && Object.hasOwn(chatOverrides, key);
    const chatOverride = hasChatOverride ? String(chatOverrides[key] || '').trim() : '';
    const templateOverride = String(template?.settings?.lorebook?.targetLorebookName || '').trim();
    const memoryLorebook = getSidePromptMemoryLorebookName();

    if (hasChatOverride && chatOverride === '__memory__') {
        return { value: memoryLorebook, sourceLabel: 'Chat override' };
    }
    if (hasChatOverride && chatOverride && Array.isArray(world_names) && world_names.includes(chatOverride) && !isReservedTemplateWorldName(chatOverride)) {
        return { value: chatOverride, sourceLabel: 'Chat override' };
    }
    if (hasChatOverride) {
        return { value: memoryLorebook, sourceLabel: 'Chat override' };
    }
    if (templateOverride && Array.isArray(world_names) && world_names.includes(templateOverride) && !isReservedTemplateWorldName(templateOverride)) {
        return { value: templateOverride, sourceLabel: 'Side prompt setting' };
    }

    return { value: memoryLorebook, sourceLabel: 'Memory book default' };
}

function getSidePromptLorebookSelectValue(template = null) {
    const key = String(template?.key || '').trim();
    const chatOverrides = getChatSidePromptLorebookOverrides();
    const hasChatOverride = key && Object.hasOwn(chatOverrides, key);
    const chatOverride = hasChatOverride ? String(chatOverrides[key] || '').trim() : '';
    if (hasChatOverride && chatOverride === '__memory__') {
        return '__memory__';
    }
    if (hasChatOverride && chatOverride && Array.isArray(world_names) && world_names.includes(chatOverride) && !isReservedTemplateWorldName(chatOverride)) {
        return chatOverride;
    }
    if (hasChatOverride) {
        return '__memory__';
    }

    const templateOverride = String(template?.settings?.lorebook?.targetLorebookName || '').trim();
    if (templateOverride && Array.isArray(world_names) && world_names.includes(templateOverride) && !isReservedTemplateWorldName(templateOverride)) {
        return templateOverride;
    }

    return '__memory__';
}

function buildSidePromptLorebookTargetHtml(template = null) {
    const targetInfo = getSidePromptLorebookTargetInfo(template);
    const selectedValue = getSidePromptLorebookSelectValue(template);
    const memoryLorebook = getSidePromptMemoryLorebookName();
    const memoryLabel = memoryLorebook
        ? `Same as memory lorebook (${memoryLorebook})`
        : 'Same as memory lorebook (none selected)';
    const options = [
        `<option value="__memory__" ${selectedValue === '__memory__' ? 'selected' : ''}>${escapeHtml(memoryLabel)}</option>`,
        ...((Array.isArray(world_names) ? world_names : []).filter(name => !isReservedTemplateWorldName(name)).map(name => (
            `<option value="${escapeHtml(name)}" ${selectedValue === name ? 'selected' : ''}>${escapeHtml(name)}</option>`
        ))),
    ].join('');

    return `
        <div class="world_entry_form_control">
            <h4 data-i18n="Lorebook Target">Lorebook Target</h4>
            <div class="info-block">
                <small class="opacity50p" data-i18n="Current Target:">Current Target:</small>
                <h5>${escapeHtml(targetInfo.value || 'None selected')}</h5>
                <small class="opacity50p" data-i18n="Source:">Source:</small>
                <h5>${escapeHtml(targetInfo.sourceLabel)}</h5>
            </div>
            <label for="stmb-sp-editor-lorebook-target">
                <h5 style="margin: 8px 0 4px 0;" data-i18n="Save side prompt entry to:">Save side prompt entry to:</h5>
                <select id="stmb-sp-editor-lorebook-target" class="text_pole" data-original-value="${escapeHtml(selectedValue)}">
                    ${options}
                </select>
            </label>
            <small class="opacity70p" data-i18n="Changing this target will ask whether to save it for this chat only or for this side prompt going forward.">Changing this target will ask whether to save it for this chat only or for this side prompt going forward.</small>
            <hr>
        </div>
    `;
}

async function promptSidePromptLorebookTargetScope() {
    const popup = new Popup(DOMPurify.sanitize(`
        <h3 data-i18n="Save Lorebook Target">Save Lorebook Target</h3>
        <p data-i18n="Save this side prompt lorebook target for this chat only, or for this side prompt going forward?">Save this side prompt lorebook target for this chat only, or for this side prompt going forward?</p>
    `), POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: translate('Cancel'),
        customButtons: [
            { text: translate('This chat only'), result: POPUP_RESULT.CUSTOM1, appendAtEnd: true },
            { text: translate('This side prompt going forward'), result: POPUP_RESULT.CUSTOM2, appendAtEnd: true },
        ],
    });
    const result = await popup.show();
    if (result === POPUP_RESULT.CUSTOM1) return 'chat';
    if (result === POPUP_RESULT.CUSTOM2) return 'template';
    return null;
}

function buildMemoryAssistanceEditorHtml(template) {
    const settings = template?.settings && typeof template.settings === 'object' ? template.settings : {};
    const overrideProfileIndex = Number.isFinite(Number(settings.overrideProfileIndex))
        ? Number(settings.overrideProfileIndex)
        : Number(stmbSettings.defaultProfile ?? 0);
    return `
        <div class="stmb-sideprompt-editor-popup">
            <h3 data-i18n="STMemoryBooks_ClipReview_EditTitle">${escapeHtml(translate('Edit Memory Assistance', 'STMemoryBooks_ClipReview_EditTitle'))}</h3>
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-prompt"><h4 data-i18n="STMemoryBooks_ClipReview_UpdatePrompt">${escapeHtml(translate('Update prompt', 'STMemoryBooks_ClipReview_UpdatePrompt'))}</h4></label>
                <textarea id="stmb-sp-editor-prompt" class="text_pole textarea_compact" rows="14">${escapeHtml(String(template?.prompt || ''))}</textarea>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-suggestions-prompt"><h4 data-i18n="STMemoryBooks_ClipSuggestions_Prompt">${escapeHtml(translate('Topic suggestions prompt', 'STMemoryBooks_ClipSuggestions_Prompt'))}</h4></label>
                <textarea id="stmb-sp-editor-suggestions-prompt" class="text_pole textarea_compact" rows="12">${escapeHtml(String(settings.suggestionsPrompt || ''))}</textarea>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-override-profile-enabled" ${settings.overrideProfileEnabled ? 'checked' : ''}> <span data-i18n="STMemoryBooks_ClipReview_ProfileOverride">${escapeHtml(translate('Override connection profile', 'STMemoryBooks_ClipReview_ProfileOverride'))}</span></label>
            </div>
            <div id="stmb-sp-editor-override-profile-container" class="world_entry_form_control" style="display:${settings.overrideProfileEnabled ? 'block' : 'none'}">
                <label for="stmb-sp-editor-override-profile-index"><h4 data-i18n="Connection Profile:">Connection Profile:</h4></label>
                <select id="stmb-sp-editor-override-profile-index" class="text_pole">${buildSidePromptProfileOptionsHtml(overrideProfileIndex)}</select>
            </div>
            <div class="info_block" data-i18n="STMemoryBooks_ClipReview_FixedContractHelp">${escapeHtml(translate('Update saves existing-Clip changes for approval. Suggest discovers new Topical Clip topics without updating existing Clips. Update and Suggest first discovers new Topical Clip topics, then performs the same update review. Automatic directly applies ordinary Clip additions and leaves Topical Clip replacements for approval. Both response contracts remain fixed for safe validation.', 'STMemoryBooks_ClipReview_FixedContractHelp'))}</div>
        </div>`;
}

function buildSidePromptEditorHtml(template = null, options = {}) {
    if (template?.specialKind === 'clipReview') return buildMemoryAssistanceEditorHtml(template);
    const mode = String(options.mode || (template ? 'edit' : 'new'));
    const contextSettings = Array.isArray(options.contextSettings) ? options.contextSettings : [];
    const triggers = template?.triggers && typeof template.triggers === 'object' ? template.triggers : {};
    const settings = template?.settings && typeof template.settings === 'object' ? template.settings : {};
    const lorebook = settings?.lorebook && typeof settings.lorebook === 'object' ? settings.lorebook : {};
    const intervalEnabled = Boolean(triggers.onInterval && Number(triggers.onInterval.visibleMessages) >= 1);
    const intervalValue = intervalEnabled ? Math.max(1, Number(triggers.onInterval.visibleMessages)) : 50;
    const afterMemoryEnabled = Boolean(triggers.onAfterMemory?.enabled);
    const manualEnabled = template ? isManualSidePromptEnabled(template) : true;
    const overrideProfileEnabled = Boolean(settings.overrideProfileEnabled);
    const overrideProfileIndex = Number.isFinite(Number(settings.overrideProfileIndex))
        ? Number(settings.overrideProfileIndex)
        : Number(stmbSettings.defaultProfile ?? 0);
    const previousMemoriesCount = Number.isFinite(Number(settings.previousMemoriesCount))
        ? Math.max(0, Math.min(7, Math.trunc(Number(settings.previousMemoriesCount))))
        : 0;
    const lorebookMode = ['link', 'green', 'blue'].includes(String(lorebook.constVectMode || ''))
        ? String(lorebook.constVectMode)
        : 'link';
    const lorebookPosition = Number.isFinite(Number(lorebook.position)) ? Number(lorebook.position) : 0;
    const manualOrder = String(lorebook.orderMode || 'auto') === 'manual';
    const orderValue = Number.isFinite(Number(lorebook.orderValue)) ? Number(lorebook.orderValue) : 100;

    return `
        <div class="stmb-sideprompt-editor-popup" style="max-height: min(72vh, 900px); overflow-y: auto; padding-right: 6px; contain: layout paint;">
            <h3>${mode === 'new' ? 'New Side Prompt' : 'Edit Side Prompt'}</h3>
            ${template?.key ? `<div class="world_entry_form_control"><small class="opacity50p">Key: <code>${escapeHtml(template.key)}</code></small></div>` : ''}
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-name">
                    <h4 data-i18n="Name:">Name:</h4>
                    <input id="stmb-sp-editor-name" class="text_pole" value="${escapeHtml(String(template?.name || ''))}" placeholder="${template ? '' : 'My Side Prompt'}">
                </label>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-enabled" ${template?.enabled ? 'checked' : ''}> <span data-i18n="Enabled">Enabled</span></label>
            </div>
            <div class="world_entry_form_control">
                <h4 data-i18n="Triggers:">Triggers:</h4>
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-trigger-interval" ${intervalEnabled ? 'checked' : ''}> <span data-i18n="Run on visible message interval">Run on visible message interval</span></label>
                <div id="stmb-sp-editor-interval-container" style="display:${intervalEnabled ? 'block' : 'none'}; margin-left: 28px;">
                    <label for="stmb-sp-editor-interval">
                        <h4 style="margin: 0 0 4px 0;" data-i18n="Interval (visible messages):">Interval (visible messages):</h4>
                        <input id="stmb-sp-editor-interval" type="number" min="1" step="1" class="text_pole" value="${escapeHtml(String(intervalValue))}">
                    </label>
                </div>
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-trigger-after-memory" ${afterMemoryEnabled ? 'checked' : ''}> <span data-i18n="Run automatically after memory">Run automatically after memory</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-trigger-manual" ${manualEnabled ? 'checked' : ''}> <span data-i18n="Allow manual run via /sideprompt">Allow manual run via /sideprompt</span></label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-prompt">
                    <h4 data-i18n="Prompt:">Prompt:</h4>
                    <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-sp-editor-prompt" title="Expand the editor" data-i18n="[title]Expand the editor"></i>
                    <textarea id="stmb-sp-editor-prompt" class="text_pole textarea_compact" rows="10">${escapeHtml(String(template?.prompt || ''))}</textarea>
                </label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-response-format">
                    <h4 data-i18n="Response Format (optional):">Response Format (optional):</h4>
                    <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-sp-editor-response-format" title="Expand the editor" data-i18n="[title]Expand the editor"></i>
                    <textarea id="stmb-sp-editor-response-format" class="text_pole textarea_compact" rows="6">${escapeHtml(String(template?.responseFormat || ''))}</textarea>
                </label>
            </div>
            <div class="world_entry_form_control">
                <h4 class="stmb-section-title" data-i18n="Lorebook Entry Settings">Lorebook Entry Settings</h4>
                <label for="stmb-sp-editor-title-override">
                    <h5 style="margin: 8px 0 4px 0;" data-i18n="Lorebook Entry Title Override">Lorebook Entry Title Override</h5>
                    <small class="opacity70p" data-i18n="Optional. Standard ST macros and required runtime macros are resolved here, and STMB still appends (STMB SidePrompt).">Optional. Standard ST macros and required runtime macros are resolved here, and STMB still appends (STMB SidePrompt).</small>
                    <input id="stmb-sp-editor-title-override" class="text_pole" value="${escapeHtml(String(lorebook.entryTitleOverride || ''))}" placeholder="Optional title template (e.g., NPC {{npcname}})">
                </label>
                <label for="stmb-sp-editor-keywords" class="marginTop5">
                    <h5 style="margin: 8px 0 4px 0;" data-i18n="Lorebook Entry Keywords">Lorebook Entry Keywords</h5>
                    <small class="opacity70p" data-i18n="Optional. If filled in, these keywords are applied to the upserted lorebook entry. You may only use macros already present in Prompt or Response Format.">Optional. If filled in, these keywords are applied to the upserted lorebook entry. You may only use macros already present in Prompt or Response Format.</small>
                    <input id="stmb-sp-editor-keywords" class="text_pole" value="${escapeHtml(String(lorebook.entryKeywords || ''))}" placeholder="Optional comma-separated keywords" title="You can only use ST standard macros or macros already defined in Prompt or Response Format." data-i18n="[title]You can only use ST standard macros or macros already defined in Prompt or Response Format.;[placeholder]Optional comma-separated keywords">
                </label>
            </div>
            ${buildSidePromptLorebookTargetHtml(template)}
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-save-all-versions" ${template?.settings?.saveAllVersions === true ? 'checked' : ''}> <span data-i18n="Save all versions">Save all versions</span></label>
                <small class="opacity70p" data-i18n="Requires Enable sideprompt versioning in the Side Prompt Manager. Older versions are kept disabled.">Requires Enable sideprompt versioning in the Side Prompt Manager. Older versions are kept disabled.</small>
            </div>
            <div class="world_entry_form_control">
                <div class="flex-container" style="gap:12px; flex-wrap: wrap;">
                    <label>
                        <h5 style="margin: 0 0 4px 0;" data-i18n="Activation Mode">Activation Mode</h5>
                        <select id="stmb-sp-editor-lorebook-mode" class="text_pole">
                            <option value="link" ${lorebookMode === 'link' ? 'selected' : ''} data-i18n="Vectorized">Vectorized</option>
                            <option value="green" ${lorebookMode === 'green' ? 'selected' : ''} data-i18n="Normal">Normal</option>
                            <option value="blue" ${lorebookMode === 'blue' ? 'selected' : ''} data-i18n="Constant">Constant</option>
                        </select>
                    </label>
                    <label>
                        <h5 style="margin: 0 0 4px 0;" data-i18n="Insertion Position:">Insertion Position:</h5>
                        <select id="stmb-sp-editor-lorebook-position" class="text_pole">
                            <option value="0" ${lorebookPosition === 0 ? 'selected' : ''} data-i18n="↑Char">↑Char</option>
                            <option value="1" ${lorebookPosition === 1 ? 'selected' : ''} data-i18n="↓Char">↓Char</option>
                            <option value="5" ${lorebookPosition === 5 ? 'selected' : ''} data-i18n="↑EM">↑EM</option>
                            <option value="6" ${lorebookPosition === 6 ? 'selected' : ''} data-i18n="↓EM">↓EM</option>
                            <option value="2" ${lorebookPosition === 2 ? 'selected' : ''} data-i18n="↑AN">↑AN</option>
                            <option value="3" ${lorebookPosition === 3 ? 'selected' : ''} data-i18n="↓AN">↓AN</option>
                            <option value="7" ${lorebookPosition === 7 ? 'selected' : ''} data-i18n="Outlet">Outlet</option>
                        </select>
                        <div id="stmb-sp-editor-outlet-container" style="display:${lorebookPosition === 7 ? 'block' : 'none'}; margin-top: 8px;">
                            <label for="stmb-sp-editor-outlet-name">
                                <h5 style="margin: 0 0 4px 0;" data-i18n="Outlet Name:">Outlet Name:</h5>
                                <input id="stmb-sp-editor-outlet-name" class="text_pole" value="${escapeHtml(String(lorebook.outletName || ''))}" placeholder="Outlet name" data-i18n="[placeholder]Outlet name">
                            </label>
                        </div>
                    </label>
                </div>
            </div>
            <div class="world_entry_form_control">
                <h5 data-i18n="Insertion Order:">Insertion Order:</h5>
                <label class="radio_label"><input type="radio" name="stmb-sp-editor-order-mode" id="stmb-sp-editor-order-auto" value="auto" ${manualOrder ? '' : 'checked'}> <span data-i18n="Auto (uses memory #)">Auto (uses memory #)</span></label>
                <label class="radio_label"><input type="radio" name="stmb-sp-editor-order-mode" id="stmb-sp-editor-order-manual" value="manual" ${manualOrder ? 'checked' : ''}> <span data-i18n="Manual">Manual</span></label>
            </div>
            <div id="stmb-sp-editor-order-value-container" class="world_entry_form_control" style="display:${manualOrder ? 'block' : 'none'}">
                <label for="stmb-sp-editor-order-value">
                    <h5 data-i18n="Order Value:">Order Value:</h5>
                    <input id="stmb-sp-editor-order-value" type="number" step="1" class="text_pole" value="${escapeHtml(String(orderValue))}">
                </label>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-prevent-recursion" ${lorebook.preventRecursion !== false ? 'checked' : ''}> <span data-i18n="Prevent Recursion">Prevent Recursion</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-delay-recursion" ${lorebook.delayUntilRecursion ? 'checked' : ''}> <span data-i18n="Delay Until Recursion">Delay Until Recursion</span></label>
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-ignore-budget" ${lorebook.ignoreBudget ? 'checked' : ''}> <span data-i18n="Ignore Budget">Ignore Budget</span></label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-previous-memories">
                    <h5 data-i18n="Previous memories for context:">Previous memories for context:</h5>
                    <input id="stmb-sp-editor-previous-memories" type="number" min="0" max="7" step="1" class="text_pole" value="${escapeHtml(String(previousMemoriesCount))}">
                </label>
                <small class="opacity70p" data-i18n="Number of previous memory entries to include before scene text (0 = none).">Number of previous memory entries to include before scene text (0 = none).</small>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-sp-editor-additional-context">
                    <h5 data-i18n="Additional Context Source:">Additional Context Source:</h5>
                    <select id="stmb-sp-editor-additional-context" class="text_pole">
                        ${buildAdditionalContextSourceOptionsHtml(contextSettings, settings.additionalContext)}
                    </select>
                </label>
            </div>
            <div class="world_entry_form_control">
                <h5 data-i18n="Overrides:">Overrides:</h5>
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-editor-override-profile-enabled" ${overrideProfileEnabled ? 'checked' : ''}> <span data-i18n="Override default memory profile">Override default memory profile</span></label>
            </div>
            <div id="stmb-sp-editor-override-profile-container" class="world_entry_form_control" style="display:${overrideProfileEnabled ? 'block' : 'none'}">
                <label for="stmb-sp-editor-override-profile-index">
                    <h4 data-i18n="Connection Profile:">Connection Profile:</h4>
                    <select id="stmb-sp-editor-override-profile-index" class="text_pole">
                        ${buildSidePromptProfileOptionsHtml(overrideProfileIndex)}
                    </select>
                </label>
            </div>
        </div>
    `;
}

function attachSidePromptEditorHandlers(dialog) {
    if (!dialog) {
        return;
    }

    const intervalCheckbox = dialog.querySelector('#stmb-sp-editor-trigger-interval');
    const intervalContainer = dialog.querySelector('#stmb-sp-editor-interval-container');
    intervalCheckbox?.addEventListener('change', () => {
        if (intervalContainer) {
            intervalContainer.style.display = intervalCheckbox.checked ? 'block' : 'none';
        }
        if (intervalCheckbox.checked) {
            dialog.querySelector('#stmb-sp-editor-interval')?.focus();
        }
    });

    const overrideCheckbox = dialog.querySelector('#stmb-sp-editor-override-profile-enabled');
    const overrideContainer = dialog.querySelector('#stmb-sp-editor-override-profile-container');
    overrideCheckbox?.addEventListener('change', () => {
        if (overrideContainer) {
            overrideContainer.style.display = overrideCheckbox.checked ? 'block' : 'none';
        }
    });

    const positionSelect = dialog.querySelector('#stmb-sp-editor-lorebook-position');
    const outletContainer = dialog.querySelector('#stmb-sp-editor-outlet-container');
    positionSelect?.addEventListener('change', () => {
        if (outletContainer) {
            outletContainer.style.display = positionSelect.value === '7' ? 'block' : 'none';
        }
    });

    const orderAuto = dialog.querySelector('#stmb-sp-editor-order-auto');
    const orderManual = dialog.querySelector('#stmb-sp-editor-order-manual');
    const orderValueContainer = dialog.querySelector('#stmb-sp-editor-order-value-container');
    const syncOrderVisibility = () => {
        if (orderValueContainer) {
            orderValueContainer.style.display = orderManual?.checked ? 'block' : 'none';
        }
    };
    orderAuto?.addEventListener('change', syncOrderVisibility);
    orderManual?.addEventListener('change', syncOrderVisibility);
}

async function readSidePromptEditorPayload(dialog, template = null) {
    const prompt = String(dialog?.querySelector('#stmb-sp-editor-prompt')?.value || '').trim();
    if (!prompt) {
        throw new Error('Prompt cannot be empty');
    }

    if (template?.specialKind === 'clipReview') {
        const suggestionsPrompt = String(dialog?.querySelector('#stmb-sp-editor-suggestions-prompt')?.value || '').trim();
        if (!suggestionsPrompt) throw new Error(translate('The topic suggestions prompt cannot be empty.', 'STMemoryBooks_ClipSuggestions_PromptEmpty'));
        const overrideProfileEnabled = Boolean(dialog?.querySelector('#stmb-sp-editor-override-profile-enabled')?.checked);
        const settings = {
            ...(template.settings || {}),
            suggestionsPrompt,
            overrideProfileEnabled,
        };
        if (overrideProfileEnabled) settings.overrideProfileIndex = Number(dialog?.querySelector('#stmb-sp-editor-override-profile-index')?.value || stmbSettings.defaultProfile || 0);
        else delete settings.overrideProfileIndex;
        return {
            payload: {
                key: CLIP_REVIEW_TEMPLATE_KEY,
                name: 'Memory Assistance',
                enabled: false,
                specialKind: 'clipReview',
                prompt,
                responseFormat: '',
                settings,
                triggers: {},
            },
            strippedAutoTriggers: [],
            targetOverride: null,
        };
    }

    const name = String(dialog?.querySelector('#stmb-sp-editor-name')?.value || '').trim();
    const responseFormat = String(dialog?.querySelector('#stmb-sp-editor-response-format')?.value || '').trim();
    const titleOverride = String(dialog?.querySelector('#stmb-sp-editor-title-override')?.value || '').trim();
    const keywords = String(dialog?.querySelector('#stmb-sp-editor-keywords')?.value || '').trim();
    if (!validateSidePromptKeywordsMacroConfig({ prompt, responseFormat, keywordsTemplate: keywords }).ok) {
        throw new Error('Invalid lorebook entry keywords');
    }
    const intervalRequested = Boolean(dialog?.querySelector('#stmb-sp-editor-trigger-interval')?.checked);
    const afterMemoryRequested = Boolean(dialog?.querySelector('#stmb-sp-editor-trigger-after-memory')?.checked);
    const validation = validateSidePromptRuntimeMacroTriggerConfig({
        name: name || template?.name || 'Untitled Side Prompt',
        prompt,
        responseFormat,
        titleOverride,
        intervalOn: intervalRequested,
        afterOn: afterMemoryRequested,
    });
    const runtimeMacros = validation.runtimeMacros;

    const triggers = {};
    const allowAutoTriggers = runtimeMacros.length === 0;
    if (intervalRequested && allowAutoTriggers) {
        const intervalValue = Math.max(1, Number(dialog?.querySelector('#stmb-sp-editor-interval')?.value || 50));
        triggers.onInterval = { visibleMessages: intervalValue };
    }
    if (afterMemoryRequested && allowAutoTriggers) {
        triggers.onAfterMemory = { enabled: true };
    }
    if (dialog?.querySelector('#stmb-sp-editor-trigger-manual')?.checked || runtimeMacros.length > 0) {
        triggers.commands = ['sideprompt'];
    }

    const previousMemoriesCount = Math.max(0, Math.min(7, Math.trunc(Number(dialog?.querySelector('#stmb-sp-editor-previous-memories')?.value || 0))));
    const position = Number(dialog?.querySelector('#stmb-sp-editor-lorebook-position')?.value || 0);
    const manualOrder = Boolean(dialog?.querySelector('#stmb-sp-editor-order-manual')?.checked);
    const orderValue = Number(dialog?.querySelector('#stmb-sp-editor-order-value')?.value || 100);
    const targetSelect = dialog?.querySelector('#stmb-sp-editor-lorebook-target');
    const selectedTarget = String(targetSelect?.value || '__memory__').trim() || '__memory__';
    const originalTarget = String(targetSelect?.dataset?.originalValue || '__memory__').trim() || '__memory__';
    const targetChanged = selectedTarget !== originalTarget;
    const targetScope = targetChanged ? await promptSidePromptLorebookTargetScope() : null;
    if (targetChanged && !targetScope) {
        throw new Error('__STMB_TARGET_SCOPE_CANCELLED__');
    }
    const selectedTargetName = selectedTarget === '__memory__' ? '' : selectedTarget;
    const existingLorebook = template?.settings?.lorebook && typeof template.settings.lorebook === 'object'
        ? template.settings.lorebook
        : {};
    let targetLorebookName = String(existingLorebook.targetLorebookName || '').trim();
    if (targetChanged && targetScope === 'template') {
        targetLorebookName = selectedTargetName;
    }
    const lorebook = {
        constVectMode: String(dialog?.querySelector('#stmb-sp-editor-lorebook-mode')?.value || 'link'),
        position: Number.isFinite(position) ? position : 0,
        orderMode: manualOrder ? 'manual' : 'auto',
        orderValue: Number.isFinite(orderValue) ? orderValue : 100,
        preventRecursion: Boolean(dialog?.querySelector('#stmb-sp-editor-prevent-recursion')?.checked),
        delayUntilRecursion: Boolean(dialog?.querySelector('#stmb-sp-editor-delay-recursion')?.checked),
        ignoreBudget: Boolean(dialog?.querySelector('#stmb-sp-editor-ignore-budget')?.checked),
    };

    const outletName = String(dialog?.querySelector('#stmb-sp-editor-outlet-name')?.value || '').trim();
    if (position === 7 && !outletName) {
        throw new Error('Outlet Name is required when Insertion Position is Outlet');
    }
    if (position === 7 && outletName) {
        lorebook.outletName = outletName;
    }
    if (titleOverride) {
        lorebook.entryTitleOverride = titleOverride;
    }
    if (keywords) {
        lorebook.entryKeywords = keywords;
    }
    if (targetLorebookName) {
        lorebook.targetLorebookName = targetLorebookName;
    }

    const settings = {
        ...(template?.settings || {}),
        saveAllVersions: Boolean(dialog?.querySelector('#stmb-sp-editor-save-all-versions')?.checked),
        previousMemoriesCount,
        additionalContext: readAdditionalContextSourceSetting(dialog?.querySelector('#stmb-sp-editor-additional-context')),
        overrideProfileEnabled: Boolean(dialog?.querySelector('#stmb-sp-editor-override-profile-enabled')?.checked),
        lorebook,
    };
    if (settings.overrideProfileEnabled) {
        settings.overrideProfileIndex = Number(dialog?.querySelector('#stmb-sp-editor-override-profile-index')?.value || stmbSettings.defaultProfile || 0);
    } else {
        delete settings.overrideProfileIndex;
    }

    return {
        payload: {
            key: template?.key,
            name,
            enabled: Boolean(dialog?.querySelector('#stmb-sp-editor-enabled')?.checked),
            prompt,
            responseFormat,
            settings,
            triggers,
        },
        strippedAutoTriggers: validation.strippedAutoTriggers,
        targetOverride: targetChanged
            ? {
                scope: targetScope,
                value: selectedTarget,
            }
            : null,
    };
}

async function openSidePromptEditorPopup({ templateKey = null } = {}) {
    const template = templateKey ? await getTemplate(templateKey) : null;
    if (templateKey && !template) {
        throw new Error(`Template "${templateKey}" not found`);
    }

    let contextSettings = [];
    try {
        contextSettings = (await listStmbContextSettings()).settings || [];
    } catch (error) {
        console.warn('STMB context settings list failed for side prompt editor', error);
    }

    const popup = new Popup(DOMPurify.sanitize(buildSidePromptEditorHtml(template, {
        mode: template ? 'edit' : 'new',
        contextSettings,
    })), POPUP_TYPE.TEXT, '', withGoBackButton({
        okButton: template ? translate('Save') : translate('Create'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: false,
        onClosing: async popupInstance => {
            if (popupInstance?.result !== POPUP_RESULT.AFFIRMATIVE) {
                return true;
            }

            try {
                const { payload, strippedAutoTriggers, targetOverride } = await readSidePromptEditorPayload(popupInstance.dlg, template);
                const savedKey = await upsertTemplate(payload);
                if (targetOverride?.scope === 'chat') {
                    setChatSidePromptLorebookOverride(savedKey, targetOverride.value);
                } else if (targetOverride?.scope === 'template') {
                    setChatSidePromptLorebookOverride(savedKey, '');
                }
                popupInstance.stmbSavedKey = savedKey;
                popupInstance.stmbStrippedAutoTriggers = strippedAutoTriggers;
                await refreshSidePromptCache();
                window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                if (!template && payload.name.trim() === '') {
                    toastr.info(translate('No name provided. Using "Untitled Side Prompt".'), 'STMB');
                }
                if (template && payload.name.trim() === '') {
                    toastr.info(translate('Name was empty. Keeping previous name.'), 'STMB');
                }
                return true;
            } catch (error) {
                if (error?.message === '__STMB_TARGET_SCOPE_CANCELLED__') {
                    return false;
                }
                toastr.error(error?.message || 'Failed to save side prompt', 'STMB');
                return false;
            }
        },
    }));

    attachSidePromptEditorHandlers(popup.dlg);
    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return null;
    }

    return popup.stmbSavedKey || null;
}

async function showSidePromptManagerPopup({ onChange = null } = {}) {
    let selectedTemplateKey = null;
    const parsedMaxConcurrent = Number(stmbSettings?.moduleSettings?.sidePromptsMaxConcurrent ?? 1);
    const maxConcurrent = Number.isFinite(parsedMaxConcurrent)
        ? Math.max(1, Math.min(10, Math.trunc(parsedMaxConcurrent)))
        : 1;
    const popup = new Popup(DOMPurify.sanitize(`
        <div class="stmb-sideprompt-manager-popup">
            <h3 data-i18n="Trackers & Side Prompts">Trackers & Side Prompts</h3>
            <div class="world_entry_form_control">
                <p data-i18n="Create and manage side prompts for trackers and other behind-the-scenes functions.">Create and manage side prompts for trackers and other behind-the-scenes functions.</p>
            </div>
            <div id="stmb-sp-set-controls"></div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input type="checkbox" id="stmb-sp-versioning-enabled" ${stmbSettings?.moduleSettings?.sidePromptVersioningEnabled === true ? 'checked' : ''}> <span data-i18n="Enable sideprompt versioning">Enable sideprompt versioning</span></label>
                <small class="opacity70p" data-i18n="STMemoryBooks_SidePromptVersioningHelp">Check this box to enable individual sideprompt versioning settings. If this box is unchecked, no new versions will be created; existing version history is retained and the latest output is updated.</small>
            </div>
            <div class="world_entry_form_control">
                <input type="text" id="stmb-sp-search" class="text_pole" placeholder="Search side prompts..." aria-label="Search side prompts" data-i18n="[placeholder]Search side prompts...;[aria-label]Search side prompts">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-sp-max-concurrent"><h4 data-i18n="How many concurrent prompts to run at once">How many concurrent prompts to run at once</h4></label>
                <input type="number" id="stmb-sp-max-concurrent" class="text_pole" min="1" max="10" step="1" value="${escapeHtml(String(maxConcurrent))}">
                <small class="opacity70p" data-i18n="Range 1-10. Defaults to 1.">Range 1-10. Defaults to 1.</small>
            </div>
            <div id="stmb-sp-list" class="padding10 marginBot10" style="max-height: 400px; overflow-y: auto;"></div>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                <button type="button" class="menu_button whitespacenowrap" data-stmb-prompt-order data-i18n="Advanced">${escapeHtml(translate('Advanced'))}</button>
                <button id="stmb-sp-new" class="menu_button whitespacenowrap" data-i18n="New">New</button>
                <button id="stmb-sp-export" class="menu_button whitespacenowrap" data-i18n="Export JSON">Export JSON</button>
                <button id="stmb-sp-import" class="menu_button whitespacenowrap" data-i18n="Import JSON">Import JSON</button>
                <button id="stmb-sp-compact-review" class="menu_button whitespacenowrap" data-i18n="Compaction">Compaction</button>
                <button id="stmb-sp-recreate-builtins" class="menu_button whitespacenowrap" data-i18n="Recreate Built-in Side Prompts">Recreate Built-in Side Prompts</button>
            </div>
            <input type="file" id="stmb-sp-import-file" accept=".json" style="display:none">
        </div>
    `), POPUP_TYPE.TEXT, '', withGoBackButton({
        okButton: false,
        cancelButton: translate('Close'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
    }));
    bindStmbPromptOrderButton(popup, 'sidePrompt');

    const notifyChange = async () => {
        if (typeof onChange === 'function') {
            await onChange();
        }
    };

    popup.dlg?.querySelector('#stmb-sp-search')?.addEventListener('input', async () => {
        await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
    });

    popup.dlg?.querySelector('#stmb-sp-versioning-enabled')?.addEventListener('change', async event => {
        stmbSettings.moduleSettings.sidePromptVersioningEnabled = event.target.checked;
        stmbSettings = normalizeStmbSettings(stmbSettings);
        saveSettingsDebounced();
        await notifyChange();
    });

    popup.dlg?.querySelector('#stmb-sp-max-concurrent')?.addEventListener('change', async event => {
        const target = event.target;
        const value = Math.max(1, Math.min(10, Number(target?.value || 1)));
        if (target) {
            target.value = String(value);
        }
        stmbSettings.moduleSettings.sidePromptsMaxConcurrent = value;
        stmbSettings = normalizeStmbSettings(stmbSettings);
        saveSettingsDebounced();
        await notifyChange();
    });

    popup.dlg?.addEventListener('change', async event => {
        const modeSelect = event.target?.closest?.('.stmb-sp-special-mode');
        if (!modeSelect) return;
        stmbSettings.moduleSettings.memoryAssistanceMode = String(modeSelect.value || 'off');
        stmbSettings = normalizeStmbSettings(stmbSettings);
        saveSettingsDebounced();
        await notifyChange();
    });

    popup.dlg?.addEventListener('click', async event => {
        const target = event.target;
        const promote = target.closest?.('[data-stmb-promote]');
        if (promote) {
            await changeChatDefaultControl(promote, true);
            await refreshSidePromptSetControls(popup.dlg);
            await notifyChange();
            return;
        }
        if (!(target instanceof HTMLElement)) {
            return;
        }
        if (target.closest('.stmb-sp-special-mode')) {
            return;
        }

        const setActionButton = target.closest('.stmb-sp-set-action');
        if (setActionButton) {
            const row = setActionButton.closest('tr[data-set-key]');
            const setKey = String(row?.dataset?.setKey || '');
            try {
                if (setActionButton.classList.contains('stmb-sp-set-action-edit')) {
                    const savedKey = await openSidePromptSetEditorPopup({ setKey });
                    if (!savedKey) return;
                    toastr.success(translate('Side prompt set updated successfully'), 'STMB');
                } else if (setActionButton.classList.contains('stmb-sp-set-action-duplicate')) {
                    await duplicateSet(setKey);
                    await refreshSidePromptCache();
                    window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                    toastr.success(translate('Side prompt set duplicated successfully'), 'STMB');
                } else if (setActionButton.classList.contains('stmb-sp-set-action-delete')) {
                    const set = await getSet(setKey);
                    const confirmPopup = new Popup(
                        t`<h3 data-i18n="Delete Side Prompt Set">Delete Side Prompt Set</h3><p>${t`Delete "${escapeHtml(set?.name || setKey)}"? Chats using this set will run no after-memory side prompts until a new mode is selected.`}</p>`,
                        POPUP_TYPE.CONFIRM,
                        '',
                        { okButton: translate('Delete'), cancelButton: translate('Cancel') },
                    );
                    const confirmed = await confirmPopup.show();
                    if (confirmed !== POPUP_RESULT.AFFIRMATIVE) {
                        return;
                    }
                    await removeSet(setKey);
                    if (getChatAfterMemorySetKey() === setKey) {
                        setChatAfterMemorySetKey('');
                    }
                    let clearedDefault = false;
                    for (const settingKey of ['defaultSoloSidePromptSetKey', 'defaultGroupSidePromptSetKey']) {
                        if (String(stmbSettings.moduleSettings?.[settingKey] || '').trim() === setKey) {
                            stmbSettings.moduleSettings[settingKey] = '';
                            clearedDefault = true;
                        }
                    }
                    if (clearedDefault) {
                        stmbSettings = normalizeStmbSettings(stmbSettings);
                        saveSettingsDebounced();
                    }
                    await refreshSidePromptCache();
                    window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                    toastr.success(translate('Side prompt set deleted successfully'), 'STMB');
                }
                await refreshSidePromptSetControls(popup.dlg);
                await notifyChange();
            } catch (error) {
                toastr.error(error?.message || 'Side prompt set action failed', 'STMB');
            }
            return;
        }

        if (target.closest('#stmb-sp-new-set')) {
            try {
                const savedKey = await openSidePromptSetEditorPopup({});
                if (savedKey) {
                    toastr.success(translate('Side prompt set created successfully'), 'STMB');
                    await refreshSidePromptSetControls(popup.dlg);
                    await notifyChange();
                }
            } catch (error) {
                toastr.error(error?.message || 'Failed to create side prompt set', 'STMB');
            }
            return;
        }

        const actionButton = target.closest('.stmb-sp-action');
        if (actionButton) {
            const row = actionButton.closest('tr[data-template-key]');
            selectedTemplateKey = String(row?.dataset?.templateKey || '');
            try {
                if (actionButton.classList.contains('stmb-sp-action-toggle')) {
                    if (actionButton.dataset.pending === 'true') return;
                    actionButton.dataset.pending = 'true';
                    actionButton.disabled = true;
                    const template = await getTemplate(selectedTemplateKey);
                    if (!template) throw new Error(`Template "${selectedTemplateKey}" not found`);
                    await upsertTemplate({ key: template.key, enabled: !template.enabled });
                    window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                } else if (actionButton.classList.contains('stmb-sp-action-edit')) {
                    const savedKey = await openSidePromptEditorPopup({ templateKey: selectedTemplateKey });
                    if (!savedKey) {
                        return;
                    }
                    toastr.success(translate('Side prompt updated successfully'), 'STMB');
                } else if (actionButton.classList.contains('stmb-sp-action-duplicate')) {
                    selectedTemplateKey = await duplicateTemplate(selectedTemplateKey);
                    await refreshSidePromptCache();
                    window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                    toastr.success(translate('Side prompt duplicated successfully'), 'STMB');
                } else if (actionButton.classList.contains('stmb-sp-action-reset')) {
                    const confirmed = await Popup.show.confirm(
                        translate('Reset Prompt', 'STMemoryBooks_ClipReview_ResetPrompt'),
                        translate('This resets only Memory Assistance to its built-in prompts and settings. The current mode is kept. This action cannot be undone.', 'STMemoryBooks_ClipReview_ResetWarning'),
                    );
                    if (!confirmed) return;
                    await recreateBuiltInSidePrompt(selectedTemplateKey);
                    await refreshSidePromptCache();
                    window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                    toastr.success(translate('Memory Assistance prompts reset.', 'STMemoryBooks_ClipReview_ResetSuccess'), 'STMB');
                } else if (actionButton.classList.contains('stmb-sp-action-delete')) {
                    const templateName = String(row?.querySelector('td')?.textContent || '').trim() || 'this template';
                    const confirmPopup = new Popup(
                        t`<h3 data-i18n="Delete Side Prompt">Delete Side Prompt</h3><p>${t`Are you sure you want to delete "${escapeHtml(templateName)}"?`}</p>`,
                        POPUP_TYPE.CONFIRM,
                        '',
                        { okButton: translate('Delete'), cancelButton: translate('Cancel') },
                    );
                    const confirmed = await confirmPopup.show();
                    if (confirmed !== POPUP_RESULT.AFFIRMATIVE) {
                        return;
                    }
                    await removeTemplate(selectedTemplateKey);
                    await refreshSidePromptCache();
                    window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                    selectedTemplateKey = null;
                    toastr.success(translate('Side prompt deleted successfully'), 'STMB');
                }
                await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
                await notifyChange();
            } catch (error) {
                actionButton.disabled = false;
                delete actionButton.dataset.pending;
                const message = actionButton.classList.contains('stmb-sp-action-toggle')
                    ? translate('Failed to change Side Prompt enabled state.', 'STMemoryBooks_FailedToToggleSidePrompt')
                    : error?.message || 'Side prompt manager action failed';
                toastr.error(message, 'STMB');
            }
            return;
        }

        const row = target.closest('tr[data-template-key]');
        if (row) {
            selectedTemplateKey = String(row.dataset.templateKey || '');
            await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
            return;
        }

        if (target.closest('#stmb-sp-new')) {
            try {
                selectedTemplateKey = await openSidePromptEditorPopup({});
                if (selectedTemplateKey) {
                    toastr.success(translate('Side prompt created successfully'), 'STMB');
                    await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
                    await notifyChange();
                }
            } catch (error) {
                toastr.error(error?.message || 'Failed to create side prompt', 'STMB');
            }
            return;
        }

        if (target.closest('#stmb-sp-export')) {
            try {
                const blob = new Blob([await exportSidePromptsJson()], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'stmb-side-prompts.json';
                link.click();
                URL.revokeObjectURL(url);
                toastr.success(translate('Side prompts exported successfully'), 'STMB');
            } catch (error) {
                toastr.error(error?.message || 'Failed to export side prompts', 'STMB');
            }
            return;
        }

        if (target.closest('#stmb-sp-import')) {
            popup.dlg?.querySelector('#stmb-sp-import-file')?.click();
            return;
        }

        if (target.closest('#stmb-sp-compact-review')) {
            try {
                await showStmbEntryReviewPopup({ showGoBack: true });
            } catch (error) {
                toastr.error(error?.message || 'Failed to open compaction review', 'STMB');
            }
            return;
        }

        if (target.closest('#stmb-sp-recreate-builtins')) {
            try {
                const confirmPopup = new Popup(
                    t`
                        <h3 data-i18n="Recreate Built-in Side Prompts">Recreate Built-in Side Prompts</h3>
                        <div class="info-block warning" data-i18n="This will overwrite the built-in Side Prompts with the current local defaults. Custom prompts are not touched. This action cannot be undone.">This will overwrite the built-in Side Prompts with the current local defaults. Custom prompts are not touched. This action cannot be undone.</div>
                    `,
                    POPUP_TYPE.CONFIRM,
                    '',
                    { okButton: translate('Recreate'), cancelButton: translate('Cancel') },
                );
                const confirmed = await confirmPopup.show();
                if (confirmed !== POPUP_RESULT.AFFIRMATIVE) {
                    return;
                }
                const result = await recreateBuiltInSidePrompts('overwrite');
                await refreshSidePromptCache();
                window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
                selectedTemplateKey = null;
                await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
                toastr.success(t`Recreated ${result.replaced} built-in side prompts`, 'STMB');
                await notifyChange();
            } catch (error) {
                toastr.error(error?.message || 'Failed to recreate built-in side prompts', 'STMB');
            }
        }
    });

    popup.dlg?.querySelector('#stmb-sp-import-file')?.addEventListener('change', async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) {
            return;
        }
        try {
            const result = await importSidePromptsJson(await file.text());
            await refreshSidePromptCache();
            window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
            selectedTemplateKey = null;
            await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
            await refreshSidePromptSetControls(popup.dlg);
            const setDetail = result.setsAdded
                ? `; sets: ${result.setsAdded} added${result.setsRenamed ? ` (${result.setsRenamed} renamed due to key conflicts)` : ''}`
                : '';
            toastr.success(t`Imported side prompts: ${result.added} added${result.renamed ? ` (${result.renamed} renamed due to key conflicts)` : ''}${setDetail}`, 'STMB');
            showSidePromptRuntimeMacroImportNormalizationToast(result.strippedDetails);
            await notifyChange();
        } catch (error) {
            toastr.error(error?.message ? t`Failed to import side prompts: ${error.message}` : translate('Failed to import side prompts'), 'STMB');
        }
    });

    popup.dlg?.querySelector('#stmb-sp-set-controls')?.addEventListener('change', async event => {
        const target = event.target;
        if (!(target instanceof HTMLSelectElement)) {
            return;
        }
        if (target.id === 'stmb-sp-after-memory-set-mode') {
            const value = String(target.value || '');
            try {
                await persistChatDefault('sidePromptAfterMemorySetKey', value === 'inherit' ? undefined : value === 'individual' ? '' : value.slice(4));
            } catch {
                toastr.error(translate('Chat setting could not be saved.'), 'STMB');
            }
            await refreshSidePromptSetControls(popup.dlg);
            await notifyChange();
        }
    });

    await refreshSidePromptManagerList(popup.dlg, selectedTemplateKey);
    await refreshSidePromptSetControls(popup.dlg);
    try {
        applyLocale(popup.dlg);
    } catch {
        // noop
    }
    const refreshChat = () => { void refreshSidePromptSetControls(popup.dlg); };
    eventSource.on(event_types.CHAT_CHANGED, refreshChat);
    try {
        await popup.show();
    } finally {
        eventSource.removeListener(event_types.CHAT_CHANGED, refreshChat);
    }
}

function getUniqueProfileName(name, ignoreIndex = null) {
    const base = (String(name || 'New Profile').trim().replace(/[<>:"/\\|?*]/g, '')) || 'New Profile';
    const existing = new Set((stmbSettings.profiles || [])
        .map((profile, index) => index === ignoreIndex ? null : String(profile?.name || '').trim())
        .filter(Boolean));
    if (!existing.has(base)) {
        return base;
    }

    let counter = 1;
    while (existing.has(`${base} (${counter})`)) {
        counter++;
    }
    return `${base} (${counter})`;
}

function buildProfileEditorHtml(profile, options = {}) {
    const mode = String(options.mode || 'edit');
    const isBuiltin = Boolean(profile?.isBuiltinCurrentST);
    const connection = profile?.connection && typeof profile.connection === 'object' ? profile.connection : {};
    const currentTitleFormat = String(profile?.titleFormat || stmbSettings.titleFormat || STMB_DEFAULT_TITLE_FORMAT);
    const titleFormats = Array.isArray(STMB_DEFAULT_TITLE_FORMATS) ? STMB_DEFAULT_TITLE_FORMATS : [];
    const usesCustomTitleFormat = !titleFormats.includes(currentTitleFormat);
    const presetKeys = getProfilePresetKeys();
    const selectedPreset = String(profile?.preset || 'summary');
    const orderMode = String(profile?.orderMode || 'auto');
    const position = Number(profile?.position ?? 0);
    const connectionProfileId = String(profile?.connectionProfileId || '');
    const isLegacyDirect = !isBuiltin && !connectionProfileId && !['current_st', 'connection_profile'].includes(String(connection.api || 'current_st'));
    const usesCurrentSt = isBuiltin || (!connectionProfileId && String(connection.api || 'current_st') === 'current_st');

    return `
        <div class="stmb-profile-editor-popup">
            <h3>${mode === 'new' ? 'New Profile' : 'Edit Profile'}</h3>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-name" data-i18n="Profile Name">Profile Name</label>
                <input id="stmb-profile-editor-name" class="text_pole" value="${escapeHtml(String(profile?.name || 'New Profile'))}" ${isBuiltin ? 'disabled' : ''}>
            </div>
            ${isBuiltin ? `
                <div class="world_entry_form_control opacity70p" data-i18n="This profile uses the currently active SillyTavern connection.">This profile uses the currently active SillyTavern connection.</div>
            ` : `
                <div class="world_entry_form_control">
                    <label for="stmb-profile-editor-connection-profile" data-i18n="Connection Profile">Connection Profile</label>
                    <select id="stmb-profile-editor-connection-profile" class="text_pole">
                        ${getConnectionProfileOptionsHtml(connectionProfileId)}
                    </select>
                    ${isLegacyDirect ? '<small id="stmb-profile-editor-legacy-warning" class="warning" data-i18n="This legacy profile remains usable. Select a connection profile to rebind it.">This legacy profile remains usable. Select a connection profile to rebind it.</small>' : ''}
                    ${usesCurrentSt ? '<small data-i18n="This saved profile uses the currently active SillyTavern connection. Select a connection profile to rebind it.">This saved profile uses the currently active SillyTavern connection. Select a connection profile to rebind it.</small>' : ''}
                </div>
            `}
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input id="stmb-profile-editor-skip-structured-output" type="checkbox" ${profile?.skipStructuredOutput ? 'checked' : ''}> <span data-i18n="Skip structured-output and use plain-text completion">Skip structured-output and use plain-text completion</span></label>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input id="stmb-profile-editor-streaming" type="checkbox" ${profile?.streaming ? 'checked' : ''}> <span data-i18n="Streaming">Streaming</span></label>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input id="stmb-profile-editor-skip-caching" type="checkbox" ${profile?.skipCaching !== false ? 'checked' : ''}> <span data-i18n="Skip caching">Skip caching</span></label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-model" data-i18n="Model">Model</label>
                <input id="stmb-profile-editor-model" class="text_pole" value="${escapeHtml(String(profile?.modelOverride || connection.model || ''))}" placeholder="Optional model override" data-i18n="[placeholder]Optional model override">
                ${usesCurrentSt
        ? '<small data-i18n="Leave blank to use the current SillyTavern model.">Leave blank to use the current SillyTavern model.</small>'
        : '<small data-i18n="Leave blank to use the connection profile model.">Leave blank to use the connection profile model.</small>'}
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-temperature" data-i18n="Temperature">Temperature</label>
                <input id="stmb-profile-editor-temperature" type="number" min="0" max="2" step="0.1" class="text_pole" value="${profile?.temperatureOverride !== null && profile?.temperatureOverride !== undefined ? escapeHtml(String(profile.temperatureOverride)) : (connection.temperature !== undefined ? escapeHtml(String(connection.temperature)) : '')}" placeholder="Optional temperature override" data-i18n="[placeholder]Optional temperature override">
                ${usesCurrentSt
        ? '<small data-i18n="Leave blank to use the current SillyTavern temperature.">Leave blank to use the current SillyTavern temperature.</small>'
        : '<small data-i18n="Leave blank to use the connection profile preset or provider default.">Leave blank to use the connection profile preset or provider default.</small>'}
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-preset" data-i18n="Memory Creation Method">Memory Creation Method</label>
                <select id="stmb-profile-editor-preset" class="text_pole">
                    ${presetKeys.map(key => `<option value="${escapeHtml(key)}" ${key === selectedPreset ? 'selected' : ''}>${escapeHtml(getSummaryPromptDisplayName(key))}</option>`).join('')}
                </select>
            </div>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap marginTop5">
                <div id="stmb-profile-editor-open-prompt-manager" class="menu_button interactable" data-i18n="Open Summary Prompt Manager">Open Summary Prompt Manager</div>
                <div id="stmb-profile-editor-refresh-presets" class="menu_button interactable" data-i18n="Refresh Presets">Refresh Presets</div>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input id="stmb-profile-editor-use-group-specific-prompts" type="checkbox" ${profile?.useGroupSpecificPrompts ? 'checked' : ''}> <span data-i18n="Use separate group and character prompts in group chats">Use separate group and character prompts in group chats</span></label>
                <small>Group lorebooks use the group prompt; single-character target lorebooks use the character prompt.</small>
            </div>
            <div id="stmb-profile-editor-group-prompt-section" class="${profile?.useGroupSpecificPrompts ? '' : 'displayNone'}">
                <div class="world_entry_form_control">
                    <label for="stmb-profile-editor-group-preset" data-i18n="Group Summary Prompt">Group Summary Prompt</label>
                    <select id="stmb-profile-editor-group-preset" class="text_pole">
                        ${presetKeys.map(key => `<option value="${escapeHtml(key)}" ${key === String(profile?.groupPreset || 'group') ? 'selected' : ''}>${escapeHtml(getSummaryPromptDisplayName(key))}</option>`).join('')}
                    </select>
                </div>
                <div class="world_entry_form_control">
                    <label for="stmb-profile-editor-character-preset" data-i18n="Character Summary Prompt">Character Summary Prompt</label>
                    <select id="stmb-profile-editor-character-preset" class="text_pole">
                        ${presetKeys.map(key => `<option value="${escapeHtml(key)}" ${key === String(profile?.characterPreset || 'char') ? 'selected' : ''}>${escapeHtml(getSummaryPromptDisplayName(key))}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-title-format-select" data-i18n="Memory Title Format">Memory Title Format</label>
                <select id="stmb-profile-editor-title-format-select" class="text_pole">
                    ${titleFormats.map(format => `<option value="${escapeHtml(format)}" ${!usesCustomTitleFormat && format === currentTitleFormat ? 'selected' : ''}>${escapeHtml(format)}</option>`).join('')}
                    <option value="custom" ${usesCustomTitleFormat ? 'selected' : ''} data-i18n="Custom Title Format...">Custom Title Format...</option>
                </select>
                <input id="stmb-profile-editor-custom-title-format" class="text_pole marginTop5 ${usesCustomTitleFormat ? '' : 'displayNone'}" value="${escapeHtml(currentTitleFormat)}" placeholder="Enter custom format" data-i18n="[placeholder]Enter custom format">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-const-vect" data-i18n="Activation Mode">Activation Mode</label>
                <select id="stmb-profile-editor-const-vect" class="text_pole">
                    <option value="link" ${String(profile?.constVectMode || 'link') === 'link' ? 'selected' : ''} data-i18n="Vectorized (Default)">Vectorized (Default)</option>
                    <option value="blue" ${String(profile?.constVectMode || 'link') === 'blue' ? 'selected' : ''} data-i18n="Constant">Constant</option>
                    <option value="green" ${String(profile?.constVectMode || 'link') === 'green' ? 'selected' : ''} data-i18n="Normal">Normal</option>
                </select>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-position" data-i18n="Insertion Position">Insertion Position</label>
                <select id="stmb-profile-editor-position" class="text_pole">
                    <option value="0" ${position === 0 ? 'selected' : ''} data-i18n="↑Char">↑Char</option>
                    <option value="1" ${position === 1 ? 'selected' : ''} data-i18n="↓Char">↓Char</option>
                    <option value="5" ${position === 5 ? 'selected' : ''} data-i18n="↑EM">↑EM</option>
                    <option value="6" ${position === 6 ? 'selected' : ''} data-i18n="↓EM">↓EM</option>
                    <option value="2" ${position === 2 ? 'selected' : ''} data-i18n="↑AN">↑AN</option>
                    <option value="3" ${position === 3 ? 'selected' : ''} data-i18n="↓AN">↓AN</option>
                    <option value="7" ${position === 7 ? 'selected' : ''} data-i18n="Outlet">Outlet</option>
                </select>
            </div>
            <div id="stmb-profile-editor-outlet-container" class="world_entry_form_control ${position === 7 ? '' : 'displayNone'}">
                <label for="stmb-profile-editor-outlet-name" data-i18n="Outlet Name">Outlet Name</label>
                <input id="stmb-profile-editor-outlet-name" class="text_pole" value="${escapeHtml(String(profile?.outletName || ''))}">
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-profile-editor-order-mode" data-i18n="Insertion Order">Insertion Order</label>
                <select id="stmb-profile-editor-order-mode" class="text_pole">
                    <option value="auto" ${orderMode === 'auto' ? 'selected' : ''} data-i18n="Auto">Auto</option>
                    <option value="reverse" ${orderMode === 'reverse' ? 'selected' : ''} data-i18n="Reverse">Reverse</option>
                    <option value="manual" ${orderMode === 'manual' ? 'selected' : ''} data-i18n="Manual">Manual</option>
                </select>
            </div>
            <div id="stmb-profile-editor-order-value-container" class="world_entry_form_control ${orderMode === 'manual' ? '' : 'displayNone'}">
                <label for="stmb-profile-editor-order-value" data-i18n="Manual Order Value">Manual Order Value</label>
                <input id="stmb-profile-editor-order-value" type="number" min="1" max="9999" step="1" class="text_pole" value="${escapeHtml(String(profile?.orderValue ?? 100))}">
            </div>
            <div id="stmb-profile-editor-reverse-start-container" class="world_entry_form_control ${orderMode === 'reverse' ? '' : 'displayNone'}">
                <label for="stmb-profile-editor-reverse-start" data-i18n="Reverse Start">Reverse Start</label>
                <input id="stmb-profile-editor-reverse-start" type="number" min="100" max="9999" step="1" class="text_pole" value="${escapeHtml(String(profile?.reverseStart ?? 9999))}">
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input id="stmb-profile-editor-prevent-recursion" type="checkbox" ${profile?.preventRecursion ? 'checked' : ''}> <span data-i18n="Prevent Recursion">Prevent Recursion</span></label>
                <label class="checkbox_label"><input id="stmb-profile-editor-delay-recursion" type="checkbox" ${profile?.delayUntilRecursion ? 'checked' : ''}> <span data-i18n="Delay Until Recursion">Delay Until Recursion</span></label>
            </div>
            <div class="world_entry_form_control">
                <label class="checkbox_label"><input id="stmb-profile-editor-convert-existing-recursion" type="checkbox" ${stmbSettings.moduleSettings?.convertExistingRecursion ? 'checked' : ''}> <span data-i18n="Also convert recursion settings on existing entries">Also convert recursion settings on existing entries</span></label>
            </div>
        </div>
    `;
}

function updateProfileEditorDynamicState(dialog) {
    if (!dialog) {
        return;
    }

    const legacyWarning = dialog.querySelector('#stmb-profile-editor-legacy-warning');
    if (legacyWarning) {
        legacyWarning.classList.toggle('displayNone', Boolean(dialog.querySelector('#stmb-profile-editor-connection-profile')?.value));
    }

    const titleFormatSelect = dialog.querySelector('#stmb-profile-editor-title-format-select');
    const customTitleInput = dialog.querySelector('#stmb-profile-editor-custom-title-format');
    const positionSelect = dialog.querySelector('#stmb-profile-editor-position');
    const outletContainer = dialog.querySelector('#stmb-profile-editor-outlet-container');
    const orderModeSelect = dialog.querySelector('#stmb-profile-editor-order-mode');
    const orderValueContainer = dialog.querySelector('#stmb-profile-editor-order-value-container');
    const reverseStartContainer = dialog.querySelector('#stmb-profile-editor-reverse-start-container');
    const useGroupSpecificPrompts = dialog.querySelector('#stmb-profile-editor-use-group-specific-prompts');
    const groupPromptSection = dialog.querySelector('#stmb-profile-editor-group-prompt-section');
    if (customTitleInput) {
        customTitleInput.classList.toggle('displayNone', titleFormatSelect?.value !== 'custom');
    }
    if (outletContainer) {
        outletContainer.classList.toggle('displayNone', String(positionSelect?.value || '0') !== '7');
    }
    if (orderValueContainer) {
        orderValueContainer.classList.toggle('displayNone', String(orderModeSelect?.value || 'auto') !== 'manual');
    }
    if (reverseStartContainer) {
        reverseStartContainer.classList.toggle('displayNone', String(orderModeSelect?.value || 'auto') !== 'reverse');
    }
    if (groupPromptSection) {
        groupPromptSection.classList.toggle('displayNone', !useGroupSpecificPrompts?.checked);
    }
}

function buildProfileFromEditor(dialog, baseProfile = null) {
    const profile = structuredClone(baseProfile || createDefaultStmbProfile());
    const isBuiltin = Boolean(baseProfile?.isBuiltinCurrentST);
    const titleFormatSelect = dialog.querySelector('#stmb-profile-editor-title-format-select');
    const titleFormat = titleFormatSelect?.value === 'custom'
        ? String(dialog.querySelector('#stmb-profile-editor-custom-title-format')?.value || '').trim()
        : String(titleFormatSelect?.value || stmbSettings.titleFormat || STMB_DEFAULT_TITLE_FORMAT).trim();

    profile.name = String(dialog.querySelector('#stmb-profile-editor-name')?.value || profile.name || 'New Profile').trim() || 'New Profile';
    profile.preset = String(dialog.querySelector('#stmb-profile-editor-preset')?.value || 'summary').trim() || 'summary';
    profile.useGroupSpecificPrompts = Boolean(dialog.querySelector('#stmb-profile-editor-use-group-specific-prompts')?.checked);
    profile.groupPreset = String(dialog.querySelector('#stmb-profile-editor-group-preset')?.value || 'group').trim() || 'group';
    profile.characterPreset = String(dialog.querySelector('#stmb-profile-editor-character-preset')?.value || 'char').trim() || 'char';
    profile.connection = profile.connection && typeof profile.connection === 'object' ? profile.connection : {};
    profile.skipStructuredOutput = Boolean(dialog.querySelector('#stmb-profile-editor-skip-structured-output')?.checked);
    profile.streaming = Boolean(dialog.querySelector('#stmb-profile-editor-streaming')?.checked);
    profile.skipCaching = Boolean(dialog.querySelector('#stmb-profile-editor-skip-caching')?.checked);

    const model = String(dialog.querySelector('#stmb-profile-editor-model')?.value || '').trim();
    const rawTemperature = String(dialog.querySelector('#stmb-profile-editor-temperature')?.value ?? '').trim();
    const temperature = rawTemperature === '' ? null : Number(rawTemperature);
    profile.modelOverride = model;
    profile.temperatureOverride = Number.isFinite(temperature) ? Math.max(0, Math.min(2, temperature)) : null;

    if (!isBuiltin) {
        const selectedConnectionProfileId = String(dialog.querySelector('#stmb-profile-editor-connection-profile')?.value || '').trim();
        const selectedConnectionProfile = selectedConnectionProfileId
            ? getSupportedConnectionProfiles().find(item => item.id === selectedConnectionProfileId)
            : null;
        applyStmbConnectionProfileSelection(profile, selectedConnectionProfileId, selectedConnectionProfile?.name);
    }

    profile.titleFormat = titleFormat || stmbSettings.titleFormat || STMB_DEFAULT_TITLE_FORMAT;
    profile.constVectMode = String(dialog.querySelector('#stmb-profile-editor-const-vect')?.value || 'link');
    profile.position = Number(dialog.querySelector('#stmb-profile-editor-position')?.value ?? 0);
    profile.outletName = String(dialog.querySelector('#stmb-profile-editor-outlet-name')?.value || '');
    profile.orderMode = String(dialog.querySelector('#stmb-profile-editor-order-mode')?.value || 'auto');
    profile.orderValue = Number(dialog.querySelector('#stmb-profile-editor-order-value')?.value ?? 100);
    profile.reverseStart = Number(dialog.querySelector('#stmb-profile-editor-reverse-start')?.value ?? 9999);
    profile.preventRecursion = Boolean(dialog.querySelector('#stmb-profile-editor-prevent-recursion')?.checked);
    profile.delayUntilRecursion = Boolean(dialog.querySelector('#stmb-profile-editor-delay-recursion')?.checked);

    if (isBuiltin) {
        profile.isBuiltinCurrentST = true;
        profile.name = 'Current SillyTavern Settings';
        profile.connection.api = 'current_st';
        profile.connectionProfileId = '';
        profile.connectionProfileName = '';
    } else {
        delete profile.isBuiltinCurrentST;
    }

    return profile;
}

function isImportableProfile(profile) {
    if (!profile || typeof profile !== 'object') {
        return false;
    }
    if (!profile.name || typeof profile.name !== 'string') {
        return false;
    }
    if (profile.connection && typeof profile.connection !== 'object') {
        return false;
    }
    return true;
}

async function openProfileEditor(profileIndex = null) {
    const isNew = profileIndex === null;
    const baseProfile = isNew
        ? {
            ...createDefaultStmbProfile(),
            name: getUniqueProfileName('New Profile'),
            isBuiltinCurrentST: false,
            connection: { api: 'connection_profile' },
            temperatureOverride: null,
        }
        : structuredClone(stmbSettings.profiles[profileIndex] || getChatMemoryProfile(stmbSettings));
    const popup = new Popup(DOMPurify.sanitize(buildProfileEditorHtml(baseProfile, { mode: isNew ? 'new' : 'edit' })), POPUP_TYPE.TEXT, '', {
        okButton: isNew ? translate('Create') : translate('Save'),
        cancelButton: translate('Cancel'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        onClosing: popupInstance => {
            if (popupInstance?.result !== POPUP_RESULT.AFFIRMATIVE) {
                return true;
            }

            const dialog = popupInstance.dlg;
            const nextProfile = buildProfileFromEditor(dialog, baseProfile);
            if (!nextProfile.name.trim()) {
                toastr.error(translate('Profile name is required'), 'STMB');
                return false;
            }
            const keepsLegacyConnection = !isNew
                && !nextProfile.connectionProfileId
                && String(nextProfile.connection?.api || '') !== 'connection_profile';
            if (!nextProfile.isBuiltinCurrentST && !nextProfile.connectionProfileId && !keepsLegacyConnection) {
                toastr.error(translate('Select a connection profile'), 'STMB');
                return false;
            }
            if (nextProfile.connectionProfileId) {
                try {
                    createConnectionProfileRequestSnapshot(nextProfile.connectionProfileId, {
                        model: nextProfile.modelOverride,
                        temperature: nextProfile.temperatureOverride,
                    });
                } catch (error) {
                    toastr.error(error?.message || translate('Connection profile is not available'), 'STMB');
                    return false;
                }
            }
            if (Number(nextProfile.position) === 7 && !String(nextProfile.outletName || '').trim()) {
                toastr.error(translate('Outlet Name is required when Insertion Position is Outlet'), 'STMB');
                return false;
            }
            return true;
        },
    });

    const handlePresetsUpdated = () => refreshProfileEditorPresetOptions(popup.dlg);
    popup.dlg?.addEventListener('change', event => {
        const target = event.target;
        if (target instanceof HTMLElement && target.matches('#stmb-profile-editor-convert-existing-recursion')) {
            stmbSettings.moduleSettings.convertExistingRecursion = target.checked;
            stmbSettings = normalizeStmbSettings(stmbSettings);
            saveSettingsDebounced();
        }
        updateProfileEditorDynamicState(popup.dlg);
    });
    popup.dlg?.addEventListener('input', () => updateProfileEditorDynamicState(popup.dlg));
    popup.dlg?.querySelector('#stmb-profile-editor-temperature')?.addEventListener('input', event => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement)) {
            return;
        }
        const value = Number.parseFloat(input.value);
        if (!Number.isNaN(value)) {
            if (value < 0) input.value = '0';
            if (value > 2) input.value = '2';
        }
    });
    popup.dlg?.querySelector('#stmb-profile-editor-model')?.addEventListener('input', event => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement)) {
            return;
        }
        input.value = input.value.replace(/[<>]/g, '');
    });
    popup.dlg?.querySelector('#stmb-profile-editor-reverse-start')?.addEventListener('input', event => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement)) {
            return;
        }
        input.value = String(input.value ?? '').replace(/[^\d]/g, '');
    });
    popup.dlg?.querySelector('#stmb-profile-editor-reverse-start')?.addEventListener('blur', event => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement)) {
            return;
        }
        const parsed = Number.parseInt(input.value, 10);
        const clamped = Number.isFinite(parsed) ? Math.max(100, Math.min(9999, Math.trunc(parsed))) : 9999;
        input.value = String(clamped);
    });
    popup.dlg?.addEventListener('click', async event => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) {
            return;
        }
        if (target.closest('#stmb-profile-editor-open-prompt-manager')) {
            await showSummaryPromptManagerPopup({
                onChange: async change => {
                    const preferredPresetKey = change?.type === 'apply' && change?.targetProfileIndex === profileIndex
                        ? change.presetKey
                        : null;
                    refreshProfileEditorPresetOptions(popup.dlg, preferredPresetKey);
                },
                targetProfileIndex: isNew ? null : profileIndex,
            });
            refreshProfileEditorPresetOptions(popup.dlg);
            return;
        }
        if (target.closest('#stmb-profile-editor-refresh-presets')) {
            refreshProfileEditorPresetOptions(popup.dlg);
            toastr.success(translate('Preset list refreshed'), 'STMB');
            return;
        }
    });
    window.addEventListener('stmb-presets-updated', handlePresetsUpdated);
    updateProfileEditorDynamicState(popup.dlg);
    refreshProfileEditorPresetOptions(popup.dlg);

    let result;
    try {
        result = await popup.show();
    } finally {
        window.removeEventListener('stmb-presets-updated', handlePresetsUpdated);
    }
    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return false;
    }

    const nextProfile = buildProfileFromEditor(popup.dlg, baseProfile);
    nextProfile.name = getUniqueProfileName(nextProfile.name, isNew ? null : profileIndex);
    if (isNew) {
        stmbSettings.profiles.push(nextProfile);
    } else {
        stmbSettings.profiles[profileIndex] = nextProfile;
    }
    stmbSettings = normalizeStmbSettings(stmbSettings);
    saveSettingsDebounced();
    return true;
}

async function deleteSelectedProfile(profileIndex) {
    if (!Number.isInteger(profileIndex) || !stmbSettings.profiles[profileIndex]) {
        return false;
    }
    if (stmbSettings.profiles.length <= 1) {
        toastr.error(translate('Cannot delete the last profile'), 'STMB');
        return false;
    }
    if (stmbSettings.profiles[profileIndex]?.isBuiltinCurrentST) {
        toastr.error(translate('Cannot delete the "Current SillyTavern Settings" profile - it is required for Memory Books to work'), 'STMB');
        return false;
    }

    const profileName = String(stmbSettings.profiles[profileIndex]?.name || 'Profile');
    const result = await Popup.show.confirm(t`Delete Profile`, t`Delete profile "${escapeHtml(profileName)}"?`);
    if (!result) {
        return false;
    }

    stmbSettings.profiles.splice(profileIndex, 1);
    if (stmbSettings.defaultProfile === profileIndex) {
        stmbSettings.defaultProfile = 0;
    } else if (stmbSettings.defaultProfile > profileIndex) {
        stmbSettings.defaultProfile -= 1;
    }
    stmbSettings = normalizeStmbSettings(stmbSettings);
    saveSettingsDebounced();
    return true;
}

function exportProfilesToFile() {
    const profiles = Array.isArray(stmbSettings.profiles)
        ? stmbSettings.profiles.map(profile => {
            const sanitizedProfile = structuredClone(profile || {});
            if (sanitizedProfile.connection && typeof sanitizedProfile.connection === 'object' && Object.hasOwn(sanitizedProfile.connection, 'apiKey')) {
                delete sanitizedProfile.connection.apiKey;
            }
            return sanitizedProfile;
        })
        : [];

    const payload = {
        profiles,
        exportDate: new Date().toISOString(),
        version: 1,
        moduleVersion: stmbSettings.migrationVersion || 1,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `stmemorybooks-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function importProfilesFromFile(file) {
    return new Promise((resolve, reject) => {
        if (!file) {
            resolve({ importedCount: 0, skippedCount: 0 });
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            try {
                const importData = JSON.parse(String(reader.result || '{}'));
                if (!Array.isArray(importData?.profiles)) {
                    throw new Error('Invalid profile data format');
                }

                const validProfiles = importData.profiles.filter(isImportableProfile);
                if (validProfiles.length === 0) {
                    throw new Error('No valid profiles found in import file');
                }

                const existingNames = stmbSettings.profiles.map(profile => String(profile?.name || '').trim());
                let importedCount = 0;
                let skippedCount = 0;
                for (const rawProfile of validProfiles) {
                    const candidateSettings = normalizeStmbSettings({
                        ...stmbSettings,
                        profiles: [...stmbSettings.profiles, rawProfile],
                        defaultProfile: stmbSettings.defaultProfile,
                    });
                    const normalizedProfile = candidateSettings.profiles[candidateSettings.profiles.length - 1];
                    if (normalizedProfile?.isBuiltinCurrentST) {
                        skippedCount++;
                        continue;
                    }
                    if (existingNames.includes(normalizedProfile.name)) {
                        skippedCount++;
                        continue;
                    }
                    normalizedProfile.name = getUniqueProfileName(normalizedProfile.name, null);
                    existingNames.push(normalizedProfile.name);
                    stmbSettings.profiles.push(normalizedProfile);
                    importedCount++;
                }

                if (importedCount > 0) {
                    stmbSettings = normalizeStmbSettings(stmbSettings);
                    saveSettingsDebounced();
                }
                resolve({ importedCount, skippedCount });
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = () => reject(new Error('Failed to read import file'));
        reader.readAsText(file);
    });
}

function refreshSettingsPopupProfileSection(dialog, currentUiConnection, selectedProfileIndex = null) {
    if (!dialog) {
        return;
    }

    const profileSelect = dialog.querySelector('#stmb-settings-profile-select');
    if (profileSelect) {
        const currentSelectedIndex = Number(profileSelect.value);
        const preferredIndex = Number.isFinite(Number(selectedProfileIndex))
            ? Number(selectedProfileIndex)
            : (Number.isFinite(currentSelectedIndex) ? currentSelectedIndex : Number(stmbSettings.defaultProfile ?? 0));
        profileSelect.innerHTML = (stmbSettings.profiles || []).map((profile, index) => (
            `<option value="${index}">${escapeHtml(getProfileDisplayName(profile))}${index === stmbSettings.defaultProfile ? ` ${translate('(Default)')}` : ''}</option>`
        )).join('');
        const maxIndex = Math.max(0, (stmbSettings.profiles?.length || 1) - 1);
        profileSelect.value = String(Math.max(0, Math.min(maxIndex, preferredIndex)));
    }

    updateSettingsPopupDynamicState(dialog, currentUiConnection);
}

function refreshProfileEditorPresetOptions(dialog, preferredSelectedValue = null) {
    if (!dialog) {
        return;
    }
    const selectors = [
        ['#stmb-profile-editor-preset', preferredSelectedValue, 'summary'],
        ['#stmb-profile-editor-group-preset', null, 'group'],
        ['#stmb-profile-editor-character-preset', null, 'char'],
    ];
    for (const [selector, preferredValue, fallback] of selectors) {
        const presetSelect = dialog.querySelector(selector);
        if (!presetSelect) continue;
        const selectedValue = String(preferredValue || presetSelect.value || fallback);
        presetSelect.innerHTML = getProfilePresetKeys().map(key => (
            `<option value="${escapeHtml(key)}" ${key === selectedValue ? 'selected' : ''}>${escapeHtml(getSummaryPromptDisplayName(key))}</option>`
        )).join('');
        presetSelect.value = Array.from(presetSelect.options).some(option => option.value === selectedValue)
            ? selectedValue
            : fallback;
    }
}

function selectSettingsPopupView(html, view = 'main') {
    const template = document.createElement('template');
    template.innerHTML = DOMPurify.sanitize(html);
    const root = template.content.querySelector('.stmb-settings-popup');
    if (!root) return template.innerHTML;
    if (view === 'main') {
        root.querySelectorAll('.stmb-settings-subsection').forEach(section => section.remove());
    } else {
        for (const child of Array.from(root.children)) {
            if (child.matches(`[data-stmb-settings-view="${CSS.escape(view)}"]`)) continue;
            if (child.tagName === 'H2') continue;
            child.remove();
        }
    }
    return template.innerHTML;
}

async function showMainEntryPopup(view = 'main', options = {}) {
    await firstRunInitArcPromptPresets(stmbSettings);
    await firstRunInitSummaryPromptPresets(stmbSettings);
    await reconcileCurrentManualGroupStloFilters();
    let sidePromptSets = [];
    if (view === 'general') {
        try {
            sidePromptSets = await listSets();
        } catch (error) {
            console.warn('STMB failed to load side prompt sets for General Settings', error);
        }
    }
    const sceneData = await getSettingsPopupSceneData();
    const currentUiConnection = await getCurrentUiConnectionInfo();
    const regexOptions = getSettingsRegexOptions();
    const popup = new Popup(selectSettingsPopupView(buildSettingsPopupHtml(sceneData, currentUiConnection, regexOptions, sidePromptSets), view), POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: translate('Close'),
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        customButtons: view === 'main' ? [
            {
                text: translate('Create Memory'),
                result: null,
                classes: ['menu_button'],
                action: async () => {
                    try {
                        const profileIndex = Number(popup.dlg?.querySelector('#stmb-settings-profile-select')?.value ?? stmbSettings.defaultProfile ?? 0);
                        await initiateMemoryCreation({ range: getCurrentSceneRange(), profileIndex });
                    } catch (error) {
                        showSlashCommandError(error?.message || 'Failed to create memory.', error);
                    }
                },
            },
            {
                text: translate('Consolidate Memories'),
                classes: ['menu_button'],
                action: async () => {
                    const initialTargetTier = Number(readSelectedValues(popup.dlg?.querySelector('#stmb-settings-auto-consolidation-target-tier')).at(0) || 1);
                    await showSummaryConsolidationPopup({ initialTargetTier, showGoBack: true });
                },
            },
            {
                text: translate('Compaction'),
                classes: ['menu_button'],
                action: async () => {
                    await showStmbEntryReviewPopup({ showGoBack: true });
                },
            },
            {
                text: translate('Pending Actions'),
                classes: ['menu_button'],
                action: showStmbPendingActions,
            },
            {
                text: translate('Topical Clip'),
                classes: ['menu_button'],
                action: async () => {
                    await showTopicalClipPopup({ showGoBack: true });
                },
            },
            {
                text: translate('Memory Assistance Suggestions', 'STMemoryBooks_ClipReview_SuggestionsTitle'),
                classes: ['menu_button'],
                action: async () => {
                    try {
                        await showClipReviewSuggestionsPopup({ showGoBack: true });
                    } catch {
                        toastr.error(translate('Failed to open Memory Assistance Suggestions', 'STMemoryBooks_ClipReview_OpenFailed'), 'STMB');
                    }
                },
            },
            {
                text: translate('Additional Context'),
                classes: ['menu_button'],
                action: async () => {
                    await showStmbContextSettingsPopup({
                        selectedKey: getChatContextSettingKey(),
                        onSelectedKeyChange: key => {
                            setChatContextSettingKey(key);
                        },
                    });
                },
            },
            {
                text: translate('Clear Scene'),
                result: null,
                classes: ['menu_button'],
                action: () => {
                    clearSceneMarkers();
                },
            },
        ] : [],
    });
    activeSettingsPopupDialog = popup.dlg ?? null;

    const persistSettings = () => {
        stmbSettings = normalizeStmbSettings(stmbSettings);
        saveSettingsDebounced();
        getMemoryReminderController().check();
        updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
    };
    const persistAutoConsolidationTargetTiers = selectElement => {
        const moduleSettings = stmbSettings.moduleSettings;
        moduleSettings.autoConsolidationTargetTiers = readSelectedValues(selectElement).map(value => Number(value)).filter(Number.isFinite);
        persistSettings();
    };

    setTimeout(() => {
        try {
            if (window.jQuery && typeof window.jQuery.fn.select2 === 'function') {
                const $parent = window.jQuery(popup.dlg);
                const $tierSelect = $parent.find('#stmb-settings-auto-consolidation-target-tier');
                $tierSelect.select2({
                    width: '100%',
                    placeholder: 'Select tiers…',
                    closeOnSelect: false,
                    dropdownParent: $parent,
                });
                $tierSelect.on('change.stmbAutoConsolidationTiers', function () {
                    persistAutoConsolidationTargetTiers(this);
                });
            }
        } catch (error) {
            console.warn('STMB auto-consolidation Select2 initialization failed', error);
        }
    }, 0);

    popup.dlg?.addEventListener('change', async event => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) {
            return;
        }

        const moduleSettings = stmbSettings.moduleSettings;
        if (target.dataset.memoryReminder) {
            const key = target.dataset.memoryReminder;
            if (!Object.hasOwn(MEMORY_REMINDER_DEFAULTS, key)) return;
            const fallback = MEMORY_REMINDER_DEFAULTS[key];
            const value = typeof fallback === 'boolean' ? target.checked : normalizeReminderInterval(target.value, fallback);
            moduleSettings[key] = value;
            if (typeof fallback !== 'boolean') target.value = String(value);
            popup.dlg.querySelectorAll(`[data-memory-reminder="${key}"]`).forEach(control => {
                if (control === target) return;
                if (typeof fallback === 'boolean') control.checked = value;
                else control.value = String(value);
            });
            persistSettings();
            return;
        }

        if (target.dataset.stmbRollback) {
            const key = target.dataset.stmbRollback;
            if (!['autoRollbackEnabled', 'autoRollbackApplyToBranches', 'autoRollbackUpdateLastProcessed', 'autoRollbackDeleteLastMemory', 'autoRollbackRestorePreviousSidePrompts'].includes(key)) return;
            moduleSettings[key] = target.checked;
            const branchToggle = popup.dlg.querySelector('[data-stmb-rollback="autoRollbackApplyToBranches"]');
            if (branchToggle) branchToggle.disabled = moduleSettings.autoRollbackEnabled !== true;
            persistSettings();
            await syncStmbRollbackPolicy();
            return;
        }
        if (target.matches('#stmb-settings-auto-summary-trigger-mode')) {
            moduleSettings.autoSummaryTriggerMode = target.value === 'tokens' ? 'tokens' : 'messages';
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-summary-token-threshold')) {
            const value = Number(target.value);
            if (!Number.isInteger(value) || value < 1 || value > 1000000) { target.reportValidity(); return; }
            moduleSettings.autoSummaryTokenThreshold = value;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-character-aware-memories')) {
            moduleSettings.characterAwareMemories = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-separate-group-side-prompts')) {
            moduleSettings.useSeparateGroupSidePrompts = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-always-use-default')) {
            moduleSettings.alwaysUseDefault = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-show-memory-previews')) {
            moduleSettings.showMemoryPreviews = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-show-consolidation-previews')) {
            moduleSettings.showConsolidationPreviews = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-show-notifications')) {
            moduleSettings.showNotifications = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-show-floating-clip-button')) {
            moduleSettings.showFloatingClipButton = target.checked;
            persistSettings();
            refreshFloatingClipButtonSetting();
            return;
        }
        if (target.matches('#stmb-settings-copy-memory-books-with-chat-copies')) {
            moduleSettings.copyMemoryBooksWithChatCopies = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-memory-boundary-mode')) {
            moduleSettings.memoryBoundaryMode = normalizeStmbMemoryBoundaryMode(target.value);
            persistSettings();
            refreshMemoryBoundaryUi();
            return;
        }
        if (target.matches('#stmb-settings-allow-scene-overlap')) {
            moduleSettings.allowSceneOverlap = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-refresh-editor')) {
            moduleSettings.refreshEditor = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-unhide-before-memory')) {
            moduleSettings.unhideBeforeMemory = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-max-tokens')) {
            const value = Number(target.value);
            moduleSettings.maxTokens = Number.isFinite(value) && value > 0 ? Math.trunc(value) : STMB_DEFAULT_MAX_TOKENS;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-token-warning-threshold')) {
            const value = Number.parseInt(target.value, 10);
            if (!Number.isFinite(value) || value < 1000 || value > 200000) {
                return;
            }
            moduleSettings.tokenWarningThreshold = value;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-default-memory-count')) {
            const value = Number(target.value);
            moduleSettings.defaultMemoryCount = normalizeMemoryContextCount(value);
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-default-solo-sideprompt-set')) {
            moduleSettings.defaultSoloSidePromptSetKey = String(target.value || '').trim();
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-default-group-sideprompt-set')) {
            moduleSettings.defaultGroupSidePromptSetKey = String(target.value || '').trim();
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-summary-order-mode')) {
            syncSummaryOrderModuleSettings(moduleSettings, { orderMode: String(target.value || 'auto').toLowerCase() });
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-summary-order-value')) {
            syncSummaryOrderModuleSettings(moduleSettings, { orderValue: Number(target.value) });
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-summary-reverse-start')) {
            syncSummaryOrderModuleSettings(moduleSettings, { reverseStart: Number(target.value) });
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-hide-mode')) {
            moduleSettings.autoHideMode = String(target.value || 'all').toLowerCase();
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-unhidden-entries-count')) {
            const value = Number.parseInt(target.value, 10);
            if (!Number.isFinite(value) || value < 0 || value > 50) {
                return;
            }
            moduleSettings.unhiddenEntriesCount = value;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-use-regex')) {
            moduleSettings.useRegex = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-regex-outgoing')) {
            moduleSettings.selectedRegexOutgoing = readSelectedValues(target);
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-regex-incoming')) {
            moduleSettings.selectedRegexIncoming = readSelectedValues(target);
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-manual-mode-enabled')) {
            if (!target.checked && getCurrentNarratorConfig().enabled) {
                target.checked = true;
                toastr.error(translate('Disable Narrator Mode before disabling Manual Lorebook Mode.'), 'STMB');
                return;
            }
            if (target.checked) {
                const state = getStmbState();
                const soloCharacter = getCurrentSoloCharacter();
                const soloLock = soloCharacter
                    ? getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, soloCharacter.characterKey)
                    : null;
                if (!String(state.manualLorebook || '').trim() && !soloLock) {
                    const chatBoundLorebook = String(chat_metadata[METADATA_KEY] || '').trim();
                    if (chatBoundLorebook && !isReservedTemplateWorldName(chatBoundLorebook)) {
                        const setupPopup = new Popup(DOMPurify.sanitize(`
                            <div class="stmb-manual-lorebook-setup">
                                <h4 data-i18n="Manual Lorebook Setup">Manual Lorebook Setup</h4>
                                <p>${t`You have a chat-bound lorebook "${escapeHtml(chatBoundLorebook)}".`}</p>
                                <p data-i18n="Would you like to use it for manual mode or select a different one?">Would you like to use it for manual mode or select a different one?</p>
                            </div>
                        `), POPUP_TYPE.TEXT, '', {
                            okButton: translate('Use Chat-bound'),
                            cancelButton: translate('Select Different'),
                        });
                        const setupResult = await setupPopup.show();
                        if (setupResult === POPUP_RESULT.AFFIRMATIVE) {
                            state.manualLorebook = chatBoundLorebook;
                            saveMetadataDebounced();
                        } else {
                            const selectedLorebook = await showLorebookPickerPopup(getManualPrimaryLorebookNames(), {
                                title: 'Select Lorebook',
                                emptyMessage: 'No existing lorebooks are available.',
                            });
                            if (!selectedLorebook) {
                                target.checked = false;
                                return;
                            }
                            state.manualLorebook = selectedLorebook;
                            saveMetadataDebounced();
                        }
                    } else {
                        const selectedLorebook = await showLorebookPickerPopup(getManualPrimaryLorebookNames(), {
                            title: 'Select Lorebook',
                            emptyMessage: 'No existing lorebooks are available.',
                        });
                        if (!selectedLorebook) {
                            target.checked = false;
                            return;
                        }
                        state.manualLorebook = selectedLorebook;
                        saveMetadataDebounced();
                    }
                }
                moduleSettings.autoCreateLorebook = false;
            }
            moduleSettings.manualModeEnabled = target.checked;
            persistSettings();
            void refreshStmbMacroCache();
            return;
        }
        if (target.matches('#stmb-settings-narrator-mode-enabled')) {
            const sceneContext = buildStmbSceneContext();
            if (sceneContext.isGroupChat || (target.checked && !moduleSettings.manualModeEnabled)) {
                target.checked = false;
                toastr.error(translate('Enable Manual Lorebook Mode before enabling Narrator Mode.'), 'STMB');
                return;
            }
            const canonical = getNarratorCanonicalLorebookName(sceneContext);
            if (target.checked && (!canonical || getLorebookStorageForRequest(canonical) !== 'user')) {
                target.checked = false;
                toastr.error(translate('Select an ordinary omniscient Memory Book before enabling Narrator Mode.'), 'STMB');
                return;
            }
            const config = getCurrentNarratorConfig(sceneContext);
            const validation = validateNarratorBindings(config, canonical, getNarratorOrdinaryLorebookNames());
            if (target.checked && !validation.valid) {
                target.checked = false;
                toastr.error(formatNarratorBindingIssue(validation.issues[0]), 'STMB');
                return;
            }
            config.enabled = target.checked;
            saveMetadataDebounced();
            popup.dlg.querySelector('#stmb-settings-manage-narrator-cast-container')?.classList.toggle('displayNone', !config.enabled);
            refreshNarratorCastDrawer();
            return;
        }
        if (target.matches('#stmb-settings-auto-accept-group-participants')) {
            moduleSettings.autoAcceptGroupParticipants = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('.stmb-manual-group-lorebook-select')) {
            const memberKey = String(target.dataset.memberKey || '').trim();
            const lorebookName = String(target.value || '').trim();
            const member = getStmbGroupMembers().find(item => item.key === memberKey);
            if (member && getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, member.avatar)) {
                toastr.warning(translate('Unlock this character before changing their manual Memory Book.'), 'STMB');
                updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
                return;
            }
            if (lorebookName && lorebookName === String(getStmbState().manualLorebook || '').trim()) {
                toastr.error(translate('A character lorebook cannot be the group Memory Book.'), 'STMB');
                target.value = '';
                return;
            }
            if (memberKey && lorebookName) {
                const bindings = getManualCharacterLorebookBindings();
                const previousLorebookName = String(bindings[memberKey] || '').trim();
                target.disabled = true;
                try {
                    await syncStmbGroupStloMetadata({
                        targets: [{
                            lorebookName,
                            storage: getLorebookStorageForRequest(lorebookName),
                            characterNames: [member?.characterFilterName].filter(Boolean),
                        }],
                    });
                    worldInfoCache.delete(lorebookName);
                    bindings[memberKey] = lorebookName;
                    saveMetadataDebounced();
                    const clearButton = popup.dlg.querySelector(`.stmb-manual-group-lorebook-clear[data-member-key="${CSS.escape(memberKey)}"]`);
                    if (clearButton) clearButton.disabled = false;
                } catch (error) {
                    target.value = previousLorebookName;
                    toastr.error(error?.message || 'Failed to update STLO character filters.', 'STMB');
                } finally {
                    target.disabled = false;
                }
                updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            }
            return;
        }
        if (target.matches('#stmb-settings-auto-create-lorebook')) {
            if (target.checked && getCurrentNarratorConfig().enabled) {
                target.checked = false;
                toastr.error(translate('Disable Narrator Mode before enabling automatic lorebook creation.'), 'STMB');
                return;
            }
            moduleSettings.autoCreateLorebook = target.checked;
            if (target.checked) {
                moduleSettings.manualModeEnabled = false;
            }
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-lorebook-name-template')) {
            moduleSettings.lorebookNameTemplate = String(target.value || '').trim();
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-summary-enabled')) {
            moduleSettings.autoSummaryEnabled = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-summary-interval')) {
            const value = Number.parseInt(target.value, 10);
            if (!Number.isFinite(value) || value < 5 || value > 200) {
                return;
            }
            moduleSettings.autoSummaryInterval = value;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-summary-buffer')) {
            const value = Number(target.value);
            moduleSettings.autoSummaryBuffer = Number.isFinite(value) ? Math.max(0, Math.min(50, Math.trunc(value))) : 0;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-consolidation-prompt-enabled')) {
            moduleSettings.autoConsolidationPromptEnabled = target.checked;
            persistSettings();
            return;
        }
        if (target.matches('#stmb-settings-auto-consolidation-target-tier')) {
            persistAutoConsolidationTargetTiers(target);
            return;
        }
        if (target.matches('#stmb-settings-title-format-select')) {
            if (target.value !== 'custom') {
                stmbSettings.titleFormat = String(target.value || STMB_DEFAULT_TITLE_FORMAT);
                persistSettings();
            } else {
                updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            }
            return;
        }
        if (target.matches('#stmb-settings-custom-title-format')) {
            stmbSettings.titleFormat = String(target.value || STMB_DEFAULT_TITLE_FORMAT);
            persistSettings();
            return;
        }
        if (target.matches('[data-stmb-chat-setting]')) {
            await changeChatDefaultControl(target, false);
            return;
        }
        if (target.matches('#stmb-settings-profile-select')) {
            updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            return;
        }
        if (target.matches('#stmb-settings-import-file')) {
            try {
                const result = await importProfilesFromFile(target.files?.[0] || null);
                target.value = '';
                if (result.importedCount > 0) {
                    refreshSettingsPopupProfileSection(popup.dlg, currentUiConnection);
                    const duplicateText = result.skippedCount > 0
                        ? ` (${result.skippedCount} duplicate${result.skippedCount === 1 ? '' : 's'} skipped)`
                        : '';
                    toastr.success(t`Imported ${result.importedCount} profile${result.importedCount === 1 ? '' : 's'}${duplicateText}`, translate('STMB profile import completed'));
                } else {
                    toastr.warning(translate('No new profiles imported - all profiles already exist'), 'STMB');
                }
            } catch (error) {
                target.value = '';
                toastr.error(error?.message || 'Failed to import profiles', 'STMB');
            }
        }
    });

    popup.dlg?.addEventListener('click', async event => {
        const target = event.target;
        const promote = target.closest?.('[data-stmb-promote]');
        if (promote) {
            await changeChatDefaultControl(promote, true);
            refreshSettingsPopupProfileSection(popup.dlg, currentUiConnection);
            return;
        }
        if (!(target instanceof HTMLElement)) {
            return;
        }

        if (target.closest('#stmb-settings-open-general-settings')) {
            await showMainEntryPopup('general');
            return;
        }
        if (target.closest('#stmb-settings-open-automatic-settings')) {
            await showMainEntryPopup('automatic');
            return;
        }

        if (target.closest('#stmb-settings-select-lorebook')) {
            const soloCharacter = getCurrentSoloCharacter();
            if (soloCharacter && getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, soloCharacter.characterKey)) {
                toastr.warning(translate('Unlock this character before changing their manual Memory Book.'), 'STMB');
                return;
            }
            const selectedLorebook = await showLorebookPickerPopup(getManualPrimaryLorebookNames(), {
                title: 'Select Lorebook',
                emptyMessage: 'No existing lorebooks are available.',
            });
            if (selectedLorebook) {
                getStmbState().manualLorebook = selectedLorebook;
                saveMetadataDebounced();
                void refreshStmbMacroCache();
                updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            }
            return;
        }

        if (target.closest('#stmb-settings-clear-lorebook')) {
            const soloCharacter = getCurrentSoloCharacter();
            if (soloCharacter && getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, soloCharacter.characterKey)) {
                toastr.warning(translate('Unlock this character before changing their manual Memory Book.'), 'STMB');
                return;
            }
            delete getStmbState().manualLorebook;
            getCurrentNarratorConfig().enabled = false;
            saveMetadataDebounced();
            void refreshStmbMacroCache();
            refreshNarratorCastDrawer();
            updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            return;
        }
        if (target.closest('#stmb-pending-operations')) { await reviewStmbOperations(); return; }
        if (target.closest('#stmb-settings-manage-narrator-cast')) {
            await showNarratorCastManager();
            updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            return;
        }
        const characterLockButton = target.closest('.stmb-character-memory-book-lock');
        if (characterLockButton) {
            const characterKey = String(characterLockButton.dataset.characterKey || '').trim();
            const characterName = String(characterLockButton.dataset.characterName || characterKey).trim();
            const selectedLorebook = String(characterLockButton.dataset.selectedLorebook || '').trim();
            const currentLock = getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, characterKey);
            if (currentLock) {
                removeCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, characterKey);
                toastr.success(formatCharacterLockText('{{characterName}} no longer has a locked Memory Book.', { characterName }), 'STMB');
            } else if (selectedLorebook && world_names.includes(selectedLorebook)) {
                setCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, characterKey, characterName, selectedLorebook);
                toastr.success(formatCharacterLockText('{{characterName}} will always use "{{lorebookName}}" as their Memory Book in manual mode.', { characterName, lorebookName: selectedLorebook }), 'STMB');
            } else {
                toastr.warning(translate('Select a valid character Memory Book before locking.'), 'STMB');
                return;
            }
            persistSettings();
            void refreshStmbMacroCache();
            return;
        }
        const groupLorebookClear = target.closest('.stmb-manual-group-lorebook-clear');
        if (groupLorebookClear) {
            const memberKey = String(groupLorebookClear.dataset.memberKey || '').trim();
            const member = getStmbGroupMembers().find(item => item.key === memberKey);
            if (member && getCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, member.avatar)) {
                toastr.warning(translate('Unlock this character before changing their manual Memory Book.'), 'STMB');
                return;
            }
            if (memberKey) {
                delete getManualCharacterLorebookBindings()[memberKey];
                saveMetadataDebounced();
                const select = popup.dlg.querySelector(`.stmb-manual-group-lorebook-select[data-member-key="${CSS.escape(memberKey)}"]`);
                if (select) select.value = '';
                groupLorebookClear.disabled = true;
                toastr.warning(translate('Character lorebook cleared. Its STLO character filter was retained; remove it in STLO if it is no longer needed.'), 'STMB');
                updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            }
            return;
        }
        if (target.closest('#stmb-settings-configure-regex')) {
            try {
                const saved = await showRegexSelectionPopup();
                if (saved) {
                    updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
                }
            } catch (error) {
                toastr.error(error?.message || 'Failed to open regex selection popup', 'STMB');
            }
            return;
        }
        if (target.closest('#stmb-settings-configure-lorebook-order-defaults')) {
            const moduleSettings = getModuleSettings();
            try {
                await openLorebookOrderingDialog('Memory Book Defaults', {
                    entries: {},
                    ...(moduleSettings.lorebookOrderDefaults
                        ? { stlo: cloneStloSettings(moduleSettings.lorebookOrderDefaults) }
                        : {}),
                }, {
                    popupTitle: 'Lorebook Order Defaults',
                    heading: 'ST Lorebook Ordering Defaults',
                    introText: 'Configure priority, order, budget, and group chat behavior for memory books that STMB auto-creates later.',
                    successMessage: 'Lorebook order defaults updated.',
                    successTitle: 'STMB',
                    onSave: async nextData => {
                        moduleSettings.lorebookOrderDefaults = cloneStloSettings(nextData?.stlo, { omitDefault: true });
                        stmbSettings = normalizeStmbSettings(stmbSettings);
                        saveSettingsDebounced();
                        updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
                    },
                });
                updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            } catch (error) {
                console.warn('STMB lorebook order defaults popup failed', error);
                toastr.error(error?.message || 'Failed to configure lorebook order defaults', 'STMB');
            }
            return;
        }
        if (target.closest('#stmb-settings-open-prompt-manager')) {
            const selectedProfileIndex = Number(popup.dlg?.querySelector('#stmb-settings-profile-select')?.value ?? stmbSettings.defaultProfile ?? 0);
            await showSummaryPromptManagerPopup({
                onChange: async () => {
                    updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
                },
                targetProfileIndex: selectedProfileIndex,
            });
            updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            return;
        }
        if (target.closest('#stmb-settings-open-arc-prompt-manager')) {
            await showArcPromptManagerPopup({
                onChange: async () => {
                    updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
                },
            });
            updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            return;
        }
        if (target.closest('#stmb-settings-open-sideprompt-manager')) {
            await showSidePromptManagerPopup({
                onChange: async () => {
                    updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
                },
            });
            updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
            return;
        }

        const selectedProfileIndex = Number(popup.dlg?.querySelector('#stmb-settings-profile-select')?.value ?? stmbSettings.defaultProfile ?? 0);
        if (target.closest('#stmb-settings-profile-set-default')) {
            stmbSettings.defaultProfile = selectedProfileIndex;
            stmbSettings = normalizeStmbSettings(stmbSettings);
            saveSettingsDebounced();
            refreshSettingsPopupProfileSection(popup.dlg, currentUiConnection, selectedProfileIndex);
            toastr.success(t`Set "${getProfileDisplayName(stmbSettings.profiles?.[selectedProfileIndex])}" as default profile`, 'STMB');
            return;
        }
        if (target.closest('#stmb-settings-profile-new')) {
            if (await openProfileEditor(null)) {
                refreshSettingsPopupProfileSection(popup.dlg, currentUiConnection, (stmbSettings.profiles?.length || 1) - 1);
                toastr.success(translate('Profile created successfully'), 'STMB');
            }
            return;
        }
        if (target.closest('#stmb-settings-profile-edit')) {
            if (await openProfileEditor(selectedProfileIndex)) {
                refreshSettingsPopupProfileSection(popup.dlg, currentUiConnection, selectedProfileIndex);
                toastr.success(translate('Profile updated successfully'), 'STMB');
            }
            return;
        }
        if (target.closest('#stmb-settings-profile-delete')) {
            if (await deleteSelectedProfile(selectedProfileIndex)) {
                refreshSettingsPopupProfileSection(popup.dlg, currentUiConnection, Math.max(0, selectedProfileIndex - 1));
                toastr.success(translate('Profile deleted successfully'), 'STMB');
            }
            return;
        }
        if (target.closest('#stmb-settings-profile-export')) {
            exportProfilesToFile();
            toastr.success(translate('Profiles exported successfully'), 'STMB');
            return;
        }
        if (target.closest('#stmb-settings-profile-import')) {
            popup.dlg?.querySelector('#stmb-settings-import-file')?.click();
        }
    });

    updateSettingsPopupDynamicState(popup.dlg, currentUiConnection);
    setTimeout(() => focusStmbSettingsControl(popup.dlg, options.focusControlId), 0);

    try {
        await popup.show();
    } finally {
        if (activeSettingsPopupDialog === popup.dlg) {
            activeSettingsPopupDialog = null;
        }
    }
}

function buildScenePopupData(compiledScene, range, estimatedTokens) {
    const startMessage = chat[range.sceneStart];
    const endMessage = chat[range.sceneEnd];
    const excerpt = message => {
        const content = String(message?.mes || '');
        return content.length > 100 ? `${content.slice(0, 100)}...` : content;
    };

    return {
        sceneStart: range.sceneStart,
        sceneEnd: range.sceneEnd,
        startExcerpt: excerpt(startMessage),
        endExcerpt: excerpt(endMessage),
        startSpeaker: String(startMessage?.name || 'Unknown'),
        endSpeaker: String(endMessage?.name || 'Unknown'),
        messageCount: compiledScene?.metadata?.messageCount ?? 0,
        estimatedTokens,
    };
}

async function getAvailableMemoryCount(lorebookName) {
    const lorebookData = await loadWorldInfo(lorebookName) || { entries: {} };
    if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
        return 0;
    }

    return identifyManagedMemoryEntries(lorebookData.entries).length;
}

/**
 * Saves the Advanced-run model and temperature choices without copying secrets.
 */
function saveAdvancedProfile(baseProfile, popupResult) {
    const sourceProfile = baseProfile || getChatMemoryProfile(stmbSettings);
    const nextProfile = {
        ...structuredClone(sourceProfile),
        name: getUniqueProfileName(popupResult.newProfileName),
        modelOverride: String(popupResult.modelOverride || sourceProfile?.modelOverride || '').trim(),
        temperatureOverride: popupResult.temperatureOverride !== null && popupResult.temperatureOverride !== undefined
            ? Math.max(0, Math.min(2, Number(popupResult.temperatureOverride)))
            : (sourceProfile?.temperatureOverride ?? null),
    };
    delete nextProfile.isBuiltinCurrentST;
    delete nextProfile.connectionSnapshot;

    stmbSettings.profiles.push(nextProfile);
    saveSettingsDebounced();
    return nextProfile;
}

/**
 * Estimates the full memory generation prompt used by warning and threshold gates.
 */
async function estimateAdvancedMemoryTokens(compiledScene, lorebookName, options = {}) {
    const rawProfileIndex = options?.profileIndex;
    const profileIndex = rawProfileIndex !== null && rawProfileIndex !== undefined && Number.isInteger(Number(rawProfileIndex))
        ? Number(rawProfileIndex)
        : null;
    const promptText = String(options?.promptText || '').trim();
    const memoryCount = normalizeMemoryContextCount(options?.memoryCount);
    const sourceProfile = options?.profile && typeof options.profile === 'object'
        ? options.profile
        : getChatMemoryProfile(stmbSettings, profileIndex);
    const effectiveProfile = structuredClone(sourceProfile);
    applyStmbGroupPolicy(effectiveProfile, null, compiledScene?.metadata?.groupPolicy || captureStmbGroupPolicy(getModuleSettings(), buildStmbSceneContext()));

    if (promptText) {
        effectiveProfile.promptText = promptText;
    }

    const requestSettings = {
        ...stmbSettings,
        moduleSettings: {
            ...(stmbSettings.moduleSettings || {}),
            defaultMemoryCount: memoryCount,
        },
    };
    const worldInfo = options?.worldInfoOverride && typeof options.worldInfoOverride === 'object'
        ? options.worldInfoOverride
        : await loadWorldInfo(lorebookName) || { entries: {} };
    let additionalContextEntries;
    if (Array.isArray(options?.additionalContextEntries)) {
        additionalContextEntries = options.additionalContextEntries;
    } else if (Object.hasOwn(options || {}, 'contextSettingKey')) {
        additionalContextEntries = await resolveAdditionalContextEntriesForKey(options.contextSettingKey, { notify: false });
    } else {
        additionalContextEntries = await resolveCurrentChatAdditionalContextEntries({ notify: false });
    }
    const finalPromptText = buildMemoryPromptText(compiledScene, effectiveProfile, worldInfo, requestSettings, additionalContextEntries);
    return await getTokenCountAsync(String(finalPromptText || ''));
}

async function showAndGetMemorySettings(compiledScene, range, lorebookName, selectedProfileIndex = null) {
    await firstRunInitSummaryPromptPresets(stmbSettings);
    const tokenThreshold = getModuleSettings().tokenWarningThreshold ?? 30000;
    const defaultMemoryCount = normalizeMemoryContextCount(getModuleSettings().defaultMemoryCount);
    const defaultProfileIndex = resolveStmbProfileIndex(stmbSettings, getPersistedStmbState(), selectedProfileIndex);
    const estimatedTokens = await estimateAdvancedMemoryTokens(compiledScene, lorebookName, {
        profileIndex: defaultProfileIndex,
        memoryCount: defaultMemoryCount,
    });
    const sceneData = buildScenePopupData(compiledScene, range, estimatedTokens);
    const shouldShowConfirmation = !getModuleSettings().alwaysUseDefault || estimatedTokens > tokenThreshold;
    const currentUiConnection = await getCurrentUiConnectionInfo();

    if (!shouldShowConfirmation) {
        const profile = getChatMemoryProfile(stmbSettings, selectedProfileIndex ?? null);
        if (!validateConnectionProfilePreflight(profile)) {
            return null;
        }
        return {
            profileSettings: buildEffectiveMemoryProfile(profile),
            summaryCount: defaultMemoryCount,
            tokenThreshold,
        };
    }

    const popupProfiles = stmbSettings.profiles.map(profile => ({
        name: getProfileDisplayName(profile),
        effectivePrompt: getEffectivePromptText(profile),
        profileModel: getProfileModelDisplay(profile),
        profileTemperature: getProfileTemperatureDisplay(profile),
    }));
    const confirmation = await showConfirmationPopup({
        ...sceneData,
        profiles: popupProfiles,
        selectedProfileIndex: defaultProfileIndex,
        currentApi: currentUiConnection.api,
        currentModel: currentUiConnection.model,
        currentTemperature: currentUiConnection.temperature,
        tokenThreshold,
        showWarning: estimatedTokens > tokenThreshold,
    });

    if (confirmation.action === 'cancel') {
        return null;
    }

    if (confirmation.action === 'settings') {
        await showMainEntryPopup();
        return null;
    }

    if (confirmation.action === 'confirm') {
        const profile = getChatMemoryProfile(stmbSettings, confirmation.profileIndex);
        if (!validateConnectionProfilePreflight(profile)) {
            return null;
        }
        return {
            profileSettings: buildEffectiveMemoryProfile(profile),
            summaryCount: defaultMemoryCount,
            tokenThreshold,
        };
    }

    const selectedProfile = getChatMemoryProfile(stmbSettings, confirmation.profileIndex);
    const advanced = await showAdvancedOptionsPopup({
        ...sceneData,
        profiles: popupProfiles,
        selectedProfileIndex: confirmation.profileIndex,
        currentApi: currentUiConnection.api,
        currentModel: currentUiConnection.model,
        currentTemperature: currentUiConnection.temperature,
        availableMemories: await getAvailableMemoryCount(lorebookName),
        defaultMemoryCount,
        modelOverride: '',
        temperatureOverride: null,
        suggestedProfileName: `${getProfileDisplayName(selectedProfile)} - Modified`,
        tokenThreshold,
        estimateTokenTotal: async popupOptions => await estimateAdvancedMemoryTokens(compiledScene, lorebookName, popupOptions),
    });

    if (advanced.action === 'cancel') {
        return null;
    }

    if (advanced.action === 'settings') {
        await showMainEntryPopup();
        return null;
    }

    const advancedSelectedProfile = getChatMemoryProfile(stmbSettings, advanced.profileIndex);
    if (advanced.action === 'save_profile') {
        if (!advanced.newProfileName) {
            throw new Error('Please enter a profile name');
        }
        const saved = saveAdvancedProfile(advancedSelectedProfile, advanced);
        toastr.success(t`Profile "${saved.name}" saved successfully`, 'STMB');
        return null;
    }
    if (advanced.action === 'save_and_confirm') {
        if (!advanced.newProfileName) {
            throw new Error('Please enter a profile name');
        }
        const saved = saveAdvancedProfile(advancedSelectedProfile, advanced);
        if (!validateConnectionProfilePreflight(saved)) {
            return null;
        }
        toastr.success(t`Profile "${saved.name}" saved successfully`, 'STMB');
        const effectiveSavedProfile = buildEffectiveMemoryProfile(saved);
        const savedPromptText = String(advanced.promptText || '').trim();
        if (savedPromptText) {
            effectiveSavedProfile.promptText = advanced.promptText;
        }
        return {
            profileSettings: effectiveSavedProfile,
            summaryCount: normalizeMemoryContextCount(advanced.memoryCount),
            tokenThreshold,
        };
    }

    const effectiveProfile = structuredClone(advancedSelectedProfile);
    const basePrompt = String(getEffectivePromptText(advancedSelectedProfile) || '').trim();
    const nextPrompt = String(advanced.promptText || '').trim();
    effectiveProfile.promptText = nextPrompt || basePrompt;
    if (String(advanced.modelOverride || '').trim()) {
        effectiveProfile.modelOverride = String(advanced.modelOverride).trim();
    }
    if (advanced.temperatureOverride !== null && advanced.temperatureOverride !== undefined) {
        effectiveProfile.temperatureOverride = advanced.temperatureOverride;
    }

    if (!validateConnectionProfilePreflight(effectiveProfile)) {
        return null;
    }

    return {
        profileSettings: effectiveProfile,
        summaryCount: normalizeMemoryContextCount(advanced.memoryCount),
        tokenThreshold,
    };
}

function getModuleSettings() {
    return stmbSettings.moduleSettings || {};
}

/** Returns the requested copy kind, or the base chat-copy mode when STMB copying is disabled. */
export function getStmbChatCopyKind(kind) {
    return resolveStmbChatCopyKind(kind, getModuleSettings());
}

/** Returns content-free lock exclusions for coordinated branch and checkpoint copying. */
export function getStmbChatCopyLockContext() {
    if (!getModuleSettings().manualModeEnabled) {
        return { soloMemoryBookLocked: false, lockedCharacterBindingKeys: [] };
    }
    const sceneContext = buildStmbSceneContext();
    if (sceneContext.isGroupChat) {
        const snapshot = getManualGroupBindingSnapshot(sceneContext);
        return {
            soloMemoryBookLocked: false,
            lockedCharacterBindingKeys: Object.keys(snapshot.locksByMemberKey || {}),
        };
    }
    if (isCurrentNarratorModeActive(sceneContext)) {
        return { soloMemoryBookLocked: false, lockedCharacterBindingKeys: [] };
    }
    return {
        soloMemoryBookLocked: Boolean(getCurrentManualLorebookResolution(sceneContext).lock),
        lockedCharacterBindingKeys: [],
    };
}

/** Returns whether the active chat metadata contains at least one STMB lorebook binding. */
export function hasStmbChatCopyBindings(metadata = chat_metadata, lockContext = getStmbChatCopyLockContext()) {
    const state = metadata?.[STMB_METADATA_KEY];
    if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
    if (state.autoRollbackPolicy?.enabled && state.autoRollbackPolicy.applyToBranches && state.autoRollbackPolicy.books?.length) return true;
    const hasValue = value => {
        if (typeof value === 'string') return Boolean(value.trim());
        if (Array.isArray(value)) return value.some(hasValue);
        if (!value || typeof value !== 'object') return false;
        return hasValue(value.lorebookName) || hasValue(value.name);
    };
    if (Object.values(state.sidePromptLorebookOverrides || {}).some(hasValue)) return true;
    if (state.narratorMode?.enabled === true && (
        hasValue(state.manualLorebook)
        || (state.narratorMode.members || []).some(member => hasValue(member?.lorebookName))
    )) return true;
    if (!lockContext.soloMemoryBookLocked && ((!hasValue(state.manualLorebook) && hasValue(metadata?.world_info)) || hasValue(state.manualLorebook))) return true;
    const lockedKeys = new Set(lockContext.lockedCharacterBindingKeys || []);
    return Object.entries(state.manualCharacterLorebooks || {}).some(([key, value]) => !lockedKeys.has(key) && hasValue(value));
}

function getPersistedStmbState() {
    const context = getContext();
    const metadata = context?.chatMetadata || chat_metadata;
    if (!metadata[STMB_METADATA_KEY] || typeof metadata[STMB_METADATA_KEY] !== 'object') {
        metadata[STMB_METADATA_KEY] = {};
    }

    return metadata[STMB_METADATA_KEY];
}

function resolveStmbStateChatKey(chatScope = null) {
    if (typeof chatScope === 'string') {
        return String(chatScope).trim() || '__stmb__';
    }

    return String(getStmbChatKey(chatScope || buildStmbSceneContext()) || '__stmb__').trim() || '__stmb__';
}

function getStmbVolatileState(chatScope = null) {
    const resolvedChatKey = resolveStmbStateChatKey(chatScope);
    if (!stmbVolatileStateByChat.has(resolvedChatKey)) {
        stmbVolatileStateByChat.set(resolvedChatKey, {});
    }
    return stmbVolatileStateByChat.get(resolvedChatKey);
}

function migrateVolatileStmbState(persistedState, volatileState) {
    let changed = false;
    for (const key of STMB_VOLATILE_STATE_KEYS) {
        if (!Object.hasOwn(volatileState, key) && Object.hasOwn(persistedState, key)) {
            volatileState[key] = structuredClone(persistedState[key]);
        }
        if (Object.hasOwn(persistedState, key)) {
            delete persistedState[key];
            changed = true;
        }
    }
    return changed;
}

function getStmbState(chatScope = null) {
    const volatileState = getStmbVolatileState(chatScope);
    if (chatScope && resolveStmbStateChatKey(chatScope) !== getCurrentPlannerChatKey()) return volatileState;
    const persistedState = getPersistedStmbState();
    if (migrateVolatileStmbState(persistedState, volatileState)) {
        saveMetadataDebounced();
    }

    return new Proxy(persistedState, {
        get(target, property, receiver) {
            if (typeof property === 'string' && STMB_VOLATILE_STATE_KEYS.has(property)) {
                return volatileState[property];
            }
            return Reflect.get(target, property, receiver);
        },
        set(target, property, value, receiver) {
            if (typeof property === 'string' && STMB_VOLATILE_STATE_KEYS.has(property)) {
                volatileState[property] = value;
                return true;
            }
            return Reflect.set(target, property, value, receiver);
        },
        deleteProperty(target, property) {
            if (typeof property === 'string' && STMB_VOLATILE_STATE_KEYS.has(property)) {
                delete volatileState[property];
                return true;
            }
            return Reflect.deleteProperty(target, property);
        },
        has(target, property) {
            if (typeof property === 'string' && STMB_VOLATILE_STATE_KEYS.has(property)) {
                return Object.hasOwn(volatileState, property);
            }
            return Reflect.has(target, property);
        },
        ownKeys(target) {
            return Array.from(new Set([
                ...Reflect.ownKeys(target),
                ...Reflect.ownKeys(volatileState),
            ]));
        },
        getOwnPropertyDescriptor(target, property) {
            if (typeof property === 'string' && STMB_VOLATILE_STATE_KEYS.has(property) && Object.hasOwn(volatileState, property)) {
                return {
                    configurable: true,
                    enumerable: true,
                    writable: true,
                    value: volatileState[property],
                };
            }
            return Reflect.getOwnPropertyDescriptor(target, property);
        },
    });
}

function getChatContextSettingKey(chatScope = null) {
    const key = String(getStmbState(chatScope).contextSettingKey || '').trim();
    return key && key !== STMB_CONTEXT_NONE_KEY ? key : STMB_CONTEXT_NONE_KEY;
}

function setChatContextSettingKey(key) {
    const normalized = String(key || '').trim();
    const state = getStmbState();
    if (!normalized || normalized === STMB_CONTEXT_NONE_KEY) {
        delete state.contextSettingKey;
    } else {
        state.contextSettingKey = normalized;
    }
    saveMetadataDebounced();
}

async function resolveCurrentChatAdditionalContextEntries(options = {}) {
    return await resolveAdditionalContextEntriesForKey(getChatContextSettingKey(), options);
}

export function loadStmbSettings(settings) {
    stmbSettings = normalizeStmbSettings(settings?.stmb_settings, settings?.extension_settings?.STMemoryBooks);
    if (JSON.stringify(settings?.stmb_settings?.profiles) !== JSON.stringify(stmbSettings.profiles)) saveSettingsDebounced();
}

export function getStmbSettings() {
    return structuredClone(stmbSettings);
}

function getSceneMarkers() {
    const state = getStmbState();
    if (!Number.isInteger(state.sceneStart)) {
        state.sceneStart = null;
    }
    if (!Number.isInteger(state.sceneEnd)) {
        state.sceneEnd = null;
    }
    return state;
}

function setSceneMarker(kind, messageId) {
    const state = getStmbState();
    const numericId = Number(messageId);
    const currentStart = Number.isInteger(state.sceneStart) ? state.sceneStart : null;
    const currentEnd = Number.isInteger(state.sceneEnd) ? state.sceneEnd : null;
    let nextStart = currentStart;
    let nextEnd = currentEnd;

    if (kind === 'sceneStart') {
        if (currentEnd !== null && currentEnd < numericId) {
            nextEnd = null;
        }
        nextStart = currentStart === numericId ? null : numericId;
    } else if (kind === 'sceneEnd') {
        if (currentStart !== null && currentStart > numericId) {
            nextStart = null;
        }
        nextEnd = currentEnd === numericId ? null : numericId;
    }

    state.sceneStart = nextStart;
    state.sceneEnd = nextEnd;
    saveMetadataDebounced();
    renderAllSceneButtons();
    refreshOpenSettingsPopupSceneState().catch(error => {
        console.warn('STMB settings popup scene refresh failed', error);
    });
}

function setSceneRange(sceneStart, sceneEnd, chatScope = null) {
    const state = getStmbState(chatScope);
    state.sceneStart = Number(sceneStart);
    state.sceneEnd = Number(sceneEnd);
    saveMetadataDebounced();
    renderAllSceneButtons();
    refreshOpenSettingsPopupSceneState().catch(error => {
        console.warn('STMB settings popup scene refresh failed', error);
    });
}

function clearSceneMarkers() {
    const state = getStmbState();
    delete state.sceneStart;
    delete state.sceneEnd;
    saveMetadataDebounced();
    renderAllSceneButtons();
    refreshOpenSettingsPopupSceneState().catch(error => {
        console.warn('STMB settings popup scene refresh failed', error);
    });
}

function getHighestProcessedMessageId() {
    const state = getStmbState();
    return Number.isInteger(state.highestMemoryProcessed) ? state.highestMemoryProcessed : null;
}

function isMemoryBoundaryDividerEnabled(mode = getModuleSettings().memoryBoundaryMode) {
    const normalized = normalizeStmbMemoryBoundaryMode(mode);
    return normalized === STMB_MEMORY_BOUNDARY_MODES.DIVIDER || normalized === STMB_MEMORY_BOUNDARY_MODES.BOTH;
}

function isMemoryBoundaryButtonEnabled(mode = getModuleSettings().memoryBoundaryMode) {
    const normalized = normalizeStmbMemoryBoundaryMode(mode);
    return power_user.show_floating_memory_boundary_button !== false
        && (normalized === STMB_MEMORY_BOUNDARY_MODES.BUTTON || normalized === STMB_MEMORY_BOUNDARY_MODES.BOTH);
}

function getMemoryBoundaryTargetId() {
    const highestProcessed = getHighestProcessedMessageId();
    if (!Number.isInteger(highestProcessed)) {
        return null;
    }

    const nextId = highestProcessed + 1;
    if (nextId >= 0 && nextId < chat.length) {
        return nextId;
    }

    if (highestProcessed >= 0 && highestProcessed < chat.length) {
        return highestProcessed;
    }

    return null;
}

function getRenderedMessageElement(messageId) {
    if (!Number.isInteger(messageId)) {
        return null;
    }
    return chatElement.find(`.mes[mesid="${messageId}"]`).get(0) || null;
}

function clearMemoryBoundaryDivider() {
    document.querySelectorAll('.stmb_memory_boundary_divider').forEach(element => element.remove());
    document.querySelectorAll('.stmb_memory_boundary_target').forEach(element => {
        element.classList.remove('stmb_memory_boundary_target');
    });
}

function refreshMemoryBoundaryDivider() {
    clearMemoryBoundaryDivider();

    if (!isMemoryBoundaryDividerEnabled()) {
        return;
    }

    const targetId = getMemoryBoundaryTargetId();
    const targetElement = getRenderedMessageElement(targetId);
    if (!targetElement) {
        return;
    }

    const divider = document.createElement('div');
    divider.classList.add('stmb_memory_boundary_divider');
    divider.textContent = translate('Memory Books boundary');
    targetElement.classList.add('stmb_memory_boundary_target');
    targetElement.prepend(divider);
}

function getFallbackFloatingJumpButtonPosition(defaultRight, defaultBottom) {
    return {
        left: window.innerWidth - FLOATING_JUMP_BUTTON_SIZE - defaultRight,
        top: window.innerHeight - FLOATING_JUMP_BUTTON_SIZE - defaultBottom,
    };
}

function getMemoryBoundaryButtonFallbackPosition() {
    return getFallbackFloatingJumpButtonPosition(MEMORY_BOUNDARY_BUTTON_DEFAULT_RIGHT, MEMORY_BOUNDARY_BUTTON_DEFAULT_BOTTOM);
}

function getChatEndButtonFallbackPosition() {
    const wandButton = document.getElementById('extensionsMenuButton');
    const wandRect = wandButton?.getBoundingClientRect();
    const hasVisibleWand = wandButton
        && !wandButton.hidden
        && getComputedStyle(wandButton).display !== 'none'
        && wandRect
        && wandRect.width > 0
        && wandRect.height > 0;

    if (!hasVisibleWand) {
        return getFallbackFloatingJumpButtonPosition(CHAT_END_BUTTON_DEFAULT_RIGHT, CHAT_END_BUTTON_DEFAULT_BOTTOM);
    }

    const rightSideLeft = wandRect.right + FLOATING_JUMP_BUTTON_WAND_GAP;
    const leftSideLeft = wandRect.left - FLOATING_JUMP_BUTTON_SIZE - FLOATING_JUMP_BUTTON_WAND_GAP;
    const left = rightSideLeft + FLOATING_JUMP_BUTTON_SIZE <= window.innerWidth - FLOATING_JUMP_BUTTON_MARGIN
        ? rightSideLeft
        : leftSideLeft;

    return {
        left,
        top: wandRect.top + ((wandRect.height - FLOATING_JUMP_BUTTON_SIZE) / 2),
    };
}

function clampFloatingJumpButtonPosition(position = {}, fallbackPosition = getFallbackFloatingJumpButtonPosition(CHAT_END_BUTTON_DEFAULT_RIGHT, CHAT_END_BUTTON_DEFAULT_BOTTOM)) {
    const maxLeft = Math.max(FLOATING_JUMP_BUTTON_MARGIN, window.innerWidth - FLOATING_JUMP_BUTTON_SIZE - FLOATING_JUMP_BUTTON_MARGIN);
    const maxTop = Math.max(FLOATING_JUMP_BUTTON_MARGIN, window.innerHeight - FLOATING_JUMP_BUTTON_SIZE - FLOATING_JUMP_BUTTON_MARGIN);
    const rawLeft = Number.isFinite(Number(position.left)) ? Number(position.left) : fallbackPosition.left;
    const rawTop = Number.isFinite(Number(position.top)) ? Number(position.top) : fallbackPosition.top;

    return {
        left: Math.round(Math.min(Math.max(rawLeft, FLOATING_JUMP_BUTTON_MARGIN), maxLeft)),
        top: Math.round(Math.min(Math.max(rawTop, FLOATING_JUMP_BUTTON_MARGIN), maxTop)),
    };
}

function getManualCharacterLorebookBindings(state = getStmbState()) {
    if (!state.manualCharacterLorebooks || typeof state.manualCharacterLorebooks !== 'object' || Array.isArray(state.manualCharacterLorebooks)) {
        state.manualCharacterLorebooks = {};
    }
    return state.manualCharacterLorebooks;
}

function getStmbGroupMembers(sceneContext = buildStmbSceneContext()) {
    return (Array.isArray(sceneContext?.groupParticipants) ? sceneContext.groupParticipants : [])
        .filter(member => member?.key && member?.characterFilterName)
        .map(member => ({
            key: String(member.key),
            avatar: String(member.avatar || member.key),
            memberId: String(member.memberId || member.avatar || member.key),
            name: String(member.name || member.key),
            characterFilterName: String(member.characterFilterName),
        }));
}

function getManualGroupBindingSnapshot(sceneContext = buildStmbSceneContext(), state = getStmbState(sceneContext)) {
    const members = structuredClone(getStmbGroupMembers(sceneContext));
    const resolved = resolveManualGroupCharacterBindings({
        manualModeEnabled: Boolean(getModuleSettings().manualModeEnabled),
        members,
        chatBindings: getManualCharacterLorebookBindings(state),
        locks: stmbSettings.characterMemoryBookLocks,
    });
    return {
        members,
        bindings: structuredClone(resolved.bindings),
        locksByMemberKey: structuredClone(resolved.locksByMemberKey),
        canonicalLorebookName: String(state.manualLorebook || '').trim(),
    };
}

/**
 * Brings one settings control into view without changing its value.
 */
function focusStmbSettingsControl(dialog, controlId) {
    const normalizedId = String(controlId || '').trim();
    if (!dialog || !normalizedId) return;
    const control = dialog.querySelector(`#${CSS.escape(normalizedId)}`);
    if (!(control instanceof HTMLElement)) return;
    const highlightTarget = control.closest('label') || control;
    highlightTarget.classList.add('stmb-setting-focus-highlight');
    control.scrollIntoView({ block: 'center', behavior: 'smooth' });
    control.focus({ preventScroll: true });
    setTimeout(() => highlightTarget.classList.remove('stmb-setting-focus-highlight'), 5000);
}

/**
 * Repairs STLO character filters from the current manual group bindings.
 */
async function reconcileCurrentManualGroupStloFilters(sceneContext = buildStmbSceneContext()) {
    if (!sceneContext?.isGroupChat || !getModuleSettings().manualModeEnabled) {
        return;
    }
    const snapshot = getManualGroupBindingSnapshot(sceneContext);
    const targets = buildStmbGroupStloReconciliationTargets({
        ...snapshot,
        availableLorebookNames: world_names,
        isReservedLorebookName: isReservedTemplateWorldName,
        getStorage: getLorebookStorageForRequest,
    });
    if (targets.length === 0) {
        return;
    }
    try {
        await syncStmbGroupStloMetadata({ targets });
        for (const target of targets) worldInfoCache.delete(target.lorebookName);
    } catch (error) {
        console.warn('STMB could not reconcile group STLO character filters', error);
        toastr.warning(
            translate('Some group lorebook character filters could not be repaired. Review the manual group lorebook assignments.'),
            'STMB',
        );
    }
}

function validateManualGroupBindingSnapshot(snapshot) {
    const members = Array.isArray(snapshot?.members) ? snapshot.members : [];
    const bindings = snapshot?.bindings && typeof snapshot.bindings === 'object' ? snapshot.bindings : {};
    const canonicalLorebookName = String(snapshot?.canonicalLorebookName || '').trim();
    if (members.length === 0) {
        throw new Error('No group members are available for manual lorebook setup.');
    }
    const issues = [];
    for (const member of members) {
        const lorebookName = String(bindings[member.key] || '').trim();
        if (!lorebookName) issues.push(`${member.name}: no lorebook selected`);
        else if (!world_names.includes(lorebookName) || isReservedTemplateWorldName(lorebookName)) {
            issues.push(snapshot?.locksByMemberKey?.[member.key]
                ? formatCharacterLockText('{{characterName}}: locked Memory Book "{{lorebookName}}" not found; unlock and repair this assignment', { characterName: member.name, lorebookName })
                : `${member.name}: "${lorebookName}" not found`);
        }
    }
    if (issues.length > 0) {
        throw new Error(`Group manual lorebooks are incomplete: ${issues.join('; ')}`);
    }
    return { members, bindings, canonicalLorebookName };
}

async function confirmGroupMemoryParticipants(compiledScene, snapshot) {
    const allNames = normalizeStmbCharacterFilterNames(snapshot.members.map(member => member.characterFilterName));
    if (allNames.length === 0) return [];

    const detectedNames = normalizeStmbCharacterFilterNames(compiledScene?.metadata?.characterFilterNames)
        .filter(name => allNames.includes(name));
    const participantPolicy = getStmbGroupParticipantConfirmationPolicy(
        detectedNames,
        allNames,
        getModuleSettings().autoAcceptGroupParticipants,
    );
    if (!participantPolicy.requiresConfirmation) return participantPolicy.selectedNames;

    const selected = new Set(participantPolicy.selectedNames);
    const rows = snapshot.members.map(member => `
        <label class="checkbox_label">
            <input type="checkbox" class="stmb-group-participant" value="${escapeHtml(member.characterFilterName)}" ${selected.has(member.characterFilterName) ? 'checked' : ''}>
            <span>${escapeHtml(member.name)}</span>
        </label>`).join('');
    const detectionWarning = participantPolicy.detectionFailed
        ? '<div class="info-block warning" data-i18n="Automatic participant detection failed for this scene. Confirm which group characters were present before proceeding.">Automatic participant detection failed for this scene. Confirm which group characters were present before proceeding.</div>'
        : '';
    const popup = new Popup(DOMPurify.sanitize(`
        <h3 data-i18n="Confirm memory participants">Confirm memory participants</h3>
        ${detectionWarning}
        <p data-i18n="Select the characters this memory applies to. If none are selected, it will apply to every group character.">Select the characters this memory applies to. If none are selected, it will apply to every group character.</p>
        <div class="world_entry_form_control flex-container flexFlowColumn stmb-group-participants-list">${rows}</div>
        ${getModuleSettings().autoAcceptGroupParticipants ? '' : '<label class="checkbox_label"><input type="checkbox" id="stmb-group-participants-auto"> <span data-i18n="Automatically accept detected participants in future">Automatically accept detected participants in future</span></label>'}
    `), POPUP_TYPE.CONFIRM, '', { okButton: translate('Save'), cancelButton: translate('Cancel') });
    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) return null;
    const chosen = Array.from(popup.dlg.querySelectorAll('.stmb-group-participant'))
        .filter(input => input.checked)
        .map(input => input.value);
    if (popup.dlg.querySelector('#stmb-group-participants-auto')?.checked) {
        getModuleSettings().autoAcceptGroupParticipants = true;
        saveSettingsDebounced();
    }
    return normalizeStmbCharacterFilterNames(chosen.length > 0 ? chosen : allNames);
}

async function prepareGroupMemoryParticipantSnapshot(compiledScene, sceneContext) {
    if (!sceneContext?.isGroupChat) return null;
    const policy = compiledScene.metadata?.groupPolicy || captureStmbGroupPolicy(getModuleSettings(), sceneContext);
    compiledScene.metadata.groupPolicy = policy;
    if (!policy.characterAware) {
        applyStmbGroupPolicy({}, compiledScene, policy);
        return { mode: 'single' };
    }
    const rawSnapshot = getManualGroupBindingSnapshot(sceneContext);
    const snapshot = getModuleSettings().manualModeEnabled
        ? validateManualGroupBindingSnapshot(rawSnapshot)
        : rawSnapshot;
    const characterFilterNames = await confirmGroupMemoryParticipants(compiledScene, snapshot);
    if (!characterFilterNames) return null;
    compiledScene.metadata = {
        ...(compiledScene.metadata || {}),
        groupName: sceneContext.groupName || compiledScene?.metadata?.groupName || '',
        stmbPromptTarget: 'group',
        characterFilterNames,
    };
    return { mode: 'group', ...snapshot, characterFilterNames };
}

async function confirmNarratorSceneParticipants(compiledScene, snapshot) {
    if (!compiledScene?.metadata?.narratorHasUntaggedMessages) return true;
    const selected = new Set([
        ...(compiledScene.metadata.narratorParticipantIds || []),
        ...(snapshot.config?.activeCastIds || []),
    ]);
    const rows = snapshot.members.filter(member => !member.retired).map(member => `
        <label class="checkbox_label"><input type="checkbox" class="stmb-narrator-participant" value="${escapeHtml(member.id)}" ${selected.has(member.id) ? 'checked' : ''}><span>${escapeHtml(member.name)}</span></label>`).join('');
    const popup = new Popup(DOMPurify.sanitize(`
        <h3>${escapeHtml(translate('Confirm Narrator scene cast'))}</h3>
        <p>${escapeHtml(translate('This scene contains messages without Narrator cast metadata. Select the characters who were present; an empty selection means canonical-only.'))}</p>
        <div class="world_entry_form_control flex-container flexFlowColumn">${rows}</div>
    `), POPUP_TYPE.CONFIRM, '', { okButton: translate('Save'), cancelButton: translate('Cancel') });
    if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return false;
    compiledScene.metadata.narratorParticipantIds = Array.from(popup.dlg.querySelectorAll('.stmb-narrator-participant:checked'))
        .map(input => input.value);
    return true;
}

async function prepareNarratorMemorySnapshot(compiledScene, sceneContext, { interactive = true } = {}) {
    if (!isCurrentNarratorModeActive(sceneContext)) return null;
    const config = structuredClone(getCurrentNarratorConfig(sceneContext));
    const canonicalLorebookName = getNarratorCanonicalLorebookName(sceneContext);
    if (!canonicalLorebookName || getLorebookStorageForRequest(canonicalLorebookName) !== 'user') {
        throw new Error(translate('Narrator Mode requires an ordinary omniscient Memory Book.'));
    }
    const availableLorebooks = getNarratorOrdinaryLorebookNames();
    const validation = validateNarratorBindings(config, canonicalLorebookName, availableLorebooks);
    if (!validation.valid) throw new Error(formatNarratorBindingIssue(validation.issues[0]));
    if (compiledScene?.metadata?.narratorHasUntaggedMessages) {
        if (!interactive) {
            throw new Error(translate('/stmb-catchup cannot process Narrator messages without cast metadata. Open the scene manually to confirm its cast.'));
        }
        if (!await confirmNarratorSceneParticipants(compiledScene, { config, members: config.members })) return null;
    }
    const participantIds = [...new Set((compiledScene?.metadata?.narratorParticipantIds || []).map(String).filter(Boolean))];
    compiledScene.metadata = {
        ...(compiledScene.metadata || {}),
        stmbPromptTarget: 'group',
        narratorParticipantIds: participantIds,
        presentCharacterNames: getNarratorParticipantNames(config, participantIds),
    };
    return {
        mode: 'narrator',
        canonicalLorebookName,
        members: config.members,
        bindings: Object.fromEntries(config.members.map(member => [member.id, member.lorebookName])),
        participantIds,
    };
}

function getFloatingButtonDeviceProfile() {
    return isMobile() ? 'mobile' : 'desktop';
}

function isValidFloatingJumpButtonPosition(position) {
    return Number.isFinite(Number(position?.left)) && Number.isFinite(Number(position?.top));
}

function getSavedFloatingJumpButtonPosition(positionKey, legacyPositionKey) {
    const moduleSettings = getModuleSettings();
    const deviceProfile = getFloatingButtonDeviceProfile();
    const profilePosition = moduleSettings.floatingButtonPositions?.[deviceProfile]?.[positionKey];

    if (isValidFloatingJumpButtonPosition(profilePosition)) {
        return profilePosition;
    }

    if (deviceProfile === 'desktop' && isValidFloatingJumpButtonPosition(moduleSettings[legacyPositionKey])) {
        return moduleSettings[legacyPositionKey];
    }

    return null;
}

function saveFloatingJumpButtonPosition(positionKey, position, getFallbackPosition) {
    const deviceProfile = getFloatingButtonDeviceProfile();
    const moduleSettings = stmbSettings.moduleSettings || {};
    const floatingButtonPositions = moduleSettings.floatingButtonPositions && typeof moduleSettings.floatingButtonPositions === 'object'
        ? moduleSettings.floatingButtonPositions
        : {};
    const profilePositions = floatingButtonPositions[deviceProfile] && typeof floatingButtonPositions[deviceProfile] === 'object'
        ? floatingButtonPositions[deviceProfile]
        : {};

    profilePositions[positionKey] = clampFloatingJumpButtonPosition(position, getFallbackPosition());
    floatingButtonPositions[deviceProfile] = profilePositions;
    moduleSettings.floatingButtonPositions = floatingButtonPositions;
    stmbSettings.moduleSettings = moduleSettings;
    stmbSettings = normalizeStmbSettings(stmbSettings);
    saveSettingsDebounced();
}

function applyFloatingJumpButtonPosition(button, savedPosition, getFallbackPosition) {
    if (!button) {
        return;
    }

    const fallbackPosition = getFallbackPosition();
    const position = clampFloatingJumpButtonPosition(savedPosition || {}, fallbackPosition);
    button.style.left = `${position.left}px`;
    button.style.top = `${position.top}px`;
}

function saveMemoryBoundaryButtonPosition(position) {
    saveFloatingJumpButtonPosition('memoryBoundary', position, getMemoryBoundaryButtonFallbackPosition);
}

function saveChatEndButtonPosition(position) {
    saveFloatingJumpButtonPosition('chatEnd', position, getChatEndButtonFallbackPosition);
}

function showNoMemoryBoundaryToast() {
    toastr.info(translate('No memories have been processed for this chat yet.'), 'STMB');
}

async function scrollToMemoryBoundaryTarget() {
    const targetId = getMemoryBoundaryTargetId();
    if (!Number.isInteger(targetId)) {
        showNoMemoryBoundaryToast();
        return;
    }

    const target = await jumpToMessageWindow(targetId);
    if (target?.length) {
        refreshMemoryBoundaryDivider();
        if (await scrollChatElementIntoView(target, 'auto')) {
            flashHighlight(target, 2000);
            return;
        }
    }

    const highestProcessed = getHighestProcessedMessageId();
    toastr.info(t`Highest memory is #${highestProcessed}. The target message could not be rendered.`, 'STMB');
}

async function scrollToChatEndTarget() {
    if (!chat.length) {
        toastr.info(translate('No chat messages are available yet.'), 'STMB');
        return;
    }

    const targetId = chat.length - 1;
    const target = await jumpToMessageWindow(targetId);
    const chatContainer = chatElement.get(0);

    if (target?.length && chatContainer instanceof HTMLElement) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        chatContainer.scrollTo({ top: chatContainer.scrollHeight, behavior: 'smooth' });
        flashHighlight(target, 2000);
        return;
    }

    toastr.info(translate('The end of chat could not be rendered.'), 'STMB');
}

function handleFloatingJumpButtonPointerMove(event) {
    if (!floatingJumpButtonDragState) {
        return;
    }

    const { button, getFallbackPosition } = floatingJumpButtonDragState;
    const position = clampFloatingJumpButtonPosition({
        left: event.clientX - floatingJumpButtonDragState.offsetX,
        top: event.clientY - floatingJumpButtonDragState.offsetY,
    }, getFallbackPosition());

    if (
        Math.abs(position.left - floatingJumpButtonDragState.startLeft) > 2 ||
        Math.abs(position.top - floatingJumpButtonDragState.startTop) > 2
    ) {
        floatingJumpButtonDragState.moved = true;
    }

    button.style.left = `${position.left}px`;
    button.style.top = `${position.top}px`;
}

function handleFloatingJumpButtonPointerUp() {
    if (!floatingJumpButtonDragState) {
        return;
    }

    const { button, moved, savePosition } = floatingJumpButtonDragState;
    const position = button
        ? {
            left: Number.parseInt(button.style.left, 10),
            top: Number.parseInt(button.style.top, 10),
        }
        : null;

    document.removeEventListener('pointermove', handleFloatingJumpButtonPointerMove);
    document.removeEventListener('pointerup', handleFloatingJumpButtonPointerUp);
    document.removeEventListener('pointercancel', handleFloatingJumpButtonPointerUp);
    floatingJumpButtonDragState = null;
    if (!button || !position) {
        return;
    }

    savePosition(position);

    if (moved) {
        button.dataset.stmbDragged = 'true';
        setTimeout(() => {
            if (button.isConnected) {
                delete button.dataset.stmbDragged;
            }
        }, 0);
    }
}

function bindFloatingJumpButtonDrag(button, getFallbackPosition, savePosition) {
    button.addEventListener('pointerdown', event => {
        if (event.button !== undefined && event.button !== 0) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();

        const rect = button.getBoundingClientRect();
        floatingJumpButtonDragState = {
            button,
            getFallbackPosition,
            savePosition,
            offsetX: event.clientX - rect.left,
            offsetY: event.clientY - rect.top,
            startLeft: rect.left,
            startTop: rect.top,
            moved: false,
        };
        document.addEventListener('pointermove', handleFloatingJumpButtonPointerMove);
        document.addEventListener('pointerup', handleFloatingJumpButtonPointerUp);
        document.addEventListener('pointercancel', handleFloatingJumpButtonPointerUp);
    });
}

function createFloatingJumpButton({ id, title, icon, onClick, getFallbackPosition, savePosition }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.classList.add('stmb_memory_boundary_button', 'interactable');
    button.title = title;
    button.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i>`;
    bindFloatingJumpButtonDrag(button, getFallbackPosition, savePosition);

    button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (button.dataset.stmbDragged === 'true') {
            return;
        }
        onClick();
    });

    document.body.appendChild(button);
    applyLocale(button);
    return button;
}

function createMemoryBoundaryButton() {
    return createFloatingJumpButton({
        id: 'stmb-memory-boundary-jump',
        title: translate('Jump to first unprocessed message', 'STMemoryBooks_JumpToUnprocessedMemory'),
        icon: 'fa-angles-up',
        getFallbackPosition: getMemoryBoundaryButtonFallbackPosition,
        savePosition: saveMemoryBoundaryButtonPosition,
        onClick: () => scrollToMemoryBoundaryTarget().catch(error => {
            console.warn('STMB memory boundary jump failed', error);
            toastr.error(translate('Failed to jump to the Memory Books boundary.'), 'STMB');
        }),
    });
}

function createChatEndButton() {
    return createFloatingJumpButton({
        id: 'stmb-chat-end-jump',
        title: 'Jump to end of chat',
        icon: 'fa-angles-down',
        getFallbackPosition: getChatEndButtonFallbackPosition,
        savePosition: saveChatEndButtonPosition,
        onClick: () => scrollToChatEndTarget().catch(error => {
            console.warn('STMB chat end jump failed', error);
            toastr.error(translate('Failed to jump to the end of chat.'), 'STMB');
        }),
    });
}

function refreshMemoryBoundaryButton() {
    if (!isMemoryBoundaryButtonEnabled()) {
        memoryBoundaryButton?.remove();
        memoryBoundaryButton = null;
        return;
    }

    if (!memoryBoundaryButton) {
        memoryBoundaryButton = createMemoryBoundaryButton();
    }

    applyFloatingJumpButtonPosition(
        memoryBoundaryButton,
        getSavedFloatingJumpButtonPosition('memoryBoundary', 'memoryBoundaryButtonPosition'),
        getMemoryBoundaryButtonFallbackPosition,
    );
    memoryBoundaryButton.style.display = 'inline-flex';
}

function refreshChatEndButton() {
    if (power_user.show_floating_chat_end_button === false) {
        chatEndButton?.remove();
        chatEndButton = null;
        return;
    }

    if (!chatEndButton) {
        chatEndButton = createChatEndButton();
    }

    applyFloatingJumpButtonPosition(
        chatEndButton,
        getSavedFloatingJumpButtonPosition('chatEnd', 'chatEndButtonPosition'),
        getChatEndButtonFallbackPosition,
    );
    chatEndButton.style.display = 'inline-flex';
}

function refreshFloatingJumpButtons() {
    refreshMemoryBoundaryButton();
    refreshChatEndButton();
}

let memoryReminderController;

/** Binds reminder checks to the current chat without retaining its metadata. */
function getMemoryReminderController() {
    return memoryReminderController ??= createMemoryReminderController({
        current: () => {
            const sceneContext = buildStmbSceneContext();
            const chatKey = getStmbChatKey(sceneContext);
            return {
                chatKey: sceneContext.chatId ? chatKey : null,
                markers: getStmbState(sceneContext),
                count: chat.length,
                settings: getModuleSettings(),
                busy: hasActiveStmbTasks() || hasActiveStmbJobs(chatKey) || pendingPassiveChecksByChat.has(chatKey),
            };
        },
        save: () => saveMetadataDebounced(),
        clear: toast => {
            toast.stop(true, true);
            toastr.clear(toast, { force: true });
            toast.stop(true, true);
        },
        show: (mode, count, onHidden) => toastr.info(
            String(mode === 'automatic'
                ? translate('Automatic memory summaries are overdue: {{count}} unprocessed messages. Check your automatic memory settings or create a memory.', 'STMemoryBooks_Reminder_AutomaticToast')
                : translate('You have {{count}} messages since your last memory summary. Consider creating a memory.', 'STMemoryBooks_Reminder_ManualToast')).replace('{{count}}', String(count)),
            'STMB',
            { timeOut: 0, extendedTimeOut: 0, closeButton: true, tapToDismiss: false, hideDuration: 0, closeDuration: 0, preventDuplicates: false, onHidden },
        ),
    });
}

/** Refreshes the visible STMB processed-message boundary without changing chat state. */
function refreshMemoryBoundaryUi() {
    getMemoryReminderController().check();
    refreshMemoryBoundaryDivider();
    refreshFloatingJumpButtons();
}

function setHighestProcessedMessageId(messageId) {
    const state = getStmbState();
    state.highestMemoryProcessed = Number(messageId);
    delete state.highestMemoryProcessedManuallySet;
    saveMetadataDebounced();
    refreshMemoryBoundaryUi();
    refreshOpenSettingsPopupSceneState().catch(error => {
        console.warn('STMB settings popup scene refresh failed', error);
    });
}

function getSceneButtonElements(messageElement) {
    return {
        startButton: messageElement.querySelector('.mes_stmb_start'),
        endButton: messageElement.querySelector('.mes_stmb_end'),
    };
}

function renderSceneButtonsForMessage(messageElement) {
    const messageId = Number(messageElement.getAttribute('mesid'));
    if (!Number.isInteger(messageId)) {
        return;
    }

    messageElement.querySelectorAll('.extraMesButtons .mes_stmb_clip').forEach(button => button.remove());

    const { sceneStart, sceneEnd } = getSceneMarkers();
    const { startButton, endButton } = getSceneButtonElements(messageElement);
    if (!startButton || !endButton) {
        return;
    }

    startButton.classList.remove('on', 'valid-start-point', 'in-scene');
    endButton.classList.remove('on', 'valid-end-point', 'in-scene');

    if (sceneStart !== null && sceneEnd !== null) {
        if (messageId === sceneStart) {
            startButton.classList.add('on');
        } else if (messageId === sceneEnd) {
            endButton.classList.add('on');
        } else if (messageId > sceneStart && messageId < sceneEnd) {
            startButton.classList.add('in-scene');
            endButton.classList.add('in-scene');
        }
        return;
    }

    if (sceneStart !== null) {
        if (messageId === sceneStart) {
            startButton.classList.add('on');
        } else if (messageId > sceneStart) {
            endButton.classList.add('valid-end-point');
        }
        return;
    }

    if (sceneEnd !== null) {
        if (messageId === sceneEnd) {
            endButton.classList.add('on');
        } else if (messageId < sceneEnd) {
            startButton.classList.add('valid-start-point');
        }
    }
}

function renderAllSceneButtons() {
    chatElement.find('.mes').each((_, element) => renderSceneButtonsForMessage(element));
    refreshMemoryBoundaryUi();
}

function bindSceneButtons() {
    if (sceneButtonsBound) {
        return;
    }

    $(document).on('click', '.mes_stmb_start', function (event) {
        event.preventDefault();
        event.stopPropagation();
        const messageId = Number($(this).closest('.mes').attr('mesid'));
        if (Number.isInteger(messageId)) {
            setSceneMarker('sceneStart', messageId);
        }
    });

    $(document).on('click', '.mes_stmb_end', function (event) {
        event.preventDefault();
        event.stopPropagation();
        const messageId = Number($(this).closest('.mes').attr('mesid'));
        if (Number.isInteger(messageId)) {
            setSceneMarker('sceneEnd', messageId);
        }
    });

    sceneButtonsBound = true;
}

function buildSceneRequest(range) {
    const context = getContext();
    const group = selected_group ? groups.find(item => item.id === selected_group) : null;
    const characterName = selected_group
        ? String(group?.name || name2 || '')
        : String(name2 || context?.characters?.[context.characterId]?.name || '');
    const chatId = selected_group
        ? String(group?.chat_id || context?.chatId || getCurrentChatId() || '')
        : String(context?.chatId || getCurrentChatId() || '');

    return {
        sceneStart: range.sceneStart,
        sceneEnd: range.sceneEnd,
        chatId,
        characterName,
        userName: String(name1 || ''),
    };
}

function assertRangeWithinCurrentChat(range) {
    const sceneStart = Number(range?.sceneStart);
    const sceneEnd = Number(range?.sceneEnd);

    if (chat.length === 0) {
        throw new Error('There are no messages in this chat yet.');
    }
    if (!Number.isInteger(sceneStart) || !Number.isInteger(sceneEnd)) {
        throw new Error('Invalid scene range');
    }
    if (sceneStart > sceneEnd) {
        throw new Error('Start message cannot be greater than end message');
    }
    if (sceneStart < 0 || sceneEnd < 0) {
        throw new Error(`Message IDs out of range. Valid range: 0-${Math.max(chat.length - 1, 0)}`);
    }
    if (sceneStart >= chat.length || sceneEnd >= chat.length) {
        throw new Error(`Message IDs out of range. Valid range: 0-${Math.max(chat.length - 1, 0)}`);
    }
}

function getCurrentSceneRange() {
    const markers = getSceneMarkers();
    if (!Number.isInteger(markers.sceneStart) || !Number.isInteger(markers.sceneEnd)) {
        throw new Error('No scene markers set');
    }

    assertRangeWithinCurrentChat(markers);
    return {
        sceneStart: markers.sceneStart,
        sceneEnd: markers.sceneEnd,
    };
}

async function getNextMemoryRange() {
    const sceneContext = buildStmbSceneContext();
    const state = getStmbState();
    const highestProcessed = Number.isInteger(state?.highestMemoryProcessed)
        ? state.highestMemoryProcessed
        : null;
    const sceneStart = highestProcessed === null ? 0 : highestProcessed + 1;
    const rangeInfo = await fetchStmbChatRangeInfo({
        rangeStart: sceneStart,
        sceneContext,
    });
    const sceneEnd = Number(rangeInfo?.lastAvailableMessageId);

    if (!Number.isInteger(sceneEnd) || sceneStart > sceneEnd) {
        throw new Error('No new messages available for /nextmemory');
    }

    if (Array.isArray(rangeInfo?.missingRanges) && rangeInfo.missingRanges.length > 0) {
        const missing = rangeInfo.missingRanges[0];
        throw new Error(`Cannot capture messages ${sceneStart}-${sceneEnd} because messages ${missing.start}-${missing.end} are unavailable in chat storage.`);
    }

    return { sceneStart, sceneEnd };
}

function validateMemoryCreationContext() {
    const context = getContext();
    const group = selected_group ? groups.find(item => item.id === selected_group) : null;
    const isGroupChat = Boolean(selected_group);

    if (!isGroupChat) {
        const activeCharacter = context?.characters?.[context.characterId];
        if (!activeCharacter && !String(name2 || '').trim()) {
            toastr.error(
                translate('SillyTavern is still loading character data, please wait a few seconds and try again.'),
                'STMB',
            );
            return null;
        }
    } else if (!group?.name) {
        toastr.error(
            translate('Group chat data not available, please wait a few seconds and try again.'),
            'STMB',
        );
        return null;
    }

    return { context, group, isGroupChat };
}

async function resolveAutoSummaryLorebook(options = {}) {
    const sceneContext = options.sceneContext || null;
    const currentMessageCount = Number.isFinite(Number(options.currentMessageCount))
        ? Math.max(0, Math.trunc(Number(options.currentMessageCount)))
        : chat.length;
    if (!getModuleSettings().manualModeEnabled) {
        try {
            const lorebookName = await ensureLorebookName();
            return { valid: Boolean(lorebookName), lorebookName, error: lorebookName ? '' : 'No chat-bound lorebook selected' };
        } catch (error) {
            return {
                valid: false,
                lorebookName: null,
                error: String(error?.message || 'No chat-bound lorebook selected'),
            };
        }
    }

    const state = getStmbState(sceneContext);
    const manualResolution = getCurrentManualLorebookResolution(sceneContext || buildStmbSceneContext(), state);
    let lorebookName = String(manualResolution.lorebookName || '').trim();
    if (!lorebookName) {
        const decision = await showAutoSummaryDecisionPopup();
        if (decision.action !== 'select') {
            const postponeMessages = Number.isFinite(Number(decision.postponeMessages))
                ? Number(decision.postponeMessages)
                : 10;
            state.autoSummaryNextPromptAt = currentMessageCount + postponeMessages;
            return {
                valid: false,
                lorebookName: null,
                error: `Auto-summary postponed for ${postponeMessages} messages.`,
            };
        }

        const selectedLorebook = await showLorebookPickerPopup(getManualPrimaryLorebookNames(sceneContext), {
            title: 'Select Lorebook',
            emptyMessage: 'No existing lorebooks are available.',
        });
        if (!selectedLorebook) {
            return {
                valid: false,
                lorebookName: null,
                error: 'No lorebook selected for auto-summary.',
            };
        }

        state.manualLorebook = selectedLorebook;
        saveMetadataDebounced();
        void refreshStmbMacroCache();
        lorebookName = selectedLorebook;
    }

    try {
        const resolvedLorebookName = await ensureResolvedLorebookName({
            manualMode: true,
            getManualLorebook: () => state.manualLorebook,
            getLockedManualLorebook: () => manualResolution.lock?.lorebookName,
            setManualLorebook: async selectedLorebook => {
                state.manualLorebook = String(selectedLorebook || '').trim();
                saveMetadataDebounced();
                void refreshStmbMacroCache();
            },
            createContext: 'auto-summary',
        });
        return {
            valid: Boolean(resolvedLorebookName),
            lorebookName: resolvedLorebookName || null,
            error: resolvedLorebookName ? '' : 'No manual lorebook selected',
        };
    } catch (error) {
        if (isStmbLorebookHandledError(error)) {
            return {
                valid: false,
                lorebookName: null,
                error: String(error?.message || 'No manual lorebook selected'),
            };
        }

        return {
            valid: false,
            lorebookName: null,
            error: String(error?.message || 'No manual lorebook selected'),
        };
    }
}

async function checkAutoSummaryTrigger(options = {}) {
    const settings = getModuleSettings();
    if (!settings.autoSummaryEnabled) {
        return;
    }

    const sceneContext = options.sceneContext || buildStmbSceneContext();
    const state = getStmbState(sceneContext);
    const rangeInfo = await fetchStmbChatRangeInfo({ saveFirst: false, sceneContext });
    const currentLastMessage = Number(rangeInfo?.lastAvailableMessageId);
    if (!Number.isInteger(currentLastMessage) || currentLastMessage < 0) {
        return;
    }

    const currentMessageCount = currentLastMessage + 1;
    const buffer = Number.isFinite(Number(settings.autoSummaryBuffer))
        ? Math.max(0, Math.min(50, Math.trunc(Number(settings.autoSummaryBuffer))))
        : 0;
    const rawHighestProcessed = state.highestMemoryProcessed;
    const hasHighestProcessed = typeof rawHighestProcessed === 'number' && Number.isFinite(rawHighestProcessed);
    const highestProcessed = hasHighestProcessed ? rawHighestProcessed : -1;

    if (hasActiveStmbTasks() || hasActiveStmbJobs(getStmbChatKey(sceneContext))) {
        return;
    }

    const isCurrent = () => isSceneContextCurrent(sceneContext)
        && getStmbState(sceneContext).highestMemoryProcessed === rawHighestProcessed
        && !hasActiveStmbTasks() && !hasActiveStmbJobs(getStmbChatKey(sceneContext));
    const trigger = await evaluateStmbAutoSummary({
        settings, highest: highestProcessed, last: currentLastMessage, isCurrent,
        capture: range => captureStmbSceneRange(range, {
            sceneContext, skipSystemMessages: !settings.unhideBeforeMemory,
            collectNarratorCast: isCurrentNarratorModeActive(sceneContext),
        }),
        countTokens: compiled => getTokenCountAsync(compiledSceneToText(compiled)),
    });
    if (!trigger) return;

    if (Number.isInteger(state.autoSummaryNextPromptAt) && currentMessageCount < state.autoSummaryNextPromptAt) {
        return;
    }

    const lorebookResolution = await resolveAutoSummaryLorebook({ sceneContext, currentMessageCount });
    if (!isCurrent()) return;
    if (!lorebookResolution.valid) {
        console.warn('STMB auto-summary blocked by lorebook resolution', lorebookResolution.error);
        return;
    }

    if (Number.isInteger(state.autoSummaryNextPromptAt)) {
        getStmbState(sceneContext).autoSummaryNextPromptAt = null;
    }

    const sceneStart = highestProcessed + 1;
    const sceneEnd = Math.max(0, currentLastMessage - buffer);
    if (sceneStart > sceneEnd) {
        return;
    }

    setSceneRange(sceneStart, sceneEnd, sceneContext);
    await initiateMemoryCreation({
        range: { sceneStart, sceneEnd },
        keepSceneMarkers: false,
        sceneContext,
        source: 'autoSummary',
        requiresIdleQueue: true,
        sceneCapture: trigger.captured,
    });
}

function validateSceneMarkers() {
    const state = getStmbState();
    const chatLength = chat.length;
    let changed = false;

    if (chatLength === 0) {
        if (state.sceneStart !== null || state.sceneEnd !== null) {
            state.sceneStart = null;
            state.sceneEnd = null;
            changed = true;
        }
    } else {
        if (!Number.isInteger(state.sceneStart) || state.sceneStart < 0 || state.sceneStart >= chatLength) {
            if (state.sceneStart !== null) changed = true;
            state.sceneStart = null;
        }
        if (!Number.isInteger(state.sceneEnd) || state.sceneEnd < 0 || state.sceneEnd >= chatLength) {
            if (state.sceneEnd !== null) changed = true;
            state.sceneEnd = Number.isInteger(state.sceneEnd) && chatLength > 0 ? chatLength - 1 : null;
        }
        if (state.sceneStart !== null && state.sceneEnd !== null && state.sceneStart > state.sceneEnd) {
            state.sceneStart = null;
            state.sceneEnd = null;
            changed = true;
        }
    }

    if (changed) {
        saveMetadataDebounced();
        refreshOpenSettingsPopupSceneState().catch(error => {
            console.warn('STMB settings popup scene refresh failed', error);
        });
    }
    renderAllSceneButtons();
}

function handleMessageDeletion(deletedId) {
    const id = Number(deletedId);
    if (!Number.isFinite(id)) {
        validateSceneMarkers();
        return;
    }

    const state = getStmbState();
    const result = applyDeletedMessageToSceneState(state, id, chat.length);

    if (result.changed) {
        state.sceneStart = result.sceneStart;
        state.sceneEnd = result.sceneEnd;
        const durableRollback = state.autoRollbackPolicy?.enabled === true;
        if (!durableRollback) state.highestMemoryProcessed = result.highestProcessed;
        if (!durableRollback && result.highestProcessed === null) {
            delete state.highestMemoryProcessed;
            delete state.highestMemoryProcessedManuallySet;
        }
        saveMetadataDebounced();
        if (result.sceneChanged && getModuleSettings().showNotifications) {
            toastr.warning(result.toastrMessage, 'STMB');
        }
        refreshOpenSettingsPopupSceneState().catch(error => {
            console.warn('STMB settings popup scene refresh failed', error);
        });
    }

    validateSceneMarkers();
}

function resolveLorebookName() {
    if (getModuleSettings().manualModeEnabled) {
        return String(getCurrentManualLorebookResolution().lorebookName || '').trim();
    }

    const chatLorebook = String(chat_metadata[METADATA_KEY] || '').trim();
    return chatLorebook;
}

function getCompactionProfileForRuntime(profileIndex) {
    const profile = structuredClone(getActiveStmbProfile(stmbSettings, profileIndex));
    const api = String(profile?.connection?.api || '').trim().toLowerCase();
    if (api && api !== 'current_st' && profile?.connection && !Number.isFinite(Number(profile.connection.temperature))) {
        profile.connection.temperature = 0.3;
    }
    return profile;
}

function configureClipRuntime() {
    configureStmbClipRuntime({
        getSettings: () => stmbSettings,
        persistSettings: () => {
            stmbSettings = normalizeStmbSettings(stmbSettings);
            saveSettingsDebounced();
        },
        ensureLorebookName,
        getDefaultLorebookName: resolveLorebookName,
        getSceneMarkers,
        getHighestProcessedMessageId,
        getProfile: getCompactionProfileForRuntime,
        buildGenerateData: async (messages, profile) => buildStmbGenerateData(messages, profile),
    });
    configureStmbClipReviewRuntime({
        getSettings: () => stmbSettings,
        translate,
        getDefaultLorebookName: resolveLorebookName,
        getProfile: getCompactionProfileForRuntime,
        buildGenerateData: async (messages, profile) => buildStmbGenerateData(messages, profile),
    });
}

function migrateStmbLorebookReferenceValue(value, oldName, newName = '') {
    return String(value || '').trim() === String(oldName || '').trim() ? String(newName || '').trim() : value;
}

function handleLorebookReferencesUpdated(payloadOrOperation = {}, oldNameArg = '', newNameArg = '') {
    const isObjectPayload = payloadOrOperation && typeof payloadOrOperation === 'object';
    const operation = String(isObjectPayload ? payloadOrOperation.operation : payloadOrOperation || '').trim();
    const oldName = isObjectPayload ? payloadOrOperation.oldName : oldNameArg;
    const newName = isObjectPayload ? payloadOrOperation.newName : newNameArg;
    const target = String(oldName || '').trim();
    const replacement = operation === 'rename' ? String(newName || '').trim() : '';
    if (!target || (operation !== 'rename' && operation !== 'delete')) {
        return;
    }

    let metadataChanged = false;
    let settingsChanged = false;
    const state = getPersistedStmbState();
    const migratedManualLorebook = migrateStmbLorebookReferenceValue(state.manualLorebook, target, replacement);
    if (migratedManualLorebook !== state.manualLorebook) {
        if (migratedManualLorebook) {
            state.manualLorebook = migratedManualLorebook;
        } else {
            delete state.manualLorebook;
            if (state.narratorMode && typeof state.narratorMode === 'object') state.narratorMode.enabled = false;
        }
        metadataChanged = true;
    }

    if (state.manualCharacterLorebooks && typeof state.manualCharacterLorebooks === 'object' && !Array.isArray(state.manualCharacterLorebooks)) {
        for (const [memberKey, value] of Object.entries(state.manualCharacterLorebooks)) {
            const migrated = migrateStmbLorebookReferenceValue(value, target, replacement);
            if (migrated === value) continue;
            if (migrated) state.manualCharacterLorebooks[memberKey] = migrated;
            else delete state.manualCharacterLorebooks[memberKey];
            metadataChanged = true;
        }
        if (Object.keys(state.manualCharacterLorebooks).length === 0) delete state.manualCharacterLorebooks;
    }

    if (state.sidePromptLorebookOverrides && typeof state.sidePromptLorebookOverrides === 'object') {
        for (const [key, value] of Object.entries(state.sidePromptLorebookOverrides)) {
            const migrated = migrateStmbLorebookReferenceValue(value, target, replacement);
            if (migrated !== value) {
                if (migrated) {
                    state.sidePromptLorebookOverrides[key] = migrated;
                } else {
                    delete state.sidePromptLorebookOverrides[key];
                }
                metadataChanged = true;
            }
        }

        if (Object.keys(state.sidePromptLorebookOverrides).length === 0) {
            delete state.sidePromptLorebookOverrides;
        }
    }

    if (migrateNarratorLorebookReference(state.narratorMode, target, replacement)) {
        metadataChanged = true;
    }

    if (operation === 'rename') {
        for (const lock of Object.values(stmbSettings.characterMemoryBookLocks || {})) {
            if (String(lock?.lorebookName || '').trim() !== target) continue;
            lock.lorebookName = replacement;
            settingsChanged = true;
        }
    }

    updateStmbJobsForLorebookReference({ operation, oldName: target, newName: replacement });
    migrateStmbContextSettingsLorebookReference({ operation, oldName: target, newName: replacement }).catch(error => {
        console.warn('STMB context settings lorebook reference migration failed', error);
    });
    if (metadataChanged) {
        saveMetadataDebounced();
        void refreshStmbMacroCache();
    }
    if (metadataChanged) refreshNarratorCastDrawer();
    if (settingsChanged) {
        stmbSettings = normalizeStmbSettings(stmbSettings);
        saveSettingsDebounced();
        void refreshStmbMacroCache();
    }
}


async function ensureLorebookName(createContext = 'chat') {
    const manualResolution = getCurrentManualLorebookResolution();
    return ensureResolvedLorebookName({
        manualMode: getModuleSettings().manualModeEnabled,
        getManualLorebook: () => getStmbState().manualLorebook,
        getLockedManualLorebook: () => manualResolution.lock?.lorebookName,
        setManualLorebook: async selectedLorebook => {
            getStmbState().manualLorebook = String(selectedLorebook || '').trim();
            saveMetadataDebounced();
            void refreshStmbMacroCache();
        },
        autoCreateLorebook: getModuleSettings().autoCreateLorebook,
        lorebookNameTemplate: getModuleSettings().lorebookNameTemplate || 'LTM - {{char}} - {{chat}}',
        lorebookOrderDefaults: getModuleSettings().lorebookOrderDefaults || null,
        createContext,
    });
}

async function validateLorebookPreflight() {
    try {
        await ensureLorebookName();
        return true;
    } catch (error) {
        if (isStmbLorebookHandledError(error)) {
            return false;
        }

        toastr.error(t`No lorebook available: ${String(error?.message || 'Unknown lorebook error')}`, 'STMB');
        return false;
    }
}

function getConnectionProfilePreflightMessage(profile) {
    if (profile?.connectionProfileId) {
        try {
            createConnectionProfileRequestSnapshot(profile.connectionProfileId, {
                model: profile.modelOverride,
                temperature: profile.temperatureOverride,
            });
            return '';
        } catch (error) {
            return String(error?.message || 'Connection profile is not available.');
        }
    }
    const connectionApi = String(profile?.connection?.api || '').trim().toLowerCase();
    const secretKey = STMB_PROFILE_SECRET_KEYS[connectionApi];
    return getStmbConnectionProfileApiKeyError(profile, {
        hasStoredApiKey: STMB_PROFILE_KEYLESS_SOURCES.has(connectionApi) || Boolean(secretKey && secret_state[secretKey]),
    });
}

function validateConnectionProfilePreflight(profile, { showToast = true } = {}) {
    const message = getConnectionProfilePreflightMessage(profile);
    if (!message) {
        return true;
    }

    if (showToast) {
        toastr.error(message, 'STMB');
    }
    return false;
}

function getMemorySchema() {
    return {
        name: 'stmb_memory',
        strict: true,
        value: STMB_DEFAULT_MEMORY_SCHEMA,
    };
}

function getSummarySchema(responseShape = 'summary') {
    return {
        name: responseShape === 'regeneration' ? 'stmb_regeneration' : 'stmb_summary',
        strict: true,
        value: responseShape === 'regeneration' ? STMB_REGENERATION_RESPONSE_SCHEMA : STMB_SUMMARY_RESPONSE_SCHEMA,
    };
}

function buildSummaryPromptMessages(prompt) {
    return [{ role: 'user', content: String(prompt || '') }];
}

async function buildStmbGenerateData(messages, profile, { jsonSchema = null } = {}) {
    const options = jsonSchema ? { jsonSchema } : {};
    const { generateData } = await buildOpenAIGenerateData('quiet', messages, options);
    const profiledGenerateData = applyStmbProfileConnection(generateData, profile, {
        applyConnectionProfileSnapshot,
        createConnectionProfileRequestSnapshot,
        providerDefaults: oai_settings,
        translate,
    });
    return applyStmbMaxTokensToGenerateData(
        profiledGenerateData,
        getModuleSettings().maxTokens,
    );
}

function shouldSkipStructuredOutput(profile) {
    return Boolean(profile?.skipStructuredOutput);
}

function shouldFallbackToPlainTextGeneration(error, generateData) {
    if (!generateData?.json_schema || isStmbAbortError(error)) {
        return false;
    }

    const provider = String(generateData?.chat_completion_source || '').toLowerCase();
    const stage = String(error?.stage || '').toLowerCase();
    const upstreamStatus = Number(error?.upstream_status || error?.status || 0);
    const combinedText = [
        error?.message,
        error?.providerBody,
        error?.rawResponse,
    ].map(value => String(value || '')).join('\n').toLowerCase();

    if (provider === 'custom' && (stage === 'provider_response' || stage === 'provider_request' || upstreamStatus >= 400)) {
        return true;
    }

    return combinedText.includes('response_format')
        || combinedText.includes('json_schema')
        || combinedText.includes('json_object')
        || combinedText.includes('structured output');
}

async function requestPlainTextMemory(promptText, profile, signal, onRateLimitWait = null, selectedRegexIncoming = null) {
    const result = await generateStmbText({
        generateData: await buildStmbGenerateData([{ role: 'user', content: promptText }], profile),
    }, { signal, onRateLimitWait });
    const rawText = String(result.text || '');
    assertNoProviderTruncation(result.providerResponse);
    const cleanedText = applySelectedRegex(rawText, selectedRegexIncoming);

    try {
        return parseStructuredMemoryResponse(cleanedText);
    } catch (error) {
        error.rawResponse = cleanedText || rawText || JSON.stringify(result?.providerResponse ?? {});
        error.providerBody = JSON.stringify(result?.providerResponse ?? {});
        throw error;
    }
}

async function requestPlainTextSummaryDetailed(prompt, profile, signal, onRateLimitWait = null, responseShape = 'summary') {
    const result = await generateStmbText({
        generateData: await buildStmbGenerateData(buildSummaryPromptMessages(prompt), profile),
    }, { signal, onRateLimitWait });
    const rawText = String(result.text || '');
    assertNoProviderTruncation(result.providerResponse);
    return {
        parsed: parseSummaryJsonResponse(rawText, { responseShape }),
        providerResponse: result.providerResponse,
        rawResponse: serializeSummaryProviderResponse(result.providerResponse, rawText),
    };
}

async function requestStructuredMemory(compiledScene, profile, lorebookName, summaryCount, signal, onRateLimitWait = null, options = {}) {
    await firstRunInitSummaryPromptPresets(stmbSettings);
    const requestSettings = buildMemoryRequestSettings(summaryCount, options.moduleSettings);
    const worldInfo = options?.worldInfoOverride && typeof options.worldInfoOverride === 'object'
        ? options.worldInfoOverride
        : await loadWorldInfo(lorebookName) || { entries: {} };
    const hasContextSettingKey = Object.hasOwn(options || {}, 'contextSettingKey');
    const contextSettingKey = hasContextSettingKey
        ? (options.contextSettingKey || STMB_CONTEXT_NONE_KEY)
        : getChatContextSettingKey();
    const additionalContextEntries = Array.isArray(options.additionalContextEntries)
        ? options.additionalContextEntries
        : await resolveAdditionalContextEntriesForKey(contextSettingKey);
    let promptText = buildMemoryPromptText(compiledScene, profile, worldInfo, requestSettings, additionalContextEntries);
    const { useRegex, selectedRegexOutgoing, selectedRegexIncoming } = requestSettings.moduleSettings;
    if (useRegex) {
        promptText = applySelectedRegex(promptText, selectedRegexOutgoing);
    }

    if (!useRegex && !shouldSkipStructuredOutput(profile)) {
        const finalGenerateData = await buildStmbGenerateData(
            [{ role: 'user', content: promptText }],
            profile,
            { jsonSchema: getMemorySchema() },
        );
        try {
            const result = await generateStmbMemory({
                generateData: finalGenerateData,
            }, { signal, onRateLimitWait });
            return result.memory;
        } catch (error) {
            if (!shouldFallbackToPlainTextGeneration(error, finalGenerateData)) {
                throw error;
            }

            console.warn('STMB structured memory request failed; retrying as plain-text chat completion.', {
                provider: finalGenerateData.chat_completion_source,
                model: finalGenerateData.model,
            });
        }
    }

    return await requestPlainTextMemory(promptText, profile, signal, onRateLimitWait, useRegex ? selectedRegexIncoming : null);
}

function serializeSummaryProviderResponse(providerResponse, fallback = '') {
    if (typeof fallback === 'string' && fallback.trim()) {
        return fallback.trim();
    }
    if (typeof providerResponse === 'string' && providerResponse.trim()) {
        return providerResponse.trim();
    }
    if (Array.isArray(providerResponse?.choices)) {
        const messageContent = providerResponse.choices[0]?.message?.content;
        if (typeof messageContent === 'string' && messageContent.trim()) {
            return messageContent.trim();
        }
        if (Array.isArray(messageContent)) {
            const joinedText = messageContent
                .map(part => typeof part?.text === 'string' ? part.text : '')
                .join('')
                .trim();
            if (joinedText) {
                return joinedText;
            }
        }
        if (typeof providerResponse.choices[0]?.text === 'string' && providerResponse.choices[0].text.trim()) {
            return providerResponse.choices[0].text.trim();
        }
    }
    if (typeof providerResponse?.content === 'string' && providerResponse.content.trim()) {
        return providerResponse.content.trim();
    }
    try {
        return JSON.stringify(providerResponse ?? {}, null, 2);
    } catch {
        return String(providerResponse ?? '').trim();
    }
}

function assertNoProviderTruncation(providerResponse) {
    const code = getStmbProviderTruncationCode(providerResponse);
    if (!code) return;

    const message = code === 'PROVIDER_TRUNCATION'
        ? translate('Model response appears truncated (provider finish reason). Please increase Max Response Length.')
        : translate('Model response appears truncated (provider flag). Please increase Max Response Length.');
    const error = new Error(message);
    error.name = 'StmbStructuredParseError';
    error.code = code;
    throw error;
}

async function requestStructuredSummaryDetailed(prompt, profile, signal, onRateLimitWait = null, responseShape = 'summary') {
    if (shouldSkipStructuredOutput(profile)) {
        return await requestPlainTextSummaryDetailed(prompt, profile, signal, onRateLimitWait, responseShape);
    }

    const finalGenerateData = await buildStmbGenerateData(
        buildSummaryPromptMessages(prompt),
        profile,
        { jsonSchema: getSummarySchema(responseShape) },
    );

    try {
        const result = await generateStmbSummary({
            generateData: finalGenerateData,
        }, { signal, onRateLimitWait, responseShape });
        return {
            parsed: result.parsed,
            providerResponse: result.providerResponse,
            rawResponse: serializeSummaryProviderResponse(result.providerResponse),
        };
    } catch (error) {
        if (!shouldFallbackToPlainTextGeneration(error, finalGenerateData)) {
            throw error;
        }

        console.warn('STMB structured summary request failed; retrying as plain-text chat completion.', {
            provider: finalGenerateData.chat_completion_source,
            model: finalGenerateData.model,
        });
        return await requestPlainTextSummaryDetailed(prompt, profile, signal, onRateLimitWait, responseShape);
    }
}

async function requestStructuredSummaryWithRetry(prompt, profile, signal, onRateLimitWait = null, responseShape = 'summary') {
    try {
        return await requestStructuredSummaryDetailed(prompt, profile, signal, onRateLimitWait, responseShape);
    } catch (error) {
        if (isStmbAbortError(error) || !error?.rawResponse) {
            throw error;
        }

        const repairPrompt = `${prompt}\n\n${translate(
            'Return ONLY the JSON object, nothing else. Ensure arrays and commas are valid.',
            'STMemoryBooks_Consolidation_JsonRepair',
        )}`;
        try {
            const repaired = await requestStructuredSummaryDetailed(repairPrompt, profile, signal, onRateLimitWait, responseShape);
            return {
                ...repaired,
                rawResponse: String(error.rawResponse || '').trim() || repaired.rawResponse,
                retryRawResponse: repaired.rawResponse,
            };
        } catch (retryError) {
            if (isStmbAbortError(retryError)) {
                throw retryError;
            }

            const combined = new Error(String(retryError?.message || error?.message || 'Model did not return valid summary JSON'));
            combined.name = retryError?.name || error?.name || 'StmbSummaryParseError';
            combined.code = retryError?.code || error?.code || 'PARSE_FAILED';
            combined.rawResponse = String(error?.rawResponse || '').trim();
            combined.retryRawResponse = String(retryError?.rawResponse || '').trim();
            combined.providerBody = String(retryError?.providerBody || error?.providerBody || '').trim();
            throw combined;
        }
    }
}

async function requestConsolidationKeywords(summary, targetTier, profile, signal, onRateLimitWait = null) {
    const prompt = buildConsolidationKeywordPrompt(summary, targetTier, translate);
    const request = async (requestPrompt) => {
        const result = await generateStmbText({
            generateData: await buildStmbGenerateData([{ role: 'user', content: requestPrompt }], profile),
        }, { signal, onRateLimitWait });
        const text = String(result.text || '');
        assertNoProviderTruncation(result.providerResponse);
        return parseConsolidationKeywordsResponse(text);
    };

    const keywords = await request(prompt);
    if (keywords.length > 0) {
        return keywords;
    }
    return await request(`${prompt}\n\n${translate(
        'Return ONLY a JSON array of 15-30 strings.',
        'STMemoryBooks_Consolidation_KeywordRepair',
    )}`);
}

async function estimateSummaryPromptTokens(prompt, estimatedOutput = 500) {
    const inputTokens = await getTokenCountAsync(String(prompt || ''));
    return {
        input: Number.isFinite(Number(inputTokens)) ? Number(inputTokens) : 0,
        total: (Number.isFinite(Number(inputTokens)) ? Number(inputTokens) : 0) + Math.max(0, Math.trunc(Number(estimatedOutput) || 0)),
    };
}

async function runSequentialSummaryAnalysis(sourceEntries, options = {}, profile, signal, onRateLimitWait = null) {
    /** Logs snapshots only for an explicitly identified ordinary user lorebook. */
    const logConsolidation = (stage, details) => {
        if (!options.debugLorebookName || !getStmbOrdinaryUserLorebookNames().includes(options.debugLorebookName)) return;
        const { prompt, ...snapshot } = details;
        console.log(`[STMB consolidation] ${stage}`, JSON.stringify({ lorebook: options.debugLorebookName, ...snapshot }, null, 2));
        if (typeof prompt === 'string') console.log('[STMB consolidation] Full assembled prompt', prompt);
    };
    const {
        presetKey: requestedPresetKey = null,
        maxItemsPerPass = 15,
        maxPasses = 10,
        requiredMin = 1,
        tokenTarget = getModuleSettings().tokenWarningThreshold ?? 30000,
        targetTier = 1,
        lockedSummaries = [],
        allowAmbiguousAssignments = false,
        previousSummary = null,
        previousOrder = null,
        promptText: promptTextOverride = null,
    } = options;
    const blockOrder = resolvePromptBlockOrder('consolidation', getModuleSettings().promptBlockOrders?.consolidation);
    const presetKey = typeof requestedPresetKey === 'string' && requestedPresetKey.trim()
        ? requestedPresetKey.trim()
        : getChatConsolidationPromptKey();
    const regenerationOnly = presetKey === CONSOLIDATION_REGENERATION_PRESET_KEY;

    const briefs = buildBriefsFromEntries(sourceEntries, translate);
    const gapBriefs = briefs.filter(brief => brief.gapMarker);
    const remainingMap = new Map(briefs.filter(brief => !brief.gapMarker).map(brief => [String(brief.id), brief]));
    const acceptedSummaries = [];
    const singleSummaryPreset = presetKey === 'arc_alternate' || regenerationOnly;
    const maxPassesLocal = Object.prototype.hasOwnProperty.call(options, 'maxPasses')
        ? Math.max(1, Math.trunc(Number(maxPasses) || 1))
        : (singleSummaryPreset ? 1 : 10);
    const maxItems = Math.max(1, Math.trunc(Number(maxItemsPerPass) || 15));
    const minimumProgress = Math.max(1, Math.trunc(Number(requiredMin) || 1));
    const baseTokenTarget = Math.max(1000, Math.trunc(Number(tokenTarget) || 30000));
    if (!(typeof promptTextOverride === 'string' && promptTextOverride.trim())) {
        await firstRunInitArcPromptPresets(stmbSettings);
    }
    const promptText = typeof promptTextOverride === 'string' && promptTextOverride.trim()
        ? promptTextOverride
        : getRequiredArcPromptText(presetKey);

    let previousSummaryText = typeof previousSummary === 'string' && previousSummary.trim() ? previousSummary.trim() : null;
    let previousOrderValue = Number.isFinite(Number(previousOrder)) ? Math.trunc(Number(previousOrder)) : null;
    let carryBriefs = [];
    let lastRawResponse = '';
    let lastRetryRawResponse = '';

    for (let pass = 1; remainingMap.size > 0 && pass <= maxPassesLocal; pass++) {
        throwIfStmbAborted(signal);

        const remainingBriefs = Array.from(remainingMap.values()).sort((left, right) => left.order - right.order);
        const batch = [];
        for (const carry of carryBriefs) {
            if (remainingMap.has(String(carry.id)) && batch.length < maxItems) {
                batch.push(carry);
            }
        }
        for (const brief of remainingBriefs) {
            if (batch.length >= maxItems) {
                break;
            }
            if (!batch.some(item => item.id === brief.id)) {
                batch.push(brief);
            }
        }
        if (batch.length > 0 && gapBriefs.length > 0) {
            const orders = batch.map(brief => Number(brief.order || 0));
            const minimumOrder = Math.min(...orders);
            const maximumOrder = Math.max(...orders);
            for (const gap of gapBriefs) {
                const order = Number(gap.order || 0);
                if (order >= minimumOrder && order <= maximumOrder) batch.push(gap);
            }
            batch.sort((left, right) => Number(left.order || 0) - Number(right.order || 0));
        }
        if (batch.length === 0) {
            break;
        }

        let prompt = buildSummaryAnalysisPrompt({
            briefs: batch,
            lockedSummaries,
            previousSummary: previousSummaryText,
            previousOrder: previousOrderValue,
            promptText,
            targetTier,
            localize: translate,
            blockOrder,
        });
        let tokenEstimate = await estimateSummaryPromptTokens(prompt, 500);
        const countRealBriefs = () => batch.filter(brief => !brief.gapMarker).length;
        const removeLastTrimmableBrief = () => {
            for (let index = batch.length - 1; index >= 0; index--) {
                if (batch[index]?.gapMarker) {
                    batch.splice(index, 1);
                    return true;
                }
            }
            if (countRealBriefs() > 1) {
                batch.pop();
                return true;
            }
            return false;
        };
        while (tokenEstimate.total > baseTokenTarget && removeLastTrimmableBrief()) {
            prompt = buildSummaryAnalysisPrompt({
                briefs: batch,
                lockedSummaries,
                previousSummary: previousSummaryText,
                previousOrder: previousOrderValue,
                promptText,
                targetTier,
                localize: translate,
                blockOrder,
            });
            tokenEstimate = await estimateSummaryPromptTokens(prompt, 500);
        }

        const batchEntryMap = new Map(sourceEntries.map(entry => [String(entry?.__stmbGapMarker ? entry.id : entry?.uid), entry]));
        const batchEntries = batch
            .map(brief => batchEntryMap.get(String(brief.id)))
            .filter(Boolean);
        if (batchEntries.length === 0) {
            break;
        }

        logConsolidation('Memories sent', {
            pass,
            prompt,
            estimatedTokens: tokenEstimate.total,
            tokenBudget: baseTokenTarget,
            memories: batch.map((brief, index) => ({
                sourceId: String(index + 1).padStart(3, '0'),
                uid: brief.id,
                title: brief.title,
                content: brief.content,
                gapMarker: Boolean(brief.gapMarker),
            })),
        });
        const response = await requestStructuredSummaryWithRetry(
            prompt,
            profile,
            signal,
            onRateLimitWait,
            regenerationOnly ? 'regeneration' : 'summary',
        );
        lastRawResponse = String(response.rawResponse || '').trim();
        lastRetryRawResponse = String(response.retryRawResponse || '').trim();

        logConsolidation('Arcs returned by model', {
            pass,
            arcs: response.parsed.summaries.map(({ title, summary, member_ids }) => ({ title, summary, member_ids })),
            unassignedItems: response.parsed.unassigned_items,
        });
        const { summaryCandidates, leftovers } = createSummaryCandidatesFromResponse(response.parsed, batchEntries, { allowAmbiguousAssignments });
        const consumedIds = new Set(
            batchEntries
                .filter(entry => !entry.__stmbGapMarker)
                .map(entry => String(entry.uid))
                .filter(id => !leftovers.includes(id)),
        );

        logConsolidation('Resolved arc members and leftovers', {
            pass,
            arcs: summaryCandidates.map(({ title, memberIds }) => ({ title, memberUids: memberIds })),
            leftOutOfPassUids: leftovers,
            remainingUids: Array.from(remainingMap.keys()).filter(id => !consumedIds.has(id)),
        });
        if (summaryCandidates.length > 0) {
            for (let index = 0; index < summaryCandidates.length; index++) {
                acceptedSummaries.push(summaryCandidates[index]);
                previousSummaryText = summaryCandidates[index].summary;
                previousOrderValue = pass * 10 + index;
            }
        }

        if (consumedIds.size === 0) {
            break;
        }

        for (const consumedId of consumedIds) {
            remainingMap.delete(String(consumedId));
        }

        if (consumedIds.size < minimumProgress && pass > 1) {
            logConsolidation('Stopped below minimum progress', { pass, consumed: consumedIds.size, minimumProgress });
            break;
        }

        carryBriefs = batch.filter(brief => leftovers.includes(String(brief.id)));
    }

    logConsolidation('Analysis complete', {
        arcs: acceptedSummaries.map(({ title, memberIds }) => ({ title, memberUids: memberIds })),
        memoriesLeftOut: Array.from(remainingMap.values()).map(({ id, title }) => ({ uid: id, title })),
    });
    const sourceKeywordsById = new Map(sourceEntries
        .filter(entry => !entry?.__stmbGapMarker)
        .map(entry => [String(entry?.uid), Array.isArray(entry?.key) ? entry.key : []]));
    for (const candidate of acceptedSummaries) {
        throwIfStmbAborted(signal);
        const enrichment = await resolveConsolidationCandidateKeywords(
            candidate,
            summary => requestConsolidationKeywords(
                summary,
                targetTier,
                profile,
                signal,
                onRateLimitWait,
            ),
            {
                fallbackKeywords: candidate.memberIds.flatMap(id => sourceKeywordsById.get(String(id)) || []),
                isAbortError: isStmbAbortError,
            },
        );
        candidate.keywords = enrichment.keywords;
        if (enrichment.usedFallback) {
            console.warn('STMB consolidation keyword enrichment failed; using a local retrieval fallback.');
        }
    }

    return {
        summaryCandidates: acceptedSummaries,
        leftovers: Array.from(remainingMap.keys()),
        rawResponse: lastRawResponse,
        retryRawResponse: lastRetryRawResponse,
    };
}


function buildMemorySceneData(compiledScene, range, settings = stmbSettings) {
    return {
        sceneStartUuid: compiledScene?.metadata?.sceneStartUuid,
        sceneEndUuid: compiledScene?.metadata?.sceneEndUuid,
        sourceFingerprint: compiledScene?.metadata?.sourceFingerprint,
        sceneStart: range.sceneStart,
        sceneEnd: range.sceneEnd,
        messageCount: compiledScene?.metadata?.messageCount ?? 0,
        chatId: compiledScene?.metadata?.chatId || '',
        characterName: compiledScene?.metadata?.characterName || '',
        userName: compiledScene?.metadata?.userName || '',
        groupName: compiledScene?.metadata?.groupName || '',
        presentCharacterNames: Array.isArray(compiledScene?.metadata?.presentCharacterNames)
            ? [...compiledScene.metadata.presentCharacterNames]
            : undefined,
        stmbPromptTarget: compiledScene?.metadata?.stmbPromptTarget || '',
        characterFilterNames: normalizeStmbCharacterFilterNames(compiledScene?.metadata?.characterFilterNames),
        titleFormat: settings?.titleFormat || STMB_DEFAULT_TITLE_FORMAT,
    };
}


function buildPostSaveHideRanges(range, settings = getModuleSettings()) {
    const autoHideMode = String(settings.autoHideMode || 'none').toLowerCase();
    if (autoHideMode === 'none') {
        return [];
    }

    const unhiddenCount = Number.isFinite(Number(settings.unhiddenEntriesCount))
        ? Math.max(0, Math.trunc(Number(settings.unhiddenEntriesCount)))
        : 2;

    if (autoHideMode === 'all') {
        const hideEnd = unhiddenCount === 0 ? range.sceneEnd : range.sceneEnd - unhiddenCount;
        return hideEnd >= 0 ? [{ start: 0, end: hideEnd }] : [];
    }

    if (autoHideMode === 'last') {
        const sceneSize = range.sceneEnd - range.sceneStart + 1;
        if (unhiddenCount >= sceneSize) {
            return [];
        }

        const hideEnd = unhiddenCount === 0 ? range.sceneEnd : range.sceneEnd - unhiddenCount;
        return hideEnd >= range.sceneStart ? [{ start: range.sceneStart, end: hideEnd }] : [];
    }

    return [];
}

async function applyPostSaveLorebookEffects(lorebookName, range, sceneContext = null, visibilityAlreadySaved = false) {
    if (getModuleSettings().refreshEditor !== false) {
        try {
            await Promise.resolve(reloadEditor(lorebookName));
        } catch (error) {
            console.warn('STMB refreshEditor failed', error);
        }
    }

    if (visibilityAlreadySaved) return;
    const hideRanges = buildPostSaveHideRanges(range);
    if (hideRanges.length === 0) {
        return;
    }

    if (!isSceneContextCurrent(sceneContext)) {
        queueDeferredPostSaveEffects(sceneContext, { hideRanges });
        return;
    }

    try {
        for (const hideRange of hideRanges) {
            await hideChatMessageRange(hideRange.start, hideRange.end, false, null, true);
        }
    } catch (error) {
        console.warn('STMB auto-hide failed', error);
    }
}

async function applyPostSummarySaveLorebookEffects(lorebookName) {
    if (getModuleSettings().refreshEditor !== false) {
        try {
            await Promise.resolve(reloadEditor(lorebookName));
        } catch (error) {
            console.warn('STMB summary refreshEditor failed', error);
        }
    }
}

function showOrderClampNotifications(notifications = []) {
    const seen = new Set();
    for (const notification of Array.isArray(notifications) ? notifications : []) {
        const source = String(notification?.source || '').trim();
        const requested = Number(notification?.requested);
        const clamped = Number(notification?.clamped);
        if (!source || !Number.isFinite(requested) || !Number.isFinite(clamped)) {
            continue;
        }

        const key = `${source}|${requested}|${clamped}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);

        toastr.info(
            t`Order range is limited to 0-9999. Current ${source} is ${requested}; clamped to ${clamped}.`,
            'STMB',
        );
    }
}

function normalizePreviewMemory(memoryObject) {
    return {
        title: String(memoryObject?.title || '').trim(),
        extractedTitle: String(memoryObject?.title || '').trim(),
        content: String(memoryObject?.content || '').trim(),
        keywords: Array.isArray(memoryObject?.keywords) ? memoryObject.keywords.slice() : [],
        suggestedKeys: Array.isArray(memoryObject?.keywords) ? memoryObject.keywords.slice() : [],
    };
}


function getSummarySourceUid(entry) {
    const uid = entry?.uid;
    return uid === undefined || uid === null ? null : String(uid);
}

function collectSummaryMemberIds(candidates) {
    const ids = new Set();
    for (const candidate of candidates || []) {
        for (const id of candidate?.memberIds || []) {
            ids.add(String(id));
        }
    }
    return ids;
}

function getSummaryEntriesById(selectedEntries, ids) {
    const wanted = new Set(Array.from(ids || []).map(String));
    return (selectedEntries || []).filter(entry => {
        const uid = getSummarySourceUid(entry);
        return uid !== null && wanted.has(uid);
    });
}

function hasAmbiguousMultiSummaryAssignments(summaryCandidates, selectedEntries) {
    const candidates = Array.isArray(summaryCandidates) ? summaryCandidates : [];
    if (candidates.length <= 1) {
        return false;
    }

    const sourceIds = new Set(
        (selectedEntries || [])
            .map(getSummarySourceUid)
            .filter(uid => uid !== null),
    );
    const seen = new Set();
    for (const candidate of candidates) {
        const memberIds = Array.isArray(candidate?.memberIds)
            ? candidate.memberIds.map(String)
            : [];
        if (!candidate?.memberIdsClear || memberIds.length === 0) {
            return true;
        }
        for (const id of memberIds) {
            if (!sourceIds.has(id) || seen.has(id)) {
                return true;
            }
            seen.add(id);
        }
    }
    return false;
}

function buildSummarySourceFingerprints(entries) {
    return Object.fromEntries(
        (entries || [])
            .filter(entry => getSummarySourceUid(entry) !== null)
            .map(entry => [String(entry.uid), fingerprintLorebookEntry(entry)]),
    );
}

function buildConsolidationApprovalRequest({
    summaryCandidates,
    selectedEntries,
    targetLabel,
    sourceLabel,
    ambiguousAssignments,
    lockedCount,
    pendingCount,
}) {
    return {
        kind: 'consolidationApproval',
        summaryCandidates: structuredClone(summaryCandidates || []),
        selectedEntries: structuredClone(selectedEntries || []),
        targetLabel,
        sourceLabel,
        ambiguousAssignments: Boolean(ambiguousAssignments),
        lockedCount: Number(lockedCount || 0),
        pendingCount: Number(pendingCount || 0),
    };
}

async function runConsolidationPreviewWorkflow({
    context,
    initialAnalysis,
    selectedEntries,
    sourceLabel,
    targetLabel,
    generateAnalysis,
    commitCandidates,
    checkpoint,
    persistCheckpoint,
}) {
    const originalEntries = Array.isArray(selectedEntries) ? selectedEntries : [];
    const pendingIds = new Set(
        originalEntries
            .map(getSummarySourceUid)
            .filter(uid => uid !== null),
    );
    const committedCandidates = [...checkpoint.completedCandidates];
    const committedEntries = [...checkpoint.completedEntries];
    const rejectedIds = new Set(checkpoint.rejectedIds);
    let analysis = initialAnalysis || {};
    const getWorkflowLeftovers = () => Array.from(new Set([
        ...rejectedIds,
        ...pendingIds,
    ]));

    while (pendingIds.size > 0) {
        throwIfStmbAborted(context?.signal);
        const summaryCandidates = Array.isArray(analysis?.summaryCandidates)
            ? analysis.summaryCandidates
            : [];
        if (summaryCandidates.length === 0) {
            return {
                canceled: false,
                created: committedEntries.length,
                leftovers: getWorkflowLeftovers(),
                entries: committedEntries,
                summaryCandidates: committedCandidates,
            };
        }

        const pendingEntries = getSummaryEntriesById(originalEntries, pendingIds);
        const ambiguousAssignments = hasAmbiguousMultiSummaryAssignments(summaryCandidates, pendingEntries);
        const acceptedByDefaultIds = collectSummaryMemberIds(summaryCandidates);
        const pendingAfterAcceptAll = new Set(pendingIds);
        for (const id of acceptedByDefaultIds) {
            pendingAfterAcceptAll.delete(String(id));
        }

        const approvalResult = await awaitStmbJobApproval(
            context,
            buildConsolidationApprovalRequest({
                summaryCandidates,
                selectedEntries: pendingEntries,
                targetLabel,
                sourceLabel,
                ambiguousAssignments,
                lockedCount: committedCandidates.length,
                pendingCount: pendingAfterAcceptAll.size,
            }),
            { detail: targetLabel },
        );
        throwIfStmbAborted(context?.signal);

        if (!approvalResult || approvalResult.decision === 'cancel' || approvalResult.decision === 'reject') {
            return {
                canceled: true,
                created: committedEntries.length,
                leftovers: getWorkflowLeftovers(),
                entries: committedEntries,
                summaryCandidates: committedCandidates,
            };
        }

        if (approvalResult.decision === 'retry' || approvalResult.editedData?.action === 'retryAll') {
            analysis = await generateAnalysis(pendingEntries, committedCandidates);
            continue;
        }

        const acceptedCandidates = Array.isArray(approvalResult.editedData?.acceptedCandidates)
            ? approvalResult.editedData.acceptedCandidates
            : summaryCandidates;
        const rejectedCandidates = Array.isArray(approvalResult.editedData?.rejectedCandidates)
            ? approvalResult.editedData.rejectedCandidates
            : [];
        checkpoint.rejectedIds = [...new Set([
            ...checkpoint.rejectedIds,
            ...collectSummaryMemberIds(rejectedCandidates),
        ])];
        persistCheckpoint();
        if (acceptedCandidates.length > 0) {
            const createdEntries = await commitCandidates(acceptedCandidates);
            committedEntries.push(...(Array.isArray(createdEntries) ? createdEntries : []));
            committedCandidates.push(...acceptedCandidates);
            for (const id of collectSummaryMemberIds(acceptedCandidates)) {
                pendingIds.delete(String(id));
                rejectedIds.delete(String(id));
            }
        }
        for (const id of collectSummaryMemberIds(rejectedCandidates)) {
            pendingIds.delete(String(id));
            rejectedIds.add(String(id));
        }

        if (pendingIds.size === 0) {
            break;
        }

        const nextPendingEntries = getSummaryEntriesById(originalEntries, pendingIds);
        if (nextPendingEntries.length === 0) {
            break;
        }
        analysis = await generateAnalysis(nextPendingEntries, committedCandidates);
    }

    return {
        canceled: false,
        created: committedEntries.length,
        leftovers: getWorkflowLeftovers(),
        entries: committedEntries,
        summaryCandidates: committedCandidates,
    };
}

function buildManualGroupCopyTargets(snapshot, primaryLorebookName) {
    if (snapshot?.mode === 'narrator') {
        return buildNarratorCopyTargets({ members: snapshot.members }, snapshot.participantIds).map(target => {
            if (target.lorebookName === primaryLorebookName) {
                throw new Error(translate('A cast member cannot use the omniscient Memory Book.'));
            }
            return target;
        });
    }
    const selectedNames = new Set(normalizeStmbCharacterFilterNames(snapshot?.characterFilterNames));
    const targetsByLorebook = new Map();
    for (const member of snapshot?.members || []) {
        if (!selectedNames.has(member.characterFilterName)) continue;
        const lorebookName = String(snapshot?.bindings?.[member.key] || '').trim();
        if (!lorebookName) continue;
        if (!targetsByLorebook.has(lorebookName)) {
            targetsByLorebook.set(lorebookName, { lorebookName, members: [], characterFilterNames: [] });
        }
        const target = targetsByLorebook.get(lorebookName);
        target.members.push(member);
        target.characterFilterNames.push(member.characterFilterName);
    }
    return Array.from(targetsByLorebook.values()).map(target => ({
        ...target,
        characterFilterNames: normalizeStmbCharacterFilterNames(target.characterFilterNames),
    }));
}

async function generateManualGroupCharacterMemories(groupMemory, compiledScene, profile, targets, summaryCount, signal, onRateLimitWait, contextSettingKey) {
    const memories = new Map();
    if (!profile?.useGroupSpecificPrompts) return memories;
    for (const target of targets) {
        if (target.members.length !== 1 || (Array.isArray(target.characterFilterNames) && target.characterFilterNames.length !== 1)) continue;
        const member = target.members[0];
        const characterScene = structuredClone(compiledScene);
        characterScene.metadata = {
            ...(characterScene.metadata || {}),
            characterName: member.name,
            stmbPromptTarget: 'character',
            characterFilterNames: target.characterFilterNames || [],
            narratorParticipantIds: target.ownerIds || [],
        };
        const memory = await requestStructuredMemory(
            characterScene,
            profile,
            target.lorebookName,
            summaryCount,
            signal,
            onRateLimitWait,
            { contextSettingKey },
        );
        memories.set(target.lorebookName, memory);
    }
    return memories;
}

async function saveManualGroupMemoryObjects(groupMemory, characterMemories, snapshot, options) {
    const { lorebookName, range, compiledScene, profile, keepSceneMarkers, sceneContext, signal } = options;
    const targets = buildManualGroupCopyTargets(snapshot, lorebookName);
    throwIfStmbAborted(signal);
    const result = await saveStmbGroupMemoryEntries({
        operation: options.operation,
        routingMode: snapshot?.mode === 'narrator' ? 'narrator' : 'group',
        primary: {
            lorebookName,
            storage: getLorebookStorageForRequest(lorebookName),
            memoryObject: groupMemory,
            characterFilterNames: snapshot.mode === 'narrator' ? [] : snapshot.characterFilterNames,
            narratorParticipantIds: snapshot.mode === 'narrator' ? snapshot.participantIds : undefined,
        },
        targets: targets.map(target => ({
            lorebookName: target.lorebookName,
            storage: getLorebookStorageForRequest(target.lorebookName),
            memoryObject: characterMemories.get(target.lorebookName) || groupMemory,
            characterFilterNames: snapshot.mode === 'narrator' ? [] : target.characterFilterNames,
            narratorOwnerIds: snapshot.mode === 'narrator' ? target.ownerIds : undefined,
            usePrimaryTitle: !characterMemories.has(target.lorebookName),
        })),
        sceneContext: buildMemorySceneData(compiledScene, range),
        chatRef: sceneContext?.chatRef,
        profile,
    }, { signal, isCurrent: () => isSceneContextCurrent(sceneContext), onSaved: options.onSaved,
        onAcknowledged: data => applyStmbProgressResult(sceneContext, data) });
    if (!result.operation) options.onSaved?.(result);
    if (result.operation) await finishStmbSavedProgress(sceneContext, result.operation.id, result);
    throwIfStmbAborted(signal);

    for (const entry of result?.entries || []) worldInfoCache.delete(entry.lorebookName);
    await applyPostSaveLorebookEffects(lorebookName, range, sceneContext, Boolean(result.operation));
    for (const target of targets) {
        if (getModuleSettings().refreshEditor !== false) {
            try {
                await Promise.resolve(reloadEditor(target.lorebookName));
            } catch (error) {
                console.warn('STMB group target refresh failed', { lorebookName: target.lorebookName, error });
            }
        }
    }
    showOrderClampNotifications(result?.orderClampNotifications);
    const shouldClearSceneMarkers = !result.operation && !keepSceneMarkers && getModuleSettings().autoClearSceneAfterMemory === true;
    if (isSceneContextCurrent(sceneContext)) {
        if (!result.operation) setHighestProcessedMessageId(range.sceneEnd);
        if (shouldClearSceneMarkers) clearSceneMarkers();
    } else {
        queueDeferredPostSaveEffects(sceneContext, {
            ...(result.operation ? {} : { highestProcessedMessageId: range.sceneEnd }),
            clearSceneMarkers: shouldClearSceneMarkers,
        });
    }
    return {
        lorebookName,
        memory: groupMemory,
        entry: result?.entries?.[0] || null,
        entries: result?.entries || [],
    };
}

async function saveMemoryObjectToLorebook(memoryObject, { lorebookName, range, compiledScene, profile, keepSceneMarkers = false, sceneContext = null, signal = null, showSuccessToast = true, operation, onSaved }) {
    throwIfStmbAborted(signal);
    const result = await saveStmbMemoryEntry({
        operation,
        lorebookName,
        storage: getLorebookStorageForRequest(lorebookName),
        memoryObject,
        sceneContext: buildMemorySceneData(compiledScene, range),
        chatRef: sceneContext?.chatRef,
        profile,
    }, { signal, isCurrent: () => isSceneContextCurrent(sceneContext), onSaved,
        onAcknowledged: data => applyStmbProgressResult(sceneContext, data) });
    if (!result.operation) onSaved?.(result);
    if (result.operation) await finishStmbSavedProgress(sceneContext, result.operation.id, result);
    throwIfStmbAborted(signal);
    worldInfoCache.delete(lorebookName);
    void refreshStmbMacroCache(lorebookName);
    await applyPostSaveLorebookEffects(lorebookName, range, sceneContext, Boolean(result.operation));
    throwIfStmbAborted(signal);
    showOrderClampNotifications(result?.orderClampNotifications);
    const shouldClearSceneMarkers = !result.operation && !keepSceneMarkers && getModuleSettings().autoClearSceneAfterMemory === true;
    if (isSceneContextCurrent(sceneContext)) {
        if (!result.operation) setHighestProcessedMessageId(range.sceneEnd);
        if (shouldClearSceneMarkers) {
            clearSceneMarkers();
        }
    } else {
        queueDeferredPostSaveEffects(sceneContext, {
            ...(result.operation ? {} : { highestProcessedMessageId: range.sceneEnd }),
            clearSceneMarkers: shouldClearSceneMarkers,
        });
    }

    if (showSuccessToast && getModuleSettings().showNotifications) {
        toastr.success(t`Memory saved to "${lorebookName}"`, 'STMB');
    }

    return {
        lorebookName,
        memory: memoryObject,
        entry: result.entry,
    };
}

function clearAutoConsolidationPromptState(targetTier, sceneContext = null) {
    const state = getStmbState(sceneContext);
    const tier = requireSummaryTarget(targetTier);
    delete state.autoConsolidationLastPromptCounts?.[tier];
}

function listSummaryConsolidationPresets() {
    return listCachedArcPromptPresets(stmbSettings)
        .filter(preset => !preset.regenerationOnly && !preset.groupChatOnly)
        .map(preset => ({
            value: preset.key,
            label: preset.displayName,
            prompt: getRequiredArcPromptText(preset.key),
        }));
}

function persistSummaryConsolidationPopupSettings({ targetTier, requiredMin, summaryEntrySettings } = {}) {
    const normalizedTargetTier = requireSummaryTarget(targetTier);
    const nextRequiredMin = normalizeSummaryMinChildren(
        requiredMin,
        getModuleSettings().summaryTierMinimums?.[normalizedTargetTier] ?? getDefaultSummaryMinChildren(normalizedTargetTier),
    );
    const nextSummaryEntrySettings = normalizeLorebookEntrySettings(
        summaryEntrySettings || {},
        getModuleSettings().summaryEntrySettings || {},
    );

    let changed = false;
    if (getModuleSettings().summaryTierMinimums?.[normalizedTargetTier] !== nextRequiredMin) {
        stmbSettings.moduleSettings.summaryTierMinimums[normalizedTargetTier] = nextRequiredMin;
        changed = true;
    }

    if (JSON.stringify(getModuleSettings().summaryEntrySettings || {}) !== JSON.stringify(nextSummaryEntrySettings)) {
        stmbSettings.moduleSettings.summaryEntrySettings = { ...nextSummaryEntrySettings };
        syncSummaryOrderModuleSettings(stmbSettings.moduleSettings, nextSummaryEntrySettings);
        changed = true;
    }

    if (changed) {
        saveSettingsDebounced();
    }

    return {
        targetTier: normalizedTargetTier,
        requiredMin: nextRequiredMin,
        summaryEntrySettings: nextSummaryEntrySettings,
    };
}

async function showSummaryConsolidationPopup({ initialTargetTier = 1, showGoBack = false, initialLorebookName = null } = {}) {
    await firstRunInitArcPromptPresets(stmbSettings);
    const configuredLorebookName = String(resolveLorebookName() || '').trim();
    const selectableLorebooks = getStmbOrdinaryUserLorebookNames();
    const initialBook = initialLorebookName ?? configuredLorebookName;
    let lorebookName = selectableLorebooks.includes(initialBook) ? initialBook : '';
    if (!lorebookName) {
        toastr.info(translate('No memory lorebook currently assigned, no memories found.'), 'STMB');
    }

    let lorebookData = lorebookName ? (await loadWorldInfo(lorebookName) || { entries: {} }) : { entries: {} };
    if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
        lorebookData.entries = {};
    }

    const normalizedTargetTier = requireSummaryTarget(initialTargetTier);
    const summaryEntrySettings = normalizeLorebookEntrySettings(getModuleSettings().summaryEntrySettings || {});
    const buildTierConfigs = data => {
        const groups = groupSummarySources(data?.entries);
        const shared = hasStmbSharedRoles(Object.values(data?.entries || {}));
        return SUMMARY_TARGETS.map(({ tier: targetTier }) => {
            const sourceTier = getSourceTierForTarget(targetTier);
            return {
                value: targetTier,
                label: getSummaryTierLabel(targetTier),
                sourceLabel: getSummaryTierLabel(sourceTier),
                sourcePlural: pluralizeSummaryLabel(getSummaryTierLabel(sourceTier)),
                requiredMin: normalizeSummaryMinChildren(
                    getModuleSettings().summaryTierMinimums?.[targetTier],
                    getDefaultSummaryMinChildren(targetTier),
                ),
                candidates: filterStmbMemoryRole(groups.get(sourceTier) || [], 'group', shared).map(entry => ({
                    uid: entry.uid,
                    title: entry.comment || entry.title || `#${entry.uid}`,
                })),
            };
        });
    };

    const popupResult = await showSummaryConsolidationOptionsPopup({
        initialTargetTier: normalizedTargetTier,
        tierOptions: SUMMARY_TARGETS.map(({ tier, key, label }) => ({
            value: tier,
            label: translate(label, 'STMemoryBooks_Tier_' + key),
        })),
        tierConfigs: buildTierConfigs(lorebookData),
        lorebooks: selectableLorebooks,
        selectedLorebookName: lorebookName,
        presets: listSummaryConsolidationPresets(),
        defaultPresetKey: getChatConsolidationPromptKey(),
        requiredMin: normalizeSummaryMinChildren(
            getModuleSettings().summaryTierMinimums?.[normalizedTargetTier],
            getDefaultSummaryMinChildren(normalizedTargetTier),
        ),
        maxItemsPerPass: 15,
        maxPasses: 10,
        tokenTarget: getModuleSettings().tokenWarningThreshold ?? 30000,
        disableOriginals: true,
        summaryEntrySettings,
        hasLorebook: Boolean(lorebookName),
        onLorebookChange: async selectedLorebookName => {
            if (!selectableLorebooks.includes(selectedLorebookName)) {
                throw new Error('The selected Memory Book is unavailable.');
            }
            const selectedLorebookData = await loadWorldInfo(selectedLorebookName);
            if (!selectedLorebookData?.entries || typeof selectedLorebookData.entries !== 'object') {
                throw new Error('Failed to load the selected Memory Book.');
            }
            lorebookName = selectedLorebookName;
            lorebookData = selectedLorebookData;
            return { hasLorebook: true, tierConfigs: buildTierConfigs(lorebookData) };
        },
        allowPresetRebuild: true,
        showGoBack,
        onPresetRebuild: async () => {
            const result = await recreateBuiltInArcPromptOverridesFile();
            toastr.success(t`Recreated ${result.replaced} built-in consolidation prompt overrides`, 'STMB');
            return listSummaryConsolidationPresets();
        },
        onPersist: persistSummaryConsolidationPopupSettings,
    });

    if (popupResult.action !== 'run') {
        return null;
    }
    lorebookName = String(popupResult.lorebookName || '').trim();
    if (!lorebookName || !selectableLorebooks.includes(lorebookName)) {
        toastr.info(translate('Summary consolidation requires a memory lorebook. No lorebook assigned.'), 'STMB');
        return null;
    }

    const persisted = persistSummaryConsolidationPopupSettings({
        targetTier: popupResult.targetTier,
        requiredMin: popupResult.requiredMin,
        summaryEntrySettings: popupResult.summaryEntrySettings,
    });

    return createSummaryForTier(popupResult.targetTier, {
        requiredMin: persisted.requiredMin,
        presetKey: popupResult.presetKey,
        promptText: popupResult.promptText,
        maxItemsPerPass: popupResult.maxItemsPerPass,
        maxPasses: popupResult.maxPasses,
        tokenTarget: popupResult.tokenTarget,
        disableOriginals: popupResult.disableOriginals,
        selectedEntryIds: popupResult.selectedEntryIds,
        summaryEntrySettings: persisted.summaryEntrySettings,
        lorebookName,
        includeLinkedGroupBooks: lorebookName === configuredLorebookName,
    });
}

/** Offers the first ready selected tier at or above the newly available target. */
async function maybePromptAutoConsolidation(minTargetTier, options = {}) {
    try {
        const sceneContext = options?.sceneContext || null;
        const settings = getModuleSettings();
        if (!settings.autoConsolidationPromptEnabled) return;
        const minimum = requireSummaryTarget(minTargetTier);
        const targets = normalizeAutoConsolidationTargetTiers(settings.autoConsolidationTargetTiers)
            .filter(tier => tier >= minimum);
        if (!targets.length) return;

        const lorebookName = String(options?.lorebookName || resolveLorebookName() || '').trim();
        if (!lorebookName) {
            return;
        }

        if (sceneContext && !isSceneContextCurrent(sceneContext)) {
            queueDeferredPostSaveEffects(sceneContext, {
                autoConsolidationChecks: [{
                    targetTier: minimum,
                    lorebookName,
                }],
            });
            return;
        }

        const lorebookData = await loadWorldInfo(lorebookName) || { entries: {} };
        if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
            lorebookData.entries = {};
        }

        const groups = groupSummarySources(lorebookData.entries, { sort: false });
        const shared = hasStmbSharedRoles(Object.values(lorebookData.entries));
        for (const targetTier of targets) {
            const requiredMin = normalizeSummaryMinChildren(
                settings.summaryTierMinimums?.[targetTier],
                getDefaultSummaryMinChildren(targetTier),
            );
            const sourceTier = getSourceTierForTarget(targetTier);
            const eligibleCount = filterStmbMemoryRole(groups.get(sourceTier) || [], 'group', shared).length;
            if (eligibleCount < requiredMin) continue;

            if (sceneContext && !isSceneContextCurrent(sceneContext)) {
                queueDeferredPostSaveEffects(sceneContext, { autoConsolidationChecks: [{ targetTier: minimum, lorebookName }] });
                return;
            }
            const state = getStmbState(sceneContext);
            state.autoConsolidationLastPromptCounts ??= {};
            if (state.autoConsolidationLastPromptCounts[targetTier] === eligibleCount) continue;
            state.autoConsolidationLastPromptCounts[targetTier] = eligibleCount;

            const shouldOpen = await showAutoConsolidationPromptPopup({
                eligibleCount,
                requiredMin,
                sourcePlural: pluralizeSummaryLabel(getSummaryTierLabel(sourceTier).toLowerCase()),
                targetLabel: getSummaryTierLabel(targetTier).toLowerCase(),
            });
            if (shouldOpen) {
                await showSummaryConsolidationPopup({ initialTargetTier: targetTier, initialLorebookName: lorebookName });
            }
            return;
        }
    } catch {
        console.error('STMB auto-consolidation prompt check failed');
    }
}


async function commitSummaryCandidates(summaryCandidates, {
    normalizedTargetTier,
    lorebookName,
    titleFormat,
    migrated = false,
    disableOriginals = false,
    summaryEntrySettings = null,
    sourceFingerprints = null,
    sourceIds = null,
    groupPolicy = null,
    showSuccessToast = true,
    signal = null,
    checkpoint = null,
    persistCheckpoint = () => {},
}) {
    throwIfStmbAborted(signal);
    const request = {
        batchId: createAikobotsUuid(),
        batchCreatedAt: Date.now(),
        lorebookName,
        storage: getLorebookStorageForRequest(lorebookName),
        summaryCandidates,
        groupPolicy,
        targetTier: normalizedTargetTier,
        titleFormat,
        migrated,
        disableOriginals,
        summaryEntrySettings: summaryEntrySettings || getModuleSettings().summaryEntrySettings || {},
        sourceFingerprints,
        sourceIds: sourceIds ? Array.from(sourceIds).map(String) : null,
        recovery: checkpoint?.recovery || buildConsolidationRecoveryContext(buildStmbSceneContext(), createAikobotsUuid()),
    };
    let result;
    try {
        result = checkpoint
            ? await saveConsolidationBatch(checkpoint, request, {
                send: pending => commitStmbSummaries(pending, { signal }),
                persist: persistCheckpoint,
            })
            : await commitStmbSummaries(request, { signal });
    } finally {
        worldInfoCache.delete(lorebookName);
    }
    throwIfStmbAborted(signal);
    void refreshStmbMacroCache(lorebookName);
    const createdEntries = Array.isArray(result?.createdEntries) ? result.createdEntries : [];
    await applyPostSummarySaveLorebookEffects(lorebookName);
    showOrderClampNotifications(result?.orderClampNotifications);

    if (showSuccessToast && getModuleSettings().showNotifications) {
        toastr.success(
            t`${getSummaryTierLabel(normalizedTargetTier)} summary saved to "${lorebookName}"`,
            'STMB',
        );
    }

    lastFailedSummaryContext = null;

    return createdEntries;
}

async function runPostConsolidationCommitFlow({
    created,
    normalizedTargetTier,
    lorebookName,
    sceneContext = null,
} = {}) {
    if (Number(created || 0) <= 0) {
        return;
    }

    const targetTier = requireSummaryTarget(normalizedTargetTier);
    if (!sceneContext || isSceneContextCurrent(sceneContext)) clearAutoConsolidationPromptState(targetTier, sceneContext);
    if (targetTier < MAX_SUMMARY_TIER) {
        await maybePromptAutoConsolidation(targetTier + 1, {
            sceneContext,
            lorebookName,
        });
    }
}

/**
 * Normalizes the requested number of prior memories included as context.
 */
function normalizeMemoryContextCount(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed)
        ? Math.max(0, Math.min(7, Math.trunc(parsed)))
        : 0;
}

function buildMemoryRequestSettings(summaryCount = 0, moduleSettings = stmbSettings.moduleSettings) {
    return {
        ...stmbSettings,
        moduleSettings: {
            ...(moduleSettings || {}),
            defaultMemoryCount: normalizeMemoryContextCount(summaryCount),
        },
    };
}

/** Releases canceled/pre-write work, but never discards an uncertain save. */
async function executeMemoryJob(job, context) {
    const payload = job.payload ||= {};
    if (payload.operationId && !payload.resumePostSaveResult) {
        const previous = await cancelUnstartedStmbOperation(job.sceneContext.chatRef, payload.operationId);
        if (previous.canceled) delete payload.operationId;
        else if (['saved', 'applied'].includes(previous.operation?.state)) {
            payload.resumePostSaveResult = { lorebookName: job.lorebookName || payload.lorebookName, operationId: payload.operationId, memorySaved: true };
        }
    }
    try {
        return await runMemoryJob(job, context);
    } finally {
        if (payload.operationId) {
            try {
                const result = await cancelUnstartedStmbOperation(job.sceneContext.chatRef, payload.operationId);
                if (result.canceled) delete payload.operationId;
            } catch { /* Keep the durable record and retry identity when cleanup cannot be acknowledged. */ }
        }
    }
}

/** Runs preflight, generation, approval, and the acknowledged server save. */
async function runMemoryJob(job, context) {
    const payload = job?.payload || {};
    const range = job?.range || payload.range || null;
    const lorebookName = String(job?.lorebookName || payload.lorebookName || '').trim();
    const requestSettings = buildMemoryRequestSettings(payload.summaryCount, payload.moduleSettings);
    const groupPolicy = {
        isGroupChat: job.sceneContext?.isGroupChat,
        ...(payload.groupPolicy || payload.compiledScene?.metadata?.groupPolicy),
    };
    const profile = buildEffectiveMemoryProfile(payload.profile || getChatMemoryProfile(stmbSettings, job?.profileIndex ?? null), groupPolicy);
    const jobContextSettingKey = Object.hasOwn(payload, 'contextSettingKey')
        ? payload.contextSettingKey
        : STMB_CONTEXT_NONE_KEY;
    const multiCharacterSnapshot = normalizeMultiCharacterSnapshot(payload);
    payload.operationId ||= createAikobotsUuid();

    if (!Number.isInteger(Number(range?.sceneStart)) || !Number.isInteger(Number(range?.sceneEnd))) {
        throw new Error('Memory job is missing a valid scene range.');
    }
    if (!lorebookName) {
        throw new Error('Memory job is missing a lorebook.');
    }
    if (payload.resumePostSaveResult) {
        if (payload.resumePostSaveResult.operationId) await finishStmbSavedProgress(job.sceneContext, payload.resumePostSaveResult.operationId);
        context.setResult(payload.resumePostSaveResult);
        context.setState('post_save', { detail: 'Resuming post-save actions' });
        await maybePromptAutoConsolidation(1, {
            sceneContext: job?.sceneContext || null,
            lorebookName,
        });
        try {
            const savedLorebookNames = Array.isArray(payload.memoryAssistanceLorebookNames)
                ? payload.memoryAssistanceLorebookNames
                : [
                    lorebookName,
                    ...(multiCharacterSnapshot ? buildManualGroupCopyTargets(multiCharacterSnapshot, lorebookName).map(target => target.lorebookName) : []),
                ];
            for (const assistanceJob of buildQueuedMemoryAssistanceJobs({
                lorebookNames: savedLorebookNames,
                compiledScene: payload.compiledScene,
                range,
                settings: requestSettings,
                profile,
                sceneContext: job?.sceneContext || null,
            })) {
                enqueueStmbJob(assistanceJob);
            }
        } catch (error) {
            if (isStmbAbortError(error)) throw error;
            console.warn('STMB Memory Assistance planning after memory save failed');
            throw new Error(translate('Memory was saved, but Memory Assistance could not be queued.', 'STMemoryBooks_ClipReview_PostSaveQueueFailed'));
        }
        return;
    }

    context.setState('capturing_scene', {
        detail: `Messages ${range.sceneStart}-${range.sceneEnd}`,
    });
    const skipSystemMessages = typeof payload.skipSystemMessages === 'boolean'
        ? payload.skipSystemMessages
        : !requestSettings.moduleSettings?.unhideBeforeMemory;
    const sceneCapture = payload.compiledScene
        ? { compiledScene: structuredClone(payload.compiledScene) }
        : await captureStmbSceneRange(range, {
            skipSystemMessages,
            sceneContext: job?.sceneContext || buildStmbSceneContext(),
            collectNarratorCast: multiCharacterSnapshot?.mode === 'narrator',
        });
    const compiledScene = sceneCapture?.compiledScene;
    if (multiCharacterSnapshot) {
        compiledScene.metadata = {
            ...(compiledScene.metadata || {}),
            groupName: compiledScene?.metadata?.groupName || job?.sceneContext?.groupName || '',
            stmbPromptTarget: 'group',
            characterFilterNames: multiCharacterSnapshot.mode === 'group'
                ? normalizeStmbCharacterFilterNames(multiCharacterSnapshot.characterFilterNames)
                : [],
            narratorParticipantIds: multiCharacterSnapshot.mode === 'narrator'
                ? [...(multiCharacterSnapshot.participantIds || [])]
                : [],
        };
    }

    applyStmbGroupPolicy(profile, compiledScene, groupPolicy);
    const operationTargets = [
        { name: lorebookName, storage: getLorebookStorageForRequest(lorebookName) },
        ...(multiCharacterSnapshot ? buildManualGroupCopyTargets(multiCharacterSnapshot, lorebookName).map(target => ({ name: target.lorebookName, storage: getLorebookStorageForRequest(target.lorebookName) })) : []),
    ];
    const operation = operationTargets.every(target => target.storage === 'user')
        ? { id: payload.operationId, startUuid: compiledScene.metadata.sceneStartUuid, endUuid: compiledScene.metadata.sceneEndUuid, fingerprint: compiledScene.metadata.sourceFingerprint,
            hideRanges: buildPostSaveHideRanges(range, requestSettings.moduleSettings), clearScene: !payload.keepSceneMarkers && requestSettings.moduleSettings.autoClearSceneAfterMemory === true }
        : undefined;

    if (payload.source === 'catchup') {
        const rawTokenThreshold = payload.tokenWarningThreshold
            ?? requestSettings.moduleSettings?.tokenWarningThreshold
            ?? 30000;
        const parsedTokenThreshold = Number(rawTokenThreshold);
        const tokenThreshold = Number.isFinite(parsedTokenThreshold)
            ? Math.max(1000, Math.trunc(parsedTokenThreshold))
            : 30000;
        const tokenEstimateOptions = {
            profile,
            memoryCount: payload.summaryCount,
        };
        if (Array.isArray(payload.additionalContextEntries)) {
            tokenEstimateOptions.additionalContextEntries = payload.additionalContextEntries;
        } else {
            tokenEstimateOptions.contextSettingKey = jobContextSettingKey;
        }
        const estimatedTokens = await estimateAdvancedMemoryTokens(compiledScene, lorebookName, tokenEstimateOptions);
        if (estimatedTokens > tokenThreshold) {
            throw new Error(
                `/stmb-catchup chunk ${range.sceneStart}-${range.sceneEnd} is estimated at ${estimatedTokens} tokens, above the token warning threshold (${tokenThreshold}). Use a smaller interval or increase the threshold.`,
            );
        }
    }

    if (!requestSettings.moduleSettings?.allowSceneOverlap) {
        const lorebookData = await loadWorldInfo(lorebookName) || { entries: {} };
        if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
            lorebookData.entries = {};
        }

        const overlappingMemory = findOverlappingManagedMemoryEntry(lorebookData.entries, range);
        if (overlappingMemory) {
            const existingRange = overlappingMemory.range;
            throw new Error(`Scene overlaps with existing memory: "${overlappingMemory.title}" (messages ${existingRange.start}-${existingRange.end})`);
        }
    }

    const preflightMessage = getConnectionProfilePreflightMessage(profile);
    if (preflightMessage) throw new Error(preflightMessage);
    if (operation) {
        const prepared = await prepareStmbOperation({ chatRef: job.sceneContext.chatRef, operation, targets: operationTargets });
        if (['saved', 'applied'].includes(prepared.operation.state)) {
            payload.resumePostSaveResult = { lorebookName, operationId: payload.operationId, memorySaved: true };
            return runMemoryJob(job, context);
        }
    }

    for (;;) {
        const preflightMessage = getConnectionProfilePreflightMessage(profile);
        if (preflightMessage) {
            throw new Error(preflightMessage);
        }

        context.setState('assembling_prompt', { detail: profile?.name || 'Memory' });
        context.setState('generating', { detail: profile?.name || 'Memory' });
        let memoryCandidate = await requestStructuredMemory(
            compiledScene,
            profile,
            lorebookName,
            payload.summaryCount,
            context.signal,
            wait => context.setState('generating', {
                detail: `Rate limited, retrying in ${Math.max(1, Math.ceil(Math.max(0, Number(wait?.delayMs) || 0) / 1000))}s`,
            }),
            {
                additionalContextEntries: payload.additionalContextEntries,
                moduleSettings: requestSettings.moduleSettings,
                contextSettingKey: jobContextSettingKey,
            },
        );

        if (requestSettings.moduleSettings?.showMemoryPreviews) {
            const approvalResult = await awaitStmbJobApproval(
                context,
                buildMemoryApprovalRequest(memoryCandidate, compiledScene, range, profile),
                { detail: `Messages ${range.sceneStart}-${range.sceneEnd}` },
            );

            if (!approvalResult || approvalResult.decision === 'cancel' || approvalResult.decision === 'reject') {
                context.patch({ state: 'canceled', detail: 'Canceled in approval' });
                return;
            }
            if (approvalResult.decision === 'retry') {
                continue;
            }
            if (approvalResult.editedData && typeof approvalResult.editedData === 'object') {
                memoryCandidate = {
                    title: String(approvalResult.editedData.title || memoryCandidate?.title || '').trim(),
                    content: String(approvalResult.editedData.content || memoryCandidate?.content || '').trim(),
                    keywords: Array.isArray(approvalResult.editedData.keywords)
                        ? approvalResult.editedData.keywords.slice()
                        : Array.isArray(memoryCandidate?.keywords)
                            ? memoryCandidate.keywords.slice()
                            : [],
                };
            }
        }

        const groupTargets = multiCharacterSnapshot
            ? buildManualGroupCopyTargets(multiCharacterSnapshot, lorebookName)
            : [];
        const characterMemories = multiCharacterSnapshot
            ? await generateManualGroupCharacterMemories(
                memoryCandidate,
                compiledScene,
                profile,
                groupTargets,
                payload.summaryCount,
                context.signal,
                wait => context.setState('generating', {
                    detail: `Rate limited, retrying in ${Math.max(1, Math.ceil(Math.max(0, Number(wait?.delayMs) || 0) / 1000))}s`,
                }),
                jobContextSettingKey,
            )
            : new Map();

        context.setState('saving', { detail: lorebookName });
        const onSaved = () => context.setResult({ lorebookName, ...(operation ? { operationId: payload.operationId } : {}), memorySaved: true });
        const saved = multiCharacterSnapshot
            ? await saveManualGroupMemoryObjects(memoryCandidate, characterMemories, multiCharacterSnapshot, {
                operation, onSaved,
                lorebookName,
                range,
                compiledScene,
                profile,
                keepSceneMarkers: Boolean(payload.keepSceneMarkers),
                sceneContext: job?.sceneContext || null,
                signal: context.signal,
            })
            : await saveMemoryObjectToLorebook(memoryCandidate, {
                operation, onSaved,
                lorebookName,
                range,
                compiledScene,
                profile,
                keepSceneMarkers: Boolean(payload.keepSceneMarkers),
                sceneContext: job?.sceneContext || null,
                signal: context.signal,
                showSuccessToast: false,
            });
        context.setResult({
            lorebookName,
            ...(operation ? { operationId: payload.operationId, memorySaved: true } : {}),
            memory: saved?.memory || memoryCandidate,
            entry: saved?.entry || null,
        });

        throwIfStmbAborted(context.signal);
        context.setState('post_save', { detail: 'Running post-save actions' });
        await maybePromptAutoConsolidation(1, {
            sceneContext: job?.sceneContext || null,
            lorebookName,
        });
        return;
    }
}

function ensureStmbJobExecutorsRegistered() {
    if (stmbJobExecutorsRegistered) {
        return;
    }
    registerStmbJobExecutor('memory', executeMemoryJob);
    registerStmbJobExecutor('consolidation', executeConsolidationJob);
    registerStmbJobExecutor('regeneration', executeRegenerationJob);
    stmbJobExecutorsRegistered = true;
}

function createMemoryJobId() {
    return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

async function executeMemoryCreationFromRange(range, options = {}) {
    assertRangeWithinCurrentChat(range);
    const sceneContext = options.sceneContext || buildStmbSceneContext();
    const groupPolicy = captureStmbGroupPolicy(getModuleSettings(), sceneContext);
    const contextSettingKey = getChatContextSettingKey();
    const narratorMode = isCurrentNarratorModeActive(sceneContext);
    const lorebookName = await ensureLorebookName();
    if (!isSceneContextCurrent(sceneContext)) return null;
    let sceneCapture;
    try {
        sceneCapture = options.sceneCapture || await captureStmbSceneRange(range, {
            skipSystemMessages: !getModuleSettings().unhideBeforeMemory,
            sceneContext,
            collectNarratorCast: narratorMode,
        });
    } catch (error) {
        if (!isSceneContextCurrent(sceneContext)) return null;
        const visibilityStats = getSceneMessageVisibilityStats(chat, range.sceneStart, range.sceneEnd);
        const selectedSceneOnlyContainsHiddenMessages = !getModuleSettings().unhideBeforeMemory
            && visibilityStats.hiddenMessageCount > 0
            && visibilityStats.visibleMessageCount === 0
            && /^No visible messages in range \d+-\d+$/.test(String(error?.message || ''));
        if (!selectedSceneOnlyContainsHiddenMessages) throw error;

        toastr.error(
            translate('The selected scene contains only hidden messages. Was this scene processed previously? Unhide the messages, or enable "Include hidden messages for memory generation" in General Settings.'),
            'STMB',
            { timeOut: 0, extendedTimeOut: 0, tapToDismiss: true, closeButton: true },
        );
        return null;
    }
    const compiledScene = sceneCapture?.compiledScene;
    compiledScene.metadata.groupPolicy = groupPolicy;
    if (!getModuleSettings().allowSceneOverlap) {
        const lorebookData = await loadWorldInfo(lorebookName) || { entries: {} };
        if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
            lorebookData.entries = {};
        }

        const overlappingMemory = findOverlappingManagedMemoryEntry(lorebookData.entries, range);
        if (overlappingMemory) {
            const existingRange = overlappingMemory.range;
            console.error(
                `STMemoryBooks: Scene overlap detected with memory: ${overlappingMemory.title} [${existingRange.start}-${existingRange.end}] vs new [${range.sceneStart}-${range.sceneEnd}]`,
            );
            toastr.error(
                t`Scene overlaps with existing memory: "${overlappingMemory.title}" (messages ${existingRange.start}-${existingRange.end})`,
                'STMB',
            );
            return null;
        }
    }

    if (!isSceneContextCurrent(sceneContext)) return null;
    const effectiveSettings = await showAndGetMemorySettings(compiledScene, range, lorebookName, options.profileIndex ?? null);
    if (!effectiveSettings) {
        return null;
    }
    const queuedProfile = await snapshotStmbProfileConnection(effectiveSettings.profileSettings);
    if (!isSceneContextCurrent(sceneContext)) return null;
    applyStmbGroupPolicy(queuedProfile, compiledScene, groupPolicy);
    let multiCharacterSnapshot = null;
    if (sceneContext.isGroupChat) {
        const groupParticipantSnapshot = await prepareGroupMemoryParticipantSnapshot(compiledScene, sceneContext);
        if (!groupParticipantSnapshot) return null;
        if (getModuleSettings().manualModeEnabled && groupParticipantSnapshot.mode !== 'single') multiCharacterSnapshot = groupParticipantSnapshot;
    } else if (isCurrentNarratorModeActive(sceneContext)) {
        multiCharacterSnapshot = await prepareNarratorMemorySnapshot(compiledScene, sceneContext, {
            interactive: options.source !== 'catchup',
        });
        if (!multiCharacterSnapshot) return null;
    }
    ensureStmbJobExecutorsRegistered();
    if (!isSceneContextCurrent(sceneContext)) return null;
    const memoryJobId = createMemoryJobId();
    const requestSettings = buildMemoryRequestSettings(effectiveSettings.summaryCount);
    let afterMemoryJobs = [];
    try {
        afterMemoryJobs = await buildQueuedAfterMemorySidePromptJobs({
            lorebookName,
            compiledScene,
            range,
            settings: requestSettings,
            profile: queuedProfile,
            sceneContext,
            contextSettingKey,
        });
    } catch (error) {
        console.warn('STMB after-memory side prompt planning failed', error);
    }
    const memoryAssistanceLorebookCandidates = [
        lorebookName,
        ...(multiCharacterSnapshot ? buildManualGroupCopyTargets(multiCharacterSnapshot, lorebookName).map(target => target.lorebookName) : []),
    ];
    const memoryAssistanceJobs = buildQueuedMemoryAssistanceJobs({
        lorebookNames: memoryAssistanceLorebookCandidates,
        compiledScene,
        range,
        settings: requestSettings,
        profile: queuedProfile,
        sceneContext,
    });
    const memoryAssistanceLorebookNames = memoryAssistanceJobs.map(job => job.lorebookName);
    const settings = requestSettings.moduleSettings;
    const ordinaryContextKey = !settings.useRegex && await getOrdinaryStmbContextKey(contextSettingKey);
    if (memoryAssistanceLorebookCandidates.every(name => getLorebookStorageForRequest(name) === 'user')
        && ordinaryContextKey !== null && !settings.useRegex && getLorebookStorageForRequest(lorebookName) === 'user') {
        const provider = await buildStmbGenerateData([{ role: 'user', content: '' }], queuedProfile);
        const transport = getStmbBackgroundProvider(provider);
        if (transport && !queuedProfile.connection?.apiKey) {
            const id = createAikobotsUuid();
            const { sceneStartUuid, sceneEndUuid, sourceFingerprint } = compiledScene.metadata;
            const profile = Object.fromEntries(['name', 'promptText', 'titleFormat', 'constVectMode', 'position', 'outletName', 'orderMode',
                'orderValue', 'reverseStart', 'preventRecursion', 'delayUntilRecursion', 'ignoreBudget', 'skipStructuredOutput',
                'useGroupSpecificPrompts', 'characterPromptText', 'groupPromptText'].map(key => [key, queuedProfile[key]]));

            const routing = multiCharacterSnapshot ? {
                mode: multiCharacterSnapshot.mode,
                characterFilterNames: multiCharacterSnapshot.characterFilterNames || [],
                participantIds: multiCharacterSnapshot.participantIds || [],
                presentCharacterNames: compiledScene.metadata.presentCharacterNames || [],
                targets: buildManualGroupCopyTargets(multiCharacterSnapshot, lorebookName).map(target => ({
                    lorebookName: target.lorebookName, characterFilterNames: target.characterFilterNames || [],
                    narratorOwnerIds: target.ownerIds || [], characterName: target.members.length === 1 ? target.members[0].name : '',
                })),
            } : undefined;
            const submission = {
                id, profile, provider: transport, range, lorebookName, routing, ordinaryContextKey,
                characterAware: groupPolicy.characterAware,
                scene: { ...sceneContext, skipSystemMessages: !settings.unhideBeforeMemory },
                operation: { startUuid: sceneStartUuid, endUuid: sceneEndUuid, fingerprint: sourceFingerprint,
                    hideRanges: buildPostSaveHideRanges(range, settings), clearScene: !options.keepSceneMarkers && settings.autoClearSceneAfterMemory === true },
                preview: settings.showMemoryPreviews, summaryCount: effectiveSettings.summaryCount,
                order: settings.promptBlockOrders?.summary, allowOverlap: settings.allowSceneOverlap,
            };
            const followUps = [];
            for (const job of afterMemoryJobs) {
                const next = await prepareSidePromptSubmission(job);
                if (!next) break;
                followUps.push({ ...next, id: createAikobotsUuid() });
            }
            for (const job of memoryAssistanceJobs) {
                const next = await prepareAssistanceSubmission(job, !settings.unhideBeforeMemory);
                if (!next) break;
                followUps.push({ ...next, id: createAikobotsUuid() });
            }
            if (followUps.length === afterMemoryJobs.length + memoryAssistanceJobs.length) {
                await requestStmbJob('submit', { steps: [submission, ...followUps] });
                pollStmbJobs();
                return { queued: true, range, lorebookName };
            }
        }
    }

    enqueueStmbJob({
        id: memoryJobId,
        type: 'memory',
        range,
        lorebookName,
        profileIndex: options.profileIndex ?? null,
        sceneContext,
        characterName: compiledScene?.metadata?.characterName || '',
        chatTitle: compiledScene?.metadata?.chatId || '',
        payload: {
            compiledScene,
            range,
            lorebookName,
            profile: queuedProfile,
            summaryCount: effectiveSettings.summaryCount,
            moduleSettings: structuredClone(requestSettings.moduleSettings),
            contextSettingKey,
            keepSceneMarkers: Boolean(options.keepSceneMarkers),
            source: options.source || 'memory',
            groupPolicy,
            multiCharacterSnapshot,
            memoryAssistanceLorebookNames,
        },
    });
    for (const [parentJobOrder, job] of afterMemoryJobs.entries()) {
        enqueueStmbJob({
            ...job,
            dependsOnJobId: memoryJobId,
            parentJobOrder,
            payload: {
                ...(job.payload || {}),
                dependsOnJobId: memoryJobId,
            },
        });
    }
    for (const [index, job] of memoryAssistanceJobs.entries()) {
        enqueueStmbJob({
            ...job,
            dependsOnJobId: memoryJobId,
            parentJobOrder: afterMemoryJobs.length + index,
            payload: {
                ...(job.payload || {}),
                dependsOnJobId: memoryJobId,
            },
        });
    }
    return {
        queued: true,
        range,
        lorebookName,
    };
}

async function initiateMemoryCreation(options = {}) {
    const range = options?.range ?? getCurrentSceneRange();
    const keepSceneMarkers = Boolean(options?.keepSceneMarkers);
    const profileIndex = options?.profileIndex ?? null;
    const notifyIfBusy = Boolean(options?.notifyIfBusy);
    const sceneContext = options?.sceneContext || buildStmbSceneContext();
    const source = options?.source || 'memory';
    const requiresIdleQueue = Boolean(options?.requiresIdleQueue);
    const pending = await getStmbOperations(sceneContext.chatRef);
    if (!isSceneContextCurrent(sceneContext)) return null;
    if (pending.operations?.length) {
        const jobs = getStmbJobStoreSnapshot(getStmbChatKey(sceneContext));
        const activeOperationIds = new Set([...jobs.runningJobs, ...jobs.queue].map(job => job.payload?.operationId));
        // Active jobs own their recovery; only orphaned operations block queue preparation.
        if (pending.operations.some(operation => !activeOperationIds.has(operation.id))) {
            await reviewStmbOperations();
            return null;
        }
    }

    assertRangeWithinCurrentChat(range);

    if (!validateMemoryCreationContext()) {
        return null;
    }

    if (shouldBlockStmbMemoryPreparation({
        hasActiveTask: hasActiveStmbTasks(),
        hasActiveJob: hasActiveStmbJobs(getStmbChatKey(sceneContext)),
        preparationInProgress: memoryPreparationInProgress,
        requiresIdleQueue,
    })) {
        if (notifyIfBusy) {
            toastr.info(translate('Memory creation is already in progress'), 'STMB');
        }
        return null;
    }

    memoryPreparationInProgress = true;
    try {
        return await executeMemoryCreationFromRange(range, {
            sceneCapture: options.sceneCapture,
            keepSceneMarkers,
            profileIndex,
            sceneContext,
            source,
        });
    } finally {
        memoryPreparationInProgress = false;
    }
}

function getStmbCanonicalEntryNumber(entry) {
    const direct = Number(entry?.STMB_canonicalMemoryNumber ?? entry?.STMB_memoryNumber);
    if (Number.isFinite(direct) && direct > 0) return Math.trunc(direct);
    const parsed = parseSequenceFromTitle(entry?.comment || entry?.title || '');
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
}

function buildGroupConsolidationGapMarkers(targetEntries, primaryEntries, members) {
    const selectedNumbers = targetEntries.map(getStmbCanonicalEntryNumber).filter(Number.isFinite);
    if (selectedNumbers.length < 2) return [];
    const minimum = Math.min(...selectedNumbers);
    const maximum = Math.max(...selectedNumbers);
    const present = new Set(selectedNumbers);
    const primaryNumbers = primaryEntries.map(getStmbCanonicalEntryNumber)
        .filter(number => Number.isFinite(number) && number >= minimum && number <= maximum);
    const missing = primaryNumbers.filter(number => !present.has(number));
    if (missing.length === 0) return [];
    const names = members.map(member => member.name).filter(Boolean);
    const label = names.length <= 1 ? (names[0] || 'this character') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    return missing.map(number => ({
        __stmbGapMarker: true,
        id: `gap-${members.map(member => member.key || member.id).join('-')}-${number}`,
        order: number - 0.5,
        title: `Skipped summaries before ${String(number).padStart(3, '0')}`,
        content: `Some summaries are omitted because ${label} did not participate in them; treat this as a chronological gap, not missing context they should know.`,
    }));
}

/** Builds canonical group and character-lorebook consolidation work items. */
async function buildGroupConsolidationWorkItems(primaryItem, targetTier, requiredMinimum, policy) {
    const sceneContext = buildStmbSceneContext();
    const narratorMode = isCurrentNarratorModeActive(sceneContext);
    if (!policy.characterAware) return [primaryItem];
    if (!getModuleSettings().manualModeEnabled || (!sceneContext.isGroupChat && !narratorMode)) return [primaryItem];
    const narratorConfig = narratorMode ? getCurrentNarratorConfig(sceneContext) : null;
    if (narratorMode) {
        const validation = validateNarratorBindings(narratorConfig, primaryItem.lorebookName, getNarratorOrdinaryLorebookNames());
        if (!validation.valid) throw new Error(formatNarratorBindingIssue(validation.issues[0]));
    }
    const snapshot = narratorMode
        ? {
            mode: 'narrator',
            members: structuredClone(narratorConfig.members),
            bindings: Object.fromEntries(narratorConfig.members.map(member => [member.id, member.lorebookName])),
        }
        : validateManualGroupBindingSnapshot(getManualGroupBindingSnapshot(sceneContext));
    const itemsByLorebook = new Map();
    for (const member of snapshot.members) {
        const lorebookName = String(snapshot.bindings[member.key || member.id] || '').trim();
        if (!lorebookName || (narratorMode && lorebookName === primaryItem.lorebookName)) continue;
        if (!itemsByLorebook.has(lorebookName)) itemsByLorebook.set(lorebookName, { lorebookName, members: [] });
        itemsByLorebook.get(lorebookName).members.push(member);
    }
    if (itemsByLorebook.size === 0) return [primaryItem];

    const selectedNumbers = new Set(primaryItem.sourceEntries.map(getStmbCanonicalEntryNumber).filter(Number.isFinite));
    const ready = [{ ...primaryItem, role: 'group', hasGroupCharacterTopology: true, routingMode: narratorMode ? 'narrator' : 'group' }];
    const skipped = [];
    for (const item of itemsByLorebook.values()) {
        const data = await loadWorldInfo(item.lorebookName) || { entries: {} };
        const realEntries = filterStmbMemoryRole(identifyEligibleSummarySourceEntries(data.entries || {}, targetTier), 'character', item.lorebookName === primaryItem.lorebookName, item.members.map(member => member.characterFilterName))
            .filter(entry => (selectedNumbers.size === 0 || selectedNumbers.has(getStmbCanonicalEntryNumber(entry)))
                && (!narratorMode || item.members.some(member => (entry.STMB_narratorOwnerIds || []).includes(member.id))));
        const gapMarkers = buildGroupConsolidationGapMarkers(realEntries, primaryItem.sourceEntries, item.members);
        const workItem = {
            lorebookName: item.lorebookName,
            sourceEntries: realEntries,
            selectedEntryIds: realEntries.map(entry => String(entry.uid)),
            gapMarkers,
            members: item.members,
            role: 'character',
            hasGroupCharacterTopology: true,
            routingMode: narratorMode ? 'narrator' : 'group',
        };
        if (realEntries.length >= requiredMinimum) ready.push(workItem);
        else skipped.push(workItem);
    }
    if (skipped.length > 0) {
        const popup = new Popup(DOMPurify.sanitize(`
            <h3 data-i18n="Some lorebooks are below the threshold">Some lorebooks are below the threshold</h3>
            <p data-i18n="Continue with the ready lorebooks?">Continue with the ready lorebooks?</p>
            <strong data-i18n="Ready">Ready</strong><ul>${ready.map(item => `<li>${escapeHtml(item.lorebookName)} (${item.sourceEntries.length})</li>`).join('')}</ul>
            <strong data-i18n="Skipped">Skipped</strong><ul>${skipped.map(item => `<li>${escapeHtml(item.lorebookName)} (${item.sourceEntries.length}/${requiredMinimum})</li>`).join('')}</ul>
        `), POPUP_TYPE.CONFIRM, '', { okButton: translate('Continue'), cancelButton: translate('Cancel') });
        if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return [];
    }
    return ready;
}

export async function createSummaryForTier(targetTier, options = {}) {
    const sceneContext = buildStmbSceneContext();
    const groupPolicy = captureStmbGroupPolicy(getModuleSettings(), sceneContext);
    const normalizedTargetTier = requireSummaryTarget(targetTier);
    if (hasActiveStmbTasks()) {
        throw new Error('STMB generation is already in progress');
    }
    await firstRunInitArcPromptPresets(stmbSettings);

    const requestedLorebookName = String(options.lorebookName || '').trim();
    if (requestedLorebookName && !getStmbOrdinaryUserLorebookNames().includes(requestedLorebookName)) {
        throw new Error(translate('The selected Memory Book is unavailable.'));
    }
    const lorebookName = requestedLorebookName || await ensureLorebookName();
    const lorebookData = await loadWorldInfo(lorebookName) || { entries: {} };
    if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
        lorebookData.entries = {};
    }

    migrateLorebookSummarySchema(lorebookData);
    const selectedEntryIds = Array.isArray(options.selectedEntryIds)
        ? options.selectedEntryIds.map(value => String(value))
        : null;
    const sharedRoles = hasStmbSharedRoles(Object.values(lorebookData.entries));
    const sourceEntries = resolveSelectedSummarySourceEntries(
        lorebookData.entries,
        normalizedTargetTier,
        selectedEntryIds,
    ).filter(entry => !sharedRoles || getStmbMemoryRole(entry) === 'group');
    const configuredMinimum = getModuleSettings().summaryTierMinimums?.[normalizedTargetTier];
    const requiredMinimum = normalizeSummaryMinChildren(
        options.requiredMin,
        configuredMinimum ?? getDefaultSummaryMinChildren(normalizedTargetTier),
    );
    if (sourceEntries.length < requiredMinimum) {
        throw new Error(
            `Not enough ${getSummaryTierLabel(normalizedTargetTier - 1).toLowerCase()} entries to create a ${getSummaryTierLabel(normalizedTargetTier).toLowerCase()} summary (${sourceEntries.length}/${requiredMinimum})`,
        );
    }

    const profile = getChatMemoryProfile(stmbSettings, options.profileIndex ?? null, true);
    const presetKey = typeof options.presetKey === 'string' && options.presetKey.trim()
        ? options.presetKey.trim()
        : getChatConsolidationPromptKey();
    const promptText = typeof options.promptText === 'string' && options.promptText.trim()
        ? options.promptText
        : getRequiredArcPromptText(presetKey);
    const chosenSummaryEntrySettings = normalizeLorebookEntrySettings(
        options.summaryEntrySettings || getModuleSettings().summaryEntrySettings || {},
        getModuleSettings().summaryEntrySettings || {},
    );
    const primaryWorkItem = {
        lorebookName,
        sourceEntries,
        selectedEntryIds: sourceEntries.map(entry => String(entry.uid)),
        gapMarkers: [],
    };
    const workItems = options.includeLinkedGroupBooks === false
        ? [primaryWorkItem]
        : await buildGroupConsolidationWorkItems(primaryWorkItem, normalizedTargetTier, requiredMinimum, groupPolicy);
    if (workItems.length === 0) return { queued: false, canceled: true };

    ensureStmbJobExecutorsRegistered();
    const queuedProfile = await snapshotStmbProfileConnection(profile);
    for (const workItem of workItems) {
        const workItemPrompt = buildConsolidationWorkItemPrompt(
            workItem,
            { presetKey, promptText },
            workItem.role === 'group' && workItem.hasGroupCharacterTopology
                ? getRequiredArcPromptText(GROUP_CHAT_CONSOLIDATION_PRESET_KEY)
                : '',
        );
        const maxItemsPerPass = Math.max(1, Math.trunc(Number(options.maxItemsPerPass) || 15));
        const maxPasses = Math.max(1, Math.trunc(Number(options.maxPasses) || 10));
        const tokenTarget = Math.max(1000, Math.trunc(Number(options.tokenTarget) || (getModuleSettings().tokenWarningThreshold ?? 30000)));
        const titleFormat = options.titleFormat?.trim() ? options.titleFormat : getDefaultSummaryTitleFormat(normalizedTargetTier);
        if (workItems.length === 1 && !sharedRoles && !sceneContext.isGroupChat && sceneContext.chatRef?.type === 'character'
            && !workItem.gapMarkers?.length && !queuedProfile.connection?.apiKey && getLorebookStorageForRequest(lorebookName) === 'user') {
            const provider = getStmbBackgroundProvider(await buildStmbGenerateData([{ role: 'user', content: '' }], queuedProfile));
            if (provider) {
                const order = getModuleSettings().promptBlockOrders?.consolidation;
                const previous = identifyManagedSummaryEntries(lorebookData.entries, normalizedTargetTier).at(-1);
                const estimate = await estimateSummaryPromptTokens(buildSummaryAnalysisPrompt({
                    briefs: buildBriefsFromEntries(sourceEntries, translate), previousSummary: previous?.content,
                    previousOrder: parseSequenceFromTitle(previous?.comment), targetTier: normalizedTargetTier, promptText: workItemPrompt.promptText, blockOrder: order,
                }));
                if (estimate.total <= tokenTarget) {
                    await submitStmbJob({
                        type: 'consolidation', lorebookName, scene: sceneContext, provider, preview: getModuleSettings().showConsolidationPreviews,
                        summary: {
                            targetTier: normalizedTargetTier, titleFormat, maxItemsPerPass, maxPasses, tokenTarget, requiredMin: requiredMinimum,
                            sources: sourceEntries.map(entry => ({ uid: entry.uid, hash: stableHashString(fingerprintLorebookEntry(entry)) })),
                            promptText: workItemPrompt.promptText, order, disableOriginals: Boolean(options.disableOriginals),
                            summaryEntrySettings: chosenSummaryEntrySettings, skipStructuredOutput: queuedProfile.skipStructuredOutput,
                        },
                    });
                    continue;
                }
            }
        }
        enqueueStmbJob({
            type: 'consolidation',
            lorebookName: workItem.lorebookName,
            sceneContext,
            characterName: name2 || '',
            chatTitle: getCurrentChatId() || '',
            title: getSummaryTierLabel(normalizedTargetTier),
            detail: `${workItem.lorebookName}: ${getSummaryTierLabel(getSourceTierForTarget(normalizedTargetTier))} -> ${getSummaryTierLabel(normalizedTargetTier)}`,
            payload: {
                lorebookName: workItem.lorebookName,
                groupPolicy,
                normalizedTargetTier,
                selectedEntryIds: workItem.selectedEntryIds,
                gapMarkers: structuredClone(workItem.gapMarkers || []),
                requiredMin: requiredMinimum,
                profileIndex: options.profileIndex ?? null,
                profile: queuedProfile,
                presetKey: workItemPrompt.presetKey,
                promptText: workItemPrompt.promptText,
                maxItemsPerPass, maxPasses, tokenTarget,
                disableOriginals: Boolean(options.disableOriginals),
                summaryEntrySettings: chosenSummaryEntrySettings,
                titleFormat,
            },
        });
    }
    return {
        queued: true,
        lorebookName,
        targetTier: normalizedTargetTier,
        jobCount: workItems.length,
    };
}

function buildSummaryRepairHandler(contextBase = {}) {
    return async correctedRaw => {
        const context = { ...contextBase, ...(lastFailedSummaryContext || {}) };
        context.normalizedTargetTier = requireSummaryTarget(context.normalizedTargetTier);
        const repairTask = createStmbTask('STMB:summary-manual-repair');
        const checkpoint = { completedEntries: [], completedCandidates: [] };
        try {
            const freshLorebookData = await loadWorldInfo(context.lorebookName) || { entries: {} };
            if (!freshLorebookData.entries || typeof freshLorebookData.entries !== 'object') {
                freshLorebookData.entries = {};
            }
            const freshMigrated = migrateLorebookSummarySchema(freshLorebookData);
            const freshSourceEntries = resolveSelectedSummarySourceEntries(
                freshLorebookData.entries,
                context.normalizedTargetTier,
                context.selectedEntryIds ?? null,
            );
            const analysisEntries = [
                ...freshSourceEntries,
                ...(Array.isArray(context.gapMarkers) ? context.gapMarkers.filter(marker => marker?.__stmbGapMarker) : []),
            ];
            const correctedParsed = parseSummaryJsonResponse(correctedRaw);
            const { summaryCandidates } = createSummaryCandidatesFromResponse(correctedParsed, analysisEntries);
            if (summaryCandidates.length === 0) {
                throw new Error(`Model did not return a usable ${getSummaryTierLabel(context.normalizedTargetTier).toLowerCase()} summary`);
            }
            checkpoint.recovery = buildConsolidationRecoveryContext(context.sceneContext || buildStmbSceneContext(), createAikobotsUuid());
            await commitSummaryCandidates(summaryCandidates, {
                checkpoint,
                normalizedTargetTier: context.normalizedTargetTier,
                lorebookName: context.lorebookName,
                titleFormat: context.titleFormat,
                migrated: freshMigrated,
                disableOriginals: Boolean(context.disableOriginals),
                summaryEntrySettings: normalizeLorebookEntrySettings(
                    context.summaryEntrySettings || getModuleSettings().summaryEntrySettings || {},
                    getModuleSettings().summaryEntrySettings || {},
                ),
                sourceFingerprints: buildSummarySourceFingerprints(freshSourceEntries),
                signal: repairTask.signal,
            });
        } finally {
            repairTask.cleanup();
        }
        // The follow-up can start another generation, which requires an idle task list.
        await runPostConsolidationCommitFlow({
            created: checkpoint.completedEntries.length,
            normalizedTargetTier: context.normalizedTargetTier,
            lorebookName: context.lorebookName,
            sceneContext: context.sceneContext || null,
        });
        await completeConsolidationCheckpoints(checkpoint);
        return true;
    };
}

async function runSummaryConsolidationNow(payload = {}, signal = null, onRateLimitWait = null, context = null) {
    const normalizedTargetTier = requireSummaryTarget(payload.normalizedTargetTier ?? payload.targetTier);
    const lorebookName = String(payload.lorebookName || '').trim() || await ensureLorebookName();
    worldInfoCache.delete(lorebookName);
    if (payload.consolidationNeedsReview) {
        await loadWorldInfo(lorebookName);
        throw Object.assign(new Error(translate('This consolidation has no save receipt. Review saved summaries and start a new consolidation.')), { name: 'StmbJobNeedsReview', status: 409 });
    }
    const checkpoint = payload.consolidationCommit || {
        preview: Boolean(getModuleSettings().showConsolidationPreviews && context),
        completedEntries: [], completedCandidates: [], rejectedIds: [], pending: null,
    };
    if (checkpoint.pending && requireSummaryTarget(checkpoint.pending.targetTier) !== normalizedTargetTier) {
        throw new RangeError('Consolidation checkpoint tier differs from the queued tier.');
    }
    checkpoint.recovery ||= buildConsolidationRecoveryContext(payload.sceneContext || context?.job?.sceneContext || buildStmbSceneContext(), createAikobotsUuid());
    const persistCheckpoint = () => context?.patch({ payload: { ...context.job.payload, consolidationCommit: checkpoint } });
    persistCheckpoint();
    /** Resumes post-save effects without sending another generation or commit. */
    const finishSaved = async () => {
        await applyPostSummarySaveLorebookEffects(lorebookName);
        await runPostConsolidationCommitFlow({ created: checkpoint.completedEntries.length, normalizedTargetTier, lorebookName, sceneContext: payload.sceneContext || null });
        await completeConsolidationCheckpoints(checkpoint);
        return { lorebookName, targetTier: normalizedTargetTier, summaryCandidates: checkpoint.completedCandidates, entries: checkpoint.completedEntries, leftovers: checkpoint.preview ? checkpoint.rejectedIds : (checkpoint.leftovers || []) };
    };
    if (checkpoint.pending) {
        context?.setState('saving', { detail: lorebookName });
        await commitSummaryCandidates(checkpoint.pending.summaryCandidates, {
            normalizedTargetTier, lorebookName, signal, checkpoint, persistCheckpoint, showSuccessToast: false,
        });
    }
    if (!checkpoint.preview && checkpoint.completedEntries.length > 0) return await finishSaved();
    const lorebookData = await loadWorldInfo(lorebookName) || { entries: {} };
    if (!lorebookData.entries || typeof lorebookData.entries !== 'object') {
        lorebookData.entries = {};
    }

    const migrated = migrateLorebookSummarySchema(lorebookData);
    const selectedEntryIds = Array.isArray(payload.selectedEntryIds)
        ? payload.selectedEntryIds.map(value => String(value))
        : null;
    const consumedIds = getConsolidationConsumedIds(checkpoint);
    const realSourceEntries = resolveSelectedSummarySourceEntries(
        lorebookData.entries,
        normalizedTargetTier,
        selectedEntryIds,
    ).filter(entry => !consumedIds.has(String(entry.uid)));
    if (realSourceEntries.length === 0 && consumedIds.size > 0) return await finishSaved();
    const gapMarkers = (Array.isArray(payload.gapMarkers) ? payload.gapMarkers : [])
        .filter(marker => marker?.__stmbGapMarker)
        .map(marker => structuredClone(marker));
    const configuredMinimum = getModuleSettings().summaryTierMinimums?.[normalizedTargetTier];
    const requiredMinimum = normalizeSummaryMinChildren(
        payload.requiredMin,
        configuredMinimum ?? getDefaultSummaryMinChildren(normalizedTargetTier),
    );
    if (realSourceEntries.length < requiredMinimum && consumedIds.size === 0) {
        throw new Error(
            `Not enough ${getSummaryTierLabel(normalizedTargetTier - 1).toLowerCase()} entries to create a ${getSummaryTierLabel(normalizedTargetTier).toLowerCase()} summary (${realSourceEntries.length}/${requiredMinimum})`,
        );
    }

    const existingSummaries = filterStmbMemoryRole(identifyManagedSummaryEntries(lorebookData.entries, normalizedTargetTier),
        getStmbMemoryRole(realSourceEntries[0]), hasStmbSharedRoles(Object.values(lorebookData.entries)), realSourceEntries[0]?.characterFilter?.names || []);
    const previousSummary = existingSummaries.at(-1) || null;
    const profile = payload.profile || getChatMemoryProfile(stmbSettings, payload.profileIndex ?? null, true);
    const chosenSummaryEntrySettings = normalizeLorebookEntrySettings(
        payload.summaryEntrySettings || getModuleSettings().summaryEntrySettings || {},
        getModuleSettings().summaryEntrySettings || {},
    );
    const titleFormat = typeof payload.titleFormat === 'string' && payload.titleFormat.trim()
        ? payload.titleFormat
        : getDefaultSummaryTitleFormat(normalizedTargetTier);
    // Compare against the sources used for generation, not their earlier queue-time state.
    const sourceFingerprints = buildSummarySourceFingerprints(realSourceEntries);
    const sourceLabel = getSummaryTierLabel(getSourceTierForTarget(normalizedTargetTier));
    const targetLabel = getSummaryTierLabel(normalizedTargetTier);

    try {
        const buildAnalysisOptions = (lockedSummaries = []) => ({
            debugLorebookName: lorebookName,
            presetKey: typeof payload.presetKey === 'string' && payload.presetKey.trim() ? payload.presetKey.trim() : getChatConsolidationPromptKey(),
            promptText: typeof payload.promptText === 'string' && payload.promptText.trim() ? payload.promptText : null,
            maxItemsPerPass: Math.max(1, Math.trunc(Number(payload.maxItemsPerPass) || 15)),
            maxPasses: Math.max(1, Math.trunc(Number(payload.maxPasses) || 10)),
            requiredMin: requiredMinimum,
            tokenTarget: Math.max(1000, Math.trunc(Number(payload.tokenTarget) || (getModuleSettings().tokenWarningThreshold ?? 30000))),
            targetTier: normalizedTargetTier,
            lockedSummaries,
            allowAmbiguousAssignments: Boolean(getModuleSettings().showConsolidationPreviews && context),
            previousSummary: previousSummary?.content || null,
            previousOrder: previousSummary ? (parseSequenceFromTitle(previousSummary.comment || '') ?? null) : null,
        });
        const runAnalysis = async (entries, lockedSummaries = []) => {
            context?.setState?.('generating', { detail: targetLabel });
            return await runSequentialSummaryAnalysis(
                [...entries, ...gapMarkers],
                buildAnalysisOptions(lockedSummaries),
                profile,
                signal,
                onRateLimitWait,
            );
        };

        const analysisResult = await runAnalysis(realSourceEntries, checkpoint.completedCandidates);
        const { summaryCandidates, leftovers, rawResponse, retryRawResponse } = analysisResult;
        if (!checkpoint.preview) {
            checkpoint.leftovers = leftovers;
            persistCheckpoint();
        }
        if (summaryCandidates.length === 0) {
            const emptyError = new Error(`Model did not return a usable ${getSummaryTierLabel(normalizedTargetTier).toLowerCase()} summary`);
            emptyError.name = 'StmbSummaryParseError';
            emptyError.code = 'SUMMARY_NO_USABLE_SUMMARIES';
            emptyError.rawResponse = String(rawResponse || '').trim();
            emptyError.retryRawResponse = String(retryRawResponse || '').trim();
            throw emptyError;
        }

        if (checkpoint.preview && context) {
            const previewResult = await runConsolidationPreviewWorkflow({
                context,
                checkpoint,
                persistCheckpoint,
                initialAnalysis: analysisResult,
                selectedEntries: realSourceEntries,
                sourceLabel,
                targetLabel,
                generateAnalysis: runAnalysis,
                commitCandidates: async candidates => {
                    context.setState('saving', { detail: lorebookName });
                    return await commitSummaryCandidates(candidates, {
                        normalizedTargetTier,
                        lorebookName,
                        titleFormat,
                        migrated,
                        disableOriginals: Boolean(payload.disableOriginals),
                        groupPolicy: payload.groupPolicy,
                        summaryEntrySettings: chosenSummaryEntrySettings,
                        sourceFingerprints,
                        checkpoint,
                        persistCheckpoint,
                        sourceIds: collectSummaryMemberIds(candidates),
                        showSuccessToast: false,
                        signal,
                    });
                },
            });
            await runPostConsolidationCommitFlow({
                created: previewResult.created,
                normalizedTargetTier,
                lorebookName,
                sceneContext: payload.sceneContext || null,
            });
            await completeConsolidationCheckpoints(checkpoint);
            return {
                lorebookName,
                targetTier: normalizedTargetTier,
                summaryCandidates: previewResult.summaryCandidates,
                leftovers: previewResult.leftovers,
                entries: previewResult.entries,
                canceled: previewResult.canceled,
            };
        }

        const createdEntries = await commitSummaryCandidates(summaryCandidates, {
            normalizedTargetTier,
            lorebookName,
            titleFormat,
            migrated,
            disableOriginals: Boolean(payload.disableOriginals),
            groupPolicy: payload.groupPolicy,
            summaryEntrySettings: chosenSummaryEntrySettings,
            sourceFingerprints,
            sourceIds: collectSummaryMemberIds(summaryCandidates),
            checkpoint,
            persistCheckpoint,
            showSuccessToast: false,
            signal,
        });

        await runPostConsolidationCommitFlow({
            created: createdEntries.length,
            normalizedTargetTier,
            lorebookName,
            sceneContext: payload.sceneContext || null,
        });
        await completeConsolidationCheckpoints(checkpoint);

        return {
            lorebookName,
            targetTier: normalizedTargetTier,
            summaryCandidates,
            leftovers,
            entries: createdEntries,
        };
    } catch (error) {
        if (!isStmbAbortError(error) && error?.rawResponse) {
            lastFailedSummaryContext = {
                lorebookName,
                normalizedTargetTier,
                titleFormat,
                disableOriginals: Boolean(payload.disableOriginals),
                selectedEntryIds,
                gapMarkers,
                summaryEntrySettings: chosenSummaryEntrySettings,
                maxItemsPerPass: Math.max(1, Math.trunc(Number(payload.maxItemsPerPass) || 15)),
                maxPasses: Math.max(1, Math.trunc(Number(payload.maxPasses) || 10)),
                tokenTarget: Math.max(1000, Math.trunc(Number(payload.tokenTarget) || (getModuleSettings().tokenWarningThreshold ?? 30000))),
                sceneContext: payload.sceneContext || null,
            };
            showFailedSummaryResponsePopup(error, {
                onApply: buildSummaryRepairHandler(lastFailedSummaryContext),
            });
        }
        throw error;
    }
}

async function executeConsolidationJob(job, context) {
    const payload = job?.payload || {};
    const runPayload = {
        ...payload,
        sceneContext: payload.sceneContext || job?.sceneContext || null,
    };
    const normalizedTargetTier = requireSummaryTarget(runPayload.normalizedTargetTier ?? runPayload.targetTier);
    context.setState('assembling_prompt', {
        detail: `${getSummaryTierLabel(getSourceTierForTarget(normalizedTargetTier))} -> ${getSummaryTierLabel(normalizedTargetTier)}`,
    });
    context.setState('generating', { detail: getSummaryTierLabel(normalizedTargetTier) });
    const result = await runSummaryConsolidationNow(runPayload, context.signal, wait => context.setState('generating', {
        detail: `Rate limited, retrying in ${Math.max(1, Math.ceil(Math.max(0, Number(wait?.delayMs) || 0) / 1000))}s`,
    }), context);
    if (result?.canceled && !(Array.isArray(result?.entries) && result.entries.length > 0)) {
        context.patch({ state: 'canceled', detail: 'Canceled in approval' });
    } else {
        context.setState('saving', { detail: runPayload.lorebookName || job?.lorebookName || '' });
    }
    context.setResult(result);
}

function showSlashCommandError(message, error) {
    if (isStmbLorebookHandledError(error)) {
        if (error?.message) {
            toastr.info(String(error.message), 'STMB');
        }
        return;
    }
    if (isStmbAbortError(error)) {
        toastr.info(translate('STMB generation stopped'), 'STMB');
        return;
    }
    if (error) {
        console.error('STMemoryBooks slash command failed:', error);
    }

    toastr.error(String(message || 'STMB command failed'), 'STMB');
}

function buildCurrentChatSavePayload() {
    const sceneContext = buildStmbSceneContext();
    return {
        chatId: String(sceneContext?.chatId || getCurrentChatId() || ''),
        isGroup: Boolean(selected_group),
        groupId: selected_group ? String(selected_group) : null,
        chatRef: sceneContext?.chatRef ? { ...sceneContext.chatRef } : null,
        avatarUrl: String(sceneContext?.chatRef?.avatarUrl || ''),
        fileName: String(sceneContext?.chatRef?.fileName || sceneContext?.chatId || ''),
    };
}

function queuePassiveStmbChecks(chatLike = buildCurrentChatSavePayload(), options = {}) {
    const { includeAutoSummary = false, includeTrackers = true } = options;
    const chatKey = getStmbChatKey(chatLike);
    if (!chatKey) {
        return;
    }

    const pending = pendingPassiveChecksByChat.get(chatKey) || {
        tracker: false,
        autoSummary: false,
        sceneContext: options.sceneContext || null,
        savedChat: { ...chatLike },
    };

    pending.tracker = pending.tracker || Boolean(includeTrackers);
    pending.autoSummary = pending.autoSummary || Boolean(includeAutoSummary);
    pending.sceneContext = options.sceneContext || pending.sceneContext;
    pending.savedChat = { ...pending.savedChat, ...chatLike };
    pendingPassiveChecksByChat.set(chatKey, pending);
}


function flushPassiveStmbChecks(savedChat = {}) {
    const chatKey = getStmbChatKey(savedChat);
    const pending = chatKey ? pendingPassiveChecksByChat.get(chatKey) : null;
    if (!pending) {
        return;
    }
    if (isPassiveStmbFlushSuppressedForChat(savedChat)) {
        return;
    }

    if (hasActiveStmbTasks() || hasActiveStmbJobs(chatKey)) {
        return;
    }

    pendingPassiveChecksByChat.delete(chatKey);

    const shouldCheckTrackers = pending.tracker;
    const shouldCheckAutoSummary = pending.autoSummary;

    if (shouldCheckTrackers) {
        evaluateTrackers(stmbSettings, { sceneContext: pending.sceneContext }).catch(error => {
            console.warn('STMB evaluateTrackers failed after chat save', error);
        });
    }

    if (shouldCheckAutoSummary) {
        void checkAutoSummaryTrigger({ sceneContext: pending.sceneContext })
            .catch(error => console.warn('STMB auto-summary trigger failed after chat save', error))
            .finally(() => {
                if (chatKey === getStmbChatKey(buildStmbSceneContext())) getMemoryReminderController().check({ notify: true });
            });
    } else if (chatKey === getStmbChatKey(buildStmbSceneContext())) {
        getMemoryReminderController().check({ notify: true });
    }
}

function launchMemoryCreationInBackground(options, errorMessage) {
    void initiateMemoryCreation(options).catch(error => {
        showSlashCommandError(error?.message || errorMessage || 'Failed to create memory.', error);
    });
}

async function createMemoryCommand() {
    const markers = getSceneMarkers() || {};
    if (markers.sceneStart == null || markers.sceneEnd == null) {
        console.error('STMemoryBooks: No scene markers set for createMemory command');
        toastr.error(translate('No scene markers set. Use chevron buttons to mark start and end points first.'), 'STMB');
        return '';
    }

    launchMemoryCreationInBackground({ range: getCurrentSceneRange() }, 'Failed to create memory.');

    return '';
}

async function sceneMemoryCommand(_, rangeText) {
    let range;
    try {
        range = parseSceneRange(rangeText);
    } catch (error) {
        toastr.error(String(error?.message || 'Failed to parse /scenememory range'), 'STMB');
        return '';
    }

    try {
        const rangeInfo = await fetchStmbChatRangeInfo({
            rangeStart: range.sceneStart,
            rangeEnd: range.sceneEnd,
        });
        const lastAvailableMessageId = Number(rangeInfo?.lastAvailableMessageId);
        if (!Number.isInteger(lastAvailableMessageId) || lastAvailableMessageId < 0) {
            toastr.error(translate('There are no messages in this chat yet.'), 'STMB');
            return '';
        }
        if (range.sceneStart > lastAvailableMessageId || range.sceneEnd > lastAvailableMessageId) {
            toastr.error(t`Message IDs out of range. Valid range: 0-${lastAvailableMessageId}`, 'STMB');
            return '';
        }
        if (Array.isArray(rangeInfo?.missingRanges) && rangeInfo.missingRanges.length > 0) {
            const missing = rangeInfo.missingRanges[0];
            toastr.error(t`Cannot use messages ${range.sceneStart}-${range.sceneEnd} because messages ${missing.start}-${missing.end} are unavailable in chat storage.`, 'STMB');
            return '';
        }
    } catch (error) {
        toastr.error(String(error?.message || 'Invalid message range for /scenememory'), 'STMB');
        return '';
    }

    setSceneRange(range.sceneStart, range.sceneEnd);
    const group = selected_group ? groups.find(item => item.id === selected_group) : null;
    const groupSuffix = group?.name ? ` in group "${group.name}"` : '';
    toastr.info(t`Scene set: messages ${range.sceneStart}-${range.sceneEnd}${groupSuffix}`, 'STMB');
    launchMemoryCreationInBackground({ range, keepSceneMarkers: true }, 'Failed to create memory from scene range.');

    return '';
}

async function nextMemoryCommand() {
    try {
        if (hasActiveStmbTasks() || hasActiveStmbJobs(getStmbChatKey(buildStmbSceneContext()))) {
            toastr.info(translate('Memory creation is already in progress'), 'STMB');
            return '';
        }

        const lorebookReady = await validateLorebookPreflight();
        if (!lorebookReady) {
            return '';
        }

        if (chat.length === 0) {
            toastr.info(translate('There are no messages to summarize yet.'), 'STMB');
            return '';
        }

        const range = await getNextMemoryRange();
        setSceneRange(range.sceneStart, range.sceneEnd);
        launchMemoryCreationInBackground({
            range,
            keepSceneMarkers: true,
            notifyIfBusy: true,
            requiresIdleQueue: true,
        }, 'Failed to create next memory.');
    } catch (error) {
        if (error?.message === 'No new messages available for /nextmemory') {
            toastr.info(translate('No new messages since the last memory.'), 'STMB');
            return '';
        }
        if (isStmbLorebookHandledError(error)) {
            return '';
        }
        if (/lorebook/i.test(String(error?.message || ''))) {
            toastr.error(t`No lorebook available: ${error.message}`, 'STMB');
            return '';
        }
        showSlashCommandError(error?.message || 'Failed to create next memory.', error);
    }

    return '';
}

/** Queues standalone Memory Assistance for an explicit or marked scene range. */
async function memoryAssistanceCommand(_, rangeText) {
    const rawRange = String(rangeText || '').trim();
    let range;
    try {
        if (rawRange) {
            range = parseSceneRange(rawRange);
        } else {
            const markers = getSceneMarkers() || {};
            if (markers.sceneStart == null || markers.sceneEnd == null) {
                toastr.error(translate('No scene markers set. Use chevron buttons to mark start and end points first.'), 'STMB');
                return '';
            }
            range = getCurrentSceneRange();
        }

        const moduleSettings = getModuleSettings();
        const mode = normalizeMemoryAssistanceMode(moduleSettings.memoryAssistanceMode, moduleSettings.clipReviewAlwaysAfterMemory === true);
        if (mode === MEMORY_ASSISTANCE_MODE_OFF) {
            toastr.info(translate('Memory Assistance is off. Choose a mode before running it.', 'STMemoryBooks_ClipReview_CommandOff'), 'STMB');
            return '';
        }
        if (!validateMemoryCreationContext()) return '';

        const sceneContext = buildStmbSceneContext();
        const lorebookName = await ensureLorebookName();
        if (getLorebookStorageForRequest(lorebookName) !== 'user') {
            toastr.error(translate('No Memory Books were found.', 'STMemoryBooks_Compaction_NoLorebooks'), 'STMB');
            return '';
        }

        const profile = buildEffectiveMemoryProfile(getChatMemoryProfile(stmbSettings));
        if (!validateConnectionProfilePreflight(profile)) return '';
        const compiledScene = (await captureStmbSceneRange(range, {
            skipSystemMessages: !moduleSettings.unhideBeforeMemory,
            sceneContext,
            collectNarratorCast: isCurrentNarratorModeActive(sceneContext),
        }))?.compiledScene;
        if (!compiledScene) throw new Error(translate('Failed to run Memory Assistance.', 'STMemoryBooks_ClipReview_CommandFailed'));

        let multiCharacterSnapshot = null;
        if (sceneContext.isGroupChat && moduleSettings.manualModeEnabled) {
            multiCharacterSnapshot = await prepareGroupMemoryParticipantSnapshot(compiledScene, sceneContext);
            if (!multiCharacterSnapshot) return '';
        } else if (isCurrentNarratorModeActive(sceneContext)) {
            multiCharacterSnapshot = await prepareNarratorMemorySnapshot(compiledScene, sceneContext);
            if (!multiCharacterSnapshot) return '';
        }

        const lorebookNames = [
            lorebookName,
            ...(multiCharacterSnapshot ? buildManualGroupCopyTargets(multiCharacterSnapshot, lorebookName).map(target => target.lorebookName) : []),
        ];
        const queuedProfile = await snapshotStmbProfileConnection(profile);
        const jobs = buildQueuedMemoryAssistanceJobs({
            lorebookNames,
            compiledScene,
            range,
            settings: stmbSettings,
            profile: queuedProfile,
            sceneContext,
        });
        if (jobs.length === 0) {
            toastr.error(translate('No Memory Books were found.', 'STMemoryBooks_Compaction_NoLorebooks'), 'STMB');
            return '';
        }
        const steps = [];
        for (const job of jobs) {
            const next = await prepareAssistanceSubmission(job, !moduleSettings.unhideBeforeMemory);
            if (!next) break;
            steps.push({ ...next, id: createAikobotsUuid() });
        }
        if (steps.length === jobs.length) {
            await requestStmbJob('submit', { steps });
            pollStmbJobs();
        } else {
            for (const job of jobs) enqueueStmbJob(job);
        }
        toastr.info(translate('Memory Assistance queued.', 'STMemoryBooks_ClipReview_CommandQueued'), 'STMB');
    } catch (error) {
        if (!isStmbLorebookHandledError(error)) {
            showSlashCommandError(error?.message || translate('Failed to run Memory Assistance.', 'STMemoryBooks_ClipReview_CommandFailed'), error);
        }
    }

    return '';
}

async function stmbCatchupCommand(namedArgs = {}) {
    try {
        const sceneContext = buildStmbSceneContext();
        const chatKey = getStmbChatKey(sceneContext);
        if (hasActiveStmbTasks() || hasActiveStmbJobs(chatKey)) {
            toastr.info(translate('Memory creation is already in progress'), 'STMB');
            return '';
        }

        if (!validateMemoryCreationContext()) {
            return '';
        }

        let parsed;
        try {
            parsed = parseStmbCatchupCommandArgs(namedArgs);
        } catch (error) {
            toastr.error(error?.message || 'Missing or invalid arguments. Use: /stmb-catchup interval=<chunk size> start=<message id> end=<message id>', 'STMB');
            return '';
        }

        const rangeInfo = await fetchStmbChatRangeInfo({
            rangeStart: parsed.start,
            rangeEnd: parsed.end,
            sceneContext,
        });
        let chunks;
        try {
            chunks = buildStmbCatchupChunks({
                interval: parsed.interval,
                start: parsed.start,
                end: parsed.end,
                lastAvailableMessageId: Number(rangeInfo?.lastAvailableMessageId),
                missingRanges: rangeInfo?.missingRanges || [],
            });
        } catch (error) {
            toastr.error(error?.message || 'Invalid /stmb-catchup range', 'STMB');
            return '';
        }

        const lorebookName = await ensureLorebookName();
        const profile = getChatMemoryProfile(stmbSettings);
        if (!validateConnectionProfilePreflight(profile)) {
            return '';
        }

        const tokenThreshold = Math.max(1000, Math.trunc(Number(getModuleSettings().tokenWarningThreshold ?? 30000)));
        const groupPolicy = captureStmbGroupPolicy(getModuleSettings(), sceneContext);
        const defaultMemoryCount = normalizeMemoryContextCount(getModuleSettings().defaultMemoryCount);
        const skipSystemMessages = !getModuleSettings().unhideBeforeMemory;
        const contextSettingKey = getChatContextSettingKey();
        const moduleSettings = structuredClone(getModuleSettings());
        const queuedProfile = await snapshotStmbProfileConnection(buildEffectiveMemoryProfile(profile, groupPolicy));

        ensureStmbJobExecutorsRegistered();
        const queuedJobs = [];
        for (let index = 0; index < chunks.length; index++) {
            const chunk = chunks[index];
            const range = {
                sceneStart: chunk.sceneStart,
                sceneEnd: chunk.sceneEnd,
            };
            let compiledScene = null;
            let multiCharacterSnapshot = null;
            if (sceneContext.isGroupChat || isCurrentNarratorModeActive(sceneContext)) {
                compiledScene = (await captureStmbSceneRange(range, {
                    skipSystemMessages,
                    sceneContext,
                    collectNarratorCast: isCurrentNarratorModeActive(sceneContext),
                }))?.compiledScene;
                if (compiledScene) compiledScene.metadata.groupPolicy = groupPolicy;
                if (sceneContext.isGroupChat) {
                    const groupParticipantSnapshot = await prepareGroupMemoryParticipantSnapshot(compiledScene, sceneContext);
                    if (!groupParticipantSnapshot) return '';
                    if (getModuleSettings().manualModeEnabled && groupParticipantSnapshot.mode !== 'single') multiCharacterSnapshot = groupParticipantSnapshot;
                } else {
                    multiCharacterSnapshot = await prepareNarratorMemorySnapshot(compiledScene, sceneContext, { interactive: false });
                }
            }
            queuedJobs.push({
                type: 'memory',
                range,
                lorebookName,
                sceneContext,
                characterName: sceneContext?.characterName || '',
                chatTitle: sceneContext?.chatId || '',
                title: `Catch-up ${index + 1}/${chunks.length}`,
                detail: `Messages ${range.sceneStart}-${range.sceneEnd}`,
                payload: {
                    range,
                    lorebookName,
                    profile: queuedProfile,
                    summaryCount: defaultMemoryCount,
                    moduleSettings,
                    contextSettingKey,
                    keepSceneMarkers: true,
                    source: 'catchup',
                    skipSystemMessages,
                    tokenWarningThreshold: tokenThreshold,
                    groupPolicy,
                    compiledScene,
                    multiCharacterSnapshot,
                },
            });
        }
        if (!isSceneContextCurrent(sceneContext)) return '';
        const ordinaryContextKey = !moduleSettings.useRegex && await getOrdinaryStmbContextKey(contextSettingKey);
        const provider = !queuedProfile.connection?.apiKey && !moduleSettings.useRegex && ordinaryContextKey !== null
            && !sceneContext.isGroupChat && !isCurrentNarratorModeActive(sceneContext)
            && getLorebookStorageForRequest(lorebookName) === 'user' && queuedJobs.length <= 100
            && getStmbBackgroundProvider(await buildStmbGenerateData([{ role: 'user', content: '' }], queuedProfile));
        const steps = [];
        if (provider) {
            const profile = Object.fromEntries(['name', 'promptText', 'titleFormat', 'constVectMode', 'position', 'outletName', 'orderMode',
                'orderValue', 'reverseStart', 'preventRecursion', 'delayUntilRecursion', 'ignoreBudget', 'skipStructuredOutput']
                .map(key => [key, queuedProfile[key]]));
            for (const { range } of queuedJobs) {
                const { compiledScene } = await captureStmbSceneRange(range, { skipSystemMessages, sceneContext, saveFirst: false });
                const estimated = await estimateAdvancedMemoryTokens(compiledScene, lorebookName, { profile, memoryCount: defaultMemoryCount, contextSettingKey });
                if (estimated > tokenThreshold) break;
                const { sceneStartUuid, sceneEndUuid, sourceFingerprint } = compiledScene.metadata;
                steps.push({
                    id: createAikobotsUuid(), profile, provider, range, lorebookName, ordinaryContextKey, scene: { ...sceneContext, skipSystemMessages },
                    operation: { startUuid: sceneStartUuid, endUuid: sceneEndUuid, fingerprint: sourceFingerprint,
                        hideRanges: buildPostSaveHideRanges(range, moduleSettings) },
                    preview: moduleSettings.showMemoryPreviews, summaryCount: defaultMemoryCount, characterAware: groupPolicy.characterAware,
                    order: moduleSettings.promptBlockOrders?.summary, allowOverlap: moduleSettings.allowSceneOverlap,
                });
            }
        }
        if (steps.length && steps.length === queuedJobs.length) {
            await requestStmbJob('submit', { steps });
            pollStmbJobs();
        } else queuedJobs.forEach(enqueueStmbJob);

        toastr.info(t`STMB catch-up queued: ${chunks.length} chunk${chunks.length === 1 ? '' : 's'}.`, 'STMB');
    } catch (error) {
        showSlashCommandError(error?.message || 'Failed to run /stmb-catchup.', error);
    }

    return '';
}

async function sidePromptCommand(_, rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) {
        toastr.info(translate('SidePrompt guide: Choose a quoted template name, then fill any prompted macros. Usage: /sideprompt "Name" {{macro}}="value" [X-Y].'), 'STMB');
        return '';
    }

    return await runSidePrompt(raw, stmbSettings);
}

async function sidePromptSetCommand(_, rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) {
        toastr.info(translate('SidePrompt set guide: Choose a quoted set name. Usage: /sideprompt-set "Name" [X-Y].'), 'STMB');
        return '';
    }

    return await runSidePromptSet(raw, stmbSettings, { macroMode: false });
}

async function sidePromptMacroSetCommand(_, rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) {
        toastr.info(translate('SidePrompt macroset guide: Choose a quoted set name, then fill any prompted macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y].'), 'STMB');
        return '';
    }

    return await runSidePromptSet(raw, stmbSettings, { macroMode: true });
}

async function toggleSidePromptCommand(_, rawInput, enabled) {
    const raw = String(rawInput || '').trim();
    if (!raw) {
        toastr.error(
            enabled
                ? translate('Missing name. Use: /sideprompt-on "Name" OR /sideprompt-on all')
                : translate('Missing name. Use: /sideprompt-off "Name" OR /sideprompt-off all'),
            'STMB',
        );
        return '';
    }

    try {
        const result = await toggleSidePromptEnabled(raw, enabled);
        await refreshSidePromptCache();
        window.dispatchEvent(new CustomEvent('stmb-sideprompts-updated'));
        if (result.all) {
            toastr.success(t`${enabled ? 'Enabled' : 'Disabled'} ${result.changed} side prompt${result.changed === 1 ? '' : 's'}`, 'STMB');
        } else if (result.template) {
            if (result.changed > 0) {
                toastr.success(t`${enabled ? 'Enabled' : 'Disabled'} "${result.template.name}"`, 'STMB');
            } else {
                toastr.info(t`"${result.template.name}" is already ${enabled ? 'enabled' : 'disabled'}`, 'STMB');
            }
        }
    } catch (error) {
        console.error('STMemoryBooks: sideprompt enable/disable failed:', error);
        if (String(error?.message || '').startsWith('Side Prompt not found: ')) {
            toastr.error(String(error.message), 'STMB');
            return '';
        }
        toastr.error(t`Failed to toggle side prompt: ${error?.message || 'Unknown error'}`, 'STMB');
    }

    return '';
}

async function sidePromptOnCommand(_, rawInput) {
    return toggleSidePromptCommand(_, rawInput, true);
}

async function sidePromptOffCommand(_, rawInput) {
    return toggleSidePromptCommand(_, rawInput, false);
}

async function getHighestProcessedCommand() {
    const state = getStmbState();
    const highestProcessed = Number.isInteger(state?.highestMemoryProcessed)
        ? state.highestMemoryProcessed
        : null;
    return String(highestProcessed);
}

async function setHighestProcessedCommand(_, value) {
    const raw = String(value || '').trim();
    if (!raw) {
        toastr.error(translate('Missing argument. Use: /stmb-set-highest <N|none>'), 'STMB');
        return '';
    }

    const input = raw.toLowerCase();
    if (input === 'none') {
        delete getStmbState().highestMemoryProcessed;
        delete getStmbState().highestMemoryProcessedManuallySet;
        saveMetadataDebounced();
        refreshMemoryBoundaryUi();
        await refreshOpenSettingsPopupSceneState();
        toastr.success(translate('Last processed message cleared (no memories processed).'), 'STMB');
        return '';
    }

    const parsed = Number.parseInt(input, 10);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
        toastr.error(translate('Invalid argument. Use: /stmb-set-highest <N|none>'), 'STMB');
        return '';
    }
    if (parsed < 0) {
        toastr.error(translate('Message IDs must be zero or greater.'), 'STMB');
        return '';
    }

    const lastChatIndex = chat.length - 1;
    if (!Number.isInteger(lastChatIndex) || lastChatIndex < 0) {
        toastr.error(translate('There are no messages in this chat yet.'), 'STMB');
        return '';
    }

    const clamped = Math.min(parsed, lastChatIndex);
    if (clamped !== parsed) {
        toastr.info(
            t`Highest message is ${lastChatIndex}, so last message processed has been set to ${lastChatIndex}.`,
            'STMB',
        );
    }

    const rangeInfo = await fetchStmbChatRangeInfo({
        rangeStart: clamped,
        rangeEnd: clamped,
    });
    const lastAvailableMessageId = Number(rangeInfo?.lastAvailableMessageId);
    if (!Number.isInteger(lastAvailableMessageId) || lastAvailableMessageId < 0) {
        toastr.error(translate('There are no messages in this chat yet.'), 'STMB');
        return '';
    }
    if (Array.isArray(rangeInfo?.missingRanges) && rangeInfo.missingRanges.length > 0) {
        const missing = rangeInfo.missingRanges[0];
        toastr.error(t`Message #${clamped} is unavailable because messages ${missing.start}-${missing.end} are missing from chat storage.`, 'STMB');
        return '';
    }

    const state = getStmbState();
    state.highestMemoryProcessed = clamped;
    state.highestMemoryProcessedManuallySet = true;
    saveMetadataDebounced();
    refreshMemoryBoundaryUi();
    await refreshOpenSettingsPopupSceneState();
    toastr.success(t`Last processed message manually set to #${clamped}.`, 'STMB');

    return '';
}

async function stopStmbCommand() {
    const before = getActiveStmbTaskCount();
    const { stoppedCount } = stopAllStmbTasks();
    const canceledJobs = cancelAllStmbJobs();
    if (stoppedCount > 0 || before > 0) {
        try {
            toastr.clear();
        } catch {
            // noop
        }
        closeActiveMemoryPreviewPopups();
    }
    if (activeRootTask) {
        activeRootTask = null;
    }

    const message = stoppedCount > 0 || before > 0 || canceledJobs > 0
        ? `STMB generation manually stopped by user.${canceledJobs > 0 ? ` Canceled ${canceledJobs} job${canceledJobs === 1 ? '' : 's'}.` : ''}`
        : 'STMB stop issued, but no generation is in progress.';
    toastr.info(message, 'STMB');
    console.log(`STMemoryBooks: ${message}`);
    pollCurrentChatPlannerState().catch(error => {
        console.warn('STMB planner poll failed after stop', error);
    });

    return '';
}

function registerSlashCommands() {
    if (slashCommandsRegistered) {
        return;
    }

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'creatememory',
        callback: createMemoryCommand,
        helpString: 'Create memory from marked scene',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'scenememory',
        callback: sceneMemoryCommand,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Message range (X-Y format)',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
            }),
        ],
        helpString: 'Set scene range and create memory (e.g., /scenememory 10-15)',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'nextmemory',
        callback: nextMemoryCommand,
        helpString: 'Create memory from end of last memory to current message',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'memory-assistance',
        callback: memoryAssistanceCommand,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: translate('Optional message range (X-Y format)', 'STMemoryBooks_ClipReview_CommandRange'),
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: false,
            }),
        ],
        helpString: translate('Run Memory Assistance for the marked scene or a message range. Usage: /memory-assistance [X-Y]', 'STMemoryBooks_ClipReview_CommandHelp'),
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'stmb-catchup',
        callback: stmbCatchupCommand,
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'interval',
                description: 'Chunk size (number of messages per memory)',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: true,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'start',
                description: 'Starting message ID',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: true,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'end',
                description: 'Ending message ID',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: true,
            }),
        ],
        helpString: 'Create scene memories over a message range in chunks. Usage: /stmb-catchup interval=<chunk size> start=<message id> end=<message id>',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'sideprompt',
        callback: sidePromptCommand,
        rawQuotes: true,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Quoted template name, then any required {{macro}}="value" assignments, optionally followed by X-Y range',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: manualSidePromptTemplateEnumProvider,
            }),
        ],
        helpString: 'Run side prompt. Usage: /sideprompt "Name" {{macro}}="value" [X-Y]',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'sideprompt-set',
        callback: sidePromptSetCommand,
        rawQuotes: true,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Quoted set name, optionally followed by X-Y range',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: sidePromptSetEnumProvider,
            }),
        ],
        helpString: 'Run side prompt set. Usage: /sideprompt-set "Name" [X-Y]',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'sideprompt-macroset',
        callback: sidePromptMacroSetCommand,
        rawQuotes: true,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Quoted set name, then any required {{macro}}="value" assignments, optionally followed by X-Y range',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: executor => sidePromptSetEnumProvider(executor, { includeMacros: true }),
            }),
        ],
        helpString: 'Run side prompt set with runtime macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y]',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'sideprompt-on',
        callback: sidePromptOnCommand,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Template name (quote if contains spaces) or "all"',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: () => [
                    new SlashCommandEnumValue('all'),
                    ...allSidePromptTemplateEnumProvider(),
                ],
            }),
        ],
        helpString: 'Enable a Side Prompt by name or all. Usage: /sideprompt-on "Name" | all',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'sideprompt-off',
        callback: sidePromptOffCommand,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Template name (quote if contains spaces) or "all"',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: () => [
                    new SlashCommandEnumValue('all'),
                    ...allSidePromptTemplateEnumProvider(),
                ],
            }),
        ],
        helpString: 'Disable a Side Prompt by name or all. Usage: /sideprompt-off "Name" | all',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'stmb-highest',
        callback: getHighestProcessedCommand,
        helpString: 'Return the highest message index for processed memories in this chat. Usage: /stmb-highest',
        returns: 'Highest memory processed message index as a string.',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'stmb-set-highest',
        callback: setHighestProcessedCommand,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Message index (0-based) or "none" to reset',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
            }),
        ],
        helpString: 'Manually set the highest processed message index for this chat. Usage: /stmb-set-highest <N|none>',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'stmb-stop',
        callback: stopStmbCommand,
        helpString: 'Stop all in-flight STMB generation everywhere. Usage: /stmb-stop',
    }));

    slashCommandsRegistered = true;
}

function getRegenerationDisabledMessage(eligibility) {
    const messages = {
        'active-parent': 'Delete the parent consolidation before regenerating this entry.',
        'missing-sources': 'The complete source set cannot be recovered.',
        'wrong-source-tier': 'The complete source set exactly one tier lower cannot be recovered.',
        'missing-number': 'The original sequence number cannot be recovered.',
        'missing-range': 'The original message range is missing or invalid.',
        'invalid-sideprompt-snapshot': 'The saved side-prompt run snapshot is invalid. Run the side prompt again to replace it.',
        'missing-sideprompt-snapshot': 'Run this side prompt once to enable regeneration.',
    };
    return messages[eligibility?.reason] || 'This entry cannot be regenerated.';
}

function getCurrentRegenerationLorebookNames() {
    const state = getStmbState();
    const sceneContext = buildStmbSceneContext();
    const groupBindings = sceneContext.isGroupChat ? getManualGroupBindingSnapshot(sceneContext, state).bindings : {};
    const names = new Set([
        String(chat_metadata?.[METADATA_KEY] || '').trim(),
        String(resolveLorebookName() || '').trim(),
        ...Object.values(groupBindings).map(value => String(value || '').trim()),
        ...getCurrentNarratorConfig(sceneContext).members.map(member => String(member.lorebookName || '').trim()),
    ]);
    names.delete('');
    return names;
}

async function findLinkedManualGroupEntries(lorebookName, entry) {
    if (!hasLinkedManualGroupMetadata(entry)) return [];
    const state = getStmbState();
    const effectiveBindings = getManualGroupBindingSnapshot().bindings;
    const candidates = new Set([
        String(entry?.STMB_canonicalLorebook || '').trim(),
        String(state.manualLorebook || '').trim(),
        ...Object.values(effectiveBindings).map(value => String(value || '').trim()),
        ...getCurrentNarratorConfig().members.map(member => String(member.lorebookName || '').trim()),
    ]);
    candidates.delete('');
    candidates.add(lorebookName);
    const linked = [];
    for (const candidateName of candidates) {
        if (getLorebookStorageForRequest(candidateName) !== 'user') continue;
        try {
            const candidateData = await loadWorldInfo(candidateName);
            const matches = Object.entries(candidateData?.entries || {})
                .filter(([key, candidate]) => !(candidateName === lorebookName && String(candidate.uid ?? key) === String(entry.uid))
                    && isLinkedManualGroupEntry(entry, candidate, lorebookName));
            for (const [entryKey, candidateEntry] of matches) {
                linked.push({
                    lorebookName: candidateName,
                    entryUid: String(candidateEntry?.uid ?? entryKey),
                });
            }
        } catch {
            // A missing linked copy does not block replacing the selected ordinary entry.
        }
    }
    return linked;
}

async function showGroupRegenerationScopePopup(linkedEntries) {
    const popup = new Popup(DOMPurify.sanitize(`
        <h3 data-i18n="Regenerate linked group memory">Regenerate linked group memory</h3>
        <p>${escapeHtml(translate('This group-chat memory has {{count}} linked character entries. What should be regenerated?').replace('{{count}}', String(linkedEntries.length)))}</p>
    `), POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: translate('Cancel'),
        customButtons: [
            {
                text: translate('Regenerate this entry only'),
                result: POPUP_RESULT.CUSTOM1,
                classes: ['menu_button'],
            },
            {
                text: translate('Regenerate this entry and the characters\' entries'),
                result: POPUP_RESULT.CUSTOM2,
                classes: ['menu_button'],
            },
        ],
    });
    const result = await popup.show();
    if (result === POPUP_RESULT.CUSTOM1) return 'entry';
    if (result === POPUP_RESULT.CUSTOM2) return 'all';
    return 'cancel';
}

async function prepareBaseRegeneration(lorebookName, entry, eligibility, task, options = {}) {
    const sceneContext = task.job.sceneContext;
    const source = task.job.payload;
    if (!isRegenerationSourceChatCurrent(
        entry,
        lorebookName,
        sceneContext.chatId,
        new Set(source.sourceBooks),
    )) {
        throw new Error('This memory does not belong to the current chat and lorebook.');
    }
    const range = { sceneStart: eligibility.sceneStart, sceneEnd: eligibility.sceneEnd };
    const sceneCapture = await captureStmbSceneRange(range, {
        signal: task.signal,
        saveFirst: true,
        skipSystemMessages: !source.includeHidden,
        sceneContext,
        collectNarratorCast: Boolean(entry?.STMB_narratorOwnerIds || entry?.STMB_narratorParticipantIds),
        sceneStartUuid: entry.STMB_startUuid,
        sceneEndUuid: entry.STMB_endUuid,
    });
    const compiledScene = sceneCapture?.compiledScene;
    if (!compiledScene || !Array.isArray(compiledScene.messages) || compiledScene.messages.length === 0) {
        if (!source.includeHidden) {
            await showRegenerationVisibilityGuidance();
            return null;
        }
        throw new Error('No capturable messages remain in the original range.');
    }
    const narratorParticipantIds = Array.isArray(entry?.STMB_narratorOwnerIds)
        ? [...entry.STMB_narratorOwnerIds]
        : [...(entry?.STMB_narratorParticipantIds || [])];
    compiledScene.metadata = {
        ...(compiledScene.metadata || {}),
        stmbPromptTarget: Array.isArray(entry?.STMB_narratorParticipantIds)
            ? 'group'
            : Array.isArray(entry?.STMB_narratorOwnerIds)
                ? 'character'
                : Array.isArray(entry?.characterFilter?.names) && entry.characterFilter.names.length !== 1 && sceneContext.isGroupChat
                    ? 'group'
                    : 'character',
        characterFilterNames: normalizeStmbCharacterFilterNames(entry?.characterFilter?.names),
        narratorParticipantIds,
        ...(entry?.STMB_narratorOwnerIds || entry?.STMB_narratorParticipantIds ? {
            presentCharacterNames: getNarratorParticipantNames(
                source.narratorConfig,
                narratorParticipantIds,
            ),
        } : {}),
    };
    const effectiveSettings = options.effectiveSettings
        || (!source.settingsConfirmed && isSceneContextCurrent(sceneContext)
            ? await showAndGetMemorySettings(compiledScene, range, lorebookName)
            : source.memorySettings);
    if (!effectiveSettings) return null;
    applyStmbGroupPolicy(effectiveSettings.profileSettings, compiledScene, options.groupPolicy);
    return { effectiveSettings, sceneCapture, compiledScene };
}

async function buildBaseRegenerationDraft(lorebookName, lorebookData, entry, eligibility, task, options = {}) {
    const source = task.job.payload;
    const sceneContext = task.job.sceneContext;
    const prepared = await prepareBaseRegeneration(lorebookName, entry, eligibility, task, options);
    if (!prepared) return null;
    const { effectiveSettings, sceneCapture, compiledScene } = prepared;
    task.setState?.('generating', { detail: effectiveSettings.profileSettings?.name || lorebookName });
    const previous = selectPreviousRegenerationMemories(lorebookData, entry.uid, effectiveSettings.summaryCount);
    const previousWorldInfo = {
        entries: Object.fromEntries(previous.summaries.map(memory => [memory.uid, {
            uid: memory.uid,
            comment: memory.title,
            content: memory.content,
            key: memory.keywords,
            [STMB_MANAGED_FLAG]: true,
        }])),
    };
    const memory = await requestStructuredMemory(
        compiledScene,
        effectiveSettings.profileSettings,
        lorebookName,
        effectiveSettings.summaryCount,
        task.signal,
        null,
        { worldInfoOverride: previousWorldInfo, contextSettingKey: source.contextSettingKey },
    );
    throwIfStmbAborted(task.signal);
    const titleFormat = effectiveSettings.profileSettings?.titleFormat || stmbSettings.titleFormat || STMB_DEFAULT_TITLE_FORMAT;
    return {
        generatedTitle: memory.title,
        generatedContent: memory.content,
        generatedKeywords: memory.keywords,
        formatTitle: semanticTitle => formatMemoryTitle(titleFormat, {
            title: semanticTitle,
            sceneStart: eligibility.sceneStart,
            sceneEnd: eligibility.sceneEnd,
            sceneRange: `${eligibility.sceneStart}-${eligibility.sceneEnd}`,
            characterName: compiledScene?.metadata?.characterName,
            groupName: compiledScene?.metadata?.groupName,
            presentCharacterNames: compiledScene?.metadata?.presentCharacterNames,
            userName: compiledScene?.metadata?.userName,
            messageCount: compiledScene?.metadata?.messageCount,
            profileName: effectiveSettings.profileSettings?.name,
        }, eligibility.sequenceNumber),
        sourceUids: [],
        sourceHashes: {},
        chatRef: sceneContext.chatRef,
        currentChatId: sceneContext.chatId,
        expectedChatRevision: Number(sceneCapture?.capture?.chatRevision),
        effectiveSettings,
    };
}

async function showRegenerationVisibilityGuidance() {
    const popup = new Popup(DOMPurify.sanitize(`
        <h3 data-i18n="Hidden messages were excluded">Hidden messages were excluded</h3>
        <p data-i18n="The original range contains only hidden messages, so there is nothing to regenerate with the current setting. Enable &quot;Include hidden messages for memory generation&quot; in General Settings, then try again.">The original range contains only hidden messages, so there is nothing to regenerate with the current setting. Enable &quot;Include hidden messages for memory generation&quot; in General Settings, then try again.</p>
    `), POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: translate('Close'),
        customButtons: [{
            text: translate('Open General Settings'),
            result: POPUP_RESULT.CUSTOM1,
            appendAtEnd: true,
        }],
    });
    if (await popup.show() === POPUP_RESULT.CUSTOM1) {
        await showMainEntryPopup('general', { focusControlId: 'stmb-settings-unhide-before-memory' });
    }
}

async function buildConsolidationRegenerationDraft(lorebookData, eligibility, task) {
    await firstRunInitArcPromptPresets(stmbSettings);
    const indexes = buildRegenerationIndexes(lorebookData);
    const sources = eligibility.sourceUids.map(uid => getRegenerationEntryByUid(lorebookData, uid, indexes));
    task.setState?.('generating', { detail: getSummaryTierLabel(eligibility.tier) });
    const analysis = await runSequentialSummaryAnalysis(sources, {
        presetKey: CONSOLIDATION_REGENERATION_PRESET_KEY,
        maxItemsPerPass: sources.length,
        maxPasses: 1,
        requiredMin: 1,
        tokenTarget: Number.MAX_SAFE_INTEGER,
        targetTier: eligibility.tier,
    }, task.job.payload.consolidationProfile, task.signal);
    const candidates = Array.isArray(analysis?.summaryCandidates) ? analysis.summaryCandidates : [];
    if (candidates.length !== 1) {
        throw new Error('Regeneration must generate exactly one consolidation.');
    }
    const candidate = candidates[0];
    return {
        generatedTitle: candidate.title,
        generatedContent: candidate.summary,
        generatedKeywords: candidate.keywords,
        formatTitle: semanticTitle => formatSummaryTitle(
            eligibility.tier,
            getDefaultSummaryTitleFormat(eligibility.tier),
            semanticTitle,
            eligibility.sequenceNumber,
        ),
        sourceUids: [...eligibility.sourceUids],
        sourceHashes: Object.fromEntries(sources.map(source => [String(source.uid), hashRegenerationEntry(source)])),
        chatRef: null,
        currentChatId: '',
        expectedChatRevision: null,
    };
}

async function buildSidePromptRegenerationDraft(lorebookName, lorebookData, entry, eligibility, task) {
    const sceneContext = task.job.sceneContext;
    const source = task.job.payload;
    const snapshot = eligibility.snapshot;
    if (String(snapshot.chatId) !== String(sceneContext.chatId || '')) {
        throw new Error(translate('This side prompt does not belong to the current chat. Open its source chat before regenerating it.'));
    }
    const sceneCapture = await captureStmbSceneRange({
        sceneStart: snapshot.sceneStart,
        sceneEnd: snapshot.sceneEnd,
    }, {
        signal: task.signal,
        saveFirst: true,
        skipSystemMessages: !source.includeHidden,
        sceneContext,
        sceneStartUuid: snapshot.sceneStartUuid,
        sceneEndUuid: snapshot.sceneEndUuid,
    });
    const compiledScene = sceneCapture?.compiledScene;
    if (!compiledScene || !Array.isArray(compiledScene.messages) || compiledScene.messages.length === 0) {
        if (!source.includeHidden) {
            await showRegenerationVisibilityGuidance();
            return null;
        }
        throw new Error(translate('No capturable messages remain in the original range.'));
    }
    task.setState?.('generating', { detail: lorebookName });
    const content = await generateSidePromptFromSnapshot({
        snapshot,
        sceneContext,
        contextSettingKey: source.contextSettingKey,
        profile: source.sidePrompt.profile,
        lorebookName,
        lorebookData,
        compiledScene,
        settings: stmbSettings,
        signal: task.signal,
    });
    throwIfStmbAborted(task.signal);
    return {
        generatedTitle: String(entry.comment || ''),
        generatedContent: content,
        generatedKeywords: Array.isArray(entry.key) ? [...entry.key] : [],
        formatTitle: () => String(entry.comment || ''),
        sourceUids: [],
        sourceHashes: {},
        chatRef: sceneContext.chatRef,
        currentChatId: sceneContext.chatId,
        expectedChatRevision: Number(sceneCapture?.capture?.chatRevision),
        contentOnly: true,
    };
}

async function executeRegenerationJob(job, context) {
    const primaryLorebookName = String(job?.lorebookName || '').trim();
    const primaryEntryUid = String(job?.payload?.entryUid || '').trim();
    if (!primaryLorebookName || !primaryEntryUid) {
        throw new Error('Memory regeneration job is missing its target.');
    }
    if (getLorebookStorageForRequest(primaryLorebookName) !== 'user') {
        throw new Error('Memory regeneration supports only ordinary user lorebooks.');
    }

    const groupPolicy = job.payload.groupPolicy
        ? { isGroupChat: job.sceneContext?.isGroupChat, ...job.payload.groupPolicy }
        : captureStmbGroupPolicy(getModuleSettings(), job.sceneContext);
    try {
        const requestedTargets = [
            { lorebookName: primaryLorebookName, entryUid: primaryEntryUid },
            ...(groupPolicy.characterAware !== false && Array.isArray(job?.payload?.linkedTargets) ? job.payload.linkedTargets : []),
        ];
        const targets = [];
        let primaryEntry = null;
        for (const [targetIndex, requestedTarget] of requestedTargets.entries()) {
            const lorebookName = String(requestedTarget?.lorebookName || '').trim();
            const entryUid = String(requestedTarget?.entryUid || '').trim();
            if (!lorebookName || !entryUid || getLorebookStorageForRequest(lorebookName) !== 'user') {
                throw new Error(translate('A linked regeneration target is unavailable.'));
            }
            const lorebookData = await loadWorldInfo(lorebookName);
            const entry = getRegenerationEntryByUid(lorebookData, entryUid);
            const eligibility = getRegenerationEligibility(entry, lorebookData);
            const templateChanged = targetIndex === 0 && eligibility.snapshot?.templateKey !== job.payload.sidePrompt?.templateKey;
            if (!eligibility.eligible || templateChanged || (targetIndex > 0 && eligibility.kind !== 'memory')) {
                throw new Error(getRegenerationDisabledMessage(eligibility));
            }
            if (targetIndex === 0) {
                primaryEntry = entry;
            } else if (!isCanonicalLinkedGroupMemory(primaryEntry, primaryLorebookName)
                || !isLinkedManualGroupEntry(primaryEntry, entry, primaryLorebookName)) {
                throw new Error(translate('A linked memory changed before regeneration began. Nothing was overwritten.'));
            }
            targets.push({
                lorebookName,
                entryUid,
                lorebookData,
                entry,
                eligibility,
                targetHash: hashRegenerationEntry(entry),
            });
        }

        const reviewedTargets = [];
        let effectiveSettings = null;
        for (const [targetIndex, target] of targets.entries()) {
            context.setState('capturing_scene', { detail: target.lorebookName });
            const draft = target.eligibility.kind === 'memory'
                ? await buildBaseRegenerationDraft(
                    target.lorebookName,
                    target.lorebookData,
                    target.entry,
                    target.eligibility,
                    context,
                    { effectiveSettings, groupPolicy },
                )
                : target.eligibility.kind === 'sidePrompt'
                    ? await buildSidePromptRegenerationDraft(
                        target.lorebookName,
                        target.lorebookData,
                        target.entry,
                        target.eligibility,
                        context,
                    )
                    : await buildConsolidationRegenerationDraft(target.lorebookData, target.eligibility, context);
            if (!draft) {
                context.patch({ state: 'canceled', detail: 'Canceled before generation' });
                return;
            }
            effectiveSettings ||= draft.effectiveSettings || null;
            throwIfStmbAborted(context.signal);
            const linkedEntries = targetIndex === 0 && targets.length === 1 ? job.payload.availableLinkedTargets : [];
            const approval = await awaitStmbJobApproval(context, { kind: 'regenerationApproval' }, {
                detail: target.lorebookName,
                review: async () => {
                    const result = await showRegenerationReviewPopup({
                        originalEntry: target.entry,
                        generatedTitle: draft.generatedTitle,
                        generatedContent: draft.generatedContent,
                        generatedKeywords: draft.generatedKeywords,
                        formatTitle: draft.formatTitle,
                        linkedLorebooks: linkedEntries?.length > 0
                            ? linkedEntries.map(linked => linked.lorebookName)
                            : hasLinkedManualGroupMetadata(target.entry) && targets.length === 1
                                ? [translate('other linked group books')]
                                : [],
                        contentOnly: draft.contentOnly === true,
                    });
                    return result.action === 'replace' ? result : null;
                },
            });
            const review = approval?.editedData;
            if (review?.action !== 'replace') {
                context.patch({ state: 'canceled', detail: 'Canceled in approval' });
                return;
            }
            reviewedTargets.push({ ...target, draft, review });
        }

        for (const target of reviewedTargets) {
            throwIfStmbAborted(context.signal);
            context.setState('saving', { detail: target.lorebookName });
            await regenerateStmbEntry({
                groupPolicy,
                lorebookName: target.lorebookName,
                storage: 'user',
                uid: target.entryUid,
                replacementMode: target.draft.contentOnly === true ? 'content-only' : 'full',
                replacement: target.draft.contentOnly === true
                    ? { content: target.review.content }
                    : {
                        title: target.review.title,
                        content: target.review.content,
                        keywords: target.review.keywords,
                    },
                expectedTargetHash: target.targetHash,
                sourceUids: target.draft.sourceUids,
                sourceHashes: target.draft.sourceHashes,
                chatRef: target.draft.chatRef,
                currentChatId: target.draft.currentChatId,
                expectedChatRevision: target.draft.expectedChatRevision,
            }, { signal: context.signal });
            worldInfoCache.delete(target.lorebookName);
            void refreshStmbMacroCache(target.lorebookName);
        }
        await Promise.resolve(reloadEditor(primaryLorebookName));
        context.setResult({
            lorebookName: primaryLorebookName,
            uid: primaryEntryUid,
            kind: targets[0].eligibility.kind,
            regeneratedEntries: reviewedTargets.map(target => ({
                lorebookName: target.lorebookName,
                uid: target.entryUid,
            })),
        });
        toastr.success(reviewedTargets.length > 1
            ? translate('{{count}} linked memory entries regenerated successfully.').replace('{{count}}', String(reviewedTargets.length))
            : targets[0].eligibility.kind === 'sidePrompt'
                ? translate('Side prompt regenerated successfully.')
                : translate('Memory regenerated successfully.'), 'STMB');
    } catch (error) {
        if (!isStmbAbortError(error)) {
            const message = error?.code === 'STMB_SIDE_PROMPT_TEMPLATE_MISSING'
                ? translate('The side-prompt template used for this run no longer exists.')
                : error?.code === 'STMB_SIDE_PROMPT_REGENERATION_BLANK'
                    ? translate('The regenerated side prompt was blank. Nothing was overwritten.')
                    : error?.message || translate('Memory regeneration failed.');
            toastr.error(message, 'STMB');
            if (error && typeof error === 'object') error.stmbToastrShown = true;
        }
        throw error;
    }
}

async function handleLorebookEntryRegeneration(button) {
    const sceneContext = buildStmbSceneContext();
    if (hasActiveStmbTasks() || hasActiveStmbJobs(getStmbChatKey(sceneContext))) {
        toastr.warning(translate('STMB generation is already in progress.'), 'STMB');
        return;
    }
    const lorebookName = String(button?.dataset?.lorebookName || '').trim();
    const entryUid = String(button?.dataset?.entryUid || '').trim();
    if (!lorebookName || !entryUid || getLorebookStorageForRequest(lorebookName) !== 'user') return;
    button.disabled = true;
    try {
        const lorebookData = await loadWorldInfo(lorebookName);
        const entry = getRegenerationEntryByUid(lorebookData, entryUid);
        const eligibility = getRegenerationEligibility(entry, lorebookData);
        if (!eligibility.eligible) throw new Error(getRegenerationDisabledMessage(eligibility));

        const linkedEntries = await findLinkedManualGroupEntries(lorebookName, entry);
        let linkedTargets = [];
        if (linkedEntries.length > 0 && isCanonicalLinkedGroupMemory(entry, lorebookName)) {
            const scope = await showGroupRegenerationScopePopup(linkedEntries);
            if (scope === 'cancel') return;
            if (scope === 'all') linkedTargets = linkedEntries;
        }
        const input = buildRegenerationJobInput({
            lorebookName,
            entryUid,
            sceneContext,
            linkedTargets,
        });
        const templateKey = eligibility.snapshot?.templateKey;
        const template = templateKey ? await getTemplate(templateKey) : null;
        if (!isSceneContextCurrent(sceneContext)) return;
        if (templateKey && !template) throw new Error(translate('The side-prompt template used for this run no longer exists.'));
        const profile = buildEffectiveMemoryProfile(getChatMemoryProfile(stmbSettings));
        Object.assign(input.payload, {
            groupPolicy: captureStmbGroupPolicy(getModuleSettings(), sceneContext),
            sourceBooks: [...getCurrentRegenerationLorebookNames()],
            availableLinkedTargets: linkedEntries,
            narratorConfig: structuredClone(getCurrentNarratorConfig(sceneContext)),
            includeHidden: Boolean(getModuleSettings().unhideBeforeMemory),
            contextSettingKey: getChatContextSettingKey(),
        });
        if (template) {
            input.payload.sidePrompt = { templateKey, profile: snapshotSidePromptProfile(stmbSettings, template, profile) };
        } else {
            input.payload.memorySettings = {
                profileSettings: await snapshotStmbProfileConnection(profile),
                summaryCount: normalizeMemoryContextCount(getModuleSettings().defaultMemoryCount),
            };
            input.payload.consolidationProfile = await snapshotStmbProfileConnection(getChatMemoryProfile(stmbSettings, null, true));
        }
        input.sceneContext = structuredClone(sceneContext);
        if (eligibility.kind === 'memory' && !linkedEntries.length && !hasLinkedManualGroupMetadata(entry)
            && !entry.STMB_narratorOwnerIds && !entry.STMB_narratorParticipantIds && !sceneContext.isGroupChat
            && (!entry.STMB_chatId || entry.STMB_chatId === sceneContext.chatId) && entry.STMB_startUuid && entry.STMB_endUuid
            && !getModuleSettings().useRegex && await getOrdinaryStmbContextKey(input.payload.contextSettingKey) !== null) {
            const prepared = await prepareBaseRegeneration(lorebookName, entry, eligibility, { job: input }, { groupPolicy: input.payload.groupPolicy });
            if (!prepared) return;
            const { effectiveSettings, compiledScene, sceneCapture } = prepared;
            const selected = effectiveSettings.profileSettings;
            const provider = !selected.connection?.apiKey && getStmbBackgroundProvider(await buildStmbGenerateData([{ role: 'user', content: '' }], selected));
            if (provider) {
                const { sceneStartUuid, sceneEndUuid, sourceFingerprint } = compiledScene.metadata;
                await submitStmbJob({
                    type: 'regeneration', lorebookName, uid: entryUid, expectedTargetHash: hashRegenerationEntry(entry),
                    expectedChatRevision: sceneCapture.capture.chatRevision,
                    ordinaryContextKey: input.payload.contextSettingKey === STMB_CONTEXT_NONE_KEY ? '' : input.payload.contextSettingKey,
                    range: { sceneStart: eligibility.sceneStart, sceneEnd: eligibility.sceneEnd },
                    scene: { ...sceneContext, skipSystemMessages: !input.payload.includeHidden },
                    operation: { startUuid: sceneStartUuid, endUuid: sceneEndUuid, fingerprint: sourceFingerprint },
                    provider, profile: { name: selected.name, promptText: selected.promptText, skipStructuredOutput: selected.skipStructuredOutput,
                        titleFormat: selected.titleFormat || stmbSettings.titleFormat || STMB_DEFAULT_TITLE_FORMAT },
                    summaryCount: effectiveSettings.summaryCount, order: getModuleSettings().promptBlockOrders?.summary,
                    characterAware: input.payload.groupPolicy.characterAware,
                });
                return;
            }
            input.payload.memorySettings = effectiveSettings;
            input.payload.settingsConfirmed = true;
        }
        enqueueStmbJob(input);
    } catch (error) {
        toastr.error(error?.message || translate('Memory regeneration failed.'), 'STMB');
    } finally {
        button.disabled = false;
    }
}

/** Runs the existing Compact Entry action for the selected lorebook entry. */
async function handleLorebookEntryCompaction(button, lorebookName, entryUid) {
    if (button.disabled || isReservedTemplateWorldName(lorebookName) || getLorebookStorageForRequest(lorebookName) !== 'user') return;
    button.disabled = true;
    try {
        const lorebookData = await loadWorldInfo(lorebookName);
        const entry = Object.values(lorebookData?.entries || {}).find(item => String(item.uid) === String(entryUid));
        if (!entry || !isReviewableCompactionEntry(entry)) return;
        await compactStmbEntry(button, lorebookName, lorebookData, entry);
    } catch (error) {
        toastr.error(translate('Compaction failed.'), 'STMB');
    } finally {
        button.disabled = false;
    }
}

export function initStmb() {
    if (stmbInitialized) {
        return;
    }

    configureClipRuntime();
    initStmbMacros({
        getSettings: () => stmbSettings,
        getManualLorebook: () => resolveLorebookName(),
        getAdditionalLorebooks: () => isCurrentNarratorModeActive()
            ? getCurrentNarratorConfig().members.map(member => member.lorebookName).filter(Boolean)
            : [],
    });
    ensurePlannerStatusUi();
    void pollCurrentChatPlannerState();
    const bindMainEntry = () => document.getElementById('stmb-menu-item')?.addEventListener('click', () => {
        showMainEntryPopup().catch(error => {
            console.warn('STMB main entry popup failed', error);
        });
    });
    if (document.getElementById('stmb-menu-item')) {
        bindMainEntry();
    } else {
        eventSource.once(event_types.APP_READY, bindMainEntry);
    }
    registerStmbRegenerationHandler(handleLorebookEntryRegeneration);
    registerStmbCompactionHandler(handleLorebookEntryCompaction, isReviewableCompactionEntry);
    window.addEventListener(OPEN_APPROVAL_EVENT, event => {
        const jobId = String(event?.detail?.jobId || '').trim();
        if (!jobId) {
            return;
        }

        openPlannerApprovalByJobId(jobId).catch(error => {
            console.warn('STMB approval popup failed from job notification', error);
        });
    });
    bindSceneButtons();
    initializeFloatingClipButton();
    registerSlashCommands();
    firstRunInitArcPromptPresets(stmbSettings).catch(error => {
        console.warn('STMB consolidation prompts init failed', error);
    });
    firstRunInitSummaryPromptPresets(stmbSettings).catch(error => {
        console.warn('STMB summary prompts init failed', error);
    });
    firstRunInitSidePrompts().catch(error => {
        console.warn('STMB side prompts init failed', error);
    });
    refreshSidePromptCache().catch(error => {
        console.warn('STMB side prompt cache refresh failed during init', error);
    });
    ensureStmbJobExecutorsRegistered();
    initStmbJobsUi();
    refreshFloatingJumpButtons();
    void notifyPendingConsolidations();
    setTimeout(() => {
        validateSceneMarkers();
        renderAllSceneButtons();
    }, 0);
    window.addEventListener('resize', () => {
        refreshFloatingJumpButtons();
        applyNarratorDrawerPosition();
    });

    eventSource.on(event_types.CHAT_CHANGED, () => {
        refreshChatDefaultsControls(activeSettingsPopupDialog);
        getMemoryReminderController().dismiss();
        narratorGenerationSnapshot = null;
        void syncStmbRollbackPolicy().catch(() => toastr.error(translate('Memory Books rollback settings could not be saved.'), 'STMB'));
        narratorGenerationType = null;
        narratorGenerationChatKey = null;
        refreshNarratorCastDrawer();
        hideFloatingClipButton();
        void pollCurrentChatPlannerState().then(() => reviewStmbOperations({ auto: true }));
        flushDeferredPostSaveEffects().catch(error => {
            console.warn('STMB deferred post-save flush failed', error);
        });
        setTimeout(() => {
            validateSceneMarkers();
            renderAllSceneButtons();
        }, 0);
        initStmbJobsUi();
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) void pollCurrentChatPlannerState();
    });
    eventSource.on(event_types.LOREBOOK_REFERENCES_UPDATED, handleLorebookReferencesUpdated);
    eventSource.on(event_types.CHARACTER_RENAMED, (oldAvatar, newAvatar) => {
        const renamedCharacter = getContext()?.characters?.find?.(character => character?.avatar === newAvatar);
        if (!moveCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, oldAvatar, newAvatar, renamedCharacter?.name)) return;
        saveSettingsDebounced();
        void refreshStmbMacroCache();
    });
    eventSource.on(event_types.CHARACTER_EDITED, payload => {
        const character = payload?.detail?.character || payload?.character;
        if (!character?.avatar || !refreshCharacterMemoryBookLockName(stmbSettings.characterMemoryBookLocks, character.avatar, character.name)) return;
        saveSettingsDebounced();
        void refreshStmbMacroCache();
    });
    eventSource.on(event_types.CHARACTER_DELETED, payload => {
        const character = payload?.detail?.character || payload?.character;
        if (!character?.avatar || !removeCharacterMemoryBookLock(stmbSettings.characterMemoryBookLocks, character.avatar)) return;
        saveSettingsDebounced();
        void refreshStmbMacroCache();
    });
    eventSource.on(event_types.MESSAGE_RECEIVED, (messageId, type) => {
        const messageElement = chatElement.find(`.mes[mesid="${messageId}"]`).get(0);
        if (messageElement) {
            renderSceneButtonsForMessage(messageElement);
        }
        refreshMemoryBoundaryUi();
        // Generated replies queue checks only after MESSAGE_PERSISTED; an intervening save can flush early.
        if (!['first_message', 'command', 'extension'].includes(type)) return;
        if (hasActiveStmbTasks() || hasActiveStmbJobs(getStmbChatKey(buildStmbSceneContext()))) {
            return;
        }
        const sceneContext = buildStmbSceneContext();
        queuePassiveStmbChecks(sceneContext, { includeAutoSummary: !selected_group, sceneContext });
    });

    eventSource.on(event_types.USER_MESSAGE_RENDERED, (messageId) => {
        const messageElement = chatElement.find(`.mes[mesid="${messageId}"]`).get(0);
        if (messageElement) {
            renderSceneButtonsForMessage(messageElement);
        }
        refreshMemoryBoundaryUi();
        if (hasActiveStmbTasks() || hasActiveStmbJobs(getStmbChatKey(buildStmbSceneContext()))) {
            return;
        }
        const sceneContext = buildStmbSceneContext();
        queuePassiveStmbChecks(sceneContext, { includeAutoSummary: false, sceneContext });
    });

    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId) => {
        const messageElement = chatElement.find(`.mes[mesid="${messageId}"]`).get(0);
        if (messageElement) {
            renderSceneButtonsForMessage(messageElement);
        }
        refreshMemoryBoundaryUi();
    });

    eventSource.on(event_types.MORE_MESSAGES_LOADED, () => {
        renderAllSceneButtons();
    });

    eventSource.on(event_types.SETTINGS_LOADED, () => {
        refreshFloatingClipButtonSetting();
        refreshFloatingJumpButtons();
        refreshNarratorCastDrawer();
        renderAllSceneButtons();
    });

    eventSource.on(event_types.FLOATING_BUTTONS_UPDATED, () => {
        refreshFloatingJumpButtons();
    });

    eventSource.once(event_types.APP_READY, () => {
        refreshFloatingJumpButtons();
        refreshNarratorCastDrawer();
    });

    eventSource.on(event_types.MESSAGE_DELETED, (deletedId) => {
        handleMessageDeletion(deletedId);
        void reviewStmbOperations({ auto: true });
        if (Number(deletedId) >= chat.length) restoreNarratorCastFromTimeline();
        else refreshNarratorCastDrawer();
    });

    eventSource.on(event_types.MESSAGE_SENT, messageId => {
        if (!isCurrentNarratorModeActive()) return;
        const message = chat[Number(messageId)];
        if (message) stampNarratorCast(message, getCurrentNarratorConfig().activeCastIds);
    });

    eventSource.on(event_types.MESSAGE_BEFORE_PERSIST, (messageId, type) => {
        if (!narratorGenerationSnapshot || narratorGenerationChatKey !== getCurrentPlannerChatKey() || !isCurrentNarratorModeActive()) return;
        const message = chat[Number(messageId)];
        if (!message || message.is_system) return;
        stampNarratorCast(message, narratorGenerationSnapshot, {
            merge: type === 'continue' || narratorGenerationType === 'continue',
        });
    });

    eventSource.on(event_types.MESSAGE_SWIPED, messageId => {
        restoreNarratorCastFromTimeline(messageId);
    });

    eventSource.on(event_types.GENERATION_STARTED, (type, _options, dryRun) => {
        if (dryRun || !isCurrentNarratorModeActive()) {
            narratorGenerationSnapshot = null;
            narratorGenerationType = null;
            narratorGenerationChatKey = null;
            return;
        }
        const sceneContext = buildStmbSceneContext();
        const config = getCurrentNarratorConfig(sceneContext);
        const canonical = getNarratorCanonicalLorebookName(sceneContext);
        if (!canonical || getLorebookStorageForRequest(canonical) !== 'user') {
            throw new Error(translate('Narrator Mode requires an ordinary omniscient Memory Book.'));
        }
        const validation = validateNarratorBindings(config, canonical, getNarratorOrdinaryLorebookNames());
        if (!validation.valid) throw new Error(formatNarratorBindingIssue(validation.issues[0]));
        narratorGenerationSnapshot = [...config.activeCastIds];
        narratorGenerationType = type;
        narratorGenerationChatKey = getStmbChatKey(sceneContext);
    });

    const clearNarratorGenerationSnapshot = () => {
        narratorGenerationSnapshot = null;
        narratorGenerationType = null;
        narratorGenerationChatKey = null;
    };
    eventSource.on(event_types.GENERATION_ENDED, clearNarratorGenerationSnapshot);
    eventSource.on(event_types.GENERATION_STOPPED, clearNarratorGenerationSnapshot);

    eventSource.on(event_types.WORLDINFO_ENTRIES_LOADED, async ({ characterLore, entries }) => {
        if (!narratorGenerationSnapshot || narratorGenerationChatKey !== getCurrentPlannerChatKey() || !isCurrentNarratorModeActive()) return;
        const config = getCurrentNarratorConfig();
        const members = config.members.filter(member => !member.retired && narratorGenerationSnapshot.includes(member.id));
        const characterKeys = new Set((Array.isArray(characterLore) ? characterLore : []).map(entry => `${entry?.world}.${entry?.uid}`));
        const entryKeys = new Set((Array.isArray(entries) ? entries : []).map(entry => `${entry?.world}.${entry?.uid}`));
        const loaded = await Promise.all(members.map(async member => ({ member, data: await loadWorldInfo(member.lorebookName) })));
        for (const { member, data } of loaded) {
            if (!data?.entries) throw new Error(translate('A declared cast Memory Book could not be loaded.'));
            mergeNarratorLorebookEntries(characterLore, data, member.lorebookName, characterKeys);
            if (entries !== characterLore) mergeNarratorLorebookEntries(entries, data, member.lorebookName, entryKeys);
        }
    });

    eventSource.on(event_types.CHAT_SAVED, (savedChat) => {
        flushPassiveStmbChecks(savedChat);
    });

    // Let cleanup finish before retrying; the flush retains checks while other work is active.
    const retryPassiveChecks = () => queueMicrotask(() => flushPassiveStmbChecks(buildCurrentChatSavePayload()));
    eventSource.on(event_types.STMB_TASK_FINISHED, retryPassiveChecks);
    subscribeToStmbJobs(retryPassiveChecks);

    eventSource.on(event_types.MESSAGE_PERSISTED, (_messageId, _type, persistedChatIdentity) => {
        if (!isSameChatIdentity(persistedChatIdentity, getActiveChatIdentity())) return;
        const sceneContext = buildStmbSceneContext();
        queuePassiveStmbChecks(sceneContext, { includeAutoSummary: !selected_group, sceneContext });
        flushPassiveStmbChecks(sceneContext);
    });

    eventSource.on(event_types.GROUP_WRAPPER_FINISHED, () => {
        const sceneContext = buildStmbSceneContext();
        queuePassiveStmbChecks(sceneContext, { includeAutoSummary: true, includeTrackers: false, sceneContext });
        flushPassiveStmbChecks(buildCurrentChatSavePayload());
    });

    stmbInitialized = true;
}
