import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { setConfigFilePath } from '../src/util.js';
import { getChatHeader, loadDb, setMessages } from '../src/sqlite-manager.js';
import { captureStmbOperationSource, readStmbOperations } from '../src/stmb-operations.js';

const api = fs.readFileSync(new URL('../public/scripts/stmb-api.js', import.meta.url), 'utf8');
const source = api.slice(api.indexOf('async function dispatchStmbOperation('), api.indexOf('/** Maps recovery failures'));

test('a switch before dispatch addresses the source without the new chat revision', async () => {
    for (const when of ['before', 'queued', 'factory']) {
        let current = when !== 'before';
        let saved = 0;
        const writes = [];
        const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
            createAikobotsUuid: () => 'mutation',
            getRequestHeaders: () => ({}),
            queueAcknowledgedChatRevisionRequest: async factory => {
                current = false;
                if (when === 'factory') assert.equal(factory({ baseRevision: 90 }), null);
                return { outcome: 'blocked' };
            },
            fetch: async (_, options) => {
                writes.push(JSON.parse(options.body));
                return { ok: true, json: async () => ({ chat_revision: 2, operation: { id: 'memory' } }) };
            },
        });
        const payload = { chatRef: { type: 'group', chatId: 'A' }, operation: { id: 'memory' } };
        const result = await dispatch('save-memory', payload, {
            isCurrent: () => current, onAcknowledged: () => assert.fail(), onSaved: () => saved++,
        });
        assert.deepEqual(writes, [{ ...payload, operation_id: 'mutation' }]);
        assert.equal(saved, 1);
        assert.equal(result.outcome, 'saved_requires_sync');
    }
});

test('a switch after dispatch records the save once and never resends it', async () => {
    let current = true;
    let saved = 0;
    const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
        fetch: () => assert.fail(),
        queueAcknowledgedChatRevisionRequest: async factory => {
            factory({ baseRevision: 1 });
            current = false;
            return { outcome: 'saved_requires_sync', responseData: { chat_revision: 2, operation: { id: 'memory' } } };
        },
    });
    await dispatch('save-memory', { operation: { id: 'memory' } }, { isCurrent: () => current, onSaved: () => saved++ });
    assert.equal(saved, 1);
});

test('cancellation before inactive dispatch prevents the write', async () => {
    const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
        DOMException, createAikobotsUuid: () => 'mutation', fetch: () => assert.fail(),
    });
    await assert.rejects(dispatch('save-memory', {}, { isCurrent: () => false, signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('detached binding, memory saves and retry validate and acknowledge only the original SQLite chat', async t => {
    setConfigFilePath(path.resolve('config.yaml'));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stmb-switch-'));
    const previousRoot = globalThis.DATA_ROOT;
    globalThis.DATA_ROOT = root;
    let a, b;
    t.after(() => {
        a?.close();
        b?.close();
        globalThis.DATA_ROOT = previousRoot;
        fs.rmSync(root, { recursive: true, force: true });
    });
    const { getBackgroundUser, initUserStorage } = await import('../src/users.js');
    const { router } = await import('../src/endpoints/stmb.js');
    const { getLorebookForManagement } = await import('../src/lorebook-repository.js');
    await initUserStorage(root);
    const user = await getBackgroundUser('default-user');
    fs.mkdirSync(user.directories.groupChats, { recursive: true });
    fs.mkdirSync(user.directories.worlds, { recursive: true });
    a = await loadDb(path.join(user.directories.groupChats, 'A.sqlite'));
    b = await loadDb(path.join(user.directories.groupChats, 'B.sqlite'));
    const message = { name: 'Test', mes: 'Original', aikobots_message_uuid: randomUUID() };
    setMessages(a, [{ chat_revision: 1, chat_metadata: {}, last_save_session_id: randomUUID() }, message]);
    setMessages(b, [{ chat_revision: 90, chat_metadata: {}, last_save_session_id: randomUUID() }]);
    const beforeB = getChatHeader(b);
    const chatRef = { type: 'group', chatId: 'A' };
    let activeChat = chatRef.chatId;
    const options = { isCurrent: () => activeChat === chatRef.chatId, onAcknowledged: () => assert.fail() };

    // Pass the browser's serialized body directly to the registered Express handler.
    function post(url, body) {
        const route = router.stack.find(layer => '/api/stmb' + layer.route?.path === url).route;
        let status = 200;
        return route.stack[0].handle({ user, body }, {
            status(code) { status = code; return this; },
            send(data) { return Response.json(data, { status }); },
        });
    }
    const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
        createAikobotsUuid: randomUUID,
        getRequestHeaders: () => ({}),
        fetch: async (url, init) => {
            const body = JSON.parse(init.body);
            assert.equal(Object.hasOwn(body, 'base_revision'), false);
            assert.equal(Object.hasOwn(body, 'save_session_id'), false);
            return post(url, body);
        },
    });

    const binding = { chatRef, action: 'bind', name: 'Book', expectedRevision: 1, expectedBinding: null };
    activeChat = 'B';
    const bound = await dispatch('operations', binding, options);
    assert.equal(bound.outcome, 'saved_requires_sync');
    assert.equal(bound.responseData.chat_revision, 2);
    assert.equal(bound.responseData.operation.id, readStmbOperations(a)[0].id);
    assert.equal(getChatHeader(a).chat_metadata.world_info, 'Book');
    assert.equal(getChatHeader(a).last_save_session_id, undefined);

    const target = { lorebookName: 'Book', storage: 'user', memoryObject: { title: 'Test', content: 'Synthetic memory' } };
    const sceneContext = { sceneStart: 0, sceneEnd: 0 };
    const uuid = message.aikobots_message_uuid;
    async function prepareAndSwitch() {
        activeChat = 'A';
        const operation = { id: randomUUID(), ...captureStmbOperationSource(a, uuid, uuid) };
        const prepared = await post('/api/stmb/operations', { chatRef, action: 'prepare', operation, targets: [{ name: 'Book', storage: 'user' }] });
        assert.equal((await prepared.json()).operation.state, 'prepared');
        activeChat = 'B';
        return operation;
    }
    for (const [endpoint, revision] of [['save-memory', 3], ['save-group-memory', 4]]) {
        const operation = await prepareAndSwitch();
        const payload = { chatRef, operation, sceneContext, ...(endpoint === 'save-memory' ? target : { primary: target, targets: [] }) };
        const saved = await dispatch(endpoint, payload, options);
        assert.equal(saved.outcome, 'saved_requires_sync');
        assert.equal(saved.responseData.chat_revision, revision);
        assert.equal(saved.responseData.operation.id, operation.id);
        assert.equal(getChatHeader(a).chat_revision, revision);
        const retry = await dispatch('operations', { chatRef, action: 'retry', id: operation.id }, options);
        assert.equal(retry.responseData.chat_revision, revision);
        assert.equal(retry.responseData.operation.id, operation.id);
    }

    const operation = await prepareAndSwitch();
    a.run('UPDATE messages SET content = ? WHERE message_uuid = ?', [JSON.stringify({ ...message, mes: 'Edited' }), uuid]);
    const stale = await dispatch('save-memory', { chatRef, operation, sceneContext, ...target }, options);
    assert.equal(stale.response.status, 409);
    assert.equal(stale.errorData.error.code, 'StmbRecoverySourceChanged');
    assert.equal(getChatHeader(a).chat_revision, 4);
    assert.equal(Object.keys(getLorebookForManagement(user, 'Book', false, 'user').data.entries).length, 2);
    assert.deepEqual(getChatHeader(b), beforeB);
    assert.deepEqual(readStmbOperations(b), []);
});
