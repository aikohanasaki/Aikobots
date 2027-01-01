import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { convertLegacyChat } from '../src/chat-migration.js';
import { getMessages, loadDb } from '../src/sqlite-manager.js';
import { setConfigFilePath } from '../src/util.js';

setConfigFilePath(path.resolve('config.yaml'));
const { router } = await import('../src/endpoints/chats.js');
const { initUserStorage } = await import('../src/users.js');

test.before(async () => {
    globalThis.DATA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'migration-users-'));
    await initUserStorage(globalThis.DATA_ROOT);
});
test.after(() => fs.rmSync(globalThis.DATA_ROOT, { recursive: true, force: true }));

/** Use a disposable account and the normal handler entry points. */
function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-migration-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const directories = Object.fromEntries(['chats', 'groupChats', 'groups', 'backups'].map(name => [name, path.join(root, name)]));
    for (const directory of Object.values(directories)) fs.mkdirSync(directory);
    const directory = path.join(directories.chats, 'Bot');
    fs.mkdirSync(directory);
    const file = path.join(directory, 'story.jsonl');
    const sqlite = path.join(directory, 'story.sqlite');
    const backup = path.join(directories.backups, 'recovery.jsonl');
    const user = { profile: { handle: 'synthetic' }, directories };
    const post = async (route, body) => {
        const handler = router.stack.find(layer => layer.route?.path === route).route.stack.at(-1).handle;
        const response = {
            statusCode: 200,
            status(code) { this.statusCode = code; return this; },
            send(data) { this.data = data; return this; },
            sendStatus(code) { this.statusCode = code; return this; },
        };
        await handler({ body, user, activeSessionOperation: { assertAllowed() {} } }, response);
        return response;
    };
    return { file, sqlite, backup, directories, post };
}

const header = { user_name: 'User', character_name: 'Bot', chat_metadata: {} };
const serialize = rows => rows.map(row => JSON.stringify(row)).join('\n');

test('legacy visibility, reads and search reject malformed histories before any content access', async t => {
    const { file, sqlite, post } = fixture(t);
    const source = serialize([header, { mes: 'first' }]) + '\n{"mes":\n{"mes":"following"}';
    fs.writeFileSync(file, source);
    const ref = { avatar_url: 'Bot.png', file_name: 'story.jsonl' };
    const original = fs.readFileSync;
    const stream = fs.createReadStream;
    let reads = 0;
    const guard = fn => (target, ...args) => {
        if (target === file) reads++;
        return fn(target, ...args);
    };
    fs.readFileSync = guard(original);
    fs.createReadStream = guard(stream);
    try {
        for (const [route, body] of [
            ['/get', ref], ['/get', { ...ref, chunked: true }],
            ['/message-visibility', { ...ref, start: 1, base_revision: 0 }],
            ['/find-messages', { chatRef: { type: 'character', avatarUrl: 'Bot.png', fileName: 'story' }, query: 'following' }],
        ]) {
            const result = await post(route, body);
            assert.equal(result.statusCode, 409);
            assert.equal(result.data.error, 'chat_migration_required');
        }
        const list = await post('/migration/list', { type: 'character', avatarUrl: 'Bot.png' });
        assert.equal(list.data[0].name, 'story');
        assert.equal(reads, 0);
    } finally {
        fs.readFileSync = original;
        fs.createReadStream = stream;
    }
    assert.equal(fs.readFileSync(file, 'utf8'), source);
    assert.equal(fs.existsSync(sqlite), false);
});

test('parallel conversions publish one verified chat and one restorable backup', async t => {
    const { file, sqlite, directories, post } = fixture(t);
    const message = {
        mes: 'selected', aikobots_message_uuid: randomUUID(), swipes: ['alternative', 'selected'], swipe_id: 1,
        swipe_info: [{ aikobots_swipe_uuid: randomUUID() }, { extra: { display_text: 'translated' } }],
        extra: { display_text: 'translated' },
    };
    fs.writeFileSync(file, serialize([header, message, { mes: 'next', extra: { reasoning: 'reason', reasoning_display_text: 'shown' } }]));
    const body = { type: 'character', avatarUrl: 'Bot.png', fileName: 'story' };
    const results = await Promise.all([post('/migration/convert', body), post('/migration/convert', body)]);
    for (const result of results) assert.equal(result.statusCode, 200);
    assert.equal(fs.existsSync(file), false);
    const backups = fs.readdirSync(directories.backups);
    assert.equal(backups.length, 1);
    const records = fs.readFileSync(path.join(directories.backups, backups[0]), 'utf8').trim().split('\n').map(JSON.parse);
    const db = await loadDb(sqlite, { readonly: true });
    try {
        assert.deepEqual(getMessages(db).map(({ id, order_index, ...row }) => row), records);
    } finally {
        db.close();
    }
    assert.equal(records[1].aikobots_message_uuid, message.aikobots_message_uuid);
    assert.equal(records[1].swipe_info[0].aikobots_swipe_uuid, message.swipe_info[0].aikobots_swipe_uuid);
    assert.deepEqual(records[1].swipes, message.swipes);
    assert.ok(records[1].swipe_info[1].aikobots_swipe_uuid);
    assert.ok(records[2].aikobots_message_uuid);
    assert.equal(records[2].extra.reasoning_display_text, 'shown');
});

test('conversion rejects malformed rows, duplicate identities, unsafe splits and unavailable backups', async t => {
    const { file, sqlite, backup } = fixture(t);
    const message = { mes: 'one', aikobots_message_uuid: randomUUID() };
    for (const input of [
        serialize([header, message]) + '\n{invalid synthetic data',
        serialize([header, message, message]),
        serialize([header, { mes: 'one', swipes: ['one'], swipe_id: 5 }]),
        serialize([{ ...header, chat_storage: { mode: 'split-tail', head_file: '../unsafe.head.jsonl' } }, message]),
    ]) {
        fs.writeFileSync(file, input);
        await assert.rejects(convertLegacyChat(file, { backupPath: backup }));
        assert.equal(fs.readFileSync(file, 'utf8'), input);
        assert.equal(fs.existsSync(sqlite), false);
        assert.equal(fs.existsSync(backup), false);
    }
    fs.writeFileSync(file, serialize([header, message]));
    fs.writeFileSync(backup, 'existing');
    await assert.rejects(convertLegacyChat(file, { backupPath: backup }));
    assert.equal(fs.readFileSync(backup, 'utf8'), 'existing');
    assert.equal(fs.existsSync(sqlite), false);
    assert.equal(fs.existsSync(file), true);
});

test('headerless group and complete split histories preserve the first and last messages', async t => {
    const { file, sqlite, backup } = fixture(t);
    const groupHeader = { is_group_chat_header: true, group_chat_header_version: 1, chat_metadata: {} };
    fs.writeFileSync(file, serialize([{ mes: 'first' }, { mes: 'last' }]));
    await convertLegacyChat(file, { groupHeader, backupPath: backup });
    assert.deepEqual(fs.readFileSync(backup, 'utf8').trim().split('\n').map(JSON.parse).slice(1).map(row => row.mes), ['first', 'last']);
    const split = path.join(path.dirname(file), 'split.jsonl');
    const head = path.join(path.dirname(file), 'split.head.jsonl');
    fs.writeFileSync(head, serialize([{ split_part: 'head' }, { mes: 'first' }]));
    fs.writeFileSync(split, serialize([{ ...header, chat_storage: { mode: 'split-tail', head_count: 1, tail_count: 1 } }, { mes: 'last' }]));
    await convertLegacyChat(split);
    assert.equal(fs.existsSync(head), false);
    const db = await loadDb(sqlite.replace('story.sqlite', 'split.sqlite'), { readonly: true });
    try {
        assert.deepEqual(getMessages(db).slice(1).map(row => row.mes), ['first', 'last']);
    } finally {
        db.close();
    }
});

test('interrupted publication preserves recovery and blocks destructive operations until verified reconciliation', async t => {
    const { file, sqlite, backup, post } = fixture(t);
    const original = serialize([header, { mes: 'first' }]);
    fs.writeFileSync(file, original);
    const unlink = fs.promises.unlink;
    fs.promises.unlink = async (target, ...args) => {
        if (target === file) throw new Error('simulated retirement failure');
        return unlink(target, ...args);
    };
    try {
        await assert.rejects(convertLegacyChat(file, { backupPath: backup }));
    } finally {
        fs.promises.unlink = unlink;
    }
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    assert.ok(fs.existsSync(backup));
    assert.ok(fs.existsSync(sqlite));
    const ref = { avatar_url: 'Bot.png', file_name: 'story' };
    const read = await post('/get', { ...ref, chunked: true });
    assert.equal(read.data.storageMode, 'sqlite');
    assert.equal(read.data.messages[0].mes, 'first');
    const result = await post('/rename', { ...ref, original_file: 'story', renamed_file: 'renamed' });
    assert.equal(result.statusCode, 409);
    assert.equal(result.data.error, 'chat_storage_conflict');
    fs.writeFileSync(file, serialize([header, { mes: 'different' }]));
    await assert.rejects(convertLegacyChat(file, { reconcile: true }));
    assert.ok(fs.existsSync(file));
    fs.writeFileSync(file, original);
    await convertLegacyChat(file, { reconcile: true });
    assert.equal(fs.existsSync(file), false);
    assert.ok(fs.existsSync(backup));
});

test('conversion checks authorization after verification and before publication', async t => {
    const { file, sqlite, backup } = fixture(t);
    const original = serialize([header, { mes: 'first' }]);
    fs.writeFileSync(file, original);
    let checks = 0;
    await assert.rejects(convertLegacyChat(file, {
        backupPath: backup,
        authorize() {
            if (++checks === 2) throw new Error('session expired');
        },
    }));
    assert.equal(checks, 2);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    assert.equal(fs.existsSync(sqlite), false);
    assert.equal(fs.existsSync(backup), false);
});

test('group ownership and metadata are verified before conversion', async t => {
    const { post, directories } = fixture(t);
    const source = path.join(directories.groupChats, 'story.jsonl');
    fs.writeFileSync(source, serialize([{ mes: 'first' }, { mes: 'last' }]));
    const group = { id: 'group', chats: ['other'], chat_id: 'other', past_metadata: { story: { note: 'synthetic' } } };
    const owner = path.join(directories.groups, 'group.json');
    fs.writeFileSync(owner, JSON.stringify(group));
    const ref = { type: 'group', groupId: group.id, chatId: 'story' };
    assert.deepEqual((await post('/migration/list', ref)).data, []);
    assert.equal((await post('/migration/convert', ref)).statusCode, 404);
    group.chats.push('story');
    fs.writeFileSync(owner, JSON.stringify(group));
    assert.equal((await post('/migration/convert', ref)).statusCode, 200);
    const read = await post('/group/get', { id: 'story', chunked: true, with_metadata: true });
    assert.deepEqual(read.data.chat_metadata, { note: 'synthetic' });
    assert.deepEqual(read.data.messages.map(message => message.mes), ['first', 'last']);
});
