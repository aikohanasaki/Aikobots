import { Fuse } from '../lib.js';

import { saveSettings, substituteParams, getRequestHeaders, chat, chat_metadata, this_chid, characters, markCharacterEditorDirty, menu_type, eventSource, event_types, saveMetadata, getCurrentChatId, extension_prompt_roles, create_save, name1, canEditCharacterMetadata, CHAT_SAVE_RESULT } from '../script.js';
import { download, debounce, delay, initScrollHeight, resetScrollHeight, parseJsonFile, extractDataFromPng, getFileBuffer, getCharaFilename, getSortableDelay, PAGINATION_TEMPLATE, navigation_option, waitUntilCondition, isTrueBoolean, setValueByPath, flashHighlight, select2ModifyOptions, getSelect2OptionId, dynamicSelect2DataViaAjax, highlightRegex, select2ChoiceClickSubscribe, isFalseBoolean, getSanitizedFilename, checkOverwriteExistingData, parseStringArray, cancelDebounce, findChar, onlyUnique, equalsIgnoreCaseAndAccents, uuidv4, normalizeArray, getUniqueName } from './utils.js';
import { getContext, writeExtensionField } from './extensions.js';
import { isMobile } from './RossAscends-mods.js';
import { FILTER_TYPES, FilterHelper } from './filters.js';
import { getTokenCountAsync } from './tokenizers.js';
import { power_user } from './power-user.js';
import { debounce_timeout, GENERATION_TYPE_TRIGGERS } from './constants.js';
import { getRegexScripts, regex_placement } from './extensions/regex/engine.js';
import { SlashCommandParser } from './slash-commands/SlashCommandParser.js';
import { SlashCommand } from './slash-commands/SlashCommand.js';
import { ARGUMENT_TYPE, SlashCommandArgument, SlashCommandNamedArgument } from './slash-commands/SlashCommandArgument.js';
import { SlashCommandEnumValue, enumTypes } from './slash-commands/SlashCommandEnumValue.js';
import { commonEnumProviders, enumIcons } from './slash-commands/SlashCommandCommonEnumsProvider.js';
import { SlashCommandClosure } from './slash-commands/SlashCommandClosure.js';
import { callGenericPopup, Popup, POPUP_RESULT, POPUP_TYPE } from './popup.js';
import { StructuredCloneMap } from './util/StructuredCloneMap.js';
import { renderTemplateAsync } from './templates.js';
import { t, translate } from './i18n.js';
import { accountStorage } from './util/AccountStorage.js';
import { fetchPromptInspectionSnapshot } from './openai.js';
import { getOrCreatePersonaDescriptor, setPersonaDescription } from './personas.js';
import { getCurrentUserHandle, isAdmin } from './user.js';
import { showUniverseInfo, downloadUniverseDirectory } from './universe-directory.js';
import {
    getStloSettingsFromLorebook,
    setStloSettingsOnLorebook,
} from './stlo-utils.js';
import { getFloatingLorebookSourcePresentation } from './world-info-source.js';
import { STMB_MANAGED_FLAG } from './stmb-core.js';
import {
    buildRegenerationIndexes,
    getRegenerationEligibility,
    isSidePromptRegenerationEntry,
    SIDE_PROMPT_REGENERATION_METADATA_KEY,
} from './stmb-regeneration.js';
import {
    DEFAULT_WORLD_INFO_SORT_ORDER,
    getWorldInfoSortOrder,
    normalizeWorldInfoSortOrder,
    SEARCH_WORLD_INFO_SORT_ORDER,
} from './world-info-sort-order.js';
import { mergeWorldInfoPresetSelection, getWithdrawnUniverseNames } from './world-info-locks-policy.js';

export const world_info_logic = {
    AND_ANY: 0,
    NOT_ALL: 1,
    NOT_ANY: 2,
    AND_ALL: 3,
};

const WI_ENTRY_HEADER_TEMPLATE = $('#entry_edit_template .world_entry');
const WI_ENTRY_EDIT_TEMPLATE = $('#entry_edit_template .world_entry_edit');
let stmbRegenerationHandler = null;
let stmbCompactionHandler = null;
let stmbCompactionEligibility = null;

/**
 * Registers the action invoked by eligible STMB lorebook-entry controls.
 * @param {((button: HTMLButtonElement) => Promise<void>|void)|null} handler Regeneration action.
 */
export function registerStmbRegenerationHandler(handler) {
    stmbRegenerationHandler = typeof handler === 'function' ? handler : null;
}

/** Registers the Memory Books Compact Entry action for lorebook entries. */
export function registerStmbCompactionHandler(handler, isEligible) {
    stmbCompactionHandler = typeof handler === 'function' ? handler : null;
    stmbCompactionEligibility = typeof isEligible === 'function' ? isEligible : null;
}

export let world_info = {};
export let selected_world_info = [];
/** @type {string[]} */
export let world_names;
let world_info_items = [];
let standaloneUniverseNames = [];
let globalWorldNames = [];
let universeRefreshPromise = null;
const worldInfoItemMap = new Map();
let worldEditorLoadToken = 0;
export let world_info_depth = 2;
export let world_info_min_activations = 0; // if > 0, will continue seeking chat until minimum world infos are activated
export let world_info_min_activations_depth_max = 0; // used when (world_info_min_activations > 0)

export let world_info_budget = 25;
export let world_info_include_names = true;
export let world_info_recursive = false;
export let world_info_overflow_alert = false;
export let world_info_case_sensitive = false;
export let world_info_match_whole_words = false;
export let world_info_use_group_scoring = false;
export let world_info_budget_cap = 0;
export let world_info_max_recursion_steps = 0;
const saveWorldDebouncedByName = new Map();
const worldInfoSaveQueues = new Map();

function getSaveWorldDebounced(name) {
    if (!saveWorldDebouncedByName.has(name)) {
        saveWorldDebouncedByName.set(name, debounce(async (data, saveToken) => {
            try {
                await _save(name, data);
                if (worldInfoSaveTokens.get(name) === saveToken) pendingWorldInfoEdits.delete(name);
            } catch (error) {
                if (error.type === 'LorebookVersionConflict') return;
                if (worldInfoSaveTokens.get(name) === saveToken) pendingWorldInfoEdits.delete(name);
                rollbackWorldInfoCache(name, saveToken);
                console.error(`Failed to save lorebook "${name}" in debounced mode.`, error);
            }
        }, debounce_timeout.relaxed));
    }

    return saveWorldDebouncedByName.get(name);
}
const saveSettingsDebounced = debounce(() => {
    Object.assign(world_info, { globalSelect: selected_world_info });
    saveSettings();
}, debounce_timeout.relaxed);
let updateEditor = (navigation, flashOnNav = true) => { console.debug('Triggered WI navigation', navigation, flashOnNav); };
let updateWorldInfoSortOrder = async () => {};

// Do not optimize. updateEditor is a function that is updated by the displayWorldEntries with new data.
export const worldInfoFilter = new FilterHelper(() => updateEditor());
export const SORT_ORDER_KEY = 'world_info_sort_order';
export const METADATA_KEY = 'world_info';

export const DEFAULT_DEPTH = 4;
export const DEFAULT_WEIGHT = 100;
export const MAX_SCAN_DEPTH = 1000;
const MAX_COMMENT_LENGTH = 100;
const forcedActivationEntries = new Map();
const worldInfoBulkMoveState = {
    lorebookName: '',
    bulkMoveMode: false,
    bulkMutationPending: false,
    selectedEntryUids: new Set(),
};

function getWorldInfoBulkMoveState(name = '') {
    if (worldInfoBulkMoveState.lorebookName !== name) {
        resetWorldInfoBulkMoveState(name);
    }

    return worldInfoBulkMoveState;
}

function resetWorldInfoBulkMoveState(name = '') {
    worldInfoBulkMoveState.lorebookName = name;
    worldInfoBulkMoveState.bulkMoveMode = false;
    worldInfoBulkMoveState.bulkMutationPending = false;
    worldInfoBulkMoveState.selectedEntryUids.clear();
}

function setWorldInfoBulkMoveMode(name = '', enabled = false) {
    const state = getWorldInfoBulkMoveState(name);
    state.bulkMoveMode = enabled;

    if (!enabled) {
        state.selectedEntryUids.clear();
    }
}

function setWorldInfoBulkMoveEntrySelected(name = '', uid, selected) {
    const state = getWorldInfoBulkMoveState(name);
    const normalizedUid = String(uid);

    if (selected) {
        state.selectedEntryUids.add(normalizedUid);
    } else {
        state.selectedEntryUids.delete(normalizedUid);
    }
}

function isWorldInfoBulkMoveEntrySelected(name = '', uid) {
    return getWorldInfoBulkMoveState(name).selectedEntryUids.has(String(uid));
}

const WORLD_INFO_MUTATION_BUTTON_DEFAULT_TITLES = Object.freeze({
    '#world_popup_new': 'New Entry',
    '#world_popup_name_button': 'Rename World Info',
    '#world_popup_delete': 'Delete World Info',
    '#world_duplicate': 'Duplicate World Info',
    '#world_lorebook_ordering': 'Lorebook Ordering & Budget',
    '#world_backfill_memos': 'Fill empty Memo/Titles with Keywords',
    '#world_apply_current_sorting': 'Apply current sorting as Order',
});

function getWorldInfoMutationButtonTitles(name = '') {
    const state = getWorldInfoBulkMoveState(name);
    const selectionCount = state.selectedEntryUids.size;
    const selectionSuffix = selectionCount > 0 ? ` (${selectionCount})` : '';

    return {
        ...WORLD_INFO_MUTATION_BUTTON_DEFAULT_TITLES,
        '#world_bulk_move_mode': state.bulkMoveMode ? `Cancel bulk move/copy selection${selectionSuffix}` : 'Select Entries to Move/Copy',
        '#world_bulk_move_apply': selectionCount > 0 ? `Move/Copy ${selectionCount} selected entr${selectionCount === 1 ? 'y' : 'ies'}` : 'Move/Copy Selected Entries',
        '#world_bulk_delete_apply': selectionCount > 0
            ? (selectionCount === 1 ? t`Delete ${selectionCount} selected lorebook entry` : t`Delete ${selectionCount} selected lorebook entries`)
            : t`Delete Selected Entries`,
    };
}

function updateWorldInfoMutationButtonState(name = '', data = null) {
    const item = getResolvedWorldInfoItem(name, data);
    const isReadOnly = isSharedLorebookReadOnly(item);
    const title = getWorldInfoReadOnlyMessage(item);
    const titles = getWorldInfoMutationButtonTitles(name);
    const isDisabled = isReadOnly || getWorldInfoBulkMoveState(name).bulkMutationPending;

    for (const [selector, buttonTitle] of Object.entries(titles)) {
        $(selector)
            .toggleClass('disabled', isDisabled)
            .attr('title', isReadOnly ? title : buttonTitle);
    }
}

function getSelectedWorldInfoEntriesInDisplayOrder(name = '', data = null) {
    const state = getWorldInfoBulkMoveState(name);
    if (!state.selectedEntryUids.size || !data?.entries) {
        return [];
    }

    const allEntries = addMissingWorldInfoFields(Object.keys(data.entries).map(uid => data.entries[uid]).filter(entry => entry && typeof entry === 'object' && !Array.isArray(entry)));
    const filteredAndSortedEntries = sortWorldInfoEntries(worldInfoFilter.applyFilters([...allEntries]));
    const selectedEntries = filteredAndSortedEntries.filter(entry => state.selectedEntryUids.has(String(entry.uid)));
    const selectedEntryUidSet = new Set(selectedEntries.map(entry => String(entry.uid)));
    const remainingEntries = sortWorldInfoEntries(allEntries.filter(entry => state.selectedEntryUids.has(String(entry.uid)) && !selectedEntryUidSet.has(String(entry.uid))));

    return [...selectedEntries, ...remainingEntries];
}

function syncWorldInfoBulkMoveUi(name = '') {
    const state = getWorldInfoBulkMoveState(name);
    const selectionCount = state.selectedEntryUids.size;
    const worldEntriesList = $('#world_popup_entries_list');
    const toggleButton = $('#world_bulk_move_mode');
    const applyButton = $('#world_bulk_move_apply');
    const deleteButton = $('#world_bulk_delete_apply');
    const selectionSuffix = selectionCount > 0 ? ` (${selectionCount})` : '';
    const showSelectedActions = state.bulkMoveMode && selectionCount > 0;

    worldEntriesList.toggleClass('wi-bulk-move-mode', state.bulkMoveMode);
    worldEntriesList.find('.world_entry').each(function () {
        const uid = String($(this).data('uid'));
        const isSelected = state.selectedEntryUids.has(uid);
        $(this).toggleClass('wi-bulk-move-selected', isSelected);
        $(this).find('.wi-bulk-select-checkbox')
            .prop('checked', isSelected)
            .prop('disabled', state.bulkMutationPending);
    });

    toggleButton
        .toggleClass('world_bulk_move_active', state.bulkMoveMode);

    applyButton
        .css('display', showSelectedActions ? 'flex' : 'none');
    deleteButton
        .toggleClass('displayNone', !showSelectedActions)
        .css('display', showSelectedActions ? 'flex' : 'none');

    applyButton.find('.world-bulk-move-count').text(selectionSuffix);
    deleteButton.find('.world-bulk-delete-count').text(selectionSuffix);
    toggleButton.add(applyButton).add(deleteButton)
        .css('pointer-events', state.bulkMutationPending ? 'none' : '');
    $('#WorldInfo')
        .prop('inert', state.bulkMutationPending)
        .attr('aria-busy', String(state.bulkMutationPending));
    updateWorldInfoMutationButtonState(name);
}

/** Requires the exact text YES before bulk-deleting lorebook entries. */
async function confirmWorldInfoBulkDelete(entryCount) {
    const title = entryCount === 1
        ? t`Delete ${entryCount} selected lorebook entry?`
        : t`Delete ${entryCount} selected lorebook entries?`;
    const confirmation = await Popup.show.input(
        title,
        t`This action is irreversible. Type YES to confirm.`,
        '',
        {
            okButton: t`Delete`,
            cancelButton: t`Cancel`,
            onClosing: popup => {
                if (popup.result !== POPUP_RESULT.AFFIRMATIVE || popup.value === 'YES') {
                    return true;
                }

                toastr.warning(t`Type YES exactly to confirm deletion.`, t`World Info`);
                popup.mainInput.select();
                return false;
            },
        },
    );
    return confirmation === 'YES';
}

function normalizeWorldInfoItems(data = {}) {
    if (Array.isArray(data.world_info_items) && data.world_info_items.length > 0) {
        return data.world_info_items
            .filter(item => item && typeof item.name === 'string' && item.name)
            .map(item => {
                const hasOwn = (key) => Object.prototype.hasOwnProperty.call(item, key);
                return {
                    name: item.name,
                    storage: item.storage === 'secure' ? 'secure' : 'user',
                    ownerHandle: String(item.ownerHandle || ''),
                    ownerHandles: Array.isArray(item.ownerHandles)
                        ? item.ownerHandles.map(handle => String(handle || '').trim()).filter(Boolean)
                        : [String(item.ownerHandle || '').trim()].filter(Boolean),
                    sharingMode: item.sharingMode === 'shared' ? 'shared' : 'single',
                    checkedOutBy: String(item.checkedOutBy || '').trim() || null,
                    checkedOutAt: item.checkedOutAt || null,
                    checkoutState: ['self', 'other'].includes(String(item.checkoutState || '')) ? String(item.checkoutState) : 'available',
                    canEdit: hasOwn('canEdit') ? Boolean(item.canEdit) : undefined,
                    canDelete: hasOwn('canDelete') ? Boolean(item.canDelete) : undefined,
                    canPromote: hasOwn('canPromote') ? Boolean(item.canPromote) : undefined,
                    canDemote: hasOwn('canDemote') ? Boolean(item.canDemote) : undefined,
                    canCheckOut: hasOwn('canCheckOut') ? Boolean(item.canCheckOut) : undefined,
                    canCheckIn: hasOwn('canCheckIn') ? Boolean(item.canCheckIn) : undefined,
                    canForceCheckout: hasOwn('canForceCheckout') ? Boolean(item.canForceCheckout) : undefined,
                    canManageOwners: hasOwn('canManageOwners') ? Boolean(item.canManageOwners) : undefined,
                    reservedTemplate: Boolean(item.reservedTemplate),
                    standaloneUniverse: item.standaloneUniverse === true,
                    universeInfo: item.universeInfo,
                };
            });
    }

    return Array.isArray(data.world_names)
        ? data.world_names.map(name => ({
            name,
            storage: 'user',
            ownerHandle: '',
            ownerHandles: [],
            sharingMode: 'single',
            checkedOutBy: null,
            checkedOutAt: null,
            checkoutState: 'available',
            canEdit: true,
            canDelete: true,
            canPromote: true,
            canDemote: false,
            canCheckOut: false,
            canCheckIn: false,
            canForceCheckout: false,
            canManageOwners: false,
            reservedTemplate: false,
        }))
        : [];
}

function setWorldInfoItems(items = []) {
    world_info_items = items;
    worldInfoItemMap.clear();

    for (const item of items) {
        worldInfoItemMap.set(item.name, item);
    }

    world_names = items.map(item => item.name);
}

function getWorldInfoItem(name) {
    return worldInfoItemMap.get(name) || null;
}

function upsertWorldInfoItem(item) {
    if (!item?.name) {
        return;
    }

    const normalizedItem = normalizeWorldInfoItems({ world_info_items: [item] })[0];
    if (!normalizedItem) {
        return;
    }

    const existingItem = getWorldInfoItem(normalizedItem.name);
    const mergedItem = {
        ...(existingItem || {}),
        ...Object.fromEntries(Object.entries(normalizedItem).filter(([, value]) => value !== undefined)),
    };
    worldInfoItemMap.set(normalizedItem.name, mergedItem);
    world_info_items = world_info_items.some(item => item.name === normalizedItem.name)
        ? world_info_items.map(item => item.name === normalizedItem.name ? mergedItem : item)
        : [...world_info_items, mergedItem];
    world_names = world_info_items.map(item => item.name);
}

function getResolvedWorldInfoItem(name = '', data = null) {
    const item = getWorldInfoItem(name);
    if (item) {
        return item;
    }

    if (!data || typeof data !== 'object') {
        return null;
    }

    const fallbackName = String(name || data.name || '').trim();
    if (!fallbackName) {
        return null;
    }

    return normalizeWorldInfoItems({ world_info_items: [{ name: fallbackName }] })[0] || null;
}

function isSharedSecureLorebook(item) {
    return item?.storage === 'secure' && item?.sharingMode === 'shared';
}

function isSharedLorebookReadOnly(item) {
    return isSharedSecureLorebook(item) && item.checkoutState !== 'self';
}

function getWorldInfoReadOnlyMessage(item) {
    if (!isSharedSecureLorebook(item)) {
        return '';
    }

    if (item.checkoutState === 'other' && item.checkedOutBy) {
        return t`Checked out by ${item.checkedOutBy}. Check out is required before editing.`;
    }

    return translate('Check out is required before editing this shared lorebook.');
}

export function getSecureWorldNames() {
    return world_info_items.filter(item => item.storage === 'secure').map(item => item.name);
}

/** Returns ordinary books and public universes managed by a World Info preset. */
export function getPresetEligibleWorldNames() {
    return [...new Set([...world_info_items
        .filter(item => item.storage === 'user' && !item.reservedTemplate)
        .map(item => item.name), ...standaloneUniverseNames])];
}

/** Keeps secure universe names out of the preset's optional bundled contents. */
export function isOrdinaryPresetLorebook(name) {
    const item = getWorldInfoItem(name);
    return item?.storage === 'user' && !item.reservedTemplate;
}

/** Returns the public universe references to retain with a preset. */
export function getPresetStandaloneUniverses(names) {
    return names.filter(name => standaloneUniverseNames.includes(name));
}

/** Remembers public selections so withdrawal can be recognized after an offline restart. */
function rememberStandaloneUniverses(names = selected_world_info) {
    const remembered = Array.isArray(world_info.standaloneUniverses) ? world_info.standaloneUniverses : [];
    world_info.standaloneUniverses = [...new Set([...remembered, ...names.filter(name => standaloneUniverseNames.includes(name))])];
}

/** Announces withdrawal using escaped text, never lorebook contents. */
function notifyWithdrawnUniverse(name) {
    toastr.warning(t`“${name}” has been withdrawn as a standalone universe and is no longer active in your global selection.`, t`World Info`, { escapeHtml: true });
}

/** Applies only successful catalogs; missing catalogs never erase saved selections. */
function reconcileStandaloneUniverses(data) {
    if (!Array.isArray(data?.standalone_universe_names)) return;
    standaloneUniverseNames = data.standalone_universe_names.filter(name => typeof name === 'string' && name);
    const withdrawn = getWithdrawnUniverseNames(selected_world_info, world_info.standaloneUniverses, standaloneUniverseNames, world_names);
    if (withdrawn.length) {
        selected_world_info = selected_world_info.filter(name => !withdrawn.includes(name));
        world_info.globalSelect = selected_world_info;
        withdrawn.forEach(notifyWithdrawnUniverse);
        saveSettingsDebounced();
        eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED);
    }
    rememberStandaloneUniverses();
}

/** Refreshes opt-in availability before presets and when a selected universe may be withdrawn. */
export async function refreshStandaloneUniverses(presetNames = [], presetUniverses = []) {
    const previouslySelected = new Set(selected_world_info);
    const remembered = Array.isArray(world_info.standaloneUniverses) ? world_info.standaloneUniverses : [];
    world_info.standaloneUniverses = [...new Set([...remembered, ...presetUniverses.filter(name => typeof name === 'string' && presetNames.includes(name))])];
    if (!universeRefreshPromise) {
        universeRefreshPromise = updateWorldInfoList().catch(() => false).finally(() => { universeRefreshPromise = null; });
    }
    const refreshed = await universeRefreshPromise;
    if (refreshed) {
        getWithdrawnUniverseNames(presetNames, world_info.standaloneUniverses, standaloneUniverseNames, world_names)
            .filter(name => !previouslySelected.has(name))
            .forEach(notifyWithdrawnUniverse);
    }
    return refreshed;
}

/**
 * Replaces preset-managed selections while preserving other secure and hidden bindings.
 * @param {string[]} names Eligible lorebook names requested by the preset.
 * @returns {string[]} The requested lorebooks that were applied.
 */
export function applyWorldInfoPresetSelection(names = []) {
    const eligibleNames = new Set(getPresetEligibleWorldNames());
    const secureNames = new Set(getSecureWorldNames());
    const requestedNames = normalizeArray(Array.isArray(names) ? names : []).filter(name => eligibleNames.has(name));

    selected_world_info = mergeWorldInfoPresetSelection(
        selected_world_info,
        requestedNames,
        eligibleNames,
        secureNames,
        new Set(globalWorldNames),
    );
    Object.assign(world_info, { globalSelect: selected_world_info });
    rememberStandaloneUniverses();

    $('#world_info option').each(function () {
        const value = String($(this).val());
        const worldName = value ? globalWorldNames[Number(value)] : '';
        $(this).prop('selected', Boolean(worldName && selected_world_info.includes(worldName)));
    });
    $('#world_info').trigger('change.select2');

    saveSettingsDebounced();
    eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED);
    return requestedNames;
}

/** Returns whether a listed world is designated as a Recommended Chat Setup template draft. */
export function isReservedTemplateWorldName(name) {
    return Boolean(getWorldInfoItem(String(name || ''))?.reservedTemplate);
}

export function getLorebookStorageForRequest(name, fallback = 'user') {
    return getWorldInfoItem(name)?.storage === 'secure' ? 'secure' : fallback;
}

function maybeWarnSecureShadowing(data, name) {
    if (data?.shadowingSecure) {
        toastr.warning(
            t`This user lorebook will override a secure lorebook with the same name during generation.`,
            t`World Info`,
        );
        console.warn(`[Lorebooks] User lorebook "${name}" is shadowing a secure lorebook for generation.`);
    }
}

function hasTrailingJsonLorebookSuffix(name) {
    return /\.json$/i.test(String(name || '').trim());
}

function stripTrailingJsonLorebookSuffix(name) {
    return String(name || '').replace(/\.json$/i, '');
}

function getImportLorebookBaseName(fileName) {
    const normalizedFileName = String(fileName || '');
    const extensionIndex = normalizedFileName.lastIndexOf('.');
    return extensionIndex > 0 ? normalizedFileName.slice(0, extensionIndex) : normalizedFileName;
}

function warnTrailingJsonLorebookName(title = t`World Info`) {
    toastr.warning(
        t`World/Lorebook names must not end with ".json". Enter the name without the file extension.`,
        title,
    );
}

function maybeNotifyImportedJsonSuffixRemoval(originalName, finalName, removedTrailingJsonSuffix) {
    if (!removedTrailingJsonSuffix) {
        return;
    }

    toastr.info(
        t`Removed the trailing ".json" from imported lorebook name "${originalName}" and saved it as "${finalName}" to avoid a ".json.json" file.`,
        t`World Info`,
    );
}

function hasBoundWorldInfo(name) {
    return Boolean(String(name || '').trim());
}

function getHiddenSelectedWorldInfo() {
    return selected_world_info.filter(name => hasBoundWorldInfo(name) && !globalWorldNames.includes(name));
}

export function getLegacyCharacterExtraBooks(fileName) {
    const extraCharLore = world_info.charLore?.find((entry) => entry.name === fileName);
    return Array.isArray(extraCharLore?.extraBooks) ? normalizeArray(extraCharLore.extraBooks) : [];
}

function resolveCharacterIndexFromFileName(fileName) {
    const normalizedFileName = String(fileName || '').trim();
    if (!normalizedFileName) {
        return -1;
    }

    for (let index = 0; index < characters.length; index++) {
        if (getCharaFilename(index) === normalizedFileName) {
            return index;
        }
    }

    return -1;
}

function getMetadataCharacterExtraBooks(character) {
    if (!character) {
        return { hasValue: false, books: [] };
    }

    const value = character?.data?.extensions?.aikobots?.secure_lorebooks;
    return {
        hasValue: Array.isArray(value),
        books: Array.isArray(value) ? normalizeArray(value) : [],
    };
}

function mergeCharacterExtraBooks(...sources) {
    return normalizeArray(sources.flatMap(source => Array.isArray(source) ? source : []));
}

function getCharacterExtraBookState(fileName) {
    const characterIndex = resolveCharacterIndexFromFileName(fileName);
    const character = characterIndex !== -1 ? characters[characterIndex] : null;
    const metadataBooks = getMetadataCharacterExtraBooks(character);
    const legacyBooks = getLegacyCharacterExtraBooks(fileName);
    return {
        hasMetadataValue: metadataBooks.hasValue,
        metadataBooks: metadataBooks.books,
        legacyBooks,
        mergedBooks: mergeCharacterExtraBooks(metadataBooks.books, legacyBooks),
    };
}

export function getEditableCharacterExtraBooks(fileName) {
    return getCharacterExtraBookState(fileName).metadataBooks;
}

export function getCharacterExtraBooks(fileName) {
    return getCharacterExtraBookState(fileName).mergedBooks;
}

async function setCharacterExtraBooks(characterIndex, books) {
    const nextBooks = normalizeArray(books);
    await writeExtensionField(characterIndex, 'aikobots.secure_lorebooks', nextBooks);
}

async function updateAllCharacterExtraBooks(transform) {
    for (let index = 0; index < characters.length; index++) {
        const fileName = getCharaFilename(index);
        const currentBooks = getEditableCharacterExtraBooks(fileName);
        const nextBooks = normalizeArray(transform(currentBooks, characters[index], index));

        if (JSON.stringify(currentBooks) === JSON.stringify(nextBooks)) {
            continue;
        }

        await setCharacterExtraBooks(index, nextBooks);
    }
}

function updateWorldInfoStorageButton(name = '') {
    const button = $('#world_secure_toggle');
    const icon = button.find('i');
    const item = getWorldInfoItem(name);
    $('#world_standalone_universe_label').prop('hidden', item?.storage !== 'secure');
    $('#world_standalone_universe').prop('checked', item?.standaloneUniverse === true).prop('disabled', !item?.canEdit);
    $('#world_universe_info').prop('hidden', item?.standaloneUniverse !== true).prop('disabled', !item?.canEdit);
    $('#world_universe_exports').prop('hidden', !isAdmin());

    if (!item) {
        const label = t`Move lorebook between user and secure storage`;
        button.addClass('disabled');
        button.attr('title', label);
        button.attr('aria-label', label);
        icon.removeClass('fa-lock fa-lock-open');
        icon.addClass('fa-shield-halved');
        return;
    }

    if (item.sharingMode === 'shared') {
        const label = 'Shared secure lorebooks use dedicated shared storage';
        button.addClass('disabled');
        button.attr('title', label);
        button.attr('aria-label', label);
        icon.removeClass('fa-lock-open fa-shield-halved');
        icon.addClass('fa-lock');
        return;
    }

    if (item.reservedTemplate) {
        const label = 'Template drafts cannot change storage while designated';
        button.addClass('disabled');
        button.attr('title', label);
        button.attr('aria-label', label);
        icon.removeClass('fa-lock fa-lock-open');
        icon.addClass('fa-shield-halved');
        return;
    }

    const canToggle = item.canPromote || item.canDemote;
    button.toggleClass('disabled', !canToggle);

    if (item.storage === 'secure') {
        const label = t`Return lorebook to user storage`;
        button.attr('title', label);
        button.attr('aria-label', label);
        icon.removeClass('fa-lock-open fa-shield-halved');
        icon.addClass('fa-lock');
    } else {
        const label = t`Promote lorebook to secure storage`;
        button.attr('title', label);
        button.attr('aria-label', label);
        icon.removeClass('fa-lock fa-shield-halved');
        icon.addClass('fa-lock-open');
    }
}

function refreshWorldInfoSelectors(editorSelected = '') {
    $('#world_info').find('option[value!=""]').remove();
    $('#world_editor_select').find('option[value!=""]').remove();

    globalWorldNames = [...new Set([...world_names.filter(name => !isReservedTemplateWorldName(name)), ...standaloneUniverseNames])];
    globalWorldNames.forEach((name, i) => {
        $('#world_info').append(new Option(name, i.toString(), false, selected_world_info.includes(name)));
    });
    world_names.forEach((item, i) => {
        const editorListOption = new Option(item, i.toString());
        editorListOption.selected = editorSelected === item;
        $('#world_editor_select').append(editorListOption);
    });

    updateWorldInfoStorageButton(editorSelected);
    updateWorldInfoSharedManageButton(editorSelected);
    updateWorldInfoCheckoutButton(editorSelected);
    updateWorldInfoCheckoutStatus(editorSelected);
    $('#world_info').trigger('change.select2');
}

async function requestWorldInfoList() {
    const response = await fetch('/api/worldinfo/list', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({}),
    });

    if (!response.ok) {
        return null;
    }

    return await response.json();
}

async function moveWorldInfoStorage(name) {
    const item = getWorldInfoItem(name);
    if (!item) {
        return false;
    }

    const loadToken = worldEditorLoadToken;
    const movingToSecure = item.storage !== 'secure';
    const confirmed = await Popup.show.confirm(
        movingToSecure ? t`Make "${name}" a secure lorebook?` : t`Remove lorebook security from "${name}"?`,
        movingToSecure
            ? t`This makes the lorebook usable for generation by all users. The lorebook remains only visible to you and admins.`
            : t`This makes the lorebook private and only visible to you.`,
    );

    if (!confirmed) {
        return false;
    }

    const response = await fetch(movingToSecure ? '/api/worldinfo/promote' : '/api/worldinfo/demote', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        toastr.error(error?.error?.message || t`Could not move lorebook storage.`, t`World Info`);
        return false;
    }

    await updateWorldInfoList();
    worldInfoCache.delete(name);
    const updatedData = await loadWorldInfo(name);

    if (loadToken !== worldEditorLoadToken) {
        return true;
    }

    const selectedIndex = world_names.indexOf(name);
    if (selectedIndex !== -1) {
        $('#world_editor_select').val(String(selectedIndex)).trigger('change');
    } else if (updatedData) {
        await displayWorldEntries(name, updatedData, navigation_option.none, true, loadToken);
    }

    return true;
}

async function getDefaultSharedLorebookName(name = '') {
    const normalizedName = String(name || '').trim();
    const strippedSecurePrefix = normalizedName.startsWith('9Z')
        ? normalizedName.slice(2)
        : normalizedName.replace(/^Z-[^-]+-/, '');
    const baseName = strippedSecurePrefix.startsWith('Y-') ? strippedSecurePrefix.slice(2) : strippedSecurePrefix;
    return await getSanitizedFilename(`Y-${baseName || 'My Shared Lorebook'}`) || 'Y-My Shared Lorebook';
}

async function refreshWorldInfoAfterMetadataChange(name) {
    const loadToken = worldEditorLoadToken;

    if (name && worldInfoCache.has(name)) {
        worldInfoCache.delete(name);
    }

    await updateWorldInfoList();

    const updatedData = await loadWorldInfo(name);
    if (loadToken !== worldEditorLoadToken) {
        return;
    }

    if (updatedData) {
        await displayWorldEntries(name, updatedData, navigation_option.previous, false, loadToken);
    } else {
        await hideWorldEditor();
    }
}

async function toggleWorldInfoCheckout(name) {
    const lorebook = getWorldInfoItem(name);
    if (!isSharedSecureLorebook(lorebook)) {
        return false;
    }

    const isCheckingIn = lorebook.checkoutState === 'self';
    const canForceCheckout = lorebook.checkoutState === 'other' && lorebook.canForceCheckout;
    if (!isCheckingIn && !lorebook.canCheckOut && !canForceCheckout) {
        return false;
    }

    const force = canForceCheckout && !isCheckingIn;
    if (force) {
        const confirmed = await Popup.show.confirm(
            t`Force take checkout from "${lorebook.checkedOutBy || 'another owner'}"?`,
            t`This will transfer the shared lorebook checkout to you.`,
        );
        if (!confirmed) {
            return false;
        }
    }

    const response = await fetch(isCheckingIn ? '/api/worldinfo/checkin' : '/api/worldinfo/checkout', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name, force }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        toastr.error(error?.error?.message || 'Could not update shared lorebook checkout.', t`World Info`);
        return false;
    }

    await refreshWorldInfoAfterMetadataChange(name);
    return true;
}

async function manageSharedLorebook(name) {
    const lorebook = getWorldInfoItem(name);
    if (!lorebook) {
        return false;
    }

    if (isSharedSecureLorebook(lorebook)) {
        if (!lorebook.canManageOwners) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return false;
        }

        const ownerInput = await Popup.show.input(
            translate('Manage shared lorebook owners'),
            t`Enter comma-separated owner handles. Your handle will stay selected automatically. Shared lorebooks must keep at least two owners.`,
            lorebook.ownerHandles.join(', '),
        );
        if (!ownerInput) {
            return false;
        }

        const ownerHandles = ensureActingUserIncludedInOwnerHandles(parseStringArray(ownerInput));
        const response = await fetch('/api/worldinfo/shared/owners', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ name, ownerHandles }),
        });

        if (!response.ok) {
            const error = await response.json().catch(() => null);
            toastr.error(error?.error?.message || 'Could not update shared lorebook owners.', t`World Info`);
            return false;
        }

        await refreshWorldInfoAfterMetadataChange(name);
        return true;
    }

    const sharedName = await Popup.show.input(
        translate('Promote to shared secure lorebook'),
        t`Enter the shared secure lorebook name. It must start with "Y-".`,
        await getDefaultSharedLorebookName(name),
    );
    if (!sharedName) {
        return false;
    }

    const ownerDefaults = [getCurrentUserHandle()].filter(Boolean).join(', ');
    const ownerInput = await Popup.show.input(
        translate('Shared owners'),
        t`Enter comma-separated owner handles. Your handle will be included automatically.`,
        ownerDefaults,
    );
    if (!ownerInput) {
        return false;
    }

    const ownerHandles = ensureActingUserIncludedInOwnerHandles(parseStringArray(ownerInput));
    const submitPromotion = async (forceOverwriteShared = false) => fetch('/api/worldinfo/promote-shared', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name, sharedName, ownerHandles, forceOverwriteShared }),
    });
    let response = await submitPromotion(false);

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        if (error?.error?.type === 'LorebookSharedOverwriteConfirmationRequired') {
            const existingOwners = Array.isArray(error?.error?.details?.ownerHandles)
                ? error.error.details.ownerHandles.filter(Boolean)
                : [];
            const ownerLabel = existingOwners.length > 0 ? existingOwners.join(', ') : 'another owner';
            const checkedOutBy = String(error?.error?.details?.checkedOutBy || '').trim();
            const canOverwrite = Boolean(error?.error?.details?.canOverwrite);
            if (!canOverwrite) {
                toastr.error(t`Shared lorebook "${sharedName}" already exists and is owned by ${ownerLabel}.`, t`World Info`);
                return false;
            }

            const confirmed = await Popup.show.confirm(
                t`Shared lorebook "${sharedName}" already exists`,
                t`It is already shared by ${ownerLabel}.${checkedOutBy ? ` It is currently checked out by ${checkedOutBy}.` : ''} Continuing will overwrite its contents and owner list.`,
            );
            if (!confirmed) {
                return false;
            }

            const confirmedAgain = await Popup.show.confirm(
                t`Overwrite "${sharedName}"?`,
                t`This is the final confirmation. The existing shared lorebook will be replaced with the lorebook you are sharing now.`,
            );
            if (!confirmedAgain) {
                return false;
            }

            response = await submitPromotion(true);
            if (!response.ok) {
                const retryError = await response.json().catch(() => null);
                toastr.error(retryError?.error?.message || 'Could not overwrite shared lorebook.', t`World Info`);
                return false;
            }
        } else {
            toastr.error(error?.error?.message || 'Could not promote lorebook to shared secure storage.', t`World Info`);
            return false;
        }
    }

    if (worldInfoCache.has(name)) {
        worldInfoCache.delete(name);
    }
    if (sharedName !== name && worldInfoCache.has(sharedName)) {
        worldInfoCache.delete(sharedName);
    }

    await updateWorldInfoList();
    const sharedIndex = world_names.indexOf(sharedName);
    if (sharedIndex !== -1) {
        $('#world_editor_select').val(String(sharedIndex)).trigger('change');
    }
    return true;
}

async function confirmSecureLorebookDeletion(name, lorebook) {
    const ownerLabel = Array.isArray(lorebook?.ownerHandles) && lorebook.ownerHandles.length > 0
        ? lorebook.ownerHandles.join(', ')
        : (lorebook?.ownerHandle || 'the owner');
    const sharedLabel = lorebook?.sharingMode === 'shared' ? 'shared secure' : 'secure';
    const warningConfirmed = await Popup.show.confirm(
        t`Delete ${sharedLabel} lorebook "${name}"?`,
        t`ALL copies of "${name}" will be deleted for every user. It is currently owned by ${ownerLabel}. Export a copy first if that is not what you want.`,
        { okButton: translate('Delete All Copies'), cancelButton: translate('Cancel') },
    );
    if (!warningConfirmed) {
        return false;
    }

    const typedName = await Popup.show.input(
        t`Type "${name}" to confirm`,
        t`This permanently deletes every copy of this secure lorebook. This cannot be undone.`,
        '',
        { okButton: translate('Delete All Copies'), cancelButton: translate('Cancel') },
    );
    return typedName === name;
}

function ensureActingUserIncludedInOwnerHandles(ownerHandles = []) {
    const currentUserHandle = String(getCurrentUserHandle() || '').trim();
    return [...new Set([
        currentUserHandle,
        ...(Array.isArray(ownerHandles) ? ownerHandles : []),
    ].map(handle => String(handle || '').trim()).filter(Boolean))];
}

function stripTransientWorldInfoMetadata(data) {
    const source = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    return { ...source };
}

// Typedef area
/**
 * @typedef {object} WIGlobalScanData The chat-independent data to be scanned. Each of
 *     these fields can be enabled for scanning per entry.
 * @property {string} personaDescription User persona description
 * @property {string} characterDescription Character description
 * @property {string} characterPersonality Character personality
 * @property {string} characterDepthPrompt Character depth prompt (sometimes referred to as character notes)
 * @property {string} scenario Character defined scenario
 * @property {string} creatorNotes Character creator notes
 * @property {string} trigger The type that triggered the scan, e.g. 'normal', 'continue', etc.
 */

/**
 * @typedef {object} WIScanEntry The entry that triggered the scan
 * @property {number} [scanDepth] The depth of the scan
 * @property {boolean} [caseSensitive] If the scan is case sensitive
 * @property {boolean} [matchWholeWords] If the scan should match whole words
 * @property {boolean} [useGroupScoring] If the scan should use group scoring
 * @property {boolean} [matchPersonaDescription] If the scan should match against the persona description
 * @property {boolean} [matchCharacterDescription] If the scan should match against the character description
 * @property {boolean} [matchCharacterPersonality] If the scan should match against the character personality
 * @property {boolean} [matchCharacterDepthPrompt] If the scan should match against the character depth prompt
 * @property {boolean} [matchScenario] If the scan should match against the character scenario
 * @property {boolean} [matchCreatorNotes] If the scan should match against the creator notes
 * @property {number} [uid] The UID of the entry that triggered the scan
 * @property {string} [world] The world info book of origin of the entry
 * @property {string[]} [key] The primary keys to scan for
 * @property {string[]} [keysecondary] The secondary keys to scan for
 * @property {number} [selectiveLogic] The logic to use for selective activation
 * @property {number} [sticky] The sticky value of the entry
 * @property {number} [cooldown] The cooldown of the entry
 * @property {number} [delay] The delay of the entry
 * @property {string[]} [decorators] Array of decorators for the entry
 * @property {number} [hash] The hash of the entry
 */

/**
 * @typedef {object} WITimedEffect Timed effect for world info
 * @property {string} book Lorebook name for the entry that triggered the effect
 * @property {string} name Display name for the entry that triggered the effect
 * @property {number} start The chat index where the effect starts
 * @property {number} end The chat index where the effect ends
 * @property {boolean} protected The protected effect can't be removed if the chat does not advance
 */

/**
 * @typedef TimedEffectType Type of timed effect
 * @type {'sticky'|'cooldown'|'delay'}
 */

/**
 * @typedef {object} WIPromptResult
 * @property {string} worldInfoString - Complete world info string
 * @property {string} worldInfoBefore - World info that goes before the prompt
 * @property {string} worldInfoAfter - World info that goes after the prompt
 * @property {Array} worldInfoExamples - Array of example entries
 * @property {Array} worldInfoDepth - Array of depth entries
 * @property {Array} anBefore - Array of entries before Author's Note
 * @property {Array} anAfter - Array of entries after Author's Note
 * @property {{[key: string]: string[]}} outletEntries - Array of entries to be added to an outlet
 */

/**
 * @typedef {object} WIActivated
 * @property {string} worldInfoBefore The world info before the chat.
 * @property {string} worldInfoAfter The world info after the chat.
 * @property {any[]} EMEntries The entries for examples.
 * @property {any[]} WIDepthEntries The depth entries.
 * @property {any[]} ANBeforeEntries The entries before Author's Note.
 * @property {any[]} ANAfterEntries The entries after Author's Note.
 * @property {{[key: string]: string[]}} outletEntries - Array of entries to be added to an outlet
 * @property {Set<any>} allActivatedEntries All entries.
 */

/**
 * @typedef {object} WIEntryFieldDefinition
 * @property {any} default - Default value for the field
 * @property {string} type - Type of the field, can be 'string', 'number', 'boolean', 'array', 'enum'
 * @property {boolean} [excludeFromTemplate=false] - Whether to exclude this field from the template
 * @property {(value: any) => boolean} [arrayFilter] - Optional filter function for array fields to filter out unwanted values
 */
// End typedef area

/**
 * Represents a timed effects manager for World Info.
 */
class WorldInfoTimedEffects {
    /**
     * Array of chat messages.
     * @type {string[]}
     */
    #chat = [];

    /**
     * Array of entries.
     * @type {WIScanEntry[]}
     */
    #entries = [];

    /**
     * Is this a dry run?
     * @type {boolean}
     */
    #isDryRun = false;

    /**
     * Buffer for active timed effects.
     * @type {Record<TimedEffectType, WIScanEntry[]>}
     */
    #buffer = {
        'sticky': [],
        'cooldown': [],
        'delay': [],
    };

    /**
     * Callbacks for effect types ending.
     * @type {Record<TimedEffectType, (entry: WIScanEntry) => void>}
     */
    #onEnded = {
        /**
         * Callback for when a sticky entry ends.
         * Sets an entry on cooldown immediately if it has a cooldown.
         * @param {WIScanEntry} entry Entry that ended sticky
         */
        'sticky': (entry) => {
            if (!entry.cooldown) {
                return;
            }

            const key = this.#getEntryKey(entry);
            const effect = this.#getEntryTimedEffect('cooldown', entry, true);
            chat_metadata.timedWorldInfo.cooldown[key] = effect;
            console.log(`[WI] Adding cooldown entry ${key} on ended sticky: start=${effect.start}, end=${effect.end}, protected=${effect.protected}`);
            // Set the cooldown immediately for this evaluation
            this.#buffer.cooldown.push(entry);
        },

        /**
         * Callback for when a cooldown entry ends.
         * No-op, essentially.
         * @param {WIScanEntry} entry Entry that ended cooldown
         */
        'cooldown': (entry) => {
            console.debug('[WI] Cooldown ended for entry', entry.uid);
        },

        'delay': () => { },
    };

    /**
     * Initialize the timed effects with the given messages.
     * @param {string[]} chat Array of chat messages
     * @param {WIScanEntry[]} entries Array of entries
     * @param {boolean} isDryRun Whether the operation is a dry run
     */
    constructor(chat, entries, isDryRun = false) {
        this.#chat = chat;
        this.#entries = entries;
        this.#isDryRun = isDryRun;
        this.#ensureChatMetadata();
    }

    /**
     * Verify correct structure of chat metadata.
     */
    #ensureChatMetadata() {
        if (!chat_metadata.timedWorldInfo) {
            chat_metadata.timedWorldInfo = {};
        }

        ['sticky', 'cooldown'].forEach(type => {
            // Ensure the property exists and is an object
            if (!chat_metadata.timedWorldInfo[type] || typeof chat_metadata.timedWorldInfo[type] !== 'object') {
                chat_metadata.timedWorldInfo[type] = {};
            }

            // Clean up invalid entries
            Object.entries(chat_metadata.timedWorldInfo[type]).forEach(([key, value]) => {
                if (!value || typeof value !== 'object') {
                    delete chat_metadata.timedWorldInfo[type][key];
                }
            });
        });
    }

    /**
    * Gets a hash for a WI entry.
    * @param {WIScanEntry} entry WI entry
    * @returns {number} String hash
    */
    #getEntryHash(entry) {
        return entry.hash;
    }

    /**
     * Gets the display name used to persist timed effect references.
     * @param {WIScanEntry|WITimedEffect} entry WI entry
     * @returns {string} Display name for the entry
     */
    #getEntryName(entry) {
        const value = entry?.comment ?? entry?.displayName ?? entry?.name ?? entry?.uid ?? '';
        return String(value || '').trim();
    }

    /**
     * Gets a unique-ish key for a WI entry.
     * @param {WIScanEntry|WITimedEffect} entry WI entry
     * @returns {string} String key for the entry
     */
    #getEntryKey(entry) {
        return `${String(entry?.world ?? entry?.book ?? '').trim()}::${this.#getEntryName(entry)}`;
    }

    /**
     * Resolves an entry for a stored timed effect.
     * @param {string} key Stored key
     * @param {WITimedEffect} effect Stored timed effect
     * @returns {WIScanEntry?} Matching WI entry
     */
    #findEntryForEffect(key, effect) {
        const canonicalKey = this.#getEntryKey(effect);
        if (canonicalKey && canonicalKey !== '::') {
            const entry = this.#entries.find(item => this.#getEntryKey(item) === canonicalKey);
            if (entry) {
                return entry;
            }
        }

        if (effect?.hash !== undefined && effect?.hash !== null) {
            const entry = this.#entries.find(item => String(this.#getEntryHash(item)) === String(effect.hash));
            if (entry) {
                return entry;
            }
        }

        return this.#entries.find(item => this.#getEntryKey(item) === String(key || '').trim()) ?? null;
    }

    /**
     * Gets a timed effect for a WI entry.
     * @param {TimedEffectType} type Type of timed effect
     * @param {WIScanEntry} entry WI entry
     * @param {boolean} isProtected If the effect should be protected
     * @returns {WITimedEffect} Timed effect for the entry
     */
    #getEntryTimedEffect(type, entry, isProtected) {
        return {
            book: String(entry?.world ?? '').trim(),
            name: this.#getEntryName(entry),
            start: this.#chat.length,
            end: this.#chat.length + Number(entry[type]),
            protected: !!isProtected,
        };
    }

    /**
     * Processes entries for a given type of timed effect.
     * @param {TimedEffectType} type Identifier for the type of timed effect
     * @param {WIScanEntry[]} buffer Buffer to store the entries
     * @param {(entry: WIScanEntry) => void} onEnded Callback for when a timed effect ends
     */
    #checkTimedEffectOfType(type, buffer, onEnded) {
        /** @type {[string, WITimedEffect][]} */
        const effects = Object.entries(chat_metadata.timedWorldInfo[type]);
        for (const [key, value] of effects) {
            console.log(`[WI] Processing ${type} entry ${key}`, value);
            const entry = this.#findEntryForEffect(key, value);
            const canonicalKey = entry ? this.#getEntryKey(entry) : null;

            if (entry && canonicalKey && canonicalKey !== key) {
                chat_metadata.timedWorldInfo[type][canonicalKey] = {
                    ...value,
                    book: String(entry?.world ?? value?.book ?? '').trim(),
                    name: this.#getEntryName(entry),
                };
                delete chat_metadata.timedWorldInfo[type][key];
            }

            if (this.#chat.length <= Number(value.start) && !value.protected) {
                console.log(`[WI] Removing ${type} entry ${key} from timedWorldInfo: chat not advanced`, value);
                delete chat_metadata.timedWorldInfo[type][canonicalKey ?? key];
                continue;
            }

            // Missing entries (they could be from another character's lorebook)
            if (!entry) {
                if (this.#chat.length >= Number(value.end)) {
                    console.log(`[WI] Removing ${type} entry from timedWorldInfo: entry not found and interval passed`, entry);
                    delete chat_metadata.timedWorldInfo[type][key];
                }
                continue;
            }

            // Ignore invalid entries (not configured for timed effects)
            if (!entry[type]) {
                console.log(`[WI] Removing ${type} entry from timedWorldInfo: entry not ${type}`, entry);
                delete chat_metadata.timedWorldInfo[type][canonicalKey ?? key];
                continue;
            }

            if (this.#chat.length >= Number(value.end)) {
                console.log(`[WI] Removing ${type} entry from timedWorldInfo: ${type} interval passed`, entry);
                delete chat_metadata.timedWorldInfo[type][canonicalKey ?? key];
                if (typeof onEnded === 'function') {
                    onEnded(entry);
                }
                continue;
            }

            buffer.push(entry);
            console.log(`[WI] Timed effect "${type}" applied to entry`, entry);
        }
    }

    /**
     * Processes entries for the "delay" timed effect.
     * @param {WIScanEntry[]} buffer Buffer to store the entries
     */
    #checkDelayEffect(buffer) {
        for (const entry of this.#entries) {
            if (!entry.delay) {
                continue;
            }

            if (this.#chat.length < entry.delay) {
                buffer.push(entry);
                console.log('[WI] Timed effect "delay" applied to entry', entry);
            }
        }

    }

    /**
     * Checks for timed effects on chat messages.
     */
    checkTimedEffects() {
        if (!this.#isDryRun) {
            this.#checkTimedEffectOfType('sticky', this.#buffer.sticky, this.#onEnded.sticky.bind(this));
            this.#checkTimedEffectOfType('cooldown', this.#buffer.cooldown, this.#onEnded.cooldown.bind(this));
        }
        this.#checkDelayEffect(this.#buffer.delay);
    }

    /**
     * Gets raw timed effect metadatum for a WI entry.
     * @param {TimedEffectType} type Type of timed effect
     * @param {WIScanEntry} entry WI entry
     * @returns {WITimedEffect} Timed effect for the entry
     */
    getEffectMetadata(type, entry) {
        if (!this.isValidEffectType(type)) {
            return null;
        }

        const key = this.#getEntryKey(entry);
        return chat_metadata.timedWorldInfo[type][key];
    }

    /**
     * Sets a timed effect for a WI entry.
     * @param {TimedEffectType} type Type of timed effect
     * @param {WIScanEntry} entry WI entry to check
     */
    #setTimedEffectOfType(type, entry) {
        // Skip if entry does not have the type (sticky or cooldown)
        if (!entry[type]) {
            return;
        }

        const key = this.#getEntryKey(entry);

        if (!chat_metadata.timedWorldInfo[type][key]) {
            const effect = this.#getEntryTimedEffect(type, entry, false);
            chat_metadata.timedWorldInfo[type][key] = effect;

            console.log(`[WI] Adding ${type} entry ${key}: start=${effect.start}, end=${effect.end}, protected=${effect.protected}`);
        }
    }

    /**
     * Sets timed effects on chat messages.
     * @param {WIScanEntry[]} activatedEntries Entries that were activated
     */
    setTimedEffects(activatedEntries) {
        if (this.#isDryRun) return;
        for (const entry of activatedEntries) {
            this.#setTimedEffectOfType('sticky', entry);
            this.#setTimedEffectOfType('cooldown', entry);
        }
    }

    /**
     * Force set a timed effect for a WI entry.
     * @param {TimedEffectType} type Type of timed effect
     * @param {WIScanEntry} entry WI entry
     * @param {boolean} newState The state of the effect
     */
    setTimedEffect(type, entry, newState) {
        if (!this.isValidEffectType(type)) {
            return;
        }
        if (this.#isDryRun && type !== 'delay') {
            return;
        }

        const key = this.#getEntryKey(entry);
        delete chat_metadata.timedWorldInfo[type][key];

        if (newState) {
            const effect = this.#getEntryTimedEffect(type, entry, false);
            chat_metadata.timedWorldInfo[type][key] = effect;
            console.log(`[WI] Adding ${type} entry ${key}: start=${effect.start}, end=${effect.end}, protected=${effect.protected}`);
        }
    }

    /**
     * Check if the string is a valid timed effect type.
     * @param {string} type Name of the timed effect
     * @returns {boolean} Is recognized type
     */
    isValidEffectType(type) {
        return typeof type === 'string' && ['sticky', 'cooldown', 'delay'].includes(type.trim().toLowerCase());
    }

    /**
     * Check if the current entry is sticky activated.
     * @param {TimedEffectType} type Type of timed effect
     * @param {WIScanEntry} entry WI entry to check
     * @returns {boolean} True if the entry is active
     */
    isEffectActive(type, entry) {
        if (!this.isValidEffectType(type)) {
            return false;
        }

        return this.#buffer[type]?.some(x => this.#getEntryHash(x) === this.#getEntryHash(entry)) ?? false;
    }

    /**
     * Clean-up previously set timed effects.
     */
    cleanUp() {
        for (const buffer of Object.values(this.#buffer)) {
            buffer.splice(0, buffer.length);
        }
    }
}

export function getWorldInfoSettings() {
    return {
        world_info,
        world_info_depth,
        world_info_min_activations,
        world_info_min_activations_depth_max,
        world_info_budget,
        world_info_include_names,
        world_info_recursive,
        world_info_overflow_alert,
        world_info_case_sensitive,
        world_info_match_whole_words,
        world_info_budget_cap,
        world_info_use_group_scoring,
        world_info_max_recursion_steps,
    };
}

export const world_info_position = {
    before: 0,
    after: 1,
    ANTop: 2,
    ANBottom: 3,
    atDepth: 4,
    EMTop: 5,
    EMBottom: 6,
    outlet: 7,
};

export const wi_anchor_position = {
    before: 0,
    after: 1,
};

const FLOATING_BOOK_STORAGE_KEYS = Object.freeze({
    group: 'world_info_floating_book_group',
    order: 'world_info_floating_book_order',
    messages: 'world_info_floating_book_messages',
    drag: 'world_info_floating_book_drag',
    position: 'world_info_floating_book_pos',
    rememberGroups: 'world_info_floating_book_remember_groups',
    groupStates: 'world_info_floating_book_group_states',
});

const FLOATING_BOOK_DEFAULT_SETTINGS = Object.freeze({
    group: true,
    order: true,
    messages: true,
    drag: true,
    rememberGroups: false,
});

const FLOATING_BOOK_HIDDEN_GROUP_NAME = 'Hidden Secure Entries';
const FLOATING_BOOK_PANEL_GAP = 8;
const FLOATING_BOOK_TRIGGER_CLICK_SUPPRESS_MS = 250;
const FLOATING_BOOK_BADGE_ANIMATION_MS = 280;
const FLOATING_BOOK_DESKTOP_MIN_WIDTH_RATIO = 0.1;
const FLOATING_BOOK_MOBILE_MEDIA = '(max-width: 700px)';

let worldInfoFloatingBookController = null;

/** Returns the localized label for a server-derived lorebook activation source. */
function getFloatingBookLorebookSourceLabel(source) {
    switch (source) {
        case 'global': return translate('Global');
        case 'chat': return translate('Chat');
        case 'persona': return translate('Persona');
        case 'character': return translate('Character');
        case 'background': return translate('Background');
        default: return '';
    }
}

function isWorldInfoFloatingBookEnabled() {
    return power_user.show_floating_wi_book !== false;
}

function readFloatingBookBool(key, fallback) {
    const raw = accountStorage.getItem(key);
    if (raw === null) {
        return fallback;
    }

    return isTrueBoolean(raw);
}

function writeFloatingBookBool(key, value) {
    accountStorage.setItem(key, value ? 'true' : 'false');
}

/** Restores only boolean group states from account preferences. */
function readFloatingBookGroupStates() {
    try {
        const saved = JSON.parse(accountStorage.getItem(FLOATING_BOOK_STORAGE_KEYS.groupStates) || '{}');
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return new Map();
        return new Map(Object.entries(saved).filter(([, value]) => typeof value === 'boolean'));
    } catch {
        return new Map();
    }
}

/** Applies remembered group state without persisting initialization toggle events. */
function bindFloatingBookGroupState(drawer, name, controller) {
    drawer.open = !controller.settings.rememberGroups || (controller.groupStates.get(name) ?? true);
    let previousOpen = drawer.open;
    drawer.addEventListener('toggle', () => {
        if (!drawer.isConnected || drawer.open === previousOpen) return;
        previousOpen = drawer.open;
        if (!controller.settings.rememberGroups) return;
        controller.groupStates.set(name, drawer.open);
        accountStorage.setItem(FLOATING_BOOK_STORAGE_KEYS.groupStates, JSON.stringify(Object.fromEntries(controller.groupStates)));
    });
}

function getFloatingBookDeviceProfile() {
    return isMobile() ? 'mobile' : 'desktop';
}

function isValidFloatingBookPosition(position) {
    return Number.isFinite(Number(position?.left)) && Number.isFinite(Number(position?.top));
}

function normalizeFloatingBookPosition(position) {
    if (!isValidFloatingBookPosition(position)) {
        return null;
    }

    return {
        left: Number(position.left),
        top: Number(position.top),
    };
}

function readFloatingBookPositionProfiles() {
    const raw = accountStorage.getItem(FLOATING_BOOK_STORAGE_KEYS.position);
    if (!raw) {
        return {};
    }

    try {
        const parsed = JSON.parse(raw);
        const legacyPosition = normalizeFloatingBookPosition(parsed);
        if (legacyPosition) {
            return { desktop: legacyPosition };
        }

        const positions = {};
        const desktopPosition = normalizeFloatingBookPosition(parsed?.desktop);
        const mobilePosition = normalizeFloatingBookPosition(parsed?.mobile);

        if (desktopPosition) {
            positions.desktop = desktopPosition;
        }

        if (mobilePosition) {
            positions.mobile = mobilePosition;
        }

        return positions;
    } catch {
        return {};
    }
}

function readFloatingBookPosition() {
    return readFloatingBookPositionProfiles()[getFloatingBookDeviceProfile()] || null;
}

function writeFloatingBookPosition(position) {
    const normalizedPosition = normalizeFloatingBookPosition(position);
    if (!normalizedPosition) {
        return;
    }

    const positions = readFloatingBookPositionProfiles();
    positions[getFloatingBookDeviceProfile()] = {
        left: Math.round(normalizedPosition.left),
        top: Math.round(normalizedPosition.top),
    };

    accountStorage.setItem(FLOATING_BOOK_STORAGE_KEYS.position, JSON.stringify(positions));
}

function clearFloatingBookPosition() {
    const positions = readFloatingBookPositionProfiles();
    delete positions[getFloatingBookDeviceProfile()];

    if (positions.desktop || positions.mobile) {
        accountStorage.setItem(FLOATING_BOOK_STORAGE_KEYS.position, JSON.stringify(positions));
    } else {
        accountStorage.removeItem(FLOATING_BOOK_STORAGE_KEYS.position);
    }
}

function getFloatingBookSettings() {
    return {
        group: readFloatingBookBool(FLOATING_BOOK_STORAGE_KEYS.group, FLOATING_BOOK_DEFAULT_SETTINGS.group),
        order: readFloatingBookBool(FLOATING_BOOK_STORAGE_KEYS.order, FLOATING_BOOK_DEFAULT_SETTINGS.order),
        messages: readFloatingBookBool(FLOATING_BOOK_STORAGE_KEYS.messages, FLOATING_BOOK_DEFAULT_SETTINGS.messages),
        drag: readFloatingBookBool(FLOATING_BOOK_STORAGE_KEYS.drag, FLOATING_BOOK_DEFAULT_SETTINGS.drag),
        rememberGroups: readFloatingBookBool(FLOATING_BOOK_STORAGE_KEYS.rememberGroups, FLOATING_BOOK_DEFAULT_SETTINGS.rememberGroups),
    };
}

/**
 * The cache of all world info data that was loaded from the backend.
 *
 * Calling `loadWorldInfo` will fill this cache and utilize this cache, so should be the preferred way to load any world info data.
 * Only use the cache directly if you need synchronous access.
 *
 * This will return a deep clone of the data, so no way to modify the data without actually saving it.
 * Should generally be only used for readonly access.
 *
 * @type {StructuredCloneMap<string,object>}
 * */
export const worldInfoCache = new StructuredCloneMap({ cloneOnGet: true, cloneOnSet: false });
const persistedWorldInfoCache = new StructuredCloneMap({ cloneOnGet: true, cloneOnSet: true });
const worldInfoSaveTokens = new Map();
const worldInfoVersions = new WeakMap();
const persistedWorldInfoVersions = new Map();
const pendingWorldInfoEdits = new Map();

function setPersistedWorldInfoSnapshot(name, data, version) {
    if (!name || !data) {
        return;
    }

    persistedWorldInfoCache.set(name, data);
    if (version) {
        worldInfoVersions.set(data, version);
        persistedWorldInfoVersions.set(name, version);
    } else {
        persistedWorldInfoVersions.delete(name);
    }
}

function clearPersistedWorldInfoSnapshot(name) {
    persistedWorldInfoCache.delete(name);
    persistedWorldInfoVersions.delete(name);
    pendingWorldInfoEdits.delete(name);
    worldInfoSaveTokens.delete(name);
}

function nextWorldInfoSaveToken(name) {
    const nextToken = (worldInfoSaveTokens.get(name) ?? 0) + 1;
    worldInfoSaveTokens.set(name, nextToken);
    return nextToken;
}

function rollbackWorldInfoCache(name, saveToken) {
    if (worldInfoSaveTokens.get(name) !== saveToken) {
        return;
    }

    if (persistedWorldInfoCache.has(name)) {
        worldInfoCache.set(name, persistedWorldInfoCache.get(name));
        return;
    }

    worldInfoCache.delete(name);
}

export function getForcedActivationEntriesSnapshot() {
    return Array.from(forcedActivationEntries.values()).map(entry => structuredClone(entry));
}

export function clearForcedActivationEntries() {
    forcedActivationEntries.clear();
}

export function getWorldInfoRegexScripts() {
    return structuredClone(getRegexScripts({ allowedOnly: true }).filter(script =>
        Array.isArray(script?.placement) && script.placement.includes(regex_placement.WORLD_INFO),
    ));
}

export function setWorldInfoSettings(settings, data) {
    if (settings.world_info_depth !== undefined)
        world_info_depth = Number(settings.world_info_depth);
    if (settings.world_info_min_activations !== undefined)
        world_info_min_activations = Number(settings.world_info_min_activations);
    if (settings.world_info_min_activations_depth_max !== undefined)
        world_info_min_activations_depth_max = Number(settings.world_info_min_activations_depth_max);
    if (settings.world_info_budget !== undefined)
        world_info_budget = Number(settings.world_info_budget);
    if (settings.world_info_include_names !== undefined)
        world_info_include_names = Boolean(settings.world_info_include_names);
    if (settings.world_info_recursive !== undefined)
        world_info_recursive = Boolean(settings.world_info_recursive);
    if (settings.world_info_overflow_alert !== undefined)
        world_info_overflow_alert = Boolean(settings.world_info_overflow_alert);
    if (settings.world_info_case_sensitive !== undefined)
        world_info_case_sensitive = Boolean(settings.world_info_case_sensitive);
    if (settings.world_info_match_whole_words !== undefined)
        world_info_match_whole_words = Boolean(settings.world_info_match_whole_words);
    if (settings.world_info_budget_cap !== undefined)
        world_info_budget_cap = Number(settings.world_info_budget_cap);
    if (settings.world_info_use_group_scoring !== undefined)
        world_info_use_group_scoring = Boolean(settings.world_info_use_group_scoring);
    if (settings.world_info_max_recursion_steps !== undefined)
        world_info_max_recursion_steps = Number(settings.world_info_max_recursion_steps);

    // Migrate old settings
    if (world_info_budget > 100) {
        world_info_budget = 25;
    }

    if (world_info_use_group_scoring === undefined) {
        world_info_use_group_scoring = false;
    }

    // Reset selected world from old string and delete old keys
    // TODO: Remove next release
    const existingWorldInfo = settings.world_info;
    if (typeof existingWorldInfo === 'string') {
        delete settings.world_info;
        selected_world_info = [existingWorldInfo];
    } else if (Array.isArray(existingWorldInfo)) {
        delete settings.world_info;
        selected_world_info = existingWorldInfo;
    }

    world_info = settings.world_info ?? {};

    $('#world_info_depth_counter').val(world_info_depth);
    $('#world_info_depth').val(world_info_depth);

    $('#world_info_min_activations_counter').val(world_info_min_activations);
    $('#world_info_min_activations').val(world_info_min_activations);

    $('#world_info_min_activations_depth_max_counter').val(world_info_min_activations_depth_max);
    $('#world_info_min_activations_depth_max').val(world_info_min_activations_depth_max);

    $('#world_info_budget_counter').val(world_info_budget);
    $('#world_info_budget').val(world_info_budget);

    $('#world_info_include_names').prop('checked', world_info_include_names);
    $('#world_info_recursive').prop('checked', world_info_recursive);
    $('#world_info_overflow_alert').prop('checked', world_info_overflow_alert);
    $('#world_info_case_sensitive').prop('checked', world_info_case_sensitive);
    $('#world_info_match_whole_words').prop('checked', world_info_match_whole_words);
    $('#world_info_use_group_scoring').prop('checked', world_info_use_group_scoring);

    $('#world_info_budget_cap').val(world_info_budget_cap);
    $('#world_info_budget_cap_counter').val(world_info_budget_cap);

    $('#world_info_max_recursion_steps').val(world_info_max_recursion_steps);
    $('#world_info_max_recursion_steps_counter').val(world_info_max_recursion_steps);

    setWorldInfoItems(normalizeWorldInfoItems(data));

    // Add to existing selected WI if it exists
    selected_world_info = normalizeArray(selected_world_info.concat(settings.world_info?.globalSelect?.filter(hasBoundWorldInfo) ?? []));
    reconcileStandaloneUniverses(data);

    refreshWorldInfoSelectors();

    $('#world_info_sort_order').val(getWorldInfoSortOrder(null, accountStorage.getItem(SORT_ORDER_KEY)));
    $('#world_info').trigger('change');
    $('#world_editor_select').trigger('change');
    initWorldInfoFloatingBook();

    eventSource.on(event_types.CHAT_CHANGED, async () => {
        const hasWorldInfo = hasBoundWorldInfo(chat_metadata[METADATA_KEY]);
        $('.chat_lorebook_button').toggleClass('world_set', hasWorldInfo);
        // Pre-cache the world info data for the chat for quicker first prompt generation
        await getSortedEntries();
    });

    eventSource.on(event_types.WORLDINFO_FORCE_ACTIVATE, (entries) => {
        for (const entry of entries) {
            if (!Object.hasOwn(entry, 'world') || !Object.hasOwn(entry, 'uid')) {
                console.error('[WI] WORLDINFO_FORCE_ACTIVATE requires all entries to have both world and uid fields, entry IGNORED', entry);
            } else {
                forcedActivationEntries.set(`${entry.world}.${entry.uid}`, entry);
                console.log('[WI] WORLDINFO_FORCE_ACTIVATE added entry', entry);
            }
        }
    });

    // Add slash commands
    registerWorldInfoSlashCommands();
}

/**
 * Reloads the editor with the specified world info file
 * @param {string} file - The file to load in the editor
 * @param {boolean} [loadIfNotSelected=false] - Indicates whether to load the file even if it's not currently selected
 */
export function reloadEditor(file, loadIfNotSelected = false) {
    if (pendingWorldInfoEdits.has(file)) return;
    const currentIndex = Number($('#world_editor_select').val());
    const selectedIndex = world_names.indexOf(file);
    if (selectedIndex !== -1 && (loadIfNotSelected || currentIndex === selectedIndex)) {
        $('#world_editor_select').val(selectedIndex).trigger('change');
    }
}

async function getWorldInfoReportSnapshot(messageId = null) {
    async function getPromptSnapshotData(promptSnapshotKey) {
        if (typeof promptSnapshotKey !== 'string' || !promptSnapshotKey) {
            return null;
        }

        try {
            return await fetchPromptInspectionSnapshot(promptSnapshotKey);
        } catch {
            return null;
        }
    }

    function getLegacyWorldInfoSnapshot(targetMessageId, report, summary, missingSnapshot = false) {
        return {
            messageId: targetMessageId,
            report: report || null,
            summary: summary || null,
            missingSnapshot,
        };
    }

    if (typeof messageId === 'number' && Number.isFinite(messageId) && messageId >= 0) {
        const message = chat[messageId];
        if (!message) {
            return getLegacyWorldInfoSnapshot(messageId, null, null);
        }

        const promptSnapshotKey = message.extra?.promptSnapshotKey;
        if (typeof promptSnapshotKey === 'string' && promptSnapshotKey) {
            const snapshot = await getPromptSnapshotData(promptSnapshotKey);
            if (snapshot) {
                return {
                    messageId,
                    report: snapshot?.worldInfoReport || snapshot?.worldInfo || null,
                    summary: snapshot?.worldInfoSummary || null,
                    missingSnapshot: false,
                };
            }

            return getLegacyWorldInfoSnapshot(messageId, null, null, true);
        }

        return getLegacyWorldInfoSnapshot(messageId, message.extra?.worldInfoReport, message.extra?.worldInfoSummary);
    }

    let missingSnapshot = false;

    for (let index = chat.length - 1; index >= 0; index--) {
        const promptSnapshotKey = chat[index]?.extra?.promptSnapshotKey;
        if (typeof promptSnapshotKey === 'string' && promptSnapshotKey) {
            const snapshot = await getPromptSnapshotData(promptSnapshotKey);
            if (snapshot) {
                return {
                    messageId: index,
                    report: snapshot?.worldInfoReport || snapshot?.worldInfo || null,
                    summary: snapshot?.worldInfoSummary || null,
                    missingSnapshot: false,
                };
            }

            missingSnapshot = true;
            continue;
        }

        const report = chat[index]?.extra?.worldInfoReport;
        const summary = chat[index]?.extra?.worldInfoSummary;
        if ((report && typeof report === 'object') || (summary && typeof summary === 'object')) {
            return getLegacyWorldInfoSnapshot(index, report, summary, missingSnapshot);
        }
    }

    return getLegacyWorldInfoSnapshot(null, chat_metadata.worldInfoReport, chat_metadata.worldInfoSummary, missingSnapshot);
}

async function getLatestWorldInfoReportSnapshot() {
    const latestMessageId = Array.isArray(chat) && chat.length > 0 ? chat.length - 1 : null;
    if (latestMessageId !== null) {
        const message = chat[latestMessageId];
        const promptSnapshotKey = message?.extra?.promptSnapshotKey;

        if (typeof promptSnapshotKey === 'string' && promptSnapshotKey) {
            try {
                const snapshot = await fetchPromptInspectionSnapshot(promptSnapshotKey);
                if (snapshot?.worldInfoReport || snapshot?.worldInfo || snapshot?.worldInfoSummary) {
                    return {
                        messageId: latestMessageId,
                        report: snapshot?.worldInfoReport || snapshot?.worldInfo || null,
                        summary: snapshot?.worldInfoSummary || null,
                        missingSnapshot: false,
                    };
                }
            } catch {
                // Fall through to the missing-snapshot state for snapshot-backed chats.
            }

            return {
                messageId: latestMessageId,
                report: null,
                summary: null,
                missingSnapshot: true,
            };
        }

        const report = message?.extra?.worldInfoReport;
        const summary = message?.extra?.worldInfoSummary;
        if ((report && typeof report === 'object') || (summary && typeof summary === 'object')) {
            return {
                messageId: latestMessageId,
                report: report || null,
                summary: summary || null,
                missingSnapshot: false,
            };
        }
    }

    return {
        messageId: latestMessageId,
        report: chat_metadata.worldInfoReport || null,
        summary: chat_metadata.worldInfoSummary || null,
        missingSnapshot: false,
    };
}

function getVisibleWorldInfoReportEntries(entries = []) {
    return entries.filter(entry => !entry?.hidden);
}

function humanizeWorldInfoReportValue(value) {
    const text = String(value ?? '').trim();
    if (!text) {
        return '';
    }

    return text.replace(/_/g, ' ');
}

function normalizeWorldInfoReportKeyword(value) {
    const text = String(value ?? '').trim().replace(/\s+/g, ' ');
    if (!text) {
        return '';
    }

    return text;
}

function getWorldInfoReportEntryLabel(entry) {
    const book = String(entry?.book ?? '').trim() || 'World Info';
    const uid = entry?.uid === null || entry?.uid === undefined ? '' : String(entry.uid).trim();
    const comment = String(entry?.displayName ?? entry?.comment ?? '').trim();

    if (uid) {
        return `${book}:${uid}${comment ? ` - ${comment}` : ''}`;
    }

    return `${book}${comment ? ` - ${comment}` : ''}`;
}

function getWorldInfoReportKeywords(entry) {
    const primary = normalizeWorldInfoReportKeyword(entry?.matchedPrimaryKey);
    const secondaries = Array.isArray(entry?.matchedSecondaryKeys)
        ? entry.matchedSecondaryKeys
            .map(normalizeWorldInfoReportKeyword)
            .filter(Boolean)
            .filter((keyword, index, array) => array.findIndex(item => item.localeCompare(keyword, undefined, { sensitivity: 'accent' }) === 0) === index)
        : [];

    return { primary, secondaries };
}

function getWorldInfoReportKeywordText(entry) {
    const { primary, secondaries } = getWorldInfoReportKeywords(entry);

    if (primary && secondaries.length) {
        return ` (${primary}, ${secondaries.join(', ')})`;
    }

    if (primary) {
        return ` (${primary})`;
    }

    if (secondaries.length) {
        return ` (${secondaries.join(', ')})`;
    }

    return ' (no keyword)';
}

function isWorldInfoReportConstantLike(entry) {
    return entry?.activationSource === 'constant' || entry?.activationSource === 'sticky';
}

function getFloatingBookStrategyType(entry) {
    if (entry?.constant === true || isWorldInfoReportConstantLike(entry)) {
        return 'constant';
    }

    if (entry?.vectorized === true || entry?.strategyType === 'vectored') {
        return 'vectorized';
    }

    return 'normal';
}

function getWorldInfoReportUniqueKeywordCount(entries = []) {
    const keywords = new Set();

    for (const entry of entries) {
        const { primary, secondaries } = getWorldInfoReportKeywords(entry);
        if (primary) {
            keywords.add(primary.toLocaleLowerCase());
        }

        for (const secondary of secondaries) {
            keywords.add(secondary.toLocaleLowerCase());
        }
    }

    return keywords.size;
}

function buildWorldInfoReportRounds(report, activeEntries) {
    const rounds = Array.isArray(report?.rounds)
        ? report.rounds.map((round, index) => ({
            loopNumber: Number(round?.roundIndex ?? 0) || index + 1,
            entries: getVisibleWorldInfoReportEntries(Array.isArray(round?.entries) ? round.entries.filter(entry => entry?.status === 'admitted') : []),
        })).filter(round => round.entries.length)
        : [];

    if (rounds.length) {
        return rounds;
    }

    if (activeEntries.length) {
        return [{ loopNumber: 1, entries: activeEntries }];
    }

    return [];
}

function getFloatingBookEntryPosition(entry) {
    const numericPosition = Number(entry?.position);
    if (Number.isFinite(numericPosition)) {
        return numericPosition;
    }

    const placement = String(entry?.placement || '').trim().toLowerCase();
    if (placement.startsWith('depth:')) {
        return world_info_position.atDepth;
    }

    switch (placement) {
        case 'before':
            return world_info_position.before;
        case 'after':
            return world_info_position.after;
        case 'example_top':
            return world_info_position.EMTop;
        case 'example_bottom':
            return world_info_position.EMBottom;
        default:
            return Number.MAX_SAFE_INTEGER;
    }
}

function getFloatingBookEntryDepth(entry) {
    const numericDepth = Number(entry?.depth);
    if (Number.isFinite(numericDepth)) {
        return numericDepth;
    }

    const placement = String(entry?.placement || '').trim().toLowerCase();
    if (placement.startsWith('depth:')) {
        const depth = Number(placement.slice('depth:'.length));
        return Number.isFinite(depth) ? depth : null;
    }

    return null;
}

function isFloatingBookDepthPosition(position) {
    return [world_info_position.ANBottom, world_info_position.ANTop, world_info_position.atDepth].includes(position);
}

function getFloatingBookPlacementLabel(entry) {
    if (entry?.activationOnly || entry?.notInsertedReason === 'activation_only' || entry?.inserted === false) {
        return 'Activation only (not inserted)';
    }

    const position = getFloatingBookEntryPosition(entry);
    const depth = getFloatingBookEntryDepth(entry);

    switch (position) {
        case world_info_position.before:
            return 'Before character';
        case world_info_position.after:
            return 'After character';
        case world_info_position.ANTop:
            return 'Author note top';
        case world_info_position.ANBottom:
            return 'Author note bottom';
        case world_info_position.atDepth:
            return Number.isFinite(depth) ? `Depth ${depth}` : 'Depth';
        case world_info_position.EMTop:
            return 'Example top';
        case world_info_position.EMBottom:
            return 'Example bottom';
        default:
            return humanizeWorldInfoReportValue(entry?.placement || 'Prompt');
    }
}

function getFloatingBookEntryTitle(entry) {
    if (entry?.hidden) {
        return '(hidden entry)';
    }

    const uid = entry?.uid === null || entry?.uid === undefined ? '' : String(entry.uid).trim();
    const comment = String(entry?.displayName ?? entry?.comment ?? '').trim();

    if (uid && comment) {
        return `${uid} - ${comment}`;
    }

    if (comment) {
        return comment;
    }

    if (uid) {
        return uid;
    }

    return 'Entry';
}

function compareFloatingBookEntries(a, b) {
    const aRound = Number(a?.roundIndex ?? 0) || 0;
    const bRound = Number(b?.roundIndex ?? 0) || 0;
    if (aRound !== bRound) {
        return aRound - bRound;
    }

    const aPosition = getFloatingBookEntryPosition(a);
    const bPosition = getFloatingBookEntryPosition(b);
    const aIsDepth = isFloatingBookDepthPosition(aPosition);
    const bIsDepth = isFloatingBookDepthPosition(bPosition);

    if (!aIsDepth && !bIsDepth && aPosition !== bPosition) {
        return aPosition - bPosition;
    }

    if (aIsDepth && !bIsDepth) {
        return 1;
    }

    if (!aIsDepth && bIsDepth) {
        return -1;
    }

    const aDepth = Number(getFloatingBookEntryDepth(a) ?? Number.MAX_SAFE_INTEGER);
    const bDepth = Number(getFloatingBookEntryDepth(b) ?? Number.MAX_SAFE_INTEGER);
    if (aDepth !== bDepth) {
        return bDepth - aDepth;
    }

    const aOrder = Number(entryHasOrder(a) ? a.order : Number.MAX_SAFE_INTEGER);
    const bOrder = Number(entryHasOrder(b) ? b.order : Number.MAX_SAFE_INTEGER);
    if (aOrder !== bOrder) {
        return aOrder - bOrder;
    }

    const aTitle = getFloatingBookEntryTitle(a).toLocaleLowerCase();
    const bTitle = getFloatingBookEntryTitle(b).toLocaleLowerCase();
    return aTitle.localeCompare(bTitle);
}

function entryHasOrder(entry) {
    const order = Number(entry?.order);
    return Number.isFinite(order);
}

function compareFloatingBookEntriesAlphabetically(a, b) {
    return getFloatingBookEntryTitle(a)
        .toLocaleLowerCase()
        .localeCompare(getFloatingBookEntryTitle(b).toLocaleLowerCase());
}

function getFloatingBookChatMessages() {
    return Array.isArray(chat)
        ? chat.filter(item => typeof item?.mes === 'string' && item.mes.trim().length > 0)
        : [];
}

function buildFloatingBookChatSummary(messages) {
    const text = messages
        .map(item => String(item?.mes || ''))
        .map(item => item.replace(/```.+?```/gs, '').replace(/<[^>]+?>/g, '').trim())
        .filter(Boolean)
        .join('\n');

    if (!text) {
        return '';
    }

    const sentences = typeof Intl?.Segmenter === 'function'
        ? [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)]
            .map(segment => segment.segment.trim())
            .filter(Boolean)
        : text.split(/(?<=[.!?])\s+/).map(segment => segment.trim()).filter(Boolean);

    if (sentences.length <= 1) {
        return sentences[0] || text.slice(0, 180);
    }

    return `${sentences[0]} ... ${sentences.at(-1)}`;
}

function appendFloatingBookChatRows(entries) {
    const rows = entries.slice();
    const currentChat = getFloatingBookChatMessages();

    if (!currentChat.length) {
        return rows;
    }

    let currentDepth = currentChat.length - 1;
    let dumpedBeforeChat = false;

    for (let index = rows.length - 1; index >= -1; index--) {
        const row = rows[index];
        const rowPosition = row?.type === 'entry' ? row.position : null;
        const rowIsDepth = row?.type === 'entry' && isFloatingBookDepthPosition(rowPosition) && Number.isFinite(row.depth);

        if ((index < 0 && currentDepth >= 0) || (index >= 0 && !rowIsDepth)) {
            if (dumpedBeforeChat || currentDepth < 0) {
                continue;
            }

            const messageSlice = currentChat.slice(0, currentDepth + 1);
            rows.splice(index + 1, 0, {
                type: 'chat',
                count: messageSlice.length,
                from: 0,
                to: currentDepth,
                summary: buildFloatingBookChatSummary(messageSlice),
            });
            currentDepth = -1;
            dumpedBeforeChat = true;
            continue;
        }

        const nextDepth = Math.max(-1, currentChat.length - row.depth - 1);
        if (nextDepth >= currentDepth || nextDepth === currentDepth) {
            continue;
        }

        const messageSlice = currentChat.slice(nextDepth + 1, currentDepth + 1);
        if (!messageSlice.length) {
            currentDepth = nextDepth;
            continue;
        }

        rows.splice(index + 1, 0, {
            type: 'chat',
            count: messageSlice.length,
            from: nextDepth + 1,
            to: currentDepth,
            summary: buildFloatingBookChatSummary(messageSlice),
        });
        currentDepth = nextDepth;
    }

    return rows;
}

function buildFloatingBookEntryRows(snapshot, settings) {
    const reportEntries = Array.isArray(snapshot?.report?.activatedEntries)
        ? snapshot.report.activatedEntries.filter(entry => entry?.status === 'admitted')
        : Array.isArray(snapshot?.summary?.activeEntries)
            ? snapshot.summary.activeEntries
            : [];

    const rows = reportEntries.map(entry => {
        const hidden = Boolean(entry?.hidden);
        return {
            type: 'entry',
            hidden,
            uid: hidden ? null : entry?.uid,
            title: getFloatingBookEntryTitle(entry),
            strategyType: hidden ? '' : getFloatingBookStrategyType(entry),
            keywordText: hidden ? '' : getWorldInfoReportKeywordText(entry).replace(/^\s*/, ''),
            book: String(entry?.book || '').trim(),
            lorebookSource: hidden ? '' : String(entry?.lorebookSource || '').trim(),
            lorebookPriority: hidden ? null : entry?.lorebookPriority,
            groupName: String(entry?.book || '').trim() || FLOATING_BOOK_HIDDEN_GROUP_NAME,
            placementLabel: hidden ? '' : getFloatingBookPlacementLabel(entry),
            position: hidden ? Number.MAX_SAFE_INTEGER : getFloatingBookEntryPosition(entry),
            depth: hidden ? null : getFloatingBookEntryDepth(entry),
            order: hidden || !entryHasOrder(entry) ? null : Number(entry.order),
            roundIndex: Number(entry?.roundIndex ?? 0) || 0,
            tokens: hidden ? 0 : (Number(entry?.tokens ?? 0) || 0),
            constant: hidden ? false : isWorldInfoReportConstantLike(entry),
        };
    });

    rows.sort(settings.order ? compareFloatingBookEntries : compareFloatingBookEntriesAlphabetically);
    return rows;
}

function getFloatingBookHiddenBookNames(rows) {
    return new Set(rows
        .filter(row => row.hidden)
        .map(row => row.groupName)
        .filter(Boolean));
}

function createFloatingBookHiddenPlaceholder(bookName = '') {
    return {
        type: 'entry',
        hidden: true,
        title: bookName ? `${bookName}: (hidden entries)` : '(hidden entries)',
        strategyType: '',
        keywordText: '',
        placementLabel: '',
        order: null,
        tokens: 0,
        constant: false,
    };
}

function collapseFloatingBookHiddenRows(rows) {
    const displayRows = [];
    const hiddenBookNames = new Set();

    for (const row of rows) {
        if (!row.hidden) {
            displayRows.push(row);
            continue;
        }

        if (!hiddenBookNames.has(row.groupName)) {
            hiddenBookNames.add(row.groupName);
            displayRows.push(createFloatingBookHiddenPlaceholder(row.groupName));
        }
    }

    return displayRows;
}

function buildFloatingBookPanelModel(snapshot, settings) {
    const entryRows = buildFloatingBookEntryRows(snapshot, settings);
    const hiddenCount = entryRows.filter(row => row.hidden).length;
    const visibleCount = entryRows.length - hiddenCount;
    const hiddenBookCount = getFloatingBookHiddenBookNames(entryRows).size;
    const activeEntriesCount = Number(snapshot?.summary?.activeEntriesCount);
    const visibleTokens = entryRows.reduce((sum, row) => sum + (row.hidden ? 0 : row.tokens), 0);
    const summaryTokens = Number(snapshot?.summary?.totalTokens ?? 0) || 0;
    const totalTokens = hiddenCount > 0 ? visibleTokens : (summaryTokens || visibleTokens);
    const totalCount = hiddenCount > 0
        ? visibleCount + hiddenBookCount
        : Number.isFinite(activeEntriesCount) ? activeEntriesCount : entryRows.length;
    const overflowed = Boolean(snapshot?.summary?.overflowed ?? snapshot?.report?.overflowed);

    if (!entryRows.length) {
        return {
            totalCount,
            hiddenCount,
            hiddenBookCount,
            visibleCount,
            totalTokens,
            overflowed,
            groups: [],
            rows: [],
        };
    }

    if (settings.group) {
        const grouped = new Map();
        for (const row of entryRows) {
            if (!grouped.has(row.groupName)) {
                grouped.set(row.groupName, []);
            }
            grouped.get(row.groupName).push(row);
        }

        const groups = [...grouped.entries()]
            .map(([name, rows]) => ({
                name,
                lorebookSource: rows.find(row => !row.hidden)?.lorebookSource || '',
                lorebookPriority: rows.find(row => !row.hidden)?.lorebookPriority ?? null,
                rows,
                count: rows.filter(row => row.type === 'entry').length,
                tokens: rows.reduce((sum, row) => sum + (row.hidden ? 0 : row.tokens), 0),
            }))
            .sort((a, b) => a.name.toLocaleLowerCase().localeCompare(b.name.toLocaleLowerCase()));

        return {
            totalCount,
            hiddenCount,
            hiddenBookCount,
            visibleCount,
            totalTokens,
            overflowed,
            groups,
            rows: [],
        };
    }

    return {
        totalCount,
        hiddenCount,
        hiddenBookCount,
        visibleCount,
        totalTokens,
        overflowed,
        groups: [],
        rows: collapseFloatingBookHiddenRows(settings.order && settings.messages ? appendFloatingBookChatRows(entryRows) : entryRows),
    };
}

function createWorldInfoFloatingBookController() {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'wi-floating-book-trigger fa-solid fa-book-atlas';
    trigger.title = translate('Active World Info');
    trigger.setAttribute('aria-label', translate('Active World Info'));

    const panel = document.createElement('div');
    panel.className = 'wi-floating-book-panel';

    const configPanel = document.createElement('div');
    configPanel.className = 'wi-floating-book-panel wi-floating-book-config';

    document.body.append(trigger, panel, configPanel);

    const controller = {
        trigger,
        panel,
        configPanel,
        settings: getFloatingBookSettings(),
        groupStates: readFloatingBookGroupStates(),
        lastBadgeSignature: '',
        refreshToken: 0,
        enabled: isWorldInfoFloatingBookEnabled(),
        dragging: false,
        movedEnough: false,
        suppressNextClick: false,
        dragStartX: 0,
        dragStartY: 0,
        baseLeft: 0,
        baseTop: 0,
        scheduleRefresh: debounce(() => controller.refresh(), 50),
        isOpen(element) {
            return element.classList.contains('wi-floating-book-panel-visible');
        },
        setOpen(element, open) {
            element.classList.toggle('wi-floating-book-panel-visible', open);
            if (open) {
                controller.placePanel(element);
            }
        },
        closePanels() {
            controller.setOpen(panel, false);
            controller.setOpen(configPanel, false);
        },
        setEnabled(enabled) {
            controller.enabled = enabled;
            trigger.hidden = !enabled;
            if (!enabled) {
                controller.closePanels();
                return;
            }

            controller.applySavedPosition();
            controller.scheduleRefresh();
        },
        togglePanel() {
            if (!controller.enabled) {
                return;
            }
            const nextOpen = !controller.isOpen(panel);
            controller.setOpen(configPanel, false);
            controller.setOpen(panel, nextOpen);
        },
        toggleConfigPanel() {
            if (!controller.enabled) {
                return;
            }
            const nextOpen = !controller.isOpen(configPanel);
            controller.setOpen(panel, false);
            controller.setOpen(configPanel, nextOpen);
        },
        updateSetting(key, value) {
            controller.settings[key] = value;
            writeFloatingBookBool(FLOATING_BOOK_STORAGE_KEYS[key], value);
            controller.renderConfigPanel();
            controller.scheduleRefresh();
        },
        resetPosition() {
            clearFloatingBookPosition();
            trigger.style.left = '';
            trigger.style.top = '';
            trigger.style.right = '';
            trigger.style.bottom = '';
            controller.ensurePanelsVisible();
        },
        centerPosition() {
            const left = (window.innerWidth - trigger.offsetWidth) / 2;
            const top = (window.innerHeight - trigger.offsetHeight) / 2;
            const nextPosition = controller.clampPosition(left, top);
            trigger.style.left = `${nextPosition.left}px`;
            trigger.style.top = `${nextPosition.top}px`;
            trigger.style.right = 'auto';
            trigger.style.bottom = 'auto';
            writeFloatingBookPosition(nextPosition);
            controller.ensurePanelsVisible();
        },
        clampPosition(left, top) {
            const maxLeft = Math.max(0, window.innerWidth - trigger.offsetWidth);
            const maxTop = Math.max(0, window.innerHeight - trigger.offsetHeight);
            return {
                left: Math.max(0, Math.min(left, maxLeft)),
                top: Math.max(0, Math.min(top, maxTop)),
            };
        },
        applySavedPosition() {
            const saved = readFloatingBookPosition();
            if (!saved) {
                return;
            }

            const clamped = controller.clampPosition(saved.left, saved.top);
            trigger.style.left = `${clamped.left}px`;
            trigger.style.top = `${clamped.top}px`;
            trigger.style.right = 'auto';
            trigger.style.bottom = 'auto';
            if (clamped.left !== saved.left || clamped.top !== saved.top) {
                writeFloatingBookPosition(clamped);
            }
        },
        placePanel(targetPanel) {
            if (!controller.isOpen(targetPanel)) {
                return;
            }

            const previousVisibility = targetPanel.style.visibility;
            const previousDisplay = targetPanel.style.display;
            targetPanel.style.visibility = 'hidden';
            targetPanel.style.display = 'flex';

            const triggerRect = trigger.getBoundingClientRect();
            const availableLeft = Math.max(0, triggerRect.left - FLOATING_BOOK_PANEL_GAP);
            const availableRight = Math.max(0, window.innerWidth - triggerRect.right - FLOATING_BOOK_PANEL_GAP);
            const isMobile = window.matchMedia(FLOATING_BOOK_MOBILE_MEDIA).matches;
            const minWidth = isMobile
                ? 0
                : window.innerWidth * FLOATING_BOOK_DESKTOP_MIN_WIDTH_RATIO;
            const minReadableWidth = isMobile
                ? Math.min(300, Math.max(0, window.innerWidth - 20))
                : minWidth;
            const opensLeft = availableRight < minReadableWidth && availableLeft > availableRight;
            const availableWidth = opensLeft ? availableLeft : availableRight;
            const maxWidth = Math.max(minWidth, availableWidth);

            targetPanel.style.minWidth = `${Math.round(minWidth)}px`;
            targetPanel.style.maxWidth = `${Math.max(0, Math.round(maxWidth))}px`;

            const panelWidth = targetPanel.offsetWidth || 320;
            const panelHeight = targetPanel.offsetHeight || 240;

            const left = opensLeft
                ? triggerRect.left - panelWidth - FLOATING_BOOK_PANEL_GAP
                : triggerRect.right + FLOATING_BOOK_PANEL_GAP;

            let top = triggerRect.top;
            if (top + panelHeight > window.innerHeight - 4) {
                top = Math.max(4, window.innerHeight - panelHeight - 4);
            }

            top = Math.max(4, Math.min(top, Math.max(4, window.innerHeight - panelHeight - 4)));

            targetPanel.style.left = `${left}px`;
            targetPanel.style.top = `${top}px`;
            targetPanel.style.right = 'auto';
            targetPanel.style.bottom = 'auto';
            targetPanel.style.visibility = previousVisibility;
            targetPanel.style.display = previousDisplay;
        },
        ensurePanelsVisible() {
            controller.placePanel(panel);
            controller.placePanel(configPanel);
        },
        updateBadge(count, signature) {
            trigger.dataset.count = String(count);
            trigger.classList.toggle('wi-floating-book-trigger-empty', count <= 0);
            if (controller.lastBadgeSignature && controller.lastBadgeSignature !== signature) {
                trigger.classList.remove('wi-floating-book-trigger-bounce');
                void trigger.offsetWidth;
                trigger.classList.add('wi-floating-book-trigger-bounce');
                setTimeout(() => trigger.classList.remove('wi-floating-book-trigger-bounce'), FLOATING_BOOK_BADGE_ANIMATION_MS);
            }
            controller.lastBadgeSignature = signature;
        },
        createEntryRow(row) {
            const canOpen = !row.hidden && Boolean(row.book) && Number.isSafeInteger(row.uid) && row.uid >= 0;
            const element = document.createElement(canOpen ? 'button' : 'div');
            element.className = 'wi-floating-book-entry';
            if (canOpen) {
                element.type = 'button';
                element.title = translate('Open lorebook entry');
                element.addEventListener('click', () => openWorldInfoEditor(row.book, row.uid));
            }
            if (row.hidden) {
                element.classList.add('wi-floating-book-entry-hidden');
            }
            if (row.constant) {
                element.classList.add('wi-floating-book-entry-constant');
            }

            const header = document.createElement('span');
            header.className = 'wi-floating-book-entry-header';

            const strategy = document.createElement('span');
            strategy.className = 'wi-floating-book-entry-strategy';
            if (!row.hidden) {
                strategy.classList.add(`wi-floating-book-entry-strategy-${row.strategyType || 'normal'}`);
                const isVectorized = row.strategyType === 'vectorized' || row.strategyType === 'vectored';
                strategy.textContent = row.strategyType === 'constant'
                    ? '🔵'
                    : isVectorized
                        ? '🔗'
                        : '🟢';
            }
            header.append(strategy);

            const title = document.createElement('span');
            title.className = 'wi-floating-book-entry-title';
            title.textContent = row.keywordText ? `${row.title} ${row.keywordText}` : row.title;
            header.append(title);
            element.append(header);

            return element;
        },
        createChatRow(row) {
            const element = document.createElement('div');
            element.className = 'wi-floating-book-chat-row';

            const title = document.createElement('div');
            title.className = 'wi-floating-book-chat-title';
            title.textContent = t`Messages ${row.from + 1}-${row.to + 1}`;
            element.append(title);

            const meta = document.createElement('div');
            meta.className = 'wi-floating-book-chat-meta';
            meta.textContent = t`${row.count} message${row.count === 1 ? '' : 's'}`;
            element.append(meta);

            if (row.summary) {
                const summary = document.createElement('div');
                summary.className = 'wi-floating-book-chat-preview';
                summary.textContent = row.summary;
                element.append(summary);
            }

            return element;
        },
        renderPanel(model) {
            panel.replaceChildren();

            const summary = document.createElement('div');
            summary.className = 'wi-floating-book-summary';
            const summaryParts = [`Active entries: ${model.totalCount}`];
            if (model.totalTokens > 0) {
                summaryParts.push(`Tokens: ${model.totalTokens}`);
            }
            if (model.overflowed) {
                summaryParts.push('Overflowed');
            }
            summary.textContent = summaryParts.join(' • ');
            panel.append(summary);

            if (!model.totalCount) {
                const empty = document.createElement('div');
                empty.className = 'wi-floating-book-empty';
                empty.textContent = translate('No active entries');
                panel.append(empty);
                return;
            }

            if (controller.settings.group) {
                for (const group of model.groups) {
                    const drawer = document.createElement('details');
                    drawer.className = 'wi-floating-book-group';
                    bindFloatingBookGroupState(drawer, group.name, controller);

                    const title = document.createElement('summary');
                    title.className = 'wi-floating-book-group-title';
                    const label = document.createElement('span');
                    label.className = 'wi-floating-book-group-label';
                    const name = document.createElement('span');
                    name.className = 'wi-floating-book-group-name';
                    name.textContent = group.name;
                    label.append(name);

                    const sourcePresentation = getFloatingLorebookSourcePresentation(group.lorebookSource, group.lorebookPriority);
                    const sourceLabel = getFloatingBookLorebookSourceLabel(group.lorebookSource);
                    if (sourcePresentation && sourceLabel) {
                        const source = document.createElement('i');
                        const sourceDescription = `${sourcePresentation.priority} - ${sourceLabel}`;
                        source.className = `wi-floating-book-group-source fa-solid ${sourcePresentation.iconClass} ${sourcePresentation.priorityClass}`;
                        source.title = sourceDescription;
                        source.setAttribute('role', 'img');
                        source.setAttribute('aria-label', sourceDescription);
                        label.append(source);
                    }

                    if (group.tokens > 0) {
                        const tokens = document.createElement('small');
                        tokens.className = 'wi-floating-book-group-tokens';
                        tokens.title = t`${group.tokens} tokens`;
                        tokens.textContent = t`${group.tokens}t`;
                        label.append(tokens);
                    }
                    title.append(label);

                    const toggle = document.createElement('span');
                    toggle.className = 'wi-floating-book-group-toggle';
                    toggle.setAttribute('aria-hidden', 'true');
                    toggle.textContent = '▾';
                    title.append(toggle);
                    drawer.append(title);

                    const visibleRows = group.rows.filter(row => !row.hidden);
                    const hiddenRows = group.rows.filter(row => row.hidden);

                    for (const row of visibleRows) {
                        drawer.append(controller.createEntryRow(row));
                    }

                    if (hiddenRows.length > 0) {
                        drawer.append(controller.createEntryRow(createFloatingBookHiddenPlaceholder()));
                    }
                    panel.append(drawer);
                }
                return;
            }

            for (const row of model.rows) {
                panel.append(row.type === 'chat' ? controller.createChatRow(row) : controller.createEntryRow(row));
            }
        },
        renderConfigPanel() {
            configPanel.replaceChildren();

            const options = [
                { key: 'group', label: 'Group by book' },
                { key: 'order', label: 'Show in order' },
                { key: 'messages', label: 'Show message separators' },
                { key: 'drag', label: 'Enable drag to move' },
                { key: 'rememberGroups', label: translate('Remember lorebook group state') },
            ];

            for (const option of options) {
                const label = document.createElement('label');
                label.className = 'wi-floating-book-config-row';

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = Boolean(controller.settings[option.key]);
                checkbox.addEventListener('change', () => controller.updateSetting(option.key, checkbox.checked));
                label.append(checkbox);

                const text = document.createElement('span');
                text.textContent = option.label;
                label.append(text);

                configPanel.append(label);
            }

            const reset = document.createElement('button');
            reset.type = 'button';
            reset.className = 'wi-floating-book-reset menu_button';
            reset.textContent = translate('Reset position');
            reset.addEventListener('click', () => controller.resetPosition());
            configPanel.append(reset);
        },
        async refresh() {
            if (!isWorldInfoFloatingBookEnabled()) {
                controller.setEnabled(false);
                return;
            }

            controller.enabled = true;
            trigger.hidden = false;
            const refreshToken = ++controller.refreshToken;
            const snapshot = await getLatestWorldInfoReportSnapshot();
            if (refreshToken !== controller.refreshToken) {
                return;
            }

            const model = buildFloatingBookPanelModel(snapshot, controller.settings);
            controller.renderPanel(model);
            controller.updateBadge(model.totalCount, JSON.stringify({
                totalCount: model.totalCount,
                hiddenBookCount: model.hiddenBookCount,
                rows: controller.settings.group
                    ? model.groups.map(group => [group.name, group.lorebookSource, group.lorebookPriority, group.rows.filter(row => !row.hidden).map(row => row.title), group.rows.some(row => row.hidden) ? 'hidden' : ''])
                    : model.rows.map(row => row.type === 'chat' ? `chat:${row.from}-${row.to}` : row.title),
            }));
            controller.ensurePanelsVisible();
        },
    };

    trigger.addEventListener('click', (event) => {
        if (controller.suppressNextClick) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }

        controller.togglePanel();
    });

    trigger.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        controller.toggleConfigPanel();
    });

    trigger.addEventListener('pointerdown', (event) => {
        if (!controller.settings.drag) {
            return;
        }

        if (event.button !== 0 && event.pointerType !== 'touch') {
            return;
        }

        const rect = trigger.getBoundingClientRect();
        controller.dragging = true;
        controller.movedEnough = false;
        controller.dragStartX = event.clientX;
        controller.dragStartY = event.clientY;
        controller.baseLeft = rect.left;
        controller.baseTop = rect.top;
        trigger.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    });

    window.addEventListener('pointermove', (event) => {
        if (!controller.dragging) {
            return;
        }

        const dx = event.clientX - controller.dragStartX;
        const dy = event.clientY - controller.dragStartY;
        if (!controller.movedEnough && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
            controller.movedEnough = true;
        }

        const nextPosition = controller.clampPosition(controller.baseLeft + dx, controller.baseTop + dy);
        trigger.style.left = `${nextPosition.left}px`;
        trigger.style.top = `${nextPosition.top}px`;
        trigger.style.right = 'auto';
        trigger.style.bottom = 'auto';
        controller.ensurePanelsVisible();
    });

    const endDrag = (event) => {
        if (!controller.dragging) {
            return;
        }

        controller.dragging = false;
        trigger.releasePointerCapture?.(event?.pointerId);
        if (controller.movedEnough) {
            const rect = trigger.getBoundingClientRect();
            writeFloatingBookPosition({ left: rect.left, top: rect.top });
            controller.suppressNextClick = true;
            setTimeout(() => {
                controller.suppressNextClick = false;
            }, FLOATING_BOOK_TRIGGER_CLICK_SUPPRESS_MS);
        }

        controller.ensurePanelsVisible();
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', () => {
        controller.applySavedPosition();
        controller.ensurePanelsVisible();
    });

    controller.renderConfigPanel();
    controller.applySavedPosition();
    controller.setEnabled(isWorldInfoFloatingBookEnabled());

    const refreshEvents = [
        event_types.CHAT_CHANGED,
        event_types.MESSAGE_RECEIVED,
        event_types.MESSAGE_UPDATED,
        event_types.CHARACTER_MESSAGE_RENDERED,
        event_types.MESSAGE_SWIPED,
        event_types.MESSAGE_DELETED,
        event_types.MESSAGE_SWIPE_DELETED,
        event_types.GENERATION_ENDED,
        event_types.WORLDINFO_UPDATED,
        event_types.WORLDINFO_SETTINGS_UPDATED,
    ];

    for (const eventType of refreshEvents) {
        eventSource.on(eventType, () => controller.scheduleRefresh());
    }

    eventSource.on(event_types.FLOATING_BUTTONS_UPDATED, () => {
        controller.setEnabled(isWorldInfoFloatingBookEnabled());
    });

    return controller;
}

function initWorldInfoFloatingBook() {
    if (!worldInfoFloatingBookController) {
        worldInfoFloatingBookController = createWorldInfoFloatingBookController();
    } else {
        worldInfoFloatingBookController.settings = getFloatingBookSettings();
        worldInfoFloatingBookController.renderConfigPanel();
        worldInfoFloatingBookController.scheduleRefresh();
    }

    return worldInfoFloatingBookController;
}

async function showWorldInfoReportPopup(messageId = null) {
    let snapshot;
    try {
        snapshot = await getWorldInfoReportSnapshot(messageId);
    } catch (error) {
        console.error('Failed to fetch world info report snapshot', error);
        toastr.info(t`The World Info snapshot is no longer available.`);
        return '';
    }
    const report = snapshot?.report;
    const summary = snapshot?.summary;

    if ((!report || typeof report !== 'object') && (!summary || typeof summary !== 'object')) {
        if (snapshot?.missingSnapshot) {
            toastr.info(t`The World Info snapshot is no longer available.`);
            return '';
        }
        toastr.info(t`No World Info report is available for this chat yet.`);
        return '';
    }

    const activeEntries = Array.isArray(summary?.activeEntries)
        ? summary.activeEntries
        : Array.isArray(report?.activatedEntries)
            ? report.activatedEntries.filter(entry => entry?.status === 'admitted')
            : [];
    const visibleActiveEntries = getVisibleWorldInfoReportEntries(activeEntries);
    const rounds = buildWorldInfoReportRounds(report, visibleActiveEntries);
    const uniqueKeywordCount = getWorldInfoReportUniqueKeywordCount(visibleActiveEntries);

    const container = document.createElement('div');
    container.classList.add('wi-report-keyword-container');

    const title = document.createElement('div');
    title.classList.add('wi-report-keyword-title');
    title.textContent = translate('World Info Keyword Report');
    container.append(title);

    const summaryLine = document.createElement('div');
    summaryLine.classList.add('wi-report-keyword-summary');
    summaryLine.textContent = visibleActiveEntries.length
        ? `Entries added to WI: ${visibleActiveEntries.length} • Unique keywords: ${uniqueKeywordCount}`
        : 'No activation events captured yet.';
    container.append(summaryLine);

    if (rounds.length) {
        const loopSummary = document.createElement('div');
        loopSummary.classList.add('wi-report-keyword-summary');
        loopSummary.textContent = rounds
            .map(round => `Loop ${round.loopNumber}: ${round.entries.length} entries`)
            .join(' • ');
        container.append(loopSummary);
    }

    for (const round of rounds) {
        const subtitle = document.createElement('div');
        subtitle.classList.add('wi-report-keyword-subtitle');
        subtitle.textContent = t`Loop ${round.loopNumber}`;
        container.append(subtitle);

        const list = document.createElement('ul');
        list.classList.add('wi-report-keyword-list');

        for (const entry of round.entries) {
            const listItem = document.createElement('li');
            listItem.textContent = getWorldInfoReportEntryLabel(entry);
            if (entry?.activationOnly || entry?.notInsertedReason === 'activation_only' || entry?.inserted === false) {
                listItem.textContent += ' - activation-only, not inserted';
            }

            if (isWorldInfoReportConstantLike(entry)) {
                listItem.classList.add('wi-report-keyword-entry--constant');
            }

            const keywordSpan = document.createElement('span');
            keywordSpan.classList.add('wi-report-keyword-text');
            keywordSpan.textContent = getWorldInfoReportKeywordText(entry);
            listItem.append(keywordSpan);
            list.append(listItem);
        }

        container.append(list);
    }

    const popup = new Popup(container, POPUP_TYPE.TEXT, '', {
        allowVerticalScrolling: true,
        okButton: translate('Close'),
        wide: true,
        large: true,
        leftAlign: true,
        animation: 'fast',
    });
    await popup.show();
    return '';
}

//MARK: regWISlashCommands
function registerWorldInfoSlashCommands() {
    /**
     * Gets a *rough* approximation of the current chat context.
     * Normally, it is provided externally by the prompt builder.
     * Don't use for anything critical!
     * @returns {string[]}
     */
    function getScanningChat() {
        return getContext().chat.filter(x => !x.is_system).map(x => x.mes);
    }

    async function getEntriesFromFile(file) {
        if (!file || !world_names.includes(file)) {
            return '';
        }

        const data = await loadWorldInfo(file);

        if (!data || !('entries' in data)) {
            toastr.warning(t`World Info file has an invalid format`);
            return '';
        }

        const entries = Object.values(data.entries);

        if (!entries || entries.length === 0) {
            toastr.warning(t`World Info file has no entries`);
            return '';
        }

        return entries;
    }

    async function showWorldInfoReportCallback(_args, value) {
        const parsedMessageId = value === undefined || value === null || value === ''
            ? null
            : Number(value);
        const messageId = Number.isFinite(parsedMessageId) ? parsedMessageId : null;
        return showWorldInfoReportPopup(messageId);
    }

    function centerFloatingBookCallback() {
        initWorldInfoFloatingBook().centerPosition();
        toastr.info(t`World Info floating book centered.`);
        return '';
    }

    /**
     * Gets the name of the persona-bound lorebook.
     * @param {import('./slash-commands/SlashCommand.js').NamedArguments} args Named arguments
     * @param {string} _unnamedArg not used
     * @returns {Promise<string>} The name of the persona-bound lorebook
     */
    async function getPersonaBookCallback({ name, create }, _unnamedArg) {
        let bookName = power_user.persona_description_lorebook || '';
        if (bookName) {
            return bookName;
        }

        if (isTrueBoolean(String(create))) {
            const newName = await createWorldWithName(name, `Persona Book ${name1}`.replace(/[^a-z0-9 -]/gi, '_').replace(/_{2,}/g, '_').substring(0, 64));
            power_user.persona_description_lorebook = newName;
            setPersonaDescription();
            saveSettingsDebounced();
            return newName;
        }

        return '';
    }

    /**
     * Gets the name of the character-bound lorebook.
     * @param {import('./slash-commands/SlashCommand.js').NamedArguments} args Named arguments
     * @param {string} characterIdentifier Character name
     * @returns {Promise<string>} The name of the character-bound lorebook, a JSON string of the character's lorebooks, or an empty string
     */
    async function getCharBookCallback({ type, name, create }, characterIdentifier) {
        const context = getContext();
        if (context.groupId && !characterIdentifier) throw new Error('This command is not available in groups without providing a character name');
        type = String(type ?? '').trim().toLowerCase() || 'primary';
        characterIdentifier = String(characterIdentifier ?? '') || context.characters[context.characterId]?.avatar || null;
        const character = findChar({ name: characterIdentifier });
        if (!character) {
            toastr.error(t`Character not found.`);
            return '';
        }
        const books = [];
        if (type === 'all' || type === 'primary' && character.data?.extensions?.world) {
            books.push(character.data.extensions.world);
        }
        if (type === 'all' || type === 'additional') {
            const fileName = getCharaFilename(context.characters.indexOf(character));
            books.push(...getCharacterExtraBooks(fileName).filter(onlyUnique).filter(Boolean));
        }

        if (isTrueBoolean(String(create)) && books.length === 0) {
            const newName = await createWorldWithName(name, `Character Book ${character.name}`.replace(/[^a-z0-9 -]/gi, '_').replace(/_{2,}/g, '_').substring(0, 64));
            // Also assign the book now - additional if requested, otherwise as primary
            if (type === 'additional') {
                await charUpdateAddAuxWorld(character.avatar, newName);
            }
            else {
                await charUpdatePrimaryWorld(newName);
            }
            // Refresh UI, if needed
            setWorldInfoButtonClass(this_chid);
            books.push(newName);
        }

        return type === 'primary' ? (books[0] ?? '') : JSON.stringify(books.filter(onlyUnique).filter(Boolean));
    }

    /**
     * Gets the name of the chat-bound lorebook. Creates a new one if it doesn't exist.
     * @param {import('./slash-commands/SlashCommand.js').NamedArguments} args Named arguments
     * @returns {Promise<string>} The name of the chat-bound lorebook
     */
    async function getChatBookCallback(args) {
        const chatId = getCurrentChatId();

        if (!chatId) {
            toastr.warning(t`Open a chat to get a name of the chat-bound lorebook`);
            return '';
        }

        if (hasBoundWorldInfo(chat_metadata[METADATA_KEY])) {
            return chat_metadata[METADATA_KEY];
        }

        if (isFalseBoolean(String(args.create))) {
            return '';
        }

        const name = await createWorldWithName(args.name, `Chat Book ${getCurrentChatId()}`.replace(/[^a-z0-9 -]/gi, '_').replace(/_{2,}/g, '_').substring(0, 64));

        chat_metadata[METADATA_KEY] = name;
        await saveMetadata();
        $('.chat_lorebook_button').addClass('world_set');
        return name;
    }

    async function createWorldWithName(possibleName = undefined, fallbackName = undefined) {
        let newName = (() => {
            // Use the provided name if it's not in use
            if (typeof possibleName === 'string') {
                const name = String(possibleName);
                if (world_names.includes(name)) {
                    throw new Error('This World Info file name is already in use');
                }
                return name;
            }

            // Replace non-alphanumeric characters with underscores, cut to 64 characters
            return fallbackName ?? `Lorebook (${uuidv4()})`;
        })();

        // Make sure the name is unique
        newName = getUniqueName(newName, world_names.includes.bind(world_names));

        await createNewWorldInfo(newName);
        return newName;
    }

    async function findBookEntryCallback(args, value) {
        const file = args.file;
        const field = args.field || 'key';

        const entries = await getEntriesFromFile(file);

        if (!entries) {
            return '';
        }

        if (typeof newWorldInfoEntryTemplate[field] === 'boolean') {
            const isTrue = isTrueBoolean(value);
            const isFalse = isFalseBoolean(value);

            if (isTrue) {
                value = String(true);
            }

            if (isFalse) {
                value = String(false);
            }
        }

        const fuse = new Fuse(entries, {
            keys: [{ name: field, weight: 1 }],
            includeScore: true,
            threshold: 0.3,
        });

        const results = fuse.search(value);

        if (!results || results.length === 0) {
            return '';
        }

        const result = results[0]?.item?.uid;

        if (result === undefined) {
            return '';
        }

        return result;
    }

    async function getEntryFieldCallback(args, uid) {
        const file = args.file;
        const field = args.field || 'content';
        const tags = getContext().tags;

        const entries = await getEntriesFromFile(file);

        if (!entries) {
            return '';
        }

        const entry = entries.find(x => String(x.uid) === String(uid));

        if (!entry) {
            toastr.warning(translate('Valid UID is required'));
            return '';
        }

        if (!Object.hasOwn(newWorldInfoEntryDefinition, field)) {
            toastr.warning(translate('Valid field name is required'));
            return '';
        }

        // handle special cases, otherwise execute default logic
        let fieldValue;
        switch (field) {
            case 'characterFilterNames':
                if (entry.characterFilter) {
                    fieldValue = entry.characterFilter.names;
                }
                break;
            case 'characterFilterTags':
                if (entry.characterFilter) {
                    if (!entry.characterFilter.tags) {
                        return '';
                    }
                    //Find the tag objects corresponding to each ID in the array, then return the names
                    fieldValue = tags.filter((tag) => entry.characterFilter.tags.includes(tag.id)).map((tag) => tag.name);
                }
                break;
            case 'characterFilterExclude':
                if (entry.characterFilter) {
                    fieldValue = entry.characterFilter.isExclude;
                }
                break;
            default:
                fieldValue = entry[field] ?? newWorldInfoEntryDefinition[field]?.default;
        }

        if (fieldValue === undefined) {
            return '';
        }

        if (Array.isArray(fieldValue)) {
            return JSON.stringify(fieldValue.map(x => substituteParams(x)));
        }

        return substituteParams(String(fieldValue));
    }

    async function createEntryCallback(args, content) {
        const file = args.file;
        const key = args.key;

        const data = await loadWorldInfo(file);

        if (!data || !('entries' in data)) {
            return '';
        }

        const entry = createWorldInfoEntry(file, data);

        if (key) {
            entry.key.push(key);
            entry.addMemo = true;
            entry.comment = key;
        }

        if (content) {
            entry.content = content;
        }

        await saveWorldInfo(file, data);
        reloadEditor(file);

        return String(entry.uid);
    }

    async function setEntryFieldCallback(args, value) {
        const file = args.file;
        const uid = args.uid;
        const field = args.field || 'content';
        const tags = getContext().tags;

        // characterFilter is an object with internal fields we need to access, which may also may be null and need to be populated
        const createCharacterFilterFieldObjectIfNeeded = (currentEntry) => {
            if (!currentEntry.characterFilter) {
                Object.assign(
                    currentEntry,
                    {
                        characterFilter: {
                            isExclude: false,
                            names: [],
                            tags: [],
                        },
                    },
                );
            }
        };

        if (value === undefined) {
            toastr.warning(translate('Value is required'));
            return '';
        }

        value = value.replace(/\\([{}|])/g, '$1');

        const data = await loadWorldInfo(file);

        if (!data || !('entries' in data)) {
            return '';
        }

        const entry = data.entries[uid];

        if (!entry) {
            toastr.warning(translate('Valid UID is required'));
            return '';
        }

        if (!Object.hasOwn(newWorldInfoEntryDefinition, field)) {
            toastr.warning(translate('Valid field name is required'));
            return '';
        }

        // Init a default value for the field if it does not exist
        if (!Object.hasOwn(entry, field)) {
            entry[field] = newWorldInfoEntryDefinition[field].default;
        }

        // Use an array filter if it exists for the field
        const arrayFilter = newWorldInfoEntryDefinition[field]?.arrayFilter || (() => true);

        // handle special cases, otherwise execute default logic
        let tagNames;
        let charNames;
        switch (field) {
            case 'characterFilterNames':
                createCharacterFilterFieldObjectIfNeeded(entry);
                charNames = parseStringArray(value);
                entry.characterFilter.names = charNames
                    .map((name) => getCharaFilename(null, { manualAvatarKey: findChar({ name, allowAvatar: true, preferCurrentChar: false, quiet: true })?.avatar }))
                    .filter(Boolean)
                    .filter(onlyUnique);
                setWIOriginalDataValue(data, uid, 'character_filter', entry.characterFilter);
                break;
            case 'characterFilterTags':
                createCharacterFilterFieldObjectIfNeeded(entry);
                tagNames = parseStringArray(value);
                //Find the tag objects corresponding to each name in the user array, then return an array of the corresponding IDs
                entry.characterFilter.tags = tags.filter((tag) => tagNames.includes(tag.name)).map((tag) => tag.id);
                setWIOriginalDataValue(data, uid, 'character_filter', entry.characterFilter);
                break;
            case 'characterFilterExclude':
                createCharacterFilterFieldObjectIfNeeded(entry);
                entry.characterFilter.isExclude = isTrueBoolean(value);
                setWIOriginalDataValue(data, uid, 'character_filter', entry.characterFilter);
                break;
            default:
                if (Array.isArray(entry[field])) {
                    entry[field] = parseStringArray(value).filter(arrayFilter);
                } else if (typeof entry[field] === 'boolean') {
                    entry[field] = isTrueBoolean(value);
                } else if (typeof entry[field] === 'number') {
                    entry[field] = Number(value);
                } else {
                    entry[field] = value;
                }

                if (originalWIDataKeyMap[field]) {
                    setWIOriginalDataValue(data, uid, originalWIDataKeyMap[field], entry[field]);
                }
        }

        await saveWorldInfo(file, data);
        reloadEditor(file);
        return '';
    }

    async function getTimedEffectCallback(args, value) {
        if (!getCurrentChatId()) {
            throw new Error('This command can only be used in chat');
        }

        const file = args.file;
        const uid = value;
        const effect = args.effect;

        const entries = await getEntriesFromFile(file);

        if (!entries) {
            return '';
        }

        /** @type {WIScanEntry} */
        const entry = structuredClone(entries.find(x => String(x.uid) === String(uid)));

        if (!entry) {
            toastr.warning(translate('Valid UID is required'));
            return '';
        }

        entry.world = file; // Required by the timed effects manager
        const chat = getScanningChat();
        const timedEffects = new WorldInfoTimedEffects(chat, [entry]);

        if (!timedEffects.isValidEffectType(effect)) {
            toastr.warning(translate('Valid effect type is required'));
            return '';
        }

        const data = timedEffects.getEffectMetadata(effect, entry);

        if (String(args.format).trim().toLowerCase() === ARGUMENT_TYPE.NUMBER) {
            return String(data ? (data.end - chat.length) : 0);
        }

        return String(!!data);
    }

    async function setTimedEffectCallback(args, value) {
        if (!getCurrentChatId()) {
            throw new Error('This command can only be used in chat');
        }

        const file = args.file;
        const uid = args.uid;
        const effect = args.effect;

        if (value === undefined) {
            toastr.warning(translate('New state is required'));
            return '';
        }

        const entries = await getEntriesFromFile(file);

        if (!entries) {
            return '';
        }

        /** @type {WIScanEntry} */
        const entry = structuredClone(entries.find(x => String(x.uid) === String(uid)));

        if (!entry) {
            toastr.warning(translate('Valid UID is required'));
            return '';
        }

        entry.world = file; // Required by the timed effects manager
        const chat = getScanningChat();
        const timedEffects = new WorldInfoTimedEffects(chat, [entry]);

        if (!timedEffects.isValidEffectType(effect)) {
            toastr.warning(translate('Valid effect type is required'));
            return '';
        }

        if (!entry[effect]) {
            toastr.warning(translate('This entry does not have the selected effect. Configure it in the editor first.'));
            return '';
        }

        const getNewEffectState = () => {
            const currentState = !!timedEffects.getEffectMetadata(effect, entry);

            if (['toggle', 't', ''].includes(value.trim().toLowerCase())) {
                return !currentState;
            }

            if (isTrueBoolean(value)) {
                return true;
            }

            if (isFalseBoolean(value)) {
                return false;
            }

            return currentState;
        };

        const newEffectState = getNewEffectState();
        timedEffects.setTimedEffect(effect, entry, newEffectState);

        await saveMetadata();
        toastr.success(t`Timed effect "${effect}" for entry ${entry.uid} is now ${newEffectState ? 'active' : 'inactive'}`);

        return '';
    }

    /** A collection of local enum providers for this context of world info */
    const localEnumProviders = {
        /** All possible fields that can be set in a WI entry */
        wiEntryFields: () => Object.entries(newWorldInfoEntryDefinition).map(([key, value]) =>
            new SlashCommandEnumValue(key, `[${value.type}] default: ${(typeof value.default === 'string' ? `'${value.default}'` : JSON.stringify(value.default))}`,
                enumTypes.enum, enumIcons.getDataTypeIcon(value.type))),

        /** All existing UIDs based on the file argument as world name */
        wiUids: (/** @type {import('./slash-commands/SlashCommandExecutor.js').SlashCommandExecutor} */ executor) => {
            const file = executor.namedArgumentList.find(it => it.name == 'file')?.value;
            if (file instanceof SlashCommandClosure) throw new Error('Argument \'file\' does not support closures');
            // Try find world from cache
            if (!worldInfoCache.has(file)) return [];
            const world = worldInfoCache.get(file);
            if (!world) return [];
            return Object.entries(world.entries).map(([uid, data]) =>
                new SlashCommandEnumValue(uid, `${data.comment ? `${data.comment}: ` : ''}${data.key.join(', ')}${data.keysecondary?.length ? ` [${Object.entries(world_info_logic).find(([_, value]) => value == data.selectiveLogic)[0]}] ${data.keysecondary.join(', ')}` : ''} [${getWiPositionString(data)}]`,
                    enumTypes.enum, enumIcons.getWiStatusIcon(data)));
        },

        timedEffects: () => [
            new SlashCommandEnumValue('sticky', 'Stays active for N messages', enumTypes.enum, '📌'),
            new SlashCommandEnumValue('cooldown', 'Cooldown for N messages', enumTypes.enum, '⌛'),
        ],
    };

    function getWiPositionString(entry) {
        switch (entry.position) {
            case world_info_position.before: return '↑Char';
            case world_info_position.after: return '↓Char';
            case world_info_position.EMTop: return '↑EM';
            case world_info_position.EMBottom: return '↓EM';
            case world_info_position.ANTop: return '↑AT';
            case world_info_position.ANBottom: return '↓AT';
            case world_info_position.atDepth: return `@D${enumIcons.getRoleIcon(entry.role)}`;
            default: return '<Unknown>';
        }
    }

    async function getGlobalBooksCallback() {
        if (!selected_world_info?.length) {
            return JSON.stringify([]);
        }

        let entries = selected_world_info.slice();

        console.debug(`[WI] Selected global world info has ${entries.length} entries`, selected_world_info);

        return JSON.stringify(entries);
    }

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'wi-report',
        callback: showWorldInfoReportCallback,
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Optional message ID to inspect. Defaults to the latest stored World Info report in this chat.',
                typeList: [ARGUMENT_TYPE.NUMBER, ARGUMENT_TYPE.STRING],
                isRequired: false,
                acceptsMultiple: false,
            }),
        ],
        helpString: `
            <div data-i18n="Open the structured World Info report popup for the current chat. If a message ID is provided, uses the report stored on that message.">
                Open the structured World Info report popup for the current chat. If a message ID is provided, uses the report stored on that message.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <code>/wi-report 42</code>
            </div>
        `,
        aliases: ['lore-report'],
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'wi-book-center',
        callback: centerFloatingBookCallback,
        helpString: `
            <div data-i18n="Move the active World Info floating book icon to the center of the current screen.">
                Move the active World Info floating book icon to the center of the current screen.
            </div>
        `,
        aliases: [],
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'world',
        callback: onWorldInfoChange,
        namedArgumentList: [
            new SlashCommandNamedArgument(
                'state', 'set world state', [ARGUMENT_TYPE.STRING], false, false, null, commonEnumProviders.boolean('onOffToggle')(),
            ),
            new SlashCommandNamedArgument(
                'silent', 'suppress toast messages', [ARGUMENT_TYPE.BOOLEAN], false,
            ),
        ],
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'world name',
                typeList: [ARGUMENT_TYPE.STRING],
                enumProvider: commonEnumProviders.worlds,
            }),
        ],
        helpString: `
            <div>
                Sets active World, or unsets if no args provided, use <code>state=off</code> and <code>state=toggle</code> to deactivate or toggle a World, use <code>silent=true</code> to suppress toast messages.
            </div>
        `,
        aliases: [],
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'getchatbook',
        callback: getChatBookCallback,
        returns: 'lorebook name',
        helpString: 'Get a name of the chat-bound lorebook or create a new one if was unbound, and pass it down the pipe.',
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'name',
                description: 'lorebook name if creating a new one, will be auto-generated otherwise',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: false,
                acceptsMultiple: false,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'create',
                description: 'create a new lorebook if it doesn\'t exist',
                typeList: [ARGUMENT_TYPE.BOOLEAN],
                isRequired: false,
                acceptsMultiple: false,
                enumList: commonEnumProviders.boolean('trueFalse')(),
                defaultValue: 'true',
            }),
        ],
        aliases: ['getchatlore', 'getchatwi'],
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'getglobalbooks',
        callback: getGlobalBooksCallback,
        returns: 'list of selected lorebook names',
        helpString: 'Get a list of names of the selected global lorebooks and pass it down the pipe.',
        aliases: ['getgloballore', 'getglobalwi'],
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'getpersonabook',
        callback: getPersonaBookCallback,
        returns: 'lorebook name',

        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'name',
                description: 'lorebook name if creating a new one, will be auto-generated otherwise',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: false,
                acceptsMultiple: false,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'create',
                description: 'create a new lorebook if it doesn\'t exist',
                typeList: [ARGUMENT_TYPE.BOOLEAN],
                isRequired: false,
                acceptsMultiple: false,
                enumList: commonEnumProviders.boolean('trueFalse')(),
                defaultValue: 'false',
            }),
        ],
        helpString: 'Get a name of the current persona-bound lorebook and pass it down the pipe. Returns empty string if persona lorebook is not set.',
        aliases: ['getpersonalore', 'getpersonawi'],
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'getcharbook',
        callback: getCharBookCallback,
        returns: 'lorebook name or a list of lorebook names',
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'type',
                description: 'type of the lorebook to get, returns a list for "all" and "additional"',
                typeList: [ARGUMENT_TYPE.STRING],
                enumList: ['primary', 'additional', 'all'],
                defaultValue: 'primary',
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'name',
                description: 'lorebook name if creating a new one, will be auto-generated otherwise',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: false,
                acceptsMultiple: false,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'create',
                description: 'create a new lorebook if it doesn\'t exist',
                typeList: [ARGUMENT_TYPE.BOOLEAN],
                isRequired: false,
                acceptsMultiple: false,
                enumList: commonEnumProviders.boolean('trueFalse')(),
                defaultValue: 'false',
            }),
        ],
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'Character name - or unique character identifier (avatar key). If not provided, the current character is used.',
                typeList: [ARGUMENT_TYPE.NUMBER, ARGUMENT_TYPE.STRING],
                isRequired: false,
                enumProvider: commonEnumProviders.characters('character'),
            }),
        ],
        helpString: 'Get a name of the character-bound lorebook and pass it down the pipe. Returns empty string if character lorebook is not set. Does not work in group chats without providing a character avatar name.',
        aliases: ['getcharlore', 'getcharwi'],
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'findentry',
        aliases: ['findlore', 'findwi'],
        returns: 'UID',
        callback: findBookEntryCallback,
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'file',
                description: 'book name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'field',
                description: 'field value for fuzzy match (default: key)',
                typeList: [ARGUMENT_TYPE.STRING],
                defaultValue: 'key',
                enumList: localEnumProviders.wiEntryFields(),
            }),
        ],
        unnamedArgumentList: [
            new SlashCommandArgument(
                'texts', ARGUMENT_TYPE.STRING, true, true,
            ),
        ],
        helpString: `
            <div data-i18n="Find a UID of the record from the specified book using the fuzzy match of a field value (default: key) and pass it down the pipe.">
                Find a UID of the record from the specified book using the fuzzy match of a field value (default: key) and pass it down the pipe.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <ul>
                    <li>
                        <pre><code>/findentry file=chatLore field=key Shadowfang</code></pre>
                    </li>
                </ul>
            </div>
        `,
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'getentryfield',
        aliases: ['getlorefield', 'getwifield'],
        callback: getEntryFieldCallback,
        returns: 'field value',
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'file',
                description: 'book name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'field',
                description: 'field to retrieve (default: content)',
                typeList: [ARGUMENT_TYPE.STRING],
                defaultValue: 'content',
                enumList: localEnumProviders.wiEntryFields(),
            }),
        ],
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'record UID',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: localEnumProviders.wiUids,
            }),
        ],
        helpString: `
            <div data-i18n="Get a field value (default: content) of the record with the UID from the specified book and pass it down the pipe.">
                Get a field value (default: content) of the record with the UID from the specified book and pass it down the pipe.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <ul>
                    <li>
                        <pre><code>/getentryfield file=chatLore field=content 123</code></pre>
                    </li>
                </ul>
            </div>
        `,
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'stlo',
        callback: async (_args, value) => await openStloForLorebook(typeof value === 'string' ? value : ''),
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'lorebook name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
        ],
        helpString: `
            <div data-i18n="Open native lorebook ordering settings for a specific lorebook.">
                Open native lorebook ordering settings for a specific lorebook.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <code>/stlo My Lorebook</code>
            </div>
        `,
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'createentry',
        callback: createEntryCallback,
        aliases: ['createlore', 'createwi'],
        returns: 'UID of the new record',
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'file',
                description: 'book name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
            new SlashCommandNamedArgument(
                'key', 'record key', [ARGUMENT_TYPE.STRING], false,
            ),
        ],
        unnamedArgumentList: [
            new SlashCommandArgument(
                'content', [ARGUMENT_TYPE.STRING], false,
            ),
        ],
        helpString: `
            <div data-i18n="Create a new record in the specified book with the key and content (both are optional) and pass the UID down the pipe.">
                Create a new record in the specified book with the key and content (both are optional) and pass the UID down the pipe.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <ul>
                    <li>
                        <pre><code>/createentry file=chatLore key=Shadowfang The sword of the king</code></pre>
                    </li>
                </ul>
            </div>
        `,
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'setentryfield',
        callback: setEntryFieldCallback,
        aliases: ['setlorefield', 'setwifield'],
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'file',
                description: 'book name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'uid',
                description: 'record UID',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: localEnumProviders.wiUids,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'field',
                description: 'field name (default: content)',
                typeList: [ARGUMENT_TYPE.STRING],
                defaultValue: 'content',
                enumList: localEnumProviders.wiEntryFields(),
            }),
        ],
        unnamedArgumentList: [
            new SlashCommandArgument(
                'value', [ARGUMENT_TYPE.STRING], true,
            ),
        ],
        helpString: `
            <div data-i18n="Set a field value (default: content) of the record with the UID from the specified book. To set multiple values for key fields, use comma-delimited list as a value.">
                Set a field value (default: content) of the record with the UID from the specified book. To set multiple values for key fields, use comma-delimited list as a value.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <ul>
                    <li>
                        <pre><code>/setentryfield file=chatLore uid=123 field=key Shadowfang,sword,weapon</code></pre>
                    </li>
                </ul>
            </div>
        `,
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'wi-set-timed-effect',
        callback: setTimedEffectCallback,
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'file',
                description: 'book name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'uid',
                description: 'record UID',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: localEnumProviders.wiUids,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'effect',
                description: 'effect name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: localEnumProviders.timedEffects,
            }),
        ],
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'new state of the effect',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                acceptsMultiple: false,
                enumList: commonEnumProviders.boolean('onOffToggle')(),
            }),
        ],
        helpString: `
            <div data-i18n="Set a timed effect for the record with the UID from the specified book. The duration must be set in the entry itself. Will only be applied for the current chat. Enabling an effect that was already active refreshes the duration. If the last chat message is swiped or deleted, the effect will be removed.">
                Set a timed effect for the record with the UID from the specified book. The duration must be set in the entry itself.
                Will only be applied for the current chat. Enabling an effect that was already active refreshes the duration.
                If the last chat message is swiped or deleted, the effect will be removed.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <ul>
                    <li>
                        <pre><code>/wi-set-timed-effect file=chatLore uid=123 effect=sticky on</code></pre>
                    </li>
                </ul>
            </div>
        `,
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'wi-get-timed-effect',
        callback: getTimedEffectCallback,
        helpString: `
            <div data-i18n="Get the current state of the timed effect for the record with the UID from the specified book.">
                Get the current state of the timed effect for the record with the UID from the specified book.
            </div>
            <div>
                <strong data-i18n="Example:">Example:</strong>
                <ul>
                    <li>
                        <code>/wi-get-timed-effect file=chatLore format=bool effect=sticky 123</code> - returns true or false if the effect is active or not
                    </li>
                    <li>
                        <code>/wi-get-timed-effect file=chatLore format=number effect=sticky 123</code> - returns the remaining duration of the effect, or 0 if inactive
                    </li>
                </ul>
            </div>
        `,
        returns: 'state of the effect',
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({
                name: 'file',
                description: 'book name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: commonEnumProviders.worlds,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'effect',
                description: 'effect name',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: localEnumProviders.timedEffects,
            }),
            SlashCommandNamedArgument.fromProps({
                name: 'format',
                description: 'output format',
                isRequired: false,
                typeList: [ARGUMENT_TYPE.STRING],
                defaultValue: ARGUMENT_TYPE.BOOLEAN,
                enumList: [ARGUMENT_TYPE.BOOLEAN, ARGUMENT_TYPE.NUMBER],
            }),
        ],
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'record UID',
                typeList: [ARGUMENT_TYPE.STRING],
                isRequired: true,
                enumProvider: localEnumProviders.wiUids,
            }),
        ],
    }));
}


/**
 * Loads the given world into the World Editor.
 *
 * @param {string} name - The name of the world
 * @param {number|null} targetUid Optional entry to open after a fresh access check
 * @return {Promise<void>} A promise that resolves when the world editor is loaded
 */
export async function showWorldEditor(name, targetUid = null) {
    if (!name) {
        worldEditorLoadToken++;
        await hideWorldEditor();
        return;
    }

    const loadToken = ++worldEditorLoadToken;
    if (targetUid !== null) {
        await hideWorldEditor();
        if (loadToken !== worldEditorLoadToken) return;
    }
    const wiData = await loadWorldInfo(name, { forceReload: targetUid !== null });
    if (loadToken !== worldEditorLoadToken) {
        return;
    }

    if (targetUid !== null && (!Number.isSafeInteger(targetUid) || targetUid < 0
        || !wiData?.entries?.[targetUid] || wiData.entries[targetUid].hidden)) {
        toastr.warning(translate('Lorebook entry is unavailable.'));
        return;
    }
    await displayWorldEntries(name, wiData, targetUid ?? navigation_option.none, true, loadToken, targetUid !== null);
}

/**
 * Loads world info from the backend.
 *
 * This function will return from `worldInfoCache` if it has already been loaded before.
 *
 * @param {string} name - The name of the world to load
 * @param {object} options Loading options
 * @param {boolean} [options.forceReload=false] Bypass cached data to recheck management access
 * @return {Promise<Object|null>} A promise that resolves to the loaded world information, or null if the request fails.
 */
export async function loadWorldInfo(name, { forceReload = false } = {}) {
    if (!name) {
        return;
    }

    const draft = pendingWorldInfoEdits.get(name);
    if (draft && !forceReload) {
        const cloned = structuredClone(draft);
        if (worldInfoVersions.has(draft)) worldInfoVersions.set(cloned, worldInfoVersions.get(draft));
        return cloned;
    }
    if (!forceReload && worldInfoCache.has(name)) {
        const cached = worldInfoCache.get(name);
        if (persistedWorldInfoVersions.has(name)) worldInfoVersions.set(cached, persistedWorldInfoVersions.get(name));
        return cached;
    }

    const response = await fetch('/api/worldinfo/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: name, storage: getLorebookStorageForRequest(name) }),
        cache: 'no-cache',
    });

    if (response.ok) {
        const payload = await response.json();
        const metadata = payload?.metadata && typeof payload.metadata === 'object' ? payload.metadata : null;
        const data = payload?.data && typeof payload.data === 'object'
            ? payload.data
            : (payload && typeof payload === 'object' && 'entries' in payload ? payload : null);

        if (metadata) {
            upsertWorldInfoItem(metadata);
        } else if (payload && typeof payload === 'object' && payload.name) {
            upsertWorldInfoItem(payload);
        }

        if (data) {
            worldInfoCache.set(name, data);
            setPersistedWorldInfoSnapshot(name, data, payload.version);
            return data;
        }
    }

    return null;
}

export async function updateWorldInfoList() {
    const data = await requestWorldInfoList();
    if (data) {
        const editorSelected = String($('#world_editor_select').find(':selected').text());
        setWorldInfoItems(normalizeWorldInfoItems(data));
        reconcileStandaloneUniverses(data);
        refreshWorldInfoSelectors(editorSelected);
        return Array.isArray(data.standalone_universe_names);
    }
    return false;
}

/**
 * Persists a lorebook display sort without sending a stale full-book snapshot.
 * @param {string} name Lorebook name
 * @param {string} sortOrder Persistent sort option
 * @returns {Promise<{data: object, metadata: object|null, sortOrder: string, version?: string}>} Updated lorebook state
 */
async function saveWorldInfoSortOrder(name, sortOrder) {
    const response = await fetch('/api/worldinfo/sort-order', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name, storage: getLorebookStorageForRequest(name), sortOrder }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        const message = error?.error?.message || t`Could not save lorebook sort order.`;
        toastr.error(message, t`World Info`);
        throw new Error(message);
    }

    const result = await response.json();
    if (!result?.data || typeof result.data !== 'object' || Array.isArray(result.data) || !result.data.entries) {
        const message = t`Lorebook sort order was saved, but the updated lorebook data was invalid.`;
        toastr.error(message, t`World Info`);
        throw new Error(message);
    }

    return {
        data: result.data,
        metadata: result?.metadata && typeof result.metadata === 'object' ? result.metadata : null,
        sortOrder: String(result.sortOrder),
        version: result.version,
    };
}

async function hideWorldEditor() {
    await displayWorldEntries(null, null);
}

function getWIElement(name) {
    const wiElement = $('#world_info').children().filter(function () {
        return $(this).text().toLowerCase() === name.toLowerCase();
    });

    return wiElement;
}

/**
 * Prepares display copies with defaults without modifying the entries being saved.
 * @param {any[]} data WI entries
 * @returns {any[]} Data with backfilled fields
 */
function addMissingWorldInfoFields(data) {
    return data.map((source) => {
        const entry = { ...source, displayIndex: source.displayIndex ?? source.uid };
        // Add missing fields from the template
        Object.entries(newWorldInfoEntryTemplate).forEach(([key, value]) => {
            if (!Object.hasOwn(entry, key)) {
                entry[key] = structuredClone(value);
            }
        });

        // Ensure that the key is always an array
        if (!Array.isArray(entry.key)) {
            entry.key = [];
        }

        // Ensure that the keysecondary is always an array
        if (!Array.isArray(entry.keysecondary)) {
            entry.keysecondary = [];
        }

        // Ensure that the characterFilter is an object with the expected structure
        if (!entry.characterFilter || typeof entry.characterFilter !== 'object' || Array.isArray(entry.characterFilter)) {
            entry.characterFilter = {
                isExclude: false,
                names: [],
                tags: [],
            };
        }
        return entry;
    });
}

/**
 * Sorts the given data based on the selected sort option
 *
 * @param {any[]} data WI entries
 * @param {object} [options={}] - Optional arguments
 * @param {{sortField?: string, sortOrder?: string, sortRule?: string}} [options.customSort={}] - Custom sort options, instead of the chosen UI sort
 * @returns {any[]} Sorted data
 */
export function sortWorldInfoEntries(data, { customSort = null } = {}) {
    const option = $('#world_info_sort_order').find(':selected');
    const sortField = customSort?.sortField ?? option.data('field');
    const sortOrder = customSort?.sortOrder ?? option.data('order');
    const sortRule = customSort?.sortRule ?? option.data('rule');
    const orderSign = sortOrder === 'asc' ? 1 : -1;

    if (!data.length) return data;

    /** @type {(a: any, b: any) => number} */
    let primarySort;

    // Secondary and tertiary it will always be sorted by Order descending, and last UID ascending
    // This is the most sensible approach for sorts where the primary sort has a lot of equal values
    const secondarySort = (a, b) => b.order - a.order;
    const tertiarySort = (a, b) => a.uid - b.uid;

    // If we have a search term for WI, we are sorting by weighting scores
    if (sortRule === 'search') {
        primarySort = (a, b) => {
            const aScore = worldInfoFilter.getScore(FILTER_TYPES.WORLD_INFO_SEARCH, a.uid);
            const bScore = worldInfoFilter.getScore(FILTER_TYPES.WORLD_INFO_SEARCH, b.uid);
            return aScore - bScore;
        };
    }
    else if (sortRule === 'custom') {
        // First by display index
        primarySort = (a, b) => {
            const aValue = a.displayIndex;
            const bValue = b.displayIndex;
            return aValue - bValue;
        };
    } else if (sortRule === 'priority') {
        // First constant, then normal, then disabled.
        primarySort = (a, b) => {
            const aValue = a.disable ? 2 : a.constant ? 0 : 1;
            const bValue = b.disable ? 2 : b.constant ? 0 : 1;
            return aValue - bValue;
        };
    } else {
        primarySort = (a, b) => {
            const aValue = a[sortField];
            const bValue = b[sortField];

            // Sort strings
            if (typeof aValue === 'string' && typeof bValue === 'string') {
                if (sortRule === 'length') {
                    // Sort by string length
                    return orderSign * (aValue.length - bValue.length);
                } else {
                    // Sort by A-Z ordinal
                    return orderSign * aValue.localeCompare(bValue);
                }
            }

            // Sort numbers
            return orderSign * (Number(aValue) - Number(bValue));
        };
    }

    data.sort((a, b) => {
        return primarySort(a, b) || secondarySort(a, b) || tertiarySort(a, b);
    });

    return data;
}

function nullWorldInfo() {
    toastr.info(translate('Create or import a new World Info file first.'), translate('World Info is not set'), { timeOut: 10000, preventDuplicates: true });
}

/** @type {Select2Option[]} Cache all keys as selectable dropdown option */
const worldEntryKeyOptionsCache = [];

/**
 * Update the cache and all select options for the keys with new values to display
 * @param {string[]|Select2Option[]} keyOptions - An array of options to update
 * @param {object} options - Optional arguments
 * @param {boolean?} [options.remove=false] - Whether the option was removed, so the count should be reduced - otherwise it'll be increased
 * @param {boolean?} [options.reset=false] - Whether the cache should be reset. Reset will also not trigger update of the controls, as we expect them to be redrawn anyway
 */
function updateWorldEntryKeyOptionsCache(keyOptions, { remove = false, reset = false } = {}) {
    if (!keyOptions.length) return;
    /** @type {Select2Option[]} */
    const options = keyOptions.map(x => typeof x === 'string' ? { id: getSelect2OptionId(x), text: x } : x);
    if (reset) worldEntryKeyOptionsCache.length = 0;
    options.forEach(option => {
        // Update the cache list
        let cachedEntry = worldEntryKeyOptionsCache.find(x => x.id == option.id);
        if (cachedEntry) {
            cachedEntry.count += !remove ? 1 : -1;
        } else if (!remove) {
            worldEntryKeyOptionsCache.push(option);
            cachedEntry = option;
            cachedEntry.count = 1;
        }
    });

    // Sort by count DESC and then alphabetically
    worldEntryKeyOptionsCache.sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}

function clearEntryList($list) {
    console.time('clearEntryList');

    // List already empty, skipping cleanup
    if (!$list.children().length) {
        console.timeEnd('clearEntryList');
        return;
    }

    // Unsubscribe from toggle events, so that mass open won't create new drawers
    $list.find('.inline-drawer').off('inline-drawer-toggle');

    // Step 1: Clean all <option> elements within <select>
    $list.find('option').each(function () {
        const $option = $(this);
        $option.off();
        $.cleanData([$option[0]]);
        $option.remove();
    });

    // Step 2: Clean all <select> elements
    $list.find('select').each(function () {
        const $select = $(this);
        // Remove Select2-related data and container if present
        if ($select.data('select2')) {
            try {
                $select.select2('destroy');
            } catch (e) {
                console.debug('Select2 destroy failed:', e);
            }
        }
        const $container = $select.parent();
        if ($container.length) {
            $container.find('*').off();
            $.cleanData($container.find('*').get());
            $container.remove();
        }

        $select.off();
        $.cleanData([$select[0]]);
    });

    // Step 3: Clean <div>, <span>, <input>
    $list.find('div, span, input').each(function () {
        const $elem = $(this);
        $elem.off();
        $.cleanData([$elem[0]]);
        $elem.remove();
    });

    const totalElementsOfAnyKindLeftInList = $list.children().length;

    // Final cleanup
    if (totalElementsOfAnyKindLeftInList) {
        console.time('empty');
        $list.empty();
        console.timeEnd('empty');
    }

    console.timeEnd('clearEntryList');
}

//MARK: displayWorldEntries
async function displayWorldEntries(name, data, navigation = navigation_option.none, flashOnNav = true, loadToken = worldEditorLoadToken, openTarget = false) {
    if (loadToken !== worldEditorLoadToken) {
        return;
    }
    const targetedNavigation = openTarget;

    updateEditor = async (navigation, flashOnNav = true) => await displayWorldEntries(name, data, navigation, flashOnNav, loadToken);

    const worldEntriesList = $('#world_popup_entries_list');
    clearEntryList(worldEntriesList);
    worldEntriesList.show();
    const lorebook = getResolvedWorldInfoItem(name, data);
    const isReadOnlySharedLorebook = isSharedLorebookReadOnly(lorebook);

    if (!data || !('entries' in data)) {
        updateWorldInfoSortOrder = async () => {};
        $('#world_popup_new').off('click').on('click', nullWorldInfo);
        $('#world_bulk_move_mode').off('click').removeClass('world_bulk_move_active').on('click', nullWorldInfo);
        $('#world_bulk_move_apply').off('click').hide();
        $('#world_bulk_delete_apply').off('click').hide();
        $('#world_popup_name_button').off('click').on('click', nullWorldInfo);
        $('#world_popup_export').off('click').on('click', nullWorldInfo);
        $('#world_popup_delete').off('click').on('click', nullWorldInfo);
        $('#world_duplicate').off('click').on('click', nullWorldInfo);
        $('#world_secure_toggle').off('click').on('click', nullWorldInfo);
        $('#world_shared_manage').off('click').on('click', nullWorldInfo);
        $('#world_checkout_toggle').off('click').on('click', nullWorldInfo).hide();
        updateWorldInfoMutationButtonState('');
        updateWorldInfoStorageButton('');
        updateWorldInfoSharedManageButton('');
        updateWorldInfoCheckoutButton('');
        updateWorldInfoCheckoutStatus('');
        worldEntriesList.hide();
        $('#world_info_pagination').html('');
        return;
    }

    updateWorldInfoSortOrder = async (sortOrder) => {
        try {
            const result = await saveWorldInfoSortOrder(name, sortOrder);
            data = result.data;
            worldInfoCache.set(name, data);
            setPersistedWorldInfoSnapshot(name, data, result.version);
            if (result.metadata) {
                upsertWorldInfoItem(result.metadata);
            }
            await eventSource.emit(event_types.WORLDINFO_UPDATED, name, data);

            if (loadToken === worldEditorLoadToken) {
                await displayWorldEntries(name, data, navigation_option.none, true, loadToken);
            }
        } catch {
            if (loadToken === worldEditorLoadToken) {
                verifyWorldInfoSearchSortRule(data);
            }
        }
    };

    // Regardless of whether success is displayed or not. Make sure the delete button is available.
    // Do not put this code behind.
    $('#world_popup_delete').off('click').on('click', async () => {
        const currentLorebook = getResolvedWorldInfoItem(name, data);
        if (currentLorebook?.reservedTemplate) {
            toastr.info(translate('Select another Blank Lorebook Template or None before deleting this lorebook.'), translate('Recommended Chat Setup'));
            return;
        }
        if (currentLorebook?.storage === 'secure' && !currentLorebook?.canDelete) {
            toastr.info(getWorldInfoReadOnlyMessage(currentLorebook), t`World Info`);
            return;
        }
        const confirmation = currentLorebook?.storage === 'secure'
            ? await confirmSecureLorebookDeletion(name, currentLorebook)
            : await Popup.show.confirm(t`Delete the World/Lorebook: "${name}"?`, t`This action is irreversible!`);
        if (!confirmation) {
            if (currentLorebook?.storage === 'secure') {
                toastr.info(t`Deletion cancelled. Type "${name}" exactly to delete all copies.`, t`World Info`);
            }
            return;
        }

        // Selected world_info automatically refreshes
        await deleteWorldInfo(name);
    });

    // Before printing the WI, we check if we should enable/disable search sorting
    verifyWorldInfoSearchSortRule(data);

    function getDataArray(callback) {
        // Convert the data.entries object into an array
        let entriesArray = Object.keys(data.entries).map(uid => {
            const entry = data.entries[uid];
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
                return null;
            }
            return entry;
        }).filter(entry => entry !== null);

        // Apply the filter and do the chosen sorting
        entriesArray = addMissingWorldInfoFields(entriesArray);
        entriesArray = worldInfoFilter.applyFilters(entriesArray);
        entriesArray = sortWorldInfoEntries(entriesArray);

        // Cache keys
        const keys = entriesArray.flatMap(entry => [...entry.key, ...entry.keysecondary]);
        updateWorldEntryKeyOptionsCache(keys, { reset: true });

        // Run the callback for printing this
        typeof callback === 'function' && callback(entriesArray);
        return entriesArray;
    }

    const storageKey = 'WI_PerPage';
    const perPageDefault = 25;
    let startPage = 1;

    if (navigation === navigation_option.previous) {
        startPage = $('#world_info_pagination').pagination('getCurrentPageNum');
    }

    if (typeof navigation === 'number' && Number(navigation) >= 0) {
        const data = getDataArray();
        const uidIndex = data.findIndex(x => x.uid === navigation);
        const perPage = Number(accountStorage.getItem(storageKey)) || perPageDefault;
        startPage = Math.floor(uidIndex / perPage) + 1;
    }

    $('#world_info_pagination').pagination({
        dataSource: getDataArray,
        pageSize: Number(accountStorage.getItem(storageKey)) || perPageDefault,
        sizeChangerOptions: [10, 25, 50, 100, 500, 1000],
        showSizeChanger: true,
        pageRange: 1,
        pageNumber: startPage,
        position: 'top',
        showPageNumbers: false,
        prevText: '<',
        nextText: '>',
        formatNavigator: PAGINATION_TEMPLATE,
        showNavigator: true,
        callback: async function (/** @type {object[]} */ page) {
            try {
                if (loadToken !== worldEditorLoadToken) {
                    return;
                }

                clearEntryList(worldEntriesList);

                const keywordHeaders = await renderTemplateAsync('worldInfoKeywordHeaders');
                if (loadToken !== worldEditorLoadToken) {
                    return;
                }

                const blocks = [];

                for (const entry of page) {
                    try {
                        if (loadToken !== worldEditorLoadToken) {
                            return;
                        }

                        const block = await getWorldEntry(name, data, entry);
                        if (loadToken !== worldEditorLoadToken) {
                            return;
                        }

                        if (block) {
                            blocks.push(block);
                        }
                    } catch (error) {
                        if (targetedNavigation) throw new Error('Lorebook entry is unavailable.');
                        console.error(`Error while processing entry ${entry.uid}:`, error);
                    }
                }

                if (loadToken !== worldEditorLoadToken) {
                    return;
                }

                const isCustomOrder = $('#world_info_sort_order').find(':selected').data('rule') === 'custom';
                worldEntriesList.toggleClass('wi-custom-order', isCustomOrder);
                blocks.forEach(block => {
                    block.find('.drag-handle').toggleClass('wi-drag-handle-hidden', !isCustomOrder);
                });

                worldEntriesList.append(keywordHeaders);
                worldEntriesList.append(blocks);
                syncWorldInfoBulkMoveUi(name);
                applyWorldInfoReadOnlyState(name, data);
                if (openTarget) {
                    openTarget = false;
                    const target = worldEntriesList.find(`.world_entry[uid="${navigation}"]`);
                    if (!target.length) {
                        toastr.warning(translate('Lorebook entry is unavailable.'));
                        return;
                    }
                    const control = target.find('.inline-drawer-icon');
                    if (!target.find('.inline-drawer-outlet').is(':visible')) control.trigger('click');
                    target[0].scrollIntoView({ block: 'center' });
                    control.attr('tabindex', '-1').trigger('focus');
                    if (flashOnNav) flashHighlight(target);
                }
            } catch (error) {
                if (targetedNavigation) {
                    toastr.warning(translate('Lorebook entry is unavailable.'));
                } else {
                    console.error('Error while rendering WI entries:', error);
                }
            }
        },
        afterSizeSelectorChange: function (e) {
            accountStorage.setItem(storageKey, e.target.value);
        },
        afterPaging: function () {
            $('#world_popup_entries_list textarea[name="comment"]').each(function () {
                initScrollHeight($(this));
            });
        },
    });

    if (!targetedNavigation && typeof navigation === 'number' && Number(navigation) >= 0) {
        const selector = `#world_popup_entries_list [uid="${navigation}"]`;
        waitUntilCondition(() => document.querySelector(selector) !== null).finally(() => {
            const element = $(selector);

            if (element.length === 0) {
                console.log(`Could not find element for uid ${navigation}`);
                return;
            }

            const elementOffset = element.offset();
            const parentOffset = element.parent().offset();
            const scrollOffset = elementOffset.top - parentOffset.top;
            $('#WorldInfo').scrollTop(scrollOffset);
            if (flashOnNav) flashHighlight(element);
        });
    }

    $('#world_popup_new').off('click').on('click', () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        const entry = createWorldInfoEntry(name, data);
        if (entry) updateEditor(entry.uid);
    });

    $('#world_bulk_move_mode').off('click').on('click', () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        const state = getWorldInfoBulkMoveState(name);
        if (state.bulkMutationPending) {
            return;
        }
        setWorldInfoBulkMoveMode(name, !state.bulkMoveMode);
        syncWorldInfoBulkMoveUi(name);
    });

    $('#world_bulk_move_apply').off('click').on('click', async () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        if (getWorldInfoBulkMoveState(name).bulkMutationPending) {
            return;
        }
        const selectedEntries = getSelectedWorldInfoEntriesInDisplayOrder(name, data);
        if (!selectedEntries.length) {
            syncWorldInfoBulkMoveUi(name);
            return;
        }

        const selectionLabel = `${selectedEntries.length} selected entr${selectedEntries.length === 1 ? 'y' : 'ies'}`;
        const moveTarget = await promptWorldInfoMoveTarget(name, selectionLabel);
        if (!moveTarget) {
            syncWorldInfoBulkMoveUi(name);
            return;
        }

        const moved = await moveWorldInfoEntries(name, moveTarget.targetLorebookName, selectedEntries.map(entry => entry.uid), { deleteOriginal: moveTarget.deleteOriginal });
        if (!moved) {
            syncWorldInfoBulkMoveUi(name);
            return;
        }

        resetWorldInfoBulkMoveState(name);
        syncWorldInfoBulkMoveUi(name);
    });

    $('#world_bulk_delete_apply').off('click').on('click', async () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }

        const state = getWorldInfoBulkMoveState(name);
        if (state.bulkMutationPending) {
            return;
        }

        const selectedEntries = getSelectedWorldInfoEntriesInDisplayOrder(name, data);
        if (!selectedEntries.length) {
            syncWorldInfoBulkMoveUi(name);
            return;
        }

        if (!await confirmWorldInfoBulkDelete(selectedEntries.length)) {
            syncWorldInfoBulkMoveUi(name);
            return;
        }

        state.bulkMutationPending = true;
        syncWorldInfoBulkMoveUi(name);
        try {
            const updatedData = structuredClone(data);
            if (worldInfoVersions.has(data)) worldInfoVersions.set(updatedData, worldInfoVersions.get(data));
            for (const entry of selectedEntries) {
                const deleted = await deleteWorldInfoEntry(updatedData, entry.uid, { silent: true });
                if (!deleted) {
                    throw new Error('Selected lorebook entry could not be deleted.');
                }
                deleteWIOriginalDataValue(updatedData, entry.uid);
            }

            await saveWorldInfo(name, updatedData, true);
            data = updatedData;
            const deletedCount = selectedEntries.length;
            resetWorldInfoBulkMoveState(name);
            syncWorldInfoBulkMoveUi(name);
            toastr.success(deletedCount === 1
                ? t`${deletedCount} lorebook entry deleted.`
                : t`${deletedCount} lorebook entries deleted.`, t`World Info`);

            if (loadToken === worldEditorLoadToken) {
                await displayWorldEntries(name, data, navigation_option.previous, false, loadToken);
            }
        } catch {
            state.bulkMutationPending = false;
            syncWorldInfoBulkMoveUi(name);
        }
    });

    $('#world_popup_name_button').off('click').on('click', async () => {
        const currentLorebook = getResolvedWorldInfoItem(name, data);
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(currentLorebook), t`World Info`);
            return;
        }
        if (currentLorebook?.storage === 'secure') {
            toastr.info(t`Secure lorebooks cannot be renamed here.`, t`World Info`);
            return;
        }
        if (currentLorebook?.reservedTemplate) {
            toastr.info(translate('Select another Blank Lorebook Template or None before renaming this lorebook.'), translate('Recommended Chat Setup'));
            return;
        }
        await renameWorldInfo(name, data);
    });

    $('#world_lorebook_ordering').off('click').on('click', async () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        await openLorebookOrderingDialog(name, data);
    });

    $('#world_secure_toggle').off('click').on('click', async () => {
        const currentLorebook = getResolvedWorldInfoItem(name, data);
        if (!currentLorebook || currentLorebook.sharingMode === 'shared' || (!currentLorebook.canPromote && !currentLorebook.canDemote)) {
            return;
        }

        await moveWorldInfoStorage(name);
    });
    updateWorldInfoStorageButton(name);
    $('#world_shared_manage').off('click').on('click', async () => {
        await manageSharedLorebook(name);
    });
    updateWorldInfoSharedManageButton(name);
    $('#world_checkout_toggle').off('click').on('click', async () => {
        const currentLorebook = getResolvedWorldInfoItem(name, data);
        if (!isSharedSecureLorebook(currentLorebook)) {
            return;
        }

        if (currentLorebook.checkoutState === 'other' && !currentLorebook.canForceCheckout) {
            toastr.info(getWorldInfoReadOnlyMessage(currentLorebook), t`World Info`);
            return;
        }

        await toggleWorldInfoCheckout(name);
    });
    updateWorldInfoCheckoutButton(name);
    updateWorldInfoCheckoutStatus(name, data);

    $('#world_backfill_memos').off('click').on('click', async () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        let counter = 0;
        for (const entry of Object.values(data.entries)) {
            if (!entry.comment && Array.isArray(entry.key) && entry.key.length > 0) {
                entry.comment = entry.key.join(', ').slice(0, MAX_COMMENT_LENGTH);
                setWIOriginalDataValue(data, entry.uid, 'comment', entry.comment);
                counter++;
            }
        }

        if (counter > 0) {
            toastr.info(t`Backfilled ${counter} titles`);
            await saveWorldInfo(name, data);
            updateEditor(navigation_option.previous);
        }
    });

    $('#world_apply_current_sorting').off('click').on('click', async () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        const entryCount = Object.keys(data.entries).length;
        const moreThan100 = entryCount > 100;

        let content = '<span>' + t`Apply your current sorting to the "Order" field. The Order values will go down from the chosen number.` + '</span>';
        if (moreThan100) {
            content += '<div class="m-t-1"><i class="fa-solid fa-triangle-exclamation" style="color: #FFD43B;"></i> ' + t`More than 100 entries in this world. If you don't choose a number higher than that, the lower entries will default to 0.<br />(Usual default: 100)<br />Minimum: ${entryCount}` + '</div>';
        }

        const result = await Popup.show.input(t`Apply Current Sorting`, content, '100', { okButton: t`Apply`, cancelButton: translate('Cancel') });
        if (!result) return;

        const start = Number(result);
        if (isNaN(start) || start < 0) {
            toastr.error(t`Invalid number: ${result}`, t`Apply Current Sorting`);
            return;
        }
        if (start < entryCount) {
            toastr.warning(t`A number lower than the entry count has been chosen. All entries below that will default to 0.`, t`Apply Current Sorting`);
        }

        // We need to sort the entries here, as the data source isn't sorted
        const entries = addMissingWorldInfoFields(Object.values(data.entries));
        sortWorldInfoEntries(entries);

        let updated = 0, current = start;
        for (const displayedEntry of entries) {
            const entry = data.entries[displayedEntry.uid];
            const newOrder = Math.max(current--, 0);
            if (entry.order === newOrder) continue;

            entry.order = newOrder;
            setWIOriginalDataValue(data, entry.uid, 'insertion_order', entry.order);
            updated++;
        }

        if (updated > 0) {
            toastr.info(t`Updated ${updated} Order values`, translate('Apply Custom Sorting'));
            await saveWorldInfo(name, data, true);
            updateEditor(navigation_option.previous);
        } else {
            toastr.info(translate('All values up to date'), translate('Apply Custom Sorting'));
        }
    });

    $('#world_popup_export').off('click').on('click', () => {
        if (name && data) {
            const jsonValue = JSON.stringify(stripTransientWorldInfoMetadata(data));
            const fileName = `${name}.json`;
            download(jsonValue, fileName, 'application/json');
        }
    });

    $('#world_duplicate').off('click').on('click', async () => {
        if (isReadOnlySharedLorebook) {
            toastr.info(getWorldInfoReadOnlyMessage(lorebook), t`World Info`);
            return;
        }
        const tempName = getFreeWorldName();
        const finalName = await Popup.show.input(t`Create a new World Info?`, t`Enter a name for the new file:`, tempName);

        if (finalName) {
            await createNewWorldInfo(finalName, { initialData: data, createOnly: true });
        }
    });

    // Check if a sortable instance exists
    if (worldEntriesList.sortable('instance') !== undefined) {
        // Destroy the instance
        worldEntriesList.sortable('destroy');
    }

    worldEntriesList.sortable({
        items: '.world_entry',
        delay: getSortableDelay(),
        handle: '.drag-handle',
        stop: async function (_event, _ui) {
            const firstEntryUid = $('#world_popup_entries_list .world_entry').first().data('uid');
            const minDisplayIndex = data?.entries[firstEntryUid]?.displayIndex ?? data?.entries[firstEntryUid]?.uid ?? 0;
            $('#world_popup_entries_list .world_entry').each(function (index) {
                const uid = $(this).data('uid');

                // Update the display index in the data array
                const item = data.entries[uid];

                if (!item) {
                    console.debug(`Could not find entry with uid ${uid}`);
                    return;
                }

                item.displayIndex = minDisplayIndex + index;
                setWIOriginalDataValue(data, uid, 'extensions.display_index', item.displayIndex);
            });


            await saveWorldInfo(name, data);
        },
    });

    worldEntriesList.sortable('option', 'disabled', isReadOnlySharedLorebook);
    applyWorldInfoReadOnlyState(name, data);

    //$("#world_popup_entries_list").disableSelection();
}

export const originalWIDataKeyMap = {
    'displayIndex': 'extensions.display_index',
    'excludeRecursion': 'extensions.exclude_recursion',
    'preventRecursion': 'extensions.prevent_recursion',
    'delayUntilRecursion': 'extensions.delay_until_recursion',
    'selectiveLogic': 'selectiveLogic',
    'comment': 'comment',
    'constant': 'constant',
    'order': 'insertion_order',
    'depth': 'extensions.depth',
    'probability': 'extensions.probability',
    'position': 'extensions.position',
    'role': 'extensions.role',
    'content': 'content',
    'enabled': 'enabled',
    'key': 'keys',
    'keysecondary': 'secondary_keys',
    'selective': 'selective',
    'matchWholeWords': 'extensions.match_whole_words',
    'useGroupScoring': 'extensions.use_group_scoring',
    'caseSensitive': 'extensions.case_sensitive',
    'matchPersonaDescription': 'extensions.match_persona_description',
    'matchCharacterDescription': 'extensions.match_character_description',
    'matchCharacterPersonality': 'extensions.match_character_personality',
    'matchCharacterDepthPrompt': 'extensions.match_character_depth_prompt',
    'matchScenario': 'extensions.match_scenario',
    'matchCreatorNotes': 'extensions.match_creator_notes',
    'scanDepth': 'extensions.scan_depth',
    'automationId': 'extensions.automation_id',
    'vectorized': 'extensions.vectorized',
    'groupOverride': 'extensions.group_override',
    'groupWeight': 'extensions.group_weight',
    'sticky': 'extensions.sticky',
    'cooldown': 'extensions.cooldown',
    'delay': 'extensions.delay',
    'triggers': 'extensions.triggers',
    'ignoreBudget': 'extensions.ignore_budget',
    'activationOnly': 'extensions.activation_only',
};

/**
 * Checks the current search state and restores the lorebook's persistent sorting when search is inactive.
 * @param {object|null} data Current lorebook JSON data
 */
function verifyWorldInfoSearchSortRule(data) {
    const searchTerm = worldInfoFilter.getFilterData(FILTER_TYPES.WORLD_INFO_SEARCH);
    const searchOption = $('#world_info_sort_order option[data-rule="search"]');
    const selector = $('#world_info_sort_order');
    const isHidden = searchOption.attr('hidden') !== undefined;

    // If we have a search term, we are displaying the sorting option for it
    if (searchTerm) {
        if (isHidden) {
            searchOption.removeAttr('hidden');
            flashHighlight(selector);
        }
        selector.val(SEARCH_WORLD_INFO_SORT_ORDER);
        return;
    }

    // If search got cleared, hide the temporary option and restore this lorebook's choice.
    if (!isHidden) {
        searchOption.attr('hidden', '');
    }
    selector.val(getWorldInfoSortOrder(data, accountStorage.getItem(SORT_ORDER_KEY)));
}

/**
 * Sets the value of a specific key in the original data entry corresponding to the given uid
 * This needs to be called whenever you update JSON data fields.
 * Use `originalWIDataKeyMap` to find the correct value to be set.
 *
 * @param {object} data - The data object containing the original data entries.
 * @param {number} uid - The unique identifier of the data entry.
 * @param {string} key - The key of the value to be set.
 * @param {any} value - The value to be set.
 */
export function setWIOriginalDataValue(data, uid, key, value) {
    if (data.originalData && Array.isArray(data.originalData.entries)) {
        let originalEntry = data.originalData.entries.find(x => x.uid === uid);

        if (!originalEntry) {
            return;
        }

        setValueByPath(originalEntry, key, value);
    }
}

/**
 * Deletes the original data entry corresponding to the given uid from the provided data object
 *
 * @param {object} data - The data object containing the original data entries
 * @param {string} uid - The unique identifier of the data entry to be deleted
 */
export function deleteWIOriginalDataValue(data, uid) {
    if (data.originalData && Array.isArray(data.originalData.entries)) {
        // Non-strict equality is used here to allow for both string and number comparisons
        // @eslint-disable-next-line eqeqeq
        const originalIndex = data.originalData.entries.findIndex(x => x.uid == uid);

        if (originalIndex >= 0) {
            data.originalData.entries.splice(originalIndex, 1);
        }
    }
}

/** @typedef {import('./utils.js').Select2Option} Select2Option */

/**
 * Splits a given input string that contains one or more keywords or regexes, separated by commas.
 *
 * Each part can be a valid regex following the pattern `/myregex/flags` with optional flags. Commas inside the regex are allowed, slashes have to be escaped like this: `\/`
 * If a regex doesn't stand alone, it is not treated as a regex.
 *
 * @param {string} input - One or multiple keywords or regexes, separated by commas
 * @returns {string[]} An array of keywords and regexes
 */
export function splitKeywordsAndRegexes(input) {
    /** @type {string[]} */
    let keywordsAndRegexes = [];

    // We can make this easy. Instead of writing another function to find and parse regexes,
    // we gonna utilize the custom tokenizer that also handles the input.
    // No need for validation here
    const addFindCallback = (/** @type {Select2Option} */ item) => {
        keywordsAndRegexes.push(item.text);
    };

    const { term } = customTokenizer({ _type: 'custom_call', term: input }, undefined, addFindCallback);
    const finalTerm = term.trim();
    if (finalTerm) {
        addFindCallback({ id: getSelect2OptionId(finalTerm), text: finalTerm });
    }

    return keywordsAndRegexes;
}

/**
 * Tokenizer parsing input and splitting it into keywords and regexes
 *
 * @param {{_type: string, term: string}} input - The typed input
 * @param {{options: object}} _selection - The selection even object (?)
 * @param {function(Select2Option):void} callback - The original callback function to call if an item should be inserted
 * @returns {{term: string}} - The remaining part that is untokenized in the textbox
 */
function customTokenizer(input, _selection, callback) {
    let current = input.term;

    let insideRegex = false, regexClosed = false;

    // Go over the input and check the current state, if we can get a token
    for (let i = 0; i < current.length; i++) {
        let char = current[i];

        // If we find an unascaped slash, set the current regex state
        if (char === '/' && (i === 0 || current[i - 1] !== '\\')) {
            if (!insideRegex) insideRegex = true;
            else if (!regexClosed) regexClosed = true;
        }

        // If a comma is typed, we tokenize the input.
        // unless we are inside a possible regex, which would allow commas inside
        if (char === ',') {
            // We take everything up till now and consider this a token
            const token = current.slice(0, i).trim();

            // Now how we test if this is a regex? And not a finished one, but a half-finished one?
            // We use the state remembered from above to check whether the delimiter was opened but not closed yet.
            // We don't check validity here if we are inside a regex, because it might only get valid after its finished. (Closing brackets, etc)
            // Validity will be finally checked when the next comma is typed.
            if (insideRegex && !regexClosed) {
                continue;
            }

            // So now the comma really means the token is done.
            // We take the token up till now, and insert it. Empty will be skipped.
            if (token) {
                const isRegex = isValidRegex(token);

                // Last chance to check for valid regex again. Because it might have been valid while typing, but now is not valid anymore and contains commas we need to split.
                if (token.startsWith('/') && !isRegex) {
                    const tokens = token.split(',').map(x => x.trim());
                    tokens.forEach(x => callback({ id: getSelect2OptionId(x), text: x }));
                } else {
                    callback({ id: getSelect2OptionId(token), text: token });
                }
            }

            // Now remove the token from the current input, and the comma too
            current = current.slice(i + 1);
            insideRegex = false;
            regexClosed = false;
            i = 0;
        }
    }

    // At the end, just return the left-over input
    return { term: current };
}

/**
 * Validates if a string is a valid slash-delimited regex, that can be parsed and executed
 *
 * This is a wrapper around `parseRegexFromString`
 *
 * @param {string} input - A delimited regex string
 * @returns {boolean} Whether this would be a valid regex that can be parsed and executed
 */
function isValidRegex(input) {
    return parseRegexFromString(input) !== null;
}

/**
 * Gets a real regex object from a slash-delimited regex string
 *
 * This function works with `/` as delimiter, and each occurance of it inside the regex has to be escaped.
 * Flags are optional, but can only be valid flags supported by JavaScript's `RegExp` (`g`, `i`, `m`, `s`, `u`, `y`).
 *
 * @param {string} input - A delimited regex string
 * @returns {RegExp|null} The regex object, or null if not a valid regex
 */
export function parseRegexFromString(input) {
    // Extracting the regex pattern and flags
    let match = input.match(/^\/([\w\W]+?)\/([gimsuy]*)$/);
    if (!match) {
        return null; // Not a valid regex format
    }

    let [, pattern, flags] = match;

    // If we find any unescaped slash delimiter, we also exit out.
    // JS doesn't care about delimiters inside regex patterns, but for this to be a valid regex outside of our implementation,
    // we have to make sure that our delimiter is correctly escaped. Or every other engine would fail.
    if (pattern.match(/(^|[^\\])\//)) {
        return null;
    }

    // Now we need to actually unescape the slash delimiters, because JS doesn't care about delimiters
    pattern = pattern.replace('\\/', '/');

    // Then we return the regex. If it fails, it was invalid syntax.
    try {
        return new RegExp(pattern, flags);
    } catch (e) {
        return null;
    }
}

/**
 * Enables the input helper for keys in a World Info entry.
 * @param {object} params - Parameters for enabling the keys input helper.
 * @param {JQuery<HTMLElement>} params.template - The template element containing the input.
 * @param {object} params.entry - The entry object containing the keys.
 * @param {string} params.entryPropName - The property name of the entry that holds the keys.
 * @param {string} params.originalDataValueName - The name of the original data value to be set.
 * @param {string} params.name - The name of the world info entry.
 * @param {object} params.data - The data object containing entries.
 */
function enableKeysInputHelper({ template, entry, entryPropName, originalDataValueName, name, data }) {
    const isFancyInput = !isMobile() && !power_user.wi_key_input_plaintext;
    const input = isFancyInput ? template.find(`select[name="${entryPropName}"]`) : template.find(`textarea[name="${entryPropName}"]`);
    input.data('uid', entry.uid);
    input.on('click', function (event) {
        event.stopPropagation();
    });

    function templateStyling(item, { searchStyle = false } = {}) {
        const content = $('<span>').addClass('item').text(item.text).attr('title', t`${item.text}\n\nClick to edit`);
        const isRegex = isValidRegex(item.text);
        if (isRegex) {
            content.html(highlightRegex(item.text));
            content.addClass('regex_item').prepend($('<span>').addClass('regex_icon').text('•*').attr('title', translate('Regex')));
        }
        if (searchStyle && item.count) {
            const wrapper = $('<span>').addClass('result_block').append(content);
            wrapper.append($('<span>').addClass('item_count').text(item.count).attr('title', item.count != 1
                ? t`Used as a key ${item.count} times in this lorebook`
                : t`Used as a key ${item.count} time in this lorebook`));
            return wrapper;
        }
        return content;
    }

    if (isFancyInput) {
        select2ModifyOptions(input, entry[entryPropName], { select: true, changeEventArgs: { skipReset: true, noSave: true } });
        input.select2({
            ajax: dynamicSelect2DataViaAjax(() => worldEntryKeyOptionsCache),
            tags: true,
            tokenSeparators: [','],
            // @ts-ignore
            tokenizer: customTokenizer,
            placeholder: input.attr('placeholder'),
            templateResult: item => templateStyling(item, { searchStyle: true }),
            templateSelection: item => templateStyling(item),
        });

        // TypeScript-safe event handler
        /**
         * @param {Event} _event
         * @param {{ skipReset?: boolean, noSave?: boolean }} [arg]
         */
        input.on('change', async function (_event, arg) {
            const uid = $(this).data('uid');
            const keys = ($(this).select2('data')).map(x => x.text);
            const skipReset = arg?.skipReset ?? false;
            const noSave = arg?.noSave ?? false;
            if (!skipReset) await resetScrollHeight(this);
            if (!noSave) {
                data.entries[uid][entryPropName] = keys;
                setWIOriginalDataValue(data, uid, originalDataValueName, data.entries[uid][entryPropName]);
                await saveWorldInfo(name, data);
            }
            $(this).toggleClass('empty', !keys.length);
            // Update the commentInput's placeholder for primary keys
            if (entryPropName === 'key') {
                const commentInput = $(_event.currentTarget).closest('.world_entry_form').find('textarea[name="comment"]');
                setCommentPlaceholder(keys.join(', '), commentInput);
            }
        });

        input.toggleClass('empty', !entry[entryPropName].length);
        input.on('select2:select', event => updateWorldEntryKeyOptionsCache([event.params.data]));
        input.on('select2:unselect', event => updateWorldEntryKeyOptionsCache([event.params.data], { remove: true }));

        select2ChoiceClickSubscribe(input, target => {
            const key = $(target.closest('.regex-highlight, .item')).text();
            const selected = input.val();
            if (!Array.isArray(selected)) return;
            var index = selected.indexOf(getSelect2OptionId(key));
            if (index > -1) selected.splice(index, 1);
            input.val(selected).trigger('change');
            updateWorldEntryKeyOptionsCache([key], { remove: true });
            input.next('span.select2-container').find('textarea').val(key).trigger('input');
        }, { openDrawer: true });
    } else {
        template.find(`select[name="${entryPropName}"]`).hide();
        input.show();
        /**
        * @param {Event} _event
        * @param {{ skipReset?: boolean, noSave?: boolean }} [arg]
        */
        input.on('change', async function (_event, arg) {
            const uid = $(this).data('uid');
            const value = String($(this).val());
            const skipReset = arg?.skipReset ?? false;
            const noSave = arg?.noSave ?? false;
            if (!skipReset) await resetScrollHeight(this);
            if (!noSave) {
                data.entries[uid][entryPropName] = splitKeywordsAndRegexes(value);
                setWIOriginalDataValue(data, uid, originalDataValueName, data.entries[uid][entryPropName]);
                await saveWorldInfo(name, data);
                $(this).toggleClass('empty', !data.entries[uid][entryPropName].length);
            }
            // Update the commentInput's placeholder for primary keys
            if (entryPropName === 'key') {
                const commentInput = $(_event.currentTarget).closest('.world_entry_form').find('textarea[name="comment"]');
                setCommentPlaceholder(value, commentInput);
            }
        });
        input.val(entry[entryPropName].join(', ')).trigger('input', { skipReset: true });
    }
    return { isFancy: isFancyInput, control: input };
}

/**
 * Helper to handle match checkboxes for WI entries.
 * @param {object} params - Parameters for handling match checkboxes.
 * @param {JQuery<HTMLElement>} params.template - The template element containing the checkbox.
 * @param {object} params.entry - The entry object containing the checkbox state.
 * @param {string} params.fieldName - The name of the checkbox field.
 * @param {object} params.data - The data object containing entries.
 * @param {string} params.name - The name of the world info to save changes to.
 */
function handleMatchCheckboxHelper({ template, entry, fieldName, data, name }) {
    const key = originalWIDataKeyMap[fieldName];
    const checkBoxElem = template.find(`input[type="checkbox"][name="${fieldName}"]`);
    checkBoxElem.data('uid', entry.uid);
    checkBoxElem.on('input', async function (_, { noSave = false } = {}) {
        if (noSave) return;
        const uid = $(this).data('uid');
        const value = $(this).prop('checked');
        data.entries[uid][fieldName] = value;
        setWIOriginalDataValue(data, uid, key, data.entries[uid][fieldName]);
        !noSave && await saveWorldInfo(name, data);
    });
    checkBoxElem.prop('checked', !!entry[fieldName]).trigger('input', { noSave: true });
}

/**
 * Helper to update position/order display.
 * @param {object} params - Parameters for updating position/order display.
 * @param {JQuery<HTMLElement>} params.template - The template element containing the display.
 * @param {object} params.entry - The current entry display values.
 */
function updatePosOrdDisplayHelper({ template, entry }) {
    let posText = entry.position;
    switch (entry.position) {
        case 0: posText = '↑CD'; break;
        case 1: posText = 'CD↓'; break;
        case 2: posText = '↑AN'; break;
        case 3: posText = 'AN↓'; break;
        case 4: posText = `@D${entry.depth}`; break;
    }
    template.find('.world_entry_form_position_value').text(t`(${posText} ${entry.order})`);
}

/**
 * Helper to initialize character filter select2.
 * @param {JQuery<HTMLElement>} characterFilter - The select element for character filter.
 */
function initCharacterFilterSelect2Helper(characterFilter) {
    if (!isMobile()) {
        $(characterFilter).select2({
            width: '100%',
            placeholder: t`Tie this entry to specific characters or characters with specific tags`,
            allowClear: true,
            closeOnSelect: false,
        });
    }
}

/**
 * Helper to fill character and tag options for character filter.
 * @param {object} params - Parameters for filling options.
 * @param {JQuery<HTMLElement>} params.characterFilter - The select element to fill with options.
 * @param {object} params.entry - The entry object containing character filter data.
 */
function fillCharacterAndTagOptionsHelper({ characterFilter, entry }) {
    const characters = getContext().characters;
    characters.forEach((character) => {
        const option = document.createElement('option');
        const name = character.avatar.replace(/\.[^/.]+$/, '') ?? character.name;
        option.innerText = name;
        option.selected = entry.characterFilter?.names?.includes(name);
        option.setAttribute('data-type', 'character');
        characterFilter.append(option);
    });
    const tags = getContext().tags;
    tags.forEach((tag) => {
        const option = document.createElement('option');
        option.innerText = t`[Tag] ${tag.name}`;
        option.selected = entry.characterFilter?.tags?.includes(tag.id);
        option.value = tag.id;
        option.setAttribute('data-type', 'tag');
        characterFilter.append(option);
    });
}

/**
 * Helper to handle character filter changes.
 * @param {object} params - Parameters for handling character filter changes.
 * @param {JQuery<HTMLElement>} params.characterFilter - The select element for character filter.
 * @param {object} params.data - The data object containing entries.
 * @param {object} params.entry - The entry object to update.
 * @param {string} params.name - The name of the world info to save changes to.
 */
function handleCharacterFilterChangeHelper({ characterFilter, data, entry, name }) {
    characterFilter.on('change', async function (e) {
        if (world_names.length === 0) {
            e.preventDefault();
            return;
        }
        const uid = $(this).data('uid');
        const selected = $(this).find(':selected');
        if ((!selected || selected?.length === 0) && !data.entries[uid].characterFilter?.isExclude) {
            delete data.entries[uid].characterFilter;
        } else {
            const names = selected.filter('[data-type="character"]').map((_, e) => e instanceof HTMLOptionElement && e.innerText).toArray();
            const tags = selected.filter('[data-type="tag"]').map((_, e) => e instanceof HTMLOptionElement && e.value).toArray();
            Object.assign(
                data.entries[uid],
                {
                    characterFilter: {
                        isExclude: data.entries[uid].characterFilter?.isExclude ?? false,
                        names: names,
                        tags: tags,
                    },
                },
            );
        }
        setWIOriginalDataValue(data, uid, 'character_filter', data.entries[uid].characterFilter);
        await saveWorldInfo(name, data);
    });
}

/**
 * Helper to handle probability input.
 * @param {object} params - Parameters for handling probability input.
 * @param {JQuery<HTMLElement>} params.probabilityInput - The input element for probability.
 * @param {object} params.data - The data object containing entries.
 * @param {object} params.entry - The entry object to update.
 * @param {string} params.name - The name of the world info to save changes to.
 */
function handleProbabilityInputHelper({ probabilityInput, data, entry, name }) {
    probabilityInput.data('uid', entry.uid);
    probabilityInput.on('input', async function (_, { noSave = false } = {}) {
        const uid = $(this).data('uid');
        const value = Number($(this).val());
        const probability = !isNaN(value) ? Math.min(100, Math.max(0, value)) : null;
        if (probability !== null && probability !== value) $(this).val(probability);
        if (noSave) return;
        data.entries[uid].probability = probability;
        setWIOriginalDataValue(data, uid, 'extensions.probability', data.entries[uid].probability);
        !noSave && await saveWorldInfo(name, data);
    });

    probabilityInput.val(entry.probability).trigger('input', { noSave: true });
}

/**
 * Helper to handle probability toggle.
 * @param {object} params - Parameters for handling probability toggle.
 * @param {JQuery<HTMLElement>} params.probabilityToggle - The toggle element for probability.
 * @param {object} params.data - The data object containing entries.
 * @param {object} params.entry - The entry object to update.
 * @param {string} params.name - The name of the world info to save changes to.
 * @param {JQuery<HTMLElement>} params.probabilityInput - The input element for probability.
 */
function handleProbabilityToggleHelper({ probabilityToggle, data, entry, name, probabilityInput }) {
    probabilityToggle.data('uid', entry.uid);
    probabilityToggle.on('input', async function (_, { noSave = false } = {}) {
        const uid = $(this).data('uid');
        const value = $(this).prop('checked');
        const probabilityContainer = $(this).closest('.world_entry').find('.probabilityContainer');
        let probabilityValue = value ? (data.entries[uid].probability ?? 100) : null;

        if (!noSave) {
            data.entries[uid].useProbability = value;
            data.entries[uid].probability = probabilityValue;
            await saveWorldInfo(name, data);
        }

        probabilityContainer.toggleClass('wi-column-hidden', !value);
        probabilityInput.val(probabilityValue);
    });
    probabilityToggle.prop('checked', entry.useProbability ?? false).trigger('input', { noSave: true });
    probabilityToggle.parent().hide();
}

/**
 * Helper to handle select2 dropdowns for boolean selects.
 * @param {object} params - Parameters for handling boolean selects.
 * @param {JQuery<HTMLElement>} params.selectElem - The select element for boolean values.
 * @param {object} params.entry - The entry object containing the boolean value.
 * @param {string} params.entryKey - The key in the entry object for the boolean value.
 * @param {object} params.data - The data object containing entries.
 * @param {string} params.name - The name of the world info to save changes to.
 */
function handleBooleanSelectHelper({ selectElem, entry, entryKey, data, name }) {
    selectElem.data('uid', entry.uid);
    selectElem.on('input', async function (_, { noSave = false } = {}) {
        if (noSave) return;
        const uid = $(this).data('uid');
        const value = $(this).val();
        data.entries[uid][entryKey] = value === 'null' ? null : value === 'true';
        setWIOriginalDataValue(data, uid, `extensions.${entryKey.replace(/[A-Z]/g, m => `_${m.toLowerCase()}`)}`, data.entries[uid][entryKey]);
        !noSave && await saveWorldInfo(name, data);
    });
    selectElem.val((entry[entryKey] === null || entry[entryKey] === undefined) ? 'null' : entry[entryKey] ? 'true' : 'false').trigger('input', { noSave: true });
}

/**
 * Helper to handle input fields for numbers.
 * @param {object} params - Parameters for handling number inputs.
 * @param {JQuery<HTMLElement>} params.inputElem - The input element for the number.
 * @param {object} params.entry - The entry object containing the number value.
 * @param {string} params.entryKey - The key in the entry object for the number value.
 * @param {object} params.data - The data object containing entries.
 * @param {string} params.name - The name of the world info to save changes to.
 * @param {number} params.min - The minimum value for the number input.
 * @param {number} params.max - The maximum value for the number input.
 * @param {boolean} [params.clamp=false] - Whether to clamp the value within the min and max range.
 */
function handleNumberInputHelper({ inputElem, entry, entryKey, data, name, min, max, clamp = false }) {
    inputElem.data('uid', entry.uid);
    inputElem.on('input', async function (_, { noSave = false } = {}) {
        const uid = $(this).data('uid');
        let value = Number($(this).val());
        if (clamp) {
            if (value < min) {
                value = min;
                $(this).val(min);
            } else if (value > max) {
                value = max;
                $(this).val(max);
            }
        }
        if (noSave) return;
        data.entries[uid][entryKey] = !isNaN(value) ? value : null;
        setWIOriginalDataValue(data, uid, `extensions.${entryKey.replace(/[A-Z]/g, m => `_${m.toLowerCase()}`)}`, data.entries[uid][entryKey]);
        !noSave && await saveWorldInfo(name, data);
    });
    inputElem.val(entry[entryKey] ?? (clamp ? min : '')).trigger('input', { noSave: true });
}

/**
 * Helper to handle tri-state selector for constant/normal/vectorized.
 * @param {object} params - Parameters for handling the entry state selector.
 * @param {JQuery<HTMLElement>} params.entryStateSelector - The select element for entry state.
 * @param {object} params.entry - The entry object containing the state.
 * @param {object} params.data - The data object containing entries.
 * @param {string} params.name - The name of the world info to save changes to.
 */
function handleEntryStateSelectorHelper({ entryStateSelector, entry, data, name }) {
    entryStateSelector.data('uid', entry.uid);
    entryStateSelector.on('click', function (event) {
        event.stopPropagation();
    });
    entryStateSelector.on('input', async function (_, { noSave = false } = {}) {
        if (noSave) return;
        const uid = entry.uid;
        const value = $(this).val();
        switch (value) {
            case 'constant':
                data.entries[uid].constant = true;
                data.entries[uid].vectorized = false;
                setWIOriginalDataValue(data, uid, 'constant', true);
                setWIOriginalDataValue(data, uid, 'extensions.vectorized', false);
                break;
            case 'normal':
                data.entries[uid].constant = false;
                data.entries[uid].vectorized = false;
                setWIOriginalDataValue(data, uid, 'constant', false);
                setWIOriginalDataValue(data, uid, 'extensions.vectorized', false);
                break;
            case 'vectorized':
                data.entries[uid].constant = false;
                data.entries[uid].vectorized = true;
                setWIOriginalDataValue(data, uid, 'constant', false);
                setWIOriginalDataValue(data, uid, 'extensions.vectorized', true);
                break;
        }
        !noSave && await saveWorldInfo(name, data);
    });
    const entryState = () => entry.constant === true ? 'constant' : entry.vectorized === true ? 'vectorized' : 'normal';
    entryStateSelector.find(`option[value=${entryState()}]`).prop('selected', true).trigger('input', { noSave: true });
}

/**
 * Helper to handle kill switch toggle.
 * @param {object} params - Parameters for handling the kill switch toggle.
 * @param {JQuery<HTMLElement>} params.entryKillSwitch - The toggle element for the kill switch.
 * @param {object} params.entry - The entry object containing the state.
 * @param {object} params.data - The data object containing entries.
 * @param {string} params.name - The name of the world info to save changes to.
 * @param {JQuery<HTMLElement>} params.template - The template element for the entry.
 */
function handleEntryKillSwitchHelper({ entryKillSwitch, entry, data, name, template }) {
    entryKillSwitch.data('uid', entry.uid);
    entryKillSwitch.on('click', async function () {
        const uid = entry.uid;
        data.entries[uid].disable = !data.entries[uid].disable;
        const isActive = !data.entries[uid].disable;
        setWIOriginalDataValue(data, uid, 'enabled', isActive);
        template.toggleClass('disabledWIEntry', !isActive);
        entryKillSwitch.toggleClass('fa-toggle-off', !isActive);
        entryKillSwitch.toggleClass('fa-toggle-on', isActive);
        await saveWorldInfo(name, data);
    });
    const isActive = !entry.disable;
    template.toggleClass('disabledWIEntry', !isActive);
    entryKillSwitch.toggleClass('fa-toggle-off', !isActive);
    entryKillSwitch.toggleClass('fa-toggle-on', isActive);
}

/**
 * Update commentInput's placeholder.
 * @param {string} keys Text to display in commentInput's placeholder.
 * @param {JQuery<HTMLElement>} commentInput The comment input element.
 */
function setCommentPlaceholder(keys, commentInput) {
    // Limit placeholder text to avoid performance issues.
    keys = keys.slice(0, MAX_COMMENT_LENGTH);
    commentInput.attr('placeholder', (keys || t`Entry Title/Memo`));
}

/**
 * Main function to build the WI entry editor template.
 * @param {string} name - The name of the world info file.
 * @param {object} data - The world info data object.
 * @param {object} entry - The entry object to be edited.
 */
export async function getWorldEntry(name, data, entry) {
    if (!data.entries[entry.uid]) return;
    [entry] = addMissingWorldInfoFields([data.entries[entry.uid]]);

    const headerTemplate = WI_ENTRY_HEADER_TEMPLATE.clone();
    headerTemplate.data('uid', entry.uid);
    headerTemplate.attr('uid', entry.uid);

    const headerControlIdPrefix = `world_entry_${entry.uid}`;
    const positionInput = headerTemplate.find('select[name="position"]');
    const depthInput = headerTemplate.find('input[name="depth"]');
    const orderInput = headerTemplate.find('input[name="order"]');
    const probabilityInput = headerTemplate.find('input[name="probability"]');
    positionInput.attr('id', `${headerControlIdPrefix}_position`);
    depthInput.attr('id', `${headerControlIdPrefix}_depth`);
    orderInput.attr('id', `${headerControlIdPrefix}_order`);
    probabilityInput.attr('id', `${headerControlIdPrefix}_probability`);
    headerTemplate.find('.WIEntryPositionControl label[for="position"]').attr('for', `${headerControlIdPrefix}_position`);
    headerTemplate.find('.WIEntryDepthControl label[for="depth"]').attr('for', `${headerControlIdPrefix}_depth`);
    headerTemplate.find('.WIEntryOrderControl label[for="order"]').attr('for', `${headerControlIdPrefix}_order`);
    headerTemplate.find('.WIEntryProbabilityControl label[for="probability"]').attr('for', `${headerControlIdPrefix}_probability`);

    if (typeof power_user.wi_key_input_plaintext === 'undefined') power_user.wi_key_input_plaintext = true;

    // Comment
    const commentInput = headerTemplate.find('textarea[name="comment"]');

    //Update the commentInput's placeholder.
    const keys = entry['key'].join(', ');
    setCommentPlaceholder(keys, commentInput);

    commentInput.data('uid', entry.uid);
    commentInput.on('input', async function (_, { skipReset = false, noSave = false } = {}) {
        const uid = $(this).data('uid');
        const value = $(this).val();
        !skipReset && await resetScrollHeight(this);
        if (noSave) return;
        data.entries[uid].comment = value;
        setWIOriginalDataValue(data, uid, 'comment', data.entries[uid].comment);
        !noSave && await saveWorldInfo(name, data);
    });
    commentInput.val(entry.comment).trigger('input', { skipReset: true, noSave: true });

    // Order
    orderInput.data('uid', entry.uid);
    orderInput.on('input', async function (_, { noSave = false } = {}) {
        const uid = $(this).data('uid');
        const value = Number($(this).val());
        const order = !isNaN(value) ? value : 0;
        updatePosOrdDisplayHelper({ template: headerTemplate, entry: { ...entry, ...data.entries[uid], order } });
        if (noSave) return;
        data.entries[uid].order = order;
        setWIOriginalDataValue(data, uid, 'insertion_order', data.entries[uid].order);
        !noSave && await saveWorldInfo(name, data);
    });
    orderInput.val(entry.order).trigger('input', { noSave: true });

    // Probability
    handleProbabilityInputHelper({ probabilityInput, data, entry, name });

    // Depth
    handleNumberInputHelper({
        inputElem: depthInput,
        entry, entryKey: 'depth', data, name, min: 0, max: MAX_SCAN_DEPTH, clamp: false,
    });

    // Position
    if (entry.position === undefined) entry.position = 0;
    positionInput.data('uid', entry.uid);
    positionInput.on('click', e => e.stopPropagation());
    positionInput.on('input', async function (_, { noSave = false } = {}) {
        const uid = $(this).data('uid');
        const value = Number($(this).val());
        const position = !isNaN(value) ? value : 0;
        let role = null;
        if (value === world_info_position.atDepth) {
            depthInput.prop('disabled', false);
            depthInput.css('visibility', 'visible');
            role = Number($(this).find(':selected').data('role'));
        } else {
            depthInput.prop('disabled', true);
            depthInput.css('visibility', 'hidden');
        }
        updatePosOrdDisplayHelper({ template: headerTemplate, entry: { ...entry, ...data.entries[uid], position } });
        if (noSave) return;
        data.entries[uid].position = position;
        data.entries[uid].role = role;
        setWIOriginalDataValue(data, uid, 'position', data.entries[uid].position == 0 ? 'before_char' : 'after_char');
        setWIOriginalDataValue(data, uid, 'extensions.position', data.entries[uid].position);
        setWIOriginalDataValue(data, uid, 'extensions.role', data.entries[uid].role);
        !noSave && await saveWorldInfo(name, data);
    });
    const roleValue = entry.position === world_info_position.atDepth ? String(entry.role ?? extension_prompt_roles.SYSTEM) : '';
    headerTemplate.find(`select[name="position"] option[value="${entry.position}"][data-role="${roleValue}"]`).prop('selected', true).trigger('input', { noSave: true });

    // Tri-state selector
    handleEntryStateSelectorHelper({
        entryStateSelector: headerTemplate.find('select[name="entryStateSelector"]'),
        entry, data, name,
    });

    // Kill switch
    handleEntryKillSwitchHelper({
        entryKillSwitch: headerTemplate.find('div[name="entryKillSwitch"]'),
        entry, data, name, template: headerTemplate,
    });

    // Bulk move selector
    const bulkSelectCheckbox = headerTemplate.find('.wi-bulk-select-checkbox');
    bulkSelectCheckbox.data('uid', entry.uid);
    bulkSelectCheckbox.prop('checked', isWorldInfoBulkMoveEntrySelected(name, entry.uid));
    headerTemplate.toggleClass('wi-bulk-move-selected', isWorldInfoBulkMoveEntrySelected(name, entry.uid));
    bulkSelectCheckbox.on('click mousedown', event => event.stopPropagation());
    bulkSelectCheckbox.on('change', function (event) {
        event.stopPropagation();
        const uid = $(this).data('uid');
        const selected = $(this).prop('checked');
        setWorldInfoBulkMoveEntrySelected(name, uid, selected);
        headerTemplate.toggleClass('wi-bulk-move-selected', selected);
        syncWorldInfoBulkMoveUi(name);
    });

    // Duplicate/delete/move buttons
    headerTemplate.find('.duplicate_entry_button').data('uid', entry.uid).on('click', async function () {
        const uid = $(this).data('uid');
        const entryDup = duplicateWorldInfoEntry(data, uid);
        if (entryDup) {
            await saveWorldInfo(name, data);
            updateEditor(entryDup.uid);
        }
    });
    headerTemplate.find('.delete_entry_button').data('uid', entry.uid).on('click', async function (e) {
        e.stopPropagation();
        const uid = $(this).data('uid');
        const deleted = await deleteWorldInfoEntry(data, uid);
        if (!deleted) return;
        deleteWIOriginalDataValue(data, uid);
        await saveWorldInfo(name, data);
        updateEditor(navigation_option.previous);
    });
    headerTemplate.find('.move_entry_button').attr('data-uid', entry.uid).attr('data-current-world', name).on('click', async function (e) {
        e.stopPropagation();
        const sourceUid = $(this).attr('data-uid');
        const sourceWorld = $(this).attr('data-current-world');
        const sourceWorldInfo = await loadWorldInfo(sourceWorld);
        if (!sourceWorldInfo) return;
        const sourceName = sourceWorldInfo.entries[sourceUid]?.comment;
        if (sourceName === undefined) return;
        const moveTarget = await promptWorldInfoMoveTarget(sourceWorld, `'${sourceName}'`);
        if (!moveTarget) {
            return;
        }

        await moveWorldInfoEntry(sourceWorld, moveTarget.targetLorebookName, sourceUid, { deleteOriginal: moveTarget.deleteOriginal });
    });

    let drawerInitialized = false;
    let drawerDestroyTimeout = null;
    headerTemplate.find('.inline-drawer').on('inline-drawer-toggle', function () {
        if (drawerDestroyTimeout) {
            clearTimeout(drawerDestroyTimeout);
            drawerDestroyTimeout = null;
        }
        if (drawerInitialized) {
            drawerDestroyTimeout = setTimeout(() => {
                // Drawer was reopened, so we don't destroy it
                if (editOutlet.is(':visible')) {
                    return;
                }
                drawerInitialized = false;
                clearEntryList(editOutlet);
                drawerDestroyTimeout = null;
            }, debounce_timeout.relaxed);
        } else {
            drawerInitialized = true;
            addEditorDrawerContent();
        }
    });

    const editOutlet = headerTemplate.find('.inline-drawer-outlet');

    function addEditorDrawerContent() {
        [entry] = addMissingWorldInfoFields([data.entries[entry.uid]]);
        const editTemplate = WI_ENTRY_EDIT_TEMPLATE.clone();

        // UID display
        editTemplate.find('.world_entry_form_uid_value').text(t`(UID: ${entry.uid})`);
        const regenerateButton = editTemplate.find('.stmb-regenerate-entry');
        const isSidePrompt = isSidePromptRegenerationEntry(entry);
        const isOrdinaryUserLorebook = getLorebookStorageForRequest(name) === 'user';
        const canOfferSidePromptRegeneration = isSidePrompt && isOrdinaryUserLorebook;
        const isRegenerationCandidate = entry[STMB_MANAGED_FLAG] === true || isSidePrompt;
        let regenerationEligibility = isRegenerationCandidate && isOrdinaryUserLorebook
            ? getRegenerationEligibility(entry, data, buildRegenerationIndexes(data))
            : { eligible: false };
        if (canOfferSidePromptRegeneration && !Object.hasOwn(entry, SIDE_PROMPT_REGENERATION_METADATA_KEY)) {
            regenerationEligibility = { eligible: false, reason: 'missing-sideprompt-snapshot' };
        }
        if (regenerationEligibility.eligible || canOfferSidePromptRegeneration) {
            const buttonLabelKey = isSidePrompt ? 'Regenerate side prompt' : 'Regenerate memory';
            const buttonLabel = translate(buttonLabelKey);
            const buttonTitle = regenerationEligibility.eligible
                ? translate('Generate a replacement using current settings. Approval is always required.')
                : regenerationEligibility.reason === 'missing-sideprompt-snapshot'
                    ? translate('Run this side prompt once to enable regeneration.')
                    : translate('The saved side-prompt run snapshot is invalid. Run the side prompt again to replace it.');
            regenerateButton
                .prop('hidden', false)
                .prop('disabled', !regenerationEligibility.eligible)
                .attr('title', buttonTitle)
                .attr('data-lorebook-name', name)
                .attr('data-entry-uid', String(entry.uid));
            regenerateButton.find('span').text(buttonLabel).attr('data-i18n', buttonLabelKey);
            if (regenerationEligibility.eligible) {
                regenerateButton.on('click', function (event) {
                    event.preventDefault();
                    event.stopPropagation();
                    void Promise.resolve(stmbRegenerationHandler?.(this));
                });
            }
        }

        const compactButton = editTemplate.find('.stmb-compact-entry');
        if (isOrdinaryUserLorebook && !isReservedTemplateWorldName(name) && stmbCompactionHandler && stmbCompactionEligibility?.(entry)) {
            compactButton.prop('hidden', false);
            compactButton.on('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                void Promise.resolve(stmbCompactionHandler(this, name, entry.uid));
            });
        }

        // Key inputs
        const keyInput = enableKeysInputHelper({ template: editTemplate, entry, entryPropName: 'key', originalDataValueName: 'keys', name, data });
        const keySecondaryInput = enableKeysInputHelper({ template: editTemplate, entry, entryPropName: 'keysecondary', originalDataValueName: 'secondary_keys', name, data });
        if (!keyInput.isFancy) initScrollHeight(keyInput.control);
        if (!keySecondaryInput.isFancy) initScrollHeight(keySecondaryInput.control);

        // Key input switch
        editTemplate.find('.switch_input_type_icon').on('click', function () {
            power_user.wi_key_input_plaintext = !power_user.wi_key_input_plaintext;
            saveSettingsDebounced();
            const uid = ($(this).parents('.world_entry')).data('uid');
            updateEditor(uid, false);
            $(`.world_entry[uid="${uid}"] .inline-drawer-icon`).trigger('click');
        }).each((_, icon) => {
            $(icon).attr('title', $(icon).data(power_user.wi_key_input_plaintext ? 'tooltip-on' : 'tooltip-off'));
            $(icon).text($(icon).data(power_user.wi_key_input_plaintext ? 'icon-on' : 'icon-off'));
        });

        // Probability toggle
        handleProbabilityToggleHelper({
            probabilityToggle: editTemplate.find('input[name="useProbability"]'),
            data, entry, name,
            probabilityInput: headerTemplate.find('input[name="probability"]'),
        });

        // Comment toggle
        const commentToggle = editTemplate.find('input[name="addMemo"]');
        commentToggle.data('uid', entry.uid);
        commentToggle.on('input', async function (_, { noSave = false } = {}) {
            const uid = $(this).data('uid');
            const value = $(this).prop('checked');
            const commentContainer = $(this).closest('.world_entry').find('.commentContainer');

            if (!noSave) {
                data.entries[uid].addMemo = value;
                await saveWorldInfo(name, data);
            }

            value ? commentContainer.show() : commentContainer.hide();
        });
        commentToggle.prop('checked', entry.addMemo ?? !!entry.comment).trigger('input', { noSave: true });
        commentToggle.parent().hide();

        // Logic AND/NOT
        const selectiveLogicDropdown = editTemplate.find('select[name="entryLogicType"]');
        selectiveLogicDropdown.data('uid', entry.uid);
        selectiveLogicDropdown.on('click', e => e.stopPropagation());
        selectiveLogicDropdown.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = Number($(this).val());
            data.entries[uid].selectiveLogic = !isNaN(value) ? value : world_info_logic.AND_ANY;
            setWIOriginalDataValue(data, uid, 'selectiveLogic', data.entries[uid].selectiveLogic);
            !noSave && await saveWorldInfo(name, data);
        });
        editTemplate.find(`select[name="entryLogicType"] option[value=${entry.selectiveLogic}]`).prop('selected', true).trigger('input', { noSave: true });

        // Selective
        const selectiveInput = editTemplate.find('input[name="selective"]');
        selectiveInput.data('uid', entry.uid);
        selectiveInput.on('input', async function (_, { noSave = false } = {}) {
            const uid = $(this).data('uid');
            const value = $(this).prop('checked');
            const keysecondary = $(this).closest('.world_entry').find('.keysecondary');
            const keysecondarytextpole = $(this).closest('.world_entry').find('.keysecondarytextpole');
            const keyprimaryselect = $(this).closest('.world_entry').find('.keyprimaryselect');
            const keyprimaryHeight = keyprimaryselect.outerHeight();

            if (!noSave) {
                data.entries[uid].selective = value;
                setWIOriginalDataValue(data, uid, 'selective', data.entries[uid].selective);
                await saveWorldInfo(name, data);
            }

            keysecondarytextpole.css('height', keyprimaryHeight + 'px');
            value ? keysecondary.show() : keysecondary.hide();
        });
        selectiveInput.prop('checked', entry.selective ?? true).trigger('input', { noSave: true });
        selectiveInput.parent().hide();

        // Character filter
        const characterFilterLabel = editTemplate.find('label[for="characterFilter"] > small');
        characterFilterLabel.text(entry.characterFilter?.isExclude ? 'Exclude Character(s)' : 'Filter to Character(s)');
        const characterExclusionInput = editTemplate.find('input[name="character_exclusion"]');
        characterExclusionInput.data('uid', entry.uid);
        characterExclusionInput.on('input', async function (_, { noSave = false } = {}) {
            const uid = $(this).data('uid');
            const value = $(this).prop('checked');
            characterFilterLabel.text(value ? 'Exclude Character(s)' : 'Filter to Character(s)');
            if (noSave) return;
            if (data.entries[uid].characterFilter) {
                if (!value && data.entries[uid].characterFilter.names.length === 0 && data.entries[uid].characterFilter.tags.length === 0) {
                    delete data.entries[uid].characterFilter;
                } else {
                    data.entries[uid].characterFilter.isExclude = value;
                }
            } else if (value) {
                Object.assign(data.entries[uid], { characterFilter: { isExclude: true, names: [], tags: [] } });
            }
            if (data.entries[uid]?.characterFilter?.names?.length > 0) {
                for (const name of [...data.entries[uid].characterFilter.names]) {
                    if (!getContext().characters.find(x => x.avatar.replace(/\.[^/.]+$/, '') === name)) {
                        data.entries[uid].characterFilter.names = data.entries[uid].characterFilter.names.filter(x => x !== name);
                    }
                }
            }
            setWIOriginalDataValue(data, uid, 'character_filter', data.entries[uid].characterFilter);
            !noSave && await saveWorldInfo(name, data);
        });
        characterExclusionInput.prop('checked', entry.characterFilter?.isExclude ?? false).trigger('input', { noSave: true });

        const characterFilter = editTemplate.find('select[name="characterFilter"]');
        characterFilter.data('uid', entry.uid);
        initCharacterFilterSelect2Helper(characterFilter);
        fillCharacterAndTagOptionsHelper({ characterFilter, entry });
        handleCharacterFilterChangeHelper({ characterFilter, data, entry, name });

        // Content
        const counter = editTemplate.find('.world_entry_form_token_counter');
        const countTokensDebounced = debounce(async function (counter, value) {
            const numberOfTokens = await getTokenCountAsync(value);
            $(counter).text(numberOfTokens);
        }, debounce_timeout.relaxed);
        const contentInputId = `world_entry_content_${entry.uid}`;
        const contentInput = editTemplate.find('textarea[name="content"]');
        contentInput.data('uid', entry.uid);
        contentInput.attr('id', contentInputId);
        contentInput.on('input', async function (_, { skipCount, noSave } = {}) {
            const uid = $(this).data('uid');
            const value = $(this).val();
            if (!noSave) {
                data.entries[uid].content = value;
                setWIOriginalDataValue(data, uid, 'content', data.entries[uid].content);
                await saveWorldInfo(name, data);
            }
            if (!skipCount) countTokensDebounced(counter, value);
        });
        contentInput.val(entry.content).trigger('input', { skipCount: true, noSave: true });
        editTemplate.find('.editor_maximize').attr('data-for', contentInputId);

        // Outlet name
        const outletNameInput = editTemplate.find('input[name="outletName"]');
        outletNameInput.data('uid', entry.uid);
        outletNameInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = $(this).val();
            data.entries[uid].outletName = value;
            setWIOriginalDataValue(data, uid, 'extensions.outlet_name', data.entries[uid].outletName);
            !noSave && await saveWorldInfo(name, data);
        });
        outletNameInput.val(entry.outletName ?? '').trigger('input', { noSave: true });
        setTimeout(() => createEntryInputAutocomplete(outletNameInput, getOutletNameCallback(data), { allowMultiple: true }), 1);

        // Scan depth
        const scanDepthInput = editTemplate.find('input[name="scanDepth"]');
        scanDepthInput.data('uid', entry.uid);
        scanDepthInput.on('input', async function (_, { noSave = false } = {}) {
            const uid = $(this).data('uid');
            const isEmpty = $(this).val() === '';
            const value = Number($(this).val());
            if (value < 0) {
                $(this).val(0).trigger('input', { noSave });
                toastr.warning(translate('Scan depth cannot be negative'));
                return;
            }
            if (value > MAX_SCAN_DEPTH) {
                $(this).val(MAX_SCAN_DEPTH).trigger('input', { noSave });
                toastr.warning(t`Scan depth cannot exceed ${MAX_SCAN_DEPTH}`);
                return;
            }
            if (noSave) return;
            data.entries[uid].scanDepth = !isEmpty && !isNaN(value) && value >= 0 && value <= MAX_SCAN_DEPTH ? Math.floor(value) : null;
            setWIOriginalDataValue(data, uid, 'extensions.scan_depth', data.entries[uid].scanDepth);
            !noSave && await saveWorldInfo(name, data);
        });
        scanDepthInput.val(entry.scanDepth ?? null).trigger('input', { noSave: true });

        // Group
        const groupInput = editTemplate.find('input[name="group"]');
        groupInput.data('uid', entry.uid);
        groupInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = String($(this).val()).trim();
            data.entries[uid].group = value;
            setWIOriginalDataValue(data, uid, 'extensions.group', data.entries[uid].group);
            !noSave && await saveWorldInfo(name, data);
        });
        groupInput.val(entry.group ?? '').trigger('input', { noSave: true });
        setTimeout(() => createEntryInputAutocomplete(groupInput, getInclusionGroupCallback(data), { allowMultiple: true }), 1);

        // Inclusion priority
        const groupOverrideInput = editTemplate.find('input[name="groupOverride"]');
        groupOverrideInput.data('uid', entry.uid);
        groupOverrideInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = $(this).prop('checked');
            data.entries[uid].groupOverride = value;
            setWIOriginalDataValue(data, uid, 'extensions.group_override', data.entries[uid].groupOverride);
            !noSave && await saveWorldInfo(name, data);
        });
        groupOverrideInput.prop('checked', entry.groupOverride).trigger('input', { noSave: true });

        // Group weight
        handleNumberInputHelper({
            inputElem: editTemplate.find('input[name="groupWeight"]'),
            entry, entryKey: 'groupWeight', data, name, min: 1, max: 10000, clamp: true,
        });

        // Sticky, cooldown, delay
        handleNumberInputHelper({
            inputElem: editTemplate.find('input[name="sticky"]'),
            entry, entryKey: 'sticky', data, name, min: 1, max: 10000, clamp: false,
        });
        handleNumberInputHelper({
            inputElem: editTemplate.find('input[name="cooldown"]'),
            entry, entryKey: 'cooldown', data, name, min: 1, max: 10000, clamp: false,
        });
        handleNumberInputHelper({
            inputElem: editTemplate.find('input[name="delay"]'),
            entry, entryKey: 'delay', data, name, min: 1, max: 10000, clamp: false,
        });

        // Exclude/prevent recursion
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'excludeRecursion', data, name });
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'preventRecursion', data, name });

        // Delay until recursion
        const delayUntilRecursionInput = editTemplate.find('input[name="delay_until_recursion"]');
        delayUntilRecursionInput.data('uid', entry.uid);
        const delayUntilRecursionLevelInput = editTemplate.find('input[name="delayUntilRecursionLevel"]');
        delayUntilRecursionLevelInput.data('uid', entry.uid);
        delayUntilRecursionInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const toggled = $(this).prop('checked');
            const value = toggled ? data.entries[uid].delayUntilRecursion || true : false;
            if (!toggled) delayUntilRecursionLevelInput.val('');
            data.entries[uid].delayUntilRecursion = value;
            setWIOriginalDataValue(data, uid, 'extensions.delay_until_recursion', data.entries[uid].delayUntilRecursion);
            !noSave && await saveWorldInfo(name, data);
        });
        delayUntilRecursionInput.prop('checked', entry.delayUntilRecursion).trigger('input', { noSave: true });
        delayUntilRecursionLevelInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const content = $(this).val();
            const value = content === '' ? (typeof data.entries[uid].delayUntilRecursion === 'boolean' ? data.entries[uid].delayUntilRecursion : true)
                : content === '1' ? true
                    : !isNaN(Number(content)) ? Number(content)
                        : false;
            data.entries[uid].delayUntilRecursion = value;
            setWIOriginalDataValue(data, uid, 'extensions.delay_until_recursion', data.entries[uid].delayUntilRecursion);
            !noSave && await saveWorldInfo(name, data);
        });
        delayUntilRecursionLevelInput.val(['number', 'string'].includes(typeof entry.delayUntilRecursion) ? entry.delayUntilRecursion : '').trigger('input', { noSave: true });

        // Boolean selects
        handleBooleanSelectHelper({ selectElem: editTemplate.find('select[name="caseSensitive"]'), entry, entryKey: 'caseSensitive', data, name });
        handleBooleanSelectHelper({ selectElem: editTemplate.find('select[name="matchWholeWords"]'), entry, entryKey: 'matchWholeWords', data, name });
        handleBooleanSelectHelper({ selectElem: editTemplate.find('select[name="useGroupScoring"]'), entry, entryKey: 'useGroupScoring', data, name });

        // Match checkboxes
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'matchPersonaDescription', data, name });
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'matchCharacterDescription', data, name });
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'matchCharacterPersonality', data, name });
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'matchCharacterDepthPrompt', data, name });
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'matchScenario', data, name });
        handleMatchCheckboxHelper({ template: editTemplate, entry, fieldName: 'matchCreatorNotes', data, name });

        // Automation ID
        const automationIdInput = editTemplate.find('input[name="automationId"]');
        automationIdInput.data('uid', entry.uid);
        automationIdInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = $(this).val();
            data.entries[uid].automationId = value;
            setWIOriginalDataValue(data, uid, 'extensions.automation_id', data.entries[uid].automationId);
            !noSave && await saveWorldInfo(name, data);
        });
        automationIdInput.val(entry.automationId ?? '').trigger('input', { noSave: true });
        setTimeout(() => createEntryInputAutocomplete(automationIdInput, getAutomationIdCallback(data)), 1);

        // Generation Type Triggers
        const generationTypeTriggers = editTemplate.find('select[name="triggers"]');
        generationTypeTriggers.data('uid', entry.uid);
        generationTypeTriggers.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = $(this).val();
            data.entries[uid].triggers = Array.isArray(value) ? value : [];
            setWIOriginalDataValue(data, uid, 'extensions.triggers', data.entries[uid].triggers);
            !noSave && await saveWorldInfo(name, data);
        });
        if (!isMobile()) {
            generationTypeTriggers.select2({
                placeholder: t`All types (default)`,
                width: '100%',
                closeOnSelect: false,
                allowClear: true,
            });
        }
        generationTypeTriggers
            .val(Array.isArray(entry.triggers) ? entry.triggers : [])
            .trigger('input', { noSave: true })
            .trigger('change');

        // Ignore budget
        const ignoreBudgetInput = editTemplate.find('input[name="ignoreBudget"]');
        ignoreBudgetInput.data('uid', entry.uid);
        ignoreBudgetInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = $(this).prop('checked');
            data.entries[uid].ignoreBudget = value;
            setWIOriginalDataValue(data, uid, 'extensions.ignore_budget', data.entries[uid].ignoreBudget);
            !noSave && await saveWorldInfo(name, data);
        });
        ignoreBudgetInput.prop('checked', entry.ignoreBudget ?? false).trigger('input', { noSave: true });

        // Activation only
        const activationOnlyInput = editTemplate.find('input[name="activationOnly"]');
        activationOnlyInput.data('uid', entry.uid);
        activationOnlyInput.on('input', async function (_, { noSave = false } = {}) {
            if (noSave) return;
            const uid = $(this).data('uid');
            const value = $(this).prop('checked');
            data.entries[uid].activationOnly = value;
            setWIOriginalDataValue(data, uid, 'extensions.activation_only', data.entries[uid].activationOnly);
            !noSave && await saveWorldInfo(name, data);
        });
        activationOnlyInput.prop('checked', entry.activationOnly ?? false).trigger('input', { noSave: true });

        countTokensDebounced(counter, contentInput.val());

        editTemplate.find('.inline-drawer-content').css('display', 'none');
        editOutlet.append(editTemplate);
    }

    headerTemplate.find('.inline-drawer-content').css('display', 'none');

    return headerTemplate;
}


/**
 * Builds a jQuery UI autocomplete callback: (control, request, response) => void
 * @param {object} [opt={}] - Optional arguments
 * @param {{entries: Record<string, any>}} [opt.data]   - Your WI data
 * @param {(entry:any)=>string|string[]|null|undefined} [opt.collectValues] - Extract values from one entry
 * @param {() => Iterable<string>} [opt.includeExtras] - Optional global extras to include
 * @param {(ctx:{result:string[], control:JQuery, input:any, haystack:string[]})=>string[]} [opt.postFilter] - Optional final filter step (for special rules like your "group" de-dupe logic)
 */
function buildAutocompleteCallback({ data, collectValues, includeExtras = () => [], postFilter } = {}) {
    return function (control, input, output) {
        const uid = $(control).data('uid');

        // Collect unique values from all *other* entries
        const values = new Set();
        for (const entry of Object.values(data.entries ?? {})) {
            if (entry?.uid == uid) continue;
            const raw = collectValues(entry);
            if (raw == null) continue;
            const arr = Array.isArray(raw) ? raw : [raw];
            for (const v of arr) {
                const s = String(v).trim();
                if (s) values.add(s);
            }
        }

        // Add optional global extras
        for (const v of includeExtras()) {
            const s = String(v).trim();
            if (s) values.add(s);
        }

        // Sort stable & locale-aware
        const haystack = Array.from(values).sort((a, b) => a.localeCompare(b));

        // Case-insensitive contains
        const needle = String(input.term ?? '').toLowerCase();
        let result = haystack.filter(x => x.toLowerCase().includes(needle));

        // Optional final-pass semantics
        if (postFilter) {
            result = postFilter({ result, control: $(control), input, haystack });
        }

        output(result);
    };
}

/**
 * Splits a string into an array of strings, separated by commas and trimmed
 * @param {string} s - The string to split
 * @returns {string[]} An array of strings, separated by commas and trimmed
 */
const splitCsv = s => String(s ?? '').split(/,\s*/).filter(Boolean);

/**
 * Get the inclusion groups for the autocomplete.
 * @param {any} data WI data
 * @returns {(input: any, output: any) => any} Callback function for the autocomplete
 */
function getInclusionGroupCallback(data) {
    return buildAutocompleteCallback({
        data,
        collectValues: entry => entry.group ? splitCsv(entry.group) : [],
        postFilter: ({ result, control, input, haystack }) => {
            const thisGroups = splitCsv(String($(control).val()));
            const needle = String(input.term ?? '').toLowerCase();
            const hasExactMatch = haystack.some(x => x.toLowerCase() === needle);

            // include suggestion if it contains the needle AND
            // (not already present OR (exact match typed && appears only once))
            return result.filter(x =>
                !thisGroups.includes(x) ||
                (hasExactMatch && thisGroups.filter(g => g === x).length === 1),
            );
        },
    });
}

function getAutomationIdCallback(data) {
    return buildAutocompleteCallback({
        data,
        collectValues: entry => entry.automationId != null ? [String(entry.automationId)] : [],
        includeExtras: () =>
            ('quickReplyApi' in globalThis && globalThis.quickReplyApi?.listAutomationIds)
                ? globalThis.quickReplyApi.listAutomationIds()
                : [],
    });
}

function getOutletNameCallback(data) {
    return buildAutocompleteCallback({
        data,
        collectValues: entry => entry.position === world_info_position.outlet && entry.outletName ? [entry.outletName] : [],
    });
}

/**
 * Create an autocomplete for an input element.
 * @param {JQuery<HTMLElement>} input - Input element to attach the autocomplete to
 * @param {(control: JQuery<HTMLElement>, input: any, output: any) => any} callback - Source data callbacks
 * @param {object} [options={}] - Optional arguments
 * @param {boolean} [options.allowMultiple=false] - Whether to allow multiple comma-separated values
 */
function createEntryInputAutocomplete(input, callback, { allowMultiple = false } = {}) {
    const handleSelect = (event, ui) => {
        // Prevent default autocomplete select, so we can manually set the value
        event.preventDefault();
        if (!allowMultiple) {
            $(input).val(ui.item.value).trigger('input').trigger('blur');
        } else {
            var terms = String($(input).val()).split(/,\s*/);
            terms.pop(); // remove the current input
            terms.push(ui.item.value); // add the selected item
            $(input).val(terms.filter(x => x).join(', ')).trigger('input').trigger('blur');
        }
    };

    $(input).autocomplete({
        minLength: 0,
        source: function (request, response) {
            if (!allowMultiple) {
                callback(input, request, response);
            } else {
                const term = request.term.split(/,\s*/).pop();
                request.term = term;
                callback(input, request, response);
            }
        },
        select: handleSelect,
    });

    $(input).on('focus click', function () {
        $(input).autocomplete('search', allowMultiple ? String($(input).val()).split(/,\s*/).pop() : String($(input).val()));
    });
}


/**
 * Duplicate a WI entry by copying all of its properties and assigning a new uid
 * @param {*} data - The data of the book
 * @param {number} uid - The uid of the entry to copy in this book
 * @returns {*} The new WI duplicated entry
 */
export function duplicateWorldInfoEntry(data, uid) {
    if (!data || !('entries' in data) || !data.entries[uid]) {
        return;
    }

    // Exclude uid and gather the rest of the properties
    const originalData = structuredClone(data.entries[uid]);
    delete originalData.uid;

    // Create new entry and copy over data
    const entry = createWorldInfoEntry('', data);
    Object.assign(entry, originalData);

    return entry;
}

/**
 * Deletes a WI entry, with a user confirmation dialog
 * @param {*[]} data - The data of the book
 * @param {number} uid - The uid of the entry to copy in this book
 * @param {object} [options={}] - Optional arguments
 * @param {boolean} [options.silent=false] - Whether to prompt the user for deletion or just do it
 * @returns {Promise<boolean>} Whether the entry deletion was successful
 */
export async function deleteWorldInfoEntry(data, uid, { silent = false } = {}) {
    if (!data || !('entries' in data)) {
        return;
    }

    const confirmation = silent || await Popup.show.confirm(t`Delete the entry with UID: ${uid}?`, t`This action is irreversible!`);
    if (!confirmation) {
        return false;
    }

    delete data.entries[uid];
    return true;
}

/**
 * Definitions of types for new WI entries
 *
 * Use `newEntryTemplate` if you just need the template that contains default values
 *
 * @type {{[key: string]: WIEntryFieldDefinition}}
 */
export const newWorldInfoEntryDefinition = {
    key: { default: [], type: 'array' },
    keysecondary: { default: [], type: 'array' },
    comment: { default: '', type: 'string' },
    content: { default: '', type: 'string' },
    constant: { default: false, type: 'boolean' },
    vectorized: { default: false, type: 'boolean' },
    selective: { default: true, type: 'boolean' },
    selectiveLogic: { default: world_info_logic.AND_ANY, type: 'enum' },
    addMemo: { default: false, type: 'boolean' },
    order: { default: 100, type: 'number' },
    position: { default: 0, type: 'number' },
    disable: { default: false, type: 'boolean' },
    ignoreBudget: { default: false, type: 'boolean' },
    activationOnly: { default: false, type: 'boolean' },
    excludeRecursion: { default: false, type: 'boolean' },
    preventRecursion: { default: false, type: 'boolean' },
    matchPersonaDescription: { default: false, type: 'boolean' },
    matchCharacterDescription: { default: false, type: 'boolean' },
    matchCharacterPersonality: { default: false, type: 'boolean' },
    matchCharacterDepthPrompt: { default: false, type: 'boolean' },
    matchScenario: { default: false, type: 'boolean' },
    matchCreatorNotes: { default: false, type: 'boolean' },
    delayUntilRecursion: { default: 0, type: 'number' },
    probability: { default: 100, type: 'number' },
    useProbability: { default: true, type: 'boolean' },
    depth: { default: DEFAULT_DEPTH, type: 'number' },
    outletName: { default: '', type: 'string' },
    group: { default: '', type: 'string' },
    groupOverride: { default: false, type: 'boolean' },
    groupWeight: { default: DEFAULT_WEIGHT, type: 'number' },
    scanDepth: { default: null, type: 'number?' },
    caseSensitive: { default: null, type: 'boolean?' },
    matchWholeWords: { default: null, type: 'boolean?' },
    useGroupScoring: { default: null, type: 'boolean?' },
    automationId: { default: '', type: 'string' },
    role: { default: 0, type: 'enum' },
    sticky: { default: null, type: 'number?' },
    cooldown: { default: null, type: 'number?' },
    delay: { default: null, type: 'number?' },
    characterFilterNames: { default: [], type: 'array', excludeFromTemplate: true },
    characterFilterTags: { default: [], type: 'array', excludeFromTemplate: true },
    characterFilterExclude: { default: false, type: 'boolean', excludeFromTemplate: true },
    triggers: { default: [], type: 'array', arrayFilter: (value) => GENERATION_TYPE_TRIGGERS.includes(value) },
};

export const newWorldInfoEntryTemplate = Object.fromEntries(
    Object.entries(newWorldInfoEntryDefinition).filter(([_, value]) => !value.excludeFromTemplate).map(([key, value]) => [key, value.default]),
);

/**
 * Creates a new world info entry from template.
 * @param {string} _name Name of the WI (unused)
 * @param {any} data WI data
 * @returns {object | undefined} New entry object or undefined if failed
 */
export function createWorldInfoEntry(_name, data) {
    const newUid = getFreeWorldEntryUid(data);

    if (!Number.isInteger(newUid)) {
        console.error('Couldn\'t assign UID to a new entry');
        return;
    }

    const newEntry = { uid: newUid, ...structuredClone(newWorldInfoEntryTemplate) };
    data.entries[newUid] = newEntry;

    return newEntry;
}

/** Serialize writes per lorebook, leaving each caller responsible for its own errors. */
async function _save(name, data, createOnly) {
    // Cancel only the timer already scheduled, never one created while waiting.
    cancelDebounce(getSaveWorldDebounced(name));
    const storage = getLorebookStorageForRequest(name);
    const previous = worldInfoSaveQueues.get(name);
    const save = () => saveWorldInfoSnapshot(name, data, storage, createOnly);
    const current = previous ? previous.then(save, save) : save();
    worldInfoSaveQueues.set(name, current);
    try {
        await current;
    } finally {
        if (worldInfoSaveQueues.get(name) === current) worldInfoSaveQueues.delete(name);
    }

    await eventSource.emit(event_types.WORLDINFO_UPDATED, name, data);
}

/** Capture the draft and its own version once earlier writes have settled. */
async function saveWorldInfoSnapshot(name, data, storage, createOnly) {
    const sanitizedData = structuredClone(stripTransientWorldInfoMetadata(data));
    const expectedVersion = worldInfoVersions.get(data);

    const response = await fetch('/api/worldinfo/edit', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name, data: sanitizedData, storage, expectedVersion, createOnly }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        const message = error?.error?.type === 'LorebookVersionConflict'
            ? t`The lorebook changed while you were editing. Your draft has been kept.`
            : error?.error?.message || t`Could not save lorebook.`;
        toastr.error(message, t`World Info`);
        throw Object.assign(new Error(message), { type: error?.error?.type });
    }

    const responseData = await response.json().catch(() => null);
    if (responseData?.metadata) {
        upsertWorldInfoItem(responseData.metadata);
    }
    maybeWarnSecureShadowing(responseData, name);
    setPersistedWorldInfoSnapshot(name, sanitizedData, responseData?.version);
    if (responseData?.version) worldInfoVersions.set(data, responseData.version);
}


/**
 * Saves the world info
 *
 * This will also refresh the `worldInfoCache`.
 * Note, for performance reasons the saved cache will not make a deep clone of the data.
 * It is your responsibility to not modify the saved data object after calling this function, or there will be data inconsistencies.
 * Call `loadWorldInfoData` or query directly from cache if you need the object again.
 *
 * @param {string} name - The name of the world info
 * @param {any} data - The data to be saved
 * @param {boolean} [immediately=false] - Whether to save immediately or use debouncing
 * @param {object} [options] Save options
 * @param {boolean} [options.createOnly] Create immediately and reject an existing destination
 * @return {Promise<void>} A promise that resolves when the world info is saved
 */
export async function saveWorldInfo(name, data, immediately = false, { createOnly } = {}) {
    if (!name || !data) {
        return;
    }

    const saveToken = nextWorldInfoSaveToken(name);
    pendingWorldInfoEdits.set(name, data);

    // Update cache immediately, so any future call can pull from this
    worldInfoCache.set(name, data);

    if (immediately || createOnly) {
        try {
            await _save(name, data, createOnly);
            if (worldInfoSaveTokens.get(name) === saveToken) pendingWorldInfoEdits.delete(name);
            return;
        } catch (error) {
            if (error.type === 'LorebookVersionConflict') throw error;
            if (worldInfoSaveTokens.get(name) === saveToken) pendingWorldInfoEdits.delete(name);
            rollbackWorldInfoCache(name, saveToken);
            throw error;
        }
    }

    getSaveWorldDebounced(name)(data, saveToken);
}

async function renameWorldInfo(name, data) {
    const lorebook = getWorldInfoItem(name);
    if (lorebook?.storage === 'secure') {
        toastr.info(t`Secure lorebooks cannot be renamed here.`, t`World Info`);
        return;
    }

    const oldName = name;
    const newName = await Popup.show.input(t`Rename World Info`, t`Enter a new name:`, oldName);

    if (oldName === newName || !newName) {
        console.debug('World info rename cancelled');
        return;
    }
    if (equalsIgnoreCaseAndAccents(oldName, newName)) {
        toastr.warning(t`Name not accepted, as it is the same as before (ignoring case and accents).`, t`Rename World Info`);
        return;
    }
    if (hasTrailingJsonLorebookSuffix(newName)) {
        warnTrailingJsonLorebookName(t`Rename World Info`);
        return;
    }
    if (world_names.includes(newName)) {
        toastr.warning(t`A lorebook with this name already exists.`, t`Rename World Info`);
        return;
    }

    cancelDebounce(getSaveWorldDebounced(oldName));
    await _save(oldName, data);

    const response = await fetch('/api/worldinfo/rename', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ oldName, newName, storage: getLorebookStorageForRequest(oldName) }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        toastr.error(error?.error?.message || t`Could not rename lorebook.`, t`World Info`);
        return;
    }

    saveWorldDebouncedByName.delete(oldName);
    worldInfoCache.delete(oldName);
    clearPersistedWorldInfoSnapshot(oldName);
    setPersistedWorldInfoSnapshot(newName, stripTransientWorldInfoMetadata(data), worldInfoVersions.get(data));
    worldInfoCache.set(newName, data);
    await applyLorebookReferenceRuntimeUpdate({ operation: 'rename', oldName, newName });
    await updateWorldInfoList(newName);

    const selectedIndex = world_names.indexOf(newName);
    if (selectedIndex !== -1) {
        $('#world_editor_select').val(selectedIndex).trigger('change');
    }
}

function migrateRuntimeLorebookReferenceArray(values, oldName, newName = '') {
    const source = Array.isArray(values) ? values : [];
    const next = [];
    let changed = false;

    for (const value of source) {
        if (value !== oldName) {
            if (!next.includes(value)) {
                next.push(value);
            }
            continue;
        }

        changed = true;
        if (newName && !next.includes(newName)) {
            next.push(newName);
        }
    }

    return { values: next, changed };
}

async function applyLorebookReferenceRuntimeUpdate({ operation, oldName, newName = '' }) {
    const replacement = operation === 'rename' ? newName : '';
    let settingsChanged = false;
    let metadataChanged = false;

    const selected = migrateRuntimeLorebookReferenceArray(selected_world_info, oldName, replacement);
    if (selected.changed) {
        selected_world_info = selected.values;
        Object.assign(world_info, { globalSelect: selected_world_info });
        settingsChanged = true;
    }

    if (Array.isArray(world_info.charLore)) {
        const nextCharLore = [];
        for (const charLore of world_info.charLore) {
            const currentBooks = Array.isArray(charLore?.extraBooks) ? charLore.extraBooks : [];
            const migrated = migrateRuntimeLorebookReferenceArray(currentBooks, oldName, replacement);
            if (migrated.changed) {
                charLore.extraBooks = migrated.values;
                settingsChanged = true;
            }

            if (charLore.extraBooks?.length > 0 || currentBooks.length === 0) {
                nextCharLore.push(charLore);
            } else {
                settingsChanged = true;
            }
        }
        world_info.charLore = nextCharLore;
    }

    if (power_user.persona_description_lorebook === oldName) {
        power_user.persona_description_lorebook = replacement;
        const object = getOrCreatePersonaDescriptor();
        object.lorebook = replacement;
        $('#persona_lore_button').toggleClass('world_set', !!replacement);
        settingsChanged = true;
    }

    if (chat_metadata[METADATA_KEY] === oldName) {
        if (replacement) {
            chat_metadata[METADATA_KEY] = replacement;
            $('.chat_lorebook_button').addClass('world_set');
        } else {
            delete chat_metadata[METADATA_KEY];
            $('.chat_lorebook_button').removeClass('world_set');
        }
        metadataChanged = true;
    }

    const currentCharacter = Number.isInteger(Number(this_chid)) ? characters[this_chid] : null;
    if (currentCharacter?.data?.extensions?.world === oldName) {
        currentCharacter.data.extensions.world = replacement;
        await charUpdatePrimaryWorld(replacement);
    } else if ($('#character_world').val() === oldName) {
        await charUpdatePrimaryWorld(replacement);
    }

    await updateAllCharacterExtraBooks(currentBooks => {
        const migrated = migrateRuntimeLorebookReferenceArray(currentBooks, oldName, replacement);
        return migrated.changed ? migrated.values : currentBooks;
    });

    if (settingsChanged) {
        saveSettingsDebounced();
    }
    if (metadataChanged) {
        saveMetadata();
    }

    await eventSource.emit(event_types.LOREBOOK_REFERENCES_UPDATED, { operation, oldName, newName: replacement });
    refreshWorldInfoSelectors(replacement || '');
}

/**
 * Deletes a world info with the given name
 *
 * @param {string} worldInfoName - The name of the world info to delete
 * @returns {Promise<boolean>} A promise that resolves to true if the world info was successfully deleted, false otherwise
 */
export async function deleteWorldInfo(worldInfoName) {
    if (!world_names.includes(worldInfoName)) {
        return false;
    }

    const response = await fetch('/api/worldinfo/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: worldInfoName, storage: getLorebookStorageForRequest(worldInfoName) }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => null);
        toastr.error(error?.error?.message || t`Could not delete lorebook.`, t`World Info`);
        return false;
    }

    if (worldInfoCache.has(worldInfoName)) {
        worldInfoCache.delete(worldInfoName);
    }
    clearPersistedWorldInfoSnapshot(worldInfoName);

    await applyLorebookReferenceRuntimeUpdate({ operation: 'delete', oldName: worldInfoName });

    await updateWorldInfoList();
    $('#world_editor_select').trigger('change');

    return true;
}

async function deleteWorldInfoOnOverwrite(existingName) {
    const lorebook = getWorldInfoItem(existingName);
    if (lorebook?.storage === 'secure') {
        return;
    }

    await deleteWorldInfo(existingName);
}

export function getFreeWorldEntryUid(data) {
    if (!data || !('entries' in data)) {
        return null;
    }

    const MAX_UID = 1_000_000; // <- should be safe enough :)
    for (let uid = 0; uid < MAX_UID; uid++) {
        if (uid in data.entries) {
            continue;
        }
        return uid;
    }

    return null;
}

export function getFreeWorldName() {
    const MAX_FREE_NAME = 100_000;
    for (let index = 1; index < MAX_FREE_NAME; index++) {
        const newName = `New World (${index})`;
        if (world_names.includes(newName)) {
            continue;
        }
        return newName;
    }

    return undefined;
}

/**
 * Creates a new world info/lorebook with the given name.
 * Checks if a world with the same name already exists, providing a warning or optionally a user confirmation dialog.
 *
 * @param {string} worldName - The name of the new world info
 * @param {Object} options - Optional parameters
 * @param {boolean} [options.interactive=false] - Whether to show a confirmation dialog when overwriting an existing world
 * @param {Object} [options.initialData] - Optional initial lorebook data. Defaults to an empty lorebook.
 * @param {boolean} [options.createOnly] Reject an existing name even if another worker created it after the name check.
 * @returns {Promise<boolean>} - True if the world info was successfully created, false otherwise
 */
export async function createNewWorldInfo(worldName, { interactive = false, initialData = null, createOnly } = {}) {
    const worldInfoTemplate = initialData && typeof initialData === 'object' && !Array.isArray(initialData)
        ? { entries: {}, ...structuredClone(initialData) }
        : { entries: {} };
    if (!worldInfoTemplate.entries || typeof worldInfoTemplate.entries !== 'object' || Array.isArray(worldInfoTemplate.entries)) {
        worldInfoTemplate.entries = {};
    }

    if (!worldName) {
        return false;
    }
    if (hasTrailingJsonLorebookSuffix(worldName)) {
        warnTrailingJsonLorebookName(t`World Info`);
        return false;
    }

    const sanitizedWorldName = await getSanitizedFilename(worldName);

    const allowed = await checkOverwriteExistingData('World Info', world_names, sanitizedWorldName, { interactive: interactive && !createOnly, actionName: 'Create', deleteAction: deleteWorldInfoOnOverwrite });
    if (!allowed) {
        return false;
    }

    await saveWorldInfo(sanitizedWorldName, worldInfoTemplate, true, { createOnly });
    await updateWorldInfoList();

    const selectedIndex = world_names.indexOf(sanitizedWorldName);
    if (selectedIndex !== -1) {
        $('#world_editor_select').val(selectedIndex).trigger('change');
    } else {
        await hideWorldEditor();
    }

    return true;
}

async function getSortedEntriesOnServer() {
    const character = characters[this_chid];
    const fileName = getCharaFilename(this_chid);
    const context = getContext();
    const response = await fetch('/api/worldinfo/sorted-entries', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            selectedWorldInfo: selected_world_info,
            chatWorld: chat_metadata[METADATA_KEY] || '',
            personaWorld: power_user.persona_description_lorebook || '',
            characterWorld: character?.data?.extensions?.world || '',
            characterExtraBooks: getCharacterExtraBooks(fileName),
            selectedGroup: Boolean(context?.groupId),
            activeSpeaker: {
                name: character?.name || '',
                avatar: character?.avatar || '',
                filename: fileName,
            },
            currentCharacterFilename: fileName,
        }),
        cache: 'no-cache',
    });

    if (!response.ok) {
        throw new Error(`Failed to resolve world info entries on server: ${response.status}`);
    }

    const data = await response.json();
    const globalLore = Array.isArray(data?.globalLore) ? data.globalLore : [];
    const characterLore = Array.isArray(data?.characterLore) ? data.characterLore : [];
    const chatLore = Array.isArray(data?.chatLore) ? data.chatLore : [];
    const personaLore = Array.isArray(data?.personaLore) ? data.personaLore : [];
    const entries = Array.isArray(data?.entries) ? data.entries : [];

    await eventSource.emit(event_types.WORLDINFO_ENTRIES_LOADED, { globalLore, characterLore, chatLore, personaLore, entries });

    return structuredClone(entries);
}

export async function getEffectiveHiddenCharacterLorebooks({
    character = characters[this_chid],
    characterWorld = character?.data?.extensions?.world || '',
    characterExtraBooks = [],
    currentCharacterFilename = getCharaFilename(this_chid),
} = {}) {
    try {
        const context = getContext();
        const visibleCharacterBooks = new Set([characterWorld, ...characterExtraBooks].filter(Boolean));
        const response = await fetch('/api/worldinfo/sorted-entries', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                selectedWorldInfo: selected_world_info,
                chatWorld: chat_metadata[METADATA_KEY] || '',
                personaWorld: power_user.persona_description_lorebook || '',
                characterWorld,
                characterExtraBooks,
                selectedGroup: Boolean(context?.groupId),
                activeSpeaker: {
                    name: character?.name || '',
                    avatar: character?.avatar || '',
                    filename: currentCharacterFilename,
                },
                currentCharacterFilename,
            }),
            cache: 'no-cache',
        });

        if (!response.ok) {
            throw new Error(`Failed to resolve effective hidden lorebooks on server: ${response.status}`);
        }

        const data = await response.json();
        const namesOnlyHiddenLorebooks = Array.isArray(data?.hiddenCharacterLorebookNames)
            ? data.hiddenCharacterLorebookNames
                .map(worldName => String(worldName || '').trim())
                .filter(worldName => worldName && !visibleCharacterBooks.has(worldName))
            : [];
        const hiddenCharacterLorebooks = namesOnlyHiddenLorebooks.length > 0
            ? namesOnlyHiddenLorebooks
            : (Array.isArray(data?.characterLore) ? data.characterLore : [])
                .map(entry => String(entry?.world || '').trim())
                .filter(worldName => worldName && !visibleCharacterBooks.has(worldName));

        return normalizeArray(hiddenCharacterLorebooks);
    } catch (error) {
        console.warn('[WI] Failed to resolve effective hidden character lorebooks.', error);
        return [];
    }
}

export async function getSortedEntries() {
    try {
        return await getSortedEntriesOnServer();
    } catch (error) {
        console.warn('[WI] Failed to resolve world info entries on server.', error);
        return [];
    }
}

function findLorebookIndexByName(name = '') {
    const target = String(name || '').trim().toLowerCase();
    if (!target || !Array.isArray(world_names)) {
        return -1;
    }

    return world_names.findIndex(worldName => String(worldName || '').trim().toLowerCase() === target);
}

async function selectLorebookByIndex(index) {
    const selector = $('#world_editor_select');
    if (!selector.length || !Array.isArray(world_names) || index < 0 || index >= world_names.length) {
        return false;
    }

    selector.val(String(index)).trigger('change');
    await delay(1);
    return true;
}

async function openStloForLorebook(name = '') {
    const trimmedName = String(name || '').trim();
    if (!trimmedName) {
        toastr.warning(t`Usage: /stlo <lorebook name>`);
        return '';
    }

    const lorebookIndex = findLorebookIndexByName(trimmedName);
    if (lorebookIndex === -1) {
        toastr.warning(t`Lorebook not found: ${trimmedName}`);
        return '';
    }

    await selectLorebookByIndex(lorebookIndex);
    const lorebookName = world_names[lorebookIndex];
    const data = await loadWorldInfo(lorebookName);
    if (!data) {
        toastr.warning(t`Lorebook is not loaded: ${lorebookName}`);
        return '';
    }

    await openLorebookOrderingDialog(lorebookName, data);
    return '';
}

function getStloCharacterOverrideOptions() {
    const options = new Map();

    for (const character of characters) {
        const key = String(character?.avatar || '').replace(/\.[^/.]+$/, '').trim();
        if (!key || options.has(key)) {
            continue;
        }

        const name = String(character?.name || '').trim();
        const label = name && name !== key ? `${name} (${key})` : (name || key);
        options.set(key, { key, label });
    }

    return Array.from(options.values()).sort((left, right) => left.label.localeCompare(right.label, undefined, { sensitivity: 'base' }));
}

function getStloPriorityOptions() {
    return [
        { value: '', label: t`Default (3)` },
        { value: '1', label: t`Lowest (1)` },
        { value: '2', label: t`Low (2)` },
        { value: '3', label: t`Default (3)` },
        { value: '4', label: t`High (4)` },
        { value: '5', label: t`Highest (5)` },
    ];
}

function createStloOverridePriorityOptions(select, selectedValue = null) {
    for (const optionData of getStloPriorityOptions()) {
        const option = document.createElement('option');
        option.value = optionData.value;
        option.textContent = optionData.label;
        option.selected = String(selectedValue ?? '') === optionData.value;
        select.append(option);
    }
}

function getStloBudgetModeOptions() {
    return [
        { value: 'default', label: t`Default` },
        { value: 'percentage_context', label: t`Percent of context` },
        { value: 'percentage_budget', label: t`Percent of WI budget` },
        { value: 'fixed', label: t`Fixed tokens` },
    ];
}

function createStloOverrideBudgetModeOptions(select, selectedValue = 'default') {
    for (const optionData of getStloBudgetModeOptions()) {
        const option = document.createElement('option');
        option.value = optionData.value;
        option.textContent = optionData.label;
        option.selected = optionData.value === selectedValue;
        select.append(option);
    }
}

function syncStloBudgetValuePresentation(labelElement, inputElement, helpElement, budgetMode) {
    if (budgetMode === 'percentage_context' || budgetMode === 'percentage_budget') {
        labelElement.textContent = t`Budget %`;
        if (helpElement) {
            helpElement.textContent = t`Enter an integer from 1 to 100.`;
        }
        inputElement.min = '1';
        inputElement.max = '100';
        inputElement.placeholder = '25';
        return;
    }

    if (budgetMode === 'fixed') {
        labelElement.textContent = t`Budget Tokens`;
        if (helpElement) {
            helpElement.textContent = t`Enter a positive integer token limit.`;
        }
        inputElement.min = '1';
        inputElement.removeAttribute('max');
        inputElement.placeholder = '500';
        return;
    }

    labelElement.textContent = t`Budget Value`;
    if (helpElement) {
        helpElement.textContent = t`Ignored when budget mode is Default.`;
    }
    inputElement.min = '0';
    inputElement.removeAttribute('max');
    inputElement.placeholder = '0';
}

function updateStloOverrideEmptyState(rowsContainer, emptyState) {
    emptyState.hidden = rowsContainer.childElementCount > 0;
}

function createStloOverrideRow(characterOptions, overrideKey = '', override = {}) {
    const row = document.createElement('div');
    row.className = 'stlo_override_row';
    const normalizedOverrideKey = String(overrideKey || '').trim();
    const knownOption = characterOptions.find(option => option.key.toLowerCase() === normalizedOverrideKey.toLowerCase());
    const hasLegacyKey = Boolean(normalizedOverrideKey && !knownOption);
    row.dataset.legacyKey = hasLegacyKey ? normalizedOverrideKey : '';

    const characterField = document.createElement('label');
    characterField.className = 'stlo_override_field stlo_override_identity_field';
    const characterLabel = document.createElement('span');
    characterLabel.textContent = t`Character`;
    const characterSelect = document.createElement('select');
    characterSelect.className = 'text_pole textarea_compact stlo_override_character';
    const placeholderOption = document.createElement('option');
    placeholderOption.value = '';
    placeholderOption.textContent = t`Select character`;
    characterSelect.append(placeholderOption);
    for (const optionData of characterOptions) {
        const option = document.createElement('option');
        option.value = optionData.key;
        option.textContent = optionData.label;
        characterSelect.append(option);
    }
    characterField.append(characterLabel, characterSelect);
    const legacyNotice = document.createElement('small');
    legacyNotice.className = 'stlo_override_legacy_notice';
    legacyNotice.hidden = !hasLegacyKey;
    legacyNotice.textContent = hasLegacyKey
        ? t`Legacy override key "${normalizedOverrideKey}" no longer matches a known character. Select a character to migrate it, or remove this row to delete it.`
        : '';
    characterField.append(legacyNotice);

    const priorityField = document.createElement('label');
    priorityField.className = 'stlo_override_field';
    const priorityLabel = document.createElement('span');
    priorityLabel.textContent = t`Priority`;
    const prioritySelect = document.createElement('select');
    prioritySelect.className = 'text_pole textarea_compact stlo_override_priority';
    createStloOverridePriorityOptions(prioritySelect, override.priority ?? null);
    priorityField.append(priorityLabel, prioritySelect);

    const orderField = document.createElement('label');
    orderField.className = 'stlo_override_field';
    const orderLabel = document.createElement('span');
    orderLabel.textContent = t`Order Adjustment`;
    const orderInput = document.createElement('input');
    orderInput.type = 'number';
    orderInput.step = '1';
    orderInput.min = '-10000';
    orderInput.max = '10000';
    orderInput.className = 'text_pole textarea_compact stlo_override_order_adjustment';
    orderInput.placeholder = '0';
    orderInput.value = override.orderAdjustment !== undefined ? String(override.orderAdjustment) : '';
    orderField.append(orderLabel, orderInput);

    const budgetModeField = document.createElement('label');
    budgetModeField.className = 'stlo_override_field';
    const budgetModeLabel = document.createElement('span');
    budgetModeLabel.textContent = t`Budget Mode`;
    const budgetModeSelect = document.createElement('select');
    budgetModeSelect.className = 'text_pole textarea_compact stlo_override_budget_mode';
    createStloOverrideBudgetModeOptions(budgetModeSelect, override.budgetMode || 'default');
    budgetModeField.append(budgetModeLabel, budgetModeSelect);

    const budgetValueField = document.createElement('label');
    budgetValueField.className = 'stlo_override_field stlo_override_budget_value_field';
    const budgetValueLabel = document.createElement('span');
    budgetValueLabel.className = 'stlo_override_budget_value_label';
    const budgetValueInput = document.createElement('input');
    budgetValueInput.type = 'number';
    budgetValueInput.step = '1';
    budgetValueInput.min = '0';
    budgetValueInput.className = 'text_pole textarea_compact stlo_override_budget_value';
    budgetValueInput.placeholder = '0';
    budgetValueInput.value = override.budget !== undefined && override.budget !== null ? String(override.budget) : '';
    budgetValueField.append(budgetValueLabel, budgetValueInput);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'menu_button stlo_override_remove';
    removeButton.textContent = t`Remove`;

    row.append(
        characterField,
        priorityField,
        orderField,
        budgetModeField,
        budgetValueField,
        removeButton,
    );

    if (knownOption) {
        characterSelect.value = knownOption.key;
    } else {
        characterSelect.value = '';
    }

    const syncRowState = () => {
        const budgetMode = String(budgetModeSelect.value || 'default');
        const usesBudgetValue = budgetMode !== 'default';
        budgetValueField.hidden = !usesBudgetValue;
        budgetValueInput.disabled = !usesBudgetValue;
        syncStloBudgetValuePresentation(budgetValueLabel, budgetValueInput, null, budgetMode);
    };

    characterSelect.addEventListener('change', syncRowState);
    budgetModeSelect.addEventListener('change', syncRowState);
    syncRowState();

    return row;
}

function collectStloCharacterOverrides(rowsContainer) {
    const overrides = {};
    const seenKeys = new Set();

    for (const row of rowsContainer.querySelectorAll('.stlo_override_row')) {
        const characterSelect = row.querySelector('.stlo_override_character');
        const prioritySelect = row.querySelector('.stlo_override_priority');
        const orderInput = row.querySelector('.stlo_override_order_adjustment');
        const budgetModeSelect = row.querySelector('.stlo_override_budget_mode');
        const budgetValueInput = row.querySelector('.stlo_override_budget_value');
        const legacyKey = String(row.dataset.legacyKey || '').trim();

        const overrideKey = String(characterSelect.value || legacyKey || '').trim();
        const priorityValue = String(prioritySelect.value || '');
        const orderValue = String(orderInput.value || '').trim();
        const budgetMode = String(budgetModeSelect.value || 'default');
        const budgetValue = String(budgetValueInput.value || '').trim();
        const hasConfiguredValue =
            priorityValue !== ''
            || orderValue !== ''
            || budgetMode !== 'default'
            || budgetValue !== '';

        if (!overrideKey && !hasConfiguredValue) {
            continue;
        }

        if (!overrideKey) {
            toastr.error(t`Each character override needs a character.`, t`Lorebook Ordering`);
            return null;
        }

        const normalizedKey = overrideKey.toLowerCase();
        if (seenKeys.has(normalizedKey)) {
            toastr.error(t`Character overrides cannot contain duplicates.`, t`Lorebook Ordering`);
            return null;
        }

        const nextOverride = {};

        if (priorityValue !== '') {
            nextOverride.priority = Number(priorityValue);
        }

        if (orderValue !== '') {
            const parsedOrderAdjustment = Number(orderValue);
            if (!Number.isInteger(parsedOrderAdjustment) || parsedOrderAdjustment < -10000 || parsedOrderAdjustment > 10000) {
                toastr.error(t`Order adjustment must be an integer between -10000 and 10000.`, t`Lorebook Ordering`);
                return null;
            }

            if (parsedOrderAdjustment !== 0) {
                nextOverride.orderAdjustment = parsedOrderAdjustment;
            }
        }

        if (budgetMode === 'percentage_context' || budgetMode === 'percentage_budget') {
            const percentage = Number(budgetValue);
            if (!Number.isInteger(percentage) || percentage < 1 || percentage > 100) {
                toastr.error(t`Budget percentage must be an integer between 1 and 100.`, t`Lorebook Ordering`);
                return null;
            }

            nextOverride.budgetMode = budgetMode;
            nextOverride.budget = percentage;
        } else if (budgetMode === 'fixed') {
            const fixedBudget = Number(budgetValue);
            if (!Number.isInteger(fixedBudget) || fixedBudget <= 0) {
                toastr.error(t`Fixed budget must be a positive integer.`, t`Lorebook Ordering`);
                return null;
            }

            nextOverride.budgetMode = budgetMode;
            nextOverride.budget = fixedBudget;
        }

        if (Object.keys(nextOverride).length === 0) {
            continue;
        }

        overrides[overrideKey] = nextOverride;
        seenKeys.add(normalizedKey);
    }

    return overrides;
}

export async function openLorebookOrderingDialog(name, data, options = {}) {
    if (!name || !data) {
        return;
    }

    const onSave = typeof options.onSave === 'function' ? options.onSave : null;
    const popupTitle = options.popupTitle ?? t`Lorebook Ordering: ${name}`;
    const heading = options.heading ?? t`ST Lorebook Ordering`;
    const introText = options.introText ?? t`Configure priority, order, budget, and group chat behavior for this lorebook.`;
    const successMessage = options.successMessage ?? t`Lorebook ordering updated.`;
    const successTitle = options.successTitle ?? t`World Info`;
    const settings = getStloSettingsFromLorebook(data);
    const container = document.createElement('div');
    container.className = 'stlo_popup flex-container flexFlowColumn gap1';
    container.innerHTML = `
        <div class="stlo_popup_intro">
            <h3 class="margin0 stlo_popup_heading"></h3>
            <small class="stlo_popup_intro_text"></small>
        </div>
        <section class="stlo_section">
            <h4 class="margin0">${t`Lorebook Priority`}</h4>
            <small class="stlo_section_copy">${t`Higher numbers process earlier. Priority 3 is the SillyTavern default.`}</small>
            <label class="flex-container flexFlowColumn gap0">
                <span>${t`Priority`}</span>
                <select id="stlo_priority" class="text_pole textarea_compact">
                    ${getStloPriorityOptions().map(option => `<option value="${option.value}">${option.label}</option>`).join('')}
                </select>
            </label>
        </section>
        <section class="stlo_section">
            <label class="checkbox_label stlo_checkbox_row stlo_feature_toggle">
                <input id="stlo_order_adjustment_enabled" type="checkbox" />
                <span class="stlo_checkbox_body">
                    <strong>${t`Enable Order Adjustment`}</strong>
                    <small class="stlo_checkbox_text">${t`Fine-tune processing order within this lorebook's priority level.`}</small>
                </span>
            </label>
            <div class="stlo_field_grid">
                <label class="flex-container flexFlowColumn gap0">
                    <span>${t`Order Adjustment`}</span>
                    <input id="stlo_order_adjustment" class="text_pole textarea_compact" type="number" step="1" min="-10000" max="10000" />
                    <small>${t`Higher values process first. Range: -10000 to 10000.`}</small>
                </label>
                <label class="checkbox_label stlo_checkbox_row">
                    <input id="stlo_group_only" type="checkbox" />
                    <small class="stlo_checkbox_text">${t`Only apply this adjustment in group chats.`}</small>
                </label>
            </div>
        </section>
        <section class="stlo_section">
            <h4 class="margin0">${t`Lorebook Budget`}</h4>
            <small class="stlo_section_copy">${t`Apply a lorebook-specific budget before global WI trimming.`}</small>
            <div class="stlo_field_grid">
                <label class="flex-container flexFlowColumn gap0">
                    <span>${t`Budget Mode`}</span>
                    <select id="stlo_budget_mode" class="text_pole textarea_compact">
                        ${getStloBudgetModeOptions().map(option => `<option value="${option.value}">${option.label}</option>`).join('')}
                    </select>
                </label>
                <label id="stlo_budget_value_field" class="flex-container flexFlowColumn gap0">
                    <span id="stlo_budget_value_label">${t`Budget Value`}</span>
                    <input id="stlo_budget_value" class="text_pole textarea_compact" type="number" step="1" min="0" />
                    <small id="stlo_budget_value_help">${t`Ignored when budget mode is Default.`}</small>
                </label>
            </div>
            <label class="checkbox_label stlo_checkbox_row">
                <input id="stlo_random_trim" type="checkbox" />
                <small class="stlo_checkbox_text">${t`When this lorebook exceeds its budget, keep a random subset instead of the highest-order entries.`}</small>
            </label>
        </section>
        <section class="stlo_section">
            <label class="checkbox_label stlo_checkbox_row stlo_feature_toggle">
                <input id="stlo_only_when_speaking" type="checkbox" />
                <span class="stlo_checkbox_body">
                    <strong>${t`Group Chats: Only activate for specific characters`}</strong>
                    <small class="stlo_checkbox_text">${t`When enabled, this lorebook only activates if a character listed below is speaking. Single-character chats always use the default lorebook settings.`}</small>
                </span>
            </label>
        </section>
        <section class="stlo_section stlo_override_section">
            <h4 class="margin0">${t`Group Chat Overrides`}</h4>
            <small class="stlo_section_copy">${t`Characters listed here override the default lorebook settings only during their speaking turns in a group chat.`}</small>
            <small class="stlo_section_copy">${t`Default Priority: 3 - Normal. Characters not listed here use the default settings above.`}</small>
            <div class="stlo_override_panel">
                <div class="stlo_override_rows"></div>
                <div class="stlo_override_empty_state">${t`No character overrides configured.`}</div>
                <button type="button" class="menu_button stlo_override_add">${t`Add Override`}</button>
                <small class="stlo_override_summary">${t`Overrides are assigned through the character picker. Legacy unmatched overrides can be migrated or removed.`}</small>
            </div>
        </section>
    `;
    container.querySelector('.stlo_popup_heading').textContent = heading;
    container.querySelector('.stlo_popup_intro_text').textContent = introText;

    const prioritySelect = container.querySelector('#stlo_priority');
    const orderAdjustmentEnabledInput = container.querySelector('#stlo_order_adjustment_enabled');
    const orderAdjustmentInput = container.querySelector('#stlo_order_adjustment');
    const groupOnlyInput = container.querySelector('#stlo_group_only');
    const onlyWhenSpeakingInput = container.querySelector('#stlo_only_when_speaking');
    const randomTrimInput = container.querySelector('#stlo_random_trim');
    const budgetModeSelect = container.querySelector('#stlo_budget_mode');
    const budgetValueField = container.querySelector('#stlo_budget_value_field');
    const budgetValueLabel = container.querySelector('#stlo_budget_value_label');
    const budgetValueHelp = container.querySelector('#stlo_budget_value_help');
    const budgetValueInput = container.querySelector('#stlo_budget_value');
    const overrideSection = container.querySelector('.stlo_override_section');
    const overrideRows = container.querySelector('.stlo_override_rows');
    const overrideEmptyState = container.querySelector('.stlo_override_empty_state');
    const addOverrideButton = container.querySelector('.stlo_override_add');
    const characterOptions = getStloCharacterOverrideOptions();
    let isSubmitting = false;

    const setSubmittingState = (submitting) => {
        isSubmitting = submitting;
        container.querySelectorAll('input, select, textarea, button').forEach(control => {
            control.disabled = submitting;
        });
        syncOrderAdjustmentState();
        syncBudgetState();

        if (popup?.okButton) {
            popup.okButton.classList.toggle('disabled', submitting);
            popup.okButton.setAttribute('aria-disabled', String(submitting));
            popup.okButton.style.pointerEvents = submitting ? 'none' : '';
        }

        if (popup?.cancelButton) {
            popup.cancelButton.classList.toggle('disabled', submitting);
            popup.cancelButton.setAttribute('aria-disabled', String(submitting));
            popup.cancelButton.style.pointerEvents = submitting ? 'none' : '';
        }
    };

    prioritySelect.value = settings.priority === null ? '' : String(settings.priority);
    orderAdjustmentEnabledInput.checked = Boolean(settings.orderAdjustment);
    orderAdjustmentInput.value = String(settings.orderAdjustment || 0);
    groupOnlyInput.checked = Boolean(settings.orderAdjustmentGroupOnly);
    onlyWhenSpeakingInput.checked = Boolean(settings.onlyWhenSpeaking);
    randomTrimInput.checked = Boolean(settings.randomTrim);
    budgetModeSelect.value = settings.budgetMode || 'default';
    budgetValueInput.value = settings.budget === null ? '' : String(settings.budget);

    const syncOrderAdjustmentState = () => {
        const enabled = Boolean(orderAdjustmentEnabledInput.checked);
        orderAdjustmentInput.disabled = !enabled || isSubmitting;
        groupOnlyInput.disabled = !enabled || isSubmitting;
    };

    const syncBudgetState = () => {
        const selectedBudgetMode = String(budgetModeSelect.value || 'default');
        const usesBudgetValue = selectedBudgetMode !== 'default';
        budgetValueField.hidden = !usesBudgetValue;
        budgetValueInput.disabled = !usesBudgetValue || isSubmitting;
        syncStloBudgetValuePresentation(budgetValueLabel, budgetValueInput, budgetValueHelp, selectedBudgetMode);
    };

    const syncGroupOverrideState = () => {
        const enabled = Boolean(onlyWhenSpeakingInput.checked);
        overrideSection.hidden = !enabled;
        overrideSection.style.display = enabled ? '' : 'none';
    };

    orderAdjustmentEnabledInput.addEventListener('change', syncOrderAdjustmentState);
    budgetModeSelect.addEventListener('change', syncBudgetState);
    onlyWhenSpeakingInput.addEventListener('change', syncGroupOverrideState);

    addOverrideButton.addEventListener('click', () => {
        const row = createStloOverrideRow(characterOptions);
        row.querySelector('.stlo_override_remove').addEventListener('click', () => {
            row.remove();
            updateStloOverrideEmptyState(overrideRows, overrideEmptyState);
        });
        overrideRows.append(row);
        updateStloOverrideEmptyState(overrideRows, overrideEmptyState);
    });

    for (const [overrideKey, override] of Object.entries(settings.characterOverrides || {})) {
        const row = createStloOverrideRow(characterOptions, overrideKey, override);
        row.querySelector('.stlo_override_remove').addEventListener('click', () => {
            row.remove();
            updateStloOverrideEmptyState(overrideRows, overrideEmptyState);
        });
        overrideRows.append(row);
    }

    updateStloOverrideEmptyState(overrideRows, overrideEmptyState);
    syncOrderAdjustmentState();
    syncBudgetState();
    syncGroupOverrideState();

    const popup = new Popup(container, POPUP_TYPE.CONFIRM, popupTitle, {
        okButton: t`Save`,
        cancelButton: t`Cancel`,
        allowVerticalScrolling: true,
        onClosing: async (instance) => {
            if (isSubmitting) {
                return false;
            }

            if (instance.result !== POPUP_RESULT.AFFIRMATIVE) {
                return true;
            }

            setSubmittingState(true);

            const characterOverrides = collectStloCharacterOverrides(overrideRows);
            if (characterOverrides === null) {
                setSubmittingState(false);
                return false;
            }

            const selectedBudgetMode = String(budgetModeSelect.value || 'default');
            let validatedBudget = null;
            if (selectedBudgetMode === 'percentage_context' || selectedBudgetMode === 'percentage_budget') {
                const percentage = Number(budgetValueInput.value);
                if (!Number.isInteger(percentage) || percentage < 1 || percentage > 100) {
                    toastr.error(t`Budget percentage must be an integer between 1 and 100.`, t`Lorebook Ordering`);
                    setSubmittingState(false);
                    return false;
                }
                validatedBudget = percentage;
            } else if (selectedBudgetMode === 'fixed') {
                const fixedBudget = Number(budgetValueInput.value);
                if (!Number.isInteger(fixedBudget) || fixedBudget <= 0) {
                    toastr.error(t`Fixed budget must be a positive integer.`, t`Lorebook Ordering`);
                    setSubmittingState(false);
                    return false;
                }
                validatedBudget = fixedBudget;
            }

            const nextData = structuredClone(data);
            setStloSettingsOnLorebook(nextData, {
                priority: prioritySelect.value === '' ? null : Number(prioritySelect.value),
                orderAdjustment: orderAdjustmentEnabledInput.checked ? (Number(orderAdjustmentInput.value) || 0) : 0,
                orderAdjustmentGroupOnly: Boolean(orderAdjustmentEnabledInput.checked && groupOnlyInput.checked),
                onlyWhenSpeaking: Boolean(onlyWhenSpeakingInput.checked),
                randomTrim: Boolean(randomTrimInput.checked),
                budgetMode: selectedBudgetMode,
                budget: validatedBudget,
                characterOverrides,
            });

            try {
                if (onSave) {
                    await onSave(nextData);
                } else {
                    if (worldInfoVersions.has(data)) worldInfoVersions.set(nextData, worldInfoVersions.get(data));
                    await saveWorldInfo(name, nextData, true);
                    if (worldInfoVersions.has(nextData)) worldInfoVersions.set(data, worldInfoVersions.get(nextData));
                }
            } catch (error) {
                console.warn('[WI] Failed to save lorebook ordering settings:', error);
                setSubmittingState(false);
                return false;
            }

            if (data.extensions && typeof data.extensions === 'object' && data.extensions.stlo) {
                delete data.extensions.stlo;
            }

            if (nextData.stlo === undefined) {
                delete data.stlo;
            } else {
                data.stlo = structuredClone(nextData.stlo);
            }

            toastr.success(successMessage, successTitle);
            return true;
        },
    });
    await popup.show();
}


/**
 * Parse decorators from worldinfo content
 * @param {string} content The content to parse
 * @returns {[string[],string]} The decorators found in the content and the content without decorators
*/

/**
 * Performs a scan on the chat and returns the world info activated.
 * @param {string[]} chat The chat messages to scan, in reverse order.
 * @param {number} maxContext The maximum context size of the generation.
 * @param {boolean} isDryRun Whether to perform a dry run.
 * @param {WIGlobalScanData} globalScanData Chat independent context to be scanned
 * @returns {Promise<WIActivated>} The world info activated.
 */
function convertAgnaiMemoryBook(inputObj) {
    const outputObj = { entries: {} };

    inputObj.entries.forEach((entry, index) => {
        outputObj.entries[index] = {
            ...newWorldInfoEntryTemplate,
            uid: index,
            key: entry.keywords,
            keysecondary: [],
            comment: entry.name,
            content: entry.entry,
            constant: false,
            selective: false,
            vectorized: false,
            selectiveLogic: world_info_logic.AND_ANY,
            order: entry.weight,
            position: 0,
            disable: !entry.enabled,
            addMemo: !!entry.name,
            excludeRecursion: false,
            delayUntilRecursion: false,
            displayIndex: index,
            probability: 100,
            useProbability: true,
            outletName: '',
            group: '',
            groupOverride: false,
            groupWeight: DEFAULT_WEIGHT,
            scanDepth: null,
            caseSensitive: null,
            matchWholeWords: null,
            useGroupScoring: null,
            automationId: '',
            role: extension_prompt_roles.SYSTEM,
            sticky: null,
            cooldown: null,
            delay: null,
            triggers: [],
            ignoreBudget: false,
            activationOnly: false,
        };
    });

    return outputObj;
}

function convertRisuLorebook(inputObj) {
    const outputObj = { entries: {} };

    inputObj.data.forEach((entry, index) => {
        outputObj.entries[index] = {
            ...newWorldInfoEntryTemplate,
            uid: index,
            key: entry.key.split(',').map(x => x.trim()),
            keysecondary: entry.secondkey ? entry.secondkey.split(',').map(x => x.trim()) : [],
            comment: entry.comment,
            content: entry.content,
            constant: entry.alwaysActive,
            selective: entry.selective,
            vectorized: false,
            selectiveLogic: world_info_logic.AND_ANY,
            order: entry.insertorder,
            position: world_info_position.before,
            disable: false,
            addMemo: true,
            excludeRecursion: false,
            delayUntilRecursion: false,
            displayIndex: index,
            probability: entry.activationPercent ?? 100,
            useProbability: entry.activationPercent ?? true,
            outletName: '',
            group: '',
            groupOverride: false,
            groupWeight: DEFAULT_WEIGHT,
            scanDepth: null,
            caseSensitive: null,
            matchWholeWords: null,
            useGroupScoring: null,
            automationId: '',
            role: extension_prompt_roles.SYSTEM,
            sticky: null,
            cooldown: null,
            delay: null,
            triggers: [],
            ignoreBudget: false,
            activationOnly: false,
        };
    });

    return outputObj;
}

function convertNovelLorebook(inputObj) {
    const outputObj = {
        entries: {},
    };

    inputObj.entries.forEach((entry, index) => {
        const displayName = entry.displayName;
        const addMemo = displayName !== undefined && displayName.trim() !== '';

        outputObj.entries[index] = {
            ...newWorldInfoEntryTemplate,
            uid: index,
            key: entry.keys,
            keysecondary: [],
            comment: displayName || '',
            content: entry.text,
            constant: false,
            selective: false,
            vectorized: false,
            selectiveLogic: world_info_logic.AND_ANY,
            order: entry.contextConfig?.budgetPriority ?? 0,
            position: 0,
            disable: !entry.enabled,
            addMemo: addMemo,
            excludeRecursion: false,
            delayUntilRecursion: false,
            displayIndex: index,
            probability: 100,
            useProbability: true,
            outletName: '',
            group: '',
            groupOverride: false,
            groupWeight: DEFAULT_WEIGHT,
            scanDepth: null,
            caseSensitive: null,
            matchWholeWords: null,
            useGroupScoring: null,
            automationId: '',
            role: extension_prompt_roles.SYSTEM,
            sticky: null,
            cooldown: null,
            delay: null,
            triggers: [],
            ignoreBudget: false,
            activationOnly: false,
        };
    });

    return outputObj;
}

export function convertCharacterBook(characterBook) {
    const result = { entries: {}, originalData: characterBook };

    characterBook.entries.forEach((entry, index) => {
        // Not in the spec, but this is needed to find the entry in the original data
        if (entry.id === undefined) {
            entry.id = index;
        }

        result.entries[entry.id] = {
            ...newWorldInfoEntryTemplate,
            uid: entry.id,
            key: entry.keys,
            keysecondary: entry.secondary_keys || [],
            comment: entry.comment || '',
            content: entry.content,
            constant: entry.constant || false,
            selective: entry.selective || false,
            order: entry.insertion_order,
            position: entry.extensions?.position ?? (entry.position === 'before_char' ? world_info_position.before : world_info_position.after),
            excludeRecursion: entry.extensions?.exclude_recursion ?? false,
            preventRecursion: entry.extensions?.prevent_recursion ?? false,
            delayUntilRecursion: entry.extensions?.delay_until_recursion ?? false,
            disable: !entry.enabled,
            addMemo: !!entry.comment,
            displayIndex: entry.extensions?.display_index ?? index,
            probability: entry.extensions?.probability ?? 100,
            useProbability: entry.extensions?.useProbability ?? true,
            depth: entry.extensions?.depth ?? DEFAULT_DEPTH,
            selectiveLogic: entry.extensions?.selectiveLogic ?? world_info_logic.AND_ANY,
            outletName: entry.extensions?.outlet_name ?? '',
            group: entry.extensions?.group ?? '',
            groupOverride: entry.extensions?.group_override ?? false,
            groupWeight: entry.extensions?.group_weight ?? DEFAULT_WEIGHT,
            scanDepth: entry.extensions?.scan_depth ?? null,
            caseSensitive: entry.extensions?.case_sensitive ?? null,
            matchWholeWords: entry.extensions?.match_whole_words ?? null,
            useGroupScoring: entry.extensions?.use_group_scoring ?? null,
            automationId: entry.extensions?.automation_id ?? '',
            role: entry.extensions?.role ?? extension_prompt_roles.SYSTEM,
            vectorized: entry.extensions?.vectorized ?? false,
            sticky: entry.extensions?.sticky ?? null,
            cooldown: entry.extensions?.cooldown ?? null,
            delay: entry.extensions?.delay ?? null,
            matchPersonaDescription: entry.extensions?.match_persona_description ?? false,
            matchCharacterDescription: entry.extensions?.match_character_description ?? false,
            matchCharacterPersonality: entry.extensions?.match_character_personality ?? false,
            matchCharacterDepthPrompt: entry.extensions?.match_character_depth_prompt ?? false,
            matchScenario: entry.extensions?.match_scenario ?? false,
            matchCreatorNotes: entry.extensions?.match_creator_notes ?? false,
            extensions: entry.extensions ?? {},
            triggers: entry.extensions?.triggers || [],
            ignoreBudget: entry.extensions?.ignore_budget ?? false,
            activationOnly: entry.extensions?.activation_only ?? entry.activationOnly ?? false,
        };
    });

    return result;
}

export function setWorldInfoButtonClass(chid, forceValue = undefined) {
    if (forceValue !== undefined) {
        $('#set_character_world, #world_button').toggleClass('world_set', forceValue);
        return;
    }

    if (chid === undefined) {
        return;
    }

    const world = characters[chid]?.data?.extensions?.world;
    const worldSet = hasBoundWorldInfo(world);
    $('#set_character_world, #world_button').toggleClass('world_set', worldSet);
}

export function checkEmbeddedWorld(chid) {
    $('#import_character_info').hide();

    if (chid === undefined) {
        return false;
    }

    if (characters[chid]?.data?.character_book) {
        $('#import_character_info').data('chid', chid).show();

        // Only show the alert once per character
        const checkKey = `AlertWI_${characters[chid].avatar}`;
        const worldName = characters[chid]?.data?.extensions?.world;
        if (!accountStorage.getItem(checkKey) && !hasBoundWorldInfo(worldName)) {
            accountStorage.setItem(checkKey, 'true');

            if (power_user.world_import_dialog) {
                const html = `<h3 data-i18n="This character has an embedded World/Lorebook.">This character has an embedded World/Lorebook.</h3>
                <h3 data-i18n="Would you like to import it now?">Would you like to import it now?</h3>
                <div class="m-b-1" data-i18n="If you want to import it later, select &quot;Import Card Lore&quot; in the &quot;More...&quot; dropdown menu on the character panel.">If you want to import it later, select "Import Card Lore" in the "More..." dropdown menu on the character panel.</div>`;
                const checkResult = (result) => {
                    if (result) {
                        importEmbeddedWorldInfo(true);
                    }
                };
                callGenericPopup(html, POPUP_TYPE.CONFIRM, '', { okButton: translate('Yes') }).then(checkResult);
            }
            else {
                toastr.info(
                    translate('To import and use it, select "Import Card Lore" in the "More..." dropdown menu on the character panel.'),
                    t`${characters[chid].name} has an embedded World/Lorebook`,
                    { timeOut: 5000, extendedTimeOut: 10000 },
                );
            }
        }
        return true;
    }

    return false;
}

export async function importEmbeddedWorldInfo(skipPopup = false) {
    const chid = $('#import_character_info').data('chid');

    if (chid === undefined || chid === -1) {
        return;
    }

    const hasEmbed = checkEmbeddedWorld(chid);

    if (!hasEmbed) {
        return;
    }

    const originalBookName = characters[chid]?.data?.character_book?.name || `${characters[chid]?.name}'s Lorebook`;
    const removedTrailingJsonSuffix = hasTrailingJsonLorebookSuffix(originalBookName);
    const bookName = await getSanitizedFilename(stripTrailingJsonLorebookSuffix(originalBookName));

    if (!bookName) {
        toastr.error(t`Imported lorebook must have a valid name.`, t`World Info`);
        return;
    }

    if (!skipPopup) {
        const confirmation = await Popup.show.confirm(t`Are you sure you want to import '${bookName}'?`, world_names.includes(bookName) ? t`It will overwrite the World/Lorebook with the same name.` : '');
        if (!confirmation) {
            return;
        }
    }

    const convertedBook = convertCharacterBook(characters[chid].data.character_book);

    await saveWorldInfo(bookName, convertedBook, true);
    await updateWorldInfoList();
    $('#character_world').val(bookName).trigger('change');

    maybeNotifyImportedJsonSuffixRemoval(originalBookName, bookName, removedTrailingJsonSuffix);
    toastr.success(t`The world '${bookName}' has been imported and linked to the character successfully.`, t`World/Lorebook imported`);

    const newIndex = world_names.indexOf(bookName);
    if (newIndex >= 0) {
        //show&draw the WI panel before..
        $('#WIDrawerIcon').trigger('click');
        //..auto-opening the new imported WI
        $('#world_editor_select').val(newIndex).trigger('change');
    }

    setWorldInfoButtonClass(chid, true);
}

export function onWorldInfoChange(args, text) {
    if (args !== '__notSlashCommand__') { // if it's a slash command
        const silent = isTrueBoolean(args.silent);
        if (text.trim() !== '') { // and args are provided
            const slashInputSplitText = text.trim().toLowerCase().split(',');

            slashInputSplitText.forEach((worldName) => {
                const wiElement = getWIElement(worldName);
                if (wiElement.length > 0) {
                    const name = wiElement.text();
                    switch (args.state) {
                        case 'off': {
                            if (selected_world_info.includes(name)) {
                                selected_world_info.splice(selected_world_info.indexOf(name), 1);
                                wiElement.prop('selected', false);
                                if (!silent) toastr.success(t`Deactivated world: ${name}`);
                            } else {
                                if (!silent) toastr.error(t`World was not active: ${name}`);
                            }
                            break;
                        }
                        case 'toggle': {
                            if (selected_world_info.includes(name)) {
                                selected_world_info.splice(selected_world_info.indexOf(name), 1);
                                wiElement.prop('selected', false);
                                if (!silent) toastr.success(t`Deactivated world: ${name}`);
                            } else {
                                selected_world_info.push(name);
                                wiElement.prop('selected', true);
                                if (!silent) toastr.success(t`Activated world: ${name}`);
                            }
                            break;
                        }
                        case 'on':
                        default: {
                            selected_world_info.push(name);
                            wiElement.prop('selected', true);
                            if (!silent) toastr.success(t`Activated world: ${name}`);
                        }
                    }
                } else {
                    if (!silent) toastr.error(t`No world found named: ${worldName}`);
                }
            });
            $('#world_info').trigger('change');
        } else { // if no args, unset all worlds
            if (!silent) toastr.success(t`Deactivated all worlds`);
            selected_world_info = [];
            $('#world_info').val(null).trigger('change');
        }
    } else { //if it's a pointer selection
        const tempWorldInfo = [];
        const val = $('#world_info').val();
        const selectedWorlds = (Array.isArray(val) ? val : [val]).filter(value => value !== null && value !== '').map(Number).filter(Number.isInteger);
        if (selectedWorlds.length > 0) {
            selectedWorlds.forEach((worldIndex) => {
                const existingWorldName = globalWorldNames[worldIndex];
                if (existingWorldName) {
                    tempWorldInfo.push(existingWorldName);
                } else {
                    const wiElement = getWIElement(existingWorldName);
                    wiElement.prop('selected', false);
                    toastr.error(t`The world with ${existingWorldName} is invalid or corrupted.`);
                }
            });
        }
        selected_world_info = normalizeArray([...tempWorldInfo, ...getHiddenSelectedWorldInfo()]);
    }

    rememberStandaloneUniverses();
    saveSettingsDebounced();
    eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED);
    return '';
}

/**
 * Imports world info from a file.
 * @param {File} file File to import
 */
export async function importWorldInfo(file) {
    if (!file) {
        return;
    }

    const formData = new FormData();
    formData.append('avatar', file);

    try {
        let jsonData;

        if (file.name.endsWith('.png')) {
            const buffer = new Uint8Array(await getFileBuffer(file));
            jsonData = extractDataFromPng(buffer, 'naidata');
        } else {
            // File should be a JSON file
            jsonData = await parseJsonFile(file);
        }

        if (jsonData === undefined || jsonData === null) {
            toastr.error(t`File is not valid: ${file.name}`);
            return;
        }

        // Convert Novel Lorebook
        if (jsonData.lorebookVersion !== undefined) {
            console.log('Converting Novel Lorebook');
            formData.append('convertedData', JSON.stringify(convertNovelLorebook(jsonData)));
        }

        // Convert Agnai Memory Book
        if (jsonData.kind === 'memory') {
            console.log('Converting Agnai Memory Book');
            formData.append('convertedData', JSON.stringify(convertAgnaiMemoryBook(jsonData)));
        }

        // Convert Risu Lorebook
        if (jsonData.type === 'risu') {
            console.log('Converting Risu Lorebook');
            formData.append('convertedData', JSON.stringify(convertRisuLorebook(jsonData)));
        }
    } catch (error) {
        toastr.error(t`Error parsing file: ${error}`);
        return;
    }

    const originalWorldName = getImportLorebookBaseName(file.name);
    const removedTrailingJsonSuffix = hasTrailingJsonLorebookSuffix(originalWorldName);
    const sanitizedWorldName = await getSanitizedFilename(stripTrailingJsonLorebookSuffix(originalWorldName));
    if (!sanitizedWorldName) {
        toastr.error(t`World file must have a name.`, t`World Info`);
        return false;
    }
    formData.append('storage', getLorebookStorageForRequest(sanitizedWorldName));
    const allowed = await checkOverwriteExistingData('World Info', world_names, sanitizedWorldName, { interactive: true, actionName: 'Import', deleteAction: deleteWorldInfoOnOverwrite });
    if (!allowed) {
        return false;
    }

    try {
        const result = await fetch('/api/worldinfo/import', {
            method: 'POST',
            headers: getRequestHeaders({ omitContentType: true }),
            body: formData,
            cache: 'no-cache',
        });

        if (!result.ok) {
            throw new Error(`Failed to import world info: ${result.statusText}`);
        }

        const data = await result.json();
        if (data?.metadata) {
            upsertWorldInfoItem(data.metadata);
        }
        maybeWarnSecureShadowing(data, data?.name || sanitizedWorldName);

        if (data.name) {
            await updateWorldInfoList();

            const newIndex = world_names.indexOf(data.name);
            if (newIndex >= 0) {
                $('#world_editor_select').val(newIndex).trigger('change');
            }

            maybeNotifyImportedJsonSuffixRemoval(originalWorldName, data.name, Boolean(data.removedTrailingJsonSuffix || removedTrailingJsonSuffix));
            toastr.success(t`World Info "${data.name}" imported successfully!`);
        }
    } catch (error) {
        console.error('Error importing world info:', error);
        toastr.error(t`Failed to import World Info`);
    }
}

/**
 * Forces the world info editor to open on a specific world.
 * @param {string} worldName The name of the world to open
 * @param {number|null} targetUid Optional visible entry to open
 */
export function openWorldInfoEditor(worldName, targetUid = null) {
    if (targetUid !== null && (!world_names.includes(worldName) || !Number.isSafeInteger(targetUid) || targetUid < 0)) {
        toastr.warning(translate('Lorebook entry is unavailable.'));
        return;
    }
    if (!$('#WorldInfo').is(':visible')) {
        $('#WIDrawerIcon').trigger('click');
    }
    const index = world_names.indexOf(worldName);
    $('#world_editor_select').val(index).trigger('change', [targetUid]);
}

/**
 * Assigns a lorebook to the current chat.
 * @param {JQuery.ClickEvent<Document, undefined, any, any>} event Pointer event
 * @returns {Promise<void>}
 */
export async function assignLorebookToChat(event) {
    const selectedName = chat_metadata[METADATA_KEY];

    if (selectedName && event.altKey) {
        openWorldInfoEditor(selectedName);
        return;
    }

    const template = $(await renderTemplateAsync('chatLorebook'));

    const worldSelect = template.find('select');
    const chatName = template.find('.chat_name');
    chatName.text(getCurrentChatId());

    for (const worldName of world_names.filter(name => !isReservedTemplateWorldName(name))) {
        const option = document.createElement('option');
        option.value = worldName;
        option.innerText = worldName;
        option.selected = selectedName === worldName;
        worldSelect.append(option);
    }

    let persistedName = selectedName;
    worldSelect.on('change', async function () {
        const worldName = $(this).val();
        worldSelect.prop('disabled', true);

        if (worldName) {
            chat_metadata[METADATA_KEY] = worldName;
            $('.chat_lorebook_button').addClass('world_set');
        } else {
            delete chat_metadata[METADATA_KEY];
            $('.chat_lorebook_button').removeClass('world_set');
        }

        try {
            const saveResult = await saveMetadata();
            if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
                if (persistedName) {
                    chat_metadata[METADATA_KEY] = persistedName;
                } else {
                    delete chat_metadata[METADATA_KEY];
                }
                worldSelect.val(persistedName || '');
                $('.chat_lorebook_button').toggleClass('world_set', Boolean(persistedName));
            } else {
                persistedName = worldName;
            }
        } finally {
            worldSelect.prop('disabled', false);
        }
    });

    await callGenericPopup(template, POPUP_TYPE.TEXT, '', {
        onOpen: popup => worldSelect.select2({
            width: '100%',
            minimumResultsForSearch: 0,
            searchInputPlaceholder: t`Search...`,
            dropdownParent: $(popup.dlg),
        }),
    });
}

/**
 * Prompts for the target lorebook and whether the selected entries should be moved or copied.
 *
 * @param {string} sourceWorld - The source lorebook.
 * @param {string} [sourceLabel=''] - The display label used in the popup message.
 * @returns {Promise<{targetLorebookName: string, deleteOriginal: boolean} | null>} The chosen target and mode, or null if cancelled.
 */
export async function promptWorldInfoMoveTarget(sourceWorld, sourceLabel = '') {
    const selectableWorlds = Array.isArray(world_names) ? world_names.filter(worldName => worldName !== sourceWorld) : [];
    if (selectableWorlds.length === 0) {
        toastr.warning(t`There are no other lorebooks to move to.`);
        return null;
    }

    const select = document.createElement('select');
    select.id = 'move_entry_target_select';
    select.classList.add('text_pole', 'wide100p', 'marginTop10');

    const defaultOption = document.createElement('option');
    defaultOption.value = '';
    defaultOption.textContent = t`-- ${t`Select Target Lorebook`} --`;
    select.appendChild(defaultOption);

    for (const worldName of selectableWorlds) {
        const option = document.createElement('option');
        option.value = worldName;
        option.textContent = worldName;
        select.appendChild(option);
    }

    const wrapper = document.createElement('div');
    wrapper.textContent = sourceLabel ? `Move/Copy ${sourceLabel} to:` : 'Move/Copy entry to:';

    const container = document.createElement('div');
    container.appendChild(wrapper);
    container.appendChild(select);

    let selectedWorldName = '';
    select.addEventListener('change', function () {
        selectedWorldName = String(this.value || '');
    });

    const popup = new Popup(container, POPUP_TYPE.CONFIRM, '', {
        cancelButton: t`Cancel`,
        customButtons: [
            { text: t`Move`, result: POPUP_RESULT.CUSTOM1 },
            { text: t`Copy`, result: POPUP_RESULT.CUSTOM2 },
        ],
    });
    popup.okButton.style.display = 'none';
    const popupConfirm = await popup.show();
    if (!popupConfirm) {
        return null;
    }

    if (!selectedWorldName) {
        toastr.warning(t`Please select a target lorebook.`);
        return null;
    }

    return {
        targetLorebookName: selectedWorldName,
        deleteOriginal: popupConfirm === POPUP_RESULT.CUSTOM1,
    };
}

/**
 * Moves one or more World Info entries from a source lorebook to a target lorebook.
 *
 * @param {string} sourceName - The name of the source lorebook file.
 * @param {string} targetName - The name of the target lorebook file.
 * @param {Array<string|number>|string|number} uids - The UID or UIDs of the entries to move from the source lorebook.
 * @param {Object} options - Additional options for the move operation.
 * @param {boolean} [options.deleteOriginal=true] - Whether to delete the original entries from the source lorebook after moving them.
 * @returns {Promise<boolean>} True if the move was successful, false otherwise.
 */
export async function moveWorldInfoEntries(sourceName, targetName, uids, { deleteOriginal = true } = {}) {
    if (sourceName === targetName) {
        return false;
    }

    if (!world_names.includes(sourceName)) {
        toastr.error(t`Source lorebook '${sourceName}' not found.`);
        console.error(`[WI Move] Source lorebook '${sourceName}' does not exist.`);
        return false;
    }

    if (!world_names.includes(targetName)) {
        toastr.error(t`Target lorebook '${targetName}' not found.`);
        console.error(`[WI Move] Target lorebook '${targetName}' does not exist.`);
        return false;
    }

    const entryUidStrings = Array.from(new Set((Array.isArray(uids) ? uids : [uids]).map(uid => String(uid))));
    if (!entryUidStrings.length) {
        toastr.warning(t`No lorebook entries selected.`);
        return false;
    }

    try {
        const sourceData = await loadWorldInfo(sourceName);
        const targetData = await loadWorldInfo(targetName);

        if (!sourceData?.entries) {
            toastr.error(t`Failed to load data for source lorebook '${sourceName}'.`);
            console.error(`[WI Move] Could not load source data for '${sourceName}'.`);
            return false;
        }
        if (!targetData?.entries) {
            toastr.error(t`Failed to load data for target lorebook '${targetName}'.`);
            console.error(`[WI Move] Could not load target data for '${targetName}'.`);
            return false;
        }

        const originalTargetData = deleteOriginal ? structuredClone(targetData) : null;
        const sourceEntries = entryUidStrings.map(uid => sourceData.entries[uid]);
        if (sourceEntries.some(entry => !entry)) {
            toastr.error(t`One or more selected entries were not found in source lorebook '${sourceName}'.`);
            console.error(`[WI Move] Missing selected entries in '${sourceName}'.`, entryUidStrings);
            return false;
        }

        let maxDisplayIndex = Object.values(targetData.entries).reduce((max, entry) => Math.max(max, entry.displayIndex ?? -1), -1);
        for (const sourceEntry of sourceEntries) {
            const entryToMove = structuredClone(sourceEntry);
            const newUid = getFreeWorldEntryUid(targetData);
            if (!Number.isInteger(newUid)) {
                console.error(`[WI Move] Failed to get a free UID in '${targetName}'.`);
                return false;
            }

            entryToMove.uid = newUid;
            entryToMove.displayIndex = ++maxDisplayIndex;
            targetData.entries[newUid] = entryToMove;
        }

        if (deleteOriginal) {
            for (const entryUid of entryUidStrings) {
                delete sourceData.entries[entryUid];
                deleteWIOriginalDataValue(sourceData, entryUid);
            }
        }

        await saveWorldInfo(targetName, targetData, true);
        if (deleteOriginal) {
            try {
                await saveWorldInfo(sourceName, sourceData, true);
            } catch (sourceSaveError) {
                try {
                    await saveWorldInfo(targetName, originalTargetData, true);
                    toastr.error(t`Could not complete the move because saving the source lorebook failed. The copied entries were rolled back from '${targetName}'.`);
                } catch (rollbackError) {
                    toastr.error(t`Could not complete the move because saving the source lorebook failed, and rolling back '${targetName}' also failed. The entries may now exist in both lorebooks.`);
                    console.error('[WI Move] Failed to rollback target lorebook after source save failure.', rollbackError);
                }

                const currentEditorBookIndex = Number($('#world_editor_select').val());
                if (!isNaN(currentEditorBookIndex)) {
                    const currentEditorBookName = world_names[currentEditorBookIndex];
                    if (currentEditorBookName === sourceName || currentEditorBookName === targetName) {
                        reloadEditor(currentEditorBookName);
                    }
                }

                console.error('[WI Move] Failed to save source lorebook after target save.', sourceSaveError);
                return false;
            }
        }

        const currentEditorBookIndex = Number($('#world_editor_select').val());
        if (!isNaN(currentEditorBookIndex)) {
            const currentEditorBookName = world_names[currentEditorBookIndex];
            if (currentEditorBookName === sourceName || currentEditorBookName === targetName) {
                reloadEditor(currentEditorBookName);
            }
        }

        const entryLabel = entryUidStrings.length === 1 ? t`Entry` : `${entryUidStrings.length} entries`;
        toastr.success(deleteOriginal
            ? t`${entryLabel} moved successfully from '${sourceName}' to '${targetName}'.`
            : t`${entryLabel} copied successfully to '${targetName}'.`);

        return true;
    } catch (error) {
        toastr.error(t`An unexpected error occurred while moving the entry: ${error.message}`);
        console.error('[WI Move] Unexpected error:', error);
        return false;
    }
}

function updateWorldInfoSharedManageButton(name = '') {
    const button = $('#world_shared_manage');
    const item = getWorldInfoItem(name);

    if (!item) {
        button.addClass('disabled');
        button.attr('title', translate('Share or manage shared lorebook owners'));
        button.attr('aria-label', translate('Share or manage shared lorebook owners'));
        return;
    }

    if (item.sharingMode === 'shared') {
        const canManageOwners = Boolean(item.canManageOwners);
        button.toggleClass('disabled', !canManageOwners);
        button.attr('title', canManageOwners ? 'Manage shared lorebook owners' : getWorldInfoReadOnlyMessage(item));
        button.attr('aria-label', canManageOwners ? 'Manage shared lorebook owners' : 'Shared lorebook owner management is unavailable');
        return;
    }

    button.toggleClass('disabled', item.storage !== 'user' && item.storage !== 'secure');
    button.attr('title', translate('Convert this lorebook to a shared secure lorebook'));
    button.attr('aria-label', translate('Convert this lorebook to a shared secure lorebook'));
}

function updateWorldInfoCheckoutButton(name = '') {
    const button = $('#world_checkout_toggle');
    const labelElement = $('#world_checkout_toggle_label');
    const item = getWorldInfoItem(name);

    if (!item || item.sharingMode !== 'shared') {
        button.hide().addClass('disabled');
        labelElement.text(translate('Check Out'));
        button.attr('title', translate('Check out lorebook for editing'));
        button.attr('aria-label', translate('Check out lorebook for editing'));
        return;
    }

    button.show();
    if (item.checkoutState === 'self') {
        labelElement.text(translate('Check In'));
        button.toggleClass('disabled', !item.canCheckIn);
        button.attr('title', translate('Check in shared lorebook'));
        button.attr('aria-label', translate('Check in shared lorebook'));
        return;
    }

    if (item.checkoutState === 'other') {
        const lockedLabel = item.canForceCheckout ? 'Force Check Out' : 'Locked';
        labelElement.text(lockedLabel);
        button.toggleClass('disabled', !item.canForceCheckout);
        button.attr('title', item.checkedOutBy
            ? `Checked out by ${item.checkedOutBy}`
            : 'This shared lorebook is checked out by another owner');
        button.attr('aria-label', t`Shared lorebook checked out by ${item.checkedOutBy || 'another owner'}`);
        return;
    }

    labelElement.text(translate('Check Out'));
    button.toggleClass('disabled', !item.canCheckOut);
    button.attr('title', translate('Check out shared lorebook'));
    button.attr('aria-label', translate('Check out shared lorebook'));
}

function updateWorldInfoCheckoutStatus(name = '', data = null) {
    const item = getResolvedWorldInfoItem(name, data);
    const status = $('#world_checkout_status');

    if (!isSharedSecureLorebook(item)) {
        status.hide().empty();
        return;
    }

    const text = item.checkoutState === 'self'
        ? item.checkedOutAt
            ? t`Checked out by you since ${item.checkedOutAt}.`
            : translate('Checked out by you.')
        : item.checkoutState === 'other'
            ? t`Checked out by ${item.checkedOutBy || translate('another owner')}.`
            : translate('Shared lorebook is currently available for checkout.');

    const readOnlyMessage = item.checkoutState === 'other'
        ? translate('Check out is required before editing.')
        : isSharedLorebookReadOnly(item)
            ? getWorldInfoReadOnlyMessage(item)
            : '';
    status.text([text, readOnlyMessage].filter(Boolean).join(' ')).show();
}

function applyWorldInfoReadOnlyState(name = '', data = null) {
    const item = getResolvedWorldInfoItem(name, data);
    const isReadOnly = isSharedLorebookReadOnly(item);
    updateWorldInfoMutationButtonState(name, data);

    const entriesList = $('#world_popup_entries_list');
    entriesList.find('input, textarea, select, button').prop('disabled', isReadOnly);
    entriesList.find('.duplicate_entry_button, .delete_entry_button, .move_entry_button, .killSwitch, .drag-handle, .wi-bulk-select-slot, .editor_maximize')
        .toggleClass('disabled', isReadOnly)
        .css('pointer-events', isReadOnly ? 'none' : '');
    entriesList.find('.select2-hidden-accessible').each(function () {
        $(this).prop('disabled', isReadOnly).trigger('change.select2');
    });
}

export async function moveWorldInfoEntry(sourceName, targetName, uid, { deleteOriginal = true } = {}) {
    return moveWorldInfoEntries(sourceName, targetName, [uid], { deleteOriginal });
}


/**
 * Updates the primary world info linked to a character.
 * Can also unset it to null.
 * @param {string} name - The name of the world info to link to the character.
 */
export async function charUpdatePrimaryWorld(name) {
    const previousValue = $('#character_world').val();
    $('#character_world').val(name);

    console.debug('Character world selected:', name);

    if (menu_type == 'create') {
        create_save.world = name;
        return;
    }

    if (previousValue && !name) {
        try {
            // Dirty hack to remove embedded lorebook from character JSON data.
            const data = JSON.parse(String($('#character_json_data').val()));

            if (data?.data?.character_book) {
                data.data.character_book = undefined;
            }

            $('#character_json_data').val(JSON.stringify(data));
            toastr.info(t`Embedded lorebook will be removed from this character.`);
        } catch {
            console.error('Failed to parse character JSON data.');
        }
    }

    markCharacterEditorDirty();

    setWorldInfoButtonClass(undefined, !!name);
}

/**
 * Adds one or more auxiliary world books to a character.
 * @param {string} characterKey - The key of the character to add auxiliary world books to
 * @param {string|string[]} nameOrNames - The name or names of the auxiliary world books to add
 */
export async function charUpdateAddAuxWorld(characterKey, nameOrNames) {
    const fileName = getCharaFilename(null, { manualAvatarKey: characterKey });
    const toAdd = Array.isArray(nameOrNames) ? nameOrNames : [nameOrNames];
    const state = getCharacterExtraBookState(fileName);
    const existingBooks = state.hasMetadataValue ? state.metadataBooks : state.mergedBooks;
    await charSetAuxWorlds(fileName, [...existingBooks, ...toAdd]);
}

/**
 * Replaces the entire list of auxiliary world books for a character.
 * @param {string} fileName - The filename of the character to update
 * @param {string[]} books - The new list of auxiliary world books to replace the existing list with
 */
export async function charSetAuxWorlds(fileName, books) {
    const nextBooks = normalizeArray(Array.isArray(books) ? books : []);

    if (menu_type === 'create') {
        create_save.extra_books = nextBooks;
        create_save.extensions = create_save.extensions || {};
        create_save.extensions.aikobots = create_save.extensions.aikobots || {};

        if (nextBooks.length > 0) {
            create_save.extensions.aikobots.secure_lorebooks = [...nextBooks];
        } else {
            delete create_save.extensions.aikobots.secure_lorebooks;
            if (Object.keys(create_save.extensions.aikobots).length === 0) {
                delete create_save.extensions.aikobots;
            }
        }
        return;
    }

    const characterIndex = resolveCharacterIndexFromFileName(fileName);
    if (characterIndex === -1) {
        return;
    }

    if (!canEditCharacterMetadata(characterIndex)) {
        toastr.info(t`Only the character's owner and site admins may access character lore for this character.`, t`Character locked`);
        return;
    }

    await setCharacterExtraBooks(characterIndex, nextBooks);
}

export function initWorldInfo() {
    $('#world_universe_info').on('click', () => {
        const name = world_names[Number($('#world_editor_select').val())];
        void showUniverseInfo(getWorldInfoItem(name), item => {
            upsertWorldInfoItem(item);
            updateWorldInfoStorageButton(name);
        });
    });
    $('#world_universe_export_json').on('click', () => downloadUniverseDirectory());
    $('#world_standalone_universe').on('change', async function () {
        const name = world_names[Number($('#world_editor_select').val())];
        $(this).prop('disabled', true);
        try {
            const response = await fetch('/api/worldinfo/standalone-universe', {
                method: 'POST', headers: getRequestHeaders(),
                body: JSON.stringify({ name, enabled: this.checked }),
            });
            if (!response.ok) throw new Error('Designation update failed');
            upsertWorldInfoItem(await response.json());
            await refreshStandaloneUniverses();
        } catch {
            toastr.error(t`Could not update standalone universe availability.`, t`World Info`);
        } finally {
            const selectedIndex = $('#world_editor_select').val();
            updateWorldInfoStorageButton(selectedIndex === '' ? '' : world_names[Number(selectedIndex)]);
        }
    });
    const refreshSelectedUniverses = () => {
        if (!document.hidden && selected_world_info.some(name => world_info.standaloneUniverses?.includes(name))) {
            void refreshStandaloneUniverses();
        }
    };
    document.addEventListener('visibilitychange', refreshSelectedUniverses);
    setInterval(refreshSelectedUniverses, 60_000);
    $('#world_info').on('mousedown change', async function (e) {
        // If there's no world names, don't do anything
        if (globalWorldNames.length === 0) {
            e.preventDefault();
            return;
        }

        onWorldInfoChange('__notSlashCommand__');
    });

    //**************************WORLD INFO IMPORT EXPORT*************************//
    $('#world_import_button').on('click', function () {
        $('#world_import_file').trigger('click');
    });

    $('#world_import_file').on('change', async function (e) {
        if (!(e.target instanceof HTMLInputElement)) {
            return;
        }

        const file = e.target.files[0];

        await importWorldInfo(file);

        // Will allow to select the same file twice in a row
        e.target.value = '';
    });

    $('#world_create_button').on('click', async () => {
        const tempName = getFreeWorldName();
        const finalName = await Popup.show.input(t`Create a new World Info`, t`Enter a name for the new file:`, tempName);

        if (finalName) {
            await createNewWorldInfo(finalName, { interactive: true });
        }
    });

    $('#world_editor_select').on('change', async (_event, targetUid = null) => {
        $('#world_info_search').val('');
        worldInfoFilter.setFilterData(FILTER_TYPES.WORLD_INFO_SEARCH, '', true);
        const selectedIndex = String($('#world_editor_select').find(':selected').val());
        $('#world_lorebook_ordering').off('click').on('click', nullWorldInfo);
        const worldName = selectedIndex === '' ? '' : world_names[selectedIndex];

        if (worldInfoBulkMoveState.lorebookName !== worldName) {
            resetWorldInfoBulkMoveState(worldName);
        }

        if (selectedIndex === '') {
            updateWorldInfoStorageButton('');
            await hideWorldEditor();
        } else {
            updateWorldInfoStorageButton(worldName);
            if (targetUid === null) {
                await showWorldEditor(worldName);
            } else {
                try {
                    await showWorldEditor(worldName, targetUid);
                } catch {
                    toastr.warning(translate('Lorebook entry is unavailable.'));
                }
            }
        }
    });

    const saveSettings = () => {
        saveSettingsDebounced();
        eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED);
    };

    $('#world_info_depth').on('input', function () {
        world_info_depth = Number($(this).val());
        $('#world_info_depth_counter').val($(this).val());
        saveSettings();
    });

    $('#world_info_min_activations').on('input', function () {
        world_info_min_activations = Number($(this).val());
        $('#world_info_min_activations_counter').val(world_info_min_activations);

        if (world_info_min_activations !== 0 && world_info_max_recursion_steps !== 0) {
            $('#world_info_max_recursion_steps').val(0).trigger('input');
            flashHighlight($('#world_info_max_recursion_steps').parent()); // flash the other control to show it has changed
            console.info('[WI] Max recursion steps set to 0, as min activations is set to', world_info_min_activations);
        } else {
            saveSettings();
        }
    });

    $('#world_info_min_activations_depth_max').on('input', function () {
        world_info_min_activations_depth_max = Number($(this).val());
        $('#world_info_min_activations_depth_max_counter').val($(this).val());
        saveSettings();
    });

    $('#world_info_budget').on('input', function () {
        world_info_budget = Number($(this).val());
        $('#world_info_budget_counter').val($(this).val());
        saveSettings();
    });

    $('#world_info_include_names').on('input', function () {
        world_info_include_names = !!$(this).prop('checked');
        saveSettings();
    });

    $('#world_info_recursive').on('input', function () {
        world_info_recursive = !!$(this).prop('checked');
        saveSettings();
    });

    $('#world_info_case_sensitive').on('input', function () {
        world_info_case_sensitive = !!$(this).prop('checked');
        saveSettings();
    });

    $('#world_info_match_whole_words').on('input', function () {
        world_info_match_whole_words = !!$(this).prop('checked');
        saveSettings();
    });

    $('#world_info_overflow_alert').on('change', function () {
        world_info_overflow_alert = !!$(this).prop('checked');
        saveSettingsDebounced();
    });

    $('#world_info_use_group_scoring').on('change', function () {
        world_info_use_group_scoring = !!$(this).prop('checked');
        saveSettingsDebounced();
    });

    $('#world_info_budget_cap').on('input', function () {
        world_info_budget_cap = Number($(this).val());
        $('#world_info_budget_cap_counter').val(world_info_budget_cap);
        saveSettings();
    });

    $('#world_info_max_recursion_steps').on('input', function () {
        world_info_max_recursion_steps = Number($(this).val());
        $('#world_info_max_recursion_steps_counter').val(world_info_max_recursion_steps);
        if (world_info_max_recursion_steps !== 0 && world_info_min_activations !== 0) {
            $('#world_info_min_activations').val(0).trigger('input');
            flashHighlight($('#world_info_min_activations').parent()); // flash the other control to show it has changed
            console.info('[WI] Min activations set to 0, as max recursion steps is set to', world_info_max_recursion_steps);
        } else {
            saveSettings();
        }
    });

    $('#world_button').on('click', async function (event) {
        const openSetWorldMenu = () => $('#char-management-dropdown').val($('#set_character_world').val()).trigger('change');
        const chid = $('#set_character_world').data('chid');

        if (chid === -1) {
            openSetWorldMenu();
            return;
        }

        const ownerHandle = String(characters[chid]?.data?.extensions?.aikobots?.owner_handle || '').trim();
        if (ownerHandle && !canEditCharacterMetadata(chid)) {
            toastr.info(t`Only the character's owner and site admins may access character lore for this character.`, t`Character locked`);
            return;
        }

        const worldName = characters[chid]?.data?.extensions?.world;
        const hasEmbed = checkEmbeddedWorld(chid);
        const openBindingPanel = event.shiftKey || event.altKey;
        if (worldName && world_names.includes(worldName) && !openBindingPanel) {
            openWorldInfoEditor(worldName);
        } else if (hasEmbed && !openBindingPanel) {
            await importEmbeddedWorldInfo();
            markCharacterEditorDirty();
        }
        else {
            openSetWorldMenu();
        }
    });

    const debouncedWorldInfoSearch = debounce((searchQuery) => {
        worldInfoFilter.setFilterData(FILTER_TYPES.WORLD_INFO_SEARCH, searchQuery);
    });
    $('#world_info_search').on('input', function () {
        const searchQuery = $(this).val();
        debouncedWorldInfoSearch(searchQuery);
    });

    $('#world_refresh').on('click', () => {
        updateEditor(navigation_option.previous);
    });

    $('#world_info_sort_order').on('change', async function () {
        const option = $(this).find(':selected');
        if (option.data('rule') === 'search') {
            return;
        }

        const value = normalizeWorldInfoSortOrder(option.val());
        if (value === null) {
            $(this).val(DEFAULT_WORLD_INFO_SORT_ORDER);
            return;
        }

        $(this).prop('disabled', true);
        try {
            await updateWorldInfoSortOrder(value);
        } finally {
            $(this).prop('disabled', false);
        }
    });

    $(document).on('click', '.chat_lorebook_button', assignLorebookToChat);

    // Not needed on mobile
    if (!isMobile()) {
        $('#world_editor_select').select2({
            placeholder: t`--- Pick to Edit ---`,
            searchInputPlaceholder: t`Search...`,
            allowClear: true,
            closeOnSelect: true,
            multiple: false,
        });

        $('#world_info').select2({
            width: '100%',
            placeholder: t`No Worlds active. Click here to select.`,
            allowClear: true,
            closeOnSelect: false,
        });

        // Subscribe world loading to the select2 multiselect items (We need to target the specific select2 control)
        select2ChoiceClickSubscribe($('#world_info'), target => {
            const name = $(target).text();
            const selectedIndex = world_names.indexOf(name);
            const alreadySelectedInEditor = $('#world_editor_select option:selected').text() === name;
            if (selectedIndex !== -1 && !alreadySelectedInEditor) {
                $('#world_editor_select').val(selectedIndex).trigger('change');
                console.log('Quick selection of world', name);
            } else {
                console.warn('lets not reload an already loaded list yes?');
            }
        }, { buttonStyle: true, closeDrawer: true });
    }

    $('#WorldInfo').on('scroll', () => {
        $('.world_entry input[name="group"], .world_entry input[name="automationId"]').each((_, el) => {
            const instance = $(el).autocomplete('instance');

            if (instance !== undefined) {
                $(el).autocomplete('close');
            }
        });
    });
}
