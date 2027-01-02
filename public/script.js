import {
    showdown,
    moment,
    DOMPurify,
    hljs,
    Handlebars,
    SVGInject,
    Popper,
    initLibraryShims,
    default as libs,
} from './lib.js';

import { humanizedDateTime, favsToHotswap, getMessageTimeStamp, dragElement, isMobile, initRossMods } from './scripts/RossAscends-mods.js';
import { userStatsHandler, statMesProcess, initStats } from './scripts/stats.js';

import {
    world_info,
    getWorldInfoSettings,
    getWorldInfoRegexScripts,
    setWorldInfoSettings,
    world_names,
    importEmbeddedWorldInfo,
    checkEmbeddedWorld,
    setWorldInfoButtonClass,
    wi_anchor_position,
    selected_world_info,
    getSecureWorldNames,
    worldInfoCache,
    reloadEditor,
    world_info_depth,
    world_info_min_activations,
    world_info_min_activations_depth_max,
    world_info_budget,
    world_info_include_names,
    world_info_recursive,
    world_info_case_sensitive,
    world_info_match_whole_words,
    world_info_use_group_scoring,
    world_info_budget_cap,
    world_info_max_recursion_steps,
    world_info_position,
    METADATA_KEY,
    initWorldInfo,
    charUpdatePrimaryWorld,
    charSetAuxWorlds,
    getCharacterExtraBooks,
    getEditableCharacterExtraBooks,
    isReservedTemplateWorldName,
    getEffectiveHiddenCharacterLorebooks,
    getForcedActivationEntriesSnapshot,
} from './scripts/world-info.js';

import {
    groups,
    selected_group,
    saveGroupChat,
    getGroups,
    generateGroupWrapper,
    is_group_generating,
    resetSelectedGroup,
    select_group_chats,
    regenerateGroup,
    group_generation_id,
    getGroupChat,
    getGroupPastChats,
    renameGroupMember,
    createNewGroupChat,
    getGroupAvatar,
    deleteGroupChat,
    deleteGroupChatByName,
    renameGroupChat,
    importGroupChat,
    getGroupBlock,
    getGroupCharacterCards,
    getGroupDepthPrompts,
    openGroupById,
    openGroupChat,
    saveCurrentGroupMessageIncremental,
} from './scripts/group-chats.js';

import {
    collapseNewlines,
    loadPowerUserSettings,
    playMessageSound,
    fixMarkdown,
    power_user,
    persona_description_positions,
    loadMovingUIState,
    getCustomStoppingStrings,
    MAX_CONTEXT_DEFAULT,
    MAX_RESPONSE_DEFAULT,
    LONG_CHAT_DISPLAY_MIN,
    normalizeLongChatHandlingSettings,
    sortEntitiesList,
    registerDebugFunction,
    flushEphemeralStoppingStrings,
    resetMovableStyles,
    forceCharacterEditorTokenize,
    applyPowerUserSettings,
    generatedTextFiltered,
    applyStylePins,
} from './scripts/power-user.js';
import {
    assignChunkMessagesByAbsoluteId,
    validateChunkedChatPayload,
} from './scripts/chat-chunking.js';
import { createChatSortComparator, fetchChatSearchResults } from './scripts/chat-search.js';
import { fetchGenerationResponse } from './scripts/generation-transport.js';

import {
    setOpenAIMessageExamples,
    setOpenAIMessages,
    setupChatCompletionPromptManager,
    consumeOpenAIResponseData,
    buildServerAssemblyPayload,
    buildOpenAIGenerateData,
    debugServerAssemblyDump,
    getLastServerAssemblyDebugDump,
    maintainPromptInspectionSnapshots,
    sendOpenAIRequest,
    readRecoveredGeneration,
    loadOpenAISettings,
    oai_settings,
    chat_completion_sources,
    getChatCompletionModel,
    proxies,
    loadProxyPresets,
    selected_proxy,
    initOpenAI,
} from './scripts/openai.js';

import {
    initBookmarks,
    showBookmarksButtons,
    updateBookmarkDisplay,
} from './scripts/bookmarks.js';

import {
    arraysEqual,
    debounce,
    delay,
    trimToEndSentence,
    countOccurrences,
    isOdd,
    sortMoments,
    timestampToMoment,
    download,
    isDataURL,
    getCharaFilename,
    PAGINATION_TEMPLATE,
    waitUntilCondition,
    escapeRegex,
    resetScrollHeight,
    onlyUnique,
    getBase64Async,
    humanFileSize,
    Stopwatch,
    isValidUrl,
    ensureImageFormatSupported,
    flashHighlight,
    toggleDrawer,
    copyText,
    escapeHtml,
    uuidv4,
    equalsIgnoreCaseAndAccents,
    localizePagination,
    renderPaginationDropdown,
    paginationDropdownChangeHandler,
    importFromExternalUrl,
    canUseNegativeLookbehind,
    trimSpaces,
    clamp,
    urlContentToDataUri,
    shakeElement,
    createTimeout,
} from './scripts/utils.js';
import { debounce_timeout, GENERATION_TYPE_TRIGGERS, IGNORE_SYMBOL, inject_ids, MEDIA_DISPLAY, MEDIA_SOURCE, MEDIA_TYPE, OVERSWIPE_BEHAVIOR, SCROLL_BEHAVIOR, SWIPE_DIRECTION, SWIPE_SOURCE, SWIPE_STATE } from './scripts/constants.js';
import { activeSessionDelivery, ACTIVE_SESSION_STATUS_ACTION, getActiveSessionStatusAction } from './scripts/active-session-status.js';
import { beginMobileBackgroundAudioGeneration } from './scripts/mobile-background-audio.js';
import {
    AIKOBOTS_MESSAGE_UUID_KEY,
    AIKOBOTS_SWIPE_UUID_KEY,
    cloneMessageWithNewIdentity,
    ensureMessageIdentity,
    ensureSwipeIdentities,
    findMessageByAikobotsUuid,
    findSwipeByAikobotsUuid,
    isSameChatIdentity,
    isValidAikobotsUuid,
    materializeSwipeGenerationTarget,
    normalizeChatIdentities,
    replaceSwipeInfoPreservingIdentity,
    validateSwipeGenerationTarget,
    validateChatIdentities,
    validateMessageSwipeState,
} from './scripts/chat-identities.js';

import { canUseServerGenerationPreparation, cancelDebouncedMetadataSave, capturePendingMetadataSave, restorePendingMetadataSave, hasPendingMetadataSave, flushDebouncedMetadataSave, doDailyExtensionUpdatesCheck, extension_settings, initExtensions, loadExtensionSettings, runGenerationInterceptors } from './scripts/extensions.js';
import { COMMENT_NAME_DEFAULT, CONNECT_API_MAP, executeSlashCommandsOnChatInput, initDefaultSlashCommands, isExecutingCommandsFromChatInput, pauseScriptExecution, stopScriptExecution, UNIQUE_APIS } from './scripts/slash-commands.js';
import {
    tag_map,
    tags,
    filterByTagState,
    isBogusFolder,
    isBogusFolderOpen,
    chooseBogusFolder,
    getTagBlock,
    loadTagsSettings,
    printTagFilters,
    getTagKeyForEntity,
    printTagList,
    createTagMapFromList,
    renameTagKey,
    importTags,
    tag_filter_type,
    compareTagsForSort,
    initTags,
    applyTagsOnCharacterSelect,
    applyTagsOnGroupSelect,
    tag_import_setting,
    applyCharacterTagsToMessageDivs,
} from './scripts/tags.js';
import { initSecrets, readSecretState, updateSecretDisplay } from './scripts/secrets.js';
import { markdownExclusionExt } from './scripts/showdown-exclusion.js';
import { markdownUnderscoreExt } from './scripts/showdown-underscore.js';
import { NOTE_MODULE_NAME, initAuthorsNote, metadata_keys, setFloatingPrompt, shouldWIAddPrompt } from './scripts/authors-note.js';
import { registerPromptManagerMigration } from './scripts/PromptManager.js';
import { getRegexScripts, getRegexedString, regex_placement } from './scripts/extensions/regex/engine.js';
import { initLogprobs, saveLogprobsForActiveMessage } from './scripts/logprobs.js';
import { FILTER_STATES, FILTER_TYPES, FilterHelper, isFilterState } from './scripts/filters.js';
import { getCurrentLocale, initLocales, t, translate } from './scripts/i18n.js';
import { EPUB_DEFAULTS, generateEpub, validateEpubCss, xmlText } from './scripts/epub-export.js';
import { conflictingEpubRanges, epubMemoryRanges } from './scripts/epub-memory.js';
import { getFriendlyTokenizerName, getTokenCount, getTokenCountAsync, getTokenizerModel, initTokenizers, saveTokenCache } from './scripts/tokenizers.js';
import {
    user_avatar,
    getUserAvatars,
    getUserAvatar,
    setUserAvatar,
    initPersonas,
    setPersonaDescription,
    initUserAvatar,
    updatePersonaConnectionsAvatarList,
    isPersonaPanelOpen,
} from './scripts/personas.js';
import { getBackgrounds, initBackgrounds, loadBackgroundSettings, background_settings } from './scripts/backgrounds.js';
import { deferLoader, ensureDeferredLoaderShown, hideLoader, isLoaderVisible, showLoader, waitForLoaderPaint } from './scripts/loader.js';
import { BulkEditOverlay } from './scripts/BulkEditOverlay.js';
import { appendFileContent, backfillImageMediaIdsForMessages, capturePendingFileAttachmentDraft, consumePendingFileAttachmentDraft, createImageAttachmentFromUrl, getMediaAttachmentUrl, hasPendingFileAttachment, hydrateMediaAttachment, markImageAttachmentUnavailable, populateFileAttachment, restorePendingFileAttachmentDraft, decodeStyleTags, encodeStyleTags, isExternalMediaAllowed, preserveNeutralChat, restoreNeutralChat, formatCreatorNotes, initChatUtilities, addDOMPurifyHooks, sanitizeMessageHtml } from './scripts/chats.js';
import { getPresetManager, initPresetManager } from './scripts/preset-manager.js';
import { evaluateMacros, getLastMessageId, initMacros, MacrosParser } from './scripts/macros.js';
import { currentUser, setUserControls, submitSelectedCharacterForReview } from './scripts/user.js';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup, fixToastrForDialogs } from './scripts/popup.js';
import { renderTemplate, renderTemplateAsync } from './scripts/templates.js';
import { initScrapers } from './scripts/scrapers.js';
import { DragAndDropHandler } from './scripts/dragdrop.js';
import { INTERACTABLE_CONTROL_CLASS, initKeyboard } from './scripts/keyboard.js';
import { initDynamicStyles } from './scripts/dynamic-styles.js';
import { initInputMarkdown } from './scripts/input-md-formatting.js';
import { AbortReason } from './scripts/util/AbortReason.js';
import { registerExtensionSlashCommands as initExtensionSlashCommands } from './scripts/extensions-slashcommands.js';
import { ToolManager } from './scripts/tool-calling.js';
import { extractClaudeToolTurnBlocks, getCompletedClaudeToolTurnBlocks } from './scripts/claude.js';
import { addShowdownPatch } from './scripts/util/showdown-patch.js';
import { applyBrowserFixes } from './scripts/browser-fixes.js';
import { initServerHistory } from './scripts/server-history.js';
import { initBulkEdit } from './scripts/bulk-edit.js';
import { getContext } from './scripts/st-context.js';
import { applyVisibleReasoningEditDraft, extractReasoningFromData, extractReasoningSignatureFromData, hasReasoningFromData, initReasoning, parseReasoningInSwipes, prepareInterruptedResponse, PromptReasoning, ReasoningHandler, ReasoningType, removeReasoningFromString, updateReasoningUI } from './scripts/reasoning.js';
import { accountStorage } from './scripts/util/AccountStorage.js';
import { initWelcomeScreen, openPermanentAssistantChat, getPermanentAssistantAvatar } from './scripts/welcome-screen.js';
import { initDataMaid } from './scripts/data-maid.js';
import { clearItemizedPrompts, deleteItemizedPrompts, findItemizedPromptSet, getLatestItemizedPrompt, initItemizedPrompts, itemizedParams, itemizedPrompts, loadItemizedPrompts, promptItemize, replaceItemizedPromptText, saveItemizedPrompts, setLatestItemizedPrompt } from './scripts/itemized-prompts.js';
import { getSystemMessageByType, initSystemMessages, SAFETY_CHAT, sendSystemMessage, system_message_types, system_messages } from './scripts/system-messages.js';
import { event_types, eventSource } from './scripts/events.js';
import { isAdmin, isPatron } from './scripts/user.js';
import { initializeHiddenTemplates } from './scripts/hidden-templates.js';
import { initAccessibility } from './scripts/a11y.js';
import { applyStreamFadeIn } from './scripts/util/stream-fadein.js';
import { initDomHandlers } from './scripts/dom-handlers.js';
import { SimpleMutex } from './scripts/util/SimpleMutex.js';
import { waitForCurrentConnectionProfileTransition } from './scripts/connection-profile-transition.js';
import { AudioPlayer } from './scripts/audio-player.js';
import { getStmbSettings, initStmb, loadStmbSettings, reviewStmbOperations } from './scripts/stmb.js';
import { syncManageChatsBackupsBrowser } from './scripts/chat-backups.js';
import { canJumpToSwipeForMessage, canOpenSwipePickerForMessage, initSwipePicker } from './scripts/swipe-picker.js';
import { canGenerateHistoricalSwipe, shouldDisplaySwipeCounter, shouldRestoreSwipeButtons } from './scripts/swipe-policy.js';
import { canCommitComposerSendAttempt, isSameComposerOwner, mergeRejectedSendDraft, shouldSkipUnstartedCharacterChatSave } from './scripts/chat-persistence-policy.js';
import { MessageFormatter } from './scripts/message-formatter.js';
import { initGenerationLocks } from './scripts/generation-locks.js';
import { initRecommendedChatSetup } from './scripts/recommended-chat-setup.js';
import { checkGenerationResponse, googleRecoveryMessage, cancelGenerationWithConfirmation, listPendingGenerationCancellations, clearPendingGeneration, getSupersededFailedGenerationIds, isSameGenerationRecoveryChatIdentity, listPendingGenerations, normalizePendingGeneration, pendingGenerationAdmissions, savePendingGeneration } from './scripts/generation-recovery.js';
import { createGenerationReadinessSignal, waitForGenerationReadiness, waitForGenerationSettlement, settlePromiseBefore } from './scripts/generation-readiness.js';
import { captureChatWorkspaceTabFocus, getChatWorkspaceRecoveryRefreshDelay, getLatestChatWorkspaceRecovery, listChatWorkspaceTabs, removeChatWorkspaceTab, removeChatWorkspaceTabByIdentity, restoreChatWorkspaceTabFocus, upsertChatWorkspaceTab } from './scripts/chat-workspace-tabs.js';
import { initWorldInfoLocks, loadWorldInfoLocksSettings, waitForWorldInfoPreset } from './scripts/world-info-locks.js';
import { SlashCommand } from './scripts/slash-commands/SlashCommand.js';
import { SlashCommandParser } from './scripts/slash-commands/SlashCommandParser.js';
import { ToastHistoryStore, initToastHistoryUi, installToastHistoryCapture } from './scripts/notification-history.js';

export { sanitizeMessageHtml } from './scripts/chats.js';

let pendingPromptInspectorRecord = null;
const GENERATION_RECOVERY_MARKER_KEY = 'aikobots_generation_id';
let promptTokenWarningDismissedUntilRefresh = false;
let promptTokenWarningPopupOpen = false;

function createPromptInspectorButton() {
    return $('<div>', {
        title: 'Prompt',
        class: 'mes_button mes_prompt fa-solid fa-square-poll-horizontal',
        'data-i18n': '[title]Prompt',
    });
}

function getPromptInspectorTargetMessageId() {
    const retainedPrompt = getLatestItemizedPrompt();
    const targetMesId = Number(retainedPrompt?.mesId);
    if (!Number.isFinite(targetMesId) || targetMesId < 0) {
        return null;
    }

    const targetMessage = chat[targetMesId];
    if (!targetMessage || targetMessage.is_user || targetMessage.is_system) {
        return null;
    }

    if (Array.isArray(targetMessage.swipes) && targetMessage.swipes.length > 0) {
        const activeSwipeId = Number(targetMessage.swipe_id);
        if (!Number.isFinite(activeSwipeId) || activeSwipeId !== targetMessage.swipes.length - 1) {
            return null;
        }
    }

    return targetMesId;
}

function refreshPromptInspectorButton() {
    chatElement.find('.mes_prompt').remove();

    const targetMesId = getPromptInspectorTargetMessageId();
    if (!Number.isFinite(targetMesId)) {
        return;
    }

    const messageElement = chatElement.find(`.mes[mesid="${targetMesId}"]`).last();
    if (!messageElement.length) {
        return;
    }

    const extraButtons = messageElement.find('.extraMesButtons').first();
    if (!extraButtons.length) {
        return;
    }

    const promptButton = createPromptInspectorButton();
    const insertionTarget = extraButtons.find('.mes_hide').first();
    if (insertionTarget.length) {
        promptButton.insertBefore(insertionTarget);
    } else {
        extraButtons.append(promptButton);
    }
}


function stagePromptInspectorRecord(record) {
    pendingPromptInspectorRecord = record && typeof record === 'object'
        ? structuredClone(record)
        : null;
}

function parsePromptSnapshotKey(promptSnapshotKey) {
    const parts = String(promptSnapshotKey || '').split('|');
    if (parts.length !== 4) {
        return null;
    }

    const [username, chatScope, mesIdText, swipeIdText] = parts;
    const mesId = Number(mesIdText);
    const swipeId = Number(swipeIdText);
    if (!username || !chatScope || !Number.isFinite(mesId) || mesId < 0 || !Number.isFinite(swipeId) || swipeId < 0) {
        return null;
    }

    return { username, chatScope, mesId, swipeId };
}

function buildPromptSnapshotKey({ username, chatScope, mesId, swipeId }) {
    if (!username || !chatScope || !Number.isFinite(Number(mesId)) || Number(mesId) < 0 || !Number.isFinite(Number(swipeId)) || Number(swipeId) < 0) {
        return null;
    }

    return `${username}|${chatScope}|${Number(mesId)}|${Number(swipeId)}`;
}

function rekeyPromptSnapshotKey(promptSnapshotKey, { mesId = null, swipeId = null } = {}) {
    const parsed = parsePromptSnapshotKey(promptSnapshotKey);
    if (!parsed) {
        return null;
    }

    return buildPromptSnapshotKey({
        ...parsed,
        mesId: mesId ?? parsed.mesId,
        swipeId: swipeId ?? parsed.swipeId,
    });
}

function remapTimedWorldInfoState(timedWorldInfo, remapIndex) {
    const state = normalizeTimedWorldInfoState(timedWorldInfo);
    if (!state) {
        return null;
    }

    if (typeof remapIndex !== 'function') {
        return state;
    }

    for (const type of ['sticky', 'cooldown']) {
        for (const effect of Object.values(state[type])) {
            if (!effect || typeof effect !== 'object' || Array.isArray(effect)) {
                continue;
            }

            if (Number.isFinite(Number(effect.start))) {
                effect.start = remapIndex(Number(effect.start));
            }
            if (Number.isFinite(Number(effect.end))) {
                effect.end = remapIndex(Number(effect.end));
            }
        }
    }

    return state;
}

function rekeyTimedWorldInfoCheckpoint(extra, messageId, remapIndex = null) {
    const checkpoint = extra?.[TIMED_WORLD_INFO_CHECKPOINT_KEY];
    if (!checkpoint || typeof checkpoint !== 'object' || Array.isArray(checkpoint)) {
        return;
    }

    const targetMessageId = Number(messageId);
    if (!Number.isFinite(targetMessageId) || targetMessageId < 0) {
        delete extra[TIMED_WORLD_INFO_CHECKPOINT_KEY];
        return;
    }

    const state = remapTimedWorldInfoState(checkpoint.timedWorldInfo, remapIndex);
    if (!state) {
        delete extra[TIMED_WORLD_INFO_CHECKPOINT_KEY];
        return;
    }

    extra[TIMED_WORLD_INFO_CHECKPOINT_KEY] = createTimedWorldInfoCheckpoint(targetMessageId, state);
}

async function commitLatestPromptInspectorRecord(messageId) {
    if (!pendingPromptInspectorRecord) {
        return null;
    }

    const targetMesId = Number(messageId);
    if (!Number.isFinite(targetMesId) || targetMesId < 0) {
        pendingPromptInspectorRecord = null;
        return null;
    }

    const retainedRecord = {
        ...structuredClone(pendingPromptInspectorRecord),
        mesId: targetMesId,
        swipeId: Number(chat[targetMesId]?.swipe_id ?? 0) || 0,
        promptSnapshotKey: typeof chat[targetMesId]?.extra?.promptSnapshotKey === 'string'
            ? chat[targetMesId].extra.promptSnapshotKey
            : null,
    };

    pendingPromptInspectorRecord = null;
    setLatestItemizedPrompt(retainedRecord);
    refreshPromptInspectorButton();
    await saveItemizedPrompts(getCurrentChatId());
    return retainedRecord;
}

async function syncLatestPromptInspectorAfterMessageDeletion(deletedMessageId) {
    const retainedPrompt = getLatestItemizedPrompt();
    const retainedMesId = Number(retainedPrompt?.mesId);
    if (!retainedPrompt || !Number.isFinite(retainedMesId)) {
        refreshPromptInspectorButton();
        return;
    }

    if (deletedMessageId === retainedMesId) {
        setLatestItemizedPrompt(null);
    } else if (deletedMessageId < retainedMesId) {
        const nextPromptSnapshotKey = retainedPrompt?.promptSnapshotKey
            ? rekeyPromptSnapshotKey(retainedPrompt.promptSnapshotKey, { mesId: retainedMesId - 1 })
            : null;
        setLatestItemizedPrompt({
            ...structuredClone(retainedPrompt),
            mesId: retainedMesId - 1,
            promptSnapshotKey: nextPromptSnapshotKey,
        });
    }

    refreshPromptInspectorButton();
    await saveItemizedPrompts(getCurrentChatId());
}

async function syncLatestPromptInspectorAfterMessageInsertion(insertedMessageId) {
    const retainedPrompt = getLatestItemizedPrompt();
    const retainedMesId = Number(retainedPrompt?.mesId);
    if (!retainedPrompt || !Number.isFinite(retainedMesId)) {
        refreshPromptInspectorButton();
        return;
    }

    const insertAt = Number(insertedMessageId);
    if (!Number.isFinite(insertAt) || insertAt < 0 || retainedMesId < insertAt) {
        refreshPromptInspectorButton();
        return;
    }

    const nextMesId = retainedMesId + 1;
    const message = chat[nextMesId];
    if (!message) {
        setLatestItemizedPrompt(null);
    } else {
        setLatestItemizedPrompt({
            ...structuredClone(retainedPrompt),
            mesId: nextMesId,
            swipeId: Number(message?.swipe_id ?? retainedPrompt.swipeId ?? 0) || 0,
            promptSnapshotKey: typeof message?.extra?.promptSnapshotKey === 'string'
                ? message.extra.promptSnapshotKey
                : null,
        });
    }

    refreshPromptInspectorButton();
    await saveItemizedPrompts(getCurrentChatId());
}

async function syncLatestPromptInspectorAfterMessageMove(sourceId, targetId) {
    const retainedPrompt = getLatestItemizedPrompt();
    const retainedMesId = Number(retainedPrompt?.mesId);
    if (!retainedPrompt || !Number.isFinite(retainedMesId)) {
        refreshPromptInspectorButton();
        return;
    }

    let nextMesId = retainedMesId;
    if (retainedMesId === Number(sourceId)) {
        nextMesId = Number(targetId);
    } else if (retainedMesId === Number(targetId)) {
        nextMesId = Number(sourceId);
    } else {
        refreshPromptInspectorButton();
        return;
    }

    const message = chat[nextMesId];
    if (!message) {
        setLatestItemizedPrompt(null);
    } else {
        setLatestItemizedPrompt({
            ...structuredClone(retainedPrompt),
            mesId: nextMesId,
            swipeId: Number(message?.swipe_id ?? retainedPrompt.swipeId ?? 0) || 0,
            promptSnapshotKey: typeof retainedPrompt.promptSnapshotKey === 'string'
                ? retainedPrompt.promptSnapshotKey
                : null,
        });
    }

    refreshPromptInspectorButton();
    await saveItemizedPrompts(getCurrentChatId());
}

function getPromptSnapshotChatScope() {
    const currentChatId = getCurrentChatId() || '';
    if (selected_group) {
        return `group:${selected_group}:${currentChatId || 'chat'}`;
    }

    return `chat:${currentChatId || name2 || 'chat'}`;
}

function getPromptSnapshotTarget(type, swipeTarget = null) {
    if (type === 'swipe') {
        const message = chat[chat.length - 1];
        return {
            mesId: Number.isInteger(swipeTarget?.messageId) ? swipeTarget.messageId : Math.max(0, chat.length - 1),
            swipeId: Number.isInteger(swipeTarget?.swipeId) ? swipeTarget.swipeId : Array.isArray(message?.swipes) ? message.swipes.length : 0,
        };
    }

    if (['append', 'continue', 'appendFinal'].includes(type)) {
        const message = chat[chat.length - 1];
        return {
            mesId: Math.max(0, chat.length - 1),
            swipeId: Number(message?.swipe_id ?? 0) || 0,
        };
    }

    return {
        mesId: chat.length,
        swipeId: 0,
    };
}

function buildPromptSnapshotKeyForMessage(messageId, swipeId = null) {
    const mesId = Number(messageId);
    if (!Number.isFinite(mesId) || mesId < 0) {
        return null;
    }

    const item = chat[messageId];
    if (!item) {
        return null;
    }

    const targetSwipeId = Number(swipeId ?? item?.swipe_id ?? 0) || 0;
    const username = String(currentUser?.handle || 'default-user').trim() || 'default-user';
    const chatScope = getPromptSnapshotChatScope();
    return buildPromptSnapshotKey({
        username,
        chatScope,
        mesId,
        swipeId: targetSwipeId,
    });
}

function maybeShowPromptTokenWarning(promptInspectionResponseData) {
    if (
        !power_user.prompt_token_warning_enabled ||
        promptTokenWarningDismissedUntilRefresh ||
        promptTokenWarningPopupOpen ||
        Popup.util.isPopupOpen()
    ) {
        return;
    }

    const promptTokenCount = Number(promptInspectionResponseData?.promptTokenCount);
    const threshold = Number(power_user.prompt_token_warning_threshold);
    if (!Number.isFinite(promptTokenCount) || !Number.isFinite(threshold) || promptTokenCount <= threshold) {
        return;
    }

    promptTokenWarningPopupOpen = true;
    const warningBox = document.createElement('div');
    warningBox.setAttribute('role', 'alertdialog');
    warningBox.style.position = 'fixed';
    warningBox.style.left = '50%';
    warningBox.style.bottom = '88px';
    warningBox.style.transform = 'translateX(-50%)';
    warningBox.style.zIndex = '10000';
    warningBox.style.maxWidth = 'min(520px, calc(100dvw - 32px))';
    warningBox.style.padding = '14px';
    warningBox.style.display = 'flex';
    warningBox.style.flexDirection = 'column';
    warningBox.style.gap = '10px';
    warningBox.style.color = 'var(--SmartThemeBodyColor)';
    warningBox.style.backgroundColor = 'var(--SmartThemeBlurTintColor)';
    warningBox.style.border = '1px solid var(--SmartThemeBorderColor)';
    warningBox.style.borderRadius = '8px';
    warningBox.style.boxShadow = '0 0 14px var(--black70a)';

    const message = document.createElement('div');
    message.textContent = t`prompt is now ${Math.round(promptTokenCount)} tokens long, please make memories or start a new chat!`;
    warningBox.append(message);

    const dismissId = `prompt_token_warning_dismiss_until_refresh_${Date.now()}`;
    const dismissLabel = document.createElement('label');
    dismissLabel.classList.add('checkbox_label');
    dismissLabel.setAttribute('for', dismissId);

    const dismissCheckbox = document.createElement('input');
    dismissCheckbox.id = dismissId;
    dismissCheckbox.type = 'checkbox';
    dismissLabel.append(dismissCheckbox);

    const dismissText = document.createElement('small');
    dismissText.textContent = translate('dismiss until refresh');
    dismissLabel.append(dismissText);
    warningBox.append(dismissLabel);

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.classList.add('menu_button');
    closeButton.textContent = translate('OK');
    closeButton.addEventListener('click', () => {
        promptTokenWarningDismissedUntilRefresh = dismissCheckbox.checked;
        warningBox.remove();
        promptTokenWarningPopupOpen = false;
    });
    warningBox.append(closeButton);

    document.body.append(warningBox);
}

function applyPromptInspectionResponseDataToMessage(messageId, promptInspectionResponseData, { allowFallbackPromptSnapshotKey = false } = {}) {
    let promptSnapshotKey = promptInspectionResponseData?.promptSnapshotKey;
    if ((typeof promptSnapshotKey !== 'string' || !promptSnapshotKey) && allowFallbackPromptSnapshotKey) {
        promptSnapshotKey = buildPromptSnapshotKeyForMessage(messageId);
    }
    if (typeof promptSnapshotKey !== 'string' || !promptSnapshotKey) {
        return null;
    }

    const item = chat[messageId];
    if (!item) {
        return null;
    }

    item.extra ??= {};
    item.extra.promptSnapshotKey = promptSnapshotKey;
    void maybeShowPromptTokenWarning(promptInspectionResponseData);
    return promptSnapshotKey;
}

function getPromptSnapshotKeysFromMessage(message) {
    const keys = new Set();

    const messageKey = message?.extra?.promptSnapshotKey;
    if (typeof messageKey === 'string' && messageKey) {
        keys.add(messageKey);
    }

    if (Array.isArray(message?.swipe_info)) {
        for (const swipeInfo of message.swipe_info) {
            const swipeKey = swipeInfo?.extra?.promptSnapshotKey;
            if (typeof swipeKey === 'string' && swipeKey) {
                keys.add(swipeKey);
            }
        }
    }

    return [...keys];
}


function addPromptSnapshotRekeyOperation(rekeys, fromKey, toKey) {
    if (!fromKey || !toKey || fromKey === toKey) {
        return;
    }

    rekeys.push({ from: fromKey, to: toKey });
}

function createInsertMessageIndexMapper(insertAt) {
    const insertedMessageId = Number(insertAt);
    return (messageId) => messageId >= insertedMessageId ? messageId + 1 : messageId;
}

function createDeleteMessageIndexMapper(deletedMessageId) {
    const deletedId = Number(deletedMessageId);
    return (messageId) => messageId > deletedId ? messageId - 1 : messageId;
}

function createSwapMessageIndexMapper(sourceId, targetId) {
    const sourceMessageId = Number(sourceId);
    const targetMessageId = Number(targetId);
    return (messageId) => {
        if (messageId === sourceMessageId) {
            return targetMessageId;
        }
        if (messageId === targetMessageId) {
            return sourceMessageId;
        }
        return messageId;
    };
}

function rekeyMessagePromptSnapshotKeys(message, mesId, rekeys, { remapTimedWorldInfoIndex = null } = {}) {
    if (!message || typeof message !== 'object') {
        return;
    }

    if (message.extra && typeof message.extra === 'object' && !Array.isArray(message.extra)) {
        rekeyTimedWorldInfoCheckpoint(message.extra, mesId, remapTimedWorldInfoIndex);
    }

    if (typeof message?.extra?.promptSnapshotKey === 'string' && message.extra.promptSnapshotKey) {
        const nextMessageKey = rekeyPromptSnapshotKey(message.extra.promptSnapshotKey, {
            mesId,
            swipeId: Number(message?.swipe_id ?? 0) || 0,
        });
        if (nextMessageKey) {
            addPromptSnapshotRekeyOperation(rekeys, message.extra.promptSnapshotKey, nextMessageKey);
            message.extra.promptSnapshotKey = nextMessageKey;
        }
    }

    if (!Array.isArray(message?.swipe_info)) {
        return;
    }

    for (let index = 0; index < message.swipe_info.length; index++) {
        const swipeExtra = message.swipe_info[index]?.extra;
        if (swipeExtra && typeof swipeExtra === 'object' && !Array.isArray(swipeExtra)) {
            rekeyTimedWorldInfoCheckpoint(swipeExtra, mesId, remapTimedWorldInfoIndex);
        }

        const swipeKey = swipeExtra?.promptSnapshotKey;
        if (typeof swipeKey !== 'string' || !swipeKey) {
            continue;
        }

        const nextSwipeKey = rekeyPromptSnapshotKey(swipeKey, { mesId, swipeId: index });
        if (!nextSwipeKey) {
            continue;
        }

        addPromptSnapshotRekeyOperation(rekeys, swipeKey, nextSwipeKey);
        swipeExtra.promptSnapshotKey = nextSwipeKey;
    }
}

function syncMessagePromptSnapshotKeyFromActiveSwipe(message) {
    if (!message || typeof message !== 'object' || !Array.isArray(message.swipe_info)) {
        return;
    }

    const activeSwipeId = Number(message.swipe_id ?? 0);
    const activeSwipeKey = message.swipe_info[activeSwipeId]?.extra?.promptSnapshotKey;
    if (typeof activeSwipeKey === 'string' && activeSwipeKey) {
        message.extra ??= {};
        message.extra.promptSnapshotKey = activeSwipeKey;
    }
}

async function maintainPromptSnapshotKeys({ deletes = [], rekeys = [] } = {}) {
    if ((!Array.isArray(deletes) || !deletes.length) && (!Array.isArray(rekeys) || !rekeys.length)) {
        return;
    }

    try {
        await maintainPromptInspectionSnapshots({ deletes, rekeys });
    } catch (error) {
        console.error('Failed to maintain prompt inspection snapshots', error);
    }
}

async function syncLatestPromptInspectorAfterSwipeMutation(messageId) {
    const retainedPrompt = getLatestItemizedPrompt();
    if (!retainedPrompt || Number(retainedPrompt?.mesId) !== Number(messageId)) {
        refreshPromptInspectorButton();
        await saveItemizedPrompts(getCurrentChatId());
        return;
    }

    const message = chat[messageId];
    if (!message) {
        setLatestItemizedPrompt(null);
    } else {
        setLatestItemizedPrompt({
            ...structuredClone(retainedPrompt),
            swipeId: Number(message?.swipe_id ?? 0) || 0,
            promptSnapshotKey: typeof message?.extra?.promptSnapshotKey === 'string'
                ? message.extra.promptSnapshotKey
                : null,
        });
    }

    refreshPromptInspectorButton();
    await saveItemizedPrompts(getCurrentChatId());
}

async function debugServerAssemblyToPrompt(promptContext = null, messageId = null) {
    return await debugServerAssemblyDump(promptContext);
}

// API OBJECT FOR EXTERNAL WIRING
globalThis.SillyTavern = {
    libs,
    getContext,
    debugServerAssembly: debugServerAssemblyToPrompt,
    getLastServerAssemblyDebugDump: () => getLastServerAssemblyDebugDump(),
};

export {
    user_avatar,
    setUserAvatar,
    getUserAvatars,
    getUserAvatar,
    isOdd,
    countOccurrences,
    renderTemplate,
    promptItemize,
    itemizedPrompts,
    saveItemizedPrompts,
    loadItemizedPrompts,
    itemizedParams,
    clearItemizedPrompts,
    replaceItemizedPromptText,
    deleteItemizedPrompts,
    findItemizedPromptSet,
    UNIQUE_APIS,
    CONNECT_API_MAP,
    system_messages,
    system_message_types,
    sendSystemMessage,
    getSystemMessageByType,
    event_types,
    eventSource,
    /** @deprecated Use setCharacterSettingsOverrides instead. */
    setCharacterSettingsOverrides as setScenarioOverride,
    /** @deprecated Use appendMediaToMessage instead. */
    appendMediaToMessage as appendImageToMessage,
};

// Configure toast library:
toastr.options = {
    positionClass: 'toast-top-center',
    closeButton: false,
    progressBar: false,
    showDuration: 250,
    hideDuration: 250,
    timeOut: 4000,
    extendedTimeOut: 10000,
    showEasing: 'linear',
    hideEasing: 'linear',
    showMethod: 'fadeIn',
    hideMethod: 'fadeOut',
    escapeHtml: true,
    onHidden: function () {
        // If we have any dialog still open, the last "hidden" toastr will remove the toastr-container. We need to keep it alive inside the dialog though
        // so the toasts still show up inside there.
        fixToastrForDialogs();
    },
    onShown: function () {
        // Set tooltip to the notification message
        $(this).attr('title', t`Tap to close`);
    },
};

const toastHistoryStore = new ToastHistoryStore();
installToastHistoryCapture({ toastr, store: toastHistoryStore });

export const characterGroupOverlay = new BulkEditOverlay();

// Markdown converter
export let mesForShowdownParse; //intended to be used as a context to compare showdown strings against
/** @type {import('showdown').Converter} */
export let converter;

// array for prompt token calculations

export const systemUserName = 'SillyTavern System';
export const neutralCharacterName = 'Assistant';
let default_user_name = 'User';
export let name1 = default_user_name;
export let name2 = systemUserName;
/** @type {ChatMessage[]} */
export let chat = [];
export let swipeState = SWIPE_STATE.NONE;
export let swipesHidden = false;
export let lastSwipeInfo = { now: performance.now(), direction: SWIPE_DIRECTION.RIGHT };
export let recentSwipes = 0;
const HISTORICAL_SWIPE_WARNING_DISABLED_KEY = 'HistoricalSwipeWarningDisabled';
let historicalSwipeConfirmationPending = false;
let chatSaveTimeout;
let importFlashTimeout;
export let isChatSaving = false;
let chatSaveRevision = 0;
let activeChatRevisionIdentity = '';
let activeChatRevisionOpaqueKey = '';
let chatSaveSessionId = '';
let chatSaveDirty = false;
let chatSaveQueuePromise = null;
let chatSaveQueueTimer = null;
let chatSaveQueueRun = null;
let chatRevisionOperationQueue = Promise.resolve();
let chatSaveRequestOptions = {};
let chatSaveDeferredForStreamingMutation = false;
let chatSaveDeferredForSwipeGeneration = false;
let pendingStreamingSqliteMutation = null;
let temporaryCharacterChat = null;
let temporaryGroupChat = null;
const deferredTemporaryGenerationAttempts = new Map();
const CHAT_SAVE_RESULT = {
    SAVED: 'saved',
    DEFERRED: 'deferred',
    FAILED: 'failed',
    MISSING_CHAT: 'missing_chat',
};
export { CHAT_SAVE_RESULT };
const CHAT_SAVE_REQUEST_RETRY_DELAY_MS = 750;
const CHAT_SAVE_SESSION_ID_KEY = 'aikobots_chat_save_session_id';
const TEMPORARY_CHAT_DISPLAY_NAME = '(Temporary Chat)';
const TEMPORARY_CHAT_PENDING_NAME_STORAGE_KEY_PREFIX = 'aikobots_temporary_chat_pending_name:';
const SYNC_CURRENT_CHAT_COOLDOWN_MS = 60_000;
const SYNC_CURRENT_CHAT_TITLE = 'push current browser chat state to the server';
let syncCurrentChatCooldownUntil = 0;
let syncCurrentChatCooldownInterval = null;
let chat_create_date = '';
let firstRun = false;
let settingsReady = false;
let currentVersion = '0.0.0';
export let displayVersion = 'Aikobots';

let generation_started = new Date();
/** @type {import('./scripts/char-data.js').v1CharData[]} */
export let characters = [];
/**
 * Stringified index of a currently chosen entity in the characters array.
 * @type {string|undefined} Yes, we hate it as much as you do.
 */
export let this_chid;
let saveCharactersPage = 0;
let charactersLoadRequestId = 0;
let characterPanelRenderId = 0;
export const default_avatar = 'img/ai4.png';
export const system_avatar = 'img/five.png';
export const comment_avatar = 'img/quill.png';
export const default_user_avatar = 'img/user-default.png';
export let CLIENT_VERSION = 'Aikobots:UNKNOWN:Cohee#1207'; // For Horde header
let manageChatsOwnerContext = null;
let manageChatsOwnerSelectorInitialized = false;
let manageChatsOwnerSelectorSyncing = false;
let manageChatsMode = 'owners';
let manageChatsOrphanEntries = [];
let manageChatsSelectedOrphanKey = null;
let manageChatsOrphanSelectorInitialized = false;
let manageChatsOrphanSelectorSyncing = false;
let manageChatsDeletedSearchRequestId = 0;
let manageChatsUiInitialized = false;
let manageChatsBulkSelectMode = false;
let manageChatsBulkActionPending = false;
const manageChatsBulkSelectedChats = new Map();
let optionsPopper = Popper.createPopper(document.getElementById('options_button'), document.getElementById('options'), {
    placement: 'top-start',
});
let exportPopper = Popper.createPopper(document.getElementById('export_button'), document.getElementById('export_format_popup'), {
    placement: 'left',
});
let isExportPopupOpen = false;

// Saved here for performance reasons
const messageTemplate = $('#message_template .mes');
export const chatElement = $('#chat');
const TOP_HISTORY_CONTROL_ID = 'show_more_messages';
const BOTTOM_HISTORY_CONTROL_ID = 'show_newer_messages';
const RETURN_TO_TAIL_CONTROL_ID = 'return_to_live_tail';
const HYDRATE_CHAT_CONTROL_ID = 'load_full_chat_for_editing';
const CHAT_GAP_INDICATOR_CLASS = 'chat_gap_indicator';
const LONG_CHAT_PREFETCH_MULTIPLIER = 2;
const LONG_CHAT_PREFETCH_MAX = 500;

let dialogueResolve = null;
let dialogueCloseStop = false;
export let chat_metadata = {};
export let customs = {
    version: 1,
    generationLocks: {
        characters: {},
        groups: {},
    },
};
/** @type {StreamingProcessor} */
export let streamingProcessor = null;
let crop_data = undefined;
let is_delete_mode = false;
let fav_ch_checked = false;
let scrollLock = false;
export let abortStatusCheck = new AbortController();
export let charDragDropHandler = null;
let visibleChatStartId = null;
let visibleChatEndId = null;
export let chatDragDropHandler = null;
let historyWindowNavigationQueue = Promise.resolve();
let isRunningHistoryWindowNavigation = false;
let isHistoryWindowNavigationQueued = false;
let activeHistoryWindowNavigationToken = null;
let historyWindowNavigationEpoch = 0;

function invalidateHistoryWindowNavigation() {
    historyWindowNavigationEpoch++;
    activeHistoryWindowNavigationToken = null;
    isRunningHistoryWindowNavigation = false;
    isHistoryWindowNavigationQueued = false;
    historyWindowNavigationQueue = Promise.resolve();
}

function isHistoryWindowNavigationTokenCurrent(navigationToken) {
    return Boolean(navigationToken)
        && navigationToken === activeHistoryWindowNavigationToken
        && navigationToken.epoch === historyWindowNavigationEpoch;
}

function hasActiveChatSelection() {
    return getCurrentChatId() !== undefined;
}

function serializeHistoryWindowNavigation(callback, navigationToken = null) {
    if (navigationToken && isHistoryWindowNavigationTokenCurrent(navigationToken)) {
        return callback(navigationToken);
    }

    isHistoryWindowNavigationQueued = true;
    const queuedEpoch = historyWindowNavigationEpoch;
    const run = historyWindowNavigationQueue.then(async () => {
        if (queuedEpoch !== historyWindowNavigationEpoch) {
            return;
        }

        const token = { epoch: queuedEpoch };
        isHistoryWindowNavigationQueued = false;
        isRunningHistoryWindowNavigation = true;
        activeHistoryWindowNavigationToken = token;
        try {
            return await callback(token);
        } finally {
            isRunningHistoryWindowNavigation = false;
            if (activeHistoryWindowNavigationToken === token) {
                activeHistoryWindowNavigationToken = null;
            }
        }
    });

    historyWindowNavigationQueue = run.catch(() => {});
    return run;
}

function getDefaultChatLoadState() {
    return {
        loadedRanges: [],
        tailStartId: 0,
        tailEndId: -1,
        headCount: 0,
        tailCount: 0,
        currentView: 'tail',
        isHydrated: true,
        storageMode: 'unknown',
        hasLocalPristineGreeting: false,
        parkedStreamKey: null,
    };
}

let chatLoadState = getDefaultChatLoadState();

/** @type {debounce_timeout} The debounce timeout used for settings save. debounce_timeout.relaxed: 1000 ms */
export const DEFAULT_SAVE_EDIT_TIMEOUT = debounce_timeout.relaxed;
/** @type {number} The debounce timeout used for debounced chat saves: 15000 ms */
const DEFAULT_CHAT_SAVE_EDIT_TIMEOUT = 15_000;
/** @type {number} The batching window used for direct chat save requests. */
const CHAT_SAVE_QUEUE_COALESCE_TIMEOUT = 2_000;
/** @type {debounce_timeout} The debounce timeout used for printing. debounce_timeout.quick: 100 ms */
export const DEFAULT_PRINT_TIMEOUT = debounce_timeout.quick;
const CHAT_SAVE_METADATA_STRIP_KEYS = Object.freeze(['timedWorldInfo', 'worldInfoSummary', 'worldInfoReport']);
const CHAT_SAVE_EXTRA_STRIP_KEYS = Object.freeze(['timedWorldInfo', 'worldInfoSummary', 'worldInfoReport']);
const CHAT_SWIPE_INFO_EXTRA_STRIP_KEYS = Object.freeze(['worldInfoSummary', 'worldInfoReport']);
const TIMED_WORLD_INFO_CHECKPOINT_KEY = 'timedWorldInfoCheckpoint';
const TIMED_WORLD_INFO_CHECKPOINT_VERSION = 1;

export const saveSettingsDebounced = debounce((loopCounter = 0) => saveSettings(loopCounter), DEFAULT_SAVE_EDIT_TIMEOUT);
let isCharacterEditorDirty = false;

function isCharacterEditorInEditMode() {
    return $('#form_create').attr('actiontype') === 'editcharacter' && this_chid !== undefined && !!characters[this_chid];
}

function updateCharacterSaveButtonState() {
    const saveButtonLabel = $('#create_button_label');
    if (!saveButtonLabel.length) {
        return;
    }

    const isEditMode = $('#form_create').attr('actiontype') === 'editcharacter';
    const canSaveMetadata = !isEditMode || canEditCharacterMetadata(this_chid) || canEditRelaxedCharacterMetadata(this_chid);
    saveButtonLabel
        .toggleClass('fa-user-check', !isEditMode)
        .toggleClass('fa-floppy-disk', isEditMode)
        .toggleClass('disabled', !canSaveMetadata)
        .attr('aria-disabled', !canSaveMetadata ? 'true' : 'false')
        .attr('title', isEditMode
            ? canSaveMetadata
                ? canEditCharacterMetadata(this_chid)
                    ? t`Save Character`
                    : t`Save tags and talkativeness`
                : t`Only botmakers and admins can edit character metadata`
            : t`Create Character`);

    $('#create_button')
        .prop('disabled', !canSaveMetadata)
        .attr('aria-label', isEditMode ? t`Save Character` : t`Create Character`);
}

export function markCharacterEditorDirty(sourceSelector = null) {
    if (!isCharacterEditorInEditMode()) {
        return;
    }

    const isRelaxedControl = sourceSelector && relaxedCharacterMetadataControlSelectors.has(sourceSelector);
    if (!canEditCharacterMetadata(this_chid) && !isRelaxedControl) {
        clearCharacterEditorDirtyState();
        return;
    }

    isCharacterEditorDirty = true;
    updateCharacterSaveButtonState();
    updateCharacterTokenDryRunButton(this_chid);
}

function clearCharacterEditorDirtyState() {
    isCharacterEditorDirty = false;
    updateCharacterSaveButtonState();
    updateCharacterTokenDryRunButton(this_chid);
}

function hasUnsavedCharacterEdits() {
    return isCharacterEditorInEditMode() && isCharacterEditorDirty;
}

function resetCharacterAvatarInput() {
    $('#add_avatar_button').replaceWith(
        $('#add_avatar_button').val('').clone(true),
    );
}

function isCharacterThumbnailUrlForAvatar(src, avatarFileName) {
    if (typeof src !== 'string' || !src || !avatarFileName) {
        return false;
    }

    try {
        const parsedUrl = new URL(src, window.location.origin);
        return parsedUrl.pathname === '/thumbnail'
            && parsedUrl.searchParams.get('type') === 'avatar'
            && parsedUrl.searchParams.get('file') === avatarFileName;
    } catch {
        return false;
    }
}

function refreshRenderedCharacterAvatar(avatarFileName) {
    const refreshedAvatarUrl = getThumbnailUrl('avatar', avatarFileName, true);
    $('#avatar_load_preview').attr('src', refreshedAvatarUrl);

    $('img').each(function () {
        const image = $(this);
        if (isCharacterThumbnailUrlForAvatar(image.attr('src'), avatarFileName)) {
            image.attr('src', refreshedAvatarUrl);
        }
    });
}

async function ensureSelectedSharedCharacterCheckedOutForAvatarEdit() {
    if (this_chid === undefined || !characters[this_chid] || !isSharedCharacter(this_chid)) {
        return true;
    }

    if (String(characters[this_chid]?.checkoutState || 'available') === 'self') {
        return true;
    }

    await toggleSelectedSharedCharacterCheckout();
    return String(characters[this_chid]?.checkoutState || 'available') === 'self';
}

async function uploadSelectedCharacterAvatar(file, { previousPreviewSrc = '', hadUnsavedEdits = false } = {}) {
    if (!isCharacterEditorInEditMode() || this_chid === undefined || !characters[this_chid]) {
        return false;
    }

    const avatarFileName = String(characters[this_chid].avatar || '').trim();
    if (!avatarFileName || avatarFileName === 'none') {
        return false;
    }

    const loader = showLoader();
    toastr.info(translate('Updating avatar...'), translate('Character'));

    try {
        const formData = new FormData();
        formData.set('avatar_url', avatarFileName);
        formData.set('avatar', await ensureImageFormatSupported(file));

        let url = '/api/characters/edit-avatar';
        if (crop_data != undefined) {
            url += `?crop=${encodeURIComponent(JSON.stringify(crop_data))}`;
        }

        const response = await fetch(url, {
            method: 'POST',
            headers: getRequestHeaders({ omitContentType: true }),
            body: formData,
            cache: 'no-cache',
        });

        if (!response.ok) {
            let errorMessage = '';
            const contentType = response.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
                const errorData = await response.json().catch(() => null);
                errorMessage = errorData?.error?.message || errorData?.error || errorData?.message || '';
            } else {
                errorMessage = await response.text().catch(() => '');
            }

            throw new Error(errorMessage || 'Failed to update character avatar.');
        }

        await fetch(getThumbnailUrl('avatar', avatarFileName), {
            method: 'GET',
            cache: 'reload',
        });

        await getOneCharacter(avatarFileName);
        refreshRenderedCharacterAvatar(avatarFileName);
        printCharactersDebounced();

        if (!hadUnsavedEdits) {
            clearCharacterEditorDirtyState();
        }

        toastr.success(translate('Avatar updated.'), translate('Character'));
        return true;
    } catch (error) {
        if (previousPreviewSrc) {
            $('#avatar_load_preview').attr('src', previousPreviewSrc);
        }

        if (!hadUnsavedEdits) {
            clearCharacterEditorDirtyState();
        }

        toastr.error(error?.message || 'Could not update the avatar.', translate('Character'));
        return false;
    } finally {
        crop_data = undefined;
        resetCharacterAvatarInput();
        await hideLoader(loader);
    }
}

async function discardUnsavedCharacterEdits() {
    if (!isCharacterEditorInEditMode()) {
        clearCharacterEditorDirtyState();
        return;
    }

    const avatar = characters[this_chid]?.avatar;
    if (avatar) {
        await getOneCharacter(avatar);
    }

    clearCharacterEditorDirtyState();
}

async function confirmCharacterEditorNavigation() {
    if (!hasUnsavedCharacterEdits()) {
        return true;
    }

    const confirmed = await Popup.show.confirm(
        t`Discard unsaved character changes?`,
        t`You have unsaved changes for this character. Leave without saving?`,
    );

    if (!confirmed) {
        return false;
    }

    await discardUnsavedCharacterEdits();
    return true;
}

/**
 * Prints the character list in a debounced fashion without blocking, with a delay of 100 milliseconds.
 * Use this function instead of a direct `printCharacters()` whenever the reprinting of the character list is not the primary focus.
 *
 * The printing will also always reprint all filter options of the global list, to keep them up to date.
 */
export const printCharactersDebounced = debounce(() => { printCharacters(false); }, DEFAULT_PRINT_TIMEOUT);

/**
 * @enum {number} Extension prompt types
 */
export const extension_prompt_types = {
    NONE: -1,
    IN_PROMPT: 0,
    IN_CHAT: 1,
    BEFORE_PROMPT: 2,
};

/**
 * @enum {number} Extension prompt roles
 */
export const extension_prompt_roles = {
    SYSTEM: 0,
    USER: 1,
    ASSISTANT: 2,
};

export const MAX_INJECTION_DEPTH = 10000;

async function getClientVersion() {
    try {
        const response = await fetch('/version');
        const data = await response.json();
        CLIENT_VERSION = data.agent;
        displayVersion = `Aikobots ${data.pkgVersion}`;
        currentVersion = data.pkgVersion;

        if (data.gitRevision && data.gitBranch) {
            displayVersion += ` '${data.gitBranch}' (${data.gitRevision})`;
        }

        $('#version_display').text(displayVersion);
        $('#version_display_welcome').text(displayVersion);
    } catch (err) {
        console.error('Couldn\'t get client version', err);
    }
}

export function reloadMarkdownProcessor() {
    converter = new showdown.Converter({
        emoji: true,
        literalMidWordUnderscores: true,
        parseImgDimensions: true,
        tables: true,
        underline: true,
        simpleLineBreaks: true,
        strikethrough: true,
        disableForced4SpacesIndentedSublists: true,
        extensions: [markdownUnderscoreExt()],
    });

    // Inject the dinkus extension after creating the converter
    // Maybe move this into power_user init?
    converter.addExtension(markdownExclusionExt(), 'exclusion');

    return converter;
}

export function getCurrentChatId() {
    if (selected_group) {
        return groups.find(x => x.id == selected_group)?.chat_id;
    }
    else if (this_chid !== undefined) {
        return characters[this_chid]?.chat;
    }
}

function getTemporaryCharacterChatStorageKey(state = temporaryCharacterChat) {
    if (!state?.chid || !state?.avatar || !state?.fileName) {
        return '';
    }

    return `${TEMPORARY_CHAT_PENDING_NAME_STORAGE_KEY_PREFIX}${encodeURIComponent(state.chid)}:${encodeURIComponent(state.avatar)}:${encodeURIComponent(state.fileName)}`;
}

function isUnsafeTemporaryChatFileName(fileName) {
    const normalized = String(fileName ?? '').trim();
    return !normalized
        || normalized === '.'
        || normalized === '..'
        || normalized.includes('\0')
        || normalized.includes('/')
        || normalized.includes('\\')
        || /^[a-zA-Z]:/.test(normalized);
}

function normalizeTemporaryChatFileName(fileName) {
    return normalizeTopChatFileName(String(fileName ?? '').trim());
}

function getStoredTemporaryCharacterChatPendingFileName(state) {
    const storageKey = getTemporaryCharacterChatStorageKey(state);
    if (!storageKey) {
        return '';
    }

    try {
        const storedName = normalizeTemporaryChatFileName(sessionStorage.getItem(storageKey));
        if (isUnsafeTemporaryChatFileName(storedName)) {
            sessionStorage.removeItem(storageKey);
            return '';
        }

        return storedName;
    } catch {
        return '';
    }
}

function setTemporaryCharacterChat(fileName = '', previousFileName = null) {
    if (selected_group || this_chid === undefined || !characters[this_chid]) {
        clearTemporaryCharacterChat();
        return;
    }

    const nextTemporaryCharacterChat = {
        chid: String(this_chid),
        avatar: String(characters[this_chid].avatar || ''),
        fileName: String(fileName || ''),
        previousFileName: previousFileName === null ? String(fileName || '') : String(previousFileName || ''),
        pendingFileName: '',
    };
    nextTemporaryCharacterChat.pendingFileName = getStoredTemporaryCharacterChatPendingFileName(nextTemporaryCharacterChat);
    temporaryCharacterChat = nextTemporaryCharacterChat;
}

function clearTemporaryCharacterChatPendingFileName() {
    const storageKey = getTemporaryCharacterChatStorageKey();
    if (storageKey) {
        try {
            sessionStorage.removeItem(storageKey);
        } catch {
            // Ignore unavailable session storage.
        }
    }

    if (temporaryCharacterChat) {
        temporaryCharacterChat.pendingFileName = '';
    }
}

function clearTemporaryCharacterChat() {
    clearTemporaryCharacterChatPendingFileName();
    temporaryCharacterChat = null;
}

export function isCurrentCharacterChatTemporary() {
    return Boolean(
        temporaryCharacterChat
        && !selected_group
        && this_chid !== undefined
        && String(temporaryCharacterChat.chid) === String(this_chid)
        && String(temporaryCharacterChat.avatar || '') === String(characters[this_chid]?.avatar || '')
        && String(temporaryCharacterChat.fileName || '') === String(characters[this_chid]?.chat || ''),
    );
}

/**
 * Keeps an unmodified new character chat client-only.
 * Explicit Recommended Chat Setup confirmation may persist a nonempty pristine greeting.
 * @param {object} [options] Persistence policy overrides.
 * @param {boolean} [options.persistPristine] Whether a confirmed workflow may persist a pristine greeting.
 */
function shouldSkipPristineGreetingSave({ persistPristine = false } = {}) {
    return shouldSkipUnstartedCharacterChatSave({
        isTemporary: isCurrentCharacterChatTemporary(),
        hasLocalPristineGreeting: chatLoadState.hasLocalPristineGreeting,
        messages: chat,
        isDirty: chat_metadata.tainted === true,
        persistPristine,
    });
}

function getTemporaryCharacterChatPendingFileName() {
    if (!isCurrentCharacterChatTemporary()) {
        return '';
    }

    return normalizeTemporaryChatFileName(temporaryCharacterChat.pendingFileName);
}

function getTemporaryCharacterChatSaveFileName() {
    return getTemporaryCharacterChatPendingFileName();
}

function getTemporaryChatDisplayName() {
    return getTemporaryCharacterChatPendingFileName() || TEMPORARY_CHAT_DISPLAY_NAME;
}

function clearTemporaryGroupChat() {
    temporaryGroupChat = null;
}

function isCurrentGroupChatTemporary() {
    if (!temporaryGroupChat || !selected_group) {
        return false;
    }

    const group = groups.find(x => String(x.id) === String(selected_group));
    const currentChatId = String(getCurrentChatId() || '');
    return Boolean(
        group
        && currentChatId
        && String(temporaryGroupChat.groupId) === String(selected_group)
        && String(temporaryGroupChat.chatId) === currentChatId
        && !chat.some(message => message?.is_user === true),
    );
}

function isCurrentChatTemporaryForDisplay() {
    return isCurrentCharacterChatTemporary() || isCurrentGroupChatTemporary();
}

export function setTemporaryGroupChat(groupId, chatId) {
    if (!groupId || !chatId) {
        temporaryGroupChat = null;
        return;
    }

    temporaryGroupChat = {
        groupId: String(groupId),
        chatId: String(chatId),
    };
}

async function isGroupChatNameTaken(groupId, newChatName, currentChatId = '') {
    const normalizedNewChatName = normalizeTopChatFileName(newChatName);
    if (!groupId || !normalizedNewChatName) {
        return false;
    }

    const group = groups.find(x => String(x.id) === String(groupId));
    const groupChatNames = (group?.chats ?? []).map(normalizeTopChatFileName);
    const storedChatNames = (await getGroupPastChats(groupId)).map(chat => normalizeTopChatFileName(chat.file_name));
    const existingChatNames = [...groupChatNames, ...storedChatNames]
        .filter(chatName => chatName && !equalsIgnoreCaseAndAccents(chatName, currentChatId));

    return existingChatNames.some(chatName => equalsIgnoreCaseAndAccents(chatName, normalizedNewChatName));
}

function setTemporaryCharacterChatPendingFileName(fileName) {
    if (!isCurrentCharacterChatTemporary()) {
        return false;
    }

    const pendingFileName = normalizeTemporaryChatFileName(fileName);
    if (isUnsafeTemporaryChatFileName(pendingFileName)) {
        return false;
    }

    temporaryCharacterChat.pendingFileName = pendingFileName;

    const storageKey = getTemporaryCharacterChatStorageKey();
    if (storageKey) {
        try {
            sessionStorage.setItem(storageKey, pendingFileName);
        } catch {
            // Keep the in-memory pending name even if session storage is unavailable.
        }
    }

    return true;
}

function setTemporaryCharacterChatPreviousFileName(previousFileName = '') {
    if (isCurrentCharacterChatTemporary()) {
        temporaryCharacterChat.previousFileName = String(previousFileName || '');
    }
}

export function discardTemporaryCharacterChat() {
    if (!isCurrentCharacterChatTemporary()) {
        clearTemporaryCharacterChat();
        return;
    }

    const previousFileName = String(temporaryCharacterChat.previousFileName || '');
    characters[this_chid].chat = previousFileName;
    $('#selected_chat_pole').val(previousFileName);
    clearTemporaryCharacterChat();
}

export function getChatSaveRevision() {
    return Number.isInteger(chatSaveRevision) && chatSaveRevision >= 0 ? chatSaveRevision : 0;
}

export function setChatSaveRevision(revision) {
    const normalizedRevision = Number(revision);
    chatSaveRevision = Number.isInteger(normalizedRevision) && normalizedRevision >= 0 ? normalizedRevision : 0;
}

/** Returns a non-path active-chat key suitable for revision ownership and diagnostics. */
export function getActiveChatRevisionKey() {
    const chatId = String(getCurrentChatId() || '');
    if (!chatId) {
        return '';
    }
    const ownerId = selected_group
        ? String(selected_group)
        : String(characters[this_chid]?.avatar || '');
    const identity = `${selected_group ? 'group' : 'character'}:${ownerId}:${chatId}`;
    if (identity !== activeChatRevisionIdentity) {
        activeChatRevisionIdentity = identity;
        activeChatRevisionOpaqueKey = uuidv4();
    }
    return activeChatRevisionOpaqueKey;
}

/** Monotonically adopts an authoritative revision for the active chat. */
export function adoptChatSaveRevision({ chatKey, incomingRevision, source, allowAdvance = true }) {
    const activeChatKey = getActiveChatRevisionKey();
    const previousRevision = getChatSaveRevision();
    const normalizedRevision = Number(incomingRevision);
    let adopted = false;
    let reason = 'adopted';

    if (!chatKey || chatKey !== activeChatKey) {
        reason = 'chat_mismatch';
    } else if (!Number.isInteger(normalizedRevision) || normalizedRevision < 0) {
        reason = 'invalid_revision';
    } else if (normalizedRevision < previousRevision) {
        reason = 'revision_regression';
    } else if (!allowAdvance && normalizedRevision > previousRevision) {
        reason = 'unexpected_revision_advance';
    } else {
        setChatSaveRevision(normalizedRevision);
        adopted = true;
    }

    console.debug('[ChatRevision] revision adoption', {
        source,
        chatKey,
        previousRevision,
        incomingRevision: Number.isInteger(normalizedRevision) ? normalizedRevision : null,
        adopted,
        reason,
    });
    if (!adopted && reason === 'revision_regression') {
        console.warn('[ChatRevision] rejected revision regression', {
            source,
            chatKey,
            previousRevision,
            incomingRevision: normalizedRevision,
        });
    }
    return { adopted, reason, currentRevision: getChatSaveRevision() };
}

export function getChatSaveSessionId() {
    if (chatSaveSessionId) {
        return chatSaveSessionId;
    }

    try {
        chatSaveSessionId = sessionStorage.getItem(CHAT_SAVE_SESSION_ID_KEY) || '';
        if (!chatSaveSessionId) {
            chatSaveSessionId = uuidv4();
            sessionStorage.setItem(CHAT_SAVE_SESSION_ID_KEY, chatSaveSessionId);
        }
    } catch {
        chatSaveSessionId = uuidv4();
    }

    return chatSaveSessionId;
}

/** A stale error supplies no proof that the browser incorporated a write. */
export function warnStaleChatSave() {
    requireChatRecovery('rejected');
}

let recovery = null;

/** A persisted change may still require reconciliation before another action. */
export function isChatSynchronized() {
    return !recovery || (!recovery.replacement && !recovery.leaving && recovery.key !== getActiveChatRevisionKey());
}

/** Refresh a reopened source through the validated recovery path once its view is idle. */
export function refreshAfterStmbSave(revision) {
    const key = getActiveChatRevisionKey();
    const check = async () => {
        await chatRevisionOperationQueue;
        if (!key || key !== getActiveChatRevisionKey() || revision <= getChatSaveRevision() || !isChatSynchronized()) return;
        if (hasRecoveryWork({}) || document.querySelector('#send_textarea')?.value || recoveryDrafts({ drafts: new Set() }).length || pendingMessageUpdates
            || independentWrites.size || reloadChatMutex.isBusy || is_group_generating || messageEditSaveInFlight) {
            setTimeout(check, 1000);
            return;
        }
        requireChatRecovery('stmb', undefined, revision);
    };
    void check();
}

/** Stop dispatch synchronously. UI recovery runs after the caller settles. */
function requireChatRecovery(reason, pendingRequest, minimumRevision = 0) {
    if (!isChatSynchronized()) {
        recovery.minimumRevision = Math.max(recovery.minimumRevision ?? 0, minimumRevision);
        if (reason === 'uncertain') {
            recovery.reason = reason;
            if (pendingRequest) recovery.pendingRequest = pendingRequest;
        }
        return;
    }
    recovery = {
        key: getActiveChatRevisionKey(), reason, pendingRequest, minimumRevision, version: 0, drafts: new Set(),
        dirty: Boolean((reason !== 'changed' && isChatSaving) || chatSaveDirty || hasPendingDebouncedChatSave() || hasPendingMetadataSave()),
        settlingSave: reason === 'changed' && isChatSaving ? chatSaveQueuePromise : null,
    };
    const pending = recovery;
    setTimeout(() => void recoverChat(pending), 0);
}

/**
 * Serializes one revision-changing request and retries the same immutable operation after transport failures.
 * The next operation is released only after an HTTP acknowledgement has supplied the expected revision.
 */
export function queueAcknowledgedChatRevisionRequest(requestFactory, retry = null) {
    const operationId = retry?.operationId ?? uuidv4();
    const chatKey = getActiveChatRevisionKey();
    return queueChatRevisionOperation(async () => {
        const blocked = { outcome: 'blocked', response: null, responseData: null, errorData: null, baseRevision: null, operationId };
        const current = () => chatKey === getActiveChatRevisionKey();
        if (!current() || (!isChatSynchronized() && (!retry || recovery.pendingRequest !== retry))) return blocked;
        const baseRevision = retry?.baseRevision ?? getChatSaveRevision();
        const saveSessionId = getChatSaveSessionId();
        const request = retry?.request ?? requestFactory({ baseRevision, operationId, saveSessionId, chatKey });
        if (!request) return blocked;
        if (request.requiresSync || (request.snapshotRevision !== undefined && request.snapshotRevision !== baseRevision)) {
            requireChatRecovery('rejected');
            return { ...blocked, outcome: 'rejected', baseRevision };
        }
        const requestBody = retry?.requestBody ?? structuredClone(request.body || {});
        let retryDelay = 1000;
        const deadline = Date.now() + 180_000;
        const pending = { request, requestBody, operationId, baseRevision, chatKey };
        let attempt = 0;
        let uncertain = Boolean(retry);
        let malformed = false;

        for (;;) {
            if (!current() || Date.now() >= deadline) {
                if (current()) {
                    requireChatRecovery('uncertain', pending);
                }
                return { ...blocked, outcome: 'uncertain', baseRevision };
            }
            let response;
            console.debug('[ChatRevision] mutation dispatch', {
                route: request.url,
                operationType: request.operationType || null,
                operationId,
                attempt: attempt++ > 0 ? 'retry' : 'original',
                chatKey,
                activeChatKey: getActiveChatRevisionKey(),
                queue: 'acknowledged-chat-revision',
                revisionBeforeDispatch: getChatSaveRevision(),
                serializedBaseRevision: requestBody.base_revision ?? null,
                payloadHeaderRevision: requestBody?.header?.chat_revision ?? null,
            });
            try {
                response = await fetch(request.url, {
                    signal: AbortSignal.timeout(Math.max(1, Math.min(15_000, deadline - Date.now()))),
                    method: request.method || 'POST',
                    headers: request.headers || getRequestHeaders(),
                    cache: request.cache || 'no-cache',
                    body: JSON.stringify(requestBody),
                });
            } catch (error) {
                uncertain = true;
                console.warn('Chat operation acknowledgement was not received; retrying the same operation.', {
                    operationId,
                    baseRevision,
                    error,
                });
                await delay(Math.min(retryDelay, Math.max(0, deadline - Date.now())));
                retryDelay = Math.min(retryDelay * 2, 10_000);
                continue;
            }

            let responseData = null;
            try {
                responseData = await response.json();
            } catch {
                // A successful revision-changing request must include a JSON acknowledgement.
            }

            if (!current()) return { ...blocked, outcome: response.ok ? 'saved_requires_sync' : 'uncertain', baseRevision, response, responseData };
            let outcome = 'failed';
            if (response.ok) {
                const revision = responseData?.chat_revision;
                if (responseData?.operation_id && responseData.operation_id !== operationId) {
                    requireChatRecovery('uncertain', pending);
                    return { ...blocked, outcome: 'uncertain', baseRevision, response };
                }
                if (!Number.isSafeInteger(revision) || revision < 0) {
                    if (!malformed) {
                        malformed = uncertain = true;
                        continue;
                    }
                    outcome = 'uncertain';
                } else {
                    // STMB may have committed across an intervening append.
                    const contiguous = revision === baseRevision || revision === baseRevision + 1;
                    let mirrored = false;
                    try {
                        mirrored = !retry && request.onAcknowledged?.(responseData, { baseRevision }) !== false;
                    } catch {
                        // Persistence succeeded, but applying the local effects failed.
                    }
                    if (!current()) return { ...blocked, outcome: 'saved_requires_sync', baseRevision, response, responseData };
                    const adopted = contiguous && mirrored && adoptChatSaveRevision({
                        chatKey, incomingRevision: revision, source: responseData.status === 'replayed' ? 'receipt_replay' : 'mutation_acknowledgement', allowAdvance: true,
                    }).adopted;
                    outcome = adopted ? 'saved' : 'saved_requires_sync';
                }
            } else if (response.status >= 500 || response.status === 408 || response.status === 425 || response.status === 429) {
                uncertain = true;
                console.warn('Chat operation received a retryable response; retrying the same operation.', {
                    operationId,
                    baseRevision,
                    status: response.status,
                });
                const retryAfter = response.headers?.get('Retry-After');
                const wait = retryAfter == null ? 0 : /^\d+(?:\.\d+)?$/.test(retryAfter) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now());
                await delay(Math.min(Math.max(retryDelay, wait || 0), Math.max(0, deadline - Date.now())));
                retryDelay = Math.min(retryDelay * 2, 10_000);
                continue;
            }

            if (!response.ok && uncertain) outcome = 'uncertain';
            else if (!response.ok && ['stale_revision', 'chat_repaired'].includes(responseData?.error)) outcome = 'rejected';
            if (retry && response.ok && outcome === 'saved_requires_sync') {
                if (request.firstSaveFileName) recovery.firstSaveFileName = request.firstSaveFileName;
                recovery.pendingRequest = null;
                recovery.reason = 'saved_requires_sync';
            }
            if (['uncertain', 'rejected', 'saved_requires_sync'].includes(outcome)) {
                requireChatRecovery(outcome, outcome === 'uncertain' ? pending : undefined, outcome === 'saved_requires_sync' ? responseData.chat_revision : undefined);
            }
            if (outcome === 'saved_requires_sync' && request.firstSaveFileName) recovery.firstSaveFileName = request.firstSaveFileName;
            return {
                outcome,
                response,
                responseData: response.ok ? responseData : null,
                errorData: response.ok ? null : responseData,
                baseRevision,
                operationId,
            };
        }
    });
}

/** Orders saves and snapshot admission without holding the queue during generation. */
export function queueChatRevisionOperation(operation) {
    const run = chatRevisionOperationQueue.then(operation);
    chatRevisionOperationQueue = run.catch(() => {});
    return run;
}

/** swipe() already flushed prior edits. Only its own queued saves can wait for releaseSwipe(). */
function canProceedAfterChatSave(result, generationType) {
    return result === CHAT_SAVE_RESULT.SAVED || (
        generationType === 'swipe' && result === CHAT_SAVE_RESULT.DEFERRED
        && hasActiveSwipeOperation() && chatSaveDeferredForSwipeGeneration && chatSaveDirty
        && !isPendingStreamingSqliteMutationActive() && isChatSynchronized()
    );
}

/** Flushes preparation writes, then captures the source while later saves wait for admission. */
export async function queueGenerationAdmission(source, admit, signal) {
    const chatKey = getActiveChatRevisionKey();
    if (!isChatSynchronized()) throw new Error(t`The chat changed before generation could start. Please try again.`);
    const saveResult = await flushDebouncedChatSave({ generationType: source.generationType });
    if (!canProceedAfterChatSave(saveResult, source.generationType)) {
        throw new Error(t`Pending chat changes could not be saved. Generation was not started.`);
    }
    return queueChatRevisionOperation(() => {
        signal?.throwIfAborted();
        const current = getServerGenerationSource(source.generationType);
        if (!isChatSynchronized() || chatKey !== getActiveChatRevisionKey() || !current
            || JSON.stringify(current.chatRef) !== JSON.stringify(source.chatRef)
            || current.anchorMessageUuid !== source.anchorMessageUuid
            || generationPreparationMetadata.get(source) !== JSON.stringify([chat_metadata, chat.at(-1)])) {
            throw new Error(t`The chat changed before generation could start. Please try again.`);
        }
        return admit(current);
    });
}

function getSyncCurrentChatCooldownSeconds() {
    return Math.max(0, Math.ceil((syncCurrentChatCooldownUntil - Date.now()) / 1000));
}

function updateSyncCurrentChatCooldownState() {
    const button = document.getElementById('option_sync_current_chat');
    if (!button) {
        return;
    }

    const cooldownSeconds = getSyncCurrentChatCooldownSeconds();
    if (cooldownSeconds > 0) {
        button.setAttribute('title', t`save cooldown, ${cooldownSeconds} seconds remaining`);
        button.setAttribute('aria-disabled', 'true');
        button.classList.add('disabled');
        return;
    }

    button.setAttribute('title', SYNC_CURRENT_CHAT_TITLE);
    button.setAttribute('aria-disabled', 'false');
    button.classList.remove('disabled');

    if (syncCurrentChatCooldownInterval !== null) {
        clearInterval(syncCurrentChatCooldownInterval);
        syncCurrentChatCooldownInterval = null;
    }
}

function startSyncCurrentChatCooldown() {
    syncCurrentChatCooldownUntil = Date.now() + SYNC_CURRENT_CHAT_COOLDOWN_MS;
    updateSyncCurrentChatCooldownState();

    if (syncCurrentChatCooldownInterval !== null) {
        clearInterval(syncCurrentChatCooldownInterval);
    }

    syncCurrentChatCooldownInterval = setInterval(updateSyncCurrentChatCooldownState, 1000);
}

// The cooldown is intentionally per-click and not per-successful-save.
// This prevents users from hammering the server with save requests by repeatedly clicking the button when they have a large chat that takes a while to save.

function updateForcePushStatusToast(toast, message) {
    toast?.find?.('.toast-message')?.text(message);
}

function formatForcePushRangeLabel(range) {
    const start = Number(range?.start);
    const end = Number(range?.end);
    const count = end - start + 1;
    return `Messages ${start + 1}-${end + 1} (${count} loaded)`;
}

function getAvailableLoadedChatRangesForSave({ includeHydrated = false } = {}) {
    if (isChatFullyHydrated()) {
        if (!includeHydrated) {
            return [];
        }

        const totalMessages = getTotalChatMessages();
        if (totalMessages <= 0) {
            return [];
        }

        const messages = getContiguousChatMessagesForSave(0, totalMessages - 1);
        return messages ? [{ start: 0, end: totalMessages - 1, messages }] : [];
    }

    return chatLoadState.loadedRanges
        .map(range => ({
            start: Number(range?.start),
            end: Number(range?.end),
        }))
        .filter(range => Number.isInteger(range.start) && Number.isInteger(range.end) && range.start >= 0 && range.end >= range.start)
        .map(range => {
            const messages = getContiguousChatMessagesForSave(range.start, range.end);
            return messages ? { ...range, messages } : null;
        })
        .filter(Boolean);
}

async function chooseForcePushLoadedRange() {
    const ranges = getAvailableLoadedChatRangesForSave({ includeHydrated: true });
    if (ranges.length === 0) {
        toastr.warning(t`No contiguous loaded message range is available to force push.`, t`Chat push blocked`);
        return null;
    }

    if (ranges.length === 1) {
        const { start, end } = ranges[0];
        return { start, end };
    }

    const rangeListHtml = ranges
        .map((range, index) => `<li><code>${index + 1}</code> - ${formatForcePushRangeLabel(range)}</li>`)
        .join('');
    const selectedRange = await Popup.show.input(
        t`Choose message range to force push`,
        `<p>${t`Only the selected loaded range will be written to the server. Messages outside that range will be left unchanged.`}</p><ol>${rangeListHtml}</ol><p>${t`Enter the range number to force push.`}</p>`,
        '1',
        {
            okButton: t`Force Push`,
            cancelButton: t`Cancel`,
            wide: true,
        },
    );

    if (selectedRange === null) {
        return null;
    }

    const selectedIndex = Number(selectedRange) - 1;
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= ranges.length) {
        toastr.warning(t`Invalid range selected.`, t`Chat push blocked`);
        return null;
    }

    const { start, end } = ranges[selectedIndex];
    return { start, end };
}

async function syncCurrentChatToServer() {
    if (getSyncCurrentChatCooldownSeconds() > 0) {
        updateSyncCurrentChatCooldownState();
        return;
    }

    if (!hasActiveChatContext()) {
        return;
    }

    if (!isChatSynchronized()) {
        toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
        return;
    }
    const chatKey = getActiveChatRevisionKey();
    const forceLoadedRange = await chooseForcePushLoadedRange();
    if (!forceLoadedRange) {
        return;
    }

    if (chatKey !== getActiveChatRevisionKey()) return;
    if (!isChatSynchronized()) {
        toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
        return;
    }

    startSyncCurrentChatCooldown();
    const statusToast = toastr.info(
        t`Taking over active session...`,
        t`Force Push Chat to Server`,
        {
            timeOut: 0,
            extendedTimeOut: 0,
            closeButton: true,
            tapToDismiss: false,
            progressBar: true,
            preventDuplicates: true,
        },
    );

    try {
        const didTakeOver = await forceTakeOverActiveSessionForWrite();
        if (!didTakeOver) {
            toastr.error(t`Could not take over the active session.`, t`Chat push blocked`);
            return;
        }

        if (chatKey !== getActiveChatRevisionKey()) return;
        if (!isChatSynchronized()) {
            toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
            return;
        }

        updateForcePushStatusToast(statusToast, `${t`Force push queued for`} ${formatForcePushRangeLabel(forceLoadedRange)}; ${t`waiting for save debounce...`}`);
        const syncResult = await saveChatConditional({
            force: true,
            forcePush: true,
            forceLoadedRange,
            requireLoadedRange: true,
        });

        if (syncResult === CHAT_SAVE_RESULT.SAVED) {
            toastr.success(t`Force push chat successful`);
        }
    } finally {
        toastr.clear(statusToast);
    }
}

function hasActiveChatContext() {
    return Boolean(selected_group || this_chid !== undefined || chat.length || name2 === neutralCharacterName);
}

function isTopChatInteractionBusy() {
    return Boolean(is_send_press || (selected_group && is_group_generating));
}

function normalizeTopChatFileName(name) {
    return String(name ?? '').replace(/\.(jsonl|sqlite)$/i, '');
}

async function getSimplePastCharacterChatNames(characterId = null) {
    characterId = characterId ?? parseInt(this_chid);
    if (!characters[characterId]) return [];

    const response = await fetch('/api/characters/chats', {
        method: 'POST',
        body: JSON.stringify({ avatar_url: characters[characterId].avatar, simple: true }),
        headers: getRequestHeaders(),
    });

    if (!response.ok) {
        return [];
    }

    const data = await response.json();
    if (typeof data === 'object' && data.error === true) {
        return [];
    }

    return Object.values(data)
        .map(chat => normalizeTopChatFileName(chat?.file_name ?? chat?.file_id))
        .filter(Boolean)
        .filter(onlyUnique)
        .sort((a, b) => a.localeCompare(b));
}

function setTopChatActionDisabled(element, disabled) {
    if (!element) {
        return;
    }

    element.classList.toggle('not-in-chat', disabled);
    if (element instanceof HTMLButtonElement) {
        element.disabled = disabled;
    }
    element.setAttribute('aria-disabled', String(disabled));
}

function saveTopChatPanelsState() {
    localStorage.setItem(TOP_CHAT_PANELS_STATE_KEY, JSON.stringify({
        sidebarVisible: document.getElementById(TOP_CHAT_SIDEBAR_ID)?.classList.contains('visible') ?? false,
        connectionProfilesVisible: topChatConnectionProfiles?.classList.contains('visible') ?? false,
    }));
}

function isTopChatSidebarVisible() {
    const sidebar = getTopChatSidebarElement();
    return Boolean(sidebar?.classList.contains('visible') && (!sidebar.dataset.sidebarMode || sidebar.dataset.sidebarMode === 'chat'));
}

function getTopChatOwnerKey() {
    if (selected_group) {
        return `group:${selected_group}`;
    }

    if (this_chid !== undefined) {
        return `character:${characters[this_chid]?.avatar ?? this_chid}`;
    }

    return '';
}

function syncTopChatSidebarSelection() {
    const sidebar = getTopChatSidebarElement();
    const currentChatId = normalizeTopChatFileName(getCurrentChatId());
    sidebar?.querySelectorAll('.top_chat_sidebar_item').forEach(item => {
        const isSelected = item.dataset.chatId === currentChatId;
        item.classList.toggle('selected', isSelected);
        item.setAttribute('aria-current', isSelected ? 'true' : 'false');
    });
}

function setTopChatAvailabilityState(hasChat) {
    const isChatBusy = isTopChatInteractionBusy();
    const canOpenManageChats = (selected_group && !is_group_generating) || (!selected_group && !is_send_press);
    setTopChatActionDisabled(topChatButtons.chatManager, !canOpenManageChats || isManageChatsActionPending);
    setTopChatActionDisabled(topChatButtons.newChat, isChatBusy);
    setTopChatActionDisabled(topChatButtons.closeChat, !hasActiveChatContext() || isChatBusy);
    setTopChatActionDisabled(topChatButtons.renameChat, !hasChat || isChatBusy);
    setTopChatActionDisabled(topChatButtons.search, !hasChat);
    setTopChatActionDisabled(topChatButtons.deleteChat, !hasChat || isChatBusy);
}

async function getTopChatChatFiles() {
    if (!getCurrentChatId()) {
        return [];
    }

    if (selected_group) {
        return await getGroupPastChats(selected_group);
    }

    if (this_chid !== undefined) {
        const avatarUrl = characters[this_chid]?.avatar;
        if (!avatarUrl) {
            return [];
        }

        const chats = await fetchChatSearchResults({
            avatarUrl,
            requestHeaders: getRequestHeaders(),
        });
        return chats.map(chat => ({
            file_name: chat.file_name,
            mes: chat.preview_message ?? '',
            last_mes: chat.last_mes ?? Date.now(),
            file_size: chat.file_size ?? '0kb',
            chat_items: chat.message_count ?? 0,
        }));
    }

    return [];
}

async function getTopChatSelectorEntries() {
    if (selected_group) {
        const group = groups.find(x => x.id == selected_group);
        return (group?.chats ?? []).map(normalizeTopChatFileName).sort((a, b) => a.localeCompare(b));
    }

    if (this_chid === undefined) {
        return [];
    }

    return await getSimplePastCharacterChatNames();
}

async function openTopChatById(chatId) {
    if (isTopChatInteractionBusy()) {
        return;
    }

    const normalizedChatId = normalizeTopChatFileName(chatId);
    if (!normalizedChatId) {
        return;
    }

    if (selected_group) {
        await openGroupChat(selected_group, normalizedChatId);
        return;
    }

    if (this_chid !== undefined) {
        await openCharacterChat(normalizedChatId);
    }
}

async function handleManageChatsAction({ fromSlashCommand = false } = {}) {
    const canOpenManageChats = fromSlashCommand || (selected_group && !is_group_generating) || (!selected_group && !is_send_press);
    if (!canOpenManageChats || isManageChatsActionPending) {
        return;
    }

    isManageChatsActionPending = true;
    setTopChatActionDisabled(topChatButtons.chatManager, true);

    try {
        // Show the popup before loading chats so the interaction doesn't feel frozen.
        if (!fromSlashCommand) {
            console.log('displaying shadow');
            $('#shadow_select_chat_popup').css('display', 'block');
            $('#shadow_select_chat_popup').css('opacity', 0.0);
            $('#shadow_select_chat_popup').transition({
                opacity: 1.0,
                duration: animation_duration,
                easing: animation_easing,
            });
            $('#select_chat_div').empty().append(`<div class="text_muted padding10px">${t`Loading chats...`}</div>`);
            await delay(1);
        }

        await displayPastChats();
    } finally {
        isManageChatsActionPending = false;
        setTopChatAvailabilityState(Boolean(normalizeTopChatFileName(getCurrentChatId())));
    }
}

async function handleStartNewChatAction() {
    if ((selected_group || this_chid !== undefined) && !is_send_press) {
        let deleteCurrentChat = false;
        const result = await Popup.show.confirm(t`Start new chat?`, await renderTemplateAsync('newChatConfirm'), {
            onClose: () => { deleteCurrentChat = !!$('#del_chat_checkbox').prop('checked'); },
        });
        if (!result) {
            return;
        }

        await doNewChat({ deleteCurrentChat: deleteCurrentChat });
        return;
    }

    if (!selected_group && this_chid === undefined && !is_send_press) {
        const alreadyInTempChat = this_chid === undefined && name2 === neutralCharacterName;
        await newAssistantChat({ temporary: alreadyInTempChat });
    }
}

async function handleCloseChatAction() {
    if (!hasActiveChatContext() || isTopChatInteractionBusy()) {
        return;
    }

    await closeCurrentChat();
}

function getTopChatSidebarElement() {
    return /** @type {HTMLDivElement | null} */ (document.getElementById(TOP_CHAT_SIDEBAR_ID));
}

function ensureTopChatSidebar() {
    const existingSidebar = getTopChatSidebarElement();
    if (existingSidebar) {
        return existingSidebar;
    }

    const draggableTemplate = /** @type {HTMLTemplateElement} */ (document.getElementById('generic_draggable_template'));
    const movingDivs = /** @type {HTMLDivElement} */ (document.getElementById('movingDivs'));
    if (!draggableTemplate || !movingDivs) {
        return null;
    }

    const fragment = /** @type {DocumentFragment} */ (draggableTemplate.content.cloneNode(true));
    const draggable = /** @type {HTMLDivElement | null} */ (fragment.querySelector('.draggable'));
    const title = /** @type {HTMLDivElement | null} */ (fragment.querySelector('.dragTitle'));
    const closeButton = /** @type {HTMLDivElement | null} */ (fragment.querySelector('.dragClose'));
    const dragHandle = /** @type {HTMLDivElement | null} */ (fragment.querySelector('.drag-grabber'));
    if (!draggable || !title || !closeButton || !dragHandle) {
        return null;
    }

    draggable.id = TOP_CHAT_SIDEBAR_ID;
    title.textContent = translate('Chats');
    closeButton.id = `${TOP_CHAT_SIDEBAR_ID}_close`;
    dragHandle.id = `${TOP_CHAT_SIDEBAR_ID}header`;
    closeButton.addEventListener('click', () => {
        void toggleTopChatSidebar(false);
    });

    const container = document.createElement('div');
    container.id = TOP_CHAT_SIDEBAR_CONTAINER_ID;
    draggable.append(container);

    const loader = document.createElement('div');
    loader.id = TOP_CHAT_SIDEBAR_LOADER_ID;
    loader.classList.add('displayNone');
    loader.innerHTML = '<i class="fa-2x fa-solid fa-gear fa-spin"></i>';
    draggable.append(loader);

    movingDivs.append(fragment);
    loadMovingUIState();
    dragElement($(draggable));
    return draggable;
}

async function populateTopChatSidebar() {
    const sidebar = ensureTopChatSidebar();
    const container = /** @type {HTMLDivElement | null} */ (document.getElementById(TOP_CHAT_SIDEBAR_CONTAINER_ID));
    const loader = /** @type {HTMLDivElement | null} */ (document.getElementById(TOP_CHAT_SIDEBAR_LOADER_ID));
    if (!sidebar || !container || !loader) {
        return;
    }

    if (sidebar.dataset.sidebarMode && sidebar.dataset.sidebarMode !== 'chat') {
        loader.classList.add('displayNone');
        return;
    }

    if (!sidebar.classList.contains('visible')) {
        container.innerHTML = '';
        loader.classList.add('displayNone');
        return;
    }

    sidebar.dataset.sidebarMode = 'chat';

    const processToken = uuidv4();
    const ownerKey = getTopChatOwnerKey();
    topChatSidebarPopulateToken = processToken;
    const currentChatId = normalizeTopChatFileName(getCurrentChatId());
    const previousScrollTop = container.scrollTop;

    loader.classList.remove('displayNone');
    container.innerHTML = '';

    let chats;
    try {
        chats = (await getTopChatChatFiles()).map(chat => ({
            ...chat,
            file_name: normalizeTopChatFileName(chat.file_name),
            mes: String(chat.mes ?? '').replace(/\s+/g, ' ').trim() || '[The chat is empty]',
            last_mes: timestampToMoment(chat.last_mes || Date.now()),
        })).sort((a, b) => sortMoments(a.last_mes, b.last_mes));
    } catch (error) {
        console.error('Error loading chat sidebar:', error);
        if (topChatSidebarPopulateToken === processToken) {
            loader.classList.add('displayNone');
            if (getTopChatOwnerKey() === ownerKey && isTopChatSidebarVisible()) {
                toastr.error(translate('Could not load chat data. Try reloading the page.'));
            }
        }
        return;
    }

    if (!sidebar.classList.contains('visible') || sidebar.dataset.sidebarMode !== 'chat') {
        loader.classList.add('displayNone');
        return;
    }

    if (topChatSidebarPopulateToken !== processToken) {
        return;
    }

    if (getTopChatOwnerKey() !== ownerKey) {
        loader.classList.add('displayNone');
        return;
    }

    sidebar.dataset.chatOwnerKey = ownerKey;

    if (!chats.length) {
        const emptyState = document.createElement('div');
        emptyState.className = 'top_chat_sidebar_empty';
        emptyState.textContent = translate('No chats available.');
        container.append(emptyState);
        loader.classList.add('displayNone');
        return;
    }

    for (const chat of chats) {
        const item = document.createElement('div');
        item.className = 'top_chat_sidebar_item';
        item.dataset.chatId = chat.file_name;
        item.classList.toggle('selected', chat.file_name === currentChatId);
        item.setAttribute('aria-current', chat.file_name === currentChatId ? 'true' : 'false');
        item.addEventListener('click', async () => {
            if (chat.file_name === normalizeTopChatFileName(getCurrentChatId()) || item.classList.contains('selected')) {
                return;
            }

            await openTopChatById(chat.file_name);
        });

        const nameRow = document.createElement('div');
        nameRow.className = 'top_chat_sidebar_name_row';

        const name = document.createElement('div');
        name.className = 'top_chat_sidebar_name';
        name.textContent = chat.file_name;
        name.title = chat.file_name;

        const date = document.createElement('small');
        date.className = 'top_chat_sidebar_date';
        date.textContent = chat.last_mes.format('l');
        date.title = chat.last_mes.format('LL LT');
        nameRow.append(name, date);

        const messageRow = document.createElement('div');
        messageRow.className = 'top_chat_sidebar_message_row';

        const message = document.createElement('div');
        message.className = 'top_chat_sidebar_message';
        message.textContent = chat.mes;
        message.title = chat.mes;

        const stats = document.createElement('div');
        stats.className = 'top_chat_sidebar_stats';

        const counter = document.createElement('div');
        counter.className = 'top_chat_sidebar_counter';

        const counterIcon = document.createElement('i');
        counterIcon.className = 'fa-solid fa-comment fa-xs';

        const counterText = document.createElement('small');
        counterText.textContent = String(chat.chat_items ?? 0);
        counter.append(counterIcon, counterText);

        const fileSize = document.createElement('small');
        fileSize.className = 'top_chat_sidebar_file_size';
        fileSize.textContent = String(chat.file_size ?? '');

        stats.append(counter, fileSize);
        messageRow.append(message, stats);

        item.append(nameRow, messageRow);
        container.append(item);
    }

    container.scrollTop = previousScrollTop;
    const selectedItem = /** @type {HTMLElement | null} */ (container.querySelector('.selected'));
    if (selectedItem && (selectedItem.offsetTop < container.scrollTop || selectedItem.offsetTop > container.scrollTop + container.clientHeight)) {
        container.scrollTop = Math.max(0, selectedItem.offsetTop - container.clientHeight / 2);
    }

    loader.classList.add('displayNone');
}

async function refreshTopChatSidebarState({ force = false } = {}) {
    const sidebar = getTopChatSidebarElement();
    if (!isTopChatSidebarVisible()) {
        return;
    }

    if (force || sidebar?.dataset.chatOwnerKey !== getTopChatOwnerKey()) {
        await populateTopChatSidebar();
        return;
    }

    syncTopChatSidebarSelection();
}

export async function toggleTopChatSidebar(forceVisible = undefined, { animate = true, save = true } = {}) {
    const sidebar = ensureTopChatSidebar();
    if (!sidebar) {
        return;
    }

    const shouldSwitchFromAlternateMode = typeof forceVisible !== 'boolean'
        && sidebar.classList.contains('visible')
        && sidebar.dataset.sidebarMode
        && sidebar.dataset.sidebarMode !== 'chat';
    const shouldShow = typeof forceVisible === 'boolean'
        ? forceVisible
        : (shouldSwitchFromAlternateMode ? true : !sidebar.classList.contains('visible'));
    topChatButtons.toggleSidebar?.classList.toggle('active', shouldShow);
    topChatButtons.toggleSidebar?.setAttribute('aria-pressed', String(shouldShow));

    if (shouldShow) {
        sidebar.dataset.sidebarMode = 'chat';
        sidebar.classList.add('visible');
        if (animate) {
            $(sidebar).stop(true, true).fadeIn(animation_duration);
        } else {
            $(sidebar).show();
        }
        await populateTopChatSidebar();
    } else {
        sidebar.classList.remove('visible');
        delete sidebar.dataset.sidebarMode;
        if (animate) {
            $(sidebar).stop(true, true).fadeOut(animation_duration);
        } else {
            $(sidebar).hide();
        }
        const container = document.getElementById(TOP_CHAT_SIDEBAR_CONTAINER_ID);
        if (container) {
            container.innerHTML = '';
        }
    }

    if (save) {
        saveTopChatPanelsState();
    }
}

function syncTopChatConnectionProfilesSelect() {
    if (!topChatConnectionProfilesSelect) {
        return;
    }

    const mainSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('connection_profiles'));
    if (mainSelect) {
        topChatConnectionProfilesSelect.innerHTML = mainSelect.innerHTML;
        topChatConnectionProfilesSelect.value = mainSelect.value;
        topChatConnectionProfilesSelect.disabled = mainSelect.disabled;
        return;
    }

    topChatConnectionProfilesSelect.innerHTML = '<option selected data-i18n="No connection profiles">No connection profiles</option>';
    topChatConnectionProfilesSelect.disabled = true;
}

function getSelectOptionLabel(select, value) {
    if (!(select instanceof HTMLSelectElement)) {
        return '';
    }

    return Array.from(select.options).find(option => option.value === String(value))?.textContent?.trim() ?? '';
}

function getTopChatCurrentApiLabel() {
    const source = getGeneratingApi();
    const sourceSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('chat_completion_source'));
    return getSelectOptionLabel(sourceSelect, source) || source;
}

function getTopChatCurrentModelLabel() {
    const model = getChatCompletionModel();
    if (!model) {
        return String(online_status);
    }

    const apiBlock = document.getElementById('rm_api_block');
    if (apiBlock) {
        for (const select of apiBlock.querySelectorAll('select')) {
            const label = getSelectOptionLabel(/** @type {HTMLSelectElement} */ (select), model);
            if (label) {
                return label;
            }
        }
    }

    return model;
}

async function updateTopChatConnectionProfileIcon() {
    if (!topChatConnectionProfilesModelIcon) {
        return;
    }

    topChatConnectionProfilesModelIcon.replaceChildren();
    if (online_status === 'no_connection') {
        return;
    }

    const modelName = getGeneratingApi();
    if (!modelName) {
        return;
    }

    await new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (!settled) {
                settled = true;
                resolve();
            }
        };

        const image = new Image();
        image.classList.add('icon-svg');
        image.src = `/img/${modelName}.svg`;
        image.onload = async () => {
            topChatConnectionProfilesModelIcon.replaceChildren(image);
            try {
                await SVGInject(image);
            } catch {
                // Ignore broken SVG injections and keep the fallback image.
            }
            finish();
        };
        image.onerror = finish;
        setTimeout(finish, 500);
    });
}

async function refreshTopChatConnectionProfiles() {
    syncTopChatConnectionProfilesSelect();

    if (!topChatConnectionProfiles || !topChatConnectionProfilesStatus) {
        return;
    }

    if (!topChatConnectionProfiles.classList.contains('visible')) {
        return;
    }

    if (online_status === 'no_connection') {
        topChatConnectionProfilesStatus.classList.add('offline');
        topChatConnectionProfilesStatus.textContent = translate('No connection...');
        topChatConnectionProfilesModelIcon?.replaceChildren();
        return;
    }

    topChatConnectionProfilesStatus.classList.remove('offline');
    topChatConnectionProfilesStatus.textContent = `${getTopChatCurrentApiLabel()} - ${getTopChatCurrentModelLabel()}`;
    await updateTopChatConnectionProfileIcon();
}

function bindTopChatConnectionProfilesSelect() {
    if (isTopChatConnectionProfilesBound) {
        syncTopChatConnectionProfilesSelect();
        return;
    }

    waitUntilCondition(() => document.getElementById('connection_profiles') !== null, debounce_timeout.extended, 10).then(() => {
        const mainSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('connection_profiles'));
        if (!mainSelect || isTopChatConnectionProfilesBound) {
            return;
        }

        isTopChatConnectionProfilesBound = true;
        syncTopChatConnectionProfilesSelect();

        topChatConnectionProfilesSelect?.addEventListener('change', () => {
            mainSelect.value = topChatConnectionProfilesSelect.value;
            mainSelect.dispatchEvent(new Event('change'));
        });

        mainSelect.addEventListener('change', () => {
            syncTopChatConnectionProfilesSelect();
            void refreshTopChatConnectionProfiles();
        });

        const observer = new MutationObserver(() => {
            syncTopChatConnectionProfilesSelect();
            void refreshTopChatConnectionProfiles();
        });
        observer.observe(mainSelect, { childList: true, subtree: true });
    }).catch(() => {
        syncTopChatConnectionProfilesSelect();
    });
}

async function toggleTopChatConnectionProfiles(forceVisible = undefined, { save = true } = {}) {
    if (!topChatConnectionProfiles) {
        return;
    }

    const shouldShow = typeof forceVisible === 'boolean' ? forceVisible : !topChatConnectionProfiles.classList.contains('visible');
    topChatConnectionProfiles.classList.toggle('visible', shouldShow);
    topChatButtons.toggleConnectionProfiles?.classList.toggle('active', shouldShow);
    topChatButtons.toggleConnectionProfiles?.setAttribute('aria-pressed', String(shouldShow));

    if (shouldShow) {
        await refreshTopChatConnectionProfiles();
    }

    if (save) {
        saveTopChatPanelsState();
    }
}

let lastTopChatSelectorEntries = null;
async function refreshTopChatBarState({ refreshSidebar = true } = {}) {
    const currentChatId = normalizeTopChatFileName(getCurrentChatId());
    const hasChat = Boolean(currentChatId);
    const isChatBusy = isTopChatInteractionBusy();
    const isTemporaryChat = isCurrentChatTemporaryForDisplay();
    const currentChatDisplayName = isTemporaryChat ? getTemporaryChatDisplayName() : currentChatId;
    setTopChatAvailabilityState(hasChat);

    if (!topChatBarChatNameSelect) {
        return;
    }

    if (!hasChat) {
        topChatBarChatNameSelect.innerHTML = '<option selected data-i18n="No chat selected">No chat selected</option>';
        topChatBarChatNameSelect.disabled = true;
        lastTopChatSelectorEntries = null;
        await refreshTopChatSidebarState({ force: refreshSidebar });
        return;
    }

    const entries = await getTopChatSelectorEntries();
    const selectorEntries = entries.length === 0
        ? [currentChatId]
        : (entries.includes(currentChatId) ? entries : [...entries, currentChatId].sort((a, b) => a.localeCompare(b)));
    const entriesState = JSON.stringify({
        entries: selectorEntries,
        currentChatId,
        currentChatDisplayName,
    });
    const hasChanged = entriesState !== lastTopChatSelectorEntries;
    if (hasChanged) {
        topChatBarChatNameSelect.innerHTML = '';
        for (const entry of selectorEntries) {
            const option = document.createElement('option');
            option.value = entry;
            option.textContent = entry === currentChatId ? currentChatDisplayName : entry;
            option.selected = entry === currentChatId;
            topChatBarChatNameSelect.append(option);
        }
        lastTopChatSelectorEntries = entriesState;
    }

    // Always update disabled state and selection
    topChatBarChatNameSelect.value = currentChatId || '';
    topChatBarChatNameSelect.disabled = isChatBusy || (!entries.length && hasChat);

    await refreshTopChatSidebarState({ force: refreshSidebar });
}

function bindTopChatButton(element, handler) {
    if (!element) {
        return;
    }

    element.addEventListener('click', () => {
        if (element.classList.contains('not-in-chat')) {
            return;
        }

        void handler();
    });
}

async function renameCurrentTopChat() {
    if (isTopChatInteractionBusy()) {
        return;
    }

    const currentChatId = normalizeTopChatFileName(getCurrentChatId());
    if (!currentChatId) {
        return;
    }

    const popupText = await renderTemplateAsync('chatRename');
    const isTemporaryChat = isCurrentChatTemporaryForDisplay();
    const currentDisplayName = isTemporaryChat ? getTemporaryChatDisplayName() : currentChatId;
    const newChatName = await callGenericPopup(popupText, POPUP_TYPE.INPUT, currentDisplayName);
    if (!newChatName || typeof newChatName !== 'string') {
        return;
    }

    if (isTemporaryChat) {
        const normalizedNewChatName = normalizeTemporaryChatFileName(newChatName);
        if (
            !normalizedNewChatName
            || equalsIgnoreCaseAndAccents(normalizedNewChatName, currentDisplayName)
            || equalsIgnoreCaseAndAccents(normalizedNewChatName, currentChatId)
        ) {
            return;
        }

        if (isUnsafeTemporaryChatFileName(normalizedNewChatName)) {
            toastr.warning(t`Invalid chat name.`, t`Rename Chat`);
            return;
        }

        if (isCurrentGroupChatTemporary()) {
            const nameAlreadyExists = await isGroupChatNameTaken(selected_group, normalizedNewChatName, currentChatId);
            if (nameAlreadyExists) {
                toastr.warning(t`A chat with that name already exists.`, t`Rename Chat`);
                return;
            }

            await renameChat(currentChatId, normalizedNewChatName);
            if (!equalsIgnoreCaseAndAccents(normalizeTopChatFileName(getCurrentChatId()), currentChatId)) {
                clearTemporaryGroupChat();
            }
            await refreshTopChatBarState();
            return;
        }

        const existingChats = await getPastCharacterChats();
        const nameAlreadyExists = existingChats
            .map(chat => normalizeTopChatFileName(chat.file_name))
            .some(chatName => equalsIgnoreCaseAndAccents(chatName, normalizedNewChatName));

        if (nameAlreadyExists) {
            toastr.warning(t`A chat with that name already exists.`, t`Rename Chat`);
            return;
        }

        if (!setTemporaryCharacterChatPendingFileName(normalizedNewChatName)) {
            toastr.warning(t`Invalid chat name.`, t`Rename Chat`);
            return;
        }

        await refreshTopChatBarState();
        return;
    }

    if (newChatName === currentChatId) {
        return;
    }

    if (selected_group) {
        const normalizedNewChatName = normalizeTopChatFileName(newChatName);
        const nameAlreadyExists = await isGroupChatNameTaken(selected_group, normalizedNewChatName, currentChatId);
        if (nameAlreadyExists) {
            toastr.warning(t`A chat with that name already exists.`, t`Rename Chat`);
            return;
        }
    }

    await renameChat(currentChatId, String(newChatName));
}

async function deleteCurrentTopChat() {
    if (isTopChatInteractionBusy()) {
        return;
    }

    const currentChatId = normalizeTopChatFileName(getCurrentChatId());
    if (!currentChatId) {
        return;
    }

    const confirm = await callGenericPopup(t`Delete the Chat File?`, POPUP_TYPE.CONFIRM);
    if (!confirm) {
        return;
    }

    if (selected_group) {
        await deleteGroupChat(selected_group, currentChatId);
        return;
    }

    if (this_chid !== undefined) {
        await delChat(currentChatId);
    }
}

function restoreTopChatPanelsState() {
    const rawState = localStorage.getItem(TOP_CHAT_PANELS_STATE_KEY);
    if (!rawState) {
        return;
    }

    try {
        const state = JSON.parse(rawState);
        // The archive sidebar should always start closed on load.
        if (state?.sidebarVisible) {
            state.sidebarVisible = false;
            localStorage.setItem(TOP_CHAT_PANELS_STATE_KEY, JSON.stringify(state));
        }
        if (state?.connectionProfilesVisible) {
            void toggleTopChatConnectionProfiles(true, { save: false });
        }
    } catch {
        // Ignore malformed persisted state.
    }
}

function getCurrentChatWorkspaceTab() {
    const chatId = normalizeTopChatFileName(getCurrentChatId());
    if (!chatId) {
        return null;
    }
    if (selected_group) {
        const group = groups.find(item => String(item.id) === String(selected_group));
        return {
            ownerType: 'group',
            ownerId: String(selected_group),
            chatId,
            label: `${group?.name || translate('Group')}: ${chatId}`,
        };
    }
    const character = characters[this_chid];
    if (!character?.avatar) {
        return null;
    }
    return {
        ownerType: 'character',
        ownerId: String(character.avatar),
        chatId,
        label: `${character.name || name2}: ${chatId}`,
    };
}

function recoveryMatchesWorkspaceTab(recovery, tab) {
    if (!recovery?.chatIdentity || !tab || recovery.chatIdentity.chatId !== tab.chatId) {
        return false;
    }
    if (tab.ownerType === 'group') {
        return recovery.chatIdentity.groupId === tab.ownerId;
    }
    const characterId = characters.findIndex(character => String(character?.avatar || '') === tab.ownerId);
    return isSameGenerationRecoveryChatIdentity(recovery.chatIdentity, {
        groupId: '',
        characterId: String(characterId),
        characterAvatar: tab.ownerId,
        chatId: tab.chatId,
    });
}

function getWorkspaceTabRecovery(tab) {
    return getLatestChatWorkspaceRecovery([
        ...latestGenerationRecoveries,
        ...listPendingGenerations(),
    ].filter(recovery => recoveryMatchesWorkspaceTab(recovery, tab)));
}

function isCurrentWorkspaceTab(tab) {
    const current = getCurrentChatWorkspaceTab();
    return Boolean(current
        && current.ownerType === tab.ownerType
        && current.ownerId === tab.ownerId
        && current.chatId === tab.chatId);
}

/** Stop local delivery without sending a cancellation or clearing the recovery route. */
function parkGenerationDelivery({ discardEphemeralMessage }) {
    const controller = streamingProcessor?.abortController ?? abortController;
    if (!controller || controller.signal.aborted) return false;
    const parkedError = new Error('Generation delivery parked.');
    parkedError.generationParked = true;
    parkedError.discardEphemeralMessage = discardEphemeralMessage;
    controller.abort(parkedError);
    return true;
}

/** Restore the source only if navigation left its unsaved stream in place. */
function recoverParkedStream() {
    if (chatLoadState.parkedStreamKey && chatLoadState.parkedStreamKey === getActiveChatRevisionKey()) {
        requireChatRecovery('changed');
    }
}

const independentWrites = new Set();
let independentWriteFailures = 0;
let finalEditSave = null;

/** Observe every result independently of the queues that continue after failure. */
function observeIndependentWrite(write, success = CHAT_SAVE_RESULT.SAVED) {
    independentWrites.add(write);
    const finish = result => {
        if (result !== success) independentWriteFailures++;
        independentWrites.delete(write);
    };
    void write.then(finish, () => finish(false));
    return write;
}

/** Parking skips the normal save flush, so unrelated writes must finish first. */
function blockParkingForPendingWrites() {
    if (isChatSaving || chatSaveDirty || hasPendingDebouncedChatSave() || hasPendingMetadataSave()
        || pendingSqliteAutoEditMessage || messageEditSaveInFlight || pendingMessageUpdates || independentWrites.size) {
        toastr.warning(t`Please wait for chat recovery or the current save to finish before leaving.`);
        return true;
    }
    return false;
}

/** Drain only targeted saves, rechecking ownership before each new dispatch. */
async function settleParkingWrites(current, deadline) {
    while (current() && Date.now() < deadline) {
        if (isChatSaving || chatSaveDirty || hasPendingDebouncedChatSave()) return false;
        if (finalEditSave) {
            await finalEditSave;
        } else if (blockMessageEditNavigation()) {
            return false;
        } else if (pendingSqliteAutoEditMessage) {
            const edit = pendingSqliteAutoEditMessage;
            if (!canUpdateStoredMessage(chat.indexOf(edit.message), edit.message)) return false;
            cancelPendingSqliteAutoEditSave();
            if (await savePendingSqliteEdit(edit) !== CHAT_SAVE_RESULT.SAVED) return false;
        } else if (hasPendingMetadataSave()) {
            if (await flushDebouncedMetadataSave(current) !== CHAT_SAVE_RESULT.SAVED) return false;
        } else if (independentWrites.size) {
            await Promise.allSettled(independentWrites);
        } else {
            return true;
        }
    }
    return false;
}

/** Disconnects foreground delivery while leaving the detached provider job running. */
async function parkForegroundGeneration({ discardEphemeralMessage = false } = {}) {
    const deadline = Date.now() + 10_000;
    if (!is_send_press && !is_group_generating && !hasActiveSwipeOperation()) {
        return { ok: true, parked: false };
    }

    let parked = false;
    let expired = false;
    const key = getActiveChatRevisionKey();
    const failures = independentWriteFailures;
    const foregroundPromise = foregroundGenerationPromise;
    const owner = abortController;
    const current = () => !expired && Date.now() < deadline && !isActiveSessionLocked
        && key === getActiveChatRevisionKey() && isChatSynchronized() && failures === independentWriteFailures
        && (!is_send_press || abortController === owner)
        && (!foregroundGenerationPromise || foregroundGenerationPromise === foregroundPromise);
    if (is_send_press) {
        const getGenerationId = () => streamingProcessor?.type === 'impersonate' ? '' : foregroundGenerationId || streamingProcessor?.generator?.generationId || '';
        const generationId = await waitForGenerationReadiness({
            isActive: () => is_send_press,
            // Impersonation streams into the composer and has no chat recovery route.
            getGenerationId,
            signal: foregroundGenerationReadiness,
            timeout: deadline - Date.now(),
        });
        if (!generationId && is_send_press) {
            console.warn('Foreground generation did not become ready while parking delivery.');
            toastr.warning(t`Please wait for the current generation to complete.`);
            return { ok: false, parked: false };
        }

        if (generationId) {
            const controller = streamingProcessor?.abortController ?? abortController;
            const ownsDelivery = () => current() && (!is_send_press || (getGenerationId() === generationId
                && controller === (streamingProcessor?.abortController ?? abortController)));
            let saved = true;
            if (currentChatFileNameLooksSqlite()) {
                const writes = settleParkingWrites(ownsDelivery, deadline).catch(() => false);
                expired = !await settlePromiseBefore(writes, deadline - Date.now());
                saved = !expired && await writes;
            }
            const finalizing = streamingProcessor?.isFinished || controller === finalizingGenerationController;
            if (!saved || !ownsDelivery()) {
                if (!blockParkingForPendingWrites()) {
                    toastr.warning(t`Please wait for chat recovery or the current save to finish before leaving.`);
                }
                return { ok: false, parked: false };
            }
            if (blockMessageEditNavigation() || (!finalizing && blockParkingForPendingWrites())) {
                return { ok: false, parked: false };
            }
            if (is_send_press && !finalizing && !controller?.signal.aborted) {
                parked = parkGenerationDelivery({ discardEphemeralMessage });
                if (!parked) return { ok: false, parked: false };
            }
        }
    }

    const settled = await waitForGenerationSettlement({
        foregroundPromise,
        isCleanupActive: () => is_group_generating || hasActiveSwipeOperation(),
        timeout: deadline - Date.now(),
    });
    if (!settled) {
        // The stream can observe the abort after the navigation deadline.
        if (parked) void foregroundPromise?.then(recoverParkedStream, recoverParkedStream);
        console.warn('Generation did not settle while parking foreground delivery.');
        toastr.warning(t`Please wait for the current generation to complete.`);
        return { ok: false, parked };
    }
    const ok = current() && !isGenerating() && !hasActiveSwipeOperation();
    if (!ok && parked) recoverParkedStream();
    return { ok, parked: parked || Boolean(chatLoadState.parkedStreamKey) };
}

async function openChatWorkspaceTab(tab, { discardCurrentChat = false } = {}) {
    if (!tab || isCurrentWorkspaceTab(tab)) {
        return;
    }
    try {
        const parkResult = await parkForegroundGeneration({ discardEphemeralMessage: true });
        discardCurrentChat ||= parkResult.parked;
        if (!parkResult.ok || isGenerating() || hasActiveSwipeOperation()) return;
        if (discardCurrentChat && (blockMessageEditNavigation() || blockParkingForPendingWrites())) return;

        if (!discardCurrentChat && isChatSynchronized()) {
            const pendingSaveResult = await flushDebouncedChatSave();
            if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) return;
        }

        workspaceTabNavigationInProgress = true;
        const chatId = normalizeTopChatFileName(tab.chatId);
        if (!chatId) {
            return;
        }
        if (tab.ownerType === 'group') {
            await openManageChatsOwnerChat({ type: 'group', id: tab.ownerId }, chatId, { discardCurrentChat });
            return;
        }

        const characterId = characters.findIndex(character => String(character?.avatar || '') === tab.ownerId);
        if (characterId < 0) {
            toastr.error(t`This chat's character is no longer available.`);
            return;
        }
        await openManageChatsOwnerChat({ type: 'character', id: characterId }, chatId, { discardCurrentChat });
    } finally {
        workspaceTabNavigationInProgress = false;
        recoverParkedStream();
        rememberCurrentChatWorkspaceTab();
    }
}

async function confirmGeneratingTabClose() {
    const preference = ['keep', 'cancel'].includes(power_user.patron_tab_close_behavior)
        ? power_user.patron_tab_close_behavior
        : 'ask';
    const customButtons = preference === 'ask'
        ? [
            { text: translate('Close and keep generating'), result: POPUP_RESULT.CUSTOM1 },
            { text: translate('Close and cancel generation'), result: POPUP_RESULT.CUSTOM2 },
        ]
        : [{
            text: preference === 'keep' ? translate('Close and keep generating') : translate('Close and cancel generation'),
            result: POPUP_RESULT.CUSTOM1,
        }];
    const result = await callGenericPopup(
        translate('This chat is still generating. Keep the tab open, continue in the background, or cancel the generation.'),
        POPUP_TYPE.TEXT,
        '',
        {
            okButton: false,
            cancelButton: translate('Keep tab open'),
            defaultResult: POPUP_RESULT.NEGATIVE,
            customButtons,
        },
    );
    if (preference === 'ask') {
        return result === POPUP_RESULT.CUSTOM1 ? 'keep' : result === POPUP_RESULT.CUSTOM2 ? 'cancel' : null;
    }
    return result === POPUP_RESULT.CUSTOM1 ? preference : null;
}

async function cancelWorkspaceRecovery(recovery) {
    if (!recovery?.generationId) {
        return;
    }
    void cancelGenerationWithConfirmation(recovery.generationId, { getHeaders: getRequestHeaders, t, intent: 'user_stop' });
    if (streamingProcessor?.generator?.generationId === recovery.generationId) {
        streamingProcessor.onStopStreaming('USER_STOP');
        await foregroundGenerationPromise?.catch(() => null);
    }
}

async function closeChatWorkspaceTab(tab) {
    let discardCurrentChat = false;
    const wasSynchronized = isChatSynchronized();
    let recovery = getWorkspaceTabRecovery(tab);
    const isGenerating = ['queued', 'running'].includes(recovery?.state)
        || (isCurrentWorkspaceTab(tab) && is_send_press);
    if (isGenerating) {
        const closeAction = await confirmGeneratingTabClose();
        if (!closeAction) {
            return;
        }
        if (!recovery) {
            await refreshWorkspaceGenerationStates();
            recovery = getWorkspaceTabRecovery(tab);
        }
        if (closeAction === 'cancel') {
            if (isCurrentWorkspaceTab(tab) && is_send_press) {
                stopGeneration('USER_STOP');
                await foregroundGenerationPromise?.catch(() => null);
            } else {
                await cancelWorkspaceRecovery(recovery);
            }
        } else if (isCurrentWorkspaceTab(tab)) {
            const parkResult = await parkForegroundGeneration({ discardEphemeralMessage: true });
            if (!parkResult.ok) {
                return;
            }
            discardCurrentChat = parkResult.parked;
        }
    } else if (recovery?.state === 'failed' && !recovery.hasPartialReply && !isCurrentWorkspaceTab(tab)) {
        await acknowledgeGenerationRecovery(recovery.generationId, { emptyFailureOnly: true });
    }

    if (isCurrentWorkspaceTab(tab)) {
        const nextTab = listChatWorkspaceTabs().find(candidate => candidate.key !== tab.key);
        if (nextTab) {
            await openChatWorkspaceTab(nextTab, { discardCurrentChat });
        } else {
            await closeCurrentChat({ discardPending: discardCurrentChat });
        }
        if (isCurrentWorkspaceTab(tab)) {
            if (discardCurrentChat) recoverParkedStream();
            return;
        }
        if (wasSynchronized && recovery?.state === 'failed' && !recovery.hasPartialReply) {
            await acknowledgeGenerationRecovery(recovery.generationId, { emptyFailureOnly: true });
        }
    }
    removeChatWorkspaceTab(tab.key);
    renderChatWorkspaceTabs();
}

function createWorkspaceStatus(recovery) {
    const status = document.createElement('span');
    status.className = 'top_chat_tab_status';
    if (!recovery?.state) {
        return status;
    }
    const icon = document.createElement('i');
    const text = document.createElement('span');
    text.className = 'sr-only';
    if (['queued', 'running'].includes(recovery.state)) {
        status.classList.add('generating');
        icon.className = 'fa-solid fa-spinner fa-spin';
        text.textContent = recovery.state === 'queued' ? translate('Queued') : translate('Generating');
    } else if (recovery.state === 'deferred') {
        status.classList.add('failed');
        icon.className = 'fa-solid fa-clock';
        text.textContent = t`Recovery paused. Google may still be generating and billing.`;
    } else if (recovery.state === 'completed') {
        status.classList.add('completed');
        icon.className = 'icon-supported fa-solid fa-circle-check';
        text.textContent = translate('Done');
    } else if (recovery.state === 'failed') {
        status.classList.add('failed');
        icon.className = 'fa-solid fa-circle-exclamation';
        text.textContent = translate('Failed');
    } else {
        return status;
    }
    icon.setAttribute('aria-hidden', 'true');
    status.append(icon, text);
    return status;
}

function createWorkspaceAvatar(tab) {
    const avatar = document.createElement('span');
    avatar.className = 'top_chat_tab_avatar';
    avatar.setAttribute('aria-hidden', 'true');

    if (tab.ownerType === 'group') {
        const group = groups.find(item => String(item.id) === tab.ownerId);
        const groupAvatar = getGroupAvatar(group).get(0);
        groupAvatar?.removeAttribute('title');
        if (groupAvatar) {
            avatar.append(groupAvatar);
            return avatar;
        }
    }

    const image = document.createElement('img');
    image.alt = '';
    image.src = tab.ownerId === 'none' ? default_avatar : getThumbnailUrl('avatar', tab.ownerId);
    image.addEventListener('error', () => {
        if (image.src !== new URL(default_avatar, document.baseURI).href) {
            image.src = default_avatar;
        }
    });
    avatar.append(image);
    return avatar;
}

function renderChatWorkspaceTabs() {
    if (!topChatButtons.tabsToggle || !topChatTabsList) {
        return;
    }
    const focusedControl = captureChatWorkspaceTabFocus(topChatTabsList);
    const entitled = isPatron();
    document.getElementById('patron-tab-close-behavior-block')?.classList.toggle('displayNone', !entitled);
    topChatButtons.tabsToggle.classList.toggle('locked', !entitled);
    topChatButtons.tabsToggle.title = entitled ? translate('Open chat tabs') : translate('Chat tabs require patron access');
    topChatButtons.tabsToggle.setAttribute('aria-label', topChatButtons.tabsToggle.title);
    topChatButtons.tabsToggle.querySelector('i')?.classList.toggle('fa-lock', !entitled);
    topChatButtons.tabsToggle.querySelector('i')?.classList.toggle('fa-folder-tree', entitled);

    const recoveriesCount = latestGenerationRecoveries.length;
    if (topChatTabsBadge) {
        topChatTabsBadge.hidden = recoveriesCount === 0;
        topChatTabsBadge.textContent = recoveriesCount ? String(recoveriesCount) : '';
    }
    topChatTabsList.replaceChildren();
    if (!entitled) {
        return;
    }

    for (const tab of listChatWorkspaceTabs()) {
        const container = document.createElement('div');
        container.className = 'top_chat_tab';
        container.classList.toggle('selected', isCurrentWorkspaceTab(tab));
        container.title = tab.label;

        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'top_chat_tab_open';
        open.dataset.workspaceTabKey = tab.key;
        open.dataset.workspaceTabAction = 'open';
        open.setAttribute('role', 'tab');
        open.setAttribute('aria-selected', String(isCurrentWorkspaceTab(tab)));
        const label = document.createElement('span');
        label.className = 'sr-only';
        label.textContent = tab.label;
        open.append(createWorkspaceAvatar(tab), createWorkspaceStatus(getWorkspaceTabRecovery(tab)), label);
        open.addEventListener('click', () => { void openChatWorkspaceTab(tab); });

        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'top_chat_tab_close';
        close.dataset.workspaceTabKey = tab.key;
        close.dataset.workspaceTabAction = 'close';
        close.title = translate('Close chat tab');
        close.setAttribute('aria-label', `${translate('Close chat tab')}: ${tab.label}`);
        close.innerHTML = '<i class="fa-solid fa-times" aria-hidden="true"></i>';
        close.addEventListener('click', () => { void closeChatWorkspaceTab(tab); });
        container.append(open, close);
        topChatTabsList.append(container);
    }
    restoreChatWorkspaceTabFocus(topChatTabsList, focusedControl);
}

async function refreshWorkspaceGenerationStatesNow() {
    if (isActiveSessionLocked) return;
    for (const id of listPendingGenerationCancellations()) {
        void cancelGenerationWithConfirmation(id, { getHeaders: getRequestHeaders });
    }
    if (!isPatron()) {
        latestGenerationRecoveries = [];
        renderChatWorkspaceTabs();
        return;
    }
    const discovered = await getServerGenerationRecoveries();
    if (!discovered) return;
    latestGenerationRecoveries = discovered;
    if (retryRecoveryDiscovery) {
        retryRecoveryDiscovery = false;
        void resumePendingGenerationForCurrentChat();
    }
    for (const recovery of latestGenerationRecoveries) {
        savePendingGeneration(recovery);
        if (recovery.chatIdentity.groupId) {
            const group = groups.find(item => String(item.id) === recovery.chatIdentity.groupId);
            upsertChatWorkspaceTab({
                ownerType: 'group',
                ownerId: recovery.chatIdentity.groupId,
                chatId: recovery.chatIdentity.chatId,
                label: `${group?.name || translate('Group')}: ${recovery.chatIdentity.chatId}`,
                createdAt: recovery.createdAt,
            });
        } else {
            const legacyCharacterId = Number(recovery.chatIdentity.characterId);
            const character = recovery.chatIdentity.characterAvatar
                ? characters.find(item => String(item?.avatar || '') === recovery.chatIdentity.characterAvatar)
                : Number.isInteger(legacyCharacterId) && legacyCharacterId >= 0
                    && String(legacyCharacterId) === recovery.chatIdentity.characterId
                    ? characters[legacyCharacterId]
                    : null;
            if (character?.avatar) {
                upsertChatWorkspaceTab({
                    ownerType: 'character',
                    ownerId: character.avatar,
                    chatId: recovery.chatIdentity.chatId,
                    label: `${character.name}: ${recovery.chatIdentity.chatId}`,
                    createdAt: recovery.createdAt,
                });
            }
        }
    }
    renderChatWorkspaceTabs();
}

/** Shares an in-flight recovery refresh so lifecycle events cannot overlap database reads. */
async function refreshWorkspaceGenerationStates() {
    if (workspaceGenerationRefreshPromise) {
        return await workspaceGenerationRefreshPromise;
    }
    const refresh = refreshWorkspaceGenerationStatesNow();
    workspaceGenerationRefreshPromise = refresh;
    try {
        return await refresh;
    } finally {
        if (workspaceGenerationRefreshPromise === refresh) {
            workspaceGenerationRefreshPromise = null;
        }
    }
}

function clearWorkspaceGenerationRefreshTimer() {
    if (workspaceGenerationRefreshTimer !== null) {
        window.clearTimeout(workspaceGenerationRefreshTimer);
        workspaceGenerationRefreshTimer = null;
    }
}

/** Schedules one adaptive recovery refresh after the previous request has settled. */
function scheduleWorkspaceGenerationRefresh({ immediate = false } = {}) {
    clearWorkspaceGenerationRefreshTimer();
    if (isActiveSessionLocked || workspaceGenerationRefreshPaused || document.hidden) {
        return;
    }
    const delay = immediate ? 0 : getChatWorkspaceRecoveryRefreshDelay({
        panelOpen: topChatTabs?.hidden === false,
        generationActive: is_send_press || is_group_generating,
        recoveries: [...latestGenerationRecoveries, ...listPendingGenerations()],
    }, WORKSPACE_RECOVERY_FAST_REFRESH_MS, WORKSPACE_RECOVERY_IDLE_REFRESH_MS);
    workspaceGenerationRefreshTimer = window.setTimeout(() => {
        workspaceGenerationRefreshTimer = null;
        void refreshWorkspaceGenerationStates()
            .catch(() => console.error('Workspace generation state refresh failed.'))
            .finally(scheduleWorkspaceGenerationRefresh);
    }, delay);
}

function stopWorkspaceGenerationRefresh() {
    workspaceGenerationRefreshPaused = true;
    clearWorkspaceGenerationRefreshTimer();
}

function startWorkspaceGenerationRefresh({ immediate = false } = {}) {
    if (isActiveSessionLocked) return;
    workspaceGenerationRefreshPaused = false;
    scheduleWorkspaceGenerationRefresh({ immediate });
}

function rememberCurrentChatWorkspaceTab() {
    if (!isPatron() || workspaceTabNavigationInProgress) {
        return;
    }
    const current = getCurrentChatWorkspaceTab();
    if (current) {
        upsertChatWorkspaceTab(current);
    }
    renderChatWorkspaceTabs();
}

async function toggleChatWorkspaceTabs(show = undefined) {
    if (!isPatron()) {
        await callGenericPopup(
            translate('Chat tabs require patron access'),
            POPUP_TYPE.TEXT,
        );
        return;
    }
    const shouldShow = typeof show === 'boolean' ? show : topChatTabs?.hidden !== false;
    topChatBarElement.classList.toggle('tabs-open', shouldShow);
    if (topChatTabs) {
        topChatTabs.hidden = !shouldShow;
    }
    if (shouldShow) {
        rememberCurrentChatWorkspaceTab();
        await refreshWorkspaceGenerationStates();
    }
    scheduleWorkspaceGenerationRefresh();
}

/** Opens the shared read-only history picker without hydrating the active chat. */
async function searchCurrentChatMessages() {
    const { openChatMessageExtractor } = await import('./scripts/stmb-clips.js');
    await openChatMessageExtractor();
}

function initTopChatUi() {
    if (!topChatBarElement || !topChatBarChatNameSelect) {
        return;
    }
    ensureTopChatSidebar();

    bindTopChatButton(topChatButtons.toggleSidebar, async () => {
        await toggleTopChatSidebar();
    });
    bindTopChatButton(topChatButtons.toggleConnectionProfiles, async () => {
        await toggleTopChatConnectionProfiles();
    });
    bindTopChatButton(topChatButtons.chatManager, async () => {
        await handleManageChatsAction();
    });
    bindTopChatButton(topChatButtons.newChat, handleStartNewChatAction);
    bindTopChatButton(topChatButtons.renameChat, renameCurrentTopChat);
    bindTopChatButton(topChatButtons.search, searchCurrentChatMessages);
    bindTopChatButton(topChatButtons.deleteChat, deleteCurrentTopChat);
    bindTopChatButton(topChatButtons.closeChat, handleCloseChatAction);
    bindTopChatButton(topChatButtons.tabsToggle, () => toggleChatWorkspaceTabs());
    bindTopChatButton(topChatButtons.tabsBack, () => toggleChatWorkspaceTabs(false));
    bindTopChatButton(topChatButtons.tabsAdd, async () => {
        const parkResult = await parkForegroundGeneration();
        if (parkResult.ok) {
            await toggleChatWorkspaceTabs(false);
        }
    });

    topChatBarChatNameSelect.addEventListener('change', async () => {
        await openTopChatById(topChatBarChatNameSelect.value);
    });

    const clearPastCharacterChatsCache = () => pastCharacterChatsCache.clear();
    eventSource.on(event_types.CHAT_CREATED, clearPastCharacterChatsCache);
    eventSource.on(event_types.CHAT_DELETED, clearPastCharacterChatsCache);
    eventSource.on(event_types.CHAT_RENAMED, clearPastCharacterChatsCache);
    eventSource.on(event_types.CHAT_CHANGED, clearPastCharacterChatsCache);
    eventSource.on(event_types.BRANCH_CREATED, clearPastCharacterChatsCache);
    eventSource.on(event_types.CHECKPOINT_CREATED, clearPastCharacterChatsCache);

    let shouldRefreshTopChatSidebar = false;
    const refreshTopChatUiDebounced = debounce(() => {
        const refreshSidebar = shouldRefreshTopChatSidebar;
        shouldRefreshTopChatSidebar = false;
        void refreshTopChatBarState({ refreshSidebar });
    }, debounce_timeout.short);
    const requestTopChatUiRefresh = (refreshSidebar = false) => {
        shouldRefreshTopChatSidebar ||= refreshSidebar;
        refreshTopChatUiDebounced();
    };
    const refreshTopChatAvailabilityDebounced = debounce(() => {
        setTopChatAvailabilityState(Boolean(normalizeTopChatFileName(getCurrentChatId())));
    }, debounce_timeout.short);
    const refreshTopChatConnectionProfilesDebounced = debounce(() => {
        void refreshTopChatConnectionProfiles();
    }, debounce_timeout.short);

    eventSource.on(event_types.CHAT_CHANGED, () => requestTopChatUiRefresh(false));
    eventSource.on(event_types.CHAT_CHANGED, rememberCurrentChatWorkspaceTab);
    eventSource.on(event_types.CHAT_RENAMED, () => requestTopChatUiRefresh(true));
    eventSource.on(event_types.BRANCH_CREATED, () => requestTopChatUiRefresh(true));
    eventSource.on(event_types.CHECKPOINT_CREATED, () => requestTopChatUiRefresh(true));
    eventSource.on(event_types.CHAT_CHANGED, handleMessageEditChatChanged);
    eventSource.on(event_types.CHAT_CREATED, () => requestTopChatUiRefresh(true));
    eventSource.on(event_types.CHAT_DELETED, () => {
        renderChatWorkspaceTabs();
        requestTopChatUiRefresh(true);
    });
    eventSource.on(event_types.GROUP_CHAT_CREATED, () => requestTopChatUiRefresh(true));
    eventSource.on(event_types.GROUP_CHAT_DELETED, () => {
        renderChatWorkspaceTabs();
        requestTopChatUiRefresh(true);
    });
    eventSource.on(event_types.MESSAGE_SENT, () => requestTopChatUiRefresh(false));
    eventSource.on(event_types.GENERATION_STARTED, refreshTopChatAvailabilityDebounced);
    eventSource.on(event_types.GENERATION_STOPPED, () => requestTopChatUiRefresh(false));
    eventSource.on(event_types.GENERATION_ENDED, () => requestTopChatUiRefresh(false));
    eventSource.on(event_types.GROUP_WRAPPER_STARTED, refreshTopChatAvailabilityDebounced);
    eventSource.on(event_types.GROUP_WRAPPER_FINISHED, () => requestTopChatUiRefresh(false));
    eventSource.on(event_types.ONLINE_STATUS_CHANGED, refreshTopChatConnectionProfilesDebounced);
    eventSource.on(event_types.CONNECTION_PROFILE_LOADED, refreshTopChatConnectionProfilesDebounced);
    eventSource.on(event_types.CHATCOMPLETION_SOURCE_CHANGED, refreshTopChatConnectionProfilesDebounced);
    eventSource.on(event_types.CHATCOMPLETION_MODEL_CHANGED, refreshTopChatConnectionProfilesDebounced);
    eventSource.on(event_types.MAIN_API_CHANGED, refreshTopChatConnectionProfilesDebounced);
    eventSource.once(event_types.APP_READY, () => {
        bindTopChatConnectionProfilesSelect();
        restoreTopChatPanelsState();
        void refreshTopChatConnectionProfiles();
        rememberCurrentChatWorkspaceTab();
        startWorkspaceGenerationRefresh({ immediate: true });
        window.addEventListener('pageshow', () => startWorkspaceGenerationRefresh({ immediate: true }));
        window.addEventListener('online', () => {
            startWorkspaceGenerationRefresh({ immediate: true });
            void resumePendingGenerationForCurrentChat({ retry: true });
        });
        window.addEventListener('pagehide', stopWorkspaceGenerationRefresh);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                stopWorkspaceGenerationRefresh();
            } else {
                startWorkspaceGenerationRefresh({ immediate: true });
            }
        });
    });

    void refreshTopChatBarState();
    syncTopChatConnectionProfilesSelect();
    renderChatWorkspaceTabs();
}

export const talkativeness_default = 0.5;
export const depth_prompt_depth_default = 4;
export const depth_prompt_role_default = 'system';
const per_page_default = 50;

var is_advanced_char_open = false;

/**
 * The type of the right menu
 * @typedef {'characters' | 'character_edit' | 'create' | 'group_edit' | 'group_create' | '' } MenuType
 */

/**
 * The type of the right menu that is currently open
 * @type {MenuType}
 */
export let menu_type = '';

export let selected_button = ''; //which button pressed

//create pole save
export let create_save = {
    name: '',
    description: '',
    creator_notes: '',
    post_history_instructions: '',
    character_version: '',
    system_prompt: '',
    tags: '',
    creator: '',
    personality: '',
    first_message: '',
    /** @type {FileList|null} */
    avatar: null,
    scenario: '',
    mes_example: '',
    world: '',
    talkativeness: talkativeness_default,
    alternate_greetings: [],
    depth_prompt_prompt: '',
    depth_prompt_depth: depth_prompt_depth_default,
    depth_prompt_role: depth_prompt_role_default,
    extensions: {},
    extra_books: [],
};

//animation right menu
export const ANIMATION_DURATION_DEFAULT = 125;
export let animation_duration = ANIMATION_DURATION_DEFAULT;
export let animation_easing = 'ease-in-out';
let popup_type = '';
let chat_file_for_del = '';
export let online_status = 'no_connection';

export let is_send_press = false; //Send generation

let this_del_mes = -1;

/** @type {string} */
let this_edit_mes_chname = '';
/** @type {number|undefined} */
let this_edit_mes_id = undefined;
let activeMessageEditSession = null;
let messageEditSaveInFlight = false;
let deferredAuthoritativeReloadChatIdentity = null;
const MESSAGE_EDIT_STALE_WARNING = 'This message changed while it was being edited. Cancel and reopen the edit before saving.';

function normalizeActiveChatIdentities({ repairDuplicates = true, regenerateAll = false } = {}) {
    return normalizeChatIdentities(chat, {
        generateUuid: uuidv4,
        repairDuplicates,
        regenerateAll,
    });
}

/** Captures the active chat identity before asynchronous work begins. */
export function getActiveChatIdentity() {
    return {
        groupId: selected_group ? String(selected_group) : '',
        characterId: this_chid === undefined ? '' : String(this_chid),
        chatId: String(getCurrentChatId() || ''),
    };
}

/** Discards a deferred reload after a genuine chat switch without logging chat identity data. */
function discardDeferredAuthoritativeReload() {
    if (!deferredAuthoritativeReloadChatIdentity) {
        return;
    }

    console.debug('Discarding a deferred authoritative reload because the active chat identity changed.');
    deferredAuthoritativeReloadChatIdentity = null;
}

/** Clears edit protection only when CHAT_CHANGED represents a genuine chat switch. */
function handleMessageEditChatChanged() {
    const currentChatIdentity = getActiveChatIdentity();
    if (deferredAuthoritativeReloadChatIdentity && !isSameChatIdentity(deferredAuthoritativeReloadChatIdentity, currentChatIdentity)) {
        discardDeferredAuthoritativeReload();
    }
    if (activeMessageEditSession && isSameChatIdentity(activeMessageEditSession.chatIdentity, currentChatIdentity)) {
        return;
    }

    clearActiveMessageEditSession();
    this_edit_mes_id = undefined;
}

function getMessageEditFieldType(message) {
    return Array.isArray(message?.swipes) && typeof message?.swipe_id === 'number'
        ? 'swipe_text'
        : 'message_text';
}

function getActiveSwipeUuid(message) {
    if (!Array.isArray(message?.swipe_info) || typeof message?.swipe_id !== 'number') {
        return null;
    }

    return message.swipe_info[message.swipe_id]?.[AIKOBOTS_SWIPE_UUID_KEY] ?? null;
}

function createMessageEditSession(messageId, fieldType = null) {
    const message = chat[messageId];
    ensureMessageIdentity(message, { generateUuid: uuidv4 });
    ensureSwipeIdentities(message, { generateUuid: uuidv4 });

    activeMessageEditSession = {
        chatIdentity: getActiveChatIdentity(),
        messageUuid: message?.aikobots_message_uuid ?? null,
        swipeUuid: getActiveSwipeUuid(message),
        fieldType: fieldType ?? getMessageEditFieldType(message),
        originalMessageId: Number(messageId),
        originalText: message.mes,
        originalSwipeId: typeof message?.swipe_id === 'number' ? message.swipe_id : null,
        originalSwipesLength: Array.isArray(message?.swipes) ? message.swipes.length : null,
        originalSwipes: Array.isArray(message?.swipes) ? structuredClone(message.swipes) : null,
        originalSwipeInfo: Array.isArray(message?.swipe_info) ? structuredClone(message.swipe_info) : null,
    };

    return activeMessageEditSession;
}

export function hasActiveMessageEditSession() {
    return activeMessageEditSession !== null || this_edit_mes_id >= 0 || messageEditSaveInFlight;
}

/** Reports whether the current chat still owns a user-visible message or reasoning draft. */
function hasVisibleMessageEditDraft() {
    if (!activeMessageEditSession || !isSameChatIdentity(activeMessageEditSession.chatIdentity, getActiveChatIdentity())) {
        return false;
    }

    return chatElement.find('.edit_textarea, .reasoning_edit_textarea').length > 0;
}

/**
 * Blocks leaving the current chat while its message editor contains an unsaved draft.
 * @returns {boolean} Whether navigation must stop.
 */
export function blockMessageEditNavigation() {
    if (!isChatSynchronized()) {
        toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
        return true;
    }
    if (!hasVisibleMessageEditDraft()) {
        return false;
    }

    toastr.warning(t`Finish or cancel the current edit before leaving this chat.`);
    return true;
}

/** Releases detached edit flags so they cannot suppress an otherwise valid chat render. */
function clearDetachedMessageEditState() {
    if (hasVisibleMessageEditDraft() || (activeMessageEditSession === null && !(this_edit_mes_id >= 0))) {
        return;
    }

    clearActiveMessageEditSession();
    this_edit_mes_id = undefined;
    showSwipeButtons();
}

export function clearActiveMessageEditSession() {
    activeMessageEditSession = null;
}

/** Captures the chat which owns the current message edit before asynchronous work begins. */
export function captureMessageEditChatIdentity() {
    return { ...(activeMessageEditSession?.chatIdentity ?? getActiveChatIdentity()) };
}

/**
 * Checks whether async message-edit work still belongs to the active chat.
 * @param {object|null|undefined} chatIdentity Previously captured chat identity.
 * @returns {boolean} Whether the captured chat is still active.
 */
export function isMessageEditChatIdentityActive(chatIdentity) {
    return isSameChatIdentity(chatIdentity, getActiveChatIdentity());
}

/**
 * Marks an authoritative reload only while the owning message edit's chat remains active.
 * @param {object} [chatIdentity] Chat identity captured before the asynchronous operation.
 * @returns {boolean} Whether failure recovery still belongs to the active chat.
 */
export function deferAuthoritativeReloadAfterMessageEdit(chatIdentity = captureMessageEditChatIdentity()) {
    if (!isMessageEditChatIdentityActive(chatIdentity)) {
        return false;
    }

    deferredAuthoritativeReloadChatIdentity ??= { ...chatIdentity };
    return true;
}

/**
 * Runs an authoritative reload that was deferred to protect an edit which has now closed.
 * @returns {Promise<void>}
 */
export async function finishMessageEditProtection() {
    if (!deferredAuthoritativeReloadChatIdentity || hasActiveMessageEditSession()) {
        return;
    }

    if (!isSameChatIdentity(deferredAuthoritativeReloadChatIdentity, getActiveChatIdentity())) {
        discardDeferredAuthoritativeReload();
        return;
    }

    await reloadCurrentChat({ flushPendingSave: false });
}

function warnStaleMessageEdit() {
    toastr.warning(MESSAGE_EDIT_STALE_WARNING);
}

function resolveActiveMessageEditSession({ fieldType = null, allowMessageTextSession = false } = {}) {
    const session = activeMessageEditSession;
    if (!session) {
        return { ok: false, reason: 'missing_edit_session' };
    }

    if (!isSameChatIdentity(session.chatIdentity, getActiveChatIdentity())) {
        return { ok: false, reason: 'chat_changed' };
    }

    if (fieldType && session.fieldType !== fieldType && !(allowMessageTextSession && ['message_text', 'swipe_text'].includes(session.fieldType))) {
        return { ok: false, reason: 'field_changed' };
    }

    const validation = validateChatIdentities(chat);
    if (!validation.ok) {
        return { ok: false, reason: 'invalid_chat_identities', validation };
    }

    const messageLookup = findMessageByAikobotsUuid(chat, session.messageUuid);
    if (!messageLookup.ok) {
        return { ok: false, reason: messageLookup.reason };
    }

    if (session.swipeUuid && (fieldType === 'swipe_text' || session.fieldType === 'swipe_text' || fieldType === 'reasoning')) {
        const swipeLookup = findSwipeByAikobotsUuid(messageLookup.message, session.swipeUuid);
        if (!swipeLookup.ok) {
            return { ok: false, reason: swipeLookup.reason };
        }
        if (getActiveSwipeUuid(messageLookup.message) !== session.swipeUuid) {
            return { ok: false, reason: 'selected_swipe_changed' };
        }
        return { ok: true, session, ...messageLookup, swipeIndex: swipeLookup.index, swipeInfo: swipeLookup.swipeInfo };
    }

    return { ok: true, session, ...messageLookup, swipeIndex: null, swipeInfo: null };
}

export function beginReasoningEditSession(messageId) {
    if (!activeMessageEditSession) {
        return createMessageEditSession(messageId, 'reasoning');
    }

    return activeMessageEditSession;
}

export function resolveReasoningEditSession() {
    return resolveActiveMessageEditSession({ fieldType: 'reasoning', allowMessageTextSession: true });
}

function blockIfEditing(action) {
    if (!hasActiveMessageEditSession()) {
        return false;
    }

    toastr.warning(t`Finish or cancel the current edit before ${action}.`);
    return true;
}

//settings
export let settings;
export let amount_gen = 80; //default max length of AI generated responses
export let max_context = 2048;

var swipes = true;
export let extension_prompts = {};

export let main_api;
/** @type {AbortController} */
let abortController;

//css
var css_send_form_display = $('<div id=send_form></div>').css('display');
const TOP_CHAT_PANELS_STATE_KEY = 'topBarPanelsState';
const TOP_CHAT_SIDEBAR_ID = 'top_chat_sidebar';
const TOP_CHAT_SIDEBAR_CONTAINER_ID = 'top_chat_sidebar_container';
const TOP_CHAT_SIDEBAR_LOADER_ID = 'top_chat_sidebar_loader';
const topChatBarElement = /** @type {HTMLDivElement} */ (document.getElementById('top_chat_bar'));
const topChatBarChatNameSelect = /** @type {HTMLSelectElement} */ (document.getElementById('top_chat_bar_chat_name'));
const topChatConnectionProfiles = /** @type {HTMLDivElement} */ (document.getElementById('top_chat_connection_profiles'));
const topChatConnectionProfilesSelect = /** @type {HTMLSelectElement} */ (document.getElementById('top_chat_connection_profiles_select'));
const topChatConnectionProfilesStatus = /** @type {HTMLDivElement} */ (document.getElementById('top_chat_connection_profiles_status'));
const topChatConnectionProfilesModelIcon = /** @type {HTMLDivElement} */ (document.getElementById('top_chat_connection_profiles_model_icon'));
const topChatTabs = /** @type {HTMLDivElement} */ (document.getElementById('top_chat_bar_tabs'));
const topChatTabsList = /** @type {HTMLDivElement} */ (document.getElementById('top_chat_bar_tabs_list'));
const topChatTabsBadge = /** @type {HTMLSpanElement} */ (document.getElementById('top_chat_bar_tabs_badge'));
const topChatButtons = {
    toggleSidebar: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_toggle_sidebar')),
    toggleConnectionProfiles: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_toggle_connection_profiles')),
    chatManager: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_chat_manager')),
    newChat: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_new_chat')),
    renameChat: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_rename_chat')),
    search: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_search')),
    deleteChat: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_delete_chat')),
    closeChat: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_close_chat')),
    tabsToggle: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_tabs_toggle')),
    tabsBack: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_tabs_back')),
    tabsAdd: /** @type {HTMLButtonElement} */ (document.getElementById('top_chat_bar_tabs_add')),
};
let isTopChatConnectionProfilesBound = false;
let topChatSidebarPopulateToken = '';
let isManageChatsActionPending = false;
let latestGenerationRecoveries = [];
const WORKSPACE_RECOVERY_FAST_REFRESH_MS = 3_000;
const WORKSPACE_RECOVERY_IDLE_REFRESH_MS = 30_000;
let workspaceGenerationRefreshTimer = null;
let workspaceGenerationRefreshPromise = null;
let workspaceGenerationRefreshPaused = true;
let foregroundGenerationPromise = null;
let foregroundGenerationId = '';
let finalizingGenerationController = null;
const foregroundGenerationReadiness = createGenerationReadinessSignal();
let workspaceTabNavigationInProgress = false;

export let token;
const ACTIVE_SESSION_STORAGE_KEY = 'aikobots.tabSessionId';
const ACTIVE_SESSION_CLIENT_INSTALL_KEY = 'aikobots.clientInstallId';
const ACTIVE_SESSION_DUPLICATE_CHANNEL = 'aikobots.active-session.tabs';
const ACTIVE_SESSION_DUPLICATE_STORAGE_KEY = 'aikobots.activeSession.tabProbe';
const ACTIVE_SESSION_TAKEOVER_STORAGE_KEY = 'aikobots.activeSession.takeover';
const ACTIVE_SESSION_LOCK_MESSAGE = 'Aikobots is open in another tab or browser session. This session is now read-only. Reload this page to make this tab active.';
const ACTIVE_SESSION_VERIFY_DEBOUNCE_MS = 750;
const ACTIVE_SESSION_HEARTBEAT_MS = 30_000;
const ACTIVE_SESSION_DUPLICATE_PROBE_MS = 500;
const ACTIVE_SESSION_DUPLICATE_PROBE_ATTEMPTS = 2;
const ACTIVE_SESSION_WRITE_CONTROL_PATTERN = /(send|generate|regenerate|continue|swipe|save|delete|remove|trash|edit|rename|create|new|import|upload|restore|backup|reset|submit|install|update|switch|move|clone|duplicate|merge|promote|demote|checkout|checkin|consolidate|compact|capture|commit|memory|clip|persona|avatar)/i;
let activeSessionVerifyTimer = null;
let activeSessionVerifyInFlight = false;
let activeSessionHeartbeatTimer = null;
let activeSessionHeartbeatInFlight = false;
let activeSessionLockModal = null;
let activeSessionReadOnlyObserver = null;
let activeSessionDuplicateChannel = null;
let activeSessionDuplicateStorageResponderBound = false;
let activeSessionFocusHandlersBound = false;
export let isActiveSessionLocked = false;


/** The tag of the active character. (NOT the id) */
export let active_character = '';
/** The tag of the active group. (Coincidentally also the id) */
export let active_group = '';

export const entitiesFilter = new FilterHelper(printCharactersDebounced);

function createActiveSessionUuid() {
    return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : uuidv4();
}

function getClientInstallId() {
    try {
        let id = localStorage.getItem(ACTIVE_SESSION_CLIENT_INSTALL_KEY);

        if (!id) {
            id = createActiveSessionUuid();
            localStorage.setItem(ACTIVE_SESSION_CLIENT_INSTALL_KEY, id);
        }

        return id;
    } catch {
        return createActiveSessionUuid();
    }
}

function getTabSessionId() {
    try {
        let id = sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);

        if (!id) {
            id = createActiveSessionUuid();
            sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, id);
        }

        return id;
    } catch {
        return createActiveSessionUuid();
    }
}

function setTabSessionId(id = createActiveSessionUuid()) {
    try {
        sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, id);
    } catch {
        // Ignore storage failures. The in-memory value still scopes this page.
    }

    tabSessionId = id;
    return tabSessionId;
}

function createDuplicateTabMessage(type) {
    return {
        type,
        tabSessionId,
        runtimeId: activeSessionRuntimeId,
        startedAt: activeSessionStartedAt,
        sentAt: Date.now(),
    };
}

function isSameActiveTabSessionMessage(data) {
    return data && data.runtimeId !== activeSessionRuntimeId && data.tabSessionId === tabSessionId;
}

function isPeerNewerActiveSessionRuntime(data) {
    const peerStartedAt = Number(data?.startedAt || 0);
    if (peerStartedAt !== activeSessionStartedAt) {
        return peerStartedAt > activeSessionStartedAt;
    }

    return String(data?.runtimeId || '') > activeSessionRuntimeId;
}

function postDuplicateTabMessage(channel, message) {
    channel?.postMessage?.(message);
    try {
        localStorage.setItem(ACTIVE_SESSION_DUPLICATE_STORAGE_KEY, JSON.stringify(message));
        localStorage.removeItem(ACTIVE_SESSION_DUPLICATE_STORAGE_KEY);
    } catch {
        // Cross-tab duplicate detection is best-effort when storage events are unavailable.
    }
}

function createActiveSessionTakeoverMessage() {
    return {
        type: 'takeover',
        tabSessionId,
        runtimeId: activeSessionRuntimeId,
        startedAt: activeSessionStartedAt,
        sentAt: Date.now(),
    };
}

function handleActiveSessionTakeoverMessage(data) {
    if (data?.type !== 'takeover' || data.runtimeId === activeSessionRuntimeId || !data.tabSessionId) {
        return;
    }

    setActiveSessionLocked(true);
}

function broadcastActiveSessionTakeover() {
    const message = createActiveSessionTakeoverMessage();
    activeSessionDuplicateChannel?.postMessage?.(message);
    try {
        localStorage.setItem(ACTIVE_SESSION_TAKEOVER_STORAGE_KEY, JSON.stringify(message));
        localStorage.removeItem(ACTIVE_SESSION_TAKEOVER_STORAGE_KEY);
    } catch {
        // Same-browser takeover notification is best-effort. Server write checks remain authoritative.
    }
}

function setupActiveSessionDuplicateResponder() {
    if (!activeSessionDuplicateStorageResponderBound) {
        activeSessionDuplicateStorageResponderBound = true;
        window.addEventListener('storage', (event) => {
            if (![ACTIVE_SESSION_DUPLICATE_STORAGE_KEY, ACTIVE_SESSION_TAKEOVER_STORAGE_KEY].includes(event.key) || !event.newValue) {
                return;
            }

            try {
                const data = JSON.parse(event.newValue);
                if (event.key === ACTIVE_SESSION_TAKEOVER_STORAGE_KEY) {
                    handleActiveSessionTakeoverMessage(data);
                    return;
                }

                if (data?.type === 'probe' && isSameActiveTabSessionMessage(data) && isPeerNewerActiveSessionRuntime(data)) {
                    postDuplicateTabMessage(activeSessionDuplicateChannel, createDuplicateTabMessage('ack'));
                }
            } catch {
                // Ignore malformed cross-tab probes.
            }
        });
    }

    if (activeSessionDuplicateChannel || typeof BroadcastChannel !== 'function') {
        return activeSessionDuplicateChannel;
    }

    activeSessionDuplicateChannel = new BroadcastChannel(ACTIVE_SESSION_DUPLICATE_CHANNEL);
    activeSessionDuplicateChannel.addEventListener('message', (message) => {
        const data = message?.data;
        if (data?.type === 'takeover') {
            handleActiveSessionTakeoverMessage(data);
            return;
        }

        if (!data || data.type !== 'probe' || !isSameActiveTabSessionMessage(data) || !isPeerNewerActiveSessionRuntime(data)) {
            return;
        }

        postDuplicateTabMessage(activeSessionDuplicateChannel, createDuplicateTabMessage('ack'));
    });
    return activeSessionDuplicateChannel;
}

async function regenerateCopiedTabSessionIdIfNeeded() {
    let duplicateDetected = false;
    const channel = setupActiveSessionDuplicateResponder();
    const onMessage = (message) => {
        const data = message?.data || message;
        if (!isSameActiveTabSessionMessage(data)) {
            return;
        }

        if (data.type === 'probe') {
            if (isPeerNewerActiveSessionRuntime(data)) {
                postDuplicateTabMessage(channel, createDuplicateTabMessage('ack'));
            } else {
                duplicateDetected = true;
            }
        } else if (data.type === 'ack') {
            duplicateDetected = true;
        }
    };
    const onStorage = (event) => {
        if (event.key !== ACTIVE_SESSION_DUPLICATE_STORAGE_KEY || !event.newValue) {
            return;
        }

        try {
            onMessage(JSON.parse(event.newValue));
        } catch {
            // Ignore malformed cross-tab probes.
        }
    };

    channel?.addEventListener?.('message', onMessage);
    window.addEventListener('storage', onStorage);
    for (let attempt = 0; attempt < ACTIVE_SESSION_DUPLICATE_PROBE_ATTEMPTS && !duplicateDetected; attempt++) {
        postDuplicateTabMessage(channel, createDuplicateTabMessage('probe'));
        await delay(ACTIVE_SESSION_DUPLICATE_PROBE_MS);
    }
    channel?.removeEventListener?.('message', onMessage);
    window.removeEventListener('storage', onStorage);

    if (duplicateDetected) {
        setTabSessionId();
    }
}

const clientInstallId = getClientInstallId();
const activeSessionStartedAt = Date.now();
const activeSessionRuntimeId = createActiveSessionUuid();
let tabSessionId = getTabSessionId();

/**
 * Refreshes the CSRF token used by API requests.
 * @returns {Promise<string>} The refreshed CSRF token.
 */
export async function refreshCsrfToken() {
    const tokenResponse = await fetch('/csrf-token');
    const tokenData = await tokenResponse.json();
    token = tokenData.token;
    return token;
}

/**
 * Ensures an open text edit still targets the same active swipe and untouched siblings.
 * @param {object} target Resolved active message edit target.
 */
function assertOrdinaryMessageEditSwipeState(target) {
    if (target.session.fieldType !== 'swipe_text' || target.swipeIndex === null) {
        return;
    }

    const validation = validateMessageSwipeState(target.message, {
        allowMesMismatch: target.index === 0,
        allowMetadataMismatch: target.index === 0,
    });
    if (!validation.ok) {
        throw new Error(`Message swipe validation failed before edit: ${validation.reason}`);
    }

    const originalSwipes = target.session.originalSwipes;
    const originalSwipeInfo = target.session.originalSwipeInfo;
    if (!Array.isArray(originalSwipes) || !Array.isArray(originalSwipeInfo)
        || originalSwipes.length !== target.message.swipes.length
        || originalSwipeInfo.length !== target.message.swipe_info.length) {
        throw new Error('Message swipes changed while the text editor was open.');
    }

    for (let index = 0; index < originalSwipeInfo.length; index++) {
        const originalUuid = originalSwipeInfo[index]?.[AIKOBOTS_SWIPE_UUID_KEY];
        const currentUuid = target.message.swipe_info[index]?.[AIKOBOTS_SWIPE_UUID_KEY];
        if (originalUuid !== currentUuid) {
            throw new Error('Message swipes were replaced or reordered while the text editor was open.');
        }
        if (index !== target.swipeIndex
            && (originalSwipes[index] !== target.message.swipes[index]
                || JSON.stringify(originalSwipeInfo[index]) !== JSON.stringify(target.message.swipe_info[index]))) {
            throw new Error('A non-selected swipe changed while the text editor was open.');
        }
    }
}

export function getRequestHeaders({ omitContentType = false } = {}) {
    const headers = {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
        'X-Tab-Session-Id': tabSessionId,
        'X-Client-Install-Id': clientInstallId,
        'X-Tab-Runtime-Id': activeSessionRuntimeId,
    };

    if (omitContentType) {
        delete headers['Content-Type'];
    }

    return headers;
}

$.ajaxPrefilter((options, originalOptions, xhr) => {
    const signal = activeSessionDelivery.signal;
    if (signal.aborted) return xhr.abort();
    const abort = () => xhr.abort();
    signal.addEventListener('abort', abort, { once: true });
    xhr.always(() => signal.removeEventListener('abort', abort));
    xhr.setRequestHeader('X-CSRF-Token', token);
    xhr.setRequestHeader('X-Tab-Session-Id', tabSessionId);
    xhr.setRequestHeader('X-Client-Install-Id', clientInstallId);
    xhr.setRequestHeader('X-Tab-Runtime-Id', activeSessionRuntimeId);
});

function ensureActiveSessionLockModal() {
    if (activeSessionLockModal) {
        return activeSessionLockModal;
    }

    activeSessionLockModal = document.createElement('div');
    activeSessionLockModal.id = 'active_session_lock_panel';
    activeSessionLockModal.setAttribute('role', 'dialog');
    activeSessionLockModal.setAttribute('aria-modal', 'false');
    activeSessionLockModal.hidden = true;
    activeSessionLockModal.innerHTML = `
        <div class="active_session_lock_content">
            <strong data-i18n="Read-only session">Read-only session</strong>
            <p>${ACTIVE_SESSION_LOCK_MESSAGE}</p>
            <div class="active_session_lock_actions">
                <button id="active_session_reload" class="menu_button" type="button" data-i18n="Reload and Make Active">Reload and Make Active</button>
            </div>
        </div>`;

    document.body.append(activeSessionLockModal);
    document.getElementById('active_session_reload')?.addEventListener('click', () => location.reload());
    return activeSessionLockModal;
}

function isLikelyWriteControl(element) {
    if (!(element instanceof HTMLElement) || element.closest('#active_session_lock_panel')) {
        return false;
    }

    if (element instanceof HTMLInputElement && !['button', 'submit', 'file', 'image'].includes(element.type)) {
        return false;
    }

    const text = [
        element.id,
        element.getAttribute('name'),
        element.getAttribute('class'),
        element.getAttribute('title'),
        element.getAttribute('aria-label'),
        element.textContent,
        element instanceof HTMLInputElement ? element.value : '',
    ].filter(Boolean).join(' ');

    return ACTIVE_SESSION_WRITE_CONTROL_PATTERN.test(text);
}

function updateActiveSessionReadOnlyControls() {
    const controls = document.querySelectorAll('button, input[type="button"], input[type="submit"], input[type="file"], input[type="image"]');

    for (const control of controls) {
        if (!(control instanceof HTMLButtonElement || control instanceof HTMLInputElement)) {
            continue;
        }

        if (isActiveSessionLocked) {
            if (!control.disabled && isLikelyWriteControl(control)) {
                control.dataset.activeSessionDisabled = 'true';
                control.disabled = true;
            }
        } else if (control.dataset.activeSessionDisabled === 'true') {
            delete control.dataset.activeSessionDisabled;
            control.disabled = false;
        }
    }
}

function setActiveSessionLocked(locked) {
    if (isActiveSessionLocked) return;
    isActiveSessionLocked = Boolean(locked);
    document.body?.classList.toggle('active-session-read-only', isActiveSessionLocked);
    const modal = ensureActiveSessionLockModal();
    modal.hidden = !isActiveSessionLocked;
    updateActiveSessionReadOnlyControls();

    if (isActiveSessionLocked) {
        void recoveryPopup?.complete(POPUP_RESULT.CANCELLED);
        if (activeSessionVerifyTimer) {
            clearTimeout(activeSessionVerifyTimer);
            activeSessionVerifyTimer = null;
        }
        stopActiveSessionHeartbeat();
        // Ownership has already changed, even if job admission is still in flight.
        if (is_send_press) {
            parkGenerationDelivery({ discardEphemeralMessage: true });
        }
        stopWorkspaceGenerationRefresh();
        const policy = document.createElement('meta');
        policy.httpEquiv = 'Content-Security-Policy';
        policy.content = 'default-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'';
        document.head.append(policy);
        activeSessionDelivery.abort(Object.assign(new Error('Generation delivery parked.'), { generationParked: true, retryable: false }));
        cancelTtsPlay();
        for (const media of document.querySelectorAll('audio, video')) media.pause();
        toastr.warning(ACTIVE_SESSION_LOCK_MESSAGE, translate('Read-only session'), { preventDuplicates: true });
    } else {
        setTimeout(() => { void resumePendingGenerationForCurrentChat(); }, 0);
    }
}

async function parseActiveSessionErrorResponse(response) {
    if (!response || ![409, 423].includes(response.status)) {
        return null;
    }

    try {
        const data = await response.clone().json();
        return data?.error === 'active_session_required' ? data : null;
    } catch {
        return null;
    }
}

async function handleActiveSessionResponse(response) {
    const data = await parseActiveSessionErrorResponse(response);
    if (data) {
        await recoverOrLockActiveSession();
    }
}

const nativeFetch = window.fetch.bind(window);
function shouldAttachTabSessionHeader(input) {
    try {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        return url.origin === location.origin && url.pathname.startsWith('/api/');
    } catch {
        return false;
    }
}

function withTabSessionHeader(input, init) {
    if (!shouldAttachTabSessionHeader(input)) {
        return [input, init];
    }

    if (input instanceof Request) {
        const request = new Request(input, init);
        const headers = new Headers(request.headers);
        headers.set('X-Tab-Session-Id', tabSessionId);
        headers.set('X-Client-Install-Id', clientInstallId);
        headers.set('X-Tab-Runtime-Id', activeSessionRuntimeId);
        return [new Request(request, { headers }), undefined];
    }

    const nextInit = { ...(init || {}) };
    const headers = new Headers(nextInit.headers || {});
    headers.set('X-Tab-Session-Id', tabSessionId);
    headers.set('X-Client-Install-Id', clientInstallId);
    headers.set('X-Tab-Runtime-Id', activeSessionRuntimeId);
    nextInit.headers = headers;
    return [input, nextInit];
}

window.fetch = async (...args) => {
    const [input, init] = withTabSessionHeader(args[0], args[1]);
    const signal = activeSessionDelivery.signal;
    signal.throwIfAborted();
    const caller = init?.signal ?? (input instanceof Request ? input.signal : null);
    const response = await nativeFetch(input, { ...init, signal: caller ? AbortSignal.any([caller, signal]) : signal });
    await handleActiveSessionResponse(response);
    signal.throwIfAborted();
    return response;
};

$(document).ajaxError((_event, jqXHR) => {
    if (![409, 423].includes(jqXHR.status)) {
        return;
    }

    let data = jqXHR.responseJSON;
    if (!data && jqXHR.responseText) {
        try {
            data = JSON.parse(jqXHR.responseText);
        } catch {
            data = null;
        }
    }

    if (data?.error === 'active_session_required') {
        void recoverOrLockActiveSession();
    }
});

async function postActiveSession(endpoint) {
    activeSessionDelivery.signal.throwIfAborted();
    return await nativeFetch(`/api/active-session/${endpoint}`, {
        signal: activeSessionDelivery.signal,
        method: 'POST',
        headers: getRequestHeaders(),
    });
}

async function claimActiveSessionIfUnowned(status) {
    if (!status || status.hasActiveSession) {
        return false;
    }

    const response = await postActiveSession('claim');
    if (!response.ok) {
        return false;
    }

    const claimedStatus = await response.json();
    if (isActiveSessionLocked) return false;
    setActiveSessionLocked(!claimedStatus.active);
    if (claimedStatus.active) {
        startActiveSessionHeartbeat();
    }
    return Boolean(claimedStatus.active);
}

async function readActiveSessionStatus() {
    const response = await postActiveSession('status');
    if (!response.ok) {
        return null;
    }

    return await response.json();
}

/** Applies an authoritative active-session status without treating transport failures as ownership conflicts. */
async function reconcileActiveSessionStatus(status) {
    if (isActiveSessionLocked) return false;
    const action = getActiveSessionStatusAction(status);

    if (action === ACTIVE_SESSION_STATUS_ACTION.RETRY) {
        return null;
    }

    if (action === ACTIVE_SESSION_STATUS_ACTION.ACTIVE) {
        // A takeover notification may be newer than this response. Only a
        // successful claim or explicit takeover may unlock an already locked tab.
        if (!isActiveSessionLocked) {
            startActiveSessionHeartbeat();
        }
        return !isActiveSessionLocked;
    }

    if (action === ACTIVE_SESSION_STATUS_ACTION.CLAIM) {
        return await claimActiveSessionIfUnowned(status);
    }

    setActiveSessionLocked(true);
    return false;
}

async function recoverOrLockActiveSession() {
    if (isActiveSessionLocked) return false;
    return await reconcileActiveSessionStatus(await readActiveSessionStatus());
}

async function heartbeatActiveSession() {
    try {
        if (isActiveSessionLocked || activeSessionHeartbeatInFlight) {
            return;
        }

        activeSessionHeartbeatInFlight = true;
        const response = await postActiveSession('heartbeat');
        if (response.ok) {
            await reconcileActiveSessionStatus(await response.json());
            return;
        }

        await recoverOrLockActiveSession();
    } catch (error) {
        console.warn('Active tab session heartbeat failed', error);
    } finally {
        activeSessionHeartbeatInFlight = false;
    }
}

function startActiveSessionHeartbeat() {
    if (activeSessionHeartbeatTimer) {
        return;
    }

    activeSessionHeartbeatTimer = setInterval(heartbeatActiveSession, ACTIVE_SESSION_HEARTBEAT_MS);
}

function stopActiveSessionHeartbeat() {
    if (!activeSessionHeartbeatTimer) {
        return;
    }

    clearInterval(activeSessionHeartbeatTimer);
    activeSessionHeartbeatTimer = null;
}

async function activateActiveSessionOnBoot() {
    const response = await postActiveSession('take-over');
    await handleActiveSessionResponse(response);

    if (!response.ok) {
        setActiveSessionLocked(true);
        return false;
    }

    const status = await response.json();
    if (isActiveSessionLocked) return false;
    setActiveSessionLocked(!status.active);
    if (status.active) {
        startActiveSessionHeartbeat();
        broadcastActiveSessionTakeover();
    }
    return Boolean(status.active);
}

async function forceTakeOverActiveSessionForWrite() {
    if (isActiveSessionLocked) return false;
    try {
        const response = await postActiveSession('take-over');
        if (!response.ok) {
            await handleActiveSessionResponse(response);
            setActiveSessionLocked(true);
            return false;
        }

        const status = await response.json();
        if (isActiveSessionLocked) return false;
        setActiveSessionLocked(!status.active);
        if (status.active) {
            startActiveSessionHeartbeat();
            broadcastActiveSessionTakeover();
        }
        return Boolean(status.active);
    } catch (error) {
        console.warn('Active session force takeover failed', error);
        return false;
    }
}

async function verifyActiveSession() {
    try {
        if (isActiveSessionLocked || activeSessionVerifyInFlight) {
            return;
        }

        activeSessionVerifyInFlight = true;
        const response = await postActiveSession('verify');
        if (!response.ok) {
            await recoverOrLockActiveSession();
            return;
        }

        await reconcileActiveSessionStatus(await response.json());
    } catch (error) {
        console.warn('Active tab session verification failed', error);
    } finally {
        activeSessionVerifyInFlight = false;
    }
}

function scheduleActiveSessionVerification() {
    if (isActiveSessionLocked) {
        return;
    }

    if (activeSessionVerifyTimer) {
        clearTimeout(activeSessionVerifyTimer);
    }

    activeSessionVerifyTimer = setTimeout(() => {
        activeSessionVerifyTimer = null;
        verifyActiveSession();
    }, ACTIVE_SESSION_VERIFY_DEBOUNCE_MS);
}

function bindActiveSessionFocusVerification() {
    if (activeSessionFocusHandlersBound) {
        return;
    }

    activeSessionFocusHandlersBound = true;
    window.addEventListener('focus', scheduleActiveSessionVerification);
    window.addEventListener('pageshow', scheduleActiveSessionVerification);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            scheduleActiveSessionVerification();
        }
    });
}

async function initActiveTabSession() {
    ensureActiveSessionLockModal();
    await regenerateCopiedTabSessionIdIfNeeded();
    bindActiveSessionFocusVerification();
    if (!activeSessionReadOnlyObserver && typeof MutationObserver === 'function') {
        activeSessionReadOnlyObserver = new MutationObserver(() => {
            if (isActiveSessionLocked) {
                updateActiveSessionReadOnlyControls();
            }
        });
        activeSessionReadOnlyObserver.observe(document.body, { childList: true, subtree: true });
    }

    if (isActiveSessionLocked) {
        return;
    }

    try {
        await activateActiveSessionOnBoot();
    } catch (error) {
        console.warn('Active session takeover on boot failed', error);
    }

    if (isActiveSessionLocked) {
        return;
    }
}

function enforceChatCompletionsOnlyMode({ save = false } = {}) {
    let changed = false;

    if (main_api !== 'openai') {
        console.warn(`Forcing main_api from ${main_api} to openai`);
        changed = true;
    }

    main_api = 'openai';
    $('#main_api').val('openai').prop('disabled', true);
    $('#main_api option:not([value="openai"])').remove();

    if (settings && settings.main_api !== 'openai') {
        changed = true;
        settings.main_api = 'openai';
    }

    if (save && changed) {
        saveSettingsDebounced();
    }

    return changed;
}

/**
 * Pings the STserver to check if it is reachable.
 * @returns {Promise<boolean>} True if the server is reachable, false otherwise.
 */
export async function pingServer() {
    try {
        const result = await fetch('api/ping', {
            method: 'POST',
            headers: getRequestHeaders(),
        });

        if (!result.ok) {
            return false;
        }

        return true;
    } catch (error) {
        console.error('Error pinging server', error);
        return false;
    }
}

function showStorageCheckWarning(warning) {
    const message = String(warning?.message || '').trim();

    if (!message) {
        return;
    }

    const title = String(warning?.title || 'Storage').trim();
    const options = warning?.severity === 'error'
        ? { timeOut: 0, extendedTimeOut: 0, preventDuplicates: true }
        : { timeOut: 10000, extendedTimeOut: 2000, preventDuplicates: true };

    if (warning?.severity === 'error') {
        toastr.error(message, title, options);
    } else {
        toastr.warning(message, title, options);
    }
}

async function runStorageCheckOnAppReady() {
    try {
        const response = await fetch('/api/users/storage-check', {
            method: 'POST',
            headers: getRequestHeaders(),
            cache: 'no-cache',
        });

        if (!response.ok) {
            throw new Error(`Storage check failed with status ${response.status}`);
        }

        const data = await response.json();
        const warnings = Array.isArray(data?.warnings) ? data.warnings : [];

        for (const warning of warnings) {
            showStorageCheckWarning(warning);
        }
    } catch (error) {
        console.warn('User storage check failed.', error);
    }
}

//MARK: firstLoadInit
async function firstLoadInit() {
    try {
        await refreshCsrfToken();
    } catch {
        toastr.error(t`Couldn't get CSRF token. Please refresh the page.`, t`Error`, { timeOut: 0, extendedTimeOut: 0, preventDuplicates: true });
        throw new Error('Initialization failed');
    }

    await initActiveTabSession();
    if (isActiveSessionLocked) return;

    showLoader();
    registerPromptManagerMigration();
    initDomHandlers();
    initStandaloneMode();
    initLibraryShims();
    addShowdownPatch(showdown);
    addDOMPurifyHooks();
    reloadMarkdownProcessor();
    applyBrowserFixes();
    await getClientVersion();
    await initSecrets();
    await readSecretState();
    await initLocales({ registerDebugFunction, onLocaleApplied: updateSecretDisplay });
    initToastHistoryUi({
        store: toastHistoryStore,
        documentRef: document,
        Popup,
        POPUP_RESULT,
        POPUP_TYPE,
        SlashCommand,
        SlashCommandParser,
        translate,
    });
    initChatUtilities();
    initDefaultSlashCommands();
    initOpenAI();
    initExtensions();
    initExtensionSlashCommands();
    ToolManager.initToolSlashCommands();
    await initPresetManager();
    await initSystemMessages();
    await getSettings();
    initKeyboard();
    initDynamicStyles();
    initTags();
    initBookmarks();
    initMacros();
    await getUserAvatars(true, user_avatar);
    await getCharacters();
    await getBackgrounds();
    await initTokenizers();
    initBackgrounds();
    initAuthorsNote();
    await initPersonas();
    initWorldInfo();
    initWorldInfoLocks();
    initRossMods();
    initStats();
    initLogprobs();
    initInputMarkdown();
    initServerHistory();
    initBulkEdit();
    initReasoning();
    initGenerationLocks();
    initWelcomeScreen();
    initTopChatUi();
    await initScrapers();
    initDataMaid();
    initItemizedPrompts();
    initAccessibility();
    initSwipePicker();
    initStmb();
    initRecommendedChatSetup();
    addDebugFunctions();
    doDailyExtensionUpdatesCheck();
    await hideLoader();
    await fixViewport();
    await initializeHiddenTemplates();
    eventSource.once(event_types.APP_READY, () => {
        runStorageCheckOnAppReady();
    });
    await eventSource.emit(event_types.APP_READY);
}

async function fixViewport() {
    document.body.style.position = 'absolute';
    await delay(1);
    document.body.style.position = '';
}

function initStandaloneMode() {
    const isPwaMode = window.matchMedia('(display-mode: standalone)').matches;
    if (isPwaMode) {
        $('body').addClass('PWA');
    }
}

function cancelStatusCheck(reason = 'Manually cancelled status check') {
    abortStatusCheck?.abort(new AbortReason(reason));
    abortStatusCheck = new AbortController();
    setOnlineStatus('no_connection');
}

export function displayOnlineStatus() {
    if (online_status == 'no_connection') {
        $('.online_status_indicator').removeClass('success');
        $('.online_status_text').text($('#API-status-top').attr('no_connection_text'));
    } else {
        $('.online_status_indicator').addClass('success');
        $('.online_status_text').text(online_status);
    }
}

/**
 * Sets the duration of JS animations.
 * @param {number} ms Duration in milliseconds. Resets to default if null.
 */
export function setAnimationDuration(ms = null) {
    animation_duration = ms ?? ANIMATION_DURATION_DEFAULT;
    // Set CSS variable to document
    document.documentElement.style.setProperty('--animation-duration', `${animation_duration}ms`);
}

/**
 * Sets the currently active character
 * @param {object|number|string} [entityOrKey] - An entity with id property (character, group, tag), or directly an id or tag key. If not provided, the active character is reset to `null`.
 */
export function setActiveCharacter(entityOrKey) {
    active_character = entityOrKey ? getTagKeyForEntity(entityOrKey) : null;
    if (active_character) active_group = null;
}

/**
 * Sets the currently active group.
 * @param {object|number|string} [entityOrKey] - An entity with id property (character, group, tag), or directly an id or tag key. If not provided, the active group is reset to `null`.
 */
export function setActiveGroup(entityOrKey) {
    active_group = entityOrKey ? getTagKeyForEntity(entityOrKey) : null;
    if (active_group) active_character = null;
}

export function startStatusLoading() {
    $('.api_loading').show();
    $('.api_button').addClass('disabled');
}

export function stopStatusLoading() {
    $('.api_loading').hide();
    $('.api_button').removeClass('disabled');
}

export function resultCheckStatus() {
    displayOnlineStatus();
    stopStatusLoading();
}

/**
 * Switches the currently selected character to the one with the given ID. (character index, not the character key!)
 *
 * Switching waits for a recoverable generation to park and stops if the current chat cannot be left safely.
 * If the character is different from the currently selected one, it will clear the chat and reset any selected character or group.
 * @param {number} id The ID of the character to switch to.
 * @param {object} [options] Options for the switch.
 * @param {boolean} [options.switchMenu=true] Whether to switch the right menu to the character edit menu if the character is already selected.
 * @param {boolean} [options.loadChat=true] Whether to load the character's current chat.
 * @param {boolean} [options.flushPendingSave=true] Whether to flush the current chat before clearing it.
 * @returns {Promise<void>} A promise that resolves when the character is switched.
 */
export async function selectCharacterById(id, { switchMenu = true, loadChat = true, flushPendingSave = true, validateDestination = () => true } = {}) {
    if (characters[id] === undefined) {
        return;
    }

    if (isChatSaving) {
        toastr.info(t`Please wait until the chat is saved before switching characters.`, t`Your chat is still saving...`);
        return;
    }

    if (selected_group || String(this_chid) !== String(id)) {
        const key = getActiveChatRevisionKey();
        let character = characters[id];
        const fileName = character.chat;
        const avatar = character.avatar;
        if (isChatSynchronized() && blockMessageEditNavigation()) {
            return;
        }

        if (!await confirmCharacterEditorNavigation()) {
            return;
        }

        const deferredLoader = deferLoader();
        try {
            let replacement;
            if (loadChat && fileName && isChatSynchronized()) {
                await unshallowCharacter(id);
                character = characters[id];
                if (!character || character.avatar !== avatar || character.chat !== fileName || getActiveChatRevisionKey() !== key) return false;
                replacement = await stageRecoveryChatDestination({ type: 'character', id }, fileName, { allowConversion: true, allowNew: true });
                if (!replacement) return false;
            }
            if (!await clearChatForNavigation({ flushPendingSave, parkGeneration: true, validateDestination: stage => {
                if (characters[id] !== character || character.avatar !== avatar || (loadChat && character.chat !== fileName) || getActiveChatRevisionKey() !== key) return false;
                if (!stage || !loadChat) return validateDestination(stage);
                return (async () => {
                    try {
                        if (!await validateDestination(stage)) return false;
                        await unshallowCharacter(id);
                        const hydrated = characters[id];
                        if (!hydrated || hydrated.shallow || hydrated.avatar !== avatar || hydrated.chat !== fileName || getActiveChatRevisionKey() !== key) return false;
                        character = hydrated;
                        replacement = await stageRecoveryChatDestination({ type: 'character', id }, fileName, { allowConversion: true });
                        return Boolean(replacement);
                    } catch {
                        return false;
                    }
                })();
            } })) return;
            discardTemporaryCharacterChat();
            cancelTtsPlay();
            resetSelectedGroup();
            this_edit_mes_id = undefined;
            selected_button = 'character_edit';
            setCharacterId(id);
            chat.length = 0;
            chat_metadata = {};
            if (loadChat) {
                if (replacement) {
                    replacement.revisionChatKey = getActiveChatRevisionKey();
                    await loadCharacterChat(replacement);
                } else await getChat();
            }
        } finally {
            await deferredLoader.clear();
        }
    } else {
        //if clicked on character that was already selected
        switchMenu && (selected_button = 'character_edit');
        await unshallowCharacter(this_chid);
        select_selected_character(this_chid, { switchMenu });
    }
}

function getBackBlock() {
    const template = $('#bogus_folder_back_template .bogus_folder_select').clone();
    return template;
}

const CHARACTER_PANEL_LOAD_STATE = {
    LOADING: 'loading',
    EMPTY: 'empty',
    ERROR: 'error',
    LOADED: 'loaded',
};

function getCharacterPanelStatusBlock(state, title, detail = '') {
    const icon = state === CHARACTER_PANEL_LOAD_STATE.ERROR
        ? 'fa-circle-exclamation'
        : state === CHARACTER_PANEL_LOAD_STATE.LOADING
            ? 'fa-spinner fa-spin'
            : 'fa-circle-info';
    const block = $('<div class="text_block character_panel_status"></div>');
    block.attr('data-status', state);
    block.append($('<i class="fa-solid fa-2x"></i>').addClass(icon));
    const text = $('<div class="character_panel_status_text"></div>');
    text.append($('<strong></strong>').text(title));
    if (detail) {
        text.append($('<small></small>').text(detail));
    }
    block.append(text);
    return block;
}

function disableCharacterPanelPagination() {
    const pagination = $('#rm_print_characters_pagination');
    const paginationData = pagination.data('pagination');
    if (paginationData?.initialized) {
        pagination.pagination('disable');
    }
    pagination.empty();
    saveCharactersPage = 0;
}

function setCharacterPanelLoadState(state, { title = '', detail = '', replaceList = false } = {}) {
    const list = $('#rm_print_characters_block');
    list.attr('data-load-state', state);
    if (replaceList || state === CHARACTER_PANEL_LOAD_STATE.ERROR) {
        characterPanelRenderId++;
    }
    if (state === CHARACTER_PANEL_LOAD_STATE.ERROR) {
        disableCharacterPanelPagination();
    }
    if (replaceList) {
        list.empty().append(getCharacterPanelStatusBlock(state, title, detail));
    }
}

async function getEmptyBlock() {
    const icons = ['fa-dragon', 'fa-otter', 'fa-kiwi-bird', 'fa-crow', 'fa-frog'];
    const texts = [t`Here be dragons`, t`Otterly empty`, t`Kiwibunga`, t`Pump-a-Rum`, t`Croak it`];
    const roll = new Date().getMinutes() % icons.length;
    const params = {
        text: texts[roll],
        icon: icons[roll],
    };
    const emptyBlock = await renderTemplateAsync('emptyBlock', params);
    return emptyBlock ? $(emptyBlock) : getCharacterPanelStatusBlock(CHARACTER_PANEL_LOAD_STATE.EMPTY, t`No characters or groups found.`);
}

/**
 * @param {number} hidden Number of hidden characters
 */
async function getHiddenBlock(hidden) {
    const params = {
        text: (hidden > 1 ? t`${hidden} characters hidden.` : t`${hidden} character hidden.`),
    };
    const hiddenBlock = await renderTemplateAsync('hiddenBlock', params);
    return $(hiddenBlock);
}

function getCharacterBlock(item, id) {
    let this_avatar = default_avatar;
    if (item.avatar != 'none') {
        this_avatar = getThumbnailUrl('avatar', item.avatar);
    }
    const ownerHandles = Array.isArray(item.ownerHandles) && item.ownerHandles.length
        ? item.ownerHandles.filter(Boolean)
        : Array.isArray(item.data?.extensions?.aikobots?.owner_handles) && item.data.extensions.aikobots.owner_handles.length
            ? item.data.extensions.aikobots.owner_handles.filter(Boolean)
            : [item.ownerHandle || item.data?.extensions?.aikobots?.owner_handle].filter(Boolean);
    const isOwnedCharacter = Boolean(currentUser?.handle) && ownerHandles.includes(currentUser.handle);
    // Populate the template
    const template = $('#character_template .character_select').clone();
    template.attr({ 'data-chid': id, 'id': `CharID${id}` });
    template.find('img').attr('src', this_avatar).attr('alt', item.name);
    template.find('.avatar').attr('title', t`[Character] ${item.name}\nFile: ${item.avatar}`);
    template.find('.ch_name').text(item.name).attr('title', t`[Character] ${item.name}`);
    template.find('.ch_name').css('color', isOwnedCharacter ? 'var(--SmartThemeEmColor)' : '');
    if (power_user.show_card_avatar_urls) {
        template.find('.ch_avatar_url').text(item.avatar);
    }
    template.find('.ch_fav_icon').css('display', 'none');
    template.toggleClass('is_fav', item.fav || item.fav == 'true');
    template.toggleClass('has_owner_handle', Boolean(item.data?.extensions?.aikobots?.owner_handle));
    template.find('.ch_fav').val(item.fav);

    const isAssistant = item.avatar === getPermanentAssistantAvatar();
    if (!isAssistant) {
        template.find('.ch_assistant').remove();
    }

    const description = item.data?.creator_notes || '';
    if (description) {
        template.find('.ch_description').text(description);
    }
    else {
        template.find('.ch_description').hide();
    }

    const auxFieldName = power_user.aux_field || 'character_version';
    const auxFieldValue = (item.data && item.data[auxFieldName]) || '';
    if (auxFieldValue) {
        template.find('.character_version').text(auxFieldValue);
    }
    else {
        template.find('.character_version').hide();
    }

    // Display inline tags
    const tagsElement = template.find('.tags');
    printTagList(tagsElement, { forEntityOrKey: id, tagOptions: { isCharacterList: true } });

    // Add to the list
    return template;
}

/**
 * Prints the global character list, optionally doing a full refresh of the list
 * Use this function whenever the reprinting of the character list is the primary focus, otherwise using `printCharactersDebounced` is preferred for a cleaner, non-blocking experience.
 *
 * The printing will also always reprint all filter options of the global list, to keep them up to date.
 *
 * @param {boolean} fullRefresh - If true, the list is fully refreshed and the navigation is being reset
 */
export async function printCharacters(fullRefresh = false) {
    const printRenderId = ++characterPanelRenderId;
    let paginationCallbackRenderId = 0;
    const storageKey = 'Characters_PerPage';
    const listId = '#rm_print_characters_block';

    let currentScrollTop = $(listId).scrollTop();

    if (fullRefresh) {
        saveCharactersPage = 0;
        currentScrollTop = 0;
        await delay(1);
        if (printRenderId !== characterPanelRenderId) {
            return;
        }
    }

    // Before printing the personas, we check if we should enable/disable search sorting
    verifyCharactersSearchSortRule();

    // We are actually always reprinting filters, as it "doesn't hurt", and this way they are always up to date
    printTagFilters(tag_filter_type.character);
    printTagFilters(tag_filter_type.group_member);

    // We are also always reprinting the lists on character/group edit window, as these ones doesn't get updated otherwise
    applyTagsOnCharacterSelect();
    applyTagsOnGroupSelect();

    const entities = getEntitiesList({ doFilter: true });

    const pageSize = Number(accountStorage.getItem(storageKey)) || per_page_default;
    const sizeChangerOptions = [10, 25, 50, 100, 250, 500, 1000];
    $('#rm_print_characters_pagination').pagination({
        dataSource: entities,
        pageSize,
        pageRange: 1,
        pageNumber: saveCharactersPage || 1,
        position: 'top',
        showPageNumbers: false,
        showSizeChanger: true,
        prevText: '<',
        nextText: '>',
        formatNavigator: PAGINATION_TEMPLATE,
        formatSizeChanger: renderPaginationDropdown(pageSize, sizeChangerOptions),
        showNavigator: true,
        callback: async function (/** @type {Entity[]} */ data) {
            const renderId = ++paginationCallbackRenderId;
            const isCurrentRender = () =>
                printRenderId === characterPanelRenderId && renderId === paginationCallbackRenderId;
            try {
                if (!isCurrentRender()) {
                    return;
                }
                $(listId).empty();
                if (power_user.bogus_folders && isBogusFolderOpen()) {
                    if (!isCurrentRender()) {
                        return;
                    }
                    $(listId).append(getBackBlock());
                }
                if (!data.length) {
                    const emptyBlock = await getEmptyBlock();
                    if (!isCurrentRender()) {
                        return;
                    }
                    $(listId).append(emptyBlock);
                }
                let displayCount = 0;
                for (const i of data) {
                    if (!isCurrentRender()) {
                        return;
                    }
                    switch (i.type) {
                        case 'character':
                            $(listId).append(getCharacterBlock(i.item, i.id));
                            displayCount++;
                            break;
                        case 'group':
                            $(listId).append(getGroupBlock(i.item));
                            displayCount++;
                            break;
                        case 'tag':
                            $(listId).append(getTagBlock(i.item, i.entities, i.hidden, i.isUseless));
                            break;
                    }
                }

                const hidden = (characters.length + groups.length) - displayCount;
                if (hidden > 0 && entitiesFilter.hasAnyFilter()) {
                    const hiddenBlock = await getHiddenBlock(hidden);
                    if (!isCurrentRender()) {
                        return;
                    }
                    $(listId).append(hiddenBlock);
                }
                if (!isCurrentRender()) {
                    return;
                }
                localizePagination($('#rm_print_characters_pagination'));
                setCharacterPanelLoadState(data.length ? CHARACTER_PANEL_LOAD_STATE.LOADED : CHARACTER_PANEL_LOAD_STATE.EMPTY);

                eventSource.emit(event_types.CHARACTER_PAGE_LOADED);
            } catch (error) {
                if (!isCurrentRender()) {
                    return;
                }
                console.error('[Characters] Failed to render characters panel.', error);
                setCharacterPanelLoadState(CHARACTER_PANEL_LOAD_STATE.ERROR, {
                    title: t`Characters failed to render.`,
                    detail: error?.message || '',
                    replaceList: true,
                });
            }
        },
        afterSizeSelectorChange: function (e, size) {
            accountStorage.setItem(storageKey, e.target.value);
            paginationDropdownChangeHandler(e, size);
        },
        afterPaging: function (e) {
            saveCharactersPage = e;
        },
        afterRender: function () {
            $(listId).scrollTop(currentScrollTop);
        },
    });

    favsToHotswap();
    updatePersonaConnectionsAvatarList();
}

/** Checks the state of the current search, and adds/removes the search sorting option accordingly */
function verifyCharactersSearchSortRule() {
    const searchTerm = entitiesFilter.getFilterData(FILTER_TYPES.SEARCH);
    const searchOption = $('#character_sort_order option[data-field="search"]');
    const selector = $('#character_sort_order');
    const isHidden = searchOption.attr('hidden') !== undefined;

    // If we have a search term, we are displaying the sorting option for it
    if (searchTerm && isHidden) {
        searchOption.removeAttr('hidden');
        searchOption.prop('selected', true);
        flashHighlight(selector);
    }
    // If search got cleared, we make sure to hide the option and go back to the one before
    if (!searchTerm && !isHidden) {
        searchOption.attr('hidden', '');
        $(`#character_sort_order option[data-order="${power_user.sort_order}"][data-field="${power_user.sort_field}"]`).prop('selected', true);
    }
}

/** @typedef {object} Character - A character */
/** @typedef {object} Group - A group */

/**
 * @typedef {object} Entity - Object representing a display entity
 * @property {Character|Group|import('./scripts/tags.js').Tag|*} item - The item
 * @property {string|number} id - The id
 * @property {'character'|'group'|'tag'} type - The type of this entity (character, group, tag)
 * @property {Entity[]?} [entities=null] - An optional list of entities relevant for this item
 * @property {number?} [hidden=null] - An optional number representing how many hidden entities this entity contains
 * @property {boolean?} [isUseless=null] - Specifies if the entity is useless (not relevant, but should still be displayed for consistency) and should be displayed greyed out
 */

/**
 * Converts the given character to its entity representation
 *
 * @param {Character} character - The character
 * @param {string|number} id - The id of this character
 * @returns {Entity} The entity for this character
 */
export function characterToEntity(character, id) {
    return { item: character, id, type: 'character' };
}

/**
 * Converts the given group to its entity representation
 *
 * @param {Group} group - The group
 * @returns {Entity} The entity for this group
 */
export function groupToEntity(group) {
    return { item: group, id: group.id, type: 'group' };
}

/**
 * Converts the given tag to its entity representation
 *
 * @param {import('./scripts/tags.js').Tag} tag - The tag
 * @returns {Entity} The entity for this tag
 */
export function tagToEntity(tag) {
    return { item: structuredClone(tag), id: tag.id, type: 'tag', entities: [] };
}

/**
 * Builds the full list of all entities available
 *
 * They will be correctly marked and filtered.
 *
 * @param {object} param0 - Optional parameters
 * @param {boolean} [param0.doFilter] - Whether this entity list should already be filtered based on the global filters
 * @param {boolean} [param0.doSort] - Whether the entity list should be sorted when returned
 * @returns {Entity[]} All entities
 */
export function getEntitiesList({ doFilter = false, doSort = true } = {}) {
    let entities = [
        ...characters.map((item, index) => characterToEntity(item, index)),
        ...groups.map(item => groupToEntity(item)),
        ...(power_user.bogus_folders ? tags.filter(isBogusFolder).sort(compareTagsForSort).map(item => tagToEntity(item)) : []),
    ];

    // We need to do multiple filter runs in a specific order, otherwise different settings might override each other
    // and screw up tags and search filter, sub lists or similar.
    // The specific filters are written inside the "filterByTagState" method and its different parameters.
    // Generally what we do is the following:
    //   1. First swipe over the list to remove the most obvious things
    //   2. Build sub entity lists for all folders, filtering them similarly to the second swipe
    //   3. We do the last run, where global filters are applied, and the search filters last

    // First run filters, that will hide what should never be displayed
    if (doFilter) {
        entities = filterByTagState(entities);
    }

    // Run over all entities between first and second filter to save some states
    for (const entity of entities) {
        // For folders, we remember the sub entities so they can be displayed later, even if they might be filtered
        // Those sub entities should be filtered and have the search filters applied too
        if (entity.type === 'tag') {
            let subEntities = filterByTagState(entities, { subForEntity: entity, filterHidden: false });
            const subCount = subEntities.length;
            subEntities = filterByTagState(entities, { subForEntity: entity });
            if (doFilter) {
                // sub entities filter "hacked" because folder filter should not be applied there, so even in "only folders" mode characters show up
                subEntities = entitiesFilter.applyFilters(subEntities, { clearScoreCache: false, tempOverrides: { [FILTER_TYPES.FOLDER]: FILTER_STATES.UNDEFINED }, clearFuzzySearchCaches: false });
            }
            if (doSort) {
                sortEntitiesList(subEntities, false);
            }
            entity.entities = subEntities;
            entity.hidden = subCount - subEntities.length;
        }
    }

    // Second run filters, hiding whatever should be filtered later
    if (doFilter) {
        const beforeFinalEntities = filterByTagState(entities, { globalDisplayFilters: true });
        entities = entitiesFilter.applyFilters(beforeFinalEntities, { clearFuzzySearchCaches: false });

        // Magic for folder filter. If that one is enabled, and no folders are display anymore, we remove that filter to actually show the characters.
        if (isFilterState(entitiesFilter.getFilterData(FILTER_TYPES.FOLDER), FILTER_STATES.SELECTED) && entities.filter(x => x.type == 'tag').length == 0) {
            entities = entitiesFilter.applyFilters(beforeFinalEntities, { tempOverrides: { [FILTER_TYPES.FOLDER]: FILTER_STATES.UNDEFINED }, clearFuzzySearchCaches: false });
        }
    }

    // Final step, updating some properties after the last filter run
    const nonTagEntitiesCount = entities.filter(entity => entity.type !== 'tag').length;
    for (const entity of entities) {
        if (entity.type === 'tag') {
            if (entity.entities?.length == nonTagEntitiesCount) entity.isUseless = true;
        }
    }

    // Sort before returning if requested
    if (doSort) {
        sortEntitiesList(entities, false);
    }
    entitiesFilter.clearFuzzySearchCaches();
    return entities;
}

export async function getOneCharacter(avatarUrl) {
    const response = await fetch('/api/characters/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            avatar_url: avatarUrl,
        }),
    });

    if (response.ok) {
        const getData = await response.json();
        getData['name'] = DOMPurify.sanitize(getData['name']);
        getData['chat'] = String(getData['chat']);

        const indexOf = characters.findIndex(x => x.avatar === avatarUrl);

        if (indexOf !== -1) {
            characters[indexOf] = getData;
        } else {
            toastr.error(t`Character ${avatarUrl} not found in the list`, t`Error`, { timeOut: 5000, preventDuplicates: true });
        }
    }
}

export async function persistCharacterFavorite(avatarUrl, value, { sharedCharacterKey = '' } = {}) {
    const response = await fetch('/api/favorites/set', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            entityType: 'character',
            avatar: avatarUrl,
            sharedCharacterKey,
            value,
        }),
    });

    if (!response.ok) {
        let errorMessage = '';
        try {
            const errorData = await response.json();
            errorMessage = errorData?.error || errorData?.message || '';
        } catch {
            errorMessage = '';
        }

        toastr.error(errorMessage || t`Character favorite could not be updated.`);
        return false;
    }

    const character = characters.find(entry => entry.avatar === avatarUrl);
    if (character) {
        character.fav = value;
        character.data = character.data || {};
        character.data.extensions = character.data.extensions || {};
        character.data.extensions.fav = value;
    }

    return true;
}

function getCharacterSource(chId = this_chid) {
    const character = characters[chId];

    if (!character) {
        return '';
    }

    const chubId = characters[chId]?.data?.extensions?.chub?.full_path;

    if (chubId) {
        return `https://chub.ai/characters/${chubId}`;
    }

    const pygmalionId = characters[chId]?.data?.extensions?.pygmalion_id;

    if (pygmalionId) {
        return `https://pygmalion.chat/${pygmalionId}`;
    }

    const githubRepo = characters[chId]?.data?.extensions?.github_repo;

    if (githubRepo) {
        return `https://github.com/${githubRepo}`;
    }

    const sourceUrl = characters[chId]?.data?.extensions?.source_url;

    if (sourceUrl) {
        return sourceUrl;
    }

    const risuId = characters[chId]?.data?.extensions?.risuai?.source;

    if (Array.isArray(risuId) && risuId.length && typeof risuId[0] === 'string' && risuId[0].startsWith('risurealm:')) {
        const realmId = risuId[0].split(':')[1];
        return `https://realm.risuai.net/character/${realmId}`;
    }

    const perchanceSlug = characters[chId]?.data?.extensions?.perchance_data?.slug;

    if (perchanceSlug) {
        return `https://perchance.org/ai-character-chat?data=${perchanceSlug}`;
    }

    return '';
}

export async function getCharacters() {
    const requestId = ++charactersLoadRequestId;
    const startedAt = performance.now();
    const charactersBlock = $('#rm_print_characters_block');
    const listHasContent = charactersBlock.children().length > 0;
    const currentLoadState = charactersBlock.attr('data-load-state');
    const shouldReplaceWithLoading = !listHasContent
        || currentLoadState === CHARACTER_PANEL_LOAD_STATE.ERROR
        || currentLoadState === CHARACTER_PANEL_LOAD_STATE.EMPTY
        || currentLoadState === CHARACTER_PANEL_LOAD_STATE.LOADING;
    setCharacterPanelLoadState(CHARACTER_PANEL_LOAD_STATE.LOADING, {
        title: t`Loading characters...`,
        replaceList: shouldReplaceWithLoading,
    });

    try {
        const response = await fetch('/api/characters/all', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({}),
        });
        const serverRequestId = response.headers.get('x-aikobots-character-request') || '';
        const serverInstanceId = response.headers.get('x-aikobots-character-instance') || '';

        if (requestId !== charactersLoadRequestId) {
            console.debug('[Characters] Ignoring stale characters response.', { requestId, serverRequestId, serverInstanceId });
            return;
        }

        if (!response.ok) {
            const errorData = await readCharacterLoadError(response);
            const status = `${response.status} ${response.statusText}`.trim();
            console.error('[Characters] Failed to fetch characters.', {
                status,
                serverRequestId,
                serverInstanceId,
                error: errorData,
            });
            setCharacterPanelLoadState(CHARACTER_PANEL_LOAD_STATE.ERROR, {
                title: t`Characters failed to load.`,
                detail: status,
                replaceList: true,
            });
            if (errorData?.overflow) {
                await Popup.show.text(t`Character data length limit reached`, t`To resolve this, set "performance.lazyLoadCharacters" to "true" in config.yaml and restart the server.`);
            }
            return;
        }

        const getData = await response.json();
        if (!Array.isArray(getData)) {
            throw new Error(`Unexpected characters response shape: ${typeof getData}`);
        }

        const previousAvatar = this_chid !== undefined ? characters[this_chid]?.avatar : null;
        const nextCharacters = [];
        for (let i = 0; i < getData.length; i++) {
            const character = getData[i];
            if (!character || typeof character !== 'object') {
                throw new Error(`Invalid character entry at index ${i}`);
            }

            character['name'] = DOMPurify.sanitize(character['name']);

            // For dropped-in cards
            if (!character['chat']) {
                character['chat'] = `${character['name']} - ${humanizedDateTime()}`;
            }

            character['chat'] = String(character['chat']);
            nextCharacters[i] = character;
        }

        if (requestId !== charactersLoadRequestId) {
            console.debug('[Characters] Ignoring stale parsed characters response.', { requestId, serverRequestId, serverInstanceId });
            return;
        }

        characters.splice(0, characters.length, ...nextCharacters);

        if (previousAvatar) {
            const newCharacterId = characters.findIndex(x => x.avatar === previousAvatar);
            if (newCharacterId >= 0) {
                setCharacterId(newCharacterId);
                await selectCharacterById(newCharacterId, { switchMenu: false });
            } else {
                await Popup.show.text(t`ERROR: The active character is no longer available.`, t`The page will be refreshed to prevent data loss. Press "OK" to continue.`);
                if (!isActiveSessionLocked) return location.reload();
                return;
            }
        }

        try {
            await getGroups();
        } catch (error) {
            console.error('[Characters] Failed to fetch groups while refreshing characters panel.', error);
        }

        if (requestId !== charactersLoadRequestId) {
            console.debug('[Characters] Ignoring stale characters render request.', { requestId, serverRequestId, serverInstanceId });
            return;
        }

        await printCharacters(true);
        console.debug('[Characters] Characters data loaded; render scheduled.', {
            requestId,
            serverRequestId,
            serverInstanceId,
            characters: characters.length,
            elapsedMs: Math.round(performance.now() - startedAt),
        });
    } catch (error) {
        if (requestId !== charactersLoadRequestId) {
            console.debug('[Characters] Ignoring stale characters load error.', { requestId, error });
            return;
        }

        console.error('[Characters] Characters load failed before render.', error);
        setCharacterPanelLoadState(CHARACTER_PANEL_LOAD_STATE.ERROR, {
            title: t`Characters failed to load.`,
            detail: error?.message || '',
            replaceList: true,
        });
    }
}

async function readCharacterLoadError(response) {
    try {
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
            return await response.json();
        }
        return { message: await response.text() };
    } catch (error) {
        return { message: error?.message || 'Unable to read error response.' };
    }
}

async function getCharacterChatDeleteRevisionFields(avatarUrl, chatfile) {
    const normalizedChatFile = normalizeTopChatFileName(chatfile);
    const isActiveChat = !selected_group
        && String(characters[this_chid]?.avatar || '') === String(avatarUrl || '')
        && String(characters[this_chid]?.chat || '') === normalizedChatFile;

    if (isActiveChat) {
        if (!isChatSynchronized()) {
            blockMessageEditNavigation();
            throw new Error('Chat recovery pending');
        }
        return {
            base_revision: getChatSaveRevision(),
            save_session_id: getChatSaveSessionId(),
        };
    }

    const response = await fetch('/api/chats/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            file_name: normalizedChatFile,
            avatar_url: avatarUrl,
            chunked: true,
            count: 1,
        }),
        cache: 'no-cache',
    });

    if (!response.ok) {
        throw new Error('Could not read chat revision before delete.');
    }

    const payload = await response.json();
    const revision = Number(payload?.header?.chat_revision ?? payload?.chat_revision);
    if (!Number.isInteger(revision) || revision < 0) {
        throw new Error('Chat revision missing before delete.');
    }

    return {
        base_revision: revision,
        save_session_id: getChatSaveSessionId(),
    };
}

function reportCharacterChatDeleteRevisionError(error) {
    toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Chat could not be deleted`);
    console.error('Failed to read chat revision before deleting character chat.', error);
}

/**
 * Deletes a character chat and optionally requires a fresh server-side recovery backup.
 * @param {string} chatfile Chat file name
 * @param {{backupBeforeDelete?:boolean}} options Delete options
 * @returns {Promise<boolean>} Whether the chat was deleted
 */
async function delChat(chatfile, { backupBeforeDelete = false } = {}) {
    const avatarUrl = characters[this_chid].avatar;
    let revisionFields;
    try {
        revisionFields = await getCharacterChatDeleteRevisionFields(avatarUrl, chatfile);
    } catch (error) {
        reportCharacterChatDeleteRevisionError(error);
        return false;
    }

    const response = await fetch('/api/chats/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            chatfile: chatfile,
            avatar_url: avatarUrl,
            backup_before_delete: backupBeforeDelete,
            ...revisionFields,
        }),
    });
    if (response.ok === true) {
        // choose another chat if current was deleted
        const name = normalizeTopChatFileName(chatfile);
        removeChatWorkspaceTabByIdentity({ ownerType: 'character', ownerId: avatarUrl, chatId: name });
        if (name === characters[this_chid].chat) {
            characters[this_chid].chat = '';
            $('#selected_chat_pole').val('');
            chat_metadata = {};
            if (power_user.delete_current_chat_to_welcome) {
                const replacementChatName = await getReplacementCharacterChatName(String(this_chid));
                await updateRemoteChatName(String(this_chid), replacementChatName);
                await closeCurrentChat();
            } else {
                const replaced = await replaceCurrentChat();
                if (!replaced) {
                    await closeCurrentChat();
                }
            }
        }
        await eventSource.emit(event_types.CHAT_DELETED, name);
        return true;
    }

    toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Chat could not be deleted`);
    console.error('Character chat could not be deleted', response);
    return false;
}

/**
 * Deletes a character chat by its name.
 * @param {string} characterId Character ID to delete chat for
 * @param {string} fileName Name of the chat file to delete (without .jsonl extension)
 * @returns {Promise<void>} A promise that resolves when the chat is deleted.
 */
export async function deleteCharacterChatByName(characterId, fileName) {
    // Make sure all the data is loaded.
    await unshallowCharacter(characterId);

    /** @type {import('./scripts/char-data.js').v1CharData} */
    const character = characters[characterId];
    if (!character) {
        console.warn(`Character with ID ${characterId} not found.`);
        return;
    }

    if (!selected_group && String(this_chid) === String(characterId)) {
        await delChat(fileName);
        return;
    }

    let revisionFields;
    try {
        revisionFields = await getCharacterChatDeleteRevisionFields(character.avatar, fileName);
    } catch (error) {
        reportCharacterChatDeleteRevisionError(error);
        return;
    }

    const response = await fetch('/api/chats/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            chatfile: fileName,
            avatar_url: character.avatar,
            ...revisionFields,
        }),
    });

    if (!response.ok) {
        console.error('Failed to delete chat for character.');
        return;
    }

    removeChatWorkspaceTabByIdentity({
        ownerType: 'character',
        ownerId: character.avatar,
        chatId: normalizeTopChatFileName(fileName),
    });

    if (normalizeTopChatFileName(fileName) === character.chat) {
        const chatsResponse = await fetch('/api/characters/chats', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatar_url: character.avatar }),
        });
        const chats = Object.values(await chatsResponse.json());
        chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));
        const newChatName = chats.length && typeof chats[0] === 'object' ? normalizeTopChatFileName(chats[0].file_name) : `${character.name} - ${humanizedDateTime()}`;
        await updateRemoteChatName(characterId, newChatName);
    }

    await eventSource.emit(event_types.CHAT_DELETED, fileName);
}

async function getReplacementCharacterChatName(characterId) {
    const character = characters[characterId];
    if (!character) {
        return `${name2} - ${humanizedDateTime()}`;
    }

    const chatsResponse = await fetch('/api/characters/chats', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ avatar_url: character.avatar }),
    });

    if (!chatsResponse.ok) {
        return `${character.name} - ${humanizedDateTime()}`;
    }

    const chats = Object.values(await chatsResponse.json());
    chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));

    return chats.length && typeof chats[0] === 'object'
        ? normalizeTopChatFileName(chats[0].file_name)
        : `${character.name} - ${humanizedDateTime()}`;
}

export async function replaceCurrentChat() {
    if (this_chid === undefined || !characters[this_chid]) {
        return false;
    }

    await clearChat();
    chat.length = 0;

    const replacementChatName = await getReplacementCharacterChatName(String(this_chid));
    if (!replacementChatName) {
        return false;
    }

    try {
        await updateRemoteChatName(String(this_chid), replacementChatName);
        $('#selected_chat_pole').val(replacementChatName);
        await getChat();
        return Boolean(normalizeTopChatFileName(getCurrentChatId()));
    } catch (error) {
        console.error('Failed to replace current chat', error);
        return false;
    }
}

function resetChatLoadState() {
    chatLoadState = getDefaultChatLoadState();
}

export function setCurrentChatStorageMode(storageMode) {
    chatLoadState.storageMode = String(storageMode || 'unknown');
}

function getNormalizedLongChatHandling() {
    return normalizeLongChatHandlingSettings(power_user);
}

export function getConfiguredLongChatDisplayCount() {
    const { displayCount } = getNormalizedLongChatHandling();
    return Math.max(LONG_CHAT_DISPLAY_MIN, displayCount);
}

/**
 * Gets the UI-safe first chat window size before background tail hydration continues.
 * @returns {number} Initial chat load count
 */
export function getInitialChatDisplayCount() {
    const { initialLoadCount } = getNormalizedLongChatHandling();
    return initialLoadCount;
}

export function getConfiguredLongChatBufferMax() {
    const displayCount = getConfiguredLongChatDisplayCount();
    return Math.max(displayCount, Math.min(LONG_CHAT_PREFETCH_MAX, displayCount * LONG_CHAT_PREFETCH_MULTIPLIER));
}

function mergeLoadedRange(startId, endId) {
    const nextRange = { start: startId, end: endId };
    const ranges = [...chatLoadState.loadedRanges, nextRange].sort((a, b) => a.start - b.start);
    const merged = [];

    for (const range of ranges) {
        const lastRange = merged.at(-1);
        if (!lastRange || range.start > lastRange.end + 1) {
            merged.push({ ...range });
            continue;
        }

        lastRange.end = Math.max(lastRange.end, range.end);
    }

    chatLoadState.loadedRanges = merged;
}

function replaceLoadedRanges(ranges) {
    chatLoadState.loadedRanges = [];
    for (const range of ranges) {
        mergeLoadedRange(range.start, range.end);
    }
}

/** Remaps sparse loaded ranges after deleting one logical message id. */
function remapLoadedRangesAfterMessageDeletion(deletedId) {
    if (isChatFullyHydrated()) {
        return;
    }

    const deleted = Number(deletedId);
    if (!Number.isInteger(deleted) || deleted < 0 || !chatLoadState.loadedRanges.length) {
        return;
    }

    const maxEnd = getTotalChatMessages() - 1;
    const remappedRanges = [];

    for (const range of chatLoadState.loadedRanges) {
        const start = Number(range?.start);
        const end = Number(range?.end);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
            continue;
        }

        let nextStart = start;
        let nextEnd = end;

        if (start > deleted) {
            nextStart = start - 1;
            nextEnd = end - 1;
        } else if (end >= deleted) {
            nextEnd = end - 1;
        }

        if (nextEnd < nextStart) {
            continue;
        }

        if (maxEnd < 0) {
            continue;
        }

        nextStart = clamp(nextStart, 0, maxEnd);
        nextEnd = clamp(nextEnd, 0, maxEnd);
        if (nextStart <= nextEnd) {
            remappedRanges.push({ start: nextStart, end: nextEnd });
        }
    }

    replaceLoadedRanges(remappedRanges);
}

/** Remaps sparse loaded ranges after inserting one logical message id. */
function remapLoadedRangesAfterMessageInsertion(insertedId) {
    if (isChatFullyHydrated()) {
        return;
    }

    const inserted = Number(insertedId);
    if (!Number.isInteger(inserted) || inserted < 0 || !chatLoadState.loadedRanges.length) {
        return;
    }

    const remappedRanges = [];

    for (const range of chatLoadState.loadedRanges) {
        const start = Number(range?.start);
        const end = Number(range?.end);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
            continue;
        }

        if (start > inserted) {
            remappedRanges.push({ start: start + 1, end: end + 1 });
        } else if (end >= inserted - 1) {
            remappedRanges.push({ start, end: end + 1 });
        } else {
            remappedRanges.push({ start, end });
        }
    }

    replaceLoadedRanges(remappedRanges);
}

/** Clips sparse loaded ranges after deleting a suffix of the logical chat. */
function clipLoadedRangesToCurrentChatLength() {
    if (isChatFullyHydrated()) {
        return;
    }

    const maxEnd = getTotalChatMessages() - 1;
    if (maxEnd < 0) {
        chatLoadState.loadedRanges = [];
        return;
    }

    const clippedRanges = [];
    for (const range of chatLoadState.loadedRanges) {
        const start = Number(range?.start);
        const end = Number(range?.end);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || start > maxEnd) {
            continue;
        }

        clippedRanges.push({ start, end: Math.min(end, maxEnd) });
    }

    replaceLoadedRanges(clippedRanges);
}

function getContiguousLoadedTailStartId() {
    const totalMessages = getTotalChatMessages();
    if (totalMessages <= 0) {
        return 0;
    }

    const tailEndId = totalMessages - 1;
    const tailRange = chatLoadState.loadedRanges.find(range => Number(range?.start) <= tailEndId && Number(range?.end) >= tailEndId);
    if (!tailRange) {
        return totalMessages;
    }

    return clamp(Number(tailRange.start), 0, totalMessages);
}

function markChatRangeLoaded(startId, endId = startId) {
    const start = Number(startId);
    const end = Number(endId);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
        return;
    }

    mergeLoadedRange(start, Math.min(end, Math.max(0, getTotalChatMessages() - 1)));
    syncPartialChatStateAfterMutation();
}

/** Records the ephemeral message that must not become authoritative before SQLite read-back. */
function markPendingStreamingSqliteMutation(messageId, message) {
    if (!currentChatFileNameLooksSqlite()) {
        return;
    }

    const normalizedMessageId = Number(messageId);
    const messageUuid = message?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0 || !messageUuid) {
        return;
    }

    let resolveSettled;
    const settled = new Promise(resolve => {
        resolveSettled = resolve;
    });
    pendingStreamingSqliteMutation = {
        messageId: normalizedMessageId,
        messageUuid,
        settled,
        resolveSettled,
    };
}

/** Returns whether a streamed SQLite mutation is still awaiting persistence or read-back. */
function isPendingStreamingSqliteMutationActive() {
    if (!currentChatFileNameLooksSqlite() || !pendingStreamingSqliteMutation) {
        return false;
    }

    const message = chat[pendingStreamingSqliteMutation.messageId];
    return message?.[AIKOBOTS_MESSAGE_UUID_KEY] === pendingStreamingSqliteMutation.messageUuid;
}

/** Settles the streaming mutation gate and resumes deferred saves only after verified success. */
function clearPendingStreamingSqliteMutation(message, { result = CHAT_SAVE_RESULT.SAVED } = {}) {
    if (!pendingStreamingSqliteMutation) {
        return;
    }

    const messageUuid = message?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (!messageUuid || pendingStreamingSqliteMutation.messageUuid === messageUuid) {
        const { resolveSettled } = pendingStreamingSqliteMutation;
        pendingStreamingSqliteMutation = null;
        resolveSettled(result);
        setTimeout(resumeChatRecovery, 0);
        if (result === CHAT_SAVE_RESULT.SAVED) {
            resumeChatSaveAfterStreamingMutation();
        }
    }
}

/** Waits for the active streamed SQLite mutation and canonical read-back, if any. */
async function waitForPendingStreamingSqliteMutation() {
    const pendingMutation = isPendingStreamingSqliteMutationActive()
        ? pendingStreamingSqliteMutation
        : null;
    return await pendingMutation?.settled;
}

export function getTotalChatMessages() {
    return chat.length;
}

export function isChatFullyHydrated() {
    return chatLoadState.isHydrated === true;
}

export function isChatMessageLoaded(messageId) {
    const normalizedMessageId = Number(messageId);
    if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0 || normalizedMessageId >= getTotalChatMessages()) {
        return false;
    }

    if (isChatFullyHydrated()) {
        return true;
    }

    return chatLoadState.loadedRanges.some(range => normalizedMessageId >= range.start && normalizedMessageId <= range.end);
}

export function isHistoricalChatMessage(messageId) {
    return !isChatMessageLoaded(messageId);
}

function syncPartialChatStateAfterMutation() {
    if (isChatFullyHydrated()) {
        return;
    }

    chatLoadState.tailEndId = Math.max(-1, getTotalChatMessages() - 1);
    chatLoadState.tailStartId = getContiguousLoadedTailStartId();
    chatLoadState.headCount = chatLoadState.tailStartId;
    chatLoadState.tailCount = Math.max(0, getTotalChatMessages() - chatLoadState.tailStartId);
}

function syncPartialChatRangeStateAfterMutation() {
    syncPartialChatStateAfterMutation();
}

function getDenseChatMessages(startId, endId) {
    const messages = [];

    for (let i = startId; i <= endId; i++) {
        if (chat[i]) {
            messages.push(chat[i]);
        }
    }

    return messages;
}

function omitTransientChatKeys(source, keys) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        return source;
    }

    let sanitized = null;
    for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) {
            continue;
        }

        sanitized ??= { ...source };
        delete sanitized[key];
    }

    return sanitized ?? source;
}

function sanitizeChatMetadataForSave(metadata) {
    return omitTransientChatKeys(metadata, CHAT_SAVE_METADATA_STRIP_KEYS);
}

function sanitizeChatExtraForSave(extra) {
    return omitTransientChatKeys(extra, CHAT_SAVE_EXTRA_STRIP_KEYS);
}

function sanitizeChatExtraForSwipeInfo(extra) {
    return omitTransientChatKeys(extra, CHAT_SWIPE_INFO_EXTRA_STRIP_KEYS);
}

function sanitizeChatMessageForSave(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
        return message;
    }

    const sanitizedExtra = sanitizeChatExtraForSave(message.extra);
    let sanitizedSwipeInfo = message.swipe_info;

    if (Array.isArray(message.swipe_info)) {
        let swipeInfoChanged = false;
        const nextSwipeInfo = message.swipe_info.map((swipeInfo) => {
            if (!swipeInfo || typeof swipeInfo !== 'object' || Array.isArray(swipeInfo)) {
                return swipeInfo;
            }

            const sanitizedSwipeExtra = sanitizeChatExtraForSave(swipeInfo.extra);
            if (sanitizedSwipeExtra === swipeInfo.extra) {
                return swipeInfo;
            }

            swipeInfoChanged = true;
            return {
                ...swipeInfo,
                extra: sanitizedSwipeExtra,
            };
        });

        if (swipeInfoChanged) {
            sanitizedSwipeInfo = nextSwipeInfo;
        }
    }

    if (sanitizedExtra === message.extra && sanitizedSwipeInfo === message.swipe_info) {
        return message;
    }

    return {
        ...message,
        ...(sanitizedExtra !== message.extra ? { extra: sanitizedExtra } : {}),
        ...(sanitizedSwipeInfo !== message.swipe_info ? { swipe_info: sanitizedSwipeInfo } : {}),
    };
}

function createSwipeInfoExtra(extra, { includeReasoning = true } = {}) {
    const swipeInfoExtra = { ...(sanitizeChatExtraForSwipeInfo(extra) ?? {}) };

    if (!includeReasoning) {
        delete swipeInfoExtra.token_count;
        delete swipeInfoExtra.reasoning;
        delete swipeInfoExtra.reasoning_duration;
    }

    return swipeInfoExtra;
}

/**
 * Updates swipe metadata from the active message while preserving swipe-only imported fields.
 * @param {object} existingSwipeExtra Existing selected-swipe metadata.
 * @param {object} messageExtra Active message metadata to synchronize.
 * @param {object} [options] Options forwarded to swipe metadata filtering.
 * @returns {object} Synchronized swipe metadata.
 */
function synchronizeSwipeInfoExtra(existingSwipeExtra, messageExtra, options = {}) {
    return {
        ...(existingSwipeExtra && typeof existingSwipeExtra === 'object' && !Array.isArray(existingSwipeExtra)
            ? structuredClone(existingSwipeExtra)
            : {}),
        ...createSwipeInfoExtra(messageExtra, options),
    };
}

/**
 * Applies the selected swipe metadata while preserving message-only UI and imported fields.
 * @param {object} messageExtra Existing active message metadata.
 * @param {object} selectedSwipeExtra Selected-swipe metadata to apply.
 * @returns {object} Synchronized active message metadata.
 */
function synchronizeMessageExtra(messageExtra, selectedSwipeExtra) {
    return {
        ...(messageExtra && typeof messageExtra === 'object' && !Array.isArray(messageExtra)
            ? structuredClone(messageExtra)
            : {}),
        ...(selectedSwipeExtra && typeof selectedSwipeExtra === 'object' && !Array.isArray(selectedSwipeExtra)
            ? structuredClone(selectedSwipeExtra)
            : {}),
    };
}

function normalizeTimedWorldInfoState(timedWorldInfo) {
    if (!timedWorldInfo || typeof timedWorldInfo !== 'object' || Array.isArray(timedWorldInfo)) {
        return null;
    }

    const state = structuredClone(timedWorldInfo);
    for (const type of ['sticky', 'cooldown']) {
        if (!state[type] || typeof state[type] !== 'object' || Array.isArray(state[type])) {
            state[type] = {};
        }
    }

    return state;
}

function createTimedWorldInfoCheckpoint(messageId, timedWorldInfo) {
    const state = normalizeTimedWorldInfoState(timedWorldInfo);
    if (!state) {
        return null;
    }

    return {
        version: TIMED_WORLD_INFO_CHECKPOINT_VERSION,
        messageId: Number(messageId),
        timedWorldInfo: state,
    };
}

function getTimedWorldInfoCheckpointFromExtra(extra, messageId) {
    const checkpoint = extra?.[TIMED_WORLD_INFO_CHECKPOINT_KEY];
    if (!checkpoint || typeof checkpoint !== 'object' || Array.isArray(checkpoint)) {
        return null;
    }

    if (Number(checkpoint.version) !== TIMED_WORLD_INFO_CHECKPOINT_VERSION) {
        return null;
    }

    if (Number(checkpoint.messageId) !== Number(messageId)) {
        return null;
    }

    return normalizeTimedWorldInfoState(checkpoint.timedWorldInfo);
}

function getActiveSwipeExtra(message) {
    if (!message || typeof message !== 'object' || !Array.isArray(message.swipe_info)) {
        return null;
    }

    const swipeId = Number(message.swipe_id);
    if (!Number.isInteger(swipeId) || swipeId < 0) {
        return null;
    }

    const swipeExtra = message.swipe_info[swipeId]?.extra;
    return swipeExtra && typeof swipeExtra === 'object' && !Array.isArray(swipeExtra)
        ? swipeExtra
        : null;
}

function getTimedWorldInfoCheckpointFromMessage(message, messageId) {
    const swipeCheckpoint = getTimedWorldInfoCheckpointFromExtra(getActiveSwipeExtra(message), messageId);
    if (swipeCheckpoint) {
        return swipeCheckpoint;
    }

    return getTimedWorldInfoCheckpointFromExtra(message?.extra, messageId);
}

function getContiguousChatMessagesForSave(startId, endId) {
    const start = Number(startId);
    const end = Number(endId);

    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start - 1) {
        return null;
    }

    const messages = [];
    for (let messageId = start; messageId <= end; messageId++) {
        const message = chat[messageId];
        if (!message || typeof message !== 'object') {
            return null;
        }

        messages.push(message);
    }

    return messages;
}

function getContiguousLoadedChatRangeForSave({ includeHydrated = false } = {}) {
    if (isChatFullyHydrated()) {
        if (!includeHydrated) {
            return null;
        }

        const totalMessages = getTotalChatMessages();
        if (totalMessages <= 0) {
            return null;
        }

        const messages = getContiguousChatMessagesForSave(0, totalMessages - 1);
        return messages ? { start: 0, messages } : null;
    }

    if (!chatLoadState.loadedRanges.length) {
        return null;
    }

    const expectedEnd = getTotalChatMessages() - 1;
    const tailRange = chatLoadState.loadedRanges.find(range => Number(range?.end) === expectedEnd);
    if (!tailRange) {
        return null;
    }

    const start = Number(tailRange.start);
    const end = Number(tailRange.end);

    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end !== expectedEnd || start > end) {
        return null;
    }

    const messages = [];
    for (let messageId = start; messageId <= end; messageId++) {
        if (!chat[messageId]) {
            return null;
        }

        messages.push(chat[messageId]);
    }

    return { start, messages };
}

/**
 * Prepares the active chat array for a safe full or partial save.
 * @param {object} [options] Save payload options.
 * @param {object|null} [options.header] Optional direct-chat header to prepend.
 * @param {number|undefined} [options.endId] Optional final message id for full/hydrated saves.
 * @param {boolean} [options.allowPartialSave] Allow explicit loaded-range saves when the active chat is not hydrated.
 * @param {{start:number,end:number}|null} [options.forceLoadedRange] Explicit loaded range to save.
 * @param {boolean} [options.requireLoadedRange] Require an explicit loaded-range save.
 * @returns {Promise<object>} Save payload metadata and messages, or a failure descriptor.
 */
export async function prepareCurrentChatSavePayload({ header = null, endId = undefined, allowPartialSave = true, forceLoadedRange = null, requireLoadedRange = false } = {}) {
    let trimmedChat = [];
    let saveMode = undefined;
    let loadedRangeStart = undefined;

    const useLoadedRangeSave = (loadedRange) => {
        loadedRangeStart = loadedRange.start;
        trimmedChat = loadedRange.messages;
        saveMode = 'loaded_range';
    };

    if (forceLoadedRange) {
        const requestedStart = Number(forceLoadedRange.start);
        const requestedEnd = Number(forceLoadedRange.end);
        if (!allowPartialSave || endId !== undefined || !Number.isInteger(requestedStart) || !Number.isInteger(requestedEnd) || requestedStart < 0 || requestedEnd < requestedStart) {
            return {
                ok: false,
                reason: 'loaded_range_required',
                message: t`Loaded-range save is not available for this chat state. Reload the chat and then click Force Push Chat to Server.`,
                title: t`Chat push blocked`,
            };
        }

        const loadedRangeContainer = getAvailableLoadedChatRangesForSave({ includeHydrated: true })
            .find(range => range.start <= requestedStart && range.end >= requestedEnd);
        const messages = loadedRangeContainer ? getContiguousChatMessagesForSave(requestedStart, requestedEnd) : null;
        if (!messages) {
            return {
                ok: false,
                reason: 'loaded_range_not_contiguous',
                message: t`The selected loaded message range is no longer available. Reload the chat and then click Force Push Chat to Server.`,
                title: t`Chat push blocked`,
            };
        }

        useLoadedRangeSave({ start: requestedStart, messages });
    } else if (!allowPartialSave && !isChatFullyHydrated()) {
        return {
            ok: false,
            reason: 'full_save_requires_hydration',
            message: t`Load the full chat before saving it as a complete replacement.`,
            title: t`Chat save blocked`,
        };
    } else if (allowPartialSave && currentChatFileNameLooksSqlite() && endId === undefined) {
        const loadedRange = getContiguousLoadedChatRangeForSave({ includeHydrated: true });
        if (!loadedRange) {
            return {
                ok: false,
                reason: 'loaded_range_not_contiguous',
                message: t`Loaded chat messages are not contiguous. Reload the chat and then click Force Push Chat to Server.`,
                title: t`Chat push blocked`,
            };
        }

        useLoadedRangeSave(loadedRange);
    } else if (allowPartialSave && !isChatFullyHydrated() && endId === undefined) {
        const loadedRange = getContiguousLoadedChatRangeForSave();
        if (!loadedRange) {
            return {
                ok: false,
                reason: 'loaded_range_not_contiguous',
                message: t`Loaded chat messages are not contiguous. Reload the chat and then click Force Push Chat to Server.`,
                title: t`Chat push blocked`,
            };
        }

        useLoadedRangeSave(loadedRange);
    } else {
        if (requireLoadedRange) {
            return {
                ok: false,
                reason: 'loaded_range_required',
                message: t`Loaded-range save is not available for this chat state. Reload the chat and then click Force Push Chat to Server.`,
                title: t`Chat push blocked`,
            };
        }

        const normalizedEndId = endId === undefined
            ? getTotalChatMessages() - 1
            : Math.min(endId, getTotalChatMessages() - 1);
        trimmedChat = getDenseChatMessages(0, normalizedEndId);
    }

    const firstMessageId = loadedRangeStart ?? 0;
    for (let index = 0; index < trimmedChat.length; index++) {
        const messageId = firstMessageId + index;
        const validation = validateMessageSwipeState(trimmedChat[index], {
            allowMesMismatch: messageId === 0,
            allowMetadataMismatch: messageId === 0,
            messageRelativeIndex: index,
            logicalChatIndex: messageId,
        });
        if (!validation.ok) {
            console.error('Refusing to save an inconsistent message swipe state.', {
                messageId,
                messageUuid: trimmedChat[index]?.[AIKOBOTS_MESSAGE_UUID_KEY] ?? null,
                reason: validation.reason,
                fatalMismatches: validation.fatalMismatches,
            });
            return {
                ok: false,
                reason: validation.reason,
                message: t`Message swipe data became inconsistent. Reload the chat before saving again.`,
                title: t`Chat save blocked`,
            };
        }
    }

    const sanitizedMessages = trimmedChat.map(sanitizeChatMessageForSave);
    return {
        ok: true,
        chat: header ? [header, ...sanitizedMessages] : sanitizedMessages,
        messages: sanitizedMessages,
        saveMode,
        fullChat: saveMode === undefined,
        loadedRangeStart,
        loadedRangeEnd: loadedRangeStart === undefined ? undefined : loadedRangeStart + trimmedChat.length - 1,
        savedMessageCount: getTotalChatMessages(),
    };
}

function getLogicalChatForPromptAssembly() {
    if (isChatFullyHydrated()) {
        return chat;
    }

    return getDenseChatMessages(getContiguousLoadedTailStartId(), getTotalChatMessages() - 1);
}

function isPromptExcludedChatMessage(message) {
    return Boolean(message?.extra?.[IGNORE_SYMBOL] || message?.extra?.ignore);
}

export function isPromptHiddenChatMessage(message, { allowToolInvocations = false } = {}) {
    if (isPromptExcludedChatMessage(message)) {
        return true;
    }

    if (!message?.is_system) {
        return false;
    }

    return !(allowToolInvocations && Array.isArray(message?.extra?.tool_invocations));
}

function getCoreChatPayloadForAssembly(coreChat, serverPreparationSource = null) {
    return serverPreparationSource ? [] : coreChat;
}

// Browser-only preparation guard; it must never enter recovery storage or provider requests.
const generationPreparationMetadata = new WeakMap();

/** Captures the content-free SQLite identity that the worker must verify before prompt preparation. */
function getServerGenerationSource(type) {
    if (!currentChatFileNameLooksSqlite() || !canUseServerGenerationPreparation()) {
        return null;
    }

    const chatId = String(getCurrentChatId() || '');
    const anchorMessageUuid = chat.at(-1)?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (!chatId || !isValidAikobotsUuid(anchorMessageUuid)) {
        return null;
    }

    const chatRef = selected_group
        ? { type: 'group', chatId }
        : {
            type: 'character',
            avatarUrl: String(characters[this_chid]?.avatar || ''),
            fileName: chatId,
        };
    if (chatRef.type === 'character' && !chatRef.avatarUrl) {
        return null;
    }

    const source = {
        chatRef,
        expectedRevision: getChatSaveRevision(),
        anchorMessageUuid,
        generationType: String(type || 'normal'),
    };
    // Keep the preparation guard in browser memory only; never send it in the envelope.
    generationPreparationMetadata.set(source, JSON.stringify([chat_metadata, chat.at(-1)]));
    return source;
}

/**
 * Applies a server chat chunk only while its captured chat identity is active.
 * @returns {object|null|false} The accepted header, null for an accepted empty chat, or false for a different chat.
 */
export function applyChunkedChatPayload(response, { replace = false, currentView = null } = {}) {
    if (response?.storageMode === 'jsonl' || response?.storage_mode === 'jsonl') return false;
    const payload = validateChunkedChatPayload(response, {
        requireLatestTail: replace && currentView === 'tail',
    });
    const { header, messages, totalMessages, loadedRangeStart, loadedRangeEnd } = payload;
    const chatKey = response?.revisionChatKey || getActiveChatRevisionKey();
    const activeChatKey = getActiveChatRevisionKey();
    if (!chatKey || chatKey !== activeChatKey) {
        console.warn('[ChatRevision] rejected hydration for a different chat', {
            chatKey,
            activeChatKey,
        });
        return false;
    }

    if (!isChatSynchronized() && !(replace && recovery.replacement === response)) return false;
    if (replace && !response?.partialRead) {
        setChatSaveRevision(header?.chat_revision ?? response?.chat_revision);
    } else if (!matchesChatRevision(response)) {
        return false;
    }

    if ((!replace || response.partialRead) && !response.verifyRow) {
        // A history request fills gaps only. Preserve local edits in overlapping rows.
        for (let i = 0; i < messages.length; i++) {
            const existing = chat[loadedRangeStart + i];
            if (!existing) continue;
            if (!messages[i][AIKOBOTS_MESSAGE_UUID_KEY] || existing[AIKOBOTS_MESSAGE_UUID_KEY] !== messages[i][AIKOBOTS_MESSAGE_UUID_KEY]) return false;
            messages[i] = existing;
        }
    }
    if (replace) {
        chat.length = 0;
        chat.length = totalMessages;
        resetChatLoadState();
    } else if (chat.length < totalMessages) {
        chat.length = totalMessages;
    }

    assignChunkMessagesByAbsoluteId(chat, payload, ensureMessageMediaIsArray);

    normalizeActiveChatIdentities();

    if (messages.length > 0 && Number.isFinite(loadedRangeEnd)) {
        mergeLoadedRange(loadedRangeStart, loadedRangeEnd);
    }

    chatLoadState.isHydrated = response?.isHydrated !== false || getContiguousLoadedTailStartId() === 0;
    if (isChatFullyHydrated()) {
        chatLoadState.tailStartId = 0;
    } else {
        chatLoadState.tailStartId = getContiguousLoadedTailStartId();
    }
    chatLoadState.tailEndId = Number.isInteger(response?.tailEndId) ? response.tailEndId : Math.max(-1, getTotalChatMessages() - 1);
    chatLoadState.headCount = chatLoadState.tailStartId;
    chatLoadState.tailCount = Math.max(0, getTotalChatMessages() - chatLoadState.tailStartId);
    chatLoadState.currentView = currentView ?? (loadedRangeStart < chatLoadState.tailStartId ? 'history' : 'tail');
    chatLoadState.storageMode = String(response?.storageMode || response?.storage_mode || chatLoadState.storageMode || 'unknown');

    return header;
}


/** Returns whether a chunked chat payload includes its authoritative last message. */
export function chunkedPayloadIncludesLatestTail(response) {
    const totalMessages = Number(response?.totalMessages);
    const loadedRangeEnd = Number(response?.loadedRangeEnd);

    if (!Number.isInteger(totalMessages) || totalMessages <= 0) {
        return true;
    }

    return loadedRangeEnd === totalMessages - 1;
}

/** Refetches the latest chat window using the total reported by an earlier payload. */
export async function fetchLatestTailForPayload(response, options = {}) {
    const totalMessages = Number(response?.totalMessages);
    const optionCount = Number(options?.count);
    const count = Number.isFinite(optionCount) && optionCount > 0
        ? optionCount
        : getConfiguredLongChatDisplayCount();
    const rangeStart = Number.isInteger(totalMessages)
        ? Math.max(0, totalMessages - count)
        : null;

    return fetchChunkedChat({
        ...options,
        rangeStart,
        count,
    });
}

async function reloadCurrentChatAfterServerRepair() {
    requireChatRecovery('repair');
}

function getTailPrefetchRange() {
    if (isChatFullyHydrated() || getTotalChatMessages() <= 0) {
        return null;
    }

    const totalMessages = getTotalChatMessages();
    const loadedTailStartId = getContiguousLoadedTailStartId();
    const targetTailStartId = Math.max(0, totalMessages - getConfiguredLongChatBufferMax());

    if (loadedTailStartId <= targetTailStartId) {
        return null;
    }

    return {
        rangeStart: targetTailStartId,
        count: loadedTailStartId - targetTailStartId,
    };
}

/**
 * Prefetches older tail messages into the sparse chat cache without rendering DOM or media.
 * @param {string} chatId Chat id that must still be current when the prefetch applies.
 */
export async function prefetchCurrentChatTailBuffer(chatId) {
    const groupId = selected_group;
    const characterId = this_chid;
    const prefetchEpoch = historyWindowNavigationEpoch;

    try {
        await delay(0);

        while (prefetchEpoch === historyWindowNavigationEpoch && chatId === getCurrentChatId() && groupId === selected_group && characterId === this_chid) {
            const range = getTailPrefetchRange();
            if (!range) {
                return;
            }

            const count = Math.min(range.count, LONG_CHAT_PREFETCH_MAX);
            const rangeStart = range.rangeStart + range.count - count;
            const response = await fetchChunkedChat({ rangeStart, count });
            if (prefetchEpoch !== historyWindowNavigationEpoch || chatId !== getCurrentChatId() || groupId !== selected_group || characterId !== this_chid) {
                return;
            }

            if (!applyChunkedChatPayload(response, { replace: false, currentView: chatLoadState.currentView })) {
                return;
            }
            await delay(0);
        }
    } catch (error) {
        console.debug('Failed to prefetch chat tail buffer', error);
    }
}



/** Reports an explicit migration requirement without interpreting it as an empty chat. */
export async function checkChatMigrationResponse(response) {
    if (response.status !== 409) return false;
    const code = (await response.clone().json().catch(() => null))?.error;
    if (code === 'chat_storage_conflict') {
        toastr.warning(t`An administrator must reconcile the two chat files.`);
        return true;
    }
    if (code === 'chat_migration_required') {
        toastr.warning(t`This chat must be migrated to SQLite before editing.`);
        return true;
    }
    return false;
}

async function fetchChunkedChat({ rangeStart = null, count = null, hydrateFull = false, fileName = null } = {}) {
    const normalizedCount = Number(count);
    const requestedCount = count !== null
        && count !== undefined
        && Number.isFinite(normalizedCount)
        && normalizedCount > 0
        ? normalizedCount
        : getConfiguredLongChatDisplayCount();

    if (selected_group) {
        const revisionChatKey = getActiveChatRevisionKey();
        const response = await fetch('/api/chats/group/get', {
            method: 'POST',
            headers: getRequestHeaders(),
            cache: 'no-cache',
            body: JSON.stringify({
                id: getCurrentChatId(),
                with_metadata: true,
                chunked: true,
                for_editing: true,
                range_start: rangeStart,
                count: requestedCount,
                display_count: getConfiguredLongChatDisplayCount(),
                hydrate_full: hydrateFull,
            }),
        });

        if (!response.ok) {
            await checkChatMigrationResponse(response);
            throw new Error('Chunked group chat could not be loaded');
        }

        return { ...await response.json(), revisionChatKey };
    }

    const characterId = this_chid;
    const characterAvatar = characters[characterId]?.avatar;
    await unshallowCharacter(characterId);
    if (selected_group || this_chid !== characterId || characters[characterId]?.avatar !== characterAvatar) {
        return { revisionChatKey: '' };
    }

    const character = characters[characterId];
    const revisionChatKey = getActiveChatRevisionKey();

    const response = await fetch('/api/chats/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        cache: 'no-cache',
        body: JSON.stringify({
            ch_name: character.name,
            file_name: fileName ?? character.chat,
            avatar_url: character.avatar,
            chunked: true,
            for_editing: true,
            range_start: rangeStart,
            count: requestedCount,
            display_count: getConfiguredLongChatDisplayCount(),
            hydrate_full: hydrateFull,
        }),
    });

    if (!response.ok) {
        await checkChatMigrationResponse(response);
        throw new Error('Chunked chat could not be loaded');
    }

    return { ...await response.json(), revisionChatKey };
}

/** Only merge ranges from the same chat snapshot. */
function matchesChatRevision(payload) {
    const value = payload?.header?.chat_revision ?? payload?.chat_revision;
    return (!payload?.revisionChatKey || payload.revisionChatKey === getActiveChatRevisionKey())
        && Number(value ?? 0) === getChatSaveRevision();
}

/** Retry a foreground row read once when a concurrent save overtakes it. */
async function readCurrentRange(options) {
    const key = getActiveChatRevisionKey();
    for (let i = 0; i < 2 && key === getActiveChatRevisionKey() && isChatSynchronized(); i++) {
        const payload = await fetchChunkedChat(options);
        if (key !== getActiveChatRevisionKey() || !isChatSynchronized()) return null;
        if (matchesChatRevision(payload)) return { ...payload, partialRead: true };
        // A read can observe a committed write before its acknowledgement arrives.
        await chatRevisionOperationQueue;
        if (key !== getActiveChatRevisionKey() || !isChatSynchronized()) return null;
        if (matchesChatRevision(payload)) return { ...payload, partialRead: true };
    }
    if (key === getActiveChatRevisionKey()) requireChatRecovery('changed');
    return null;
}

async function ensureChatRangeLoaded(startId, count = null, navigationToken = null) {
    if (isChatFullyHydrated()) {
        return true;
    }

    const windowSize = getConfiguredChatWindowSize(count);
    const normalizedStartId = clamp(Number(startId) || 0, 0, Math.max(0, getTotalChatMessages() - 1));
    const endId = Math.min(getTotalChatMessages() - 1, normalizedStartId + windowSize - 1);

    let hasGap = false;
    for (let i = normalizedStartId; i <= endId; i++) {
        if (!isChatMessageLoaded(i)) {
            hasGap = true;
            break;
        }
    }

    if (!hasGap) {
        return true;
    }

    const response = await readCurrentRange({ rangeStart: normalizedStartId, count: windowSize });
    if (!response) return false;
    if (navigationToken && !isHistoryWindowNavigationTokenCurrent(navigationToken)) {
        return false;
    }

    return Boolean(applyChunkedChatPayload(response, { replace: false, currentView: normalizedStartId < chatLoadState.tailStartId ? 'history' : 'tail' }));
}


export async function returnToLiveTailView(navigationToken = null) {
    if (blockIfEditing('returning to the live chat')) {
        return false;
    }

    return serializeHistoryWindowNavigation(async (activeNavigationToken) => {
        if (isChatFullyHydrated()) {
            return;
        }

        const count = getConfiguredLongChatDisplayCount();
        const startId = Math.max(0, getTotalChatMessages() - count);
        await ensureChatRangeLoaded(startId, count, activeNavigationToken);
        if (!isHistoryWindowNavigationTokenCurrent(activeNavigationToken)) {
            return;
        }

        chatLoadState.currentView = 'tail';
        await renderMessageWindow(startId, count, activeNavigationToken);
        scrollChatToBottom();
    }, navigationToken);
}

export async function hydrateCurrentChatForEditing(navigationToken = null) {
    if (blockIfEditing('loading the full chat')) {
        return false;
    }

    return serializeHistoryWindowNavigation(async (activeNavigationToken) => {
        if (isChatFullyHydrated()) {
            return true;
        }

        const previousStartId = getFirstDisplayedMessageId();
        const previousCount = Math.max(1, chatElement.find('.mes').length || getConfiguredChatWindowSize());
        const response = await readCurrentRange({ hydrateFull: true, count: getTotalChatMessages() });
        if (!response) return false;
        if (!isHistoryWindowNavigationTokenCurrent(activeNavigationToken)) {
            return false;
        }

        if (!applyChunkedChatPayload(response, { replace: true, currentView: chatLoadState.currentView })) {
            return false;
        }
        chatLoadState.isHydrated = true;

        const renderStart = Number.isFinite(previousStartId)
            ? clamp(previousStartId, 0, Math.max(0, getTotalChatMessages() - 1))
            : Math.max(0, getTotalChatMessages() - previousCount);
        await renderMessageWindow(renderStart, previousCount, activeNavigationToken);
        return true;
    }, navigationToken);
}

async function ensureMessageEditable(messageId, actionLabel = 'modify this message') {
    if (!isChatSynchronized()) return false;
    if (!isHistoricalChatMessage(messageId)) {
        return true;
    }

    const confirmed = await Popup.show.confirm(
        t`Load Full Chat`,
        `${t`This action requires the full chat to be loaded.`}<br>${t`Load the full chat now so you can ${actionLabel}?`}`,
    );

    if (confirmed !== POPUP_RESULT.AFFIRMATIVE) {
        return false;
    }

    return hydrateCurrentChatForEditing();
}

function getConfiguredChatWindowSize(count = null) {
    const candidate = Number(count);
    if (Number.isFinite(candidate) && candidate > 0) {
        return candidate;
    }

    return getConfiguredLongChatDisplayCount();
}

function setVisibleChatRange(startId = null, endId = null) {
    const normalizedStart = Number(startId);
    const normalizedEnd = Number(endId);

    if (!Number.isFinite(normalizedStart) || !Number.isFinite(normalizedEnd) || normalizedStart < 0 || normalizedEnd < normalizedStart) {
        visibleChatStartId = null;
        visibleChatEndId = null;
        return;
    }

    visibleChatStartId = normalizedStart;
    visibleChatEndId = normalizedEnd;
}

function syncVisibleChatRangeFromDom() {
    const firstMessageId = Number(chatElement.children('.mes').first().attr('mesid'));
    const lastMessageId = Number(chatElement.children('.mes').last().attr('mesid'));

    if (!Number.isFinite(firstMessageId) || !Number.isFinite(lastMessageId)) {
        setVisibleChatRange(null, null);
        return;
    }

    setVisibleChatRange(firstMessageId, lastMessageId);
}

/**
 * Checks whether the currently rendered DOM ends at the latest chat message.
 * @returns {boolean} True when the last rendered message is the live tail.
 */
function isViewingLiveTail() {
    const lastRenderedMessageId = Number(chatElement.children('.mes').last().attr('mesid'));
    return Number.isInteger(lastRenderedMessageId) && lastRenderedMessageId === chat.length - 1;
}

/**
 * Renders the latest chat window after sending from a historical view.
 * @returns {Promise<void>}
 */
async function renderLiveTailWindowAfterSend() {
    if (!chat.length) {
        setVisibleChatRange(null, null);
        return;
    }

    const count = getConfiguredLongChatDisplayCount();
    const startId = Math.max(0, chat.length - getConfiguredChatWindowSize(count));
    await renderMessageWindow(startId, count);
    scrollChatToBottom({ waitForFrame: true });
}

/**
 * Inserts aggregate separators wherever rendered message IDs have gaps.
 */
function refreshChatGapIndicators() {
    chatElement.children(`.${CHAT_GAP_INDICATOR_CLASS}`).remove();

    const messages = chatElement.children('.mes[mesid]').toArray();
    for (let i = 1; i < messages.length; i++) {
        const previousId = Number(messages[i - 1].getAttribute('mesid'));
        const currentId = Number(messages[i].getAttribute('mesid'));

        if (!Number.isInteger(previousId) || !Number.isInteger(currentId) || currentId <= previousId + 1) {
            continue;
        }

        const missingStart = previousId + 1;
        const missingEnd = currentId - 1;
        const gapText = missingStart === missingEnd
            ? `Message #${missingStart} exists but is not currently displayed.`
            : `Messages #${missingStart}-#${missingEnd} exist but are not currently displayed.`;
        const indicator = $('<div></div>')
            .addClass(CHAT_GAP_INDICATOR_CLASS)
            .attr('role', 'note')
            .text(gapText);

        indicator.insertAfter(messages[i - 1]);
    }
}

function removeHistoryControls() {
    chatElement.children(`#${TOP_HISTORY_CONTROL_ID}, #${BOTTOM_HISTORY_CONTROL_ID}, #${RETURN_TO_TAIL_CONTROL_ID}, #${HYDRATE_CHAT_CONTROL_ID}`).remove();
}

function updateHistoryControls() {
    removeHistoryControls();

    if (!hasActiveChatSelection() || !Number.isFinite(visibleChatStartId) || !Number.isFinite(visibleChatEndId)) {
        return;
    }

    if (visibleChatEndId < getTotalChatMessages() - 1) {
        chatElement.prepend(`<button id="${RETURN_TO_TAIL_CONTROL_ID}" type="button" class="chat_history_button" data-i18n="Return to last message">Return to last message</button>`);
    }

    if (!isChatFullyHydrated() && visibleChatEndId < getTotalChatMessages() - 1) {
        chatElement.prepend(`<button id="${HYDRATE_CHAT_CONTROL_ID}" type="button" class="chat_history_button" data-i18n="Load full chat for editing">Load full chat for editing</button>`);
    }
}

function finalizeRenderedMessageWindow() {
    chatElement.find('.mes').removeClass('last_mes');
    chatElement.find('.mes').last().addClass('last_mes');
    refreshSwipeButtons();
    refreshPromptInspectorButton();
    applyStylePins();
    refreshChatGapIndicators();
    updateHistoryControls();
}

export async function renderMessageWindow(startId = 0, count = null, navigationToken = null) {
    if (hasVisibleMessageEditDraft()) {
        toastr.warning(t`Finish or cancel the current edit before changing the displayed message window.`);
        return false;
    }

    clearDetachedMessageEditState();

    return serializeHistoryWindowNavigation(async (activeNavigationToken) => {
        if (!chat.length) {
            closeMessageEditor();
            removeHistoryControls();
            chatElement.children(`.mes, .${CHAT_GAP_INDICATOR_CLASS}`).remove();
            setVisibleChatRange(null, null);
            return;
        }

        const normalizedStartId = clamp(Number(startId) || 0, 0, Math.max(0, chat.length - 1));
        const requestedWindowSize = getConfiguredChatWindowSize(count);
        const windowSize = count === null ? getInitialChatDisplayCount() : requestedWindowSize;
        const endId = Math.min(chat.length - 1, normalizedStartId + windowSize - 1);

        const isLoaded = await ensureChatRangeLoaded(normalizedStartId, windowSize, activeNavigationToken);
        if (!isLoaded || !isHistoryWindowNavigationTokenCurrent(activeNavigationToken) || hasVisibleMessageEditDraft()) {
            return false;
        }
        closeMessageEditor();
        removeHistoryControls();
        chatElement.children(`.mes, .${CHAT_GAP_INDICATOR_CLASS}`).remove();

        for (let i = normalizedStartId; i <= endId; i++) {
            if (!chat[i]) continue;
            addOneMessage(chat[i], { scroll: false, forceId: i, showSwipes: false, refreshGaps: false });
        }

        if (!isChatFullyHydrated()) {
            chatLoadState.currentView = normalizedStartId < chatLoadState.tailStartId ? 'history' : 'tail';
        }

        setVisibleChatRange(normalizedStartId, endId);
        finalizeRenderedMessageWindow();
        await eventSource.emit(event_types.MORE_MESSAGES_LOADED);
        return true;
    }, navigationToken);
}

export async function jumpToMessageWindow(messageId, count = null, navigationToken = null) {
    return serializeHistoryWindowNavigation(async (activeNavigationToken) => {
        const normalizedMessageId = Number(messageId);
        if (!Number.isFinite(normalizedMessageId) || normalizedMessageId < 0 || normalizedMessageId >= chat.length) {
            return $();
        }

        const firstDisplayedMessageId = getFirstDisplayedMessageId();
        const lastDisplayedMessageId = getLastDisplayedMessageId();
        const isVisible = Number.isFinite(firstDisplayedMessageId)
            && Number.isFinite(lastDisplayedMessageId)
            && normalizedMessageId >= firstDisplayedMessageId
            && normalizedMessageId <= lastDisplayedMessageId;

        if (!isVisible) {
            const windowSize = getConfiguredChatWindowSize(count);
            const startId = clamp(
                normalizedMessageId - Math.floor(windowSize / 2),
                0,
                Math.max(0, chat.length - windowSize),
            );
            await renderMessageWindow(startId, windowSize, activeNavigationToken);
            if (!isHistoryWindowNavigationTokenCurrent(activeNavigationToken)) {
                return $();
            }
        }

        return chatElement.find(`.mes[mesid="${normalizedMessageId}"]`);
    }, navigationToken);
}

/**
 * Scrolls the chat viewport to a rendered element using container-relative coordinates.
 * @param {HTMLElement|JQuery<HTMLElement>} element Rendered chat child to anchor.
 * @param {ScrollBehavior} [behavior='smooth'] Scroll behavior to use.
 * @returns {Promise<boolean>} True if the element was found and scrolled to.
 */
export async function scrollChatElementIntoView(element, behavior = 'smooth') {
    const messageElement = element instanceof HTMLElement ? element : element?.get?.(0);
    const chatContainer = chatElement.get(0);
    if (!(messageElement instanceof HTMLElement) || !(chatContainer instanceof HTMLElement)) {
        return false;
    }

    await new Promise(resolve => requestAnimationFrame(resolve));

    const messageRect = messageElement.getBoundingClientRect();
    const containerRect = chatContainer.getBoundingClientRect();
    const top = chatContainer.scrollTop + messageRect.top - containerRect.top;

    chatContainer.scrollTo({ top, behavior });
    return true;
}

export async function showMoreMessages(messagesToLoad = null, navigationToken = null) {
    if (blockIfEditing('loading another message window')) {
        return false;
    }

    return serializeHistoryWindowNavigation(async (activeNavigationToken) => {
        const firstDisplayedMessageId = getFirstDisplayedMessageId();
        let messageId = firstDisplayedMessageId;
        let count = getConfiguredChatWindowSize(messagesToLoad);

        if (!Number.isFinite(messageId)) {
            messageId = getLastMessageId() + 1;
        }

        console.debug('Inserting messages before', messageId, 'count', count, 'chat length', chat.length);
        const prevHeight = chatElement.prop('scrollHeight');
        let anchorId = Number.isFinite(firstDisplayedMessageId) && firstDisplayedMessageId < chat.length
            ? firstDisplayedMessageId
            : null;
        const loadStartId = Math.max(0, messageId - count);

        const isLoaded = await ensureChatRangeLoaded(loadStartId, count, activeNavigationToken);
        if (!isLoaded || !isHistoryWindowNavigationTokenCurrent(activeNavigationToken)) {
            return;
        }

        removeHistoryControls();

        const chunkContainer = $('<div></div>');
        while (messageId > 0 && count > 0) {
            const newMessageId = messageId - 1;
            if (!chat[newMessageId]) {
                break;
            }
            addOneMessage(chat[newMessageId], { container: chunkContainer, scroll: false, forceId: newMessageId, showSwipes: false });
            count--;
            messageId--;
        }

        if (chunkContainer.contents().length > 0) {
            if (anchorId !== null) {
                const target = chatElement.find(`.mes[mesid="${anchorId}"]`);
                chunkContainer.contents().insertBefore(target);
            } else {
                chatElement.append(chunkContainer.contents());
            }
        }

        if (chatElement.children('.mes').length > 0) {
            setVisibleChatRange(messageId, getLastDisplayedMessageId() ?? messageId);
        } else {
            syncVisibleChatRangeFromDom();
        }

        if (!isChatFullyHydrated()) {
            chatLoadState.currentView = Number.isFinite(visibleChatStartId) && visibleChatStartId < chatLoadState.tailStartId ? 'history' : 'tail';
        }

        const newHeight = chatElement.prop('scrollHeight');
        chatElement.scrollTop(chatElement.scrollTop() + (newHeight - prevHeight));

        // DOM Pruning: remove messages from bottom if too many
        const MAX_MESSAGES_IN_DOM = 1000;
        const currentMessages = chatElement.children('.mes');
        if (currentMessages.length > MAX_MESSAGES_IN_DOM) {
            const toRemove = currentMessages.length - MAX_MESSAGES_IN_DOM;
            currentMessages.slice(-toRemove).remove();
            syncVisibleChatRangeFromDom();
        }

        finalizeRenderedMessageWindow();
        await eventSource.emit(event_types.MORE_MESSAGES_LOADED);
        return true;
    }, navigationToken);
}

export async function showNewerMessages(messagesToLoad = null, navigationToken = null) {
    if (blockIfEditing('loading another message window')) {
        return false;
    }

    return serializeHistoryWindowNavigation(async (activeNavigationToken) => {
        let messageId = getLastDisplayedMessageId();
        let count = getConfiguredChatWindowSize(messagesToLoad);

        if (!Number.isFinite(messageId)) {
            await renderMessageWindow(Math.max(0, chat.length - count), count, activeNavigationToken);
            return;
        }

        removeHistoryControls();

        const isLoaded = await ensureChatRangeLoaded(messageId + 1, count, activeNavigationToken);
        if (!isLoaded || !isHistoryWindowNavigationTokenCurrent(activeNavigationToken)) {
            return;
        }

        const chunkContainer = $('<div></div>');
        while (messageId < chat.length - 1 && count > 0) {
            const newMessageId = messageId + 1;
            if (!chat[newMessageId]) {
                break;
            }
            addOneMessage(chat[newMessageId], { container: chunkContainer, scroll: false, forceId: newMessageId, showSwipes: false });
            count--;
            messageId++;
        }

        if (chunkContainer.contents().length > 0) {
            chatElement.append(chunkContainer.contents());
        }

        if (chatElement.children('.mes').length > 0) {
            setVisibleChatRange(getFirstDisplayedMessageId() ?? messageId, messageId);
        } else {
            syncVisibleChatRangeFromDom();
        }

        if (!isChatFullyHydrated()) {
            chatLoadState.currentView = Number.isFinite(visibleChatStartId) && visibleChatStartId < chatLoadState.tailStartId ? 'history' : 'tail';
        }

        // DOM Pruning: remove messages from top if too many
        const MAX_MESSAGES_IN_DOM = 1000;
        const currentMessages = chatElement.children('.mes');
        if (currentMessages.length > MAX_MESSAGES_IN_DOM) {
            const toRemove = currentMessages.length - MAX_MESSAGES_IN_DOM;
            const topPrunedHeight = currentMessages.slice(0, toRemove).toArray().reduce((acc, el) => acc + $(el).outerHeight(true), 0);
            currentMessages.slice(0, toRemove).remove();
            chatElement.scrollTop(chatElement.scrollTop() - topPrunedHeight);
            syncVisibleChatRangeFromDom();
        }

        finalizeRenderedMessageWindow();
        await eventSource.emit(event_types.MORE_MESSAGES_LOADED);
        return true;
    }, navigationToken);
}

function getInitialChatRenderCount() {
    const fallbackCount = getInitialChatDisplayCount();

    if (!chat.length) {
        return fallbackCount;
    }

    const loadedTailStartId = isChatFullyHydrated() ? 0 : getContiguousLoadedTailStartId();
    const loadedTailCount = Math.max(0, chat.length - loadedTailStartId);
    const candidateCount = isChatFullyHydrated() ? chat.length : loadedTailCount;

    return Math.max(1, Math.min(candidateCount || fallbackCount, fallbackCount));
}

export async function printMessages() {
    const count = getInitialChatRenderCount();
    const startIndex = Math.max(0, chat.length - count);

    const rendered = await renderMessageWindow(startIndex, count);
    if (rendered === false) {
        return false;
    }

    showSwipeButtons();
    scrollChatToBottom({ waitForFrame: true });
    delay(debounce_timeout.short).then(() => scrollOnMediaLoad());
    return true;
}

function scrollOnMediaLoad() {
    const started = Date.now();
    const media = chatElement.find('.mes_block img, .mes_block video, .mes_block audio').toArray();
    let mediaLoaded = 0;

    for (const currentElement of media) {
        if (currentElement instanceof HTMLImageElement) {
            if (currentElement.complete) {
                incrementAndCheck();
            } else {
                currentElement.addEventListener('load', incrementAndCheck);
                currentElement.addEventListener('error', incrementAndCheck);
            }
        }
        if (currentElement instanceof HTMLMediaElement) {
            if (currentElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
                incrementAndCheck();
            } else {
                currentElement.addEventListener('loadeddata', incrementAndCheck);
                currentElement.addEventListener('error', incrementAndCheck);
            }
        }
    }

    function incrementAndCheck() {
        const MAX_DELAY = 1000; // 1 second
        if ((Date.now() - started) > MAX_DELAY) {
            return;
        }
        mediaLoaded++;
        if (mediaLoaded === media.length && !scrollLock) {
            scrollChatToBottom({ waitForFrame: true });
        }
    }
}

/**
 * Cancels the debounced chat save if it is currently pending.
 */
export function cancelDebouncedChatSave() {
    if (chatSaveTimeout) {
        console.debug('Debounced chat save cancelled');
        clearTimeout(chatSaveTimeout);
        chatSaveTimeout = null;
    }
}

function hasPendingDebouncedChatSave() {
    return Boolean(chatSaveTimeout);
}

/** Starts the already queued direct chat save now and returns its shared result. */
async function flushPendingChatSaveQueue() {
    const pendingSave = chatSaveQueuePromise;
    if (!pendingSave) {
        return CHAT_SAVE_RESULT.SAVED;
    }

    cancelChatSaveQueueTimer();
    const runPendingSave = chatSaveQueueRun;
    void runPendingSave?.();
    return await pendingSave;
}

export async function flushDebouncedChatSave({ generationType } = {}) {
    if (!isChatSynchronized()) return CHAT_SAVE_RESULT.FAILED;
    const metadataSaveResult = await flushDebouncedMetadataSave();
    // Non-SQLite metadata uses the same deferred queue. Still check message and streaming writes.
    if (!canProceedAfterChatSave(metadataSaveResult, generationType)) {
        return metadataSaveResult;
    }
    const pendingMessageUpdateResult = await flushPendingSqliteMessageUpdateSave();
    if (pendingMessageUpdateResult === CHAT_SAVE_RESULT.FAILED) {
        return CHAT_SAVE_RESULT.FAILED;
    }
    const streamingMutationResult = await waitForPendingStreamingSqliteMutation();
    if (streamingMutationResult === CHAT_SAVE_RESULT.FAILED) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    if (!hasPendingDebouncedChatSave()) {
        let result = await flushPendingChatSaveQueue();
        if (result === CHAT_SAVE_RESULT.SAVED && chatSaveDirty && !chatSaveQueuePromise) {
            result = await saveChatConditional({ immediate: true });
        }
        await chatRevisionOperationQueue;
        const finalMessageUpdateResult = await flushPendingSqliteMessageUpdateSave();
        if (!isChatSynchronized() || finalMessageUpdateResult === CHAT_SAVE_RESULT.FAILED) {
            return CHAT_SAVE_RESULT.FAILED;
        }
        return result;
    }

    cancelDebouncedChatSave();
    toastr.info(t`Saving queued chat changes before continuing.`, t`Saving pending chat changes...`);
    const result = await saveChatConditional({ immediate: true });
    await chatRevisionOperationQueue;
    const finalMessageUpdateResult = await flushPendingSqliteMessageUpdateSave();

    if (result === CHAT_SAVE_RESULT.FAILED) {
        saveChatDebounced();
    }

    return !isChatSynchronized() || finalMessageUpdateResult === CHAT_SAVE_RESULT.FAILED
        ? CHAT_SAVE_RESULT.FAILED
        : result;
}

export async function clearChat({ flushPendingSave = true, authorization } = {}) {
    if (!isChatSynchronized() && authorization !== recovery) throw new Error('Chat recovery pending');
    invalidateHistoryWindowNavigation();

    if (flushPendingSave) {
        const saveResult = await flushDebouncedChatSave();
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            throw new Error('Pending chat save failed before clearing chat');
        }
    } else {
        cancelDebouncedChatSave();
        clearPendingStreamingSqliteMutation(null, { result: CHAT_SAVE_RESULT.FAILED });
        chatSaveDirty = false;
        chatSaveRequestOptions = {};
        chatSaveDeferredForStreamingMutation = false;
        chatSaveDeferredForSwipeGeneration = false;
        if (authorization?.leaving) await flushPendingChatSaveQueue();
    }

    if (!isChatSynchronized() && authorization !== recovery) throw new Error('Chat recovery pending');
    activeChatRevisionIdentity = null;
    cancelDebouncedMetadataSave();
    closeMessageEditor();
    extension_prompts = {};
    if (is_delete_mode) {
        $('#dialogue_del_mes_cancel').trigger('click');
    }
    chatElement.children().remove();
    if ($('.zoomed_avatar[forChar]').length) {
        console.debug('saw avatars to remove');
        $('.zoomed_avatar[forChar]').remove();
    } else { console.debug('saw no avatars'); }

    setVisibleChatRange(null, null);
    setLatestItemizedPrompt(null);
    await saveItemizedPrompts(getCurrentChatId());
    refreshPromptInspectorButton();
    // Keep the parked marker until the caller can replace the old messages.
    resetChatLoadState();
}

/** Clear at an explicit navigation boundary, with separate consent for protected recovery work. */
export async function clearChatForNavigation({ flushPendingSave = true, allowRecoveryDiscard = true, parkGeneration = false, validateDestination = () => true } = {}) {
    if (!validateDestination()) {
        toastr.warning(t`The destination chat is unavailable. Your current chat was kept.`);
        return false;
    }
    if (isChatSynchronized()) {
        if (blockMessageEditNavigation()) return false;
        try {
            if (parkGeneration && (isGenerating() || hasActiveSwipeOperation())) {
                const result = await parkForegroundGeneration({ discardEphemeralMessage: true });
                if (!result.ok || isGenerating() || !validateDestination() || blockMessageEditNavigation()) return false;
                // As with a tab switch, never flush a parked stream's placeholder into the chat.
                if (result.parked) {
                    flushPendingSave = false;
                }
            }
            if (!flushPendingSave && (isGenerating() || hasActiveSwipeOperation() || blockParkingForPendingWrites())) return false;
            await clearChat({ flushPendingSave });
            return true;
        } catch (error) {
            if (isChatSynchronized()) throw error;
            blockMessageEditNavigation();
            return false;
        } finally {
            // A successful clear resets the load state. Rejected navigation keeps the source.
            if (parkGeneration) recoverParkedStream();
        }
    }
    if (!allowRecoveryDiscard) {
        blockMessageEditNavigation();
        return false;
    }
    const state = recovery;
    const current = () => state === recovery && state.key === getActiveChatRevisionKey();
    const activeWork = () => is_send_press || is_group_generating || isPendingStreamingSqliteMutationActive()
        || hasActiveSwipeOperation() || messageEditSaveInFlight || isChatSaving || reloadChatMutex.isBusy;
    if (!current() || state.busy || state.retrying || activeWork()) {
        toastr.warning(t`Please wait for chat recovery or the current save to finish before leaving.`);
        return false;
    }
    state.busy = true;
    try {
        await chatRevisionOperationQueue;
        await waitForSqliteMessageUpdateSaveQueue();
        if (!current() || activeWork() || !validateDestination()) {
            toastr.warning(t`The chat changed while you were confirming. Please try again.`);
            return false;
        }
        const version = state.version;
        const drafts = JSON.stringify(recoveryDrafts(state));
        const metadata = JSON.stringify(chat_metadata);
        const choice = await Popup.show.confirm(t`Leave chat`,
            t`Leaving will discard unsaved changes in this chat. A pending save may still commit on the server.`,
            { okButton: t`Leave chat`, cancelButton: t`Keep my changes` });
        if (choice !== POPUP_RESULT.AFFIRMATIVE) return false;
        if (!await validateDestination(true) || !current() || activeWork() || !validateDestination() || version !== state.version
            || drafts !== JSON.stringify(recoveryDrafts(state)) || metadata !== JSON.stringify(chat_metadata)) {
            toastr.warning(t`The chat changed while you were confirming. Please try again.`);
            return false;
        }
        state.leaving = true;
        cancelPendingSqliteAutoEditSave();
        await clearChat({ flushPendingSave: false, authorization: state });
        deferredAuthoritativeReloadChatIdentity = null;
        state.banner?.remove();
        recovery = null;
        return true;
    } finally {
        state.busy = false;
        state.leaving = false;
        if (state === recovery) {
            state.kept = true;
            showRecoveryWarning(state);
        }
    }
}

export async function deleteLastMessage({ persist = false, regeneratePrepare = false } = {}) {
    if (blockIfEditing('deleting messages')) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    if (!isChatSynchronized()) return CHAT_SAVE_RESULT.FAILED;
    const deletedId = chat.length - 1;
    const deletedMessage = chat[deletedId];
    const deletedSnapshotKeys = deletedId >= 0 ? getPromptSnapshotKeysFromMessage(chat[deletedId]) : [];
    chat.length = chat.length - 1;
    remapLoadedRangesAfterMessageDeletion(deletedId);
    syncPartialChatRangeStateAfterMutation();
    chatElement.children('.mes').last().remove();
    syncVisibleChatRangeFromDom();
    updateHistoryControls();
    await recomputeTimedWorldInfo();
    if (persist) {
        const saveResult = currentChatFileNameLooksSqlite()
            ? await saveSqliteTailRemoval(deletedId, deletedMessage, { regeneratePrepare })
            : await saveChatConditional({ immediate: true });
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            if (!isChatSynchronized() && recovery.reason === 'rejected') await restoreUnsavedDeletedLastMessage(deletedId, deletedMessage);
            await reloadCurrentChat();
            return CHAT_SAVE_RESULT.FAILED;
        }
    }
    await syncLatestPromptInspectorAfterMessageDeletion(deletedId);
    await maintainPromptSnapshotKeys({ deletes: deletedSnapshotKeys });
    await eventSource.emit(event_types.MESSAGE_DELETED, deletedId, chat.length);
    return CHAT_SAVE_RESULT.SAVED;
}

/**
 * Deletes a message from the chat by its ID, optionally asking for confirmation.
 * @param {number} id The ID of the message to delete.
 * @param {number} [swipeDeletionIndex] Deletes the swipe with that index.
 * @param {boolean} [askConfirmation=false] Whether to ask for confirmation before deleting.
 * @returns {Promise<boolean|undefined>} True after deletion, false after a persistence failure, or undefined when cancelled.
 */
export async function deleteMessage(id, swipeDeletionIndex = undefined, askConfirmation = false) {
    if (!isChatSynchronized()) return;
    const editTarget = activeMessageEditSession ? resolveActiveMessageEditSession() : null;
    if (editTarget && !editTarget.ok) {
        warnStaleMessageEdit();
        return;
    }
    if (editTarget?.ok) {
        id = editTarget.index;
        if (swipeDeletionIndex !== undefined && swipeDeletionIndex !== null && editTarget.swipeIndex !== null) {
            swipeDeletionIndex = editTarget.swipeIndex;
        }
    }

    if (!await ensureMessageEditable(id, 'delete this message')) {
        return;
    }

    const canDeleteSwipe = swipeDeletionIndex !== undefined && swipeDeletionIndex !== null;
    if (canDeleteSwipe) {
        if (swipeDeletionIndex < 0) {
            throw new Error('Swipe index cannot be negative');
        }
        if (!Array.isArray(chat[id].swipes)) {
            throw new Error('Message has no swipes to delete');
        }
        if (chat[id].swipes.length <= swipeDeletionIndex) {
            throw new Error('Swipe index out of bounds');
        }
    }

    const minId = getFirstDisplayedMessageId();
    const messageElement = chatElement.find(`.mes[mesid="${id}"]`);
    if (messageElement.length === 0) {
        return;
    }

    let deleteOnlySwipe = canDeleteSwipe;
    if (askConfirmation) {
        const result = await callGenericPopup(t`Are you sure you want to delete this message?`, POPUP_TYPE.CONFIRM, null, {
            okButton: canDeleteSwipe ? t`Delete Swipe` : t`Delete Message`,
            cancelButton: translate('Cancel'),
            customButtons: canDeleteSwipe ? [t`Delete Message`] : null,
        });
        if (!result) {
            return;
        }
        deleteOnlySwipe = canDeleteSwipe && result === POPUP_RESULT.AFFIRMATIVE; // Default button, not the custom one
    }

    if (deleteOnlySwipe) {
        return await deleteSwipe(swipeDeletionIndex, id) !== undefined;
    }

    if (editTarget?.ok) {
        await messageEditCancel(id);
    }

    const removed = chat[id];
    const deletedMessageUuid = chat[id]?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (currentChatFileNameLooksSqlite()) {
        const pendingSaveResult = await flushPendingSqliteMessageUpdateSave();
        if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
            await reloadCurrentChat();
            return false;
        }
    }

    if (!isChatSynchronized() || chat[id] !== removed) return false;
    const deletedSnapshotKeys = getPromptSnapshotKeysFromMessage(chat[id]);
    const originalLength = chat.length;
    chat.splice(id, 1);
    remapLoadedRangesAfterMessageDeletion(id);
    syncPartialChatRangeStateAfterMutation();
    const rekeys = [];
    const remapTimedWorldInfoIndex = createDeleteMessageIndexMapper(id);
    for (let messageIndex = id; messageIndex < chat.length; messageIndex++) {
        rekeyMessagePromptSnapshotKeys(chat[messageIndex], messageIndex, rekeys, { remapTimedWorldInfoIndex });
    }
    messageElement.remove();
    await recomputeTimedWorldInfo();

    chat_metadata['tainted'] = true;

    const startIndex = [0, minId].includes(id) ? id : null;
    updateViewMessageIds(startIndex);
    const saveResult = currentChatFileNameLooksSqlite()
        ? await saveSqliteMessageDeleteByUuid(deletedMessageUuid)
        : await saveChatConditional({ immediate: true });
    if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
        if (!isChatSynchronized() && recovery.reason === 'rejected' && chat.length === originalLength - 1) {
            chat.splice(id, 0, removed);
            remapLoadedRangesAfterMessageInsertion(id);
            markChatRangeLoaded(id);
            syncPartialChatRangeStateAfterMutation();
            await recomputeTimedWorldInfo();
            await renderMessageWindow(minId);
        }
        await reloadCurrentChat();
        return false;
    }
    await syncLatestPromptInspectorAfterMessageDeletion(id);
    await maintainPromptSnapshotKeys({ deletes: deletedSnapshotKeys, rekeys });

    if (this_edit_mes_id === id) {
        this_edit_mes_id = undefined;
        clearActiveMessageEditSession();
    }

    refreshSwipeButtons();

    await eventSource.emit(event_types.MESSAGE_DELETED, id, chat.length);
    return true;
}

/**
 * Defers a reload that would discard an active message draft.
 * @param {boolean} discardMessageEdit Whether the caller explicitly confirmed discarding the draft.
 * @returns {boolean} Whether the reload was deferred.
 */
function deferChatReloadForMessageEdit(discardMessageEdit = false) {
    if (discardMessageEdit || !hasVisibleMessageEditDraft()) {
        return false;
    }

    const wasAlreadyDeferred = Boolean(deferredAuthoritativeReloadChatIdentity);
    deferAuthoritativeReloadAfterMessageEdit();
    if (!wasAlreadyDeferred) {
        toastr.warning(t`A chat reload was deferred to preserve your open edit. Save or cancel the edit to apply it.`);
    }
    return true;
}

export const reloadChatMutex = new SimpleMutex(reloadCurrentChatUnsafe);

/**
 * Reloads the active chat unless an open edit requires the authoritative reload to be deferred.
 * @param {object} [options] Reload options accepted by reloadCurrentChatUnsafe.
 * @param {{messageId: number, message: ChatMessage, swipeId: number}} [options.deferredSwipe] Added swipe to display locally while saving is blocked.
 * @returns {Promise<boolean|void>} True only when the authoritative chat was loaded successfully.
 */
export async function reloadCurrentChat(options = {}) {
    if (!isChatSynchronized()) return false;
    if (deferChatReloadForMessageEdit(options.discardMessageEdit)) {
        return false;
    }

    try {
        // clearChat requires a completed save. A swipe can itself be waiting for this command.
        if (options.deferredSwipe && (hasActiveSwipeOperation() || isPendingStreamingSqliteMutationActive())) {
            const { messageId, message, swipeId } = options.deferredSwipe;
            if (chat[messageId] !== message) return false;
            if (message.swipe_id === swipeId) {
                addOneMessage(message, { type: 'swipe', forceId: messageId, scroll: false, showSwipes: false });
            }
            await updateSwipeCounter(messageId);
            return false;
        }
        return await reloadChatMutex.update(options);
    } finally {
        resumeChatRecovery();
    }
}

/**
 * Reloads the current chat unsafely, without mutex protection.
 * Use `reloadCurrentChat` instead to ensure thread safety.
 * @param {object} [options] Reload options.
 * @param {boolean} [options.flushPendingSave=true] Flush pending client saves before clearing the chat.
 * @param {boolean} [options.discardMessageEdit=false] Allow an explicitly confirmed reload to discard an open edit.
 * @returns {Promise<boolean>} Whether the authoritative chat was loaded successfully.
 */
export async function reloadCurrentChatUnsafe({ flushPendingSave = true, discardMessageEdit = false, replacement, authorization } = {}) {
    if (replacement && authorization && authorization === recovery && recovery.key === getActiveChatRevisionKey()) {
        flushPendingSave = false;
        discardMessageEdit = true;
        recovery.replacement = replacement;
    } else if (!isChatSynchronized() || replacement) return false;
    if (deferChatReloadForMessageEdit(discardMessageEdit)) {
        return false;
    }

    const deferredReloadAtStart = deferredAuthoritativeReloadChatIdentity;
    const deferredLoader = isLoaderVisible() ? null : deferLoader();

    const previous = replacement ? {
        messages: chat.slice(), metadata: structuredClone(chat_metadata), loadState: chatLoadState,
        revision: getChatSaveRevision(), identity: activeChatRevisionIdentity, key: activeChatRevisionOpaqueKey,
        created: chat_create_date, edit: activeMessageEditSession, editId: this_edit_mes_id,
        visibleStart: visibleChatStartId, visibleEnd: visibleChatEndId, scroll: chatElement.scrollTop(),
        dirty: chatSaveDirty, options: chatSaveRequestOptions, prompts: extension_prompts,
        autoEdit: pendingSqliteAutoEditMessage, deferredReload: deferredAuthoritativeReloadChatIdentity,
        pendingMetadata: capturePendingMetadataSave(),
        fileName: authorization?.firstSaveFileName ? getCurrentChatId() : null,
        nodes: chatElement.children().detach(),
    } : null;
    let completed = false;
    try {
        if (previous) {
            cancelPendingSqliteAutoEditSave();
            deferredAuthoritativeReloadChatIdentity = null;
            activeMessageEditSession = null;
            this_edit_mes_id = undefined;
        }
        preserveNeutralChat();
        await clearChat({ flushPendingSave, authorization });
        if (replacement) {
            if (authorization !== recovery) return false;
            if (authorization.firstSaveFileName) characters[this_chid].chat = authorization.firstSaveFileName;
            authorization.key = replacement.revisionChatKey = getActiveChatRevisionKey();
        }
        chat.length = 0;

        if (selected_group) {
            if (await getGroupChat(selected_group, true, replacement) !== true) return false;
        }
        else if (this_chid !== undefined) {
            if (await (replacement ? loadCharacterChat(replacement) : getChat()) !== true) return false;
        }
        else {
            resetChatState();
            restoreNeutralChat();
            await getCharacters();
            await ensureDeferredLoaderShown({ force: true });
            await waitForLoaderPaint();
            await printMessages();
            await eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId());
        }

        refreshSwipeButtons();
        if (deferredAuthoritativeReloadChatIdentity === deferredReloadAtStart) {
            deferredAuthoritativeReloadChatIdentity = null;
        }
        completed = true;
        return true;
    } finally {
        if (previous && !completed && authorization === recovery) {
            chat.length = 0;
            chat.length = previous.messages.length;
            previous.messages.forEach((message, index) => { chat[index] = message; });
            chat_metadata = previous.metadata;
            chatLoadState = previous.loadState;
            setChatSaveRevision(previous.revision);
            if (previous.fileName != null) characters[this_chid].chat = previous.fileName;
            activeChatRevisionIdentity = previous.identity;
            activeChatRevisionOpaqueKey = previous.key;
            chat_create_date = previous.created;
            activeMessageEditSession = previous.edit;
            this_edit_mes_id = previous.editId;
            visibleChatStartId = previous.visibleStart;
            visibleChatEndId = previous.visibleEnd;
            chatSaveDirty = previous.dirty;
            chatSaveRequestOptions = previous.options;
            pendingSqliteAutoEditMessage = previous.autoEdit;
            restorePendingMetadataSave(previous.pendingMetadata);
            deferredAuthoritativeReloadChatIdentity = previous.deferredReload;
            extension_prompts = previous.prompts;
            chatElement.children().remove();
            chatElement.append(previous.nodes).scrollTop(previous.scroll);
        } else if (previous) {
            previous.nodes.remove();
        }
        await deferredLoader?.clear();
    }
}

/** Keep rejected text available even after the edit/stream timers settle. */
function protectMutation(operation, draft) {
    if (isChatSynchronized() || recovery.replacement) return;
    if (['delete', 'truncate', 'regeneratePrepare'].includes(operation) && recovery.reason === 'rejected') return;
    recovery.version++;
    recovery.dirty = true;
    if (draft) recovery.drafts.add(draft);
    if (recovery.banner) showRecoveryWarning(recovery);
}

/** Capture only user-visible draft text, never metadata or prompt data. */
function recoveryDrafts(state) {
    const drafts = new Set(state.drafts);
    for (const field of chatElement.find('.edit_textarea, .reasoning_edit_textarea:visible')) {
        if (field.value) drafts.add(field.value);
    }
    if (pendingSqliteAutoEditMessage?.message?.mes) drafts.add(pendingSqliteAutoEditMessage.message.mes);
    return [...drafts];
}

function hasRecoveryWork(state) {
    return state.dirty || state.reason === 'uncertain' || hasActiveMessageEditSession()
        || pendingSqliteAutoEditMessage || chatSaveDirty || hasPendingDebouncedChatSave()
        || hasPendingMetadataSave() || isChatSaving || isPendingStreamingSqliteMutationActive()
        || hasActiveSwipeOperation() || is_send_press;
}

/** The warning stays outside the message list so rerenders cannot dismiss it. */
function showRecoveryWarning(state) {
    if (state !== recovery || isChatSynchronized()) return;
    const banner = state.banner ??= $('<div role="status" class="flex-container alignItemsCenter">').prependTo('#form_sheld');
    banner.empty().append($('<span>').text(t`Chat out of sync. Saving and reply placement are paused. Pending replies expire after 7 days.`));
    if (state.pendingRequest && !state.retrying && /^(?:\/api\/chats\/(?:group\/)?(?:message\/(?:append|update|delete|move|clone|insert|visibility)|message-visibility|metadata|truncate-after|regenerate-prepare|save)|\/api\/chats\/sync-user-persona|\/api\/stmb\/(?:operations|save-memory|save-group-memory))$/.test(state.pendingRequest.request.url)) {
        $('<button type="button" class="menu_button">').text(t`Retry pending save`)
            .on('click', async () => {
                if (state.busy || state.retrying || state !== recovery || state.key !== getActiveChatRevisionKey()) return;
                state.retrying = true;
                try {
                    if (await Popup.show.confirm(t`Retry pending save`, t`This save may already have committed. Retrying may apply the original change.`) !== POPUP_RESULT.AFFIRMATIVE) return;
                    if (state !== recovery || state.key !== getActiveChatRevisionKey() || !state.pendingRequest) return;
                    await queueAcknowledgedChatRevisionRequest(null, state.pendingRequest);
                } finally {
                    state.retrying = false;
                    showRecoveryWarning(state);
                }
                await recoverChat(state, true);
            }).appendTo(banner);
    }
    recoveryDrafts(state).forEach((text, index) => {
        $('<button type="button" class="menu_button">').text(t`Copy draft` + ' ' + (index + 1))
            .on('click', async () => {
                const draft = recoveryDrafts(state)[index];
                if (draft) await copyText(draft);
            }).appendTo(banner);
    });
    $('<button type="button" class="menu_button">').text(t`Refresh Chat From Server`)
        .on('click', () => void recoverChat(state, true)).appendTo(banner);
}

/** Stage a validated tail before releasing any local edits or pending work. */
async function recoverChat(state, manual = false) {
    const current = () => state === recovery && state.key === getActiveChatRevisionKey();
    if (!current() || state.busy || state.retrying) return;
    state.busy = true;
    try {
        showRecoveryWarning(state);
        await chatRevisionOperationQueue;
        if (state.settlingSave) {
            if (await state.settlingSave !== CHAT_SAVE_RESULT.SAVED) state.dirty = true;
            state.settlingSave = null;
        }
        if (!current()) return;
        if (state.kept && !manual) return;
        state.kept = false;
        const version = state.version;
        const drafts = recoveryDrafts(state);
        const metadataSnapshot = JSON.stringify(chat_metadata);
        if (!manual && state.reason === 'stmb' && (drafts.length || hasRecoveryWork(state))) {
            recovery = null;
            state.banner?.remove();
            refreshAfterStmbSave(state.minimumRevision);
            return;
        }
        const discard = manual || state.reason === 'manual' || hasRecoveryWork(state);
        if (discard && (manual || state.reason !== 'manual')) {
            const choice = await Popup.show.confirm(t`Refresh Chat From Server`,
                t`This will discard unsaved browser-side chat changes and replace the current chat with the server version.`,
                { okButton: t`Refresh`, cancelButton: t`Keep my changes` });
            if (choice !== POPUP_RESULT.AFFIRMATIVE) {
                state.kept = true;
                return;
            }
        }
        if (!current()) return;
        if (is_send_press || isPendingStreamingSqliteMutationActive() || hasActiveSwipeOperation() || messageEditSaveInFlight) {
            state.waiting = true;
            if (state.reason === 'manual') state.reason = 'changed';
            return;
        }
        const minimumRevision = Math.max(getChatSaveRevision(), state.minimumRevision ?? 0);
        const count = getInitialChatDisplayCount();
        const fileName = state.firstSaveFileName ?? state.pendingRequest?.request.firstSaveFileName;
        let payload = await fetchChunkedChat({ count, fileName });
        if (!current()) return;
        if (payload.chat_repaired) payload = await fetchChunkedChat({ count, fileName });
        if (!chunkedPayloadIncludesLatestTail(payload)) payload = await fetchLatestTailForPayload(payload, { count, fileName });
        if (!current()) return;
        const { header, messages } = validateChunkedChatPayload(payload, { requireLatestTail: true });
        const revision = header?.chat_revision ?? payload.chat_revision;
        if (payload.chat_repaired || !Number.isSafeInteger(revision) || revision < 0 || payload.revisionChatKey !== state.key
            || messages.some(message => !message || !message[AIKOBOTS_MESSAGE_UUID_KEY])) throw new Error('Invalid replacement');
        if (revision < minimumRevision) {
            if (manual) toastr.error(t`Chat refresh failed. Please retry.`);
            return;
        }
        if (state.pendingRequest && (revision <= state.pendingRequest.baseRevision || state.pendingRequest.request.firstSaveFileName || state.pendingRequest.requestBody.force_push || state.pendingRequest.request.url.startsWith('/api/stmb/'))) {
            showRecoveryWarning(state);
            if (manual) toastr.warning(t`The server has not confirmed the pending save. Retry it before refreshing, or leave the chat to discard local changes.`);
            return;
        }
        if (version !== state.version || metadataSnapshot !== JSON.stringify(chat_metadata) || (!discard && hasRecoveryWork(state))
            || JSON.stringify(drafts) !== JSON.stringify(recoveryDrafts(state))) {
            state.kept = true;
            showRecoveryWarning(state);
            toastr.warning(t`The chat changed during refresh. Your changes were kept. Refresh again to continue.`);
            return;
        }
        if (reloadChatMutex.isBusy) {
            state.waiting = true;
            return;
        }
        const anchor = isViewingLiveTail() ? null : chatElement.children('.mes').toArray().find(el =>
            el.getBoundingClientRect().bottom > chatElement[0].getBoundingClientRect().top);
        const position = anchor ? Number(anchor.getAttribute('mesid')) : null;
        const uuid = chat[position]?.[AIKOBOTS_MESSAGE_UUID_KEY];
        const offset = anchor?.getBoundingClientRect().top;
        for (const draft of drafts) state.drafts.add(draft);
        if (fileName) state.firstSaveFileName = fileName;
        const restored = await reloadChatMutex.update({ replacement: payload, authorization: state });
        if (restored !== true) throw new Error('Reload unavailable');
        state.banner?.remove();
        if (recovery !== state) return;
        recovery = null;
        if (state.firstSaveFileName) {
            await finalizeFirstCharacterChatSave(state.firstSaveFileName);
            if (state.key !== getActiveChatRevisionKey()) return;
        }
        if (uuid && chat.length) {
            const key = getActiveChatRevisionKey();
            const target = Math.min(position, chat.length - 1);
            const rendered = await jumpToMessageWindow(target).catch(() => null);
            if (key !== getActiveChatRevisionKey()) return;
            const element = rendered?.length && chatElement.children('.mes').toArray()
                .find(el => chat[Number(el.getAttribute('mesid'))]?.[AIKOBOTS_MESSAGE_UUID_KEY] === uuid);
            if (element) chatElement[0].scrollTop += element.getBoundingClientRect().top - offset;
        }
        if (state.reason === 'rejected') toastr.info(t`Chat refreshed. The last action was rejected. Please retry it.`);
        else if (state.reason === 'uncertain') toastr.warning(t`Chat refreshed. Check whether your change was saved before retrying.`);
        else toastr.success(t`Chat refreshed from server`);
        void reviewStmbOperations({ auto: true });
        void resumePendingGenerationForCurrentChat({ retry: true, refreshed: true });
    } catch {
        if (state === recovery && (state.replacement || current())) {
            state.replacement = null;
            state.key = getActiveChatRevisionKey();
            showRecoveryWarning(state);
            toastr.error(t`Chat refresh failed. Please retry.`);
        }
    } finally {
        state.busy = false;
        if (state.resumeRequested) {
            state.resumeRequested = false;
            setTimeout(resumeChatRecovery, 0);
        }
    }
}

/** Resume a deferred refresh once the current generation or reload settles. */
function resumeChatRecovery() {
    if (!recovery?.waiting) return;
    if (recovery.busy) {
        recovery.resumeRequested = true;
        return;
    }
    recovery.waiting = false;
    void recoverChat(recovery);
}

/** Replace browser changes only after explicit confirmation. */
async function refreshCurrentChatFromServer() {
    if (!hasActiveChatContext()) return;
    if (!selected_group && this_chid === undefined && name2 === neutralCharacterName) {
        toastr.info(t`This temporary chat has not been saved yet.`);
        return;
    }
    if (!isChatSynchronized()) return recoverChat(recovery, true);
    if (isCurrentCharacterChatTemporary()) {
        toastr.info(t`This temporary chat has not been saved yet.`);
        return;
    }
    const key = getActiveChatRevisionKey();
    const choice = await Popup.show.confirm(t`Refresh Chat From Server`,
        t`This will discard unsaved browser-side chat changes and replace the current chat with the server version.`,
        { okButton: t`Refresh`, cancelButton: t`Cancel` });
    if (choice !== POPUP_RESULT.AFFIRMATIVE || key !== getActiveChatRevisionKey() || !isChatSynchronized()) return;
    requireChatRecovery('manual');
}

/**
 * Send the message currently typed into the chat box.
 */
export async function sendTextareaMessage() {
    if (is_send_press) return;
    if (isExecutingCommandsFromChatInput) return;
    if (!isChatSynchronized()) {
        toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
        return;
    }

    is_send_press = true;
    setGenerationPreflightIndicator(true);

    try {
        let generateType = 'normal';
        // "Continue on send" is activated when the user hits "send" (or presses enter) on an empty chat box, and the last
        // message was sent from a character (not the user or the system).
        const textareaText = String($('#send_textarea').val());
        if (power_user.continue_on_send &&
            !hasPendingFileAttachment() &&
            !textareaText &&
            !selected_group &&
            chat.length &&
            !chat[chat.length - 1]['is_user'] &&
            !chat[chat.length - 1]['is_system']
        ) {
            generateType = 'continue';
        }

        if (textareaText && !selected_group && this_chid === undefined && name2 !== neutralCharacterName) {
            await newAssistantChat({ temporary: false, allowRecoveryDiscard: false });
        }

        if (!isChatSynchronized()) {
            unblockGeneration();
            toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
            return;
        }
        return await Generate(generateType, { consumeComposer: generateType === 'normal' });
    } catch (error) {
        unblockGeneration();

        if (abortController?.signal?.aborted || error?.name === 'AbortError' || error?.generationCancellationReported) {
            return;
        }

        console.error('sendTextareaMessage failed', error);

        if (typeof error?.message === 'string' && error.message) {
            toastr.error(error.message, t`Generation failed`, { timeOut: 10000, extendedTimeOut: 20000, preventDuplicates: true });
        } else {
            toastr.error(t`Check the browser console for details.`, t`Generation failed`, { timeOut: 10000, extendedTimeOut: 20000, preventDuplicates: true });
        }

        return;
    } finally {
        setGenerationPreflightIndicator(false);
    }
}

/**
 * Formats the message text into an HTML string using Markdown and other formatting.
 * @param {string} mes Message text
 * @param {string} ch_name Character name
 * @param {boolean} isSystem If the message was sent by the system
 * @param {boolean} isUser If the message was sent by the user
 * @param {number} messageId Message index in chat array
 * @param {object} [sanitizerOverrides] DOMPurify sanitizer option overrides
 * @param {boolean} [isReasoning] If the message is reasoning output
 * @returns {string} HTML string
 */
export function messageFormatting(mes, ch_name, isSystem, isUser, messageId, sanitizerOverrides = {}, isReasoning = false) {
    if (!mes) {
        return '';
    }

    if (Number(messageId) === 0 && !isSystem && !isUser && !isReasoning) {
        const mesBeforeReplace = mes;
        const chatMessage = chat[messageId];
        mes = substituteParams(mes, undefined, ch_name);
        if (chatMessage && chatMessage.mes === mesBeforeReplace && chatMessage.extra?.display_text !== mesBeforeReplace) {
            chatMessage.mes = mes;
        }
    }

    mesForShowdownParse = mes;

    // Force isSystem = false on comment messages so they get formatted properly
    if (ch_name === COMMENT_NAME_DEFAULT && isSystem && !isUser) {
        isSystem = false;
    }

    // Let hidden messages have markdown
    if (isSystem && ch_name !== systemUserName) {
        isSystem = false;
    }

    // Prompt bias replacement should be applied on the raw message
    const replacedPromptBias = power_user.user_prompt_bias && substituteParams(power_user.user_prompt_bias);
    if (!power_user.show_user_prompt_bias && ch_name && !isUser && !isSystem && replacedPromptBias && mes.startsWith(replacedPromptBias)) {
        mes = mes.slice(replacedPromptBias.length);
    }

    if (!isSystem) {
        function getRegexPlacement() {
            try {
                if (isReasoning) {
                    return regex_placement.REASONING;
                }
                if (isUser) {
                    return regex_placement.USER_INPUT;
                } else if (chat[messageId]?.extra?.type === 'narrator') {
                    return regex_placement.SLASH_COMMAND;
                } else {
                    return regex_placement.AI_OUTPUT;
                }
            } catch {
                return regex_placement.AI_OUTPUT;
            }
        }

        const regexPlacement = getRegexPlacement();
        const usableMessages = chat.map((x, index) => ({ message: x, index: index })).filter(x => !x.message.is_system);
        const indexOf = usableMessages.findIndex(x => x.index === Number(messageId));
        const depth = messageId >= 0 && indexOf !== -1 ? (usableMessages.length - indexOf - 1) : undefined;

        mes = MessageFormatter.runStage(MessageFormatter.stage.BEFORE_REGEX, mes, {
            characterName: ch_name,
            ch_name,
            isSystem,
            isUser,
            messageId,
            isReasoning,
        });

        // Always override the character name
        mes = getRegexedString(mes, regexPlacement, {
            characterOverride: ch_name,
            isMarkdown: true,
            depth: depth,
        });

        mes = MessageFormatter.runStage(MessageFormatter.stage.AFTER_REGEX, mes, {
            characterName: ch_name,
            ch_name,
            isSystem,
            isUser,
            messageId,
            isReasoning,
        });
    }

    if (power_user.auto_fix_generated_markdown) {
        mes = fixMarkdown(mes, true);
    }

    if (!isSystem && power_user.encode_tags) {
        mes = canUseNegativeLookbehind()
            ? mes.replaceAll('<', '&lt;').replace(new RegExp('(?<!^|\\n\\s*)>', 'g'), '&gt;')
            : mes.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    }

    // Make sure reasoning strings are always shown, even if they include "<" or ">"
    [power_user.reasoning.prefix, power_user.reasoning.suffix].forEach((reasoningString) => {
        if (!reasoningString || !reasoningString.trim().length) {
            return;
        }
        // Only replace the first occurrence of the reasoning string
        if (mes.includes(reasoningString)) {
            mes = mes.replace(reasoningString, escapeHtml(reasoningString));
        }
    });

    if (!isSystem) {
        // Save double quotes in tags as a special character to prevent them from being encoded
        if (!power_user.encode_tags) {
            mes = mes.replace(/<([^>]+)>/g, function (_, contents) {
                return '<' + contents.replace(/"/g, '\ufffe') + '>';
            });
        }

        mes = mes.replace(
            /<style>[\s\S]*?<\/style>|```[\s\S]*?```|~~~[\s\S]*?~~~|``[\s\S]*?``|`[\s\S]*?`|(".*?")|(\u201C.*?\u201D)|(\u00AB.*?\u00BB)|(\u300C.*?\u300D)|(\u300E.*?\u300F)|(\uFF02.*?\uFF02)/gim,
            function (match, p1, p2, p3, p4, p5, p6) {
                if (p1) {
                    // English double quotes
                    return `<q>"${p1.slice(1, -1)}"</q>`;
                } else if (p2) {
                    // Curly double quotes “ ”
                    return `<q>“${p2.slice(1, -1)}”</q>`;
                } else if (p3) {
                    // Guillemets « »
                    return `<q>«${p3.slice(1, -1)}»</q>`;
                } else if (p4) {
                    // Corner brackets 「 」
                    return `<q>「${p4.slice(1, -1)}」</q>`;
                } else if (p5) {
                    // White corner brackets 『 』
                    return `<q>『${p5.slice(1, -1)}』</q>`;
                } else if (p6) {
                    // Fullwidth quotes ＂ ＂
                    return `<q>＂${p6.slice(1, -1)}＂</q>`;
                } else {
                    // Return the original match if no quotes are found
                    return match;
                }
            },
        );

        // Restore double quotes in tags
        if (!power_user.encode_tags) {
            mes = mes.replace(/\ufffe/g, '"');
        }

        mes = mes.replaceAll('\\begin{align*}', '$$');
        mes = mes.replaceAll('\\end{align*}', '$$');
        mes = converter.makeHtml(mes);

        mes = mes.replace(/<code(.*)>[\s\S]*?<\/code>/g, function (match) {
            // Firefox creates extra newlines from <br>s in code blocks, so we replace them before converting newlines to <br>s.
            return match.replace(/\n/gm, '\u0000');
        });
        mes = mes.replace(/\u0000/g, '\n'); // Restore converted newlines
        mes = mes.trim();

        mes = mes.replace(/<code(.*)>[\s\S]*?<\/code>/g, function (match) {
            return match.replace(/&amp;/g, '&');
        });

        mes = MessageFormatter.runStage(MessageFormatter.stage.AFTER_MARKDOWN, mes, {
            characterName: ch_name,
            ch_name,
            isSystem,
            isUser,
            messageId,
            isReasoning,
        });
    }

    if (!power_user.allow_name2_display && ch_name && !isUser && !isSystem) {
        mes = mes.replace(new RegExp(`(^|\n)${escapeRegex(ch_name)}:`, 'g'), '$1');
    }

    const { MESSAGE_ALLOW_SYSTEM_UI: messageAllowSystemUi = false, ...domPurifyOverrides } = sanitizerOverrides;
    /** @type {import('dompurify').Config & { RETURN_DOM_FRAGMENT: false; RETURN_DOM: false }} */
    const config = {
        RETURN_DOM: false,
        RETURN_DOM_FRAGMENT: false,
        RETURN_TRUSTED_TYPE: false,
        ADD_TAGS: ['custom-style'],
        ...domPurifyOverrides,
    };
    mes = encodeStyleTags(mes);
    mes = sanitizeMessageHtml(mes, config, { allowSystemUi: messageAllowSystemUi });
    mes = decodeStyleTags(mes, { prefix: '.mes_text ' });

    return mes;
}

/**
 * Inserts or replaces an SVG icon adjacent to the provided message's timestamp.
 *
 * If the `extra.api` is "openai" and `extra.model` contains the substring "claude",
 * the function fetches the "claude.svg". Otherwise, it fetches the SVG named after
 * the value in `extra.api`.
 *
 * @param {JQuery<HTMLElement>} mes - The message element containing the timestamp where the icon should be inserted or replaced.
 * @param {Object} extra - Contains the API and model details.
 * @param {string} extra.api - The name of the API, used to determine which SVG to fetch.
 * @param {string} extra.model - The model name, used to check for the substring "claude".
 */
function insertSVGIcon(mes, extra) {
    // Determine the SVG filename
    let modelName;

    // Claude on OpenRouter or Anthropic
    if (extra.api === 'openai' && extra.model?.toLowerCase().includes('claude')) {
        modelName = 'claude';
    }
    // OpenAI on OpenRouter
    else if (extra.api === 'openai' && extra.model?.toLowerCase().includes('openai')) {
        modelName = 'openai';
    }
    // OpenRouter website model or other models
    else if (extra.api === 'openai' && (extra.model === null || extra.model?.toLowerCase().includes('/'))) {
        modelName = 'openrouter';
    }
    // Everything else
    else {
        modelName = extra.api;
    }

    const insertOrReplaceSVG = (image, className, targetSelector, insertBefore) => {
        image.onload = async function () {
            let existingSVG = insertBefore ? mes.find(targetSelector).prev(`.${className}`) : mes.find(targetSelector).next(`.${className}`);
            if (existingSVG.length) {
                existingSVG.replaceWith(image);
            } else {
                if (insertBefore) mes.find(targetSelector).before(image);
                else mes.find(targetSelector).after(image);
            }
            await SVGInject(image);
        };
    };

    const createModelImage = (className, targetSelector, insertBefore) => {
        const image = new Image();
        image.classList.add('icon-svg', className);
        image.src = `/img/${modelName}.svg`;
        image.title = `${extra?.api ? extra.api + ' - ' : ''}${extra?.model ?? ''}`;
        insertOrReplaceSVG(image, className, targetSelector, insertBefore);
    };

    createModelImage('timestamp-icon', '.timestamp');
    createModelImage('thinking-icon', '.mes_reasoning_header_title', true);
}


function getMessageFromTemplate({
    mesId,
    swipeId,
    characterName,
    isUser,
    avatarImg,
    bias,
    isSystem,
    title,
    timerValue,
    timerTitle,
    bookmarkLink,
    forceAvatar,
    timestamp,
    tokenCount,
    extra,
    type,
    isPromptHidden,
}) {
    const mes = messageTemplate.clone();
    mes.attr({
        'mesid': mesId,
        'swipeid': swipeId,
        'ch_name': characterName,
        'is_user': isUser,
        'is_system': !!(isPromptHidden ?? isSystem),
        'bookmark_link': bookmarkLink,
        'force_avatar': !!forceAvatar,
        'timestamp': timestamp,
        ...(type ? { type } : {}),
    });
    mes.find('.avatar img').attr('src', avatarImg);
    mes.find('.ch_name .name_text').text(characterName);
    mes.find('.mes_bias').html(bias);
    mes.find('.timestamp').text(timestamp).attr('title', `${extra?.api ? extra.api + ' - ' : ''}${extra?.model ?? ''}`);
    mes.find('.mesIDDisplay').text(t`#${mesId}`);
    tokenCount && mes.find('.tokenCounterDisplay').text(t`${tokenCount}t`);
    title && mes.attr('title', title);
    timerValue && mes.find('.mes_timer').attr('title', timerTitle).text(timerValue);
    bookmarkLink && updateBookmarkDisplay(mes);

    updateReasoningUI(mes);

    if (power_user.timestamp_model_icon && extra?.api) {
        insertSVGIcon(mes, extra);
    }

    return mes;
}

/**
 * Re-renders a message block with updated content.
 * @param {number} messageId Message ID
 * @param {object} message Message object
 * @param {object} [options={}] Optional arguments
 * @param {boolean} [options.rerenderMessage=true] Whether to re-render the message content (inside <c>.mes_text</c>)
 */
export function updateMessageBlock(messageId, message, { rerenderMessage = true } = {}) {
    const messageElement = chatElement.find(`[mesid="${messageId}"]`);
    if (rerenderMessage) {
        const text = message?.extra?.display_text ?? message.mes;
        messageElement.find('.mes_text').html(messageFormatting(text, message.name, message.is_system, message.is_user, messageId, {}, false));
    }

    updateReasoningUI(messageElement);

    addCopyToCodeBlocks(messageElement);
    appendMediaToMessage(message, messageElement);
}

/**
 * Ensures that the message media properties are arrays, adding getters/setters for single media items.
 * @param {ChatMessage} mes Message object
 */
export function ensureMessageMediaIsArray(mes) {
    /**
     * Determines if a property of an object is a plain property (not a getter/setter or non-enumerable).
     * @param {object} obj Object to check
     * @param {string} name Property name
     * @returns {boolean} True if the property is a plain property, false otherwise
     */
    function isPlainObjectProperty(obj, name) {
        const hasProperty = Object.hasOwn(obj, name);
        if (hasProperty) {
            const descriptor = Object.getOwnPropertyDescriptor(obj, name);
            return descriptor && descriptor.enumerable && descriptor.configurable && descriptor.writable;
        }
        return false;
    }

    /**
     * Determines if a property of an object is a getter (not a plain property).
     * @param {object} obj Object to check
     * @param {string} name Property name
     * @returns {boolean} True if the property is a getter, false otherwise
     */
    function isGetterObjectProperty(obj, name) {
        const hasProperty = Object.hasOwn(obj, name);
        if (hasProperty) {
            const descriptor = Object.getOwnPropertyDescriptor(obj, name);
            return descriptor && typeof descriptor.get === 'function';
        }
        return false;
    }

    /**
     * Adds a plain property to an object that wraps around an array property.
     * @param {object} obj Object to add property to
     * @param {string} plainProperty Plain property name
     * @param {string} arrayProperty Array property to back the plain property
     * @param {(value: any) => boolean} [filterFn] Optional filter function to apply when getting/setting the plain property
     * @param {(value: any) => any} [mapFn] Optional map function to apply when getting/setting the plain property
     */
    function addArrayAutoWrapper(obj, plainProperty, arrayProperty, filterFn = () => true, mapFn = (t) => t) {
        // If the plain property is already a getter, do nothing.
        const hasGetterProperty = isGetterObjectProperty(obj, plainProperty);
        if (hasGetterProperty) {
            return;
        }

        // Define the plain property as a getter/setter that wraps around the array property.
        Object.defineProperty(obj, plainProperty, {
            // Getting the plain property returns the first item in the array property, or undefined if the array is empty.
            get: function () {
                console.trace(`Attempting to GET an array-wrapped property '${plainProperty}'. Use the array property '${arrayProperty}' instead.`);
                const array = Array.isArray(this[arrayProperty]) ? this[arrayProperty].filter(filterFn).map(mapFn) : [];
                return array.length > 0 ? array[0] : void 0;
            },
            // Setting the plain property is not supported, as it would be ambiguous.
            set: function () {
                console.trace(`Attempting to SET an array-wrapped property '${plainProperty}'. Use the array property '${arrayProperty}' instead.`);
            },
            // Exclude the property from JSON serialization and from being listed in for...in loops.
            enumerable: false,
            // Make the property non-configurable to prevent deletion or redefinition.
            configurable: false,
        });
    }

    /**
     * Migrates image swipes from a single image property to an array.
     * @param {ChatMessageExtra} obj
     */
    function migrateMediaToArray(obj) {
        if (isPlainObjectProperty(obj, 'file')) {
            if (!Array.isArray(obj.files)) {
                obj.files = [];
            }
            const fileValue = obj.file;
            delete obj.file;
            if (fileValue) {
                obj.files.push(fileValue);
            }
        }

        if (Array.isArray(obj.image_swipes)) {
            if (!Array.isArray(obj.media)) {
                obj.media = [];
            }
            for (const swipe of obj.image_swipes) {
                if (swipe && typeof swipe === 'string') {
                    obj.media_display = MEDIA_DISPLAY.GALLERY;
                    obj.media.push({ type: MEDIA_TYPE.IMAGE, url: swipe });
                }
            }
            delete obj.image_swipes;
        }

        if (isPlainObjectProperty(obj, 'image')) {
            if (!Array.isArray(obj.media)) {
                obj.media = [];
            }
            const imageValue = obj.image;
            delete obj.image;
            if (imageValue && typeof imageValue === 'string') {
                obj.media.push({ type: MEDIA_TYPE.IMAGE, url: imageValue });
            }
            if (obj.media_display === MEDIA_DISPLAY.GALLERY) {
                const selectedIndex = obj.media.findIndex(t => t.url === imageValue);
                if (selectedIndex > -1) {
                    obj.media_index = selectedIndex;
                }
            }
            obj.media = obj.media.filter((v, i, a) => i === a.findIndex(t => t.url === v.url));
        }

        if (isPlainObjectProperty(obj, 'video')) {
            if (!Array.isArray(obj.media)) {
                obj.media = [];
            }
            const videoValue = obj.video;
            delete obj.video;
            if (videoValue && typeof videoValue === 'string') {
                obj.media.push({ type: MEDIA_TYPE.VIDEO, url: videoValue });
            }
        }
    }

    if (!mes || !mes.extra || typeof mes.extra !== 'object') {
        return;
    }

    migrateMediaToArray(mes.extra);
    addArrayAutoWrapper(mes.extra, 'file', 'files');
    addArrayAutoWrapper(mes.extra, 'image', 'media', (t) => t.type === MEDIA_TYPE.IMAGE, (t) => t.url);
    addArrayAutoWrapper(mes.extra, 'video', 'media', (t) => t.type === MEDIA_TYPE.VIDEO, (t) => t.url);

    if (Array.isArray(mes.extra.media)) {
        mes.extra.media.forEach(hydrateMediaAttachment);
        if (mes.extra.media.some(attachment => attachment?.type === MEDIA_TYPE.IMAGE && !attachment?.mediaId && attachment?.url)) {
            void backfillImageMediaIdsForMessages([mes], { persist: true });
        }
    }
}

/**
 * Gets the media display setting for a message.
 * @param {ChatMessage} mes Message object
 * @returns {MEDIA_DISPLAY} Media display setting
 */
export function getMediaDisplay(mes) {
    const value = mes?.extra?.media_display || power_user.media_display || MEDIA_DISPLAY.LIST;
    return Object.values(MEDIA_DISPLAY).includes(value) ? value : MEDIA_DISPLAY.LIST;
}

/**
 * Gets the media index for a message.
 * @param {ChatMessage} mes Message object
 * @returns {number} Media index
 */
export function getMediaIndex(mes) {
    if (!Array.isArray(mes?.extra?.media)) {
        return 0;
    }
    const value = mes.extra?.media_index;
    if (isNaN(value) || value < 0 || value >= mes.extra.media.length) {
        return 0;
    }
    return value;
}

/**
 * Appends image or file to the message element.
 * @param {ChatMessage} mes Message object
 * @param {JQuery<HTMLElement>} messageElement Message element
 * @param {string} [scrollBehavior] Scroll behavior when adjusting scroll position
 */
export function appendMediaToMessage(mes, messageElement, scrollBehavior = SCROLL_BEHAVIOR.ADJUST) {
    ensureMessageMediaIsArray(mes);

    const fileWrapper = messageElement.find('.mes_file_wrapper');
    const mediaWrapper = messageElement.find('.mes_media_wrapper');

    const hasMedia = Array.isArray(mes?.extra?.media) && mes.extra.media.length > 0;
    const hasFiles = Array.isArray(mes?.extra?.files) && mes.extra.files.length > 0;
    const mediaDisplay = hasMedia ? getMediaDisplay(mes) : null;
    const hideMessageText = hasMedia && mes?.extra?.inline_image === false;

    const mediaBlocks = [];
    const mediaPromises = [];

    const chatHeight = (hasMedia || hasFiles) ? chatElement.prop('scrollHeight') : 0;
    const scrollPosition = (hasMedia || hasFiles) ? chatElement.scrollTop() : 0;
    const doAdjustScroll = () => {
        if (!hasMedia && !hasFiles) {
            return;
        }
        if (scrollBehavior === SCROLL_BEHAVIOR.NONE) {
            return;
        }
        if (scrollBehavior === SCROLL_BEHAVIOR.KEEP) {
            chatElement.scrollTop(scrollPosition);
            return;
        }
        const newChatHeight = chatElement.prop('scrollHeight');
        const diff = newChatHeight - chatHeight;
        chatElement.scrollTop(scrollPosition + diff);
    };

    // Set media display attribute
    messageElement.attr('data-media-display', mediaDisplay);
    // Toggle text visibility
    messageElement.find('.mes_text').toggleClass('displayNone', hideMessageText);

    /**
     * Appends a single image attachment to the message element.
     * @param {MediaAttachment} attachment Image attachment object
     * @param {number} index Index of the image attachment
     * @returns {JQuery<HTMLElement>} The appended image container element
     */
    function appendImageAttachment(attachment, index) {
        const template = $('#message_image_template .mes_img_container').clone();
        template.attr('data-index', index);
        const attachmentUrl = getMediaAttachmentUrl(attachment);

        if (attachment.status === 'unavailable' || !attachmentUrl) {
            template.addClass('mes_img_container_unavailable');
            template.find('.mes_media_enlarge, .mes_img_caption').remove();
            template.find('.mes_img').remove();
            const unavailable = $('<div />', { class: 'mes_img mes_img_unavailable' });
            $('<div />', { class: 'mes_img_unavailable_title', text: attachment.title || t`Image unavailable` }).appendTo(unavailable);
            $('<div />', { class: 'mes_img_unavailable_error', text: attachment.error || t`This image could not be ingested and was skipped.` }).appendTo(unavailable);
            template.append(unavailable);
            mediaBlocks.push(template);
            return template;
        }

        const image = template.find('.mes_img');
        image.attr('src', attachmentUrl);
        image.attr('title', attachment.title || mes.extra.title || '');
        mediaPromises.push(new Promise((resolve) => {
            function onLoad() {
                image.removeAttr('alt');
                image.removeClass('error');
                resolve();
            }
            function onError() {
                image.attr('alt', '');
                image.addClass('error');
                resolve();
            }
            if (image.prop('complete')) {
                onLoad();
            } else {
                image.off('load').on('load', onLoad);
                image.off('error').on('error', onError);
            }
        }));

        mediaBlocks.push(template);
        return template;
    }

    /**
     * Appends a single video attachment to the message element.
     * @param {MediaAttachment} attachment Video attachment object
     * @param {number} index Index of the video attachment
     * @returns {JQuery<HTMLElement>} The appended video container element
     */
    function appendVideoAttachment(attachment, index) {
        const template = $('#message_video_template .mes_video_container').clone();
        template.attr('data-index', index);

        const video = template.find('.mes_video');
        video.attr('src', attachment.url);
        video.attr('title', attachment.title || mes.extra.title || '');
        mediaPromises.push(new Promise((resolve) => {
            function onLoad() {
                resolve();
            }
            function onError() {
                video.addClass('error');
                resolve();
            }
            if (video.prop('readyState') >= HTMLMediaElement.HAVE_CURRENT_DATA) {
                onLoad();
            } else {
                video.off('loadeddata').on('loadeddata', onLoad);
                video.off('error').on('error', onError);
            }
        }));

        mediaBlocks.push(template);
        return template;
    }

    /**
     * Appends a single audio attachment to the message element.
     * @param {MediaAttachment} attachment Audio attachment object
     * @param {number} index Index of the audio attachment
     * @returns {JQuery<HTMLElement>} The appended audio container element
     */
    function appendAudioAttachment(attachment, index) {
        const template = $('#message_audio_template .mes_audio_container').clone();
        template.attr('data-index', index);
        const audio = template.find('.mes_audio');
        audio.attr('src', attachment.url);
        audio.attr('title', attachment.title || mes.extra.title || '');

        mediaPromises.push(new Promise((resolve) => {
            function onLoad() {
                resolve();
            }
            function onError() {
                audio.addClass('error');
                resolve();
            }
            if (audio.prop('readyState') >= HTMLMediaElement.HAVE_CURRENT_DATA) {
                onLoad();
            } else {
                audio.off('loadeddata').on('loadeddata', onLoad);
                audio.off('error').on('error', onError);
            }
        }));

        new AudioPlayer(audio.get(0), template.get(0));

        mediaBlocks.push(template);
        return template;
    }

    /**
     * Appends a media attachment to the message element.
     * @param {MediaAttachment} attachment Media attachment object
     * @param {number} index Index of the media attachment
     * @returns {JQuery<HTMLElement>} The appended media container element
     */
    function appendMediaAttachment(attachment, index) {
        if (!attachment.type) {
            attachment.type = MEDIA_TYPE.IMAGE;
        }
        switch (attachment.type) {
            case MEDIA_TYPE.IMAGE:
                return appendImageAttachment(attachment, index);
            case MEDIA_TYPE.VIDEO:
                return appendVideoAttachment(attachment, index);
            case MEDIA_TYPE.AUDIO:
                return appendAudioAttachment(attachment, index);
        }

        console.warn(`Unknown media type: ${attachment.type}, defaulting to image.`, attachment);
        return appendImageAttachment(attachment, index);
    }

    /**
     * Saves the current playback times of media elements in the message.
     * @returns {Map<string, MediaState>} Media playback times by source URL
     */
    function saveMediaStates() {
        const states = new Map();
        const media = mediaWrapper.find('video, audio');
        media.each((_, element) => {
            if (element instanceof HTMLMediaElement) {
                if (!element.currentSrc || element.readyState === HTMLMediaElement.HAVE_NOTHING) {
                    return;
                }
                const state = { currentTime: element.currentTime, paused: element.paused };
                states.set(element.currentSrc, state);
            }
        });
        return states;
    }

    /**
     * Restores the playback times of media elements in the message.
     * @param {Map<string, MediaState>} states Media playback times by source URL
     */
    function restoreMediaStates(states) {
        const media = mediaWrapper.find('video, audio');
        media.each((_, element) => {
            if (element instanceof HTMLMediaElement) {
                const restoreState = () => {
                    if (!states.has(element.currentSrc)) {
                        return;
                    }
                    const state = states.get(element.currentSrc);
                    element.currentTime = state.currentTime;
                    if (!state.paused) {
                        element.play();
                    }
                };
                if (element.readyState < HTMLMediaElement.HAVE_METADATA) {
                    element.addEventListener('loadedmetadata', () => restoreState(), { once: true });
                } else {
                    restoreState();
                }
            }
        });
    }

    // Add media gallery to message
    if (hasMedia && mediaDisplay === MEDIA_DISPLAY.GALLERY) {
        const mediaIndex = getMediaIndex(mes);
        const selectedMedia = mes.extra.media[mediaIndex];

        const galleryControls = $('#message_gallery_controls .mes_img_swipes').clone();
        const counter = galleryControls.find('.mes_img_swipe_counter');
        counter.text(`${mediaIndex + 1}/${mes.extra.media.length}`);

        const template = appendMediaAttachment(selectedMedia, mediaIndex);
        template.addClass('img_swipes');
        template.append(galleryControls);
    }

    // Add media as a list to message
    if (hasMedia && mediaDisplay === MEDIA_DISPLAY.LIST) {
        for (let index = 0; index < mes.extra.media.length; index++) {
            const attachment = mes.extra.media[index];
            appendMediaAttachment(attachment, index);
        }
    }

    // Remove existing file containers
    fileWrapper.empty();

    // Add files to message
    if (hasFiles) {
        for (let index = 0; index < mes.extra.files.length; index++) {
            const file = mes.extra.files[index];
            const template = $('#message_file_template .mes_file_container').clone();
            template.attr('data-index', index);
            template.find('.mes_file_name').text(file.name).attr('title', file.name);
            template.find('.mes_file_size').text(humanFileSize(file.size)).attr('title', file.size);
            fileWrapper.append(template);
        }
    }

    // Early return if no media
    if (!hasMedia) {
        mediaWrapper.empty();
        doAdjustScroll();
        return;
    }

    // TODO: Consider making this awaitable
    Promise.race([Promise.all(mediaPromises), delay(debounce_timeout.short)]).then(() => {
        const states = saveMediaStates();
        mediaWrapper.empty().append(mediaBlocks);
        restoreMediaStates(states);
        doAdjustScroll();
    });
}

export function addCopyToCodeBlocks(messageElement) {
    const codeBlocks = $(messageElement).find('pre code');
    for (let i = 0; i < codeBlocks.length; i++) {
        hljs.highlightElement(codeBlocks.get(i));
        const copyButton = document.createElement('i');
        copyButton.classList.add('fa-solid', 'fa-copy', 'code-copy', 'interactable');
        copyButton.title = translate('Copy code');
        codeBlocks.get(i).appendChild(copyButton);
        copyButton.addEventListener('click', function (e) {
            e.stopPropagation();
        });
        copyButton.addEventListener('pointerup', async function () {
            const text = codeBlocks.get(i).textContent;
            await copyText(text);
            toastr.info(t`Copied!`, '', { timeOut: 2000 });
        });
    }
}


/**
 * Adds a single message to the chat.
 * @param {ChatMessage} mes Message object
 * @param {object} [options] Options
 * @param {string} [options.type='normal'] Message type
 * @param {number} [options.insertAfter=null] Message ID to insert the new message after
 * @param {boolean} [options.scroll=true] Whether to scroll to the new message
 * @param {number} [options.insertBefore=null] Message ID to insert the new message before
 * @param {number} [options.forceId=null] Force the message ID
 * @param {boolean} [options.showSwipes=true] Whether to show swipe buttons
 * @param {JQuery<HTMLElement>|null} [options.container=null] Optional container for detached insertion
 * @param {boolean} [options.refreshGaps=true] Whether to refresh rendered gap indicators after insertion
 * @returns {void}
 */
export function addOneMessage(mes, { type = 'normal', insertAfter = null, scroll = true, insertBefore = null, forceId = null, showSwipes = true, container = null, refreshGaps = true } = {}) {
    let messageText = mes['mes'];
    const momentDate = timestampToMoment(mes.send_date);
    const timestamp = momentDate.isValid() ? momentDate.format('LL LT') : '';

    if (mes?.extra?.display_text) {
        messageText = mes.extra.display_text;
    }

    // Forbidden black magic
    // This allows to use "continue" on user messages
    if (type === 'swipe' && mes.swipe_id === undefined) {
        mes.swipe_id = 0;
        mes.swipes = [mes.mes];
    }

    let avatarImg = getThumbnailUrl('persona', user_avatar);
    const isSystem = mes.is_system;
    const isPromptHidden = isPromptHiddenChatMessage(mes);
    const title = mes.title;

    //for non-user mesages
    if (!mes['is_user']) {
        if (mes.force_avatar) {
            avatarImg = mes.force_avatar;
        } else if (this_chid === undefined) {
            avatarImg = system_avatar;
        } else {
            if (characters[this_chid].avatar !== 'none') {
                avatarImg = getThumbnailUrl('avatar', characters[this_chid].avatar);
            } else {
                avatarImg = default_avatar;
            }
        }
        //old processing:
        //if messge is from sytem, use the name provided in the message JSONL to proceed,
        //if not system message, use name2 (char's name) to proceed
        //characterName = mes.is_system || mes.force_avatar ? mes.name : name2;
    } else if (mes['is_user'] && mes['force_avatar']) {
        // Special case for persona images.
        avatarImg = mes['force_avatar'];
    }

    // if mes.extra.uses_system_ui is true, set an override on the sanitizer options
    const sanitizerOverrides = mes.extra?.uses_system_ui ? { MESSAGE_ALLOW_SYSTEM_UI: true } : {};

    const chatIndex = forceId === null || forceId === undefined ? chat.indexOf(mes) : -1;
    const mesId = forceId ?? (chatIndex !== -1 ? chatIndex : chat.length - 1);
    messageText = messageFormatting(
        messageText,
        mes.name,
        isSystem,
        mes.is_user,
        mesId,
        sanitizerOverrides,
        false,
    );
    const bias = messageFormatting(mes.extra?.bias ?? '', '', false, false, -1, {}, false);
    let bookmarkLink = mes?.extra?.bookmark_link ?? '';

    let params = {
        mesId: mesId,
        swipeId: mes.swipe_id ?? 0,
        characterName: mes.name,
        isUser: mes.is_user,
        avatarImg: avatarImg,
        bias: bias,
        isSystem: isSystem,
        title: title,
        bookmarkLink: bookmarkLink,
        forceAvatar: mes.force_avatar,
        timestamp: timestamp,
        extra: mes.extra,
        tokenCount: mes.extra?.token_count ?? 0,
        type: mes.extra?.type ?? '',
        isPromptHidden,
        ...formatGenerationTimer(mes.gen_started, mes.gen_finished, mes.extra?.token_count, mes.extra?.reasoning_duration, mes.extra?.time_to_first_token),
    };

    const renderedMessage = getMessageFromTemplate(params);
    $(renderedMessage).find('.mes_text').html(messageText);

    if (type !== 'swipe') {
        const targetContainer = container || chatElement;
        if (insertAfter == null && insertBefore == null) {
            const currentMesId = params.mesId;
            const existing = targetContainer.children(`.mes[mesid="${currentMesId}"]`);
            const existingInChat = (container && container !== chatElement) ? chatElement.children(`.mes[mesid="${currentMesId}"]`) : $();

            if (existing.length > 0 || existingInChat.length > 0) {
                // If message already exists in target container, replace it
                if (existing.length > 0) {
                    existing.not(existing.last()).remove();
                    existing.last().replaceWith(renderedMessage);
                }

                // If message already exists in the main chat but we are targeting a different container
                if (existingInChat.length > 0) {
                    existingInChat.remove();

                    // If we didn't already replace it in the target container, append it now
                    if (existing.length === 0) {
                        targetContainer.append(renderedMessage);
                    }
                }
            } else {
                const existingMessages = targetContainer.children('.mes').toArray();
                let inserted = false;

                // Sort existing messages by mesid to be sure we iterate in order
                existingMessages.sort((a, b) => {
                    const idA = parseInt(String($(a).attr('mesid')));
                    const idB = parseInt(String($(b).attr('mesid')));
                    return (isNaN(idA) ? -1 : idA) - (isNaN(idB) ? -1 : idB);
                });

                for (let i = existingMessages.length - 1; i >= 0; i--) {
                    const el = existingMessages[i];
                    const elMesId = parseInt(String($(el).attr('mesid')));
                    if (!isNaN(elMesId) && elMesId < currentMesId) {
                        $(renderedMessage).insertAfter(el);
                        inserted = true;
                        break;
                    }
                }

                if (!inserted) {
                    if (existingMessages.length > 0) {
                        const firstId = parseInt(String($(existingMessages[0]).attr('mesid')));
                        if (currentMesId < firstId) {
                            targetContainer.prepend(renderedMessage);
                            inserted = true;
                        }
                    }
                }

                if (!inserted) {
                    targetContainer.append(renderedMessage);
                }
            }
        }
        else if (insertAfter != null) {
            const target = targetContainer.find(`.mes[mesid="${insertAfter}"]`);
            $(renderedMessage).insertAfter(target);
        } else {
            const target = targetContainer.find(`.mes[mesid="${insertBefore}"]`);
            $(renderedMessage).insertBefore(target);
        }
    }

    // Callers push the new message to chat before calling addOneMessage
    mergeLoadedRange(mesId, mesId);

    const targetLookup = container || chatElement;
    const newMessage = targetLookup.find(`[mesid="${mesId}"]`);
    const isSmallSys = mes?.extra?.isSmallSys;

    if (isSmallSys === true) {
        newMessage.addClass('smallSysMes');
    }

    if (Array.isArray(mes?.extra?.tool_invocations)) {
        newMessage.addClass('toolCall');
    }

    newMessage.find('.avatar img').on('error', function () {
        $(this).hide();
        $(this).parent().html('<div class="missing-avatar fa-solid fa-user-slash"></div>');
    });

    if (type === 'swipe') {
        const swipeMessage = chatElement.find(`[mesid="${mesId}"]`);
        swipeMessage.attr('swipeid', params.swipeId);
        swipeMessage.find('.mes_text').html(messageText).attr('title', title);
        swipeMessage.find('.timestamp').text(timestamp).attr('title', `${params.extra.api} - ${params.extra.model}`);
        updateReasoningUI(swipeMessage);
        appendMediaToMessage(mes, swipeMessage, scroll ? SCROLL_BEHAVIOR.ADJUST : SCROLL_BEHAVIOR.NONE);
        if (power_user.timestamp_model_icon && params.extra?.api) {
            insertSVGIcon(swipeMessage, params.extra);
        }

        if (mes.swipe_id == mes.swipes.length - 1) {
            swipeMessage.find('.mes_timer').text(params.timerValue).attr('title', params.timerTitle);
            swipeMessage.find('.tokenCounterDisplay').text(t`${params.tokenCount}t`);
        } else {
            swipeMessage.find('.mes_timer').empty();
            swipeMessage.find('.tokenCounterDisplay').empty();
        }
    } else {
        appendMediaToMessage(mes, newMessage, scroll ? SCROLL_BEHAVIOR.ADJUST : SCROLL_BEHAVIOR.NONE);
        showSwipes && hideSwipeButtons();
    }

    addCopyToCodeBlocks(newMessage);

    // Populate every rendered counter; CSS controls whether historical counters are visible.
    const chatMessage = chat[mesId];
    if (shouldDisplaySwipeCounter(chatMessage, isSystemNotice)) {
        const swipesNum = chatMessage.swipes?.length;
        const swipeId = chatMessage.swipe_id + 1;
        if (swipesNum) {
            newMessage.find('.swipes-counter').text(formatSwipeCounter(swipeId, swipesNum));
        }
    }

    if (showSwipes) {
        chatElement.find('.mes').last().addClass('last_mes');
        chatElement.find('.mes').eq(-2).removeClass('last_mes');
        refreshSwipeButtons();
    }

    refreshPromptInspectorButton();

    // Don't scroll if not inserting last
    if (insertAfter == null && insertBefore == null && scroll) {
        scrollChatToBottom({ waitForFrame: true });
    }

    applyCharacterTagsToMessageDivs({ mesIds: mesId });
    updateEditArrowClasses();

    if (!container) {
        syncVisibleChatRangeFromDom();
        if (refreshGaps) {
            refreshChatGapIndicators();
        }
    }
}

/**
 * Returns the URL of the avatar for the given character Id.
 * @param {number|string} characterId Character Id
 * @returns {string} Avatar URL
 */
export function getCharacterAvatar(characterId) {
    const character = characters[characterId];
    const avatarImg = character?.avatar;

    if (!avatarImg || avatarImg === 'none') {
        return default_avatar;
    }

    return formatCharacterAvatar(avatarImg);
}

export function formatCharacterAvatar(characterAvatar) {
    return `characters/${characterAvatar}`;
}

/**
 * Formats the title for the generation timer.
 * @param {MessageTimestamp} gen_started Date when generation was started
 * @param {MessageTimestamp} gen_finished Date when generation was finished
 * @param {number} tokenCount Number of tokens generated (0 if not available)
 * @param {number?} [reasoningDuration=null] Reasoning duration (null if no reasoning was done)
 * @param {number?} [timeToFirstToken=null] Time to first token
 * @returns {Object} Object containing the formatted timer value and title
 * @example
 * const { timerValue, timerTitle } = formatGenerationTimer(gen_started, gen_finished, tokenCount);
 * console.log(timerValue); // 1.2s
 * console.log(timerTitle); // Generation queued: 12:34:56 7 Jan 2021\nReply received: 12:34:57 7 Jan 2021\nTime to generate: 1.2 seconds\nToken rate: 5 t/s
 */
function formatGenerationTimer(gen_started, gen_finished, tokenCount, reasoningDuration = null, timeToFirstToken = null) {
    if (!gen_started || !gen_finished) {
        return {};
    }

    const dateFormat = 'HH:mm:ss D MMM YYYY';
    const start = moment(gen_started);
    const finish = moment(gen_finished);
    const seconds = finish.diff(start, 'seconds', true);
    const timerValue = `${seconds.toFixed(1)}s`;
    const timerTitle = [
        `Generation queued: ${start.format(dateFormat)}`,
        `Reply received: ${finish.format(dateFormat)}`,
        `Time to generate: ${seconds} seconds`,
        timeToFirstToken ? `Time to first token: ${timeToFirstToken / 1000} seconds` : '',
        reasoningDuration > 0 ? `Time to think: ${reasoningDuration / 1000} seconds` : '',
        tokenCount > 0 ? `Token rate: ${Number(tokenCount / seconds).toFixed(3)} t/s` : '',
    ].filter(x => x).join('\n').trim();

    if (isNaN(seconds) || seconds < 0) {
        return { timerValue: '', timerTitle };
    }

    return { timerValue, timerTitle };
}

let requestId = null;

/**
 * Scrolls the chat to the bottom if configured to do so.
 * @param {object} [options] Options
 * @param {boolean} [options.waitForFrame] If true, waits for the animation frame before scrolling
 */
export function scrollChatToBottom({ waitForFrame } = {}) {
    if (!power_user.auto_scroll_chat_to_bottom) {
        return;
    }

    const doScroll = () => {
        let position = chatElement[0].scrollHeight;

        if (power_user.waifuMode) {
            const lastMessage = chatElement.find('.mes').last();
            if (lastMessage.length) {
                const lastMessagePosition = lastMessage.position().top;
                position = chatElement.scrollTop() + lastMessagePosition;
            }
        }

        chatElement.scrollTop(position);
        requestId = null;
    };

    // Do not check truthiness. requestId can loop to zero.
    if (requestId !== null) {
        cancelAnimationFrame(requestId);
    }

    if (!waitForFrame) {
        doScroll();
        return;
    }

    // This prevents layout thrashing.
    // https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame#return_value
    // https://gist.github.com/paulirish/5d52fb081b3570c81e3a#file-what-forces-layout-md
    requestId = requestAnimationFrame(() => doScroll());
}

/**
 * Substitutes {{macro}} parameters in a string.
 * @param {string} content - The string to substitute parameters in.
 * @param {Record<string,any>} additionalMacro - Additional environment variables for substitution.
 * @param {(x: string) => string} [postProcessFn] - Post-processing function for each substituted macro.
 * @returns {string} The string with substituted parameters.
 */
export function substituteParamsExtended(content, additionalMacro = {}, postProcessFn = (x) => x) {
    return substituteParams(content, undefined, undefined, undefined, undefined, true, additionalMacro, postProcessFn);
}

/**
 * Substitutes {{macro}} parameters in a string.
 * @param {string} content - The string to substitute parameters in.
 * @param {string} [_name1] - The name of the user. Uses global name1 if not provided.
 * @param {string} [_name2] - The name of the character. Uses global name2 if not provided.
 * @param {string} [_original] - The original message for {{original}} substitution.
 * @param {string} [_group] - The group members list for {{group}} substitution.
 * @param {boolean} [_replaceCharacterCard] - Whether to replace character card macros.
 * @param {Record<string,any>} [additionalMacro] - Additional environment variables for substitution.
 * @param {(x: string) => string} [postProcessFn] - Post-processing function for each substituted macro.
 * @returns {string} The string with substituted parameters.
 */
export function substituteParams(content, _name1, _name2, _original, _group, _replaceCharacterCard = true, additionalMacro = {}, postProcessFn = (x) => x) {
    if (!content) {
        return '';
    }

    const environment = {};

    if (typeof _original === 'string') {
        let originalSubstituted = false;
        environment.original = () => {
            if (originalSubstituted) {
                return '';
            }

            originalSubstituted = true;
            return _original;
        };
    }

    const getGroupValue = (includeMuted) => {
        if (typeof _group === 'string') {
            return _group;
        }

        if (selected_group) {
            const members = groups.find(x => x.id === selected_group)?.members;
            /** @type {string[]} */
            const disabledMembers = groups.find(x => x.id === selected_group)?.disabled_members ?? [];
            const isMuted = x => includeMuted ? true : !disabledMembers.includes(x);
            const names = Array.isArray(members)
                ? members.filter(isMuted).map(m => characters.find(c => c.avatar === m)?.name).filter(Boolean).join(', ')
                : '';
            return names;
        } else {
            return _name2 ?? name2;
        }
    };

    const getNotCharValue = () => {
        const currentUser = _name1 ?? name1;
        const currentSpeaker = _name2 ?? name2;

        // Single character chat
        if (!selected_group) {
            return currentUser;
        }

        // Group chat
        const members = groups.find(x => x.id === selected_group)?.members;

        if (!Array.isArray(members)) {
            return currentUser;
        }

        const memberNames = members
            .map(m => characters.find(c => c.avatar === m)?.name)
            .filter(Boolean); // Filter out any null/undefined names

        // Filter out the current speaker and add the user
        const otherMembers = memberNames.filter(name => name !== currentSpeaker);
        otherMembers.push(currentUser);

        return otherMembers.join(', ');
    };

    if (_replaceCharacterCard) {
        const fields = getCharacterCardFields();
        environment.charPrompt = fields.system || '';
        environment.charInstruction = environment.charJailbreak = fields.jailbreak || '';
        environment.description = fields.description || '';
        environment.personality = fields.personality || '';
        environment.scenario = fields.scenario || '';
        environment.persona = fields.persona || '';
        environment.mesExamples = () => parseMesExamples(fields.mesExamples).join('');
        environment.mesExamplesRaw = fields.mesExamples || '';
        environment.charVersion = fields.version || '';
        environment.char_version = fields.version || '';
        environment.charDepthPrompt = fields.charDepthPrompt || '';
        environment.creatorNotes = fields.creatorNotes || '';
    }

    // Must be substituted last so that they're replaced inside {{description}}
    environment.user = _name1 ?? name1;
    environment.char = _name2 ?? name2;
    environment.group = environment.charIfNotGroup = getGroupValue(true);
    environment.groupNotMuted = getGroupValue(false);
    environment.notChar = getNotCharValue();
    environment.model = getGeneratingModel();

    if (additionalMacro && typeof additionalMacro === 'object') {
        Object.assign(environment, additionalMacro);
    }

    return evaluateMacros(content, environment, postProcessFn);
}

export function getServerMacroSnapshot({ serverHistory = false } = {}) {
    const macroNames = new Set([
        'user',
        'char',
        'group',
        'charIfNotGroup',
        'groupNotMuted',
        'notChar',
        'model',
        'description',
        'personality',
        'scenario',
        'persona',
        'mesExamples',
        'mesExamplesRaw',
        'charVersion',
        'char_version',
        'charDepthPrompt',
        'creatorNotes',
        'charPrompt',
        'charInstruction',
        'charJailbreak',
        'input',
        'maxPrompt',
        'lastMessage',
        'lastMessageId',
        'lastUserMessage',
        'lastCharMessage',
        'firstIncludedMessageId',
        'firstDisplayedMessageId',
        'lastSwipeId',
        'currentSwipeId',
        'time',
        'date',
        'weekday',
        'isotime',
        'isodate',
        'idle_duration',
        'isMobile',
        'lastGenerationType',
    ]);
    const registeredMacroNames = new Set();

    for (const { key } of MacrosParser) {
        for (const alias of String(key || '').split('|').map(x => x.trim()).filter(Boolean)) {
            macroNames.add(alias);
            registeredMacroNames.add(alias);
        }
    }

    const values = {};
    const registeredValues = {};
    for (const macroName of macroNames) {
        if (serverHistory && ['lastMessage', 'lastMessageId', 'lastUserMessage', 'lastCharMessage', 'lastSwipeId', 'currentSwipeId', 'idle_duration'].includes(macroName)) continue;
        const marker = `{{${macroName}}}`;
        const resolved = substituteParams(marker);
        if (resolved !== marker) {
            if (registeredMacroNames.has(macroName)) {
                registeredValues[macroName] = resolved;
            } else {
                values[macroName] = resolved;
            }
        }
    }

    return {
        values,
        registeredValues,
        localVariables: structuredClone(chat_metadata.variables || {}),
        globalVariables: structuredClone(extension_settings.variables.global || {}),
        chatId: chat_metadata['main_chat'] ?? getCurrentChatId() ?? '',
        now: new Date().toISOString(),
        locale: getCurrentLocale(),
    };
}


/**
 * Gets stopping sequences for the prompt.
 * @param {boolean} isImpersonate A request is made to impersonate a user
 * @param {boolean} isContinue A request is made to continue the message
 * @param {string} [speakerName] Character whose reply is being generated or recovered
 * @returns {string[]} Array of stopping strings
 */
export function getStoppingStrings(isImpersonate, isContinue, speakerName = name2) {
    const result = [];

    const charString = `\n${speakerName}:`;
    const userString = `\n${name1}:`;
    result.push(isImpersonate ? charString : userString);

    result.push(userString);

    if (isContinue && Array.isArray(chat) && chat[chat.length - 1]?.is_user) {
        result.push(charString);
    }

    // Add group members as stopping strings if generating for a specific group member or user. (Allow slash commands to work around name stopping string restrictions)
    if (selected_group && (speakerName || isImpersonate)) {
        const group = groups.find(x => x.id === selected_group);

        if (group && Array.isArray(group.members)) {
            const names = group.members
                .map(x => characters.find(y => y.avatar == x))
                .filter(x => x && x.name && x.name !== speakerName)
                .map(x => `\n${x.name}:`);
            result.push(...names);
        }
    }

    result.push(...getCustomStoppingStrings());

    if (power_user.single_line) {
        result.unshift('\n');
    }

    return result.filter(x => x).filter(onlyUnique);
}

/**
 * Background generation based on the provided prompt.
 * @typedef {object} GenerateQuietPromptParams
 * @prop {string} [quietPrompt] Instruction prompt for the AI
 * @prop {boolean} [quietToLoud] Whether the message should be sent in a foreground (loud) or background (quiet) mode
 * @prop {boolean} [skipWIAN] Deprecated. Ignored by chat-completions generation.
 * @prop {string} [quietImage] Image to use for the quiet prompt
 * @prop {string} [quietName] Name to use for the quiet prompt (defaults to "System:")
 * @prop {number} [responseLength] Maximum response length. If unset, the global default value is used.
 * @prop {number} [forceChId] Character ID to use for this generation run. Works in groups only.
 * @prop {object} [jsonSchema] JSON schema to use for the structured generation. Usually requires a special instruction.
 * @prop {boolean} [removeReasoning] Parses and removes the reasoning block according to reasoning format preferences
 * @prop {boolean} [trimToSentence] Whether to trim the response to the last complete sentence
 * @param {GenerateQuietPromptParams} params Parameters for the quiet prompt generation
 * @returns {Promise<string>} Generated text. If using structured output, will contain a serialized JSON object.
 */
export async function generateQuietPrompt({ quietPrompt = '', quietToLoud = false, skipWIAN = false, quietImage = null, quietName = null, responseLength = null, forceChId = null, jsonSchema = null, removeReasoning = true, trimToSentence = false } = {}) {
    if (arguments.length > 0 && typeof arguments[0] !== 'object') {
        console.trace('generateQuietPrompt called with positional arguments. Please use an object instead.');
        [quietPrompt, quietToLoud, skipWIAN, quietImage, quietName, responseLength, forceChId, jsonSchema] = arguments;
    }

    const responseLengthCustomized = typeof responseLength === 'number' && responseLength > 0;
    let responseLengthSession = null;
    let eventHook = () => { };
    try {
        /** @type {GenerateOptions} */
        const generateOptions = {
            quiet_prompt: quietPrompt ?? '',
            quietToLoud: quietToLoud ?? false,
            skipWIAN: skipWIAN ?? false,
            quietImage: quietImage ?? null,
            quietName: quietName ?? null,
            force_chid: forceChId ?? null,
            jsonSchema: jsonSchema ?? null,
        };
        if (responseLengthCustomized) {
            responseLengthSession = TempResponseLength.save(main_api, responseLength);
            eventHook = TempResponseLength.setupEventHook(responseLengthSession);
        }
        let result = await Generate('quiet', generateOptions);
        result = trimToSentence ? trimToEndSentence(result) : result;
        result = removeReasoning ? removeReasoningFromString(result) : result;
        return result;
    } finally {
        if (responseLengthSession) {
            if (TempResponseLength.isCustomized(responseLengthSession)) {
                TempResponseLength.restore(responseLengthSession);
            }
            TempResponseLength.removeEventHook(responseLengthSession, eventHook);
        }
    }
}

/**
 * Executes slash commands and returns the new text and whether the generation was interrupted.
 * @param {string} message Text to be sent
 * @returns {Promise<boolean>} Whether the message sending was interrupted
 */
export async function processCommands(message) {
    if (!message || !message.trim().startsWith('/')) {
        return false;
    }
    await executeSlashCommandsOnChatInput(message, {
        clearChatInput: true,
    });
    return true;
}

/**
 * Extracts the contents of bias macros from a message.
 * @param {string} message Message text
 * @returns {string} Message bias extracted from the message (or an empty string if not found)
 */
export function extractMessageBias(message) {
    if (!message) {
        return '';
    }

    try {
        const biasHandlebars = Handlebars.create();
        const biasMatches = [];
        biasHandlebars.registerHelper('bias', function (text) {
            biasMatches.push(text);
            return '';
        });
        const template = biasHandlebars.compile(message);
        template({});

        if (biasMatches && biasMatches.length > 0) {
            return ` ${biasMatches.join(' ')}`;
        }

        return '';
    } catch {
        return '';
    }
}

/**
 * Removes impersonated group member lines from the group member messages.
 * Doesn't do anything if group reply trimming is disabled.
 * @param {string} getMessage Group message
 * @param {string} [speakerName] Group member whose lines should be kept
 * @returns Cleaned-up group message
 */
function cleanGroupMessage(getMessage, speakerName = name2) {
    if (power_user.disable_group_trimming) {
        return getMessage;
    }

    const group = groups.find((x) => x.id == selected_group);

    if (group && Array.isArray(group.members) && group.members) {
        for (let member of group.members) {
            const character = characters.find(x => x.avatar == member);

            if (!character) {
                continue;
            }

            const name = character.name;

            // Skip current speaker.
            if (name === speakerName) {
                continue;
            }

            const regex = new RegExp(`(^|\n)${escapeRegex(name)}:`);
            const nameMatch = getMessage.match(regex);
            if (nameMatch) {
                getMessage = getMessage.substring(0, nameMatch.index);
            }
        }
    }
    return getMessage;
}

function addPersonaDescriptionExtensionPrompt() {
    const INJECT_TAG = 'PERSONA_DESCRIPTION';
    setExtensionPrompt(INJECT_TAG, '', extension_prompt_types.IN_PROMPT, 0);

    if (!power_user.persona_description || power_user.persona_description_position === persona_description_positions.NONE) {
        return;
    }

    const promptPositions = [persona_description_positions.BOTTOM_AN, persona_description_positions.TOP_AN];

    if (promptPositions.includes(power_user.persona_description_position) && shouldWIAddPrompt) {
        const originalAN = extension_prompts[NOTE_MODULE_NAME].value;
        const ANWithDesc = power_user.persona_description_position === persona_description_positions.TOP_AN
            ? `${power_user.persona_description}\n${originalAN}`
            : `${originalAN}\n${power_user.persona_description}`;

        setExtensionPrompt(NOTE_MODULE_NAME, ANWithDesc, chat_metadata[metadata_keys.position], chat_metadata[metadata_keys.depth], extension_settings.note.allowWIScan, chat_metadata[metadata_keys.role]);
    }

    if (power_user.persona_description_position === persona_description_positions.AT_DEPTH) {
        setExtensionPrompt(INJECT_TAG, power_user.persona_description, extension_prompt_types.IN_CHAT, power_user.persona_description_depth, true, power_user.persona_description_role);
    }
}

async function shouldIncludeExtensionPrompt(prompt) {
    if (!prompt) {
        return false;
    }

    if (typeof prompt.filter === 'boolean') {
        return prompt.filter;
    }

    if (typeof prompt.filter === 'function') {
        return Boolean(await prompt.filter());
    }

    return true;
}

/**
 * Returns a filtered extension prompt snapshot for server-side prompt assembly.
 * @param {Record<string, any>} [source] Source prompt registry
 * @returns {Promise<Record<string, {value: string, resolvedValue: string, position: number, depth: number, scan: boolean, role: number}>>}
 */
export async function getExtensionPromptSnapshot(source = extension_prompts) {
    const snapshot = {};

    for (const key of Object.keys(source || {}).sort()) {
        const prompt = source[key];

        if (!await shouldIncludeExtensionPrompt(prompt)) {
            continue;
        }

        const value = String(prompt.value ?? '');
        snapshot[key] = {
            value,
            resolvedValue: substituteParams(value),
            position: prompt.position === undefined ? undefined : Number(prompt.position),
            depth: prompt.depth === undefined ? undefined : Number(prompt.depth),
            scan: !!prompt.scan,
            role: Number(prompt.role ?? extension_prompt_roles.SYSTEM),
        };
    }

    return snapshot;
}

/**
 * Returns the browser-owned prompt injections needed by server-side assembly.
 * Server-owned prompt producers are excluded so the owning worker remains authoritative.
 * @param {Record<string, any>} [source] Source prompt registry
 * @returns {Promise<{ modules: Record<string, any>, prompts: any[] }>}
 */
export async function getClientPromptInjectionSnapshot(source = extension_prompts) {
    const moduleKeyMap = {
        '1_memory': 'summary',
        '2_floating_prompt': 'authorsNote',
        '3_vectors': 'vectorsMemory',
        '4_vectors_data_bank': 'vectorsDataBank',
        'chromadb': 'smartContext',
    };

    const promptState = {
        modules: {},
        prompts: [],
    };

    for (const key of Object.keys(source || {}).sort()) {
        if (key === '3_vectors') {
            continue;
        }
        const prompt = source[key];

        if (!await shouldIncludeExtensionPrompt(prompt)) {
            continue;
        }

        const entry = {
            key,
            value: String(prompt?.value ?? ''),
            position: prompt?.position === undefined ? undefined : Number(prompt.position),
            depth: prompt?.depth === undefined ? undefined : Number(prompt.depth),
            scan: Boolean(prompt?.scan),
            role: Number(prompt?.role ?? extension_prompt_roles.SYSTEM),
        };

        const moduleKey = moduleKeyMap[key];
        if (moduleKey) {
            promptState.modules[moduleKey] = entry;
            continue;
        }

        if (entry.scan || entry.position !== undefined) {
            promptState.prompts.push(entry);
        }
    }

    return promptState;
}

/**
 * Returns all extension prompts combined.
 * @returns {Promise<string>} Combined extension prompts
 */
async function getAllExtensionPrompts() {
    const snapshot = await getExtensionPromptSnapshot();
    const values = Object.values(snapshot)
        .map(prompt => prompt.value.trim())
        .filter(Boolean);

    return substituteParams(values.join('\n'));
}

/**
 * Returns the extension prompt for the given position, depth, and role.
 * If multiple prompts are found, they are joined with a separator.
 * @param {number} [position] Position of the prompt
 * @param {number} [depth] Depth of the prompt
 * @param {string} [separator] Separator for joining multiple prompts
 * @param {number} [role] Role of the prompt
 * @param {boolean} [wrap] Wrap start and end with a separator
 * @returns {Promise<string>} Extension prompt
 */
export async function getExtensionPrompt(position = extension_prompt_types.IN_PROMPT, depth = undefined, separator = '\n', role = undefined, wrap = true) {
    const snapshot = await getExtensionPromptSnapshot();
    const prompts = Object.keys(snapshot)
        .sort()
        .map((key) => snapshot[key])
        .filter(prompt => prompt.position == position && prompt.value)
        .filter(prompt => depth === undefined || prompt.depth === undefined || prompt.depth === depth)
        .filter(prompt => role === undefined || prompt.role === undefined || prompt.role === role);

    let values = prompts.map(x => x.value.trim()).join(separator);
    if (wrap && values.length && !values.startsWith(separator)) {
        values = separator + values;
    }
    if (wrap && values.length && !values.endsWith(separator)) {
        values = values + separator;
    }
    if (values.length) {
        values = substituteParams(values);
    }
    return values;
}

export function baseChatReplace(value, name1, name2) {
    if (value !== undefined && value.length > 0) {
        const _ = undefined;
        value = substituteParams(value, name1, name2, _, _, false);

        if (power_user.collapse_newlines) {
            value = collapseNewlines(value);
        }

        value = value.replace(/\r/g, '');
    }
    return value;
}

/**
 * Returns the character card fields for the current character.
 * @param {object} [options]
 * @param {number} [options.chid] Optional character index
 *
 * @typedef {object} CharacterCardFields
 * @property {string} system System prompt
 * @property {string} mesExamples Message examples
 * @property {string} description Description
 * @property {string} personality Personality
 * @property {string} persona Persona
 * @property {string} scenario Scenario
 * @property {string} jailbreak Jailbreak instructions
 * @property {string} version Character version
 * @property {string} charDepthPrompt Character depth note
 * @property {string} creatorNotes Character creator notes
 * @returns {CharacterCardFields} Character card fields
 */
export function getCharacterCardFields({ chid = null } = {}) {
    const currentChid = chid ?? this_chid;

    const result = {
        system: '',
        mesExamples: '',
        description: '',
        personality: '',
        persona: '',
        scenario: '',
        jailbreak: '',
        version: '',
        charDepthPrompt: '',
        creatorNotes: '',
    };
    result.persona = baseChatReplace(power_user.persona_description?.trim(), name1, name2);

    const character = characters[currentChid];

    if (!character) {
        return result;
    }

    const hasChatScenarioOverride = Object.prototype.hasOwnProperty.call(chat_metadata, 'scenario');
    const hasChatExamplesOverride = Object.prototype.hasOwnProperty.call(chat_metadata, 'mes_example');
    const hasChatSystemPromptOverride = Object.prototype.hasOwnProperty.call(chat_metadata, 'system_prompt');
    const scenarioText = hasChatScenarioOverride ? String(chat_metadata['scenario'] ?? '') : (character.scenario || '');
    const exampleDialog = hasChatExamplesOverride ? String(chat_metadata['mes_example'] ?? '') : (character.mes_example || '');
    const systemPrompt = hasChatSystemPromptOverride ? String(chat_metadata['system_prompt'] ?? '') : (character.data?.system_prompt || '');

    result.description = baseChatReplace(character.description?.trim(), name1, name2);
    result.personality = baseChatReplace(character.personality?.trim(), name1, name2);
    result.scenario = baseChatReplace(scenarioText.trim(), name1, name2);
    result.mesExamples = baseChatReplace(exampleDialog.trim(), name1, name2);
    result.system = power_user.prefer_character_prompt ? baseChatReplace(systemPrompt.trim(), name1, name2) : '';
    result.jailbreak = power_user.prefer_character_jailbreak ? baseChatReplace(character.data?.post_history_instructions?.trim(), name1, name2) : '';
    result.version = character.data?.character_version ?? '';
    result.charDepthPrompt = baseChatReplace(character.data?.extensions?.depth_prompt?.prompt?.trim(), name1, name2);
    result.creatorNotes = baseChatReplace(character.data?.creator_notes?.trim(), name1, name2);

    if (selected_group) {
        const groupCards = getGroupCharacterCards(selected_group, Number(currentChid));

        if (groupCards) {
            result.description = groupCards.description;
            result.personality = groupCards.personality;
            result.scenario = groupCards.scenario;
            result.mesExamples = groupCards.mesExamples;
        }
    }

    return result;
}

/**
 * Parses an examples string.
 * @param {string} examplesStr
 * @returns {string[]} Examples array with block heading
 */
export function parseMesExamples(examplesStr) {
    if (!examplesStr || examplesStr.length === 0 || examplesStr === '<START>') {
        return [];
    }

    if (!examplesStr.startsWith('<START>')) {
        examplesStr = '<START>\n' + examplesStr.trim();
    }

    const blockHeading = '<START>\n';
    const splitExamples = examplesStr.split(/<START>/gi).slice(1).map(block => `${blockHeading}${block.trim()}\n`);

    return splitExamples;
}

export function isStreamingEnabled() {
    return (
        main_api === 'openai' &&
        oai_settings.stream_openai &&
        !(oai_settings.chat_completion_source == chat_completion_sources.OPENAI && ['o1-2024-12-17', 'o1'].includes(oai_settings.openai_model))
    );
}

function showStopButton() {
    $('#mes_stop').css({ 'display': 'flex' });
}

function hideStopButton() {
    // prevent NOOP, because hideStopButton() gets called multiple times
    if ($('#mes_stop').css('display') !== 'none') {
        $('#mes_stop').css({ 'display': 'none' });
        eventSource.emit(event_types.GENERATION_ENDED, chat.length);
    }
}

function validateSwipeTarget(swipeTarget) {
    if (!swipeTarget || typeof swipeTarget !== 'object') {
        return { ok: false, reason: 'missing swipe target' };
    }

    const messageId = Number(swipeTarget.messageId);
    const swipeId = Number(swipeTarget.swipeId);
    if (!Number.isInteger(messageId) || messageId < 0 || messageId >= chat.length) {
        return { ok: false, reason: 'message id out of bounds' };
    }
    if (!Number.isInteger(swipeId) || swipeId < 0) {
        return { ok: false, reason: 'invalid swipe id' };
    }
    if (messageId !== chat.length - 1) {
        return { ok: false, reason: 'target is no longer the last message' };
    }

    const message = chat[messageId];
    if (swipeTarget.messageRef && message !== swipeTarget.messageRef) {
        return { ok: false, reason: 'target message changed' };
    }

    ensureSwipes(message);
    if (!message || !Array.isArray(message.swipes)) {
        return { ok: false, reason: 'target message has no swipes' };
    }
    const identityValidation = validateSwipeGenerationTarget(message, swipeTarget);
    if (!identityValidation.ok) {
        return { ok: false, reason: identityValidation.reason };
    }

    return { ok: true, message, messageId, swipeId };
}

function ensureSwipeTargetSlot(message, swipeTarget) {
    ensureSwipes(message);
    return materializeSwipeGenerationTarget(message, swipeTarget);
}

/**
 * Creates a swipe UUID that is not already present on the target message.
 * @param {object} message Target chat message.
 * @returns {string} Unique swipe UUID.
 */
function createSwipeGenerationTargetUuid(message) {
    const existingUuids = new Set(
        Array.isArray(message?.swipe_info)
            ? message.swipe_info.map(info => info?.[AIKOBOTS_SWIPE_UUID_KEY]).filter(isValidAikobotsUuid)
            : [],
    );
    let swipeUuid = uuidv4();
    while (!isValidAikobotsUuid(swipeUuid) || existingUuids.has(swipeUuid)) {
        swipeUuid = uuidv4();
    }
    return swipeUuid;
}

/** Clears swipe-specific presentation data before a regenerated slot is materialized. */
function clearSwipeGenerationTargetData(targetMessage) {
    if (targetMessage.extra && typeof targetMessage.extra === 'object') {
        delete targetMessage.extra.memory;
        delete targetMessage.extra.display_text;
        delete targetMessage.extra.media;
        delete targetMessage.extra.inline_image;
        delete targetMessage.extra.files;
        delete targetMessage.extra.fileLength;
        delete targetMessage.extra.generationType;
        delete targetMessage.extra.negative;
        delete targetMessage.extra.title;
        delete targetMessage.extra.append_title;
    }
    delete targetMessage.gen_started;
    delete targetMessage.gen_finished;
}

async function resetStaleSwipeTarget(swipeTarget) {
    const messageId = Number(swipeTarget?.messageId);
    if (!Number.isInteger(messageId) || messageId < 0 || messageId >= chat.length) {
        return;
    }

    const message = chat[messageId];
    if (!message || (swipeTarget?.messageRef && message !== swipeTarget.messageRef) || !Array.isArray(message.swipes) || message.swipes.length === 0) {
        return;
    }

    const fallbackSwipeId = clamp(Number(swipeTarget?.previousSwipeId ?? message.swipe_id ?? 0), 0, message.swipes.length - 1);
    message.swipe_id = fallbackSwipeId;
    syncSwipeToMes(messageId, fallbackSwipeId, message);
    if (chatElement.children('.mes').filter(`[mesid="${messageId}"]`).length) {
        addOneMessage(message, { type: 'swipe', forceId: messageId, scroll: false, showSwipes: false });
    }
    await updateSwipeCounter(messageId);
    refreshSwipeButtons();
}

async function rejectStaleSwipeTarget(swipeTarget, reason) {
    await resetStaleSwipeTarget(swipeTarget);
    throw new Error(`Stale swipe generation target: ${reason}`);
}

class StreamingProcessor {
    /**
     * Creates a new streaming processor.
     * @param {string} type Generation type
     * @param {Date} timeStarted Date when generation was started
     * @param {string} continueMessage Previous message if the type is 'continue'
     * @param {PromptReasoning} promptReasoning Prompt reasoning instance
     * @param {object?} swipeTarget Captured swipe generation target
     */
    constructor(type, timeStarted, continueMessage, promptReasoning, swipeTarget = null) {
        this.result = '';
        this.messageId = -1;
        /** @type {HTMLElement} */
        this.messageDom = null;
        /** @type {HTMLElement} */
        this.messageTextDom = null;
        /** @type {HTMLElement} */
        this.messageTimerDom = null;
        /** @type {HTMLElement} */
        this.messageTokenCounterDom = null;
        /** @type {HTMLTextAreaElement} */
        this.sendTextarea = document.querySelector('#send_textarea');
        this.type = type;
        this.isStopped = false;
        this.isFinished = false;
        this.interrupted = false;
        this.receivedReasoning = false;
        this.detachedRecoveryPending = false;
        this.detachedRecoveryParked = false;
        this.generator = this.nullStreamingGeneration;
        this.abortController = new AbortController();
        this.firstMessageText = '...';
        this.timeStarted = timeStarted;
        /** @type {number?} */
        this.timeToFirstToken = null;
        this.createdAt = new Date();
        this.continueMessage = type === 'continue' ? continueMessage : '';
        this.swipeTarget = swipeTarget;
        this.temporaryGenerationAttempt = null;
        this.swipes = [];
        this.swipeReasoning = [];
        /** @type {import('./scripts/logprobs.js').TokenLogprobs[]} */
        this.messageLogprobs = [];
        this.toolCalls = [];
        // Initialize reasoning in its own handler
        this.reasoningHandler = new ReasoningHandler(timeStarted);
        /** @type {PromptReasoning} */
        this.promptReasoning = promptReasoning;
        /** @type {string[]} */
        this.images = [];
        /** @type {string?} */
        this.reasoningSignature = null;
        this.claudeToolTurnBlocks = [];
        this.stopReason = null;
    }

    /**
     * Initializes DOM elements for the current message.
     * @param {number} messageId Current message ID
     * @param {boolean?} continueOnReasoning If continuing on reasoning
     */
    async #checkDomElements(messageId, continueOnReasoning = null) {
        if (this.messageDom === null || this.messageTextDom === null) {
            this.messageDom = document.querySelector(`#chat .mes[mesid="${messageId}"]`);
            this.messageTextDom = this.messageDom?.querySelector('.mes_text');
            this.messageTimerDom = this.messageDom?.querySelector('.mes_timer');
            this.messageTokenCounterDom = this.messageDom?.querySelector('.tokenCounterDisplay');
        }
        if (continueOnReasoning) {
            await this.reasoningHandler.process(messageId, false, this.promptReasoning);
        }
        this.reasoningHandler.updateDom(messageId);
    }

    #updateMessageBlockVisibility() {
        if (this.messageDom instanceof HTMLElement && Array.isArray(this.toolCalls) && this.toolCalls.length > 0) {
            const shouldHide = ['', '...'].includes(this.result) && !this.reasoningHandler.reasoning;
            this.messageDom.classList.toggle('displayNone', shouldHide);
        }
    }

    markUIGenStarted() {
        deactivateSendButtons();
    }

    /** Clears only this processor's persisted reload-recovery reference. */
    clearGenerationRecovery() {
        const generationId = this.generator?.generationId;
        if (generationId) {
            clearPendingGeneration(generationId);
        }
    }

    /** Acknowledges that this processor's durable stream no longer needs recovery. */
    async resolveGenerationRecovery({ supersedeFailures = false } = {}) {
        const generationId = this.generator?.generationId;
        return generationId ? acknowledgeGenerationRecovery(generationId, { supersedeFailures }) : true;
    }

    async onStartStreaming(text) {
        const continueOnReasoning = !!(this.type === 'continue' && this.promptReasoning.prefixReasoning);
        if (continueOnReasoning) {
            this.reasoningHandler.initContinue(this.promptReasoning);
        }

        let messageId = -1;

        if (this.type == 'impersonate') {
            this.sendTextarea.value = '';
            this.sendTextarea.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
            await saveReply({
                type: this.type,
                getMessage: text,
                fromStreaming: true,
                swipeTarget: this.swipeTarget,
                messageUuid: this.generator?.outputMessageUuid || null,
                replyOrigin: this.generator?.replyOrigin,
            });
            messageId = chat.length - 1;
            await this.#checkDomElements(messageId, continueOnReasoning);
            this.markUIGenStarted();
        }
        hideSwipeButtons({ hideCounters: true });
        scrollChatToBottom({ waitForFrame: true });
        return messageId;
    }

    async onProgressStreaming(messageId, text, isFinal) {
        const isImpersonate = this.type == 'impersonate';
        const isContinue = this.type == 'continue';

        if (!isImpersonate && !isContinue && Array.isArray(this.swipes) && this.swipes.length > 0) {
            for (let i = 0; i < this.swipes.length; i++) {
                this.swipes[i] = cleanUpMessage({
                    getMessage: this.swipes[i],
                    isImpersonate: false,
                    isContinue: false,
                    displayIncompleteSentences: true,
                    stoppingStrings: this.stoppingStrings,
                });
            }
        }

        // Interrupted output was already cleaned without trimming its unfinished sentence.
        let processedText = isFinal && this.interrupted ? text : cleanUpMessage({
            getMessage: text,
            isImpersonate: isImpersonate,
            isContinue: isContinue,
            displayIncompleteSentences: !isFinal,
            stoppingStrings: this.stoppingStrings,
        });

        const charsToBalance = ['*', '"', '```', '~~~'];
        for (const char of charsToBalance) {
            if (!isFinal && isOdd(countOccurrences(processedText, char))) {
                const separator = char.length > 1 ? '\n' : '';
                processedText = processedText.trimEnd() + separator + char;
            }
        }

        if (isImpersonate) {
            this.sendTextarea.value = processedText;
            this.sendTextarea.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
            const swipeValidation = this.type === 'swipe' ? validateSwipeTarget(this.swipeTarget) : null;
            if (swipeValidation && !swipeValidation.ok) {
                await rejectStaleSwipeTarget(this.swipeTarget, swipeValidation.reason);
            }
            const targetMessage = swipeValidation?.message ?? chat[messageId];
            const mesChanged = targetMessage['mes'] !== processedText;
            await this.#checkDomElements(messageId);
            this.#updateMessageBlockVisibility();
            const currentTime = new Date();
            targetMessage['mes'] = processedText;
            targetMessage['gen_started'] = this.timeStarted;
            targetMessage['gen_finished'] = currentTime;
            if (!targetMessage['extra']) {
                targetMessage['extra'] = {};
            }
            targetMessage['extra']['time_to_first_token'] = this.timeToFirstToken;

            // Update reasoning
            await this.reasoningHandler.process(messageId, mesChanged, this.promptReasoning, {
                skipAutoParse: isFinal && this.interrupted && power_user.strip_ai_thinking_from_response,
            });
            processedText = targetMessage['mes'];
            if (this.temporaryGenerationAttempt
                && ((processedText.trim() !== '' && processedText.trim() !== '...') || this.reasoningHandler.reasoning)) {
                this.temporaryGenerationAttempt.producedContent = true;
            }

            // Token count update.
            const tokenCountText = this.reasoningHandler.reasoning + processedText;
            const currentTokenCount = isFinal && power_user.message_token_count_enabled ? await getTokenCountAsync(tokenCountText, 0) : 0;
            if (currentTokenCount) {
                targetMessage['extra']['token_count'] = currentTokenCount;
                if (this.messageTokenCounterDom instanceof HTMLElement) {
                    this.messageTokenCounterDom.textContent = t`${currentTokenCount}t`;
                }
            }

            if (this.type === 'swipe') {
                const slotResult = ensureSwipeTargetSlot(swipeValidation.message, this.swipeTarget);
                if (!slotResult.ok) {
                    await rejectStaleSwipeTarget(this.swipeTarget, slotResult.reason);
                }
                swipeValidation.message.swipes[swipeValidation.swipeId] = processedText;
                swipeValidation.message.swipe_info[swipeValidation.swipeId] = {
                    [AIKOBOTS_SWIPE_UUID_KEY]: this.swipeTarget.swipeUuid,
                    'send_date': swipeValidation.message['send_date'],
                    'gen_started': swipeValidation.message['gen_started'],
                    'gen_finished': swipeValidation.message['gen_finished'],
                    'extra': createSwipeInfoExtra(swipeValidation.message['extra']),
                };
            } else if (this.type === 'continue' && Array.isArray(chat[messageId]['swipes'])) {
                const swipeId = chat[messageId]['swipe_id'];
                chat[messageId]['swipes'][swipeId] = processedText;
                chat[messageId]['swipe_info'][swipeId] = replaceSwipeInfoPreservingIdentity(chat[messageId]['swipe_info'][swipeId], {
                    'send_date': chat[messageId]['send_date'],
                    'gen_started': chat[messageId]['gen_started'],
                    'gen_finished': chat[messageId]['gen_finished'],
                    'extra': createSwipeInfoExtra(chat[messageId]['extra']),
                }, { generateUuid: uuidv4 });
            }

            const formattedText = messageFormatting(
                processedText,
                targetMessage.name,
                targetMessage.is_system,
                targetMessage.is_user,
                messageId,
                {},
                false,
            );
            if (this.messageTextDom instanceof HTMLElement) {
                if (power_user.stream_fade_in) {
                    applyStreamFadeIn(this.messageTextDom, formattedText);
                } else {
                    this.messageTextDom.innerHTML = formattedText;
                }
            }

            const timePassed = formatGenerationTimer(this.timeStarted, currentTime, currentTokenCount, this.reasoningHandler.getDuration(), this.timeToFirstToken);
            if (this.messageTimerDom instanceof HTMLElement) {
                this.messageTimerDom.textContent = timePassed.timerValue;
                this.messageTimerDom.title = timePassed.timerTitle;
            }

            this.setFirstSwipe(messageId);
        }

        if (!scrollLock) {
            scrollChatToBottom({ waitForFrame: true });
        }
    }

    async onFinishStreaming(messageId, text) {
        await this.onProgressStreaming(messageId, text, true);
        const finishSwipeValidation = this.type === 'swipe' ? validateSwipeTarget(this.swipeTarget) : null;
        if (finishSwipeValidation && !finishSwipeValidation.ok) {
            await rejectStaleSwipeTarget(this.swipeTarget, finishSwipeValidation.reason);
        }
        const targetMessage = finishSwipeValidation?.message ?? chat[messageId];
        addCopyToCodeBlocks(chatElement.find(`.mes[mesid="${messageId}"]`));

        await this.reasoningHandler.finish(messageId);

        const {
            timedWorldInfo,
            promptInspectionResponseData,
            worldInfoResponseData,
        } = consumeOpenAIResponseData(this.generator?.openAIRequestId ?? null);
        applyTimedWorldInfoToMessage(messageId, timedWorldInfo);
        applyPromptInspectionResponseDataToMessage(messageId, promptInspectionResponseData, { allowFallbackPromptSnapshotKey: true });
        applyWorldInfoResponseDataToMessage(messageId, worldInfoResponseData);

        if (Array.isArray(this.swipes) && this.swipes.length > 0) {
            const swipeInfo = {
                send_date: targetMessage.send_date,
                gen_started: targetMessage.gen_started,
                gen_finished: targetMessage.gen_finished,
                extra: createSwipeInfoExtra(targetMessage.extra, { includeReasoning: false }),
            };
            const startingSwipeIndex = Array.isArray(targetMessage.swipes) ? targetMessage.swipes.length : 0;
            const basePromptSnapshotKey = typeof targetMessage.extra?.promptSnapshotKey === 'string' ? targetMessage.extra.promptSnapshotKey : null;
            const swipeInfoArray = Array(this.swipes.length).fill().map((_, index) => {
                const swipeInfoClone = structuredClone(swipeInfo);
                swipeInfoClone[AIKOBOTS_SWIPE_UUID_KEY] = uuidv4();
                const swipePromptSnapshotKey = basePromptSnapshotKey
                    ? rekeyPromptSnapshotKey(basePromptSnapshotKey, { mesId: messageId, swipeId: startingSwipeIndex + index })
                    : null;
                if (swipePromptSnapshotKey) {
                    swipeInfoClone.extra.promptSnapshotKey = swipePromptSnapshotKey;
                }
                return swipeInfoClone;
            });
            parseReasoningInSwipes(this.swipes, swipeInfoArray, targetMessage.extra?.reasoning_duration);
            applyReasoningToSwipeInfoArray(this.swipeReasoning, swipeInfoArray, targetMessage.extra?.reasoning_duration);
            targetMessage.swipes.push(...this.swipes);
            targetMessage.swipe_info.push(...swipeInfoArray);
        }

        await commitLatestPromptInspectorRecord(messageId);

        if (Array.isArray(this.images) && this.images.length > 0) {
            await processImageAttachment(targetMessage, { imageUrls: this.images });
            appendMediaToMessage(targetMessage, $(this.messageDom));
        }

        if (this.reasoningSignature) {
            targetMessage.extra = targetMessage.extra || {};
            targetMessage.extra.reasoning_signature = this.reasoningSignature;
        }

        if (this.type === 'swipe') {
            const slotResult = ensureSwipeTargetSlot(finishSwipeValidation.message, this.swipeTarget);
            if (!slotResult.ok) {
                await rejectStaleSwipeTarget(this.swipeTarget, slotResult.reason);
            }
        }

        syncMesToSwipe(messageId);
        saveLogprobsForActiveMessage(this.messageLogprobs.filter(Boolean), this.continueMessage);
        const sqliteMutationMessageId = this.type === 'swipe'
            ? finishSwipeValidation.messageId
            : messageId;
        const generationId = this.generator?.generationId;
        if (this.type === 'continue' && isValidAikobotsUuid(generationId)) {
            targetMessage.extra = targetMessage.extra || {};
            targetMessage.extra[GENERATION_RECOVERY_MARKER_KEY] = generationId;
        }
        await eventSource.emit(event_types.MESSAGE_BEFORE_PERSIST, sqliteMutationMessageId, this.type);
        const finishedText = String(targetMessage.mes || '').trim();
        if (this.temporaryGenerationAttempt
            && ((finishedText && finishedText !== '...') || this.reasoningHandler.reasoning || this.images.length > 0)) {
            this.temporaryGenerationAttempt.producedContent = true;
        }
        const persistedChatIdentity = getActiveChatIdentity();
        const saveResult = await saveSqliteReplyMutation({
            mutation: this.type === 'swipe' || this.type === 'continue' ? 'update' : 'append',
            messageId: sqliteMutationMessageId,
        });
        if (!isChatSynchronized() || saveResult !== CHAT_SAVE_RESULT.SAVED) {
            pauseGenerationRecovery(this.generator?.generationId);
            await reloadCurrentChat({ flushPendingSave: false });
            unblockGeneration();
            return false;
        }
        await this.resolveGenerationRecovery({ supersedeFailures: true });

        if (this.type !== 'impersonate') {
            await eventSource.emit(event_types.MESSAGE_RECEIVED, this.messageId, this.type, { persistedReply: true });
            await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, this.messageId, this.type, { persistedReply: true });
            await eventSource.emit(event_types.MESSAGE_PERSISTED, this.messageId, this.type, persistedChatIdentity);
        } else {
            await eventSource.emit(event_types.IMPERSONATE_READY, text);
        }
        const isAborted = this.abortController.signal.aborted;
        if (!this.interrupted && !isAborted && power_user.auto_swipe && generatedTextFiltered(text)) {
            is_send_press = false;
            try {
                await swipe(null, SWIPE_DIRECTION.RIGHT, {
                    source: SWIPE_SOURCE.AUTO_SWIPE,
                    repeated: true,
                    forceMesId: chat.length - 1,
                });
            } finally {
                if (!is_send_press) {
                    unblockGeneration();
                }
            }
            return 'auto-swipe';
        }

        playMessageSound();
        return true;
    }

    /** Prepares terminal stream output for the existing Stop/final-save path. */
    retainInterruptedResponse(error) {
        if (this.type === 'impersonate' || this.type === 'quiet' || this.abortController.signal.aborted
            || (this.generator?.generationId && error?.code === 'generation_cancelled')
            || error?.generationRecoveryAvailable || error?.generationParked || error?.name === 'AbortError') {
            return false;
        }
        const prepared = prepareInterruptedResponse(this.result, {
            receivedReasoning: this.receivedReasoning,
            prefixIncomplete: this.type === 'continue' && this.promptReasoning?.prefixIncomplete,
        });
        if (!prepared.answer.trim() && !prepared.receivedReasoning) {
            return false;
        }
        let text = cleanUpMessage({
            getMessage: prepared.text,
            isImpersonate: false,
            isContinue: this.type === 'continue',
            displayIncompleteSentences: true,
            stoppingStrings: this.stoppingStrings,
        });
        if (!text.trim() && power_user.strip_ai_thinking_from_response && prepared.receivedReasoning) {
            text = t`Only reasoning tokens were returned. No response text was generated.`;
        }
        if (!text.trim() && !(this.receivedReasoning && this.reasoningHandler.reasoning.trim())) {
            return false;
        }
        if (power_user.strip_ai_thinking_from_response) {
            this.swipes = this.swipes.map(swipe => prepareInterruptedResponse(swipe).text);
            this.reasoningSignature = null;
            this.swipeReasoning = [];
        }
        this.result = text;
        this.interrupted = true;
        this.isFinished = true;
        return true;
    }

    /** Check all output types before treating a failed stream as empty. */
    hasNoStreamOutput() {
        return !String(this.result || '').trim() && !this.receivedReasoning
            && !this.images.length && !this.swipes.some(text => text?.trim())
            && this.stopReason !== 'refusal' && !ToolManager.hasToolCalls(this.toolCalls);
    }

    async onErrorStreaming(error = null) {
        const preserveDetachedGeneration = Boolean(this.generator?.generationId);
        const cancelled = preserveDetachedGeneration && error?.code === 'generation_cancelled';
        const parkedDetachedGeneration = error?.generationParked === true || this.abortController.signal.reason?.generationParked === true;
        this.detachedRecoveryPending = preserveDetachedGeneration;
        this.detachedRecoveryParked = parkedDetachedGeneration;
        this.detachedRecoveryCancelled = cancelled;
        if (preserveDetachedGeneration && !parkedDetachedGeneration && !cancelled && this.generator?.generationId) {
            pauseGenerationRecovery(this.generator.generationId, {
                unreadable: error?.generationResponseUnreadable === true,
                emptyGoogle503: error?.google503 && this.hasNoStreamOutput(),
            });
        }
        if (preserveDetachedGeneration) {
            // Stop delivery, not provider work, even when rendering itself failed.
            this.abortController.abort(Object.assign(new Error('Generation delivery paused.'), { generationParked: true }));
        } else {
            this.clearGenerationRecovery();
            this.abortController.abort();
        }
        this.isStopped = true;

        unblockGeneration();

        const ephemeralMessage = chat[this.messageId];
        const shouldRestoreAuthoritativeMessage = isPendingStreamingSqliteMutationActive();
        clearPendingStreamingSqliteMutation(ephemeralMessage, { result: CHAT_SAVE_RESULT.FAILED });
        if (shouldRestoreAuthoritativeMessage) {
            if (error?.discardEphemeralMessage === true) {
                chatLoadState.parkedStreamKey = getActiveChatRevisionKey();
            } else {
                await reloadCurrentChat({ flushPendingSave: false });
            }
        }
    }

    setFirstSwipe(messageId) {
        if (this.type !== 'swipe' && this.type !== 'impersonate') {
            if (Array.isArray(chat[messageId]['swipes']) && chat[messageId]['swipes'].length === 1 && chat[messageId]['swipe_id'] === 0) {
                chat[messageId]['swipes'][0] = chat[messageId]['mes'];
                chat[messageId]['swipe_info'][0] = replaceSwipeInfoPreservingIdentity(chat[messageId]['swipe_info'][0], {
                    'send_date': chat[messageId]['send_date'],
                    'gen_started': chat[messageId]['gen_started'],
                    'gen_finished': chat[messageId]['gen_finished'],
                    'extra': createSwipeInfoExtra(chat[messageId]['extra']),
                }, { generateUuid: uuidv4 });
            }
        }
    }

    onStopStreaming(reason = 'APPLICATION_ABORT') {
        const preserve = this.generator?.generationId && reason !== 'USER_STOP';
        this.abortController.abort(Object.assign(new Error('Generation stopped.'), { name: 'AbortError', generationCancellationCode: reason }));
        this.isFinished = !preserve;
    }

    /**
     * @returns {Generator<{ text: string, swipes: string[], logprobs: import('./scripts/logprobs.js').TokenLogprobs, toolCalls: any[], state: any }, void, void>}
     */
    *nullStreamingGeneration() {
        throw new Error('Generation function for streaming is not hooked up');
    }

    async generate() {
        if (this.messageId == -1) {
            this.messageId = await this.onStartStreaming(this.firstMessageText);
            await delay(1); // delay for message to be rendered
            scrollLock = false;
        }

        // Stopping strings are expensive to calculate, especially with macros enabled. To remove stopping strings
        // when streaming, we cache the result of getStoppingStrings instead of calling it once per token.
        const isImpersonate = this.type == 'impersonate';
        const isContinue = this.type == 'continue';
        this.stoppingStrings = getStoppingStrings(isImpersonate, isContinue);

        let iterator;
        let streamFailed = false;
        try {
            const sw = new Stopwatch(1000 / power_user.streaming_fps);
            const timestamps = [];
            iterator = this.generator();
            while (true) {
                let next;
                try {
                    next = await iterator.next();
                    // A buffered token can win the race with the stream's abort error.
                    this.abortController.signal.throwIfAborted();
                } catch (error) {
                    streamFailed = true;
                    throw error;
                }
                if (next.done) break;
                const { text, swipes, logprobs, toolCalls, state } = next.value;
                const now = Date.now();
                timestamps.push(now);
                if (!this.timeToFirstToken) {
                    this.timeToFirstToken = now - this.createdAt.getTime();
                }
                if (this.isStopped) {
                    return this.result;
                }

                this.toolCalls = toolCalls;
                this.result = text;
                this.receivedReasoning ||= Boolean(state?.receivedReasoning || state?.reasoning?.trim());
                this.swipes = Array.from(swipes ?? []);
                this.swipeReasoning = Array.from(state?.swipeReasoning ?? []);
                if (typeof state?.signature === 'string' && state.signature.length > 0) {
                    this.reasoningSignature = state.signature;
                }
                this.claudeToolTurnBlocks = getCompletedClaudeToolTurnBlocks(state);
                this.stopReason = state?.stopReason || this.stopReason;
                if (logprobs) {
                    this.messageLogprobs.push(...(Array.isArray(logprobs) ? logprobs : [logprobs]));
                }
                // Get the updated reasoning string into the handler
                this.reasoningHandler.updateReasoning(this.messageId, state?.reasoning);
                this.images = state?.images ?? [];
                await eventSource.emit(event_types.STREAM_TOKEN_RECEIVED, text);
                await sw.tick(async () => await this.onProgressStreaming(this.messageId, this.continueMessage + text));
            }
            const seconds = (timestamps[timestamps.length - 1] - timestamps[0]) / 1000;
            console.warn(`Stream stats: ${timestamps.length} tokens, ${seconds.toFixed(2)} seconds, rate: ${Number(timestamps.length / seconds).toFixed(2)} TPS`);
        }
        catch (err) {
            // in the case of a self-inflicted abort, we have already cleaned up
            if (!this.isFinished) {
                if (!err?.generationParked) console.error(err);
                if (streamFailed && this.retainInterruptedResponse(err)) {
                    return this.result;
                }
                await this.onErrorStreaming(err);
            }
            return this.result;
        } finally {
            await iterator?.return?.();
        }

        if (this.generator?.generationId && this.hasNoStreamOutput()) {
            await this.onErrorStreaming({ generationResponseUnreadable: true });
            return this.result;
        }
        this.isFinished = true;
        return this.result;
    }
}

/**
 * Constructs chat-completion messages from text or message input.
 * @param {string | object[]} prompt Input prompt. Can be a string or an array of chat-style messages, i.e. [{role: '', content: ''}, ...]
 * @param {string} api API to use.
 * @param {boolean} quietToLoud true to generate a message in system mode, false to generate a message in character mode
 * @param {string} [systemPrompt] System prompt to use.
 * @param {string} [prefill] Prefill for the prompt.
 * @returns {object[]} Prompt ready for use in generation as an array of chat-style messages.
 */
export function createRawPrompt(prompt, api, quietToLoud, systemPrompt, prefill) {
    if (api !== 'openai') {
        throw new Error(`Unsupported API: ${api}`);
    }

    // If the prompt was given as a string, convert to a message-style object assuming user role
    if (typeof prompt === 'string') {
        const message = { role: 'user', content: prompt.trim() };
        prompt = [message];
    } else {  // checks for message-style object
        if (prompt.length === 0 && !systemPrompt) throw Error('No messages provided');
    }

    // Substitute the prefill if provided
    prefill = substituteParams(prefill ?? '');

    // Format each message in the prompt, accounting for the provided roles
    for (const message of prompt) {
        message.content = substituteParams(message.content ?? '');
    }

    // prepend system prompt, if provided
    if (systemPrompt) {
        systemPrompt = substituteParams(systemPrompt);
        prompt.unshift({ role: 'system', content: systemPrompt.trim() });
    }

    // with Chat Completion, the prefill is an additional assistant message at the end.
    if (prefill) {
        prompt.push({ role: 'assistant', content: prefill });
    }

    return prompt;
}

/**
 * Generates a message using the provided prompt.
 * @typedef {object} GenerateRawParams
 * @prop {string | object[]} [prompt] Prompt to generate a message from. Can be a string or an array of chat-style messages, i.e. [{role: '', content: ''}, ...]
 * @prop {string} [api] API to use. Main API is used if not specified.
 * @prop {boolean} [quietToLoud] true to generate a message in system mode, false to generate a message in character mode
 * @prop {string} [systemPrompt] System prompt to use.
 * @prop {number} [responseLength] Maximum response length. If unset, the global default value is used.
 * @prop {boolean} [trimNames] Whether to allow trimming "{{user}}:" and "{{char}}:" from the response.
 * @prop {string} [prefill] An optional prefill for the prompt.
 * @prop {object} [jsonSchema] JSON schema to use for the structured generation. Usually requires a special instruction.
 * @param {GenerateRawParams} params Parameters for generating a message
 * @returns {Promise<string>} Generated message
 */
export async function generateRaw({ prompt = '', api = null, quietToLoud = false, systemPrompt = '', responseLength = null, trimNames = true, prefill = '', jsonSchema = null } = {}) {
    if (arguments.length > 0 && typeof arguments[0] !== 'object') {
        console.trace('generateRaw called with positional arguments. Please use an object instead.');
        [prompt, api, quietToLoud, systemPrompt, responseLength, trimNames, prefill, jsonSchema] = arguments;
    }

    if (!api) {
        api = main_api;
    }

    const abortController = new AbortController();
    const responseLengthCustomized = typeof responseLength === 'number' && responseLength > 0;
    let responseLengthSession = null;
    let eventHook = () => { };

    // construct final prompt from the input. Can either be a string or an array of chat-style messages.
    prompt = createRawPrompt(prompt, api, quietToLoud, systemPrompt, prefill);

    // Allow extensions to stop generation before it happens
    const eventAbortController = new AbortController();
    const abortHook = () => eventAbortController.abort(new Error('Cancelled by extension'));
    eventSource.on(event_types.GENERATION_STOPPED, abortHook);

    try {
        if (responseLengthCustomized) {
            responseLengthSession = TempResponseLength.save(api, responseLength);
        }
        // Allow extensions to modify the prompt before generation
        if (Array.isArray(prompt)) {
            const eventData = { chat: prompt, dryRun: false };
            await eventSource.emit(event_types.CHAT_COMPLETION_PROMPT_READY, eventData);
            prompt = eventData.chat;
        }

        // Check if the generation was aborted during the event
        eventAbortController.signal.throwIfAborted();

        if (responseLengthSession) {
            eventHook = TempResponseLength.setupEventHook(responseLengthSession);
        }
        const data = await sendOpenAIRequest('quiet', prompt, abortController.signal, { jsonSchema });

        if (jsonSchema) {
            return extractJsonFromData(data, { mainApi: api });
        }

        // format result, exclude user prompt bias
        const message = cleanUpMessage({
            getMessage: extractMessageFromData(data),
            isImpersonate: false,
            isContinue: false,
            displayIncompleteSentences: true,
            includeUserPromptBias: false,
            trimNames: trimNames,
            trimWrongNames: trimNames,
        });

        if (!message) {
            throw new Error('No message generated');
        }

        return message;
    } finally {
        eventSource.removeListener(event_types.GENERATION_STOPPED, abortHook);
        if (responseLengthSession) {
            if (TempResponseLength.isCustomized(responseLengthSession)) {
                TempResponseLength.restore(responseLengthSession);
            }
            TempResponseLength.removeEventHook(responseLengthSession, eventHook);
        }
    }
}

class TempResponseLength {
    static #nextSessionId = 0;
    static #activeSessions = new Map();
    static #baseResponseLength = new Map();

    static #getSettingKey(api) {
        if (api !== 'openai') {
            throw new Error(`Unsupported API: ${api}`);
        }
        return 'openai';
    }

    static #getCurrentResponseLength() {
        return oai_settings.openai_max_tokens;
    }

    static #setCurrentResponseLength(responseLength) {
        oai_settings.openai_max_tokens = responseLength;
    }

    static #getActiveSessions(settingKey) {
        if (!this.#activeSessions.has(settingKey)) {
            this.#activeSessions.set(settingKey, []);
        }

        return this.#activeSessions.get(settingKey);
    }

    static isCustomized(session = null) {
        if (!session) {
            return Array.from(this.#activeSessions.values()).some(sessions => sessions.length > 0);
        }

        const sessions = this.#activeSessions.get(session.settingKey);
        return sessions?.some(activeSession => activeSession.id === session.id) ?? false;
    }

    /**
     * Save the current response length for the specified API.
     * @param {string} api API identifier
     * @param {number} responseLength New response length
     * @returns {{ id: number, api: string, settingKey: string, responseLength: number }} Saved response length session
     */
    static save(api, responseLength) {
        const settingKey = this.#getSettingKey(api);
        const sessions = this.#getActiveSessions(settingKey);
        if (sessions.length === 0) {
            this.#baseResponseLength.set(settingKey, this.#getCurrentResponseLength());
        }

        const session = {
            id: ++this.#nextSessionId,
            api: api,
            settingKey: settingKey,
            responseLength: responseLength,
        };

        sessions.push(session);
        this.#setCurrentResponseLength(responseLength);

        console.log('[TempResponseLength] Saved response length session:', session.id, 'base:', this.#baseResponseLength.get(settingKey), 'current:', responseLength);
        return session;
    }

    /**
     * Restore the original response length for the specified API.
     * @param {{ id: number, api: string, settingKey: string, responseLength: number }} session Response length session
     * @returns {void}
     */
    static restore(session) {
        if (!session) {
            return;
        }

        const sessions = this.#activeSessions.get(session.settingKey);
        if (!sessions?.length) {
            return;
        }

        const sessionIndex = sessions.findIndex(activeSession => activeSession.id === session.id);
        if (sessionIndex === -1) {
            return;
        }

        sessions.splice(sessionIndex, 1);

        const nextResponseLength = sessions.length > 0
            ? sessions[sessions.length - 1].responseLength
            : this.#baseResponseLength.get(session.settingKey);

        if (typeof nextResponseLength === 'number') {
            this.#setCurrentResponseLength(nextResponseLength);
        }

        if (sessions.length === 0) {
            this.#activeSessions.delete(session.settingKey);
            this.#baseResponseLength.delete(session.settingKey);
        }

        console.log('[TempResponseLength] Restored response length session:', session.id, 'current:', nextResponseLength);
    }

    static restoreAll() {
        for (const [settingKey, sessions] of this.#activeSessions.entries()) {
            if (sessions.length === 0) {
                continue;
            }

            const baseResponseLength = this.#baseResponseLength.get(settingKey);
            if (typeof baseResponseLength === 'number') {
                this.#setCurrentResponseLength(baseResponseLength);
            }
        }

        this.#activeSessions.clear();
        this.#baseResponseLength.clear();
    }

    /**
     * Sets up an event hook to restore the original response length when the event is emitted.
     * @param {{ id: number, api: string, settingKey: string, responseLength: number }} session Response length session
     * @returns {function(): void} Event hook function
     */
    static setupEventHook(session) {
        const eventHook = () => {
            if (this.isCustomized(session)) {
                this.restore(session);
            }
        };

        eventSource.once(event_types.CHAT_COMPLETION_SETTINGS_READY, eventHook);

        return eventHook;
    }

    /**
     * Removes the event hook for the specified API.
     * @param {{ id: number, api: string, settingKey: string, responseLength: number }} session Response length session
     * @param {function(): void} eventHook Previously set up event hook
     */
    static removeEventHook(session, eventHook) {
        eventSource.removeListener(event_types.CHAT_COMPLETION_SETTINGS_READY, eventHook);
    }
}

/**
 * Removes last message from the chat DOM.
 * @returns {Promise<void>} Resolves when the message is removed.
 */
function removeLastMessage() {
    return new Promise((resolve) => {
        const expectedId = chat.length;
        let lastMes = chatElement.children(`.mes[mesid="${expectedId}"]`);

        if (lastMes.length === 0) {
            lastMes = chatElement.children('.mes').last();
        }

        if (lastMes.length === 0) {
            return resolve();
        }

        lastMes.hide(animation_duration, function () {
            $(this).remove();
            syncVisibleChatRangeFromDom();
            resolve();
        });
    });
}

function refreshChatStateAfterSaveRollback() {
    syncPartialChatRangeStateAfterMutation();
    syncVisibleChatRangeFromDom();
    updateHistoryControls();
    refreshSwipeButtons();
    refreshPromptInspectorButton();
    updateEditArrowClasses();
}

async function rollbackUnsavedInsertedMessage(messageId, message) {
    if (!message || chat[messageId] !== message || messageId !== chat.length - 1) {
        console.warn('Could not roll back unsaved inserted message after failed save');
        return false;
    }

    chat.length = chat.length - 1;
    remapLoadedRangesAfterMessageDeletion(messageId);
    chatElement.children(`.mes[mesid="${messageId}"]`).remove();
    await recomputeTimedWorldInfo();
    refreshChatStateAfterSaveRollback();
    return true;
}

async function restoreUnsavedDeletedLastMessage(messageId, message) {
    const normalizedMessageId = Number(messageId);
    if (!message || !Number.isInteger(normalizedMessageId) || normalizedMessageId < 0) {
        console.warn('Could not restore deleted message after failed save');
        return false;
    }

    if (chat[normalizedMessageId] && chat[normalizedMessageId] !== message) {
        console.warn('Could not restore deleted message after failed save');
        return false;
    }

    if (chat.length < normalizedMessageId) {
        console.warn('Could not restore deleted message after failed save');
        return false;
    }

    if (chat.length === normalizedMessageId) {
        chat.push(message);
    } else {
        chat[normalizedMessageId] = message;
    }
    markChatRangeLoaded(normalizedMessageId);

    if (chatElement.children(`.mes[mesid="${normalizedMessageId}"]`).length === 0) {
        addOneMessage(message, { forceId: normalizedMessageId, scroll: false });
    }

    await recomputeTimedWorldInfo();
    refreshChatStateAfterSaveRollback();
    return true;
}

let rejectedComposerSendAttempt = null;

function getAttachmentDraftSignature(draft) {
    return JSON.stringify({
        files: (Array.isArray(draft?.files) ? draft.files : []).map(file => [file.name, file.size, file.type, file.lastModified]),
        images: (Array.isArray(draft?.imageAttachments) ? draft.imageAttachments : [])
            .map(attachment => attachment?.media_id || attachment?.url || attachment?.originalUrl || ''),
    });
}

function createComposerSendAttempt() {
    const chatIdentity = getActiveChatIdentity();
    const messageText = String($('#send_textarea').val());
    const attachmentDraft = capturePendingFileAttachmentDraft();
    const attachmentSignature = getAttachmentDraftSignature(attachmentDraft);
    const retry = rejectedComposerSendAttempt;
    const canRetry = retry
        && retry.messageText === messageText
        && retry.attachmentSignature === attachmentSignature
        && isSameChatIdentity(retry.chatIdentity, chatIdentity);
    return canRetry ? retry : {
        messageText,
        attachmentDraft,
        attachmentSignature,
        chatIdentity,
        messageUuid: uuidv4(),
        sendDate: getMessageTimeStamp(),
    };
}

/** Restores a rejected send to the active chat composer without overwriting newer input. */
function restoreRejectedSendDraft(messageText, attachmentDraft, chatIdentity, sendAttempt = null) {
    if (!isSameComposerOwner(chatIdentity, getActiveChatIdentity())) {
        return false;
    }

    const textarea = document.getElementById('send_textarea');
    if (!(textarea instanceof HTMLTextAreaElement)) {
        return false;
    }

    const restoredDraft = mergeRejectedSendDraft(messageText, textarea.value);
    if (restoredDraft !== textarea.value) {
        textarea.value = restoredDraft;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.focus();
    }

    restorePendingFileAttachmentDraft(attachmentDraft);
    if (sendAttempt) {
        rejectedComposerSendAttempt = sendAttempt;
    }
    return true;
}

/** Clears an accepted draft while retaining its captured send attempt for safe rollback. */
function clearAcceptedComposerDraft(sendAttempt) {
    const textarea = document.getElementById('send_textarea');
    if (!(textarea instanceof HTMLTextAreaElement)
        || !sendAttempt?.messageText
        || textarea.value !== sendAttempt.messageText) {
        return false;
    }

    textarea.value = '';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
}

/** Restores command-provided user text when its message could not be saved. */
export function restoreUserInputToComposer(messageText) {
    return restoreRejectedSendDraft(messageText, null, getActiveChatIdentity());
}

/** Consumes only the composer draft that now belongs to a durably saved user message. */
export function commitComposerSendAttempt(sendAttempt) {
    if (!canCommitComposerSendAttempt(sendAttempt, getActiveChatIdentity(), chat)) {
        return false;
    }

    const textarea = document.getElementById('send_textarea');
    if (textarea instanceof HTMLTextAreaElement && textarea.value === sendAttempt.messageText) {
        textarea.value = '';
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    consumePendingFileAttachmentDraft(sendAttempt.attachmentDraft);
    sendAttempt.committed = true;
    if (rejectedComposerSendAttempt === sendAttempt) {
        rejectedComposerSendAttempt = null;
    }
    return true;
}

/** Returns whether validation reached a foreground generation attempt that dirties a direct opening. */
function isDirtyingForegroundGeneration(type, generationRecovery, dryRun) {
    return !dryRun
        && !generationRecovery
        && [undefined, 'normal', 'continue', 'regenerate', 'swipe'].includes(type);
}

/** Captures the original temporary chat so an accepted request can settle it safely. */
function createTemporaryGenerationAttempt(type, options, dryRun) {
    if (selected_group || !isCurrentCharacterChatTemporary() || !isDirtyingForegroundGeneration(type, options?.generationRecovery, dryRun)) {
        return null;
    }

    return {
        accepted: false,
        deferred: false,
        producedContent: false,
        chatIdentity: getActiveChatIdentity(),
        initialMessages: structuredClone(chat),
    };
}

/** Restores a temporary opening when a generation stopped before producing content. */
async function restoreTemporaryGenerationInitialMessages(attempt) {
    if (!attempt || chat.some(message => message?.is_user === true)) {
        return;
    }

    await clearChat({ flushPendingSave: false });
    chat.splice(0, chat.length, ...structuredClone(attempt.initialMessages));
    resetChatLoadState();
    if (chat.length > 0) {
        markChatRangeLoaded(0, chat.length - 1);
    }
    await printMessages();
    await recomputeTimedWorldInfo();
    refreshChatStateAfterSaveRollback();
}

/** Persists a nonempty dirty opening if its accepted generation still owns the active chat. */
async function finalizeTemporaryGenerationAttempt(attempt) {
    if (!attempt?.accepted || attempt.deferred
        || !isSameChatIdentity(attempt.chatIdentity, getActiveChatIdentity())
        || !isCurrentCharacterChatTemporary()) {
        return;
    }

    if (!attempt.producedContent) {
        await restoreTemporaryGenerationInitialMessages(attempt);
    }
    if (chat.length > 0) {
        await saveChatConditional({ immediate: true, forceFull: true });
    }
}

/** Defers finalization while a durable generation remains recoverable. */
function deferTemporaryGenerationAttempt(attempt, generationId) {
    if (!attempt) {
        return;
    }

    attempt.deferred = true;
    if (generationId) {
        deferredTemporaryGenerationAttempts.set(generationId, attempt);
    }
}

/** Reclaims the original temporary-chat attempt for an in-page recovery resume. */
function takeDeferredTemporaryGenerationAttempt(generationRecovery) {
    const generationId = generationRecovery?.generationId;
    if (!generationId) {
        return null;
    }

    const attempt = deferredTemporaryGenerationAttempts.get(generationId) || null;
    deferredTemporaryGenerationAttempts.delete(generationId);
    if (attempt) {
        attempt.deferred = false;
    }
    return attempt;
}

/** Drops deferred finalizers as soon as their original chat is no longer active. */
function discardSwitchedTemporaryGenerationAttempts() {
    const activeIdentity = getActiveChatIdentity();
    for (const [generationId, attempt] of deferredTemporaryGenerationAttempts) {
        if (!isSameChatIdentity(attempt.chatIdentity, activeIdentity)) {
            deferredTemporaryGenerationAttempts.delete(generationId);
        }
    }
}

/**
 * @typedef {object} JsonSchema
 * @property {string} name Name of the schema.
 * @property {object} value JSON schema value.
 * @property {string} [description] Description of the schema.
 * @property {boolean} [strict] If true, the schema will be used in strict mode, meaning that only the fields defined in the schema will be allowed.
 *
 * @typedef {object} GenerateOptions
 * @property {boolean} [automatic_trigger] If the generation was triggered automatically (e.g. group auto mode).
 * @property {string} [quiet_prompt] A system instruction to use for the quiet prompt.
 * @property {boolean} [quietToLoud] Whether the system instruction should be sent in background (quiet) or a foreground (loud) mode.
 * @property {boolean} [skipWIAN] Deprecated. Ignored by chat-completions generation.
 * @property {number} [force_chid] Force character ID to use for the generation. Only works in groups.
 * @property {AbortSignal} [signal] Abort signal to cancel the generation. If not provided, will create a new AbortController.
 * @property {string} [quietImage] Image URL to use for the quiet prompt (defaults to empty string)
 * @property {string} [quietName] Name to use for the quiet prompt (defaults to "System:")
 * @property {number} [depth] Recursion depth for the generation. Used to prevent infinite loops in tool calls.
 * @property {JsonSchema} [jsonSchema] JSON schema to use for the structured generation. Usually requires a special instruction.
 * @property {object?} [swipeTarget] Captured swipe generation target with a preallocated swipe UUID.
 * @property {object?} [generationRecovery] Pending detached generation being resumed after a page reload.
 * @property {boolean} [consumeComposer] Whether this explicit Send action owns the current composer draft.
 * @property {object?} [composerSendAttempt] Stable identity and draft captured for an explicit Send action.
 */

/**
 * MARK:Generate()
 * Runs a generation using the current chat context.
 * @param {string} type Generation type
 * @param {GenerateOptions} options Generation options
 * @param {boolean} dryRun Whether to actually generate a message or just assemble the prompt
 * @returns {Promise<any>} Returns a promise that resolves when the text is done generating.
 */
async function generateInternal(type, { automatic_trigger, quiet_prompt, quietToLoud, skipWIAN, force_chid, signal, quietImage, quietName, jsonSchema = null, depth = 0, swipeTarget = null, generationRecovery = null, consumeComposer = false, composerSendAttempt = null } = {}, dryRun = false, temporaryGenerationAttempt = null) {
    enforceChatCompletionsOnlyMode();
    console.log('Generate entered');

    if (!dryRun && type !== 'quiet' && blockIfEditing('generating')) {
        unblockGeneration(type);
        return Promise.resolve();
    }

    setGenerationProgress(0);
    generation_started = generationRecovery?.startedAt
        ? new Date(generationRecovery.startedAt)
        : new Date();

    if (type === 'swipe') {
        const validation = validateSwipeTarget(swipeTarget);
        if (!validation.ok) {
            await resetStaleSwipeTarget(swipeTarget);
            unblockGeneration(type);
            throw new Error(`Invalid swipe generation target: ${validation.reason}`);
        }
    }

    // OpenAI prompt preview/dry-run is disabled so WI and prompt assembly stay server-side.
    if (dryRun) {
        return Promise.resolve();
    }

    if (!dryRun) {
        try {
            await waitForCurrentConnectionProfileTransition();
        } catch (error) {
            unblockGeneration(type);
            throw new Error(t`Connection profile could not be applied. Check its settings and try again.`, { cause: error });
        }
        signal?.throwIfAborted();
        try {
            await waitForWorldInfoPreset();
            signal?.throwIfAborted();
        } catch (error) {
            unblockGeneration(type);
            throw error;
        }
    }

    const pendingSaveResult = await flushDebouncedChatSave({ generationType: type });
    signal?.throwIfAborted();
    if (!canProceedAfterChatSave(pendingSaveResult, type)) {
        unblockGeneration(type);
        if (type !== 'quiet') {
            toastr.error(
                t`Pending chat changes could not be saved. Generation was not started.`,
                t`Chat could not be saved`,
                { preventDuplicates: true },
            );
        }
        return Promise.resolve();
    }
    if (type === 'swipe') {
        const validation = validateSwipeTarget(swipeTarget);
        if (!validation.ok) {
            await resetStaleSwipeTarget(swipeTarget);
            unblockGeneration(type);
            throw new Error(`Invalid swipe generation target after pending save: ${validation.reason}`);
        }
    }

    // Prevent generation from shallow characters
    await unshallowCharacter(this_chid);
    signal?.throwIfAborted();

    // Occurs every time, even if the generation is aborted due to slash commands execution
    await eventSource.emit(event_types.GENERATION_STARTED, type, { automatic_trigger, quiet_prompt, quietToLoud, skipWIAN, force_chid, signal, quietImage }, dryRun);

    signal?.throwIfAborted();

    const isImpersonate = type == 'impersonate';

    if (consumeComposer && !(dryRun || generationRecovery || type == 'regenerate' || type == 'swipe' || type == 'quiet')) {
        const interruptedByCommand = await processCommands(String($('#send_textarea').val()));
        signal?.throwIfAborted();

        if (interruptedByCommand) {
            //$("#send_textarea").val('')[0].dispatchEvent(new Event('input', { bubbles:true }));
            unblockGeneration(type);
            return Promise.resolve();
        }
    }

    // Occurs only if the generation is not aborted due to slash commands execution
    await eventSource.emit(event_types.GENERATION_AFTER_COMMANDS, type, { automatic_trigger, quiet_prompt, quietToLoud, skipWIAN, force_chid, signal, quietImage, isGenerationRecovery: Boolean(generationRecovery) }, dryRun);
    signal?.throwIfAborted();

    const dirtyingForegroundGeneration = isDirtyingForegroundGeneration(type, generationRecovery, dryRun);
    if (dirtyingForegroundGeneration) {
        chat_metadata['tainted'] = true;
        if (temporaryGenerationAttempt) {
            temporaryGenerationAttempt.accepted = true;
        }
    }

    if (!dryRun) {
        // Hide swipes if not in a dry run.
        hideSwipeButtons();
        // Preserve established-chat behavior without letting background work persist a pristine temporary opening.
        if (!isCurrentCharacterChatTemporary()) {
            chat_metadata['tainted'] = true;
        }
    }

    if (selected_group && !is_group_generating) {
        if (!dryRun) {
            // Returns the promise that generateGroupWrapper returns; resolves when generation is done
            return generateGroupWrapper(false, type, { quiet_prompt, force_chid, signal, quietImage, swipeTarget, generationRecovery, consumeComposer, composerSendAttempt });
        }

        const characterIndexMap = new Map(characters.map((char, index) => [char.avatar, index]));
        const group = groups.find((x) => x.id === selected_group);

        const enabledMembers = group.members.reduce((acc, member) => {
            if (!group.disabled_members.includes(member) && !acc.includes(member)) {
                acc.push(member);
            }
            return acc;
        }, []);

        const memberIds = enabledMembers
            .map((member) => characterIndexMap.get(member))
            .filter((index) => index !== undefined && index !== null);

        if (memberIds.length > 0) {
            if (menu_type != 'character_edit') setCharacterId(memberIds[0]);
            setCharacterName('');
        } else {
            console.log('No enabled members found');
            unblockGeneration(type);
            return Promise.resolve();
        }
    }

    //#########QUIET PROMPT STUFF##############
    // This function gives special care to quiet prompts.
    if (quiet_prompt) {
        quiet_prompt = substituteParams(quiet_prompt);
    }

    const hasBackendConnection = online_status !== 'no_connection';

    // We can't do anything because we're not in a chat right now. (Unless it's a dry run, in which case we need to
    // assemble the prompt so we can count its tokens regardless of whether a chat is active.)
    if (!dryRun && !hasBackendConnection) {
        unblockGeneration(type);
        return Promise.resolve();
    }

    let textareaText;
    let textareaAttachmentDraft = null;
    let textareaChatIdentity = null;
    let generationStartMutatedChat = false;
    let generationStartDeletedId = null;
    let generationStartDeletedMessage = null;
    let continueTimerRollback = null;
    if (generationRecovery) {
        is_send_press = true;
        textareaText = '';
    } else if (consumeComposer && type === 'normal' && !isImpersonate && !dryRun) {
        is_send_press = true;
        composerSendAttempt ??= createComposerSendAttempt();
        textareaChatIdentity = composerSendAttempt.chatIdentity;
        textareaText = composerSendAttempt.messageText;
        textareaAttachmentDraft = composerSendAttempt.attachmentDraft;
    } else {
        textareaText = '';
        if (chat.length && chat[chat.length - 1]['is_user']) {
            //do nothing? why does this check exist?
        }
    }

    const isContinue = type == 'continue';

    // Rewrite the generation timer to account for the time passed for all the continuations.
    if (isContinue && chat.length) {
        const continuedMessage = chat[chat.length - 1];
        const prevFinished = continuedMessage['gen_finished'];
        const prevStarted = continuedMessage['gen_started'];

        if (prevFinished && prevStarted) {
            const timePassed = timestampToMoment(prevFinished).diff(timestampToMoment(prevStarted));
            if (Number.isFinite(timePassed) && timePassed >= 0) {
                generation_started = new Date(Date.now() - timePassed);
                continueTimerRollback = {
                    message: continuedMessage,
                    gen_started: continuedMessage['gen_started'],
                };
                continuedMessage['gen_started'] = generation_started;
            }
        }
    }

    if (!dryRun) {
        deactivateSendButtons();
    }

    let { messageBias, promptBias } = getBiasStrings(textareaText, type);
    let preparedOpenAIRequest = null;
    let serverPreflightCompleted = false;
    const canPrepareServerGeneration = !dryRun
        && !generationRecovery
        && currentChatFileNameLooksSqlite()
        && canUseServerGenerationPreparation();

    if (canPrepareServerGeneration) {
        const pendingUserText = textareaText || (type === undefined ? oai_settings.send_if_empty.trim() : '');
        const interceptorChat = pendingUserText
            ? [{ mes: pendingUserText, is_user: true }]
            : [type === 'regenerate' && !chat.at(-1)?.is_user ? chat.at(-2) : chat.at(-1)].filter(Boolean);
        console.debug('Running client generation preflight before chat mutation');
        const aborted = await runGenerationInterceptors(interceptorChat, getMaxContextSize(), type, { preflightOnly: true });
        signal?.throwIfAborted();
        if (aborted) {
            console.debug('Generation aborted by client preflight');
            unblockGeneration(type);
            return Promise.resolve();
        }
        preparedOpenAIRequest = await buildOpenAIGenerateData(type, [], { jsonSchema });
        signal?.throwIfAborted();
        serverPreflightCompleted = true;
    }

    // Do not remove the existing reply until cancellable preflight has succeeded.
    if (!generationRecovery && type === 'regenerate' && !dryRun && chat.length && !chat.at(-1).is_user) {
        generationStartDeletedId = chat.length - 1;
        generationStartDeletedMessage = chat.at(-1);
        chat.length--;
        remapLoadedRangesAfterMessageDeletion(generationStartDeletedId);
        syncPartialChatRangeStateAfterMutation();
        await recomputeTimedWorldInfo();
        await removeLastMessage();
        generationStartMutatedChat = true;
    }

    //*********************************
    //PRE FORMATING STRING
    //*********************************

    // These generation types should not attach pending files to the chat
    const noAttachTypes = [
        'regenerate',
        'swipe',
        'impersonate',
        'quiet',
        'continue',
    ];
    const hasComposerAttachments = (textareaAttachmentDraft?.files?.length || 0) > 0
        || (textareaAttachmentDraft?.imageAttachments?.length || 0) > 0;
    //for normal messages sent from user..
    if ((textareaText != '' || (hasComposerAttachments && !noAttachTypes.includes(type))) && !automatic_trigger && type !== 'quiet' && !dryRun) {
        clearAcceptedComposerDraft(composerSendAttempt);
        // If user message contains no text other than bias - send as a system message
        if (messageBias && !removeMacros(textareaText) && !hasComposerAttachments) {
            const insertedMessageId = chat.length;
            sendSystemMessage(system_message_types.GENERIC, ' ', { bias: messageBias });
            const insertedMessage = chat[insertedMessageId];
            if (insertedMessage && isValidAikobotsUuid(composerSendAttempt?.messageUuid)) {
                insertedMessage[AIKOBOTS_MESSAGE_UUID_KEY] = composerSendAttempt.messageUuid;
            }
            const saveResult = currentChatFileNameLooksSqlite()
                ? await saveSqliteMessageAppend(insertedMessageId, insertedMessage)
                : await saveChatConditional();
            if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
                await rollbackUnsavedInsertedMessage(insertedMessageId, insertedMessage);
                restoreRejectedSendDraft(textareaText, textareaAttachmentDraft, textareaChatIdentity, composerSendAttempt);
                unblockGeneration(type);
                return Promise.resolve();
            }
            commitComposerSendAttempt(composerSendAttempt);
        }
        else {
            const sentMessage = await sendMessageAsUser(textareaText, messageBias, null, false, name1, user_avatar, {
                messageUuid: composerSendAttempt?.messageUuid,
                sendDate: composerSendAttempt?.sendDate,
                attachmentDraft: textareaAttachmentDraft,
            });
            if (!sentMessage) {
                restoreRejectedSendDraft(textareaText, textareaAttachmentDraft, textareaChatIdentity, composerSendAttempt);
                unblockGeneration(type);
                return Promise.resolve();
            }
            commitComposerSendAttempt(composerSendAttempt);
        }
    }
    else if (textareaText == '' && !automatic_trigger && !dryRun && type === undefined && oai_settings.send_if_empty.trim().length > 0) {
        // Use send_if_empty if set and the user message is empty. Only when sending messages normally
        const sentMessage = await sendMessageAsUser(oai_settings.send_if_empty.trim(), messageBias);
        if (!sentMessage) {
            unblockGeneration(type);
            return Promise.resolve();
        }
    }

    if (generationStartMutatedChat) {
        const saveResult = currentChatFileNameLooksSqlite()
            ? await saveSqliteTailRemoval(generationStartDeletedId, generationStartDeletedMessage, { regeneratePrepare: type === 'regenerate' })
            : await saveChatConditional();
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            if (continueTimerRollback?.message) {
                continueTimerRollback.message['gen_started'] = continueTimerRollback.gen_started;
            }
            if (isChatSynchronized() || recovery.reason === 'rejected') await restoreUnsavedDeletedLastMessage(generationStartDeletedId, generationStartDeletedMessage);
            unblockGeneration(type);
            return Promise.resolve();
        }
        if (!isChatSynchronized()) {
            unblockGeneration(type);
            return;
        }
        await eventSource.emit(event_types.MESSAGE_DELETED, generationStartDeletedId, chat.length);
    }

    let {
        description,
        personality,
        persona,
        scenario,
        mesExamples,
        system,
        jailbreak,
        charDepthPrompt,
        creatorNotes,
    } = getCharacterCardFields();
    const serverPreparationSource = !dryRun ? getServerGenerationSource(type) : null;
    signal?.throwIfAborted();
    const serverPreparedContinueBase = serverPreparationSource && isContinue
        ? String(chat.at(-1)?.mes || '')
        : '';

    // Depth prompt (character-specific A/N)
    removeDepthPrompts();
    const groupDepthPrompts = getGroupDepthPrompts(selected_group, Number(this_chid));

    if (selected_group && Array.isArray(groupDepthPrompts) && groupDepthPrompts.length > 0) {
        groupDepthPrompts.forEach((value, index) => {
            const role = getExtensionPromptRoleByName(value.role);
            setExtensionPrompt(inject_ids.DEPTH_PROMPT_INDEX(index), value.text, extension_prompt_types.IN_CHAT, value.depth, extension_settings.note.allowWIScan, role);
        });
    } else {
        const depthPromptText = charDepthPrompt || '';
        const depthPromptDepth = characters[this_chid]?.data?.extensions?.depth_prompt?.depth ?? depth_prompt_depth_default;
        const depthPromptRole = getExtensionPromptRoleByName(characters[this_chid]?.data?.extensions?.depth_prompt?.role ?? depth_prompt_role_default);
        setExtensionPrompt(inject_ids.DEPTH_PROMPT, depthPromptText, extension_prompt_types.IN_CHAT, depthPromptDepth, extension_settings.note.allowWIScan, depthPromptRole);
    }

    const logicalChat = serverPreparationSource ? [] : getLogicalChatForPromptAssembly();

    // First message in fresh 1-on-1 chat reacts to user/character settings changes
    if (logicalChat.length) {
        logicalChat[0].mes = substituteParams(logicalChat[0].mes);
    }

    // Collect messages with usable content
    const canUseTools = ToolManager.isToolCallingSupported();
    const canPerformToolCalls = !dryRun && ToolManager.canPerformToolCalls(type) && depth < ToolManager.RECURSE_LIMIT;
    let coreChat = logicalChat.filter(x => !isPromptHiddenChatMessage(x, { allowToolInvocations: canUseTools }));
    if (type === 'swipe') {
        coreChat.pop();
    }

    coreChat = await Promise.all(coreChat.map(async (/** @type {ChatMessage} */ chatItem, index) => {
        const messageId = chat.indexOf(chatItem);
        let message = chatItem.mes;
        let regexType = chatItem.is_user ? regex_placement.USER_INPUT : regex_placement.AI_OUTPUT;
        let options = { isPrompt: true, depth: (coreChat.length - index - (isContinue ? 2 : 1)) };

        let regexedMessage = getRegexedString(message, regexType, options);
        regexedMessage = await appendFileContent(chatItem, regexedMessage);

        const titles = [];
        if (chatItem?.extra?.append_title && chatItem?.extra?.title) {
            titles.push(chatItem.extra.title);
        }
        if (Array.isArray(chatItem?.extra?.media)) {
            for (const mediaItem of chatItem.extra.media) {
                if (mediaItem?.title && mediaItem?.append_title) {
                    titles.push(mediaItem.title);
                }
            }
        }
        if (titles.length > 0) {
            regexedMessage = `${regexedMessage}\n\n${titles.join('\n\n')}`;
        }

        return {
            ...chatItem,
            mes: regexedMessage,
            index,
            messageId: messageId >= 0 ? messageId : index,
        };
    }));

    const promptReasoning = new PromptReasoning();
    for (let i = coreChat.length - 1; i >= 0; i--) {
        const depth = coreChat.length - i - (isContinue ? 2 : 1);
        const isPrefix = isContinue && i === coreChat.length - 1;
        coreChat[i] = {
            ...coreChat[i],
            mes: promptReasoning.addToMessage(
                coreChat[i].mes,
                getRegexedString(
                    String(coreChat[i].extra?.reasoning ?? ''),
                    regex_placement.REASONING,
                    { isPrompt: true, depth: depth },
                ),
                isPrefix,
                coreChat[i].extra?.reasoning_duration,
            ),
        };
        if (promptReasoning.isLimitReached()) {
            break;
        }
    }

    // Determine token limit
    const this_max_context = getMaxContextSize();

    if (!dryRun && !(serverPreparationSource && serverPreflightCompleted)) {
        console.debug('Running extension interceptors');
        const interceptorChat = serverPreparationSource ? [chat.at(-1)].filter(Boolean) : coreChat;
        const aborted = await runGenerationInterceptors(interceptorChat, this_max_context, type, {
            preflightOnly: Boolean(serverPreparationSource),
        });

        if (aborted) {
            console.debug('Generation aborted by extension interceptors');
            unblockGeneration(type);
            return Promise.resolve();
        }
    } else if (dryRun) {
        console.debug('Skipping extension interceptors for dry run');
    }

    console.log(`Core/all messages: ${coreChat.length}/${chat.length}`);

    if (skipWIAN === true) {
        console.warn('[Generate] skipWIAN is deprecated and ignored. World Info is assembled server-side.');
    }

    let mesExamplesArray = serverPreparationSource ? [] : parseMesExamples(mesExamples);

    // Set non-WI AN
    setFloatingPrompt();

    const chatForWI = coreChat.map(x => world_info_include_names ? `${x.name}: ${x.mes}` : x.mes).reverse();
    const preliminaryOaiMessages = !serverPreparationSource ? setOpenAIMessages(coreChat) : [];
    /** @type {import('./scripts/world-info.js').WIGlobalScanData} */
    const globalScanData = {
        personaDescription: persona,
        characterDescription: description,
        characterPersonality: personality,
        characterDepthPrompt: charDepthPrompt,
        scenario: scenario,
        creatorNotes: creatorNotes,
        trigger: GENERATION_TYPE_TRIGGERS.includes(type) ? type : 'normal',
    };
    addPersonaDescriptionExtensionPrompt();
    setExtensionPrompt(inject_ids.STORY_STRING, '', extension_prompt_types.IN_CHAT, 0);
    if (power_user.strip_examples) {
        mesExamplesArray = [];
    }
    const oaiMessages = preliminaryOaiMessages;
    const oaiMessageExamples = setOpenAIMessageExamples(mesExamplesArray);

    // Server-prepared continuations use their captured base; other calls use the
    // last processed message, including attachments and reasoning formatting.
    let continue_mag = serverPreparedContinueBase;
    let cyclePrompt = serverPreparedContinueBase;
    if (isContinue) {
        if (coreChat.length) {
            cyclePrompt = coreChat.at(-1)?.mes ?? '';
            continue_mag = cyclePrompt;
        }
        if (!cyclePrompt.endsWith(' ')) {
            cyclePrompt += oai_settings.continue_postfix;
            continue_mag += oai_settings.continue_postfix;
        }
    }
    const originalType = type;
    if (!dryRun) {
        is_send_press = true;
    }

    const tagKey = getTagKeyForEntity(this_chid);
    const activeCharacter = globalThis.promptManager?.activeCharacter ?? characters[this_chid];
    const promptSnapshotTarget = getPromptSnapshotTarget(type, swipeTarget);
    const promptContext = await buildServerAssemblyPayload({
        model: serverPreparationSource ? preparedOpenAIRequest?.generateData?.model : undefined,
        serverHistory: Boolean(serverPreparationSource),
        coreChat: getCoreChatPayloadForAssembly(coreChat, serverPreparationSource),
        name2: name2,
        charDescription: description,
        charPersonality: personality,
        persona: persona,
        scenario: scenario,
        mesExamples: mesExamples,
        charDepthPrompt: charDepthPrompt,
        creatorNotes: creatorNotes,
        bias: promptBias,
        type: type,
        quietPrompt: quiet_prompt,
        quietImage: quietImage,
        cyclePrompt: cyclePrompt,
        systemPromptOverride: system,
        jailbreakPromptOverride: jailbreak,
        messages: oaiMessages,
        messageExamples: oaiMessageExamples,
        toolBudgetData: serverPreparationSource && preparedOpenAIRequest
            ? (Array.isArray(preparedOpenAIRequest.generateData?.tools)
                ? {
                    tools: structuredClone(preparedOpenAIRequest.generateData.tools),
                    tool_choice: structuredClone(preparedOpenAIRequest.generateData?.tool_choice),
                }
                : null)
            : undefined,
        worldInfoRequest: {
            chat: serverPreparationSource ? [] : chatForWI,
            includeNames: world_info_include_names,
            maxContext: this_max_context,
            isDryRun: dryRun,
            globalScanData,
            regexScripts: getWorldInfoRegexScripts(),
            selectedWorldInfo: selected_world_info,
            chatWorld: chat_metadata[METADATA_KEY] || '',
            personaWorld: power_user.persona_description_lorebook || '',
            characterWorld: characters[this_chid]?.data?.extensions?.world || '',
            characterExtraBooks: getCharacterExtraBooks(getCharaFilename(this_chid)),
            selectedGroup: Boolean(selected_group),
            activeSpeaker: {
                name: activeCharacter?.name || name2 || '',
                avatar: activeCharacter?.avatar || characters[this_chid]?.avatar || '',
                filename: String(activeCharacter?.avatar || characters[this_chid]?.avatar || '').replace(/\.[^/.]+$/, '') || getCharaFilename(),
            },
            currentCharacterFilename: getCharaFilename(),
            currentCharacterTags: Array.isArray(tag_map?.[tagKey]) ? tag_map[tagKey] : [],
            forcedActivations: getForcedActivationEntriesSnapshot().map(entry => ({
                world: entry?.world,
                uid: entry?.uid,
            })),
            timedWorldInfo: structuredClone(chat_metadata.timedWorldInfo || {}),
            settings: {
                world_info_depth,
                world_info_min_activations,
                world_info_min_activations_depth_max,
                world_info_budget,
                world_info_recursive,
                world_info_case_sensitive,
                world_info_match_whole_words,
                world_info_budget_cap,
                world_info_use_group_scoring,
                world_info_max_recursion_steps,
            },
            worldInfoPosition: world_info_position,
            wiAnchorPosition: wi_anchor_position,
            tokenizerModel: getTokenizerModel(),
        },
    });
    if (serverPreparationSource) {
        promptContext.generationSource = serverPreparationSource;
        promptContext.promptRegexScripts = structuredClone(getRegexScripts({ allowedOnly: true }));
    }
    if (!['quiet', 'impersonate'].includes(type)) {
        promptContext.promptInspection = {
            chatScope: getPromptSnapshotChatScope(),
            mesId: promptSnapshotTarget.mesId,
            swipeId: promptSnapshotTarget.swipeId,
        };
    }
    const generate_data = { promptContext };

    await eventSource.emit(event_types.GENERATE_AFTER_DATA, generate_data, dryRun);

    if (dryRun) {
        return Promise.resolve();
    }

    const generationRecoveryContext = type === 'quiet'
        ? null
        : generationRecovery || createGenerationRecoveryContext(type, swipeTarget);
    const onForegroundGenerationReady = generationId => {
        foregroundGenerationId = generationId;
        foregroundGenerationReadiness.notify();
        scheduleWorkspaceGenerationRefresh({ immediate: true });
    };

    /**
     * Saves itemized prompt bits and calls streaming or non-streaming generation API.
     * @returns {Promise<void|*|Awaited<*>|String|{fromStream}|string|undefined|Object>}
     * @throws {Error|object} Error with message text, or Error with response JSON (OAI/Horde), or the actual response JSON
     */
    async function finishGenerating() {
        signal?.throwIfAborted();
        console.debug('rungenerate calling API');

        showStopButton();

        //set array object for prompt token itemization of this message
        const isServerAssembledOpenAI = !generate_data.prompt && !generate_data.input;
        const canPersistPromptInspectorContent = isAdmin() && !serverPreparationSource;
        const canPersistPromptInspectorText = canPersistPromptInspectorContent || !isServerAssembledOpenAI;
        const promptSnapshotTarget = getPromptSnapshotTarget(type, swipeTarget);
        let additionalPromptStuff = {
            rawPrompt: canPersistPromptInspectorText ? (generate_data.prompt || generate_data.input) : '',
            mesId: getNextMessageId(type),
            swipeId: promptSnapshotTarget.swipeId,
            promptSnapshotKey: null,
            allAnchors: canPersistPromptInspectorContent ? await getAllExtensionPrompts() : '',
            chatInjects: '',
            chatSystemInjects: '',
            summarizeString: canPersistPromptInspectorContent ? (extension_prompts['1_memory']?.value || '') : '',
            authorsNoteString: canPersistPromptInspectorContent ? (extension_prompts['2_floating_prompt']?.value || '') : '',
            smartContextString: canPersistPromptInspectorContent ? (extension_prompts['chromadb']?.value || '') : '',
            chatVectorsString: canPersistPromptInspectorContent ? (extension_prompts['3_vectors']?.value || '') : '',
            dataBankVectorsString: canPersistPromptInspectorContent ? (extension_prompts['4_vectors_data_bank']?.value || '') : '',
            worldInfoString: '',
            storyString: '',
            beforeScenarioAnchor: '',
            afterScenarioAnchor: '',
            examplesString: '',
            mesSendString: '',
            generatedPromptCache: '',
            promptBias: canPersistPromptInspectorContent ? promptBias : '',
            finalPrompt: '',
            charDescription: canPersistPromptInspectorContent ? description : '',
            charPersonality: canPersistPromptInspectorContent ? personality : '',
            scenarioText: canPersistPromptInspectorContent ? scenario : '',
            this_max_context: this_max_context,
            padding: power_user.token_padding,
            main_api: main_api,
            serverPromptAssembly: isServerAssembledOpenAI,
            instruction: '',
            userPersona: canPersistPromptInspectorContent && power_user.persona_description_position == persona_description_positions.IN_PROMPT ? (persona || '') : '',
            tokenizer: getFriendlyTokenizerName(main_api).tokenizerName || '',
            presetName: getPresetManager()?.getSelectedPresetName() || '',
            messagesCount: null,
            examplesCount: null,
        };

        stagePromptInspectorRecord(additionalPromptStuff);
        console.debug('Staged latest prompt inspector record.');

        const preparedStream = serverPreparationSource ? preparedOpenAIRequest?.generateData?.stream : undefined;
        if ((generationRecovery?.stream ?? preparedStream ?? isStreamingEnabled()) && type !== 'quiet') {
            continue_mag = promptReasoning.removePrefix(continue_mag);
            streamingProcessor = new StreamingProcessor(type, generation_started, continue_mag, promptReasoning, swipeTarget);
            streamingProcessor.temporaryGenerationAttempt = temporaryGenerationAttempt;
            if (isContinue) {
                // Save reply does add cycle text to the prompt, so it's not needed here
                streamingProcessor.firstMessageText = '';
            }

            streamingProcessor.generator = await sendStreamingRequest(type, generate_data, {
                signal,
                generationRecovery: generationRecoveryContext,
                preparedRequest: serverPreparationSource ? preparedOpenAIRequest : null,
                onGenerationReady: onForegroundGenerationReady,
            });
            foregroundGenerationReadiness.notify();

            hideSwipeButtons();
            let getMessage = await streamingProcessor.generate();
            if (streamingProcessor.stopReason === 'refusal' && !String(getMessage || '').trim() && !ToolManager.hasToolCalls(streamingProcessor.toolCalls)) {
                getMessage = t`Claude refused this request.`;
                streamingProcessor.result = getMessage;
            }
            if (streamingProcessor?.detachedRecoveryCancelled) {
                streamingProcessor = null;
                return;
            }
            if (streamingProcessor?.detachedRecoveryPending) {
                deferTemporaryGenerationAttempt(temporaryGenerationAttempt, streamingProcessor.generator?.generationId);
                const parkedDetachedGeneration = streamingProcessor.detachedRecoveryParked;
                streamingProcessor = null;
                if (!parkedDetachedGeneration) {
                    setTimeout(() => { void resumePendingGenerationForCurrentChat(); }, 0);
                }
                return parkedDetachedGeneration ? { generationParked: true } : undefined;
            }
            let messageChunk = cleanUpMessage({
                getMessage: getMessage,
                isImpersonate: isImpersonate,
                isContinue: isContinue,
                displayIncompleteSentences: false,
            });

            if (isContinue) {
                getMessage = continue_mag + getMessage;
            }

            const isStreamFinished = streamingProcessor && !streamingProcessor.isStopped && streamingProcessor.isFinished;
            const isStreamWithToolCalls = streamingProcessor && Array.isArray(streamingProcessor.toolCalls) && streamingProcessor.toolCalls.length;
            if (canPerformToolCalls && isStreamFinished && !streamingProcessor.interrupted && isStreamWithToolCalls) {
                const lastMessage = chat[chat.length - 1];
                const hasToolCalls = ToolManager.hasToolCalls(streamingProcessor.toolCalls);
                const shouldDeleteMessage = type !== 'swipe' && ['', '...'].includes(lastMessage?.mes) && !lastMessage?.extra?.reasoning && ['', '...'].includes(streamingProcessor?.result);
                hasToolCalls && shouldDeleteMessage && await deleteLastMessage();
                if (hasToolCalls) {
                    await streamingProcessor.resolveGenerationRecovery();
                }
                const invocationResult = await ToolManager.invokeFunctionTools(streamingProcessor.toolCalls);
                const claudeToolTurnBlocks = streamingProcessor.claudeToolTurnBlocks;
                const shouldStopGeneration = (!invocationResult.invocations.length && shouldDeleteMessage) || invocationResult.stealthCalls.length;
                if (hasToolCalls) {
                    if (shouldStopGeneration) {
                        if (Array.isArray(invocationResult.errors) && invocationResult.errors.length) {
                            ToolManager.showToolCallError(invocationResult.errors);
                        }
                        unblockGeneration(type);
                        streamingProcessor = null;
                        return;
                    }

                    streamingProcessor = null;
                    depth = depth + 1;
                    await ToolManager.saveFunctionToolInvocations(invocationResult.invocations, { claudeToolTurnBlocks });
                    return Generate('normal', { automatic_trigger, quiet_prompt, quietToLoud, skipWIAN, force_chid, signal, quietImage, quietName, depth }, dryRun);
                }
            }

            if (isStreamFinished) {
                const finishedStreamingProcessor = streamingProcessor;
                const finishResult = await finishedStreamingProcessor.onFinishStreaming(finishedStreamingProcessor.messageId, getMessage);
                if (finishResult === false) {
                    if (streamingProcessor === finishedStreamingProcessor) {
                        streamingProcessor = null;
                    }
                    return;
                }
                if (finishResult !== 'auto-swipe') {
                    if (streamingProcessor === finishedStreamingProcessor) {
                        streamingProcessor = null;
                    }
                    if (finishedStreamingProcessor.interrupted || !transferGenerationToAutoContinue(messageChunk, isImpersonate)) {
                        unblockGeneration(type);
                    }
                }
                return Object.defineProperties(new String(getMessage), {
                    'messageChunk': { value: messageChunk },
                    'fromStream': { value: true },
                });
            }
        } else {
            const delivery = abortController;
            const result = await sendGenerationRequest(type, generate_data, {
                signal,
                jsonSchema,
                generationRecovery: generationRecoveryContext,
                preparedRequest: serverPreparationSource ? preparedOpenAIRequest : null,
                onGenerationReady: onForegroundGenerationReady,
            });
            if (type !== 'quiet' && !signal?.aborted && delivery === abortController) finalizingGenerationController = delivery;
            return result;
        }
    }

    return finishGenerating().then(onSuccess, onError);

    /**
     * Handles the successful response from the generation API.
     * @param data
     * @returns {Promise<String|{fromStream}|*|string|string|void|Awaited<*>|undefined>}
     * @throws {Error} Throws an error if the response data contains an error message
     */
    async function onSuccess(data) {
        const openAIRequestId = data?.openAIRequestId ?? streamingProcessor?.generator?.openAIRequestId ?? null;
        const generationId = data?.generationId ?? streamingProcessor?.generator?.generationId ?? null;

        if (!data) {
            consumeOpenAIResponseData(openAIRequestId);
            return;
        }

        if (data?.generationParked === true) {
            consumeOpenAIResponseData(openAIRequestId);
            return data;
        }

        if (data?.fromStream) {
            return data;
        }

        let messageChunk = '';

        // sendOpenAIRequest only returns a provider error when it verified a usable partial reply.
        const interrupted = Boolean(generationId && data.error && data.x_sillytavern?.googleStatus === 'failed');
        if (data.error && !interrupted) {
            unblockGeneration(type);
            consumeOpenAIResponseData(openAIRequestId);

            if (data?.response) {
                toastr.error(data.response, t`API Error`, { preventDuplicates: true });
            }
            throw new Error(data?.response);
        }

        if (jsonSchema) {
            unblockGeneration(type);
            consumeOpenAIResponseData(openAIRequestId);
            return extractJsonFromData(data);
        }

        let getMessage = extractMessageFromData(data);
        if (interrupted) getMessage = interruptedReplyText(getMessage, isContinue && promptReasoning.prefixIncomplete);
        let title = extractTitleFromData(data);
        const responseOptions = { chatCompletionSource: data?.chatCompletionSource };
        let reasoning = extractReasoningFromData(data, responseOptions);
        if (data?.stop_reason === 'refusal' && !String(getMessage || '').trim() && !ToolManager.hasToolCalls(data)) {
            getMessage = t`Claude refused this request.`;
        }
        const reasoningSignature = extractReasoningSignatureFromData(data, responseOptions);
        let imageUrls = extractImagesFromData(data, responseOptions);

        const swipes = extractMultiSwipes(data, type);
        const swipeReasoning = extractMultiSwipeReasoning(data, type, responseOptions);
        let replyResult = null;

        /** Leave the job unresolved if decoding or cleanup removes the entire reply. */
        async function rejectUnreadableReply() {
            consumeOpenAIResponseData(openAIRequestId);
            pauseGenerationRecovery(generationId, { unreadable: true });
            await reloadCurrentChat({ flushPendingSave: false });
            throw Object.assign(new Error('Generation response could not be decoded.'), {
                generationRecoveryAvailable: true, generationId, generationResponseUnreadable: true,
            });
        }
        if (generationId && !String(getMessage || '').trim() && !reasoning
            && !reasoningSignature && !hasReasoningFromData(data, responseOptions)
            && !imageUrls.length && !swipes.some(text => text?.trim()) && !ToolManager.hasToolCalls(data)) {
            return rejectUnreadableReply();
        }

        messageChunk = cleanUpMessage({
            getMessage: getMessage,
            isImpersonate: isImpersonate,
            isContinue: isContinue,
            displayIncompleteSentences: interrupted,
        });


        reasoning = getRegexedString(reasoning, regex_placement.REASONING);

        if (power_user.trim_spaces) {
            reasoning = reasoning.trim();
        }

        if (isContinue) {
            continue_mag = promptReasoning.removePrefix(continue_mag);
            getMessage = continue_mag + getMessage;
        }

        //Formating
        const displayIncomplete = interrupted || (type === 'quiet' && !quietToLoud);
        getMessage = cleanUpMessage({
            getMessage: getMessage,
            isImpersonate: isImpersonate,
            isContinue: isContinue,
            displayIncompleteSentences: displayIncomplete,
        });
        if (interrupted && !getMessage.trim()) return rejectUnreadableReply();

        if (isImpersonate) {
            const textarea = document.getElementById('send_textarea');
            if (textarea instanceof HTMLTextAreaElement) {
                textarea.value = mergeRejectedSendDraft(getMessage, textarea.value);
                textarea.dispatchEvent(new Event('input', { bubbles: true }));
            }
            await eventSource.emit(event_types.IMPERSONATE_READY, getMessage);
            consumeOpenAIResponseData(openAIRequestId);
        }
        else if (type == 'quiet') {
            unblockGeneration(type);
            consumeOpenAIResponseData(openAIRequestId);
            return getMessage;
        }
        else {
            // Without streaming we'll be having a full message on continuation. Treat it as a last chunk.
            replyResult = originalType !== 'continue'
                ? await saveReply({ type, getMessage, title, swipes, swipeReasoning, reasoning, reasoningSignature, imageUrls, openAIRequestId, swipeTarget, messageUuid: generationRecoveryContext?.outputMessageUuid, replyOrigin: data.replyOrigin })
                : await saveReply({ type: 'appendFinal', getMessage, title, swipes, swipeReasoning, reasoning, reasoningSignature, imageUrls, openAIRequestId, replyOrigin: data.replyOrigin });
            ({ type, getMessage } = replyResult);
            if (originalType === 'continue' && isValidAikobotsUuid(generationId)) {
                const targetMessage = chat[replyResult.messageId];
                targetMessage.extra = targetMessage.extra || {};
                targetMessage.extra[GENERATION_RECOVERY_MARKER_KEY] = generationId;
            }
            if (temporaryGenerationAttempt && (String(getMessage || '').trim() || reasoning || imageUrls.length > 0)) {
                temporaryGenerationAttempt.producedContent = true;
            }

        }

        if (canPerformToolCalls && !interrupted) {
            const hasToolCalls = ToolManager.hasToolCalls(data);
            const shouldDeleteMessage = type !== 'swipe' && ['', '...'].includes(getMessage) && !reasoning;
            hasToolCalls && shouldDeleteMessage && await deleteLastMessage();
            const invocationResult = await ToolManager.invokeFunctionTools(data);
            const shouldStopGeneration = (!invocationResult.invocations.length && shouldDeleteMessage) || invocationResult.stealthCalls.length;
            if (hasToolCalls) {
                if (shouldStopGeneration) {
                    if (Array.isArray(invocationResult.errors) && invocationResult.errors.length) {
                        ToolManager.showToolCallError(invocationResult.errors);
                    }
                    unblockGeneration(type);
                    return;
                }

                depth = depth + 1;
                await ToolManager.saveFunctionToolInvocations(invocationResult.invocations, { claudeToolTurnBlocks: extractClaudeToolTurnBlocks(data?.content) });
                return Generate('normal', { automatic_trigger, quiet_prompt, quietToLoud, skipWIAN, force_chid, signal, quietImage, quietName, depth }, dryRun);
            }
        }

        if (type !== 'quiet') {
            playMessageSound();
        }

        if (replyResult) {
            await eventSource.emit(event_types.MESSAGE_BEFORE_PERSIST, replyResult.messageId, replyResult.type);
            const persistedChatIdentity = getActiveChatIdentity();
            const replySaveResult = await saveSqliteReplyMutation(replyResult);
            if (!isChatSynchronized()) {
                pauseGenerationRecovery(generationId);
                unblockGeneration(type);
                streamingProcessor = null;
                return;
            }
            if (replySaveResult !== CHAT_SAVE_RESULT.SAVED) {
                pauseGenerationRecovery(generationId);
                await reloadCurrentChat({ flushPendingSave: false });
                unblockGeneration(type);
                streamingProcessor = null;
                return Promise.resolve();
            }
            if (generationId) {
                await acknowledgeGenerationRecovery(generationId, { supersedeFailures: true });
            }
            await eventSource.emit(event_types.MESSAGE_PERSISTED, replyResult.messageId, replyResult.type, persistedChatIdentity);
        }

        const isAborted = abortController && abortController.signal.aborted;
        if (!interrupted && !isAborted && power_user.auto_swipe && generatedTextFiltered(getMessage)) {
            is_send_press = false;
            try {
                return await swipe(null, SWIPE_DIRECTION.RIGHT, {
                    source: SWIPE_SOURCE.AUTO_SWIPE,
                    repeated: true,
                    forceMesId: chat.length - 1,
                });
            } finally {
                if (!is_send_press) {
                    unblockGeneration(type);
                }
            }
        }

        streamingProcessor = null;

        if (interrupted || type === 'quiet' || !transferGenerationToAutoContinue(messageChunk, isImpersonate)) {
            unblockGeneration(type);
        }

        // Don't break the API chain that expects a single string in return
        return Object.defineProperty(new String(getMessage), 'messageChunk', { value: messageChunk });
    }

    /**
     * Exception handler for finishGenerating
     * @param {Error|object} exception Error or response JSON
     * @throws {Error|object} Re-throws the exception
     */
    async function onError(exception) {
        // If the response JSON was thrown, show the error message.
        if (typeof exception?.error?.message === 'string') {
            toastr.error(exception.error.message, t`Text generation error`, { timeOut: 10000, extendedTimeOut: 20000 });
        }

        if (streamingProcessor?.generator?.generationId) {
            await streamingProcessor.onErrorStreaming(exception);
        } else if (exception?.google503 && exception.generationId) {
            pauseGenerationRecovery(exception.generationId, { emptyGoogle503: true });
        }
        consumeOpenAIResponseData(streamingProcessor?.generator?.openAIRequestId ?? null);
        unblockGeneration(type);
        console.log(exception);
        streamingProcessor = null;
        throw exception;
    }
}

/** Returns the stable chat scope used to match a pending generation after reload. */
function getGenerationRecoveryChatIdentity() {
    const identity = getActiveChatIdentity();
    if (identity.groupId) {
        identity.characterId = '';
        identity.characterAvatar = '';
    } else {
        identity.characterAvatar = String(characters[this_chid]?.avatar || '');
    }
    return identity;
}

/** Captures content-free routing data before a detached streaming job is created. */
function createGenerationRecoveryContext(type, swipeTarget = null) {
    const anchorMessageUuid = chat.at(-1)?.[AIKOBOTS_MESSAGE_UUID_KEY];
    const chatIdentity = getGenerationRecoveryChatIdentity();
    // Group character indices can change between sessions.
    if (selected_group) chatIdentity.characterAvatar = characters[this_chid]?.avatar || '';
    if (type === 'impersonate'
        || !isValidAikobotsUuid(anchorMessageUuid)
        || !chatIdentity.chatId
        || (!chatIdentity.groupId && !chatIdentity.characterAvatar)) {
        return null;
    }

    return {
        type: type || 'normal',
        chatIdentity,
        anchorMessageUuid,
        outputMessageUuid: ['continue', 'swipe'].includes(type) ? '' : uuidv4(),
        createdAt: Date.now(),
        startedAt: generation_started instanceof Date ? generation_started.getTime() : Date.now(),
        forceChid: selected_group && Number.isInteger(Number(this_chid)) ? Number(this_chid) : null,
        swipeTarget: swipeTarget ? {
            messageId: Number(swipeTarget.messageId),
            swipeId: Number(swipeTarget.swipeId),
            swipeUuid: swipeTarget.swipeUuid,
            previousSwipeId: Number(swipeTarget.previousSwipeId),
        } : null,
    };
}

/** Marks a durable generation handled only after its chat mutation is authoritative. */
async function acknowledgeGenerationRecovery(generationId, { supersedeFailures = false, emptyFailureOnly = false } = {}) {
    if (!isValidAikobotsUuid(generationId)) {
        return false;
    }

    const recoveries = [...latestGenerationRecoveries, ...listPendingGenerations()];
    const current = recoveries.find(recovery => recovery.generationId === generationId);
    if (emptyFailureOnly && (current?.state !== 'failed'
        || recoveries.some(job => job.generationId === generationId && job.hasPartialReply === true))) {
        return false;
    }
    // Closing a failed tab can also clear earlier confirmed empty errors. Other failures may contain partial output.
    const supersededIds = [...new Set(getSupersededFailedGenerationIds(current, recoveries))]
        .filter(id => supersedeFailures || (current.state === 'failed' && pausedGenerationRecoveries.get(id) === false));
    const resolveRecovery = async id => {
        try {
            const response = await fetchGenerationResponse(`/api/backends/chat-completions/generations/${id}/resolve`, {
                method: 'POST',
                headers: getRequestHeaders(),
            });
            if (response.ok || response.status === 404) {
                clearPendingGeneration(id);
                return true;
            }
        } catch {
            // The persisted chat marker makes a later discovery safe to acknowledge.
        }
        return false;
    };

    if (!await resolveRecovery(generationId)) {
        return false;
    }

    const supersededResults = await Promise.all(supersededIds.map(resolveRecovery));
    const resolvedIds = new Set([generationId]);
    supersededIds.forEach((id, index) => supersededResults[index] && resolvedIds.add(id));
    latestGenerationRecoveries = latestGenerationRecoveries.filter(recovery => !resolvedIds.has(recovery.generationId));
    for (const id of resolvedIds) clearPausedGenerationRecovery(id);
    renderChatWorkspaceTabs();
    return true;
}

/** Reads the authenticated user's content-free unresolved generation index. */
async function getServerGenerationRecoveries() {
    if (isActiveSessionLocked) return null;
    const cancelling = new Set(listPendingGenerationCancellations());
    for (const id of cancelling) void cancelGenerationWithConfirmation(id, { getHeaders: getRequestHeaders });
    try {
        const response = await fetchGenerationResponse('/api/backends/chat-completions/generations/recoverable', {
            headers: getRequestHeaders(),
            cache: 'no-cache',
        });
        if (!response.ok) return null;
        const payload = await response.json();
        return Array.isArray(payload?.jobs)
            ? payload.jobs.map(job => normalizePendingGeneration({
                ...job?.recovery,
                generationId: job?.generation_id,
                serverRequestId: job?.request_id || '',
                state: job?.state || '',
            }, Date.now(), { fromServer: true })).filter(record => record && !cancelling.has(record.generationId)
                && !listPendingGenerationCancellations().includes(record.generationId))
            : null;
    } catch {
        return null;
    }
}

/** Detects a chat mutation already committed before its recovery acknowledgement arrived. */
function isGenerationRecoveryApplied(record) {
    if (record.outputMessageUuid
        && chat.some(message => message?.[AIKOBOTS_MESSAGE_UUID_KEY] === record.outputMessageUuid)) {
        return true;
    }
    if (chat.some(message => message?.extra?.[GENERATION_RECOVERY_MARKER_KEY] === record.generationId)) {
        return true;
    }
    if (record.swipeTarget) {
        const targetMessage = chat.find(message => message?.[AIKOBOTS_MESSAGE_UUID_KEY] === record.anchorMessageUuid);
        return targetMessage?.swipe_info?.some(info => info?.[AIKOBOTS_SWIPE_UUID_KEY] === record.swipeTarget.swipeUuid) === true;
    }
    return false;
}

/** Verify omitted jobs individually. Discovery is capped and can race admission. */
async function findGenerationRecoveryForCurrentChat(generationId = null) {
    const currentIdentity = getGenerationRecoveryChatIdentity();
    if (!currentIdentity.chatId) return null;
    const matches = record => isSameGenerationRecoveryChatIdentity(record.chatIdentity, currentIdentity);
    const recoveries = await getServerGenerationRecoveries();
    if (!recoveries) {
        retryRecoveryDiscovery = true;
        return null;
    }
    const selected = record => (!generationId || record.generationId === generationId) && matches(record);
    const candidates = recoveries.filter(selected);
    for (const job of candidates) pendingGenerationAdmissions.delete(job.generationId);
    const cancelling = new Set(listPendingGenerationCancellations());
    const locals = listPendingGenerations().filter(selected);
    const ids = generationId ? [generationId] : locals.map(record => record.generationId);
    for (const id of ids) {
        if (cancelling.has(id) || candidates.some(job => job.generationId === id)) continue;
        const response = await fetchGenerationResponse(`/api/backends/chat-completions/generations/${encodeURIComponent(id)}`, {
            headers: getRequestHeaders(), cache: 'no-store',
        }).catch(() => null);
        if (!response?.ok) {
            // Only an in-memory admission can retry the exact original request.
            const local = locals.find(record => record.generationId === id);
            if (response?.status === 404 && local && pendingGenerationAdmissions.has(id)) candidates.push(local);
            else if (response?.status !== 404 || (local && Date.now() - local.createdAt < 30000)) retryRecoveryDiscovery = true;
            continue;
        }
        const job = await response.json().catch(() => null);
        if (job?.id !== id) {
            retryRecoveryDiscovery = true;
            continue;
        }
        if (job.resolved_at > 0 || job.recovery === null || job.state === 'cancelled') {
            clearPendingGeneration(id);
            continue;
        }
        const record = normalizePendingGeneration({
            ...job.recovery, generationId: id, state: job.state, serverRequestId: job.request_id,
        }, Date.now(), { fromServer: true });
        if (record && matches(record)) {
            pendingGenerationAdmissions.delete(id);
            candidates.push(record);
        }
    }
    // An already reported empty failure must not hide a later reply, including partial output.
    const emptyFailure = job => job.state === 'failed' && !job.hasPartialReply;
    const pending = candidates.sort((a, b) => Number(emptyFailure(a)) - Number(emptyFailure(b)) || a.createdAt - b.createdAt)
        .find(job => job.state !== 'cancelled' && pausedGenerationRecoveries.get(job.generationId) !== false
            && !listPendingGenerationCancellations().includes(job.generationId));
    return pending ? savePendingGeneration(pending) ?? pending : null;
}

/** Apply the same reasoning preferences to interrupted answers during replay and placement. */
function interruptedReplyText(text, prefixIncomplete = false) {
    const prepared = prepareInterruptedResponse(text, { prefixIncomplete });
    return !prepared.text.trim() && prepared.receivedReasoning
        ? t`Only reasoning tokens were returned. No response text was generated.` : prepared.text;
}

/** Require a placement or confirmed discard. Never interpret Escape as a decision. */
async function chooseRecoveryPlacement(preview, texts, speaker, type) {
    const content = document.createElement('div');
    const add = (tag, value) => {
        const element = document.createElement(tag);
        element.textContent = value;
        content.append(element);
    };
    const hasText = texts?.some(reply => reply?.trim());
    const canPlace = hasText && texts.every(reply => reply?.trim());
    add('h3', t`Recovered response`);
    if (canPlace) {
        add('p', t`This chat changed while a reply was being generated. Choose where to put the reply.`);
    } else if (texts && !hasText) {
        add('p', t`There is no message text to add to the chat.`);
    } else {
        add('p', t`The full response could not be recovered. Try again or discard it.`);
    }
    if (preview.anchor !== null) {
        add('h4', t`Current text of the original message`);
        add('p', preview.anchor);
    }
    if (speaker) add('h4', speaker.name);
    for (const text of texts ?? []) add('p', text);
    const actions = [];
    const offer = (action, text) => actions.push({ action, text });
    if (canPlace) {
        if (preview.can_swipe) {
            if (type === 'continue') {
                add('h4', t`Combined text for the new swipe`);
                for (const text of texts) add('p', preview.anchor + text);
            }
            offer('swipe', t`Add as a new swipe`);
        }
        if (speaker && preview.can_insert) offer('insert', t`Insert after original message`);
        if (speaker) offer('append', t`Add to end of chat`);
    } else if (!texts || hasText) {
        offer('retry', t`Retry`);
    }
    offer('discard', t`Discard response`);
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', {
        okButton: false, defaultResult: 2, wide: true, leftAlign: true, allowVerticalScrolling: true,
        customButtons: actions.map(({ text }, index) => ({ text, result: index + 2 })),
        onClosing: dialog => Boolean(actions[dialog.result - 2]) || isActiveSessionLocked,
    });
    recoveryPopup = popup;
    try {
        const result = await popup.show();
        return actions[result - 2]?.action;
    } finally {
        recoveryPopup = null;
    }
}

/** Keep conflict placement separate from live generation and the editable chat. */
async function resolveGenerationConflict(pending) {
    if (!isChatSynchronized()) return;
    const { generationId, chatIdentity, type } = pending;
    const current = () => !isActiveSessionLocked && !streamingProcessor && !is_send_press
        && isSameGenerationRecoveryChatIdentity(chatIdentity, getGenerationRecoveryChatIdentity());
    if (pending.state === 'failed' && !pending.hasPartialReply) {
        toastr.error(t`Generation failed.`);
        return;
    }
    if (pendingGenerationAdmissions.has(generationId)) {
        pauseGenerationRecovery(generationId);
        return;
    }
    if ((pending.state !== 'completed' && !pending.hasPartialReply) || hasActiveMessageEditSession()) {
        setTimeout(() => { if (current()) void resumePendingGenerationForCurrentChat({ generationId }); }, 3000);
        return;
    }
    if (await flushDebouncedChatSave() !== CHAT_SAVE_RESULT.SAVED || !current() || !isChatSynchronized()) return;
    const request = async (action, fields = {}) => {
        const response = await fetchGenerationResponse('/api/chats/generation-recovery', {
            method: 'POST', headers: getRequestHeaders(), cache: 'no-store',
            body: JSON.stringify({
                generation_id: generationId, chat_id: chatIdentity.chatId, group_id: chatIdentity.groupId,
                avatar_url: chatIdentity.characterAvatar, action, ...fields,
            }),
        });
        if (response.status === 409 && action !== 'preview') return null;
        if (!response.ok) throw new Error('Recovery unavailable');
        return await response.json();
    };
    let texts;
    while (current()) {
        if (!isChatSynchronized()) return;
        const preview = await request('preview');
        if (!isChatSynchronized()) return;
        if (preview.resolved) break;
        if (!current() || hasActiveMessageEditSession()) return;
        const speaker = chatIdentity.characterAvatar && characters.find(character => character?.avatar === chatIdentity.characterAvatar);
        if (chatIdentity.groupId && !speaker?.name) throw new Error('Recovery speaker unavailable');
        if (!texts) {
            try {
                const { data, text, swipes } = await readRecoveredGeneration(pending, AbortSignal.timeout(60000));
                if (!current()) return;
                const replies = data === undefined ? [text, ...swipes]
                    : [extractMessageFromData(data, 'openai'), ...(data?.choices?.slice(1) || [])
                        .map(choice => extractMessageFromData({ choices: [choice] }, 'openai'))];
                texts = replies.map(reply => cleanUpMessage({
                    getMessage: pending.hasPartialReply ? interruptedReplyText(reply) : reply,
                    isContinue: type === 'continue', displayIncompleteSentences: true,
                    includeUserPromptBias: false, preserveLeadingWhitespace: type === 'continue',
                    speakerName: chatIdentity.groupId ? speaker.name : name2,
                }));
            } catch {
                // Keep discard available without treating a failed read as an empty reply.
                texts = undefined;
            }
        }
        if (!current() || hasActiveMessageEditSession()) return;
        const action = await chooseRecoveryPlacement(preview, texts, speaker, type);
        if (!action || !current()) return;
        if (action === 'retry') {
            texts = undefined;
            continue;
        }
        if (action === 'discard' && !await Popup.show.confirm(t`Discard response?`,
            t`You will no longer be able to recover this reply.`)) continue;
        if (!isChatSynchronized()) return;
        const result = await queueChatRevisionOperation(() => {
            if (!isChatSynchronized() || !current() || hasActiveMessageEditSession()) return null;
            return request(action, {
                base_revision: preview.chat_revision, save_session_id: getChatSaveSessionId(),
                ...(action === 'discard' ? {} : { texts, name: speaker?.name }),
            });
        });
        if (!isChatSynchronized()) return;
        if (result?.resolved) break;
    }
    if (!current()) return;
    clearPendingGeneration(generationId);
    latestGenerationRecoveries = latestGenerationRecoveries.filter(record => record.generationId !== generationId);
    renderChatWorkspaceTabs();
    requireChatRecovery('placement');
}

let recoveryPopup = null;
let retryRecoveryDiscovery = false;
let pendingGenerationRecoveryPromise = null;
// A notice pauses replay. null means dismissed but recoverable, false means a reported failure with no output.
const pausedGenerationRecoveries = new Map();

/** Clears the pending notification once recovery can proceed or was acknowledged. */
function clearPausedGenerationRecovery(generationId) {
    const notice = pausedGenerationRecoveries.get(generationId);
    if (notice) toastr.clear(notice, { force: true });
    pausedGenerationRecoveries.delete(generationId);
}

/** Pauses automatic replay, offering recovery only when the job could have output. */
function pauseGenerationRecovery(generationId, { unreadable = false, emptyGoogle503 = false } = {}) {
    if (!generationId || pausedGenerationRecoveries.get(generationId) != null) return;
    if (emptyGoogle503) {
        // The provider toast already explained the failure. Keep the failed tab until superseded or closed.
        pausedGenerationRecoveries.set(generationId, false);
        return;
    }
    const notice = toastr.warning(unreadable ? t`The response could not be decoded. Tap to retry recovery.` : t`Connection lost. The server may still be generating. Tap to reconnect.`, '', {
        timeOut: 0,
        extendedTimeOut: 0,
        closeButton: true,
        tapToDismiss: false,
        onHidden: () => {
            // Dismiss the notice without bypassing the authoritative reload on retry.
            if (pausedGenerationRecoveries.get(generationId) === notice) {
                pausedGenerationRecoveries.set(generationId, null);
            }
        },
    });
    pausedGenerationRecoveries.set(generationId, notice);
    if (!notice) return;
    const current = () => !isActiveSessionLocked && pausedGenerationRecoveries.get(generationId) === notice;
    let deferred = false;
    let actionable = true;
    let refreshTimer;
    const retry = notice.find('.toast-message');
    retry.attr({ 'aria-live': 'polite', 'aria-atomic': 'true', tabindex: 0, role: 'button' }).on('click.generationRecovery', () => {
        if (!current() || !actionable) return;
        if (deferred) {
            void checkGenerationResponse(generationId, getRequestHeaders()).then(() => {
                return refreshStatus();
            }).catch(() => toastr.warning(t`Could not refresh generation jobs. Try Refresh again.`));
        } else void resumePendingGenerationForCurrentChat({ retry: true, generationId });
    }).on('keydown.generationRecovery', event => {
        if (actionable && event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
            event.preventDefault();
            retry.trigger('click');
        }
    });

    const chatLabel = document.createElement('strong');
    notice.prepend(chatLabel);
    const abandon = document.createElement('button');
    abandon.type = 'button';
    abandon.className = 'menu_button red_button';
    abandon.hidden = true;
    notice.append(abandon);
    let completed = false;
    abandon.addEventListener('click', async () => {
        if (!current() || abandon.disabled || isActiveSessionLocked) return;
        abandon.disabled = true;
        try {
            const confirmed = completed
                ? await Popup.show.confirm(t`Discard response?`, t`You will no longer be able to recover this reply.`)
                : await Popup.show.confirm(t`Cancel generation?`, t`Stop this generation? Unfinished output may be lost. Saved chat messages will not be deleted.`);
            if (confirmed !== POPUP_RESULT.AFFIRMATIVE || !current() || isActiveSessionLocked) return;
            if (!await cancelGenerationWithConfirmation(generationId, { getHeaders: getRequestHeaders, t, intent: completed ? 'discard' : 'user_stop' })) {
                toastr.warning(t`Cancellation could not be confirmed. Refresh before retrying.`);
                return;
            }
            clearPausedGenerationRecovery(generationId);
            latestGenerationRecoveries = latestGenerationRecoveries.filter(job => job.generationId !== generationId);
            renderChatWorkspaceTabs();
        } finally {
            abandon.disabled = false;
        }
    });

    /** Follow this paused job until it settles or its notification closes. */
    async function refreshStatus() {
        if (!current()) return;
        if (refreshTimer !== undefined) clearTimeout(refreshTimer);
        const scheduleRefresh = () => { refreshTimer = setTimeout(refreshStatus, 3000); };
        try {
            const response = await fetchGenerationResponse(`/api/backends/chat-completions/generations/${encodeURIComponent(generationId)}`, {
                headers: getRequestHeaders(),
                cache: 'no-store',
            });
            if (!response.ok) {
                if (deferred && !actionable && response.status !== 404) scheduleRefresh();
                return;
            }
            const job = await response.json();
            if (job?.id !== generationId || !current()) return;
            chatLabel.textContent = job.recovery?.chatIdentity?.chatId || '';
            if (job.resolved_at > 0 || job.state === 'cancelled') {
                clearPendingGeneration(generationId);
                clearPausedGenerationRecovery(generationId);
                return;
            }
            let message;
            deferred = job.state === 'deferred';
            switch (job.state) {
                case 'deferred':
                    message = googleRecoveryMessage(job.google, t) || t`Recovery paused. Google may still be generating and billing.`;
                    if (job.google?.canCheck) message += ' ' + t`Check for response`;
                    break;
                case 'queued':
                case 'running':
                    message = t`Connection interrupted. Your response is still pending. Tap to reconnect.`;
                    break;
                case 'completed':
                    message = unreadable ? t`The response could not be decoded. Tap to retry recovery.` : t`Your response is ready. Tap to recover it.`;
                    break;
                case 'cancel_requested':
                    message = t`Generation cancellation is pending.`;
                    break;
                case 'failed':
                    message = t`Generation failed.`;
                    if (job.recovery?.hasPartialReply) message += ' ' + t`Your response is ready. Tap to recover it.`;
                    break;
                default:
                    return;
            }
            if (job.google?.status === 'expired') message = t`Google recovery expired.`;
            if (job.google?.managed && job.state === 'cancel_requested') message = googleRecoveryMessage(job.google, t) || message;
            if (job.google?.mode === 'background') message += ' ' + t`Google: background`;
            if (job.google?.mode === 'foreground') message += ' ' + t`Google: foreground`;
            if (retry.text() !== message) retry.text(message);
            completed = ['completed', 'failed'].includes(job.state);
            abandon.textContent = completed ? t`Discard response` : t`Cancel`;
            abandon.hidden = job.state === 'cancel_requested' || job.google?.status === 'submission_unconfirmed'
                || (Boolean(job.google?.releaseAt) && !job.google.canRetryCancellation);
            actionable = job.state !== 'cancel_requested' && (!deferred || job.google?.canCheck)
                && (job.state !== 'failed' || job.recovery?.hasPartialReply);
            if (actionable) retry.attr({ tabindex: 0, role: 'button' });
            else retry.removeAttr('tabindex').attr('role', 'status');
            const checking = deferred && job.google?.managed && !job.google.canCheck && job.google.status !== 'submission_unconfirmed';
            if (!completed && (!deferred || checking)) scheduleRefresh();
        } catch {
            // Delivery failure cannot establish whether the provider job stopped.
            if (current() && deferred && !actionable) scheduleRefresh();
        }
    }
    void refreshStatus();
}

/** Reattaches this tab's pending generation after its authoritative chat has loaded. */
async function resumePendingGenerationForCurrentChat({ retry = false, refreshed = false, generationId = null, showPaused = false } = {}) {
    if (!isChatSynchronized() || pendingGenerationRecoveryPromise || streamingProcessor || is_send_press || isActiveSessionLocked) {
        return;
    }

    const recoveryTask = (async () => {
        const pending = await findGenerationRecoveryForCurrentChat(generationId);
        if (generationId && pending?.generationId !== generationId) {
            if (pausedGenerationRecoveries.get(generationId)) toastr.warning(t`Could not refresh generation jobs. Try Refresh again.`);
            return;
        }
        if (!isChatSynchronized() || !pending || streamingProcessor || is_send_press || isActiveSessionLocked
            || !isSameGenerationRecoveryChatIdentity(pending.chatIdentity, getGenerationRecoveryChatIdentity())) {
            return;
        }
        // Parking can leave an uncommitted UUID visible until navigation clears the source.
        if (chatLoadState.parkedStreamKey) {
            recoverParkedStream();
            return;
        }
        if (pausedGenerationRecoveries.has(pending.generationId)) {
            if (!retry) {
                if (showPaused && !pausedGenerationRecoveries.get(pending.generationId)) pauseGenerationRecovery(pending.generationId);
                return;
            }
            // Local UUIDs may belong to an uncommitted partial response. Only a
            // successful authoritative reload can prove an uncertain save committed.
            if ((!refreshed && await reloadCurrentChat({ flushPendingSave: false }) !== true)
                || streamingProcessor || is_send_press || isActiveSessionLocked
                || !isSameGenerationRecoveryChatIdentity(pending.chatIdentity, getGenerationRecoveryChatIdentity())) return;
            clearPausedGenerationRecovery(pending.generationId);
        }
        if (isGenerationRecoveryApplied(pending)) {
            await acknowledgeGenerationRecovery(pending.generationId, { supersedeFailures: true });
            return;
        }
        if (pending.state === 'cancelled') return;
        if (pending.state === 'deferred') {
            pauseGenerationRecovery(pending.generationId);
            return;
        }

        const anchorMessage = chat.at(-1);
        const targetMessage = pending.swipeTarget && chat[pending.swipeTarget.messageId];
        if (anchorMessage?.[AIKOBOTS_MESSAGE_UUID_KEY] !== pending.anchorMessageUuid
            || (pending.swipeTarget && (targetMessage !== anchorMessage || !validateSwipeGenerationTarget(targetMessage, pending.swipeTarget).ok))) {
            await resolveGenerationConflict(pending).catch(() => pauseGenerationRecovery(pending.generationId));
            return;
        }

        let swipeTarget = null;
        if (pending.swipeTarget) {
            swipeTarget = { ...pending.swipeTarget, messageRef: targetMessage };
            clearSwipeGenerationTargetData(targetMessage);
        }

        await Generate(pending.type, {
            force_chid: pending.forceChid,
            generationRecovery: pending,
            swipeTarget,
        }).catch(() => { pauseGenerationRecovery(pending.generationId); });
    })();
    pendingGenerationRecoveryPromise = recoveryTask;
    try {
        await recoveryTask;
    } catch {
        // Failed reads must not resolve recovery or cancel an unknown server job.
        console.warn('Generation recovery attempt failed.');
    } finally {
        if (pendingGenerationRecoveryPromise === recoveryTask) {
            pendingGenerationRecoveryPromise = null;
        }
    }
}

eventSource.on(event_types.CHAT_CHANGED, () => {
    discardSwitchedTemporaryGenerationAttempts();
    setTimeout(() => { void resumePendingGenerationForCurrentChat({ showPaused: true }); }, 0);
});
//MARK: Generate() ends

export async function Generate(type, options = {}, dryRun = false) {
    if (!isChatSynchronized()) return;
    if (dryRun) {
        return generateInternal(type, options, dryRun);
    }

    if (options?.consumeComposer === true && !options.composerSendAttempt) {
        options = { ...options, composerSendAttempt: createComposerSendAttempt() };
    }

    const temporaryGenerationAttempt = takeDeferredTemporaryGenerationAttempt(options?.generationRecovery)
        || createTemporaryGenerationAttempt(type, options, dryRun);

    const isForegroundGeneration = type !== 'quiet';
    const generationController = new AbortController();
    options = { ...options, signal: options.signal
        ? AbortSignal.any([options.signal, generationController.signal])
        : generationController.signal };
    if (isForegroundGeneration) {
        abortController = generationController;
        finalizingGenerationController = null;
        foregroundGenerationId = '';
        is_send_press = true;
        setGenerationPreflightIndicator(true);
    }

    const stopBackgroundAudio = beginMobileBackgroundAudioGeneration();
    const generationTask = generateInternal(type, options, dryRun, temporaryGenerationAttempt);
    const generationCompletion = (async () => {
        try {
            return await generationTask;
        } catch (error) {
            if (options.signal.aborted) unblockGeneration(type);
            if (error?.generationRecoveryAvailable && error?.generationId) {
                deferTemporaryGenerationAttempt(temporaryGenerationAttempt, error.generationId);
                unblockGeneration(type);
                pauseGenerationRecovery(error.generationId, { unreadable: error.generationResponseUnreadable === true });
            }
            if (options?.composerSendAttempt && !options.composerSendAttempt.committed) {
                const attempt = options.composerSendAttempt;
                restoreRejectedSendDraft(attempt.messageText, attempt.attachmentDraft, attempt.chatIdentity, attempt);
            }
            if (error?.generationParked === true || options.signal.reason?.generationParked === true) {
                deferTemporaryGenerationAttempt(temporaryGenerationAttempt, foregroundGenerationId);
                return { generationParked: true };
            }
            throw error;
        } finally {
            await finalizeTemporaryGenerationAttempt(temporaryGenerationAttempt);
            if (isForegroundGeneration) {
                setGenerationPreflightIndicator(false);
                foregroundGenerationReadiness.notify();
                if (foregroundGenerationPromise === generationCompletion) {
                    foregroundGenerationPromise = null;
                    foregroundGenerationId = '';
                }
            }
            stopBackgroundAudio();
        }
    })();
    if (isForegroundGeneration && !foregroundGenerationPromise) {
        foregroundGenerationPromise = generationCompletion;
    }
    return generationCompletion;
}

/**
 * Stops the generation and any streaming if it is currently running.
 */
export function stopGeneration(reason = 'APPLICATION_ABORT') {
    let stopped = false;
    if (streamingProcessor) {
        streamingProcessor.onStopStreaming(reason);
        stopped = true;
    }
    if (abortController) {
        abortController.abort(Object.assign(new Error('Generation stopped.'), { name: 'AbortError', generationCancellationCode: reason }));
        hideStopButton();
        stopped = true;
    }
    eventSource.emit(event_types.GENERATION_STOPPED);
    return stopped;
}

/**
 * Unblocks the UI after a generation is complete.
 * @param {string} [type] Generation type (optional)
 */
function unblockGeneration(type) {
    // Don't unblock if a parallel stream is still running
    if (type === 'quiet' && streamingProcessor && !streamingProcessor.isFinished) {
        return;
    }

    is_send_press = false;
    setTimeout(resumeChatRecovery, 0);
    activateSendButtons();
    setGenerationProgress(0);
    flushEphemeralStoppingStrings();
}

export function getNextMessageId(type) {
    return type == 'swipe' ? chat.length - 1 : chat.length;
}

/**
 * Determines if the message should be auto-continued.
 * @param {string} messageChunk Current message chunk
 * @param {boolean} isImpersonate Is the user impersonation
 * @returns {boolean} Whether the message should be auto-continued
 */
export function shouldAutoContinue(messageChunk, isImpersonate) {
    if (!power_user.auto_continue.enabled) {
        console.debug('Auto-continue is disabled by user.');
        return false;
    }

    if (typeof messageChunk !== 'string') {
        console.debug('Not triggering auto-continue because message chunk is not a string');
        return false;
    }

    if (isImpersonate) {
        console.log('Continue for impersonation is not implemented yet');
        return false;
    }

    if (is_send_press) {
        console.debug('Auto-continue is disabled because a message is currently being sent.');
        return false;
    }

    if (abortController && abortController.signal.aborted) {
        console.debug('Auto-continue is not triggered because the generation was stopped.');
        return false;
    }

    if (power_user.auto_continue.target_length <= 0) {
        console.log('Auto-continue target length is 0, not triggering auto-continue');
        return false;
    }

    if (!power_user.auto_continue.allow_chat_completions) {
        console.log('Auto-continue for OpenAI is disabled by user.');
        return false;
    }

    const textareaText = String($('#send_textarea').val());
    const USABLE_LENGTH = 5;

    if (textareaText.length > 0) {
        console.log('Not triggering auto-continue because user input is not empty');
        return false;
    }

    if (messageChunk.trim().length > USABLE_LENGTH && chat.length) {
        const lastMessage = chat[chat.length - 1];
        const messageLength = getTokenCount(lastMessage.mes);
        const shouldAutoContinue = messageLength < power_user.auto_continue.target_length;

        if (shouldAutoContinue) {
            console.log(`Triggering auto-continue. Message tokens: ${messageLength}. Target tokens: ${power_user.auto_continue.target_length}. Message chunk: ${messageChunk}`);
            return true;
        } else {
            console.log(`Not triggering auto-continue. Message tokens: ${messageLength}. Target tokens: ${power_user.auto_continue.target_length}`);
            return false;
        }
    } else {
        console.log('Last generated chunk was empty, not triggering auto-continue');
        return false;
    }
}

/**
 * Triggers auto-continue if the message meets the criteria.
 * @param {string} messageChunk Current message chunk
 * @param {boolean} isImpersonate Is the user impersonation
 */
export function triggerAutoContinue(messageChunk, isImpersonate) {
    if (selected_group) {
        console.debug('Auto-continue is disabled for group chat');
        return;
    }

    if (shouldAutoContinue(messageChunk, isImpersonate)) {
        $('#option_continue').trigger('click');
    }
}

/** Transfers the current foreground busy state directly into an accepted auto-continue. */
function transferGenerationToAutoContinue(messageChunk, isImpersonate) {
    is_send_press = false;
    if (selected_group) {
        return false;
    }
    if (!shouldAutoContinue(messageChunk, isImpersonate)) {
        return false;
    }

    $('#option_continue').trigger('click');
    return is_send_press;
}

export function getBiasStrings(textareaText, type) {
    if (type == 'impersonate' || type == 'continue') {
        return { messageBias: '', promptBias: '' };
    }

    let promptBias = '';
    let messageBias = extractMessageBias(textareaText);

    // If user input is not provided, retrieve the bias of the most recent relevant message
    if (!textareaText) {
        for (let i = chat.length - 1; i >= 0; i--) {
            const mes = chat[i];
            if (type === 'swipe' && chat.length - 1 === i) {
                continue;
            }
            if (mes && (mes.is_user || mes.is_system || mes.extra?.type === system_message_types.NARRATOR)) {
                if (mes.extra?.bias?.trim()?.length > 0) {
                    promptBias = mes.extra.bias;
                }
                break;
            }
        }
    }

    promptBias = messageBias || promptBias || power_user.user_prompt_bias || '';

    // Substitute params for everything
    messageBias = substituteParams(messageBias);
    promptBias = substituteParams(promptBias);

    return { messageBias, promptBias };
}

/**
 * Removes all {{macros}} from a string.
 * @param {string} str String to remove macros from.
 * @returns {string} String with macros removed.
 */
export function removeMacros(str) {
    return (str ?? '').replace(/\{\{[\s\S]*?\}\}/gm, '').trim();
}

/**
 * Inserts a user message into the chat history.
 * @param {string} messageText Message text.
 * @param {string} messageBias Message bias.
 * @param {number} [insertAt] Optional index to insert the message at.
 * @param {boolean} [compact] Send as a compact display message.
 * @param {string} [name] Name of the user sending the message. Defaults to name1.
 * @param {string} [avatar] Avatar of the user sending the message. Defaults to user_avatar.
 * @param {{messageUuid?: string, sendDate?: string, attachmentDraft?: object}} [sendOptions] Stable explicit-send identity and attachments.
 * @returns {Promise<any>} A promise that resolves to the message when it is inserted.
 */
export async function sendMessageAsUser(messageText, messageBias, insertAt = null, compact = false, name = name1, avatar = user_avatar, sendOptions = {}) {
    if (!isChatSynchronized()) return null;
    messageText = getRegexedString(messageText, regex_placement.USER_INPUT);
    const callerOwnsAttachmentDraft = Boolean(sendOptions?.attachmentDraft);
    const attachmentDraft = sendOptions?.attachmentDraft ?? capturePendingFileAttachmentDraft();
    const requestedMessageUuid = isValidAikobotsUuid(sendOptions?.messageUuid) ? sendOptions.messageUuid : null;
    if (requestedMessageUuid) {
        const existingMessage = chat.find(item => item?.is_user === true && item?.[AIKOBOTS_MESSAGE_UUID_KEY] === requestedMessageUuid);
        if (existingMessage) {
            return existingMessage;
        }
    }
    const message = {
        name: name,
        is_user: true,
        is_system: false,
        send_date: sendOptions?.sendDate || getMessageTimeStamp(),
        mes: substituteParams(messageText),
        extra: {
            isSmallSys: compact,
        },
    };

    if (power_user.message_token_count_enabled) {
        message.extra.token_count = await getTokenCountAsync(message.mes, 0);
    }

    // Lock user avatar to a persona.
    if (avatar in power_user.personas) {
        message.force_avatar = getThumbnailUrl('persona', avatar);
    }

    if (messageBias) {
        message.extra.bias = messageBias;
        message.mes = removeMacros(message.mes);
    }

    const attachmentsPopulated = await populateFileAttachment(message, 'file_form_input', {
        draft: attachmentDraft,
        resetInput: false,
    });
    if (!attachmentsPopulated) {
        return null;
    }
    if (requestedMessageUuid) {
        message[AIKOBOTS_MESSAGE_UUID_KEY] = requestedMessageUuid;
    }
    ensureMessageIdentity(message, { generateUuid: uuidv4 });
    statMesProcess(message, 'user', characters, this_chid, '');

    const greetingSaveResult = await persistLocalPristineGreetingIfNeeded();
    if (greetingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
        return null;
    }

    chat_metadata['tainted'] = true;

    if (typeof insertAt === 'number' && insertAt >= 0 && insertAt <= chat.length) {
        chat.splice(insertAt, 0, message);
        remapLoadedRangesAfterMessageInsertion(insertAt);
        syncPartialChatRangeStateAfterMutation();
        const rekeys = [];
        const remapTimedWorldInfoIndex = createInsertMessageIndexMapper(insertAt);
        for (let messageIndex = chat.length - 1; messageIndex > insertAt; messageIndex--) {
            rekeyMessagePromptSnapshotKeys(chat[messageIndex], messageIndex, rekeys, { remapTimedWorldInfoIndex });
        }
        await syncLatestPromptInspectorAfterMessageInsertion(insertAt);
        await maintainPromptSnapshotKeys({ rekeys });
        await recomputeTimedWorldInfo();
        const saveResult = await persistInsertedChatMessage(insertAt, message);
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            return null;
        }
        await eventSource.emit(event_types.MESSAGE_SENT, insertAt);
        try {
            await reloadCurrentChat();
        } catch (error) {
            console.error('Saved inserted user message, but failed to refresh the authoritative chat', error);
        }
        await eventSource.emit(event_types.USER_MESSAGE_RENDERED, insertAt);
    } else {
        const wasViewingLiveTail = isViewingLiveTail();
        chat.push(message);
        const chat_id = (chat.length - 1);
        markChatRangeLoaded(chat_id);
        await eventSource.emit(event_types.MESSAGE_SENT, chat_id, { pendingSave: true });
        if (wasViewingLiveTail) {
            addOneMessage(message);
        } else {
            await renderLiveTailWindowAfterSend();
        }
        await eventSource.emit(event_types.USER_MESSAGE_RENDERED, chat_id, { pendingSave: true });
        const saveResult = currentChatFileNameLooksSqlite()
            ? await saveSqliteMessageAppend(chat_id, message)
            : await saveChatConditional();
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            if (isChatSynchronized() || recovery.reason === 'rejected') await rollbackUnsavedInsertedMessage(chat_id, message);
            return null;
        }
    }

    if (!callerOwnsAttachmentDraft) {
        consumePendingFileAttachmentDraft(attachmentDraft);
    }
    return message;
}

/**
 * Gets the maximum usable context size for the current API.
 * @param {number|null} overrideResponseLength Optional override for the response length.
 * @returns {number} Maximum usable context size.
 */
export function getMaxContextSize(overrideResponseLength = null) {
    if (typeof overrideResponseLength !== 'number' || overrideResponseLength <= 0 || isNaN(overrideResponseLength)) {
        overrideResponseLength = null;
    }

    return oai_settings.openai_max_context - (overrideResponseLength || oai_settings.openai_max_tokens);
}

export async function duplicateCharacter() {
    if (this_chid === undefined || !characters[this_chid]) {
        toastr.warning(t`You must first select a character to duplicate!`);
        return '';
    }

    if (!canDuplicateCharacter(this_chid)) {
        const ownerLabel = getCharacterOwnerLabel(this_chid);
        toastr.info(t`Only ${ownerLabel} and admins can duplicate this character.`, translate('Character locked'));
        return '';
    }

    const confirmMessage = $(await renderTemplateAsync('duplicateConfirm'));
    const confirm = await callGenericPopup(confirmMessage, POPUP_TYPE.CONFIRM);

    if (!confirm) {
        console.log('User cancelled duplication');
        return '';
    }

    const body = { avatar_url: characters[this_chid].avatar };
    const response = await fetch('/api/characters/duplicate', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
    });
    if (response.ok) {
        toastr.success(t`Character Duplicated`);
        const data = await response.json();
        await eventSource.emit(event_types.CHARACTER_DUPLICATED, { oldAvatar: body.avatar_url, newAvatar: data.path });
        await getCharacters();
    }

    return '';
}

export function setInContextMessages(msgInContextCount, type) {
    chatElement.find('.mes').removeClass('lastInContext');

    if (type === 'swipe' || type === 'regenerate' || type === 'continue') {
        msgInContextCount++;
    }

    const lastMessageBlock = chatElement.find('.mes:not([is_system="true"]), .mes.toolCall').eq(-msgInContextCount);
    lastMessageBlock.addClass('lastInContext');

    if (lastMessageBlock.length === 0) {
        const firstMessageId = getFirstDisplayedMessageId();
        chatElement.find(`.mes[mesid="${firstMessageId}"]`).addClass('lastInContext');
    }

    // Update last id to chat. No metadata save on purpose, gets hopefully saved via another call
    const lastMessageId = Math.max(0, chat.length - msgInContextCount);
    chat_metadata['lastInContextMessageId'] = lastMessageId;
}

/** Marks the first rendered chat message included in the prompt by absolute message ID. */
export function setInContextMessageId(firstIncludedMessageId) {
    const normalizedMessageId = Number(firstIncludedMessageId);
    if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0) {
        return false;
    }

    chatElement.find('.mes').removeClass('lastInContext');

    const messageBlock = chatElement.find(`.mes[mesid="${normalizedMessageId}"]`);
    if (messageBlock.length > 0) {
        messageBlock.addClass('lastInContext');
    } else {
        const firstMessageId = getFirstDisplayedMessageId();
        if (Number.isInteger(firstMessageId) && firstMessageId > normalizedMessageId) {
            chatElement.find(`.mes[mesid="${firstMessageId}"]`).addClass('lastInContext');
        }
    }

    // Update last id to chat. No metadata save on purpose, gets hopefully saved via another call
    chat_metadata['lastInContextMessageId'] = normalizedMessageId;
    return true;
}

/**
 * @typedef {object} AdditionalRequestOptions
 * @property {JsonSchema} [jsonSchema]
 * @property {object?} [generationRecovery]
 * @property {object?} [preparedRequest] Provider options and tool schemas frozen before chat mutation.
 * @property {(generationId: string) => void} [onGenerationReady] Called after detached job admission is durable.
 * @property {AbortSignal} [signal] Cancellation owned by the generation that prepared this request.
 */

/**
 * Sends a non-streaming request to the API.
 * @param {string} type Generation type
 * @param {object} data Generation data
 * @param {AdditionalRequestOptions} [options] Additional options for the generation request
 * @returns {Promise<object>} Response data from the API
 * @throws {Error|object}
 */
export async function sendGenerationRequest(type, data, options = {}) {
    if (main_api !== 'openai') {
        throw new Error('Only chat-completions generation is supported.');
    }

    const openAIRequest = data?.promptContext ? { promptContext: data.promptContext } : data.prompt;
    return await sendOpenAIRequest(type, openAIRequest, options.signal || abortController.signal, options);
}

/**
 * Sends a streaming request to the API.
 * @param {string} type Generation type
 * @param {object} data Generation data
 * @param {AdditionalRequestOptions} [options] Additional options for the generation request
 * @returns {Promise<any>} Streaming generator
 */
export async function sendStreamingRequest(type, data, options = {}) {
    const signal = AbortSignal.any([
        options.signal || abortController.signal,
        streamingProcessor.abortController.signal,
    ]);
    signal.throwIfAborted();

    if (main_api !== 'openai') {
        throw new Error('Only chat-completions generation is supported.');
    }

    return await sendOpenAIRequest(type, data?.promptContext ? { promptContext: data.promptContext } : data.prompt, signal, options);
}

/**
 * Gets the generation endpoint URL for the specified API or chat-completion source.
 * @param {string} api API name or chat-completion source
 * @returns {string} Generation URL
 * @throws {Error} If the API is unknown
 */
export function getGenerateUrl(api) {
    if (Object.values(chat_completion_sources).includes(api)) {
        return '/api/backends/chat-completions/generate';
    }

    throw new Error(`Unsupported API: ${api}`);
}

function extractTitleFromData(data) {
    return undefined;
}

/**
 * Extracts the image from the response data.
 * @param {object} data Response data
 * @param {object} [options] Extraction options
 * @param {string} [options.mainApi] Main API to use
 * @param {string} [options.chatCompletionSource] Chat completion source
 * @returns {string[]} Extracted images or empty array
 */
function extractImagesFromData(data, { mainApi = null, chatCompletionSource = null } = {}) {
    switch (mainApi ?? main_api) {
        case 'openai': {
            switch (chatCompletionSource ?? oai_settings.chat_completion_source) {
                case chat_completion_sources.VERTEXAI:
                case chat_completion_sources.MAKERSUITE: {
                    const inlineData = data?.responseContent?.parts?.filter(x => x.inlineData && !x.thought)?.map(x => x.inlineData);
                    if (Array.isArray(inlineData) && inlineData.length > 0) {
                        return inlineData.map(x => `data:${x.mimeType};base64,${x.data}`).filter(isDataURL);
                    }
                } break;
                case chat_completion_sources.OPENROUTER: {
                    const imageUrl = data?.choices[0]?.message?.images
                        ?.filter(x => x.type === 'image_url')
                        ?.map(x => typeof x?.image_url?.url === 'string' ? x.image_url.url.trim() : x?.image_url?.url);
                    if (Array.isArray(imageUrl) && imageUrl.length > 0) {
                        return imageUrl.filter(url => isDataURL(url) || (/^https?:\/\//i.test(url) && isValidUrl(url)));
                    }
                }
            }
        } break;
    }

    return [];
}

/**
 * Extracts the message from the response data.
 * @param {object} data Response data
 * @param {string} activeApi If it's set, ignores active API
 * @returns {string} Extracted message
 */
export function extractMessageFromData(data, activeApi = null) {
    function getResult() {
        if (typeof data === 'string') {
            return data;
        }

        switch (activeApi ?? main_api) {
            case 'openai':
                return data?.content?.filter(p => p.type === 'text' && typeof p.text === 'string').map(p => p.text).join('') || data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || data?.text || data?.message?.content?.[0]?.text || data?.message?.tool_plan || '';
            default:
                return '';
        }
    }

    const result = getResult();
    return Array.isArray(result) ? result.map(x => x.text).filter(x => x).join('') : result;
}

/**
 * Extracts JSON from the response data.
 * @param {object} data Response data
 * @returns {string} Extracted JSON string from the response data
 */
export function extractJsonFromData(data, { mainApi = null, chatCompletionSource = null } = {}) {
    mainApi = mainApi ?? main_api;
    chatCompletionSource = chatCompletionSource ?? oai_settings.chat_completion_source;

    const tryParse = (/** @type {string} */ value) => {
        try {
            return JSON.parse(value);
        } catch (e) {
            console.debug('Failed to parse content as JSON.', e);
        }
    };

    let result = {};

    switch (mainApi) {
        case 'openai': {
            const text = extractMessageFromData(data, mainApi);
            switch (chatCompletionSource) {
                case chat_completion_sources.CLAUDE:
                    result = data?.content?.find(x => x.type === 'tool_use')?.input ?? tryParse(text);
                    break;
                case chat_completion_sources.PERPLEXITY:
                    result = tryParse(removeReasoningFromString(text));
                    break;
                case chat_completion_sources.VERTEXAI:
                case chat_completion_sources.MAKERSUITE:
                case chat_completion_sources.DEEPSEEK:
                case chat_completion_sources.AI21:
                case chat_completion_sources.GROQ:
                case chat_completion_sources.POLLINATIONS:
                case chat_completion_sources.AIMLAPI:
                case chat_completion_sources.OPENAI:
                case chat_completion_sources.OPENROUTER:
                case chat_completion_sources.MISTRALAI:
                case chat_completion_sources.CUSTOM:
                case chat_completion_sources.COHERE:
                case chat_completion_sources.XAI:
                case chat_completion_sources.ELECTRONHUB:
                case chat_completion_sources.AZURE_OPENAI:
                case chat_completion_sources.ZAI:
                default:
                    result = tryParse(text);
                    break;
            }
        } break;
    }

    return JSON.stringify(result ?? {});
}

/**
 * Extracts multiswipe swipes from the response data.
 * @param {Object} data Response data
 * @param {string} type Type of generation
 * @returns {string[]} Array of extra swipes
 */
function extractMultiSwipes(data, type) {
    const swipes = [];

    if (!data) {
        return swipes;
    }

    if (type === 'continue' || type === 'impersonate' || type === 'quiet') {
        return swipes;
    }

    if (!Array.isArray(data.choices)) {
        return swipes;
    }

    const multiSwipeCount = data.choices.length - 1;

    if (multiSwipeCount <= 0) {
        return swipes;
    }

    for (let i = 1; i < data.choices.length; i++) {
        const text = extractMessageFromData({ choices: [data.choices[i]] }, 'openai');
        const cleanedText = cleanUpMessage({
            getMessage: text,
            isImpersonate: false,
            isContinue: false,
            displayIncompleteSentences: false,
        });

        if (cleanedText) {
            swipes.push(cleanedText);
        }
    }

    return swipes;
}

/**
 * Extracts multiswipe reasoning blocks from the response data.
 * @param {Object} data Response data
 * @param {string} type Type of generation
 * @returns {string[]} Array of extra swipe reasoning blocks
 */
function extractMultiSwipeReasoning(data, type, options = {}) {
    const reasoning = [];

    if (!data) {
        return reasoning;
    }

    if (type === 'continue' || type === 'impersonate' || type === 'quiet') {
        return reasoning;
    }

    if (!Array.isArray(data.choices)) {
        return reasoning;
    }

    const multiSwipeCount = data.choices.length - 1;

    if (multiSwipeCount <= 0) {
        return reasoning;
    }

    for (let i = 1; i < data.choices.length; i++) {
        const text = extractMessageFromData({ choices: [data.choices[i]] }, 'openai');
        const cleanedText = cleanUpMessage({
            getMessage: text,
            isImpersonate: false,
            isContinue: false,
            displayIncompleteSentences: false,
        });

        if (cleanedText) {
            reasoning.push(extractReasoningFromData({ choices: [data.choices[i]] }, options));
        }
    }

    return reasoning;
}

/**
 * Formats a message according to user settings
 * @param {object} [options] - Additional options.
 * @param {string} [options.getMessage] The message to clean up
 * @param {boolean} [options.isImpersonate] Whether this is an impersonated message
 * @param {boolean} [options.isContinue] Whether this is a continued message
 * @param {boolean} [options.displayIncompleteSentences] Whether to keep incomplete sentences at the end.
 * @param {array} [options.stoppingStrings] Array of stopping strings.
 * @param {boolean} [options.includeUserPromptBias] Whether to permit prepending the user prompt bias at the beginning.
 * @param {boolean} [options.trimNames] Whether to allow trimming "{{char}}:" or "{{user}}:" from the beginning.
 * @param {boolean} [options.trimWrongNames] Whether to allow deleting responses prefixed by the incorrect name, depending on isImpersonate
 * @param {boolean} [options.preserveLeadingWhitespace] Keep the separator when cleaning a suffix before concatenation.
 * @param {string} [options.speakerName] Character whose reply is being cleaned.
 *
 * @returns {string} The formatted message
 */
export function cleanUpMessage({ getMessage, isImpersonate, isContinue, displayIncompleteSentences = false, stoppingStrings = null, includeUserPromptBias = true, trimNames = true, trimWrongNames = true, preserveLeadingWhitespace = false, speakerName = name2 } = {}) {
    if (arguments.length > 0 && typeof arguments[0] !== 'object') {
        console.trace('cleanUpMessage called with positional arguments. Please use an object instead.');
        [getMessage, isImpersonate, isContinue, displayIncompleteSentences, stoppingStrings, includeUserPromptBias, trimNames, trimWrongNames] = arguments;
    }

    if (!getMessage) {
        return '';
    }

    // Add the prompt bias before anything else
    if (
        includeUserPromptBias &&
        power_user.user_prompt_bias &&
        !isImpersonate &&
        !isContinue &&
        power_user.user_prompt_bias.length !== 0
    ) {
        getMessage = substituteParams(power_user.user_prompt_bias) + getMessage;
    }

    // Allow for caching of stopping strings. getStoppingStrings is an expensive function, especially with macros
    // enabled, so for streaming, we call it once and then pass it into each cleanUpMessage call.
    if (!stoppingStrings) {
        stoppingStrings = getStoppingStrings(isImpersonate, isContinue, speakerName);
    }

    for (const stoppingString of stoppingStrings) {
        if (stoppingString.length) {
            for (let j = stoppingString.length; j > 0; j--) {
                if (getMessage.slice(-j) === stoppingString.slice(0, j)) {
                    getMessage = getMessage.slice(0, -j);
                    break;
                }
            }
        }
    }

    // Regex uses vars, so add before formatting
    getMessage = getRegexedString(getMessage, isImpersonate ? regex_placement.USER_INPUT : regex_placement.AI_OUTPUT);

    if (power_user.collapse_newlines) {
        getMessage = collapseNewlines(getMessage);
    }

    // trailing invisible whitespace before every newlines, on a multiline string
    // "trailing whitespace on newlines       \nevery line of the string    \n?sample text" ->
    // "trailing whitespace on newlines\nevery line of the string\nsample text"
    getMessage = getMessage.replace(/[^\S\r\n]+$/gm, '');

    if (trimWrongNames) {
        // If this is an impersonation, delete the entire response if it starts with "{{char}}:"
        // If this isn't an impersonation, delete the entire response if it starts with "{{user}}:"
        // Also delete any trailing text that starts with the wrong name.
        // This only occurs if the corresponding "power_user.allow_nameX_display" is false.

        let wrongName = isImpersonate
            ? (!power_user.allow_name2_display ? speakerName : '')  // char
            : (!power_user.allow_name1_display ? name1 : '');  // user

        if (wrongName) {
            // If the message starts with the wrong name, delete the entire response
            let startIndex = getMessage.indexOf(`${wrongName}:`);
            if (startIndex === 0) {
                getMessage = '';
                console.debug(`Message started with the wrong name: "${wrongName}" - response was deleted.`);
            }

            // If there is trailing text starting with the wrong name, trim it off.
            startIndex = getMessage.indexOf(`\n${wrongName}:`);
            if (startIndex >= 0) {
                getMessage = getMessage.substring(0, startIndex);
            }
        }
    }

    if (getMessage.indexOf('<|endoftext|>') != -1) {
        getMessage = getMessage.substring(0, getMessage.indexOf('<|endoftext|>'));
    }
    // clean-up group message from excessive generations
    if (selected_group) {
        getMessage = cleanGroupMessage(getMessage, speakerName);
    }

    if (!power_user.allow_name2_display) {
        const name2Escaped = escapeRegex(speakerName);
        getMessage = getMessage.replace(new RegExp(`(^|\n)${name2Escaped}:\\s*`, 'g'), '$1');
    }

    if (isImpersonate) {
        getMessage = getMessage.trim();
    }

    if (power_user.auto_fix_generated_markdown) {
        getMessage = fixMarkdown(getMessage, false);
    }

    if (trimNames) {
        // If this is an impersonation, trim "{{user}}:" from the beginning
        // If this isn't an impersonation, trim "{{char}}:" from the beginning.
        // Only applied when the corresponding "power_user.allow_nameX_display" is false.
        const nameToTrim2 = isImpersonate
            ? (!power_user.allow_name1_display ? name1 : '')  // user
            : (!power_user.allow_name2_display ? speakerName : '');  // char

        if (nameToTrim2 && getMessage.startsWith(nameToTrim2 + ':')) {
            getMessage = getMessage.replace(nameToTrim2 + ':', '');
            getMessage = getMessage.trimStart();
        }
    }

    if (isImpersonate) {
        getMessage = getMessage.trim();
    }

    if (!displayIncompleteSentences && power_user.trim_sentences) {
        getMessage = trimToEndSentence(getMessage);
    }

    if (power_user.trim_spaces && !PromptReasoning.getLatestPrefix()) {
        getMessage = preserveLeadingWhitespace ? getMessage.trimEnd() : getMessage.trim();
    }

    return getMessage;
}

/**
 * Adds an image to the message.
 * @param {object} message Message object
 * @param {object} sources Image sources
 * @param {string[]} [sources.imageUrls] Image URLs
 *
 * @returns {Promise<void>}
 */
async function processImageAttachment(message, { imageUrls }) {
    if (!Array.isArray(imageUrls) || imageUrls.length === 0) {
        return;
    }

    for (const [index, imageUrl] of imageUrls.filter(onlyUnique).entries()) {
        if (!imageUrl) {
            continue;
        }
        const title = `inline_image_${Date.now().toString()}_${index}`;
        try {
            const attachment = await createImageAttachmentFromUrl(imageUrl, {
                title,
                source: MEDIA_SOURCE.API,
                unavailableOnFailure: true,
            });
            if (attachment) {
                saveImageToMessage({ attachment, inline: true }, message);
            }
        } catch (error) {
            console.error('Failed to process generated image attachment', error);
            saveImageToMessage({
                attachment: markImageAttachmentUnavailable({
                    type: MEDIA_TYPE.IMAGE,
                    title,
                    source: MEDIA_SOURCE.API,
                    originalUrl: String(imageUrl || ''),
                }, error?.message || 'This image could not be ingested and was skipped.'),
                inline: true,
            }, message);
        }
    }
}

/**
 * Saves a resulting message to the chat.
 * @param {SaveReplyParams} params
 * @returns {Promise<SaveReplyResult>} Promise when the message is saved
 *
 * @typedef {object} SaveReplyParams
 * @property {string} type Type of generation
 * @property {string} getMessage Generated message
 * @property {boolean} [fromStreaming] If the message is from streaming
 * @property {string} [title] Message tooltip
 * @property {string[]} [swipes] Extra swipes
 * @property {string[]} [swipeReasoning] Reasoning for extra swipes
 * @property {string} [reasoning] Message reasoning
 * @property {string?} [reasoningSignature] Encrypted signature of the reasoning text
 * @property {string[]} [imageUrls] Links to images
 * @property {object?} [swipeTarget] Captured target for swipe generation
 * @property {string?} [messageUuid] Preassigned message identity for recoverable streaming appends
 * @property {{api: string, model: string|null}} [replyOrigin] Provider and model captured from the generation request
 *
 * @typedef {object} SaveReplyResult
 * @property {string} type Type of generation
 * @property {string} getMessage Generated message
 */
export async function saveReply({ type, getMessage, fromStreaming = false, title = '', swipes = [], swipeReasoning = [], reasoning = '', reasoningSignature = null, imageUrls = [], openAIRequestId = null, swipeTarget = null, messageUuid = null, replyOrigin = null }) {
    // Backward compatibility
    if (arguments.length > 1 && typeof arguments[0] !== 'object') {
        console.trace('saveReply called with positional arguments. Please use an object instead.');
        [type, getMessage, fromStreaming, title, swipes, reasoning, imageUrls, reasoningSignature] = arguments;
    }

    if (type !== 'swipe' && type != 'append' && type != 'continue' && type != 'appendFinal' && chat.length && (chat[chat.length - 1]['swipe_id'] === undefined ||
        chat[chat.length - 1]['is_user'])) {
        type = 'normal';
    }

    const swipeTargetValidation = type === 'swipe' ? validateSwipeTarget(swipeTarget) : null;
    if (swipeTargetValidation && !swipeTargetValidation.ok) {
        await resetStaleSwipeTarget(swipeTarget);
        if (!fromStreaming) {
            consumeOpenAIResponseData(openAIRequestId);
        }
        unblockGeneration(type);
        throw new Error(`Invalid swipe generation target: ${swipeTargetValidation.reason}`);
    }
    if (swipeTargetValidation?.message) {
        ensureMessageIdentity(swipeTargetValidation.message, { generateUuid: uuidv4 });
        ensureSwipeIdentities(swipeTargetValidation.message, { generateUuid: uuidv4 });
    }

    if (chat.length && (!chat[chat.length - 1]['extra'] || typeof chat[chat.length - 1]['extra'] !== 'object')) {
        chat[chat.length - 1]['extra'] = {};
    }

    // Coerce null/undefined to empty string
    if (chat.length && !chat[chat.length - 1]['extra']['reasoning']) {
        chat[chat.length - 1]['extra']['reasoning'] = '';
    }

    if (!reasoning) {
        reasoning = '';
    }

    const {
        timedWorldInfo,
        promptInspectionResponseData,
        worldInfoResponseData,
    } = fromStreaming
        ? {
            timedWorldInfo: null,
            promptInspectionResponseData: null,
            worldInfoResponseData: null,
        }
        : consumeOpenAIResponseData(openAIRequestId);

    let oldMessage = '';
    let mutation = 'update';
    let mutationMessageId = Math.max(0, chat.length - 1);
    const generationFinished = new Date();
    const { api, model } = replyOrigin ?? { api: getGeneratingApi(), model: getGeneratingModel() };
    if (type === 'swipe') {
        const targetMessage = swipeTargetValidation.message;
        const slotResult = ensureSwipeTargetSlot(targetMessage, swipeTarget);
        if (!slotResult.ok) {
            await resetStaleSwipeTarget(swipeTarget);
            if (!fromStreaming) {
                consumeOpenAIResponseData(openAIRequestId);
            }
            unblockGeneration(type);
            throw new Error(`Invalid swipe generation target: ${slotResult.reason}`);
        }
        ensureMessageIdentity(targetMessage, { generateUuid: uuidv4 });
        ensureSwipeIdentities(targetMessage, { generateUuid: uuidv4 });
        oldMessage = targetMessage['mes'];
        targetMessage['title'] = title;
        targetMessage['mes'] = getMessage;
        targetMessage['gen_started'] = generation_started;
        targetMessage['gen_finished'] = generationFinished;
        targetMessage['send_date'] = getMessageTimeStamp();
        targetMessage['extra']['api'] = api;
        targetMessage['extra']['model'] = model;
        targetMessage['extra']['reasoning'] = reasoning;
        targetMessage['extra']['reasoning_duration'] = null;
        targetMessage['extra']['reasoning_signature'] = reasoningSignature;
        await processImageAttachment(targetMessage, { imageUrls });
        if (power_user.message_token_count_enabled) {
            const tokenCountText = (reasoning || '') + targetMessage['mes'];
            targetMessage['extra']['token_count'] = await getTokenCountAsync(tokenCountText, 0);
        }
        const chat_id = swipeTargetValidation.messageId;
        mutationMessageId = chat_id;
        mutation = 'update';
        !fromStreaming && await eventSource.emit(event_types.MESSAGE_RECEIVED, chat_id, type, { pendingSave: true });
        addOneMessage(chat[chat_id], { type: 'swipe' });
        !fromStreaming && await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, chat_id, type, { pendingSave: true });
    } else if (type === 'append' || type === 'continue') {
        console.debug('Trying to append.');
        oldMessage = chat[chat.length - 1]['mes'];
        chat[chat.length - 1]['title'] = title;
        chat[chat.length - 1]['mes'] += getMessage;
        chat[chat.length - 1]['gen_started'] = generation_started;
        chat[chat.length - 1]['gen_finished'] = generationFinished;
        chat[chat.length - 1]['send_date'] = getMessageTimeStamp();
        chat[chat.length - 1]['extra']['api'] = api;
        chat[chat.length - 1]['extra']['model'] = model;
        chat[chat.length - 1]['extra']['reasoning'] = reasoning;
        chat[chat.length - 1]['extra']['reasoning_duration'] = null;
        chat[chat.length - 1]['extra']['reasoning_signature'] = reasoningSignature;
        await processImageAttachment(chat[chat.length - 1], { imageUrls });
        if (power_user.message_token_count_enabled) {
            const tokenCountText = (reasoning || '') + chat[chat.length - 1]['mes'];
            chat[chat.length - 1]['extra']['token_count'] = await getTokenCountAsync(tokenCountText, 0);
        }
        const chat_id = (chat.length - 1);
        mutationMessageId = chat_id;
        mutation = 'update';
        !fromStreaming && await eventSource.emit(event_types.MESSAGE_RECEIVED, chat_id, type, { pendingSave: true });
        addOneMessage(chat[chat_id], { type: 'swipe' });
        !fromStreaming && await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, chat_id, type, { pendingSave: true });
    } else if (type === 'appendFinal') {
        oldMessage = chat[chat.length - 1]['mes'];
        console.debug('Trying to appendFinal.');
        chat[chat.length - 1]['title'] = title;
        chat[chat.length - 1]['mes'] = getMessage;
        chat[chat.length - 1]['gen_started'] = generation_started;
        chat[chat.length - 1]['gen_finished'] = generationFinished;
        chat[chat.length - 1]['send_date'] = getMessageTimeStamp();
        chat[chat.length - 1]['extra']['api'] = api;
        chat[chat.length - 1]['extra']['model'] = model;
        chat[chat.length - 1]['extra']['reasoning'] += reasoning;
        chat[chat.length - 1]['extra']['reasoning_signature'] = reasoningSignature;
        await processImageAttachment(chat[chat.length - 1], { imageUrls });
        // We don't know if the reasoning duration extended, so we don't update it here on purpose.
        if (power_user.message_token_count_enabled) {
            const tokenCountText = (reasoning || '') + chat[chat.length - 1]['mes'];
            chat[chat.length - 1]['extra']['token_count'] = await getTokenCountAsync(tokenCountText, 0);
        }
        const chat_id = (chat.length - 1);
        mutationMessageId = chat_id;
        mutation = 'update';
        !fromStreaming && await eventSource.emit(event_types.MESSAGE_RECEIVED, chat_id, type, { pendingSave: true });
        addOneMessage(chat[chat_id], { type: 'swipe' });
        !fromStreaming && await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, chat_id, type, { pendingSave: true });

    } else {
        console.debug('entering chat update routine for non-swipe post');
        chat[chat.length] = {};
        if (isValidAikobotsUuid(messageUuid)) {
            chat[chat.length - 1][AIKOBOTS_MESSAGE_UUID_KEY] = messageUuid;
        }
        chat[chat.length - 1]['extra'] = {};
        ensureMessageIdentity(chat[chat.length - 1], { generateUuid: uuidv4 });
        chat[chat.length - 1]['name'] = name2;
        chat[chat.length - 1]['is_user'] = false;
        chat[chat.length - 1]['send_date'] = getMessageTimeStamp();
        chat[chat.length - 1]['extra']['api'] = api;
        chat[chat.length - 1]['extra']['model'] = model;
        chat[chat.length - 1]['extra']['reasoning'] = reasoning;
        chat[chat.length - 1]['extra']['reasoning_duration'] = null;
        chat[chat.length - 1]['extra']['reasoning_signature'] = reasoningSignature;
        if (power_user.trim_spaces) {
            getMessage = getMessage.trim();
        }
        chat[chat.length - 1]['mes'] = getMessage;
        chat[chat.length - 1]['title'] = title;
        chat[chat.length - 1]['gen_started'] = generation_started;
        chat[chat.length - 1]['gen_finished'] = generationFinished;

        if (power_user.message_token_count_enabled) {
            const tokenCountText = (reasoning || '') + chat[chat.length - 1]['mes'];
            chat[chat.length - 1]['extra']['token_count'] = await getTokenCountAsync(tokenCountText, 0);
        }

        if (selected_group) {
            console.debug('entering chat update for groups');
            let avatarImg = 'img/ai4.png';
            if (characters[this_chid].avatar != 'none') {
                avatarImg = getThumbnailUrl('avatar', characters[this_chid].avatar);
            }
            chat[chat.length - 1]['force_avatar'] = avatarImg;
            chat[chat.length - 1]['original_avatar'] = characters[this_chid].avatar;
            chat[chat.length - 1]['extra']['gen_id'] = group_generation_id;
        }

        await processImageAttachment(chat[chat.length - 1], { imageUrls });
        const chat_id = (chat.length - 1);
        mutationMessageId = chat_id;
        mutation = 'append';
        markChatRangeLoaded(chat_id);

        !fromStreaming && await eventSource.emit(event_types.MESSAGE_RECEIVED, chat_id, type, { pendingSave: true });
        addOneMessage(chat[chat_id]);
        !fromStreaming && await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, chat_id, type, { pendingSave: true });
    }

    const item = chat[chat.length - 1];
    ensureMessageIdentity(item, { generateUuid: uuidv4 });
    if (!item.extra || typeof item.extra !== 'object') {
        item.extra = {};
    }
    applyTimedWorldInfoToMessage(chat.length - 1, timedWorldInfo);
    applyPromptInspectionResponseDataToMessage(chat.length - 1, promptInspectionResponseData, {
        allowFallbackPromptSnapshotKey: !fromStreaming,
    });
    applyWorldInfoResponseDataToMessage(chat.length - 1, worldInfoResponseData);
    if (item['swipe_info'] === undefined) {
        item['swipe_info'] = [];
    }
    if (item['swipe_id'] !== undefined) {
        const swipeId = item['swipe_id'];
        item['swipes'][swipeId] = item['mes'];
        item['swipe_info'][swipeId] = replaceSwipeInfoPreservingIdentity(item['swipe_info'][swipeId], {
            send_date: item['send_date'],
            gen_started: item['gen_started'],
            gen_finished: item['gen_finished'],
            extra: createSwipeInfoExtra(item['extra']),
        }, { generateUuid: uuidv4 });
    } else {
        item['swipe_id'] = 0;
        item['swipes'] = [];
        item['swipes'][0] = chat[chat.length - 1]['mes'];
        item['swipe_info'][0] = {
            [AIKOBOTS_SWIPE_UUID_KEY]: uuidv4(),
            send_date: chat[chat.length - 1]['send_date'],
            gen_started: chat[chat.length - 1]['gen_started'],
            gen_finished: chat[chat.length - 1]['gen_finished'],
            extra: createSwipeInfoExtra(chat[chat.length - 1]['extra']),
        };
    }

    if (Array.isArray(swipes) && swipes.length > 0) {
        const swipeInfo = {
            [AIKOBOTS_SWIPE_UUID_KEY]: uuidv4(),
            send_date: item.send_date,
            gen_started: item.gen_started,
            gen_finished: item.gen_finished,
            extra: createSwipeInfoExtra(item.extra, { includeReasoning: false }),
        };
        const startingSwipeIndex = Array.isArray(item.swipes) ? item.swipes.length : 0;
        const basePromptSnapshotKey = typeof item.extra?.promptSnapshotKey === 'string' ? item.extra.promptSnapshotKey : null;
        const swipeInfoArray = Array(swipes.length).fill().map((_, index) => {
            const swipeInfoClone = structuredClone(swipeInfo);
            swipeInfoClone[AIKOBOTS_SWIPE_UUID_KEY] = uuidv4();
            const swipePromptSnapshotKey = basePromptSnapshotKey
                ? rekeyPromptSnapshotKey(basePromptSnapshotKey, { mesId: chat.length - 1, swipeId: startingSwipeIndex + index })
                : null;
            if (swipePromptSnapshotKey) {
                swipeInfoClone.extra.promptSnapshotKey = swipePromptSnapshotKey;
            }
            return swipeInfoClone;
        });
        parseReasoningInSwipes(swipes, swipeInfoArray, item.extra?.reasoning_duration);
        applyReasoningToSwipeInfoArray(swipeReasoning, swipeInfoArray, item.extra?.reasoning_duration);
        item.swipes.push(...swipes);
        item.swipe_info.push(...swipeInfoArray);
    }

    normalizeActiveChatIdentities();
    mutationMessageId = Math.min(mutationMessageId, chat.length - 1);
    if (fromStreaming && ['append', 'update'].includes(mutation)) {
        markPendingStreamingSqliteMutation(mutationMessageId, chat[mutationMessageId]);
    }

    if (!fromStreaming) {
        await commitLatestPromptInspectorRecord(chat.length - 1);
    }

    statMesProcess(chat[chat.length - 1], type, characters, this_chid, oldMessage);
    return { type, getMessage, mutation, messageId: mutationMessageId };
}

function applyTimedWorldInfoToMessage(messageId, timedWorldInfo) {
    const state = normalizeTimedWorldInfoState(timedWorldInfo);
    if (!state) {
        return;
    }

    const item = chat[messageId];
    if (!item) {
        return;
    }

    if (!item.extra || typeof item.extra !== 'object') {
        item.extra = {};
    }

    chat_metadata.timedWorldInfo = structuredClone(state);
    item.extra[TIMED_WORLD_INFO_CHECKPOINT_KEY] = createTimedWorldInfoCheckpoint(messageId, state);
}

function applyWorldInfoResponseDataToMessage(messageId, worldInfoResponseData) {
    void messageId;
    void worldInfoResponseData;
    // WI inspection data is fetched from the saved prompt snapshot on demand.
}

function hasActiveTimedWorldInfo(timedWorldInfo) {
    if (!timedWorldInfo || typeof timedWorldInfo !== 'object') {
        return false;
    }

    return ['sticky', 'cooldown'].some(type =>
        timedWorldInfo[type] && typeof timedWorldInfo[type] === 'object' && Object.keys(timedWorldInfo[type]).length > 0,
    );
}

async function recomputeTimedWorldInfoUnsafe() {
    if (!Array.isArray(chat) || chat.length === 0) {
        delete chat_metadata.timedWorldInfo;
        return false;
    }

    for (let messageId = chat.length - 1; messageId >= 0; messageId--) {
        const timedWorldInfo = getTimedWorldInfoCheckpointFromMessage(chat[messageId], messageId);
        if (!timedWorldInfo) {
            continue;
        }

        if (hasActiveTimedWorldInfo(timedWorldInfo)) {
            chat_metadata.timedWorldInfo = structuredClone(timedWorldInfo);
        } else {
            delete chat_metadata.timedWorldInfo;
        }

        return true;
    }

    delete chat_metadata.timedWorldInfo;
    return false;
}

const recomputeTimedWorldInfoMutex = new SimpleMutex(recomputeTimedWorldInfoUnsafe);

async function recomputeTimedWorldInfo() {
    try {
        return await recomputeTimedWorldInfoMutex.update();
    } catch (error) {
        console.error('Failed to recompute timed world info', error);
        return false;
    }
}

/**
 * Creates a message's `swipes`, `swipe_id` and `swipe_info` if necessary.
 * Missing swipe metadata is backfilled without cloning one active prompt snapshot
 * across every swipe.
 * @param {ChatMessage} message
 * @returns {boolean} true if the message was updated.
 */
export function ensureSwipes(message) {
    let updated = false;

    if (!message || typeof message !== 'object') {
        console.trace(`[ensureSwipes] failed. '${message}' is not an object.`);
        return updated;
    }

    if (message?.is_user || message?.extra?.isSmallSys) {
        return updated;
    }

    if (!Array.isArray(message.swipes)) {
        message.swipes = [message.mes ?? ''];
        updated = true;
    }

    if (typeof message.swipe_id !== 'number') {
        message.swipe_id = 0;
        updated = true;
    }

    const activeSwipeId = clamp(Number(message.swipe_id ?? 0), 0, Math.max(0, message.swipes.length - 1));
    const createSwipeInfo = (index) => ({
        [AIKOBOTS_SWIPE_UUID_KEY]: uuidv4(),
        send_date: message.send_date,
        gen_started: message.gen_started,
        gen_finished: message.gen_finished,
        extra: index === activeSwipeId ? createSwipeInfoExtra(message.extra) : {},
    });

    if (!Array.isArray(message.swipe_info)) {
        message.swipe_info = message.swipes.map((_, index) => createSwipeInfo(index));
        updated = true;
    }

    for (let i = 0; i < message.swipes.length; i++) {
        if (typeof message.swipes[i] !== 'string') {
            updated = true;
            console.warn('The message had a swipe that is not a string. It has been set to an empty string.', message);
            message.swipes[i] = '';
        }
        if (!message.swipe_info[i] || typeof message.swipe_info[i] !== 'object') {
            updated = true;
            console.warn('The message had missing or invalid swipe_info for a swipe. It has been backfilled.', message);
            message.swipe_info[i] = createSwipeInfo(i);
        } else if (!message.swipe_info[i].extra || typeof message.swipe_info[i].extra !== 'object') {
            updated = true;
            message.swipe_info[i].extra = {};
        }
    }

    const identityResult = ensureSwipeIdentities(message, { generateUuid: uuidv4 });
    updated = identityResult.changed || updated;

    return updated;
}

/**
 * Syncs the current message and all its data into the swipe data at the given message ID (or the last message if no ID is given).
 *
 * If the swipe data is invalid in some way, this function will exit out without doing anything.
 * @param {number?} [messageId=null] - The ID of the message to sync with the swipe data. If no ID is given, the last message is used.
 * @returns {boolean} Whether the message was successfully synced
 */
export function syncMesToSwipe(messageId = null) {
    if (!chat.length) {
        return false;
    }

    const targetMessageId = messageId ?? chat.length - 1;
    if (targetMessageId >= chat.length || targetMessageId < 0) {
        console.warn(`[syncMesToSwipe] Invalid message ID: ${messageId}`);
        return false;
    }

    const targetMessage = chat[targetMessageId];
    if (!targetMessage) {
        return false;
    }

    // No swipe data there yet, exit out
    if (typeof targetMessage.swipe_id !== 'number') {
        return false;
    }
    // If swipes structure is invalid, exit out (for now?)
    if (!Array.isArray(targetMessage.swipe_info) || !Array.isArray(targetMessage.swipes)) {
        return false;
    }
    // If the swipe is not present yet, exit out (will likely be copied later)
    // "" is falsy. An empty string is a valid message.
    if (typeof targetMessage.swipes[targetMessage.swipe_id] !== 'string' || !targetMessage.swipe_info[targetMessage.swipe_id]) {
        return false;
    }

    const targetSwipeInfo = targetMessage.swipe_info[targetMessage.swipe_id];
    if (typeof targetSwipeInfo !== 'object') {
        return false;
    }
    ensureSwipeIdentities(targetMessage, { generateUuid: uuidv4 });

    // Only sync swipes if the chat is not pristine, so macros in the greeting can resolve again on swipe.
    if (chat_metadata.tainted || chat.length > 1) {
        targetMessage.swipes[targetMessage.swipe_id] = targetMessage.mes;
    }

    targetSwipeInfo.send_date = targetMessage.send_date;
    targetSwipeInfo.gen_started = targetMessage.gen_started;
    targetSwipeInfo.gen_finished = targetMessage.gen_finished;
    targetSwipeInfo.extra = synchronizeSwipeInfoExtra(targetSwipeInfo.extra, targetMessage.extra);

    return true;
}

/**
 * Syncs swipe data back to the message data at the given message ID (or the last message if no ID is given).
 * If the swipe ID is not provided, the current swipe ID in the message object is used.
 *
 * If the swipe data is invalid in some way, this function will exit out without doing anything.
 * @param {number?} [messageId=null] - The ID of the message to sync with the swipe data. If no ID is given, the last message is used.
 * @param {number?} [swipeId=null] - The ID of the swipe to sync. If no ID is given, the current swipe ID in the message object is used.
 * @param {ChatMessage?} [targetMessage=null] - Optional target message object.
 * @returns {boolean} Whether the swipe data was successfully synced to the message
 */
export function syncSwipeToMes(messageId = null, swipeId = null, targetMessage = null) {
    if (!chat.length) {
        return false;
    }

    const targetMessageId = messageId ?? chat.length - 1;
    if (targetMessageId >= chat.length || targetMessageId < 0) {
        console.warn(`[syncSwipeToMes] Invalid message ID: ${messageId}`);
        return false;
    }

    targetMessage ??= chat[targetMessageId];
    if (!targetMessage) {
        return false;
    }

    if (swipeId !== null) {
        if (isNaN(swipeId) || swipeId < 0) {
            console.warn(`[syncSwipeToMes] Invalid swipe ID: ${swipeId}`);
            return false;
        }
        targetMessage.swipe_id = swipeId;
    }

    // No swipe data there yet, exit out
    if (typeof targetMessage.swipe_id !== 'number') {
        return false;
    }
    // If swipes structure is invalid, exit out
    if (!Array.isArray(targetMessage.swipes)) {
        return false;
    }

    // Backfill swipe_info if missing.
    if (!Array.isArray(targetMessage.swipe_info)) {
        targetMessage.swipe_info = targetMessage.swipes.map(_ => ({
            [AIKOBOTS_SWIPE_UUID_KEY]: uuidv4(),
            send_date: targetMessage.send_date,
            gen_started: void 0,
            gen_finished: void 0,
            extra: {},
        }));
    }

    ensureSwipeIdentities(targetMessage, { generateUuid: uuidv4 });

    const targetSwipeId = targetMessage.swipe_id;
    if (typeof targetMessage.swipes[targetSwipeId] !== 'string') {
        console.warn(`[syncSwipeToMes] Invalid swipe ID: ${targetSwipeId}`);
        return false;
    }

    const targetSwipeInfo = targetMessage?.swipe_info?.[targetSwipeId];
    if (typeof targetSwipeInfo !== 'object') {
        console.warn(`[syncSwipeToMes] Invalid swipe info: ${targetSwipeId}`);
    }

    targetMessage.mes = targetMessage.swipes[targetSwipeId];
    targetMessage.send_date = targetSwipeInfo?.send_date;
    targetMessage.gen_started = targetSwipeInfo?.gen_started;
    targetMessage.gen_finished = targetSwipeInfo?.gen_finished;
    targetMessage.extra = synchronizeMessageExtra(targetMessage.extra, targetSwipeInfo?.extra);

    return true;
}

/**
 * Applies model-provided reasoning blocks to generated swipe metadata.
 * @param {string[]} swipeReasoning Reasoning strings for generated swipes
 * @param {{extra: object}[]} swipeInfoArray Swipe metadata objects
 * @param {number?} duration Reasoning duration to associate with the swipe
 */
function applyReasoningToSwipeInfoArray(swipeReasoning, swipeInfoArray, duration) {
    if (power_user.strip_ai_thinking_from_response || !Array.isArray(swipeReasoning) || !Array.isArray(swipeInfoArray)) {
        return;
    }

    for (let index = 0; index < swipeInfoArray.length; index++) {
        const reasoning = trimSpaces(swipeReasoning[index] || '');
        if (!reasoning) {
            continue;
        }

        swipeInfoArray[index].extra.reasoning = getRegexedString(reasoning, regex_placement.REASONING);
        swipeInfoArray[index].extra.reasoning_duration = duration ?? null;
        swipeInfoArray[index].extra.reasoning_type = ReasoningType.Model;
    }
}

/**
 * Saves the image to the message object.
 * @param {ParsedImage} img Image object
 * @param {ChatMessage} mes Chat message object
 * @typedef {{ attachment?: MediaAttachment, inline?: boolean }} ParsedImage
 */
function saveImageToMessage(img, mes) {
    if (mes && img.attachment) {
        if (!mes.extra || typeof mes.extra !== 'object') {
            mes.extra = {};
        }
        if (!Array.isArray(mes.extra.media)) {
            mes.extra.media = [];
        }
        mes.extra.media.push(hydrateMediaAttachment(img.attachment));
        mes.extra.media_index = mes.extra.media.length - 1;
        mes.extra.inline_image = img.inline;
    }
}

export function getGeneratingApi() {
    return oai_settings.chat_completion_source || 'openai';
}

export function getGeneratingModel(mes) {
    return getChatCompletionModel();
}

/**
 * A function mainly used to switch 'generating' state - setting it to false and activating the buttons again
 */
export function activateSendButtons() {
    is_send_press = false;
    setTopChatAvailabilityState(Boolean(normalizeTopChatFileName(getCurrentChatId())));
    setGenerationPreflightIndicator(false);
    hideStopButton();
    delete document.body.dataset.generating;

    if (shouldRestoreSwipeButtons({
        swipesEnabled: swipes,
        hasActiveMessageEdit: hasActiveMessageEditSession(),
        isDeleteMode: is_delete_mode,
        isGroupGenerating: is_group_generating,
    })) {
        showSwipeButtons();
    }
}

/**
 * A function mainly used to switch 'generating' state - setting it to true and deactivating the buttons
 */
export function deactivateSendButtons() {
    setGenerationPreflightIndicator(false);
    showStopButton();
    document.body.dataset.generating = 'true';
}

/** Shows immediate, non-cancelable feedback while generation prerequisites are settling. */
function setGenerationPreflightIndicator(active) {
    const sendButton = document.getElementById('send_but');
    if (!sendButton) {
        return;
    }

    sendButton.classList.toggle('fa-paper-plane', !active);
    sendButton.classList.toggle('fa-spinner', active);
    sendButton.classList.toggle('fa-spin', active);
    if (active) {
        sendButton.setAttribute('aria-busy', 'true');
        sendButton.setAttribute('aria-disabled', 'true');
    } else {
        sendButton.removeAttribute('aria-busy');
        sendButton.removeAttribute('aria-disabled');
    }
}

export function resetChatState() {
    // replaces deleted charcter name with system user since it will be displayed next.
    name2 = (this_chid === undefined && neutralCharacterName) ? neutralCharacterName : systemUserName;
    //unsets expected chid before reloading (related to getCharacters/printCharacters from using old arrays)
    setCharacterId(undefined);
    // sets up system user to tell user about having deleted a character
    chat.splice(0, chat.length, ...SAFETY_CHAT);
    // resets chat metadata
    chat_metadata = {};
    clearTemporaryCharacterChat();
    setChatSaveRevision(0);
    // resets the characters array, forcing getcharacters to reset
    characters.length = 0;
}

/**
 *
 * @param {'characters' | 'character_edit' | 'create' | 'group_edit' | 'group_create'} value
 */
export function setMenuType(value) {
    menu_type = value;
    // Allow custom CSS to see which menu type is active
    document.getElementById('right-nav-panel').dataset.menuType = menu_type;
}

export function setExternalAbortController(controller) {
    abortController = controller;
}

/**
 * Sets a character array index.
 * @param {number|string|undefined} value
 */
export function setCharacterId(value) {
    switch (typeof value) {
        case 'bigint':
        case 'number':
            this_chid = String(value);
            break;
        case 'string':
            this_chid = !isNaN(parseInt(value)) ? value : undefined;
            break;
        case 'object':
            this_chid = characters.indexOf(value) !== -1 ? String(characters.indexOf(value)) : undefined;
            break;
        case 'undefined':
            this_chid = undefined;
            break;
        default:
            console.error('Invalid character ID type:', value);
            break;
    }
}

export function setCharacterName(value) {
    name2 = value;
}

/**
 * Sets the API connection status of the application
 * @param {string|'no_connection'} value Connection status value
 */
export function setOnlineStatus(value) {
    const previousStatus = online_status;
    online_status = value;
    displayOnlineStatus();
    if (previousStatus !== online_status) {
        eventSource.emitAndWait(event_types.ONLINE_STATUS_CHANGED, online_status);
    }
}

export function setEditedMessageId(value) {
    this_edit_mes_id = value;
}

export function setSendButtonState(value) {
    is_send_press = value;
}

/**
 * Renames the currently selected character, updating relevant references and optionally renaming past chats.
 *
 * If no name is provided, a popup prompts for a new name. If the new name matches the current name,
 * the renaming process is aborted. The function sends a request to the server to rename the character
 * and handles updates to other related fields such as tags, lore, and author notes.
 *
 * If the renaming is successful, the character list is reloaded and the renamed character is selected.
 * Optionally, past chats can be renamed to reflect the new character name.
 *
 * @param {string?} [name=null] - The new name for the character. If not provided, a popup will prompt for it.
 * @param {object} [options] - Additional options.
 * @param {boolean} [options.silent=false] - If true, suppresses popups and warnings.
 * @param {boolean?} [options.renameChats=null] - If true, renames past chats to reflect the new character name.
 * @returns {Promise<boolean>} - Returns true if the character was successfully renamed, false otherwise.
 */

export async function renameCharacter(name = null, { silent = false, renameChats = null } = {}) {
    if (!name && silent) {
        toastr.warning(t`No character name provided.`, t`Rename Character`);
        return false;
    }
    if (this_chid === undefined) {
        toastr.warning(t`No character selected.`, t`Rename Character`);
        return false;
    }

    const oldAvatar = characters[this_chid].avatar;
    const newValue = name || await callGenericPopup('<h3>' + t`New name:` + '</h3>', POPUP_TYPE.INPUT, characters[this_chid].name);

    if (!newValue) {
        toastr.warning(t`No character name provided.`, t`Rename Character`);
        return false;
    }
    if (newValue === characters[this_chid].name) {
        toastr.info(t`Same character name provided, so name did not change.`, t`Rename Character`);
        return false;
    }

    const body = JSON.stringify({ avatar_url: oldAvatar, new_name: newValue });
    const response = await fetch('/api/characters/rename', {
        method: 'POST',
        headers: getRequestHeaders(),
        body,
    });

    try {
        if (response.ok) {
            const data = await response.json();
            const newAvatar = data.avatar;

            const oldName = getCharaFilename(null, { manualAvatarKey: oldAvatar });
            const newName = getCharaFilename(null, { manualAvatarKey: newAvatar });

            // Replace other auxiliary fields where was referenced by avatar key
            // Tag List
            renameTagKey(oldAvatar, newAvatar);

            // Additional lore books
            const charLore = world_info.charLore?.find(x => x.name == oldName);
            if (charLore) {
                charLore.name = newName;
                saveSettingsDebounced();
            }

            // Char-bound Author's Notes
            const charNote = extension_settings.note.chara?.find(x => x.name == oldName);
            if (charNote) {
                charNote.name = newName;
                saveSettingsDebounced();
            }

            // Update active character, if the current one was the currently active one
            if (active_character === oldAvatar) {
                active_character = newAvatar;
                saveSettingsDebounced();
            }

            await eventSource.emit(event_types.CHARACTER_RENAMED, oldAvatar, newAvatar);

            // Unload current character
            setCharacterId(undefined);
            // Reload characters list
            await getCharacters();

            // Find newly renamed character
            const newChId = characters.findIndex(c => c.avatar == data.avatar);

            if (newChId !== -1) {
                // Select the character after the renaming
                await selectCharacterById(newChId);

                // Async delay to update UI
                await delay(1);

                if (this_chid === undefined) {
                    throw new Error('New character not selected');
                }

                // Also rename as a group member
                await renameGroupMember(oldAvatar, newAvatar, newValue);
                const renamePastChatsConfirm = renameChats !== null
                    ? renameChats
                    : silent
                        ? false
                        : await Popup.show.confirm(
                            t`Character renamed!`,
                            `<p>${t`Past chats will still contain the old character name. Would you like to update the character name in previous chats as well?`}</p>
                            <i><b>${t`Sprites folder (if any) should be renamed manually.`}</b></i>`,
                        ) == POPUP_RESULT.AFFIRMATIVE;

                if (renamePastChatsConfirm) {
                    await renamePastChats(oldAvatar, newAvatar, newValue);
                    await reloadCurrentChat();
                    toastr.success(t`Character renamed and past chats updated!`, t`Rename Character`);
                } else {
                    toastr.success(t`Character renamed!`, t`Rename Character`);
                }
            }
            else {
                throw new Error('Newly renamed character was lost?');
            }
        }
        else {
            throw new Error('Could not rename the character');
        }
    }
    catch (error) {
        // Reloading to prevent data corruption
        if (!silent) await Popup.show.text(t`Rename Character`, t`Something went wrong. The page will be reloaded.`);
        else toastr.error(t`Something went wrong. The page will be reloaded.`, t`Rename Character`);

        console.log('Renaming character error:', error);
        if (!isActiveSessionLocked) location.reload();
        return false;
    }

    return true;
}

async function renamePastChats(oldAvatar, newAvatar, newName) {
    const pastChats = await getPastCharacterChats();

    for (const { file_name } of pastChats) {
        try {
            const fileNameWithoutExtension = file_name.replace(/\.(jsonl|sqlite)$/i, '');
            const hasRenameListeners = Array.isArray(eventSource.events?.[event_types.CHARACTER_RENAMED_IN_PAST_CHAT])
                && eventSource.events[event_types.CHARACTER_RENAMED_IN_PAST_CHAT].length > 0;
            if (hasRenameListeners) {
                const getChatResponse = await fetch('/api/chats/get', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({ file_name: fileNameWithoutExtension, avatar_url: newAvatar }),
                    cache: 'no-cache',
                });
                if (!getChatResponse.ok) {
                    throw new Error('Could not load chat history for extension migration');
                }
                const currentChat = await getChatResponse.json();
                for (const message of currentChat.slice(1)) {
                    if (message.is_user || message.is_system || message.extra?.type == system_message_types.NARRATOR) continue;
                    if (message.name !== undefined) message.name = newName;
                }
                await eventSource.emit(event_types.CHARACTER_RENAMED_IN_PAST_CHAT, currentChat, oldAvatar, newAvatar);
                const messages = currentChat.slice(1);
                if (messages.length === 0) continue;
                const saveResponse = await fetch('/api/chats/save', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        file_name: fileNameWithoutExtension,
                        avatar_url: newAvatar,
                        chat: currentChat,
                        save_mode: 'loaded_range',
                        loaded_range_start: 0,
                        loaded_range_end: messages.length - 1,
                        saved_message_count: messages.length,
                        base_revision: Number(currentChat[0]?.chat_revision) || 0,
                        save_session_id: getChatSaveSessionId(),
                    }),
                    cache: 'no-cache',
                });
                if (!saveResponse.ok) {
                    throw new Error('Could not save extension-updated chat history');
                }
                continue;
            }

            const response = await fetch('/api/chats/member/rename-history', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({
                    file_name: fileNameWithoutExtension,
                    avatar_url: newAvatar,
                    old_avatar: oldAvatar,
                    new_avatar: newAvatar,
                    new_name: newName,
                    save_session_id: getChatSaveSessionId(),
                }),
                cache: 'no-cache',
            });

            if (!response.ok) {
                throw new Error('Could not update chat history');
            }
        } catch (error) {
            toastr.error(t`Past chat could not be updated: ${file_name}`);
            console.error(error);
        }
    }
}

export function saveChatDebounced() {
    if (!isChatSynchronized()) {
        recovery.dirty = true;
        recovery.version++;
        return;
    }
    const chid = this_chid;
    const selectedGroup = selected_group;

    cancelDebouncedChatSave();

    chatSaveTimeout = setTimeout(async () => {
        if (!isChatSynchronized()) return;
        chatSaveTimeout = null;

        if (selectedGroup !== selected_group) {
            console.warn('Chat save timeout triggered, but group changed. Aborting.');
            return;
        }

        if (chid !== this_chid) {
            console.warn('Chat save timeout triggered, but chid changed. Aborting.');
            return;
        }

        console.debug('Chat save timeout triggered');
        const saveResult = await saveChatConditional();
        console.debug('Chat save result', saveResult);
    }, DEFAULT_CHAT_SAVE_EDIT_TIMEOUT);
}

function isRetryableChatSaveResponse(response, errorData) {
    if (errorData?.error && ['active_session_required', 'chat_repaired', 'integrity', 'stale_revision'].includes(errorData.error)) {
        return false;
    }

    return response?.status === 408 || response?.status === 429 || response?.status >= 500;
}

async function parseChatSaveResponseData(response) {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

/**
 * Sends a chat save request with one quiet retry for transient request/server failures.
 * @param {object} requestBody Chat save payload
 * @returns {Promise<{response: Response, responseData: object|null, errorData: object|null}>}
 */
async function fetchChatSaveWithRetry(requestBody) {
    let lastError = null;

    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const response = await fetch('/api/chats/save', {
                method: 'POST',
                cache: 'no-cache',
                headers: getRequestHeaders(),
                body: JSON.stringify(requestBody),
            });

            if (response.ok) {
                return { response, responseData: await response.json(), errorData: null };
            }

            const errorData = await parseChatSaveResponseData(response);
            if (attempt === 0 && isRetryableChatSaveResponse(response, errorData)) {
                console.warn('Chat save failed; retrying once.', {
                    status: response.status,
                    error: errorData?.error || response.statusText || null,
                });
                await delay(CHAT_SAVE_REQUEST_RETRY_DELAY_MS);
                continue;
            }

            return { response, responseData: null, errorData };
        } catch (error) {
            lastError = error;
            if (attempt === 0) {
                console.warn('Chat save request failed; retrying once.', error);
                await delay(CHAT_SAVE_REQUEST_RETRY_DELAY_MS);
                continue;
            }
        }
    }

    throw lastError || new Error('Chat save request failed');
}

/**
 * Saves the chat to the server.
 * @param {object} [options] - Additional options.
 * @param {string} [options.chatName] The name of the chat file to save to
 * @param {object} [options.withMetadata] Additional metadata to save with the chat
 * @param {number} [options.mesId] The message ID to save the chat up to
 * @param {boolean} [options.force] Force the saving despite the integrity check result
 * @param {boolean} [options.forcePush] Take over server authority for a forced loaded-range push
 * @param {{start:number,end:number}|null} [options.forceLoadedRange] Explicit loaded range to save
 * @param {boolean} [options.forceFull] Force a complete chat save even when SQLite range saving is available
 * @param {boolean} [options.requireLoadedRange] Require an explicit loaded-range save
 * @param {boolean} [options.persistPristine] Persist an explicitly confirmed pristine temporary chat
 *
 * @returns {Promise<void>}
 */
export async function saveChat({ chatName, withMetadata, mesId, force = false, forcePush = false, forceLoadedRange = null, forceFull = false, requireLoadedRange = false, persistPristine = false } = {}) {
    if (!isChatSynchronized()) return CHAT_SAVE_RESULT.FAILED;
    if (arguments.length > 0 && typeof arguments[0] !== 'object') {
        console.trace('saveChat called with positional arguments. Please use an object instead.');
        [chatName, withMetadata, mesId, force] = arguments;
    }

    if (selected_group) {
        toastr.error(t`Trying to save group chat with regular saveChat function. Aborting to prevent corruption.`, t`saveChat called for a group chat`);
        return CHAT_SAVE_RESULT.FAILED;
    }

    const normalizedMesId = Number.isInteger(Number(mesId)) ? Number(mesId) : undefined;

    const snapshotRevision = getChatSaveRevision();
    const metadata = sanitizeChatMetadataForSave({ ...chat_metadata, ...(withMetadata || {}) });
    const existingFileName = chatName ?? characters[this_chid]?.chat;
    const isTemporaryCharacterSave = isCurrentCharacterChatTemporary();
    const pendingTemporaryFileName = getTemporaryCharacterChatSaveFileName();
    const isPendingSoloCharacterSave = !existingFileName && this_chid !== undefined && name2 !== neutralCharacterName;
    const fileName = (isTemporaryCharacterSave && pendingTemporaryFileName)
        ? pendingTemporaryFileName
        : existingFileName || (isPendingSoloCharacterSave ? `${name2} - ${humanizedDateTime()}` : existingFileName);

    if (shouldSkipPristineGreetingSave({ persistPristine })) {
        return CHAT_SAVE_RESULT.SAVED;
    }

    if (!fileName && name2 === neutralCharacterName) {
        // TODO: Do something for a temporary chat with no character.
        return;
    }

    if (!fileName) {
        console.warn('saveChat called without chat_name and no chat file found');
        return;
    }

    if (!isPendingSoloCharacterSave && !isTemporaryCharacterSave) {
        characters[this_chid]['date_last_chat'] = Date.now();
    }
    chat.forEach(function (item, i) {
        if (item['is_group']) {
            toastr.error(t`Trying to save group chat with regular saveChat function. Aborting to prevent corruption.`);
            throw new Error('Group chat saved from saveChat');
        }
    });

    const shouldTrackRevision = chatName === undefined && normalizedMesId === undefined;
    if (!shouldTrackRevision && !isChatFullyHydrated()) {
        const hydrated = await hydrateCurrentChatForEditing();
        if (!hydrated) {
            return CHAT_SAVE_RESULT.FAILED;
        }
    }

    normalizeActiveChatIdentities();

    const header = {
        user_name: name1,
        character_name: name2,
        create_date: chat_create_date,
        chat_metadata: metadata,
    };
    const savePayload = await prepareCurrentChatSavePayload({
        header,
        endId: normalizedMesId,
        allowPartialSave: shouldTrackRevision && forceFull !== true,
        forceLoadedRange,
        requireLoadedRange,
    });
    if (!savePayload.ok) {
        toastr.warning(savePayload.message, savePayload.title);
        return CHAT_SAVE_RESULT.FAILED;
    }

    const requestBody = {
        ch_name: characters[this_chid].name,
        file_name: fileName,
        chat: savePayload.chat,
        avatar_url: characters[this_chid].avatar,
        force: force,
        force_push: forcePush,
        save_mode: savePayload.saveMode,
        full_chat: savePayload.fullChat,
        loaded_range_start: savePayload.loadedRangeStart,
        loaded_range_end: savePayload.loadedRangeEnd,
        saved_message_count: savePayload.savedMessageCount,
        ...(shouldTrackRevision ? { save_session_id: getChatSaveSessionId() } : {}),
        regenerate_identities: Boolean(chatName),
    };

    try {
        const { outcome, response: result, responseData, errorData } = shouldTrackRevision
            ? await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId }) => ({
                url: '/api/chats/save',
                firstSaveFileName: isTemporaryCharacterSave || isPendingSoloCharacterSave ? fileName : null,
                snapshotRevision,
                body: {
                    ...requestBody,
                    base_revision: baseRevision,
                    operation_id: operationId,
                },
            }))
            : await fetchChatSaveWithRetry(requestBody);
        if (outcome === 'saved_requires_sync') return CHAT_SAVE_RESULT.SAVED;
        if (outcome && !['saved', 'failed'].includes(outcome)) {
            protectMutation('save');
            return CHAT_SAVE_RESULT.FAILED;
        }
        if (result.ok) {
            if (responseData?.storage_mode) {
                chatLoadState.storageMode = String(responseData.storage_mode);
            }
            chatLoadState.hasLocalPristineGreeting = false;
            if (isPendingSoloCharacterSave || isTemporaryCharacterSave) {
                await finalizeFirstCharacterChatSave(fileName);
            }

            return CHAT_SAVE_RESULT.SAVED;
        }

        if (errorData?.error === 'chat_repaired') {
            await reloadCurrentChatAfterServerRepair(errorData);
            return CHAT_SAVE_RESULT.FAILED;
        }

        if (errorData?.error === 'stale_revision') {
            warnStaleChatSave();
            return CHAT_SAVE_RESULT.FAILED;
        }

        const isIntegrityError = errorData?.error === 'integrity' && !force;
        if (!isIntegrityError) {
            if (forcePush && errorData?.error) {
                toastr.error(t`Force push failed: ${errorData.error}`, t`Force push chat failed`);
                return CHAT_SAVE_RESULT.FAILED;
            }

            const errorReason = errorData?.error || result.statusText || `HTTP ${result.status}`;
            throw new Error(`Chat save failed: ${errorReason}`);
        }

        const popupResult = await Popup.show.input(
            t`ERROR: Chat integrity check failed while saving the file.`,
            t`<p data-i18n="After you click OK, the page will be reloaded to prevent data corruption.">After you click OK, the page will be reloaded to prevent data corruption.</p>
              <p>To confirm an overwrite (and potentially <b data-i18n="LOSE YOUR DATA">LOSE YOUR DATA</b>), enter <code>OVERWRITE</code> (in all caps) in the box below before clicking OK.</p>`,
            '',
            { okButton: translate('OK'), cancelButton: false },
        );

        const forceSaveConfirmed = popupResult === 'OVERWRITE';

        if (!forceSaveConfirmed) {
            console.warn('Chat integrity check failed, and user did not confirm the overwrite. Reloading the page.');
            if (!isActiveSessionLocked) window.location.reload();
            return CHAT_SAVE_RESULT.FAILED;
        }

        return await saveChat({ chatName, withMetadata, mesId, force: true, forcePush, forceLoadedRange, forceFull, requireLoadedRange, persistPristine });
    } catch (error) {
        console.error(error);
        toastr.error(
            forcePush
                ? t`Check the server connection and reload if the chat state looks stale.`
                : t`Check the server connection and reload the page to prevent data loss.`,
            forcePush ? t`Force push chat failed` : t`Chat could not be saved`,
        );
        return CHAT_SAVE_RESULT.FAILED;
    }
}

/** Completes the local and remote chat identity transition after a confirmed first save. */
async function finalizeFirstCharacterChatSave(fileName) {
    const characterId = this_chid;
    clearTemporaryCharacterChat();
    characters[characterId]['date_last_chat'] = Date.now();
    const remoteUpdate = updateRemoteChatName(characterId, fileName);
    // The remote update assigns the saved filename synchronously, changing the chat key.
    const key = getActiveChatRevisionKey();
    await remoteUpdate;
    if (String(characterId) !== String(this_chid) || key !== getActiveChatRevisionKey()) return;
    $('#selected_chat_pole').val(fileName);
    await eventSource.emit(event_types.CHAT_CREATED);
}

/** Persists the current temporary direct chat after an explicit setup confirmation. */
export async function persistTemporaryChatForRecommendedSetup() {
    if (!isCurrentCharacterChatTemporary()) {
        return CHAT_SAVE_RESULT.SAVED;
    }
    return await saveChat({ persistPristine: true });
}

/**
 * Processes the avatar image from the input element, allowing the user to crop it if necessary.
 * @param {HTMLInputElement} input - The input element containing the avatar file.
 * @returns {Promise<void>}
 */
async function read_avatar_load(input) {
    if (input.files && input.files[0]) {
        const file = input.files[0];
        if (!file) {
            return;
        }

        if (selected_button == 'create') {
            create_save.avatar = input.files;
        }

        const isCreateMode = menu_type == 'create';
        const hadUnsavedEdits = hasUnsavedCharacterEdits();
        const previousPreviewSrc = $('#avatar_load_preview').attr('src');

        if (!isCreateMode) {
            const hasCheckout = await ensureSelectedSharedCharacterCheckedOutForAvatarEdit();
            if (!hasCheckout) {
                resetCharacterAvatarInput();
                return;
            }
        }

        crop_data = undefined;
        const fileData = await getBase64Async(file);

        if (!power_user.never_resize_avatars) {
            const dlg = new Popup(translate('Set the crop position of the avatar image'), POPUP_TYPE.CROP, '', { cropImage: fileData });
            const croppedImage = await dlg.show();

            if (!croppedImage) {
                return;
            }

            crop_data = dlg.cropData;
            $('#avatar_load_preview').attr('src', String(croppedImage));
        } else {
            $('#avatar_load_preview').attr('src', fileData);
        }

        if (isCreateMode) {
            return;
        }

        markCharacterEditorDirty();
        await uploadSelectedCharacterAvatar(file, { previousPreviewSrc, hadUnsavedEdits });
    }
}

/**
 * Gets the URL for a thumbnail of a specific type and file.
 * @param {import('../src/endpoints/thumbnails.js').ThumbnailType} type The type of the thumbnail to get
 * @param {string} file The file name or path for which to get the thumbnail URL
 * @param {boolean} [t=false] Whether to add a cache-busting timestamp to the URL
 * @returns {string} The URL for the thumbnail
 */
export function getThumbnailUrl(type, file, t = false) {
    return `/thumbnail?type=${type}&file=${encodeURIComponent(file)}${t ? `&t=${Date.now()}` : ''}`;
}

export function buildAvatarList(block, entities, { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true } = {}) {
    if (empty) {
        block.empty();
    }

    for (const entity of entities) {
        const id = entity.id;

        // Populate the template
        const avatarTemplate = $(`#${templateId} .avatar`).clone();

        let this_avatar = default_avatar;
        if (entity.item.avatar !== undefined && entity.item.avatar != 'none') {
            this_avatar = getThumbnailUrl('avatar', entity.item.avatar);
        }

        avatarTemplate.attr('data-type', entity.type);
        avatarTemplate.attr('data-chid', id);
        avatarTemplate.find('img').attr('src', this_avatar).attr('alt', entity.item.name);
        avatarTemplate.attr('title', t`[Character] ${entity.item.name}\nFile: ${entity.item.avatar}`);
        if (highlightFavs) {
            avatarTemplate.toggleClass('is_fav', entity.item.fav || entity.item.fav == 'true');
            avatarTemplate.find('.ch_fav').val(entity.item.fav);
        }

        // If this is a group, we need to hack slightly. We still want to keep most of the css classes and layout, but use a group avatar instead.
        if (entity.type === 'group') {
            const grpTemplate = getGroupAvatar(entity.item);

            avatarTemplate.addClass(grpTemplate.attr('class'));
            avatarTemplate.empty();
            avatarTemplate.append(grpTemplate.children());
            avatarTemplate.attr({ 'data-grid': id, 'data-chid': null });
            avatarTemplate.attr('title', t`[Group] ${entity.item.name}`);
        }
        else if (entity.type === 'persona') {
            avatarTemplate.attr({ 'data-pid': id, 'data-chid': null });
            avatarTemplate.find('img').attr('src', getThumbnailUrl('persona', entity.item.avatar));
            avatarTemplate.attr('title', t`[Persona] ${entity.item.name}\nFile: ${entity.item.avatar}`);
        }

        if (interactable) {
            avatarTemplate.addClass(INTERACTABLE_CONTROL_CLASS);
            avatarTemplate.toggleClass('character_select', entity.type === 'character');
            avatarTemplate.toggleClass('group_select', entity.type === 'group');
        }

        block.append(avatarTemplate);
    }
}

/**
 * Loads all the data of a shallow character.
 * @param {string|undefined} characterId Array index
 * @returns {Promise<void>} Promise that resolves when the character is unshallowed
 */
export async function unshallowCharacter(characterId) {
    if (characterId === undefined) {
        console.debug('Undefined character cannot be unshallowed');
        return;
    }

    /** @type {import('./scripts/char-data.js').v1CharData} */
    const character = characters[characterId];
    if (!character) {
        console.debug('Character not found:', characterId);
        return;
    }

    // Character is not shallow
    if (!character.shallow) {
        return;
    }

    const avatar = character.avatar;
    if (!avatar) {
        console.debug('Character has no avatar field:', characterId);
        return;
    }

    await getOneCharacter(avatar);
}

export async function getChat() {
    return loadCharacterChat();
}

/** Render an initial load or an already validated replacement. */
async function loadCharacterChat(replacement) {
    //console.log('/api/chats/get -- entered for -- ' + characters[this_chid].name);
    try {
        const initialCount = getInitialChatDisplayCount();
        let response = replacement ?? await fetchChunkedChat({ count: initialCount });
        if (response?.chat_repaired === true) {
            console.warn('Initial chat load repaired SQLite message identities. Refetching chat before render.');
            toastr.info(t`Chat storage was repaired. Reloading the chat.`);
            response = await fetchChunkedChat({ count: initialCount });
            if (response?.chat_repaired === true) {
                throw new Error('Chat identity repair did not settle after reload');
            }
        }
        if (!chunkedPayloadIncludesLatestTail(response)) {
            console.warn('Initial chat payload did not include the latest tail. Refetching latest tail before render.', {
                totalMessages: response?.totalMessages,
                loadedRangeStart: response?.loadedRangeStart,
                loadedRangeEnd: response?.loadedRangeEnd,
            });
            response = await fetchLatestTailForPayload(response, { count: initialCount });
            if (!chunkedPayloadIncludesLatestTail(response)) {
                throw new Error('Latest chat tail could not be loaded');
            }
        }
        // A brand-new chat may not have a file on disk yet. Treat that as a valid empty chat.
        const header = applyChunkedChatPayload(response, { replace: true, currentView: 'tail' });
        if (header === false) {
            return false;
        }
        if (header) {
            if (!replacement || !recovery?.firstSaveFileName) clearTemporaryCharacterChat();
        } else {
            setTemporaryCharacterChat(characters[this_chid]?.chat);
        }
        chat_create_date = header?.create_date ?? humanizedDateTime();
        chat_metadata = header?.chat_metadata ?? {};
        if (!chat_metadata['integrity']) {
            chat_metadata['integrity'] = uuidv4();
        }
        await ensureDeferredLoaderShown({ force: getTotalChatMessages() >= LONG_CHAT_DISPLAY_MIN });
        await waitForLoaderPaint();
        const rendered = await getChatResult();
        if (rendered === false) {
            return false;
        }

        eventSource.emit('chatLoaded', { detail: { id: this_chid, character: characters[this_chid] } });
        void prefetchCurrentChatTailBuffer(getCurrentChatId());

        // Focus on the textarea if not already focused on a visible text input
        setTimeout(function () {
            if ($(document.activeElement).is('input:visible, textarea:visible')) {
                return;
            }
            $('#send_textarea').trigger('click').trigger('focus');
        }, 200);
        return true;
    } catch (error) {
        console.error('Failed to load chat', error);
        toastr.error(t`Could not load this chat.`, t`Chat load failed`);
        return;
    }
}

/**
 * Renders a message into a detached message element for read-only snapshots such as the popout reader.
 * @param {ChatMessage} mes Message object
 * @param {number} messageId Absolute message ID
 * @returns {JQuery<HTMLElement>} Detached rendered message element
 */
export function renderDetachedMessage(mes, messageId) {
    let messageText = mes?.extra?.display_text ?? mes?.mes;
    const momentDate = timestampToMoment(mes?.send_date);
    const timestamp = momentDate.isValid() ? momentDate.format('LL LT') : '';

    let avatarImg = getThumbnailUrl('persona', user_avatar);
    const isSystem = mes?.is_system;
    const isPromptHidden = isPromptHiddenChatMessage(mes);
    const title = mes?.title;

    if (!mes?.is_user) {
        if (mes?.force_avatar) {
            avatarImg = mes.force_avatar;
        } else if (this_chid === undefined) {
            avatarImg = system_avatar;
        } else if (characters[this_chid]?.avatar !== 'none') {
            avatarImg = getThumbnailUrl('avatar', characters[this_chid].avatar);
        } else {
            avatarImg = default_avatar;
        }
    } else if (mes?.force_avatar) {
        avatarImg = mes.force_avatar;
    }

    const sanitizerOverrides = mes?.extra?.uses_system_ui ? { MESSAGE_ALLOW_SYSTEM_UI: true } : {};
    messageText = messageFormatting(
        messageText,
        mes?.name,
        isSystem,
        mes?.is_user,
        messageId,
        sanitizerOverrides,
        false,
    );
    const bias = messageFormatting(mes?.extra?.bias ?? '', '', false, false, -1, {}, false);
    const bookmarkLink = mes?.extra?.bookmark_link ?? '';
    const params = {
        mesId: messageId,
        swipeId: mes?.swipe_id ?? 0,
        characterName: mes?.name,
        isUser: mes?.is_user,
        avatarImg,
        bias,
        isSystem,
        title,
        bookmarkLink,
        forceAvatar: mes?.force_avatar,
        timestamp,
        extra: mes?.extra,
        tokenCount: mes?.extra?.token_count ?? 0,
        type: mes?.extra?.type ?? '',
        isPromptHidden,
        ...formatGenerationTimer(mes?.gen_started, mes?.gen_finished, mes?.extra?.token_count, mes?.extra?.reasoning_duration, mes?.extra?.time_to_first_token),
    };

    const renderedMessage = getMessageFromTemplate(params);
    const messageElement = $(renderedMessage);
    const isSmallSys = mes?.extra?.isSmallSys;

    if (isSmallSys === true) {
        messageElement.addClass('smallSysMes');
    }

    if (Array.isArray(mes?.extra?.tool_invocations)) {
        messageElement.addClass('toolCall');
    }

    messageElement.find('.mes_text').append(messageText);
    appendMediaToMessage(mes, messageElement, SCROLL_BEHAVIOR.NONE);
    addCopyToCodeBlocks(messageElement);

    if (shouldDisplaySwipeCounter(mes, isSystemNotice)) {
        const swipesNum = mes?.swipes?.length;
        const swipeId = (mes?.swipe_id ?? 0) + 1;
        if (swipesNum) {
            messageElement.find('.swipes-counter').text(formatSwipeCounter(swipeId, swipesNum));
        }
    }

    return messageElement;
}

async function getChatResult() {
    name2 = characters[this_chid].name;
    if (getTotalChatMessages() === 0) {
        const message = getFirstMessage();
        if (message.mes) {
            ensureMessageIdentity(message, { generateUuid: uuidv4 });
            ensureSwipeIdentities(message, { generateUuid: uuidv4 });
            const storageMode = chatLoadState.storageMode;
            chat.length = 1;
            chat[0] = message;
            resetChatLoadState();
            chatLoadState.storageMode = storageMode;
            chatLoadState.hasLocalPristineGreeting = true;
            mergeLoadedRange(0, 0);
            chatLoadState.tailStartId = 0;
            chatLoadState.tailEndId = 0;
            chatLoadState.tailCount = 1;
        }
    }
    await loadItemizedPrompts(getCurrentChatId());
    const rendered = await printMessages();
    if (rendered === false) {
        return false;
    }

    await recomputeTimedWorldInfo();
    select_selected_character(this_chid);

    await eventSource.emit(event_types.CHAT_CHANGED, (getCurrentChatId()));

    if (getTotalChatMessages() === 1 && chat[0]) {
        const chat_id = 0;
        await eventSource.emit(event_types.MESSAGE_RECEIVED, chat_id, 'first_message', { pendingSave: chatLoadState.hasLocalPristineGreeting });
        await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, chat_id, 'first_message', { pendingSave: chatLoadState.hasLocalPristineGreeting });
    }

    return true;
}

function getFirstMessage() {
    const firstMes = characters[this_chid]?.first_mes || '';
    const alternateGreetings = characters[this_chid]?.data?.alternate_greetings;

    const message = {
        name: name2,
        is_user: false,
        is_system: false,
        send_date: getMessageTimeStamp(),
        mes: getRegexedString(firstMes, regex_placement.AI_OUTPUT),
        extra: {},
    };

    if (Array.isArray(alternateGreetings) && alternateGreetings.length > 0) {
        const swipes = [message.mes, ...(alternateGreetings.map(greeting => getRegexedString(greeting, regex_placement.AI_OUTPUT)))];

        if (!message.mes) {
            swipes.shift();
            message.mes = swipes[0];
        }

        message['swipe_id'] = 0;
        message['swipes'] = swipes;
        message['swipe_info'] = swipes.map(_ => ({
            send_date: message.send_date,
            gen_started: void 0,
            gen_finished: void 0,
            extra: {},
        }));
    }

    return message;
}

/**
 * Refreshes the first character message for an untouched solo chat.
 * Used when chat rendering inputs change without modifying the character card itself.
 * This mirrors fresh-load greeting generation and does not persist the refreshed message.
 * @returns {Promise<boolean>} Whether the first message was regenerated.
 */
export async function refreshPristineFirstMessage() {
    const shouldRegenerateMessage =
        !selected_group &&
        !chat_metadata['tainted'] &&
        (chat.length === 0 || (chat.length === 1 && !chat[0].is_user && !chat[0].is_system));

    if (!shouldRegenerateMessage) {
        return false;
    }

    const message = getFirstMessage();
    chat.splice(0, chat.length, message);
    const messageId = chat.length - 1;
    await eventSource.emit(event_types.MESSAGE_RECEIVED, messageId, 'first_message', { pendingSave: true });
    await clearChat();
    await printMessages();
    await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, messageId, 'first_message', { pendingSave: true });
    await recomputeTimedWorldInfo();

    return true;
}

export async function openCharacterChat(file_name, { skipClear = false, flushPendingSave = true, replacement } = {}) {
    const character = characters[this_chid];
    const owner = { type: 'character', id: this_chid };
    if (!character || isUnsafeTemporaryChatFileName(file_name)) return;
    if (!isChatSynchronized()) {
        if (skipClear || normalizeTopChatFileName(file_name) === normalizeTopChatFileName(getCurrentChatId())) {
            blockMessageEditNavigation();
            return;
        }
        if (!replacement && !await validateRecoveryChatDestination(owner, file_name)) return;
    }

    await waitUntilCondition(() => !isChatSaving, debounce_timeout.extended, 10);
    const deferredLoader = deferLoader();

    try {
        if (!skipClear) {
            if (isChatSynchronized() && blockMessageEditNavigation()) return false;
            if (!replacement && isChatSynchronized()) {
                replacement = await stageRecoveryChatDestination(owner, file_name, { allowConversion: true });
                if (!replacement) return false;
            }
            if (!await clearChatForNavigation({ flushPendingSave, validateDestination: stage => {
                if (characters[this_chid] !== character) return false;
                if (!stage || replacement) return true;
                return stageRecoveryChatDestination(owner, file_name, { allowConversion: true }).then(payload => {
                    replacement = payload;
                    return Boolean(payload);
                });
            } })) return false;
        } else if (blockMessageEditNavigation()) {
            return;
        }
        discardTemporaryCharacterChat();
        const previousChatFileName = String(characters[this_chid]?.chat || '');
        characters[this_chid]['chat'] = file_name;
        chat.length = 0;
        chat_metadata = {};
        if (replacement) {
            replacement.revisionChatKey = getActiveChatRevisionKey();
            if (!await loadCharacterChat(replacement)) return false;
        } else if (!await getChat()) return false;
        setTemporaryCharacterChatPreviousFileName(previousChatFileName);
        $('#selected_chat_pole').val(file_name);
        if (!isCurrentCharacterChatTemporary()) {
            await updateRemoteChatName(this_chid, file_name);
        }
        return true;
    } finally {
        await deferredLoader.clear();
    }
}

////////// OPTIMZED MAIN API CHANGE FUNCTION ////////////

export function changeMainAPI() {
    const selectedVal = 'openai';

    $('#openai_settings').css('display', 'block');
    $('#openai_api').css('display', 'block');
    $('#range_block_openai').css('display', 'block');
    $('#openai_api-presets').css('display', 'flex');
    $('#common-gen-settings-block').css('display', 'none');
    $('#prompt_cost_block').hide();

    main_api = selectedVal;
    setOnlineStatus('no_connection');
    setupChatCompletionPromptManager(oai_settings);
    forceCharacterEditorTokenize();
    return enforceChatCompletionsOnlyMode();
}

export function setUserName(value, { toastPersonaNameChange = true } = {}) {
    name1 = value;
    if (name1 === undefined || name1 == '')
        name1 = default_user_name;
    console.log(`User name changed to ${name1}`);
    $('#your_name').text(name1);
    if (toastPersonaNameChange && power_user.persona_show_notifications && !isPersonaPanelOpen()) {
        toastr.success(t`Your messages will now be sent as ${name1}`, t`Persona Changed`);
    }
    saveSettingsDebounced();
}

async function doOnboarding(avatarId) {
    const template = $('#onboarding_template .onboarding');
    let userName = await callGenericPopup(template, POPUP_TYPE.INPUT, currentUser?.name || name1, { wider: true, cancelButton: false });

    if (userName) {
        userName = String(userName).replace('\n', ' ');
        setUserName(userName);
        console.log(`Binding persona ${avatarId} to name ${userName}`);
        power_user.personas[avatarId] = userName;
        power_user.persona_descriptions[avatarId] = {
            description: '',
            position: persona_description_positions.IN_PROMPT,
        };
    }
}

function reloadLoop() {
    if (isActiveSessionLocked) return;
    const MAX_RELOADS = 5;
    let reloads = Number(sessionStorage.getItem('reloads') || 0);
    if (reloads < MAX_RELOADS) {
        reloads++;
        sessionStorage.setItem('reloads', String(reloads));
        window.location.reload();
    }
}

//MARK: getSettings()
///////////////////////////////////////////
export async function getSettings() {
    const response = await fetch('/api/settings/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({}),
        cache: 'no-cache',
    });

    if (!response.ok) {
        reloadLoop();
        toastr.error(t`Settings could not be loaded after multiple attempts. Please try again later.`);
        throw new Error('Error getting settings');
    }

    const data = await response.json();
    if (data.result != 'file not find' && data.settings) {
        settings = JSON.parse(data.settings);
        customs = settings.customs && typeof settings.customs === 'object'
            ? settings.customs
            : {
                version: 1,
                generationLocks: {
                    characters: {},
                    groups: {},
                },
            };
        if (settings.username !== undefined && settings.username !== '') {
            name1 = settings.username;
            $('#your_name').text(name1);
        }

        accountStorage.init(settings?.accountStorage);
        toastHistoryStore.initializePersistence(accountStorage);
        await setUserControls(data.enable_accounts);

        // Allow subscribers to mutate settings
        await eventSource.emit(event_types.SETTINGS_LOADED_BEFORE, settings);

        //Load AI model config settings
        amount_gen = settings.amount_gen;
        if (settings.max_context !== undefined)
            max_context = parseInt(settings.max_context);

        swipes = settings.swipes !== undefined ? !!settings.swipes : true;  // enable swipes by default
        $('#swipes-checkbox').prop('checked', swipes); /// swipecode
        refreshSwipeButtons();

        // OpenAI
        loadOpenAISettings(data, settings.oai_settings ?? settings);

        // Load power user settings
        await loadPowerUserSettings(settings, data);
        initEpubSettings();

        // Apply theme toggles from power user settings
        applyPowerUserSettings();

        // Load character tags
        loadTagsSettings(settings);

        // Load background
        loadBackgroundSettings(settings);

        // Load proxy presets
        loadProxyPresets(settings);

        // Allow subscribers to mutate settings
        await eventSource.emit(event_types.SETTINGS_LOADED_AFTER, settings);

        // Set context size after loading power user (may override the max value)
        $('#max_context').val(max_context);
        $('#max_context_counter').val(max_context);

        $('#amount_gen').val(amount_gen);
        $('#amount_gen_counter').val(amount_gen);

        //Load which API we are using
        let didNormalizeMainApi = false;

        if (settings.main_api == undefined) {
            settings.main_api = 'openai';
            didNormalizeMainApi = true;
        }

        if (settings.main_api == 'poe') {
            settings.main_api = 'openai';
            didNormalizeMainApi = true;
        }

        if (settings.main_api !== 'openai') {
            settings.main_api = 'openai';
            didNormalizeMainApi = true;
        }

        main_api = settings.main_api;
        $('#main_api').val(main_api);
        $(`#main_api option[value=${main_api}]`).attr('selected', 'true');
        const didEnforceChatCompletionsOnlyMode = changeMainAPI();
        if (didNormalizeMainApi || didEnforceChatCompletionsOnlyMode) {
            saveSettingsDebounced();
        }

        //Load User's Name and Avatar
        initUserAvatar(settings.user_avatar);
        setPersonaDescription();

        //Load the active character and group
        active_character = settings.active_character;
        active_group = settings.active_group;

        setWorldInfoSettings(settings.world_info_settings ?? settings, data);
        loadStmbSettings(settings);

        selected_button = settings.selected_button;

        if (data.enable_extensions) {
            const enableAutoUpdate = Boolean(data.enable_extensions_auto_update);
            const isVersionChanged = settings.currentVersion !== currentVersion;
            await loadExtensionSettings(settings, isVersionChanged, enableAutoUpdate);
            await eventSource.emit(event_types.EXTENSION_SETTINGS_LOADED);
        }

        loadWorldInfoLocksSettings(settings);

        firstRun = !!settings.firstRun;

        if (firstRun) {
            hideLoader();
            await doOnboarding(user_avatar);
            firstRun = false;
        }
    }
    settingsReady = true;
    await eventSource.emit(event_types.SETTINGS_LOADED);
}

//MARK: saveSettings()
/** Save user settings, returning true only after the server acknowledges the write. */
export async function saveSettings(loopCounter = 0) {
    if (!settingsReady) {
        console.warn('Settings not ready, scheduling another save');
        saveSettingsDebounced();
        return false;
    }

    const MAX_RETRIES = 3;
    if (TempResponseLength.isCustomized()) {
        if (loopCounter < MAX_RETRIES) {
            console.warn('Response length is currently being overridden, scheduling another save');
            saveSettingsDebounced(++loopCounter);
            return false;
        }
        console.error('Response length is currently being overridden, but the save loop has reached the maximum number of retries');
        TempResponseLength.restoreAll();
    }

    normalizeLongChatHandlingSettings(power_user);

    const payload = {
        firstRun: firstRun,
        accountStorage: accountStorage.getState(),
        currentVersion: currentVersion,
        username: name1,
        active_character: active_character,
        active_group: active_group,
        user_avatar: user_avatar,
        amount_gen: amount_gen,
        max_context: max_context,
        main_api: main_api,
        world_info_settings: getWorldInfoSettings(),
        stmb_settings: getStmbSettings(),
        swipes: swipes,
        power_user: power_user,
        extension_settings: extension_settings,
        tags: tags,
        tag_map: tag_map,
        oai_settings: oai_settings,
        customs: customs,
        background: background_settings,
        proxies: proxies,
        selected_proxy: selected_proxy,
    };

    try {
        const result = await fetch('/api/settings/save', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(payload),
            cache: 'no-cache',
        });

        if (!result.ok) {
            throw new Error(`Failed to save settings: ${result.statusText}`);
        }

        settings = payload;
        await eventSource.emit(event_types.SETTINGS_UPDATED);
        return true;
    } catch (error) {
        console.error('Error saving settings:', error);
        toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Settings could not be saved`);
        return false;
    }
}

/**
 * Sets the generation parameters from a preset object.
 * @param {{ genamt?: number, max_length?: number }} preset Preset object
 */
export function setGenerationParamsFromPreset(preset) {
    const needsUnlock = (preset.max_length ?? max_context) > MAX_CONTEXT_DEFAULT || (preset.genamt ?? amount_gen) > MAX_RESPONSE_DEFAULT;
    $('#max_context_unlocked').prop('checked', needsUnlock).trigger('change');

    if (preset.genamt !== undefined) {
        amount_gen = preset.genamt;
        $('#amount_gen').val(amount_gen);
        $('#amount_gen_counter').val(amount_gen);
    }

    if (preset.max_length !== undefined) {
        max_context = preset.max_length;
        $('#max_context').val(max_context);
        $('#max_context_counter').val(max_context);
    }
}

function normalizeMessageEditText(mes, text) {
    let regexPlacement;
    if (mes.is_user) {
        regexPlacement = regex_placement.USER_INPUT;
    } else if (mes.extra?.type === 'narrator') {
        regexPlacement = regex_placement.SLASH_COMMAND;
    } else {
        regexPlacement = regex_placement.AI_OUTPUT;
    }

    // Ignore character override if sent as system
    text = getRegexedString(
        text,
        regexPlacement,
        {
            characterOverride: mes.extra?.type === 'narrator' ? undefined : mes.name,
            isEdit: true,
        },
    );


    if (power_user.trim_spaces) {
        text = text.trim();
    }

    const bias = substituteParams(extractMessageBias(text));
    text = substituteParams(text);
    if (bias) {
        text = removeMacros(text);
    }

    return { text, bias };
}

// Common code for message editor done and auto-save
function updateMessage(div) {
    const mesBlock = div.closest('.mes_block');
    let text = mesBlock.find('.edit_textarea').val()
        ?? mesBlock.find('.mes_text').text();
    const target = resolveActiveMessageEditSession();
    if (!target.ok) {
        throw new Error(`Message edit target validation failed: ${target.reason}`);
    }
    assertOrdinaryMessageEditSwipeState(target);
    const mes = target.message;
    const normalized = normalizeMessageEditText(mes, text);

    text = normalized.text;
    const bias = normalized.bias;

    // editing old messages
    if (!mes.extra) {
        mes.extra = {};
    }

    if (mes.is_system || mes.is_user || mes.extra.type === system_message_types.NARRATOR) {
        mes.extra.bias = bias ?? null;
    } else {
        mes.extra.bias = null;
    }

    const ordinaryTextEdit = true;
    if (target.session.fieldType === 'swipe_text' && target.swipeIndex !== null) {
        const selectedSwipeInfo = mes.swipe_info[target.swipeIndex];
        const selectedSwipeUuid = selectedSwipeInfo[AIKOBOTS_SWIPE_UUID_KEY];
        mes.swipes[target.swipeIndex] = text;
        selectedSwipeInfo.send_date = mes.send_date;
        selectedSwipeInfo.gen_started = mes.gen_started;
        selectedSwipeInfo.gen_finished = mes.gen_finished;
        selectedSwipeInfo.extra = synchronizeSwipeInfoExtra(selectedSwipeInfo.extra, { bias: mes.extra.bias });
        selectedSwipeInfo[AIKOBOTS_SWIPE_UUID_KEY] = selectedSwipeUuid;

        mes.swipe_id = target.swipeIndex;
        mes.mes = mes.swipes[target.swipeIndex];
        mes.send_date = selectedSwipeInfo.send_date;
        mes.gen_started = selectedSwipeInfo.gen_started;
        mes.gen_finished = selectedSwipeInfo.gen_finished;
    } else {
        mes.mes = text;
    }

    const swipeValidation = validateMessageSwipeState(mes);
    if (!swipeValidation.ok) {
        throw new Error(`Message swipe validation failed after edit: ${swipeValidation.reason}`);
    }

    chat_metadata['tainted'] = true;

    return {
        mesBlock,
        text,
        mes,
        bias,
        messageId: target.index,
        ordinaryTextEdit,
        selectedSwipeUuid: target.session.swipeUuid,
    };
}

function openMessageDelete(fromSlashCommand) {
    if (blockIfEditing('deleting messages')) {
        return;
    }
    hideSwipeButtons();
    if (fromSlashCommand || (!is_send_press) || (selected_group && !is_group_generating)) {
        $('#dialogue_del_mes').css('display', 'block');
        $('#send_form').css('display', 'none');
        $('.del_checkbox').each(function () {
            $(this).css('display', 'grid');
            $(this).parent().children('.for_checkbox').css('display', 'none');
        });
    } else {
        console.debug(`
            ERR -- could not enter del mode
            this_chid: ${this_chid}
            is_send_press: ${is_send_press}
            selected_group: ${selected_group}
            is_group_generating: ${is_group_generating}`);
    }
    this_del_mes = -1;
    is_delete_mode = true;
}

const SQLITE_AUTO_EDIT_SAVE_DELAY = 500;
let sqliteMessageUpdateSaveQueue = Promise.resolve();
let pendingMessageUpdates = 0;
let sqliteAutoEditSaveTimer = null;
let pendingSqliteAutoEditMessage = null;

async function waitForSqliteMessageUpdateSaveQueue() {
    await sqliteMessageUpdateSaveQueue;
}

/**
 * Persists any delayed SQLite message edit before another revisioned mutation runs.
 * @returns {Promise<string>} A CHAT_SAVE_RESULT value for the flushed edit, or SAVED when nothing was pending.
 */
async function flushPendingSqliteMessageUpdateSave() {
    await waitForSqliteMessageUpdateSaveQueue();

    if (!sqliteAutoEditSaveTimer) {
        return CHAT_SAVE_RESULT.SAVED;
    }

    clearTimeout(sqliteAutoEditSaveTimer);
    sqliteAutoEditSaveTimer = null;
    const pendingEdit = pendingSqliteAutoEditMessage;
    pendingSqliteAutoEditMessage = null;

    if (!pendingEdit?.message) {
        return CHAT_SAVE_RESULT.SAVED;
    }

    const saveResult = await savePendingSqliteEdit(pendingEdit);
    await waitForSqliteMessageUpdateSaveQueue();
    return saveResult;
}

function cancelPendingSqliteAutoEditSave() {
    if (sqliteAutoEditSaveTimer) {
        clearTimeout(sqliteAutoEditSaveTimer);
        sqliteAutoEditSaveTimer = null;
    }
    pendingSqliteAutoEditMessage = null;
}

/** Coalesce drafts only when they belong to the same message. */
export function scheduleSqliteAutoEditSave(message, editContext = {}) {
    const previous = pendingSqliteAutoEditMessage;
    if (previous && previous.message !== message) {
        cancelPendingSqliteAutoEditSave();
        void savePendingSqliteEdit(previous);
    } else if (previous?.ordinaryTextEdit) {
        editContext = { ordinaryTextEdit: true, selectedSwipeUuid: previous.selectedSwipeUuid };
    }
    pendingSqliteAutoEditMessage = {
        message,
        ...editContext,
        chatIdentity: captureMessageEditChatIdentity(),
        // Quiet generation and generation startup can overlap an edit to an already stored message.
        current: previous?.message === message ? previous.current : captureMessageTarget(chat.indexOf(message), message, { persistedReply: true }),
    };
    if (sqliteAutoEditSaveTimer) {
        clearTimeout(sqliteAutoEditSaveTimer);
    }

    sqliteAutoEditSaveTimer = setTimeout(() => {
        sqliteAutoEditSaveTimer = null;
        const pendingEdit = pendingSqliteAutoEditMessage;
        pendingSqliteAutoEditMessage = null;
        void savePendingSqliteEdit(pendingEdit);
    }, SQLITE_AUTO_EDIT_SAVE_DELAY);
}

/** Keep the draft available if an automatic write fails. */
async function savePendingSqliteEdit(pendingEdit) {
    let saveResult = CHAT_SAVE_RESULT.FAILED;
    if (pendingEdit.current()) {
        try {
            saveResult = await saveMessageUpdateByUuid(pendingEdit.message, pendingEdit);
        } catch {
            saveResult = CHAT_SAVE_RESULT.FAILED;
        }
    }
    if (saveResult !== CHAT_SAVE_RESULT.SAVED
        && deferAuthoritativeReloadAfterMessageEdit(pendingEdit?.chatIdentity ?? null)) {
        toastr.warning(t`The automatic message save failed. Your edit is still open; retry it, or cancel to reload the saved message.`);
    }
    return saveResult;
}

function messageEditAuto(div) {
    let updateResult;
    try {
        updateResult = updateMessage(div);
    } catch (error) {
        console.warn(error);
        return;
    }

    const { mesBlock, text, mes, bias, messageId, ordinaryTextEdit, selectedSwipeUuid } = updateResult;

    mesBlock.find('.mes_text').val('');
    mesBlock.find('.mes_text').val(messageFormatting(
        text,
        this_edit_mes_chname,
        mes.is_system,
        mes.is_user,
        messageId,
        {},
        false,
    ));
    mesBlock.find('.mes_bias').empty();
    mesBlock.find('.mes_bias').append(messageFormatting(bias, '', false, false, -1, {}, false));
    if (currentChatFileNameLooksSqlite()) {
        scheduleSqliteAutoEditSave(mes, { ordinaryTextEdit, selectedSwipeUuid });
    } else {
        saveChatDebounced();
    }
}

/**
 * Allows only targeted SQLite edits that cannot collide with the active tail generation.
 * @param {number} messageId Message ID to edit.
 * @returns {boolean} True if the edit can proceed while generation is active.
 */
function canEditMessageDuringGeneration(messageId) {
    const normalizedMessageId = Number(messageId);
    if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0) {
        return false;
    }

    if (!currentChatFileNameLooksSqlite() || !isChatMessageLoaded(normalizedMessageId)) {
        return false;
    }

    if (normalizedMessageId >= chat.length - 1) {
        return false;
    }

    const message = chat[normalizedMessageId];
    return isValidAikobotsUuid(message?.[AIKOBOTS_MESSAGE_UUID_KEY]);
}

/**
 * Create the message edit UI.
 * @param {number} editMessageId The ID of the message to edit
 */
export async function messageEdit(editMessageId) {
    if (messageEditSaveInFlight) {
        toastr.warning(t`Wait for the current message edit to finish saving.`);
        return;
    }

    const isGenerationActive = isGenerating();
    if (isGenerationActive && !canEditMessageDuringGeneration(editMessageId)) {
        toastr.warning(t`Wait for generation to finish before editing messages.`);
        return;
    }

    if (!await ensureMessageEditable(editMessageId, 'edit this message')) {
        return;
    }

    if (!isGenerationActive) {
        normalizeActiveChatIdentities();
    }

    const editMessage = chat[editMessageId];
    if (!editMessage) {
        console.warn(`Message with id ${editMessageId} not found in chat array.`);
        return;
    }

    const messageElement = chatElement.find(`.mes[mesid="${editMessageId}"]`);
    if (messageElement.length === 0) {
        console.warn(`Message element with id ${editMessageId} not found in DOM.`);
        return;
    }

    this_edit_mes_id = editMessageId;
    this_edit_mes_chname = editMessage.name || (editMessage.is_user ? name1 : name2);
    createMessageEditSession(editMessageId);

    const hideCounters = editMessageId < chat.length - 1;
    hideSwipeButtons({ hideCounters });

    const chatScrollPosition = chatElement.scrollTop();
    const messageBlock = messageElement.find('.mes_block');
    const messageText = messageBlock.find('.mes_text');

    messageText.empty();
    messageBlock.find('.mes_buttons').css('display', 'none');
    messageBlock.find('.mes_edit_buttons').css('display', 'inline-flex');

    // Also edit reasoning, if it exists
    const reasoningEdit = messageBlock.find('.mes_reasoning_edit:visible');
    if (reasoningEdit.length > 0) {
        reasoningEdit.trigger('click');
    }

    const editTextArea = document.createElement('textarea');
    editTextArea.id = 'curEditTextarea';
    editTextArea.className = 'edit_textarea mdHotkeys';
    messageText.append(editTextArea);

    const text = trimSpaces(editMessage.mes || '');
    const $editTextArea = $(editTextArea);
    $editTextArea.val(text);

    const cssAutofit = CSS.supports('field-sizing', 'content');
    if (!cssAutofit) {
        $editTextArea.height(0);
        $editTextArea.height(editTextArea.scrollHeight);
    }

    editTextArea.focus({ preventScroll: true });

    // Sets the cursor at the end of the text
    editTextArea.setSelectionRange(text.length, text.length);

    chatElement.scrollTop(chatScrollPosition);

    updateEditArrowClasses();
}

/**
 * Close the open message editor.
 * This deletes the user's unsaved changes.
 * @param {number} [messageId=this_edit_mes_id]
 */
async function messageEditCancel(messageId = this_edit_mes_id) {
    const clickedMessage = this?.classList?.contains('mes_edit_cancel')
        ? $(this).closest('.mes')
        : $();
    const clickedMessageId = Number(clickedMessage.attr('mesid'));
    const target = activeMessageEditSession ? resolveActiveMessageEditSession() : { ok: false };
    const requestedMessageId = Number(messageId);
    messageId = target.ok ? target.index : requestedMessageId;
    if (!Number.isInteger(messageId)) {
        messageId = clickedMessageId;
    }
    if (!chat[messageId]) {
        this_edit_mes_id = undefined;
        clearActiveMessageEditSession();
        showSwipeButtons();
        await finishMessageEditProtection();
        return;
    }

    let text = chat[messageId]['mes'];
    const textChanged = target.ok && target.session.originalText !== text;
    let thisMesDiv;
    // If this is the button then select it's parent. Otherwise, select by messageId.
    if (clickedMessage.length > 0) {
        thisMesDiv = clickedMessage;
    } else {
        thisMesDiv = chatElement.children().filter(`[mesid="${messageId}"]`);
    }

    const thisMesBlock = thisMesDiv.find('.mes_block');
    thisMesBlock.find('.mes_text').empty();
    thisMesDiv.find('.mes_edit_buttons').css('display', 'none');
    thisMesBlock.find('.mes_buttons').css('display', '');
    thisMesBlock.find('.mes_text')
        .append(messageFormatting(
            text,
            this_edit_mes_chname,
            chat[messageId].is_system,
            chat[messageId].is_user,
            messageId,
            {},
            false,
        ));
    appendMediaToMessage(chat[messageId], thisMesDiv, SCROLL_BEHAVIOR.NONE);
    addCopyToCodeBlocks(thisMesDiv);

    const reasoningEditCancel = thisMesBlock.find('.mes_reasoning_edit_cancel:visible');
    if (reasoningEditCancel.length > 0) {
        reasoningEditCancel.trigger('click');
    }

    if (this_edit_mes_id >= 0 && messageId != this_edit_mes_id) {
        console.warn(`The message editor was closed on message #${messageId} while #${this_edit_mes_id} is being edited.`);
    }
    this_edit_mes_id = undefined;
    clearActiveMessageEditSession();
    showSwipeButtons();
    await eventSource.emit(event_types.MESSAGE_UPDATED, messageId, { textChanged });
    await finishMessageEditProtection();
}

/**
 * Swaps chat[sourceId] with chat[targetId]. They must be adjacent.
 * @param {number} sourceId Index of the message to move
 * @param {number} targetId Index of the target message
 * @returns {Promise<boolean>} True if the messages were moved, false otherwise
 */
async function messageEditMove(sourceId, targetId) {
    const resolved = resolveActiveMessageEditSession();
    if (!resolved.ok) {
        warnStaleMessageEdit();
        return false;
    }

    const direction = Number(targetId) > Number(sourceId) ? 1 : -1;
    sourceId = resolved.index;
    targetId = sourceId + direction;

    if (!await ensureMessageEditable(sourceId, 'reorder this message') || !await ensureMessageEditable(targetId, 'reorder this message')) {
        return false;
    }

    if (is_send_press) {
        console.warn(`The message #${sourceId} was not moved to #${targetId} because a generation is in progress.`);
        return false;
    }

    if (Math.abs(sourceId - targetId) !== 1) {
        console.error(`Message #${sourceId} and #${targetId} are not adjacent.`);
        return false;
    }

    const targetMessageDiv = chatElement.find(`.mes[mesid="${targetId}"]`);
    const sourceMessageDiv = chatElement.find(`.mes[mesid="${sourceId}"]`);
    const rekeys = [];

    if (sourceMessageDiv.length === 0 || targetMessageDiv.length === 0) {
        console.error(`Message #${sourceId} or #${targetId} were not found.`);
        return false;
    }

    if (currentChatFileNameLooksSqlite()) {
        const sourceMessageUuid = chat[sourceId]?.[AIKOBOTS_MESSAGE_UUID_KEY];
        const targetMessageUuid = chat[targetId]?.[AIKOBOTS_MESSAGE_UUID_KEY];
        const saveResult = await saveSqliteMessageMoveByUuid(sourceMessageUuid, targetMessageUuid);
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            return false;
        }
    }

    if (sourceId <= targetId) {
        sourceMessageDiv.insertAfter(targetMessageDiv);
    }
    else {
        sourceMessageDiv.insertBefore(targetMessageDiv);
    }

    //Swap Ids.
    targetMessageDiv.attr('mesid', sourceId);
    sourceMessageDiv.attr('mesid', targetId);

    // Swap chat array entries.
    [chat[sourceId], chat[targetId]] = [chat[targetId], chat[sourceId]];
    const remapTimedWorldInfoIndex = createSwapMessageIndexMapper(sourceId, targetId);
    rekeyMessagePromptSnapshotKeys(chat[sourceId], sourceId, rekeys, { remapTimedWorldInfoIndex });
    rekeyMessagePromptSnapshotKeys(chat[targetId], targetId, rekeys, { remapTimedWorldInfoIndex });

    // Update edited message id
    if (this_edit_mes_id === sourceId) {
        this_edit_mes_id = targetId;
    }

    updateViewMessageIds();
    await syncLatestPromptInspectorAfterMessageMove(sourceId, targetId);
    await maintainPromptSnapshotKeys({ rekeys });
    await recomputeTimedWorldInfo();
    if (!currentChatFileNameLooksSqlite()) {
        await saveChatConditional();
    }
    return true;
}

async function cloneEditedMessage() {
    if (!isChatSynchronized()) return;
    if (is_delete_mode || isGenerating()) {
        toastr.warning(t`Wait for the current operation to finish before cloning messages.`);
        return;
    }

    const target = resolveActiveMessageEditSession();
    if (!target.ok) {
        warnStaleMessageEdit();
        return;
    }

    if (!isChatMessageLoaded(target.index)) {
        toastr.warning(t`Load this message before cloning it.`);
        return;
    }
    const debugClones = false;
    if (debugClones) {console.log(JSON.stringify(target, null, 4));}
    const messageElement = chatElement.find(`.mes[mesid="${target.index}"]`);
    if (debugClones) {console.log(JSON.stringify(messageElement, null, 4));}
    const editText = messageElement.find('.edit_textarea').val() ?? target.message?.mes ?? '';
    const { text, bias } = normalizeMessageEditText(target.message, editText);

    // 1. Fetch the source message object chat[target.index]
    const sourceMessage = chat[target.index];

    // 2. Compute the clone's order_index
    const sourceOrderIndex = typeof sourceMessage.order_index === 'number' ? sourceMessage.order_index : target.index;
    const nextMessage = chat[target.index + 1];
    let cloneOrderIndex;
    if (nextMessage) {
        const nextOrderIndex = typeof nextMessage.order_index === 'number' ? nextMessage.order_index : (target.index + 1);
        cloneOrderIndex = (sourceOrderIndex + nextOrderIndex) / 2;
    } else {
        cloneOrderIndex = sourceOrderIndex + 1;
    }

    // 3. Create the cloned message object using cloneMessageWithNewIdentity
    const clone = cloneMessageWithNewIdentity(sourceMessage, { generateUuid: uuidv4 });

    // 4. Apply the edited text and bias overrides to the clone
    clone.extra ??= {};
    clone.extra.bias = bias ?? null;
    if (Array.isArray(clone.swipes) && Array.isArray(clone.swipe_info)) {
        const cloneSwipeId = Number(clone.swipe_id);
        const cloneSwipeInfo = clone.swipe_info[cloneSwipeId];
        if (Number.isInteger(cloneSwipeId) && cloneSwipeId >= 0 && cloneSwipeId < clone.swipes.length && cloneSwipeInfo) {
            const cloneSwipeUuid = cloneSwipeInfo[AIKOBOTS_SWIPE_UUID_KEY];
            clone.swipes[cloneSwipeId] = text;
            cloneSwipeInfo.send_date = clone.send_date;
            cloneSwipeInfo.gen_started = clone.gen_started;
            cloneSwipeInfo.gen_finished = clone.gen_finished;
            cloneSwipeInfo.extra = synchronizeSwipeInfoExtra(cloneSwipeInfo.extra, { bias: clone.extra.bias });
            cloneSwipeInfo[AIKOBOTS_SWIPE_UUID_KEY] = cloneSwipeUuid;
            clone.mes = clone.swipes[cloneSwipeId];
        } else {
            clone.mes = text;
        }
    } else {
        clone.mes = text;
    }
    clone.order_index = cloneOrderIndex;

    // 5. Close the active message editor session using closeMessageEditor()
    await closeMessageEditor();

    // 6. Insert the clone into the local chat array at target.index + 1
    const insertAt = target.index + 1;
    chat.splice(insertAt, 0, clone);
    remapLoadedRangesAfterMessageInsertion(insertAt);
    syncPartialChatRangeStateAfterMutation();

    // 7. Render the clone and insert it into the DOM immediately after the original message element
    addOneMessage(clone, { scroll: false, forceId: insertAt, insertAfter: target.index, showSwipes: false, refreshGaps: false });

    // 8. Re-index all subsequent message DOM elements' attributes and labels
    const startIndex = getFirstDisplayedMessageId();
    updateViewMessageIds(startIndex);

    // 9. Run the client-side prompt snapshot key rekeying and timed world info recomputation
    const rekeys = [];
    const remapTimedWorldInfoIndex = createInsertMessageIndexMapper(insertAt);
    for (let messageIndex = chat.length - 1; messageIndex > insertAt; messageIndex--) {
        rekeyMessagePromptSnapshotKeys(chat[messageIndex], messageIndex, rekeys, { remapTimedWorldInfoIndex });
    }
    await syncLatestPromptInspectorAfterMessageInsertion(insertAt);
    await maintainPromptSnapshotKeys({ rekeys });
    await recomputeTimedWorldInfo();


    const endpoint = selected_group ? '/api/chats/group/message/clone' : '/api/chats/message/clone';
    const currentChatDetails = selected_group ? null : getCurrentChatDetails();
    const body = selected_group
        ? {
            id: getCurrentChatId(),
            message_id: target.index,
            message_uuid: target.session.messageUuid,
            text_override: text,
            bias_override: bias ?? null,
            save_session_id: getChatSaveSessionId(),
            display_count: getConfiguredLongChatDisplayCount(),
        }
        : {
            ch_name: currentChatDetails?.characterName ?? characters[this_chid]?.name,
            file_name: currentChatDetails?.fileName ?? characters[this_chid]?.chat,
            avatar_url: currentChatDetails?.avatarUrl ?? characters[this_chid]?.avatar,
            message_id: target.index,
            message_uuid: target.session.messageUuid,
            text_override: text,
            bias_override: bias ?? null,
            base_revision: getChatSaveRevision(),
            save_session_id: getChatSaveSessionId(),
            display_count: getConfiguredLongChatDisplayCount(),
        };
    if (debugClones) {console.log(JSON.stringify(body, null, 4));}

    async function rollbackClone(insertedId) {
        if (chat[insertedId] === clone) {
            chat.splice(insertedId, 1);
        }
        chatElement.find(`.mes[mesid="${insertedId}"]`).remove();
        updateViewMessageIds(getFirstDisplayedMessageId());
        try {
            await reloadCurrentChat();
        } finally {
            const originalId = chat.findIndex(message => message?.[AIKOBOTS_MESSAGE_UUID_KEY] === target.session.messageUuid);
            if (originalId >= 0) {
                await messageEdit(originalId);
                chatElement.find(`.mes[mesid="${originalId}"] .edit_textarea`).val(editText).trigger('input');
            }
        }
    }

    try {
        const { outcome, response, responseData: payload, errorData } = await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId }) => ({
            url: endpoint,
            body: {
                ...body,
                base_revision: baseRevision,
                operation_id: operationId,
            },
        }));

        if (outcome === 'rejected') {
            // Recovery blocks reopening the editor, so keep its unnormalized text before rollback.
            protectMutation('clone', editText);
            await rollbackClone(insertAt);
        }
        if (outcome !== 'saved' && outcome !== 'failed') return;
        if (!response.ok) {
            if (errorData?.error === 'stale_revision') {
                warnStaleChatSave(errorData);
                await rollbackClone(insertAt);
                return;
            }

            if (errorData?.error === 'chat_repaired') {
                await rollbackClone(insertAt);
                await reloadCurrentChatAfterServerRepair(errorData);
                return;
            }

            toastr.error(errorData?.message || t`Message clone failed.`);
            await rollbackClone(insertAt);
            return;
        }

        if (payload?.duplicate_operation) {
            await reloadCurrentChat();
            return;
        }
        setLatestItemizedPrompt(null);
        await saveItemizedPrompts(getCurrentChatId());

        const nextView = Number(payload?.loadedRangeEnd) === Number(payload?.totalMessages) - 1 ? 'tail' : 'history';
        if (!matchesChatRevision(payload)) {
            requireChatRecovery('changed');
            return;
        }
        applyChunkedChatPayload(payload, { replace: true, currentView: nextView });
        const renderStart = Number.isInteger(payload?.loadedRangeStart) ? payload.loadedRangeStart : payload.inserted_message_id;
        const renderCount = Array.isArray(payload?.messages) && payload.messages.length > 0
            ? payload.messages.length
            : getConfiguredLongChatDisplayCount();
        await renderMessageWindow(renderStart, renderCount);
        const clonedMessage = await jumpToMessageWindow(payload.inserted_message_id, renderCount);
        if (clonedMessage?.length) {
            flashHighlight(clonedMessage);
        }
    } catch (err) {
        console.error('Clone failed:', err);
        toastr.error(t`Network error: Message clone failed.`);
        await rollbackClone(insertAt);
    }
}

/** Mirror only the changed fields already stored with the selected swipe. */
export function syncSelectedSwipeFields(message, fields) {
    const extra = message.swipe_info?.[message.swipe_id]?.extra;
    if (!extra || extra === message.extra) return;
    for (const field of fields) {
        if (!Object.hasOwn(extra, field)) continue;
        if (message.extra && Object.hasOwn(message.extra, field)) extra[field] = structuredClone(message.extra[field]);
        else delete extra[field];
    }
}

/** Capture the exact message and selected swipe before an asynchronous operation. */
export function captureMessageTarget(messageId, message, { pendingSave = false, persistedReply = false } = {}) {
    const key = getActiveChatRevisionKey();
    const uuid = message?.[AIKOBOTS_MESSAGE_UUID_KEY];
    const swipe = message?.swipe_id;
    const swipeUuid = message?.swipe_info?.[swipe]?.[AIKOBOTS_SWIPE_UUID_KEY];
    const writable = pendingSave || canUpdateStoredMessage(messageId, message, persistedReply);
    return () => writable && Boolean(message) && key === getActiveChatRevisionKey() && chat[messageId] === message
        && message[AIKOBOTS_MESSAGE_UUID_KEY] === uuid && message.swipe_id === swipe
        && message.swipe_info?.[swipe]?.[AIKOBOTS_SWIPE_UUID_KEY] === swipeUuid && isChatSynchronized()
        && (pendingSave || canUpdateStoredMessage(messageId, message, persistedReply));
}

/** Check admission before changing a stored message or submitting an update. */
export function canUpdateStoredMessage(messageId, message, persistedReply = false) {
    if (!message || chat[messageId] !== message || !isChatSynchronized()) return false;
    if (!currentChatFileNameLooksSqlite()) return false;
    const uuid = message[AIKOBOTS_MESSAGE_UUID_KEY];
    if (!isChatMessageLoaded(messageId) || !isValidAikobotsUuid(uuid)
        || chatLoadState.parkedStreamKey || chatLoadState.hasLocalPristineGreeting
        || pendingStreamingSqliteMutation?.messageUuid === uuid
        || (!persistedReply && isGenerating() && Number(messageId) === chat.length - 1)) return false;
    const swipe = validateMessageSwipeState(message);
    if (!swipe.ok || swipe.ambiguousConflicts.length) return false;
    if (message.swipes && !isValidAikobotsUuid(swipe.selectedSwipeUuid)) return false;
    return findMessageByAikobotsUuid(chat, uuid).message === message;
}

/**
 * Apply an optimistic extension update and capture just the fields it owns.
 * Update captions in place to preserve hydrated URL accessors and pending media backfills.
 * @returns {function(): boolean} Undo the change if it still belongs to this swipe.
 */
export function applyMessageExtensionChange(message, fields, { text = message.mes, attachment, caption } = {}) {
    const { swipe_id: index, swipes, extra: originalExtra } = message;
    const swipe = message.swipe_info?.[index];
    const swipeUuid = swipe?.[AIKOBOTS_SWIPE_UUID_KEY];
    const swipeExtra = swipe?.extra;
    const hadExtra = Object.hasOwn(message, 'extra');
    const extra = (message.extra ??= {});
    const previousText = message.mes;
    const updateSwipeText = text !== previousText && Array.isArray(swipes) && swipes[index] === previousText;
    const keys = Object.keys(fields);
    const previous = [];
    function remember(target, key) {
        previous.push({ target, key, owned: Object.hasOwn(target, key), value: target[key] });
    }
    if (attachment) {
        for (const key of Object.keys(caption)) remember(attachment, key);
        Object.assign(attachment, caption);
    }
    for (const key of keys) {
        remember(extra, key);
        if (swipeExtra && swipeExtra !== extra && Object.hasOwn(swipeExtra, key)) remember(swipeExtra, key);
        if (fields[key] === undefined) delete extra[key];
        else extra[key] = fields[key];
    }
    syncSelectedSwipeFields(message, keys);
    if (text !== previousText) message.mes = text;
    if (updateSwipeText) swipes[index] = text;
    for (const field of previous) {
        field.applied = field.target[field.key];
        if (Array.isArray(field.applied)) field.items = field.applied.slice();
    }

    return () => {
        if (message.extra !== extra || message.swipe_id !== index || message.swipe_info?.[index] !== swipe
            || swipe?.[AIKOBOTS_SWIPE_UUID_KEY] !== swipeUuid || swipe?.extra !== swipeExtra || message.mes !== text
            || (updateSwipeText && (message.swipes !== swipes || swipes[index] !== text))) return false;
        for (const { target, key, applied, items } of previous) {
            if (target[key] !== applied || (items && !arraysEqual(items, applied))) return false;
        }
        for (const { target, key, owned, value } of previous) {
            if (owned) target[key] = value;
            else delete target[key];
        }
        if (originalExtra == null && !Object.keys(extra).length) {
            if (hadExtra) message.extra = originalExtra;
            else delete message.extra;
        }
        if (text !== previousText) message.mes = previousText;
        if (updateSwipeText) swipes[index] = previousText;
        return true;
    };
}

/** Roll back failed extension changes in reverse order, preserving queued and uncertain saves. */
export async function saveMessageExtensionChanges(messageId, message, changes, options) {
    const key = getActiveChatRevisionKey();
    const uuid = message[AIKOBOTS_MESSAGE_UUID_KEY];
    const result = await saveSingleMessageMutation(messageId, message, options);
    if (result !== CHAT_SAVE_RESULT.FAILED || key !== getActiveChatRevisionKey()
        || chat[messageId] !== message || message[AIKOBOTS_MESSAGE_UUID_KEY] !== uuid) return result;
    const pending = recovery?.pendingRequest?.requestBody;
    if (pending && (!pending.message_uuid || pending.message_uuid === uuid)) return result;
    let restored = false;
    for (const undo of changes.toReversed()) {
        if (undo && undo()) restored = true;
    }
    if (restored && !(activeMessageEditSession && activeMessageEditSession.messageUuid === uuid)) {
        updateMessageBlock(Number(messageId), message);
    }
    return result;
}

/** Persist one existing message through the active storage backend. */
export async function saveSingleMessageMutation(messageId, message, { persistedReply = false } = {}) {
    if (!canUpdateStoredMessage(messageId, message, persistedReply)) {
        toastr.warning(t`Message update failed.`);
        return CHAT_SAVE_RESULT.FAILED;
    }
    const key = getActiveChatRevisionKey();
    const edit = pendingSqliteAutoEditMessage?.message === message ? pendingSqliteAutoEditMessage : undefined;
    if (edit) cancelPendingSqliteAutoEditSave();
    const result = await saveMessageUpdateByUuid(message, edit).catch(() => CHAT_SAVE_RESULT.FAILED);
    if (result !== CHAT_SAVE_RESULT.SAVED && key === getActiveChatRevisionKey() && chat[messageId] === message) {
        if (isChatSynchronized()) requireChatRecovery('rejected');
        protectMutation('update', message.mes);
    }
    return result;
}

async function saveMessageUpdateByUuid(message, { ordinaryTextEdit = false, selectedSwipeUuid = null, generationReply = false } = {}) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const swipeValidation = validateMessageSwipeState(message);
    if (!swipeValidation.ok) {
        console.error('Refusing to save an inconsistent message swipe state.', {
            messageUuid: message?.[AIKOBOTS_MESSAGE_UUID_KEY] ?? null,
            reason: swipeValidation.reason,
            fatalMismatches: swipeValidation.fatalMismatches,
        });
        toastr.error(t`Message update was blocked because its swipe data became inconsistent.`);
        return CHAT_SAVE_RESULT.FAILED;
    }

    const messageUuid = message[AIKOBOTS_MESSAGE_UUID_KEY];
    if (!isValidAikobotsUuid(messageUuid)) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const revisionKey = getActiveChatRevisionKey();
    const snapshot = structuredClone(message);
    const saveMessage = () => {
        if (revisionKey !== getActiveChatRevisionKey() || findMessageByAikobotsUuid(chat, messageUuid).message !== message) {
            return CHAT_SAVE_RESULT.FAILED;
        }
        return saveSqliteChatMutation('update', {
            message_uuid: messageUuid,
            message: snapshot,
            ...(ordinaryTextEdit ? {
                mutation_type: 'ordinary_text_edit',
                selected_swipe_uuid: selectedSwipeUuid,
            } : {}),
        }, t`Message update failed.`);
    };
    pendingMessageUpdates++;
    const queuedSave = sqliteMessageUpdateSaveQueue.then(saveMessage, saveMessage).finally(() => {
        pendingMessageUpdates--;
    });
    sqliteMessageUpdateSaveQueue = queuedSave.catch(() => {});
    if (!generationReply) observeIndependentWrite(queuedSave);
    return queuedSave;
}

function getCurrentSqliteChatMutationOwnerFields() {
    const currentChatDetails = selected_group ? null : getCurrentChatDetails();
    return selected_group
        ? {
            id: getCurrentChatId(),
            group_id: String(selected_group),
        }
        : {
            ch_name: currentChatDetails?.characterName ?? characters[this_chid]?.name,
            file_name: currentChatDetails?.fileName ?? characters[this_chid]?.chat,
            avatar_url: currentChatDetails?.avatarUrl ?? characters[this_chid]?.avatar,
        };
}

function getSqliteChatMutationEndpoint(operation) {
    const directEndpoints = {
        metadata: '/api/chats/metadata',
        append: '/api/chats/message/append',
        insert: '/api/chats/message/insert',
        update: '/api/chats/message/update',
        move: '/api/chats/message/move',
        delete: '/api/chats/message/delete',
        truncate: '/api/chats/truncate-after',
        regeneratePrepare: '/api/chats/regenerate-prepare',
    };
    const groupEndpoints = {
        metadata: '/api/chats/group/metadata',
        append: '/api/chats/group/message/append',
        insert: '/api/chats/group/message/insert',
        update: '/api/chats/group/message/update',
        move: '/api/chats/group/message/move',
        delete: '/api/chats/group/message/delete',
        truncate: '/api/chats/group/truncate-after',
        regeneratePrepare: '/api/chats/group/truncate-after',
    };

    return (selected_group ? groupEndpoints : directEndpoints)[operation] || '';
}

async function saveSqliteMessageMoveByUuid(messageUuid, targetMessageUuid) {
    if (!messageUuid || !targetMessageUuid || messageUuid === targetMessageUuid) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const pendingSaveResult = await flushDebouncedChatSave();
    if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    return saveSqliteChatMutation('move', {
        message_uuid: messageUuid,
        target_message_uuid: targetMessageUuid,
    }, t`Message move failed.`);
}

async function saveSqliteChatMutation(operation, fields, defaultErrorMessage = t`Chat update failed.`) {
    const endpoint = getSqliteChatMutationEndpoint(operation);
    if (!endpoint) {
        return CHAT_SAVE_RESULT.FAILED;
    }
    const ownerFields = getCurrentSqliteChatMutationOwnerFields();

    let response;
    let responseData = null;
    let errorData = null;
    try {
        let outcome;
        ({ outcome, response, responseData, errorData } = await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId }) => {
            const target = operation === 'update' ? findMessageByAikobotsUuid(chat, fields.message_uuid) : null;
            if (target && !target.ok) return { requiresSync: true };
            return {
                url: endpoint,
                body: {
                    ...ownerFields,
                    ...fields,
                    ...(target && { message: { ...fields.message, is_system: target.message.is_system } }),
                    ...(operation === 'metadata' && { chat_metadata: sanitizeChatMetadataForSave({ ...chat_metadata }) }),
                    base_revision: baseRevision,
                    save_session_id: getChatSaveSessionId(),
                    operation_id: operationId,
                    display_count: getConfiguredLongChatDisplayCount(),
                },
            };
        }));
        if (outcome === 'saved_requires_sync') return CHAT_SAVE_RESULT.SAVED;
        if (outcome !== 'saved' && outcome !== 'failed') {
            protectMutation(operation, fields.message?.mes);
            return CHAT_SAVE_RESULT.FAILED;
        }
    } catch (error) {
        console.error('SQLite chat mutation failed', error);
        toastr.error(defaultErrorMessage);
        return CHAT_SAVE_RESULT.FAILED;
    }

    if (!response.ok) {
        try {
            if (errorData?.error === 'stale_revision') {
                warnStaleChatSave();
            } else if (errorData?.error === 'chat_repaired') {
                await reloadCurrentChatAfterServerRepair(errorData);
            } else if (operation === 'append' && (errorData?.error === 'chat_not_found' || errorData?.error === 'message_append_requires_sqlite')) {
                return CHAT_SAVE_RESULT.MISSING_CHAT;
            } else {
                toastr.error(errorData?.message || errorData?.error || defaultErrorMessage);
            }
        } catch {
            toastr.error(defaultErrorMessage);
        }

        return CHAT_SAVE_RESULT.FAILED;
    }

    if (responseData?.storageMode || responseData?.storage_mode) {
        setCurrentChatStorageMode(responseData.storageMode || responseData.storage_mode);
    }
    return CHAT_SAVE_RESULT.SAVED;
}

async function saveSqliteMessageAppend(messageId, message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    ensureMessageIdentity(message, { generateUuid: uuidv4 });
    const expectedTailMessage = Number.isInteger(Number(messageId)) ? chat[Number(messageId) - 1] : null;
    const expectedTailUuid = expectedTailMessage?.[AIKOBOTS_MESSAGE_UUID_KEY];
    const appendResult = await saveSqliteChatMutation('append', {
        message: structuredClone(message),
        ...(expectedTailUuid ? { expected_tail_uuid: expectedTailUuid } : {}),
    }, t`Message append failed.`);

    if (appendResult !== CHAT_SAVE_RESULT.MISSING_CHAT) {
        return appendResult;
    }

    return saveChatConditional({ immediate: true, forceFull: true });
}

/**
 * Persists the locally generated greeting immediately before the first real message.
 * Greeting-only swipe navigation remains local and does not create chat activity.
 * @returns {Promise<string>} A CHAT_SAVE_RESULT value.
 */
async function persistLocalPristineGreetingIfNeeded() {
    if (!chatLoadState.hasLocalPristineGreeting) {
        return CHAT_SAVE_RESULT.SAVED;
    }

    if (!currentChatFileNameLooksSqlite()) {
        return CHAT_SAVE_RESULT.SAVED;
    }

    const greeting = chat[0];
    if (chat.length !== 1 || !greeting || greeting.is_user || greeting.is_system) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const saveResult = await saveSqliteMessageAppend(0, greeting);
    if (saveResult === CHAT_SAVE_RESULT.SAVED) {
        chatLoadState.hasLocalPristineGreeting = false;
    }
    return saveResult;
}

/**
 * Persists a message that the caller already appended to the active chat tail.
 * Rolls the local append back when persistence fails.
 * @param {number} messageId Logical id of the appended message.
 * @param {object} message Appended chat message.
 * @returns {Promise<string>} A CHAT_SAVE_RESULT value.
 */
export async function persistAppendedChatMessage(messageId, message) {
    markChatRangeLoaded(messageId);
    const saveResult = currentChatFileNameLooksSqlite()
        ? await saveSqliteMessageAppend(messageId, message)
        : await saveChatConditional();

    if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
        await rollbackUnsavedInsertedMessage(messageId, message);
    }

    return saveResult;
}

async function saveSqliteMessageInsert(messageId, message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    ensureMessageIdentity(message, { generateUuid: uuidv4 });
    return saveSqliteChatMutation('insert', {
        insert_at: messageId,
        message: structuredClone(message),
    }, t`Message insertion failed.`);
}

/**
 * Persists a message that the caller already inserted at an absolute position.
 * Reloads the authoritative chat if persistence fails.
 * @param {number} messageId Logical position of the inserted message.
 * @param {object} message Inserted chat message.
 * @returns {Promise<string>} A CHAT_SAVE_RESULT value.
 */
export async function persistInsertedChatMessage(messageId, message) {
    const saveResult = currentChatFileNameLooksSqlite()
        ? await saveSqliteMessageInsert(messageId, message)
        : await saveChatConditional();

    if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
        await reloadCurrentChat({ flushPendingSave: false });
    }

    return saveResult;
}

async function saveSqliteMessageDeleteByUuid(messageUuid) {
    if (!messageUuid) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const pendingSaveResult = await flushPendingSqliteMessageUpdateSave();
    if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    return saveSqliteChatMutation('delete', {
        message_uuid: messageUuid,
    }, t`Message delete failed.`);
}

async function saveSqliteTruncateAfterUuid(messageUuid, { regeneratePrepare = false } = {}) {
    if (!messageUuid) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const pendingSaveResult = await flushPendingSqliteMessageUpdateSave();
    if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    return saveSqliteChatMutation(regeneratePrepare ? 'regeneratePrepare' : 'truncate', {
        branch_point_uuid: messageUuid,
    }, t`Chat truncate failed.`);
}

/**
 * Removes all logical messages from the current SQLite chat.
 * @returns {Promise<string>} Chat save result.
 */
async function saveSqliteTruncateAll() {
    const pendingSaveResult = await flushPendingSqliteMessageUpdateSave();
    if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    return saveSqliteChatMutation('truncate', {
        truncate_all: true,
    }, t`Chat truncate failed.`);
}

async function saveSqliteTailRemoval(deletedMessageId, deletedMessage, { regeneratePrepare = false } = {}) {
    const branchPoint = chat[Number(deletedMessageId) - 1];
    const branchPointUuid = branchPoint?.[AIKOBOTS_MESSAGE_UUID_KEY];
    if (branchPointUuid) {
        return saveSqliteTruncateAfterUuid(branchPointUuid, { regeneratePrepare });
    }

    return saveSqliteMessageDeleteByUuid(deletedMessage?.[AIKOBOTS_MESSAGE_UUID_KEY]);
}

async function saveSqliteReplyMutation(replyResult) {
    if (!replyResult || typeof replyResult !== 'object') {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const messageId = Number(replyResult.messageId);
    const message = chat[messageId];
    if (!message) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const messageUuid = message[AIKOBOTS_MESSAGE_UUID_KEY];
    let saveResult;
    let finalResult = CHAT_SAVE_RESULT.FAILED;
    try {
        if (!selected_group && isCurrentCharacterChatTemporary() && !currentChatFileNameLooksSqlite()) {
            finalResult = await saveChatConditional({ immediate: true, forceFull: true });
            return finalResult;
        }

        if (replyResult.mutation === 'append') {
            saveResult = await saveSqliteMessageAppend(messageId, message);
        } else {
            saveResult = await saveMessageUpdateByUuid(message, { generationReply: true });
        }

        if (!isChatSynchronized() || saveResult !== CHAT_SAVE_RESULT.SAVED || !currentChatFileNameLooksSqlite()) {
            finalResult = saveResult;
            return saveResult;
        }

        finalResult = await replaceClientMessageWithAuthoritativeSqliteMessage(messageId, messageUuid);
        return finalResult;
    } finally {
        clearPendingStreamingSqliteMutation(message, { result: finalResult });
    }
}

/**
 * Replaces an ephemeral client message with the canonical row read back from SQLite.
 * @param {number} messageId Logical message position to read.
 * @param {string} expectedMessageUuid Stable identity expected at that position.
 * @returns {Promise<string>} Chat save result.
 */
async function replaceClientMessageWithAuthoritativeSqliteMessage(messageId, expectedMessageUuid) {
    try {
        const expected = chat[messageId];
        const response = await readCurrentRange({ rangeStart: messageId, count: 1 });
        if (!response || expected !== chat[messageId] || activeMessageEditSession?.messageUuid === expectedMessageUuid) return CHAT_SAVE_RESULT.SAVED;
        response.verifyRow = true;
        const loadedRangeStart = Number(response?.loadedRangeStart);
        const messageOffset = messageId - loadedRangeStart;
        const authoritativeMessage = response?.messages?.[messageOffset];
        if (!Number.isInteger(loadedRangeStart)
            || messageOffset < 0
            || authoritativeMessage?.[AIKOBOTS_MESSAGE_UUID_KEY] !== expectedMessageUuid) {
            throw new Error('Authoritative SQLite message did not match the completed stream');
        }

        if (!applyChunkedChatPayload(response, { replace: false, currentView: chatLoadState.currentView })) {
            throw new Error('Authoritative SQLite message belonged to a different chat');
        }

        if (chatElement.children('.mes').filter(`[mesid="${messageId}"]`).length) {
            addOneMessage(chat[messageId], { type: 'swipe', forceId: messageId, scroll: false, showSwipes: false });
            await updateSwipeCounter(messageId);
            refreshSwipeButtons();
        }
        return CHAT_SAVE_RESULT.SAVED;
    } catch {
        requireChatRecovery('saved_requires_sync');
        return CHAT_SAVE_RESULT.SAVED;
    }
}

export function currentChatFileNameLooksSqlite() {
    return chatLoadState.storageMode === 'sqlite';
}

/**
 * Reports whether the active chat is backed by SQLite targeted mutations.
 * @returns {boolean}
 */
export function isCurrentChatSqlite() {
    return currentChatFileNameLooksSqlite();
}

function messageEditDone(div) {
    if (finalEditSave) return finalEditSave;
    const save = finishMessageEdit(div);
    if (!currentChatFileNameLooksSqlite()) return save;
    finalEditSave = observeIndependentWrite(save, true);
    const release = () => { finalEditSave = null; };
    void save.then(release, release);
    return save;
}

async function finishMessageEdit(div) {
    let updateResult;
    try {
        updateResult = updateMessage(div);
    } catch (error) {
        console.warn(error);
        toastr.warning(t`The message edit could not be applied safely. Your draft is still open; retry it, or copy it before canceling and reopening the edit.`);
        return false;
    }

    let { mesBlock, text, mes, bias, messageId, ordinaryTextEdit, selectedSwipeUuid } = updateResult;
    const originalText = activeMessageEditSession.originalText;
    const editChatIdentity = captureMessageEditChatIdentity();
    if (pendingSqliteAutoEditMessage?.message === mes) cancelPendingSqliteAutoEditSave();
    if (messageId == 0) {
        text = substituteParams(text);
    }

    let editEventError;
    try {
        await eventSource.emit(event_types.MESSAGE_EDITED, messageId);
    } catch (error) {
        editEventError = error;
    }
    if (!isMessageEditChatIdentityActive(editChatIdentity) || chat[messageId] !== mes) {
        if (editEventError) {
            throw editEventError;
        }
        return false;
    }
    text = chat[messageId]?.mes ?? text;
    const reasoningEdit = applyVisibleReasoningEditDraft(mesBlock);
    mesBlock.find('.mes_text').empty();
    mesBlock.find('.mes_edit_buttons').css('display', 'none');
    mesBlock.find('.mes_buttons').css('display', '');
    mesBlock.find('.mes_text').append(
        messageFormatting(
            text,
            this_edit_mes_chname,
            mes.is_system,
            mes.is_user,
            messageId,
            {},
            false,
        ),
    );
    mesBlock.find('.mes_bias').empty();
    mesBlock.find('.mes_bias').append(messageFormatting(bias, '', false, false, -1, {}, false));
    appendMediaToMessage(mes, div.closest('.mes'), SCROLL_BEHAVIOR.NONE);
    addCopyToCodeBlocks(div.closest('.mes'));

    messageEditSaveInFlight = true;
    this_edit_mes_id = undefined;
    clearActiveMessageEditSession();
    showSwipeButtons();

    if (editEventError) {
        messageEditSaveInFlight = false;
        setTimeout(resumeChatRecovery, 0);
        if (deferAuthoritativeReloadAfterMessageEdit(editChatIdentity)) {
            await messageEdit(messageId);
        }
        throw editEventError;
    }

    let saveResult;
    try {
        await eventSource.emit(event_types.MESSAGE_UPDATED, messageId, {
            pendingSave: currentChatFileNameLooksSqlite(),
            textChanged: originalText !== mes.mes,
        });
        if (!isMessageEditChatIdentityActive(editChatIdentity) || chat[messageId] !== mes) {
            return false;
        }
        if (currentChatFileNameLooksSqlite()) {
            if (pendingSqliteAutoEditMessage?.message === mes) cancelPendingSqliteAutoEditSave();
            saveResult = await saveMessageUpdateByUuid(mes, { ordinaryTextEdit, selectedSwipeUuid });
        } else if (selected_group) {
            saveResult = await saveCurrentGroupMessageIncremental(messageId, mes);
            if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
                saveResult = await saveChatConditional();
            }
        } else {
            saveResult = await saveChatConditional();
        }
    } catch (error) {
        console.error('Message edit save failed', error);
        saveResult = CHAT_SAVE_RESULT.FAILED;
    } finally {
        messageEditSaveInFlight = false;
        setTimeout(resumeChatRecovery, 0);
    }

    if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
        if (!deferAuthoritativeReloadAfterMessageEdit(editChatIdentity)) {
            return false;
        }
        toastr.warning(t`The message edit could not be saved. Your draft was reopened; retry it, or copy it before canceling to reload the saved message.`);
        await messageEdit(messageId);
        return false;
    }

    if (!isMessageEditChatIdentityActive(editChatIdentity) || chat[messageId] !== mes) return false;
    if (reasoningEdit?.changed) {
        updateMessageBlock(messageId, mes);
        await eventSource.emit(event_types.MESSAGE_REASONING_EDITED, messageId);
    }
    await finishMessageEditProtection();
    return true;
}

const pastCharacterChatsCache = new Map();
/**
 * Fetches the metadata of all past chats related to a specific character based on its avatar URL.
 * The function sends a POST request to the server to retrieve all chats for the character. It then
 * processes the received data, sorts it by the file name, and returns the sorted data.
 *
 * @param {null|number} [characterId=null] - When set, the function will use this character id instead of this_chid.
 *
 * @returns {Promise<Array>} - An array containing metadata of all past chats of the character, sorted
 * in descending order by file name. Returns an empty array if the fetch request is unsuccessful or the
 * response is an object with an `error` property set to `true`.
 */
export async function getPastCharacterChats(characterId = null) {
    characterId = characterId ?? parseInt(this_chid);
    const avatar = characters[characterId]?.avatar;
    if (!avatar) return [];

    if (pastCharacterChatsCache.has(avatar)) {
        return pastCharacterChatsCache.get(avatar);
    }

    // Skip if avatar has path traversal characters, as the server will reject it anyway
    if (avatar.includes('/') || avatar.includes('\\')) {
        return [];
    }

    const response = await fetch('/api/characters/chats', {
        method: 'POST',
        body: JSON.stringify({ avatar_url: avatar }),
        headers: getRequestHeaders(),
    });

    if (!response.ok) {
        return [];
    }

    const data = await response.json();
    if (typeof data === 'object' && data.error === true) {
        return [];
    }

    const chats = Object.values(data);
    const sortedChats = chats.sort((a, b) => a['file_name'].localeCompare(b['file_name'])).reverse();
    pastCharacterChatsCache.set(avatar, sortedChats);
    return sortedChats;
}

/**
 * @typedef {{ type: 'character' | 'group', id: string|number }} ManageChatsOwnerContext
 */

function normalizeManageChatsOwner(ownerContext) {
    if (!ownerContext?.type || ownerContext?.id === undefined || ownerContext?.id === null || ownerContext?.id === '') {
        return null;
    }

    return {
        type: ownerContext.type === 'group' ? 'group' : 'character',
        id: ownerContext.type === 'group' ? String(ownerContext.id) : Number(ownerContext.id),
    };
}

function isSameManageChatsOwner(left, right) {
    const normalizedLeft = normalizeManageChatsOwner(left);
    const normalizedRight = normalizeManageChatsOwner(right);
    return !!normalizedLeft && !!normalizedRight
        && normalizedLeft.type === normalizedRight.type
        && String(normalizedLeft.id) === String(normalizedRight.id);
}

function serializeManageChatsOwnerValue(ownerContext) {
    const normalizedOwner = normalizeManageChatsOwner(ownerContext);
    return normalizedOwner ? `${normalizedOwner.type}:${normalizedOwner.id}` : '';
}

function parseManageChatsOwnerValue(value) {
    const [type, ...rest] = String(value ?? '').split(':');
    const id = rest.join(':');

    if (!type || !id) {
        return null;
    }

    return normalizeManageChatsOwner({ type, id });
}

function setManageChatsOwnerDataset(element, ownerContext) {
    const normalizedOwner = normalizeManageChatsOwner(ownerContext);
    if (!normalizedOwner) {
        return;
    }

    $(element)
        .attr('data-owner-type', normalizedOwner.type)
        .attr('data-owner-id', String(normalizedOwner.id));
}

function getManageChatsOwnerFromElement(element) {
    const target = $(element);
    const ownerType = target.attr('data-owner-type') || target.closest('[data-owner-type]').attr('data-owner-type');
    const ownerId = target.attr('data-owner-id') || target.closest('[data-owner-id]').attr('data-owner-id');
    return parseManageChatsOwnerValue(`${ownerType}:${ownerId}`);
}

function isManageChatsSelectableCharacter(character) {
    return !!character;
}

export function getCurrentManageChatsOwner() {
    if (selected_group) {
        return { type: 'group', id: String(selected_group) };
    }

    if (this_chid !== undefined && isManageChatsSelectableCharacter(characters[this_chid])) {
        return { type: 'character', id: Number(this_chid) };
    }

    return null;
}

function getManageChatsOwnerDetails(ownerContext = getCurrentManageChatsOwner()) {
    const normalizedOwner = normalizeManageChatsOwner(ownerContext);
    if (!normalizedOwner) {
        return {
            ownerContext: null,
            sessionName: '',
            group: null,
            characterName: '',
            avatarImgURL: '',
            avatarUrl: '',
            characterId: null,
            groupId: null,
            isGroup: false,
            backupOwnerKeys: [],
        };
    }

    if (normalizedOwner.type === 'group') {
        const group = groups.find(x => String(x.id) === String(normalizedOwner.id));
        if (!group) {
            return {
                ownerContext: null,
                sessionName: '',
                group: null,
                characterName: '',
                avatarImgURL: '',
                avatarUrl: '',
                characterId: null,
                groupId: null,
                isGroup: true,
                backupOwnerKeys: [],
            };
        }

        const backupOwnerKeys = Array.isArray(group.chats)
            ? group.chats.map(chatId => String(chatId || '').trim()).filter(Boolean)
            : [];
        const activeChatId = String(group.chat_id || '').trim();
        if (activeChatId && !backupOwnerKeys.includes(activeChatId)) {
            backupOwnerKeys.push(activeChatId);
        }

        return {
            ownerContext: normalizedOwner,
            sessionName: group.chat_id || '',
            group: group,
            characterName: group.name || '',
            avatarImgURL: group.avatar_url || default_avatar,
            avatarUrl: '',
            characterId: null,
            groupId: String(group.id),
            isGroup: true,
            backupOwnerKeys,
        };
    }

    const character = characters[normalizedOwner.id];
    if (!isManageChatsSelectableCharacter(character)) {
        return {
            ownerContext: null,
            sessionName: '',
            group: null,
            characterName: '',
            avatarImgURL: '',
            avatarUrl: '',
            characterId: null,
            groupId: null,
            isGroup: false,
            backupOwnerKeys: [],
        };
    }

    return {
        ownerContext: normalizedOwner,
        sessionName: character.chat || '',
        group: null,
        characterName: character.name || '',
        avatarImgURL: getThumbnailUrl('avatar', character.avatar),
        avatarUrl: character.avatar,
        characterId: Number(normalizedOwner.id),
        groupId: null,
        isGroup: false,
        backupOwnerKeys: [],
    };
}

/**
 * Helper for `displayPastChats`, to make the same info consistently available for other functions
 * @param {ManageChatsOwnerContext?} [ownerContext]
 */
export function getCurrentChatDetails(ownerContext = getCurrentManageChatsOwner()) {
    return getManageChatsOwnerDetails(ownerContext);
}

function setManageChatsRowContext(element, context = {}) {
    const target = $(element);
    const rowType = String(context.rowType || '');
    const orphanKey = context.orphanKey ? String(context.orphanKey) : '';
    const groupId = context.groupId !== undefined && context.groupId !== null ? String(context.groupId) : '';

    if (rowType) {
        target.attr('data-manage-chats-row-type', rowType);
    } else {
        target.removeAttr('data-manage-chats-row-type');
    }

    if (orphanKey) {
        target.attr('data-orphan-key', orphanKey);
    } else {
        target.removeAttr('data-orphan-key');
    }

    if (groupId) {
        target.attr('data-group-id', groupId);
    } else {
        target.removeAttr('data-group-id');
    }

    if (context.ownerContext) {
        setManageChatsOwnerDataset(target, context.ownerContext);
    }
}

function getManageChatsRowContext(element) {
    const target = $(element);
    const rowType = target.attr('data-manage-chats-row-type') || target.closest('[data-manage-chats-row-type]').attr('data-manage-chats-row-type') || '';
    const orphanKey = target.attr('data-orphan-key') || target.closest('[data-orphan-key]').attr('data-orphan-key') || '';
    const groupId = target.attr('data-group-id') || target.closest('[data-group-id]').attr('data-group-id') || '';
    const ownerContext = getManageChatsOwnerFromElement(target);

    if (!rowType && !orphanKey && !groupId && !ownerContext) {
        return null;
    }

    return {
        rowType,
        orphanKey: orphanKey || null,
        groupId: groupId || null,
        ownerContext,
    };
}

function normalizeManageChatsBulkFileName(fileName) {
    return String(fileName || '').trim().replace(/\.(jsonl|sqlite)$/i, '');
}

function cloneManageChatsRowContext(rowContext) {
    if (!rowContext) {
        return null;
    }

    return {
        rowType: rowContext.rowType || '',
        orphanKey: rowContext.orphanKey || null,
        groupId: rowContext.groupId || null,
        ownerContext: normalizeManageChatsOwner(rowContext.ownerContext),
    };
}

function getManageChatsBulkSelectionKey(rowContext, fileName) {
    const normalizedContext = cloneManageChatsRowContext(rowContext);
    return [
        normalizeManageChatsBulkFileName(fileName),
        normalizedContext?.rowType || '',
        normalizedContext?.orphanKey || '',
        normalizedContext?.groupId || '',
        serializeManageChatsOwnerValue(normalizedContext?.ownerContext),
    ].join('\u0000');
}

function getManageChatsBulkRowData(element) {
    const chatBlock = $(element).closest('.select_chat_block');
    if (!chatBlock.length) {
        return null;
    }

    const fileName = normalizeManageChatsBulkFileName(
        chatBlock.attr('file_name') || chatBlock.find('.select_chat_block_filename').text(),
    );
    if (!fileName) {
        return null;
    }

    const rowContext = getManageChatsRowContext(chatBlock) ?? {
        ownerContext: getManageChatsOwnerFromElement(chatBlock) ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner(),
    };
    const normalizedContext = cloneManageChatsRowContext(rowContext);
    const key = getManageChatsBulkSelectionKey(normalizedContext, fileName);

    return {
        key,
        fileName,
        rowContext: normalizedContext,
    };
}

function updateManageChatsBulkActionsUi() {
    const selectedCount = manageChatsBulkSelectedChats.size;
    $('#select_chat_popup').toggleClass('manage_chats_bulk_select_mode', manageChatsBulkSelectMode);
    $('#manage_chats_bulk_select_button')
        .toggleClass('active', manageChatsBulkSelectMode)
        .attr('aria-pressed', String(manageChatsBulkSelectMode))
        .prop('disabled', manageChatsBulkActionPending);
    $('#select_chat_search').toggle(!manageChatsBulkSelectMode);
    $('#manage_chats_bulk_actions').css('display', manageChatsBulkSelectMode ? 'flex' : 'none');
    $('#manage_chats_bulk_selected_count').text(t`${selectedCount} selected`);
    $('#manage_chats_bulk_actions button').prop('disabled', manageChatsBulkActionPending || selectedCount === 0);
    $('#manage_chats_bulk_cancel').prop('disabled', manageChatsBulkActionPending);
}

function syncManageChatsBulkRowSelection(element) {
    const chatBlock = $(element).closest('.select_chat_block');
    if (!chatBlock.length) {
        return;
    }

    const rowData = getManageChatsBulkRowData(chatBlock);
    const isSelected = manageChatsBulkSelectMode && rowData && manageChatsBulkSelectedChats.has(rowData.key);
    chatBlock
        .toggleClass('manage_chats_bulk_selected', !!isSelected)
        .attr('aria-selected', String(!!isSelected));
}

function syncManageChatsBulkRowsSelection() {
    $('#select_chat_div .select_chat_block').each((_, element) => syncManageChatsBulkRowSelection(element));
}

function setManageChatsBulkSelectMode(enabled) {
    manageChatsBulkSelectMode = !!enabled;
    manageChatsBulkSelectedChats.clear();
    syncManageChatsBulkRowsSelection();
    updateManageChatsBulkActionsUi();
}

function resetManageChatsBulkSelectMode() {
    manageChatsBulkActionPending = false;
    setManageChatsBulkSelectMode(false);
}

function toggleManageChatsBulkRowSelection(element) {
    const rowData = getManageChatsBulkRowData(element);
    if (!rowData) {
        return;
    }

    if (manageChatsBulkSelectedChats.has(rowData.key)) {
        manageChatsBulkSelectedChats.delete(rowData.key);
    } else {
        manageChatsBulkSelectedChats.set(rowData.key, rowData);
    }

    syncManageChatsBulkRowSelection(element);
    updateManageChatsBulkActionsUi();
}

function getManageChatsBulkSelectedItems() {
    return Array.from(manageChatsBulkSelectedChats.values()).map(item => ({
        fileName: item.fileName,
        rowContext: cloneManageChatsRowContext(item.rowContext),
    }));
}

export function handleManageChatsBulkRowClick(element, event) {
    if (!manageChatsBulkSelectMode || !$(element).hasClass('select_chat_block')) {
        return false;
    }

    event?.preventDefault();
    event?.stopPropagation();
    toggleManageChatsBulkRowSelection(element);
    return true;
}

function makeOrphanAvatarUrl(orphanKey) {
    return orphanKey ? `${String(orphanKey)}.png` : '';
}

function toggleManageChatsSelect(selector, visible) {
    const element = $(selector);
    element.toggle(visible);
    element.next('.select2-container').toggle(visible);
}

function refreshManageChatsModeUi() {
    const isDeletedMode = manageChatsMode === 'deleted';
    $('#manage_chats_mode_switch_label').text(isDeletedMode
        ? t`Switch to Current Chats`
        : t`Switch to Deleted Characters`);
    toggleManageChatsSelect('#manage_chats_owner_select', !isDeletedMode);
    toggleManageChatsSelect('#manage_chats_orphan_select', isDeletedMode);
    $('#newChatFromManageScreenButton, #chat_import_button').toggle(!isDeletedMode);
}

async function fetchManageChatsOrphanEntries({ query = '', orphanKey = null, updateCache = true } = {}) {
    const payload = {};
    if (String(query || '').trim()) {
        payload.query = String(query);
    }
    if (String(orphanKey || '').trim()) {
        payload.orphan_key = String(orphanKey);
    }

    const response = await fetch('/api/chats/orphaned', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(payload),
    });

    if (!response.ok) {
        throw new Error('Failed to load orphaned chats');
    }

    const data = await response.json();
    const entries = Array.isArray(data) ? data : [];
    if (updateCache) {
        manageChatsOrphanEntries = entries;
    }
    return entries;
}

function findManageChatsOrphanEntry(orphanKey) {
    return manageChatsOrphanEntries.find(entry => String(entry?.orphan_key) === String(orphanKey)) ?? null;
}

function populateManageChatsOrphanSelect(orphanKey = null) {
    const selector = $('#manage_chats_orphan_select');
    selector.find('option[value!=""]').remove();

    manageChatsOrphanEntries.forEach((entry) => {
        selector.append($('<option></option>')
            .val(String(entry.orphan_key))
            .text(String(entry.orphan_key)));
    });

    manageChatsOrphanSelectorSyncing = true;
    selector.val(orphanKey ? String(orphanKey) : '').trigger('change');
    manageChatsOrphanSelectorSyncing = false;
}

function updateManageChatsDeletedHeader(orphanKey) {
    $('#ChatHistoryCharName').text(orphanKey ? `${orphanKey} ` : `${t`Choose a deleted character`} `);
    $('#chat_import_avatar_url').val('');
    $('#chat_import_character_name').val('');
}

function initManageChatsOrphanSelect() {
    if (manageChatsOrphanSelectorInitialized) {
        return;
    }

    const selector = $('#manage_chats_orphan_select');
    if (!selector.length) {
        return;
    }

    if (!isMobile() && !selector.hasClass('select2-hidden-accessible')) {
        selector.select2({
            placeholder: t`--- Pick Deleted Character ---`,
            searchInputPlaceholder: t`Search...`,
            allowClear: true,
            closeOnSelect: true,
            multiple: false,
        });
    }

    selector.on('change', async function () {
        if (manageChatsOrphanSelectorSyncing) {
            return;
        }

        const nextOrphanKey = String($(this).find(':selected').val() || '').trim();
        await displayDeletedCharacterChats(nextOrphanKey || null);
    });

    manageChatsOrphanSelectorInitialized = true;
}

function initManageChatsModeToggle() {
    $('#manage_chats_mode_switch').on('click', async function () {
        if (manageChatsMode === 'deleted') {
            manageChatsMode = 'owners';
            await displayPastChats([], manageChatsOwnerContext ?? getCurrentManageChatsOwner());
            return;
        }

        manageChatsMode = 'deleted';
        await displayDeletedCharacterChats(manageChatsSelectedOrphanKey);
    });
}

function initManageChatsUi() {
    if (manageChatsUiInitialized) {
        return;
    }

    initManageChatsOwnerSelect();
    initManageChatsOrphanSelect();
    initManageChatsModeToggle();
    for (const [id, fallback] of [['field', 'last_mes'], ['direction', 'desc']]) {
        const select = $(`#manage_chats_sort_${id}`);
        select.val(accountStorage.getItem(`ManageChats_sort_${id}`) || fallback);
        if (!select.val()) select.val(fallback);
        select.on('change', function () {
            accountStorage.setItem(`ManageChats_sort_${id}`, String($(this).val()));
            sortManageChatsRows();
        });
    }
    refreshManageChatsModeUi();
    manageChatsUiInitialized = true;
}

function populateManageChatsOwnerSelect(ownerContext = getCurrentManageChatsOwner()) {
    const normalizedOwner = normalizeManageChatsOwner(ownerContext);
    const selector = $('#manage_chats_owner_select');
    const characterGroup = $('#manage_chats_owner_select_characters');
    const groupGroup = $('#manage_chats_owner_select_groups');

    characterGroup.empty();
    groupGroup.empty();

    characters.forEach((character, index) => {
        if (!isManageChatsSelectableCharacter(character)) {
            return;
        }

        characterGroup.append($('<option></option>')
            .val(serializeManageChatsOwnerValue({ type: 'character', id: index }))
            .text(character.name || String(character.avatar || index)));
    });

    groups.forEach((group) => {
        if (!group) {
            return;
        }

        groupGroup.append($('<option></option>')
            .val(serializeManageChatsOwnerValue({ type: 'group', id: group.id }))
            .text(group.name || String(group.id)));
    });

    const serializedOwner = serializeManageChatsOwnerValue(normalizedOwner);
    manageChatsOwnerSelectorSyncing = true;
    selector.val(serializedOwner).trigger('change');
    manageChatsOwnerSelectorSyncing = false;
}

function updateManageChatsHeader(ownerContext) {
    const details = getManageChatsOwnerDetails(ownerContext);
    manageChatsOwnerContext = details.ownerContext;
    $('#ChatHistoryCharName').text(details.characterName ? `${details.characterName} ` : `${t`Choose a character`} `);

    if (details.characterId !== null) {
        $('#chat_import_avatar_url').val(details.avatarUrl);
        $('#chat_import_character_name').val(details.characterName);
    } else {
        $('#chat_import_avatar_url').val('');
        $('#chat_import_character_name').val('');
    }
}

/**
 * Lets a single Select2 control clear itself when its already-selected result is clicked.
 * Select2 normally closes on that click without firing change, which makes checked results sticky.
 * @param {JQuery<HTMLSelectElement>} selector
 */
function bindManageChatsSelect2ReselectClear(selector) {
    let resultsElement = null;
    let mouseUpHandler = null;

    selector.on('select2:open', function () {
        const selectElement = this;
        const resultsId = `select2-${selectElement.id}-results`;
        resultsElement = document.getElementById(resultsId);

        if (!resultsElement) {
            return;
        }

        mouseUpHandler = (event) => {
            const option = event.target instanceof Element
                ? event.target.closest('.select2-results__option--selectable')
                : null;

            if (!option || !resultsElement.contains(option) || !option.classList.contains('select2-results__option--selected')) {
                return;
            }

            const control = $(selectElement);
            if (!control.val()) {
                return;
            }

            event.preventDefault();
            event.stopImmediatePropagation();
            control.val('').trigger('change');
            control.select2('close');
        };

        resultsElement.addEventListener('mouseup', mouseUpHandler, true);
    });

    selector.on('select2:close', function () {
        if (resultsElement && mouseUpHandler) {
            resultsElement.removeEventListener('mouseup', mouseUpHandler, true);
        }

        resultsElement = null;
        mouseUpHandler = null;
    });
}

function initManageChatsOwnerSelect() {
    if (manageChatsOwnerSelectorInitialized) {
        return;
    }

    const selector = $('#manage_chats_owner_select');
    if (!selector.length) {
        return;
    }

    if (!isMobile() && !selector.hasClass('select2-hidden-accessible')) {
        selector.select2({
            placeholder: t`--- Pick Owner ---`,
            searchInputPlaceholder: t`Search...`,
            allowClear: true,
            closeOnSelect: true,
            multiple: false,
        });
        bindManageChatsSelect2ReselectClear(selector);
    }

    selector.on('change', async function () {
        if (manageChatsOwnerSelectorSyncing) {
            return;
        }

        const nextOwner = parseManageChatsOwnerValue($(this).val());
        if (!nextOwner) {
            await displayPastChats([], null);
            return;
        }

        if (isSameManageChatsOwner(nextOwner, manageChatsOwnerContext)) {
            return;
        }

        await displayPastChats([], nextOwner);
    });

    manageChatsOwnerSelectorInitialized = true;
}

async function switchToManageChatsOwner(ownerContext, { loadChat = true, flushPendingSave = true, validateDestination = () => true } = {}) {
    const normalizedOwner = normalizeManageChatsOwner(ownerContext);
    if (!normalizedOwner) {
        return false;
    }

    if (normalizedOwner.type === 'group') {
        if (String(selected_group) === String(normalizedOwner.id)) {
            return true;
        }

        return await openGroupById(String(normalizedOwner.id), { loadChat, flushPendingSave, validateDestination });
    }

    if (!selected_group && String(this_chid) === String(normalizedOwner.id)) {
        return true;
    }

    await selectCharacterById(Number(normalizedOwner.id), { switchMenu: false, loadChat, flushPendingSave, validateDestination });
    return !selected_group && String(this_chid) === String(normalizedOwner.id);
}

/** Confirm the selected stored chat still belongs to the requested owner before discarding local work. */
async function validateRecoveryChatDestination(ownerContext, fileName) {
    const key = getActiveChatRevisionKey();
    const owner = getManageChatsOwnerDetails(ownerContext);
    const name = normalizeTopChatFileName(fileName);
    let available = false;
    try {
        if (owner.ownerContext && !isUnsafeTemporaryChatFileName(fileName)) {
            available = owner.isGroup
                ? owner.group.chats.some(id => normalizeTopChatFileName(id) === name)
                : (await getSimplePastCharacterChatNames(owner.characterId)).includes(name);
            if (!available && !owner.isGroup) {
                const response = await fetch('/api/chats/migration/list', {
                    method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ type: 'character', avatarUrl: owner.avatarUrl }),
                });
                available = response.ok && (await response.json()).some(entry => entry.name === name);
            }
        }
    } catch {
        // A failed listing cannot establish that the destination is available.
    }
    const latest = getManageChatsOwnerDetails(ownerContext);
    if (!available || key !== getActiveChatRevisionKey()
        || !isSameManageChatsOwner(owner.ownerContext, latest.ownerContext)
        || owner.avatarUrl !== latest.avatarUrl || owner.group !== latest.group) {
        toastr.warning(t`The destination chat is unavailable. Your current chat was kept.`);
        return false;
    }
    return true;
}

/** Request a verified conversion only from explicit navigation or Manage Chats. */
async function convertChatForOpening(owner, fileName, key) {
    const choice = await Popup.show.confirm(t`This chat needs to be converted`,
        t`Aikobots will create a recovery backup, convert the chat to SQLite and verify that your messages and swipes are preserved.`,
        { okButton: t`Convert and open`, cancelButton: t`Cancel` });
    if (choice !== POPUP_RESULT.AFFIRMATIVE || key !== getActiveChatRevisionKey()) return false;
    const loader = deferLoader();
    try {
        const response = await fetch('/api/chats/migration/convert', {
            method: 'POST', headers: getRequestHeaders(),
            body: JSON.stringify(owner.isGroup
                ? { type: 'group', groupId: owner.groupId, chatId: fileName }
                : { type: 'character', avatarUrl: owner.avatarUrl, fileName }),
        });
        if (!response.ok) {
            if (!await checkChatMigrationResponse(response)) toastr.error(t`Conversion failed. Check the chat and its recovery backup before trying again.`);
            return false;
        }
        const result = await response.json();
        if (result.storageMode !== 'sqlite' || normalizeTopChatFileName(result.name) !== normalizeTopChatFileName(fileName)) return false;
        return key === getActiveChatRevisionKey();
    } catch {
        toastr.error(t`Conversion failed. Check the chat and its recovery backup before trying again.`);
        return false;
    } finally {
        await loader.clear();
    }
}

/** Render migration actions separately from searchable, selectable message histories. */
async function displayUnmigratedChats(details, orphanKey = null) {
    const owner = details.isGroup ? { type: 'group', groupId: details.groupId } : { type: 'character', avatarUrl: details.avatarUrl };
    const section = $('<div class="flex-container flexFlowColumn gap5px"></div>').appendTo('#select_chat_div');
    try {
        const response = await fetch('/api/chats/migration/list', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(owner),
        });
        if (!response.ok) throw new Error('migration_list_unavailable');
        const entries = await response.json();
        if (!section[0].isConnected) return;
        if (!entries.length) {
            section.remove();
            return;
        }
        section.append($('<div class="manage_chats_section_title"></div>').text(t`Unmigrated chats`));
        for (const entry of entries) {
            const row = $('<div class="flex-container alignitemscenter gap5px"></div>').appendTo(section);
            $('<span class="flex1"></span>').text(entry.name).appendTo(row);
            $('<span class="text_muted"></span>').text(new Date(entry.modified).toLocaleString() + ' / ' + humanFileSize(entry.size)).appendTo(row);
            if (entry.conflict) {
                row.append($('<span></span>').text(t`An administrator must reconcile the two chat files.`));
                continue;
            }
            const button = $('<button type="button" class="menu_button"></button>').text(t`Convert and open`).appendTo(row);
            button.on('click', async () => {
                button.prop('disabled', true);
                try {
                    if (orphanKey) {
                        if (!await convertChatForOpening(details, entry.name, getActiveChatRevisionKey())) return;
                        await displayDeletedCharacterChats(orphanKey);
                        await openManageChatsOrphanCharacterChat(orphanKey, entry.name);
                    } else {
                        await openManageChatsOwnerChat(details.ownerContext, entry.name);
                        if (section[0].isConnected) await displayPastChats([], details.ownerContext);
                    }
                } finally {
                    button.prop('disabled', false);
                }
            });
        }
    } catch {
        section.text(t`Could not check for unmigrated chats.`);
    }
}

/** Reads a stored destination before protected local work is discarded. */
export async function stageRecoveryChatDestination(ownerContext, fileName, { allowConversion = false, allowNew = false } = {}) {
    const owner = getManageChatsOwnerDetails(ownerContext);
    const key = getActiveChatRevisionKey();
    try {
        if (!owner.ownerContext || isUnsafeTemporaryChatFileName(fileName)) return null;
        const read = () => fetch(owner.isGroup ? '/api/chats/group/get' : '/api/chats/get', {
            method: 'POST', headers: getRequestHeaders(), cache: 'no-cache',
            body: JSON.stringify({
                ...(owner.isGroup ? { id: fileName, with_metadata: true } : { avatar_url: owner.avatarUrl, file_name: fileName }),
                chunked: true, for_editing: true, count: getInitialChatDisplayCount(), display_count: getConfiguredLongChatDisplayCount(),
            }),
        });
        let response = await read();
        if (allowConversion && response.status === 409 && (await response.clone().json())?.error === 'chat_migration_required') {
            if (key !== getActiveChatRevisionKey() || !await convertChatForOpening(owner, fileName, key)) return null;
            response = await read();
        }
        if (!response.ok) {
            await checkChatMigrationResponse(response);
            return null;
        }
        if (key !== getActiveChatRevisionKey()) return null;
        let payload = await response.json();
        if (payload.chat_repaired) {
            response = await read();
            if (!response.ok) return null;
            payload = await response.json();
        }
        if (allowNew && !payload.header && !payload.messages?.length && !payload.totalMessages && !payload.storageMode) {
            return key === getActiveChatRevisionKey() ? payload : null;
        }
        if (payload.storageMode !== 'sqlite' || key !== getActiveChatRevisionKey()) return null;
        const { header, messages } = validateChunkedChatPayload(payload, { requireLatestTail: true });
        const revision = header?.chat_revision ?? payload.chat_revision;
        if (!header || payload.chat_repaired || !Number.isSafeInteger(revision) || revision < 0
            || messages.some(message => !message || !message[AIKOBOTS_MESSAGE_UUID_KEY])) return null;
        if (owner.isGroup) {
            const catalog = await fetch('/api/groups/all', { method: 'POST', headers: getRequestHeaders(), cache: 'no-cache' });
            if (!catalog.ok) return null;
            const serverGroups = await catalog.json();
            if (!Array.isArray(serverGroups) || !serverGroups.some(group => String(group.id) === owner.groupId
                && (group.chats ?? [group.chat_id ?? group.id]).some(id => String(id) === fileName))) return null;
        }
        const latest = getManageChatsOwnerDetails(ownerContext);
        if (key !== getActiveChatRevisionKey() || latest.avatarUrl !== owner.avatarUrl || latest.group !== owner.group) return null;
        return payload;
    } catch {
        return null;
    }
}

export async function openManageChatsOwnerChat(ownerContext, fileName, { discardCurrentChat = false } = {}) {
    const normalizedOwner = normalizeManageChatsOwner(ownerContext);
    if (!normalizedOwner || !fileName) {
        return;
    }
    const owner = getManageChatsOwnerDetails(normalizedOwner);
    if (!owner.ownerContext || (isChatSynchronized() && blockMessageEditNavigation())) return false;
    const replacement = await stageRecoveryChatDestination(normalizedOwner, fileName, { allowConversion: true });
    if (!replacement) return false;
    const validateDestination = () => {
        const latest = getManageChatsOwnerDetails(normalizedOwner);
        const available = !!latest.ownerContext && (latest.isGroup
            ? latest.group === owner.group && latest.group.chats.includes(fileName)
            : latest.avatarUrl === owner.avatarUrl && !isUnsafeTemporaryChatFileName(fileName));
        return available;
    };
    if (!validateDestination()) {
        toastr.warning(t`The destination chat is unavailable. Your current chat was kept.`);
        return;
    }
    if (!isChatSynchronized() && !await validateRecoveryChatDestination(normalizedOwner, fileName)) return;

    const ownerAlreadyActive = normalizedOwner.type === 'group'
        ? String(selected_group) === String(normalizedOwner.id)
        : !selected_group && String(this_chid) === String(normalizedOwner.id);
    const switched = await switchToManageChatsOwner(normalizedOwner, {
        loadChat: false,
        flushPendingSave: !discardCurrentChat,
        validateDestination,
    });
    if (!switched) {
        return;
    }

    if (normalizedOwner.type === 'group') {
        return await openGroupChat(String(normalizedOwner.id), fileName, {
            skipClear: !ownerAlreadyActive,
            flushPendingSave: !discardCurrentChat,
            replacement,
        });
    } else {
        return await openCharacterChat(fileName, {
            skipClear: !ownerAlreadyActive,
            flushPendingSave: !discardCurrentChat,
            replacement,
        });
    }
}

async function createNewManageChatsOwnerChat(ownerContext) {
    const switched = await switchToManageChatsOwner(ownerContext);
    if (!switched) {
        return;
    }

    await doNewChat({ deleteCurrentChat: false });
}

async function renameManageChatsOwnerChat(ownerContext, oldFileName, newName) {
    const details = getManageChatsOwnerDetails(ownerContext);
    if (!details.ownerContext) {
        return;
    }

    await renameGroupOrCharacterChat({
        characterId: details.characterId ?? undefined,
        groupId: details.groupId ?? undefined,
        oldFileName: oldFileName,
        newFileName: newName,
        loader: true,
    });
}

async function deleteManageChatsOwnerChat(ownerContext, fileName) {
    const details = getManageChatsOwnerDetails(ownerContext);
    if (!details.ownerContext) {
        return;
    }

    if (details.isGroup) {
        if (String(selected_group) === String(details.groupId)) {
            await deleteGroupChat(String(details.groupId), fileName);
        } else {
            await deleteGroupChatByName(String(details.groupId), fileName);
        }
        return;
    }

    if (!selected_group && String(this_chid) === String(details.characterId)) {
        await delChat(fileName);
    } else if (details.characterId !== null) {
        await deleteCharacterChatByName(details.characterId, fileName);
    }
}

function escapeManageChatsHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Formats exported Markdown and CSS through the chat sanitizer without active-chat mutations. */
function formatManageChatsHtmlText(text) {
    let formatted = converter.makeHtml(String(text ?? ''));
    formatted = encodeStyleTags(formatted);
    formatted = sanitizeMessageHtml(formatted, {
        RETURN_DOM: false,
        RETURN_DOM_FRAGMENT: false,
        RETURN_TRUSTED_TYPE: false,
        ADD_TAGS: ['custom-style'],
    });
    return decodeStyleTags(formatted, { prefix: '.message-text ' });
}

function toManageChatsAbsoluteAssetUrl(url) {
    const value = String(url || '').trim();
    if (!value) {
        return '';
    }

    if (/^(?:https?:|data:|blob:|file:)/i.test(value)) {
        return value;
    }

    if (value.startsWith('//')) {
        return `${window.location.protocol}${value}`;
    }

    if (value.startsWith('/')) {
        return `${window.location.origin}${value}`;
    }

    return `${window.location.origin}/${value.replace(/^\.?\//, '')}`;
}

function getManageChatsHtmlFallbackAvatar(rowContext) {
    if (rowContext?.rowType === 'orphan-character') {
        return toManageChatsAbsoluteAssetUrl(default_avatar);
    }

    const ownerDetails = getManageChatsOwnerDetails(rowContext?.ownerContext);
    if (ownerDetails.ownerContext) {
        return toManageChatsAbsoluteAssetUrl(ownerDetails.avatarImgURL || default_avatar);
    }

    return toManageChatsAbsoluteAssetUrl(default_avatar);
}

function getManageChatsHtmlOwnerLabel(rowContext) {
    if (rowContext?.rowType === 'orphan-character' && rowContext.orphanKey) {
        return String(rowContext.orphanKey);
    }

    const ownerDetails = getManageChatsOwnerDetails(rowContext?.ownerContext);
    if (ownerDetails.ownerContext) {
        return ownerDetails.characterName || String(ownerDetails.groupId || ownerDetails.characterId || '');
    }

    return t`Chat Export`;
}

function getManageChatsHtmlVisibleMessages(messages) {
    return Array.isArray(messages)
        ? messages.filter(message => message && (message.mes || message.extra?.display_text))
        : [];
}

function isManageChatsDirectCharacterRow(rowContext) {
    return rowContext?.rowType === 'live-character' || rowContext?.rowType === 'orphan-character';
}

function isManageChatsGroupRow(rowContext) {
    return rowContext?.rowType === 'live-group' || rowContext?.rowType === 'orphan-group';
}

function getManageChatsHtmlDirectCharacterAvatar(rowContext, fallbackAvatar) {
    if (rowContext?.rowType === 'orphan-character' && rowContext.orphanKey) {
        return getThumbnailUrl('avatar', makeOrphanAvatarUrl(rowContext.orphanKey));
    }

    const ownerDetails = getManageChatsOwnerDetails(rowContext?.ownerContext);
    return ownerDetails.ownerContext ? ownerDetails.avatarImgURL || fallbackAvatar : fallbackAvatar;
}

function getManageChatsHtmlOriginalAvatarUrl(originalAvatar) {
    const avatar = typeof originalAvatar === 'string' ? originalAvatar.trim() : '';
    if (!avatar) {
        return '';
    }

    if (/^(?:https?:|data:|blob:|file:)/i.test(avatar) || avatar.startsWith('/') || avatar.startsWith('img/')) {
        return avatar;
    }

    return getThumbnailUrl('avatar', avatar);
}

function getManageChatsHtmlMessageAvatarUrl(rowContext, message, fallbackAvatar) {
    const forceAvatar = typeof message?.force_avatar === 'string' ? message.force_avatar.trim() : '';
    const originalAvatar = getManageChatsHtmlOriginalAvatarUrl(message.original_avatar);

    if (message.is_user) {
        return toManageChatsAbsoluteAssetUrl(forceAvatar || default_user_avatar || fallbackAvatar) || fallbackAvatar;
    }

    if (message.is_system) {
        return toManageChatsAbsoluteAssetUrl(forceAvatar || system_avatar || fallbackAvatar) || fallbackAvatar;
    }

    if (isManageChatsDirectCharacterRow(rowContext)) {
        return toManageChatsAbsoluteAssetUrl(
            getManageChatsHtmlDirectCharacterAvatar(rowContext, fallbackAvatar)
            || originalAvatar
            || forceAvatar
            || fallbackAvatar,
        ) || fallbackAvatar;
    }

    if (isManageChatsGroupRow(rowContext)) {
        return toManageChatsAbsoluteAssetUrl(
            originalAvatar
            || forceAvatar
            || fallbackAvatar,
        ) || fallbackAvatar;
    }

    return toManageChatsAbsoluteAssetUrl(
        originalAvatar
        || forceAvatar
        || (message.is_system ? system_avatar : '')
        || (message.is_user ? default_user_avatar : '')
        || fallbackAvatar,
    ) || fallbackAvatar;
}

function escapeManageChatsCssUrl(url) {
    return String(url || '')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, '');
}

async function compressManageChatsHtmlAvatar(dataUrl, maxSize = 100, mimeType = 'image/webp', quality = 0.72) {
    return await new Promise((resolve, reject) => {
        const img = new Image();
        img.src = dataUrl;
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            if (!ctx) {
                reject(new Error('Canvas context is not available.'));
                return;
            }

            const sourceSize = Math.min(img.width, img.height);
            const sourceX = (img.width - sourceSize) / 2;
            const sourceY = (img.height - sourceSize) / 2;

            canvas.width = maxSize;
            canvas.height = maxSize;
            ctx.clearRect(0, 0, maxSize, maxSize);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, sourceX, sourceY, sourceSize, sourceSize, 0, 0, maxSize, maxSize);

            let compressed = canvas.toDataURL(mimeType, quality);
            if (!compressed.startsWith(`data:${mimeType}`)) {
                compressed = canvas.toDataURL('image/jpeg', quality);
            }

            resolve(compressed);
        };
        img.onerror = () => reject(new Error('Failed to load avatar image.'));
    });
}

async function buildManageChatsHtmlAvatarAssets(rowContext, visibleMessages, fallbackAvatar) {
    const sourceMap = new Map();
    const cssRules = [];
    let classIndex = 1;

    async function registerSource(source) {
        const normalizedSource = String(source || '').trim() || fallbackAvatar;
        if (sourceMap.has(normalizedSource)) {
            return sourceMap.get(normalizedSource);
        }

        const asset = {
            className: `avatar-asset-${classIndex++}`,
            hasImage: false,
        };

        sourceMap.set(normalizedSource, asset);

        try {
            const dataUrl = normalizedSource.startsWith('data:')
                ? normalizedSource
                : await urlContentToDataUri(normalizedSource, { cache: 'force-cache' });
            const compressed = await compressManageChatsHtmlAvatar(dataUrl);
            cssRules.push(`.avatar.${asset.className} { background-image: url("${escapeManageChatsCssUrl(compressed)}"); }`);
            asset.hasImage = true;
        } catch (error) {
            console.warn('Failed to embed avatar for HTML export:', normalizedSource, error);
        }

        return asset;
    }

    const fallbackAsset = await registerSource(fallbackAvatar);

    for (const message of visibleMessages) {
        const source = getManageChatsHtmlMessageAvatarUrl(rowContext, message, fallbackAvatar);
        await registerSource(source);
    }

    return {
        sourceMap,
        fallbackAsset,
        cssText: cssRules.join('\n        '),
    };
}

async function fetchManageChatsHtmlExportMessages(rowContext, filename, withMetadata = false) {
    if (rowContext?.rowType === 'orphan-character' && rowContext.orphanKey) {
        const response = await fetch('/api/chats/get', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                ch_name: rowContext.orphanKey,
                file_name: filename,
                avatar_url: makeOrphanAvatarUrl(rowContext.orphanKey),
            }),
            cache: 'no-cache',
        });

        if (!response.ok) {
            throw new Error('Could not load deleted character chat.');
        }

        return await response.json();
    }

    const ownerDetails = getManageChatsOwnerDetails(rowContext?.ownerContext);
    if (!ownerDetails.ownerContext) {
        throw new Error('Chat owner is not available.');
    }

    if (ownerDetails.isGroup) {
        const response = await fetch('/api/chats/group/get', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ id: filename, with_metadata: withMetadata }),
        });

        if (!response.ok) {
            throw new Error('Could not load group chat.');
        }

        return await response.json();
    }

    const response = await fetch('/api/chats/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            ch_name: ownerDetails.characterName,
            file_name: filename,
            avatar_url: ownerDetails.avatarUrl,
        }),
        cache: 'no-cache',
    });

    if (!response.ok) {
        throw new Error('Could not load character chat.');
    }

    return await response.json();
}

async function buildManageChatsHtmlExport(rowContext, filename, messages) {
    const ownerLabel = escapeManageChatsHtml(getManageChatsHtmlOwnerLabel(rowContext));
    const chatTitle = escapeManageChatsHtml(filename);
    const generatedDate = escapeManageChatsHtml(new Date().toLocaleString());
    const fallbackAvatar = getManageChatsHtmlFallbackAvatar(rowContext);
    const visibleMessages = getManageChatsHtmlVisibleMessages(messages);
    const { sourceMap, fallbackAsset, cssText: avatarCssText } = await buildManageChatsHtmlAvatarAssets(rowContext, visibleMessages, fallbackAvatar);

    let messageNumber = 1;
    const bodyHtml = visibleMessages.map((message) => {
        const rawText = String(message.extra?.display_text || message.mes || '');
        const safeText = formatManageChatsHtmlText(rawText);
        const displayName = escapeManageChatsHtml(message.name || (message.is_user ? name1 : getManageChatsHtmlOwnerLabel(rowContext)));
        const timestamp = escapeManageChatsHtml(message.send_date || '');
        const avatarUrl = getManageChatsHtmlMessageAvatarUrl(rowContext, message, fallbackAvatar);
        const avatarAsset = sourceMap.get(avatarUrl);
        const avatarClassName = escapeManageChatsHtml((avatarAsset?.hasImage ? avatarAsset : fallbackAsset)?.className || fallbackAsset.className);
        const isThought = rawText.includes('▶ Thought');
        const isOoc = rawText.includes('[OOC:') || rawText.includes('[Okia:');
        let messageClass = 'message';

        if (isOoc) {
            messageClass += ' ooc-message';
        } else if (message.is_system) {
            messageClass += ' system-message';
        }

        const messageHtml = isThought
            ? safeText.replace('▶ Thought', '<span class="thought-indicator" data-i18n="▶ Thought">▶ Thought</span><br>')
            : safeText;

        return `
            <div class="${messageClass}">
                <span class="message-number">#${messageNumber++}</span>
                <div class="avatar-container">
                    <div class="avatar ${avatarClassName}" role="img" aria-label="${displayName}"></div>
                </div>
                <div class="message-content">
                    <div class="message-header">
                        <span class="character-name">${displayName}</span>
                        <span class="timestamp">${timestamp || 'No timestamp'}</span>
                    </div>
                    <div class="message-text">${messageHtml}</div>
                </div>
            </div>
        `;
    }).join('');

    const emptyState = visibleMessages.length ? '' : `<div class="empty-state">${escapeManageChatsHtml(t`This chat is empty.`)}</div>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${chatTitle} - Chat Export</title>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: linear-gradient(135deg, #1a1a1a, #2d2d2d);
            color: #e0e0e0;
            margin: 0;
            padding: 20px;
            min-height: 100vh;
        }

        .container {
            max-width: 1200px;
            margin: 0 auto;
        }

        .header {
            text-align: center;
            margin-bottom: 30px;
        }

        .header h1 {
            color: #df9fe0;
            font-size: 2.5em;
            margin-bottom: 10px;
        }

        .header p {
            color: #b0b0b0;
            font-size: 1.05em;
        }

        .content {
            background: #2a2a2a;
            border-radius: 10px;
            padding: 30px;
            box-shadow: 0 5px 15px rgba(0, 0, 0, 0.3);
        }

        .message {
            display: flex;
            gap: 15px;
            margin-bottom: 25px;
            padding: 15px;
            background: #222222;
            border-radius: 5px;
            border-left: 3px solid #df9fe0;
            position: relative;
        }

        .message-number {
            position: absolute;
            top: 10px;
            left: 10px;
            color: #8a8a8a;
            font-size: 12px;
            font-weight: bold;
        }

        .avatar-container {
            flex-shrink: 0;
            width: 60px;
            height: 60px;
        }

        .avatar {
            width: 60px;
            height: 60px;
            border-radius: 5px;
            border: 2px solid #3d3d3d;
            background-position: center;
            background-repeat: no-repeat;
            background-size: cover;
        }

        ${avatarCssText}

        .message-content {
            flex-grow: 1;
            padding-left: 10px;
        }

        .message-header {
            display: flex;
            align-items: center;
            gap: 15px;
            margin-bottom: 10px;
            flex-wrap: wrap;
        }

        .character-name {
            font-weight: bold;
            font-size: 16px;
            color: #df9fe0;
        }

        .timestamp {
            color: #8a8a8a;
            font-size: 12px;
            font-style: italic;
        }

        .message-text {
            line-height: 1.6;
            white-space: pre-wrap;
            word-wrap: break-word;
        }

        .message-text em {
            color: #e6a1b1;
            font-style: italic;
        }

        .message-text strong {
            color: #df9fe0;
            font-weight: bold;
        }

        .thought-indicator {
            color: #6893cc;
            font-size: 14px;
        }

        .ooc-message {
            border-left-color: #6893cc;
            background: #1a1a2e;
        }

        .system-message {
            border-left-color: #ff6b6b;
            background: #2d1b1b;
        }

        .empty-state {
            color: #b0b0b0;
            text-align: center;
            padding: 30px 0;
        }

        @media print {
            body {
                background: white;
                color: black;
                padding: 0;
            }

            .content {
                box-shadow: none;
                background: transparent;
            }

            .message {
                page-break-inside: avoid;
                border: 1px solid #ddd;
                background: #f9f9f9;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <header class="header">
            <h1>${chatTitle}</h1>
            <p>${ownerLabel}</p>
            <p><span data-i18n="Exported">Exported</span> ${generatedDate}</p>
        </header>
        <main class="content">
            ${bodyHtml || emptyState}
        </main>
    </div>
</body>
</html>`;
}

/** Bind EPUB preferences to the existing account settings. */
function initEpubSettings() {
    power_user.epub = { ...EPUB_DEFAULTS, ...power_user.epub };
    const fields = $('#epub-settings-fields').empty();
    const labels = {
        title: t`Default title`, author: t`Default author`, language: t`Language`,
        strategy: t`Chapter creation`, messages: t`Messages per chapter`, words: t`Words per chapter`,
        speaker: t`Include speaker`, timestamps: t`Include timestamps`, avatars: t`Include avatars`,
        numbers: t`Include message numbers`, borders: t`Include message borders`, css: t`Custom ePub CSS`,
    };
    const strategies = { messages: t`Every X messages`, words: t`Every X words`, bookmarks: t`Named bookmarks`, memory: t`Attached Memory Book` };
    for (const [key, label] of Object.entries(labels)) {
        const value = power_user.epub[key];
        const row = $('<label>').appendTo(fields);
        const input = key === 'strategy' ? $('<select>') : key === 'css' ? $('<textarea rows="8">') : $('<input>');
        if (key === 'strategy') for (const [id, name] of Object.entries(strategies)) input.append($('<option>').val(id).text(name));
        if (typeof value === 'boolean') {
            row.addClass('checkbox_label').append(input.attr('type','checkbox').prop('checked',value), $('<span>').text(label));
        } else {
            row.append($('<span>').text(label), input.addClass('text_pole').val(value));
            if (key === 'css') {
                input.attr('id','epub-custom-css').addClass('monospace');
                $('<button type="button" class="menu_button menu_button_icon editor_maximize fa-solid fa-maximize">')
                    .attr({ 'data-for':'epub-custom-css','title':t`Expand the editor`,'aria-label':t`Expand the editor` }).insertBefore(input);
            }
            if (typeof value === 'number') input.attr({ type:'number', min:1, step:1 });
            if (key === 'language') {
                input.attr({ placeholder:getCurrentLocale(),list:'epub-language-options' });
                const list = $('<datalist id="epub-language-options">').appendTo(row);
                const names = new Intl.DisplayNames([getCurrentLocale()],{ type:'language' });
                for (const lang of new Set([getCurrentLocale(),'en','de','fr','ja','pt','ru','es','zh','ko','ar','it','nl','pl','uk'])) {
                    list.append($('<option>').val(lang).text(names.of(lang)));
                }
            }
        }
        row.attr('data-epub-setting',key);
        input.on('change input', () => {
            power_user.epub[key] = typeof value === 'boolean' ? input.prop('checked') : typeof value === 'number' ? Number(input.val()) : String(input.val());
            if (key === 'css') {
                try {
                    validateEpubCss(power_user.epub.css);
                    input[0].setCustomValidity('');
                } catch {
                    input[0].setCustomValidity(t`Invalid ePub CSS.`);
                }
            }
            fields.find('[data-epub-setting="messages"]').toggle(power_user.epub.strategy === 'messages');
            fields.find('[data-epub-setting="words"]').toggle(power_user.epub.strategy === 'words');
            saveSettingsDebounced();
        });
    }
    fields.find('[data-epub-setting="messages"]').toggle(power_user.epub.strategy === 'messages');
    fields.find('[data-epub-setting="words"]').toggle(power_user.epub.strategy === 'words');
    $('<small>').text(t`Disable all message formatting options for continuous prose.`).appendTo(fields);
    $('<button type="button" class="menu_button menu_button_icon">').text(t`Restore Defaults`).appendTo(fields).on('click', async () => {
        if (await Popup.show.confirm(t`Restore Defaults`, t`Restore ePub settings?`)) {
            power_user.epub = { ...EPUB_DEFAULTS };
            initEpubSettings();
            saveSettingsDebounced();
        }
    });
}

/** Decode trusted local artwork into a portrait cover without uploading anything. */
async function epubCover(sources, split = false) {
    const images = [];
    for (const candidates of sources) {
        for (const source of Array.isArray(candidates) ? candidates : [candidates]) {
            if (!source) continue;
            try {
                const url = new URL(source, location.href);
                if (url.origin !== location.origin && !['blob:', 'data:'].includes(url.protocol)) continue;
                if (url.origin === location.origin && !['blob:', 'data:'].includes(url.protocol) && !/^\/(user\/images\/|characters\/|User%20Avatars\/|thumbnail$|img\/)/i.test(url.pathname)) continue;
                const response = await fetch(url, { redirect:'error' });
                if (!response.ok) continue;
                const blob = await response.blob();
                if (!/^image\/(jpeg|png|webp|gif)$/.test(blob.type)) continue;
                images.push(await createImageBitmap(blob));
                break;
            } catch { /* Try the next available portrait. */ }
        }
    }
    if (!images.length) return null;
    const canvas = document.createElement('canvas');
    canvas.width = split ? 1600 : Math.min(images[0].width,1600);
    canvas.height = split ? 2560 : Math.min(2560, Math.round(images[0].height * canvas.width / images[0].width));
    if (!split && images[0].height > 2560) canvas.width = Math.max(1, Math.round(images[0].width * canvas.height / images[0].height));
    const ctx = canvas.getContext('2d');
    const columns = images.length === 1 ? 1 : 2;
    const rows = Math.ceil(images.length / columns);
    for (const [i, bitmap] of images.entries()) {
        const w = images.length === 3 && i === 2 ? canvas.width : canvas.width / columns, h = canvas.height / rows;
        const scale = Math.max(w / bitmap.width, h / bitmap.height);
        ctx.drawImage(bitmap,(bitmap.width - w / scale) / 2,(bitmap.height - h / scale) / 2,w / scale,h / scale,(i % columns) * w,Math.floor(i / columns) * h,w,h);
        bitmap.close();
    }
    return new Promise(resolve => canvas.toBlob(resolve,'image/png'));
}

/** Edit only problem ranges, checking the draft against the entire book before confirmation. */
async function correctEpubRanges(ranges, conflicts, uuids, snapshot) {
    const content = $('<div>').append($('<h3>').text(t`Review memory ranges`),
        $('<p>').text(t`Correct overlapping or invalid memory ranges. Each message can belong to only one memory.`));
    const rows = new Map();
    function showIssues(issues) {
        for (const range of issues) {
            if (rows.has(range)) continue;
            const row = $('<fieldset class="flex-container">').appendTo(content);
            $('<legend>').text(t`Memory #${range.number}`).appendTo(row);
            const inputs = ['index', 'end'].map(key => {
                const label = $('<label class="flex1">').text(key === 'index' ? t`Start: Message #` : t`End: Message #`).appendTo(row);
                const input = $('<input class="text_pole" type="number" required min="0" step="1">').attr('max', uuids.length - 1).appendTo(label);
                if (Number.isInteger(range[key]) && range[key] >= 0) input.val(range[key]);
                return input[0];
            });
            rows.set(range, { inputs, index:range.index, end:range.end });
        }
    }
    showIssues(conflicts);
    const popup = new Popup(content, POPUP_TYPE.CONFIRM, '', {
        wide:true, okButton:t`Save ranges to the attached Memory Book and export ePub`,
        onClosing(current) {
            if (current.result !== POPUP_RESULT.AFFIRMATIVE) return true;
            for (const [range, { inputs }] of rows) {
                if (!inputs.every(input => input.reportValidity())) return false;
                [range.index, range.end] = inputs.map(input => input.valueAsNumber);
            }
            const issues = conflictingEpubRanges(ranges, uuids.length);
            if (!issues.size) return true;
            showIssues(issues);
            const numbers = [...issues].map(range => range.number).join(', ');
            toastr.warning(t`Review memory ranges` + ' (' + numbers + ')');
            rows.get(issues.values().next().value).inputs[0].focus();
            return false;
        },
    });
    if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return false;
    const changes = [];
    for (const [{ id, index, end }, original] of rows) {
        if (index === original.index && end === original.end) continue;
        const startUuid = uuids[index], endUuid = uuids[end];
        if (!isValidAikobotsUuid(startUuid) || !isValidAikobotsUuid(endUuid)) {
            toastr.error(t`Open this chat to finish migration before correcting memory ranges.`);
            return false;
        }
        changes.push({ id, index, end, startUuid, endUuid });
    }
    try {
        const response = await fetch('/api/worldinfo/epub-ranges', {
            method:'POST', headers:getRequestHeaders(), body:JSON.stringify({ ...snapshot, changes }),
        });
        if (response.status !== 204) throw new Error();
    } catch {
        toastr.error(t`The save could not be confirmed. Reload and review the Memory Book before trying again.`);
        return false;
    }
    worldInfoCache.delete(snapshot.name);
    reloadEditor(snapshot.name);
    return true;
}

/** Resolve chapter boundaries using original logical message positions. */
async function epubBoundaries(strategy, metadata, messages, filename, chatRef, revision) {
    let entries;
    if (strategy === 'bookmarks') {
        entries = (metadata.bookmarks || []).map(b => ({ index:Number(b.messageNum),title:String(b.title ?? '') }));
    } else if (strategy === 'memory') {
        const name = metadata.world_info;
        if (!name || getSecureWorldNames().includes(name)) throw new Error('Unavailable memory book');
        const response = await fetch('/api/worldinfo/get', { method:'POST', headers:getRequestHeaders(), body:JSON.stringify({ name,storage:'user',epub_chapters:true }) });
        if (!response.ok) throw new Error('Unavailable memory book');
        const result = await response.json();
        if (result.metadata?.storage !== 'user' || result.metadata?.shadowingSecure) throw new Error('Unavailable memory book');
        const uuids = messages.map(message => message[AIKOBOTS_MESSAGE_UUID_KEY]);
        entries = epubMemoryRanges(result.data.entries, uuids, filename);
        const conflicts = conflictingEpubRanges(entries, messages.length);
        if (conflicts.size && !await correctEpubRanges(entries, conflicts, uuids, {
            name, chatRef, revision, version:result.metadata.version,
        })) return null;
        if (!entries.length) {
            toastr.error(t`No numbered base memories were found for this chat. Choose another chapter option.`);
            return null;
        }
        return entries.sort((a,b) => a.index - b.index);
    } else return [];
    if (!entries.length || entries.some(e => !Number.isInteger(e.index) || e.index < 0 || e.index >= messages.length)) throw new Error('Unavailable chapter boundaries');
    entries.sort((a,b) => a.index - b.index);
    const result = [];
    for (const entry of entries) {
        const previous = result.at(-1);
        if (previous?.index === entry.index) {
            if (previous.title !== entry.title) (previous.aliases ??= []).push(entry.title);
        } else result.push(entry);
    }
    return result;
}

/** Open the per-export draft and generate an EPUB from the selected chat. */
async function exportManageChatsEpub(rowContext, filename) {
    $('#epub-return-export').remove();
    let payload;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            payload = await fetchManageChatsHtmlExportMessages(rowContext, filename, true);
            if (!Array.isArray(payload) && !Array.isArray(payload?.messages)) throw new Error();
            break;
        } catch (error) {
            // Fetch rejects interrupted transfers with TypeError. Retry only the read, never the save.
            if (attempt || !(error instanceof TypeError)) {
                throw new Error(t`Could not load the chat for ePub export. Check your connection and try again.`);
            }
            await delay(250);
        }
    }
    const records = Array.isArray(payload) ? payload : payload.messages;
    const metadata = payload.chat_metadata || records[0]?.chat_metadata || {};
    const messages = Array.isArray(payload) ? records.slice(1) : records;
    const owner = getManageChatsOwnerDetails(rowContext?.ownerContext);
    const settings = () => ({ ...EPUB_DEFAULTS,...power_user.epub });
    const baseName = filename.replace(/\.(jsonl|sqlite)$/i,'');
    const resolve = value => String(value).replaceAll('{{chat}}',baseName).replaceAll('{{user}}',name1);
    const persona = [metadata.persona ? getUserAvatar(metadata.persona) : '', [...messages].reverse().find(m => m.is_user && m.force_avatar)?.force_avatar, getUserAvatar(user_avatar)];
    const character = [owner.avatarUrl && owner.avatarUrl !== 'none' ? '/characters/' + encodeURIComponent(owner.avatarUrl) : '', getManageChatsHtmlDirectCharacterAvatar(rowContext,getManageChatsHtmlFallbackAvatar(rowContext))];
    const sources = owner.isGroup ? getGroupAvatar(owner.group).find('img').map((_,img) => img.src).get() : [persona,character];
    const defaultCover = await epubCover(sources,!owner.isGroup || sources.length > 1);
    let cover = defaultCover;
    let title = resolve(settings().title);
    let author = resolve(settings().author);
    async function show() {
        const content = $('<div class="epub-export-popup flex-container flexFlowColumn">');
        content.append($('<h3>').text(t`Download ePub`));
        const titleInput = $('<input class="text_pole">').val(title);
        const authorInput = $('<input class="text_pole">').val(author);
        content.append($('<label>').text(t`Title`).append(titleInput),$('<label>').text(t`Author`).append(authorInput));
        const preview = $('<img class="epub-cover-preview" alt="">').appendTo(content);
        let previewUrl;
        function update() {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            previewUrl = cover ? URL.createObjectURL(cover) : '';
            preview.attr('src',previewUrl).toggle(Boolean(cover));
        }
        update();
        const buttons = $('<div class="epub-actions flex-container">').appendTo(content);
        const button = (label, action) => $('<button type="button" class="menu_button menu_button_icon">').text(label).appendTo(buttons).on('click',action);
        const upload = $('<input type="file" accept="image/jpeg,image/png,image/webp" hidden>').appendTo(content);
        button(t`Upload Cover`, () => upload.trigger('click'));
        upload.on('change',async () => {
            const file = upload[0].files[0];
            if (!file) return;
            const url = URL.createObjectURL(file);
            const next = await epubCover([url]);
            URL.revokeObjectURL(url);
            if (next) { cover = next; update(); } else toastr.error(t`Invalid cover image.`);
        });
        button(t`Restore Default Cover`, () => { cover = defaultCover; update(); });
        button(t`Remove Cover`, () => { cover = null; update(); });
        const gallery = $('<div class="flex-container flexFlowColumn">').appendTo(content);
        button(t`Choose from Gallery`, async () => {
            try {
                gallery.empty();
                const response = await fetch('/api/images/folders',{ method:'POST',headers:getRequestHeaders(),body:'{}' });
                if (!response.ok) throw new Error();
                const folders = await response.json();
                const select = $('<select>').appendTo(gallery);
                for (const folder of folders) select.append($('<option>').val(folder).text(folder));
                const preferred = owner.isGroup ? String(owner.groupId) : extension_settings.gallery?.folders?.[owner.avatarUrl] || owner.characterName;
                if (folders.includes(preferred)) select.val(preferred);
                const pictures = $('<div class="epub-actions flex-container">').appendTo(gallery);
                async function list() {
                    pictures.empty();
                    const folder = select.val();
                    if (!folder) return;
                    const response = await fetch('/api/images/list',{ method:'POST',headers:getRequestHeaders(),body:JSON.stringify({ folder }) });
                    if (!response.ok) throw new Error();
                    for (const file of await response.json()) {
                        const source = '/user/images/' + encodeURIComponent(folder) + '/' + encodeURIComponent(file);
                        $('<button type="button" class="menu_button menu_button_icon">').attr('aria-label',file).append($('<img class="epub-gallery-thumb">').attr({ src:source,alt:file,loading:'lazy' })).appendTo(pictures).on('click',async () => {
                            const next = await epubCover([source]);
                            if (next) { cover = next; update(); gallery.empty(); } else toastr.error(t`Invalid cover image.`);
                        });
                    }
                }
                select.on('change',() => list().catch(() => toastr.error(t`Could not export ePub.`)));
                await list();
            } catch { toastr.error(t`Could not export ePub.`); }
        });
        content.append($('<div>').text(t`Language` + ': ' + (settings().language || getCurrentLocale())));
        const strategy = $('<select>').attr('aria-label',t`Chapter creation`).appendTo(content);
        for (const [value,label] of Object.entries({ messages:t`Every X messages`,words:t`Every X words`,bookmarks:t`Named bookmarks`,memory:t`Attached Memory Book` })) strategy.append($('<option>').val(value).text(label));
        strategy.val(settings().strategy);
        strategy.find('[value="bookmarks"]').prop('disabled',!metadata.bookmarks?.length);
        strategy.find('[value="memory"]').prop('disabled',!metadata.world_info || getSecureWorldNames().includes(metadata.world_info));
        const popup = new Popup(content,POPUP_TYPE.CONFIRM,'',{ wide:true,okButton:t`Download ePub`,customButtons:[{ text:t`Customize ePub Settings`,result:POPUP_RESULT.CUSTOM1,classes:['menu_button_icon'] }],onClosing:(currentPopup) => {
            title = xmlText(titleInput.val()).trim();
            author = xmlText(authorInput.val()).trim();
            if (currentPopup.result === POPUP_RESULT.AFFIRMATIVE && !title) {
                titleInput[0].setCustomValidity(t`Title is required.`);
                titleInput[0].reportValidity();
                return false;
            }
            if (currentPopup.result === POPUP_RESULT.AFFIRMATIVE && !strategy.val()) {
                toastr.warning(t`Choose an available chapter strategy.`);
                return false;
            }
            return true;
        } });
        titleInput.on('input',()=>titleInput[0].setCustomValidity(''));
        popup.dlg.classList.add('epub-export-dialog');
        const result = await popup.show();
        URL.revokeObjectURL(previewUrl || '');
        if (result === POPUP_RESULT.CUSTOM1) {
            $('#select_chat_cross').trigger('click');
            if (!$('#Backgrounds').hasClass('openDrawer')) $('#backgrounds-drawer-toggle').trigger('click');
            const drawer = $('#epub-settings');
            if (!drawer.children('.inline-drawer-content').is(':visible')) drawer.children('.inline-drawer-toggle').trigger('click');
            drawer[0].scrollIntoView({ block:'nearest' });
            $('#epub-return-export').remove();
            $('<button id="epub-return-export" type="button" class="menu_button menu_button_icon">').text(t`Return to Export`).appendTo(drawer.children('.inline-drawer-content')).one('click',async function () {
                $(this).remove();
                if ($('#Backgrounds').hasClass('openDrawer')) $('#backgrounds-drawer-toggle').trigger('click');
                await show();
            });
            return;
        }
        if (result !== POPUP_RESULT.AFFIRMATIVE) return;
        let loader;
        let notice;
        let stage = 'settings';
        try {
            const config = { ...settings(),strategy:String(strategy.val() || settings().strategy) };
            if (!title || !Number.isSafeInteger(config.messages) || config.messages < 1 || !Number.isSafeInteger(config.words) || config.words < 1) throw new Error();
            const language = Intl.getCanonicalLocales(config.language || getCurrentLocale())[0];
            stage = config.strategy;
            const chatRef = owner.isGroup ? { type:'group', chatId:filename } : {
                type:'character', fileName:filename,
                avatarUrl:rowContext?.rowType === 'orphan-character' ? makeOrphanAvatarUrl(rowContext.orphanKey) : owner.avatarUrl,
            };
            const revision = (Array.isArray(payload) ? records[0] : payload)?.chat_revision ?? 0;
            const boundaries = await epubBoundaries(config.strategy,metadata,messages,baseName,chatRef,revision);
            if (boundaries === null) return;
            stage = 'format';
            loader = showLoader();
            notice = toastr.info(t`Generating ePub…`,'',{ timeOut:0,extendedTimeOut:0 });
            const blob = await generateEpub({ messages,settings:config,title,author,language,cover,boundaries,format:formatManageChatsHtmlText,avatar:m => getManageChatsHtmlMessageAvatarUrl(rowContext,m,getManageChatsHtmlFallbackAvatar(rowContext)),speaker:m => m.name || (m.is_user ? name1 : getManageChatsHtmlOwnerLabel(rowContext)),chapterLabel:n => t`Chapter ${n}`,prologue:t`Prologue`,onStage: next => { stage = next; },progress:(done,total) => {
                notice?.find('.toast-message').text(t`Generating ePub…` + ' ' + Math.round(100 * done / Math.max(1,total)) + '%');
            } });
            stage = 'download';
            download(blob, title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_') + '.epub','application/epub+zip');
            toastr.success(t`Chat saved to ePub`);
        } catch {
            const errors = {
                settings: t`Check the language and chapter sizes in ePub settings.`,
                memory: t`Could not create ePub chapters from the attached Memory Book. Try splitting by message count.`,
                bookmarks: t`Could not create ePub chapters from bookmarks. Try splitting by message count.`,
                library: t`Could not load the ZIP library for ePub export. Reload the page and try again.`,
                css: t`Invalid ePub CSS.`,
                format: t`Could not format the chat as ePub chapters.`,
                package: t`Could not package the ePub file. Try exporting without avatars or a cover.`,
                download: t`Could not start the ePub download. Check your browser’s download settings.`,
            };
            toastr.error(errors[stage] || t`Could not export ePub.`);
        } finally {
            if (notice) toastr.clear(notice);
            if (loader) await hideLoader(loader);
        }
    }
    await show();
}

async function exportManageChatsChatAsHtml(rowContext, filename) {
    const messages = await fetchManageChatsHtmlExportMessages(rowContext, filename);
    const html = await buildManageChatsHtmlExport(rowContext, filename, messages);
    download(html, `${filename.replace(/\.(jsonl|sqlite)$/i, '')}.html`, 'text/html');
    await delay(250);
    toastr.success(t`Chat saved to HTML`);
}

async function exportManageChatsOwnerChat(ownerContext, filename, format) {
    const details = getManageChatsOwnerDetails(ownerContext);
    if (!details.ownerContext) {
        return;
    }

    const body = {
        is_group: details.isGroup,
        avatar_url: details.avatarUrl || null,
        file: filename,
        exportfilename: `${filename.replace(/\.(jsonl|sqlite)$/i, '')}.${format}`,
        format: format,
    };

    const response = await fetch('/api/chats/export', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: getRequestHeaders(),
    });
    const data = await response.json();

    if (!response.ok) {
        await delay(250);
        toastr.error(t`Error: ${data.message}`);
        return;
    }

    const mimeType = format == 'txt' ? 'text/plain' : 'application/octet-stream';
    await delay(250);
    toastr.success(data.message);

    if (data.is_binary) {
        const byteCharacters = atob(data.result);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = body.exportfilename;
        a.click();
        URL.revokeObjectURL(url);
    } else {
        download(data.result, body.exportfilename, mimeType);
    }
}

async function renameOrphanCharacterChat(orphanKey, oldFileName, newFileName) {
    const response = await fetch('/api/chats/rename', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            is_group: false,
            avatar_url: makeOrphanAvatarUrl(orphanKey),
            original_file: oldFileName,
            renamed_file: newFileName.trim(),
        }),
    });

    if (!response.ok) {
        throw new Error('Unsuccessful request.');
    }
}

async function deleteOrphanCharacterChat(orphanKey, fileName) {
    const avatarUrl = makeOrphanAvatarUrl(orphanKey);
    let revisionFields;
    try {
        revisionFields = await getCharacterChatDeleteRevisionFields(avatarUrl, fileName);
    } catch (error) {
        reportCharacterChatDeleteRevisionError(error);
        throw error;
    }

    const response = await fetch('/api/chats/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            chatfile: fileName,
            avatar_url: avatarUrl,
            ...revisionFields,
        }),
    });

    if (!response.ok) {
        throw new Error('Failed to delete chat for deleted character.');
    }
}

async function exportOrphanCharacterChat(orphanKey, filename, format) {
    const body = {
        is_group: false,
        avatar_url: makeOrphanAvatarUrl(orphanKey),
        file: filename,
        exportfilename: `${filename.replace(/\.(jsonl|sqlite)$/i, '')}.${format}`,
        format: format,
    };

    const response = await fetch('/api/chats/export', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: getRequestHeaders(),
    });
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Failed to export chat.');
    }

    const mimeType = format == 'txt' ? 'text/plain' : 'application/octet-stream';
    await delay(250);
    toastr.success(data.message);

    if (data.is_binary) {
        const byteCharacters = atob(data.result);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = body.exportfilename;
        a.click();
        URL.revokeObjectURL(url);
    } else {
        download(data.result, body.exportfilename, mimeType);
    }
}

export async function openManageChatsOrphanCharacterChat(orphanKey, fileName) {
    if (!orphanKey || !fileName) {
        return;
    }

    const response = await fetch('/api/chats/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            ch_name: orphanKey,
            file_name: fileName,
            avatar_url: makeOrphanAvatarUrl(orphanKey),
        }),
        cache: 'no-cache',
    });

    if (!response.ok) {
        toastr.error(t`Could not load deleted character chat.`);
        return;
    }

    const messages = await response.json();
    const container = $('<div class="flex-container flexFlowColumn gap8px"></div>');
    container.append($('<div class="nameText"></div>').text(fileName));
    container.append($('<div class="text_muted"></div>').text(orphanKey));

    let hasVisibleMessages = false;
    messages.forEach((message, index) => {
        if (!message || (!message.mes && !message.extra?.display_text)) {
            return;
        }

        hasVisibleMessages = true;
        const displayName = message.name || (message.is_user ? name1 : orphanKey);
        const block = $('<div class="flex-container flexFlowColumn gap4px"></div>');
        block.append($('<div class="nameText"></div>').text(displayName));
        block.append($('<div class="mes_text"></div>').html(messageFormatting(
            message.extra?.display_text || message.mes || '',
            displayName,
            !!message.is_system,
            !!message.is_user,
            -1,
            {},
            false,
        )));
        container.append(block);
    });

    if (!hasVisibleMessages) {
        container.append($('<div class="text_muted"></div>').text(t`This chat is empty.`));
    }

    await callGenericPopup(container, POPUP_TYPE.TEXT, '', {
        large: true,
        wide: true,
        allowVerticalScrolling: true,
    });
}

/** Uses the same sort order for newly fetched summaries and existing rows. */
function getManageChatsSortComparator() {
    return createChatSortComparator(
        String($('#manage_chats_sort_field').val()),
        String($('#manage_chats_sort_direction').val()),
        getCurrentLocale() || undefined,
    );
}

/** Moves existing rows within each heading so selection and row actions survive sorting. */
function sortManageChatsRows() {
    const container = document.getElementById('select_chat_div');
    const compare = getManageChatsSortComparator();
    let rows = [];
    const flush = boundary => {
        rows.sort((a, b) => compare($(a).data('chat-sort'), $(b).data('chat-sort')));
        for (const row of rows) container.insertBefore(row, boundary);
        rows = [];
    };
    for (const child of Array.from(container.children)) {
        if (child.matches('.select_chat_block_wrapper')) rows.push(child);
        else flush(child);
    }
    flush(null);
}

function appendManageChatsRow(target, chat, options = {}) {
    const template = $('#past_chat_template .select_chat_block_wrapper').clone();
    template.data('chat-sort', {
        file_name: chat.file_name,
        file_size_bytes: chat.file_size_bytes,
        message_count: chat.message_count,
        last_mes: chat.last_mes,
    });
    const chatBlock = template.find('.select_chat_block');
    chatBlock.attr('file_name', chat.file_name);
    setManageChatsRowContext(template, options.rowContext);
    setManageChatsRowContext(chatBlock, options.rowContext);
    template.find('.avatar img').attr('src', options.avatarImgURL || default_avatar);
    template.find('.select_chat_block_filename').text(chat.file_name);
    template.find('.chat_file_size').text(t`(${chat.file_size},`);
    template.find('.chat_messages_num').text(`${chat.message_count} 💬)`);
    template.find('.select_chat_block_mes').text(chat.preview_message || '');
    template.find('.PastChat_cross').attr('file_name', chat.file_name);
    template.find('.chat_messages_date').text(timestampToMoment(chat.last_mes).format('lll'));

    template.find('.renameChatButton, .exportRawChatButton, .exportChatButton, .PastChat_cross').each((_, element) => {
        setManageChatsRowContext(element, options.rowContext);
    });

    if (options.isSelected) {
        chatBlock.attr('highlight', String(true));
    }

    target.append(template);
    syncManageChatsBulkRowSelection(chatBlock);

    if (Array.isArray(options.highlightNames) && options.highlightNames.includes(chat.file_name)) {
        const templateOffset = template.offset().top - template.parent().offset().top;
        $('#select_chat_div').scrollTop(templateOffset);
        flashHighlight(template, debounce_timeout.extended);
    }
}


async function displayDeletedCharacterChats(orphanKey = manageChatsSelectedOrphanKey, highlightNames = []) {
    manageChatsMode = 'deleted';
    initManageChatsUi();
    resetManageChatsBulkSelectMode();
    refreshManageChatsModeUi();
    syncManageChatsBackupsBrowser({ enabled: false });
    try {
        await fetchManageChatsOrphanEntries();
    } catch (error) {
        console.error('Error loading deleted character chats:', error);
        $('#select_chat_div').empty().append(`<div class="text_muted padding10px">${t`Could not load chats for deleted characters.`}</div>`);
        $('#select_chat_search').val('').off('input');
        return;
    }
    const nextOrphanKey = orphanKey && findManageChatsOrphanEntry(orphanKey)
        ? String(orphanKey)
        : (manageChatsOrphanEntries[0]?.orphan_key ? String(manageChatsOrphanEntries[0].orphan_key) : null);

    manageChatsSelectedOrphanKey = nextOrphanKey;
    populateManageChatsOrphanSelect(nextOrphanKey);
    updateManageChatsDeletedHeader(nextOrphanKey);

    $('#select_chat_div').empty();
    $('#select_chat_search').val('').off('input');

    if (!manageChatsOrphanEntries.length) {
        $('#select_chat_div').append(`<div class="text_muted padding10px">${t`No chats for deleted characters were found.`}</div>`);
        return;
    }

    if (!nextOrphanKey) {
        $('#select_chat_div').append(`<div class="text_muted padding10px">${t`Choose a deleted character`}</div>`);
        return;
    }

    const renderDeletedCharacterChats = async (searchQuery = '') => {
        const requestId = ++manageChatsDeletedSearchRequestId;
        const trimmedQuery = String(searchQuery || '').trim();
        let entries = manageChatsOrphanEntries;

        if (trimmedQuery) {
            try {
                entries = await fetchManageChatsOrphanEntries({
                    query: trimmedQuery,
                    orphanKey: manageChatsSelectedOrphanKey,
                    updateCache: false,
                });
            } catch (error) {
                if (requestId !== manageChatsDeletedSearchRequestId) {
                    return;
                }

                console.error('Error searching deleted character chats:', error);
                $('#select_chat_div').empty().append(`<div class="text_muted padding10px">${t`Could not load chats for deleted characters.`}</div>`);
                return;
            }
        }

        if (requestId !== manageChatsDeletedSearchRequestId) {
            return;
        }

        const entry = entries.find(item => String(item?.orphan_key) === String(manageChatsSelectedOrphanKey)) ?? null;
        $('#select_chat_div').empty();

        if (!entry) {
            $('#select_chat_div').append(`<div class="text_muted padding10px">${trimmedQuery ? t`No chats matched your search.` : t`Choose a deleted character`}</div>`);
            return;
        }

        const directChats = entry.direct_chats || [];
        const relatedGroups = entry.related_groups || [];

        if (directChats.length) {
            $('#select_chat_div').append(`<div class="manage_chats_section_title">${t`Character chats`}</div>`);
            [...directChats].sort(getManageChatsSortComparator()).forEach((chat) => appendManageChatsRow($('#select_chat_div'), chat, {
                avatarImgURL: default_avatar,
                rowContext: { rowType: 'orphan-character', orphanKey: entry.orphan_key },
                highlightNames,
            }));
        }

        const groupsWithChats = relatedGroups.filter(group => (group.chats || []).length > 0);
        if (groupsWithChats.length) {
            $('#select_chat_div').append(`<div class="manage_chats_section_title">${t`Group chats`}</div>`);
            groupsWithChats.forEach((group) => {
                $('#select_chat_div').append($('<div class="manage_chats_group_title"></div>').text(group.name || group.id));
                const groupDetails = getManageChatsOwnerDetails({ type: 'group', id: group.id });
                const currentGroupChat = groupDetails.group?.chat_id || '';

                [...group.chats].sort(getManageChatsSortComparator()).forEach((chat) => appendManageChatsRow($('#select_chat_div'), chat, {
                    avatarImgURL: group.avatar_url || default_avatar,
                    rowContext: {
                        rowType: 'orphan-group',
                        orphanKey: entry.orphan_key,
                        groupId: group.id,
                        ownerContext: { type: 'group', id: group.id },
                    },
                    highlightNames,
                    isSelected: String(currentGroupChat).replace(/\.(jsonl|sqlite)$/i, '') === String(chat.file_name).replace(/\.(jsonl|sqlite)$/i, ''),
                }));
            });
        }

        if (!trimmedQuery) await displayUnmigratedChats({ avatarUrl: makeOrphanAvatarUrl(entry.orphan_key) }, entry.orphan_key);
        if (!directChats.length && !groupsWithChats.length && !entry.has_unmigrated) {
            $('#select_chat_div').append(`<div class="text_muted padding10px">${t`No chats matched your search.`}</div>`);
        }
    };

    await renderDeletedCharacterChats('');

    const debouncedDisplay = debounce((searchQuery) => {
        void renderDeletedCharacterChats(searchQuery);
    });

    $('#select_chat_search').on('input', function () {
        debouncedDisplay($(this).val());
    });
}

/**
 * Displays the past chats for a character or a group based on the selected context.
 * The function first fetches the chats, processes them, and then displays them in
 * the HTML. It also has a built-in search functionality that allows filtering the
 * displayed chats based on a search query.
 * @param {string[]} hightlightNames - An array of chat names to highlight
 * @param {ManageChatsOwnerContext?} [ownerContext]
 */
export async function displayPastChats(hightlightNames = [], ownerContext = getCurrentManageChatsOwner()) {
    manageChatsMode = 'owners';
    initManageChatsUi();
    resetManageChatsBulkSelectMode();
    refreshManageChatsModeUi();
    const details = getManageChatsOwnerDetails(ownerContext);
    populateManageChatsOwnerSelect(details.ownerContext);
    updateManageChatsHeader(details.ownerContext);

    if (!details.ownerContext) {
        syncManageChatsBackupsBrowser({ enabled: false });
        $('#select_chat_div').empty();
        $('#select_chat_search').val('').off('input');
        $('#select_chat_div').append(`<div class="text_muted padding10px">${t`Choose a character`}</div>`);
        return;
    }

    $('#select_chat_div').empty();
    $('#select_chat_search').val('').off('input');

    await displayChats('', details, hightlightNames);

    const debouncedDisplay = debounce((searchQuery) => {
        displayChats(searchQuery, getManageChatsOwnerDetails(details.ownerContext), []);
    });

    $('#select_chat_search').on('input', function () {
        const searchQuery = $(this).val();
        debouncedDisplay(searchQuery);
    });

    setTimeout(function () {
        const textSearchElement = $('#select_chat_search');
        textSearchElement.trigger('click').trigger('focus').trigger('select');
    }, 200);

    syncManageChatsBackupsBrowser({ enabled: true, ownerDetails: details });
}

async function displayChats(searchQuery, chatDetails, highlightNames) {
    try {
        const ownerContext = normalizeManageChatsOwner(chatDetails?.ownerContext);
        if (!ownerContext) {
            $('#select_chat_div').empty();
            return;
        }

        const trimExtension = (fileName) => String(fileName).replace(/\.(jsonl|sqlite)$/i, '');
        const filteredData = await fetchChatSearchResults({
            query: searchQuery,
            avatarUrl: chatDetails.isGroup ? null : chatDetails.avatarUrl,
            groupId: chatDetails.isGroup ? chatDetails.groupId : null,
            requestHeaders: getRequestHeaders(),
        });
        $('#select_chat_div').empty();

        filteredData.sort(getManageChatsSortComparator());

        for (const chat of filteredData) {
            const isSelected = trimExtension(chatDetails.sessionName) === trimExtension(chat.file_name);
            appendManageChatsRow($('#select_chat_div'), chat, {
                avatarImgURL: chatDetails.avatarImgURL,
                rowContext: {
                    rowType: ownerContext.type === 'group' ? 'live-group' : 'live-character',
                    ownerContext,
                    groupId: ownerContext.type === 'group' ? ownerContext.id : null,
                },
                highlightNames,
                isSelected,
            });
        }
        if (!searchQuery) await displayUnmigratedChats(chatDetails);
    } catch (error) {
        console.error('Error loading chats:', error);
        toastr.error(translate('Could not load chat data. Try reloading the page.'));
    }
}

export function selectRightMenuWithAnimation(selectedMenuId) {
    const displayModes = {
        'rm_group_chats_block': 'flex',
        'rm_api_block': 'grid',
        'rm_characters_block': 'flex',
    };
    $('#result_info').toggle(selectedMenuId === 'rm_ch_create_block');
    document.querySelectorAll('#right-nav-panel .right_menu').forEach((menu) => {
        $(menu).css('display', 'none');

        if (selectedMenuId && selectedMenuId.replace('#', '') === menu.id) {
            const mode = displayModes[menu.id] ?? 'block';
            $(menu).css('display', mode);
            $(menu).css('opacity', 0.0);
            $(menu).transition({
                opacity: 1.0,
                duration: animation_duration,
                easing: animation_easing,
                complete: function () { },
            });
        }
    });
}

export function select_rm_info(type, charId, previousCharId = null) {
    if (!type) {
        toastr.error(t`Invalid process (no 'type')`);
        return;
    }
    if (type !== 'group_create') {
        var displayName = String(charId).replace('.png', '');
    }

    if (type === 'char_delete') {
        toastr.warning(t`Character Deleted: ${displayName}`);
    }
    if (type === 'char_create') {
        toastr.success(t`Character Created: ${displayName}`);
    }
    if (type === 'group_create') {
        toastr.success(t`Group Created`);
    }
    if (type === 'group_delete') {
        toastr.warning(t`Group Deleted`);
    }

    if (type === 'char_import') {
        toastr.success(t`Character Imported: ${displayName}`);
    }

    selectRightMenuWithAnimation('rm_characters_block');

    // Set a timeout so multiple flashes don't overlap
    clearTimeout(importFlashTimeout);
    importFlashTimeout = setTimeout(function () {
        if (type === 'char_import' || type === 'char_create' || type === 'char_import_no_toast') {
            // Find the page at which the character is located
            const avatarFileName = charId;
            const charData = getEntitiesList({ doFilter: true });
            const charIndex = charData.findIndex((x) => x?.item?.avatar?.startsWith(avatarFileName));

            if (charIndex === -1) {
                console.log(`Could not find character ${charId} in the list`);
                return;
            }

            try {
                const perPage = Number(accountStorage.getItem('Characters_PerPage')) || per_page_default;
                const page = Math.floor(charIndex / perPage) + 1;
                const selector = `#rm_print_characters_block [title*="${avatarFileName}"]`;
                $('#rm_print_characters_pagination').pagination('go', page);

                waitUntilCondition(() => document.querySelector(selector) !== null).then(() => {
                    const element = $(selector).parent();

                    if (element.length === 0) {
                        console.log(`Could not find element for character ${charId}`);
                        return;
                    }

                    const scrollOffset = element.offset().top - element.parent().offset().top;
                    element.parent().scrollTop(scrollOffset);
                    flashHighlight(element, 5000);
                });
            } catch (e) {
                console.error(e);
            }
        }

        if (type === 'group_create') {
            // Find the page at which the character is located
            const charData = getEntitiesList({ doFilter: true });
            const charIndex = charData.findIndex((x) => String(x?.item?.id) === String(charId));

            if (charIndex === -1) {
                console.log(`Could not find group ${charId} in the list`);
                return;
            }

            const perPage = Number(accountStorage.getItem('Characters_PerPage')) || per_page_default;
            const page = Math.floor(charIndex / perPage) + 1;
            $('#rm_print_characters_pagination').pagination('go', page);
            const selector = `#rm_print_characters_block [grid="${charId}"]`;
            try {
                waitUntilCondition(() => document.querySelector(selector) !== null).then(() => {
                    const element = $(selector);
                    const scrollOffset = element.offset().top - element.parent().offset().top;
                    element.parent().scrollTop(scrollOffset);
                    flashHighlight(element, 5000);
                });
            } catch (e) {
                console.error(e);
            }
        }
    }, 250);

    if (previousCharId) {
        const newId = characters.findIndex((x) => x.avatar == previousCharId);
        if (newId >= 0) {
            setCharacterId(newId);
        }
    }
}

/**
 * Selects the right menu for displaying the character editor.
 * @param {string} chid Character array index
 * @param {object} [param1] Options for the switch
 * @param {boolean} [param1.switchMenu=true] Whether to switch the menu
 * @param {boolean} [param1.forceRefresh=false] Whether to repopulate the form even with unsaved edits
 */
export function select_selected_character(chid, { switchMenu = true, forceRefresh = false } = {}) {
    //character select
    //console.log('select_selected_character() -- starting with input of -- ' + chid + ' (name:' + characters[chid].name + ')');
    const shouldPreserveUnsavedEdits = !forceRefresh
        && String(chid) === String(this_chid)
        && hasUnsavedCharacterEdits();

    select_rm_create({ switchMenu, hydrateForm: false });
    switchMenu && setMenuType('character_edit');
    $('#delete_button').css('display', 'flex');
    $('#export_button').css('display', 'flex');

    //create text poles
    $('#rm_button_back').css('display', 'none');
    //$("#character_import_button").css("display", "none");
    $('#create_button').attr('value', 'Save');              // what is the use case for this?
    $('#dupe_button').show();
    $('#dupe_button')
        .toggleClass('disabled', !canDuplicateCharacter(chid))
        .attr('aria-disabled', !canDuplicateCharacter(chid) ? 'true' : 'false');
    $('#create_button_label').css('display', '');
    $('#char_connections_button').show();
    $('#submit_character_review_button').css('display', canSubmitCharacterForReview(chid) ? 'flex' : 'none');

    // Hide the chat scenario button if we're peeking the group member defs
    $('#set_chat_character_settings').toggle(!selected_group);

    // Don't update the navbar name if we're peeking the group member defs
    if (!selected_group) {
        $('#rm_button_selected_ch').children('h2').text(characters[chid].name);
    }

    if (!shouldPreserveUnsavedEdits) {
        $('#add_avatar_button').val('');
    }

    if (!shouldPreserveUnsavedEdits) {
        $('#character_popup-button-h3').text(characters[chid].name);
        $('#character_name_pole').val(characters[chid].name);
        $('#description_textarea').val(characters[chid].description);
        $('#character_world').val(characters[chid].data?.extensions?.world || '');
        $('#creator_notes_textarea').val(characters[chid].data?.creator_notes || characters[chid].creatorcomment);
        $('#creator_notes_spoiler').html(formatCreatorNotes(characters[chid].data?.creator_notes || characters[chid].creatorcomment));
        $('#character_version_textarea').val(characters[chid].data?.character_version || '');
        $('#system_prompt_textarea').val(characters[chid].data?.system_prompt || '');
        $('#post_history_instructions_textarea').val(characters[chid].data?.post_history_instructions || '');
        $('#tags_textarea').val(Array.isArray(characters[chid].data?.tags) ? characters[chid].data.tags.join(', ') : '');
        $('#creator_textarea').val(characters[chid].data?.creator);
        $('#character_version_textarea').val(characters[chid].data?.character_version || '');
        $('#personality_textarea').val(characters[chid].personality);
        $('#firstmessage_textarea').val(characters[chid].first_mes);
        $('#scenario_pole').val(characters[chid].scenario);
        $('#depth_prompt_prompt').val(characters[chid].data?.extensions?.depth_prompt?.prompt ?? '');
        $('#depth_prompt_depth').val(characters[chid].data?.extensions?.depth_prompt?.depth ?? depth_prompt_depth_default);
        $('#depth_prompt_role').val(characters[chid].data?.extensions?.depth_prompt?.role ?? depth_prompt_role_default);
        $('#talkativeness_slider').val(characters[chid].talkativeness || talkativeness_default);
        $('#mes_example_textarea').val(characters[chid].mes_example);
        $('#selected_chat_pole').val(characters[chid].chat);
        $('#create_date_pole').val(characters[chid].create_date);
        $('#avatar_url_pole').val(characters[chid].avatar);
        $('#chat_import_avatar_url').val(characters[chid].avatar);
        $('#chat_import_character_name').val(characters[chid].name);
        $('#character_json_data').val(characters[chid].json_data);

        updateFavButtonState(characters[chid].fav || characters[chid].fav == 'true');

        const avatarUrl = characters[chid].avatar != 'none' ? getThumbnailUrl('avatar', characters[chid].avatar) : default_avatar;
        $('#avatar_load_preview').attr('src', avatarUrl);
        $('.open_alternate_greetings').data('chid', chid);
        $('#set_character_world').data('chid', chid);
        setWorldInfoButtonClass(chid);
        checkEmbeddedWorld(chid);

        $('#name_div').removeClass('displayBlock');
        $('#name_div').addClass('displayNone');
        $('#renameCharButton').css('display', '');
    }

    $('#form_create').attr('actiontype', 'editcharacter');
    $('.form_create_bottom_buttons_block .chat_lorebook_button').show();
    updateCharacterMetadataEditability(chid);
    if (!shouldPreserveUnsavedEdits) {
        clearCharacterEditorDirtyState();
    }
    updateCharacterSaveButtonState();

    const externalMediaState = isExternalMediaAllowed();
    $('#character_open_media_overrides').toggle(!selected_group);
    $('#character_media_allowed_icon').toggle(externalMediaState);
    $('#character_media_forbidden_icon').toggle(!externalMediaState);

    // Update some stuff about the char management dropdown
    $('#character_source').attr('disabled', !getCharacterSource(chid) ? '' : null);
    updateCharacterSharedControls(chid);
    updateCharacterTokenDryRunButton(chid);

    eventSource.emit(event_types.CHARACTER_EDITOR_OPENED, chid);

    saveSettingsDebounced();
}

/**
 * Selects the right menu for creating a new character.
 * @param {object} [options] Options for the switch
 * @param {boolean} [options.switchMenu=true] Whether to switch the menu
 * @param {boolean} [options.hydrateForm=true] Whether to populate the form with create-mode values
 */
function select_rm_create({ switchMenu = true, hydrateForm = true } = {}) {
    switchMenu && setMenuType('create');

    //console.log('select_rm_Create() -- selected button: '+selected_button);
    if (hydrateForm && selected_button == 'create' && create_save.avatar) {
        const addAvatarInput = /** @type {HTMLInputElement} */ ($('#add_avatar_button').get(0));
        addAvatarInput.files = create_save.avatar;
        read_avatar_load(addAvatarInput);
    }

    switchMenu && selectRightMenuWithAnimation('rm_ch_create_block');

    $('#set_chat_character_settings').hide();
    $('#delete_button_div').css('display', 'none');
    $('#delete_button').css('display', 'none');
    $('#export_button').css('display', 'none');
    $('#create_button_label').css('display', '');
    $('#create_button').attr('value', 'Create');
    $('#dupe_button').hide();
    $('#char_connections_button').hide();
    $('#submit_character_review_button').hide();
    $('#character_shared_status').hide().empty();
    $('#character_promote_shared').prop('hidden', true).prop('disabled', true);
    $('#character_manage_owners').prop('hidden', true).prop('disabled', true);
    $('#character_checkout_toggle').prop('hidden', true).prop('disabled', true).text(translate('Check Out / In'));

    //create text poles
    $('#rm_button_back').css('display', '');
    $('#character_import_button').css('display', '');
    if (hydrateForm) {
        $('#character_popup-button-h3').text(translate('Create character'));
        $('#character_name_pole').val(create_save.name);
        $('#description_textarea').val(create_save.description);
        $('#character_world').val(create_save.world);
        $('#creator_notes_textarea').val(create_save.creator_notes);
        $('#creator_notes_spoiler').html(formatCreatorNotes(create_save.creator_notes));
        $('#post_history_instructions_textarea').val(create_save.post_history_instructions);
        $('#system_prompt_textarea').val(create_save.system_prompt);
        $('#tags_textarea').val(create_save.tags);
        $('#creator_textarea').val(create_save.creator);
        $('#character_version_textarea').val(create_save.character_version);
        $('#personality_textarea').val(create_save.personality);
        $('#firstmessage_textarea').val(create_save.first_message);
        $('#talkativeness_slider').val(create_save.talkativeness);
        $('#scenario_pole').val(create_save.scenario);
        $('#depth_prompt_prompt').val(create_save.depth_prompt_prompt);
        $('#depth_prompt_depth').val(create_save.depth_prompt_depth);
        $('#depth_prompt_role').val(create_save.depth_prompt_role);
        $('#mes_example_textarea').val(create_save.mes_example);
        $('#character_json_data').val('');
        $('#avatar_div').css('display', 'flex');
        $('#avatar_load_preview').attr('src', default_avatar);
        $('#renameCharButton').css('display', 'none');
        $('#name_div').removeClass('displayNone');
        $('#name_div').addClass('displayBlock');
        $('.open_alternate_greetings').data('chid', -1);
        $('#set_character_world').data('chid', -1);
        setWorldInfoButtonClass(undefined, !!create_save.world);
        updateFavButtonState(false);
        checkEmbeddedWorld();
    }

    $('#form_create').attr('actiontype', 'createcharacter');
    $('.form_create_bottom_buttons_block .chat_lorebook_button').hide();
    $('#character_open_media_overrides').hide();
    updateCharacterMetadataEditability(undefined);
    hydrateForm && clearCharacterEditorDirtyState();
    updateCharacterSaveButtonState();
    updateCharacterTokenDryRunButton(undefined);
}

function select_rm_characters() {
    const doFullRefresh = menu_type === 'characters';
    setMenuType('characters');
    selectRightMenuWithAnimation('rm_characters_block');
    printCharacters(doFullRefresh);
}

/**
 * Sets a prompt injection to insert custom text into any outgoing prompt. For use in UI extensions.
 * @param {string} key Prompt injection id.
 * @param {string} value Prompt injection value.
 * @param {number} position Insertion position. 0 is after story string, 1 is in-chat with custom depth.
 * @param {number} depth Insertion depth. 0 represets the last message in context. Expected values up to MAX_INJECTION_DEPTH.
 * @param {number} role Extension prompt role. Defaults to SYSTEM.
 * @param {boolean} scan Should the prompt be included in the world info scan.
 * @param {(function(): Promise<boolean>|boolean)} filter Filter function to determine if the prompt should be injected.
 */
export function setExtensionPrompt(key, value, position, depth, scan = false, role = extension_prompt_roles.SYSTEM, filter = null) {
    extension_prompts[key] = {
        value: String(value),
        position: Number(position),
        depth: Number(depth),
        scan: !!scan,
        role: Number(role ?? extension_prompt_roles.SYSTEM),
        filter: filter,
    };
}

/**
 * Gets a enum value of the extension prompt role by its name.
 * @param {string} roleName The name of the extension prompt role.
 * @returns {number} The role id of the extension prompt.
 */
export function getExtensionPromptRoleByName(roleName) {
    // If the role is already a valid number, return it
    if (typeof roleName === 'number' && Object.values(extension_prompt_roles).includes(roleName)) {
        return roleName;
    }

    switch (roleName) {
        case 'system':
            return extension_prompt_roles.SYSTEM;
        case 'user':
            return extension_prompt_roles.USER;
        case 'assistant':
            return extension_prompt_roles.ASSISTANT;
    }

    // Skill issue?
    return extension_prompt_roles.SYSTEM;
}

/**
 * Removes all char A/N prompt injections from the chat.
 * To clean up when switching from groups to solo and vice versa.
 */
export function removeDepthPrompts() {
    for (const key of Object.keys(extension_prompts)) {
        if (key.startsWith(inject_ids.DEPTH_PROMPT)) {
            delete extension_prompts[key];
        }
    }
}

/**
 * Adds or updates the metadata for the currently active chat.
 * @param {Object} newValues An object with collection of new values to be added into the metadata.
 * @param {boolean} reset Should a metadata be reset by this call.
 */
export function updateChatMetadata(newValues, reset) {
    chat_metadata = reset ? { ...newValues } : { ...chat_metadata, ...newValues };
}


/**
 * Updates the state of the favorite button based on the provided state.
 * @param {boolean} state Whether the favorite button should be on or off.
 */
function updateFavButtonState(state) {
    // Update global state of the flag
    // TODO: This is bad and needs to be refactored.
    fav_ch_checked = state;
    $('#fav_checkbox').prop('checked', state);
    $('#favorite_button').toggleClass('fav_on', state);
    $('#favorite_button').toggleClass('fav_off', !state);
}

function getCharacterOwnerHandle(chid) {
    if (chid === undefined || chid === null || !characters[chid]) {
        return '';
    }

    return String(characters[chid]?.ownerHandle || characters[chid]?.data?.extensions?.aikobots?.owner_handle || '').trim();
}

function getCharacterOwnerHandles(chid) {
    if (chid === undefined || chid === null || !characters[chid]) {
        return [];
    }

    const ownerHandles = Array.isArray(characters[chid]?.ownerHandles)
        ? characters[chid].ownerHandles
        : characters[chid]?.data?.extensions?.aikobots?.owner_handles;
    if (Array.isArray(ownerHandles)) {
        return [...new Set(ownerHandles.map(handle => String(handle || '').trim()).filter(Boolean))];
    }

    const ownerHandle = getCharacterOwnerHandle(chid);
    return ownerHandle ? [ownerHandle] : [];
}

function getCharacterOwnerLabel(chid) {
    const ownerHandles = getCharacterOwnerHandles(chid);
    return ownerHandles.length > 0 ? ownerHandles.join(', ') : getCharacterOwnerHandle(chid);
}

function getCharacterSharingMode(chid) {
    if (chid === undefined || chid === null || !characters[chid]) {
        return 'single';
    }

    return characters[chid]?.sharingMode === 'shared'
        || characters[chid]?.data?.extensions?.aikobots?.sharing_mode === 'shared'
        ? 'shared'
        : 'single';
}

function isSharedCharacter(chid) {
    return getCharacterSharingMode(chid) === 'shared';
}

export function canEditCharacterMetadata(chid) {
    const ownerHandles = getCharacterOwnerHandles(chid);
    return ownerHandles.length === 0 || isAdmin() || ownerHandles.includes(currentUser?.handle);
}

function canEditRelaxedCharacterMetadata(chid) {
    return chid !== undefined && chid !== null && !!characters[chid];
}

const relaxedCharacterMetadataControlSelectors = new Set([
    '#tags_textarea',
    '#talkativeness_slider',
]);

const characterMetadataControlSelectors = [
    '#character_name_pole',
    '#description_textarea',
    '#character_world',
    '#creator_notes_textarea',
    '#character_version_textarea',
    '#system_prompt_textarea',
    '#post_history_instructions_textarea',
    '#tags_textarea',
    '#creator_textarea',
    '#personality_textarea',
    '#firstmessage_textarea',
    '#scenario_pole',
    '#depth_prompt_prompt',
    '#depth_prompt_depth',
    '#depth_prompt_role',
    '#talkativeness_slider',
    '#mes_example_textarea',
    '#selected_chat_pole',
    '#recommended_chat_setup_lorebook',
    '#recommended_chat_setup_side_prompts',
];

function updateCharacterMetadataEditability(chid = this_chid) {
    const isEditMode = $('#form_create').attr('actiontype') === 'editcharacter';
    const readOnly = isEditMode && !canEditCharacterMetadata(chid);

    for (const selector of characterMetadataControlSelectors) {
        const control = $(selector);
        const controlReadOnly = readOnly && !relaxedCharacterMetadataControlSelectors.has(selector);
        control
            .prop('readonly', controlReadOnly)
            .prop('disabled', controlReadOnly && control.is('select, input[type="range"]'))
            .toggleClass('disabled', controlReadOnly);
    }

    $('#renameCharButton, .open_alternate_greetings, #set_character_world, #char_connections_button')
        .toggleClass('disabled', readOnly)
        .attr('aria-disabled', readOnly ? 'true' : 'false');
}

function getCharacterTokenDryRunMetadata(chid) {
    if (chid === undefined || chid === null || !characters[chid]) {
        return null;
    }

    const metadata = characters[chid]?.data?.extensions?.aikobots?.token_dry_run;
    return metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : null;
}

function formatTokenDryRunDate(value) {
    const date = value ? moment(value) : null;
    return date?.isValid?.() ? date.format('lll') : '';
}

function updateCharacterTokenDryRunButton(chid = this_chid) {
    const button = $('#result_info_text');
    if (!button.length) {
        return;
    }

    const hasCharacter = chid !== undefined && chid !== null && !!characters[chid] && !selected_group;
    const metadata = hasCharacter ? getCharacterTokenDryRunMetadata(chid) : null;
    const tokenCount = Number(metadata?.token_count);
    const calculatedAt = formatTokenDryRunDate(metadata?.calculated_at);
    const isCreateMode = $('#form_create').attr('actiontype') === 'createcharacter';
    const isDirty = hasUnsavedCharacterEdits();
    const isAuthorized = hasCharacter && canEditCharacterMetadata(chid);
    const canClick = hasCharacter && !isCreateMode && !isDirty && isAuthorized;

    $('#result_info_total_tokens').text(Number.isFinite(tokenCount) && tokenCount > 0 ? `${tokenCount} Tokens` : t`Not calculated`);
    $('#result_info_calculated_at').text(calculatedAt || '');
    button
        .prop('disabled', !canClick)
        .attr('aria-disabled', !canClick ? 'true' : 'false')
        .attr('title',
            isCreateMode
                ? 'Save the character before running a token dry run'
                : isDirty
                    ? 'Save character edits before running a token dry run'
                    : isAuthorized
                        ? 'Run standardized zero-history token dry run'
                        : 'Only botmakers and admins can run token dry runs',
        );
}

async function buildCharacterTokenDryRunPromptContext(chid) {
    const character = characters[chid];
    if (!character) {
        throw new Error('No saved character selected.');
    }

    const {
        description,
        personality,
        scenario,
        mesExamples,
        system,
        jailbreak,
        charDepthPrompt,
        creatorNotes,
    } = getCharacterCardFields({ chid });
    const mesExamplesArray = parseMesExamples(mesExamples);
    const tagKey = getTagKeyForEntity(chid);
    const characterFilename = getCharaFilename(chid);
    const activeCharacter = globalThis.promptManager?.activeCharacter ?? character;
    const promptContext = await buildServerAssemblyPayload({
        coreChat: [],
        name2: character.name || name2,
        charDescription: description,
        charPersonality: personality,
        persona: '',
        scenario,
        mesExamples,
        charDepthPrompt,
        creatorNotes,
        bias: '',
        type: 'normal',
        quietPrompt: '',
        quietImage: null,
        cyclePrompt: '',
        systemPromptOverride: system,
        jailbreakPromptOverride: jailbreak,
        messages: [],
        messageExamples: setOpenAIMessageExamples(mesExamplesArray),
        worldInfoRequest: {
            chat: [],
            includeNames: world_info_include_names,
            maxContext: getMaxContextSize(),
            isDryRun: true,
            globalScanData: {
                personaDescription: '',
                characterDescription: description,
                characterPersonality: personality,
                characterDepthPrompt: charDepthPrompt,
                scenario,
                creatorNotes,
                trigger: 'normal',
            },
            regexScripts: getWorldInfoRegexScripts(),
            selectedWorldInfo: selected_world_info,
            chatWorld: '',
            personaWorld: '',
            characterWorld: character.data?.extensions?.world || '',
            characterExtraBooks: getCharacterExtraBooks(characterFilename),
            selectedGroup: false,
            activeSpeaker: {
                name: activeCharacter?.name || character.name || name2 || '',
                avatar: activeCharacter?.avatar || character.avatar || '',
                filename: String(activeCharacter?.avatar || character.avatar || '').replace(/\.[^/.]+$/, '') || characterFilename,
            },
            currentCharacterFilename: characterFilename,
            currentCharacterTags: Array.isArray(tag_map?.[tagKey]) ? tag_map[tagKey] : [],
            forcedActivations: getForcedActivationEntriesSnapshot(),
            timedWorldInfo: {},
            settings: {
                world_info_depth,
                world_info_min_activations,
                world_info_min_activations_depth_max,
                world_info_budget,
                world_info_recursive,
                world_info_case_sensitive,
                world_info_match_whole_words,
                world_info_budget_cap,
                world_info_use_group_scoring,
                world_info_max_recursion_steps,
            },
            worldInfoPosition: world_info_position,
            wiAnchorPosition: wi_anchor_position,
            tokenizerModel: 'o200k_base',
        },
    });

    promptContext.persona = '';
    if (promptContext.powerUser && typeof promptContext.powerUser === 'object') {
        promptContext.powerUser.persona_description = '';
    }

    return promptContext;
}

async function runCharacterTokenDryRun() {
    if ($('#form_create').attr('actiontype') === 'createcharacter') {
        toastr.info(translate('Save the character before running a token dry run.'), translate('Token dry run'));
        return;
    }

    if (this_chid === undefined || !characters[this_chid] || selected_group) {
        toastr.warning(translate('Choose a saved character first.'), translate('Token dry run'));
        return;
    }

    if (hasUnsavedCharacterEdits()) {
        toastr.info(translate('Save your character edits before running a token dry run.'), translate('Token dry run'));
        return;
    }

    if (!canEditCharacterMetadata(this_chid)) {
        toastr.error(t`Only ${getCharacterOwnerLabel(this_chid)} and admins can run a token dry run for this character.`, translate('Token dry run'));
        return;
    }

    const button = $('#result_info_text');
    const previousDisabled = button.prop('disabled');
    button.prop('disabled', true);
    $('#result_info_total_tokens').text(t`Calculating...`);
    $('#result_info_calculated_at').text('');

    try {
        const promptContext = await buildCharacterTokenDryRunPromptContext(this_chid);
        const response = await fetch('/api/characters/token-dry-run', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                avatar_url: characters[this_chid].avatar,
                prompt_context: promptContext,
            }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data?.error?.message || data?.error || 'Token dry run failed.');
        }

        characters[this_chid].data ??= {};
        characters[this_chid].data.extensions ??= {};
        characters[this_chid].data.extensions.aikobots ??= {};
        const { console_log, ...metadata } = data;
        characters[this_chid].data.extensions.aikobots.token_dry_run = metadata;
        if (Array.isArray(console_log)) {
            for (const line of console_log) {
                console.log(String(line ?? ''));
            }
        }
        updateCharacterTokenDryRunButton(this_chid);
        toastr.success(translate('Token dry run updated.'), translate('Token dry run'));
    } catch (error) {
        console.error('Token dry run failed', error);
        toastr.error(error?.message || 'Token dry run failed.', translate('Token dry run'));
        updateCharacterTokenDryRunButton(this_chid);
    } finally {
        if (previousDisabled) {
            button.prop('disabled', true);
        }
    }
}

function canDuplicateCharacter(chid) {
    return canEditCharacterMetadata(chid);
}

function parseCharacterOwnerHandles(value) {
    return [...new Set(String(value || '')
        .split(',')
        .map(handle => handle.trim())
        .filter(Boolean))];
}

function ensureActingUserIncludedInCharacterOwnerHandles(ownerHandles = []) {
    return [...new Set([
        ...(Array.isArray(ownerHandles) ? ownerHandles : []),
        String(currentUser?.handle || '').trim(),
    ].filter(Boolean))];
}

async function refreshSelectedCharacterManagementState() {
    if (this_chid === undefined || !characters[this_chid]) {
        return;
    }

    const avatar = characters[this_chid].avatar;
    await getOneCharacter(avatar);
    select_selected_character(this_chid, { switchMenu: false });
    printCharactersDebounced();
}

async function promoteSelectedCharacterToShared() {
    if (this_chid === undefined || !characters[this_chid]) {
        return;
    }

    if (canEditCharacterMetadata(this_chid)) {
        const saved = await createOrEditCharacter();
        if (!saved) {
            return;
        }
    }

    const ownerDefaults = ensureActingUserIncludedInCharacterOwnerHandles([]).join(', ');
    const ownerInput = await Popup.show.input(
        translate('Share Character'),
        t`Enter comma-separated owner handles. Your handle will be included automatically. Shared characters must keep at least two owners.`,
        ownerDefaults,
    );
    if (!ownerInput) {
        return;
    }

    const response = await fetch('/api/characters/promote-shared', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            avatar_url: characters[this_chid].avatar,
            ownerHandles: ensureActingUserIncludedInCharacterOwnerHandles(parseCharacterOwnerHandles(ownerInput)),
        }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        toastr.error(data?.error?.message || 'Could not share this character.', translate('Character Sharing'));
        return;
    }

    await refreshSelectedCharacterManagementState();
    toastr.success(translate('Character is now shared.'), translate('Character Sharing'));
}

async function manageSelectedSharedCharacterOwners() {
    if (this_chid === undefined || !characters[this_chid]) {
        return;
    }

    if (!characters[this_chid]?.canManageOwners) {
        toastr.info(getCharacterSharedReadOnlyMessage(this_chid) || 'Shared owner management is unavailable.', translate('Character Sharing'));
        return;
    }

    const ownerInput = await Popup.show.input(
        translate('Manage Shared Character Owners'),
        t`Enter comma-separated owner handles. Your handle will stay selected automatically. Shared characters must keep at least two owners.`,
        getCharacterOwnerHandles(this_chid).join(', '),
    );
    if (!ownerInput) {
        return;
    }

    const response = await fetch('/api/characters/shared/owners', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            avatar_url: characters[this_chid].avatar,
            ownerHandles: ensureActingUserIncludedInCharacterOwnerHandles(parseCharacterOwnerHandles(ownerInput)),
        }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        toastr.error(data?.error?.message || 'Could not update shared character owners.', translate('Character Sharing'));
        return;
    }

    await refreshSelectedCharacterManagementState();
    toastr.success(translate('Shared character owners updated.'), translate('Character Sharing'));
}

async function toggleSelectedSharedCharacterCheckout() {
    if (this_chid === undefined || !characters[this_chid] || !isSharedCharacter(this_chid)) {
        return;
    }

    const checkoutState = String(characters[this_chid]?.checkoutState || 'available');
    const canForceCheckout = Boolean(characters[this_chid]?.canForceCheckout);
    if (checkoutState === 'other' && !canForceCheckout) {
        toastr.info(getCharacterSharedReadOnlyMessage(this_chid), translate('Character Sharing'));
        return;
    }

    let force = false;
    if (checkoutState === 'other' && canForceCheckout) {
        const confirmed = await Popup.show.confirm(
            translate('Force Check Out Shared Character'),
            t`Force take checkout from "${characters[this_chid]?.checkedOutBy || 'another owner'}"?`,
        );
        if (!confirmed) {
            return;
        }
        force = true;
    }

    const endpoint = checkoutState === 'self' ? '/api/characters/checkin' : '/api/characters/checkout';
    const response = await fetch(endpoint, {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            avatar_url: characters[this_chid].avatar,
            force,
        }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        toastr.error(data?.error?.message || 'Could not update shared character checkout.', translate('Character Sharing'));
        return;
    }

    await refreshSelectedCharacterManagementState();
}

function canSubmitCharacterForReview(chid) {
    if (selected_group || chid === undefined || chid === null || !characters[chid]) {
        return false;
    }

    const avatar = String(characters[chid]?.avatar || '').trim();
    return !!avatar && avatar !== 'none' && canEditCharacterMetadata(chid);
}

function getCharacterSharedReadOnlyMessage(chid) {
    if (!isSharedCharacter(chid)) {
        return '';
    }

    const checkoutState = String(characters[chid]?.checkoutState || 'available');
    const checkedOutBy = String(characters[chid]?.checkedOutBy || '').trim();
    if (checkoutState === 'other') {
        return checkedOutBy
            ? `Checked out by ${checkedOutBy}.`
            : 'Checked out by another owner.';
    }

    if (checkoutState === 'self') {
        return `Checked out by you${characters[chid]?.checkedOutAt ? ` since ${characters[chid].checkedOutAt}` : ''}.`;
    }

    return 'Shared character is available for checkout.';
}

function updateCharacterSharedControls(chid) {
    const promoteOption = $('#character_promote_shared');
    const manageOwnersOption = $('#character_manage_owners');
    const checkoutOption = $('#character_checkout_toggle');
    const status = $('#character_shared_status');
    const hasCharacter = chid !== undefined && chid !== null && !!characters[chid] && !selected_group;
    const shared = hasCharacter && isSharedCharacter(chid);
    const canManage = hasCharacter && canEditCharacterMetadata(chid);
    const canManageOwners = Boolean(characters[chid]?.canManageOwners);
    const checkoutState = String(characters[chid]?.checkoutState || 'available');
    const canForceCheckout = Boolean(characters[chid]?.canForceCheckout);

    promoteOption.prop('hidden', !hasCharacter || shared).prop('disabled', !hasCharacter || shared || !canManage);
    manageOwnersOption.prop('hidden', !shared).prop('disabled', !shared || !canManageOwners);
    checkoutOption.prop('hidden', !shared).prop('disabled', !shared || (checkoutState === 'other' ? !canForceCheckout : checkoutState === 'self' ? !characters[chid]?.canCheckIn : !characters[chid]?.canCheckOut));

    if (shared) {
        checkoutOption.text(
            checkoutState === 'self'
                ? 'Check In Shared Character'
                : checkoutState === 'other'
                    ? (canForceCheckout ? 'Force Check Out Shared Character' : 'Shared Character Locked')
                    : 'Check Out Shared Character',
        );
        status.text(getCharacterSharedReadOnlyMessage(chid)).show();
    } else {
        checkoutOption.text(translate('Check Out / In'));
        status.hide().empty();
    }
}

export async function setCharacterSettingsOverrides() {
    if (!selected_group && (this_chid === undefined || !characters[this_chid])) {
        console.warn('setCharacterSettingsOverrides() -- no selected group or character');
        return;
    }

    const scenarioOverrideValue = chat_metadata['scenario'] || '';
    const exampleMessagesValue = chat_metadata['mes_example'] || '';
    const systemPromptValue = chat_metadata['system_prompt'] || '';
    const isGroup = !!selected_group;

    const $template = $(await renderTemplateAsync('scenarioOverride'));
    $template.find('[data-group="true"]').toggle(isGroup);
    $template.find('[data-character="true"]').toggle(!isGroup);
    const pendingChanges = {
        scenario: scenarioOverrideValue,
        examples: exampleMessagesValue,
        system_prompt: systemPromptValue,
    };

    // Keep edits local until the popup is closed/confirmed
    const $scenario = $template.find('.chat_scenario');
    $scenario.val(scenarioOverrideValue).on('input', function () {
        pendingChanges.scenario = String($(this).val());
    });
    const $examples = $template.find('.chat_examples');
    $examples.val(exampleMessagesValue).on('input', function () {
        pendingChanges.examples = String($(this).val());
    });
    const $systemPrompt = $template.find('.chat_system_prompt');
    $systemPrompt.val(systemPromptValue).on('input', function () {
        pendingChanges.system_prompt = String($(this).val());
    });

    $template.find('.remove_scenario_override').on('click', async function () {
        const confirm = await Popup.show.confirm(t`Are you sure you want to remove all overrides?`, t`This action cannot be undone.`);
        if (!confirm) {
            return;
        }

        $scenario.val('');
        pendingChanges.scenario = '';
        $examples.val('');
        pendingChanges.examples = '';
        $systemPrompt.val('');
        pendingChanges.system_prompt = '';
    });

    // Wait for popup close/confirm.
    await callGenericPopup($template, POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
    });

    chat_metadata['scenario'] = pendingChanges.scenario;
    chat_metadata['mes_example'] = pendingChanges.examples;
    chat_metadata['system_prompt'] = pendingChanges.system_prompt;
    await saveMetadata();
}

/**
 * Displays a blocking popup with a given text and type.
 * @param {JQuery<HTMLElement>|string|Element} text - Text to display in the popup.
 * @param {string} type
 * @param {string} inputValue - Value to set the input to.
 * @param {PopupOptions} options - Options for the popup.
 * @typedef {{okButton?: string, rows?: number, wide?: boolean, wider?: boolean, large?: boolean, allowHorizontalScrolling?: boolean, allowVerticalScrolling?: boolean, cropAspect?: number }} PopupOptions - Options for the popup.
 * @returns {Promise<any>} A promise that resolves when the popup is closed.
 * @deprecated Use `callGenericPopup` instead.
 */
export function callPopup(text, type, inputValue = '', { okButton, rows, wide, wider, large, allowHorizontalScrolling, allowVerticalScrolling, cropAspect } = {}) {
    function getOkButtonText() {
        if (['text', 'char_not_selected'].includes(popup_type)) {
            $dialoguePopupCancel.css('display', 'none');
            return okButton ?? t`Ok`;
        } else if (['delete_extension'].includes(popup_type)) {
            return okButton ?? t`Ok`;
        } else if (['new_chat', 'confirm'].includes(popup_type)) {
            return okButton ?? t`Yes`;
        } else if (['input'].includes(popup_type)) {
            return okButton ?? t`Save`;
        }
        return okButton ?? t`Delete`;
    }

    dialogueCloseStop = true;
    if (type) {
        popup_type = type;
    }

    const $dialoguePopup = $('#dialogue_popup');
    const $dialoguePopupCancel = $('#dialogue_popup_cancel');
    const $dialoguePopupOk = $('#dialogue_popup_ok');
    const $dialoguePopupInput = $('#dialogue_popup_input');
    const $dialoguePopupText = $('#dialogue_popup_text');
    const $shadowPopup = $('#shadow_popup');

    $dialoguePopup.toggleClass('wide_dialogue_popup', !!wide)
        .toggleClass('wider_dialogue_popup', !!wider)
        .toggleClass('large_dialogue_popup', !!large)
        .toggleClass('horizontal_scrolling_dialogue_popup', !!allowHorizontalScrolling)
        .toggleClass('vertical_scrolling_dialogue_popup', !!allowVerticalScrolling);

    $dialoguePopupCancel.css('display', 'inline-block');
    $dialoguePopupOk.text(getOkButtonText());
    $dialoguePopupInput.toggle(popup_type === 'input').val(inputValue).attr('rows', rows ?? 1);
    $dialoguePopupText.empty().append(text);
    $shadowPopup.css('display', 'block');

    if (popup_type == 'input') {
        $dialoguePopupInput.trigger('focus');
    }

    $shadowPopup.transition({
        opacity: 1,
        duration: animation_duration,
        easing: animation_easing,
    });

    return new Promise((resolve) => {
        dialogueResolve = resolve;
    });
}

/** Returns whether a message is an actual system notice rather than a prompt-hidden chat message. */
function isSystemNotice(message) {
    return Boolean(message?.is_system && (
        message.name === systemUserName ||
        Object.values(system_message_types).includes(message.extra?.type)
    ));
}

/**
 * Updates the swipe counter for a rendered message.
 * @param {Number} mesId Message ID.
 * @param {object} [options] Options.
 * @param {ChatMessage} [options.message=undefined] Message to read swipe numbers from.
 * @param {JQuery<HTMLElement>} [options.messageElement=undefined] Rendered message element.
 * @param {number} [options.displaySwipeId=undefined] Optional UI-only pending swipe index.
 */
export async function updateSwipeCounter(mesId, { message = undefined, messageElement = undefined, displaySwipeId = undefined } = {}) {
    message ??= chat[mesId];
    messageElement ??= chatElement.children('.mes').filter(`[mesid="${mesId}"]`);

    if (!messageElement.length || !shouldDisplaySwipeCounter(message, isSystemNotice)) {
        return;
    }

    const counterSwipeId = Number.isInteger(displaySwipeId) ? displaySwipeId : (message?.swipe_id ?? 0);
    const counterSwipeCount = Number.isInteger(displaySwipeId)
        ? Math.max(message?.swipes?.length ?? 1, displaySwipeId + 1)
        : (message?.swipes?.length || 1);
    const swipeCounterText = formatSwipeCounter((counterSwipeId + 1), counterSwipeCount);
    const swipeCounter = messageElement.find('.swipes-counter');
    const swipePickerButton = messageElement.find('.mes_swipe_picker');
    const canOpenSwipePicker = canOpenSwipePickerForMessage(mesId);
    const canJumpToSwipe = canJumpToSwipeForMessage(mesId);

    swipeCounter
        .text(swipeCounterText)
        .prop('hidden', false)
        .toggleClass('swipe-picker-enabled', canOpenSwipePicker)
        .toggleClass(INTERACTABLE_CONTROL_CLASS, canOpenSwipePicker)
        .attr('role', canOpenSwipePicker ? 'button' : null)
        .attr('title', canJumpToSwipe ? t`Click to jump to a swipe` : canOpenSwipePicker ? t`Click to view swipe history` : null)
        .attr('tabindex', canOpenSwipePicker ? '0' : null);
    swipePickerButton.toggle(canOpenSwipePicker);
}

export function isGenerating() {
    return is_send_press || is_group_generating;
}

export function isSwipingAllowed() {
    return chat.length !== 0 && swipes && !swipesHidden && !isGenerating() && swipeState === SWIPE_STATE.NONE;
}

/**
 * Returns true if the message can be actively navigated by swipe controls.
 * SWIPE_STATE.EDITING is retained for base compatibility, but Aikobots does not
 * currently wire a setter for that state.
 * @param {number} messageId Message ID.
 * @param {ChatMessage} [message=undefined] Optional message object.
 * @returns {boolean}
 */
export function isMessageSwipeable(messageId, message = undefined) {
    message ??= chat[messageId];

    return Boolean(
        ((messageId > (this_edit_mes_id ?? -1)) && (swipeState !== SWIPE_STATE.EDITING)) &&
        message &&
        !message?.extra?.isSmallSys &&
        !(message?.extra?.swipeable === false) &&
        !message.is_user,
    );
}

/** Confirms that the user understands later messages are not changed by a historical swipe selection. */
async function confirmHistoricalSwipeSelection() {
    if (accountStorage.getItem(HISTORICAL_SWIPE_WARNING_DISABLED_KEY) === 'true') {
        return true;
    }
    if (historicalSwipeConfirmationPending) {
        return false;
    }

    const disableWarningInputId = 'historical_swipe_warning_disabled';
    let disableWarning = false;
    let result;
    historicalSwipeConfirmationPending = true;
    try {
        result = await Popup.show.confirm(
            t`About changing an earlier response`,
            t`The response you choose will become active. Later messages will stay exactly as they are.`,
            {
                okButton: t`Change response`,
                cancelButton: t`Cancel`,
                customInputs: [{
                    id: disableWarningInputId,
                    type: 'checkbox',
                    label: t`Don't show this again`,
                }],
                onClose: popup => {
                    disableWarning = Boolean(popup.inputResults.get(disableWarningInputId) ?? false);
                },
            },
        );
    } finally {
        historicalSwipeConfirmationPending = false;
    }

    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return false;
    }
    if (disableWarning) {
        accountStorage.setItem(HISTORICAL_SWIPE_WARNING_DISABLED_KEY, 'true');
    }
    return true;
}

/**
 * Returns the behavior when swiping past the last swipe.
 * EDIT_GENERATE is only honored when explicitly set on message.extra.
 * @param {number} messageId Message ID.
 * @param {ChatMessage} [message=undefined] Optional message object.
 * @returns {string}
 */
export function getOverswipeBehavior(messageId, message = undefined) {
    message ??= chat[messageId];

    if (messageId < chat.length - 1) {
        // Selecting an existing historical swipe is semantically equivalent to editing the
        // message after generation: keep later messages and generate only when they are hidden.
        const canGenerate = canGenerateHistoricalSwipe(
            chat,
            messageId,
            candidate => isPromptHiddenChatMessage(candidate, { allowToolInvocations: true }),
        );
        return canGenerate ? OVERSWIPE_BEHAVIOR.REGENERATE : OVERSWIPE_BEHAVIOR.NONE;
    }

    const isPristine = !chat_metadata?.tainted;
    const isGreeting = messageId === 0;

    if (typeof message?.extra?.overswipe_behavior === 'string') {
        return message.extra.overswipe_behavior;
    } else if (message?.extra?.swipeable === false) {
        return OVERSWIPE_BEHAVIOR.NONE;
    } else if (message?.extra?.isSmallSys) {
        return OVERSWIPE_BEHAVIOR.NONE;
    } else if (isGreeting && isPristine) {
        return OVERSWIPE_BEHAVIOR.PRISTINE_GREETING;
    } else if (!message?.is_user && !message?.is_system) {
        return OVERSWIPE_BEHAVIOR.REGENERATE;
    }

    return OVERSWIPE_BEHAVIOR.LOOP;
}

export function refreshSwipeButtons(updateCounters = false, fade = true) {
    if (chat?.length === 0) {
        return false;
    }

    if (!isSwipingAllowed()) {
        $('body').addClass('hideAllSwipeButtons');
        return false;
    }

    $('body').removeClass('hideAllSwipeButtons');

    chatElement.children('.mes[mesid]').each((_, div) => {
        const messageId = Number(div.getAttribute('mesid'));
        const message = chat[messageId];

        div.classList.toggle('fade', fade);

        if (isMessageSwipeable(messageId, message)) {
            const isLastSwipe = (message?.swipes?.length ?? 1) - 1 <= (message?.swipe_id ?? 0);
            const hasSwipes = (message?.swipes?.length ?? 0) > 1;
            const overswipe = getOverswipeBehavior(messageId, message);
            const pristineGreeting = overswipe === OVERSWIPE_BEHAVIOR.PRISTINE_GREETING;
            const historicalOverswipeRequest = messageId < chat.length - 1 && !isPromptHiddenChatMessage(message, { allowToolInvocations: true });
            const isOverswipeable = isLastSwipe && (
                historicalOverswipeRequest ||
                overswipe === OVERSWIPE_BEHAVIOR.REGENERATE ||
                overswipe === OVERSWIPE_BEHAVIOR.EDIT_GENERATE
            );

            div.classList.toggle('last_swipe', isOverswipeable);
            div.classList.toggle('swipes_visible', hasSwipes || pristineGreeting);
            $(div).find('.mes_swipe_picker').toggle(canOpenSwipePickerForMessage(messageId));

            if (updateCounters) {
                updateSwipeCounter(messageId, { message, messageElement: $(div) });
            }
        } else {
            div.classList.remove('swipes_visible', 'last_swipe');
            $(div).find('.mes_swipe_picker').toggle(canOpenSwipePickerForMessage(messageId));
            if (updateCounters) {
                updateSwipeCounter(messageId, { message, messageElement: $(div) });
            }
        }
    });

    return true;
}

export function showSwipeButtons(mesId = null) {
    void mesId;
    swipesHidden = false;
    refreshSwipeButtons(true);
}

/**
 * @param {object} [options] Options
 * @param {boolean} [options.hideCounters=false] Also hide the swipes counter.
 */
export function hideSwipeButtons({ hideCounters = false } = {}) {
    swipesHidden = true;
    refreshSwipeButtons();

    if (hideCounters === true) {
        chatElement.find('.last_mes .swipes-counter').prop('hidden', true);
    }
}

/**
 * Deletes a swipe from the chat.
 *
 * @param {number?} [swipeId = null] - The ID of the swipe to delete. If not provided, the current swipe will be deleted.
 * @param {number?} [messageId = chat.length - 1] - The ID of the message to delete from. If not provided, the last message will be targeted.
 * @returns {Promise<number>|undefined} - The ID of the new swipe after deletion.
 */
export async function deleteSwipe(swipeId = null, messageId = chat.length - 1) {
    if (!isChatSynchronized()) return;
    messageId = Number(messageId);
    const editTarget = activeMessageEditSession ? resolveActiveMessageEditSession() : null;
    if (editTarget && !editTarget.ok) {
        warnStaleMessageEdit();
        return;
    }
    if (editTarget?.ok && Number(messageId) === Number(editTarget.index) && editTarget.swipeIndex !== null) {
        messageId = editTarget.index;
        swipeId = editTarget.swipeIndex;
    }

    if (swipeId !== null) {
        swipeId = Number(swipeId);
        if (!Number.isInteger(swipeId) || swipeId < 0) {
            toastr.warning(t`Invalid swipe ID.`);
            return;
        }
    }

    const message = chat[messageId];
    if (!message || !Array.isArray(message.swipes) || !message.swipes.length) {
        toastr.warning(t`No messages to delete swipes from.`);
        return;
    }

    if (message.swipes.length <= 1) {
        toastr.warning(t`Can't delete the last swipe.`);
        return;
    }

    swipeId = Number(swipeId ?? message.swipe_id ?? 0);
    const currentSwipeId = clamp(Number(message.swipe_id ?? 0), 0, message.swipes.length - 1);

    if (!Number.isInteger(swipeId) || swipeId < 0 || swipeId >= message.swipes.length) {
        toastr.warning(t`Invalid swipe ID: ${swipeId + 1}`);
        return;
    }

    const beforeDelete = structuredClone(message);
    const deletedSwipeSnapshotKey = message.swipe_info?.[swipeId]?.extra?.promptSnapshotKey;
    message.swipes.splice(swipeId, 1);

    if (Array.isArray(message.swipe_info) && message.swipe_info.length) {
        message.swipe_info.splice(swipeId, 1);
    }

    let newSwipeId;
    if (swipeId < currentSwipeId) {
        newSwipeId = currentSwipeId - 1;
    } else if (swipeId > currentSwipeId) {
        newSwipeId = currentSwipeId;
    } else {
        // Select the next swipe, or the one before if it was the last one.
        newSwipeId = Math.min(swipeId, message.swipes.length - 1);
    }

    const wasEditingTargetMessage = Number(this_edit_mes_id) === Number(messageId) || editTarget?.ok;
    if (wasEditingTargetMessage) {
        await messageEditCancel(messageId);
    }
    message.swipe_id = newSwipeId;
    syncSwipeToMes(messageId, newSwipeId, message);
    const rekeys = [];
    if (Array.isArray(message.swipe_info)) {
        for (let index = swipeId; index < message.swipe_info.length; index++) {
            const swipeExtra = message.swipe_info[index]?.extra;
            const swipeKey = swipeExtra?.promptSnapshotKey;
            if (typeof swipeKey !== 'string' || !swipeKey) {
                continue;
            }

            const nextSwipeKey = rekeyPromptSnapshotKey(swipeKey, { mesId: messageId, swipeId: index });
            if (!nextSwipeKey) {
                continue;
            }

            addPromptSnapshotRekeyOperation(rekeys, swipeKey, nextSwipeKey);
            swipeExtra.promptSnapshotKey = nextSwipeKey;
        }
    }
    syncMessagePromptSnapshotKeyFromActiveSwipe(message);

    chat_metadata['tainted'] = true;

    await recomputeTimedWorldInfo();

    if (swipeId === currentSwipeId) {
        const direction = swipeId <= newSwipeId ? SWIPE_DIRECTION.RIGHT : SWIPE_DIRECTION.LEFT;
        await swipe(null, direction, {
            source: SWIPE_SOURCE.DELETE,
            repeated: false,
            forceMesId: messageId,
            forceSwipeId: newSwipeId,
            persist: false,
        });
    } else {
        await updateSwipeCounter(messageId);
        if (messageId !== chat.length - 1) {
            await updateSwipeCounter(chat.length - 1);
        }
        refreshSwipeButtons();
    }

    const saveResult = currentChatFileNameLooksSqlite()
        ? await saveMessageUpdateByUuid(message)
        : await saveChatConditional({ immediate: true });
    if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
        if (!isChatSynchronized() && recovery.reason === 'rejected' && chat[messageId] === message) {
            chat[messageId] = beforeDelete;
            updateMessageBlock(messageId, beforeDelete);
        }
        await reloadCurrentChat();
        return;
    }
    await syncLatestPromptInspectorAfterSwipeMutation(messageId);
    await maintainPromptSnapshotKeys({
        deletes: typeof deletedSwipeSnapshotKey === 'string' && deletedSwipeSnapshotKey ? [deletedSwipeSnapshotKey] : [],
        rekeys,
    });
    await eventSource.emit(event_types.MESSAGE_SWIPE_DELETED, { messageId, swipeId, newSwipeId });

    return newSwipeId;
}

export async function saveMetadata() {
    if (currentChatFileNameLooksSqlite()) {
        return await observeIndependentWrite(saveSqliteChatMutation('metadata', {
            chat_metadata: sanitizeChatMetadataForSave({ ...chat_metadata }),
        }, t`Chat metadata could not be saved.`));
    }

    return await saveChatConditional();
}

async function saveChatOnce(options = {}) {
    let savedChatId = '';
    let savedIsGroup = false;
    let savedGroupId = null;
    let savedChatRef = null;
    let savedAvatarUrl = '';
    let savedFileName = '';
    let saveSucceeded = false;

    try {
        cancelDebouncedChatSave();

        if (!selected_group && shouldSkipPristineGreetingSave({ persistPristine: options.persistPristine === true })) {
            return CHAT_SAVE_RESULT.SAVED;
        }

        savedChatId = String(getCurrentChatId() || '');
        savedIsGroup = Boolean(selected_group);
        savedGroupId = savedIsGroup ? selected_group : null;
        if (savedIsGroup) {
            savedChatRef = {
                type: 'group',
                chatId: savedChatId,
            };
        } else {
            const currentChatDetails = getCurrentChatDetails();
            savedAvatarUrl = String(currentChatDetails?.avatarUrl || '');
            savedFileName = savedChatId;
            savedChatRef = {
                type: 'character',
                avatarUrl: savedAvatarUrl,
                fileName: savedFileName,
            };
        }

        // TODO: saveChatConditional() may emit CHAT_SAVED for non-persistent temp Assistant chats.
        // Non-urgent for now; defer until temp-chat/STMB save-flow cleanup.

        if (savedIsGroup) {
            const groupSaved = await saveGroupChat(savedGroupId, true, options);
            if (groupSaved === CHAT_SAVE_RESULT.FAILED || groupSaved === false) {
                return CHAT_SAVE_RESULT.FAILED;
            }
        }
        else {
            const chatSaved = await saveChat(options);
            if (chatSaved === CHAT_SAVE_RESULT.FAILED || chatSaved === false) {
                return CHAT_SAVE_RESULT.FAILED;
            }
            savedChatId = String(getCurrentChatId() || savedChatId || '');
            savedFileName = savedChatId;
            if (savedChatRef?.type === 'character') {
                savedChatRef.fileName = savedFileName;
            }
        }

        // Save token and prompts cache to IndexedDB storage
        saveTokenCache();
        await saveItemizedPrompts(savedChatId);
        saveSucceeded = true;
    } catch (error) {
        console.error('Error saving chat', error);
    }

    if (saveSucceeded) {
        await eventSource.emit(event_types.CHAT_SAVED, {
            chatId: String(savedChatId || ''),
            isGroup: savedIsGroup,
            groupId: savedGroupId ? String(savedGroupId) : null,
            chatRef: savedChatRef,
            avatarUrl: savedAvatarUrl,
            fileName: savedFileName,
        });
    }

    return saveSucceeded ? CHAT_SAVE_RESULT.SAVED : CHAT_SAVE_RESULT.FAILED;
}

async function drainChatSaveQueue() {
    isChatSaving = true;
    let finalResult = CHAT_SAVE_RESULT.SAVED;

    try {
        while (chatSaveDirty) {
            const options = chatSaveRequestOptions;
            if (hasActiveSwipeOperation()) {
                chatSaveDeferredForSwipeGeneration = true;
                return CHAT_SAVE_RESULT.DEFERRED;
            }
            if (shouldDeferChatSaveForStreamingMutation(options)) {
                chatSaveDeferredForStreamingMutation = true;
                return CHAT_SAVE_RESULT.DEFERRED;
            }

            chatSaveDirty = false;
            chatSaveRequestOptions = {};
            const result = await saveChatOnce(options);
            finalResult = result;

            if (result !== CHAT_SAVE_RESULT.SAVED) {
                break;
            }
        }

        return finalResult;
    } finally {
        isChatSaving = false;
        chatSaveQueuePromise = null;
    }
}

/**
 * Cancels the pending direct-save batching timer without clearing dirty chat state.
 */
function cancelChatSaveQueueTimer() {
    if (chatSaveQueueTimer) {
        clearTimeout(chatSaveQueueTimer);
        chatSaveQueueTimer = null;
    }
}

/** Restarts a save deferred until the streamed SQLite mutation and read-back settled. */
function resumeChatSaveAfterStreamingMutation() {
    if (!chatSaveDeferredForStreamingMutation) {
        return;
    }

    chatSaveDeferredForStreamingMutation = false;
    const resumeSave = () => {
        if (chatSaveDirty && !chatSaveQueuePromise) {
            void saveChatConditional({ immediate: true });
        }
    };

    if (chatSaveQueuePromise) {
        void chatSaveQueuePromise.then(resumeSave, resumeSave);
    } else {
        resumeSave();
    }
}

/** Returns whether a swipe operation is still navigating, generating, rolling back, or persisting. */
function hasActiveSwipeOperation() {
    return swipeState === SWIPE_STATE.SWIPING;
}

/** Returns whether persistence must wait for an in-progress chat mutation to settle. */
function shouldDeferChatSaveForStreamingMutation(options = {}) {
    if (!isPendingStreamingSqliteMutationActive()) {
        return false;
    }

    return options?.chatName === undefined && options?.mesId === undefined;
}

/** Restarts a save deferred while swipe generation was targeting its next slot. */
function resumeChatSaveAfterSwipeGeneration() {
    if (!chatSaveDeferredForSwipeGeneration) {
        return;
    }

    chatSaveDeferredForSwipeGeneration = false;
    const resumeSave = () => {
        if (chatSaveDirty && !chatSaveQueuePromise) {
            void saveChatConditional({ immediate: true });
        }
    };

    if (chatSaveQueuePromise) {
        void chatSaveQueuePromise.then(resumeSave, resumeSave);
    } else {
        resumeSave();
    }
}

export async function saveChatConditional(options = {}) {
    if (!isChatSynchronized()) {
        recovery.dirty = true;
        recovery.version++;
        return CHAT_SAVE_RESULT.FAILED;
    }
    const immediate = options?.immediate === true;
    const saveOptions = { ...(options || {}) };
    delete saveOptions.immediate;

    chatSaveDirty = true;
    chatSaveRequestOptions = {
        ...chatSaveRequestOptions,
        ...saveOptions,
    };

    let pending = chatSaveQueuePromise;
    if (!pending) {
        let runImmediately = false;
        let started = false;
        chatSaveQueuePromise = new Promise((resolve, reject) => {
            chatSaveQueueRun = async () => {
                if (started) {
                    return;
                }

                started = true;
                cancelChatSaveQueueTimer();
                chatSaveQueueRun = null;

                try {
                    resolve(await drainChatSaveQueue());
                } catch (error) {
                    reject(error);
                }
            };

            if (immediate) {
                runImmediately = true;
            } else {
                chatSaveQueueTimer = setTimeout(() => {
                    chatSaveQueueTimer = null;
                    void chatSaveQueueRun?.();
                }, CHAT_SAVE_QUEUE_COALESCE_TIMEOUT);
            }
        }).catch((error) => {
            console.error('Error saving chat', error);
            return CHAT_SAVE_RESULT.FAILED;
        });

        pending = chatSaveQueuePromise;
        if (runImmediately) {
            void chatSaveQueueRun?.();
        }
    } else if (immediate) {
        cancelChatSaveQueueTimer();
        void chatSaveQueueRun?.();
    }

    return pending;
}

/**
 * Saves the chat to the server.
 * @param {FormData} formData Form data to send to the server.
 * @param {object} [options={}] Options for the import
 * @param {boolean} [options.refresh] Whether to refresh the group chat list after import
 * @returns {Promise<string[]>} List of imported file names.
 */
export async function importCharacterChat(formData, { refresh = true } = {}) {
    if (blockIfEditing('importing chats')) {
        return [];
    }

    const fetchResult = await fetch('/api/chats/import', {
        method: 'POST',
        body: formData,
        headers: getRequestHeaders({ omitContentType: true }),
        cache: 'no-cache',
    });

    let data = null;
    try {
        data = await fetchResult.json();
    } catch {
        data = null;
    }

    if (fetchResult.ok) {
        if (data?.error) {
            toastr.error(data.message || t`Chat import failed.`, t`Failed to import chat`);
            return [];
        }

        if (data?.res && refresh) {
            await displayPastChats();
        }
        return data?.fileNames || [];
    }

    if (data?.message) {
        toastr.error(data.message, t`Failed to import chat`);
    }

    return [];
}

export function updateViewMessageIds(startIndex = null) {
    const minId = startIndex ?? getFirstDisplayedMessageId();
    const messageCount = chatElement.find('.mes').length;

    chatElement.find('.mes').each(function (index, element) {
        $(element).attr('mesid', minId + index);
        $(element).find('.mesIDDisplay').text(t`#${minId + index}`);
    });

    chatElement.find('.mes').removeClass('last_mes');
    chatElement.find('.mes').last().addClass('last_mes');

    setVisibleChatRange(messageCount > 0 ? minId : null, messageCount > 0 ? minId + messageCount - 1 : null);
    updateHistoryControls();
    updateEditArrowClasses();
}

export function getFirstDisplayedMessageId() {
    if (Number.isFinite(visibleChatStartId)) {
        return visibleChatStartId;
    }

    const mesId = Number(chatElement.children('.mes').first().attr('mesid'));
    return Number.isFinite(mesId) ? mesId : null;
}

export function getLastDisplayedMessageId() {
    if (Number.isFinite(visibleChatEndId)) {
        return visibleChatEndId;
    }

    const mesId = Number(chatElement.children('.mes').last().attr('mesid'));
    return Number.isFinite(mesId) ? mesId : null;
}

export function updateEditArrowClasses() {
    if (!(this_edit_mes_id >= 0)) {
        return;
    }

    const message = chatElement.find(`.mes[mesid="${this_edit_mes_id}"]`);

    const downButton = message.find('.mes_edit_down');
    const upButton = message.find('.mes_edit_up');
    const deleteButton = message.find('.mes_edit_delete');
    const lastId = Number(chatElement.find('.mes').last().attr('mesid'));
    const firstId = Number(chatElement.find('.mes').first().attr('mesid'));

    deleteButton.removeClass('disabled');

    // The last message cannot be moved down.
    downButton.toggleClass('disabled', lastId === Number(this_edit_mes_id));
    // The first message cannot be moved up.
    upButton.toggleClass('disabled', firstId === Number(this_edit_mes_id));
}

/**
 * Closes the message editor.
 * @param {'message'|'reasoning'|'all'} what What to close. Default is 'all'.
 */
export function closeMessageEditor(what = 'all') {
    if (what === 'message' || what === 'all') {
        const visibleCancelButtons = chatElement.find('.edit_textarea').closest('.mes').find('.mes_edit_cancel');
        if (visibleCancelButtons.length > 0) {
            visibleCancelButtons.trigger('click');
        } else if (this_edit_mes_id >= 0) {
            chatElement.find(`.mes[mesid="${this_edit_mes_id}"] .mes_edit_cancel`).trigger('click');
        }
    }
    if (what === 'reasoning' || what === 'all') {
        document.querySelectorAll('.reasoning_edit_textarea').forEach((el) => {
            const cancelButton = el.closest('.mes')?.querySelector('.mes_reasoning_edit_cancel');
            if (cancelButton instanceof HTMLElement) {
                cancelButton.click();
            }
        });
    }
}

export function setGenerationProgress(progress) {
    if (!progress) {
        $('#send_textarea').css({ 'background': '', 'transition': '' });
    }
    else {
        $('#send_textarea').css({
            'background': `linear-gradient(90deg, #008000d6 ${progress}%, transparent ${progress}%)`,
            'transition': '0.25s ease-in-out',
        });
    }
}

export function cancelTtsPlay() {
    if ('speechSynthesis' in window) {
        speechSynthesis.cancel();
    }
}

function updateAlternateGreetingsHintVisibility(root) {
    const numberOfGreetings = root.find('.alternate_greetings_list .alternate_greeting').length;
    $(root).find('.alternate_grettings_hint').toggle(numberOfGreetings == 0);
}

async function openCharacterWorldPopup() {
    const chid = $('#set_character_world').data('chid');
    if (menu_type != 'create' && chid === undefined) {
        toastr.error(translate('Does not have an Id for this character in world select menu.'));
        return;
    }

    // TODO: Maybe make this utility function not use the window context?
    const fileName = getCharaFilename(chid);
    const charName = (menu_type == 'create' ? create_save.name : characters[chid]?.data?.name) || 'Nameless';
    const worldId = (menu_type == 'create' ? create_save.world : characters[chid]?.data?.extensions?.world) || '';
    const ownerHandle = menu_type == 'create'
        ? ''
        : getCharacterOwnerHandle(chid);
    const canEditLoreLinks = menu_type == 'create'
        || !ownerHandle
        || canEditCharacterMetadata(chid);
    if (!canEditLoreLinks && ownerHandle) {
        toastr.info(t`Only ${getCharacterOwnerLabel(chid)} and admins may access character lore for this character.`, t`Character locked`);
        return;
    }

    const allowsUserLinkedLorebooks = canEditLoreLinks && !ownerHandle;
    const secureWorldNames = getSecureWorldNames();
    const generationWorldNames = world_names.filter(name => !isReservedTemplateWorldName(name));
    const selectableExtraBookOptions = allowsUserLinkedLorebooks ? generationWorldNames : secureWorldNames;
    const selectableExtraBookSet = new Set(selectableExtraBookOptions);
    const extrasPlaceholder = canEditLoreLinks
        ? t`Click here to select lorebooks.`
        : 'Read-only linked lorebooks.';
    const template = $('#character_world_template .character_world').clone();
    template.find('.character_name').text(charName);
    template.find('.character_extra_world_info_help_primary').text(
        allowsUserLinkedLorebooks
            ? 'Choose secure lorebooks and your own lorebooks to be used with this character.'
            : t`Choose secure lorebooks to be used with this character.`,
    );
    template.find('.character_extra_world_info_help_secondary').text(
        allowsUserLinkedLorebooks
            ? 'If this character is submitted or assigned an owner, only secure lorebooks can remain linked.'
            : t`These lorebooks will not be exported. Please ensure that these lorebooks are set as secure lorebooks.`,
    );

    // --- Event Handlers ---
    async function handlePrimaryWorldSelect() {
        const selectedValue = $(this).val();
        const worldIndex = selectedValue !== '' ? Number(selectedValue) : NaN;
        const name = !isNaN(worldIndex) ? world_names[worldIndex] : '';
        await charUpdatePrimaryWorld(name);
    }

    async function handleExtrasWorldSelect(evt) {
        const el = evt?.currentTarget ?? this;
        const selectedValues = $(el).val();
        const selected = Array.isArray(selectedValues) ? selectedValues : [];
        const nextList = selected.map(i => selectableExtraBookOptions[Number(i)]).filter(Boolean);

        if (menu_type == 'create') {
            await charSetAuxWorlds('', nextList);
            return;
        }

        const fileName = getCharaFilename(null, {});
        await charSetAuxWorlds(fileName, nextList);
    }

    // --- Populate Dropdowns ---
    // Append to primary dropdown.
    const primarySelect = template.find('.character_world_info_selector');
    if (!canEditLoreLinks && worldId && !world_names.includes(worldId)) {
        primarySelect.append(new Option(worldId, worldId, true, true));
    }
    generationWorldNames.forEach(item => {
        const worldIndex = world_names.indexOf(item);
        primarySelect.append(new Option(item, String(worldIndex), item === worldId, item === worldId));
    });
    primarySelect.prop('disabled', !canEditLoreLinks);

    // Append to extras dropdown.
    const extrasSelect = template.find('.character_extra_world_info_selector');
    const selectedExtraBooks = menu_type == 'create' ? create_save.extra_books : getEditableCharacterExtraBooks(fileName);
    const effectiveHiddenLorebooks = menu_type == 'create' ? [] : await getEffectiveHiddenCharacterLorebooks({
        character: characters[chid],
        characterWorld: worldId,
        characterExtraBooks: selectedExtraBooks,
        currentCharacterFilename: fileName,
    });
    const filteredSelectedExtraBooks = canEditLoreLinks
        ? selectedExtraBooks.filter(item => selectableExtraBookSet.has(item))
        : selectedExtraBooks.filter(Boolean).filter(onlyUnique);

    const extraBookOptions = canEditLoreLinks ? selectableExtraBookOptions : filteredSelectedExtraBooks;
    extraBookOptions.forEach((item, i) => {
        const isSelected = filteredSelectedExtraBooks.includes(item);
        extrasSelect.append(new Option(item, String(i), isSelected, isSelected));
    });
    extrasSelect.prop('disabled', !canEditLoreLinks);

    if (effectiveHiddenLorebooks.length > 0) {
        template.find('.range-block-range').first().after($(`
            <div class="range-block-counter justifyLeft flex-container flexFlowColumn margin-bot-10px opacity50p">
                <span data-i18n="Effective hidden/system lorebooks are also active for this character at runtime.">Effective hidden/system lorebooks are also active for this character at runtime.</span>
                <span data-i18n="These links are read-only here and are not changed when you edit metadata-linked lorebooks.">These links are read-only here and are not changed when you edit metadata-linked lorebooks.</span>
                <span><strong>${escapeHtml(effectiveHiddenLorebooks.join(', '))}</strong></span>
            </div>
        `));
    }

    if (!canEditLoreLinks && ownerHandle) {
        template.find('.range-block-title').first().after($(`
            <div class="range-block-counter justifyLeft flex-container flexFlowColumn margin-bot-10px opacity50p">
                <span>${t`Editing lorebooks is locked for this character. Only ${escapeHtml(getCharacterOwnerLabel(chid))} and admins can change linked or embedded lorebooks.`}</span>
            </div>
        `));
    }

    const popup = new Popup(template, POPUP_TYPE.TEXT, '', {
        onOpen: function (popup) {
            const popupDialog = $(popup.dlg);

            if (canEditLoreLinks) {
                primarySelect.on('change', handlePrimaryWorldSelect);
                extrasSelect.on('change', handleExtrasWorldSelect);
            }

            // Not needed on mobile.
            if (!isMobile()) {
                extrasSelect.select2({
                    width: '100%',
                    placeholder: extrasPlaceholder,
                    allowClear: true,
                    closeOnSelect: false,
                    dropdownParent: popupDialog,
                });
            }
        },
    });

    await popup.show();
}

function openAlternateGreetings() {
    const chid = $('.open_alternate_greetings').data('chid');

    if (menu_type != 'create' && chid === undefined) {
        toastr.error(translate('Does not have an Id for this character in editor menu.'));
        return;
    } else if (menu_type != 'create' && !canEditCharacterMetadata(chid)) {
        toastr.info(t`Only ${getCharacterOwnerLabel(chid)} and admins can edit alternate greetings for this character.`, t`Character locked`);
        return;
    } else {
        // If the character does not have alternate greetings, create an empty array
        if (characters[chid] && !Array.isArray(characters[chid].data.alternate_greetings)) {
            characters[chid].data.alternate_greetings = [];
        }
    }

    const template = $('#alternate_greetings_template .alternate_grettings').clone();
    const getArray = () => menu_type == 'create' ? create_save.alternate_greetings : characters[chid].data.alternate_greetings;
    const popup = new Popup(template, POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        onClose: async () => {
            if (menu_type !== 'create') {
                markCharacterEditorDirty();
            }
        },
    });

    for (let index = 0; index < getArray().length; index++) {
        addAlternateGreeting(template, getArray()[index], index, getArray, popup);
    }

    template.find('.add_alternate_greeting').on('click', function () {
        const array = getArray();
        const index = array.length;
        array.push('');
        addAlternateGreeting(template, '', index, getArray, popup);
        updateAlternateGreetingsHintVisibility(template);
        const list = template.find('.alternate_greetings_list');
        list.scrollTop(list.prop('scrollHeight'));
    });

    popup.show();
    updateAlternateGreetingsHintVisibility(template);
}

/**
 * Adds an alternate greeting to the template.
 * @param {JQuery<HTMLElement>} template
 * @param {string} greeting
 * @param {number} index
 * @param {() => any[]} getArray
 * @param {Popup} popup
 */
function addAlternateGreeting(template, greeting, index, getArray, popup) {
    const greetingBlock = $('#alternate_greeting_form_template .alternate_greeting').clone();
    greetingBlock.attr('data-index', index);
    greetingBlock.find('.alternate_greeting_text')
        .attr('id', `alternate_greeting_${index}`)
        .on('input', async function () {
            const value = $(this).val();
            const array = getArray();
            array[index] = value;
        }).val(greeting);
    greetingBlock.find('.editor_maximize').attr('data-for', `alternate_greeting_${index}`);
    greetingBlock.find('.greeting_index').text(index + 1);
    greetingBlock.find('.delete_alternate_greeting').on('click', async function (event) {
        event.preventDefault();
        event.stopPropagation();

        const confirm = await callGenericPopup(t`Are you sure you want to delete this alternate greeting?`, POPUP_TYPE.CONFIRM);
        if (!confirm) {
            return;
        }

        const array = getArray();
        array.splice(index, 1);

        // We need to reopen the popup to update the index numbers
        await popup.complete(POPUP_RESULT.AFFIRMATIVE);
        openAlternateGreetings();
    });
    greetingBlock.find('.move_up_alternate_greeting').on('click', function (event) {
        handleMoveAlternateGreeting(event, -1);
    });
    greetingBlock.find('.move_down_alternate_greeting').on('click', function (event) {
        handleMoveAlternateGreeting(event, 1);
    });

    /**
     * Handles moving an alternate greeting up or down in the list.
     * @param {JQuery.ClickEvent} event - The click event
     * @param {number} direction - Direction to move: -1 for up, 1 for down
     */
    function handleMoveAlternateGreeting(event, direction) {
        event.preventDefault();
        event.stopPropagation();

        const array = getArray();
        const index = Number(greetingBlock.attr('data-index'));
        const newIndex = index + direction;

        // Check bounds
        if (direction === -1 && index <= 0) {
            return;
        }
        if (direction === 1 && index >= array.length - 1) {
            return;
        }

        // Swap the greetings
        [array[index], array[newIndex]] = [array[newIndex], array[index]];

        // Update current greeting
        greetingBlock.find('.alternate_greeting_text').val(array[index]);

        // Update adjacent greeting
        const adjacentGreetingBlock = template.find(`.alternate_greeting[data-index="${newIndex}"]`);
        adjacentGreetingBlock.find('.alternate_greeting_text').val(array[newIndex]);
    }

    template.find('.alternate_greetings_list').append(greetingBlock);
}

/**
 * Checks whether a blocked character metadata save should notify the user.
 * Programmatic saves may run before unrelated workflows, so they should fail
 * closed without surfacing a manual-save error toast.
 * @param {Event} [event] Event that triggered the save.
 * @param {object} [options] Save options.
 * @param {boolean} [options.silentPermissionError] Suppress the permission toast.
 * @returns {boolean} True if the permission toast should be shown.
 */
function shouldShowCharacterMetadataPermissionToast(event, { silentPermissionError = false } = {}) {
    if (silentPermissionError) {
        return false;
    }

    return event instanceof Event && event.type === 'submit';
}

function getRelaxedCharacterTagsFromEditor() {
    return String($('#tags_textarea').val() ?? '')
        .split(',')
        .map(x => x.trim())
        .filter(Boolean);
}

async function saveRelaxedCharacterMetadata() {
    const character = characters[this_chid];
    if (!character) {
        return false;
    }

    const tags = getRelaxedCharacterTagsFromEditor();
    const talkativeness = Number($('#talkativeness_slider').val() || talkativeness_default);
    const mergeRequest = {
        avatar: character.avatar,
        tags,
        data: {
            tags,
            extensions: {
                talkativeness,
            },
        },
        talkativeness,
    };

    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(mergeRequest),
    });

    if (!mergeResponse.ok) {
        let errorMessage = '';
        try {
            const errorData = await mergeResponse.json();
            errorMessage = errorData?.error?.message || errorData?.error || errorData?.message || '';
        } catch {
            errorMessage = mergeResponse.statusText;
        }

        toastr.error(errorMessage || t`Failed to save tags and talkativeness.`);
        return false;
    }

    await getOneCharacter(character.avatar);
    await printCharacters(false);
    clearCharacterEditorDirtyState();
    return true;
}

/**
 * Creates or edits a character based on the form data.
 * @param {Event} [e] Event that triggered the function call.
 * @param {object} [options] Save options.
 * @param {boolean} [options.silentPermissionError] Suppress permission toast for programmatic saves.
 * @returns {Promise<boolean>} Whether the character was saved successfully.
 */
export async function createOrEditCharacter(e, options = {}) {
    $('#rm_info_avatar').html('');
    if ($('#form_create').attr('actiontype') === 'editcharacter' && !canEditCharacterMetadata(this_chid)) {
        if (e instanceof Event && e.type === 'submit' && canEditRelaxedCharacterMetadata(this_chid)) {
            return saveRelaxedCharacterMetadata();
        }

        if (shouldShowCharacterMetadataPermissionToast(e, options)) {
            toastr.error(t`Only botmakers and admins can edit character metadata.`);
        }
        clearCharacterEditorDirtyState();
        return false;
    }

    const formData = new FormData(/** @type {HTMLFormElement} */($('#form_create').get(0)));
    formData.set('fav', String(fav_ch_checked));

    const getFetchErrorMessage = async (response) => {
        try {
            const errorData = await response.json();
            return errorData?.error || errorData?.message || errorData?.error?.message || '';
        } catch {
            try {
                return await response.text();
            } catch {
                return '';
            }
        }
    };

    const rawFile = formData.get('avatar');
    if (rawFile instanceof File) {
        const convertedFile = await ensureImageFormatSupported(rawFile);
        formData.set('avatar', convertedFile);
    }

    const headers = getRequestHeaders({ omitContentType: true });

    if ($('#form_create').attr('actiontype') == 'createcharacter') {
        if (String($('#character_name_pole').val()).length === 0) {
            toastr.error(t`Name is required`);
            return false;
        }
        if (is_group_generating || is_send_press) {
            toastr.error(t`Cannot create characters while generating. Stop the request and try again.`, t`Creation aborted`);
            return false;
        }
        try {
            //if the character name text area isn't empty (only posible when creating a new character)
            let url = '/api/characters/create';

            if (crop_data != undefined) {
                url += `?crop=${encodeURIComponent(JSON.stringify(crop_data))}`;
            }

            formData.delete('alternate_greetings');
            for (const value of create_save.alternate_greetings) {
                formData.append('alternate_greetings', value);
            }

            formData.append('extensions', JSON.stringify(create_save.extensions));

            const fetchResult = await fetch(url, {
                method: 'POST',
                headers: headers,
                body: formData,
                cache: 'no-cache',
            });

            if (!fetchResult.ok) {
                const errorMessage = await getFetchErrorMessage(fetchResult);
                throw new Error(errorMessage || 'Fetch result is not ok');
            }

            const avatarId = await fetchResult.text();

            $('#character_cross').trigger('click'); //closes the advanced character editing popup
            const fields = [
                { id: '#character_name_pole', callback: value => create_save.name = value },
                { id: '#description_textarea', callback: value => create_save.description = value },
                { id: '#creator_notes_textarea', callback: value => create_save.creator_notes = value },
                { id: '#character_version_textarea', callback: value => create_save.character_version = value },
                { id: '#post_history_instructions_textarea', callback: value => create_save.post_history_instructions = value },
                { id: '#system_prompt_textarea', callback: value => create_save.system_prompt = value },
                { id: '#tags_textarea', callback: value => create_save.tags = value },
                { id: '#creator_textarea', callback: value => create_save.creator = value },
                { id: '#personality_textarea', callback: value => create_save.personality = value },
                { id: '#firstmessage_textarea', callback: value => create_save.first_message = value },
                { id: '#talkativeness_slider', callback: value => create_save.talkativeness = value, defaultValue: talkativeness_default },
                { id: '#scenario_pole', callback: value => create_save.scenario = value },
                { id: '#depth_prompt_prompt', callback: value => create_save.depth_prompt_prompt = value },
                { id: '#depth_prompt_depth', callback: value => create_save.depth_prompt_depth = value, defaultValue: depth_prompt_depth_default },
                { id: '#depth_prompt_role', callback: value => create_save.depth_prompt_role = value, defaultValue: depth_prompt_role_default },
                { id: '#mes_example_textarea', callback: value => create_save.mes_example = value },
                { id: '#character_json_data', callback: () => { } },
                { id: '#alternate_greetings_template', callback: value => create_save.alternate_greetings = value, defaultValue: [] },
                { id: '#character_world', callback: value => create_save.world = value },
                { id: '#_character_extensions_fake', callback: value => create_save.extensions = {} },
            ];

            fields.forEach(field => {
                const fieldValue = field.defaultValue !== undefined ? field.defaultValue : '';
                $(field.id).val(fieldValue);
                field.callback && field.callback(fieldValue);
            });

            create_save.extra_books = [];

            $('#character_popup-button-h3').text(translate('Create character'));

            create_save.avatar = null;

            $('#add_avatar_button').replaceWith(
                $('#add_avatar_button').val('').clone(true),
            );

            let oldSelectedChar = null;
            if (this_chid !== undefined) {
                oldSelectedChar = characters[this_chid].avatar;
            }

            console.log(`new avatar id: ${avatarId}`);
            createTagMapFromList('#tagList', avatarId);
            await getCharacters();

            select_rm_info('char_create', avatarId, oldSelectedChar);

            crop_data = undefined;
            clearCharacterEditorDirtyState();

            return true;
        } catch (error) {
            console.error('Error creating character', error);
            toastr.error(t`Failed to create character`);
            return false;
        }
    } else {
        try {
            let url = '/api/characters/edit';

            if (crop_data != undefined) {
                url += `?crop=${encodeURIComponent(JSON.stringify(crop_data))}`;
            }

            formData.delete('alternate_greetings');
            const chid = $('.open_alternate_greetings').data('chid');
            if (characters[chid] && Array.isArray(characters[chid]?.data?.alternate_greetings)) {
                for (const value of characters[chid].data.alternate_greetings) {
                    formData.append('alternate_greetings', value);
                }
            }

            const fetchResult = await fetch(url, {
                method: 'POST',
                headers: headers,
                body: formData,
                cache: 'no-cache',
            });

            if (!fetchResult.ok) {
                const errorMessage = await getFetchErrorMessage(fetchResult);
                throw new Error(errorMessage || 'Fetch result is not ok');
            }

            await getOneCharacter(formData.get('avatar_url'));
            await printCharacters(false);

            $('#add_avatar_button').replaceWith(
                $('#add_avatar_button').val('').clone(true),
            );
            $('#create_button').attr('value', 'Save');
            crop_data = undefined;
            clearCharacterEditorDirtyState();
            await eventSource.emit(event_types.CHARACTER_EDITED, { detail: { id: this_chid, character: characters[this_chid] } });

            // Recreate the chat if it hasn't been used at least once (i.e. with continue).
            await refreshPristineFirstMessage();

            return true;
        } catch (error) {
            console.log(error);
            toastr.error(error?.message || t`Something went wrong while saving the character, or the image file provided was in an invalid format. Double check that the image is not a webp.`);
            return false;
        }
    }
}

/**
 * Formats a counter for a swipe view.
 * @param {number} current The current number of items.
 * @param {number} total The total number of items.
 * @returns {string} The formatted counter.
 */
function formatSwipeCounter(current, total) {
    if (isNaN(current) && isNaN(total)) {
        return '';
    }
    return `${!isNaN(current) ? current : '?'}\u200b/\u200b${!isNaN(total) ? total : '?'}`;
}

/**
 * Handles the swipe event.
 * @param {JQuery.Event|Event|null} event Event.
 * @param {'left'|'right'} direction The direction to swipe.
 * @param {object} params Additional parameters.
 * @param {string} [params.source] The source of the swipe event.
 * @param {boolean} [params.repeated] Is the swipe event repeated.
 * @param {object} [params.message=chat[chat.length - 1]] The chat message to swipe.
 * @param {number} [params.forceMesId] The message id to swipe.
 * @param {number} [params.forceSwipeId] The target swipe id.
 * @param {number} [params.forceDuration] Overwrites the default swipe duration.
 * @param {boolean} [params.persist=true] Whether to persist the selected swipe.
 */
export async function swipe(event, direction, { source, repeated, message = chat[chat.length - 1], forceMesId, forceSwipeId, forceDuration, persist = true } = {}) {
    if (!isChatSynchronized()) {
        toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
        return;
    }
    if (chat.length === 0) {
        console.warn('Swipe was called on an empty chat.');
        return;
    }

    const trustedSources = [
        SWIPE_SOURCE.DELETE,
        SWIPE_SOURCE.BACK,
        SWIPE_SOURCE.AUTO_SWIPE,
        SWIPE_SOURCE.KEYBOARD,
        SWIPE_SOURCE.SLASH_COMMAND,
        SWIPE_SOURCE.SWIPE_PICKER,
    ];

    let messageIndex;
    if (message) {
        messageIndex = chat.indexOf(message);
        if (messageIndex === -1 && typeof forceMesId !== 'number') {
            console.error(`The message must exist in chat. ${message};`);
            return;
        }
    }

    const eventMessageId = event?.currentTarget?.closest?.('.mes')?.getAttribute('mesid');
    const mesId = Number(forceMesId ?? eventMessageId ?? messageIndex ?? chat.length - 1);
    message = chat[mesId];

    if (!Number.isInteger(mesId) || mesId < 0 || mesId >= chat.length || !message) {
        console.warn(`Swipe was called for an invalid message ID: ${mesId}`);
        return;
    }

    const currentSwipeId = Number(message?.swipe_id ?? 0);
    const existingSwipeCount = Array.isArray(message?.swipes) ? message.swipes.length : 1;
    let requestedSwipeId = Number(forceSwipeId ?? (direction === SWIPE_DIRECTION.LEFT ? currentSwipeId - 1 : currentSwipeId + 1));
    if (direction === SWIPE_DIRECTION.LEFT && requestedSwipeId < 0) {
        requestedSwipeId = Math.max(0, existingSwipeCount - 1);
    }
    const selectsHistoricalSwipe = (
        mesId < chat.length - 1 &&
        requestedSwipeId !== currentSwipeId &&
        requestedSwipeId >= 0 &&
        requestedSwipeId < existingSwipeCount
    );
    const thisMesDiv = chatElement.children('.mes').filter(`[mesid="${mesId}"]`);
    const thisMesText = thisMesDiv.find('.mes_block .mes_text');
    const thisMesDivHeight = thisMesDiv[0]?.scrollHeight;
    const thisMesTextHeight = thisMesText[0]?.scrollHeight;
    if (![thisMesDiv.length, thisMesText.length].every(num => num > 0)) {
        console.warn(`Message #${mesId}'s DOM element is not rendered. Swipe source: ${source ?? 'unknown'}.`);
        return;
    }

    if (!trustedSources.includes(source)) {
        if (isGenerating() && (swipes && !swipesHidden && swipeState === SWIPE_STATE.NONE)) {
            toastr.warning(t`Cannot swipe while generating. Stop the request and try again.`, t`Swipe aborted`);
            return;
        }
        if (!isSwipingAllowed()) {
            console.info('The swipe has been ignored because messages cannot currently be swiped.');
            return;
        }
        if (!isMessageSwipeable(mesId, message)) {
            console.info(`Message #${mesId} cannot be swiped.`, message);
            return;
        }
    }

    if (selectsHistoricalSwipe && source !== SWIPE_SOURCE.DELETE && source !== SWIPE_SOURCE.BACK) {
        if (hasActiveMessageEditSession()) {
            toastr.warning(t`Finish or cancel the current edit before switching swipes.`);
            return;
        }
        if (!await confirmHistoricalSwipeSelection()) {
            return;
        }
    }

    const willGenerateSwipe = direction === SWIPE_DIRECTION.RIGHT
        && requestedSwipeId >= existingSwipeCount
        && getOverswipeBehavior(mesId) === OVERSWIPE_BEHAVIOR.REGENERATE;
    if (willGenerateSwipe) {
        is_send_press = true;
        setGenerationPreflightIndicator(true);
        const pendingSaveResult = await flushDebouncedChatSave();
        if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
            unblockGeneration('swipe');
            toastr.error(
                t`Pending chat changes could not be saved. Generation was not started.`,
                t`Chat could not be saved`,
                { preventDuplicates: true },
            );
            return;
        }
    }

    cancelDebouncedChatSave();
    swipeState = SWIPE_STATE.SWIPING;

    let generation;
    let swipeTarget = null;
    const originalSwipeId = Number(message?.swipe_id ?? 0);
    let newSwipeId = Number(forceSwipeId ?? originalSwipeId);

    function getSwipeDuration(baseDuration) {
        const now = performance.now();
        const resetTime = baseDuration * 2 + 300;

        if (now - lastSwipeInfo.now >= resetTime || direction !== lastSwipeInfo.direction) {
            recentSwipes = 0;
        }
        recentSwipes++;
        lastSwipeInfo = { now, direction };

        const sigmoid = 1 / (1 + Math.exp(recentSwipes - 4));
        return baseDuration * sigmoid;
    }

    const swipeDuration = forceDuration ?? getSwipeDuration(animation_duration);
    const thisMesDivWidth = thisMesDiv.width() + 30;
    const swipeRange = direction === SWIPE_DIRECTION.RIGHT ? -thisMesDivWidth : thisMesDivWidth;

    async function refreshRenderedMessage(messageId) {
        const messageElement = chatElement.children('.mes').filter(`[mesid="${messageId}"]`);
        if (!messageElement.length) {
            return false;
        }

        addOneMessage(chat[messageId], { type: 'swipe', forceId: messageId, scroll: false, showSwipes: false });
        await updateSwipeCounter(messageId);
        refreshSwipeButtons();
        return true;
    }

    async function endSwipe(revert = false) {
        let result;
        try {
            if (generation) {
                document.body.dataset.swiping = 'true';
                result = await generation;
            }
        } catch (error) {
            console.warn(`Swipe failed, swiping back. ${error}`);
        }

        if (result?.generationParked) {
            releaseSwipe(true);
            return;
        }

        const clampedId = clamp(chat[mesId].swipe_id, 0, Math.max(0, chat[mesId].swipes.length - 1));
        const pendingTargetUnmaterialized = Boolean(
            swipeTarget
            && Number.isInteger(swipeTarget.swipeId)
            && chat[mesId].swipes.length <= swipeTarget.swipeId,
        );

        await updateSwipeCounter(mesId);
        if (mesId !== chat.length - 1) {
            await updateSwipeCounter(chat.length - 1);
        }

        if (clampedId === originalSwipeId && source !== SWIPE_SOURCE.DELETE) {
            try {
                shakeElement(thisMesDiv, -swipeRange / 140, animation_duration, 'ease-in');
                const flashTime = Math.max(animation_duration * 2, 100);
                await Promise.race([
                    thisMesDiv.find('.swipes-counter').animate({ color: 'red' }, flashTime).animate({ color: '' }).promise(),
                    createTimeout(flashTime * 4, `The shake animation did not end within ${flashTime * 4}ms`),
                ]);
            } catch (error) {
                console.warn(error);
            }
        }

        if (chat[mesId]?.swipe_id !== clampedId || revert || pendingTargetUnmaterialized) {
            if (source !== SWIPE_SOURCE.BACK) {
                source = SWIPE_SOURCE.BACK;
                chat[mesId].swipe_id = clampedId;
                await loadFromSwipeId(mesId, chat[mesId].swipe_id);
                await refreshRenderedMessage(mesId);
            } else {
                await Popup.show.confirm(
                    t`ERROR: <code>syncSwipeToMes</code> has failed to revert the failed ${direction} swipe on message #${mesId}.`,
                    t`<p data-i18n="After you click OK, the chat will be reloaded to prevent data corruption.">After you click OK, the chat will be reloaded to prevent data corruption.</p>`,
                    { okButton: translate('OK'), cancelButton: false },
                );
                console.trace(`Error! Recursion detected when reverting failed ${direction} swipe on message #${mesId}. Something has broken.`);
                await reloadCurrentChat();
            }
        } else if (source !== SWIPE_SOURCE.BACK && persist && !chatLoadState.hasLocalPristineGreeting) {
            if (currentChatFileNameLooksSqlite()) {
                const saveResult = await saveMessageUpdateByUuid(chat[mesId]);
                if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
                    await reloadCurrentChat();
                }
            } else if (selected_group) {
                const saveResult = await saveCurrentGroupMessageIncremental(mesId, chat[mesId]);
                if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
                    saveChatDebounced();
                }
            } else {
                saveChatDebounced();
            }
        }

        releaseSwipe();
    }

    /** Release the UI without resuming saves against a parked placeholder. */
    function releaseSwipe(parked = false) {
        swipeState = SWIPE_STATE.NONE;
        delete document.body.dataset.swiping;
        showSwipeButtons();
        if (!parked) resumeChatSaveAfterSwipeGeneration();
        setTimeout(resumeChatRecovery, 0);
        if (willGenerateSwipe && !generation) {
            unblockGeneration('swipe');
        }
    }

    async function standardSwipe(targetSwipeId) {
        if (targetSwipeId !== originalSwipeId || source === SWIPE_SOURCE.DELETE || source === SWIPE_SOURCE.BACK) {
            const loaded = await loadFromSwipeId(mesId, targetSwipeId);
            if (loaded === false) {
                return;
            }
            await animateSwipe();
        }
        await endSwipe();
    }

    async function loadFromSwipeId(messageId, targetSwipeId) {
        chat[messageId].swipe_id = targetSwipeId;
        clearSwipeGenerationTargetData(chat[messageId]);

        if (syncSwipeToMes(messageId, targetSwipeId, chat[messageId]) === false) {
            toastr.error(t`When swiping ${direction} on message ${messageId}, syncSwipeToMes has returned false. Attempting to swipe back!`);
            chat[messageId].swipe_id = originalSwipeId;
            await endSwipe(true);
            return false;
        }

        return true;
    }

    async function animateSwipeTransition(messageId, { xStart = '0px', xEnd = '0px', duration = animation_duration, classes = '', freeze = false } = {}) {
        if (duration <= 50) {
            return;
        }

        const swipedMessagesDiv = chatElement.children('.mes[mesid]').filter((_, div) => {
            const divMessageId = Number(div.getAttribute('mesid'));
            return divMessageId === messageId;
        });

        if (swipedMessagesDiv.length > 0) {
            let swipeClasses = '.mes_block, .mesAvatarWrapper';
            swipeClasses += classes;

            const swipedElementsDiv = swipedMessagesDiv.children(swipeClasses);
            if (swipedElementsDiv.length > 0) {
                document.documentElement.style.setProperty('--slide-mes-x-start', xStart);
                document.documentElement.style.setProperty('--slide-mes-x-end', xEnd);
                document.documentElement.style.setProperty('--slide-mes-x-duration', `${duration}ms`);

                swipedElementsDiv.removeClass('slide');
                void swipedElementsDiv[0].offsetWidth;
                swipedElementsDiv.addClass('slide');

                const endSlide = () => {
                    swipedElementsDiv.removeClass('slide');
                    document.documentElement.style.setProperty('--slide-mes-x-start', '');
                    document.documentElement.style.setProperty('--slide-mes-x-end', '');
                    document.documentElement.style.setProperty('--slide-mes-x-duration', '');
                    return true;
                };

                const animations = swipedElementsDiv[0]?.getAnimations() ?? [];
                const animation = animations.filter((a) => a instanceof globalThis.CSSAnimation && a.animationName === 'slide')[0];
                try {
                    await Promise.race([
                        animation?.finished,
                        createTimeout(duration * 2, `The ${duration}ms swipe animation has not ended after ${duration * 2}ms. It has been skipped.`),
                    ].filter(Boolean));
                } catch (error) {
                    console.warn(error);
                }

                return freeze ? endSlide : endSlide();
            }
        }

        console.warn(`No animatable messages were found after message #${messageId}.`);
        return false;
    }

    function getMessageBottomHeight(targetMesDiv) {
        const thisMesRect = targetMesDiv[0].getBoundingClientRect();
        const chatBottom = chatElement.scrollTop() - chatElement.height();
        const messageBottom = thisMesRect.top + targetMesDiv.height();
        return chatBottom + messageBottom;
    }

    function expandNewMessage(targetMesDiv) {
        const isAnimationScroll = chatElement.scrollTop() >= (chatElement.prop('scrollHeight') - chatElement.outerHeight()) - 10;
        let newHeight = thisMesDivHeight - (thisMesTextHeight - thisMesText[0].scrollHeight);
        if (newHeight < 103) {
            newHeight = 103;
        }

        targetMesDiv.animate({ height: `${newHeight}px` }, {
            duration: 0,
            queue: false,
            progress: function () {
                if (isAnimationScroll) {
                    chatElement.scrollTop(getMessageBottomHeight(targetMesDiv));
                }
            },
            complete: function () {
                targetMesDiv.css('height', 'auto');
                if (isAnimationScroll) {
                    chatElement.scrollTop(getMessageBottomHeight(targetMesDiv));
                }
            },
        });
    }

    async function animateSwipe(runGenerate = false, skipSwipeOut = false) {
        if (!skipSwipeOut) {
            await animateSwipeTransition(mesId, { xEnd: `${swipeRange}px`, duration: swipeDuration });
        }

        if (runGenerate) {
            await updateSwipeCounter(mesId, { displaySwipeId: swipeTarget?.swipeId });
            thisMesDiv.find('.mes_text').html('...');
            thisMesDiv.find('.mes_timer').html('');
            thisMesDiv.find('.tokenCounterDisplay').text('');
            updateReasoningUI(thisMesDiv, { reset: true });
        } else {
            const scroll = mesId === chat.length - 1;
            addOneMessage(chat[mesId], { type: 'swipe', forceId: mesId, scroll, showSwipes: false });

            if (power_user.message_token_count_enabled) {
                chat[mesId].extra ??= {};
                const tokenCountText = (chat[mesId]?.extra?.reasoning || '') + chat[mesId].mes;
                const tokenCount = await getTokenCountAsync(tokenCountText, 0);
                chat[mesId].extra.token_count = tokenCount;
                thisMesDiv.find('.tokenCounterDisplay').text(t`${tokenCount}t`);
            }
        }

        thisMesDiv.css('height', thisMesDivHeight);
        expandNewMessage(thisMesDiv);

        if (runGenerate) {
            appendMediaToMessage(chat[mesId], thisMesDiv);
        }

        await eventSource.emit(event_types.MESSAGE_SWIPED, mesId, { pendingSave: true });

        if (runGenerate) {
            if (!isChatSynchronized()) {
                toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
                return;
            }
            is_send_press = true;
            generation = Generate('swipe', { swipeTarget });
        }

        await animateSwipeTransition(mesId, { xStart: `${-swipeRange}px`, xEnd: '0px', duration: swipeDuration });
    }

    try {
        if (hasActiveMessageEditSession() && source !== SWIPE_SOURCE.DELETE && source !== SWIPE_SOURCE.BACK) {
            toastr.warning(t`Finish or cancel the current edit before switching swipes.`);
            await endSwipe();
            return;
        }
        if (isStreamingEnabled() && streamingProcessor && !streamingProcessor.isFinished) {
            streamingProcessor.onStopStreaming('APPLICATION_ABORT');
        }

        if (source !== SWIPE_SOURCE.DELETE && source !== SWIPE_SOURCE.BACK) {
            syncMesToSwipe(mesId);
            ensureSwipes(chat[mesId]);

            const isLastSwipe = direction === SWIPE_DIRECTION.RIGHT
                ? chat[mesId].swipe_id === Math.max(0, chat[mesId].swipes.length - 1)
                : chat[mesId].swipe_id === 0;

            if (source === SWIPE_SOURCE.KEYBOARD && repeated && isLastSwipe) {
                await endSwipe();
                return;
            }
        } else {
            await standardSwipe(newSwipeId);
            return;
        }

        if (direction === SWIPE_DIRECTION.LEFT) {
            if (forceSwipeId == null) {
                newSwipeId--;
            }
            if (newSwipeId < 0) {
                newSwipeId = Math.max(0, chat[mesId].swipes.length - 1);
            }
            if (newSwipeId > chat[mesId].swipes.length - 1) {
                toastr.warning(t`The swipe_id for message #${mesId} was ${newSwipeId}. It has been reset to ${chat[mesId].swipes.length - 1}.`);
                chat[mesId].swipe_id = chat[mesId].swipes.length - 1;
                await endSwipe();
                return;
            }
            await standardSwipe(newSwipeId);
            return;
        } else if (direction === SWIPE_DIRECTION.RIGHT) {
            if (forceSwipeId == null) {
                newSwipeId++;
            }

            if (newSwipeId < 0) {
                toastr.warning(t`The swipe_id for message #${mesId} was ${newSwipeId}. It has been reset to zero.`);
                chat[mesId].swipe_id = 0;
                await endSwipe();
                return;
            }

            if (newSwipeId >= chat[mesId].swipes.length) {
                newSwipeId = chat[mesId].swipes.length;
                const overswipe = getOverswipeBehavior(mesId);

                if (overswipe === OVERSWIPE_BEHAVIOR.NONE) {
                    if (mesId < chat.length - 1 && !isPromptHiddenChatMessage(chat[mesId], { allowToolInvocations: true })) {
                        toastr.info(t`To generate a new swipe here, exclude all later messages from prompts first. They will be preserved.`);
                    }
                    await endSwipe();
                    return;
                } else if (overswipe === OVERSWIPE_BEHAVIOR.REGENERATE) {
                    swipeTarget = {
                        messageId: mesId,
                        messageRef: chat[mesId],
                        swipeId: newSwipeId,
                        swipeUuid: createSwipeGenerationTargetUuid(chat[mesId]),
                        previousSwipeId: originalSwipeId,
                    };
                    clearSwipeGenerationTargetData(chat[mesId]);
                    await animateSwipe(true);
                    await endSwipe();
                    return;
                } else if (overswipe === OVERSWIPE_BEHAVIOR.LOOP || overswipe === OVERSWIPE_BEHAVIOR.PRISTINE_GREETING) {
                    newSwipeId = 0;
                }
            }

            await standardSwipe(newSwipeId);
        }
    } catch (error) {
        console.error('Swipe failed', error);
        if (chat[mesId] && Number.isInteger(originalSwipeId)) {
            chat[mesId].swipe_id = originalSwipeId;
            syncSwipeToMes(mesId, originalSwipeId, chat[mesId]);
            await refreshRenderedMessage(mesId);
        }
        releaseSwipe();
    }
}

/**
 * @deprecated Use `swipe` instead.
 * Handles the swipe to the left event.
 * @param {JQuery.Event} _event Event.
 * @param {object} params Additional parameters.
 * @param {string} [params.source] The source of the swipe event.
 * @param {boolean} [params.repeated] Is the swipe event repeated.
 * @param {object} [params.message] The chat message to swipe.
 */
export async function swipe_left(_event, { source, repeated, message } = {}) {
    await swipe.call(this, _event, SWIPE_DIRECTION.LEFT, { source: source, repeated: repeated, message: message });
}

/**
 * @deprecated Use `swipe` instead.
 * Handles the swipe to the right event.
 * @param {JQuery.Event} [_event] Event.
 * @param {object} params Additional parameters.
 * @param {string} [params.source] The source of the swipe event.
 * @param {boolean} [params.repeated] Is the swipe event repeated.
 * @param {object} [params.message] The chat message to swipe.
 */
//MARK: swipe_right
export async function swipe_right(_event = null, { source, repeated, message } = {}) {
    await swipe.call(this, _event, SWIPE_DIRECTION.RIGHT, { source: source, repeated: repeated, message: message });
}

/**
 * Imports supported files dropped into the app window.
 * @param {File[]} files Array of files to process
 * @param {Map<File, string>} [data] Extra data to pass to the import function
 * @returns {Promise<void>}
 */
export async function processDroppedFiles(files, data = new Map()) {
    const allowedMimeTypes = [
        'application/json',
        'image/png',
        'application/yaml',
        'application/x-yaml',
        'text/yaml',
        'text/x-yaml',
    ];

    const allowedExtensions = [
        'charx',
        'byaf',
    ];

    const avatarFileNames = [];
    for (const file of files) {
        const extension = file.name.split('.').pop().toLowerCase();
        if (allowedMimeTypes.some(x => file.type.startsWith(x)) || allowedExtensions.includes(extension)) {
            const preservedName = data instanceof Map && data.get(file);
            const avatarFileName = await importCharacter(file, { preserveFileName: preservedName });
            if (avatarFileName !== undefined) {
                avatarFileNames.push(avatarFileName);
            }
        } else {
            toastr.warning(t`Unsupported file type: ` + file.name);
        }
    }

    if (avatarFileNames.length > 0) {
        await importCharactersTags(avatarFileNames);
        selectImportedChar(avatarFileNames[avatarFileNames.length - 1]);
    }
}

/**
 * Imports tags for the given characters
 * @param {string[]} avatarFileNames character avatar filenames whose tags are to import
 */
async function importCharactersTags(avatarFileNames) {
    await getCharacters();
    for (let i = 0; i < avatarFileNames.length; i++) {
        if (power_user.tag_import_setting !== tag_import_setting.NONE) {
            const importedCharacter = characters.find(character => character.avatar === avatarFileNames[i]);
            await importTags(importedCharacter);
        }
    }
}

/**
 * Selects the given imported char
 * @param {string} charId char to select
 */
function selectImportedChar(charId) {
    let oldSelectedChar = null;
    if (this_chid !== undefined) {
        oldSelectedChar = characters[this_chid].avatar;
    }
    select_rm_info('char_import_no_toast', charId, oldSelectedChar);
}

/**
 * Imports a character from a file.
 * @param {File} file File to import
 * @param {object} [options] - Options
 * @param {string} [options.preserveFileName] Whether to preserve original file name
 * @param {Boolean} [options.importTags=false] Whether to import tags
 * @returns {Promise<string>}
 */
async function importCharacter(file, { preserveFileName = '', importTags = false } = {}) {
    if (is_group_generating || is_send_press) {
        toastr.error(t`Cannot import characters while generating. Stop the request and try again.`, t`Import aborted`);
        throw new Error('Cannot import character while generating');
    }

    const ext = file.name.match(/\.(\w+)$/);
    if (!ext || !(['json', 'png', 'yaml', 'yml', 'charx', 'byaf'].includes(ext[1].toLowerCase()))) {
        return;
    }

    const exists = preserveFileName ? characters.find(character => character.avatar === preserveFileName) : undefined;

    const format = ext[1].toLowerCase();
    $('#character_import_file_type').val(format);
    const formData = new FormData();
    formData.append('avatar', file);
    formData.append('file_type', format);
    formData.append('user_name', name1);
    if (preserveFileName) formData.append('preserved_name', preserveFileName);

    try {
        const result = await fetch('/api/characters/import', {
            method: 'POST',
            body: formData,
            headers: getRequestHeaders({ omitContentType: true }),
            cache: 'no-cache',
        });

        if (!result.ok) {
            throw new Error(`Failed to import character: ${result.statusText}`);
        }

        const data = await result.json();

        if (data.error) {
            throw new Error(`Server returned an error: ${data.error}`);
        }

        if (data.file_name !== undefined) {
            let avatarFileName = `${data.file_name}.png`;

            // Refresh existing thumbnail
            if (exists && this_chid !== undefined) {
                await fetch(getThumbnailUrl('avatar', avatarFileName), { cache: 'reload' });
            }

            $('#character_search_bar').val('').trigger('input');

            if (exists) {
                toastr.success(t`Character Replaced: ${String(data.file_name).replace('.png', '')}`);
            } else {
                toastr.success(t`Character Created: ${String(data.file_name).replace('.png', '')}`);
            }
            if (importTags) {
                await importCharactersTags([avatarFileName]);
                selectImportedChar(data.file_name);
            }
            return avatarFileName;
        }
    } catch (error) {
        console.error('Error importing character', error);
        toastr.error(t`The file is likely invalid or corrupted.`, t`Could not import character`);
    }
}

async function importFromURL(items, files) {
    for (const item of items) {
        if (item.type === 'text/uri-list') {
            const uriList = await new Promise((resolve) => {
                item.getAsString((uriList) => { resolve(uriList); });
            });
            const uris = uriList.split('\n').filter(uri => uri.trim() !== '');
            try {
                for (const uri of uris) {
                    const request = await fetch(uri);
                    const data = await request.blob();
                    const fileName = request.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') || uri.split('/').pop() || 'file.png';
                    const file = new File([data], fileName, { type: data.type });
                    files.push(file);
                }
            } catch (error) {
                console.error('Failed to import from URL', error);
            }
        }
    }
}

export async function doNewChat({ deleteCurrentChat = false } = {}) {
    //Make a new chat for selected character
    if ((!selected_group && this_chid == undefined) || menu_type == 'create') {
        return;
    }

    if ((deleteCurrentChat || isChatSynchronized()) && blockMessageEditNavigation()) {
        return;
    }

    //Fix it; New chat doesn't create while open create character menu
    await waitUntilCondition(() => !isChatSaving, debounce_timeout.extended, 10);
    chat_file_for_del = getCurrentChatDetails()?.sessionName;

    if (selected_group) {
        const created = await createNewGroupChat(selected_group, { allowRecoveryDiscard: !deleteCurrentChat });
        if (!created) {
            return;
        }
        if (deleteCurrentChat) {
            await deleteGroupChat(selected_group, chat_file_for_del, { jumpToNewChat: false, backupBeforeDelete: true }); // don't jump, new chat was already created and jumped to above
        }
    }
    else {
        if (!await clearChatForNavigation({ allowRecoveryDiscard: !deleteCurrentChat })) return;
        const currentChatWasTemporary = isCurrentCharacterChatTemporary();
        discardTemporaryCharacterChat();
        chat.length = 0;

        //RossAscends: added character name to new chat filenames and replaced Date.now() with humanizedDateTime;
        const previousChatFileName = String(characters[this_chid].chat || '');
        chat_metadata = {};
        characters[this_chid].chat = `${name2} - ${humanizedDateTime()}`;
        $('#selected_chat_pole').val(characters[this_chid].chat);
        await getChat();
        setTemporaryCharacterChatPreviousFileName(previousChatFileName);
        if (deleteCurrentChat && !currentChatWasTemporary) {
            const deleted = await delChat(chat_file_for_del, { backupBeforeDelete: true });
            if (deleted) {
                setTemporaryCharacterChatPreviousFileName('');
            }
        }
    }

}

/**
 * Renames a group or character chat.
 * @param {object} param Parameters for renaming chat
 * @param {string} [param.characterId] Character ID to rename chat for
 * @param {string} [param.groupId] Group ID to rename chat for
 * @param {string} param.oldFileName Old name of the chat (no JSONL extension)
 * @param {string} param.newFileName New name for the chat (no JSONL extension)
 * @param {boolean} [param.loader=true] Whether to show loader during the operation
 */
export async function renameGroupOrCharacterChat({ characterId, groupId, oldFileName, newFileName, loader }) {
    const currentChatId = getCurrentChatId();
    const isCurrentGroup = !!groupId && String(groupId) === String(selected_group);
    const isCurrentCharacter = characterId !== undefined && !selected_group && String(characterId) === String(this_chid);
    if ((isCurrentGroup || isCurrentCharacter) && normalizeTopChatFileName(currentChatId) === normalizeTopChatFileName(oldFileName)
        && !isChatSynchronized()) {
        blockMessageEditNavigation();
        return;
    }
    const body = {
        is_group: !!groupId,
        avatar_url: characters[characterId]?.avatar,
        original_file: oldFileName,
        renamed_file: newFileName.trim(),
    };

    if (body.original_file === body.renamed_file) {
        console.debug('Chat rename cancelled, old and new names are the same');
        return;
    }
    if (equalsIgnoreCaseAndAccents(body.original_file, body.renamed_file)) {
        toastr.warning(t`Name not accepted, as it is the same as before (ignoring case and accents).`, t`Rename Chat`);
        return;
    }

    try {
        loader && showLoader();

        const response = await fetch('/api/chats/rename', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: getRequestHeaders(),
        });

        if (!response.ok) {
            throw new Error('Unsuccessful request.');
        }

        const data = await response.json();

        if (data.error) {
            throw new Error('Server returned an error.');
        }

        if (data.sanitizedFileName) {
            newFileName = data.sanitizedFileName;
        }

        await eventSource.emit(event_types.CHAT_RENAMED, { characterId, groupId, oldFileName, newFileName });

        if (groupId) {
            await renameGroupChat(groupId, oldFileName, newFileName);
        }
        else if (characterId !== undefined && characters[characterId]?.chat === oldFileName) {
            await updateRemoteChatName(characterId, newFileName);

            if (isCurrentCharacter) {
                $('#selected_chat_pole').val(characters[characterId].chat);
                await createOrEditCharacter();
            }
        }

        if ((isCurrentGroup || isCurrentCharacter) && currentChatId && currentChatId === oldFileName) {
            await reloadCurrentChat();
        }
    } catch {
        loader && hideLoader();
        await delay(500);
        await callGenericPopup(translate('An error has occurred. Chat was not renamed.'), POPUP_TYPE.TEXT);
    } finally {
        loader && hideLoader();
    }
}

/**
 * Renames the currently selected chat.
 * @param {string} oldFileName Old name of the chat (no JSONL extension)
 * @param {string} newName New name for the chat (no JSONL extension)
 */
export async function renameChat(oldFileName, newName) {
    return await renameGroupOrCharacterChat({
        characterId: this_chid,
        groupId: selected_group,
        oldFileName: oldFileName,
        newFileName: newName,
        loader: true,
    });
}

/**
 * Closes the current chat, clearing all associated data and resetting the UI.
 * If a message generation is in progress, it prompts the user to stop it first.
 * @returns {Promise<boolean>} True if the chat was successfully closed, false otherwise.
 */
export async function closeCurrentChat({ discardPending = false, allowRecoveryDiscard = true } = {}) {
    if ((!allowRecoveryDiscard || isChatSynchronized()) && blockMessageEditNavigation()) {
        return false;
    }

    if (is_send_press == false) {
        await waitUntilCondition(() => !isChatSaving, debounce_timeout.extended, 10);
        if (!await clearChatForNavigation({ flushPendingSave: !discardPending, allowRecoveryDiscard })) return false;
        discardTemporaryCharacterChat();
        chat.length = 0;
        resetSelectedGroup();
        setCharacterId(undefined);
        setCharacterName('');
        setActiveCharacter(null);
        setActiveGroup(null);
        this_edit_mes_id = undefined;
        chat_metadata = {};
        selected_button = 'characters';
        $('#rm_button_selected_ch').children('h2').text('');
        select_rm_characters();
        await eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId());
        return true;
    } else {
        toastr.info(t`Please stop the message generation first.`);
        return false;
    }
}

/**
 * Forces the update of the chat name for a remote character.
 * @param {string|number} characterId Character ID to update chat name for
 * @param {string} newName New name for the chat
 * @returns {Promise<void>}
 */
export async function updateRemoteChatName(characterId, newName) {
    const character = characters[characterId];
    if (!character) {
        console.warn(`Character not found for ID: ${characterId}`);
        return;
    }
    character.chat = newName;
    const mergeRequest = {
        avatar: character.avatar,
        chat: newName,
    };
    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(mergeRequest),
    });
    if (!mergeResponse.ok) {
        console.error('Failed to save extension field', mergeResponse.statusText);
    }
}


function doCharListDisplaySwitch() {
    power_user.charListGrid = !power_user.charListGrid;
    document.body.classList.toggle('charListGrid', power_user.charListGrid);
    saveSettingsDebounced();
}

async function getCatalogCharacters() {
    const response = await fetch('/api/characters/catalog/list', {
        method: 'POST',
        headers: getRequestHeaders(),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error || 'Failed to load The Catalog.');
    }

    return Array.isArray(data?.entries) ? data.entries : [];
}

async function retrieveCatalogCharacter(publishedFilename) {
    const response = await fetch('/api/characters/catalog/retrieve', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ publishedFilename }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error || 'Failed to retrieve bot from The Catalog.');
    }

    return data;
}

function getCatalogCharacterRow(entry, onRetrieved) {
    const publishedFilename = String(entry.publishedFilename || '').trim();
    const displayName = String(entry.name || publishedFilename || 'Unknown bot').trim();
    const botmakerName = String(entry.creator || entry.botmakerName || '').trim();
    const ownerHandles = Array.isArray(entry.ownerHandles) && entry.ownerHandles.length
        ? entry.ownerHandles.map(handle => String(handle || '').trim()).filter(Boolean)
        : [String(entry.ownerHandle || '').trim()].filter(Boolean);
    const row = $('<div class="flex-container alignitemscenter flexGap10 wide100p"></div>');
    const avatarUrl = entry.alreadyInstalled ? getThumbnailUrl('avatar', publishedFilename) : String(entry.avatarUrl || default_avatar);
    const avatar = $('<img class="avatar" alt="">')
        .attr('src', avatarUrl)
        .attr('alt', displayName)
        .css('flex', '0 0 auto')
        .on('error', function () {
            $(this).attr('src', default_avatar);
        });
    const details = $('<div class="flex-container flexFlowColumn flex1 overflowHidden"></div>');
    const makerNames = botmakerName ? [botmakerName] : ownerHandles;
    const metadata = [publishedFilename, makerNames.length ? `by ${makerNames.join(', ')}` : ''].filter(Boolean).join(' ');
    const retrieveButton = $('<button type="button" class="menu_button menu_button_icon margin0"></button>');

    details
        .append($('<strong></strong>').text(displayName))
        .append($('<small class="opacity50p"></small>').text(metadata));

    retrieveButton
        .append('<i class="fa-fw fa-solid fa-download"></i>')
        .append($('<span></span>').text(entry.alreadyInstalled ? 'Installed' : 'Retrieve'))
        .prop('disabled', Boolean(entry.alreadyInstalled))
        .on('click', async () => {
            retrieveButton.prop('disabled', true).find('span').text(translate('Retrieving...'));
            try {
                await retrieveCatalogCharacter(publishedFilename);
                entry.alreadyInstalled = true;
                onRetrieved();
                avatar.attr('src', getThumbnailUrl('avatar', publishedFilename, true));
                retrieveButton.find('span').text(translate('Installed'));
                toastr.success(t`${displayName} was retrieved from The Catalog.`);
                await getCharacters();
                await printCharacters(true);
            } catch (error) {
                retrieveButton.prop('disabled', false).find('span').text(translate('Retrieve'));
                toastr.error(error?.message || 'Failed to retrieve bot from The Catalog.');
            }
        });

    row.append(avatar, details, retrieveButton);
    return row;
}

async function showCharacterCatalog() {
    const container = $('<div class="flex-container flexFlowColumn flexGap10"></div>');
    const summary = $('<div class="opacity50p" aria-live="polite"></div>').hide();
    const list = $('<div class="flex-container flexFlowColumn flexGap10"></div>');

    container
        .append($('<h3 class="margin0"></h3>').text(translate('The Catalog')))
        .append(summary)
        .append(list.append($('<div class="opacity50p"></div>').text(translate('Loading catalog...'))));

    const popupPromise = callGenericPopup(container, POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
    });

    try {
        const entries = await getCatalogCharacters();
        /** Refresh counts from the same entries used to render the catalog rows. */
        function updateSummary() {
            const downloaded = entries.filter(entry => entry.alreadyInstalled).length;
            summary.text(t`Bots: ${entries.length} total · ${downloaded} downloaded`).show();
        }
        updateSummary();
        list.empty();
        if (!entries.length) {
            list.append($('<div class="opacity50p"></div>').text(translate('No globally pushed bots are available.')));
        } else {
            for (const entry of entries) {
                list.append(getCatalogCharacterRow(entry, updateSummary));
            }
        }
    } catch (error) {
        summary.hide();
        list.empty().append($('<div class="text_block"></div>').text(error?.message || 'Failed to load The Catalog.'));
        toastr.error(error?.message || 'Failed to load The Catalog.');
    }

    await popupPromise;
}

/**
 * Deletes a character completely, including associated chats if specified
 *
 * @param {string|string[]} characterKey - The key (avatar) of the character to be deleted
 * @param {Object} [options] - Optional parameters for the deletion
 * @param {boolean} [options.deleteChats=true] - Whether to delete associated chats or not
 * @param {boolean} [options.deleteForAllUsers=false] - Whether admins should delete the character for all users
 * @param {boolean} [options.skipFuturePushes=false] - Whether to opt out of future repushes for a pushed character
 * @return {Promise<void>} - A promise that resolves when the character is successfully deleted
 */
export async function deleteCharacter(characterKey, { deleteChats = true, deleteForAllUsers = false, skipFuturePushes = false } = {}) {
    if (!Array.isArray(characterKey)) {
        characterKey = [characterKey];
    }

    const inTempChat = this_chid === undefined && name2 === neutralCharacterName;
    if (inTempChat) {
        const confirmClose = await Popup.show.confirm(
            t`You are currently in a temporary chat.`,
            t`Deleting this character will close the chat and you will lose any unsaved messages. Do you want to proceed?`,
        );
        if (!confirmClose) {
            return;
        }
    }

    const closeChatResult = await closeCurrentChat({ allowRecoveryDiscard: false });
    if (!closeChatResult) {
        return;
    }

    for (const key of characterKey) {
        const character = characters.find(x => x.avatar == key);
        if (!character) {
            toastr.warning(t`Character ${key} not found. Skipping deletion.`);
            continue;
        }

        const chid = characters.indexOf(character);
        const pastChats = await getPastCharacterChats(chid);

        const msg = {
            avatar_url: character.avatar,
            delete_chats: deleteChats,
            delete_for_all_users: deleteForAllUsers,
            skip_future_pushes: skipFuturePushes,
        };

        const response = await fetch('/api/characters/delete', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(msg),
            cache: 'no-cache',
        });

        if (!response.ok) {
            let errorMessage = `${response.status} ${response.statusText}`;

            try {
                const errorData = await response.json();
                errorMessage = errorData?.error || errorData?.message || errorMessage;
            } catch {
                // Ignore malformed or empty error responses and fall back to the status text.
            }

            toastr.error(errorMessage, t`Failed to delete character`);
            continue;
        }

        accountStorage.removeItem(`AlertWI_${character.avatar}`);
        accountStorage.removeItem(`AlertRegex_${character.avatar}`);
        accountStorage.removeItem(`mediaWarningShown:${character.avatar}`);
        delete tag_map[character.avatar];
        select_rm_info('char_delete', character.name);

        if (deleteChats) {
            for (const chat of pastChats) {
                const name = chat.file_name.replace(/\.(jsonl|sqlite)$/i, '');
                removeChatWorkspaceTabByIdentity({ ownerType: 'character', ownerId: character.avatar, chatId: name });
                await eventSource.emit(event_types.CHAT_DELETED, name);
            }
        }

        await eventSource.emit(event_types.CHARACTER_DELETED, { id: chid, character: character });
    }

    await removeCharacterFromUI();
}

/**
 * Function to delete a character from UI after character deletion API success.
 * It manages necessary UI changes such as closing advanced editing popup, unsetting
 * character ID, resetting characters array and chat metadata, deselecting character's tab
 * panel, removing character name from navigation tabs, clearing chat, fetching updated list of characters.
 * It also ensures to save the settings after all the operations.
 */
async function removeCharacterFromUI() {
    preserveNeutralChat();
    await clearChat({ flushPendingSave: false });
    $('#character_cross').trigger('click');
    resetChatState();
    $(document.getElementById('rm_button_selected_ch')).children('h2').text('');
    restoreNeutralChat();
    await getCharacters();
    await printMessages();
    saveSettingsDebounced();
    await eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId());
}

/**
 * Creates a new assistant chat.
 * @param {object} params - Parameters for the new assistant chat
 * @param {boolean} [params.temporary=false] I need a temporary secretary
 * @returns {Promise<void>} - A promise that resolves when the new assistant chat is created
 */
export async function newAssistantChat({ temporary = false, allowRecoveryDiscard = true } = {}) {
    if (!await clearChatForNavigation({ allowRecoveryDiscard })) return;
    if (!temporary) {
        return openPermanentAssistantChat();
    }
    chat.splice(0, chat.length);
    chat_metadata = {};
    setCharacterName(neutralCharacterName);
    sendSystemMessage(system_message_types.ASSISTANT_NOTE);
}

/**
 * Event handler to open a navbar drawer when a drawer open button is clicked.
 * Handles click events on .drawer-opener elements.
 * Opens the drawer associated with the clicked button according to the data-target attribute.
 * @returns {void}
 */
function doDrawerOpenClick() {
    const targetDrawerID = $(this).attr('data-target');
    const drawer = $(`#${targetDrawerID}`);
    const drawerToggle = drawer.find('.drawer-toggle');
    const drawerWasOpenAlready = drawerToggle.parent().find('.drawer-content').hasClass('openDrawer');
    if (drawerWasOpenAlready || drawer.hasClass('resizing')) { return; }
    doNavbarIconClick.call(drawerToggle);
}

/**
 * Event handler to open or close a navbar drawer when a navbar icon is clicked.
 * Handles click events on .drawer-toggle elements.
 * @returns {Promise<void>}
 */
export async function doNavbarIconClick() {
    const icon = $(this).find('.drawer-icon');
    const drawer = $(this).parent().find('.drawer-content');
    const drawerWasOpenAlready = $(this).parent().find('.drawer-content').hasClass('openDrawer');
    const targetDrawerID = $(this).parent().find('.drawer-content').attr('id');

    if (!drawerWasOpenAlready) {
        const $openDrawers = $('.openDrawer:not(.pinnedOpen)');
        const $openIcons = $('.openIcon:not(.drawerPinnedOpen)');
        for (const iconEl of $openIcons) {
            $(iconEl).toggleClass('closedIcon openIcon');
        }
        for (const el of $openDrawers) {
            $(el).toggleClass('closedDrawer openDrawer');
        }
        if ($openDrawers.length && animation_duration) {
            await delay(animation_duration);
        }
        icon.toggleClass('openIcon closedIcon');
        drawer.toggleClass('openDrawer closedDrawer');

        if (targetDrawerID === 'right-nav-panel') {
            favsToHotswap();
            $('#rm_print_characters_block').trigger('scroll');
        }

        // Set the height of "autoSetHeight" textareas within the drawer to their scroll height
        if (!CSS.supports('field-sizing', 'content')) {
            const textareas = $(this).closest('.drawer').find('.drawer-content textarea.autoSetHeight');
            for (const textarea of textareas) {
                await resetScrollHeight($(textarea));
            }
        }
    } else if (drawerWasOpenAlready) {
        icon.toggleClass('closedIcon openIcon');
        drawer.toggleClass('closedDrawer openDrawer');
    }
}

function addDebugFunctions() {
    const doBackfill = async () => {
        for (const message of chat) {
            // System messages are not counted
            if (message.is_system) {
                continue;
            }

            if (!message.extra) {
                message.extra = {};
            }

            const tokenCountText = (message?.extra?.reasoning || '') + message.mes;
            message.extra.token_count = await getTokenCountAsync(tokenCountText, 0);
        }

        await saveChatConditional();
        await reloadCurrentChat();
    };

    registerDebugFunction('forceOnboarding', 'Force onboarding', 'Forces the onboarding process to restart.', async () => {
        firstRun = true;
        await saveSettings();
        if (!isActiveSessionLocked) location.reload();
    });

    registerDebugFunction('backfillTokenCounts', 'Backfill token counters',
        `Recalculates token counts of all messages in the current chat to refresh the counters.
        Useful when you switch between models that have different tokenizers.
        This is a visual change only. Your chat will be reloaded.`, doBackfill);

    registerDebugFunction('generationTest', 'Send a generation request', 'Generates text using the currently selected API.', async () => {
        const text = prompt('Input text:', 'Hello');
        toastr.info(translate('Working on it...'));
        const message = await generateRaw({ prompt: text });
        alert(message);
    });
    registerDebugFunction('toggleEventTracing', 'Toggle event tracing', 'Useful to see what triggered a certain event.', () => {
        localStorage.setItem('eventTracing', localStorage.getItem('eventTracing') === 'true' ? 'false' : 'true');
        toastr.info(translate('Event tracing is now ') + (localStorage.getItem('eventTracing') === 'true' ? 'enabled' : 'disabled'));
    });

    registerDebugFunction('toggleRegenerateWarning', 'Toggle Ctrl+Enter regeneration confirmation', 'Toggle the warning when regenerating a message with a Ctrl+Enter hotkey.', () => {
        accountStorage.setItem('RegenerateWithCtrlEnter', accountStorage.getItem('RegenerateWithCtrlEnter') === 'true' ? 'false' : 'true');
        toastr.info(translate('Regenerate warning is now ') + (accountStorage.getItem('RegenerateWithCtrlEnter') === 'true' ? 'disabled' : 'enabled'));
    });

    registerDebugFunction('copySetup', 'Copy ST setup to clipboard [WIP]', 'Useful data when reporting bugs', async () => {
        const getContextContents = getContext();
        const getSettingsContents = settings;
        //console.log(getSettingsContents);
        const logMessage = `
\`\`\`
API: ${getSettingsContents.main_api}
API Type: ${getSettingsContents[getSettingsContents.main_api + '_settings'].type}
API server: ${getSettingsContents.api_server}
Model: ${getContextContents.onlineStatus}
API Settings: ${JSON.stringify(getSettingsContents[getSettingsContents.main_api + '_settings'], null, 2)}
\`\`\`
    `;

        //console.log(getSettingsContents)
        //console.log(logMessage);

        try {
            await copyText(logMessage);
            toastr.info(translate('Your ST API setup data has been copied to the clipboard.'));
        } catch (error) {
            toastr.error(translate('Failed to copy ST Setup to clipboard:'), error);
        }
    });
}

function initCharacterSearch() {
    const debouncedCharacterSearch = debounce((searchQuery) => {
        entitiesFilter.setFilterData(FILTER_TYPES.SEARCH, searchQuery);
    });

    const searchForm = $('#form_character_search_form');
    const searchInput = $('#character_search_bar');
    const searchButton = $('#rm_button_search');

    const storageKey = 'characterSearchFormVisible';

    searchInput.on('input', function () {
        const searchQuery = String($(this).val());
        debouncedCharacterSearch(searchQuery);
    });

    searchButton.on('click', function () {
        const newVisibility = !searchForm.is(':visible');
        searchForm.toggle(newVisibility);
        searchButton.toggleClass('active', newVisibility);
        accountStorage.setItem(storageKey, String(newVisibility));
        if (newVisibility) {
            searchInput.trigger('focus');
        }
    });

    eventSource.on(event_types.APP_READY, () => {
        const isVisible = accountStorage.getItem(storageKey) === 'true';
        searchForm.toggle(isVisible);
        searchButton.toggleClass('active', isVisible);
    });
}

// MARK: DOM Handlers Start
jQuery(async function () {
    setTimeout(function () {
        $('#groupControlsToggle').trigger('click');
        $('#groupCurrentMemberListToggle .inline-drawer-icon').trigger('click');
    }, 200);

    $(document).on('click', '.api_loading', () => cancelStatusCheck('Canceled because connecting was manually canceled'));

    //////////INPUT BAR FOCUS-KEEPING LOGIC/////////////
    let S_TAPreviouslyFocused = false;
    $('#send_textarea').on('focusin focus click', () => {
        S_TAPreviouslyFocused = true;
    });
    $('#send_but, #option_regenerate, #option_continue, #mes_continue, #mes_regenerate, #mes_impersonate').on('click', () => {
        if (S_TAPreviouslyFocused) {
            $('#send_textarea').trigger('focus');
        }
    });
    $(document).on('click', event => {
        if ($(':focus').attr('id') !== 'send_textarea') {
            var validIDs = ['options_button', 'send_but', 'mes_impersonate', 'mes_regenerate', 'mes_continue', 'send_textarea', 'option_regenerate', 'option_continue'];
            if (!validIDs.includes($(event.target).attr('id'))) {
                S_TAPreviouslyFocused = false;
            }
        } else {
            S_TAPreviouslyFocused = true;
        }
    });

    /////////////////

    $('#swipes-checkbox').on('change', function () {
        swipes = !!$('#swipes-checkbox').prop('checked');
        if (swipes) {
            //console.log('toggle change calling showswipebtns');
            showSwipeButtons();
        } else {
            hideSwipeButtons();
        }
        saveSettingsDebounced();
    });

    ///// SWIPE BUTTON CLICKS ///////

    $(document).on('click', '#chat .mes .swipe_right', async (e, data) => await swipe(e, SWIPE_DIRECTION.RIGHT, data));
    $(document).on('click', '#chat .mes .swipe_left', async (e, data) => await swipe(e, SWIPE_DIRECTION.LEFT, data));

    initCharacterSearch();

    $('#mes_impersonate').on('click', function () {
        $('#option_impersonate').trigger('click');
    });

    $('#mes_continue').on('click', function () {
        $('#option_continue').trigger('click');
    });

    $('#mes_regenerate').on('click', function () {
        $('#option_regenerate').trigger('click');
    });

    $('#send_but').on('click', sendTextareaMessage);

    //menu buttons setup

    $('#rm_button_settings').on('click', async function () {
        if (!await confirmCharacterEditorNavigation()) {
            return;
        }
        selected_button = 'settings';
        selectRightMenuWithAnimation('rm_api_block');
    });
    $('#rm_button_characters').on('click', async function () {
        if (!await confirmCharacterEditorNavigation()) {
            return;
        }
        selected_button = 'characters';
        select_rm_characters();
    });
    $('#rm_button_back').on('click', async function () {
        if (!await confirmCharacterEditorNavigation()) {
            return;
        }
        selected_button = 'characters';
        select_rm_characters();
    });
    $('#rm_button_create').on('click', async function () {
        if (!await confirmCharacterEditorNavigation()) {
            return;
        }
        selected_button = 'create';
        select_rm_create();
    });
    $('#rm_button_selected_ch').on('click', function () {
        if (selected_group) {
            select_group_chats(selected_group);
        } else {
            selected_button = 'character_edit';
            select_selected_character(this_chid);
        }
        $('#character_search_bar').val('').trigger('input');
    });

    $(document).on('click', '.character_select', async function () {
        const id = Number($(this).attr('data-chid'));
        await selectCharacterById(id);
    });

    $(document).on('click', '.bogus_folder_select', function () {
        const tagId = $(this).attr('tagid');
        console.debug('Bogus folder clicked', tagId);
        chooseBogusFolder($(this), tagId);
    });

    const cssAutofit = CSS.supports('field-sizing', 'content');
    if (!cssAutofit) {
        /**
         * Sets the scroll height of the edit textarea to fit the content.
         * @param {HTMLTextAreaElement} e Textarea element to auto-fit
         */
        function autoFitEditTextArea(e) {
            const scrollTop = chatElement.scrollTop();
            e.style.height = '0px';
            const newHeight = e.scrollHeight + 4;
            e.style.height = `${newHeight}px`;
            chatElement.scrollTop(scrollTop);
        }
        const autoFitEditTextAreaDebounced = debounce(autoFitEditTextArea, debounce_timeout.short);
        document.addEventListener('input', e => {
            if (e.target instanceof HTMLTextAreaElement && e.target.classList.contains('edit_textarea')) {
                const scrollbarShown = e.target.clientWidth < e.target.offsetWidth && e.target.offsetHeight >= window.innerHeight * 0.75;
                const immediately = (e.target.scrollHeight > e.target.offsetHeight && !scrollbarShown) || e.target.value === '';
                immediately ? autoFitEditTextArea(e.target) : autoFitEditTextAreaDebounced(e.target);
            }
        });
    }

    const chatElementScroll = document.getElementById('chat');
    const chatScrollHandler = async function () {
        if (!hasActiveChatSelection() || power_user.waifuMode || isRunningHistoryWindowNavigation || isHistoryWindowNavigationQueued || isChatSaving) {
            return;
        }

        // Clearing the DOM can fire a scroll while clearChat still awaits prompt storage for the old chat.
        if (!chatElementScroll.querySelector(':scope > .mes')) {
            return;
        }

        const scrollIsAtBottom = Math.abs(chatElementScroll.scrollHeight - chatElementScroll.clientHeight - chatElementScroll.scrollTop) < 5;

        // Resume autoscroll if the user scrolls to the bottom
        if (scrollLock && scrollIsAtBottom) {
            scrollLock = false;
        }

        // Cancel autoscroll if the user scrolls up
        if (!scrollLock && !scrollIsAtBottom) {
            scrollLock = true;
        }

        // Infinite scroll: load more messages when near top
        if (chatElementScroll.scrollTop < 500) {
            if (getFirstDisplayedMessageId() > 0) {
                await showMoreMessages();
            }
        }

        // Infinite scroll: load newer messages when near bottom
        const scrollFromBottom = chatElementScroll.scrollHeight - chatElementScroll.clientHeight - chatElementScroll.scrollTop;
        if (scrollFromBottom < 500) {
            if (getLastDisplayedMessageId() < getTotalChatMessages() - 1) {
                await showNewerMessages();
            }
        }
    };
    chatElementScroll.addEventListener('scroll', chatScrollHandler, { passive: true });

    $(document).on('click', '.mes', function () {
        //when a 'delete message' parent div is clicked
        // and we are in delete mode and del_checkbox is visible
        if (!is_delete_mode || !$(this).children('.del_checkbox').is(':visible')) {
            return;
        }
        $('.mes').children('.del_checkbox').each(function () {
            $(this).prop('checked', false);
            $(this).parent().removeClass('selected');
        });
        $(this).addClass('selected'); //sets the bg of the mes selected for deletion
        var i = Number($(this).attr('mesid')); //checks the message ID in the chat
        this_del_mes = i;
        //as long as the current message ID is less than the total chat length
        while (i < chat.length) {
            //sets the bg of the all msgs BELOW the selected .mes
            $(`.mes[mesid="${i}"]`).addClass('selected');
            $(`.mes[mesid="${i}"]`).children('.del_checkbox').prop('checked', true);
            i++;
        }
    });

    /**
     * Handles the deletion of a chat file, including group chats.
     *
     * @param {string} chatFile - The name of the chat file to delete.
     * @param {object} chatContext - Row/owner context for the target chat.
     * @param {boolean} [fromSlashCommand=false] - Whether the deletion was triggered from a slash command.
     * @returns {Promise<void>}
     */
    async function refreshManageChatsPopup(highlightNames = []) {
        if (manageChatsMode === 'deleted') {
            await displayDeletedCharacterChats(manageChatsSelectedOrphanKey, highlightNames);
        } else {
            await displayPastChats(highlightNames, manageChatsOwnerContext ?? getCurrentManageChatsOwner());
        }
    }

    async function renameManageChatsChat(rowContext, oldFileName, newName) {
        if (rowContext?.rowType === 'orphan-character' && rowContext.orphanKey) {
            await renameOrphanCharacterChat(rowContext.orphanKey, oldFileName, newName);
            return;
        }

        if (rowContext?.rowType === 'orphan-group' && !getManageChatsOwnerDetails(rowContext.ownerContext).ownerContext) {
            toastr.warning(t`That group no longer exists.`);
            await displayDeletedCharacterChats(manageChatsSelectedOrphanKey);
            return;
        }

        const ownerContext = rowContext?.ownerContext ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner();
        await renameManageChatsOwnerChat(ownerContext, oldFileName, newName);
    }

    async function deleteManageChatsChat(rowContext, fileName) {
        if (rowContext?.rowType === 'orphan-character' && rowContext.orphanKey) {
            await deleteOrphanCharacterChat(rowContext.orphanKey, fileName);
            return;
        }

        if (rowContext?.rowType === 'orphan-group' && !getManageChatsOwnerDetails(rowContext.ownerContext).ownerContext) {
            toastr.warning(t`That group no longer exists.`);
            await displayDeletedCharacterChats(manageChatsSelectedOrphanKey);
            return;
        }

        const ownerContext = rowContext?.ownerContext ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner();
        await deleteManageChatsOwnerChat(ownerContext, fileName);
    }

    /** Export the current chat only after all of its local edits have been persisted. */
    async function flushManageChatsExport(rowContext, fileName, ownerContext) {
        if (rowContext?.rowType === 'orphan-character'
            || !isSameManageChatsOwner(ownerContext, getCurrentManageChatsOwner())
            || normalizeTopChatFileName(fileName) !== normalizeTopChatFileName(getCurrentChatId())) return;
        const key = getActiveChatRevisionKey();
        const editing = () => hasActiveMessageEditSession() || is_send_press || is_group_generating
            || hasActiveSwipeOperation() || isPendingStreamingSqliteMutationActive();
        if (editing() || !isChatSynchronized()
            || await flushDebouncedChatSave() !== CHAT_SAVE_RESULT.SAVED
            || key !== getActiveChatRevisionKey() || !isChatSynchronized() || editing()
            || isChatSaving || chatSaveDirty || hasPendingDebouncedChatSave() || hasPendingMetadataSave()
            || pendingSqliteAutoEditMessage) {
            throw new Error(t`Could not export the current chat because pending changes could not be saved. Finish editing or resolve chat recovery first.`);
        }
    }

    async function exportManageChatsChat(rowContext, fileName, format) {
        const ownerContext = rowContext?.ownerContext ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner();
        await flushManageChatsExport(rowContext, fileName, ownerContext);
        if (format === 'epub') {
            await exportManageChatsEpub({ ...rowContext, ownerContext }, fileName);
            return;
        }
        if (format === 'html') {
            await exportManageChatsChatAsHtml({ ...rowContext, ownerContext }, fileName);
            return;
        }

        if (rowContext?.rowType === 'orphan-character' && rowContext.orphanKey) {
            await exportOrphanCharacterChat(rowContext.orphanKey, fileName, format);
            return;
        }

        if (rowContext?.rowType === 'orphan-group' && !getManageChatsOwnerDetails(rowContext.ownerContext).ownerContext) {
            toastr.warning(t`That group no longer exists.`);
            await displayDeletedCharacterChats(manageChatsSelectedOrphanKey);
            return;
        }

        await exportManageChatsOwnerChat(ownerContext, fileName, format);
    }

    async function handleDeleteChat(chatFile, chatContext, fromSlashCommand = false) {
        // Close past chat popup.
        $('#select_chat_cross').trigger('click');
        showLoader();
        await deleteManageChatsChat(chatContext, String(chatFile));

        if (fromSlashCommand) {  // When called from `/delchat` command, don't re-open the history view.
            $('#options').hide();  // Hide option popup menu.
            hideLoader();
        } else {  // Open the history view again after 2 seconds (delay to avoid edge cases for deleting last chat).
            setTimeout(async function () {
                await refreshManageChatsPopup();
                $('#options').hide();  // Hide option popup menu.
                hideLoader();
            }, 2000);
        }
    }

    function setManageChatsBulkActionPending(pending) {
        manageChatsBulkActionPending = !!pending;
        updateManageChatsBulkActionsUi();
    }

    async function handleManageChatsBulkExport(format) {
        const selectedItems = getManageChatsBulkSelectedItems();
        if (!selectedItems.length) {
            toastr.warning(t`Select one or more chats first.`);
            return;
        }

        setManageChatsBulkActionPending(true);
        let failedCount = 0;

        try {
            for (const item of selectedItems) {
                try {
                    await exportManageChatsChat(item.rowContext, item.fileName, format);
                } catch (error) {
                    failedCount++;
                    console.error('Failed to export selected chat:', item.fileName, error);
                }
            }
        } finally {
            setManageChatsBulkActionPending(false);
        }

        if (failedCount > 0) {
            toastr.error(t`Failed to export ${failedCount} selected chat(s).`);
            return;
        }

        toastr.success(t`Exported ${selectedItems.length} selected chat(s).`);
    }

    async function handleManageChatsBulkDelete() {
        const selectedItems = getManageChatsBulkSelectedItems();
        if (!selectedItems.length) {
            toastr.warning(t`Select one or more chats first.`);
            return;
        }

        const result = await callGenericPopup(
            t`<h3>${t`Delete selected chat files?`}</h3><p>${selectedItems.length} selected chat(s) will be deleted.</p>`,
            POPUP_TYPE.CONFIRM,
        );
        if (result !== POPUP_RESULT.AFFIRMATIVE) {
            return;
        }

        setManageChatsBulkActionPending(true);
        showLoader();
        let deletedCount = 0;
        let failedCount = 0;

        try {
            for (const item of selectedItems) {
                try {
                    await deleteManageChatsChat(item.rowContext, item.fileName);
                    deletedCount++;
                } catch (error) {
                    failedCount++;
                    console.error('Failed to delete selected chat:', item.fileName, error);
                }
            }

            setManageChatsBulkSelectMode(false);
            await refreshManageChatsPopup();
        } finally {
            setManageChatsBulkActionPending(false);
            hideLoader();
        }

        if (deletedCount > 0) {
            await eventSource.emit(event_types.CHAT_DELETED, name);
            toastr.success(t`Deleted ${deletedCount} selected chat(s).`);
        }
        if (failedCount > 0) {
            toastr.error(t`Failed to delete ${failedCount} selected chat(s).`);
        }
    }

    $('#manage_chats_bulk_select_button').on('click', function () {
        setManageChatsBulkSelectMode(!manageChatsBulkSelectMode);
    });

    $('#manage_chats_bulk_cancel').on('click', function () {
        setManageChatsBulkSelectMode(false);
    });

    $('.manage_chats_bulk_export').on('click', async function () {
        const format = $(this).data('format') || 'txt';
        await handleManageChatsBulkExport(format);
    });

    $('#manage_chats_bulk_delete').on('click', handleManageChatsBulkDelete);

    $(document).on('click', '.PastChat_cross', async function (e, { fromSlashCommand = false } = {}) {
        e.stopPropagation();
        if (manageChatsBulkSelectMode && !fromSlashCommand) {
            return;
        }

        chat_file_for_del = $(this).attr('file_name');
        const rowContext = getManageChatsRowContext(this) ?? { ownerContext: getManageChatsOwnerFromElement(this) ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner() };
        console.debug('detected cross click for' + chat_file_for_del);

        // Skip confirmation if called from a slash command.
        if (fromSlashCommand) {
            await handleDeleteChat(chat_file_for_del, rowContext, true);
            return;
        }

        const result = await callGenericPopup('<h3>' + t`Delete the Chat File?` + '</h3>', POPUP_TYPE.CONFIRM);
        if (result === POPUP_RESULT.AFFIRMATIVE) {
            await handleDeleteChat(chat_file_for_del, rowContext, false);
        }
    });

    $('#advanced_div').on('click', function () {
        if (!is_advanced_char_open) {
            is_advanced_char_open = true;
            $('#character_popup').css({ 'display': 'flex', 'opacity': 0.0 }).addClass('open');
            $('#character_popup').transition({
                opacity: 1.0,
                duration: animation_duration,
                easing: animation_easing,
            });
        } else {
            is_advanced_char_open = false;
            $('#character_popup').css('display', 'none').removeClass('open');
        }
    });

    $('#character_cross').on('click', function () {
        is_advanced_char_open = false;
        $('#character_popup').transition({
            opacity: 0,
            duration: animation_duration,
            easing: animation_easing,
        });
        setTimeout(function () { $('#character_popup').css('display', 'none'); }, animation_duration);
    });

    $('#character_popup_ok').on('click', function () {
        is_advanced_char_open = false;
        $('#character_popup').css('display', 'none');
    });

    $('#dialogue_popup_ok').on('click', async function (_e, customData) {
        const fromSlashCommand = customData?.fromSlashCommand || false;
        dialogueCloseStop = false;
        $('#shadow_popup').transition({
            opacity: 0,
            duration: animation_duration,
            easing: animation_easing,
        });
        setTimeout(function () {
            if (dialogueCloseStop) return;
            $('#shadow_popup').css('display', 'none');
            $('#dialogue_popup').removeClass('large_dialogue_popup');
            $('#dialogue_popup').removeClass('wide_dialogue_popup');
        }, animation_duration);

        if (popup_type == 'del_chat') {
            await handleDeleteChat(chat_file_for_del, manageChatsOwnerContext ?? getCurrentManageChatsOwner(), fromSlashCommand);
        }

        if (dialogueResolve) {
            if (popup_type == 'input') {
                dialogueResolve($('#dialogue_popup_input').val());
                $('#dialogue_popup_input').val('');
            }
            else {
                dialogueResolve(true);
            }

            dialogueResolve = null;
        }
    });

    $('#dialogue_popup_cancel').on('click', function (e) {
        dialogueCloseStop = false;
        $('#shadow_popup').transition({
            opacity: 0,
            duration: animation_duration,
            easing: animation_easing,
        });
        setTimeout(function () {
            if (dialogueCloseStop) return;
            $('#shadow_popup').css('display', 'none');
            $('#dialogue_popup').removeClass('large_dialogue_popup');
        }, animation_duration);

        popup_type = '';

        if (dialogueResolve) {
            dialogueResolve(false);
            dialogueResolve = null;
        }
    });

    $('#add_avatar_button').on('change', function () {
        const inputElement = /** @type {HTMLInputElement} */ (this);
        read_avatar_load(inputElement);
    });

    $('#form_create').on('submit', async function (e) {
        e.preventDefault();
        e.stopPropagation();
        await createOrEditCharacter(e.originalEvent ?? e);
    });

    $('#result_info_text').on('click', async function () {
        await runCharacterTokenDryRun();
    });

    $('#delete_button').on('click', async function () {
        if (this_chid === undefined || !characters[this_chid]) {
            toastr.warning(translate('No character selected.'));
            return;
        }

        let deleteChats = false;
        let deleteForAllUsers = false;
        let skipFuturePushes = false;
        const ownerHandles = getCharacterOwnerHandles(this_chid);
        const offerRepushOptOut = Boolean(currentUser?.handle) && ownerHandles.length > 0 && !ownerHandles.includes(currentUser.handle);

        const confirm = await Popup.show.confirm(t`Delete the character?`, await renderTemplateAsync('deleteConfirm', {
            isAdmin: isAdmin(),
            offerRepushOptOut,
        }), {
            onClose: () => {
                deleteChats = !!$('#del_char_checkbox').prop('checked');
                deleteForAllUsers = !!$('#del_char_checkbox_all_users').prop('checked');
                skipFuturePushes = !deleteForAllUsers && !!$('#del_char_checkbox_skip_future_pushes').prop('checked');
            },
        });
        if (!confirm) {
            return;
        }

        await deleteCharacter(characters[this_chid].avatar, {
            deleteChats: deleteChats,
            deleteForAllUsers: deleteForAllUsers,
            skipFuturePushes: skipFuturePushes,
        });
    });

    //////// OPTIMIZED ALL CHAR CREATION/EDITING TEXTAREA LISTENERS ///////////////

    $('#character_name_pole').on('input', function () {
        if (menu_type == 'create') {
            create_save.name = String($('#character_name_pole').val());
        } else {
            markCharacterEditorDirty();
        }
    });

    const elementsToUpdate = {
        '#description_textarea': function () { create_save.description = String($('#description_textarea').val()); },
        '#creator_notes_textarea': function () { create_save.creator_notes = String($('#creator_notes_textarea').val()); },
        '#character_version_textarea': function () { create_save.character_version = String($('#character_version_textarea').val()); },
        '#system_prompt_textarea': function () { create_save.system_prompt = String($('#system_prompt_textarea').val()); },
        '#post_history_instructions_textarea': function () { create_save.post_history_instructions = String($('#post_history_instructions_textarea').val()); },
        '#creator_textarea': function () { create_save.creator = String($('#creator_textarea').val()); },
        '#tags_textarea': function () { create_save.tags = String($('#tags_textarea').val()); },
        '#personality_textarea': function () { create_save.personality = String($('#personality_textarea').val()); },
        '#scenario_pole': function () { create_save.scenario = String($('#scenario_pole').val()); },
        '#mes_example_textarea': function () { create_save.mes_example = String($('#mes_example_textarea').val()); },
        '#firstmessage_textarea': function () { create_save.first_message = String($('#firstmessage_textarea').val()); },
        '#talkativeness_slider': function () { create_save.talkativeness = Number($('#talkativeness_slider').val()); },
        '#depth_prompt_prompt': function () { create_save.depth_prompt_prompt = String($('#depth_prompt_prompt').val()); },
        '#depth_prompt_depth': function () { create_save.depth_prompt_depth = Number($('#depth_prompt_depth').val()); },
        '#depth_prompt_role': function () { create_save.depth_prompt_role = String($('#depth_prompt_role').val()); },
    };

    Object.keys(elementsToUpdate).forEach(function (id) {
        $(id).on('input', function () {
            if (menu_type == 'create') {
                elementsToUpdate[id]();
            } else {
                markCharacterEditorDirty(id);
            }
        });
    });

    $('#creator_notes_textarea').on('input', function () {
        const notes = String($('#creator_notes_textarea').val());
        $('#creator_notes_spoiler').html(formatCreatorNotes(notes));
    });

    $('#favorite_button').on('click', async function () {
        const nextValue = !fav_ch_checked;
        updateFavButtonState(nextValue);

        if (menu_type === 'create') {
            return;
        }

        const character = characters[this_chid];
        if (!character) {
            updateFavButtonState(!nextValue);
            return;
        }

        const saved = await persistCharacterFavorite(character.avatar, nextValue, {
            sharedCharacterKey: character.sharedCharacterKey || character.data?.extensions?.aikobots?.shared_character_key || '',
        });
        if (!saved) {
            updateFavButtonState(!nextValue);
            return;
        }

        await printCharacters(false);
    });

    /* $("#renameCharButton").on('click', renameCharacter); */

    $(document).on('click', '.renameChatButton', async function (e) {
        e.stopPropagation();
        if (manageChatsBulkSelectMode) {
            return;
        }

        const rowContext = getManageChatsRowContext(this) ?? { ownerContext: getManageChatsOwnerFromElement(this) ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner() };
        const oldFileNameFull = $(this).closest('.select_chat_block_wrapper').find('.select_chat_block_filename').text();
        const oldFileName = oldFileNameFull;

        const oldFileNameNoExt = oldFileNameFull.replace(/\.(jsonl|sqlite)$/i, '');
        const popupText = await renderTemplateAsync('chatRename');
        let newName = await callGenericPopup(popupText, POPUP_TYPE.INPUT, oldFileNameNoExt);

        if (!newName || typeof newName !== 'string' || newName == oldFileNameNoExt) {
            console.log('no new name found, aborting');
            return;
        }

        newName = newName.replace(/\.(jsonl|sqlite)$/i, '') + '.sqlite';

        await renameManageChatsChat(rowContext, oldFileName, newName);

        await delay(250);
        await refreshManageChatsPopup();
        $('#options').hide();
    });

    $(document).on('click', '.exportChatButton, .exportRawChatButton', async function (e) {
        e.stopPropagation();
        if (manageChatsBulkSelectMode) {
            return;
        }

        const format = $(this).data('format') || 'txt';
        const rowContext = getManageChatsRowContext(this) ?? { ownerContext: getManageChatsOwnerFromElement(this) ?? manageChatsOwnerContext ?? getCurrentManageChatsOwner() };
        const filenamefull = $(this).closest('.select_chat_block_wrapper').find('.select_chat_block_filename').text();
        console.log(`exporting ${filenamefull} in ${format} format`);

        const filename = filenamefull;
        try {
            await exportManageChatsChat(rowContext, filename, format);
        } catch (error) {
            // display error message
            console.log(`An error has occurred: ${error.message}`);
            await delay(250);
            toastr.error(t`Error: ${error.message}`);
        }
    });


    const button = $('#options_button');
    const menu = $('#options');
    let isOptionsMenuVisible = false;

    function showMenu() {
        showBookmarksButtons();
        menu.fadeIn(animation_duration);
        optionsPopper.update();
        isOptionsMenuVisible = true;
    }

    function hideMenu() {
        menu.fadeOut(animation_duration);
        optionsPopper.update();
        isOptionsMenuVisible = false;
    }

    function isMouseOverButtonOrMenu() {
        return menu.is(':hover, :focus-within') || button.is(':hover, :focus');
    }

    button.on('click', function () {
        if (isOptionsMenuVisible) {
            hideMenu();
        } else {
            showMenu();
        }
    });
    $(document).on('click', function () {
        if (!isOptionsMenuVisible) return;
        if (!isMouseOverButtonOrMenu()) { hideMenu(); }
    });

    /* $('#set_chat_character_settings').on('click', setScenarioOverride); */

    ///////////// OPTIMIZED LISTENERS FOR LEFT SIDE OPTIONS POPUP MENU //////////////////////
    $('#options [id]').on('click', async function (event, customData) {
        const fromSlashCommand = customData?.fromSlashCommand || false;
        var id = $(this).attr('id');

        // Check whether a custom prompt was provided via custom data (for example through a slash command)
        const additionalPrompt = customData?.additionalPrompt?.trim() || undefined;
        const buildOrFillAdditionalArgs = (args = {}) => ({
            ...args,
            ...(additionalPrompt !== undefined && { quiet_prompt: additionalPrompt, quietToLoud: true }),
        });

        if (id == 'option_select_chat') {
            await handleManageChatsAction({ fromSlashCommand });
        }

        else if (id == 'option_sync_current_chat') {
            await syncCurrentChatToServer();
        }

        else if (id == 'option_refresh_current_chat') {
            await refreshCurrentChatFromServer();
        }

        else if (id == 'option_start_new_chat') {
            await handleStartNewChatAction();
        }

        else if (id == 'option_regenerate') {
            if (!isChatSynchronized()) {
                toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
                return;
            }
            if (blockIfEditing('regenerating')) {
                return;
            }
            if (is_send_press == false) {
                //hideSwipeButtons();

                if (selected_group) {
                    regenerateGroup();
                }
                else {
                    Generate('regenerate', buildOrFillAdditionalArgs());
                }
            }
        }

        else if (id == 'option_impersonate') {
            if (is_send_press == false || fromSlashCommand) {
                if (!isChatSynchronized()) {
                    toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
                    return;
                }
                Generate('impersonate', buildOrFillAdditionalArgs());
            }
        }

        else if (id == 'option_continue') {
            if (this_edit_mes_id >= 0) return; // don't proceed if editing a message

            if (is_send_press == false || fromSlashCommand) {
                if (!isChatSynchronized()) {
                    toastr.warning(t`Chat out of sync. Retry the pending save or refresh the chat first.`);
                    return;
                }
                Generate('continue', buildOrFillAdditionalArgs());
            }
        }

        else if (id == 'option_delete_mes') {
            setTimeout(() => openMessageDelete(fromSlashCommand), animation_duration);
        }

        else if (id == 'option_close_chat') {
            await handleCloseChatAction();
        }

        else if (id === 'option_settings') {
            //var checkBox = document.getElementById("waifuMode");
            var topBar = document.getElementById('top-bar');
            var topSettingsHolder = document.getElementById('top-settings-holder');
            var divchat = document.getElementById('chat');

            //if (checkBox.checked) {
            if (topBar.style.display === 'none') {
                topBar.style.display = ''; // or "inline-block" if that's the original display value
                topSettingsHolder.style.display = ''; // or "inline-block" if that's the original display value

                divchat.style.borderRadius = '';
                divchat.style.backgroundColor = '';

            } else {

                divchat.style.borderRadius = '10px'; // Adjust the value to control the roundness of the corners
                divchat.style.backgroundColor = ''; // Set the background color to your preference

                topBar.style.display = 'none';
                topSettingsHolder.style.display = 'none';
            }
            //}
        }
        hideMenu();
    });

    $('#newChatFromManageScreenButton').on('click', async function () {
        if (manageChatsMode === 'deleted') {
            return;
        }

        await createNewManageChatsOwnerChat(manageChatsOwnerContext ?? getCurrentManageChatsOwner());
        $('#select_chat_cross').trigger('click');
    });

    //////////////////////////////////////////////////////////////////////////////////////////////

    //functionality for the cancel delete messages button, reverts to normal display of input form
    $('#dialogue_del_mes_cancel').on('click', function () {
        $('#dialogue_del_mes').css('display', 'none');
        $('#send_form').css('display', css_send_form_display);
        $('.del_checkbox').each(function () {
            $(this).css('display', 'none');
            $(this).parent().children('.for_checkbox').css('display', 'block');
            $(this).parent().removeClass('selected');
            $(this).prop('checked', false);
        });
        showSwipeButtons();
        this_del_mes = -1;
        is_delete_mode = false;
    });

    //confirms message deletion with the "ok" button
    $('#dialogue_del_mes_ok').on('click', async function () {
        if (!isChatSynchronized()) return;
        $('#dialogue_del_mes').css('display', 'none');
        $('#send_form').css('display', css_send_form_display);
        $('.del_checkbox').each(function () {
            $(this).css('display', 'none');
            $(this).parent().children('.for_checkbox').css('display', 'block');
            $(this).parent().removeClass('selected');
            $(this).prop('checked', false);
        });

        if (this_del_mes >= 0) {
            const deletedMessageId = this_del_mes;
            const removed = chat.slice(deletedMessageId);
            const retainedMessage = deletedMessageId > 0 ? chat[deletedMessageId - 1] : null;
            chatElement.find(`.mes[mesid="${this_del_mes}"]`).nextAll('div').remove();
            chatElement.find(`.mes[mesid="${this_del_mes}"]`).remove();
            chat.length = this_del_mes;
            clipLoadedRangesToCurrentChatLength();
            syncPartialChatRangeStateAfterMutation();
            syncVisibleChatRangeFromDom();
            await recomputeTimedWorldInfo();
            updateHistoryControls();
            chat_metadata['tainted'] = true;
            let saveResult;
            if (currentChatFileNameLooksSqlite()) {
                saveResult = retainedMessage?.[AIKOBOTS_MESSAGE_UUID_KEY]
                    ? await saveSqliteTruncateAfterUuid(retainedMessage[AIKOBOTS_MESSAGE_UUID_KEY])
                    : await saveSqliteTruncateAll();
            } else {
                saveResult = await saveChatConditional();
            }
            if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
                if (!isChatSynchronized() && recovery.reason === 'rejected' && chat.length === deletedMessageId) {
                    for (const message of removed) chat.push(message);
                    syncPartialChatRangeStateAfterMutation();
                    await recomputeTimedWorldInfo();
                    await renderLiveTailWindowAfterSend();
                }
                showSwipeButtons();
                this_del_mes = -1;
                is_delete_mode = false;
                await reloadCurrentChat();
                return;
            }
            chatElement.scrollTop(chatElement[0].scrollHeight);
            await eventSource.emit(event_types.MESSAGE_DELETED, deletedMessageId, chat.length);
            chatElement.find('.mes').removeClass('last_mes');
            chatElement.find('.mes').last().addClass('last_mes');
        } else {
            console.log('this_del_mes is not >= 0, not deleting');
        }

        showSwipeButtons();
        this_del_mes = -1;
        is_delete_mode = false;
    });

    $('#main_api').on('change', async function () {
        cancelStatusCheck('Canceled because main api changed');
        changeMainAPI();
        saveSettingsDebounced();
        await eventSource.emit(event_types.MAIN_API_CHANGED, { apiId: main_api });
    });

    ////////////////// OPTIMIZED RANGE SLIDER LISTENERS////////////////

    var sliderLocked = true;
    var sliderTimer;

    $('input[type=\'range\']').on('touchstart', function () {
        // Unlock the slider after 300ms
        setTimeout(function () {
            sliderLocked = false;
            $(this).css('background-color', 'var(--SmartThemeQuoteColor)');
        }.bind(this), 300);
    });

    $('input[type=\'range\']').on('touchend', function () {
        clearTimeout(sliderTimer);
        $(this).css('background-color', '');
        sliderLocked = true;
    });

    $('input[type=\'range\']').on('touchmove', function (event) {
        if (sliderLocked) {
            event.preventDefault();
        }
    });

    const sliders = [
        {
            sliderId: '#amount_gen',
            counterId: '#amount_gen_counter',
            format: (val) => `${val}`,
            setValue: (val) => { amount_gen = Number(val); },
        },
        {
            sliderId: '#max_context',
            counterId: '#max_context_counter',
            format: (val) => `${val}`,
            setValue: (val) => { max_context = Number(val); },
        },
    ];

    sliders.forEach(slider => {
        $(document).on('input', slider.sliderId, function () {
            const value = $(this).val();
            const formattedValue = slider.format(value);
            slider.setValue(value);
            $(slider.counterId).val(formattedValue);
            saveSettingsDebounced();
        });
    });

    //////////////////////////////////////////////////////////////

    $('#select_chat_cross').on('click', function () {
        resetManageChatsBulkSelectMode();
        $('#shadow_select_chat_popup').transition({
            opacity: 0,
            duration: animation_duration,
            easing: animation_easing,
        });
        setTimeout(function () { $('#shadow_select_chat_popup').css('display', 'none'); }, animation_duration);
    });

    $(document).on('pointerup', '.mes_copy', async function () {
        if (this_chid !== undefined || selected_group || name2 === neutralCharacterName) {
            try {
                const messageId = $(this).closest('.mes').attr('mesid');
                const text = chat[messageId]['mes'];
                await copyText(text);
                toastr.info(translate('Copied!'), '', { timeOut: 2000 });
            } catch (err) {
                console.error('Failed to copy: ', err);
            }
        }
    });

    $(document).on('pointerup', '.timestamp, .timestamp-icon', function (event) {
        if (!isMobile()) {
            return;
        }

        const title = this.getAttribute('title')?.trim();
        if (!title) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        const timestamp = $(this).closest('.ch_name').find('.timestamp').text().trim();
        toastr.info(title, timestamp, { timeOut: 4000, extendedTimeOut: 1000, preventDuplicates: true });
    });

    //********************
    //***Message Editor***
    $(document).on('click', '.mes_edit', async function () {
        if (is_delete_mode) {
            return;
        }
        if (this_chid !== undefined || selected_group || name2 === neutralCharacterName) {
            const clickedMessageId = Number($(this).closest('.mes').attr('mesid'));
            if (!Number.isInteger(clickedMessageId) || clickedMessageId < 0) {
                console.warn(`Invalid message id for edit: ${clickedMessageId}`);
                return;
            }

            // Previously system messages we're allowed to be edited
            /*const message = $(this).closest(".mes");

            if (message.data("isSystem")) {
                return;
            }*/

            if (this_edit_mes_id >= 0) {
                const mes_edited = chatElement.find(`[mesid="${this_edit_mes_id}"]`).find('.mes_edit_done');
                const clickedMessage = chat[clickedMessageId];
                if (clickedMessage && clickedMessageId == chat.length - 1) { //if the generating swipe (...)
                    let run_edit = true;
                    if (clickedMessage['swipe_id'] !== undefined) {
                        if (clickedMessage['swipes'].length === clickedMessage['swipe_id']) {
                            run_edit = false;
                        }
                    }
                    if (run_edit) {
                        hideSwipeButtons();
                    }
                }
                const saved = await messageEditDone(mes_edited);
                if (!saved) {
                    return;
                }
            }

            await messageEdit(clickedMessageId);
        }
    });

    $(document).on('input', '#curEditTextarea', function () {
        if (power_user.auto_save_msg_edits === true) {
            messageEditAuto($(this));
        }
    });

    $(document).on('click', '.extraMesButtonsHint', function (e) {
        const $hint = $(e.target);
        const $buttons = $hint.siblings('.extraMesButtons');

        $hint.transition({
            opacity: 0,
            duration: animation_duration,
            easing: animation_easing,
            complete: function () {
                $hint.hide();
                $buttons
                    .addClass('visible')
                    .css({
                        opacity: 0,
                        display: 'flex',
                    })
                    .transition({
                        opacity: 1,
                        duration: animation_duration,
                        easing: animation_easing,
                    });
            },
        });
    });

    $(document).on('click', function (e) {
        // Expanded options don't need to be closed
        if (power_user.expand_message_actions) {
            return;
        }

        // Check if the click was outside the relevant elements
        if (!$(e.target).closest('.extraMesButtons, .extraMesButtonsHint').length) {
            const $visibleButtons = $('.extraMesButtons.visible');

            if (!$visibleButtons.length) {
                return;
            }

            const $hiddenHints = $('.extraMesButtonsHint:hidden');

            // Transition out the .extraMesButtons first
            $visibleButtons.transition({
                opacity: 0,
                duration: animation_duration,
                easing: animation_easing,
                complete: function () {
                    // Hide the .extraMesButtons after the transition
                    $(this)
                        .hide()
                        .removeClass('visible');

                    // Transition the .extraMesButtonsHint back in
                    $hiddenHints
                        .show()
                        .transition({
                            opacity: 0.3,
                            duration: animation_duration,
                            easing: animation_easing,
                            complete: function () {
                                $(this).css('opacity', '');
                            },
                        });
                },
            });
        }
    });

    $(document).on('click', '.mes_edit_cancel', async function () {
        await messageEditCancel.call(this, this_edit_mes_id);
    });

    $(document).on('click', '.mes_edit_up', async function () {
        if (this_edit_mes_id <= 0) {
            return;
        }
        const targetId = Number(this_edit_mes_id) - 1;
        await messageEditMove(this_edit_mes_id, targetId);
    });

    $(document).on('click', '.mes_edit_down', async function () {
        if (this_edit_mes_id >= chat.length - 1) {
            return;
        }

        const targetId = Number(this_edit_mes_id) + 1;
        await messageEditMove(this_edit_mes_id, targetId);
    });

    $(document).on('click', '.mes_edit_clone', async function () {
        await cloneEditedMessage();
    });

    $(document).on('click', '.mes_edit_delete', async function (event, customData) {
        const fromSlashCommand = customData?.fromSlashCommand || false;
        const target = activeMessageEditSession ? resolveActiveMessageEditSession() : { ok: false };
        if (activeMessageEditSession && !target.ok) {
            warnStaleMessageEdit();
            return;
        }
        const messageId = target.ok ? target.index : Number(this_edit_mes_id);
        const message = chat[messageId];
        if (!message) {
            warnStaleMessageEdit();
            return;
        }
        const selectedSwipe = message['swipe_id'] ?? undefined;
        const swipesArray = Array.isArray(message['swipes']) ? message['swipes'] : [];
        const canDeleteSwipe = power_user.confirm_message_delete && !fromSlashCommand && !message.is_user && swipesArray.length > 1 && messageId === chat.length - 1 && selectedSwipe !== undefined;
        await deleteMessage(messageId, canDeleteSwipe ? selectedSwipe : undefined, power_user.confirm_message_delete && fromSlashCommand !== true);
    });

    $(document).on('click', '.mes_edit_done', async function () {
        await messageEditDone($(this));
    });

    //Select chat

    //**************************CHARACTER IMPORT EXPORT*************************//
    $('#character_import_button').on('click', function () {
        $('#character_import_file').trigger('click');
    });

    $('#character_import_file').on('change', async function (e) {
        $('#rm_info_avatar').html('');

        if (!(e.target instanceof HTMLInputElement)) {
            return;
        }

        if (!e.target.files.length) {
            return;
        }

        const avatarFileNames = [];
        for (const file of e.target.files) {
            const avatarFileName = await importCharacter(file);
            if (avatarFileName !== undefined) {
                avatarFileNames.push(avatarFileName);
            }
        }

        if (avatarFileNames.length > 0) {
            await importCharactersTags(avatarFileNames);
            selectImportedChar(avatarFileNames[avatarFileNames.length - 1]);
        }

        // Clear the file input value to allow re-uploading the same file
        e.target.value = '';
    });

    $('#export_button').on('click', function () {
        isExportPopupOpen = !isExportPopupOpen;
        $('#export_format_popup').toggle(isExportPopupOpen);
        exportPopper.update();
    });

    $('#submit_character_review_button').on('click', async function () {
        if (this_chid === undefined || !characters[this_chid]) {
            toastr.error(translate('Choose a saved character first.'), translate('Submission unavailable'));
            return;
        }

        if (!canSubmitCharacterForReview(this_chid)) {
            toastr.info(t`Only ${getCharacterOwnerLabel(this_chid)} and admins can submit this character.`, translate('Submission unavailable'));
            return;
        }

        if (canEditCharacterMetadata(this_chid)) {
            const saved = await createOrEditCharacter();
            if (!saved) {
                return;
            }
        }

        await submitSelectedCharacterForReview(characters[this_chid]);
    });

    $(document).on('click', '.export_format', async function () {
        const format = $(this).data('format');

        if (!format) {
            return;
        }

        $('#export_format_popup').hide();
        isExportPopupOpen = false;
        exportPopper.update();

        // Save before exporting
        await createOrEditCharacter();
        const body = { format, avatar_url: characters[this_chid].avatar };

        const response = await fetch('/api/characters/export', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(body),
        });

        if (response.ok) {
            const filename = characters[this_chid].avatar.replace('.png', `.${format}`);
            const blob = await response.blob();
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.setAttribute('download', filename);
            document.body.appendChild(a);
            a.click();
            URL.revokeObjectURL(a.href);
            document.body.removeChild(a);
        }
    });
    //**************************CHAT IMPORT EXPORT*************************//
    $('#chat_import_button').on('click', function () {
        if (manageChatsMode === 'deleted') {
            return;
        }

        $('#chat_import_file').trigger('click');
    });

    $('#chat_import_file').on('change', async function (e) {
        const targetElement = e.target;
        const formElement = document.getElementById('form_import_chat');
        if (!(targetElement instanceof HTMLInputElement) || !(formElement instanceof HTMLFormElement)) {
            return;
        }

        if (manageChatsMode === 'deleted') {
            targetElement.value = '';
            return;
        }

        const ownerContext = manageChatsOwnerContext ?? getCurrentManageChatsOwner();
        const ownerDetails = getManageChatsOwnerDetails(ownerContext);
        if (!ownerDetails.ownerContext) {
            targetElement.value = '';
            return;
        }

        const importedFileNames = [];

        for (const file of targetElement.files) {
            const ext = file.name.match(/\.(\w+)$/);
            const format = ext?.[1]?.toLowerCase();

            if (!['json', 'jsonl', 'sqlite'].includes(format)) {
                toastr.warning(t`Only JSON, JSONL, and SQLite files are supported for chat imports.`);
                continue;
            }

            if (ownerDetails.isGroup && format === 'json') {
                toastr.warning(t`Only SillyTavern's own format is supported for group chat imports. Sorry!`);
                continue;
            }

            const formData = new FormData(formElement);
            formData.set('file_type', format);
            formData.set('avatar', file);
            formData.set('user_name', name1);
            formData.set('avatar_url', ownerDetails.avatarUrl || '');
            formData.set('character_name', ownerDetails.characterName || '');

            const result = ownerDetails.isGroup
                ? await importGroupChat(formData, { refresh: false, groupId: ownerDetails.groupId })
                : await importCharacterChat(formData, { refresh: false });
            importedFileNames.push(...result);
        }

        if (importedFileNames.length > 0) {
            toastr.success(t`Successfully imported ${importedFileNames.length} chat(s).`);
        }

        await displayPastChats(importedFileNames, ownerDetails.ownerContext);

        targetElement.value = '';
    });

    $('#rm_button_group_chats').on('click', function () {
        selected_button = 'group_chats';
        select_group_chats();
    });

    $('#rm_button_back_from_group').on('click', function () {
        selected_button = 'characters';
        select_rm_characters();
    });

    $('#dupe_button').on('click', async function () {
        await duplicateCharacter();
    });

    $(document).on('click', '.mes_stop', function () {
        stopGeneration('USER_STOP');
    });

    $(document).on('click', '#form_sheld .stscript_continue', function () {
        pauseScriptExecution();
    });

    $(document).on('click', '#form_sheld .stscript_pause', function () {
        pauseScriptExecution();
    });

    $(document).on('click', '#form_sheld .stscript_stop', function () {
        stopScriptExecution();
    });

    $(document).on('click', '.drawer-opener', doDrawerOpenClick);

    $('.drawer-toggle').on('click', doNavbarIconClick);

    $('html').on('touchstart mousedown', async function (e) {
        const clickTarget = $(e.target);

        if (isExportPopupOpen
            && clickTarget.closest('#export_button').length == 0
            && clickTarget.closest('#export_format_popup').length == 0) {
            $('#export_format_popup').hide();
            isExportPopupOpen = false;
            exportPopper.update();
        }

        const forbiddenTargets = [
            '#character_cross',
            '#avatar-and-name-block',
            '#shadow_popup',
            '.popup',
            '#world_popup',
            '.ui-widget',
            '.text_pole',
            '#toast-container',
            '.select2-results',
        ];

        for (const id of forbiddenTargets) {
            if (clickTarget.closest(id).length > 0) {
                return;
            }
        }

        // This autocloses open drawers that are not pinned if a click happens inside the app which does not target them.
        const targetParentHasOpenDrawer = clickTarget.parents('.openDrawer').length;
        if (!clickTarget.hasClass('drawer-icon') && !clickTarget.hasClass('openDrawer')) {
            const $openDrawers = $('.openDrawer').not('.pinnedOpen');
            if ($openDrawers.length && targetParentHasOpenDrawer === 0) {
                // Toggle icon and drawer classes
                $('.openIcon').not('.drawerPinnedOpen').toggleClass('closedIcon openIcon');
                $openDrawers.toggleClass('closedDrawer openDrawer');
            }
        }
    });

    $(document).on('click', '.inline-drawer-toggle', async function (e) {
        if ($(e.target).hasClass('text_pole')) {
            return;
        }
        const drawer = $(this).closest('.inline-drawer');
        const icon = drawer.find('>.inline-drawer-header .inline-drawer-icon');
        const drawerContent = drawer.find('>.inline-drawer-content');
        icon.toggleClass('down up');
        icon.toggleClass('fa-circle-chevron-down fa-circle-chevron-up');
        drawer.trigger('inline-drawer-toggle');
        drawerContent.stop().slideToggle({
            complete: () => {
                $(this).css('height', '');
            },
        });

        // Set the height of "autoSetHeight" textareas within the inline-drawer to their scroll height
        if (!CSS.supports('field-sizing', 'content')) {
            const textareas = drawerContent.find('textarea.autoSetHeight');
            for (const textarea of textareas) {
                await resetScrollHeight($(textarea));
            }
        }
    });

    $(document).on('click', '.inline-drawer-maximize', function () {
        const icon = $(this).find('.inline-drawer-icon, .floating_panel_maximize');
        icon.toggleClass('fa-window-maximize fa-window-restore');
        const drawerContent = $(this).closest('.drawer-content');
        drawerContent.toggleClass('maximized');
        const drawerId = drawerContent.attr('id');
        resetMovableStyles(drawerId);
    });

    $(document).on('click', '.mes .avatar', function () {
        const messageElement = $(this).closest('.mes');
        const thumbURL = $(this).children('img').attr('src');
        const charsPath = '/characters/';
        const targetAvatarImg = thumbURL.substring(thumbURL.lastIndexOf('=') + 1);
        const charname = targetAvatarImg.replace('.png', '');
        const isValidCharacter = characters.some(x => x.avatar === decodeURIComponent(targetAvatarImg));

        // Remove existing zoomed avatars for characters that are not the clicked character when moving UI is not enabled
        if (!power_user.movingUI) {
            $('.zoomed_avatar').each(function () {
                const currentForChar = $(this).attr('forChar');
                if (currentForChar !== charname && typeof currentForChar !== 'undefined') {
                    console.debug(`Removing zoomed avatar for character: ${currentForChar}`);
                    $(this).remove();
                }
            });
        }

        const avatarSrc = (isDataURL(thumbURL) || /^\/?img\/(?:.+)/.test(thumbURL)) ? thumbURL : charsPath + targetAvatarImg;
        if ($(`.zoomed_avatar[forChar="${charname}"]`).length) {
            console.debug('removing container as it already existed');
            $(`.zoomed_avatar[forChar="${charname}"]`).fadeOut(animation_duration, () => {
                $(`.zoomed_avatar[forChar="${charname}"]`).remove();
            });
        } else {
            console.debug('making new container from template');
            const template = $('#zoomed_avatar_template').html();
            const newElement = $(template);
            newElement.attr('forChar', charname);
            newElement.attr('id', `zoomFor_${charname}`);
            newElement.addClass('draggable');
            newElement.find('.drag-grabber').attr('id', `zoomFor_${charname}header`);

            $('body').append(newElement);
            newElement.fadeIn(animation_duration);
            const zoomedAvatarImgElement = $(`.zoomed_avatar[forChar="${charname}"] img`);
            if (messageElement.attr('is_user') == 'true' || (messageElement.attr('is_system') == 'true' && !isValidCharacter)) {
                //handle user and system avatars
                const isValidPersona = decodeURIComponent(targetAvatarImg) in power_user.personas;
                if (isValidPersona) {
                    const personaSrc = getUserAvatar(targetAvatarImg);
                    zoomedAvatarImgElement.attr('src', personaSrc);
                    zoomedAvatarImgElement.attr('data-izoomify-url', personaSrc);
                } else {
                    zoomedAvatarImgElement.attr('src', thumbURL);
                    zoomedAvatarImgElement.attr('data-izoomify-url', thumbURL);
                }
            } else if (messageElement.attr('is_user') == 'false') { //handle char avatars
                zoomedAvatarImgElement.attr('src', avatarSrc);
                zoomedAvatarImgElement.attr('data-izoomify-url', avatarSrc);
            }
            loadMovingUIState();
            $(`.zoomed_avatar[forChar="${charname}"]`).css('display', 'flex');
            dragElement(newElement);

            if (power_user.zoomed_avatar_magnification) {
                $('.zoomed_avatar_container').izoomify();
            }

            $('.zoomed_avatar, .zoomed_avatar .dragClose').on('click touchend', (e) => {
                if (e.target.closest('.dragClose')) {
                    $(`.zoomed_avatar[forChar="${charname}"]`).fadeOut(animation_duration, () => {
                        $(`.zoomed_avatar[forChar="${charname}"]`).remove();
                    });
                }
            });

            zoomedAvatarImgElement.on('dragstart', (e) => {
                console.log('saw drag on avatar!');
                e.preventDefault();
                return false;
            });
        }
    });

    document.addEventListener('click', function (e) {
        if (!(e.target instanceof HTMLElement)) return;
        if (e.target.matches('#OpenAllWIEntries')) {
            document.querySelectorAll('#world_popup_entries_list .inline-drawer').forEach((/** @type {HTMLElement} */ drawer) => {
                delay(0).then(() => toggleDrawer(drawer, true));
            });
        } else if (e.target.matches('#CloseAllWIEntries')) {
            document.querySelectorAll('#world_popup_entries_list .inline-drawer').forEach((/** @type {HTMLElement} */ drawer) => {
                toggleDrawer(drawer, false);
            });
        }
    });

    $(document).on('click', '.open_alternate_greetings', openAlternateGreetings);
    /* $('#set_character_world').on('click', openCharacterWorldPopup); */

    $(document).on('focus', 'input.auto-select, textarea.auto-select', function () {
        if (!power_user.enable_auto_select_input) return;
        const control = $(this)[0];
        if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
            control.select();
            console.debug('Auto-selecting content of input control', control);
        }
    });

    $(document).on('keydown', function (e) {
        if (e.key === 'Escape' && !e.originalEvent.isComposing) {
            const isEditVisible = $('#curEditTextarea').is(':visible') || $('.reasoning_edit_textarea').length > 0;
            if (isEditVisible && power_user.auto_save_msg_edits === false) {
                closeMessageEditor('all');
                $('#send_textarea').trigger('focus');
                return;
            }
            if (isEditVisible && power_user.auto_save_msg_edits === true) {
                chatElement.find('.edit_textarea').closest('.mes').find('.mes_edit_done').trigger('click');
                closeMessageEditor('reasoning');
                $('#send_textarea').trigger('focus');
                return;
            }
            if (this_edit_mes_id === undefined && $('#mes_stop').is(':visible')) {
                $('#mes_stop').trigger('click');
                if (chat.length && Array.isArray(chat[chat.length - 1].swipes) && chat[chat.length - 1].swipe_id == chat[chat.length - 1].swipes.length) {
                    $('.last_mes .swipe_left').trigger('click');
                }
            }
        }
    });

    $('#char-management-dropdown').on('change', async (e) => {
        const targetElement = /** @type {HTMLSelectElement} */ (e.target);
        const target = $(targetElement.selectedOptions).attr('id');
        switch (target) {
            case 'set_character_world':
                await openCharacterWorldPopup();
                break;
            case 'set_chat_character_settings':
                await setCharacterSettingsOverrides();
                break;
            case 'character_promote_shared':
                await promoteSelectedCharacterToShared();
                break;
            case 'character_manage_owners':
                await manageSelectedSharedCharacterOwners();
                break;
            case 'character_checkout_toggle':
                await toggleSelectedSharedCharacterCheckout();
                break;
            case 'renameCharButton':
                await renameCharacter();
                break;
            case 'import_character_info':
                await importEmbeddedWorldInfo();
                markCharacterEditorDirty();
                break;
            case 'character_source': {
                const source = getCharacterSource(this_chid);
                if (source && isValidUrl(source)) {
                    const url = new URL(source);
                    const confirm = await Popup.show.confirm(t`Open Source`, `<span>${t`Do you want to open the link to ${url.hostname} in a new tab?`}</span><var>${url}</var>`);
                    if (confirm) {
                        window.open(source, '_blank');
                    }
                } else {
                    toastr.info(translate('This character doesn\'t seem to have a source.'));
                }
            } break;
            case 'replace_update': {
                let onlineUrl = getCharacterSource(this_chid);

                const POPUP_RESULT_URL = POPUP_RESULT.CUSTOM1, POPUP_RESULT_FILE = POPUP_RESULT.CUSTOM2;
                const result = await Popup.show.confirm(t`Replace Character`,
                    `<p>${t`Choose a new character card to replace this character with.`}</p>` +
                    `<p>${t`You can also replace this character with the one from the online source.`}${onlineUrl ? `<br /><span data-i18n="This character was downloaded from:">This character was downloaded from:</span> <var>${onlineUrl}</var>` : ''}</p>` +
                    `<p>${t`All chats, assets and group memberships will be preserved, but local changes to the character data will be lost.`}<br />${t`Proceed?`}</p>`,
                    {
                        okButton: false,
                        customButtons: [{
                            text: t`Replace with URL`,
                            result: POPUP_RESULT_URL,
                            classes: ['popup-button-ok'],
                        }, {
                            text: t`Replace with File`,
                            result: POPUP_RESULT_FILE,
                            classes: ['popup-button-ok'],
                        }],
                        defaultResult: onlineUrl ? POPUP_RESULT_URL : POPUP_RESULT_FILE,
                    });

                // Remember the chat currently selected, so we can reload it after the replacement
                const currentChatFile = characters[this_chid]['chat'];
                async function postReplace() {
                    await openCharacterChat(currentChatFile);
                }

                switch (result) {
                    case POPUP_RESULT_FILE: {
                        async function uploadReplacementCard(e) {
                            const file = e.target.files[0];
                            if (!file) {
                                return;
                            }

                            try {
                                const data = new Map();
                                data.set(file, characters[this_chid].avatar);
                                await processDroppedFiles([file], data);
                                await postReplace();
                            } catch {
                                toastr.error(translate('Failed to replace the character card.'), translate('Something went wrong'));
                            }
                        }
                        $('#character_replace_file').off('change').on('change', uploadReplacementCard).trigger('click');
                        break;
                    }
                    case POPUP_RESULT_URL: {
                        const inputUrl = await Popup.show.input(t`Replace Character from URL`,
                            `<p>${t`Enter the URL of the character card to replace this character with.`}</p>` +
                            (onlineUrl ? `<p>${t`This character was downloaded from: <var>${onlineUrl}</var>`}</p>` : ''),
                            onlineUrl);
                        if (!inputUrl) {
                            break;
                        }
                        onlineUrl = inputUrl;
                        await importFromExternalUrl(onlineUrl, { preserveFileName: characters[this_chid].avatar });
                        await postReplace();
                        break;
                    }
                }
            } break;
            case 'import_tags': {
                await importTags(characters[this_chid], { importSetting: tag_import_setting.ASK });
            } break;
            /*case 'delete_button':
                popup_type = "del_ch";
                callPopup(`
                        <h3 data-i18n="Delete the character?">Delete the character?</h3>
                        <b>THIS IS PERMANENT!<br><br>
                        THIS WILL ALSO DELETE ALL<br>
                        OF THE CHARACTER'S CHAT FILES.<br><br></b>`
                );
                break;*/
            default:
                await eventSource.emit(event_types.CHARACTER_MANAGEMENT_DROPDOWN, target);
        }
        $('#char-management-dropdown').prop('selectedIndex', 0);
    });

    $(window).on('beforeunload', () => {
        cancelTtsPlay();
    });


    var isManualInput = false;
    var valueBeforeManualInput;

    $(document).on('input', '.range-block-counter input, .neo-range-input', function () {
        valueBeforeManualInput = $(this).val();
        console.log(valueBeforeManualInput);
    });

    $(document).on('change', '.range-block-counter input, .neo-range-input', function (e) {
        if (!(e.target instanceof HTMLElement)) {
            return;
        }
        e.target.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    });

    $(document).on('keydown', '.range-block-counter input, .neo-range-input', function (e) {
        const masterSelector = '#' + $(this).data('for');
        const masterElement = $(masterSelector);
        if (e.key === 'Enter') {
            let manualInput = Number($(this).val());
            if (isManualInput) {
                //disallow manual inputs outside acceptable range
                if (manualInput >= Number($(this).attr('min')) && manualInput <= Number($(this).attr('max'))) {
                    //if value is ok, assign to slider and update handle text and position
                    //newSlider.val(manualInput)
                    //handleSlideEvent.call(newSlider, null, { value: parseFloat(manualInput) }, 'manual');
                    valueBeforeManualInput = manualInput;
                    $(masterElement).val($(this).val()).trigger('input', { forced: true });
                } else {
                    //if value not ok, warn and reset to last known valid value
                    toastr.warning(t`Invalid value. Must be between ${$(this).attr('min')} and ${$(this).attr('max')}`);
                    //newSlider.val(valueBeforeManualInput)
                    $(this).val(valueBeforeManualInput);
                }
            }
        }
    });

    $(document).on('keyup', '.range-block-counter input, .neo-range-input', function () {
        valueBeforeManualInput = $(this).val();
        isManualInput = true;
    });

    //trigger slider changes when user clicks away
    $(document).on('mouseup blur', '.range-block-counter input, .neo-range-input', function () {
        const masterSelector = '#' + $(this).data('for');
        const masterElement = $(masterSelector);
        let manualInput = Number($(this).val());
        if (isManualInput) {
            //if value is between correct range for the slider
            if (manualInput >= Number($(this).attr('min')) && manualInput <= Number($(this).attr('max'))) {
                valueBeforeManualInput = manualInput;
                //set the slider value to input value
                $(masterElement).val($(this).val()).trigger('input', { forced: true });
            } else {
                //if value not ok, warn and reset to last known valid value
                toastr.warning(t`Invalid value. Must be between ${$(this).attr('min')} and ${$(this).attr('max')}`);
                $(this).val(valueBeforeManualInput);
            }
        }
        isManualInput = false;
    });

    $('.user_stats_button').on('click', function () {
        userStatsHandler();
    });

    $(document).on('click', '.external_import_button, #external_import_button', async () => {
        const html = await renderTemplateAsync('importCharacters');
        const input = await callGenericPopup(html, POPUP_TYPE.INPUT, '', { allowVerticalScrolling: true, wider: true, okButton: $('#popup_template').attr('popup-button-import'), rows: 4 });

        if (!input) {
            console.debug('Custom content import cancelled');
            return;
        }

        // break input into one input per line
        const inputs = String(input).split('\n').map(x => x.trim()).filter(x => x.length > 0);

        for (const url of inputs) {
            await importFromExternalUrl(url);
        }
    });

    charDragDropHandler = new DragAndDropHandler('body', async (files, event) => {
        if (!files.length) {
            await importFromURL(event.originalEvent.dataTransfer.items, files);
        }
        await processDroppedFiles(files);
    }, { noAnimation: true });

    chatDragDropHandler = new DragAndDropHandler('#select_chat_popup', async (_, event) => {
        const importFile = document.getElementById('chat_import_file');
        if (importFile instanceof HTMLInputElement) {
            importFile.files = event.originalEvent.dataTransfer.files;
            $(importFile).trigger('change');
        }
    });

    $('#charListGridToggle').on('click', async () => {
        doCharListDisplaySwitch();
    });

    $(document).on('click', '#character_catalog_button, .character_catalog_button', async () => {
        await showCharacterCatalog();
    });

    $('#hideCharPanelAvatarButton').on('click', () => {
        $('#avatar-and-name-block').slideToggle();
    });

    $(document).on('click', '#show_more_messages', async function () {
        await showMoreMessages();
    });
    $(document).on('click', '#show_newer_messages', async function () {
        await showNewerMessages();
    });
    $(document).on('click', `#${RETURN_TO_TAIL_CONTROL_ID}`, async function () {
        await returnToLiveTailView();
    });
    $(document).on('click', `#${HYDRATE_CHAT_CONTROL_ID}`, async function () {
        await hydrateCurrentChatForEditing();
    });

    $(document).on('click', '.open_characters_library', async function () {
        await getCharacters();
        await eventSource.emit(event_types.OPEN_CHARACTER_LIBRARY);
    });

    // Added here to prevent execution before script.js is loaded and get rid of quirky timeouts
    await firstLoadInit();

    window.addEventListener('beforeunload', (e) => {
        if (!isChatSynchronized() || isChatSaving || hasPendingDebouncedChatSave() || this_edit_mes_id >= 0
            || hasUnsavedCharacterEdits()) {
            e.preventDefault();
            e.returnValue = true;
        }
    });
});
