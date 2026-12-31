// Move chat functions here from script.js (eventually)

import { Popper, css, DOMPurify } from '../lib.js';
import {
    addCopyToCodeBlocks,
    appendMediaToMessage,
    characters,
    chat,
    eventSource,
    event_types,
    getCurrentChatId,
    getRequestHeaders,
    name1,
    name2,
    reloadCurrentChat,
    saveSettingsDebounced,
    setCurrentChatStorageMode,
    this_chid,
    saveChatConditional,
    saveSingleMessageMutation,
    syncSelectedSwipeFields,
    captureMessageTarget,
    isCurrentChatSqlite,
    canUpdateStoredMessage,
    isChatSynchronized,
    saveChatDebounced,
    chat_metadata,
    neutralCharacterName,
    updateChatMetadata,
    system_message_types,
    converter,
    substituteParams,
    getSystemMessageByType,
    printMessages,
    clearChat,
    refreshSwipeButtons,
    getMediaIndex,
    getMediaDisplay,
    chatElement,
    hydrateCurrentChatForEditing,
    isHistoricalChatMessage,
    queueAcknowledgedChatRevisionRequest,
    warnStaleChatSave,
    isPromptHiddenChatMessage,
    flushDebouncedChatSave,
    CHAT_SAVE_RESULT,
} from '../script.js';
import { selected_group } from './group-chats.js';
import { power_user } from './power-user.js';
import {
    extractTextFromHTML,
    extractTextFromMarkdown,
    extractTextFromPDF,
    extractTextFromEpub,
    getBase64Async,
    getStringHash,
    humanFileSize,
    saveBase64AsFile,
    extractTextFromOffice,
    download,
    getFileText,
    getFileExtension,
    convertTextToBase64,
    isSameFile,
    arraysEqual,
    clamp,
    appendErrorCode,
} from './utils.js';
import { extension_settings, renderExtensionTemplateAsync, saveMetadataDebounced } from './extensions.js';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup } from './popup.js';
import { ScraperManager } from './scrapers.js';
import { DragAndDropHandler } from './dragdrop.js';
import { renderTemplateAsync } from './templates.js';
import { t, translate } from './i18n.js';
import { humanizedDateTime } from './RossAscends-mods.js';
import { accountStorage } from './util/AccountStorage.js';
import { MEDIA_DISPLAY, MEDIA_SOURCE, MEDIA_TYPE, SCROLL_BEHAVIOR, SWIPE_DIRECTION } from './constants.js';

/**
 * @typedef {Object} FileAttachment
 * @property {string} url File URL
 * @property {number} size File size
 * @property {string} name File name
 * @property {number} created Timestamp
 * @property {string} [text] File text
 */

/**
 * @typedef {function} ConverterFunction
 * @param {File} file File object
 * @returns {Promise<string>} Converted file text
 */

const fileSizeLimit = 1024 * 1024 * 350; // 350 MB
const pendingImageAttachments = [];
const pendingLegacyImageBackfills = new Set();
const ATTACHMENT_SOURCE = {
    GLOBAL: 'global',
    CHARACTER: 'character',
    CHAT: 'chat',
};

function isImageAttachment(attachment) {
    return attachment?.type === MEDIA_TYPE.IMAGE;
}

function isRemoteUrl(url) {
    return /^https?:\/\//i.test(String(url || ''));
}

function isInternalImageUrl(url) {
    return /(^|\/)user\/images\//i.test(String(url || ''));
}

function normalizeInternalImageUrl(url) {
    const normalizedUrl = String(url || '').trim();
    if (!isInternalImageUrl(normalizedUrl)) {
        return '';
    }

    try {
        const parsedUrl = new URL(normalizedUrl, window.location.origin);
        if (parsedUrl.origin === window.location.origin) {
            return parsedUrl.pathname;
        }
    } catch {
        // Fall through to raw relative path handling.
    }

    return isRemoteUrl(normalizedUrl) ? '' : normalizedUrl;
}

function isLikelyImageUrl(url) {
    const normalizedUrl = String(url || '').trim();
    if (!normalizedUrl) {
        return false;
    }

    if (normalizeInternalImageUrl(normalizedUrl)) {
        return true;
    }

    try {
        const parsedUrl = new URL(normalizedUrl, window.location.origin);
        return /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i.test(parsedUrl.pathname);
    } catch {
        return /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i.test(normalizedUrl);
    }
}

function insertTextIntoTextarea(textarea, text, start = textarea.selectionStart, end = textarea.selectionEnd) {
    if (!(textarea instanceof HTMLTextAreaElement)) {
        return;
    }

    const normalizedStart = clamp(Number(start), 0, textarea.value.length);
    const normalizedEnd = clamp(Number(end), normalizedStart, textarea.value.length);
    textarea.setRangeText(String(text || ''), normalizedStart, normalizedEnd, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function getMediaContentUrl(mediaId) {
    return mediaId ? `/api/media/${encodeURIComponent(mediaId)}/content` : '';
}

function getAttachmentLegacyUrl(attachment) {
    if (!attachment || typeof attachment !== 'object') {
        return '';
    }

    if (typeof attachment.__legacyUrl === 'string') {
        return attachment.__legacyUrl;
    }

    const descriptor = Object.getOwnPropertyDescriptor(attachment, 'url');
    if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        return String(descriptor.value || '');
    }

    return '';
}

export function getMediaAttachmentUrl(attachment) {
    if (!attachment || attachment.status === 'unavailable') {
        return '';
    }

    if (isImageAttachment(attachment) && attachment.mediaId) {
        return getMediaContentUrl(attachment.mediaId);
    }

    return getAttachmentLegacyUrl(attachment);
}

export function hydrateMediaAttachment(attachment) {
    if (!attachment || typeof attachment !== 'object' || !isImageAttachment(attachment)) {
        return attachment;
    }

    const descriptor = Object.getOwnPropertyDescriptor(attachment, 'url');
    if (!descriptor || descriptor.enumerable) {
        const currentUrl = getAttachmentLegacyUrl(attachment) || String(attachment.url || '');
        Object.defineProperty(attachment, '__legacyUrl', {
            value: currentUrl,
            enumerable: false,
            configurable: true,
            writable: true,
        });
        delete attachment.url;
        Object.defineProperty(attachment, 'url', {
            enumerable: false,
            configurable: true,
            get() {
                return getMediaAttachmentUrl(this);
            },
            set(value) {
                Object.defineProperty(this, '__legacyUrl', {
                    value: String(value || ''),
                    enumerable: false,
                    configurable: true,
                    writable: true,
                });
            },
        });
    }

    return attachment;
}

export function markImageAttachmentUnavailable(attachment, message = 'Image attachment is unavailable.') {
    if (!attachment || typeof attachment !== 'object') {
        return attachment;
    }

    const currentUrl = getAttachmentLegacyUrl(attachment) || String(attachment.url || '');
    attachment.status = 'unavailable';
    attachment.error = String(message || 'Image attachment is unavailable.');
    if (!attachment.originalUrl && currentUrl) {
        attachment.originalUrl = currentUrl;
    }
    if (!attachment.mediaId && Object.prototype.hasOwnProperty.call(attachment, 'url')) {
        delete attachment.url;
    }
    return hydrateMediaAttachment(attachment);
}

async function registerExistingImageAttachment(url) {
    const response = await fetch('/api/media/register-existing-image', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ url }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Failed to register internal image' }));
        throw new Error(error.error || 'Failed to register internal image');
    }

    return await response.json();
}

async function ingestImageAttachment(base64Data, mimeType, { filename = '', title = '', source = MEDIA_SOURCE.UPLOAD, sourceUrl = '' } = {}) {
    const response = await fetch('/api/media/ingest-image', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            data: base64Data,
            mimeType,
            filename,
            sourceUrl,
        }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Failed to ingest image' }));
        throw new Error(error.error || 'Failed to ingest image');
    }

    const payload = await response.json();
    return hydrateMediaAttachment({
        mediaId: String(payload.mediaId || ''),
        type: MEDIA_TYPE.IMAGE,
        title,
        source,
        status: 'ready',
        ...(sourceUrl ? { originalUrl: sourceUrl } : {}),
    });
}

async function blobToBase64(blob) {
    const file = new File([blob], 'attachment', { type: blob.type || 'application/octet-stream' });
    return String(await getBase64Async(file)).split(',')[1];
}

export async function createImageAttachmentFromUrl(url, { title = '', source = MEDIA_SOURCE.UPLOAD, filename = '', unavailableOnFailure = false } = {}) {
    const normalizedUrl = String(url || '').trim();
    if (!normalizedUrl) {
        return null;
    }

    try {
        if (normalizedUrl.startsWith('data:')) {
            const separatorIndex = normalizedUrl.indexOf(',');
            const header = separatorIndex >= 0 ? normalizedUrl.slice(0, separatorIndex) : normalizedUrl;
            const mimeType = /^data:([^;,]+)/i.exec(header)?.[1] || 'image/png';
            const base64Data = separatorIndex >= 0 ? normalizedUrl.slice(separatorIndex + 1) : '';
            if (!base64Data) {
                throw new Error('Invalid data URL: missing base64 data');
            }
            return await ingestImageAttachment(base64Data, mimeType, { filename, title, source });
        }

        const internalImageUrl = normalizeInternalImageUrl(normalizedUrl);
        if (internalImageUrl) {
            const payload = await registerExistingImageAttachment(internalImageUrl);
            return hydrateMediaAttachment({
                mediaId: String(payload.mediaId || ''),
                type: MEDIA_TYPE.IMAGE,
                title,
                source,
                status: 'ready',
            });
        }

        if (isRemoteUrl(normalizedUrl)) {
            const imageResponse = await fetch(normalizedUrl);
            if (!imageResponse.ok) {
                throw new Error(`Remote image request failed: ${imageResponse.status}`);
            }

            const blob = await imageResponse.blob();
            if (!String(blob.type || '').startsWith('image/')) {
                throw new Error('Remote URL did not return an image');
            }

            const base64Data = await blobToBase64(blob);
            return await ingestImageAttachment(base64Data, blob.type, {
                filename,
                title,
                source,
                sourceUrl: normalizedUrl,
            });
        }
    } catch (error) {
        if (!unavailableOnFailure) {
            throw error;
        }

        return markImageAttachmentUnavailable({
            type: MEDIA_TYPE.IMAGE,
            title: title || filename || normalizedUrl,
            source,
            originalUrl: normalizedUrl,
        }, error?.message || 'Failed to ingest remote image');
    }

    return null;
}

async function backfillSingleImageAttachment(attachment) {
    if (!isImageAttachment(attachment) || attachment.mediaId) {
        return false;
    }

    const attachmentUrl = String(attachment.url || '');
    if (!attachmentUrl) {
        return false;
    }

    const internalImageUrl = normalizeInternalImageUrl(attachmentUrl);
    if (!internalImageUrl && isRemoteUrl(attachmentUrl)) {
        markImageAttachmentUnavailable(attachment, 'External image URL is unavailable until re-ingested.');
        return true;
    }

    if (!internalImageUrl || pendingLegacyImageBackfills.has(internalImageUrl)) {
        return false;
    }

    pendingLegacyImageBackfills.add(internalImageUrl);
    try {
        const payload = await registerExistingImageAttachment(internalImageUrl);
        attachment.mediaId = String(payload.mediaId || '');
        attachment.status = 'ready';
        if (Object.prototype.hasOwnProperty.call(attachment, 'url')) {
            delete attachment.url;
        }
        hydrateMediaAttachment(attachment);
        return true;
    } catch (error) {
        markImageAttachmentUnavailable(attachment, error?.message || 'Failed to register internal image');
        return true;
    } finally {
        pendingLegacyImageBackfills.delete(internalImageUrl);
    }
}

export async function backfillImageMediaIdsForMessages(messages, { persist = false } = {}) {
    let changed = false;

    for (const message of Array.isArray(messages) ? messages : []) {
        if (!Array.isArray(message?.extra?.media)) {
            continue;
        }

        for (const attachment of message.extra.media) {
            hydrateMediaAttachment(attachment);
            changed = (await backfillSingleImageAttachment(attachment)) || changed;
        }
    }

    if (changed && persist) {
        saveChatDebounced();
    }

    return changed;
}

function updateFileFormUi() {
    const fileInput = document.getElementById('file_form_input');
    if (!(fileInput instanceof HTMLInputElement)) {
        return;
    }

    const fileCount = fileInput.files.length;
    const imageCount = pendingImageAttachments.length;
    const totalCount = fileCount + imageCount;

    if (totalCount === 0) {
        $('#file_form').addClass('displayNone');
        return;
    }

    const readyCount = pendingImageAttachments.filter(x => x.status !== 'unavailable').length;
    const unavailableCount = pendingImageAttachments.filter(x => x.status === 'unavailable').length;
    const names = [
        ...Array.from(fileInput.files).map(file => file.name),
        ...pendingImageAttachments.map(attachment => attachment.title || attachment.originalUrl || 'Remote image'),
    ];
    const totalSize = Array.from(fileInput.files).reduce((acc, file) => acc + file.size, 0);
    const summary = [];
    if (fileCount > 0) {
        summary.push(`${fileCount} file${fileCount === 1 ? '' : 's'}`);
    }
    if (imageCount > 0) {
        summary.push(`${readyCount} remote image${readyCount === 1 ? '' : 's'} ready`);
    }
    if (unavailableCount > 0) {
        summary.push(`${unavailableCount} unavailable`);
    }

    $('#file_form .file_name').text(names[0] || `${totalCount} attachments`).attr('title', names.join('\n'));
    $('#file_form .file_size').text(summary.join(', ') || humanFileSize(totalSize)).attr('title', summary.join('\n'));
    $('#file_form').removeClass('displayNone');
}

function resetPendingImageAttachments() {
    pendingImageAttachments.length = 0;
}

function registerFileFormResetOnChatChange() {
    if (!getCurrentChatId()) {
        return;
    }

    eventSource.once(event_types.CHAT_CHANGED, () => {
        $('#file_form').trigger('reset');
    });
}

async function ensurePromptRelevantMessageEditable(messageId) {
    if (!isHistoricalChatMessage(messageId)) {
        return true;
    }

    return hydrateCurrentChatForEditing();
}

const CHAT_MESSAGE_VISIBILITY_SAVE_RESULT = {
    SAVED: 'saved',
    FAILED: 'failed',
    ENDPOINT_FAILED: 'endpoint_failed',
    STALE: 'stale',
};

/** Updates visibility for matching messages that are already present in the sparse client cache. */
export function applyLoadedChatMessageVisibility(start, end, hide, nameFilter = null) {
    for (let messageId = start; messageId <= end; messageId++) {
        const message = chat[messageId];
        if (!message || (nameFilter && message.name !== nameFilter)) {
            continue;
        }

        message.is_system = hide;
        const messageBlock = $(`.mes[mesid="${messageId}"]`);
        if (messageBlock.length) {
            messageBlock.attr('is_system', String(isPromptHiddenChatMessage(message)));
        }
    }

    refreshSwipeButtons(true);
}

async function updateServerChatMessageVisibility(start, end, unhide, nameFilter = null) {
    const isGroupChat = Boolean(selected_group);
    if (!isGroupChat && (this_chid === undefined || !characters[this_chid])) {
        toastr.warning(t`Select a character chat before changing historical message visibility.`, t`Chat message visibility`);
        return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.FAILED;
    }

    const chatId = isGroupChat ? String(getCurrentChatId() || '').trim() : '';
    if (isGroupChat && !chatId) {
        toastr.warning(t`Select a group chat before changing historical message visibility.`, t`Chat message visibility`);
        return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.FAILED;
    }

    const handleSaveFailure = (error, errorData = null) => {
        if (errorData?.error === 'active_session_required') {
            console.warn('Chat message visibility rejected because this tab is not the active session', errorData);
            return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.ENDPOINT_FAILED;
        }

        if (errorData?.error === 'chat_repaired') {
            console.warn('Chat message visibility found repaired server identities. Reloading chat before continuing.', errorData);
            toastr.warning(t`Chat storage was repaired. Reloading the chat before saving again.`, t`Chat could not be saved`);
            void reloadCurrentChat();
            return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.ENDPOINT_FAILED;
        }

        const errorMessage = errorData?.message || errorData?.error || t`Check the server connection and reload the page to prevent data loss.`;
        toastr.error(errorMessage, t`Chat could not be saved`);
        console.error('Chat message visibility could not be saved', error);
        return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.ENDPOINT_FAILED;
    };

    try {
        const operationChatId = getCurrentChatId();
        const operationGroupId = selected_group;
        const operation = {
            ...(isGroupChat
                ? { id: chatId }
                : {
                    ch_name: characters[this_chid].name,
                    file_name: getCurrentChatId(),
                    avatar_url: characters[this_chid].avatar,
                }),
            start,
            end,
            unhide: Boolean(unhide),
            name_filter: String(nameFilter || '').trim(),
        };
        const { outcome, response, responseData, errorData } = await queueAcknowledgedChatRevisionRequest(({ baseRevision, operationId, saveSessionId }) => ({
            url: isGroupChat ? '/api/chats/group/message-visibility' : '/api/chats/message-visibility',
            method: 'POST',
            headers: getRequestHeaders(),
            operationType: isGroupChat ? 'group_visibility' : 'visibility',
            body: {
                ...operation,
                operation_id: operationId,
                base_revision: baseRevision,
                save_session_id: saveSessionId,
            },
            onAcknowledged: () => {
                if (getCurrentChatId() !== operationChatId || selected_group !== operationGroupId) return false;
                applyLoadedChatMessageVisibility(start, end, !unhide, nameFilter);
                return true;
            },
        }));
        if (outcome === 'saved_requires_sync') return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.SAVED;
        if (outcome !== 'saved' && outcome !== 'failed') return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.STALE;

        if (!response.ok) {
            try {
                if (errorData?.error === 'stale_revision') {
                    warnStaleChatSave(errorData);
                    console.warn('Chat message visibility rejected as stale', errorData);
                    return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.STALE;
                }
            } catch {
                // Fall through to the generic connection error below.
            }

            return handleSaveFailure(response, errorData);
        }

        if (getCurrentChatId() === operationChatId && selected_group === operationGroupId) {
            if (responseData?.storageMode || responseData?.storage_mode) {
                setCurrentChatStorageMode(responseData.storageMode || responseData.storage_mode);
            }
        }
        return CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.SAVED;
    } catch (error) {
        return handleSaveFailure(error);
    }
}

/**
 * @type {Record<string, ConverterFunction>} File converters
 */
const converters = {
    'application/pdf': extractTextFromPDF,
    'text/html': extractTextFromHTML,
    'text/markdown': extractTextFromMarkdown,
    'application/epub+zip': extractTextFromEpub,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.text': extractTextFromOffice,
    'application/vnd.oasis.opendocument.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.spreadsheet': extractTextFromOffice,
};

/**
 * Finds a matching key in the converters object.
 * @param {string} type MIME type
 * @returns {string} Matching key
 */
function findConverterKey(type) {
    return Object.keys(converters).find((key) => {
        // Match exact type
        if (type === key) {
            return true;
        }

        // Match wildcards
        if (key.endsWith('*')) {
            return type.startsWith(key.substring(0, key.length - 1));
        }

        return false;
    });
}

/**
 * Determines if the file type has a converter function.
 * @param {string} type MIME type
 * @returns {boolean} True if the file type is convertible, false otherwise.
 */
function isConvertible(type) {
    return Boolean(findConverterKey(type));
}

/**
 * Gets the converter function for a file type.
 * @param {string} type MIME type
 * @returns {ConverterFunction} Converter function
 */
function getConverter(type) {
    const key = findConverterKey(type);
    return key && converters[key];
}

/**
 * Mark a range of messages as hidden ("is_system") or not.
 * @param {number} start Starting message ID
 * @param {number} end Ending message ID (inclusive)
 * @param {boolean} unhide If true, unhide the messages instead.
 * @param {string} nameFitler Optional name filter
 * @param {boolean} persist If true, save the chat after changing visibility.
 * @returns {Promise<void>}
 */
export async function hideChatMessageRange(start, end, unhide, nameFitler = null, persist = true) {
    if (isNaN(start)) return;
    if (!end) end = start;
    const hide = !unhide;
    let hydratedHistoricalMessages = false;

    for (let messageId = start; messageId <= end; messageId++) {
        hydratedHistoricalMessages ||= isHistoricalChatMessage(messageId);
    }

    if (persist && (hydratedHistoricalMessages || (isCurrentChatSqlite() && Number(start) === Number(end)))) {
        const flushResult = await flushDebouncedChatSave();
        if (flushResult !== CHAT_SAVE_RESULT.SAVED) {
            toastr.warning(t`Message visibility was not changed because the pending chat save failed.`, t`Chat message visibility`);
            return;
        }

        const saveResult = await updateServerChatMessageVisibility(start, end, unhide, nameFitler);
        if (saveResult === CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.SAVED) {
            return;
        }

        if (saveResult === CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.STALE) {
            return;
        }

        if (saveResult === CHAT_MESSAGE_VISIBILITY_SAVE_RESULT.ENDPOINT_FAILED) {
            return;
        }
    }

    for (let messageId = start; messageId <= end; messageId++) {
        if (await ensurePromptRelevantMessageEditable(messageId)) {
            continue;
        }
        return;
    }

    applyLoadedChatMessageVisibility(start, end, hide, nameFitler);

    if (persist) {
        await saveChatConditional();
    }

}

/**
 * Mark message as hidden (system message).
 * @deprecated Use hideChatMessageRange.
 * @param {number} messageId Message ID
 * @param {JQuery<Element>} _messageBlock Unused
 * @returns {Promise<void>}
 */
export async function hideChatMessage(messageId, _messageBlock) {
    return hideChatMessageRange(messageId, messageId, false);
}

/**
 * Mark message as visible (non-system message).
 * @deprecated Use hideChatMessageRange.
 * @param {number} messageId Message ID
 * @param {JQuery<Element>} _messageBlock Unused
 * @returns {Promise<void>}
 */
export async function unhideChatMessage(messageId, _messageBlock) {
    return hideChatMessageRange(messageId, messageId, true);
}

/**
 * Adds a file attachment to the message.
 * @param {ChatMessage} message Message object
 * @param {string} [inputId] File input element ID.
 * @param {{draft?: object, resetInput?: boolean}} [options] Attachment source and reset behavior.
 * @returns {Promise<boolean>} Whether every pending attachment was populated successfully.
 */
export async function populateFileAttachment(message, inputId = 'file_form_input', { draft = null, resetInput = true } = {}) {
    try {
        if (!message) return false;
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};
        const fileInput = document.getElementById(inputId);
        if (!(fileInput instanceof HTMLInputElement)) return false;
        let addedMedia = false;
        const files = Array.isArray(draft?.files) ? draft.files : Array.from(fileInput.files);
        const imageAttachments = Array.isArray(draft?.imageAttachments)
            ? draft.imageAttachments
            : pendingImageAttachments;

        for (const file of files) {
            const slug = getStringHash(file.name);
            const fileNamePrefix = `${Date.now()}_${slug}`;
            const fileBase64 = await getBase64Async(file);
            let base64Data = fileBase64.split(',')[1];
            const extension = getFileExtension(file);

            const mediaType = MEDIA_TYPE.getFromMime(file.type);
            if (mediaType) {
                if (!Array.isArray(message.extra.media)) {
                    message.extra.media = [];
                }
                /** @type {MediaAttachment} */
                let mediaAttachment;
                if (mediaType === MEDIA_TYPE.IMAGE) {
                    mediaAttachment = await ingestImageAttachment(base64Data, file.type, {
                        filename: file.name,
                        title: file.name,
                        source: MEDIA_SOURCE.UPLOAD,
                    });
                } else {
                    const mediaUrl = await saveBase64AsFile(base64Data, name2, fileNamePrefix, extension);
                    mediaAttachment = {
                        url: mediaUrl,
                        type: mediaType,
                        title: file.name,
                        source: MEDIA_SOURCE.UPLOAD,
                    };
                }
                message.extra.media.push(mediaAttachment);
                addedMedia = true;
            } else {
                const uniqueFileName = `${fileNamePrefix}.txt`;

                if (isConvertible(file.type)) {
                    try {
                        const converter = getConverter(file.type);
                        const fileText = await converter(file);
                        base64Data = convertTextToBase64(fileText);
                    } catch (error) {
                        toastr.error(String(error), t`Could not convert file`);
                        console.error('Could not convert file', error);
                        return false;
                    }
                }

                const fileUrl = await uploadFileAttachment(uniqueFileName, base64Data);

                if (!fileUrl) {
                    return false;
                }

                if (!Array.isArray(message.extra.files)) {
                    message.extra.files = [];
                }

                message.extra.files.push({
                    url: fileUrl,
                    size: file.size,
                    name: file.name,
                    created: Date.now(),
                });
            }
        }

        if (inputId === 'file_form_input' && imageAttachments.length > 0) {
            if (!Array.isArray(message.extra.media)) {
                message.extra.media = [];
            }

            message.extra.media.push(...imageAttachments.map(attachment => hydrateMediaAttachment({ ...attachment })));
            addedMedia = true;
        }

        if (addedMedia && Array.isArray(message.extra.media) && message.extra.media.length > 0) {
            message.extra.media_index = message.extra.media.length - 1;
            message.extra.inline_image = true;
        }
        if (resetInput) {
            if (inputId === 'file_form_input') {
                $('#file_form').trigger('reset');
            } else {
                fileInput.value = '';
            }
        }
        return true;
    } catch (error) {
        console.error('Could not upload file', error);
        toastr.error(t`Either the file is corrupted or its format is not supported.`, t`Could not upload the file`);
        return false;
    }
}

/**
 * Uploads file to the server.
 * @param {string} fileName
 * @param {string} base64Data
 * @returns {Promise<string>} File URL
 */
export async function uploadFileAttachment(fileName, base64Data) {
    try {
        const result = await fetch('/api/files/upload', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                name: fileName,
                data: base64Data,
            }),
        });

        if (!result.ok) {
            const error = await result.text();
            throw new Error(error);
        }

        const responseData = await result.json();
        return responseData.path;
    } catch (error) {
        toastr.error(String(error), t`Could not upload file`);
        console.error('Could not upload file', error);
    }
}

/**
 * Downloads file from the server.
 * @param {string} url File URL
 * @returns {Promise<string>} File text
 */
export async function getFileAttachment(url) {
    try {
        const result = await fetch(url, {
            method: 'GET',
            cache: 'force-cache',
            headers: getRequestHeaders(),
        });

        if (!result.ok) {
            const error = await result.text();
            throw new Error(error);
        }

        const text = await result.text();
        return text;
    } catch (error) {
        toastr.error(error, t`Could not download file`);
        console.error('Could not download file', error);
    }
}

/**
 * Validates file to make sure it is not binary or not image.
 * @param {File} file File object
 * @returns {Promise<boolean>} True if file is valid, false otherwise.
 */
async function validateFile(file) {
    const fileText = await file.text();
    const isMedia = file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/');
    const isBinary = /^[\x00-\x08\x0E-\x1F\x7F-\xFF]*$/.test(fileText);

    if (!isMedia && file.size > fileSizeLimit) {
        toastr.error(t`File is too big. Maximum size is ${humanFileSize(fileSizeLimit)}.`);
        return false;
    }

    // If file is binary
    if (isBinary && !isMedia && !isConvertible(file.type)) {
        toastr.error(t`Binary files are not supported. Select a text file or image.`);
        return false;
    }

    return true;
}

export function hasPendingFileAttachment() {
    const fileInput = document.getElementById('file_form_input');
    if (!(fileInput instanceof HTMLInputElement)) return false;
    return fileInput.files.length > 0 || pendingImageAttachments.length > 0;
}

/** Captures pending composer attachments so a rejected send can restore them. */
export function capturePendingFileAttachmentDraft() {
    const fileInput = document.getElementById('file_form_input');
    return {
        files: fileInput instanceof HTMLInputElement ? Array.from(fileInput.files) : [],
        imageAttachments: pendingImageAttachments.map(attachment => structuredClone(attachment)),
    };
}

/** Restores rejected attachments without replacing files added while the save was pending. */
export function restorePendingFileAttachmentDraft(draft) {
    if (!draft || typeof draft !== 'object') {
        return false;
    }

    const fileInput = document.getElementById('file_form_input');
    if (fileInput instanceof HTMLInputElement) {
        const dataTransfer = new DataTransfer();
        for (const file of [...(Array.isArray(draft.files) ? draft.files : []), ...Array.from(fileInput.files)]) {
            if (file instanceof File && !Array.from(dataTransfer.files).some(existing => isSameFile(existing, file))) {
                dataTransfer.items.add(file);
            }
        }
        fileInput.files = dataTransfer.files;
    }

    const restoredImages = Array.isArray(draft.imageAttachments) ? draft.imageAttachments : [];
    for (const attachment of restoredImages.toReversed()) {
        const identity = String(attachment?.media_id || attachment?.url || attachment?.originalUrl || '');
        const alreadyPending = identity && pendingImageAttachments.some(current => (
            String(current?.media_id || current?.url || current?.originalUrl || '') === identity
        ));
        if (!alreadyPending) {
            pendingImageAttachments.unshift(structuredClone(attachment));
        }
    }

    updateFileFormUi();
    registerFileFormResetOnChatChange();
    return true;
}

/** Removes only the attachments owned by a successfully saved composer draft. */
export function consumePendingFileAttachmentDraft(draft) {
    if (!draft || typeof draft !== 'object') {
        return false;
    }

    const filesToRemove = Array.isArray(draft.files) ? draft.files : [];
    const fileInput = document.getElementById('file_form_input');
    if (fileInput instanceof HTMLInputElement) {
        const dataTransfer = new DataTransfer();
        for (const file of Array.from(fileInput.files)) {
            if (!filesToRemove.some(sentFile => sentFile instanceof File && isSameFile(sentFile, file))) {
                dataTransfer.items.add(file);
            }
        }
        fileInput.files = dataTransfer.files;
    }

    const imagesToRemove = new Set((Array.isArray(draft.imageAttachments) ? draft.imageAttachments : [])
        .map(attachment => String(attachment?.media_id || attachment?.url || attachment?.originalUrl || ''))
        .filter(Boolean));
    for (let index = pendingImageAttachments.length - 1; index >= 0; index--) {
        const attachment = pendingImageAttachments[index];
        const identity = String(attachment?.media_id || attachment?.url || attachment?.originalUrl || '');
        if (identity && imagesToRemove.has(identity)) {
            pendingImageAttachments.splice(index, 1);
        }
    }

    updateFileFormUi();
    return true;
}

/**
 * Displays file information in the message sending form.
 * @param {FileList} fileList File object
 * @returns {Promise<void>}
 */
async function onFileAttach(fileList) {
    if (!fileList || fileList.length === 0) {
        updateFileFormUi();
        return;
    }

    for (const file of fileList) {
        const isValid = await validateFile(file);

        // If file is binary
        if (!isValid) {
            toastr.warning(t`File ${file.name} is not supported.`);
            $('#file_form').trigger('reset');
            return;
        }
    }

    updateFileFormUi();

    registerFileFormResetOnChatChange();
}

/**
 * Apply an attachment edit and return an undo function scoped to its message and swipe.
 * Edits replace arrays so the original attachments retain their hydrated URL accessors.
 */
function applyAttachmentChange(messageId, message, fields, change, { syncSwipe = true } = {}) {
    const { extra: originalExtra, swipe_id: swipeId } = message;
    const hadExtra = Object.hasOwn(message, 'extra');
    const extra = (message.extra ??= {});
    const swipe = message.swipe_info?.[swipeId];
    const swipeExtra = swipe?.extra;
    const previous = [];
    function remember(target, key) {
        previous.push({ target, key, owned: Object.hasOwn(target, key), value: target[key] });
    }
    for (const key of fields) {
        remember(extra, key);
        if (syncSwipe && swipeExtra && swipeExtra !== extra && Object.hasOwn(swipeExtra, key)) remember(swipeExtra, key);
    }

    change(extra);
    if (syncSwipe) syncSelectedSwipeFields(message, fields);
    for (const field of previous) {
        field.present = Object.hasOwn(field.target, field.key);
        field.applied = field.target[field.key];
        if (Array.isArray(field.applied)) field.items = field.applied.slice();
    }

    return () => {
        // A rejected save can already have blocked writes, so check identity independently of editability.
        if (chat[messageId] !== message || message.extra !== extra || message.swipe_id !== swipeId
            || message.swipe_info?.[swipeId] !== swipe) return;
        for (const { target, key, owned, value, present, applied, items } of previous) {
            if (owned === present && value === applied) continue;
            if (target !== extra && swipe.extra !== target) continue;
            if (Object.hasOwn(target, key) !== present || target[key] !== applied || (items && !arraysEqual(items, applied))) continue;
            if (owned) target[key] = value;
            else delete target[key];
        }
        if (originalExtra == null && !Object.keys(extra).length) {
            if (hadExtra) message.extra = originalExtra;
            else delete message.extra;
        }
    };
}

/**
 * Deletes file from a message.
 * @param {JQuery<HTMLElement>} messageBlock Message block element
 * @param {number} messageId Message ID
 * @param {number} fileIndex File index
 */
async function deleteMessageFile(messageBlock, messageId, fileIndex) {
    if (isNaN(messageId) || isNaN(fileIndex)) {
        console.warn('Invalid message ID or file index');
        return;
    }

    if (!await ensurePromptRelevantMessageEditable(messageId)) {
        return;
    }

    messageBlock = chatElement.find(`.mes[mesid="${messageId}"]`);
    if (!messageBlock.length) {
        console.warn('Message block not found after editability check', messageId);
        return;
    }

    const current = captureMessageTarget(messageId, chat[messageId]);
    if (!current()) return;
    const file = chat[messageId]?.extra?.files?.[fileIndex];
    const confirm = await callGenericPopup(translate('Are you sure you want to delete this file?'), POPUP_TYPE.CONFIRM);

    if (confirm !== POPUP_RESULT.AFFIRMATIVE) {
        console.debug('Delete file cancelled');
        return;
    }

    const message = chat[messageId];

    if (!Array.isArray(message?.extra?.files)) {
        console.debug('Message has no files');
        return;
    }

    if (fileIndex < 0 || fileIndex >= message.extra.files.length) {
        console.warn('Invalid file index for message');
        return;
    }

    if (!current() || message.extra.files[fileIndex] !== file) return;
    const url = message.extra.files[fileIndex]?.url;
    const undo = applyAttachmentChange(messageId, message, ['files'], extra => {
        extra.files = extra.files.toSpliced(fileIndex, 1);
    });

    if (await saveSingleMessageMutation(messageId, message) !== CHAT_SAVE_RESULT.SAVED) {
        undo();
        return;
    }
    await deleteFileFromServer(url);

    if (!current()) return;
    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

/**
 * Opens file from message in a modal.
 * @param {number} messageId Message ID
 * @param {number} fileIndex File index
 */
async function viewMessageFile(messageId, fileIndex) {
    if (isNaN(messageId) || isNaN(fileIndex)) {
        console.warn('Invalid message ID or file index');
        return;
    }

    const message = chat[messageId];

    if (!Array.isArray(message?.extra?.files)) {
        console.debug('Message has no files');
        return;
    }

    if (fileIndex < 0 || fileIndex >= message.extra.files.length) {
        console.warn('Invalid file index for message');
        return;
    }

    const messageFile = message.extra.files[fileIndex];

    if (!messageFile) {
        console.debug('Message has no file or it is empty');
        return;
    }

    await openFilePopup(messageFile);
}

/**
 * Inserts a file embed into the message.
 * @param {number} messageId
 * @param {JQuery<HTMLElement>} messageBlock
 * @returns {Promise<void>}
 */
function embedMessageFile(messageId, messageBlock) {
    const message = chat[messageId];

    if (!message) {
        console.warn('Failed to find message with id', messageId);
        return;
    }

    $('#embed_file_input')
        .off('change')
        .on('change', parseAndUploadEmbed)
        .val('')
        .trigger('click');

    async function parseAndUploadEmbed(/** @type {JQuery.ChangeEvent} */ e) {
        if (!(e.target instanceof HTMLInputElement)) return;
        if (!e.target.files.length) return;

        for (const file of e.target.files) {
            const isValid = await validateFile(file);

            if (!isValid) {
                toastr.warning(t`File ${file.name} is not supported.`);
                $('#file_form').trigger('reset');
                return;
            }
        }

        const current = captureMessageTarget(messageId, message);
        if (!current()) return;
        const originalExtra = message.extra;
        const draft = { extra: {} };
        const populated = await populateFileAttachment(draft, 'embed_file_input', { resetInput: false });
        if (!populated || !current() || message.extra !== originalExtra) {
            return;
        }
        // Attachments can be removed in place while the upload is pending.
        const changes = {};
        if (draft.extra.files?.length) {
            changes.files = [...(originalExtra?.files ?? []), ...draft.extra.files];
        }
        if (draft.extra.media?.length) {
            changes.media = [...(originalExtra?.media ?? []), ...draft.extra.media];
            changes.media_index = changes.media.length - 1;
            changes.inline_image = draft.extra.inline_image;
        }
        const undo = applyAttachmentChange(messageId, message, Object.keys(changes), extra => Object.assign(extra, changes));
        const saveResult = await saveSingleMessageMutation(messageId, message);
        if (saveResult !== CHAT_SAVE_RESULT.SAVED) {
            undo();
            appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
            return;
        }
        e.target.value = '';
        if (!current()) return;
        await eventSource.emit(event_types.MESSAGE_FILE_EMBEDDED, messageId);
        appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
    }
}

/**
 * Appends file content to the message text.
 * @param {ChatMessage} message Message object
 * @param {string} messageText Message text
 * @returns {Promise<string>} Message text with file content appended.
 */
export async function appendFileContent(message, messageText) {
    if (!message || !message.extra || typeof message.extra !== 'object') {
        return messageText;
    }
    if (message.extra.fileLength >= 0) {
        delete message.extra.fileLength;
    }
    if (Array.isArray(message.extra?.files) && message.extra.files.length > 0) {
        const fileTexts = [];
        for (const file of message.extra.files) {
            const fileText = file.text || (await getFileAttachment(file.url));
            if (fileText) {
                fileTexts.push(fileText);
            }
        }
        const mergedFileTexts = fileTexts.join('\n\n') + '\n\n';
        message.extra.fileLength = mergedFileTexts.length;
        return mergedFileTexts + messageText;
    }
    return messageText;
}

/**
 * Replaces style tags in the message text with custom tags with encoded content.
 * @param {string} text
 * @returns {string} Encoded message text
 * @copyright https://github.com/kwaroran/risuAI
 */
export function encodeStyleTags(text) {
    const styleRegex = /<style>(.+?)<\/style>/gims;
    return text.replaceAll(styleRegex, (_, match) => {
        return `<custom-style>${encodeURIComponent(match)}</custom-style>`;
    });
}

const GOOGLE_FONTS_STYLESHEET_HOST = 'fonts.googleapis.com';
const GOOGLE_FONTS_STYLESHEET_PATHS = new Set(['/css', '/css2']);
const GOOGLE_FONTS_STYLESHEET_PARAMS = new Set(['family', 'display', 'text', 'subset']);
const GOOGLE_FONTS_DISPLAY_VALUES = new Set(['auto', 'block', 'swap', 'fallback', 'optional']);

/**
 * Validates and normalizes a Google Fonts stylesheet URL.
 * @param {string} value Stylesheet URL
 * @returns {string|null} Normalized URL if allowed; otherwise null
 */
function normalizeGoogleFontsStylesheetUrl(value) {
    try {
        const url = new URL(String(value), window.location.origin);

        if (
            url.protocol !== 'https:' ||
            url.hostname !== GOOGLE_FONTS_STYLESHEET_HOST ||
            url.username ||
            url.password ||
            url.port ||
            !GOOGLE_FONTS_STYLESHEET_PATHS.has(url.pathname) ||
            !url.searchParams.has('family')
        ) {
            return null;
        }

        for (const [key, parameterValue] of url.searchParams) {
            if (!GOOGLE_FONTS_STYLESHEET_PARAMS.has(key)) {
                return null;
            }

            if (key === 'family' && !parameterValue.trim()) {
                return null;
            }

            if (key === 'display' && !GOOGLE_FONTS_DISPLAY_VALUES.has(parameterValue)) {
                return null;
            }
        }

        url.hash = '';
        return url.href;
    } catch {
        return null;
    }
}

/**
 * Extracts the URL from a CSS @import rule value.
 * @param {string} importValue CSS import value
 * @returns {string|null} Extracted URL
 */
function extractCssImportUrl(importValue) {
    const value = String(importValue || '').trim();
    const urlImport = value.match(/^url\(\s*(?:"([^"]+)"|'([^']+)'|([^'")]+))\s*\)(?:\s+[^;]+)?$/i);
    const stringImport = value.match(/^(?:"([^"]+)"|'([^']+)')(?:\s+[^;]+)?$/);
    const match = urlImport || stringImport;

    if (!match) {
        return null;
    }

    return match.slice(1).find(Boolean)?.trim() || null;
}

/**
 * Replaces allowed Google Fonts stylesheet links with encoded style tags.
 * @param {string} text HTML text
 * @returns {string} HTML text with allowed font links encoded
 */
function encodeGoogleFontStylesheetLinks(text) {
    const template = document.createElement('template');
    template.innerHTML = text;

    for (const link of template.content.querySelectorAll('link[rel][href]')) {
        const rel = String(link.getAttribute('rel') || '').toLowerCase().split(/\s+/);

        if (!rel.includes('stylesheet')) {
            continue;
        }

        const href = normalizeGoogleFontsStylesheetUrl(link.getAttribute('href'));

        if (!href) {
            continue;
        }

        const customStyle = document.createElement('custom-style');
        customStyle.textContent = encodeURIComponent(`@import url("${href}");`);
        link.replaceWith(customStyle);
    }

    return template.innerHTML;
}

/**
 * Sanitizes custom style tags in the message text to prevent DOM pollution.
 * @param {string} text Message text
 * @param {object} options Options object
 * @param {string} options.prefix Prefix the selectors with this value
 * @param {boolean} [options.allowGoogleFonts=false] Preserve Google Fonts imports
 * @returns {string} Sanitized message text
 * @copyright https://github.com/kwaroran/risuAI
 */
export function decodeStyleTags(text, { prefix = '.mes_text ', allowGoogleFonts = false } = {}) {
    const styleDecodeRegex = /<custom-style>(.+?)<\/custom-style>/gms;
    const mediaAllowed = isExternalMediaAllowed();

    function sanitizeRule(rule) {
        if (Array.isArray(rule.selectors)) {
            for (let i = 0; i < rule.selectors.length; i++) {
                const selector = rule.selectors[i];
                if (selector) {
                    rule.selectors[i] = prefix + sanitizeSelector(selector);
                }
            }
        }
        if (!mediaAllowed && Array.isArray(rule.declarations) && rule.declarations.length > 0) {
            rule.declarations = rule.declarations.filter(declaration => !declaration.value.includes('://'));
        }
    }

    function sanitizeSelector(selector) {
        // Handle pseudo-classes that can contain nested selectors
        const pseudoClasses = ['has', 'not', 'where', 'is', 'matches', 'any'];
        const pseudoRegex = new RegExp(`:(${pseudoClasses.join('|')})\\(([^)]+)\\)`, 'g');

        // First, sanitize any nested selectors within pseudo-classes
        selector = selector.replace(pseudoRegex, (match, pseudoClass, content) => {
            // Recursively sanitize the content within the pseudo-class
            const sanitizedContent = sanitizeSimpleSelector(content);
            return `:${pseudoClass}(${sanitizedContent})`;
        });

        // Then sanitize the main selector parts
        return sanitizeSimpleSelector(selector);
    }

    function sanitizeSimpleSelector(selector) {
        // Split by spaces but preserve complex selectors
        return selector.split(/\s+/).map((part) => {
            // Handle class selectors, but preserve pseudo-classes and other complex parts
            return part.replace(/\.([\w-]+)/g, (match, className) => {
                // Don't modify if it's already prefixed with 'custom-'
                if (className.startsWith('custom-')) {
                    return match;
                }
                return `.custom-${className}`;
            });
        }).join(' ');
    }

    function sanitizeRuleSet(ruleSet, { allowImports = false } = {}) {
        if (Array.isArray(ruleSet.selectors) || Array.isArray(ruleSet.declarations)) {
            sanitizeRule(ruleSet);
        }

        if (Array.isArray(ruleSet.rules)) {
            const importRules = [];
            const rules = [];

            for (const rule of ruleSet.rules) {
                if (rule.type !== 'import') {
                    rules.push(rule);
                    continue;
                }

                if (!allowImports || !allowGoogleFonts) {
                    continue;
                }

                const importUrl = extractCssImportUrl(rule.import);
                const normalizedUrl = importUrl && normalizeGoogleFontsStylesheetUrl(importUrl);

                if (!normalizedUrl) {
                    continue;
                }

                rule.import = `url("${normalizedUrl}")`;
                importRules.push(rule);
            }

            ruleSet.rules = [...importRules, ...rules];

            for (const mediaRule of ruleSet.rules) {
                sanitizeRuleSet(mediaRule);
            }
        }
    }

    return text.replaceAll(styleDecodeRegex, (_, style) => {
        try {
            let styleCleaned = decodeURIComponent(style).replaceAll(/<br\/>/g, '');
            const ast = css.parse(styleCleaned);
            const sheet = ast?.stylesheet;
            if (sheet) {
                sanitizeRuleSet(ast.stylesheet, { allowImports: allowGoogleFonts });
            }
            return `<style>${css.stringify(ast)}</style>`;
        } catch (error) {
            return `CSS ERROR: ${error}`;
        }
    });
}

const messageSanitizeContextStack = [];

function getCurrentMessageSanitizeContext() {
    return messageSanitizeContextStack.at(-1);
}

/**
 * Sanitizes message HTML while enabling the message-specific DOMPurify hooks.
 * @param {string} html HTML to sanitize
 * @param {import('dompurify').Config} [config] DOMPurify config
 * @param {{ allowSystemUi?: boolean }} [options] Message sanitizer options
 * @returns {string}
 */
export function sanitizeMessageHtml(html, config = {}, options = {}) {
    messageSanitizeContextStack.push({
        allowSystemUi: Boolean(options.allowSystemUi),
    });

    try {
        return DOMPurify.sanitize(html, config);
    } finally {
        messageSanitizeContextStack.pop();
    }
}

/**
 * Formats creator notes in the message text.
 * @param {string} text Raw Markdown text
 * @returns {string} Formatted HTML text
 */
export function formatCreatorNotes(text) {
    const decodeStyleParam = { prefix: '#creator_notes_spoiler ', allowGoogleFonts: true };
    /** @type {import('dompurify').Config} */
    const config = {
        RETURN_DOM: false,
        RETURN_DOM_FRAGMENT: false,
        RETURN_TRUSTED_TYPE: false,
        ADD_TAGS: ['custom-style'],
    };

    let html = converter.makeHtml(substituteParams(text));
    html = encodeStyleTags(html);
    html = encodeGoogleFontStylesheetLinks(html);
    html = sanitizeMessageHtml(html, config);
    html = decodeStyleTags(html, decodeStyleParam);

    return html;
}

async function openExternalMediaOverridesDialog() {
    const entityId = getCurrentEntityId();

    if (!entityId) {
        toastr.info(t`No character or group selected`);
        return;
    }

    const template = $(await renderTemplateAsync('forbidMedia'));
    template.find('.forbid_media_global_state_forbidden').toggle(power_user.forbid_external_media);
    template.find('.forbid_media_global_state_allowed').toggle(!power_user.forbid_external_media);

    if (power_user.external_media_allowed_overrides.includes(entityId)) {
        template.find('#forbid_media_override_allowed').prop('checked', true);
    }
    else if (power_user.external_media_forbidden_overrides.includes(entityId)) {
        template.find('#forbid_media_override_forbidden').prop('checked', true);
    }
    else {
        template.find('#forbid_media_override_global').prop('checked', true);
    }

    callGenericPopup(template, POPUP_TYPE.TEXT, '', { wide: false, large: false });
}

export function getCurrentEntityId() {
    if (selected_group) {
        return String(selected_group);
    }

    return characters[this_chid]?.avatar ?? null;
}

export function isExternalMediaAllowed() {
    const entityId = getCurrentEntityId();
    if (!entityId) {
        return !power_user.forbid_external_media;
    }

    if (power_user.external_media_allowed_overrides.includes(entityId)) {
        return true;
    }

    if (power_user.external_media_forbidden_overrides.includes(entityId)) {
        return false;
    }

    return !power_user.forbid_external_media;
}

/**
 * Expands the message media attachment.
 * @param {number} messageId Message ID
 * @param {number} mediaIndex Media index
 * @returns {HTMLElement} Enlarged media element
 */
function expandMessageMedia(messageId, mediaIndex) {
    if (isNaN(messageId) || isNaN(mediaIndex)) {
        console.warn('Invalid message ID or media index');
        return;
    }

    /** @type {ChatMessage} */
    const message = chat[messageId];

    if (!Array.isArray(message?.extra?.media) || message.extra.media.length === 0) {
        console.warn('Message has no media to expand');
        return;
    }

    const mediaAttachment = message.extra.media[mediaIndex];
    const title = mediaAttachment.title || message.extra.title || '';

    if (!mediaAttachment) {
        return;
    }

    if (mediaAttachment.type === MEDIA_TYPE.AUDIO) {
        console.warn('Audio media cannot be expanded');
        return;
    }

    /**
     * Gets the media element based on its type.
     * @returns {HTMLElement} Media element
     */
    function getMediaElement() {
        function getImageElement() {
            const img = document.createElement('img');
            img.src = mediaAttachment.url;
            img.classList.add('img_enlarged');
            return img;
        }

        function getVideoElement() {
            const video = document.createElement('video');
            video.src = mediaAttachment.url;
            video.classList.add('img_enlarged');
            video.controls = true;
            video.autoplay = true;
            return video;
        }

        switch (mediaAttachment.type) {
            case MEDIA_TYPE.IMAGE:
                return getImageElement();
            case MEDIA_TYPE.VIDEO:
                return getVideoElement();
        }

        console.warn('Unsupported media type for enlargement:', mediaAttachment.type);
        return getImageElement();
    }

    const mediaElement = getMediaElement();
    const mediaHolder = document.createElement('div');
    mediaHolder.classList.add('img_enlarged_holder');
    mediaHolder.append(mediaElement);
    const mediaContainer = document.createElement('div');
    mediaContainer.classList.add('img_enlarged_container');
    mediaContainer.append(mediaHolder);

    mediaElement.addEventListener('click', event => {
        const shouldZoom = !mediaElement.classList.contains('zoomed') && mediaElement.nodeName === 'IMG';
        mediaElement.classList.toggle('zoomed', shouldZoom);
        event.stopPropagation();
    });

    if (title.trim().length > 0) {
        const mediaTitlePre = document.createElement('pre');
        const mediaTitleCode = document.createElement('code');
        mediaTitleCode.classList.add('img_enlarged_title', 'txt');
        mediaTitleCode.textContent = title;
        mediaTitlePre.append(mediaTitleCode);
        mediaTitleCode.addEventListener('click', event => {
            event.stopPropagation();
        });
        mediaContainer.append(mediaTitlePre);
        addCopyToCodeBlocks(mediaContainer);
    }

    const popup = new Popup(mediaContainer, POPUP_TYPE.DISPLAY, '', { large: true, transparent: true });

    popup.dlg.style.width = 'unset';
    popup.dlg.style.height = 'unset';
    popup.dlg.addEventListener('click', () => {
        popup.completeCancelled();
    });

    popup.show();
    return mediaElement;
}

/**
 * Clears media fields when a message no longer has attachments.
 * @param {ChatMessage} message Message object
 */
function clearMessageMediaMetadata(message) {
    delete message.extra.media;
    delete message.extra.media_index;
    delete message.extra.inline_image;
    delete message.extra.title;
    delete message.extra.append_title;
}

/**
 * Removes all image attachments from a message.
 * @param {ChatMessage} message Message object
 * @returns {MediaAttachment[]} Removed image attachments
 */
function removeImageAttachmentsFromMessage(message) {
    if (!message?.extra || !Array.isArray(message.extra.media)) {
        return [];
    }

    const oldMediaIndex = Number(message.extra.media_index);
    const oldSelectedMedia = Number.isInteger(oldMediaIndex) ? message.extra.media[oldMediaIndex] : null;
    const removedImages = [];
    const retainedMedia = [];

    for (const media of message.extra.media) {
        if (isImageAttachment(media)) {
            removedImages.push(media);
        } else {
            retainedMedia.push(media);
        }
    }

    if (removedImages.length === 0) {
        return [];
    }

    if (retainedMedia.length === 0) {
        clearMessageMediaMetadata(message);
        return removedImages;
    }

    delete message.extra.inline_image;
    message.extra.media = retainedMedia;
    const retainedSelectedIndex = oldSelectedMedia ? retainedMedia.indexOf(oldSelectedMedia) : -1;
    message.extra.media_index = retainedSelectedIndex >= 0
        ? retainedSelectedIndex
        : clamp(Number.isInteger(oldMediaIndex) ? oldMediaIndex : 0, 0, retainedMedia.length - 1);

    return removedImages;
}

/**
 * Appends media to every currently rendered message after a bulk media change.
 */
function refreshRenderedMessageMedia() {
    chatElement.find('.mes').each((_, element) => {
        const messageBlock = $(element);
        const renderedMessageId = Number(messageBlock.attr('mesid'));
        const renderedMessage = chat[renderedMessageId];
        if (renderedMessage) {
            appendMediaToMessage(renderedMessage, messageBlock, SCROLL_BEHAVIOR.KEEP);
        }
    });
}

/**
 * Deletes an attachment from a message.
 * @param {number} messageId Message ID
 * @param {number} mediaIndex Media index
 * @param {JQuery<HTMLElement>} messageBlock Message block element
 */
async function deleteMessageMedia(messageId, mediaIndex, messageBlock) {
    if (isNaN(messageId) || isNaN(mediaIndex)) {
        console.warn('Invalid message ID or media index');
        return;
    }

    if (!await ensurePromptRelevantMessageEditable(messageId)) {
        return;
    }

    messageBlock = chatElement.find(`.mes[mesid="${messageId}"]`);
    if (!messageBlock.length) {
        console.warn('Message block not found after editability check', messageId);
        return;
    }

    const current = captureMessageTarget(messageId, chat[messageId]);
    if (!current()) return;
    const selectedMedia = chat[messageId]?.extra?.media?.[mediaIndex];
    const deleteFromServerId = 'delete_media_files_checkbox';
    const deleteAllImagesInChatId = 'delete_all_images_in_chat_checkbox';
    let deleteFromServer = true;
    let deleteAllImagesInChat = false;

    const value = await Popup.show.confirm(t`Delete media from message?`, t`This action can't be undone.`, {
        okButton: t`Delete one`,
        cancelButton: false,
        customButtons: [
            {
                text: t`Delete all images in this message`,
                appendAtEnd: true,
                result: POPUP_RESULT.CUSTOM1,
            },
            {
                text: t`Cancel`,
                appendAtEnd: true,
                result: POPUP_RESULT.CANCELLED,
            },
        ],
        customInputs: [
            {
                type: 'checkbox',
                label: t`Delete all images in this chat`,
                id: deleteAllImagesInChatId,
                defaultState: false,
            },
            {
                type: 'checkbox',
                label: t`Also delete files from server`,
                id: deleteFromServerId,
                defaultState: true,
            },
        ],
        onClose: (popup) => {
            deleteAllImagesInChat = Boolean(popup.inputResults.get(deleteAllImagesInChatId) ?? false);
            deleteFromServer = Boolean(popup.inputResults.get(deleteFromServerId) ?? false);
        },
    });

    if (!value) {
        return;
    }

    /** @type {ChatMessage} */
    const message = chat[messageId];

    if (!Array.isArray(message?.extra?.media)) {
        console.debug('Message has no media');
        return;
    }

    if (mediaIndex < 0 || mediaIndex >= message.extra.media.length) {
        console.warn('Invalid media index for message');
        return;
    }

    if (!current() || message.extra.media[mediaIndex] !== selectedMedia) return;
    const fields = ['media', 'media_index', 'inline_image', 'title', 'append_title'];
    const rollbacks = [];
    const deleteMedia = [];
    const deleteAllImages = value === POPUP_RESULT.CUSTOM1;
    const deleteImagesFromChat = deleteAllImages && deleteAllImagesInChat;

    if (deleteAllImages) {
        if (deleteImagesFromChat && !await hydrateCurrentChatForEditing()) return;
        const targets = deleteImagesFromChat ? chat.entries() : [[messageId, message]];
        for (const [id, target] of targets) {
            if (!Array.isArray(target?.extra?.media) || !target.extra.media.some(isImageAttachment)) continue;
            rollbacks.push(applyAttachmentChange(id, target, fields, () => {
                deleteMedia.push(...removeImageAttachmentsFromMessage(target));
            }, { syncSwipe: !deleteImagesFromChat }));
        }
    } else {
        deleteMedia.push(selectedMedia);
        rollbacks.push(applyAttachmentChange(messageId, message, fields, extra => {
            const previousMediaIndex = Number(extra.media_index);
            extra.media = extra.media.toSpliced(mediaIndex, 1);
            if (extra.media.length === 0) {
                clearMessageMediaMetadata(message);
                return;
            }
            if (isImageAttachment(selectedMedia) && !extra.media.some(isImageAttachment)) {
                delete extra.inline_image;
            }

            if (Number.isInteger(previousMediaIndex)) {
                const newIndex = previousMediaIndex === mediaIndex
                    ? (mediaIndex > 0 ? mediaIndex - 1 : 0)
                    : (previousMediaIndex > mediaIndex ? previousMediaIndex - 1 : previousMediaIndex);
                extra.media_index = clamp(newIndex, 0, extra.media.length - 1);
            }
        }));
    }

    if (deleteMedia.length === 0) {
        console.debug('No images to delete');
        return;
    }

    const result = deleteImagesFromChat
        ? await saveChatConditional()
        : await saveSingleMessageMutation(messageId, message);
    if (result !== CHAT_SAVE_RESULT.SAVED) {
        for (const undo of rollbacks) undo();
        return;
    }

    if (deleteFromServer) {
        let failedServerDeletes = 0;
        for (const attachment of deleteMedia) {
            if (!attachment) continue;
            const deleted = await deleteMediaFromServer(attachment, true);
            if (!deleted) {
                failedServerDeletes++;
            }
        }
        if (failedServerDeletes > 0) {
            toastr.warning(t`Some files could not be deleted from server.`);
        }
    }

    if (!isChatSynchronized() || (!deleteImagesFromChat && !current())) return;
    if (deleteImagesFromChat) {
        refreshRenderedMessageMedia();
    } else {
        appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
    }
}

/** Save a media control change and undo it only if it still belongs to this message and swipe. */
async function saveMessageMediaField(messageId, message, field, value) {
    const { extra, swipe_id: swipeId } = message;
    const swipe = message.swipe_info?.[swipeId];
    const hadField = Object.hasOwn(extra, field);
    const previous = extra[field];
    // Imported swipes can own a value even when the message has no override.
    const swipeExtra = swipe?.extra;
    const mirrored = swipeExtra && swipeExtra !== extra && Object.hasOwn(swipeExtra, field);
    const previousSwipeValue = swipeExtra?.[field];
    extra[field] = value;
    syncSelectedSwipeFields(message, [field]);

    const result = await saveSingleMessageMutation(messageId, message);
    // A rejected save can already have put the chat into recovery, blocking new writes.
    if (chat[messageId] !== message || message.extra !== extra || message.swipe_id !== swipeId
        || message.swipe_info?.[swipeId] !== swipe || extra[field] !== value) return false;
    if (result === CHAT_SAVE_RESULT.SAVED) return true;

    if (hadField) extra[field] = previous;
    else delete extra[field];
    if (mirrored && swipe.extra === swipeExtra && swipeExtra[field] === value) {
        swipeExtra[field] = previousSwipeValue;
    }
    return false;
}

/**
 * Switches the media display mode for a message.
 * @param {number} messageId Message ID
 * @param {JQuery<HTMLElement>} messageBlock Message block element
 * @param {MEDIA_DISPLAY} targetDisplay Target display mode
 */
async function switchMessageMediaDisplay(messageId, messageBlock, targetDisplay) {
    if (isNaN(messageId)) {
        console.warn('Invalid message ID');
        return;
    }

    /** @type {ChatMessage} */
    const message = chat[messageId];

    if (!message) {
        console.warn('Message not found for ID', messageId);
        return;
    }

    if (!message.extra || typeof message.extra !== 'object') {
        message.extra = {};
    }

    if (!canUpdateStoredMessage(messageId, message)) return;
    if (!await saveMessageMediaField(messageId, message, 'media_display', targetDisplay)) return;
    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

/**
 * Deletes media file from the server.
 * @param {MediaAttachment | string} attachmentOrUrl Media attachment or path to the media file on the server
 * @param {boolean} [silent=false] If true, do not show error messages
 * @returns {Promise<boolean>} True if media file was deleted, false otherwise.
 */
export async function deleteMediaFromServer(attachmentOrUrl, silent = false) {
    try {
        const attachment = attachmentOrUrl && typeof attachmentOrUrl === 'object' ? attachmentOrUrl : null;
        const isManagedImage = isImageAttachment(attachment) && !!attachment.mediaId;
        const url = typeof attachmentOrUrl === 'string' ? attachmentOrUrl : String(attachment?.url || '');
        if (!isManagedImage && !url) {
            return true;
        }
        const result = await fetch(isManagedImage ? '/api/media/delete' : '/api/images/delete', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(isManagedImage ? { mediaId: attachment.mediaId } : { path: url }),
        });

        if (!result.ok) {
            if (!silent) {
                const error = await result.text();
                throw new Error(error);
            }
            return false;
        }

        await eventSource.emit(event_types.MEDIA_ATTACHMENT_DELETED, attachment?.mediaId || url);
        return true;
    } catch (error) {
        if (!silent) {
            toastr.error(String(error), t`Could not delete image`);
        }
        console.error('Could not delete image', error);
        return false;
    }
}

/**
 * Deletes file from the server.
 * @param {string} url Path to the file on the server
 * @param {boolean} [silent=false] If true, do not show error messages
 * @returns {Promise<boolean>} True if file was deleted, false otherwise.
 */
export async function deleteFileFromServer(url, silent = false) {
    try {
        const result = await fetch('/api/files/delete', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ path: url }),
        });

        if (!result.ok) {
            if (!silent) {
                const error = await result.text();
                throw new Error(error);
            }
            return false;
        }

        await eventSource.emit(event_types.FILE_ATTACHMENT_DELETED, url);
        return true;
    } catch (error) {
        toastr.error(String(error), t`Could not delete file`);
        console.error('Could not delete file', error);
        return false;
    }
}

/**
 * Opens file attachment in a modal.
 * @param {FileAttachment} attachment File attachment
 */
async function openFilePopup(attachment) {
    const fileText = attachment.text || (await getFileAttachment(attachment.url));

    const modalTemplate = $('<div><pre><code></code></pre></div>');
    modalTemplate.find('code').addClass('txt').text(fileText);
    modalTemplate.addClass('file_modal').addClass('textarea_compact').addClass('fontsize90p');
    addCopyToCodeBlocks(modalTemplate);

    callGenericPopup(modalTemplate, POPUP_TYPE.TEXT, '', { wide: true, large: true });
}

/**
 * Edit a file attachment in a notepad-like modal.
 * @param {FileAttachment} attachment Attachment to edit
 * @param {string} source Attachment source
 * @param {function} callback Callback function
 */
async function editAttachment(attachment, source, callback) {
    const originalFileText = attachment.text || (await getFileAttachment(attachment.url));
    const template = $(await renderExtensionTemplateAsync('attachments', 'notepad'));

    let editedFileText = originalFileText;
    template.find('[name="notepadFileContent"]').val(editedFileText).on('input', function () {
        editedFileText = String($(this).val());
    });

    let editedFileName = attachment.name;
    template.find('[name="notepadFileName"]').val(editedFileName).on('input', function () {
        editedFileName = String($(this).val());
    });

    const result = await callGenericPopup(template, POPUP_TYPE.CONFIRM, '', { wide: true, large: true, okButton: translate('Save'), cancelButton: translate('Cancel') });

    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        return;
    }

    if (editedFileText === originalFileText && editedFileName === attachment.name) {
        return;
    }

    const nullCallback = () => { };
    await deleteAttachment(attachment, source, nullCallback, false);
    const file = new File([editedFileText], editedFileName, { type: 'text/plain' });
    await uploadFileAttachmentToServer(file, source);

    callback();
}

/**
 * Downloads an attachment to the user's device.
 * @param {FileAttachment} attachment Attachment to download
 */
async function downloadAttachment(attachment) {
    const fileText = attachment.text || (await getFileAttachment(attachment.url));
    const blob = new Blob([fileText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = attachment.name;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Removes an attachment from the disabled list.
 * @param {FileAttachment} attachment Attachment to enable
 * @param {function} callback Success callback
 */
function enableAttachment(attachment, callback) {
    ensureAttachmentsExist();
    extension_settings.disabled_attachments = extension_settings.disabled_attachments.filter(url => url !== attachment.url);
    saveSettingsDebounced();
    callback();
}

/**
 * Adds an attachment to the disabled list.
 * @param {FileAttachment} attachment Attachment to disable
 * @param {function} callback Success callback
 */
function disableAttachment(attachment, callback) {
    ensureAttachmentsExist();
    extension_settings.disabled_attachments.push(attachment.url);
    saveSettingsDebounced();
    callback();
}

/**
 * Moves a file attachment to a different source.
 * @param {FileAttachment} attachment Attachment to moves
 * @param {string} source Source of the attachment
 * @param {function} callback Success callback
 * @returns {Promise<void>} A promise that resolves when the attachment is moved.
 */
async function moveAttachment(attachment, source, callback) {
    let selectedTarget = source;
    const targets = getAvailableTargets();
    const template = $(await renderExtensionTemplateAsync('attachments', 'move-attachment', { name: attachment.name, targets }));
    template.find('.moveAttachmentTarget').val(source).on('input', function () {
        selectedTarget = String($(this).val());
    });

    const result = await callGenericPopup(template, POPUP_TYPE.CONFIRM, '', { wide: false, large: false, okButton: translate('Move'), cancelButton: translate('Cancel') });

    if (result !== POPUP_RESULT.AFFIRMATIVE) {
        console.debug('Move attachment cancelled');
        return;
    }

    if (selectedTarget === source) {
        console.debug('Move attachment cancelled: same source and target');
        return;
    }

    const content = await getFileAttachment(attachment.url);
    const file = new File([content], attachment.name, { type: 'text/plain' });
    await deleteAttachment(attachment, source, () => { }, false);
    await uploadFileAttachmentToServer(file, selectedTarget);
    callback();
}

/**
 * Deletes an attachment from the server and the chat.
 * @param {FileAttachment} attachment Attachment to delete
 * @param {string} source Source of the attachment
 * @param {function} callback Callback function
 * @param {boolean} [confirm=true] If true, show a confirmation dialog
 * @returns {Promise<void>} A promise that resolves when the attachment is deleted.
 */
export async function deleteAttachment(attachment, source, callback, confirm = true) {
    if (confirm) {
        const result = await callGenericPopup(translate('Are you sure you want to delete this attachment?'), POPUP_TYPE.CONFIRM);

        if (result !== POPUP_RESULT.AFFIRMATIVE) {
            return;
        }
    }

    ensureAttachmentsExist();

    switch (source) {
        case 'global':
            extension_settings.attachments = extension_settings.attachments.filter((a) => a.url !== attachment.url);
            saveSettingsDebounced();
            break;
        case 'chat':
            chat_metadata.attachments = chat_metadata.attachments.filter((a) => a.url !== attachment.url);
            saveMetadataDebounced();
            break;
        case 'character':
            extension_settings.character_attachments[characters[this_chid]?.avatar] = extension_settings.character_attachments[characters[this_chid]?.avatar].filter((a) => a.url !== attachment.url);
            break;
    }

    if (Array.isArray(extension_settings.disabled_attachments) && extension_settings.disabled_attachments.includes(attachment.url)) {
        extension_settings.disabled_attachments = extension_settings.disabled_attachments.filter(url => url !== attachment.url);
        saveSettingsDebounced();
    }

    const silent = confirm === false;
    await deleteFileFromServer(attachment.url, silent);
    callback();
}

/**
 * Determines if the attachment is disabled.
 * @param {FileAttachment} attachment Attachment to check
 * @returns {boolean} True if attachment is disabled, false otherwise.
 */
function isAttachmentDisabled(attachment) {
    return extension_settings.disabled_attachments.some(url => url === attachment?.url);
}

/**
 * Opens the attachment manager.
 */
async function openAttachmentManager() {
    /**
     * Renders a list of attachments.
     * @param {FileAttachment[]} attachments List of attachments
     * @param {string} source Source of the attachments
     */
    async function renderList(attachments, source) {
        /**
         * Sorts attachments by sortField and sortOrder.
         * @param {FileAttachment} a First attachment
         * @param {FileAttachment} b Second attachment
         * @returns {number} Sort order
         */
        function sortFn(a, b) {
            const sortValueA = a[sortField];
            const sortValueB = b[sortField];
            if (typeof sortValueA === 'string' && typeof sortValueB === 'string') {
                return sortValueA.localeCompare(sortValueB) * (sortOrder === 'asc' ? 1 : -1);
            }
            return (sortValueA - sortValueB) * (sortOrder === 'asc' ? 1 : -1);
        }

        /**
         * Filters attachments by name.
         * @param {FileAttachment} a Attachment
         * @returns {boolean} True if attachment matches the filter, false otherwise.
         */
        function filterFn(a) {
            if (!filterString) {
                return true;
            }

            return a.name.toLowerCase().includes(filterString.toLowerCase());
        }
        const sources = {
            [ATTACHMENT_SOURCE.GLOBAL]: '.globalAttachmentsList',
            [ATTACHMENT_SOURCE.CHARACTER]: '.characterAttachmentsList',
            [ATTACHMENT_SOURCE.CHAT]: '.chatAttachmentsList',
        };

        const selected = template
            .find(sources[source])
            .find('.attachmentListItemCheckbox:checked')
            .map((_, el) => $(el).closest('.attachmentListItem').attr('data-attachment-url'))
            .get();

        template.find(sources[source]).empty();

        // Sort attachments by sortField and sortOrder, and apply filter
        const sortedAttachmentList = attachments.slice().filter(filterFn).sort(sortFn);

        for (const attachment of sortedAttachmentList) {
            const isDisabled = isAttachmentDisabled(attachment);
            const attachmentTemplate = template.find('.attachmentListItemTemplate .attachmentListItem').clone();
            attachmentTemplate.toggleClass('disabled', isDisabled);
            attachmentTemplate.attr('data-attachment-url', attachment.url);
            attachmentTemplate.attr('data-attachment-source', source);
            attachmentTemplate.find('.attachmentFileIcon').attr('title', attachment.url);
            attachmentTemplate.find('.attachmentListItemName').text(attachment.name);
            attachmentTemplate.find('.attachmentListItemSize').text(humanFileSize(attachment.size));
            attachmentTemplate.find('.attachmentListItemCreated').text(new Date(attachment.created).toLocaleString());
            attachmentTemplate.find('.viewAttachmentButton').on('click', () => openFilePopup(attachment));
            attachmentTemplate.find('.editAttachmentButton').on('click', () => editAttachment(attachment, source, renderAttachments));
            attachmentTemplate.find('.deleteAttachmentButton').on('click', () => deleteAttachment(attachment, source, renderAttachments));
            attachmentTemplate.find('.downloadAttachmentButton').on('click', () => downloadAttachment(attachment));
            attachmentTemplate.find('.moveAttachmentButton').on('click', () => moveAttachment(attachment, source, renderAttachments));
            attachmentTemplate.find('.enableAttachmentButton').toggle(isDisabled).on('click', () => enableAttachment(attachment, renderAttachments));
            attachmentTemplate.find('.disableAttachmentButton').toggle(!isDisabled).on('click', () => disableAttachment(attachment, renderAttachments));
            template.find(sources[source]).append(attachmentTemplate);

            if (selected.includes(attachment.url)) {
                attachmentTemplate.find('.attachmentListItemCheckbox').prop('checked', true);
            }
        }
    }

    /**
     * Renders buttons for the attachment manager.
     */
    async function renderButtons() {
        const sources = {
            [ATTACHMENT_SOURCE.GLOBAL]: '.globalAttachmentsTitle',
            [ATTACHMENT_SOURCE.CHARACTER]: '.characterAttachmentsTitle',
            [ATTACHMENT_SOURCE.CHAT]: '.chatAttachmentsTitle',
        };

        const modal = template.find('.actionButtonsModal').hide();
        const scrapers = ScraperManager.getDataBankScrapers();

        for (const scraper of scrapers) {
            const isAvailable = await ScraperManager.isScraperAvailable(scraper.id);
            if (!isAvailable) {
                continue;
            }

            const buttonTemplate = template.find('.actionButtonTemplate .actionButton').clone();
            if (scraper.iconAvailable) {
                buttonTemplate.find('.actionButtonIcon').addClass(scraper.iconClass);
                buttonTemplate.find('.actionButtonImg').remove();
            } else {
                buttonTemplate.find('.actionButtonImg').attr('src', scraper.iconClass);
                buttonTemplate.find('.actionButtonIcon').remove();
            }
            buttonTemplate.find('.actionButtonText').text(scraper.name);
            buttonTemplate.attr('title', scraper.description);
            buttonTemplate.on('click', () => {
                const target = modal.attr('data-attachment-manager-target');
                runScraper(scraper.id, target, renderAttachments);
            });
            modal.append(buttonTemplate);
        }

        const modalButtonData = Object.entries(sources).map(entry => {
            const [source, selector] = entry;
            const button = template.find(selector).find('.openActionModalButton').get(0);

            if (!button) {
                return;
            }

            const bodyListener = (e) => {
                if (modal.is(':visible') && (!$(e.target).closest('.openActionModalButton').length)) {
                    modal.hide();
                }

                // Replay a click if the modal was already open by another button
                if ($(e.target).closest('.openActionModalButton').length && !modal.is(':visible')) {
                    modal.show();
                }
            };
            document.body.addEventListener('click', bodyListener);

            const popper = Popper.createPopper(button, modal.get(0), { placement: 'bottom-end' });
            button.addEventListener('click', () => {
                modal.attr('data-attachment-manager-target', source);
                modal.toggle();
                popper.update();
            });

            return { popper, bodyListener };
        }).filter(Boolean);

        return () => {
            modalButtonData.forEach(p => {
                const { popper, bodyListener } = p;
                popper.destroy();
                document.body.removeEventListener('click', bodyListener);
            });
            modal.remove();
        };
    }

    async function renderAttachments() {
        /** @type {FileAttachment[]} */
        const globalAttachments = extension_settings.attachments ?? [];
        /** @type {FileAttachment[]} */
        const chatAttachments = chat_metadata.attachments ?? [];
        /** @type {FileAttachment[]} */
        const characterAttachments = extension_settings.character_attachments?.[characters[this_chid]?.avatar] ?? [];

        await renderList(globalAttachments, ATTACHMENT_SOURCE.GLOBAL);
        await renderList(chatAttachments, ATTACHMENT_SOURCE.CHAT);
        await renderList(characterAttachments, ATTACHMENT_SOURCE.CHARACTER);

        const isNotCharacter = this_chid === undefined || selected_group;
        const isNotInChat = getCurrentChatId() === undefined;
        template.find('.characterAttachmentsBlock').toggle(!isNotCharacter);
        template.find('.chatAttachmentsBlock').toggle(!isNotInChat);

        const characterName = characters[this_chid]?.name || 'Anonymous';
        template.find('.characterAttachmentsName').text(characterName);

        const chatName = getCurrentChatId() || 'Unnamed chat';
        template.find('.chatAttachmentsName').text(chatName);
    }

    const dragDropHandler = new DragAndDropHandler('.popup', async (files, event) => {
        let selectedTarget = ATTACHMENT_SOURCE.GLOBAL;
        const targets = getAvailableTargets();

        const targetSelectTemplate = $(await renderExtensionTemplateAsync('attachments', 'files-dropped', { count: files.length, targets: targets }));
        targetSelectTemplate.find('.droppedFilesTarget').on('input', function () {
            selectedTarget = String($(this).val());
        });
        const result = await callGenericPopup(targetSelectTemplate, POPUP_TYPE.CONFIRM, '', { wide: false, large: false, okButton: translate('Upload'), cancelButton: translate('Cancel') });
        if (result !== POPUP_RESULT.AFFIRMATIVE) {
            console.log('File upload cancelled');
            return;
        }
        for (const file of files) {
            await uploadFileAttachmentToServer(file, selectedTarget);
        }
        renderAttachments();
    });

    let sortField = accountStorage.getItem('DataBank_sortField') || 'created';
    let sortOrder = accountStorage.getItem('DataBank_sortOrder') || 'desc';
    let filterString = '';

    const template = $(await renderExtensionTemplateAsync('attachments', 'manager', {}));

    template.find('.attachmentSearch').on('input', function () {
        filterString = String($(this).val());
        renderAttachments();
    });
    template.find('.attachmentSort').on('change', function () {
        if (!(this instanceof HTMLSelectElement) || this.selectedOptions.length === 0) {
            return;
        }

        sortField = this.selectedOptions[0].dataset.sortField;
        sortOrder = this.selectedOptions[0].dataset.sortOrder;
        accountStorage.setItem('DataBank_sortField', sortField);
        accountStorage.setItem('DataBank_sortOrder', sortOrder);
        renderAttachments();
    });
    function handleBulkAction(action) {
        return async () => {
            const selectedAttachments = document.querySelectorAll('.attachmentListItemCheckboxContainer .attachmentListItemCheckbox:checked');

            if (selectedAttachments.length === 0) {
                toastr.info(t`No attachments selected.`, t`Data Bank`);
                return;
            }

            if (action.confirmMessage) {
                const confirm = await callGenericPopup(action.confirmMessage, POPUP_TYPE.CONFIRM);
                if (confirm !== POPUP_RESULT.AFFIRMATIVE) {
                    return;
                }
            }

            const includeDisabled = true;
            const attachments = getDataBankAttachments(includeDisabled);
            selectedAttachments.forEach(async (checkbox) => {
                const listItem = checkbox.closest('.attachmentListItem');
                if (!(listItem instanceof HTMLElement)) {
                    return;
                }
                const url = listItem.dataset.attachmentUrl;
                const source = listItem.dataset.attachmentSource;
                const attachment = attachments.find(a => a.url === url);
                if (!attachment) {
                    return;
                }
                await action.perform(attachment, source);
            });

            document.querySelectorAll('.attachmentListItemCheckbox, .attachmentsBulkEditCheckbox').forEach(checkbox => {
                if (checkbox instanceof HTMLInputElement) {
                    checkbox.checked = false;
                }
            });

            await renderAttachments();
        };
    }

    template.find('.bulkActionDisable').on('click', handleBulkAction({
        perform: (attachment) => disableAttachment(attachment, () => { }),
    }));

    template.find('.bulkActionEnable').on('click', handleBulkAction({
        perform: (attachment) => enableAttachment(attachment, () => { }),
    }));

    template.find('.bulkActionDelete').on('click', handleBulkAction({
        confirmMessage: 'Are you sure you want to delete the selected attachments?',
        perform: async (attachment, source) => await deleteAttachment(attachment, source, () => { }, false),
    }));

    template.find('.bulkActionSelectAll').on('click', () => {
        $('.attachmentListItemCheckbox:visible').each((_, checkbox) => {
            if (checkbox instanceof HTMLInputElement) {
                checkbox.checked = true;
            }
        });
    });
    template.find('.bulkActionSelectNone').on('click', () => {
        $('.attachmentListItemCheckbox:visible').each((_, checkbox) => {
            if (checkbox instanceof HTMLInputElement) {
                checkbox.checked = false;
            }
        });
    });

    const cleanupFn = await renderButtons();
    await verifyAttachments();
    await renderAttachments();
    await callGenericPopup(template, POPUP_TYPE.TEXT, '', { wide: true, large: true, okButton: translate('Close'), allowVerticalScrolling: true });

    cleanupFn();
    dragDropHandler.destroy();
}

/**
 * Gets a list of available targets for attachments.
 * @returns {string[]} List of available targets
 */
function getAvailableTargets() {
    const targets = Object.values(ATTACHMENT_SOURCE);

    const isNotCharacter = this_chid === undefined || selected_group;
    const isNotInChat = getCurrentChatId() === undefined;

    if (isNotCharacter) {
        targets.splice(targets.indexOf(ATTACHMENT_SOURCE.CHARACTER), 1);
    }

    if (isNotInChat) {
        targets.splice(targets.indexOf(ATTACHMENT_SOURCE.CHAT), 1);
    }

    return targets;
}

/**
 * Runs a known scraper on a source and saves the result as an attachment.
 * @param {string} scraperId Id of the scraper
 * @param {string} target Target for the attachment
 * @param {function} callback Callback function
 * @returns {Promise<void>} A promise that resolves when the source is scraped.
 */
async function runScraper(scraperId, target, callback) {
    try {
        console.log(`Running scraper ${scraperId} for ${target}`);
        const files = await ScraperManager.runDataBankScraper(scraperId);

        if (!Array.isArray(files)) {
            console.warn('Scraping returned nothing');
            return;
        }

        if (files.length === 0) {
            console.warn('Scraping returned no files');
            toastr.info(t`No files were scraped.`, t`Data Bank`);
            return;
        }

        for (const file of files) {
            await uploadFileAttachmentToServer(file, target);
        }

        toastr.success(t`Scraped ${files.length} files from ${scraperId} to ${target}.`, t`Data Bank`);
        callback();
    }
    catch (error) {
        console.error('Scraping failed', error);
        toastr.error(appendErrorCode(t`Check browser console for details.`, error), t`Scraping failed`);
    }
}

/**
 * Uploads a file attachment to the server.
 * @param {File} file File to upload
 * @param {string} target Target for the attachment
 * @returns {Promise<string>} Path to the uploaded file
 */
export async function uploadFileAttachmentToServer(file, target) {
    const isValid = await validateFile(file);

    if (!isValid) {
        return;
    }

    let base64Data = await getBase64Async(file);
    const slug = getStringHash(file.name);
    const uniqueFileName = `${Date.now()}_${slug}.txt`;

    if (isConvertible(file.type)) {
        try {
            const converter = getConverter(file.type);
            const fileText = await converter(file);
            base64Data = convertTextToBase64(fileText);
        } catch (error) {
            toastr.error(String(error), t`Could not convert file`);
            console.error('Could not convert file', error);
        }
    } else {
        const fileText = await file.text();
        base64Data = convertTextToBase64(fileText);
    }

    const fileUrl = await uploadFileAttachment(uniqueFileName, base64Data);
    const convertedSize = Math.round(base64Data.length * 0.75);

    if (!fileUrl) {
        return;
    }

    const attachment = {
        url: fileUrl,
        size: convertedSize,
        name: file.name,
        created: Date.now(),
    };

    ensureAttachmentsExist();

    switch (target) {
        case ATTACHMENT_SOURCE.GLOBAL:
            extension_settings.attachments.push(attachment);
            saveSettingsDebounced();
            break;
        case ATTACHMENT_SOURCE.CHAT:
            chat_metadata.attachments.push(attachment);
            saveMetadataDebounced();
            break;
        case ATTACHMENT_SOURCE.CHARACTER:
            extension_settings.character_attachments[characters[this_chid]?.avatar].push(attachment);
            saveSettingsDebounced();
            break;
    }

    return fileUrl;
}

function ensureAttachmentsExist() {
    if (!Array.isArray(extension_settings.disabled_attachments)) {
        extension_settings.disabled_attachments = [];
    }

    if (!Array.isArray(extension_settings.attachments)) {
        extension_settings.attachments = [];
    }

    if (!Array.isArray(chat_metadata.attachments)) {
        chat_metadata.attachments = [];
    }

    if (this_chid !== undefined && characters[this_chid]) {
        if (!extension_settings.character_attachments) {
            extension_settings.character_attachments = {};
        }

        if (!Array.isArray(extension_settings.character_attachments[characters[this_chid].avatar])) {
            extension_settings.character_attachments[characters[this_chid].avatar] = [];
        }
    }
}

/**
 * Gets all currently available attachments. Ignores disabled attachments by default.
 * @param {boolean} [includeDisabled=false] If true, include disabled attachments
 * @returns {FileAttachment[]} List of attachments
 */
export function getDataBankAttachments(includeDisabled = false) {
    ensureAttachmentsExist();
    const globalAttachments = extension_settings.attachments ?? [];
    const chatAttachments = chat_metadata.attachments ?? [];
    const characterAttachments = extension_settings.character_attachments?.[characters[this_chid]?.avatar] ?? [];

    return [...globalAttachments, ...chatAttachments, ...characterAttachments].filter(x => includeDisabled || !isAttachmentDisabled(x));
}

/**
 * Gets all attachments for a specific source. Includes disabled attachments by default.
 * @param {string} source Attachment source
 * @param {boolean} [includeDisabled=true] If true, include disabled attachments
 * @returns {FileAttachment[]} List of attachments
 */
export function getDataBankAttachmentsForSource(source, includeDisabled = true) {
    ensureAttachmentsExist();

    function getBySource() {
        switch (source) {
            case ATTACHMENT_SOURCE.GLOBAL:
                return extension_settings.attachments ?? [];
            case ATTACHMENT_SOURCE.CHAT:
                return chat_metadata.attachments ?? [];
            case ATTACHMENT_SOURCE.CHARACTER:
                return extension_settings.character_attachments?.[characters[this_chid]?.avatar] ?? [];
        }

        return [];
    }

    return getBySource().filter(x => includeDisabled || !isAttachmentDisabled(x));
}

/**
 * Verifies all attachments in the Data Bank.
 * @returns {Promise<void>} A promise that resolves when attachments are verified.
 */
async function verifyAttachments() {
    for (const source of Object.values(ATTACHMENT_SOURCE)) {
        await verifyAttachmentsForSource(source);
    }
}

/**
 * Verifies all attachments for a specific source.
 * @param {string} source Attachment source
 * @returns {Promise<void>} A promise that resolves when attachments are verified.
 */
async function verifyAttachmentsForSource(source) {
    try {
        const attachments = getDataBankAttachmentsForSource(source);
        const urls = attachments.map(a => a.url);
        const response = await fetch('/api/files/verify', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ urls }),
        });

        if (!response.ok) {
            const error = await response.text();
            throw new Error(error);
        }

        const verifiedUrls = await response.json();
        for (const attachment of attachments) {
            if (verifiedUrls[attachment.url] === false) {
                console.log('Deleting orphaned attachment', attachment);
                await deleteAttachment(attachment, source, () => { }, false);
            }
        }
    } catch (error) {
        console.error('Attachment verification failed', error);
    }
}

const NEUTRAL_CHAT_KEY = 'neutralChat';

export function preserveNeutralChat() {
    if (this_chid !== undefined || selected_group || name2 !== neutralCharacterName) {
        return;
    }

    sessionStorage.setItem(NEUTRAL_CHAT_KEY, JSON.stringify({ chat, chat_metadata }));
}

export function restoreNeutralChat() {
    if (this_chid !== undefined || selected_group || name2 !== neutralCharacterName) {
        return;
    }

    const neutralChat = sessionStorage.getItem(NEUTRAL_CHAT_KEY);
    if (!neutralChat) {
        return;
    }

    const { chat: neutralChatData, chat_metadata: neutralChatMetadata } = JSON.parse(neutralChat);
    chat.splice(0, chat.length, ...neutralChatData);
    updateChatMetadata(neutralChatMetadata, true);
    sessionStorage.removeItem(NEUTRAL_CHAT_KEY);
}

/**
 * Registers a file converter function.
 * @param {string} mimeType MIME type
 * @param {ConverterFunction} converter Function to convert file
 * @returns {void}
 */
export function registerFileConverter(mimeType, converter) {
    if (typeof mimeType !== 'string' || typeof converter !== 'function') {
        console.error('Invalid converter registration');
        return;
    }

    if (Object.keys(converters).includes(mimeType)) {
        console.error('Converter already registered');
        return;
    }

    converters[mimeType] = converter;
}

export function addDOMPurifyHooks() {
    // Allow target="_blank" in links
    DOMPurify.addHook('afterSanitizeAttributes', function (node) {
        if ('target' in node) {
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener');
        }
    });

    DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
        const messageSanitizeContext = getCurrentMessageSanitizeContext();
        if (!messageSanitizeContext) {
            return;
        }

        /* Retain the classes on UI elements of messages that interact with the main UI */
        const permittedNodeTypes = ['BUTTON', 'DIV'];
        if (messageSanitizeContext.allowSystemUi && node.classList.contains('menu_button') && permittedNodeTypes.includes(node.nodeName)) {
            return;
        }

        switch (data.attrName) {
            case 'class': {
                if (data.attrValue) {
                    data.attrValue = data.attrValue.split(' ').map((v) => {
                        if (v.startsWith('fa-') || v.startsWith('note-') || v === 'monospace') {
                            return v;
                        }

                        return 'custom-' + v;
                    }).join(' ');
                }
                break;
            }
        }
    });

    DOMPurify.addHook('uponSanitizeElement', (node) => {
        if (!getCurrentMessageSanitizeContext()) {
            return;
        }

        // Replace line breaks with <br> in unknown elements
        if (node instanceof HTMLUnknownElement) {
            node.innerHTML = node.innerHTML.trim();

            /** @type {Text[]} */
            const candidates = [];
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                const textNode = /** @type {Text} */ (walker.currentNode);
                if (!textNode.data.includes('\n')) continue;

                // Skip if this text node is within a <pre> (any ancestor)
                if (textNode.parentElement && textNode.parentElement.closest('pre')) continue;

                candidates.push(textNode);
            }

            for (const textNode of candidates) {
                const parts = textNode.data.split('\n');
                const frag = document.createDocumentFragment();
                parts.forEach((part, idx) => {
                    if (part.length) {
                        frag.appendChild(document.createTextNode(part));
                    }
                    if (idx < parts.length - 1) {
                        frag.appendChild(document.createElement('br'));
                    }
                });
                textNode.replaceWith(frag);
            }
        }

        const isMediaAllowed = isExternalMediaAllowed();
        if (isMediaAllowed) {
            return;
        }

        if (!(node instanceof Element)) {
            return;
        }

        let mediaBlocked = false;

        switch (node.tagName) {
            case 'AUDIO':
            case 'VIDEO':
            case 'SOURCE':
            case 'TRACK':
            case 'EMBED':
            case 'OBJECT':
            case 'IMG': {
                const isExternalUrl = (url) => (url.indexOf('://') > 0 || url.indexOf('//') === 0) && !url.startsWith(window.location.origin);
                const src = node.getAttribute('src');
                const data = node.getAttribute('data');
                const srcset = node.getAttribute('srcset');

                if (srcset) {
                    const srcsetUrls = srcset.split(',');

                    for (const srcsetUrl of srcsetUrls) {
                        const [url] = srcsetUrl.trim().split(' ');

                        if (isExternalUrl(url)) {
                            console.warn('External media blocked', url);
                            node.remove();
                            mediaBlocked = true;
                            break;
                        }
                    }
                }

                if (src && isExternalUrl(src)) {
                    console.warn('External media blocked', src);
                    mediaBlocked = true;
                    node.remove();
                }

                if (data && isExternalUrl(data)) {
                    console.warn('External media blocked', data);
                    mediaBlocked = true;
                    node.remove();
                }

                if (mediaBlocked && (node instanceof HTMLMediaElement)) {
                    node.autoplay = false;
                    node.pause();
                }
            }
                break;
        }

        if (mediaBlocked) {
            const entityId = getCurrentEntityId();
            const warningShownKey = `mediaWarningShown:${entityId}`;

            if (accountStorage.getItem(warningShownKey) === null) {
                const warningToast = toastr.warning(
                    t`Use the 'Ext. Media' button to allow it. Click on this message to dismiss.`,
                    t`External media has been blocked`,
                    {
                        timeOut: 0,
                        preventDuplicates: true,
                        onclick: () => toastr.clear(warningToast),
                    },
                );

                accountStorage.setItem(warningShownKey, 'true');
            }
        }
    });
}

/**
 * Switches an image to the next or previous one in the swipe list.
 * @param {number} messageId Message ID
 * @param {JQuery<HTMLElement>} element Message element
 * @param {string} direction Swipe direction
 * @returns {Promise<void>}
 */
async function onImageSwiped(messageId, element, direction) {
    const animationClass = 'fa-fade';
    const messageMedia = element.find('.mes_img, .mes_video');

    // Current image is already animating
    if (messageMedia.hasClass(animationClass)) {
        return;
    }

    const message = chat[messageId];
    const media = message?.extra?.media;

    if (!message || !Array.isArray(media) || media.length === 0) {
        console.warn('No media found in the message');
        return;
    }

    const currentIndex = getMediaIndex(message);
    const mediaDisplay = getMediaDisplay(message);

    if (mediaDisplay !== MEDIA_DISPLAY.GALLERY) {
        console.warn('Image swiping is only supported for gallery media display');
        return;
    }

    const current = captureMessageTarget(messageId, message);
    if (!current()) return;
    await eventSource.emit(event_types.IMAGE_SWIPED, { message, element, direction });
    if (!current() || message.extra.media !== media) return;

    if (media.length === 1) {
        console.warn('Only one media item in the message, swiping is not applicable');
        return;
    }

    let newIndex;
    if (direction === SWIPE_DIRECTION.LEFT) {
        newIndex = currentIndex === 0 ? media.length - 1 : currentIndex - 1;
    } else if (direction === SWIPE_DIRECTION.RIGHT) {
        newIndex = currentIndex + 1 >= media.length ? 0 : currentIndex + 1;
    } else {
        return;
    }

    if (!await saveMessageMediaField(messageId, message, 'media_index', newIndex)) return;
    appendMediaToMessage(message, element);
}

export function initChatUtilities() {
    $(document).on('click', '.mes_hide', async function () {
        const messageBlock = $(this).closest('.mes');
        const messageId = Number(messageBlock.attr('mesid'));
        await hideChatMessageRange(messageId, messageId, false);
    });

    $(document).on('click', '.mes_unhide', async function () {
        const messageBlock = $(this).closest('.mes');
        const messageId = Number(messageBlock.attr('mesid'));
        await hideChatMessageRange(messageId, messageId, true);
    });

    $(document).on('click', '.mes_file_delete', async function () {
        const messageBlock = $(this).closest('.mes');
        const messageId = Number(messageBlock.attr('mesid'));
        const fileBlock = $(this).closest('.mes_file_container');
        const fileIndex = Number(fileBlock.attr('data-index'));
        await deleteMessageFile(messageBlock, messageId, fileIndex);
    });

    $(document).on('click', '.mes_file_open', async function () {
        const messageBlock = $(this).closest('.mes');
        const messageId = Number(messageBlock.attr('mesid'));
        const fileBlock = $(this).closest('.mes_file_container');
        const fileIndex = Number(fileBlock.attr('data-index'));
        await viewMessageFile(messageId, fileIndex);
    });

    $(document).on('click', '.assistant_note_export', async function () {
        const chatToSave = [
            {
                user_name: name1,
                character_name: name2,
                chat_metadata: chat_metadata,
            },
            ...chat.filter(x => x?.extra?.type !== system_message_types.ASSISTANT_NOTE),
        ];

        download(chatToSave.map((m) => JSON.stringify(m)).join('\n'), `Assistant - ${humanizedDateTime()}.jsonl`, 'application/json');
    });

    $(document).on('click', '.assistant_note_import', async function () {
        const importFile = async () => {
            const file = fileInput.files[0];
            if (!file) {
                return;
            }

            try {
                const text = await getFileText(file);
                const lines = text.split('\n').filter(line => line.trim() !== '');
                const messages = lines.map(line => JSON.parse(line));
                const metadata = messages.shift()?.chat_metadata || {};
                messages.unshift(getSystemMessageByType(system_message_types.ASSISTANT_NOTE));
                await clearChat();
                chat.splice(0, chat.length, ...messages);
                updateChatMetadata(metadata, true);
                await printMessages();
            } catch (error) {
                console.error('Error importing assistant chat:', error);
                toastr.error(t`It's either corrupted or not a valid JSONL file.`, t`Failed to import chat`);
            }
        };
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.jsonl';
        fileInput.addEventListener('change', importFile);
        fileInput.click();
    });

    // Do not change. #attachFile is added by extension.
    $(document).on('click', '#attachFile', function () {
        $('#file_form_input').trigger('click');
    });

    // Do not change. #manageAttachments is added by extension.
    $(document).on('click', '#manageAttachments', function () {
        openAttachmentManager();
    });

    $(document).on('click', '.mes_embed', function () {
        const messageBlock = $(this).closest('.mes');
        const messageId = Number(messageBlock.attr('mesid'));
        embedMessageFile(messageId, messageBlock);
    });

    $(document).on('click', '.editor_maximize', async function (e) {
        e.preventDefault();
        e.stopPropagation();

        const broId = $(this).attr('data-for');
        const bro = $(`#${broId}`);
        const contentEditable = bro.is('[contenteditable]');
        const withTab = $(this).attr('data-tab');

        if (!bro.length) {
            console.error('Could not find editor with id', broId);
            return;
        }

        const wrapper = document.createElement('div');
        wrapper.classList.add('height100p', 'wide100p', 'flex-container');
        wrapper.classList.add('flexFlowColumn', 'justifyCenter', 'alignitemscenter');
        const textarea = document.createElement('textarea');
        textarea.dataset.for = broId;
        textarea.value = String(contentEditable ? bro[0].innerText : bro.val());
        textarea.classList.add('height100p', 'wide100p', 'maximized_textarea');
        bro.hasClass('monospace') && textarea.classList.add('monospace');
        bro.hasClass('mdHotkeys') && textarea.classList.add('mdHotkeys');
        textarea.addEventListener('input', function () {
            if (contentEditable) {
                bro[0].innerText = textarea.value;
                bro.trigger('input');
            } else {
                bro.val(textarea.value).trigger('input');
            }
        });
        wrapper.appendChild(textarea);

        if (withTab) {
            textarea.addEventListener('keydown', (evt) => {
                if (evt.key == 'Tab' && !evt.shiftKey && !evt.ctrlKey && !evt.altKey) {
                    evt.preventDefault();
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    if (end - start > 0 && textarea.value.substring(start, end).includes('\n')) {
                        const lineStart = textarea.value.lastIndexOf('\n', start);
                        const count = textarea.value.substring(lineStart, end).split('\n').length - 1;
                        textarea.value = `${textarea.value.substring(0, lineStart)}${textarea.value.substring(lineStart, end).replace(/\n/g, '\n\t')}${textarea.value.substring(end)}`;
                        textarea.selectionStart = start + 1;
                        textarea.selectionEnd = end + count;
                    } else {
                        textarea.value = `${textarea.value.substring(0, start)}\t${textarea.value.substring(end)}`;
                        textarea.selectionStart = start + 1;
                        textarea.selectionEnd = end + 1;
                    }
                } else if (evt.key == 'Tab' && evt.shiftKey && !evt.ctrlKey && !evt.altKey) {
                    evt.preventDefault();
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    const lineStart = textarea.value.lastIndexOf('\n', start);
                    const count = textarea.value.substring(lineStart, end).split('\n\t').length - 1;
                    textarea.value = `${textarea.value.substring(0, lineStart)}${textarea.value.substring(lineStart, end).replace(/\n\t/g, '\n')}${textarea.value.substring(end)}`;
                    textarea.selectionStart = start - 1;
                    textarea.selectionEnd = end - count;
                }
            });
        }

        await callGenericPopup(wrapper, POPUP_TYPE.TEXT, '', { wide: true, large: true });
    });

    $(document).on('click', 'body .mes .mes_text', function () {
        if (!power_user.click_to_edit) return;
        if (window.getSelection().toString()) return;
        if ($('.edit_textarea').length) return;
        $(this).closest('.mes').find('.mes_edit').trigger('click');
    });

    $(document).on('click', '.open_media_overrides', openExternalMediaOverridesDialog);
    $(document).on('input', '#forbid_media_override_allowed', function () {
        const entityId = getCurrentEntityId();
        if (!entityId) return;
        power_user.external_media_allowed_overrides.push(entityId);
        power_user.external_media_forbidden_overrides = power_user.external_media_forbidden_overrides.filter((v) => v !== entityId);
        saveSettingsDebounced();
        reloadCurrentChat();
    });
    $(document).on('input', '#forbid_media_override_forbidden', function () {
        const entityId = getCurrentEntityId();
        if (!entityId) return;
        power_user.external_media_forbidden_overrides.push(entityId);
        power_user.external_media_allowed_overrides = power_user.external_media_allowed_overrides.filter((v) => v !== entityId);
        saveSettingsDebounced();
        reloadCurrentChat();
    });
    $(document).on('input', '#forbid_media_override_global', function () {
        const entityId = getCurrentEntityId();
        if (!entityId) return;
        power_user.external_media_allowed_overrides = power_user.external_media_allowed_overrides.filter((v) => v !== entityId);
        power_user.external_media_forbidden_overrides = power_user.external_media_forbidden_overrides.filter((v) => v !== entityId);
        saveSettingsDebounced();
        reloadCurrentChat();
    });

    /**
     * Returns information about the closest media container.
     * @returns {MediaContainerInfo} Information about the media container
     * @typedef {object} MediaContainerInfo
     * @property {JQuery<HTMLElement>} messageBlock The closest message block
     * @property {number} messageId The message ID
     * @property {JQuery<HTMLElement>} mediaBlock The closest media container block
     * @property {number} mediaIndex The media index within the message
     */
    function getMediaContainerInfo(containerClass = '.mes_media_container') {
        const messageBlock = $(this).closest('.mes');
        const messageId = Number(messageBlock.attr('mesid'));
        const mediaBlock = $(this).closest(containerClass);
        const mediaIndex = Number(mediaBlock.attr('data-index'));
        return { messageBlock, messageId, mediaBlock, mediaIndex };
    }
    chatElement.on('click', '.mes_img', async function () {
        if ($(this).hasClass('mes_img_unavailable')) {
            return;
        }
        const { messageId, mediaIndex } = getMediaContainerInfo.call(this);
        expandMessageMedia(messageId, mediaIndex);
    });
    chatElement.on('click', '.mes_media_enlarge', async function () {
        const { messageId, mediaIndex } = getMediaContainerInfo.call(this);
        expandMessageMedia(messageId, mediaIndex).click();
    });
    chatElement.on('click', '.mes_media_delete', async function () {
        const { messageId, mediaIndex, messageBlock } = getMediaContainerInfo.call(this);
        await deleteMessageMedia(messageId, mediaIndex, messageBlock);
    });
    chatElement.on('click', '.mes_media_list', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await switchMessageMediaDisplay(messageId, messageBlock, MEDIA_DISPLAY.GALLERY);
    });
    chatElement.on('click', '.mes_media_gallery', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await switchMessageMediaDisplay(messageId, messageBlock, MEDIA_DISPLAY.LIST);
    });
    chatElement.on('click', '.mes_img_swipe_left', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await onImageSwiped(messageId, messageBlock, SWIPE_DIRECTION.LEFT);
    });
    chatElement.on('click', '.mes_img_swipe_right', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await onImageSwiped(messageId, messageBlock, SWIPE_DIRECTION.RIGHT);
    });

    $('#file_form_input').on('change', async () => {
        const fileInput = document.getElementById('file_form_input');
        if (!(fileInput instanceof HTMLInputElement)) return;
        await onFileAttach(fileInput.files);
    });
    $('#file_form').on('reset', function () {
        resetPendingImageAttachments();
        updateFileFormUi();
    });

    document.getElementById('send_textarea').addEventListener('paste', async function (event) {
        if (event.clipboardData.files.length === 0) {
            const clipboardText = String(event.clipboardData.getData('text/plain') || '');
            const pastedText = clipboardText.trim();
            if (!/^https?:\/\/\S+$/i.test(pastedText)) {
                return;
            }

            if (!isLikelyImageUrl(pastedText)) {
                return;
            }

            const selectionStart = this.selectionStart;
            const selectionEnd = this.selectionEnd;
            event.preventDefault();
            event.stopPropagation();

            let attachment;
            try {
                attachment = await createImageAttachmentFromUrl(pastedText, {
                    title: pastedText,
                    source: MEDIA_SOURCE.UPLOAD,
                });
            } catch (error) {
                console.warn('Could not attach pasted image URL', error);
                insertTextIntoTextarea(this, clipboardText, selectionStart, selectionEnd);
                toastr.warning(t`Could not attach pasted image URL. Pasted as text instead.`, t`Image unavailable`);
                return;
            }

            if (!attachment) {
                insertTextIntoTextarea(this, clipboardText, selectionStart, selectionEnd);
                return;
            }

            pendingImageAttachments.push(attachment);
            updateFileFormUi();
            registerFileFormResetOnChatChange();
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        await handleFileAttach(Array.from(event.clipboardData.files));
    });

    new DragAndDropHandler('#form_sheld', async (files) => {
        await handleFileAttach(files);
    });

    /**
     * Common handler for file attachments.
     * @param {File[]} files Files to attach
     * @returns {Promise<void>}
     */
    async function handleFileAttach(files) {
        const fileInput = document.getElementById('file_form_input');
        if (!(fileInput instanceof HTMLInputElement)) return;

        // Workaround for Firefox: Use a DataTransfer object to indirectly set fileInput.files
        const dataTransfer = new DataTransfer();
        for (let i = 0; i < files.length; i++) {
            dataTransfer.items.add(files[i]);
        }

        // Preserve existing non-duplicate files in the input
        for (const file of fileInput.files) {
            if (!Array.from(dataTransfer.files).some(f => isSameFile(f, file))) {
                dataTransfer.items.add(file);
            }
        }

        fileInput.files = dataTransfer.files;
        await onFileAttach(fileInput.files);
    }
}
