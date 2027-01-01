import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/scripts/stmb-jobs.js', import.meta.url), 'utf8');

function loadJobs(jobs) {
    const context = vm.createContext({
        structuredClone,
        buildStmbSceneContext: () => ({ chatId: 'current' }),
        getStmbChatKey: scene => scene.chatId,
        requestStmbJob: async action => {
            assert.equal(action, 'list');
            return { jobs: structuredClone(jobs) };
        },
    });
    vm.runInContext(source.slice(source.indexOf('const jobStores')).replace(/^export /gm, ''), context);
    context.click = (action, chatKey, jobId) => context.handlePanelClick({
        target: { closest: () => ({ dataset: { action, chatKey, jobId } }) },
    });
    return context;
}

function durable(id, state, chatId = 'other') {
    return { id, state, version: 1, durable: true, sceneContext: { chatId }, updatedAt: 1 };
}

test('dismissing a durable failure updates the badge count and survives unrelated refreshes', async () => {
    const failure = durable('failure', 'failed');
    const jobs = [failure, durable('second', 'failed', 'current')];
    const ui = loadJobs(jobs);
    await ui.refreshStmbJobs();
    const failureCounts = [];
    ui.subscribeToStmbJobs(() => failureCounts.push(ui.summarizeAllStores().recentFailures));
    ui.click('dismiss-job', 'current', 'failure');
    assert.equal(ui.summarizeAllStores().recentFailures, 2);
    ui.click('dismiss-job', 'other', 'failure');
    assert.equal(ui.summarizeAllStores().recentFailures, 1);
    assert.equal(ui.dismissStmbJobNotification('other', 'failure'), false);
    assert.deepEqual(failureCounts, [1]);
    jobs.unshift(durable('running', 'generating'));
    await ui.refreshStmbJobs();
    assert.equal(ui.getStmbJobStoreSnapshot('other').recentHistory.length, 0);
    assert.equal(ui.getStmbJobStoreSnapshot('current').recentHistory[0].id, 'second');
    failure.version++;
    await ui.refreshStmbJobs();
    assert.equal(ui.summarizeAllStores().recentFailures, 2);
});

test('bulk history controls cover local and durable-only chats and preserve active and review jobs', async () => {
    const jobs = [
        durable('done', 'completed'), durable('stopped', 'canceled'), durable('failed', 'failed', 'current'),
        durable('running', 'generating'), durable('review', 'needs_review'),
    ];
    const ui = loadJobs(jobs);
    ui.ensureChatStore('current').recentHistory.push({ id: 'local', state: 'completed' }, { id: 'skipped', state: 'skipped' });
    await ui.refreshStmbJobs();
    assert.equal(ui.dismissStmbJobNotification('other', 'done'), false);
    ui.click('clear-completed');
    assert.equal(ui.summarizeAllStores().recentHistory, 3);
    assert.equal(ui.getStmbJobStoreSnapshot('other').recentHistory[0].id, 'stopped');
    jobs.push(durable('new', 'completed'));
    await ui.refreshStmbJobs();
    ui.click('dismiss-notifications');
    await ui.refreshStmbJobs();
    assert.equal(ui.summarizeAllStores().recentHistory, 1);
    assert.equal(ui.getStmbJobStoreSnapshot('other').recentHistory[0].id, 'new');
    assert.equal(ui.summarizeAllStores().recentFailures, 0);
    assert.deepEqual(Array.from(ui.getStmbJobStoreSnapshot('other').runningJobs, job => job.id), ['running', 'review']);
    assert.equal(ui.clearCompletedStmbJobs('other'), 1);
    assert.equal(ui.clearCompletedStmbJobs('other'), 0);
});
