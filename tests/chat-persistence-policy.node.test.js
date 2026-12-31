import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import { canCommitComposerSendAttempt, isSameComposerContext, isSameComposerOwner, mergeRejectedSendDraft, shouldSkipUnstartedCharacterChatSave } from '../public/scripts/chat-persistence-policy.js';

test('zero-message temporary character chats always stay client-only', () => {
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [],
    }), true);
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [],
        isDirty: true,
    }), true);
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [],
        persistPristine: true,
    }), true);
});

test('temporary character chats persist after user activity, edits, or generated output', () => {
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [{ is_user: false, mes: 'Greeting' }],
    }), true);
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [{ is_user: true, mes: 'Hello' }],
    }), false);
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [{ is_user: false, mes: 'Edited opening' }],
        isDirty: true,
    }), false);
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: true,
        hasLocalPristineGreeting: false,
        messages: [{ is_user: false, mes: 'Generated opening' }],
        isDirty: true,
    }), false);
});

test('explicit pristine persistence requires a greeting', () => {
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: false,
        hasLocalPristineGreeting: true,
        messages: [{ is_user: false, mes: 'Local greeting' }],
        persistPristine: true,
    }), false);
});

test('the policy does not suppress established character chats', () => {
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: false,
        hasLocalPristineGreeting: false,
        messages: [],
    }), false);
    assert.equal(shouldSkipUnstartedCharacterChatSave({
        isTemporary: false,
        hasLocalPristineGreeting: false,
        messages: [{ is_user: false, mes: 'Imported assistant-only chat' }],
    }), false);
});

test('all active full chat saves use revision acknowledgements, including legacy JSONL', () => {
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    assert.match(source, /const \{ outcome, response: result, responseData, errorData \} = shouldTrackRevision\s*\? await queueAcknowledgedChatRevisionRequest/);
});

test('a rejected cross-chat hydration cannot mark the active chat temporary', () => {
    const scriptSource = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const hydrationStart = scriptSource.indexOf('export function applyChunkedChatPayload');
    const loadStart = scriptSource.indexOf('export async function getChat()');
    const rejectedResult = scriptSource.indexOf('return false;', hydrationStart);
    const applyResult = scriptSource.indexOf("const header = applyChunkedChatPayload(response, { replace: true, currentView: 'tail' });", loadStart);
    const rejectedGuard = scriptSource.indexOf('if (header === false)', applyResult);
    const temporaryTransition = scriptSource.indexOf('setTemporaryCharacterChat(characters[this_chid]?.chat);', rejectedGuard);

    assert.ok(hydrationStart >= 0 && rejectedResult > hydrationStart);
    assert.ok(loadStart >= 0 && applyResult > loadStart);
    assert.ok(rejectedGuard > applyResult && temporaryTransition > rejectedGuard);
});

test('direct chat hydration captures its revision key after expanding a shallow character', () => {
    const scriptSource = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const fetchStart = scriptSource.indexOf('async function fetchChunkedChat');
    const characterCapture = scriptSource.indexOf('const characterId = this_chid;', fetchStart);
    const unshallow = scriptSource.indexOf('await unshallowCharacter(characterId);', characterCapture);
    const navigationGuard = scriptSource.indexOf('if (selected_group || this_chid !== characterId', unshallow);
    const revisionCapture = scriptSource.indexOf('const revisionChatKey = getActiveChatRevisionKey();', navigationGuard);
    const directFetch = scriptSource.indexOf("fetch('/api/chats/get'", revisionCapture);

    assert.ok(fetchStart >= 0 && characterCapture > fetchStart);
    assert.ok(unshallow > characterCapture);
    assert.ok(navigationGuard > unshallow);
    assert.ok(revisionCapture > navigationGuard);
    assert.ok(directFetch > revisionCapture);
});

test('a rejected send is restored without overwriting newer composer input', () => {
    assert.equal(mergeRejectedSendDraft('rejected message', ''), 'rejected message');
    assert.equal(mergeRejectedSendDraft('rejected message', 'rejected message'), 'rejected message');
    assert.equal(
        mergeRejectedSendDraft('rejected message', 'newer draft'),
        'rejected message\n\nnewer draft',
    );
    assert.equal(mergeRejectedSendDraft('', 'newer draft'), 'newer draft');
});

test('a posted send can commit after its temporary chat receives a persistent name', () => {
    const messageUuid = '11111111-1111-4111-8111-111111111111';
    const sendAttempt = {
        chatIdentity: { groupId: '', characterId: '3', chatId: 'temporary-chat' },
        messageUuid,
    };

    assert.equal(canCommitComposerSendAttempt(
        sendAttempt,
        { groupId: '', characterId: '3', chatId: 'saved-chat' },
        [{ aikobots_message_uuid: messageUuid }],
    ), true);
    assert.equal(canCommitComposerSendAttempt(
        sendAttempt,
        { groupId: '', characterId: '3', chatId: 'other-chat' },
        [],
    ), false);
    assert.equal(canCommitComposerSendAttempt(
        sendAttempt,
        { groupId: '', characterId: '4', chatId: 'saved-chat' },
        [{ aikobots_message_uuid: messageUuid }],
    ), false);
});

test('a posted group send can commit while generation temporarily selects a member', () => {
    const messageUuid = '11111111-1111-4111-8111-111111111111';
    const sendAttempt = {
        chatIdentity: { groupId: 'group-1', characterId: '', chatId: 'chat-1' },
        messageUuid,
    };
    const messages = [{ aikobots_message_uuid: messageUuid }];

    assert.equal(canCommitComposerSendAttempt(
        sendAttempt,
        { groupId: 'group-1', characterId: '4', chatId: 'chat-1' },
        [],
    ), true);
    assert.equal(canCommitComposerSendAttempt(
        sendAttempt,
        { groupId: 'group-2', characterId: '4', chatId: 'chat-1' },
        messages,
    ), false);
});

test('group composer ownership ignores only the transient selected speaker', () => {
    const captured = { groupId: 'group-1', characterId: '', chatId: 'chat-1' };

    assert.equal(isSameComposerContext(
        captured,
        { groupId: 'group-1', characterId: '4', chatId: 'chat-1' },
    ), true);
    assert.equal(isSameComposerContext(
        captured,
        { groupId: 'group-1', characterId: '4', chatId: 'chat-2' },
    ), false);
    assert.equal(isSameComposerContext(
        captured,
        { groupId: 'group-2', characterId: '4', chatId: 'chat-1' },
    ), false);
});

test('composer owner remains stable when a temporary chat receives its persistent name', () => {
    assert.equal(isSameComposerOwner(
        { groupId: '', characterId: '3', chatId: 'temporary-chat' },
        { groupId: '', characterId: '3', chatId: 'saved-chat' },
    ), true);
    assert.equal(isSameComposerOwner(
        { groupId: '', characterId: '3', chatId: 'temporary-chat' },
        { groupId: '', characterId: '4', chatId: 'saved-chat' },
    ), false);
});

test('only an explicit normal Send owns and consumes the composer after persistence', () => {
    const scriptSource = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    assert.match(scriptSource, /Generate\(generateType, { consumeComposer: generateType === 'normal' }\)/);
    assert.match(scriptSource, /messageUuid: composerSendAttempt\?\.messageUuid/);
    assert.match(scriptSource, /clearAcceptedComposerDraft\(composerSendAttempt\)/);
    assert.match(scriptSource, /commitComposerSendAttempt\(composerSendAttempt\)/);
    assert.match(scriptSource, /const attachmentDraft = sendOptions\?\.attachmentDraft \?\? capturePendingFileAttachmentDraft\(\)/);
    assert.match(scriptSource, /consumePendingFileAttachmentDraft\(attachmentDraft\)/);
    assert.match(scriptSource, /restorePendingFileAttachmentDraft\(attachmentDraft\);/);
});

test('background generation and failed edit transitions cannot consume user drafts', () => {
    const scriptSource = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const groupSource = fs.readFileSync(new URL('../public/scripts/group-chats.js', import.meta.url), 'utf8');
    const slashSource = fs.readFileSync(new URL('../public/scripts/slash-commands.js', import.meta.url), 'utf8');
    const extensionSlashSource = fs.readFileSync(new URL('../public/scripts/extensions-slashcommands.js', import.meta.url), 'utf8');
    assert.match(scriptSource, /if \(consumeComposer && type === 'normal'/);
    assert.match(scriptSource, /const saved = await messageEditDone\(mes_edited\);\s*if \(!saved\) {\s*return;/);
    assert.doesNotMatch(scriptSource, /reasoningEditDone\.trigger\('click'\)/);
    assert.match(groupSource, /consumeComposer: params\?\.consumeComposer === true && memberIndex === 0 && !by_auto_mode/);
    assert.match(groupSource, /Generate\('continue', { [^\n]*consumeComposer: false }\)/);
    assert.doesNotMatch(slashSource, /send_textarea.*\.val\(''\)/);
    assert.doesNotMatch(extensionSlashSource, /send_textarea.*\.val\(''\)/);
});

test('server-prepared Continue preserves the existing message as its merge base', () => {
    const scriptSource = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');

    assert.match(
        scriptSource,
        /const serverPreparedContinueBase = serverPreparationSource && isContinue\s*\?\s*String\(chat\.at\(-1\)\?\.mes \|\| ''\)\s*:\s*'';/,
    );
    assert.match(scriptSource, /let continue_mag = serverPreparedContinueBase;/);
    assert.match(scriptSource, /let cyclePrompt = serverPreparedContinueBase;/);
    assert.match(scriptSource, /this\.continueMessage \+ text/);
    assert.match(scriptSource, /getMessage = continue_mag \+ getMessage/);
});

test('blocked send and force push do not claim busy state or take over a session', async () => {
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const context = vm.createContext({
        is_send_press: false, isExecutingCommandsFromChatInput: false,
        isChatSynchronized: () => false, hasActiveChatContext: () => true,
        getSyncCurrentChatCooldownSeconds: () => 0,
        toastr: { warning() {} }, t: strings => strings[0],
        setGenerationPreflightIndicator: () => assert.fail('claimed generation'),
        chooseForcePushLoadedRange: () => assert.fail('opened force push picker'),
        forceTakeOverActiveSessionForWrite: () => assert.fail('took over another session'),
    });
    vm.runInContext(source.slice(source.indexOf('async function syncCurrentChatToServer()'), source.indexOf('function hasActiveChatContext()')), context);
    vm.runInContext(source.slice(source.indexOf('export async function sendTextareaMessage()'), source.indexOf(' * Formats the message text into an HTML string')).replace('export ', '').replace(/\/\*\*\s*$/, ''), context);
    await context.sendTextareaMessage();
    await context.syncCurrentChatToServer();
    assert.equal(context.is_send_press, false);
});

test('refresh keeps browser-only Assistant chats local', async () => {
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    let notices = 0;
    const context = vm.createContext({
        hasActiveChatContext: () => true, selected_group: null, this_chid: undefined,
        name2: 'Assistant', neutralCharacterName: 'Assistant',
        toastr: { info() { notices++; } }, t: strings => strings[0],
        isChatSynchronized: () => assert.fail('entered server recovery'),
    });
    vm.runInContext(source.slice(source.indexOf('async function refreshCurrentChatFromServer()'), source.indexOf('/**', source.indexOf('async function refreshCurrentChatFromServer()'))), context);
    await context.refreshCurrentChatFromServer();
    assert.equal(notices, 1);
});

test('a local change during the server read prevents replacement and asks for another refresh', async () => {
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const state = { key: 'chat', version: 0, reason: 'manual' };
    const metadata = {};
    let warnings = 0;
    const context = vm.createContext({
        recovery: state, getActiveChatRevisionKey: () => 'chat',
        chatRevisionOperationQueue: Promise.resolve(), showRecoveryWarning() {},
        recoveryDrafts: () => [], chat_metadata: metadata, hasRecoveryWork: () => false,
        Popup: { show: { confirm: async () => true } }, POPUP_RESULT: { AFFIRMATIVE: true },
        is_send_press: false, isPendingStreamingSqliteMutationActive: () => false,
        hasActiveSwipeOperation: () => false, messageEditSaveInFlight: false,
        getChatSaveRevision: () => 1, getInitialChatDisplayCount: () => 10,
        fetchChunkedChat: async () => { state.version++; return { revisionChatKey: 'chat' }; },
        chunkedPayloadIncludesLatestTail: () => true,
        validateChunkedChatPayload: () => ({ header: { chat_revision: 1 }, messages: [] }),
        toastr: { warning() { warnings++; }, error() { assert.fail('unexpected refresh error'); } },
        t: strings => strings[0],
        reloadChatMutex: { update: () => assert.fail('replaced newer local changes') },
    });
    vm.runInContext(source.slice(source.indexOf('async function recoverChat('), source.indexOf('/**', source.indexOf('async function recoverChat('))), context);
    await context.recoverChat(state, true);
    assert.equal(state.kept, true);
    assert.equal(state.busy, false);
    assert.equal(warnings, 1);
});

function loadChatSaveQueue(context) {
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const start = source.indexOf('async function drainChatSaveQueue()');
    const end = source.indexOf(' * Saves the chat to the server.', start);
    vm.runInContext(source.slice(start, end).replace('export async function', 'async function').replace(/\/\*\*\s*$/, ''), context);
}

test('deferred chat saves retain options and resume once for both queue entry points', async () => {
    for (const swipe of [true, false]) {
        for (const immediate of [true, false]) {
            const writes = [];
            const context = vm.createContext({
                setTimeout, clearTimeout, console, CHAT_SAVE_QUEUE_COALESCE_TIMEOUT: 1,
                CHAT_SAVE_RESULT: { SAVED: 'saved', DEFERRED: 'deferred', FAILED: 'failed' },
                chatSaveQueuePromise: null, chatSaveQueueTimer: null, chatSaveRequestOptions: {},
                chatSaveDeferredForSwipeGeneration: false, chatSaveDeferredForStreamingMutation: false,
                isChatSynchronized: () => true, SWIPE_STATE: { SWIPING: 1, NONE: 0 }, swipeState: Number(swipe),
                streaming: !swipe, isPendingStreamingSqliteMutationActive: () => context.streaming,
                saveChatOnce: async options => { writes.push(options); return 'saved'; },
            });
            loadChatSaveQueue(context);
            assert.equal(await context.saveChatConditional({ immediate, forceFull: true }), 'deferred');
            assert.equal(context.chatSaveDirty, true);
            assert.equal(writes.length, 0);
            context.swipeState = 0;
            context.streaming = false;
            context.resumeChatSaveAfterSwipeGeneration();
            context.resumeChatSaveAfterStreamingMutation();
            await context.chatSaveQueuePromise;
            assert.equal(writes.length, 1);
            assert.equal(writes[0].forceFull, true);
            assert.equal(context.chatSaveDirty, false);
        }
    }
});

/** Exercise /addswipe with the real swipe synchronization and reload guard. */
async function createAddSwipeContext(message, sqlite) {
    const identities = await import('../public/scripts/chat-identities.js');
    const commands = fs.readFileSync(new URL('../public/scripts/slash-commands.js', import.meta.url), 'utf8');
    const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const context = vm.createContext({
        ...identities, structuredClone, chat: [message], chat_metadata: { tainted: true },
        CHAT_SAVE_RESULT: { SAVED: 'saved', DEFERRED: 'deferred', FAILED: 'failed' },
        isCurrentChatSqlite: () => sqlite, isSwipingAllowed: () => true, canUpdateStoredMessage: () => true,
        uuidv4: () => crypto.randomUUID(), getMessageTimeStamp: () => 'now', extractMessageBias: () => null,
        sanitizeChatExtraForSwipeInfo: extra => extra, isTrueBoolean: value => value === 'true',
        isChatSynchronized: () => true, deferChatReloadForMessageEdit: () => false, resumeChatRecovery() {},
        reloadChatMutex: { update: async () => assert.fail('unexpected full reload') },
    });
    const section = (start, end) => script.slice(script.indexOf(start), script.indexOf(end, script.indexOf(start))).replaceAll('export ', '');
    vm.runInContext([
        commands.slice(commands.indexOf('async function addSwipeCallback('), commands.indexOf('async function deleteSwipeCallback(')),
        section('function createSwipeInfoExtra(', 'function normalizeTimedWorldInfoState('),
        section('export function syncMesToSwipe(', ' * Applies model-provided reasoning blocks').replace(/\/\*\*\s*$/, ''),
        section('export async function reloadCurrentChat(', '/**'),
    ].join('\n'), context);
    return context;
}

test('/addswipe returns the ID and refreshes a deferred swipe without clearing the pending save', async () => {
    const message = { mes: 'original', extra: {} };
    const context = await createAddSwipeContext(message, false);
    const writes = [];
    const renders = [];
    Object.assign(context, {
        setTimeout, clearTimeout, CHAT_SAVE_QUEUE_COALESCE_TIMEOUT: 1,
        chatSaveQueuePromise: null, chatSaveQueueTimer: null, chatSaveRequestOptions: {},
        SWIPE_STATE: { SWIPING: 1 }, swipeState: 1, isPendingStreamingSqliteMutationActive: () => false,
        saveChatOnce: async () => { writes.push([...message.swipes]); return 'saved'; },
        addOneMessage: (target, options) => renders.push([options.type, options.forceId, target.mes, target.swipe_id]),
        updateSwipeCounter: id => renders.push(['counter', id, message.swipes.length]),
    });
    loadChatSaveQueue(context);
    assert.equal(await context.addSwipeCallback({}, 'alternate'), '1');
    assert.equal(message.mes, 'original');
    assert.equal(await context.addSwipeCallback({ switch: 'true' }, 'new'), '2');
    assert.deepEqual(renders, [['counter', 0, 2], ['swipe', 0, 'new', 2], ['counter', 0, 3]]);
    assert.equal(context.chatSaveDirty, true);
    assert.deepEqual(writes, []);
    context.swipeState = 0;
    context.resumeChatSaveAfterSwipeGeneration();
    await context.chatSaveQueuePromise;
    assert.deepEqual(writes, [['original', 'alternate', 'new']]);
});

test('/addswipe reloads after a completed save on either backend', async () => {
    for (const sqlite of [true, false]) {
        const context = await createAddSwipeContext({ mes: 'original', extra: {} }, sqlite);
        let reloads = 0;
        context[sqlite ? 'saveSingleMessageMutation' : 'saveChatConditional'] = async () => 'saved';
        context.reloadChatMutex.update = async () => { reloads++; };
        assert.equal(await context.addSwipeCallback({ switch: 'true' }, 'new'), '1');
        assert.equal(context.chat[0].mes, 'new');
        assert.equal(reloads, 1);
    }
});

test('/addswipe restores the original SQLite message on failure, including missing swipe fields', async () => {
    for (const selected of ['false', 'true']) {
        for (const message of [
            { mes: 'original', extra: { note: 'keep' } },
            { mes: 'original', swipe_id: 0, swipes: ['original'], swipe_info: [{ aikobots_swipe_uuid: crypto.randomUUID() }], extra: {} },
        ]) {
            const original = structuredClone(message);
            const context = await createAddSwipeContext(message, true);
            context.saveSingleMessageMutation = async (id, target) => {
                assert.equal(target, context.chat[id]);
                assert.equal(target.swipes[1], 'new');
                assert.equal(target.mes, selected === 'true' ? 'new' : 'original');
                return 'failed';
            };
            assert.equal(await context.addSwipeCallback({ switch: selected }, 'new'), '');
            // Compare values in the same realm as the fixture.
            assert.deepEqual(structuredClone(context.chat[0]), original);
        }
    }
});

test('/addswipe rollback preserves hydrated images on the message and its original swipe', async () => {
    const media = messageMediaContext({});
    for (const selected of ['false', 'true']) {
        const legacy = media.hydrateMediaAttachment({ type: 'image', url: 'legacy.png' });
        const stored = media.hydrateMediaAttachment({ type: 'image', mediaId: 'stored', url: 'original.png' });
        const extra = { media: [legacy, stored] };
        const swipeExtra = { media: [stored] };
        const message = {
            mes: 'original', extra, swipe_id: 0, swipes: ['original'],
            swipe_info: [{ aikobots_swipe_uuid: crypto.randomUUID(), extra: swipeExtra }],
        };
        const context = await createAddSwipeContext(message, true);
        context.saveSingleMessageMutation = async () => {
            assert.notEqual(message.swipe_info[0].extra, swipeExtra);
            assert.equal(swipeExtra.media.length, 1);
            return 'failed';
        };
        assert.equal(await context.addSwipeCallback({ switch: selected }, 'new'), '');
        const restored = context.chat[0];
        assert.equal(restored.extra, extra);
        assert.equal(restored.swipe_info[0].extra, swipeExtra);
        assert.equal(restored.extra.media[0], legacy);
        assert.equal(restored.extra.media[0].url, 'legacy.png');
        assert.equal(restored.swipe_info[0].extra.media[0], stored);
        assert.equal(stored.url, '/api/media/stored/content');
        delete stored.mediaId;
        assert.equal(stored.url, 'original.png');
    }
});

test('/addswipe recovers a committed SQLite update after a lost response before allowing another edit', async t => {
    const { setConfigFilePath } = await import('../src/util.js');
    setConfigFilePath(fs.existsSync(path.resolve('config.yaml')) ? path.resolve('config.yaml') : path.resolve('../config.yaml'));
    const { loadDb, setMessages } = await import('../src/sqlite-manager.js');
    const { buildChunkedChatPayload, updateSqliteMessageByUuid } = await import('../src/endpoints/chats.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'addswipe-recovery-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const filePath = path.join(root, 'chat.sqlite');
    const message = { aikobots_message_uuid: crypto.randomUUID(), name: 'Test', mes: 'original', extra: {} };
    const db = await loadDb(filePath);
    try {
        setMessages(db, [{ chat_revision: 1, chat_metadata: { tainted: true } }, message]);
    } finally {
        db.close();
    }

    const context = await createAddSwipeContext(message, true);
    const session = crypto.randomUUID();
    let revision = 1;
    let now = 0;
    let writes = 0;
    Object.assign(context, await import('../public/scripts/chat-chunking.js'), {
        AbortSignal, console: { debug() {}, warn() {}, error: console.error }, t: String.raw,
        Date: { now: () => now }, delay: () => { now += 180_000; }, setTimeout() {},
        chatRevisionOperationQueue: Promise.resolve(), sqliteMessageUpdateSaveQueue: Promise.resolve(),
        pendingMessageUpdates: 0, pendingSqliteAutoEditMessage: null, pendingStreamingSqliteMutation: null,
        observeIndependentWrite() {}, getActiveChatRevisionKey: () => 'chat', currentChatFileNameLooksSqlite: () => true,
        getChatSaveRevision: () => revision, setChatSaveRevision: value => { revision = value; },
        getChatSaveSessionId: () => session, selected_group: null, getCurrentChatDetails: () => null,
        characters: [{ name: 'Test', chat: 'chat', avatar: 'test.png' }],
        isGenerating: () => false, isChatMessageLoaded: () => true, getRequestHeaders: () => ({}),
        getConfiguredLongChatDisplayCount: () => 10, getInitialChatDisplayCount: () => 10,
        fetch: async (url, { body }) => {
            assert.equal(url, '/api/chats/message/update');
            const result = await updateSqliteMessageByUuid({ filePath, requestBody: JSON.parse(body), saveSessionId: session, displayCount: 10 });
            if (++writes === 1) throw new Error('Lost response after commit');
            return Response.json(result);
        },
        adoptChatSaveRevision: ({ incomingRevision }) => { revision = incomingRevision; return { adopted: true }; },
        setCurrentChatStorageMode() {}, recovery: null, isChatSaving: false, chatSaveDirty: false,
        hasPendingDebouncedChatSave: () => false, hasPendingMetadataSave: () => false,
        showRecoveryWarning() {}, recoveryDrafts: () => [], is_send_press: false, messageEditSaveInFlight: false,
        isPendingStreamingSqliteMutationActive: () => false, hasActiveSwipeOperation: () => false,
        Popup: { show: { confirm: () => true } }, POPUP_RESULT: { AFFIRMATIVE: true },
        toastr: { warning() {}, error: message => assert.fail(message) }, isViewingLiveTail: () => true,
        fetchChunkedChat: async () => ({ ...await buildChunkedChatPayload(filePath), revisionChatKey: 'chat' }),
        chatLoadState: {}, resetChatLoadState() {}, ensureMessageMediaIsArray() {}, normalizeActiveChatIdentities() {},
        mergeLoadedRange() {}, isChatFullyHydrated: () => true, getTotalChatMessages: () => context.chat.length,
        this_chid: 0, activeChatRevisionIdentity: null, activeChatRevisionOpaqueKey: 'chat', chat_create_date: '',
        activeMessageEditSession: null, this_edit_mes_id: undefined, visibleChatStartId: 0, visibleChatEndId: 0,
        chatSaveRequestOptions: {}, extension_prompts: {}, deferredAuthoritativeReloadChatIdentity: null,
        chatElement: { scrollTop: () => 0, children: () => ({ detach: () => ({ remove() {} }) }) },
        isLoaderVisible: () => true, capturePendingMetadataSave() {}, cancelPendingSqliteAutoEditSave() {},
        preserveNeutralChat() {}, clearChat() {}, clearTemporaryCharacterChat() {}, humanizedDateTime: () => 'now',
        LONG_CHAT_DISPLAY_MIN: 100, ensureDeferredLoaderShown() {}, waitForLoaderPaint() {}, getChatResult() {},
        eventSource: { emit() {} }, prefetchCurrentChatTailBuffer() {}, getCurrentChatId: () => 'chat', refreshSwipeButtons() {},
        reviewStmbOperations() {}, resumePendingGenerationForCurrentChat() {},
    });
    const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    vm.runInContext([
        'isChatSynchronized', 'requireChatRecovery', 'queueAcknowledgedChatRevisionRequest', 'queueChatRevisionOperation',
        'canUpdateStoredMessage', 'saveSingleMessageMutation', 'saveMessageUpdateByUuid', 'saveSqliteChatMutation',
        'getCurrentSqliteChatMutationOwnerFields', 'getSqliteChatMutationEndpoint', 'protectMutation', 'recoverChat',
        'hasRecoveryWork', 'reloadCurrentChatUnsafe', 'loadCharacterChat', 'chunkedPayloadIncludesLatestTail', 'applyChunkedChatPayload',
    ].map(name => {
        const start = script.indexOf('function ' + name + '(');
        assert.ok(start >= 0, name);
        return script.slice(script.lastIndexOf('\n', start) + 1, script.indexOf('\n}', start) + 2).replace(/^export /, '');
    }).join('\n'), context);
    context.reloadChatMutex.update = context.reloadCurrentChatUnsafe;

    assert.equal(await context.addSwipeCallback({}, 'alternate'), '');
    assert.equal(writes, 1);
    const pending = context.recovery.pendingRequest.requestBody;
    assert.equal(pending.message_uuid, message.aikobots_message_uuid);
    assert.equal(context.canUpdateStoredMessage(0, context.chat[0]), false);
    await context.recoverChat(context.recovery);
    const restored = context.chat[0];
    assert.equal(context.canUpdateStoredMessage(0, restored), true);
    assert.deepEqual(restored.swipes, ['original', 'alternate']);
    assert.equal(restored.swipe_info[1].aikobots_swipe_uuid, pending.message.swipe_info[1].aikobots_swipe_uuid);
    assert.equal(revision, 2);
    restored.mes = 'edited';
    context.syncMesToSwipe();
    assert.equal(await context.saveSingleMessageMutation(0, restored), 'saved');
    assert.deepEqual((await buildChunkedChatPayload(filePath)).messages[0].swipes, ['edited', 'alternate']);
});

test('/addswipe does not roll back a newer edit or replacement on late SQLite failure', async () => {
    for (const replace of [false, true]) {
        const context = await createAddSwipeContext({ mes: 'original', extra: {} }, true);
        context.saveSingleMessageMutation = async (id, target) => {
            if (replace) context.chat[id] = { mes: 'newer' };
            else target.mes = 'newer';
            return 'failed';
        };
        assert.equal(await context.addSwipeCallback({ switch: 'true' }, 'new'), '');
        assert.equal(context.chat[0].mes, 'newer');
    }
});

test('single-message saves target only a loaded UUID and reject stale or ambiguous targets', async () => {
    const identities = await import('../public/scripts/chat-identities.js');
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const start = source.indexOf('export function syncSelectedSwipeFields(');
    const end = source.indexOf('function getCurrentSqliteChatMutationOwnerFields', start);
    for (const selected_group of [null, 'group']) {
        const writes = [];
        const message = { aikobots_message_uuid: '11111111-1111-4111-8111-111111111111', mes: 'original' };
        const chat = Array(10000);
        chat[500] = message;
        const context = vm.createContext({
            ...identities, chat, selected_group, structuredClone, chatLoadState: {},
            CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed' },
            isChatSynchronized: () => true, currentChatFileNameLooksSqlite: () => true,
            isChatMessageLoaded: id => id === 500, isGenerating: () => true,
            getActiveChatRevisionKey: () => 'chat', pendingStreamingSqliteMutation: null,
            pendingSqliteAutoEditMessage: null, sqliteMessageUpdateSaveQueue: Promise.resolve(),
            pendingMessageUpdates: 0, toastr: { warning() {} }, t: strings => strings[0],
            observeIndependentWrite: write => write,
            saveSqliteChatMutation: async (operation, body) => { writes.push({ operation, body }); return 'saved'; },
        });
        vm.runInContext(source.slice(start, end).replaceAll('export ', ''), context);
        const current = context.captureMessageTarget(500, message);
        const save = context.saveSingleMessageMutation(500, message);
        assert.equal(context.pendingMessageUpdates, 1);
        message.mes = 'newer';
        assert.equal(await save, 'saved');
        assert.equal(context.pendingMessageUpdates, 0);
        assert.equal(writes[0].operation, 'update');
        assert.equal(writes[0].body.message_uuid, message.aikobots_message_uuid);
        assert.equal(writes[0].body.message.mes, 'original');
        chat[501] = { ...message };
        assert.equal(await context.saveSingleMessageMutation(500, message), 'failed');
        chat[500] = { ...message };
        assert.equal(current(), false);
        assert.equal(await context.saveSingleMessageMutation(500, message), 'failed');
        assert.equal(writes.length, 1);
        const swiped = {
            swipe_id: 0, extra: { display_text: 'new' },
            swipe_info: [{ extra: { display_text: 'old', imported: 'keep' } }, { extra: { display_text: 'other' } }],
        };
        context.syncSelectedSwipeFields(swiped, ['display_text']);
        assert.deepEqual(swiped.swipe_info[0].extra, { display_text: 'new', imported: 'keep' });
        assert.equal(swiped.swipe_info[1].extra.display_text, 'other');
    }
});

/** Exercise extension rollback with the real swipe mirroring and synthetic save outcomes. */
function extensionContext(chat, overrides = {}) {
    const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const utils = fs.readFileSync(new URL('../public/scripts/utils.js', import.meta.url), 'utf8');
    const context = vm.createContext({
        chat, structuredClone, getContext: () => ({ chat }), getActiveChatRevisionKey: () => 'chat',
        AIKOBOTS_MESSAGE_UUID_KEY: 'aikobots_message_uuid', AIKOBOTS_SWIPE_UUID_KEY: 'aikobots_swipe_uuid',
        captureMessageTarget: (id, target) => () => chat[id] === target,
        isCurrentChatSqlite: () => true, activeMessageEditSession: null, recovery: null,
        CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed', DEFERRED: 'deferred' },
        saveSingleMessageMutation: async () => 'failed', updateMessageBlock() {},
        ...overrides,
    });
    vm.runInContext([
        utils.slice(utils.indexOf('export function arraysEqual('), utils.indexOf('/**', utils.indexOf('export function arraysEqual('))),
        script.slice(script.indexOf('export function syncSelectedSwipeFields('), script.indexOf('export function captureMessageTarget(')),
        script.slice(script.indexOf('export function applyMessageExtensionChange('), script.indexOf('export async function saveSingleMessageMutation(')),
    ].join('\n').replaceAll('export ', ''), context);
    return context;
}

test('rejected auto-captions restore hydrated attachments, empty text and the selected swipe for another attempt', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/extensions/caption/index.js', import.meta.url), 'utf8');
    const media = [{ source: 'upload', title: 'old' }, { source: 'upload', url: 'second.png' }];
    Object.defineProperty(media[0], 'url', { get: () => 'first.png' });
    const message = {
        mes: '', extra: { media }, swipe_id: 0, swipes: ['', 'other'],
        swipe_info: [{ extra: { media: [], inline_image: true } }, { extra: {} }],
    };
    const original = structuredClone(message);
    let attempts = 0;
    let renders = 0;
    const context = extensionContext([message], {
        extension_settings: { caption: { auto_mode: true } }, MEDIA_SOURCE: { UPLOAD: 'upload' },
        MEDIA_TYPE: { AUDIO: 'audio', VIDEO: 'video' }, File, fetch: async () => new Response('image'),
        getCaptionForFile: async () => 'caption', wrapCaptionTemplate: text => text,
        updateMessageBlock() { renders++; },
        saveSingleMessageMutation: async () => {
            assert.equal(message.extra.media[0].url, 'first.png');
            assert.equal(message.mes, 'caption');
            assert.ok(message.extra.media.every(item => item.captioned));
            return ++attempts === 1 ? 'failed' : 'saved';
        },
    });
    vm.runInContext([
        source.slice(source.indexOf('async function captionExistingMessage('), source.indexOf('/**', source.indexOf('async function captionExistingMessage('))),
        source.slice(source.indexOf('const onMessageEvent ='), source.indexOf('eventSource.on(event_types.MESSAGE_SENT')),
        'this.caption = onMessageEvent;',
    ].join('\n'), context);
    await context.caption(0);
    assert.deepEqual(message, original);
    assert.equal(message.extra.media, media);
    assert.equal(renders, 1);
    await context.caption(0);
    assert.equal(attempts, 2);
    assert.equal(message.swipes[0], 'caption');
    assert.equal(message.extra.media[1].append_title, true);
});

test('generated attachments roll back only their own failed save and keep queued or uncertain work', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/extensions/stable-diffusion/index.js', import.meta.url), 'utf8');
    const button = source.slice(source.indexOf('async function sdMessageButton('), source.indexOf('async function onCharacterPromptShareInput('));
    for (const result of ['failed', 'deferred', 'saved', 'uncertain', 'newer', 'switched', 'pending']) {
        const message = {
            mes: 'test', aikobots_message_uuid: 'uuid', extra: { media: [{ url: 'old' }] },
            swipe_id: 0, swipe_info: [{ extra: { media_index: 3 } }, { extra: {} }],
        };
        const media = message.extra.media;
        const original = structuredClone(message);
        let renders = 0;
        const context = extensionContext([message], {
            jQuery: () => ({}), AbortController, SCROLL_BEHAVIOR: {}, appendMediaToMessage() {},
            generateMediaSwipe: async () => ({ url: 'new' }), updateMessageBlock() { renders++; },
            saveSingleMessageMutation: async () => {
                assert.notEqual(result, 'pending');
                if (result === 'newer') message.extra.media.push({ url: 'later' });
                if (result === 'switched') message.swipe_id = 1;
                if (result === 'uncertain') context.recovery = { pendingRequest: { requestBody: { message_uuid: 'uuid' } } };
                return ['saved', 'deferred'].includes(result) ? result : 'failed';
            },
        });
        vm.runInContext(button, context);
        await context.sdMessageButton({ hasClass: () => false, closest: () => ({ attr: () => '0' }) }, { pendingSave: result === 'pending' });
        if (result === 'failed') {
            assert.deepEqual(message, original);
            assert.equal(renders, 1);
        } else {
            if (result === 'pending') assert.equal(message.extra.media, media);
            assert.equal(message.extra.media[1].url, 'new');
            assert.equal(message.extra.media_index, 1);
            assert.equal(renders, 0);
        }
    }
});

test('rejected translations restore deleted overrides, outgoing text and reasoning without overwriting newer edits', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/extensions/translate/index.js', import.meta.url), 'utf8');
    const message = {
        mes: 'input', extra: { reasoning: 'reason', display_text: 'shown', reasoning_display_text: 'shown reason' },
        swipe_id: 0, swipes: ['input'], swipe_info: [{ extra: { display_text: 'prior' } }],
    };
    const original = structuredClone(message);
    const context = extensionContext([message], {
        $: () => ({ closest: () => ({ attr: () => '0' }) }), isGeneratingSwipe: () => false,
        extension_settings: { translate: {} }, substituteParams: text => text, translate: async () => 'translated',
        updateReasoningUI() {}, shouldTranslate: () => true, outgoingTypes: [],
    });
    const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    vm.runInContext([
        section('async function translateIncomingMessage(', 'async function translateProviderOneRing('),
        section('async function translateOutgoingMessage(', 'function shouldTranslate('),
        section('function createEventHandler(', 'async function onTranslateInputMessageClick('),
        section('async function onMessageTranslateClick(', 'const handleIncomingMessage ='),
        section('const handleOutgoingMessage =', 'const handleImpersonateReady ='),
        'this.outgoing = handleOutgoingMessage;',
    ].join('\n'), context);
    await context.onMessageTranslateClick();
    assert.deepEqual(message, original);
    await context.outgoing(0);
    assert.deepEqual(message, original);
    delete message.extra.display_text;
    delete message.extra.reasoning_display_text;
    context.saveSingleMessageMutation = async () => {
        message.extra.display_text = 'newer';
        return 'failed';
    };
    await context.onMessageTranslateClick();
    assert.equal(message.extra.display_text, 'newer');
    assert.equal(Object.hasOwn(message.extra, 'reasoning_display_text'), false);
});

test('reasoning edits remain changed when autosave or the combined editor already applied the draft', () => {
    const source = fs.readFileSync(new URL('../public/scripts/reasoning.js', import.meta.url), 'utf8');
    const message = { extra: { reasoning: 'initial' } };
    const textarea = { length: 1, 0: { defaultValue: 'initial' }, val: () => message.extra.reasoning };
    const messageBlock = { find: () => textarea };
    const context = vm.createContext({ getReasoningEditTarget: () => ({ message, messageBlock }) });
    const start = source.indexOf('export function applyVisibleReasoningEditDraft(');
    vm.runInContext(source.slice(start, source.indexOf('/**', start)).replace('export ', ''), context);
    assert.equal(context.applyVisibleReasoningEditDraft(messageBlock).changed, false);
    message.extra.reasoning = 'already applied';
    assert.equal(context.applyVisibleReasoningEditDraft(messageBlock).changed, true);
});

test('excluded edits clear only the edited translation and its selected swipe copy', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/extensions/translate/index.js', import.meta.url), 'utf8');
    const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    for (const [is_user, auto_mode] of [[true, 'responses'], [false, 'inputs'], [false, 'none']]) {
        const extra = { display_text: 'old', reasoning_display_text: 'old reason', reasoning: 'edited reason' };
        const message = {
            is_user, mes: 'edited', extra: { ...extra }, swipe_id: 1, swipes: ['other', 'edited'],
            swipe_info: [{ extra: { ...extra } }, { extra: { ...extra } }],
        };
        const original = structuredClone(message);
        let saves = 0;
        const renders = [];
        const context = extensionContext([message], {
            extension_settings: { translate: { auto_mode } }, canUpdateStoredMessage: () => true,
            updateMessageBlock: () => renders.push(message.extra.display_text ?? message.mes),
            updateReasoningUI: () => renders.push(message.extra.reasoning_display_text ?? message.extra.reasoning),
            saveSingleMessageMutation: async () => { saves++; return 'saved'; },
        });
        vm.runInContext([
            section('export const autoModeOptions', 'const defaultSettings').replace('export ', ''),
            section('function shouldTranslate(', 'function createEventHandler('),
            section('async function translateMessageEdit(', 'async function removeReasoningDisplayText('),
        ].join('\n'), context);

        await context.translateMessageEdit(0, { textChanged: false });
        await context.translateMessageEdit(0, { textChanged: false, pendingSave: true });
        assert.deepEqual(message, original);
        assert.deepEqual(renders, ['old', 'old']);

        await context.translateMessageEdit(0, { textChanged: true, pendingSave: true });
        assert.equal(saves, 0);
        assert.equal(Object.hasOwn(message.extra, 'display_text'), false);
        assert.equal(message.extra.reasoning_display_text, 'old reason');
        assert.deepEqual(message.swipe_info[1].extra, message.extra);

        await context.translateMessageReasoningEdit(0);
        assert.equal(saves, 1);
        assert.deepEqual(renders, ['old', 'old', 'edited', 'edited reason']);
        assert.deepEqual(message.extra, { reasoning: 'edited reason' });
        assert.deepEqual(message.swipe_info[1].extra, message.extra);
        assert.deepEqual(message.swipe_info[0], original.swipe_info[0]);
        assert.deepEqual(message.swipes, original.swipes);
    }
});

test('translation joins an editor save and only persists changed post-save results', async () => {
    const source = fs.readFileSync(new URL('../public/scripts/extensions/translate/index.js', import.meta.url), 'utf8');
    const message = { mes: 'input', extra: {} };
    const chat = [message];
    const saves = [];
    let resolveTranslation;
    const context = extensionContext(chat, {
        isGeneratingSwipe: () => false, canUpdateStoredMessage: () => true,
        extension_settings: { translate: { target_language: 'fr' } }, autoModeOptions: { NONE: 'none' },
        incomingTypes: [], outgoingTypes: [], shouldTranslate: () => true, substituteParams: text => text,
        translate: async () => 'translated', updateMessageBlock() {}, updateReasoningUI() {},
        saveSingleMessageMutation: async id => { saves.push(id); return 'saved'; },
    });
    const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    vm.runInContext([
        section('async function translateIncomingMessage(', 'async function translateProviderOneRing('),
        section('function createEventHandler(', 'async function onTranslateInputMessageClick('),
        section('async function translateMessageEdit(', 'async function translateMessageReasoningEdit('),
        section('const handleIncomingMessage =', 'const handleOutgoingMessage ='),
        'this.incoming = handleIncomingMessage;',
    ].join('\n'), context);
    await context.translateMessageEdit(0, { pendingSave: true });
    assert.equal(message.extra.display_text, 'translated');
    assert.deepEqual(saves, []);
    await context.incoming(0, 'normal', { persistedReply: true });
    assert.deepEqual(saves, []);
    delete message.extra.display_text;
    await context.incoming(0, 'normal', { persistedReply: true });
    assert.deepEqual(saves, [0]);
    context.translate = () => new Promise(resolve => { resolveTranslation = resolve; });
    const pending = context.translateMessageEdit(0);
    chat[0] = { mes: 'replacement', extra: {} };
    resolveTranslation('late');
    await pending;
    assert.equal(message.extra.display_text, 'translated');
    assert.deepEqual(chat[0].extra, {});
    assert.deepEqual(saves, [0]);
});

/** Run the attachment handlers with the real selected-swipe synchronization and synthetic I/O. */
function messageMediaContext(message, overrides) {
    const source = fs.readFileSync(new URL('../public/scripts/chats.js', import.meta.url), 'utf8');
    const script = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const utils = fs.readFileSync(new URL('../public/scripts/utils.js', import.meta.url), 'utf8');
    const context = vm.createContext({
        chat: [message], structuredClone, canUpdateStoredMessage: () => true,
        captureMessageTarget: () => () => context.chat[0] === message,
        ensurePromptRelevantMessageEditable: () => true, chatElement: { find: () => ({ length: 1 }) },
        translate: text => text, callGenericPopup: () => true, t: String.raw,
        POPUP_TYPE: { CONFIRM: 1 }, POPUP_RESULT: { AFFIRMATIVE: true, CUSTOM1: 2 },
        Popup: { show: { confirm: () => true } }, MEDIA_TYPE: { IMAGE: 'image' },
        CHAT_SAVE_RESULT: { SAVED: 'saved' }, SCROLL_BEHAVIOR: {}, event_types: {}, eventSource: { emit() {} },
        MEDIA_DISPLAY: { GALLERY: 'gallery' }, SWIPE_DIRECTION: { LEFT: 'left', RIGHT: 'right' },
        getMediaDisplay: () => 'gallery', getMediaIndex: target => target.extra.media_index ?? 0,
        ...overrides,
    });
    vm.runInContext([
        utils.slice(utils.indexOf('export function arraysEqual('), utils.indexOf('/**', utils.indexOf('export function arraysEqual('))),
        utils.slice(utils.indexOf('export const clamp ='), utils.indexOf('/**', utils.indexOf('export const clamp ='))),
        script.slice(script.indexOf('export function syncSelectedSwipeFields('), script.indexOf('export function captureMessageTarget(')),
        source.slice(source.indexOf('function isImageAttachment('), source.indexOf('function isRemoteUrl(')),
        source.slice(source.indexOf('function getMediaContentUrl('), source.indexOf('export function markImageAttachmentUnavailable(')),
        source.slice(source.indexOf('function applyAttachmentChange('), source.indexOf('async function viewMessageFile(')),
        source.slice(source.indexOf('function embedMessageFile('), source.indexOf('export async function appendFileContent(')),
        source.slice(source.indexOf('function clearMessageMediaMetadata('), source.indexOf('export async function deleteMediaFromServer(')),
        source.slice(source.indexOf('async function onImageSwiped('), source.indexOf('export function initChatUtilities(')),
    ].join('\n').replaceAll('export ', ''), context);
    return context;
}

/** Reuse one picker that fires change only when the selection changes. */
function embedPickerContext(message, overrides) {
    class HTMLInputElement {
        value = '';
        files = [{ name: 'retry.txt' }];
    }
    const input = new HTMLInputElement();
    const picker = {
        off() { return this; },
        on(event, handler) { this.change = handler; return this; },
        val(value) { input.value = value; return this; },
        trigger() {
            const name = input.files[0].name;
            if (input.value === name) return;
            input.value = name;
            this.upload = this.change({ target: input });
        },
    };
    const context = messageMediaContext(message, {
        HTMLInputElement, $: () => picker, validateFile: () => true, appendMediaToMessage() {},
        ...overrides,
    });
    context.embed = () => {
        context.embedMessageFile(0, {});
        return picker.upload;
    };
    return context;
}

test('embedding the same file retries after a failed save rolls back', async () => {
    const message = { extra: { files: ['kept'] } };
    let saves = 0;
    const context = embedPickerContext(message, {
        populateFileAttachment: async draft => {
            draft.extra.files = ['uploaded'];
            return true;
        },
        saveSingleMessageMutation: async () => ++saves === 1 ? 'failed' : 'saved',
    });
    await context.embed();
    assert.deepEqual(message.extra.files, ['kept']);
    await context.embed();
    assert.equal(saves, 2);
    assert.deepEqual(structuredClone(message.extra.files), ['kept', 'uploaded']);
});

test('embedding merges only new attachments after in-place removals and selection changes', async () => {
    for (const addMedia of [false, true]) {
        const extra = { files: ['removed', 'kept'], media: ['removed', 'first', 'second'], media_index: 0, inline_image: true };
        const message = { extra, swipe_id: 0, swipe_info: [{ extra: structuredClone(extra) }] };
        const context = embedPickerContext(message, {
            populateFileAttachment: async draft => {
                extra.files.splice(0, 1);
                extra.media.splice(0, 1);
                extra.media_index = 1;
                extra.inline_image = false;
                context.syncSelectedSwipeFields(message, ['files', 'media', 'media_index', 'inline_image']);
                (draft.extra.files ??= []).push('uploaded');
                if (addMedia) {
                    (draft.extra.media ??= []).push('new');
                    draft.extra.media_index = draft.extra.media.length - 1;
                    draft.extra.inline_image = true;
                }
                return true;
            },
            saveSingleMessageMutation: async () => 'saved',
        });
        await context.embed();
        assert.deepEqual(structuredClone(message.extra), {
            files: ['kept', 'uploaded'], media: addMedia ? ['first', 'second', 'new'] : ['first', 'second'],
            media_index: addMedia ? 2 : 1, inline_image: addMedia,
        });
        assert.deepEqual(message.swipe_info[0].extra, structuredClone(message.extra));
    }
});

test('failed embeds preserve later edits and restore only unchanged attachment fields', async () => {
    const extra = { files: ['first', 'second'], media: ['old'], inline_image: false };
    const message = { extra, swipe_id: 0, swipe_info: [{ extra: structuredClone(extra) }] };
    const context = embedPickerContext(message, {
        populateFileAttachment: draft => {
            Object.assign(draft.extra, { files: ['uploaded'], media: ['image'], inline_image: true });
            return true;
        },
        saveSingleMessageMutation: async () => {
            message.extra.reasoning = 'edited';
            message.extra.files.shift();
            message.extra.media_index = 0;
            context.syncSelectedSwipeFields(message, ['files', 'media_index']);
            return 'failed';
        },
    });
    await context.embed();
    assert.deepEqual(structuredClone(message.extra), {
        files: ['second', 'uploaded'], media: ['old'], media_index: 0, inline_image: false, reasoning: 'edited',
    });
    assert.deepEqual(message.swipe_info[0].extra, { files: ['second', 'uploaded'], media: ['old'], inline_image: false });
});

test('attachment rollbacks require the original extra, swipe index and selected swipe object', async () => {
    for (const action of ['file', 'media', 'embed']) {
        for (const replace of ['extra', 'index', 'swipe']) {
            const extra = { files: [{ url: 'file' }], media: [{ type: 'image' }] };
            const swipe = { extra: structuredClone(extra) };
            const message = { extra, swipe_id: 0, swipe_info: [swipe, swipe] };
            let pending;
            const context = embedPickerContext(message, {
                populateFileAttachment: draft => { draft.extra.files = ['uploaded']; return true; },
                saveSingleMessageMutation: async () => {
                    if (replace === 'extra') message.extra = {};
                    if (replace === 'index') message.swipe_id = 1;
                    if (replace === 'swipe') message.swipe_info[0] = { extra: {} };
                    pending = structuredClone(message);
                    return 'failed';
                },
            });
            if (action === 'file') await context.deleteMessageFile(null, 0, 0);
            if (action === 'media') await context.deleteMessageMedia(0, 0, null);
            if (action === 'embed') await context.embed();
            assert.deepEqual(structuredClone(message), pending, `${action}: ${replace}`);
        }
    }
});

test('unsaved deletions respect additions and removals in the same array', async () => {
    for (const field of ['files', 'media']) {
        const kept = { url: 'kept' };
        const added = { url: 'added' };
        const message = { extra: { [field]: [{ url: 'removed' }, kept] } };
        const context = messageMediaContext(message, {
            saveSingleMessageMutation: async () => {
                message.extra[field].splice(0, 1, added);
                return 'deferred';
            },
        });
        if (field === 'files') await context.deleteMessageFile(null, 0, 0);
        else await context.deleteMessageMedia(0, 0, null);
        assert.deepEqual(structuredClone(message.extra[field]), [added]);
    }
});

test('failed media deletion restores cleared swipe metadata without replacing a translation or newer title', async () => {
    const extra = { media: [{ type: 'image' }], media_index: 0, inline_image: true, title: 'old', append_title: true };
    const before = structuredClone(extra);
    const message = { extra, swipe_id: 0, swipe_info: [{ extra: structuredClone(extra) }] };
    const context = messageMediaContext(message, {
        saveSingleMessageMutation: async () => {
            assert.deepEqual(extra, {});
            assert.deepEqual(message.swipe_info[0].extra, {});
            extra.display_text = 'translation';
            extra.title = 'new';
            message.swipe_info[0].extra.title = 'updated swipe title';
            return 'failed';
        },
    });
    await context.deleteMessageMedia(0, 0, null);
    assert.equal(message.extra, extra);
    assert.deepEqual(extra, { ...before, display_text: 'translation', title: 'new' });
    assert.deepEqual(message.swipe_info[0].extra, { ...before, title: 'updated swipe title' });
});

test('chat-wide image deletion after hydration rolls back failed and deferred saves and cleans up only saved deletions', async () => {
    for (const result of ['failed', 'deferred', 'saved']) {
        const image = { type: 'image', url: 'image' };
        const audio = { type: 'audio', url: 'audio' };
        const first = { media: [image], media_index: 0, inline_image: true, title: 'old', append_title: true };
        const mixed = { media: [image, audio], media_index: 1, inline_image: false };
        const edited = { media: [image, audio], media_index: 1 };
        const chat = [{ extra: { media: [image] } }];
        const calls = [];
        const context = messageMediaContext(chat[0], {
            chat, Popup: { show: { confirm: (title, text, options) => {
                options.onClose({ inputResults: new Map([['delete_all_images_in_chat_checkbox', true], ['delete_media_files_checkbox', true]]) });
                return 2;
            } } },
            hydrateCurrentChatForEditing: async () => {
                chat.splice(0, 1, { extra: first }, { extra: mixed }, { extra: edited }, { extra: { media: [audio] } }, {});
                return true;
            },
            saveChatConditional: async () => {
                calls.push('save');
                assert.deepEqual(first, {});
                assert.deepEqual(structuredClone(mixed), { media: [audio], media_index: 0 });
                if (result === 'saved') return result;
                first.display_text = 'translation';
                edited.media.push({ type: 'image', url: 'generated' });
                edited.media_index = 1;
                return result;
            },
            isChatSynchronized: () => true,
            deleteMediaFromServer: attachment => { calls.push(attachment.url); return true; },
        });
        context.refreshRenderedMessageMedia = () => calls.push('render');
        await context.deleteMessageMedia(0, 0, null);
        if (result === 'saved') {
            assert.deepEqual(calls, ['save', 'image', 'image', 'image', 'render']);
            assert.deepEqual(first, {});
            assert.deepEqual(structuredClone(mixed), { media: [audio], media_index: 0 });
            continue;
        }
        assert.deepEqual(calls, ['save']);
        assert.deepEqual(structuredClone(chat), [
            { extra: { media: [image], media_index: 0, inline_image: true, title: 'old', append_title: true, display_text: 'translation' } },
            { extra: { media: [image, audio], media_index: 1, inline_image: false } },
            { extra: { media: [audio, { type: 'image', url: 'generated' }], media_index: 1 } },
            { extra: { media: [audio] } }, {},
        ]);
    }
});

test('media controls restore failed and deferred changes, including absent overrides, on the selected swipe', async () => {
    const element = { find: () => ({ hasClass: () => false }) };
    const overrides = { media_display: 'gallery', media_index: 0 };
    for (const result of ['failed', 'deferred', 'saved']) {
        for (const [initial, swipeInitial] of [[overrides, overrides], [{}, {}], [{}, overrides]]) {
            const extra = { media: ['first', 'second'], ...initial };
            const message = { extra, swipe_id: 0, swipe_info: [{ extra: { ...swipeInitial } }] };
            const before = structuredClone(extra);
            const renders = [];
            const context = messageMediaContext(message, {
                saveSingleMessageMutation: async () => result, appendMediaToMessage: () => renders.push(true),
            });
            await context.onImageSwiped(0, element, 'right');
            await context.switchMessageMediaDisplay(0, element, 'list');
            const changed = { media_display: 'list', media_index: 1 };
            assert.deepEqual(message.extra, result === 'saved' ? { ...before, ...changed } : before);
            assert.deepEqual(message.swipe_info[0].extra, result === 'saved' && swipeInitial === overrides ? changed : swipeInitial);
            assert.equal(renders.length, result === 'saved' ? 2 : 0);
        }
    }
});

test('failed gallery saves preserve generated media and newer selections', async () => {
    const extra = { media: ['first', 'second'], media_index: 1 };
    const message = { extra, swipe_id: 0, swipe_info: [{ extra: structuredClone(extra) }] };
    const context = messageMediaContext(message, {
        eventSource: { emit() {
            extra.media.push('generated');
            extra.media_index = 2;
            context.syncSelectedSwipeFields(message, ['media', 'media_index']);
        } },
        saveSingleMessageMutation: async () => 'failed',
    });
    const element = { find: () => ({ hasClass: () => false }) };
    await context.onImageSwiped(0, element, 'right');
    assert.equal(extra.media_index, 2);
    assert.deepEqual(message.swipe_info[0].extra, extra);
    context.eventSource.emit = () => {};
    context.saveSingleMessageMutation = async () => {
        extra.media_index = 1;
        context.syncSelectedSwipeFields(message, ['media_index']);
        return 'failed';
    };
    await context.onImageSwiped(0, element, 'right');
    assert.equal(extra.media_index, 1);
    assert.deepEqual(message.swipe_info[0].extra, extra);
});

test('file deletion requires a successful save but only rendering requires the original target', async () => {
    const file = { url: 'synthetic.txt' };
    for (const [result, switchChat, expected] of [
        ['saved', false, ['save', file.url, 'render']],
        ['saved', true, ['save', file.url]],
        ['failed', false, ['save']],
        ['deferred', false, ['save']],
    ]) {
        const message = { extra: { files: [file] } };
        const chat = [message];
        const calls = [];
        const context = messageMediaContext(message, {
            chat,
            saveSingleMessageMutation: async () => {
                calls.push('save');
                if (switchChat) chat[0] = { extra: {} };
                return result;
            },
            deleteFileFromServer: async url => calls.push(url), appendMediaToMessage: () => calls.push('render'), SCROLL_BEHAVIOR: {},
        });
        await context.deleteMessageFile(null, 0, 0);
        assert.deepEqual(calls, expected);
        assert.deepEqual(message.extra.files, result === 'saved' ? [] : [file]);
    }
});

test('saved media cleanup survives a chat switch or loss of synchronization without rendering', async () => {
    for (const [scenario, expected] of [
        ['current', ['save', 'delete', 'render']],
        ['switch', ['save', 'delete']],
        ['unsynchronized', ['save', 'delete']],
        ['keep file', ['save', 'render']],
        ['failed', ['save']],
    ]) {
        const attachment = { url: 'synthetic.png' };
        const message = { extra: { media: [attachment] } };
        const chat = [message];
        const calls = [];
        const context = messageMediaContext(message, {
            chat,
            Popup: { show: { confirm: (title, text, options) => {
                options.onClose({ inputResults: new Map([['delete_media_files_checkbox', scenario !== 'keep file']]) });
                return true;
            } } },
            saveSingleMessageMutation: async () => {
                calls.push('save');
                if (scenario === 'switch') chat[0] = { extra: {} };
                return scenario === 'failed' ? 'failed' : 'saved';
            },
            isChatSynchronized: () => scenario !== 'unsynchronized',
            deleteMediaFromServer: async media => {
                assert.equal(media, attachment);
                calls.push('delete');
                return true;
            },
            appendMediaToMessage: () => calls.push('render'), SCROLL_BEHAVIOR: {},
        });
        await context.deleteMessageMedia(0, 0, null);
        assert.deepEqual(calls, expected, scenario);
    }
});

test('SQLite tail autosaves survive quiet generation and foreground startup but reject streamed or replaced targets', async () => {
    const identities = await import('../public/scripts/chat-identities.js');
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const message = { aikobots_message_uuid: crypto.randomUUID(), mes: 'first edit' };
    const writes = [];
    let timer;
    let generating = true;
    const context = vm.createContext({
        ...identities, chat: [message], chatLoadState: {}, pendingStreamingSqliteMutation: null,
        isChatSynchronized: () => true, currentChatFileNameLooksSqlite: () => true,
        isChatMessageLoaded: () => true, isGenerating: () => generating,
        getActiveChatRevisionKey: () => 'chat', captureMessageEditChatIdentity: () => ({}),
        setTimeout: callback => (timer = callback), clearTimeout: () => { timer = null; },
        CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed' },
        saveMessageUpdateByUuid: async target => { writes.push(target.mes); return 'saved'; },
        deferAuthoritativeReloadAfterMessageEdit: () => false,
    });
    vm.runInContext([
        source.slice(source.indexOf('const SQLITE_AUTO_EDIT_SAVE_DELAY'), source.indexOf('function messageEditAuto(')),
        source.slice(source.indexOf('export function captureMessageTarget('), source.indexOf('export function applyMessageExtensionChange(')),
    ].join('\n').replaceAll('export ', ''), context);

    assert.equal(context.canUpdateStoredMessage(0, message), false);
    context.scheduleSqliteAutoEditSave(message);
    timer();
    assert.deepEqual(writes, ['first edit']);

    generating = false;
    message.mes = 'second edit';
    context.scheduleSqliteAutoEditSave(message);
    generating = true;
    assert.equal(await context.flushPendingSqliteMessageUpdateSave(), 'saved');
    assert.equal(timer, null);
    assert.deepEqual(writes, ['first edit', 'second edit']);

    context.scheduleSqliteAutoEditSave(message);
    context.pendingStreamingSqliteMutation = { messageUuid: message.aikobots_message_uuid };
    assert.equal(await context.flushPendingSqliteMessageUpdateSave(), 'failed');
    context.pendingStreamingSqliteMutation = null;
    context.scheduleSqliteAutoEditSave(message);
    context.chat[0] = { ...message };
    assert.equal(await context.flushPendingSqliteMessageUpdateSave(), 'failed');
    assert.equal(writes.length, 2);
});

test('reasoning autosave retains ordinary swipe protection and flushes a different pending message', async () => {
    const source = fs.readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const start = source.indexOf('const SQLITE_AUTO_EDIT_SAVE_DELAY');
    const end = source.indexOf('function messageEditAuto(', start);
    const writes = [];
    const chat = [{ mes: 'first' }, { mes: 'second' }];
    const context = vm.createContext({
        chat, setTimeout, clearTimeout, CHAT_SAVE_RESULT: { SAVED: 'saved', FAILED: 'failed' },
        captureMessageEditChatIdentity: () => ({}), captureMessageTarget: (id, message) => () => chat[id] === message,
        saveMessageUpdateByUuid: async (message, options) => {
            writes.push([message.mes, options.ordinaryTextEdit, options.selectedSwipeUuid]);
            return 'saved';
        },
    });
    vm.runInContext(source.slice(start, end).replace('export function', 'function'), context);
    context.scheduleSqliteAutoEditSave(chat[0], { ordinaryTextEdit: true, selectedSwipeUuid: 'selected' });
    context.scheduleSqliteAutoEditSave(chat[0]);
    context.scheduleSqliteAutoEditSave(chat[1]);
    assert.equal(await context.flushPendingSqliteMessageUpdateSave(), 'saved');
    assert.deepEqual(writes, [['first', true, 'selected'], ['second', undefined, undefined]]);
    assert.equal(await context.flushPendingSqliteMessageUpdateSave(), 'saved');
    assert.equal(writes.length, 2);
});
