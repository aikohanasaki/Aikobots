import { Fuse } from '../lib.js';

import {
    shuffle,
    onlyUnique,
    debounce,
    delay,
    isDataURL,
    createThumbnail,
    extractAllWords,
    saveBase64AsFile,
    PAGINATION_TEMPLATE,
    getBase64Async,
    resetScrollHeight,
    initScrollHeight,
    localizePagination,
    renderPaginationDropdown,
    paginationDropdownChangeHandler,
    waitUntilCondition,
    uuidv4,
} from './utils.js';
import { AIKOBOTS_MESSAGE_UUID_KEY, AIKOBOTS_SWIPE_UUID_KEY, ensureMessageIdentity, ensureSwipeIdentities, normalizeChatIdentities } from './chat-identities.js';
import { RA_CountCharTokens, humanizedDateTime, dragElement, favsToHotswap, getMessageTimeStamp } from './RossAscends-mods.js';
import { LONG_CHAT_DISPLAY_MIN, power_user, loadMovingUIState, sortEntitiesList } from './power-user.js';
import { debounce_timeout } from './constants.js';
import { deferLoader, ensureDeferredLoaderShown, waitForLoaderPaint } from './loader.js';
import { fetchChatSearchResults } from './chat-search.js';
import { removeChatWorkspaceTabByIdentity } from './chat-workspace-tabs.js';

import {
    chat,
    sendSystemMessage,
    printCharacters,
    printMessages,
    substituteParams,
    characters,
    default_avatar,
    addOneMessage,
    checkChatMigrationResponse,
    discardTemporaryCharacterChat,
    Generate,
    select_rm_info,
    setCharacterId,
    setCharacterName,
    setEditedMessageId,
    this_chid,
    is_send_press,
    name1,
    name2,
    setSendButtonState,
    getCharacters,
    system_message_types,
    online_status,
    talkativeness_default,
    selectRightMenuWithAnimation,
    deleteLastMessage,
    hideSwipeButtons,
    chat_metadata,
    updateChatMetadata,
    getThumbnailUrl,
    getRequestHeaders,
    setMenuType,
    menu_type,
    select_selected_character,
    cancelTtsPlay,
    displayPastChats,
    sendMessageAsUser,
    commitComposerSendAttempt,
    getBiasStrings,
    saveChatConditional,
    deactivateSendButtons,
    activateSendButtons,
    eventSource,
    event_types,
    getCurrentChatId,
    CHAT_SAVE_RESULT,
    getChatSaveRevision,
    setChatSaveRevision,
    getChatSaveSessionId,
    isChatSynchronized,
    getActiveChatRevisionKey,
    warnStaleChatSave,
    queueAcknowledgedChatRevisionRequest,
    setCharacterSettingsOverrides,
    system_avatar,
    isChatSaving,
    closeCurrentChat,
    setExternalAbortController,
    baseChatReplace,
    depth_prompt_depth_default,
    loadItemizedPrompts,
    animation_duration,
    depth_prompt_role_default,
    shouldAutoContinue,
    unshallowCharacter,
    chatElement,
    ensureMessageMediaIsArray,
    hasActiveMessageEditSession,
    blockMessageEditNavigation,
    clearChatForNavigation,
    stageRecoveryChatDestination,
    flushDebouncedChatSave,
    applyChunkedChatPayload,
    chunkedPayloadIncludesLatestTail,
    fetchLatestTailForPayload,
    getConfiguredLongChatDisplayCount,
    getInitialChatDisplayCount,
    prefetchCurrentChatTailBuffer,
    prepareCurrentChatSavePayload,
    setTemporaryGroupChat,
    setCurrentChatStorageMode,
} from '../script.js';
import { printTagList, createTagMapFromList, applyTagsOnCharacterSelect, tag_map, applyTagsOnGroupSelect } from './tags.js';
import { FILTER_TYPES, FilterHelper } from './filters.js';
import { isExternalMediaAllowed } from './chats.js';
import { POPUP_TYPE, Popup, callGenericPopup } from './popup.js';
import { t, translate } from './i18n.js';
import { accountStorage } from './util/AccountStorage.js';

export {
    selected_group,
    openGroupId,
    is_group_automode_enabled,
    hideMutedSprites,
    is_group_generating,
    group_generation_id,
    groups,
    saveGroupChat,
    generateGroupWrapper,
    deleteGroup,
    getGroupAvatar,
    getGroups,
    regenerateGroup,
    resetSelectedGroup,
    select_group_chats,
    getGroupChatNames,
};

let is_group_generating = false; // Group generation flag
let is_group_automode_enabled = false;
let hideMutedSprites = false;
let groups = [];
let selected_group = null;
let group_generation_id = null;
let fav_grp_checked = false;
let openGroupId = null;
let newGroupMembers = [];

export const group_activation_strategy = {
    NATURAL: 0,
    LIST: 1,
    MANUAL: 2,
    POOLED: 3,
};

export const group_generation_mode = {
    SWAP: 0,
    APPEND: 1,
    APPEND_DISABLED: 2,
};

export const DEFAULT_AUTO_MODE_DELAY = 5;
const DEFAULT_GROUP_CHAT_MAX_TURNS = 0;

export const groupCandidatesFilter = new FilterHelper(debounce(printGroupCandidates, debounce_timeout.quick));
let autoModeWorker = null;
const saveGroupDebounced = debounce(async (group, reload) => await _save(group, reload), debounce_timeout.relaxed);
/** @type {Map<string, number>} */
let groupChatQueueOrder = new Map();
/** @type {string[]} */
let manualSpeakerQueue = [];
let manualSpeakerQueueGroupId = null;
let manualSpeakerQueueDraining = false;
let manualSpeakerCurrentAvatar = null;

/** Normalizes the per-group speaker cap. 0 means unlimited. */
function normalizeGroupChatMaxTurns(value) {
    const maxTurns = Number(value);

    if (!Number.isFinite(maxTurns) || !Number.isInteger(maxTurns) || maxTurns < 0) {
        return DEFAULT_GROUP_CHAT_MAX_TURNS;
    }

    return maxTurns;
}

/** Applies the per-group speaker cap to strategy-selected member ids. */
function applyGroupChatMaxTurns(memberIds, group) {
    const maxTurns = normalizeGroupChatMaxTurns(group?.group_chat_max_turns);

    if (maxTurns === 0) {
        return memberIds;
    }

    return memberIds.slice(0, maxTurns);
}

function getGroupChatMaxTurnsControlValue() {
    if (!$('#rm_group_chat_max_turns_enabled').prop('checked')) {
        return DEFAULT_GROUP_CHAT_MAX_TURNS;
    }

    return normalizeGroupChatMaxTurns($('#rm_group_chat_max_turns').val()) || 1;
}

function setGroupChatMaxTurnsControls(value) {
    const maxTurns = normalizeGroupChatMaxTurns(value);
    const isEnabled = maxTurns > 0;
    const currentInputValue = normalizeGroupChatMaxTurns($('#rm_group_chat_max_turns').val()) || 1;

    $('#rm_group_chat_max_turns_enabled').prop('checked', isEnabled);
    $('#rm_group_chat_max_turns')
        .val(isEnabled ? maxTurns : currentInputValue)
        .prop('disabled', !isEnabled);
}

function hasManualSpeakerQueueState() {
    return Boolean(manualSpeakerCurrentAvatar || manualSpeakerQueue.length || manualSpeakerQueueGroupId !== null);
}

/** Clears pending explicit speaker clicks and optionally refreshes the queue display. */
function clearManualSpeakerQueue({ resetDisplay = true, forceDisplayReset = false } = {}) {
    const hadQueueState = hasManualSpeakerQueueState();

    manualSpeakerQueue = [];
    manualSpeakerQueueGroupId = null;
    manualSpeakerCurrentAvatar = null;

    if (resetDisplay && (hadQueueState || forceDisplayReset)) {
        groupChatQueueOrder = new Map();
        printGroupMembers();
    }
}

function getCurrentDraftSpeakerAvatar() {
    if (!is_group_generating || this_chid === undefined) {
        return null;
    }

    return characters[Number(this_chid)]?.avatar ?? null;
}

function updateManualSpeakerQueueOrder() {
    groupChatQueueOrder = new Map();

    if (power_user.show_group_chat_queue) {
        const orderedSpeakers = [
            manualSpeakerCurrentAvatar,
            ...manualSpeakerQueue,
        ].filter(Boolean);

        orderedSpeakers.forEach((avatar, index) => groupChatQueueOrder.set(avatar, index + 1));
    }

    printGroupMembers();
}

/** Drains explicit speaker clicks through the existing forced-speaker generation path. */
async function drainManualSpeakerQueue() {
    if (manualSpeakerQueueDraining || is_group_generating || !manualSpeakerQueue.length) {
        return;
    }

    manualSpeakerQueueDraining = true;

    try {
        while (manualSpeakerQueue.length) {
            if (!selected_group || String(selected_group) !== String(manualSpeakerQueueGroupId)) {
                clearManualSpeakerQueue();
                return;
            }

            const avatar = manualSpeakerQueue.shift();
            const group = groups.find(x => x.id === selected_group);

            if (!group?.members?.includes(avatar)) {
                toastr.warning(t`Deleted group member swiped. To get a reply, add them back to the group.`);
                continue;
            }

            const chid = characters.findIndex(character => character.avatar === avatar);

            if (chid === -1) {
                toastr.warning(t`Deleted group member swiped. To get a reply, add them back to the group.`);
                continue;
            }

            manualSpeakerCurrentAvatar = avatar;
            updateManualSpeakerQueueOrder();
            await Generate('normal', { force_chid: chid });
            manualSpeakerCurrentAvatar = null;
            updateManualSpeakerQueueOrder();
        }
    } catch (error) {
        console.error('Manual group speaker queue stopped', error);
        clearManualSpeakerQueue();
        return;
    } finally {
        manualSpeakerQueueDraining = false;

        if (!manualSpeakerQueue.length) {
            clearManualSpeakerQueue();
        }
    }
}

/** Queues a clicked group member to speak without changing normal activation strategies. */
function queueManualSpeaker(member) {
    const avatar = member.data('id');
    const group = groups.find(x => x.id === selected_group);

    if (!group || !Array.isArray(group.members) || !group.members.includes(avatar)) {
        toastr.warning(t`Deleted group member swiped. To get a reply, add them back to the group.`);
        return;
    }

    if (!characters.some(character => character.avatar === avatar)) {
        toastr.warning(t`Deleted group member swiped. To get a reply, add them back to the group.`);
        return;
    }

    if (manualSpeakerQueueGroupId !== null && String(manualSpeakerQueueGroupId) !== String(selected_group)) {
        clearManualSpeakerQueue();
    }

    manualSpeakerQueueGroupId = selected_group;

    if (manualSpeakerCurrentAvatar === avatar || getCurrentDraftSpeakerAvatar() === avatar || manualSpeakerQueue.includes(avatar)) {
        return;
    }

    manualSpeakerQueue.push(avatar);
    updateManualSpeakerQueueOrder();

    if (!is_group_generating) {
        void drainManualSpeakerQueue();
    }
}

function cloneGroupChatMetadata(metadata = {}) {
    if (!metadata || typeof metadata !== 'object') {
        return {};
    }

    try {
        return JSON.parse(JSON.stringify(metadata));
    } catch {
        return {};
    }
}

function sanitizeGroupForPersistence(group) {
    if (!group || typeof group !== 'object') {
        return group;
    }

    const sanitizedGroup = JSON.parse(JSON.stringify(group));
    delete sanitizedGroup.chat_metadata;
    delete sanitizedGroup.past_metadata;
    return sanitizedGroup;
}

function setAutoModeWorker() {
    clearInterval(autoModeWorker);
    const autoModeDelay = groups.find(x => x.id === selected_group)?.auto_mode_delay ?? DEFAULT_AUTO_MODE_DELAY;
    autoModeWorker = setInterval(groupChatAutoModeWorker, autoModeDelay * 1000);
}

async function _save(group, reload = true) {
    const response = await fetch('/api/groups/edit', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(sanitizeGroupForPersistence(group)),
    });
    if (!response.ok) {
        throw new Error(`Failed to save group metadata. Status: ${response.status}`);
    }
    if (reload) {
        await getCharacters();
    }
}

// Group chats
async function regenerateGroup() {
    setSendButtonState(true);
    let generationStarted = false;
    try {
        const pendingSaveResult = await flushDebouncedChatSave();
        if (pendingSaveResult !== CHAT_SAVE_RESULT.SAVED) {
            toastr.error(
                t`Pending chat changes could not be saved. Generation was not started.`,
                t`Chat could not be saved`,
                { preventDuplicates: true },
            );
            return;
        }

        let generationId = getLastMessageGenerationId();

        while (chat.length > 0) {
            const lastMes = chat[chat.length - 1];
            const this_generationId = lastMes.extra?.gen_id;

            // for new generations after the update
            if ((generationId && this_generationId) && generationId !== this_generationId) {
                break;
            }
            // legacy for generations before the update
            else if (lastMes.is_user || lastMes.is_system) {
                break;
            }

            const deleteResult = await deleteLastMessage({ persist: true, regeneratePrepare: true });
            if (!isChatSynchronized() || deleteResult === CHAT_SAVE_RESULT.FAILED) {
                return;
            }
        }

        const abortController = new AbortController();
        setExternalAbortController(abortController);
        generationStarted = true;
        void Generate('normal', { signal: abortController.signal });
    } catch (error) {
        console.error('Group regeneration failed', error);
    } finally {
        if (!generationStarted) {
            activateSendButtons();
        }
    }
}

async function loadGroupChat(chatId, { withMetadata = false, chunked = false } = {}) {
    const response = await fetch('/api/chats/group/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            id: chatId,
            ...(withMetadata ? { with_metadata: true } : {}),
            ...(chunked ? { chunked: true, for_editing: true, count: getInitialChatDisplayCount(), display_count: getConfiguredLongChatDisplayCount() } : {}),
        }),
    });

    if (response.ok) {
        const data = await response.json();

        if (chunked) {
            return {
                ...data,
                messages: Array.isArray(data?.messages) ? data.messages : [],
                chat_metadata: cloneGroupChatMetadata(data?.chat_metadata),
                chat_revision: Number.isInteger(Number(data?.chat_revision)) ? Number(data.chat_revision) : 0,
            };
        }

        if (withMetadata) {
            return {
                messages: Array.isArray(data?.messages) ? data.messages : [],
                chat_metadata: cloneGroupChatMetadata(data?.chat_metadata),
                chat_revision: Number.isInteger(Number(data?.chat_revision)) ? Number(data.chat_revision) : 0,
            };
        }

        return Array.isArray(data)
            ? data
            : (Array.isArray(data?.messages) ? data.messages : []);
    }

    if (withMetadata) {
        await checkChatMigrationResponse(response);
        throw new Error(`Failed to load group chat "${chatId}". Status: ${response.status}`);
    }

    return [];
}

async function validateGroup(group) {
    if (!group) return;

    // Validate that all members exist as characters
    let dirty = false;
    group.members = group.members.filter(member => {
        const character = characters.find(x => x.avatar === member || x.name === member);
        if (!character) {
            const msg = t`Warning: Listed member ${member} does not exist as a character. It will be removed from the group.`;
            toastr.warning(msg, t`Group Validation`);
            console.warn(msg);
            dirty = true;
        }
        return character;
    });

    // Remove duplicate chat ids
    if (Array.isArray(group.chats)) {
        const lengthBefore = group.chats.length;
        group.chats = group.chats.filter(onlyUnique);
        const lengthAfter = group.chats.length;
        if (lengthBefore !== lengthAfter) {
            dirty = true;
        }
    }

    if (dirty) {
        await editGroup(group.id, true, false);
    }
}

export async function getGroupChat(groupId, reload = false, replacement, initializeFreshChat = !replacement) {
    const group = groups.find((x) => x.id === groupId);
    if (!group) {
        console.warn('Group not found', groupId);
        return;
    }

    // Run validation before any loading
    await validateGroup(group);
    await unshallowGroupMembers(groupId);

    const chat_id = group.chat_id;
    const revisionChatKey = getActiveChatRevisionKey();
    const initialCount = getInitialChatDisplayCount();
    let payload;
    try {
        payload = replacement ?? await loadGroupChat(chat_id, { withMetadata: true, chunked: true });
        if (!chunkedPayloadIncludesLatestTail(payload)) {
            console.warn('Initial group chat payload did not include the latest tail. Refetching latest tail before render.', {
                totalMessages: payload?.totalMessages,
                loadedRangeStart: payload?.loadedRangeStart,
                loadedRangeEnd: payload?.loadedRangeEnd,
            });
            payload = await fetchLatestTailForPayload(payload, { count: initialCount });
            if (!chunkedPayloadIncludesLatestTail(payload)) {
                throw new Error('Latest group chat tail could not be loaded');
            }
        }
    } catch (error) {
        toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Group chat could not be loaded`);
        console.error('Group chat could not be loaded', error);
        return;
    }

    if ((!replacement && !isChatSynchronized()) || revisionChatKey !== getActiveChatRevisionKey()) return false;
    payload.revisionChatKey = revisionChatKey;
    const data = payload.messages;
    const metadata = payload.chat_metadata;
    const totalMessages = Number.isInteger(Number(payload.totalMessages)) ? Number(payload.totalMessages) : (Array.isArray(data) ? data.length : 0);
    const freshChat = initializeFreshChat && !metadata.tainted && totalMessages === 0;

    updateChatMetadata(metadata, true);
    await ensureDeferredLoaderShown({ force: totalMessages >= LONG_CHAT_DISPLAY_MIN || freshChat });
    await waitForLoaderPaint();

    await loadItemizedPrompts(getCurrentChatId());

    if (group && Array.isArray(group.members) && freshChat) {
        setChatSaveRevision(payload.header?.chat_revision ?? payload.chat_revision);
        setCurrentChatStorageMode(payload.storageMode || payload.storage_mode);
        chat.splice(0, chat.length);
        chatElement.find('.mes').remove();
        for (let member of group.members) {
            const character = characters.find(x => x.avatar === member || x.name === member);
            if (!character) {
                continue;
            }

            const mes = await getFirstCharacterMessage(character);

            // No first message
            if (!(mes?.mes)) {
                continue;
            }

            chat.push(mes);
            ensureMessageIdentity(mes, { generateUuid: uuidv4 });
            ensureSwipeIdentities(mes, { generateUuid: uuidv4 });
            await eventSource.emit(event_types.MESSAGE_RECEIVED, (chat.length - 1), 'first_message', { pendingSave: true });
            addOneMessage(mes);
            await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, (chat.length - 1), 'first_message', { pendingSave: true });
        }
        if (chat.length && (await saveGroupChat(groupId, false) !== CHAT_SAVE_RESULT.SAVED || !isChatSynchronized())) return false;
    } else if (Array.isArray(data)) {
        if (applyChunkedChatPayload(payload, { replace: true, currentView: 'tail' }) === false) return false;
        const firstLoadedMessage = chat.find(message => message);
        if (firstLoadedMessage) {
            firstLoadedMessage.is_group = true;
        }
        chat.forEach(ensureMessageMediaIsArray);
        normalizeChatIdentities(chat, { generateUuid: uuidv4 });
        const rendered = await printMessages();
        if (rendered === false) {
            return false;
        }

        void prefetchCurrentChatTailBuffer(getCurrentChatId());
    }

    if (reload) {
        select_group_chats(groupId, true);
    }

    await eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId());
    if (freshChat) await eventSource.emit(event_types.GROUP_CHAT_CREATED);
    return true;
}

/**
 * Retrieves the members of a group
 *
 * @param {string} [groupId=selected_group] - The ID of the group to retrieve members from. Defaults to the currently selected group.
 * @returns {import('../script.js').Character[]} An array of character objects representing the members of the group. If the group is not found, an empty array is returned.
 */
export function getGroupMembers(groupId = selected_group) {
    const group = groups.find((x) => x.id === groupId);
    return group?.members.map(member => characters.find(x => x.avatar === member)) ?? [];
}

/**
 * Retrieves the member names of a group. If the group is not selected, an empty array is returned.
 * @returns {string[]} An array of character names representing the members of the group.
 */
export function getGroupNames() {
    if (!selected_group) {
        return [];
    }
    const groupMembers = groups.find(x => x.id == selected_group)?.members;
    return Array.isArray(groupMembers)
        ? groupMembers.map(x => characters.find(y => y.avatar === x)?.name).filter(x => x)
        : [];
}

export function getGroupMacroValues(currentSpeaker = name2) {
    const group = selected_group ? groups.find(x => x.id == selected_group) : null;
    if (!group || !Array.isArray(group.members)) {
        return {
            group: currentSpeaker || '',
            groupNotMuted: currentSpeaker || '',
            notChar: name1 || '',
        };
    }

    const disabledMembers = Array.isArray(group.disabled_members) ? group.disabled_members : [];
    const memberNames = group.members
        .map(member => characters.find(character => character.avatar === member)?.name)
        .filter(Boolean);
    const unmutedNames = group.members
        .filter(member => !disabledMembers.includes(member))
        .map(member => characters.find(character => character.avatar === member)?.name)
        .filter(Boolean);
    const notCharNames = [...memberNames.filter(name => name !== currentSpeaker), name1].filter(Boolean);

    return {
        group: memberNames.join(', '),
        groupNotMuted: unmutedNames.join(', '),
        notChar: notCharNames.join(', '),
    };
}

/**
 * Finds the character ID for a group member.
 * @param {number|string} arg 0-based member index or character name
 * @param {Boolean} full Whether to return a key-value object containing extra data
 * @returns {number|Object} 0-based character ID or key-value object if full is true
 */
export function findGroupMemberId(arg, full = false) {
    arg = arg?.toString()?.trim();

    if (!arg) {
        console.warn('WARN: No argument provided for findGroupMemberId');
        return;
    }

    const group = groups.find(x => x.id == selected_group);

    if (!group || !Array.isArray(group.members)) {
        console.warn('WARN: No group found for selected group ID');
        return;
    }

    const index = parseInt(arg);
    const searchByString = isNaN(index);

    if (searchByString) {
        const memberNames = group.members.map(x => ({
            avatar: x,
            name: characters.find(y => y.avatar === x)?.name,
            index: characters.findIndex(y => y.avatar === x),
        }));
        const fuse = new Fuse(memberNames, { keys: ['avatar', 'name'] });
        const result = fuse.search(arg);

        if (!result.length) {
            console.warn(`WARN: No group member found using string ${arg}`);
            return;
        }

        const chid = result[0].item.index;

        if (chid === -1) {
            console.warn(`WARN: No character found for group member ${arg}`);
            return;
        }

        console.log(`Targeting group member ${chid} (${arg}) from search result`, result[0]);

        return !full ? chid : { ...{ id: chid }, ...result[0].item };
    }
    else {
        const memberAvatar = group.members[index];

        if (memberAvatar === undefined) {
            console.warn(`WARN: No group member found at index ${index}`);
            return;
        }

        const chid = characters.findIndex(x => x.avatar === memberAvatar);

        if (chid === -1) {
            console.warn(`WARN: No character found for group member ${memberAvatar} at index ${index}`);
            return;
        }

        console.log(`Targeting group member ${memberAvatar} at index ${index}`);

        return !full ? chid : {
            id: chid,
            avatar: memberAvatar,
            name: characters.find(y => y.avatar === memberAvatar)?.name,
            index: index,
        };
    }
}

/**
 * Gets depth prompts for group members.
 * @param {string} groupId Group ID
 * @param {number} characterId Current Character ID
 * @returns {{depth: number, text: string, role: string}[]} Array of depth prompts
 */
export function getGroupDepthPrompts(groupId, characterId) {
    if (!groupId) {
        return [];
    }

    console.debug('getGroupDepthPrompts entered for group: ', groupId);
    const group = groups.find(x => x.id === groupId);

    if (!group || !Array.isArray(group.members) || !group.members.length) {
        return [];
    }

    if (group.generation_mode === group_generation_mode.SWAP) {
        return [];
    }

    const depthPrompts = [];

    for (const member of group.members) {
        const index = characters.findIndex(x => x.avatar === member);
        const character = characters[index];

        if (index === -1 || !character) {
            console.debug(`Skipping missing member: ${member}`);
            continue;
        }

        if (group.disabled_members.includes(member) && characterId !== index) {
            console.debug(`Skipping disabled group member: ${member}`);
            continue;
        }

        const depthPromptText = baseChatReplace(character.data?.extensions?.depth_prompt?.prompt?.trim(), name1, character.name) || '';
        const depthPromptDepth = character.data?.extensions?.depth_prompt?.depth ?? depth_prompt_depth_default;
        const depthPromptRole = character.data?.extensions?.depth_prompt?.role ?? depth_prompt_role_default;

        if (depthPromptText) {
            depthPrompts.push({ text: depthPromptText, depth: depthPromptDepth, role: depthPromptRole });
        }
    }

    return depthPrompts;
}

/**
 * Combines group members cards into a single string. Only for groups with generation mode set to APPEND or APPEND_DISABLED.
 * @param {string} groupId Group ID
 * @param {number} characterId Current Character ID
 * @returns {{description: string, personality: string, scenario: string, mesExamples: string}} Group character cards combined
 */
export function getGroupCharacterCards(groupId, characterId) {
    const group = groups.find(x => x.id === groupId);

    if (!group || !group?.generation_mode || !Array.isArray(group.members) || !group.members.length) {
        return null;
    }

    /**
     * Runs the macro engine on a text, with custom <FIELDNAME> replace
     * @param {string} value Value to replace
     * @param {string} fieldName Name of the field
     * @param {string} characterName Name of the character
     * @param {boolean} trim Whether to trim the value
     * @returns {string} Replaced text
     * */
    function customBaseChatReplace(value, fieldName, characterName, trim) {
        if (!value) {
            return '';
        }

        // We should do the custom field name replacement first, and then run it through the normal macro engine with provided names
        value = value.replace(/<FIELDNAME>/gi, fieldName);
        value = trim ? value.trim() : value;
        return baseChatReplace(value, name1, characterName);
    }

    /**
     * Prepares text with prefix/suffix for a character field
     * @param {string} value Value to replace
     * @param {string} characterName Name of the character
     * @param {string} fieldName Name of the field
     * @param {function(string): string} [preprocess] Preprocess function
     * @returns {string} Prepared text
     * */
    function replaceAndPrepareForJoin(value, characterName, fieldName, preprocess = null) {
        value = value.trim();
        if (!value) {
            return '';
        }

        // Run preprocess function
        if (typeof preprocess === 'function') {
            value = preprocess(value);
        }

        // Prepare and replace prefixes
        const prefix = customBaseChatReplace(group.generation_mode_join_prefix, fieldName, characterName, false);
        const suffix = customBaseChatReplace(group.generation_mode_join_suffix, fieldName, characterName, false);
        // Also run the macro replacement on the actual content
        value = customBaseChatReplace(value, fieldName, characterName, true);

        return `${prefix}${value}${suffix}`;
    }

    const hasScenarioOverride = Object.prototype.hasOwnProperty.call(chat_metadata, 'scenario');
    const hasMesExamplesOverride = Object.prototype.hasOwnProperty.call(chat_metadata, 'mes_example');
    const scenarioOverride = hasScenarioOverride ? String(chat_metadata['scenario'] ?? '') : '';
    const mesExamplesOverride = hasMesExamplesOverride ? String(chat_metadata['mes_example'] ?? '') : '';

    let descriptions = [];
    let personalities = [];
    let scenarios = [];
    let mesExamplesArray = [];

    for (const member of group.members) {
        const index = characters.findIndex(x => x.avatar === member);
        const character = characters[index];

        if (index === -1 || !character) {
            console.debug(`Skipping missing member: ${member}`);
            continue;
        }

        if (group.disabled_members.includes(member) && characterId !== index && group.generation_mode !== group_generation_mode.APPEND_DISABLED) {
            continue;
        }

        descriptions.push(replaceAndPrepareForJoin(character.description, character.name, 'Description'));
        personalities.push(replaceAndPrepareForJoin(character.personality, character.name, 'Personality'));
        scenarios.push(replaceAndPrepareForJoin(character.scenario, character.name, 'Scenario'));
        mesExamplesArray.push(replaceAndPrepareForJoin(character.mes_example, character.name, 'Example Messages', (x) => !x.startsWith('<START>') ? `<START>\n${x}` : x));
    }

    const description = descriptions.filter(x => x.length).join('\n');
    const personality = personalities.filter(x => x.length).join('\n');
    const scenario = hasScenarioOverride
        ? baseChatReplace(scenarioOverride.trim(), name1, name2)
        : scenarios.filter(x => x.length).join('\n');
    const mesExamples = hasMesExamplesOverride
        ? baseChatReplace(mesExamplesOverride.trim(), name1, name2)
        : mesExamplesArray.filter(x => x.length).join('\n');

    return { description, personality, scenario, mesExamples };
}

async function getFirstCharacterMessage(character) {
    const alternateGreetings = Array.isArray(character.data?.alternate_greetings) ? character.data.alternate_greetings : [];
    const hasAlternateGreetings = alternateGreetings.length > 0;
    const messageTexts = [character.first_mes, ...alternateGreetings].filter(x => x);
    let selectedGreetingIndex = hasAlternateGreetings && messageTexts.length ? Math.floor(Math.random() * messageTexts.length) : 0;
    let messageText = hasAlternateGreetings ? (messageTexts[selectedGreetingIndex] ?? character.first_mes) : character.first_mes;

    // Allow extensions to change the first message
    const eventArgs = { input: messageText, output: '', character: character };
    await eventSource.emit(event_types.CHARACTER_FIRST_MESSAGE_SELECTED, eventArgs);
    if (eventArgs.output) {
        messageText = eventArgs.output;
    }

    const mes = {};
    mes['is_user'] = false;
    mes['is_system'] = false;
    mes['name'] = character.name;
    mes['send_date'] = getMessageTimeStamp();
    mes['original_avatar'] = character.avatar;
    mes['extra'] = { 'gen_id': Date.now() * Math.random() * 1000000 };
    mes['mes'] = messageText
        ? substituteParams(messageText.trim(), name1, character.name)
        : '';

    if (hasAlternateGreetings && messageTexts.length > 0) {
        const swipes = messageTexts.map(greeting => substituteParams(greeting.trim(), name1, character.name));

        if (eventArgs.output) {
            swipes[selectedGreetingIndex] = mes['mes'];
        }

        mes['swipe_id'] = selectedGreetingIndex;
        mes['swipes'] = swipes;
        mes['swipe_info'] = swipes.map(_ => ({
            send_date: mes['send_date'],
            gen_started: void 0,
            gen_finished: void 0,
            extra: {},
        }));
    }

    mes['force_avatar'] =
        character.avatar != 'none'
            ? getThumbnailUrl('avatar', character.avatar)
            : default_avatar;
    return mes;
}

function resetSelectedGroup() {
    clearManualSpeakerQueue({ forceDisplayReset: true });
    selected_group = null;
    is_group_generating = false;
}

async function saveGroupChat(groupId, shouldSaveGroup, { force = false, forcePush = false, forceLoadedRange = null, requireLoadedRange = false } = {}) {
    if (!isChatSynchronized()) return CHAT_SAVE_RESULT.FAILED;
    const group = groups.find(x => x.id == groupId);
    const chat_id = group.chat_id;
    group['date_last_chat'] = Date.now();
    const shouldTrackRevision = String(selected_group) === String(groupId) && String(getCurrentChatId() || '') === String(chat_id || '');
    normalizeChatIdentities(chat, { generateUuid: uuidv4 });
    const snapshotRevision = getChatSaveRevision();
    const savePayload = await prepareCurrentChatSavePayload({
        allowPartialSave: shouldTrackRevision,
        forceLoadedRange,
        requireLoadedRange,
    });
    if (!savePayload.ok) {
        toastr.warning(savePayload.message, savePayload.title);
        return CHAT_SAVE_RESULT.FAILED;
    }

    const requestBody = {
        id: chat_id,
        group_id: String(groupId),
        chat: savePayload.chat,
        chat_metadata: JSON.parse(JSON.stringify(chat_metadata)),
        force: force,
        force_push: forcePush,
        save_mode: savePayload.saveMode,
        full_chat: savePayload.fullChat,
        loaded_range_start: savePayload.loadedRangeStart,
        loaded_range_end: savePayload.loadedRangeEnd,
        saved_message_count: savePayload.savedMessageCount,
        ...(shouldTrackRevision ? { save_session_id: getChatSaveSessionId() } : {}),
    };
    let response;
    let responseData = null;
    let errorData = null;
    if (shouldTrackRevision) {
        let outcome;
        ({ outcome, response, responseData, errorData } = await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId }) => ({
            url: '/api/chats/group/save',
            snapshotRevision,
            body: {
                ...requestBody,
                base_revision: baseRevision,
                operation_id: operationId,
            },
        })));
        if (outcome === 'saved_requires_sync') return CHAT_SAVE_RESULT.SAVED;
        if (outcome !== 'saved' && outcome !== 'failed') return CHAT_SAVE_RESULT.FAILED;
    } else {
        response = await fetch('/api/chats/group/save', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(shouldTrackRevision
                ? { ...requestBody, base_revision: getChatSaveRevision() }
                : requestBody),
        });
    }

    if (!response.ok) {
        try {
            errorData ??= await response.json();
            if (errorData?.error === 'stale_revision') {
                warnStaleChatSave();
                return CHAT_SAVE_RESULT.FAILED;
            }
        } catch {
            // Fall through to the generic connection error below.
        }

        if (forcePush && errorData?.error) {
            toastr.error(t`Force push failed: ${errorData.error}`, t`Force push chat failed`);
            console.error('Group chat force push failed', errorData);
            return CHAT_SAVE_RESULT.FAILED;
        }

        toastr.error(
            forcePush
                ? t`Check the server connection and reload if the chat state looks stale.`
                : t`Check the server connection and reload the page to prevent data loss.`,
            forcePush ? t`Force push chat failed` : t`Group Chat could not be saved`,
        );
        console.error('Group chat could not be saved', response);
        return CHAT_SAVE_RESULT.FAILED;
    }

    responseData ??= await response.json();
    if (responseData?.storage_mode) {
        setCurrentChatStorageMode(responseData.storage_mode);
    }
    if (shouldSaveGroup) {
        await editGroup(groupId, true, false);
    }

    return CHAT_SAVE_RESULT.SAVED;
}

async function getGroupChatDeleteRevisionFields(groupId, chatId) {
    const isActiveChat = String(selected_group || '') === String(groupId || '')
        && String(getCurrentChatId() || '') === String(chatId || '');

    if (isActiveChat) {
        return {
            base_revision: getChatSaveRevision(),
            save_session_id: getChatSaveSessionId(),
        };
    }

    const response = await fetch('/api/chats/group/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            id: chatId,
            chunked: true,
            count: 1,
        }),
        cache: 'no-cache',
    });

    if (!response.ok) {
        throw new Error('Could not read group chat revision before delete.');
    }

    const payload = await response.json();
    const revision = Number(payload?.header?.chat_revision ?? payload?.chat_revision);
    if (!Number.isInteger(revision) || revision < 0) {
        throw new Error('Group chat revision missing before delete.');
    }

    return {
        base_revision: revision,
        save_session_id: getChatSaveSessionId(),
    };
}

/**
 * Persists one loaded message in the active group chat without replacing the whole chat.
 * @param {number} messageId Logical message id
 * @param {object} message Message payload to persist
 * @returns {Promise<string>} Chat save result
 */
export async function saveCurrentGroupMessageIncremental(messageId, message) {
    if (!selected_group) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const chatId = getCurrentChatId();
    const targetMessageId = Number(messageId);
    if (!chatId || !Number.isInteger(targetMessageId) || targetMessageId < 0 || !message || typeof message !== 'object' || Array.isArray(message)) {
        return CHAT_SAVE_RESULT.FAILED;
    }

    const messageUuid = String(message?.aikobots_message_uuid || '');
    if (!messageUuid) {
        return CHAT_SAVE_RESULT.FAILED;
    }
    const operation = {
        id: chatId,
        message_id: targetMessageId,
        message_uuid: messageUuid,
        message: structuredClone(message),
    };
    const { outcome, response, errorData } = await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId, saveSessionId }) => ({
        url: '/api/chats/group/message/update',
        method: 'PATCH',
        headers: getRequestHeaders(),
        operationType: 'group_incremental_update',
        requiresSync: chat[targetMessageId]?.aikobots_message_uuid !== messageUuid,
        body: { ...operation, message: { ...operation.message, is_system: chat[targetMessageId]?.is_system }, operation_id: operationId, base_revision: baseRevision, save_session_id: saveSessionId },
    }));
    if (outcome === 'saved_requires_sync') return CHAT_SAVE_RESULT.SAVED;
    if (outcome !== 'saved' && outcome !== 'failed') return CHAT_SAVE_RESULT.FAILED;

    if (!response.ok) {
        try {
            if (errorData?.error === 'stale_revision') {
                warnStaleChatSave(errorData);
                console.warn('Group message update rejected as stale', errorData);
                return CHAT_SAVE_RESULT.FAILED;
            }
        } catch {
            // Fall through to generic save failure.
        }

        console.error('Group message could not be updated incrementally', response);
        return CHAT_SAVE_RESULT.FAILED;
    }

    return CHAT_SAVE_RESULT.SAVED;
}

export async function renameGroupMember(oldAvatar, newAvatar, newName) {
    // Scan every group for our renamed character
    for (const group of groups) {
        try {
            // Try finding the member by old avatar link
            const memberIndex = group.members.findIndex(x => x == oldAvatar);

            // Character was not present in the group...
            if (memberIndex == -1) {
                continue;
            }

            const response = await fetch('/api/chats/group/member/rename-history', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({
                    group_id: group.id,
                    old_avatar: oldAvatar,
                    new_avatar: newAvatar,
                    new_name: newName,
                    save_session_id: getChatSaveSessionId(),
                }),
            });

            if (!response.ok) {
                throw new Error('Group member could not be renamed');
            }

            const result = await response.json();
            group.members[memberIndex] = newAvatar;
            console.log(`Renamed character ${newName} in group: ${group.name}`, result);

            if (String(selected_group) === String(group.id)) {
                const activeGroup = groups.find(x => x.id === group.id);
                if (activeGroup?.chat_id) {
                    await getGroupChat(group.id, true);
                }
            }
        }
        catch (error) {
            console.log(`An error during renaming the character ${newName} in group: ${group.name}`);
            console.error(error);
        }
    }
}

async function getGroups() {
    const response = await fetch('/api/groups/all', {
        method: 'POST',
        headers: getRequestHeaders(),
    });

    if (response.ok) {
        const data = await response.json();
        groups = data.sort((a, b) => a.id - b.id);

        // Convert groups to new format
        for (const group of groups) {
            if (typeof group.id === 'number') {
                group.id = String(group.id);
            }
            if (group.disabled_members == undefined) {
                group.disabled_members = [];
            }
            if (group.chat_id == undefined) {
                group.chat_id = group.id;
                group.chats = [group.id];
                group.members = group.members
                    .map(x => characters.find(y => y.name == x)?.avatar)
                    .filter(x => x)
                    .filter(onlyUnique);
            }
            if (typeof group.chat_id === 'number') {
                group.chat_id = String(group.chat_id);
            }
            if (Array.isArray(group.chats) && group.chats.some(x => typeof x === 'number')) {
                group.chats = group.chats.map(x => String(x));
            }
            group.group_chat_max_turns = normalizeGroupChatMaxTurns(group.group_chat_max_turns);
            delete group.chat_metadata;
            delete group.past_metadata;
        }
    }
}

async function persistGroupFavorite(groupId, value) {
    const response = await fetch('/api/favorites/set', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            entityType: 'group',
            id: groupId,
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

        toastr.error(errorMessage || t`Group favorite could not be updated.`);
        return false;
    }

    const group = groups.find(entry => entry.id === groupId);
    if (group) {
        group.fav = value;
    }

    return true;
}

export function getGroupBlock(group) {
    let count = 0;
    let namesList = [];

    // Build inline name list
    if (Array.isArray(group.members) && group.members.length) {
        for (const member of group.members) {
            const character = characters.find(x => x.avatar === member || x.name === member);
            if (character) {
                namesList.push(character.name);
                count++;
            }
        }
    }

    const template = $('#group_list_template .group_select').clone();
    template.data('id', group.id);
    template.attr('data-grid', group.id);
    template.find('.ch_name').text(group.name).attr('title', t`[Group] ${group.name}`);
    template.find('.group_fav_icon').css('display', 'none');
    template.addClass(group.fav ? 'is_fav' : '');
    template.find('.ch_fav').val(group.fav);
    template.find('.group_select_counter').text(count + ' ' + (count != 1 ? t`characters` : t`character`));
    template.find('.group_select_block_list').text(namesList.join(', '));

    // Display inline tags
    const tagsElement = template.find('.tags');
    printTagList(tagsElement, { forEntityOrKey: group.id, tagOptions: { isCharacterList: true } });

    const avatar = getGroupAvatar(group);
    if (avatar) {
        $(template).find('.avatar').replaceWith(avatar);
    }

    return template;
}

function updateGroupAvatar(group) {
    $('#group_avatar_preview').empty().append(getGroupAvatar(group));

    $('.group_select').each(function () {
        if ($(this).data('id') == group.id) {
            $(this).find('.avatar').replaceWith(getGroupAvatar(group));
        }
    });

    favsToHotswap();
}

// check if isDataURLor if it's a valid local file url
function isValidImageUrl(url) {
    // check if empty dict
    if (Object.keys(url).length === 0) {
        return false;
    }
    return isDataURL(url) || (url && (url.startsWith('user') || url.startsWith('/user')));
}

function getGroupAvatar(group) {
    if (!group) {
        return $(`<div class="avatar"><img src="${default_avatar}"></div>`);
    }
    // if isDataURL or if it's a valid local file url
    if (isValidImageUrl(group.avatar_url)) {
        return $(`<div class="avatar" title="[Group] ${group.name}"><img src="${group.avatar_url}"></div>`);
    }

    const memberAvatars = [];
    if (group && Array.isArray(group.members) && group.members.length) {
        for (const member of group.members) {
            const charIndex = characters.findIndex(x => x.avatar === member);
            if (charIndex !== -1 && characters[charIndex].avatar !== 'none') {
                const avatar = getThumbnailUrl('avatar', characters[charIndex].avatar);
                memberAvatars.push(avatar);
            }
            if (memberAvatars.length === 4) {
                break;
            }
        }
    }

    const avatarCount = memberAvatars.length;

    if (avatarCount >= 1 && avatarCount <= 4) {
        const groupAvatar = $(`#group_avatars_template .collage_${avatarCount}`).clone();

        for (let i = 0; i < avatarCount; i++) {
            groupAvatar.find(`.img_${i + 1}`).attr('src', memberAvatars[i]);
        }

        groupAvatar.attr('title', t`[Group] ${group.name}`);
        return groupAvatar;
    }

    // catch edge case where group had one member and that member is deleted
    if (avatarCount === 0) {
        return $('<div class="missing-avatar fa-solid fa-user-slash"></div>');
    }

    // default avatar
    const groupAvatar = $('#group_avatars_template .collage_1').clone();
    groupAvatar.find('.img_1').attr('src', group.avatar_url || system_avatar);
    groupAvatar.attr('title', t`[Group] ${group.name}`);
    return groupAvatar;
}

function getGroupChatNames(groupId) {
    const group = groups.find(x => x.id === groupId);

    if (!group) {
        return [];
    }

    const names = [];
    for (const chatId of group.chats) {
        names.push(chatId);
    }
    return names;
}

async function generateGroupWrapper(by_auto_mode, type = null, params = {}) {
    function throwIfAborted() {
        if (params.signal instanceof AbortSignal && params.signal.aborted) {
            throw new Error('AbortSignal was fired. Group generation stopped');
        }
    }

    if (online_status === 'no_connection') {
        is_group_generating = false;
        setSendButtonState(false);
        return Promise.resolve();
    }

    if (is_group_generating) {
        return Promise.resolve();
    }

    // Auto-navigate back to group menu
    if (menu_type !== 'group_edit') {
        select_group_chats(selected_group);
        await delay(1);
    }

    /** @type {any} Caution: JS war crimes ahead */
    let textResult = '';
    const group = groups.find((x) => x.id === selected_group);

    if (!group || !Array.isArray(group.members) || !group.members.length) {
        sendSystemMessage(system_message_types.EMPTY, '', { isSmallSys: true });
        return Promise.resolve();
    }

    try {
        await unshallowGroupMembers(selected_group);

        throwIfAborted();
        hideSwipeButtons();
        is_group_generating = true;
        setCharacterName('');
        setCharacterId(undefined);
        const userInput = params?.composerSendAttempt?.messageText ?? String($('#send_textarea').val());

        // id of this specific batch for regeneration purposes
        group_generation_id = Date.now();
        const lastMessage = chat[chat.length - 1];
        let activationText = '';
        let isUserInput = false;

        if (userInput?.length && !by_auto_mode) {
            isUserInput = true;
            activationText = userInput;
        } else {
            if (lastMessage && !lastMessage.is_system) {
                activationText = lastMessage.mes;
            }
        }

        const activationStrategy = Number(group.activation_strategy ?? group_activation_strategy.NATURAL);
        const enabledMembers = group.members.filter(x => !group.disabled_members.includes(x));
        let activatedMembers = [];
        let shouldApplyMaxTurns = false;

        if (params && typeof params.force_chid == 'number') {
            activatedMembers = [params.force_chid];
        } else if (type === 'quiet') {
            activatedMembers = activateSwipe(group.members, { allowSystem: true }).slice(0, 1);

            if (activatedMembers.length === 0) {
                activatedMembers = activateListOrder(group.members.slice(0, 1));
            }
        }
        else if (type === 'swipe' || type === 'continue') {
            activatedMembers = activateSwipe(group.members, { allowSystem: false });

            if (activatedMembers.length === 0) {
                toastr.warning(t`Deleted group member swiped. To get a reply, add them back to the group.`);
                throw new Error('Deleted group member swiped');
            }
        }
        else if (type === 'impersonate') {
            activatedMembers = activateImpersonate(group.members);
        }
        else if (activationStrategy === group_activation_strategy.NATURAL) {
            activatedMembers = activateNaturalOrder(enabledMembers, activationText, lastMessage, group.allow_self_responses, isUserInput);
            shouldApplyMaxTurns = true;
        }
        else if (activationStrategy === group_activation_strategy.LIST) {
            activatedMembers = activateListOrder(enabledMembers);
            shouldApplyMaxTurns = true;
        }
        else if (activationStrategy === group_activation_strategy.POOLED) {
            activatedMembers = activatePooledOrder(enabledMembers, lastMessage, isUserInput);
            shouldApplyMaxTurns = true;
        }
        else if (activationStrategy === group_activation_strategy.MANUAL && !isUserInput) {
            activatedMembers = shuffle(enabledMembers).slice(0, 1).map(x => characters.findIndex(y => y.avatar === x)).filter(x => x !== -1);
        }

        if (shouldApplyMaxTurns) {
            activatedMembers = applyGroupChatMaxTurns(activatedMembers, group);
        }

        if (activatedMembers.length === 0) {
            //toastr.warning(translate('All group members are disabled. Enable at least one to get a reply.'));

            if (params?.consumeComposer !== true || by_auto_mode) {
                return Promise.resolve();
            }

            // Send user message as is
            const bias = getBiasStrings(userInput, type);
            const sendAttempt = params?.composerSendAttempt;
            const sentMessage = await sendMessageAsUser(userInput, bias.messageBias, null, false, name1, undefined, {
                messageUuid: sendAttempt?.messageUuid,
                sendDate: sendAttempt?.sendDate,
                attachmentDraft: sendAttempt?.attachmentDraft,
            });
            if (!sentMessage) {
                return Promise.resolve();
            }
            commitComposerSendAttempt(sendAttempt);
        }
        if (manualSpeakerQueueDraining) {
            updateManualSpeakerQueueOrder();
        } else {
            groupChatQueueOrder = new Map();
        }

        if (!manualSpeakerQueueDraining && power_user.show_group_chat_queue) {
            for (let i = 0; i < activatedMembers.length; ++i) {
                groupChatQueueOrder.set(characters[activatedMembers[i]].avatar, i + 1);
            }
        }
        await eventSource.emit(event_types.GROUP_WRAPPER_STARTED, { selected_group, type });
        // now the real generation begins: cycle through every activated character
        for (const [memberIndex, chId] of activatedMembers.entries()) {
            throwIfAborted();
            deactivateSendButtons();
            setCharacterId(chId);
            setCharacterName(characters[chId].name);
            printGroupMembers();
            await eventSource.emit(event_types.GROUP_MEMBER_DRAFTED, chId);

            // Wait for generation to finish
            const generateType = ['swipe', 'impersonate', 'quiet', 'continue'].includes(type) ? type : 'normal';
            textResult = await Generate(generateType, {
                ...(params || {}),
                automatic_trigger: by_auto_mode,
                consumeComposer: params?.consumeComposer === true && memberIndex === 0 && !by_auto_mode,
            });
            if (textResult?.generationParked) {
                break;
            }
            let messageChunk = textResult?.messageChunk;

            if (messageChunk) {
                while (shouldAutoContinue(messageChunk, type === 'impersonate')) {
                    textResult = await Generate('continue', { ...(params || {}), automatic_trigger: by_auto_mode, consumeComposer: false });
                    messageChunk = textResult?.messageChunk;
                }
            }
            if (!manualSpeakerQueueDraining && power_user.show_group_chat_queue) {
                groupChatQueueOrder.delete(characters[chId].avatar);
                groupChatQueueOrder.forEach((value, key, map) => map.set(key, value - 1));
            }
        }
    } finally {
        is_group_generating = false;
        setSendButtonState(false);
        setCharacterId(undefined);
        if (manualSpeakerQueueDraining) {
            updateManualSpeakerQueueOrder();
        } else {
            groupChatQueueOrder = new Map();
            printGroupMembers();
        }
        setCharacterName('');
        activateSendButtons();
        await eventSource.emit(event_types.GROUP_WRAPPER_FINISHED, { selected_group, type });
    }

    return Promise.resolve(textResult);
}

function getLastMessageGenerationId() {
    let generationId = null;
    if (chat.length > 0) {
        const lastMes = chat[chat.length - 1];
        if (!lastMes.is_user && !lastMes.is_system && lastMes.extra) {
            generationId = lastMes.extra.gen_id;
        }
    }
    return generationId;
}

function activateImpersonate(members) {
    const randomIndex = Math.floor(Math.random() * members.length);
    const activatedMembers = [members[randomIndex]];
    const memberIds = activatedMembers
        .map((x) => characters.findIndex((y) => y.avatar === x))
        .filter((x) => x !== -1);
    return memberIds;
}

/**
 * Activates a group member based on the last message.
 * @param {string[]} members Array of group member avatar ids
 * @param {Object} [options] Options object
 * @param {boolean} [options.allowSystem] Whether to allow system messages
 * @returns {number[]} Array of character ids
 */
function activateSwipe(members, { allowSystem = false } = {}) {
    let activatedNames = [];
    const lastMessage = chat[chat.length - 1];

    if (!lastMessage) {
        return [];
    }

    if (lastMessage.is_user || (!allowSystem && lastMessage.is_system) || lastMessage.extra?.type === system_message_types.NARRATOR) {
        for (const message of chat.slice().reverse()) {
            if (message.is_user || (!allowSystem && message.is_system) || message.extra?.type === system_message_types.NARRATOR) {
                continue;
            }

            if (message.original_avatar) {
                activatedNames.push(message.original_avatar);
                break;
            }
        }

        if (activatedNames.length === 0) {
            activatedNames.push(shuffle(members.slice())[0]);
        }
    }

    // pre-update group chat swipe
    if (!lastMessage.original_avatar) {
        const matches = characters.filter(x => x.name == lastMessage.name);

        for (const match of matches) {
            if (members.includes(match.avatar)) {
                activatedNames.push(match.avatar);
                break;
            }
        }
    }
    else {
        activatedNames.push(lastMessage.original_avatar);
    }

    const memberIds = activatedNames
        .map((x) => characters.findIndex((y) => y.avatar === x))
        .filter((x) => x !== -1);
    return memberIds;
}

function activateListOrder(members) {
    let activatedMembers = members.filter(onlyUnique);

    // map to character ids
    const memberIds = activatedMembers
        .map((x) => characters.findIndex((y) => y.avatar === x))
        .filter((x) => x !== -1);
    return memberIds;
}

/**
 * Activate group members based on the last message.
 * @param {string[]} members List of member avatars
 * @param {Object} lastMessage Last message
 * @param {boolean} isUserInput Whether the user has input text
 * @returns {number[]} List of character ids
 */
function activatePooledOrder(members, lastMessage, isUserInput) {
    /** @type {string} */
    let activatedMember = null;
    /** @type {string[]} */
    const spokenSinceUser = [];

    for (const message of chat.slice().reverse()) {
        if (message.is_user || isUserInput) {
            break;
        }

        if (message.is_system || message.extra?.type === system_message_types.NARRATOR) {
            continue;
        }

        if (message.original_avatar) {
            spokenSinceUser.push(message.original_avatar);
        }
    }

    const haveNotSpoken = members.filter(x => !spokenSinceUser.includes(x));

    if (haveNotSpoken.length) {
        activatedMember = haveNotSpoken[Math.floor(Math.random() * haveNotSpoken.length)];
    }

    if (activatedMember === null) {
        const lastMessageAvatar = members.length > 1 && lastMessage && !lastMessage.is_user && lastMessage.original_avatar;
        const randomPool = lastMessageAvatar ? members.filter(x => x !== lastMessage.original_avatar) : members;
        activatedMember = randomPool[Math.floor(Math.random() * randomPool.length)];
    }

    const memberId = characters.findIndex(y => y.avatar === activatedMember);
    return memberId !== -1 ? [memberId] : [];
}

function activateNaturalOrder(members, input, lastMessage, allowSelfResponses, isUserInput) {
    let activatedMembers = [];

    // prevents the same character from speaking twice
    let bannedUser = !isUserInput && lastMessage && !lastMessage.is_user && lastMessage.name;

    // ...unless allowed to do so
    if (allowSelfResponses) {
        bannedUser = undefined;
    }

    // find mentions (excluding self)
    if (input && input.length) {
        for (let inputWord of extractAllWords(input)) {
            for (let member of members) {
                const character = characters.find(x => x.avatar === member);

                if (!character || character.name === bannedUser) {
                    continue;
                }

                if (extractAllWords(character.name).includes(inputWord)) {
                    activatedMembers.push(member);
                    break;
                }
            }
        }
    }

    const chattyMembers = [];
    // activation by talkativeness (in shuffled order, except banned)
    const shuffledMembers = shuffle([...members]);
    for (let member of shuffledMembers) {
        const character = characters.find((x) => x.avatar === member);

        if (!character || character.name === bannedUser) {
            continue;
        }

        const rollValue = Math.random();
        const talkativeness = isNaN(character.talkativeness)
            ? talkativeness_default
            : Number(character.talkativeness);
        if (talkativeness >= rollValue) {
            activatedMembers.push(member);
        }
        if (talkativeness > 0) {
            chattyMembers.push(member);
        }
    }

    // pick 1 at random if no one was activated
    let retries = 0;
    // try to limit the selected random character to those with talkativeness > 0
    const randomPool = chattyMembers.length > 0 ? chattyMembers : members;
    while (activatedMembers.length === 0 && ++retries <= randomPool.length) {
        const randomIndex = Math.floor(Math.random() * randomPool.length);
        const character = characters.find((x) => x.avatar === randomPool[randomIndex]);

        if (!character) {
            continue;
        }

        activatedMembers.push(randomPool[randomIndex]);
    }

    // de-duplicate array of character avatars
    activatedMembers = activatedMembers.filter(onlyUnique);

    // map to character ids
    const memberIds = activatedMembers
        .map((x) => characters.findIndex((y) => y.avatar === x))
        .filter((x) => x !== -1);
    return memberIds;
}

async function deleteGroup(id) {
    const group = groups.find((x) => x.id === id);
    if (!group || is_send_press || is_group_generating || blockMessageEditNavigation()) return;
    if (String(selected_group) === String(id) && !await closeCurrentChat({ allowRecoveryDiscard: false })) return;
    if (!groups.includes(group) || !isChatSynchronized()) return;

    const response = await fetch('/api/groups/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ id: id }),
    });

    if (response.ok) {
        if (Array.isArray(group.chats)) {
            for (const chatId of group.chats) {
                removeChatWorkspaceTabByIdentity({ ownerType: 'group', ownerId: id, chatId });
                await eventSource.emit(event_types.GROUP_CHAT_DELETED, chatId);
            }
        }
        delete tag_map[id];
        await getCharacters();

        select_rm_info('group_delete', id);
    }
}

export async function editGroup(id, immediately, reload = true) {
    let group = groups.find((x) => x.id === id);

    if (!group) {
        return;
    }

    if (immediately) {
        return await _save(group, reload);
    }

    saveGroupDebounced(group, reload);
}

/**
 * Unshallows all definitions of group members.
 * @param {string} groupId Id of the group
 * @returns {Promise<void>} Promise that resolves when all group members are unshallowed
 */
export async function unshallowGroupMembers(groupId) {
    const group = groups.find(x => x.id == groupId);
    if (!group) {
        return;
    }
    const members = group.members;
    if (!Array.isArray(members)) {
        return;
    }
    for (const member of members) {
        const index = characters.findIndex(x => x.avatar === member);
        if (index === -1) {
            continue;
        }
        await unshallowCharacter(String(index));
    }
}

let groupAutoModeAbortController = null;

async function groupChatAutoModeWorker() {
    if (!is_group_automode_enabled || online_status === 'no_connection') {
        return;
    }

    if (!selected_group || is_send_press || is_group_generating) {
        return;
    }

    const group = groups.find((x) => x.id === selected_group);

    if (!group || !Array.isArray(group.members) || !group.members.length) {
        return;
    }

    groupAutoModeAbortController = new AbortController();
    await generateGroupWrapper(true, 'auto', { signal: groupAutoModeAbortController.signal });
}

async function modifyGroupMember(groupId, groupMember, isDelete) {
    const id = groupMember.data('id');
    const thisGroup = groups.find((x) => x.id == groupId);
    const membersArray = thisGroup?.members ?? newGroupMembers;

    if (isDelete) {
        const index = membersArray.findIndex((x) => x === id);
        if (index !== -1) {
            membersArray.splice(membersArray.indexOf(id), 1);
        }
    } else {
        membersArray.unshift(id);
    }

    if (openGroupId) {
        await unshallowGroupMembers(openGroupId);
        await editGroup(openGroupId, false, false);
        updateGroupAvatar(thisGroup);
    }

    printGroupCandidates();
    printGroupMembers();

    const groupHasMembers = getGroupCharacters({ doFilter: false, onlyMembers: true }).length > 0;
    $('#rm_group_submit').prop('disabled', !groupHasMembers);
}

async function reorderGroupMember(chat_id, groupMember, direction) {
    const id = groupMember.data('id');
    const thisGroup = groups.find((x) => x.id == chat_id);
    const memberArray = thisGroup?.members ?? newGroupMembers;

    const indexOf = memberArray.indexOf(id);
    if (direction == 'down') {
        const next = memberArray[indexOf + 1];
        if (next) {
            memberArray[indexOf + 1] = memberArray[indexOf];
            memberArray[indexOf] = next;
        }
    }
    if (direction == 'up') {
        const prev = memberArray[indexOf - 1];
        if (prev) {
            memberArray[indexOf - 1] = memberArray[indexOf];
            memberArray[indexOf] = prev;
        }
    }

    printGroupMembers();

    // Existing groups need to modify members list
    if (openGroupId) {
        await editGroup(chat_id, false, false);
        updateGroupAvatar(thisGroup);
    }
}

async function onGroupActivationStrategyInput(e) {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        _thisGroup.activation_strategy = Number(e.target.value);
        await editGroup(openGroupId, false, false);
    }
}

async function onGroupGenerationModeInput(e) {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        _thisGroup.generation_mode = Number(e.target.value);
        await editGroup(openGroupId, false, false);

        toggleHiddenControls(_thisGroup);
    }
}

async function onGroupAutoModeDelayInput(e) {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        _thisGroup.auto_mode_delay = Number(e.target.value);
        await editGroup(openGroupId, false, false);
        setAutoModeWorker();
    }
}

async function onGroupChatMaxTurnsInput() {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        _thisGroup.group_chat_max_turns = getGroupChatMaxTurnsControlValue();
        setGroupChatMaxTurnsControls(_thisGroup.group_chat_max_turns);
        await editGroup(openGroupId, false, false);
    }
}

async function onGroupGenerationModeTemplateInput(e) {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        const prop = $(e.target).attr('setting');
        _thisGroup[prop] = String(e.target.value);
        await editGroup(openGroupId, false, false);
    }
}

async function onGroupNameInput() {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        _thisGroup.name = $(this).val();
        $('#rm_button_selected_ch').children('h2').text(_thisGroup.name);
        await editGroup(openGroupId);
    }
}

function isGroupMember(group, avatarId) {
    if (group && Array.isArray(group.members)) {
        return group.members.includes(avatarId);
    } else {
        return newGroupMembers.includes(avatarId);
    }
}

function getGroupCharacters({ doFilter = false, onlyMembers = false } = {}) {
    function sortMembersFn(a, b) {
        const membersArray = thisGroup?.members ?? newGroupMembers;
        const aIndex = membersArray.indexOf(a.item.avatar);
        const bIndex = membersArray.indexOf(b.item.avatar);
        return aIndex - bIndex;
    }

    const thisGroup = openGroupId && groups.find((x) => x.id == openGroupId);
    let candidates = characters
        .filter((x) => isGroupMember(thisGroup, x.avatar) == onlyMembers)
        .map((x) => ({ item: x, id: characters.indexOf(x), type: 'character' }));

    if (doFilter) {
        candidates = groupCandidatesFilter.applyFilters(candidates);
    }

    if (onlyMembers) {
        candidates.sort(sortMembersFn);
    } else {
        const useFilterOrder = doFilter && !!$('#rm_group_filter').val();
        sortEntitiesList(candidates, useFilterOrder, groupCandidatesFilter);
    }

    groupCandidatesFilter.clearFuzzySearchCaches();
    return candidates;
}

function printGroupCandidates() {
    const storageKey = 'GroupCandidates_PerPage';
    const pageSize = Number(accountStorage.getItem(storageKey)) || 5;
    const sizeChangerOptions = [5, 10, 25, 50, 100, 200, 500, 1000];
    $('#rm_group_add_members_pagination').pagination({
        dataSource: getGroupCharacters({ doFilter: true, onlyMembers: false }),
        pageRange: 1,
        position: 'top',
        showPageNumbers: false,
        prevText: '<',
        nextText: '>',
        formatNavigator: PAGINATION_TEMPLATE,
        formatSizeChanger: renderPaginationDropdown(pageSize, sizeChangerOptions),
        showNavigator: true,
        showSizeChanger: true,
        pageSize,
        afterSizeSelectorChange: function (e, size) {
            accountStorage.setItem(storageKey, e.target.value);
            paginationDropdownChangeHandler(e, size);
        },
        callback: function (data) {
            $('#rm_group_add_members').empty();
            for (const i of data) {
                $('#rm_group_add_members').append(getGroupCharacterBlock(i.item));
            }
            localizePagination($('#rm_group_add_members_pagination'));
        },
    });
}

function printGroupMembers() {
    const storageKey = 'GroupMembers_PerPage';
    $('.rm_group_members_pagination').each(function () {
        let that = this;
        const pageSize = Number(accountStorage.getItem(storageKey)) || 5;
        const sizeChangerOptions = [5, 10, 25, 50, 100, 200, 500, 1000];
        $(this).pagination({
            dataSource: getGroupCharacters({ doFilter: false, onlyMembers: true }),
            pageRange: 1,
            position: 'top',
            showPageNumbers: false,
            prevText: '<',
            nextText: '>',
            formatNavigator: PAGINATION_TEMPLATE,
            showNavigator: true,
            showSizeChanger: true,
            formatSizeChanger: renderPaginationDropdown(pageSize, sizeChangerOptions),
            pageSize,
            afterSizeSelectorChange: function (e, size) {
                accountStorage.setItem(storageKey, e.target.value);
                paginationDropdownChangeHandler(e, size);
            },
            callback: function (data) {
                $('.rm_group_members').empty();
                for (const i of data) {
                    $('.rm_group_members').append(getGroupCharacterBlock(i.item));
                }
                localizePagination($(that));
            },
        });
    });
}

function getGroupCharacterBlock(character) {
    const avatar = getThumbnailUrl('avatar', character.avatar);
    const template = $('#group_member_template .group_member').clone();
    const isFav = character.fav || character.fav == 'true';
    const characterIndex = characters.indexOf(character);
    template.data('id', character.avatar);
    template.find('.avatar img').attr({ 'src': avatar, 'title': character.avatar });
    template.find('.ch_name').text(character.name);
    template.attr('data-chid', characterIndex);
    template.find('.ch_fav').val(isFav);
    template.toggleClass('is_fav', isFav);

    const auxFieldName = power_user.aux_field || 'character_version';
    const auxFieldValue = (character.data && character.data[auxFieldName]) || '';
    if (auxFieldValue) {
        template.find('.character_version').text(auxFieldValue);
    }
    else {
        template.find('.character_version').hide();
    }

    let queuePosition = groupChatQueueOrder.get(character.avatar);
    const isCurrentDraft = is_group_generating && String(characterIndex) === String(this_chid);
    if (queuePosition) {
        template.find('.queue_position').text(queuePosition);
        template.toggleClass('is_queued', queuePosition > 1);
    }
    template.toggleClass('is_active', isCurrentDraft || queuePosition === 1);

    template.toggleClass('disabled', isGroupMemberDisabled(character.avatar));

    // Display inline tags
    const tagsElement = template.find('.tags');
    printTagList(tagsElement, { forEntityOrKey: characterIndex, tagOptions: { isCharacterList: true } });

    if (!openGroupId) {
        template.find('[data-action="speak"]').hide();
        template.find('[data-action="enable"]').hide();
        template.find('[data-action="disable"]').hide();
    }

    return template;
}

function isGroupMemberDisabled(avatarId) {
    const thisGroup = openGroupId && groups.find((x) => x.id == openGroupId);
    return Boolean(thisGroup && thisGroup.disabled_members.includes(avatarId));
}

async function onDeleteGroupClick() {
    if (!openGroupId) {
        toastr.warning(t`Currently no group selected.`);
        return;
    }
    if (is_group_generating) {
        toastr.warning(t`Not so fast! Wait for the characters to stop typing before deleting the group.`);
        return;
    }

    const id = openGroupId;
    const confirm = await Popup.show.confirm(t`Delete the group?`, '<p>' + t`This will also delete all your chats with that group. If you want to delete a single conversation, select a "View past chats" option in the lower left menu.` + '</p>');
    if (confirm && openGroupId === id) {
        await deleteGroup(id);
    }
}

async function onFavoriteGroupClick() {
    const nextValue = !fav_grp_checked;
    updateFavButtonState(nextValue);
    if (openGroupId) {
        const saved = await persistGroupFavorite(openGroupId, nextValue);
        if (!saved) {
            updateFavButtonState(!nextValue);
            return;
        }

        await printCharacters(false);
    }
}

async function onGroupSelfResponsesClick() {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        const value = $(this).prop('checked');
        _thisGroup.allow_self_responses = value;
        await editGroup(openGroupId, false, false);
    }
}

async function onHideMutedSpritesClick(value) {
    if (openGroupId) {
        let _thisGroup = groups.find((x) => x.id == openGroupId);
        _thisGroup.hideMutedSprites = value;
        console.log(`_thisGroup.hideMutedSprites = ${_thisGroup.hideMutedSprites}`);
        await editGroup(openGroupId, false, false);
        await eventSource.emit(event_types.GROUP_UPDATED);
    }
}

function toggleHiddenControls(group, generationMode = null) {
    const isJoin = [group_generation_mode.APPEND, group_generation_mode.APPEND_DISABLED].includes(generationMode ?? group?.generation_mode);
    $('#rm_group_generation_mode_join_prefix').parent().toggle(isJoin);
    $('#rm_group_generation_mode_join_suffix').parent().toggle(isJoin);

    if (!CSS.supports('field-sizing', 'content')) {
        initScrollHeight($('#rm_group_generation_mode_join_prefix'));
        initScrollHeight($('#rm_group_generation_mode_join_suffix'));
    }
}

function select_group_chats(groupId, skipAnimation) {
    openGroupId = groupId;
    newGroupMembers = [];
    const group = openGroupId && groups.find((x) => x.id == openGroupId);
    const groupName = group?.name ?? '';
    const replyStrategy = Number(group?.activation_strategy ?? group_activation_strategy.NATURAL);
    const generationMode = Number(group?.generation_mode ?? group_generation_mode.SWAP);

    setMenuType(group ? 'group_edit' : 'group_create');
    $('#group_avatar_preview').empty().append(getGroupAvatar(group));
    $('#rm_group_restore_avatar').toggle(!!group && isValidImageUrl(group.avatar_url));
    $('#rm_group_filter').val('').trigger('input');
    $('#rm_group_activation_strategy').val(replyStrategy);
    $(`#rm_group_activation_strategy option[value="${replyStrategy}"]`).prop('selected', true);
    $('#rm_group_generation_mode').val(generationMode);
    $(`#rm_group_generation_mode option[value="${generationMode}"]`).prop('selected', true);
    $('#rm_group_chat_name').val(groupName);

    if (!skipAnimation) {
        selectRightMenuWithAnimation('rm_group_chats_block');
    }

    // render tags
    applyTagsOnGroupSelect(groupId);

    // render characters list
    printGroupCandidates();
    printGroupMembers();

    const groupHasMembers = !!$('#rm_group_members').children().length;
    $('#rm_group_submit').prop('disabled', !groupHasMembers);
    $('#rm_group_allow_self_responses').prop('checked', group && group.allow_self_responses);
    $('#rm_group_hidemutedsprites').prop('checked', group && group.hideMutedSprites);
    $('#rm_group_automode_delay').val(group?.auto_mode_delay ?? DEFAULT_AUTO_MODE_DELAY);
    setGroupChatMaxTurnsControls(group?.group_chat_max_turns);

    $('#rm_group_generation_mode_join_prefix').val(group?.generation_mode_join_prefix ?? '').attr('setting', 'generation_mode_join_prefix');
    $('#rm_group_generation_mode_join_suffix').val(group?.generation_mode_join_suffix ?? '').attr('setting', 'generation_mode_join_suffix');
    toggleHiddenControls(group, generationMode);

    // bottom buttons
    if (openGroupId) {
        $('#rm_group_submit').hide();
        $('#rm_group_delete').show();
        $('#rm_group_scenario').show();
        $('#group-metadata-controls .chat_lorebook_button').removeClass('disabled').prop('disabled', false);
        $('#group_open_media_overrides').show();
        const isMediaAllowed = isExternalMediaAllowed();
        $('#group_media_allowed_icon').toggle(isMediaAllowed);
        $('#group_media_forbidden_icon').toggle(!isMediaAllowed);
    } else {
        $('#rm_group_submit').show();
        if ($('#groupAddMemberListToggle .inline-drawer-content').css('display') !== 'block') {
            $('#groupAddMemberListToggle').trigger('click');
        }
        $('#rm_group_delete').hide();
        $('#rm_group_scenario').hide();
        $('#group-metadata-controls .chat_lorebook_button').addClass('disabled').prop('disabled', true);
        $('#group_open_media_overrides').hide();
    }

    updateFavButtonState(group?.fav ?? false);
    setAutoModeWorker();

    // top bar
    if (group) {
        $('#rm_group_automode_label').show();
        $('#rm_button_selected_ch').children('h2').text(groupName);
    }
    else {
        $('#rm_group_automode_label').hide();
    }

    // Toggle textbox sizes, as input events have not fired here
    if (!CSS.supports('field-sizing', 'content')) {
        $('#rm_group_chats_block .autoSetHeight').each(element => {
            resetScrollHeight(element);
        });
    }

    hideMutedSprites = group?.hideMutedSprites ?? false;
    $('#rm_group_hidemutedsprites').prop('checked', hideMutedSprites);

    eventSource.emit('groupSelected', { detail: { id: openGroupId, group: group } });
}

/**
 * Handles the upload and processing of a group avatar.
 * The selected image is read, cropped using a popup, processed into a thumbnail,
 * and then uploaded to the server.
 *
 * @param {Event} event - The event triggered by selecting a file input, containing the image file to upload.
 *
 * @returns {Promise<void>} - A promise that resolves when the processing and upload is complete.
 */
async function uploadGroupAvatar(event) {
    if (!(event.target instanceof HTMLInputElement) || !event.target.files.length) {
        return;
    }

    const file = event.target.files[0];

    if (!file) {
        return;
    }

    const result = await getBase64Async(file);

    $('#dialogue_popup').addClass('large_dialogue_popup wide_dialogue_popup');

    const croppedImage = await callGenericPopup(translate('Set the crop position of the avatar image'), POPUP_TYPE.CROP, '', { cropImage: result });

    if (!croppedImage) {
        return;
    }

    let thumbnail = await createThumbnail(String(croppedImage), 200, 300);
    //remove data:image/whatever;base64
    thumbnail = thumbnail.replace(/^data:image\/[a-z]+;base64,/, '');
    let _thisGroup = groups.find((x) => x.id == openGroupId);
    // filename should be group id + human readable timestamp
    const filename = _thisGroup ? `${_thisGroup.id}_${humanizedDateTime()}` : humanizedDateTime();
    let thumbnailUrl = await saveBase64AsFile(thumbnail, String(openGroupId ?? ''), filename, 'jpg');
    if (!openGroupId) {
        $('#group_avatar_preview img').attr('src', thumbnailUrl);
        $('#rm_group_restore_avatar').show();
        return;
    }

    _thisGroup.avatar_url = thumbnailUrl;
    $('#group_avatar_preview').empty().append(getGroupAvatar(_thisGroup));
    $('#rm_group_restore_avatar').show();
    await editGroup(openGroupId, true, true);
}

async function restoreGroupAvatar() {
    const confirm = await Popup.show.confirm(t`Are you sure you want to restore the group avatar?`, t`Your custom image will be deleted, and a collage will be used instead.`);
    if (!confirm) {
        return;
    }

    if (!openGroupId) {
        $('#group_avatar_preview img').attr('src', default_avatar);
        $('#rm_group_restore_avatar').hide();
        return;
    }

    let _thisGroup = groups.find((x) => x.id == openGroupId);
    _thisGroup.avatar_url = '';
    $('#group_avatar_preview').empty().append(getGroupAvatar(_thisGroup));
    $('#rm_group_restore_avatar').hide();
    await editGroup(openGroupId, true, true);
}

async function onGroupActionClick(event) {
    event.stopPropagation();
    const action = $(this).data('action');
    const member = $(this).closest('.group_member');

    if (action === 'remove') {
        await modifyGroupMember(openGroupId, member, true);
    }

    if (action === 'add') {
        await modifyGroupMember(openGroupId, member, false);
    }

    if (action === 'enable') {
        member.removeClass('disabled');
        const _thisGroup = groups.find(x => x.id === openGroupId);
        const index = _thisGroup.disabled_members.indexOf(member.data('id'));
        if (index !== -1) {
            _thisGroup.disabled_members.splice(index, 1);
            await editGroup(openGroupId, false, false);
        }
    }

    if (action === 'disable') {
        member.addClass('disabled');
        const _thisGroup = groups.find(x => x.id === openGroupId);
        if (!_thisGroup.disabled_members.includes(member.data('id'))) {
            _thisGroup.disabled_members.push(member.data('id'));
            await editGroup(openGroupId, false, false);
        }
    }

    if (action === 'up' || action === 'down') {
        await reorderGroupMember(openGroupId, member, action);
    }

    if (action === 'view') {
        await openCharacterDefinition(member);
    }

    if (action === 'speak') {
        queueManualSpeaker(member);
    }

    await eventSource.emit(event_types.GROUP_UPDATED);
}

function updateFavButtonState(state) {
    fav_grp_checked = state;
    $('#rm_group_fav').val(String(fav_grp_checked));
    $('#group_favorite_button').toggleClass('fav_on', fav_grp_checked);
    $('#group_favorite_button').toggleClass('fav_off', !fav_grp_checked);
}

export async function openGroupById(groupId, { loadChat = true, flushPendingSave = true, validateDestination = () => true } = {}) {
    if (isChatSaving) {
        toastr.info(t`Please wait until the chat is saved before switching characters.`, t`Your chat is still saving...`);
        return false;
    }

    const group = groups.find(x => x.id === groupId);
    if (!group) {
        console.log('Group not found', groupId);
        return false;
    }

    if (selected_group !== groupId && isChatSynchronized() && blockMessageEditNavigation()) {
        return false;
    }

    if (selected_group === groupId) {
        if (!is_send_press && !is_group_generating) select_group_chats(groupId);
        return false;
    }

    const fileName = group.chat_id;
    let replacement;
    if (loadChat && fileName && isChatSynchronized()) {
        replacement = await stageRecoveryChatDestination({ type: 'group', id: groupId }, fileName, { allowNew: true, allowConversion: true });
        if (!replacement) return false;
    }
    if (!await clearChatForNavigation({ flushPendingSave, parkGeneration: true, validateDestination: stage => {
        if (!groups.includes(group) || (loadChat && group.chat_id !== fileName)) return false;
        if (!stage || !loadChat) return validateDestination(stage);
        return Promise.resolve(validateDestination(stage)).then(async valid => {
            if (!valid) return false;
            replacement = await stageRecoveryChatDestination({ type: 'group', id: groupId }, fileName, { allowConversion: true });
            return Boolean(replacement);
        });
    } })) return false;
    select_group_chats(groupId);
    clearManualSpeakerQueue({ forceDisplayReset: true });
    discardTemporaryCharacterChat();
    cancelTtsPlay();
    selected_group = groupId;
    setCharacterId(undefined);
    setCharacterName('');
    setEditedMessageId(undefined);
    updateChatMetadata({}, true);
    chat.length = 0;
    if (loadChat) {
        return await getGroupChat(groupId, false, replacement, true);
    }
    return true;
}

async function openCharacterDefinition(characterSelect) {
    if (is_group_generating) {
        toastr.warning(t`Can't peek a character while group reply is being generated`);
        console.warn('Can\'t peek a character def while group reply is being generated');
        return;
    }

    const chid = characterSelect.attr('data-chid');

    if (chid === null || chid === undefined) {
        return;
    }

    await unshallowCharacter(chid);
    setCharacterId(chid);
    select_selected_character(chid);
    // Gentle nudge to recalculate tokens
    RA_CountCharTokens();
    // Do a little tomfoolery to spoof the tag selector
    applyTagsOnCharacterSelect.call(characterSelect);
}

function filterGroupMembers() {
    const searchValue = String($(this).val()).toLowerCase();
    groupCandidatesFilter.setFilterData(FILTER_TYPES.SEARCH, searchValue);
}

async function createGroup() {
    let name = $('#rm_group_chat_name').val();
    let allowSelfResponses = !!$('#rm_group_allow_self_responses').prop('checked');
    let activationStrategy = Number($('#rm_group_activation_strategy').find(':selected').val()) ?? group_activation_strategy.NATURAL;
    let generationMode = Number($('#rm_group_generation_mode').find(':selected').val()) ?? group_generation_mode.SWAP;
    let autoModeDelay = Number($('#rm_group_automode_delay').val()) ?? DEFAULT_AUTO_MODE_DELAY;
    let groupChatMaxTurns = getGroupChatMaxTurnsControlValue();
    const members = newGroupMembers;
    const memberNames = characters.filter(x => members.includes(x.avatar)).map(x => x.name).join(', ');

    if (!name) {
        name = t`Group: ${memberNames}`;
    }

    const avatar_url = $('#group_avatar_preview img').attr('src');

    const chatName = humanizedDateTime();
    const chats = [chatName];

    const createGroupResponse = await fetch('/api/groups/create', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            name: name,
            members: members,
            avatar_url: isValidImageUrl(avatar_url) ? avatar_url : default_avatar,
            allow_self_responses: allowSelfResponses,
            hideMutedSprites: hideMutedSprites,
            activation_strategy: activationStrategy,
            generation_mode: generationMode,
            disabled_members: [],
            fav: fav_grp_checked,
            chat_id: chatName,
            chats: chats,
            auto_mode_delay: autoModeDelay,
            group_chat_max_turns: groupChatMaxTurns,
        }),
    });

    if (createGroupResponse.ok) {
        newGroupMembers = [];
        const data = await createGroupResponse.json();
        createTagMapFromList('#groupTagList', data.id);
        await getCharacters();
        select_rm_info('group_create', data.id);
    }
}

/**
 * Creates and opens a new group chat after successfully persisting the active one.
 * @param {string} groupId Group id
 * @returns {Promise<boolean>} Whether the new group chat was created
 */
export async function createNewGroupChat(groupId, { allowRecoveryDiscard = true } = {}) {
    const group = groups.find(x => x.id === groupId);

    if (!group) {
        return false;
    }

    const newChatName = humanizedDateTime();
    const hadExistingChats = group.chats.length > 0;

    if (!await clearChatForNavigation({ allowRecoveryDiscard, validateDestination: () => groups.includes(group) })) return false;
    chat.length = 0;
    group.chats.push(newChatName);
    group.chat_id = newChatName;
    if (hadExistingChats) {
        setTemporaryGroupChat(groupId, newChatName);
    }
    updateChatMetadata({}, true);

    await editGroup(group.id, true, false);
    await getGroupChat(group.id);
    return true;
}

export async function getGroupPastChats(groupId) {
    const group = groups.find(x => x.id === groupId);

    if (!group) {
        return [];
    }

    try {
        const chats = await fetchChatSearchResults({
            groupId,
            requestHeaders: getRequestHeaders(),
        });
        return chats.map(chat => ({
            file_name: chat.file_name,
            mes: chat.preview_message ?? '',
            last_mes: chat.last_mes ?? Date.now(),
            file_size: chat.file_size ?? '0kb',
            chat_items: chat.message_count ?? 0,
        }));
    } catch (err) {
        console.error(err);
        return [];
    }
}

export async function openGroupChat(groupId, chatId, { skipClear = false, flushPendingSave = true, replacement } = {}) {
    await waitUntilCondition(() => !isChatSaving, debounce_timeout.extended, 10);
    const group = groups.find(x => x.id === groupId);

    if (!group || !group.chats.includes(chatId)) {
        return;
    }

    if (!isChatSynchronized() && (skipClear || chatId === group.chat_id)) {
        blockMessageEditNavigation();
        return;
    }

    const deferredLoader = deferLoader();

    try {
        if (!skipClear) {
            const owner = { type: 'group', id: groupId };
            if (!replacement && isChatSynchronized()) {
                replacement = await stageRecoveryChatDestination(owner, chatId, { allowConversion: true, allowNew: true });
                if (!replacement) return false;
            }
            if (!await clearChatForNavigation({ flushPendingSave, validateDestination: stage => {
                if (!groups.includes(group) || !group.chats.includes(chatId)) return false;
                if (!stage || replacement) return true;
                return stageRecoveryChatDestination(owner, chatId, { allowConversion: true }).then(payload => {
                    replacement = payload;
                    return Boolean(payload);
                });
            } })) return false;
        } else if (blockMessageEditNavigation()) {
            return;
        }
        discardTemporaryCharacterChat();
        chat.length = 0;
        group.chat_id = chatId;
        group['date_last_chat'] = Date.now();
        updateChatMetadata({}, true);

        await editGroup(groupId, true, false);
        return await getGroupChat(groupId, false, replacement, !replacement?.header);
    } finally {
        await deferredLoader.clear();
    }
}

export async function renameGroupChat(groupId, oldChatId, newChatId) {
    const group = groups.find(x => x.id === groupId);

    if (!group || !group.chats.includes(oldChatId)) {
        return;
    }

    if (group.chat_id === oldChatId) {
        group.chat_id = newChatId;
    }

    group.chats.splice(group.chats.indexOf(oldChatId), 1);
    group.chats.push(newChatId);

    await editGroup(groupId, true, true);
}

/**
 * Deletes a group chat by its name. Doesn't affect displayed chat.
 * @param {string} groupId Group ID
 * @param {string} chatName Name of the chat to delete
 * @returns {Promise<void>}
 */
export async function deleteGroupChatByName(groupId, chatName) {
    const group = groups.find(x => x.id === groupId);
    if (!group || !group.chats.includes(chatName)) {
        return;
    }
    if (String(selected_group) === String(groupId) && getCurrentChatId() === chatName && !isChatSynchronized()) {
        blockMessageEditNavigation();
        return;
    }

    const revisionFields = await getGroupChatDeleteRevisionFields(groupId, chatName);
    const response = await fetch('/api/chats/group/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ id: chatName, ...revisionFields }),
    });

    if (!response.ok) {
        toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Group chat could not be deleted`);
        console.error('Group chat could not be deleted');
        return;
    }

    const chatIndex = group.chats.indexOf(chatName);
    if (chatIndex !== -1) {
        group.chats.splice(chatIndex, 1);
    }
    removeChatWorkspaceTabByIdentity({ ownerType: 'group', ownerId: groupId, chatId: chatName });

    // If the deleted chat was the current chat, switch to the last chat in the group
    if (group.chat_id === chatName) {
        const newChatName = group.chats.length ? group.chats[group.chats.length - 1] : humanizedDateTime();
        if (!group.chats.length) {
            group.chats.push(newChatName);
        }
        group.chat_id = newChatName;
    }

    await editGroup(groupId, true, true);
    await eventSource.emit(event_types.GROUP_CHAT_DELETED, chatName);
}

/**
 * Deletes a group chat by name.
 * @param {string} groupId The ID of the group containing the chat to delete.
 * @param {string} chatId The id/name of the chat to delete.
 * @param {object} [options={}] Options for the deletion.
 * @param {boolean} [options.jumpToNewChat=true] Whether to jump to a new chat after deletion (existing one, or create a new one if none exists)
 * @param {boolean} [options.backupBeforeDelete=false] Whether deletion requires a fresh recovery backup
 * @returns {Promise<boolean>} Whether the chat was deleted
 */
export async function deleteGroupChat(groupId, chatId, { jumpToNewChat = true, backupBeforeDelete = false } = {}) {
    const group = groups.find(x => x.id === groupId);

    if (!group || !group.chats.includes(chatId)) {
        return false;
    }

    const isCurrentChat = group.chat_id === chatId;
    const isActiveCurrentChat = isCurrentChat && String(selected_group) === String(groupId);
    if (isActiveCurrentChat && !isChatSynchronized()) {
        blockMessageEditNavigation();
        return false;
    }

    const revisionFields = await getGroupChatDeleteRevisionFields(groupId, chatId);
    const response = await fetch('/api/chats/group/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ id: chatId, group_id: String(groupId), backup_before_delete: backupBeforeDelete, ...revisionFields }),
    });

    if (!response.ok) {
        toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Group chat could not be deleted`);
        console.error('Group chat could not be deleted');
        return false;
    }

    const chatIndex = group.chats.indexOf(chatId);
    if (chatIndex !== -1) {
        group.chats.splice(chatIndex, 1);
    }
    removeChatWorkspaceTabByIdentity({ ownerType: 'group', ownerId: groupId, chatId });

    if (isCurrentChat) {
        group.chat_id = '';
        updateChatMetadata({}, true);
    }

    if (isActiveCurrentChat && jumpToNewChat) {
        if (power_user.delete_current_chat_to_welcome) {
            prepareNextGroupChat(group);
            await editGroup(groupId, true, false);
            await closeCurrentChat({ allowRecoveryDiscard: false });
        } else if (group.chats.length) {
            const newChatId = group.chats[group.chats.length - 1];
            group.chat_id = newChatId;
            group['date_last_chat'] = Date.now();
            updateChatMetadata({}, true);
            await editGroup(groupId, true, false);
            await getGroupChat(groupId);
        } else {
            await createNewGroupChat(groupId, { allowRecoveryDiscard: false });
        }
    } else {
        await editGroup(groupId, true, false);
    }

    await eventSource.emit(event_types.GROUP_CHAT_DELETED, chatId);
    return true;
}

function prepareNextGroupChat(group) {
    if (!group) {
        return;
    }

    if (group.chats.length) {
        const nextChatId = group.chats[group.chats.length - 1];
        group.chat_id = nextChatId;
        group['date_last_chat'] = Date.now();
        return;
    }

    const nextChatId = humanizedDateTime();
    group.chats.push(nextChatId);
    group.chat_id = nextChatId;
    group['date_last_chat'] = Date.now();
}

/**
 * Imports a group chat from a file and adds it to the group.
 * @param {FormData} formData Form data to send to the server
 * @param {object} [options={}] Options for the import
 * @param {boolean} [options.refresh] Whether to refresh the group chat list after import
 * @param {string} [options.groupId] Target group id. Defaults to the currently selected group.
 * @returns {Promise<string[]>} List of imported file names
 */
export async function importGroupChat(formData, { refresh = true, groupId = selected_group } = {}) {
    if (hasActiveMessageEditSession()) {
        toastr.warning(t`Finish or cancel the current edit before importing chats.`);
        return [];
    }

    const fetchResult = await fetch('/api/chats/group/import', {
        method: 'POST',
        headers: getRequestHeaders({ omitContentType: true }),
        body: formData,
        cache: 'no-cache',
    });

    if (fetchResult.ok) {
        const data = await fetchResult.json();
        if (data.res) {
            const chatId = data.res;
            const group = groups.find(x => x.id == groupId);

            if (group) {
                group.chats.push(chatId);
                await editGroup(groupId, true, true);
                if (refresh) {
                    await displayPastChats();
                }
            }

            return data?.fileNames || [`${chatId}.sqlite`];
        }

        return data?.fileNames || [];
    }

    try {
        const errorData = await fetchResult.json();
        if (errorData?.message) {
            toastr.error(errorData.message, t`Failed to import chat`);
        }
    } catch {
        // Ignore non-JSON error responses and fall through to the empty result.
    }

    return [];
}

export async function saveGroupBookmarkChat(groupId, name, metadata, mesId, {
    messageOverride = null,
    skipSourceSave = false,
    replaceTarget = false,
    copyKind = '',
    copyMemoryBooks = false,
    stmbCopyLockContext = null,
    swipeId = null,
    operationId = uuidv4(),
} = {}) {
    const group = groups.find(x => x.id === groupId);

    if (!group) {
        return { ok: false, error: 'group_not_found' };
    }

    const bookmarkMetadata = cloneGroupChatMetadata({
        ...cloneGroupChatMetadata(chat_metadata),
        ...(metadata || {}),
    });

    const sourceChatId = group.chat_id || getCurrentChatId();
    const targetEndId = Number(mesId);
    if (!sourceChatId || !Number.isInteger(targetEndId) || targetEndId < 0) {
        toastr.warning(t`Invalid message ID.`, t`Create Checkpoint`);
        return { ok: false, error: 'invalid_message_id' };
    }

    if (!skipSourceSave) {
        const saveResult = await saveChatConditional();
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            toastr.warning(t`Could not save the current group chat before creating a checkpoint.`, t`Create Checkpoint`);
            return { ok: false, error: 'source_chat_save_failed' };
        }
    }

    const body = {
        source_id: sourceChatId,
        target_id: name,
        end_message_id: targetEndId,
        chat_metadata: bookmarkMetadata,
        regenerate_identities: true,
        replace_target: replaceTarget === true,
        save_session_id: getChatSaveSessionId(),
    };

    if (copyKind) {
        const sourceMessage = chat[targetEndId];
        const selectedSwipeId = swipeId === null ? Number(sourceMessage?.swipe_id) : Number(swipeId);
        body.copy_kind = copyKind;
        body.copy_memory_books = copyMemoryBooks === true;
        body.solo_memory_book_locked = stmbCopyLockContext?.soloMemoryBookLocked === true;
        body.locked_character_binding_keys = stmbCopyLockContext?.lockedCharacterBindingKeys || [];
        body.selected_message_uuid = sourceMessage?.[AIKOBOTS_MESSAGE_UUID_KEY] || undefined;
        body.selected_swipe_uuid = Number.isInteger(selectedSwipeId)
            ? sourceMessage?.swipe_info?.[selectedSwipeId]?.[AIKOBOTS_SWIPE_UUID_KEY]
            : undefined;
        body.base_revision = getChatSaveRevision();
        body.operation_id = operationId;
        body.replace_target = false;
    }

    if (messageOverride) {
        body.message_override = structuredClone(messageOverride);
    }

    const groupIndexAdded = !group.chats.includes(name);
    if (groupIndexAdded) {
        group.chats.push(name);
        try {
            await editGroup(groupId, true, false);
        } catch (error) {
            group.chats = group.chats.filter(chatId => chatId !== name);
            throw error;
        }
    }

    let response;
    try {
        response = await fetch('/api/chats/group/copy-prefix', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(body),
        });
    } catch (error) {
        if (groupIndexAdded) {
            group.chats = group.chats.filter(chatId => chatId !== name);
            await editGroup(groupId, true, false);
        }
        throw error;
    }

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (groupIndexAdded) {
            group.chats = group.chats.filter(chatId => chatId !== name);
            await editGroup(groupId, true, false);
        }
        return { ok: false, ...errorData };
    }

    const result = await response.json().catch(() => ({}));
    return { ok: true, ...result };
}

function onSendTextareaInput() {
    if (is_group_automode_enabled) {
        // Wait for current automode generation to finish
        is_group_automode_enabled = false;
        $('#rm_group_automode').prop('checked', false);
    }
}

function stopAutoModeGeneration() {
    if (groupAutoModeAbortController) {
        groupAutoModeAbortController.abort();
    }

    is_group_automode_enabled = false;
    $('#rm_group_automode').prop('checked', false);
}

function doCurMemberListPopout() {
    //repurposes the zoomed avatar template to server as a floating group member list
    if ($('#groupMemberListPopout').length === 0) {
        console.debug('did not see popout yet, creating');
        const memberListClone = $(this).parent().parent().find('.inline-drawer-content').html();
        const template = $('#zoomed_avatar_template').html();
        const controlBarHtml = `<div class="panelControlBar flex-container">
        <div id="groupMemberListPopoutheader" class="fa-solid fa-grip drag-grabber hoverglow"></div>
        <div id="groupMemberListPopoutClose" class="fa-solid fa-circle-xmark hoverglow"></div>
    </div>`;
        const newElement = $(template);

        newElement.attr('id', 'groupMemberListPopout')
            .removeClass('zoomed_avatar')
            .addClass('draggable')
            .empty()
            .append(controlBarHtml)
            .append(memberListClone);

        // Remove pagination from popout
        newElement.find('.group_pagination').empty();

        $('#movingDivs').append(newElement);
        loadMovingUIState();
        $('#groupMemberListPopout').fadeIn(animation_duration);
        dragElement(newElement);
        $('#groupMemberListPopoutClose').off('click').on('click', function () {
            $('#groupMemberListPopout').fadeOut(animation_duration, () => { $('#groupMemberListPopout').remove(); });
        });

        // Re-add pagination not working in popout
        printGroupMembers();
    } else {
        console.debug('saw existing popout, removing');
        $('#groupMemberListPopout').fadeOut(animation_duration, () => { $('#groupMemberListPopout').remove(); });
    }
}

jQuery(() => {
    if (!CSS.supports('field-sizing', 'content')) {
        $(document).on('input', '#rm_group_chats_block .autoSetHeight', function () {
            resetScrollHeight($(this));
        });
    }

    $(document).on('click', '.group_select', function () {
        const groupId = $(this).attr('data-chid') || $(this).attr('data-grid');
        openGroupById(groupId);
    });
    $('#rm_group_filter').on('input', filterGroupMembers);
    $('#rm_group_submit').on('click', createGroup);
    $('#rm_group_scenario').on('click', setCharacterSettingsOverrides);
    $('#rm_group_automode').on('input', function () {
        const value = $(this).prop('checked');
        is_group_automode_enabled = value;
        eventSource.once(event_types.GENERATION_STOPPED, stopAutoModeGeneration);
    });
    $('#rm_group_hidemutedsprites').on('input', function () {
        const value = $(this).prop('checked');
        hideMutedSprites = value;
        onHideMutedSpritesClick(value);

    });
    $('#send_textarea').on('keyup', onSendTextareaInput);
    $('#groupCurrentMemberPopoutButton').on('click', doCurMemberListPopout);
    $('#rm_group_chat_name').on('input', onGroupNameInput);
    $('#rm_group_delete').off().on('click', onDeleteGroupClick);
    $('#group_favorite_button').on('click', onFavoriteGroupClick);
    $('#rm_group_allow_self_responses').on('input', onGroupSelfResponsesClick);
    $('#rm_group_activation_strategy').on('change', onGroupActivationStrategyInput);
    $('#rm_group_generation_mode').on('change', onGroupGenerationModeInput);
    $('#rm_group_automode_delay').on('input', onGroupAutoModeDelayInput);
    $('#rm_group_chat_max_turns_enabled').on('input', onGroupChatMaxTurnsInput);
    $('#rm_group_chat_max_turns').on('input', onGroupChatMaxTurnsInput);
    $('#rm_group_generation_mode_join_prefix').on('input', onGroupGenerationModeTemplateInput);
    $('#rm_group_generation_mode_join_suffix').on('input', onGroupGenerationModeTemplateInput);
    $('#group_avatar_button').on('input', uploadGroupAvatar);
    $('#rm_group_restore_avatar').on('click', restoreGroupAvatar);
    $(document).on('click', '.group_member .right_menu_button', onGroupActionClick);
    eventSource.on(event_types.GENERATION_STOPPED, () => clearManualSpeakerQueue());
    eventSource.on(event_types.GROUP_WRAPPER_FINISHED, () => {
        if (manualSpeakerQueue.length && !manualSpeakerQueueDraining && !is_group_generating) {
            void drainManualSpeakerQueue();
        }
    });
});
