import { validateSidePromptHistoryRequest, resolveSidePromptHistory, SIDE_PROMPT_SUFFIX } from '../public/scripts/stmb-sideprompt-history.js';
import { renderSidePromptText } from '../public/scripts/stmb-sideprompt-text.js';
import { fetchPreviousMemories } from '../public/scripts/stmb-memory-prompt.js';
import { buildSidePromptCheckpointMetadata } from '../public/scripts/stmb-core.js';
import { buildSidePromptRegenerationSnapshot, getSidePromptRegenerationSnapshot, SIDE_PROMPT_REGENERATION_METADATA_KEY } from '../public/scripts/stmb-regeneration.js';
import { stmbOperationConflict } from './stmb-operations.js';
import { upsertLorebookEntryByTitleData } from './endpoints/stmb.js';
import { getLorebookForManagement, withLorebookManagementTransaction } from './lorebook-repository.js';
import { hashStmbRollbackState } from './stmb-rollback.js';
import { withChatSaveLock } from './chat-storage.js';
import { resolveSqliteLogicalChatReference } from './endpoints/chats.js';

/** Bind the stream to the validated source, with only the placement fields a side prompt may set. */
export function normalizeSidePromptJob(input, raw) {
    const { scene } = input;
    const { history, placement, runtimeMacros, responseFormat, title } = raw;
    validateSidePromptHistoryRequest(history);
    const chatKey = JSON.stringify(scene.isGroupChat ? ['group', scene.groupId, scene.chatId]
        : ['character', scene.chatRef.avatarUrl, scene.chatId]);
    if (history.chatKey !== chatKey || title !== history.titleBase + SIDE_PROMPT_SUFFIX
        || !history.legacyTitles.includes(title) || typeof responseFormat !== 'string'
        || Object.values(runtimeMacros).some(value => typeof value !== 'string')) throw stmbOperationConflict();
    const project = fields => {
        const result = {};
        for (const key of ['position', 'order']) {
            if (Number.isSafeInteger(fields[key])) result[key] = fields[key];
        }
        for (const key of ['constant', 'vectorized', 'selective', 'ignoreBudget', 'preventRecursion', 'delayUntilRecursion']) {
            if (typeof fields[key] === 'boolean') result[key] = fields[key];
        }
        if (typeof fields.outletName === 'string') result.outletName = fields.outletName;
        if (Array.isArray(fields.key) && fields.key.every(item => typeof item === 'string')) result.key = fields.key;
        return result;
    };
    const { templateKey, titleBase, titleSource, group, append, legacyTitles } = history;
    return {
        ...input, type: 'sidePrompt', title, responseFormat, runtimeMacros, afterMemory: raw.afterMemory === true,
        history: { templateKey, titleBase, titleSource, group, append, legacyTitles, chatKey, chatId: scene.chatId },
        defaults: project(placement.defaults), entryOverrides: project(placement.entryOverrides),
    };
}

/** Rebuild the same prior output and previous-memory blocks as the browser. */
export function prepareSidePromptJob(input, scene, book) {
    const priorContent = String(resolveSidePromptHistory(book, input.history).latest?.content || '');
    const prompt = renderSidePromptText(input.profile.promptText, priorContent, scene, input.responseFormat,
        fetchPreviousMemories(book, input.summaryCount), [], input.order);
    const snapshot = buildSidePromptRegenerationSnapshot({
        templateKey: input.history.templateKey, priorContent, compiledScene: scene, runtimeMacros: input.runtimeMacros,
    });
    const metadata = { [SIDE_PROMPT_REGENERATION_METADATA_KEY]: snapshot };
    if (!getSidePromptRegenerationSnapshot(metadata)) throw stmbOperationConflict();
    return { ...prompt, metadata };
}

/** Save the output, version history and checkpoint together under the ordinary book lock. */
export async function saveSidePromptJob(user, input, draft, capture) {
    const { lorebookName, attribution } = input;
    const items = input.items || [input];
    const outputs = input.items ? draft.outputs : [draft.content];
    if (outputs.length !== items.length) throw stmbOperationConflict();
    await withLorebookManagementTransaction(async transaction => {
        const { data } = getLorebookForManagement(user, lorebookName, false, 'user', { rejectSecureShadow: true });
        const saved = Object.values(data.entries).filter(entry => entry.STMB_sidePromptJobId === attribution);
        if (saved.length) {
            if (saved.length !== items.length || outputs.some((content, index) => !saved.some(entry =>
                entry.STMB_sidePromptJobIndex === index && entry.content === content))) throw stmbOperationConflict();
            return;
        }
        if (!attribution || hashStmbRollbackState(data) !== input.bookVersion) throw stmbOperationConflict();
        const chat = await resolveSqliteLogicalChatReference(user.directories, input.scene.chatRef);
        if (!chat.storageHealthy) throw stmbOperationConflict();
        await withChatSaveLock(chat.sqlitePath, async () => {
            const prepared = [];
            for (const item of items) prepared.push(prepareSidePromptJob(item, await capture(user, item), data));
            const written = new Set();
            for (const [index, item] of items.entries()) {
                const { history, title, defaults, entryOverrides } = item;
                const { entry } = upsertLorebookEntryByTitleData(data, {
                    title, content: outputs[index], sidePromptHistory: history, defaults, entryOverrides, allowRollback: true,
                    metadataUpdates: { ...prepared[index].metadata, STMB_sidePromptJobId: attribution, STMB_sidePromptJobIndex: index,
                        ...buildSidePromptCheckpointMetadata(history.templateKey, {
                            lastMsgId: item.range.sceneEnd, lastRunAt: new Date().toISOString(),
                            includeLastMsgId: !item.afterMemory, includeTrackerFallback: !item.afterMemory,
                        }) },
                });
                if (written.has(entry.uid)) throw stmbOperationConflict();
                written.add(entry.uid);
            }

            await transaction.save(user, lorebookName, data, 'user');
        });
    });
}
