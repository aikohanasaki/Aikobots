import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DEFAULT_USER } from './constants.js';

const COOLDOWN_MS = 60 * 60_000;
const LEASE_MS = 45_000;
let sharedStore;
let sharedPath;

/** Identifies an account across workers while keeping recreated handles separate. */
export function accountKey(profile) {
    const created = profile.handle === DEFAULT_USER.handle ? null : profile.created;
    return createHash('sha256').update(JSON.stringify([profile.handle, created])).digest('hex');
}

/** Derive cooldown eligibility from the current authenticated profile. */
function status(row, profile) {
    return {
        jobId: row?.id ?? null,
        state: row?.state ?? 'idle',
        nextEligibleAt: row && profile.admin !== true ? row.accepted_at + COOLDOWN_MS : null,
        reportId: row?.report_id ?? null,
        reportGeneratedAt: row?.report_at ?? null,
    };
}

/** Opens the shared queue and latest-result store. Each write uses a short SQLite transaction. */
export function openAccountStatsStore(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new Database(file, { timeout: 1000 });
    try {
        db.pragma('journal_mode = WAL');
        db.pragma('secure_delete = ON');
        db.exec(`
            CREATE TABLE IF NOT EXISTS account_stats_jobs (
                account_key TEXT PRIMARY KEY,
                handle TEXT NOT NULL,
                id TEXT NOT NULL UNIQUE,
                state TEXT NOT NULL,
                accepted_at INTEGER NOT NULL,
                request_json TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                report_id TEXT,
                report_at TEXT,
                report_json TEXT
            );
            CREATE INDEX IF NOT EXISTS account_stats_pending
                ON account_stats_jobs(state, accepted_at);
            CREATE TABLE IF NOT EXISTS account_stats_lease (
                slot INTEGER PRIMARY KEY CHECK (slot = 1),
                token TEXT NOT NULL,
                job_id TEXT NOT NULL,
                expires_at INTEGER NOT NULL
            );
        `);
    } catch (error) {
        db.close();
        throw error;
    }

    const readStatus = db.prepare('SELECT id, state, accepted_at, report_id, report_at FROM account_stats_jobs WHERE account_key = ?');
    const readLease = db.prepare('SELECT token, job_id, expires_at FROM account_stats_lease WHERE slot = 1');
    const queuedJob = db.prepare('SELECT id, handle, request_json FROM account_stats_jobs WHERE state = \'queued\' ORDER BY accepted_at, id LIMIT 1');
    const accept = db.transaction((profile, options, now) => {
        const key = accountKey(profile);
        const current = status(readStatus.get(key), profile);
        if (current.state === 'queued' || current.state === 'running' || (current.nextEligibleAt !== null && now < current.nextEligibleAt)) {
            return { accepted: false, ...current };
        }
        const id = randomUUID();
        db.prepare(`
            INSERT INTO account_stats_jobs (account_key, handle, id, state, accepted_at, request_json)
            VALUES (?, ?, ?, 'queued', ?, ?)
            ON CONFLICT(account_key) DO UPDATE SET
                id = excluded.id, state = 'queued', accepted_at = excluded.accepted_at,
                request_json = excluded.request_json, attempts = 0
        `).run(key, profile.handle, id, now, JSON.stringify(options));
        return { accepted: true, ...status(readStatus.get(key), profile) };
    });

    const claim = db.transaction(now => {
        const lease = readLease.get();
        if (lease && lease.expires_at > now) return null;
        if (lease) {
            db.prepare(`
                UPDATE account_stats_jobs SET state = CASE WHEN attempts < 2 THEN 'queued' ELSE 'failed' END
                WHERE id = ? AND state = 'running'
            `).run(lease.job_id);
            db.prepare('DELETE FROM account_stats_lease WHERE slot = 1').run();
        }
        const job = queuedJob.get();
        if (!job) return null;
        const token = randomUUID();
        const leaseUntil = now + LEASE_MS;
        db.prepare('INSERT INTO account_stats_lease VALUES (1, ?, ?, ?)').run(token, job.id, leaseUntil);
        db.prepare('UPDATE account_stats_jobs SET state = \'running\', attempts = attempts + 1 WHERE id = ?').run(job.id);
        return { id: job.id, handle: job.handle, options: JSON.parse(job.request_json), token, leaseUntil };
    });

    const renew = db.prepare(`
        UPDATE account_stats_lease SET expires_at = ?
        WHERE slot = 1 AND token = ? AND expires_at > ?
            AND EXISTS (SELECT 1 FROM account_stats_jobs WHERE id = job_id AND state = 'running')
    `);

    const finish = db.transaction((job, report, now, requeue) => {
        const lease = readLease.get();
        if (lease?.token !== job.token || lease.job_id !== job.id) return false;
        if (lease.expires_at > now) {
            if (report) {
                db.prepare(`
                    UPDATE account_stats_jobs SET state = 'completed', report_id = id, report_at = ?, report_json = ?
                    WHERE id = ? AND state = 'running'
                `).run(report.generatedAt, JSON.stringify(report), job.id);
            } else {
                db.prepare('UPDATE account_stats_jobs SET state = ? WHERE id = ? AND state = \'running\'')
                    .run(requeue ? 'queued' : 'failed', job.id);
            }
            db.prepare('DELETE FROM account_stats_lease WHERE slot = 1').run();
            return true;
        }
        // An expired lease is recovered by claim(), including requeueing its job.
        return false;
    });

    return {
        accept: (profile, options, now = Date.now()) => accept.immediate(profile, options, now),
        claim: (now = Date.now()) => {
            const lease = readLease.get();
            if (lease ? lease.expires_at > now : !queuedJob.get()) return null;
            return claim.immediate(now);
        },
        renew: (job, now = Date.now()) => renew.run(now + LEASE_MS, job.token, now).changes === 1 ? now + LEASE_MS : null,
        finish: (job, report, { now = Date.now(), requeue = false } = {}) => finish.immediate(job, report, now, requeue),
        status: profile => status(readStatus.get(accountKey(profile)), profile),
        report: profile => db.prepare('SELECT report_json FROM account_stats_jobs WHERE account_key = ?').pluck().get(accountKey(profile)),
        clear: handle => db.prepare('DELETE FROM account_stats_jobs WHERE handle = ?').run(handle),
        close: () => db.close(),
    };
}

/** Shares a connection within a worker. The database, rather than the cache, coordinates workers. */
export function getAccountStatsStore({ create = true } = {}) {
    const file = path.join(globalThis.DATA_ROOT, '_account-stats', 'reports.sqlite');
    if (sharedStore && sharedPath === file) return sharedStore;
    if (!create && !fs.existsSync(file)) return null;
    sharedStore?.close();
    sharedStore = openAccountStatsStore(file);
    sharedPath = file;
    return sharedStore;
}

/** Closes this worker's connection after its scan has stopped. */
export function closeAccountStatsStore() {
    sharedStore?.close();
    sharedStore = undefined;
    sharedPath = undefined;
}

/** Discards saved reports and fences any in-flight result when account data is removed. */
export function clearAccountStats(handle) {
    getAccountStatsStore({ create: false })?.clear(handle);
}
