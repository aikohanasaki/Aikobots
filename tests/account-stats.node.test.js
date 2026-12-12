import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import Database from 'better-sqlite3';
import express from 'express';
import { openAccountStatsStore } from '../src/account-stats-store.js';
import { setConfigFilePath } from '../src/util.js';

setConfigFilePath(path.resolve(import.meta.dirname, '../default/config.yaml'));
const { buildAccountStatsReport, normalizeStatsRequest } = await import('../src/account-stats-report.js');
const { getUserDirectories } = await import('../src/users.js');
const { router } = await import('../src/endpoints/account-stats.js');
const { stopAccountStatsWorker } = await import('../src/account-stats-worker.js');

const ALL_TIME = { startDate: null, endDate: null, timeZone: 'America/Denver', locale: 'en' };
const DST_DAY = { ...ALL_TIME, startDate: '2026-11-01', endDate: '2026-11-01' };

function setup(t, handle) {
    const previousRoot = globalThis.DATA_ROOT;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aikobots-account-stats-'));
    globalThis.DATA_ROOT = root;
    const cleanups = [];
    t.after(() => {
        for (const dispose of cleanups.reverse()) dispose();
        globalThis.DATA_ROOT = previousRoot;
        fs.rmSync(root, { recursive: true, force: true });
    });
    return { root, profile: { handle, created: 123, admin: true }, directories: getUserDirectories(handle), onCleanup: callback => cleanups.push(callback) };
}

function write(file, content) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
}

function jsonl(file, records) {
    write(file, records.map(record => JSON.stringify(record)).join('\n'));
}

function sqlite(file, records) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new Database(file);
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE messages (order_index REAL, content TEXT)');
    const insert = db.prepare('INSERT INTO messages VALUES (?, ?)');
    db.transaction(() => records.forEach((record, index) => insert.run(index, JSON.stringify(record))))();
    return db;
}

test('validates inclusive calendar dates and rejects invalid timezone, locale and bounds', () => {
    assert.deepEqual(normalizeStatsRequest(DST_DAY), DST_DAY);
    assert.deepEqual(normalizeStatsRequest(ALL_TIME), ALL_TIME);
    for (const changes of [
        { endDate: null }, { startDate: '2026-02-30' }, { endDate: '2026-10-31' },
        { timeZone: '+06:00' }, { timeZone: 'Unknown/Zone' }, { locale: 'en_US' },
    ]) {
        assert.equal(normalizeStatsRequest({ ...DST_DAY, ...changes }), null);
    }
});

test('counts saved versions across storage and scopes, including local dates, hidden messages and unattributed replies', async t => {
    const user = setup(t, 'stats-chat-user');
    const userMessage = { mes: 'two words', is_user: true, is_system: true, aikobots_message_uuid: 'u', send_date: '2026-11-01T06:00:00Z' };
    const reply = { mes: 'こんにちは 世界', aikobots_message_uuid: 'c', send_date: '2026-11-01T08:30:00Z', swipes: ['wrong reply ignored', 'unused alternate words'], swipe_id: 0 };
    const solo = path.join(user.directories.chats, 'Deleted card', 'story');
    const writer = sqlite(`${solo}.sqlite`, [
        { chat_metadata: {} }, userMessage, reply,
        { mes: 'saved notice', is_system: true, send_date: 'November 1, 2026 1:30am' },
        { mes: 'outside before', send_date: '2026-11-01T05:59:59.999Z' },
        { mes: 'outside after', send_date: '2026-11-02T07:00:00Z' },
        { mes: 'undated', send_date: 'invalid' },
    ]);
    user.onCleanup(() => writer.close());
    write(`${solo}.jsonl`, 'invalid companion should never be scanned');
    jsonl(path.join(user.directories.chats, 'Deleted card', 'branch.jsonl'), [
        { chat_metadata: {} }, userMessage,
        { ...reply, mes: 'different saved text' },
        { mes: 'saved notice', is_system: true, send_date: '2026-11-1 @08h 30m 00s 1ms' },
    ]);
    const group = sqlite(path.join(user.directories.groupChats, 'group.sqlite'), [
        userMessage, { ...reply, original_avatar: 'Deleted card.png' },
        { mes: 'group notice', is_system: true, send_date: '2026-11-01T23:59:59-07:00' },
    ]);
    group.close();

    // The read must see the committed snapshot while a writer has uncommitted data.
    writer.exec('BEGIN IMMEDIATE');
    writer.prepare('INSERT INTO messages VALUES (99, ?)').run(JSON.stringify({ ...userMessage, mes: 'uncommitted write' }));
    const report = await buildAccountStatsReport(user, DST_DAY);
    writer.exec('ROLLBACK');
    assert.deepEqual(report.totals.combined, {
        userMessages: 1, userWords: 2, characterMessages: 5, characterWords: 11,
        activeChats: 3, messages: 6, words: 13, activeDays: 1,
    });
    assert.equal(report.totals.individual.characterMessages, 4);
    assert.equal(report.totals.group.userMessages, 1);
    assert.equal(report.totals.group.characterMessages, 2);
    assert.equal(report.characters[0].name, 'Deleted card');
    assert.equal(report.characters[0].combined.characterMessages, 4);
    assert.equal(report.characters[0].group.userMessages, 0);
    assert.equal(report.unattributed.group.characterMessages, 1);
    assert.deepEqual(report.completeness, {
        chatsComplete: true, unreadableDirectories: 0, unreadableChats: 0, unreadableRecords: 0, undatedMessages: 1,
    });
    assert.equal(writer.pragma('table_info(messages)').length, 2, 'read must not upgrade the legacy schema');
    assert.equal((await buildAccountStatsReport(user, ALL_TIME)).totals.combined.messages, 9);
});

test('counts owned inventory through presets, hidden bindings and chat links; withholds classification on incomplete reads', async t => {
    const user = setup(t, 'stats-lorebook-user');
    const { root, profile, directories } = user;
    for (const name of ['preset-source', 'chat-source', 'unbound-book', 'owned-secure']) {
        write(path.join(directories.worlds, `${name}.json`), 'Synthetic private entry payload, deliberately not JSON');
    }
    write(path.join(root, '_secure', 'worlds', 'index.json'), JSON.stringify({
        books: { 'owned-secure': { ownerHandle: profile.handle }, 'others-secure': { ownerHandle: 'somebody-else' } },
    }));
    write(path.join(root, '_secure', 'shared-worlds', 'index.json'), JSON.stringify({
        books: { 'shared-source': { owners: [profile.handle, 'somebody-else'] }, 'others-shared': { owners: ['elsewhere'] } },
    }));
    write(path.join(root, '_secure', 'shared-worlds', 'shared-source.json'), 'Synthetic secure entry payload, deliberately not JSON');
    const { writeHiddenLorebookBindings } = await import('../src/hidden-lorebook-bindings.js');
    writeHiddenLorebookBindings({ global: ['shared-source'] }, { rootDir: root });
    const settings = path.join(directories.root, 'settings.json');
    write(settings, JSON.stringify({ extension_settings: { worldInfoPresets: { presetList: [{ worldList: ['preset-source'] }] } } }));
    jsonl(path.join(directories.groupChats, 'chat.jsonl'), [
        { is_group_chat_header: true, chat_metadata: { world_info: 'chat-source' } },
        { mes: 'outside date range', send_date: '2020-10-01' },
    ]);
    const report = await buildAccountStatsReport(user, DST_DAY);
    assert.equal(report.totals.combined.messages, 0);
    assert.deepEqual(report.lorebooks, { total: 5, bound: 3, unbound: 2, complete: true });
    assert.doesNotMatch(JSON.stringify(report), /shared-source|owned-secure|entry payload|preset-source|chat-source/);
    assert.equal(fs.existsSync(path.join(root, '_templates')), false, 'report must not create template storage');

    write(settings, 'malformed synthetic configuration');
    const incomplete = await buildAccountStatsReport(user, ALL_TIME);
    assert.equal(incomplete.totals.combined.messages, 1);
    assert.deepEqual(incomplete.lorebooks, { total: 5, bound: null, unbound: null, complete: false });
});

test('streams both segments of a legacy split history without counting head files as chats', async t => {
    const user = setup(t, 'stats-split-user');
    const directory = path.join(user.directories.chats, 'Split card');
    const header = { chat_storage: { mode: 'split-tail', head_count: 1, tail_count: 1 } };
    jsonl(path.join(directory, 'legacy.jsonl'), [header, { mes: 'tail message', send_date: '2026-01-02' }]);
    jsonl(path.join(directory, 'legacy.head.jsonl'), [{ split_part: 'head' }, { mes: 'head message', send_date: '2026-01-01' }]);
    const report = await buildAccountStatsReport(user, ALL_TIME);
    assert.equal(report.totals.combined.messages, 2);
    assert.equal(report.totals.combined.activeChats, 1);
    assert.equal(report.completeness.chatsComplete, true);

    jsonl(path.join(directory, 'legacy.jsonl'), [{ chat_storage: { ...header.chat_storage, head_file: '../other.head.jsonl' } }, { mes: 'tail message' }]);
    const incomplete = await buildAccountStatsReport(user, ALL_TIME);
    assert.equal(incomplete.completeness.chatsComplete, false);
    assert.equal(incomplete.completeness.unreadableChats, 1);
    assert.equal(incomplete.lorebooks.unbound, null);
});

test('locates rejected records without including payloads and withholds lorebook classification', async t => {
    const user = setup(t, 'stats-record-user');
    const { root, chats, groupChats, worlds } = user.directories;
    const legacy = path.join(chats, 'Card', 'split.jsonl');
    const head = path.join(chats, 'Card', 'split.head.jsonl');
    const database = path.join(groupChats, 'legacy.sqlite');
    jsonl(legacy, [{ chat_storage: { mode: 'split-tail', head_count: 1, tail_count: 1 } }, { mes: '' }]);
    write(head, '{"split_part":"head"}\n\n{"mes":"legacy message"}\n{invalid synthetic payload\n{"mes":null}');
    const writer = sqlite(database, [{ chat_storage: { mode: 'split-tail' } }, { mes: 'legacy message' }]);
    writer.exec('INSERT INTO messages VALUES (2, NULL), (3, zeroblob(16777217))');
    writer.close();
    write(path.join(worlds, 'synthetic.json'), '{}');

    const diagnostics = [];
    const report = await buildAccountStatsReport(user, ALL_TIME, { onUnreadableRecord: entry => diagnostics.push(entry) });
    assert.equal(report.totals.combined.messages, 3);
    assert.deepEqual(report.completeness, {
        chatsComplete: false, unreadableDirectories: 0, unreadableChats: 0, unreadableRecords: 5, undatedMessages: 3,
    });
    assert.deepEqual(report.lorebooks, { total: 1, bound: null, unbound: null, complete: false });
    assert.deepEqual(diagnostics, [
        { chatPath: path.relative(root, head), format: 'jsonl', lineNumber: 4, reason: 'invalid-json' },
        { chatPath: path.relative(root, head), format: 'jsonl', lineNumber: 5, reason: 'missing-or-non-string-mes' },
        { chatPath: path.relative(root, database), format: 'sqlite', rowId: 1, orderIndex: 0, reason: 'split-tail-header-in-sqlite' },
        { chatPath: path.relative(root, database), format: 'sqlite', rowId: 3, orderIndex: 2, reason: 'missing-content' },
        { chatPath: path.relative(root, database), format: 'sqlite', rowId: 4, orderIndex: 3, reason: 'record-over-16-mib' },
    ]);
});

test('shares cooldown, preserves latest result, and fences abandoned or deleted jobs across connections', t => {
    const { root, profile, onCleanup } = setup(t, 'stats-queue-user');
    const file = path.join(root, 'queue.sqlite');
    const left = openAccountStatsStore(file);
    const right = openAccountStatsStore(file);
    onCleanup(() => { left.close(); right.close(); });
    const peer = { handle: 'peer', created: 456 };
    const now = Date.now();
    const first = left.accept(profile, ALL_TIME, now);
    assert.equal(first.accepted, true);
    assert.equal(right.accept(profile, DST_DAY, now).jobId, first.jobId);
    const job = left.claim(now);
    assert.equal(job.id, first.jobId);
    assert.equal(right.accept(peer, ALL_TIME, now + 1).accepted, true);
    assert.equal(right.claim(now + 1), null);
    const renewed = left.renew(job, now + 500);
    assert.equal(right.claim(renewed - 1), null);
    const reclaimed = right.claim(renewed);
    assert.equal(reclaimed.id, job.id);
    assert.notEqual(reclaimed.token, job.token);
    const result = { schemaVersion: 1, generatedAt: new Date(now).toISOString(), completeness: { chatsComplete: false } };
    assert.equal(left.finish(job, result, { now: renewed + 1 }), false);
    assert.equal(right.finish(reclaimed, result, { now: renewed + 1 }), true);
    assert.deepEqual(JSON.parse(left.report(profile)), result);
    assert.equal(left.report(peer), null);
    assert.equal(left.report({ ...profile, created: 789 }), undefined);

    const nextTime = first.nextEligibleAt;
    assert.equal(right.accept(profile, DST_DAY, nextTime - 1).accepted, false);
    const peerJob = left.claim(nextTime);
    assert.equal(peerJob.handle, peer.handle);
    left.finish(peerJob, null, { now: nextTime + 1 });
    const next = right.accept(profile, DST_DAY, nextTime);
    assert.equal(next.accepted, true);
    const nextJob = right.claim(nextTime + 1);
    assert.equal(nextJob.id, next.jobId);
    right.finish(nextJob, null, { now: nextTime + 2 });
    assert.equal(left.status(profile).state, 'failed');
    assert.deepEqual(JSON.parse(left.report(profile)), result);

    left.accept(profile, ALL_TIME, next.nextEligibleAt);
    const deleted = left.claim(next.nextEligibleAt);
    right.clear(profile.handle);
    assert.equal(left.renew(deleted, next.nextEligibleAt + 1), null);
    left.finish(deleted, result, { now: next.nextEligibleAt + 2 });
    assert.equal(right.status(profile).state, 'idle');
    assert.equal(right.report(profile), undefined);
});

test('runs a real background scan and serves only the authenticated account’s persisted download', async t => {
    const user = setup(t, 'stats-http-user');
    const warn = t.mock.method(console, 'warn', () => {});
    jsonl(path.join(user.directories.chats, 'Card', 'http.jsonl'), [
        { chat_metadata: {} },
        { mes: 'example text', is_user: true, send_date: '2026-11-01' },
        ...Array(23).fill({ extra: { display_text: 'synthetic display text' } }),
    ]);
    const app = express();
    app.use(express.json(), (req, _res, next) => {
        if (req.headers['x-test-user']) {
            req.user = { profile: { ...user.profile, handle: req.headers['x-test-user'] } };
        }
        next();
    });
    app.use(router);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = { 'x-test-user': user.profile.handle, 'Content-Type': 'application/json' };
    try {
        assert.equal((await fetch(`${base}/status`)).status, 401);
        const submit = options => fetch(base, { method: 'POST', headers, body: JSON.stringify(options) });
        assert.equal((await submit({ ...DST_DAY, endDate: null })).status, 400);
        const responses = await Promise.all([submit(ALL_TIME), submit({ ...DST_DAY, handle: 'peer' })]);
        assert.deepEqual(responses.map(res => res.status).sort(), [202, 429]);
        const statuses = await Promise.all(responses.map(res => res.json()));
        assert.equal(statuses[0].jobId, statuses[1].jobId);

        let state;
        for (let attempt = 0; attempt < 80; attempt++) {
            state = await (await fetch(`${base}/status`, { headers })).json();
            if (state.state === 'completed' || state.state === 'failed') break;
            await setTimeout(125);
        }
        assert.equal(state.state, 'completed');
        const download = await fetch(`${base}/download`, { headers });
        assert.equal(download.status, 200);
        assert.equal(download.headers.get('cache-control'), 'no-store');
        assert.match(download.headers.get('content-disposition'), /aikobots-stats\.json/);
        const report = await download.json();
        assert.equal(report.totals.combined.userWords, 2);
        assert.equal(report.completeness.unreadableRecords, 23);
        const diagnostics = warn.mock.calls.filter(call => call.arguments[0] === '[Account Stats] Unreadable record');
        assert.equal(diagnostics.length, 20);
        assert.deepEqual(JSON.parse(diagnostics[0].arguments[1]), {
            handle: user.profile.handle, jobId: state.jobId, chatPath: path.join('chats', 'Card', 'http.jsonl'),
            format: 'jsonl', lineNumber: 3, reason: 'missing-or-non-string-mes',
        });
        const summaries = warn.mock.calls.filter(call => call.arguments[0] === '[Account Stats] Additional unreadable records');
        assert.deepEqual(summaries.map(call => JSON.parse(call.arguments[1])), [
            { handle: user.profile.handle, jobId: state.jobId, suppressed: 3 },
        ]);
        assert.equal((await fetch(`${base}/download`, { headers: { 'x-test-user': 'peer' } })).status, 404);
        assert.equal((await submit(ALL_TIME)).status, 429);
        assert.equal((await fetch(`${base}/download`, { headers })).status, 200);
    } finally {
        await stopAccountStatsWorker();
        await new Promise(resolve => server.close(resolve));
    }
});
