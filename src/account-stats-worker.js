import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { closeAccountStatsStore, getAccountStatsStore } from './account-stats-store.js';
import { getConfigFilePath } from './util.js';

const childPath = fileURLToPath(new URL('./account-stats-scan-process.js', import.meta.url));
const POLL_MS = 4000;
const RENEW_MS = 5000;
const MAX_RUNTIME_MS = 30 * 60_000;
let timer;
let active;
let stopping = false;

/** Claims a single leased scan and supervises its isolated process until exit. */
export function pollAccountStatsJobs() {
    if (active || stopping) return;
    let store;
    let job;
    try {
        store = getAccountStatsStore({ create: false });
        job = store?.claim();
    } catch {
        return; // Another worker or the next poll can retry transient database errors.
    }
    if (!job) return;

    let child;
    try {
        child = fork(childPath, [], {
            execArgv: ['--max-old-space-size=384'],
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
            windowsHide: true,
        });
    } catch {
        try { store.finish(job, null); } catch { /* The lease will expire. */ }
        return;
    }
    let report = null;
    let stoppingChild = false;
    const stopChild = () => {
        stoppingChild = true;
        child.kill('SIGKILL');
    };
    const renewTimer = setInterval(() => {
        if (stoppingChild) return;
        try {
            const leaseUntil = store.renew(job);
            if (leaseUntil) child.send({ leaseUntil }, error => { if (error) stopChild(); });
            else stopChild();
        } catch {
            stopChild();
        }
    }, RENEW_MS).unref();
    const deadline = setTimeout(stopChild, MAX_RUNTIME_MS).unref();
    const done = new Promise(resolve => {
        child.on('message', result => {
            if (result.diagnostic) {
                console.warn('[Account Stats] Unreadable record', JSON.stringify({ handle: job.handle, jobId: job.id, ...result.diagnostic }));
            } else {
                report = result.report;
                if (result.suppressed > 0) {
                    console.warn('[Account Stats] Additional unreadable records', JSON.stringify({ handle: job.handle, jobId: job.id, suppressed: result.suppressed }));
                }
            }
        });
        child.once('error', stopChild);
        child.once('close', code => {
            clearInterval(renewTimer);
            clearTimeout(deadline);
            try {
                store.finish(job, code === 0 && !stoppingChild ? report : null, { requeue: stopping });
            } catch { /* Recovery will fence this attempt after the lease expires. */ }
            active = null;
            resolve();
        });
    });
    active = { stopChild, done };
    child.send({
        dataRoot: globalThis.DATA_ROOT, configPath: getConfigFilePath(),
        handle: job.handle, options: job.options, leaseUntil: job.leaseUntil,
    }, error => { if (error) stopChild(); });
}

/** Resumes durable jobs after startup, even when no client is polling. */
export function startAccountStatsWorker() {
    if (timer) return;
    timer = setInterval(pollAccountStatsJobs, POLL_MS).unref();
    pollAccountStatsJobs();
}

/** Stops the child and returns its current job to the shared queue. */
export async function stopAccountStatsWorker() {
    stopping = true;
    clearInterval(timer);
    if (active) {
        const { stopChild, done } = active;
        stopChild();
        await done;
    }
    closeAccountStatsStore();
}
