import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { rankStats, statsRankings } from '../public/scripts/account-stats-rankings.js';
import { validateStatsReport, createStatsFormatters } from '../public/scripts/account-stats-presentation.js';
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
    assert.deepEqual(report.records.chats.map(chat => chat.messages), [3, 3, 3]);
    assert.equal(report.records.combined.days['2026-11-01'].messages, 6);
    assert.equal(report.records.combined.days['2026-11-01'].userWords, 2);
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
    profile.admin = false;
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

test('admins skip the report cooldown across workers but cannot duplicate pending scans', t => {
    const { root, profile, onCleanup } = setup(t, 'stats-admin');
    const file = path.join(root, 'queue.sqlite');
    const left = openAccountStatsStore(file);
    const right = openAccountStatsStore(file);
    onCleanup(() => { left.close(); right.close(); });
    const now = Date.now();
    assert.equal(left.accept(profile, ALL_TIME, now).nextEligibleAt, null);
    assert.equal(right.accept(profile, DST_DAY, now).accepted, false);
    const job = left.claim(now);
    assert.equal(right.accept(profile, DST_DAY, now).accepted, false);
    left.finish(job, { generatedAt: new Date(now).toISOString() }, { now });
    assert.equal(right.status(profile).nextEligibleAt, null);
    assert.equal(right.accept({ ...profile, admin: false }, DST_DAY, now).accepted, false);
    assert.equal(right.accept(profile, DST_DAY, now).accepted, true);
});

test('runs a real background scan and serves only the authenticated account’s persisted download', async t => {
    const user = setup(t, 'stats-http-user');
    user.profile.admin = false;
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
        assert.equal((await submit({ ...ALL_TIME, admin: true })).status, 429);
        assert.equal((await fetch(`${base}/download`, { headers })).status, 200);
    } finally {
        await stopAccountStatsWorker();
        await new Promise(resolve => server.close(resolve));
    }
});

test('top words retain 40 per scope with the original lexical tie-break and totals', async t => {
    const user = setup(t, 'stats-top-words');
    const words = Array.from({ length: 42 }, (_, i) => 'bloom' + (i < 26 ? 'a' : 'b') + String.fromCharCode(97 + i % 26));
    const turn = { is_user: true, send_date: '2026-11-01', mes: words.toReversed().join(' ') };
    jsonl(path.join(user.directories.chats, 'Card', 'one.jsonl'), [{}, turn]);
    jsonl(path.join(user.directories.groupChats, 'two.jsonl'), [{}, { ...turn, mes: 'violet violet' }]);
    const report = await buildAccountStatsReport(user, DST_DAY);
    const { combined, individual, group } = report.records;
    assert.equal(report.totals.combined.userWords, 44);
    assert.deepEqual(individual.topWords, words.slice(0, 40).map(word => ({ word, count: 1 })));
    assert.deepEqual(group.topWords, [{ word: 'violet', count: 2 }]);
    assert.deepEqual(combined.topWords, [...group.topWords, ...individual.topWords.slice(0, 39)]);
    assert.deepEqual(combined.favorite, combined.topWords[0]);
    assert.equal(validateStatsReport(report), true);
    delete individual.topWords;
    assert.equal(validateStatsReport(report), true);
    combined.topWords.push(group.favorite);
    assert.equal(validateStatsReport(report), false);
});

test('English favorites skip contractions and common verbs but keep fillers and roleplay words', async t => {
    const user = setup(t, 'stats-word-filter');
    const excluded = "I'm I’ve don't didn’t can't won’t it's you’re that's we'd she'll let’s get got go going come want know think see look feel say went thought felt";
    const turn = { is_user: true, send_date: '2026-11-01', mes: excluded };
    jsonl(path.join(user.directories.chats, 'Card', 'one.jsonl'), [{}, turn]);
    jsonl(path.join(user.directories.groupChats, 'two.jsonl'), [{}, { ...turn, mes: 'really really eyes' }]);
    const { records, totals } = await buildAccountStatsReport(user, DST_DAY);
    assert.equal(records.individual.favorite, null);
    assert.deepEqual(records.individual.topWords, []);
    assert.deepEqual(records.combined.favorite, { word: 'really', count: 2 });
    assert.equal(totals.combined.userWords, excluded.split(' ').length + 3);
    jsonl(path.join(user.directories.groupChats, 'two.jsonl'), [{}, { ...turn, mes: 'eyes eyes really' }]);
    assert.deepEqual((await buildAccountStatsReport(user, DST_DAY)).records.group.favorite, { word: 'eyes', count: 2 });
});

test('favorite words exclude saved names, historical speakers and fallback character labels across scopes', async t => {
    const user = setup(t, 'stats-word-names');
    write(path.join(user.directories.root, 'personas.json'), JSON.stringify({ personas: { 'one.png': { name: 'Mae Rose' } } }));
    const turn = { is_user: true, send_date: '2026-11-01', mes: "MAE rose Iris's iris Clover clover bluebell" };
    jsonl(path.join(user.directories.chats, 'Clover', 'one.jsonl'), [{}, turn]);
    jsonl(path.join(user.directories.groupChats, 'two.jsonl'), [{}, { ...turn, name: 'Iris', mes: 'Rose rose' }]);
    const { records, totals } = await buildAccountStatsReport(user, DST_DAY);
    assert.deepEqual(records.combined.favorite, { word: 'bluebell', count: 1 });
    assert.deepEqual(records.combined.topWords, [records.combined.favorite]);
    assert.deepEqual(records.individual.favorite, records.combined.favorite);
    assert.equal(records.group.favorite, null);
    assert.equal(totals.combined.userWords, 9);
});

test('attributes replies across split boundaries and stops at unknown turns, without disclosing message or avatar data', async t => {
    const user = setup(t, 'stats-personas');
    const directory = path.join(user.directories.chats, 'Card');
    write(path.join(user.directories.root, 'personas.json'), JSON.stringify({ personas: {
        'one.png': { name: 'A' }, 'two.png': { name: 'B' }, 'three.png': { name: 'C' },
    } }));
    const turn = (file, time) => ({ mes: 'The violet violet', is_user: true, is_system: true,
        send_date: '2026-11-01T' + time, force_avatar: '/thumbnail?type=persona&file=' + file + '.png' });
    const reply = model => ({ mes: 'private reply', send_date: '2026-11-01', extra: { model, api: 'private-provider' } });
    jsonl(path.join(directory, 'private.head.jsonl'), [
        { split_part: 'head' }, reply('private-model'), { ...turn('one', '19:00'), send_date: '2025-01-01' },
    ]);
    jsonl(path.join(directory, 'private.jsonl'), [
        { chat_storage: { mode: 'split-tail' } }, reply('anthropic/claude-3.5-sonnet'),
        { ...turn('two', '23:00'), force_avatar: 'User%20Avatars/two.png' }, reply('claude-4'),
        turn('missing', '00:00'), reply('gpt-4o'), turn('one', '01:59'), reply('google/gemini-2.5-pro'),
        { ...turn('three', '10:30'), send_date: '2026-11-01' }, { ...reply('gpt-5'), send_date: '2026-12-01' },
    ]);
    const report = await buildAccountStatsReport(user, DST_DAY);
    assert.ok(validateStatsReport(report));
    const { combined, chats } = report.records;
    assert.equal(chats[0].first, '2025-01-01');
    assert.equal(chats[0].last, '2026-12-01');
    assert.equal(chats[0].userWords, 12);
    assert.deepEqual(combined.personas.map(p => Object.values(p.pairs)[0].messages).sort(), [1, 2, 3]);
    assert.deepEqual(combined.favorite, { word: 'violet', count: 8 });
    assert.deepEqual(combined.models, { Claude: 2, GPT: 1, Gemini: 1 });
    assert.deepEqual(combined.peak, { start: 1380, count: 3 });
    assert.doesNotMatch(JSON.stringify(report), /private|one\.png|two\.png|The violet|claude-3/);
    const lists = statsRankings(report, 'combined', createStatsFormatters('en'));
    assert.deepEqual(lists.filter(l => l.title.startsWith('Pairings')).map(l => l.rows[0].amount), [7, 3]);
    assert.equal(lists.find(l => l.title === 'Longest-running chats').rows[0].amount, 699);
    assert.equal(lists.find(l => l.title === 'Busiest weekday').rows[0].label, 'Sunday');
    assert.ok(!lists.some(l => l.title === 'Best seven days'));
    combined.personas.pop();
    assert.equal(statsRankings(report, 'combined', createStatsFormatters('en')).some(l => l.title.startsWith('Pairings')), false);
    combined.peak.start = 1440;
    assert.equal(validateStatsReport(report), false);
});

test('keeps inherited chat lengths separate from hidden, deduplicated account records', async t => {
    const user = setup(t, 'stats-branch');
    const directory = path.join(user.directories.chats, 'Synthetic');
    const rows = Array.from({ length: 1200 }, (_, i) => ({
        mes: 'word', is_system: true, is_user: true, aikobots_message_uuid: String(i), send_date: '2026-11-01',
    }));
    jsonl(path.join(directory, 'original.jsonl'), rows.slice(0, 1000));
    jsonl(path.join(directory, 'branch.jsonl'), rows);
    const report = await buildAccountStatsReport(user, ALL_TIME);
    assert.equal(report.totals.combined.messages, 1200);
    assert.deepEqual(report.records.chats.map(c => c.words), [1200, 1000]);
    assert.equal(report.records.combined.peak, null);
    assert.equal(report.records.combined.user[0].count, 1200);
});

test('competition ranks retain ties and Muse includes eligible below-average characters', () => {
    const ranks = values => rankStats(values.map(value => ({ value })), row => row.value).map(r => r.rank);
    assert.deepEqual(ranks([4, 3, 2, 1, 2]), [1, 2, 3, 3]);
    assert.deepEqual(ranks([4, 3, 3, 2]), [1, 2, 2]);
    const report = JSON.parse(fs.readFileSync(new URL('./fixtures/wrapped-synthetic-reference.json', import.meta.url)));
    report.characters = [9, 10, 20].map((userMessages, i) => ({
        ...report.characters[i], individual: { ...report.characters[i].individual, userMessages, userWords: 100 },
    }));
    const lists = statsRankings(report, 'individual', createStatsFormatters('en'));
    assert.deepEqual(lists.find(l => l.title === 'The Muse').rows.map(r => r.amount), [10, 5]);
});

test('filters common words in supported languages and keeps user activity separate across scopes', async t => {
    const user = setup(t, 'stats-language');
    write(path.join(user.directories.root, 'personas.json'), JSON.stringify({ personas: { 'test.png': { name: 'A' } } }));
    const turn = { is_user: true, send_date: '2026-11-01T07:30:00Z', force_avatar: '/thumbnail?type=persona&file=test.png' };
    jsonl(path.join(user.directories.groupChats, 'group.jsonl'), [
        { ...turn, mes: 'Violet Violet', send_date: '2026-11-01T08:30:00Z' },
        { mes: 'other', original_avatar: 'Somebody.png', extra: { model: 'custom-private' } },
    ]);
    for (const [locale, common] of Object.entries({ en: 'the', de: 'der', fr: 'les', ja: 'の', pt: 'que', ru: 'это' })) {
        jsonl(path.join(user.directories.chats, 'Card', 'one.jsonl'), [{ ...turn, mes: [common, common, common, 'Lilac'].join(' ') }]);
        const { records } = await buildAccountStatsReport(user, { ...ALL_TIME, locale });
        assert.deepEqual(records.individual.favorite, { word: 'lilac', count: 1 });
        assert.equal(records.combined.favorite.word, 'violet');
        assert.equal(records.combined.peak.count, 2);
        assert.equal(records.group.personas[0].messages, 1);
        assert.deepEqual(records.group.personas[0].pairs, {});
        assert.deepEqual(records.group.models, {});
    }
});

test('only one of ten independent statistics connections can hold a scan lease', t => {
    const user = setup(t, 'stats-lease');
    const stores = Array.from({ length: 10 }, () => openAccountStatsStore(path.join(user.root, 'shared.sqlite')));
    user.onCleanup(() => stores.forEach(store => store.close()));
    const now = Date.now();
    const requests = stores.map(store => store.accept(user.profile, ALL_TIME, now));
    assert.equal(new Set(requests.map(request => request.jobId)).size, 1);
    assert.equal(stores.map(store => store.claim(now)).filter(Boolean).length, 1);
});

test('writing records use calendar windows, active user days and bounded report dates', () => {
    const report = JSON.parse(fs.readFileSync(new URL('./fixtures/wrapped-synthetic-reference.json', import.meta.url)));
    report.range.startDate = '2026-11-01';
    report.range.endDate = '2026-11-30';
    const days = {
        '2026-11-01': { userMessages: 2, userWords: 1000, messages: 3 },
        '2026-11-02': { userMessages: 1, userWords: 200, messages: 2 },
        '2026-11-03': { userMessages: 0, userWords: 0, messages: 12 },
        '2026-11-12': { userMessages: 1, userWords: 1100, messages: 1 },
    };
    report.records = { chats: [], combined: { days, models: {}, user: [], replies: [], personas: [] } };
    const format = createStatsFormatters('en');
    const lists = statsRankings(report, 'combined', format);
    const rows = title => lists.find(list => list.title === title).rows;
    assert.deepEqual(rows('Best seven days'), [{ amount: 1200, label: format.range('2026-11-01', '2026-11-07') }]);
    assert.equal(rows('Busiest day')[0].amount, 12);
    assert.equal(rows('Busiest weekday')[0].amount, 2);
    assert.deepEqual(rows('Your writing').map(row => row.amount), [2, 2, 1, 650, 1000]);
});
