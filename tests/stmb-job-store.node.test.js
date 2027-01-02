import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { closeGenerationJobStore, listActiveGenerationJobs } from '../src/generation-job-store.js';
import { admitStmbJob, claimStmbJob, updateStmbClaim, actOnStmbJob, readStmbJob, listStmbJobs } from '../src/stmb-job-store.js';
import { activeSessionStore } from '../src/active-session-store.js';

const user = { handle: 'test-account', created: 1 };
const input = () => ({ id: randomUUID(), scene: { chatRef: { type: 'character', fileName: 'A' } }, lorebookName: 'Test' });
const draft = { title: 'Title', content: 'Draft', keywords: ['test'] };

function setup(t) {
    const root = mkdtempSync(join(tmpdir(), 'stmb-jobs-'));
    globalThis.DATA_ROOT = root;
    t.after(() => {
        closeGenerationJobStore();
        rmSync(root, { recursive: true, force: true });
    });
    return root;
}

test('multiple processes share one claim and an interrupted provider waits for explicit retry', async t => {
    const root = setup(t);
    const job = input();
    admitStmbJob(user, {}, job);
    const worker = async () => {
        const code = `globalThis.DATA_ROOT = process.env.STMB_TEST_ROOT;
            const { claimStmbJob } = await import('./src/stmb-job-store.js');
            const { claimScheduledGenerationJob } = await import('./src/generation-job-store.js');
            const row = claimStmbJob();
            if (row && !claimScheduledGenerationJob(row.id, row.handle, {}, row.token).claimed) throw new Error('Dispatch failed');
            process.stdout.write(JSON.stringify(row?.token ?? null));`;
        const result = await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', code], {
            env: { ...process.env, STMB_TEST_ROOT: root },
        });
        return JSON.parse(result.stdout);
    };
    const claims = (await Promise.all([worker(), worker()])).filter(Boolean);
    assert.equal(claims.length, 1);
    assert.equal(readStmbJob(user, job.id).state, 'generating');
    assert.deepEqual(listActiveGenerationJobs(user.handle), []);
    assert.equal(claimStmbJob(Date.now() + 50000), null);
    const interrupted = readStmbJob(user, job.id);
    assert.equal(interrupted.state, 'needs_review');
    assert.throws(() => updateStmbClaim({ ...interrupted, token: claims[0] }, 'completed'));
    actOnStmbJob(user, {}, { id: job.id, version: interrupted.version, action: 'retry', actionId: randomUUID() });
    assert.equal(claimStmbJob().id, job.id);
});

test('drafts survive a database reopen, approvals are versioned and private, and saves resume', t => {
    setup(t);
    const job = input();
    admitStmbJob(user, {}, job);
    admitStmbJob(user, {}, job);
    const claimed = claimStmbJob();
    updateStmbClaim(claimed, 'awaiting_approval', { draft: JSON.stringify(draft) });
    closeGenerationJobStore();
    const [summary] = listStmbJobs(user);
    assert.equal(summary.state, 'awaiting_approval');
    assert.equal(JSON.stringify(summary).includes('Draft'), false);
    assert.deepEqual(listStmbJobs({ ...user, created: 2 }), []);
    assert.throws(() => readStmbJob({ ...user, created: 2 }, job.id));
    const action = { id: job.id, version: summary.version, action: 'approve', actionId: randomUUID(), memory: draft };
    const approved = actOnStmbJob(user, {}, action);
    assert.deepEqual(actOnStmbJob(user, {}, action), approved);
    assert.throws(() => actOnStmbJob(user, {}, { ...action, actionId: randomUUID() }));
    const save = claimStmbJob();
    closeGenerationJobStore();
    const resumed = claimStmbJob(Date.now() + 50000);
    assert.equal(resumed.state, 'saving');
    assert.deepEqual(JSON.parse(resumed.draft), draft);
    assert.throws(() => updateStmbClaim(save, 'completed'));
    updateStmbClaim(resumed, 'completed', { draft: null });
    assert.equal(readStmbJob(user, job.id).draft, null);
});

test('terminal job summaries keep their finish time across later reads', t => {
    setup(t);
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    for (const state of ['completed', 'failed', 'canceled']) {
        const job = input();
        admitStmbJob(user, {}, job);
        const summary = () => listStmbJobs(user).find(row => row.id === job.id);
        assert.equal(summary().finishedAt, null);
        const claim = claimStmbJob();
        now += 5000;
        updateStmbClaim(claim, state);
        const finishedAt = now;
        assert.equal(summary().finishedAt, finishedAt);
        now += 60000;
        assert.equal(summary().finishedAt, finishedAt);
    }
});

test('only displacement of a live tab changes takeover authorization', async t => {
    setup(t);
    const a = randomUUID();
    const b = randomUUID();
    const handle = user.handle;
    const auth = () => activeSessionStore.withBackgroundAuthorization(handle, null, value => value);
    const initial = await auth();
    await activeSessionStore.takeOver(handle, a);
    await activeSessionStore.takeOver(handle, a);
    await activeSessionStore.release(handle, a);
    await activeSessionStore.takeOver(handle, b);
    assert.deepEqual(await auth(), initial);
    await activeSessionStore.takeOver(handle, a);
    assert.notEqual((await auth()).takeover, initial.takeover);
    await assert.rejects(activeSessionStore.withBackgroundAuthorization(handle, b, () => {}));
    await activeSessionStore.resetUser(handle);
    assert.notEqual((await auth()).revoked, initial.revoked);
});
