import { stableHashString } from '../public/scripts/hashing.js';
import { buildCombineClipsPrompt, snapshotCombineSource } from '../public/scripts/stmb-combine-clips-policy.js';
import { buildCompactionPrompt, normalizeTopicalClipDraftBody, renderTopicalClipPrompt, stableHashTopicalSourceEntry,
    getClipHeadlineFromTitle, extractClipInnerContent, buildEntryDataWithTopicalMetadata, createTopicalClipRunMetadata } from '../public/scripts/stmb-clip-prompt.js';
import { renderClipFormat, readFormattedClip, withoutClipFormatData, validateClipFormat, withClipFormatData } from '../public/scripts/stmb-clip-format-policy.js';
import { combineStmbClipEntries, createLorebookEntry, initializeLorebookEntryDefaults, captureStmbJobScene } from './endpoints/stmb.js';
import { compileScene } from '../public/scripts/stmb-core.js';
import { isValidAikobotsUuid } from '../public/scripts/chat-identities.js';
import { readChatMessageSearch } from './chat-message-search.js';
import { resolveSqliteLogicalChatReference } from './endpoints/chats.js';
import { withChatSaveLock } from './chat-storage.js';
import { getLorebookForManagement, withLorebookManagementTransaction } from './lorebook-repository.js';
import { hashStmbRollbackState } from './stmb-rollback.js';
import { stmbOperationConflict } from './stmb-operations.js';

/** Keep source references and templates. Read entry text from ordinary storage when needed. */
export function normalizeClipJob(body, provider) {
    const { id, type, lorebookName, scene, template } = body;
    if (typeof template !== 'string' || !template.trim() || !scene?.chatRef) throw stmbOperationConflict();
    const source = {
        chatRef: scene.chatRef.type === 'group' ? { type: 'group', chatId: String(scene.chatRef.chatId || '') }
            : { type: 'character', fileName: String(scene.chatRef.fileName || ''), avatarUrl: String(scene.chatRef.avatarUrl || '') },
        chatId: String(scene.chatId || ''), groupId: String(scene.groupId || ''), characterName: String(scene.characterName || ''),
    };
    const input = { id, type, lorebookName, provider, scene: source, template, preview: true };
    if (type === 'topicalClip') return normalizeTopicalJob(input, body);
    if (type === 'compaction') {
        if (!['memory', 'clip', 'sideprompt'].includes(body.entryKind) || !Number.isSafeInteger(body.uid)
            || typeof body.expectedContentHash !== 'string') throw stmbOperationConflict();
        return { ...input, uid: body.uid, entryKind: body.entryKind, expectedContentHash: body.expectedContentHash };
    }
    const { title, format, sources, entrySettings } = body.combined;
    validateClipFormat(format);
    if (!Array.isArray(sources) || sources.length < 2 || typeof title !== 'string' || !title.trim()
        || new Set(sources.map(source => source.uid)).size !== sources.length) throw stmbOperationConflict();
    const placement = { enabled: entrySettings?.enabled === true, position: Number(entrySettings?.position), orderMode: String(entrySettings?.orderMode || ''),
        orderValue: Number(entrySettings?.orderValue), outletName: String(entrySettings?.outletName || '') };
    return { ...input, title, format, entrySettings: placement, disableOriginals: body.disableOriginals === true,
        sources: sources.map(source => ({ uid: String(source.uid), hash: String(source.hash) })) };
}

/** Keep selected identities, hashes and placement. Source text stays in the originating stores. */
function normalizeTopicalJob(input, body) {
    const { mode, topic, title, keywords, sources, targetUid, targetContentHash, format, sourceSnapshot, messageSource } = body;
    if (!['create', 'update'].includes(mode) || typeof topic !== 'string' || !topic.trim()
        || typeof title !== 'string' || !title.trim() || /[\x00-\x1f\x7f]|===|\[STMB Clip\]/.test(title)
        || (mode === 'create' && title !== `About ${topic}`)
        || !Array.isArray(keywords) || !keywords.length || keywords.some(key => typeof key !== 'string' || !key.trim())
        || !Array.isArray(sources) || (!sources.length && !messageSource) || !Array.isArray(sourceSnapshot)
        || (mode === 'update' && (typeof targetUid !== 'string' || !targetUid || typeof targetContentHash !== 'string'))) throw stmbOperationConflict();
    validateClipFormat(format);
    const references = list => list.map(({ uid, hash }) => {
        if (!Number.isSafeInteger(uid) || typeof hash !== 'string' || !hash) throw stmbOperationConflict();
        return { uid, hash };
    });
    const overrides = {};
    for (const key of ['constant', 'vectorized', 'preventRecursion', 'delayUntilRecursion', 'ignoreBudget']) {
        if (typeof body.profileOverrides?.[key] === 'boolean') overrides[key] = body.profileOverrides[key];
    }
    for (const key of ['position', 'order']) {
        if (Number.isSafeInteger(body.profileOverrides?.[key])) overrides[key] = body.profileOverrides[key];
    }
    if (typeof body.profileOverrides?.outletName === 'string') overrides.outletName = body.profileOverrides.outletName;
    const scene = input.scene;
    const group = scene.chatRef.type === 'group';
    if (!scene.chatId || (group ? scene.chatRef.chatId !== scene.chatId || !scene.groupId
        : scene.chatRef.fileName !== scene.chatId || !scene.chatRef.avatarUrl)) throw stmbOperationConflict();
    scene.isGroupChat = group;
    scene.userName = String(body.scene.userName || '');
    scene.groupName = String(body.scene.groupName || '');
    scene.skipSystemMessages = body.includeHiddenMessages !== true;
    scene.groupParticipants = (body.scene.groupParticipants || []).map(member => Object.fromEntries(
        ['key', 'avatar', 'memberId', 'name', 'characterFilterName'].map(key => [key, String(member[key] || '')]),
    ));
    let messages = null;
    if (messageSource) {
        const { revision, message_hashes, start, end, scene_start_uuid, scene_end_uuid } = messageSource;
        if (messageSource.chat_id !== scene.chatId || !Array.isArray(message_hashes) || !message_hashes.length) throw stmbOperationConflict();
        const selected = messageSource.mode === 'selection';
        const hashes = message_hashes.map(({ id, hash, uuid }, i) => {
            if (!Number.isSafeInteger(id) || id < 0 || id <= (message_hashes[i - 1]?.id ?? -1)
                || typeof hash !== 'string' || !hash || (selected && !isValidAikobotsUuid(uuid))) throw stmbOperationConflict();
            return selected ? { id, hash, uuid } : { id, hash };
        });
        if (selected) {
            if (typeof revision !== 'string' || !revision) throw stmbOperationConflict();
            messages = { mode: 'selection', chat_id: scene.chatId, chat_ref: scene.chatRef, revision, message_hashes: hashes };
        } else {
            if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start
                || !isValidAikobotsUuid(scene_start_uuid) || !isValidAikobotsUuid(scene_end_uuid)) throw stmbOperationConflict();
            messages = { chat_id: scene.chatId, start, end, scene_start_uuid, scene_end_uuid, message_hashes: hashes };
        }
    }
    return { ...input, mode, topic, title, keywords, format, sources: references(sources), sourceSnapshot: references(sourceSnapshot),
        targetUid, targetContentHash, targetDisabled: body.targetDisabled === true, profileOverrides: overrides,
        messageSource: messages, preview: body.preview === true };
}

/** Rebuild a bounded range or the exact sparse selection from persisted message identities. */
export async function captureClipMessages(user, input) {
    const { scene, messageSource: source } = input;
    if (!source) return null;
    const chat = await resolveSqliteLogicalChatReference(user.directories, scene.chatRef);
    if (!chat.storageHealthy) throw stmbOperationConflict();
    if (source.mode === 'selection') {
        const messages = [];
        for (let offset = 0; offset < source.message_hashes.length; offset += 500) {
            const page = await readChatMessageSearch(user.directories, {
                chatRef: scene.chatRef, revision: source.revision,
                messages: source.message_hashes.slice(offset, offset + 500).map(({ id, uuid, hash }) => ({ index: id, uuid, hash })),
            }, true);
            messages.push(...page.messages);
        }
        const sparse = [];
        for (const message of messages) sparse[message.index] = message;
        return compileScene(sparse, { ...scene, sceneStart: messages[0].index, sceneEnd: messages.at(-1).index,
            stmbPromptTarget: scene.isGroupChat ? 'group' : 'character' }, {
            messageIndices: messages.map(message => message.index), skipSystemMessages: scene.skipSystemMessages, groupParticipants: scene.groupParticipants,
        });
    }
    const { compiledScene } = await captureStmbJobScene({ user }, {
        ...scene, sceneStartUuid: source.scene_start_uuid, sceneEndUuid: source.scene_end_uuid,
    });
    const hashes = compiledScene.messages.map(message => ({ id: message.id, hash: stableHashString(JSON.stringify(message)) }));
    if (compiledScene.metadata.sceneStart !== source.start || compiledScene.metadata.sceneEnd !== source.end
        || JSON.stringify(hashes) !== JSON.stringify(source.message_hashes)) throw stmbOperationConflict();
    return compiledScene;
}

/** Revalidate the original source and destination under the normal lorebook then chat locks. */
async function saveTopicalJob(user, input, draft) {
    const { lorebookName, attribution, title, format, keywords, profileOverrides, scene } = input;
    const body = normalizeTopicalClipDraftBody(draft.content, title);
    if (!body) throw stmbOperationConflict();
    const content = renderClipFormat(format, title, body);
    await withLorebookManagementTransaction(async transaction => {
        const { data } = getLorebookForManagement(user, lorebookName, false, 'user', { rejectSecureShadow: true });
        const entries = Object.values(data.entries);
        const saved = entries.filter(entry => entry.STMB_clipJobId === attribution);
        if (saved.length) {
            if (saved.length !== 1 || saved[0].content !== content || getClipHeadlineFromTitle(saved[0].comment) !== title) throw stmbOperationConflict();
            return;
        }
        if (hashStmbRollbackState(data) !== input.bookVersion) throw stmbOperationConflict();
        const { target } = resolveClipInputs(input, data);
        const commit = async () => {
            if (input.messageSource) await captureClipMessages(user, input);
            const entry = target || createLorebookEntry(data);
            if (!target) {
                initializeLorebookEntryDefaults(entry, { vectorized: true, selective: true, order: 100, position: 0 });
                entry.comment = `${title} [STMB Clip]`;
                entry.keysecondary = [];
            }
            const sourceSnapshot = input.sourceSnapshot.map(source => {
                const current = entries.find(item => item.uid === source.uid);
                return { ...source, title: String(current?.comment ?? current?.title ?? '') };
            });
            const metadata = createTopicalClipRunMetadata({ ...input, sourceSnapshot });
            entry.data = withClipFormatData(buildEntryDataWithTopicalMetadata(entry, metadata), format, title);
            Object.assign(entry, { content, key: keywords, constant: false, vectorized: true, selective: true, disable: false,
                ...profileOverrides, STMB_clipJobId: attribution });
            await transaction.save(user, lorebookName, data, 'user');
        };
        if (!input.messageSource) return commit();
        const chat = await resolveSqliteLogicalChatReference(user.directories, scene.chatRef);
        if (!chat.storageHealthy) throw stmbOperationConflict();
        return withChatSaveLock(chat.sqlitePath, commit);
    });
}

/** Resolve the same sources used by the browser and reject changes before dispatch. */
export function resolveClipInputs(input, book, sourceMessages) {
    const entries = Object.values(book.entries);
    if (input.type === 'topicalClip') {
        const sourceEntries = input.sources.map(source => {
            const entry = entries.find(item => item.uid === source.uid);
            if (!entry?.stmemorybooks || stableHashTopicalSourceEntry(entry) !== source.hash) throw stmbOperationConflict();
            return entry;
        });
        let target = null;
        if (input.mode === 'update') {
            target = entries.find(item => String(item.uid) === input.targetUid);
            if (!target || getClipHeadlineFromTitle(target.comment) !== input.title
                || stableHashString(String(target.content || '')) !== input.targetContentHash
                || Boolean(target.disable) !== input.targetDisabled) throw stmbOperationConflict();
        } else if (entries.some(entry => String(entry.comment || '').trimEnd() === `${input.title} [STMB Clip]`)) {
            throw stmbOperationConflict();
        }
        return { target, prompt: renderTopicalClipPrompt({ ...input, sourceEntries, sourceMessages,
            existingClip: target ? extractClipInnerContent(target) : '' }) };
    }
    if (input.type === 'compaction') {
        const entry = entries.find(item => item.uid === input.uid);
        if (!entry || stableHashString(String(entry.content || '')) !== input.expectedContentHash) throw stmbOperationConflict();
        return { entry, prompt: buildCompactionPrompt(entry, input.entryKind, input.template) };
    }
    const sources = input.sources.map(source => {
        const entry = entries.find(item => String(item.uid) === source.uid);
        if (!entry || stableHashString(JSON.stringify(snapshotCombineSource(entry))) !== source.hash) throw stmbOperationConflict();
        return entry;
    });
    return { sources, prompt: buildCombineClipsPrompt(sources, input.title, input.template) };
}

/** Apply a reviewed replacement once. A changed source stops the commit. */
export async function saveClipJob(user, input, draft, book) {
    const { lorebookName, attribution: id, bookVersion } = input;
    if (!id) throw stmbOperationConflict();
    if (input.type === 'topicalClip') return saveTopicalJob(user, input, draft);
    if (input.type === 'combineClips') {
        const existing = Object.values(book.entries).filter(entry => entry.STMB_operationId === id);
        if (existing.length > 1) throw stmbOperationConflict();
        if (existing.length === 1) {
            const entry = existing[0];
            if (entry.comment !== `${input.title} [STMB Clip]` || entry.content !== renderClipFormat(input.format, input.title, normalizeTopicalClipDraftBody(draft.content, input.title))) {
                throw stmbOperationConflict();
            }
            return;
        }
        const { sources } = resolveClipInputs(input, book);
        await combineStmbClipEntries({ user, stmbJobId: id, expectedBookVersion: bookVersion, body: {
            storage: 'user', lorebookName, title: input.title, sources: sources.map(snapshotCombineSource),
            format: input.format, entrySettings: input.entrySettings, disableOriginals: draft.disableOriginals,
            draft: normalizeTopicalClipDraftBody(draft.content, input.title),
        } });
        return;
    }
    await withLorebookManagementTransaction(async transaction => {
        const { data } = getLorebookForManagement(user, lorebookName, false, 'user', { rejectSecureShadow: true });
        const current = Object.values(data.entries).find(item => item.uid === input.uid);
        if (current?.STMB_compactionId === id && current.content === draft.content) return;
        if (hashStmbRollbackState(data) !== bookVersion) throw stmbOperationConflict();
        const { entry } = resolveClipInputs(input, data);
        entry.content = draft.content;
        entry.STMB_compactionId = id;
        if (entry.data?.extensions?.aikobots?.clip_format && !readFormattedClip(entry)) entry.data = withoutClipFormatData(entry.data);
        await transaction.save(user, lorebookName, data, 'user');
    });
}
