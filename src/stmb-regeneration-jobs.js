import { getRegenerationEntryByUid, getRegenerationEligibility, hasLinkedManualGroupMetadata, hashRegenerationEntry,
    selectPreviousRegenerationMemories, applyRegenerationReplacement } from '../public/scripts/stmb-regeneration.js';
import { normalizeRegenerationRequest, assertRegenerationEntryState } from './endpoints/stmb.js';
import { resolveSqliteLogicalChatReference } from './endpoints/chats.js';
import { withChatSaveLock } from './chat-storage.js';
import { getLorebookForManagement, withLorebookManagementTransaction } from './lorebook-repository.js';
import { hashStmbRollbackState } from './stmb-rollback.js';
import { stmbOperationConflict } from './stmb-operations.js';

/** Limit server regeneration to a single unlinked base entry with exact source boundaries. */
export function prepareRegenerationJob(input, book) {
    const target = getRegenerationEntryByUid(book, input.uid);
    const eligibility = getRegenerationEligibility(target, book);
    if (eligibility.kind !== 'memory' || hasLinkedManualGroupMetadata(target)
        || target.STMB_narratorOwnerIds || target.STMB_narratorParticipantIds
        || (target.STMB_chatId && target.STMB_chatId !== input.scene.chatId) || target.STMB_startUuid !== input.operation.startUuid
        || target.STMB_endUuid !== input.operation.endUuid || hashRegenerationEntry(target) !== input.expectedTargetHash
        || eligibility.sceneStart !== input.range.sceneStart || eligibility.sceneEnd !== input.range.sceneEnd) throw stmbOperationConflict();
    const previous = selectPreviousRegenerationMemories(book, target.uid, input.summaryCount);
    const entries = Object.fromEntries(previous.summaries.map(memory => [memory.uid, {
        uid: memory.uid, comment: memory.title, content: memory.content, key: memory.keywords, stmemorybooks: true,
    }]));
    return { target, entries, sequenceNumber: eligibility.sequenceNumber };
}

/** Preserve the original entry and validate its sequence, version and chat revision under the save locks. */
export async function saveRegenerationJob(user, input, draft, capture) {
    const { lorebookName, uid, expectedTargetHash, scene, attribution } = input;
    const request = normalizeRegenerationRequest({ lorebookName, storage: 'user', uid, expectedTargetHash, replacement: draft }, user);
    await withLorebookManagementTransaction(async transaction => {
        const { data } = getLorebookForManagement(user, lorebookName, false, 'user', { rejectSecureShadow: true });
        const current = getRegenerationEntryByUid(data, uid);
        if (!attribution) throw stmbOperationConflict();
        if (current?.STMB_regenerationJobId === attribution) {
            if (current.comment !== request.replacement.title || current.content !== request.replacement.content
                || JSON.stringify(current.key) !== JSON.stringify(request.replacement.keywords)) throw stmbOperationConflict();
            return;
        }
        if (hashStmbRollbackState(data) !== input.bookVersion) throw stmbOperationConflict();
        const chat = await resolveSqliteLogicalChatReference(user.directories, scene.chatRef);
        if (!chat.storageHealthy) throw stmbOperationConflict();
        await withChatSaveLock(chat.sqlitePath, async () => {
            await capture(user, input);
            const { target, eligibility } = assertRegenerationEntryState(data, request);
            applyRegenerationReplacement(target, request.replacement, { lorebookData: data, sourceUids: eligibility.sourceUids });
            if (input.groupPolicy.characterAware === false) delete target.characterFilter;
            target.STMB_regenerationJobId = attribution;
            await transaction.save(user, lorebookName, data, 'user');
        });
    });
}
