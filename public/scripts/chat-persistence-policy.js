import { findMessageByAikobotsUuid, isSameChatIdentity } from './chat-identities.js';

/**
 * Returns whether an unpersisted character chat must remain client-only.
 * @param {object} options Persistence context.
 * @param {boolean} options.isTemporary Whether the current character chat is temporary.
 * @param {boolean} options.hasLocalPristineGreeting Whether its greeting exists only in the client.
 * @param {object[]} options.messages Current logical chat messages.
 * @param {boolean} options.isDirty Whether the chat has accepted user activity.
 * @param {boolean} options.persistPristine Whether an explicit workflow may persist a pristine greeting.
 * @returns {boolean}
 */
export function shouldSkipUnstartedCharacterChatSave({ isTemporary, hasLocalPristineGreeting, messages, isDirty = false, persistPristine = false }) {
    const hasTemporaryOpening = isTemporary || hasLocalPristineGreeting;
    if (!hasTemporaryOpening) {
        return false;
    }

    const logicalMessages = Array.isArray(messages) ? messages : [];
    if (logicalMessages.length === 0) {
        return true;
    }

    const hasUserMessage = logicalMessages.some(message => message?.is_user === true);
    return !hasUserMessage && !isDirty && !persistPristine;
}

/**
 * Restores a rejected send without overwriting text entered while its save was pending.
 * @param {string} rejectedText Text removed from the composer for the rejected send.
 * @param {string} currentText Current composer contents.
 * @returns {string}
 */
export function mergeRejectedSendDraft(rejectedText, currentText) {
    const rejectedDraft = String(rejectedText || '');
    const currentDraft = String(currentText || '');
    if (!rejectedDraft || currentDraft === rejectedDraft) {
        return currentDraft;
    }
    return currentDraft ? `${rejectedDraft}\n\n${currentDraft}` : rejectedDraft;
}

/**
 * Compares composer owners while ignoring the transient speaker selected during group generation.
 * @param {object|null|undefined} left First composer chat identity.
 * @param {object|null|undefined} right Second composer chat identity.
 * @returns {boolean} Whether both identities belong to the same character or group.
 */
export function isSameComposerOwner(left, right) {
    if (!left || !right) {
        return false;
    }

    return left.groupId
        ? left.groupId === right.groupId
        : !right.groupId && left.characterId === right.characterId;
}

/**
 * Compares composer contexts while ignoring the transient speaker selected during group generation.
 * @param {object|null|undefined} left First composer chat identity.
 * @param {object|null|undefined} right Second composer chat identity.
 * @returns {boolean} Whether both identities refer to the same composer.
 */
export function isSameComposerContext(left, right) {
    return isSameChatIdentity(left, right)
        || (isSameComposerOwner(left, right) && left.chatId === right.chatId);
}

/**
 * Allows a saved composer send to commit after a benign active-identity change.
 * @param {object|null|undefined} sendAttempt Captured composer send attempt.
 * @param {object|null|undefined} currentChatIdentity Current active chat identity.
 * @param {object[]} messages Current active chat messages.
 * @returns {boolean} Whether the send still belongs to the active chat.
 */
export function canCommitComposerSendAttempt(sendAttempt, currentChatIdentity, messages) {
    if (!sendAttempt || !currentChatIdentity) {
        return false;
    }

    if (isSameComposerContext(sendAttempt.chatIdentity, currentChatIdentity)) {
        return true;
    }

    if (!isSameComposerOwner(sendAttempt.chatIdentity, currentChatIdentity)) {
        return false;
    }

    const postedMessage = findMessageByAikobotsUuid(messages, sendAttempt.messageUuid);
    return postedMessage.ok;
}
