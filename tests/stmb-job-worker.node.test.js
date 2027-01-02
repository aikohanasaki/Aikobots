import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import https from 'node:https';
import { Writable } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { keyToEnv, setConfigFilePath } from '../src/util.js';
import { fingerprintStmbSource } from '../public/scripts/stmb-source.js';
import { stableHashString } from '../public/scripts/hashing.js';
import { fingerprintLorebookEntry, migrateLorebookSummarySchema } from '../public/scripts/stmb-summary.js';
import { hashRegenerationEntry } from '../public/scripts/stmb-regeneration.js';
import { buildSidePromptHistoryRequest } from '../public/scripts/stmb-sideprompt-history.js';
import { snapshotTopicalSourceEntries } from '../public/scripts/stmb-clip-prompt.js';
import { readChatMessageSearch } from '../src/chat-message-search.js';
import { snapshotCombineSource } from '../public/scripts/stmb-combine-clips-policy.js';

setConfigFilePath(path.resolve('config.yaml'));
const { getBackgroundUser, initUserStorage } = await import('../src/users.js');
const { activeSessionStore } = await import('../src/active-session-store.js');
const { handleStmbJobs, runStmbJob } = await import('../src/stmb-job-worker.js');
const { saveClipJob } = await import('../src/stmb-clip-jobs.js');
const { claimStmbJob, readStmbJob } = await import('../src/stmb-job-store.js');
const { closeGenerationJobStore, openStmbJobDatabase, createGenerationJob, claimScheduledGenerationJob, finishGenerationJob } = await import('../src/generation-job-store.js');
const { SECRET_KEYS, writeSecret } = await import('../src/endpoints/secrets.js');
const { loadDb, setMessages, getChatHeader } = await import('../src/sqlite-manager.js');
const { createUserLorebookForManagement, deleteLorebookForManagement, getLorebookForManagement } = await import('../src/lorebook-repository.js');
const { resolveCharacterChatFilePath } = await import('../src/chat-paths.js');

test('a released tab can leave a job running and another tab can approve the original draft', async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stmb-workflow-'));
    globalThis.DATA_ROOT = root;
    await initUserStorage(root);
    const user = await getBackgroundUser('default-user');
    const tab = randomUUID();
    const headers = { 'x-tab-session-id': tab };
    const chatRef = { type: 'character', avatarUrl: 'Test.png', fileName: 'Source' };
    const file = resolveCharacterChatFilePath(user.directories.chats, chatRef.avatarUrl, chatRef.fileName).replace(/\.jsonl$/, '.sqlite');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.mkdirSync(user.directories.worlds, { recursive: true });
    const db = await loadDb(file);
    t.after(() => {
        db.close();
        closeGenerationJobStore();
        fs.rmSync(root, { recursive: true, force: true });
    });
    const uuid = randomUUID();
    const message = { name: 'Synthetic', mes: 'A fictional exchange.', aikobots_message_uuid: uuid };
    setMessages(db, [{ chat_revision: 1, chat_metadata: {} }, message]);
    await createUserLorebookForManagement(user, 'Test', { entries: {} });
    await activeSessionStore.takeOver(user.profile.handle, tab);
    const id = randomUUID();
    const body = {
        id, scene: { chatRef, chatId: 'Source' }, range: { sceneStart: 0, sceneEnd: 0 },
        operation: { startUuid: uuid, endUuid: uuid, fingerprint: fingerprintStmbSource([message]) },
        profile: { name: 'Test', promptText: 'Summarize.' }, provider: { model: 'test', chat_completion_source: 'openai', max_tokens: 100 },
        lorebookName: 'Test', summaryCount: 0, preview: true,
    };
    await handleStmbJobs({ user, headers, body }, 'submit');
    await activeSessionStore.release(user.profile.handle, tab);
    const memory = { title: 'Test', content: 'Draft', keywords: ['test'] };
    await runStmbJob(claimStmbJob(), async () => memory);
    assert.equal(readStmbJob(user.profile, id).state, 'awaiting_approval');
    closeGenerationJobStore();
    headers['x-tab-session-id'] = randomUUID();
    await activeSessionStore.takeOver(user.profile.handle, headers['x-tab-session-id']);
    const review = await handleStmbJobs({ user, headers, body: { id } }, 'get');
    assert.deepEqual(review.memory, memory);
    await handleStmbJobs({ user, headers, body: { id, action: 'approve', actionId: randomUUID(), version: review.version } }, 'action');
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, id).state, 'completed');
    assert.equal(getChatHeader(db).chat_revision, 2);
    assert.equal(Object.keys(getLorebookForManagement(user, 'Test', false, 'user').data.entries).length, 1);
    const clips = [{ uid: 1, comment: 'A [STMB Clip]', content: 'First' }, { uid: 2, comment: 'B [STMB Clip]', content: 'Second' }];
    await createUserLorebookForManagement(user, 'Clips', { entries: { 1: clips[0], 2: clips[1] } });
    const compaction = { type: 'compaction', scene: body.scene, lorebookName: 'Clips', provider: body.provider,
        uid: 1, entryKind: 'clip', template: '{{ENTRY_CONTENT}}', expectedContentHash: stableHashString('First') };
    await t.test('expiry cannot admit another generation before the provider transport stops', async subtest => {
        const limit = keyToEnv('generationJobs.maxConcurrentGlobal');
        const previous = process.env[limit];
        process.env[limit] = '1';
        subtest.after(() => {
            if (previous === undefined) delete process.env[limit];
            else process.env[limit] = previous;
        });
        subtest.mock.timers.enable({ apis: ['setInterval'] });
        const started = Promise.withResolvers();
        const abort = subtest.mock.fn();
        subtest.mock.method(https, 'request', () => {
            started.resolve();
            return Object.assign(new Writable({ write(_chunk, _encoding, done) { done(); } }), { abort });
        });
        writeSecret(user.directories, SECRET_KEYS.OPENAI, 'synthetic-only');
        const id = randomUUID();
        await handleStmbJobs({ user, headers, body: { id, ...compaction } }, 'submit');
        const running = runStmbJob(claimStmbJob());
        await Promise.race([started.promise, running]);
        assert.equal(readStmbJob(user.profile, id).state, 'generating');
        const next = randomUUID();
        createGenerationJob({ id: next, userHandle: 'other', requestFingerprint: 'test' });
        const tryStart = () => claimScheduledGenerationJob(next, 'other', { maxConcurrentGlobal: 1 }).claimed;
        try {
            assert.equal(tryStart(), false);
            openStmbJobDatabase().prepare('UPDATE stmb_jobs SET lease_until = 0 WHERE id = ?').run(id);
            assert.equal(tryStart(), false);
            const code = `globalThis.DATA_ROOT = process.env.STMB_TEST_ROOT;
                const { claimStmbJob } = await import('./src/stmb-job-store.js');
                const { claimScheduledGenerationJob } = await import('./src/generation-job-store.js');
                claimStmbJob();
                process.stdout.write(String(claimScheduledGenerationJob(process.argv[1], 'other', { maxConcurrentGlobal: 1 }).claimed));`;
            const peer = await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', code, next], {
                env: { ...process.env, STMB_TEST_ROOT: root },
            });
            assert.equal(peer.stdout, 'false');
            assert.equal(abort.mock.callCount(), 0);
            assert.equal(tryStart(), false);
        } finally {
            subtest.mock.timers.tick(5000);
            await running;
        }
        assert.equal(abort.mock.callCount(), 1);
        assert.equal(tryStart(), true);
        finishGenerationJob(next, 'other', 'completed');
        const interrupted = readStmbJob(user.profile, id);
        assert.equal(interrupted.state, 'needs_review');
        await handleStmbJobs({ user, headers, body: { id, version: interrupted.version, action: 'cancel', actionId: randomUUID() } }, 'action');
        await runStmbJob(claimStmbJob());
    });
    await t.test('an aborted provider keeps its slot through delayed settlement and retry', async subtest => {
        subtest.mock.timers.enable({ apis: ['setInterval'] });
        const id = randomUUID();
        await handleStmbJobs({ user, headers, body: { id, ...compaction } }, 'submit');
        const started = Promise.withResolvers();
        const settled = Promise.withResolvers();
        const running = runStmbJob(claimStmbJob(), async (_user, _input, _scene, _book, signal) => {
            started.resolve(signal);
            await settled.promise;
            return { content: 'Late result' };
        });
        const act = action => handleStmbJobs({ user, headers, body: { id, version: readStmbJob(user.profile, id).version,
            action, actionId: randomUUID() } }, 'action');
        const next = randomUUID();
        const tryStart = () => claimScheduledGenerationJob(next, 'other', { maxConcurrentGlobal: 1 }).claimed;
        try {
            const signal = await Promise.race([started.promise, running]);
            createGenerationJob({ id: next, userHandle: 'other', requestFingerprint: 'test' });
            openStmbJobDatabase().prepare('UPDATE stmb_jobs SET lease_until = 0 WHERE id = ?').run(id);
            subtest.mock.timers.tick(5000);
            assert.equal(signal.aborted, true);
            assert.equal(claimStmbJob(), null);
            await act('retry');
            assert.equal(claimStmbJob(), null);
            assert.equal(tryStart(), false);
        } finally {
            settled.resolve();
            await running;
        }
        assert.equal(tryStart(), true);
        finishGenerationJob(next, 'other', 'completed');
        assert.equal(readStmbJob(user.profile, id).state, 'queued');
        assert.equal(readStmbJob(user.profile, id).draft, null);
        await act('cancel');
        await runStmbJob(claimStmbJob());
    });
    const runClip = async (type, data, content) => {
        const id = randomUUID();
        await handleStmbJobs({ user, headers, body: { id, type, scene: body.scene, lorebookName: 'Clips', provider: body.provider, ...data } }, 'submit');
        await runStmbJob(claimStmbJob(), async () => ({ content, disableOriginals: true }));
        closeGenerationJobStore();
        const preview = await handleStmbJobs({ user, headers, body: { id } }, 'get');
        assert.equal(preview.draft.content, content);
        await handleStmbJobs({ user, headers, body: { id, version: preview.version, actionId: randomUUID(), action: 'draft',
            memory: { content: 'Edited draft', disableOriginals: true } } }, 'action');
        closeGenerationJobStore();
        const review = await handleStmbJobs({ user, headers, body: { id } }, 'get');
        assert.equal(review.draft.content, 'Edited draft');
        review.draft.content = content;
        await handleStmbJobs({ user, headers, body: { id, action: 'approve', actionId: randomUUID(), version: review.version, memory: review.draft } }, 'action');
        await runStmbJob(claimStmbJob());
        assert.equal(readStmbJob(user.profile, id).state, 'completed');
        return getLorebookForManagement(user, 'Clips', false, 'user').data.entries;
    };
    const compacted = await runClip('compaction', {
        uid: 1, entryKind: 'clip', template: '{{ENTRY_CONTENT}}', expectedContentHash: stableHashString('First'),
    }, 'Short');
    assert.equal(compacted[1].content, 'Short');
    const combined = await runClip('combineClips', {
        template: '{{SOURCE_CLIPS}}', combined: { title: 'Together', format: '{{CONTENT}}', entrySettings: { enabled: false },
            sources: Object.values(compacted).map(entry => ({ uid: String(entry.uid), hash: stableHashString(JSON.stringify(snapshotCombineSource(entry))) })) },
    }, 'Both');
    assert.equal(combined[1].disable, true);
    assert.equal(combined[2].disable, true);
    assert.equal(combined[0].content, 'Both');
    const selected = await readChatMessageSearch(user.directories, { chatRef, query: 'fictional' });
    const sources = snapshotTopicalSourceEntries(Object.values(getLorebookForManagement(user, 'Test', false, 'user').data.entries));
    const topical = {
        id: randomUUID(), type: 'topicalClip', mode: 'create', topic: 'Topic', title: 'About Topic', keywords: ['Topic'],
        template: '{{SOURCE_MEMORIES}} {{SOURCE_MESSAGES}}', format: '{{CONTENT}}', scene: body.scene, provider: body.provider,
        lorebookName: 'Test', sources, sourceSnapshot: sources, preview: false,
        messageSource: { mode: 'selection', chat_id: 'Source', revision: selected.revision,
            message_hashes: selected.matches.map(({ index, uuid, hash }) => ({ id: index, uuid, hash })) },
    };
    await handleStmbJobs({ user, headers, body: topical }, 'submit');
    await runStmbJob(claimStmbJob(), async (_user, input, scene) => {
        assert.equal(scene.messages.length, 1);
        assert.equal(JSON.stringify(input).includes('fictional'), false);
        return { content: 'Summary' };
    });
    assert.equal(readStmbJob(user.profile, topical.id).state, 'saving');
    closeGenerationJobStore();
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, topical.id).state, 'completed');
    const saved = Object.values(getLorebookForManagement(user, 'Test', false, 'user').data.entries).find(entry => entry.comment === 'About Topic [STMB Clip]');
    assert.equal(saved.content, 'Summary');
    assert.deepEqual(saved.data.extensions.aikobots.topical_clip.last_source_snapshot, sources);
    assert.deepEqual(saved.data.extensions.aikobots.topical_clip.last_message_source.message_hashes, topical.messageSource.message_hashes);
    const title = 'Tracker (STMB SidePrompt)';
    const history = buildSidePromptHistoryRequest({ key: 'tracker', settings: { saveAllVersions: true } },
        { moduleSettings: { sidePromptVersioningEnabled: true } }, body.scene, 'Tracker', [title]);
    const sidePrompt = { ...body, id: randomUUID(), type: 'sidePrompt', sidePrompt: {
        title, history, runtimeMacros: {}, responseFormat: '', placement: { defaults: {}, entryOverrides: {} },
    } };
    await handleStmbJobs({ user, headers, body: sidePrompt }, 'submit');
    await runStmbJob(claimStmbJob(), async () => ({ content: 'Tracker output' }));
    closeGenerationJobStore();
    const preview = await handleStmbJobs({ user, headers, body: { id: sidePrompt.id } }, 'get');
    assert.equal(preview.title, title);
    assert.equal(preview.content, 'Tracker output');
    await handleStmbJobs({ user, headers, body: { id: sidePrompt.id, action: 'approve', version: preview.version, actionId: randomUUID(),
        memory: { title, content: 'Edited tracker' } } }, 'action');
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, sidePrompt.id).state, 'completed');
    const tracker = Object.values(getLorebookForManagement(user, 'Test', false, 'user').data.entries).find(entry => entry.STMB_sidePromptHistory);
    assert.equal(tracker.content, 'Edited tracker');
    assert.equal(tracker.STMB_sidePromptHistory.sequence, 1);
    assert.equal(tracker.STMB_sidePromptRegeneration.sceneEndUuid, uuid);
    assert.equal(tracker.STMB_sp_tracker_lastMsgId, 0);
    const original = Object.values(getLorebookForManagement(user, 'Test', false, 'user').data.entries).find(entry => entry.stmemorybooks);
    const regeneration = { ...body, type: 'regeneration', id: randomUUID(), uid: String(original.uid),
        expectedTargetHash: hashRegenerationEntry(original), expectedChatRevision: 2 };
    await handleStmbJobs({ user, headers, body: regeneration }, 'submit');
    await runStmbJob(claimStmbJob(), async () => ({ ...memory, content: 'Regenerated' }));
    closeGenerationJobStore();
    const reviewRegeneration = await handleStmbJobs({ user, headers, body: { id: regeneration.id } }, 'get');
    assert.equal(reviewRegeneration.entry.uid, original.uid);
    await handleStmbJobs({ user, headers, body: { id: regeneration.id, action: 'approve', version: reviewRegeneration.version,
        actionId: randomUUID(), memory: { ...reviewRegeneration.memory, title: original.comment } } }, 'action');
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, regeneration.id).state, 'completed');
    assert.equal(getLorebookForManagement(user, 'Test', false, 'user').data.entries[original.uid].content, 'Regenerated');
    const book = { entries: {
        0: { uid: 0, comment: '[001] - First', content: 'First', stmemorybooks: true, key: ['one'] },
        1: { uid: 1, comment: '[002] - Second', content: 'Second', stmemorybooks: true, key: ['two'] },
    } };
    migrateLorebookSummarySchema(book);
    await createUserLorebookForManagement(user, 'Summary', book);
    const summary = { id: randomUUID(), type: 'consolidation', lorebookName: 'Summary', provider: body.provider, scene: body.scene,
        preview: true, summary: { targetTier: 1, titleFormat: '[000] - {{title}}', promptText: 'Summarize.', maxItemsPerPass: 1,
            maxPasses: 2, requiredMin: 1, tokenTarget: 5000, disableOriginals: true,
            sources: Object.values(book.entries).map(entry => ({ uid: entry.uid, hash: stableHashString(fingerprintLorebookEntry(entry)) })) } };
    await handleStmbJobs({ user, headers, body: summary }, 'submit');
    const pass = async () => ({ choices: [{ message: { content: JSON.stringify({
        summaries: [{ title: 'Summary', summary: 'Summary text', keywords: ['summary'], member_ids: ['001'] }],
    }) } }] });
    await runStmbJob(claimStmbJob(), undefined, pass);
    assert.equal(readStmbJob(user.profile, summary.id).state, 'queued');
    closeGenerationJobStore();
    await runStmbJob(claimStmbJob(), undefined, pass);
    const approval = await handleStmbJobs({ user, headers, body: { id: summary.id } }, 'get');
    assert.equal(approval.summaryCandidates.length, 2);
    await handleStmbJobs({ user, headers, body: { id: summary.id, action: 'approve', version: approval.version, actionId: randomUUID(),
        memory: { acceptedCandidates: approval.summaryCandidates, rejectedCandidates: [] } } }, 'action');
    const save = claimStmbJob();
    await runStmbJob(save);
    assert.equal(readStmbJob(user.profile, summary.id).state, 'completed');
    const summaries = getLorebookForManagement(user, 'Summary', false, 'user').data.entries;
    assert.equal(Object.keys(summaries).length, 4);
    assert.equal(summaries[0].disable, true);
    assert.equal(summaries[1].disable, true);
    await createUserLorebookForManagement(user, 'Narrator', { entries: {} });
    await createUserLorebookForManagement(user, 'Member', { entries: {} });
    const narrator = { ...body, id: randomUUID(), lorebookName: 'Narrator', allowOverlap: true, preview: false,
        routing: { mode: 'narrator', characterFilterNames: [], participantIds: ['member'], presentCharacterNames: ['Member'],
            targets: [{ lorebookName: 'Member', characterFilterNames: [], narratorOwnerIds: ['member'], characterName: 'Member' }] } };
    const followUp = { ...sidePrompt, id: randomUUID(), lorebookName: 'Narrator', preview: false,
        sidePrompt: { ...sidePrompt.sidePrompt, afterMemory: true } };
    await handleStmbJobs({ user, headers, body: { steps: [narrator, followUp] } }, 'submit');
    await runStmbJob(claimStmbJob(), async () => memory);
    closeGenerationJobStore();
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, narrator.id).state, 'completed');
    const member = Object.values(getLorebookForManagement(user, 'Member', false, 'user').data.entries)[0];
    assert.deepEqual(member.STMB_narratorOwnerIds, ['member']);
    await runStmbJob(claimStmbJob(), async () => ({ content: 'Follow-up' }));
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, followUp.id).state, 'completed');
    const followUpEntry = Object.values(getLorebookForManagement(user, 'Narrator', false, 'user').data.entries).find(entry => entry.STMB_sidePromptHistory);
    assert.equal(followUpEntry.content, 'Follow-up');
    assert.equal(followUpEntry.STMB_sp_tracker_lastMsgId, undefined);
    const reviewEntries = Object.fromEntries(Array.from({ length: 6 }, (_, uid) => [uid, {
        uid, comment: `Clip ${uid} [STMB Clip]`, content: 'Existing',
    }]));
    await createUserLorebookForManagement(user, 'Assistance', { entries: reviewEntries });
    const assistance = { ...body, id: randomUUID(), type: 'memoryAssistance', lorebookName: 'Assistance',
        assistance: { mode: 'update', threshold: 50000, topicPrompt: '' } };
    await handleStmbJobs({ user, headers, body: assistance }, 'submit');
    await runStmbJob(claimStmbJob());
    closeGenerationJobStore();
    const choice = await handleStmbJobs({ user, headers, body: { id: assistance.id } }, 'get');
    assert.equal(choice.records.length, 6);
    await handleStmbJobs({ user, headers, body: { id: assistance.id, version: choice.version, actionId: randomUUID(),
        action: 'approve', memory: { selectedUids: ['0'] } } }, 'action');
    const suggest = async () => ({ choices: [{ message: { content: '{"0":"fictional exchange"}' } }] });
    await runStmbJob(claimStmbJob(), undefined, suggest);
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, assistance.id).state, 'completed');
    const reviewed = getLorebookForManagement(user, 'Assistance', false, 'user').data.entries;
    assert.equal(reviewed[6].STMB_clipReview.candidates.length, 1);
    const automatic = { ...assistance, id: randomUUID(), assistance: { ...assistance.assistance, mode: 'automatic' } };
    await handleStmbJobs({ user, headers, body: automatic }, 'submit');
    await runStmbJob(claimStmbJob(), undefined, suggest);
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, automatic.id).state, 'completed');
    const updated = getLorebookForManagement(user, 'Assistance', false, 'user').data.entries;
    assert.equal(updated[6].STMB_clipReview.appliedCount, 1);
    assert.ok(updated[0].content.includes('fictional exchange'));
    const batch = { id: randomUUID(), type: 'sidePromptBatch', items: [sidePrompt, { ...sidePrompt, sidePrompt: {
        ...sidePrompt.sidePrompt, title: 'Notes (STMB SidePrompt)', history: buildSidePromptHistoryRequest({ key: 'notes' },
            {}, body.scene, 'Notes', ['Notes (STMB SidePrompt)']),
    } }] };
    await handleStmbJobs({ user, headers, body: batch }, 'submit');
    for (const content of ['First draft', 'Second draft']) {
        await runStmbJob(claimStmbJob(), async () => ({ content }));
        closeGenerationJobStore();
        const item = await handleStmbJobs({ user, headers, body: { id: batch.id } }, 'get');
        assert.equal(item.content, content);
        await handleStmbJobs({ user, headers, body: { id: batch.id, action: 'approve', version: item.version, actionId: randomUUID(),
            memory: { content } } }, 'action');
    }
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, batch.id).state, 'completed');
    const outputs = Object.values(getLorebookForManagement(user, 'Test', false, 'user').data.entries);
    assert.ok(outputs.some(entry => entry.content === 'First draft'));
    assert.ok(outputs.some(entry => entry.content === 'Second draft'));
    const currentSources = snapshotTopicalSourceEntries([getLorebookForManagement(user, 'Test', false, 'user').data.entries[original.uid]]);
    const currentSelection = await readChatMessageSearch(user.directories, { chatRef, query: 'fictional' });
    const update = { ...topical, messageSource: { ...topical.messageSource, revision: currentSelection.revision }, id: randomUUID(), mode: 'update', targetUid: String(saved.uid), targetContentHash: stableHashString(saved.content),
        sources: currentSources, sourceSnapshot: currentSources };
    await handleStmbJobs({ user, headers, body: update }, 'submit');
    await runStmbJob(claimStmbJob(), async () => ({ content: 'Updated' }));
    setMessages(db, [getChatHeader(db), { ...message, mes: 'Edited exchange.' }]);
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, update.id).state, 'needs_review');
    assert.equal(getLorebookForManagement(user, 'Test', false, 'user').data.entries[saved.uid].content, 'Summary');
    await handleStmbJobs({ user, headers, body: { id: update.id, action: 'cancel', actionId: randomUUID(),
        version: readStmbJob(user.profile, update.id).version } }, 'action');
    await runStmbJob(claimStmbJob());
    const readClips = () => getLorebookForManagement(user, 'Test', false, 'user').data.entries;
    const memoryUpdate = { ...update, messageSource: null, format: 'Clip: {{CONTENT}}' };
    const emptyBodies = ['{"content":""}', '=== About Topic ===\n\n=== END About Topic ==='];
    await t.test('Topical Clip creation ignores an existing target UID in both prompt and save', async () => {
        const create = { ...topical, id: randomUUID(), topic: 'Other', title: 'About Other', keywords: ['Other'],
            targetUid: update.targetUid, template: 'Existing: {{EXISTING_CLIP}}', sources: currentSources, sourceSnapshot: currentSources,
            messageSource: null };
        await handleStmbJobs({ user, headers, body: create }, 'submit');
        let prompt;
        await runStmbJob(claimStmbJob(), undefined, async (_user, _input, _signal, text) => {
            prompt = text;
            return { choices: [{ message: { content: 'New Clip' } }] };
        });
        await runStmbJob(claimStmbJob());
        assert.equal(readStmbJob(user.profile, create.id).state, 'completed');
        const entries = readClips();
        assert.deepEqual(entries[saved.uid], saved);
        assert.equal(Object.values(entries).find(entry => entry.comment === 'About Other [STMB Clip]').content, 'New Clip');
        assert.equal(prompt, 'Existing: ');
    });
    await t.test('Topical Clip updates stop empty generated bodies before auto-save', async () => {
        for (const content of emptyBodies) {
            const id = randomUUID();
            await handleStmbJobs({ user, headers, body: { ...memoryUpdate, id } }, 'submit');
            await runStmbJob(claimStmbJob(), undefined, async () => ({ choices: [{ message: { content } }] }));
            const job = readStmbJob(user.profile, id);
            assert.equal(job.state, 'needs_review');
            assert.equal(job.draft, null);
            assert.deepEqual(readClips()[saved.uid], saved);
            await handleStmbJobs({ user, headers, body: { id, version: job.version, action: 'cancel', actionId: randomUUID() } }, 'action');
            await runStmbJob(claimStmbJob());
        }
    });
    await t.test('Topical Clip updates reject empty normalized bodies at approval and save', async () => {
        const id = randomUUID();
        await handleStmbJobs({ user, headers, body: { ...memoryUpdate, id, preview: true } }, 'submit');
        await runStmbJob(claimStmbJob(), async () => ({ content: 'Draft' }));
        const job = readStmbJob(user.profile, id);
        assert.equal(job.state, 'awaiting_approval');
        for (const content of emptyBodies) {
            await assert.rejects(handleStmbJobs({ user, headers, body: { id, action: 'approve', actionId: randomUUID(),
                version: job.version, memory: { content } } }, 'action'), { status: 409 });
            assert.equal(readStmbJob(user.profile, id).state, 'awaiting_approval');
            await assert.rejects(saveClipJob(user, JSON.parse(job.input), { content }), { status: 409 });
            assert.deepEqual(readClips()[saved.uid], saved);
        }
        await handleStmbJobs({ user, headers, body: { id, version: job.version, action: 'approve', actionId: randomUUID(),
            memory: { content: '{"content":"Corrected"}' } } }, 'action');
        await runStmbJob(claimStmbJob());
        assert.equal(readStmbJob(user.profile, id).state, 'completed');
        assert.equal(readClips()[saved.uid].content, 'Clip: Corrected');
    });
    const pending = { ...body, id: randomUUID(), operation: { ...body.operation, fingerprint: fingerprintStmbSource([{ ...message, mes: 'Edited exchange.' }]) },
        allowOverlap: true };
    await t.test('the first live takeover pauses queued work and a reset revokes it', async subtest => {
        const id = randomUUID();
        const provider = subtest.mock.fn(async () => memory);
        const listedJob = async () => (await handleStmbJobs({ user, headers, body: {} }, 'list')).jobs.find(job => job.id === id);
        const act = (action, version) => handleStmbJobs({ user, headers, body: { id, action, version, actionId: randomUUID() } }, 'action');
        await handleStmbJobs({ user, headers, body: { ...pending, id } }, 'submit');
        headers['x-tab-session-id'] = randomUUID();
        await activeSessionStore.takeOver(user.profile.handle, headers['x-tab-session-id']);
        await runStmbJob(claimStmbJob(), provider);
        const paused = readStmbJob(user.profile, id);
        assert.equal(paused.state, 'paused');
        assert.equal(paused.resume_state, 'queued');
        assert.equal((await listedJob()).state, 'paused');
        assert.equal((await act('continue', paused.version)).state, 'queued');

        await activeSessionStore.resetUser(user.profile.handle);
        await activeSessionStore.claim(user.profile.handle, headers['x-tab-session-id']);
        await runStmbJob(claimStmbJob(), provider);
        assert.equal(provider.mock.callCount(), 0);
        assert.equal(readStmbJob(user.profile, id).state, 'needs_review');
        const revoked = await listedJob();
        assert.equal(revoked.revoked, true);
        await assert.rejects(act('continue', revoked.version), { status: 409 });
        await act('cancel', revoked.version);
        await runStmbJob(claimStmbJob(), provider);
        assert.equal(readStmbJob(user.profile, id).state, 'canceled');
    });
    await assert.rejects(handleStmbJobs({ user, headers, body: { ...pending, provider: { ...pending.provider, custom_api_key: 'synthetic-only' } } }, 'submit'));
    await handleStmbJobs({ user, headers, body: pending }, 'submit');
    await runStmbJob(claimStmbJob(), async () => memory);
    const oldHeaders = { ...headers };
    headers['x-tab-session-id'] = randomUUID();
    await activeSessionStore.takeOver(user.profile.handle, headers['x-tab-session-id']);
    const list = await handleStmbJobs({ user, headers, body: {} }, 'list');
    assert.equal(list.jobs.find(job => job.id === pending.id).state, 'paused');
    await assert.rejects(handleStmbJobs({ user, headers: oldHeaders, body: { id: pending.id } }, 'get'));
    await assert.rejects(handleStmbJobs({ user, headers, body: { id: pending.id } }, 'get'));
    for (const action of ['cancel', 'reject', 'continue']) {
        await assert.rejects(handleStmbJobs({ user, headers, body: { id: pending.id, action } }, 'get'), { status: 409 });
    }
    const decision = { id: pending.id, action: 'continue', actionId: randomUUID(), version: readStmbJob(user.profile, pending.id).version };
    await handleStmbJobs({ user, headers, body: decision }, 'action');
    assert.deepEqual((await handleStmbJobs({ user, headers, body: { id: pending.id } }, 'get')).memory, memory);
    await activeSessionStore.resetUser(user.profile.handle);
    await activeSessionStore.takeOver(user.profile.handle, headers['x-tab-session-id']);
    await assert.rejects(handleStmbJobs({ user, headers, body: { id: pending.id } }, 'get'));
    await assert.rejects(handleStmbJobs({ user, headers, body: { id: pending.id, action: 'cancel' } }, 'get'), { status: 409 });
    await handleStmbJobs({ user, headers, body: { ...decision, action: 'cancel', version: decision.version + 1, actionId: randomUUID() } }, 'action');
    await runStmbJob(claimStmbJob());
    assert.equal(readStmbJob(user.profile, pending.id).state, 'canceled');
    const retry = { ...pending, id: randomUUID() };
    await handleStmbJobs({ user, headers, body: retry }, 'submit');
    await runStmbJob(claimStmbJob(), async () => memory);
    assert.equal(readStmbJob(user.profile, retry.id).state, 'awaiting_approval');
    await t.test('a review still requires the primary lorebook when the body requests cancellation', async () => {
        await deleteLorebookForManagement(user, retry.lorebookName, { storage: 'user' });
        await assert.rejects(handleStmbJobs({ user, headers, body: { id: retry.id, action: 'cancel' } }, 'get'), { status: 404 });
    });
});
