import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { ACTIVE_SESSION_ERROR, activeSessionStore, closeActiveSessionStore } from '../src/active-session-store.js';

const FIRST_TAB_SESSION_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_TAB_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const USER_HANDLE = 'test-user';

function withLeaseDb(root, fn) {
    const dbPath = path.join(root, '_active-session-leases', 'leases.sqlite');
    const db = new Database(dbPath);
    try {
        return fn(db);
    } finally {
        db.close();
    }
}

describe('active session takeover', () => {
    let tempRoot = null;
    let previousDataRoot = null;

    beforeEach(() => {
        previousDataRoot = globalThis.DATA_ROOT;
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aikobots-active-session-'));
        globalThis.DATA_ROOT = tempRoot;
    });

    afterEach(() => {
        closeActiveSessionStore();
        globalThis.DATA_ROOT = previousDataRoot;
        if (tempRoot) {
            fs.rmSync(tempRoot, { recursive: true, force: true });
            tempRoot = null;
        }
    });

    it('imports unexpired leases from the old JSON store once', async () => {
        const storeDirectory = path.join(tempRoot, '_active-session-leases');
        const legacyPath = path.join(storeDirectory, 'leases.json');
        const lease = (userHandle, expiresAt) => ({
            userHandle, tabSessionId: FIRST_TAB_SESSION_ID, claimedAt: 1, lastTakeoverAt: 1, lastSeenAt: 1, expiresAt, metadata: {},
        });
        fs.mkdirSync(storeDirectory, { recursive: true });
        fs.writeFileSync(legacyPath, JSON.stringify({
            leases: { a: lease(USER_HANDLE, Date.now() + 60_000), b: lease('expired-user', Date.now() - 1) },
            operations: {},
        }));

        await expect(activeSessionStore.assertActive(USER_HANDLE, FIRST_TAB_SESSION_ID)).resolves.toBe(true);
        await expect(activeSessionStore.assertActive('expired-user', FIRST_TAB_SESSION_ID)).rejects.toMatchObject({ status: 423 });

        await activeSessionStore.release(USER_HANDLE, FIRST_TAB_SESSION_ID);
        closeActiveSessionStore();
        await expect(activeSessionStore.assertActive(USER_HANDLE, FIRST_TAB_SESSION_ID)).rejects.toMatchObject({ status: 423 });
    });

    it('imports legacy flat-map leases.json files', async () => {
        const storeDirectory = path.join(tempRoot, '_active-session-leases');
        const legacyPath = path.join(storeDirectory, 'leases.json');
        fs.mkdirSync(storeDirectory, { recursive: true });
        fs.writeFileSync(legacyPath, JSON.stringify({
            legacyKey: {
                userHandle: USER_HANDLE,
                browserSessionId: FIRST_TAB_SESSION_ID,
                claimedAt: 1,
                lastTakeoverAt: 1,
                lastSeenAt: 1,
                expiresAt: Date.now() + 60_000,
                metadata: {},
            },
        }));

        await expect(activeSessionStore.assertActive(USER_HANDLE, FIRST_TAB_SESSION_ID)).resolves.toBe(true);
    });

    it('aborts legacy migration on unexpected read errors and retries once readable', async () => {
        const storeDirectory = path.join(tempRoot, '_active-session-leases');
        const legacyPath = path.join(storeDirectory, 'leases.json');
        fs.mkdirSync(legacyPath, { recursive: true });

        await expect(activeSessionStore.assertActive(USER_HANDLE, FIRST_TAB_SESSION_ID)).rejects.toThrow();

        fs.rmSync(legacyPath, { recursive: true, force: true });
        fs.writeFileSync(legacyPath, JSON.stringify({
            leases: {
                a: {
                    userHandle: USER_HANDLE,
                    tabSessionId: FIRST_TAB_SESSION_ID,
                    claimedAt: 1,
                    lastTakeoverAt: 1,
                    lastSeenAt: 1,
                    expiresAt: Date.now() + 60_000,
                    metadata: {},
                },
            },
            operations: {},
        }));

        await expect(activeSessionStore.assertActive(USER_HANDLE, FIRST_TAB_SESSION_ID)).resolves.toBe(true);
    });

    it('waits for another worker that is creating the store', async () => {
        const pragma = Database.prototype.pragma;
        let busyReplies = 2;
        const spy = jest.spyOn(Database.prototype, 'pragma').mockImplementation(function (source, options) {
            if (source === 'journal_mode = WAL' && busyReplies-- > 0) {
                throw Object.assign(new Error('database is locked'), { code: 'SQLITE_BUSY' });
            }
            return pragma.call(this, source, options);
        });
        try {
            await expect(activeSessionStore.claim(USER_HANDLE, FIRST_TAB_SESSION_ID, {})).resolves.toMatchObject({ active: true });
            expect(busyReplies).toBeLessThan(0);
        } finally {
            spy.mockRestore();
        }
    });

    it('replaces the active lease and cancels in-flight operations from older tab sessions', async () => {
        await activeSessionStore.takeOver(USER_HANDLE, FIRST_TAB_SESSION_ID, {});
        const operation = await activeSessionStore.beginOperation(USER_HANDLE, FIRST_TAB_SESSION_ID, 'POST /api/chats/save');

        const takeoverStatus = await activeSessionStore.takeOver(USER_HANDLE, SECOND_TAB_SESSION_ID, {});

        expect(takeoverStatus.active).toBe(true);
        await expect(activeSessionStore.heartbeat(USER_HANDLE, FIRST_TAB_SESSION_ID)).rejects.toMatchObject({
            code: ACTIVE_SESSION_ERROR,
            status: 423,
        });
        await expect(activeSessionStore.assertOperationAllowed(USER_HANDLE, FIRST_TAB_SESSION_ID, operation.operationId)).rejects.toMatchObject({
            code: ACTIVE_SESSION_ERROR,
            status: 423,
        });
        await expect(activeSessionStore.assertActive(USER_HANDLE, SECOND_TAB_SESSION_ID)).resolves.toBe(true);

        const opRow = withLeaseDb(tempRoot, db => db.prepare('SELECT cancelled_at FROM active_operations WHERE operation_id = ?').get(operation.operationId));
        expect(opRow.cancelled_at).toEqual(expect.any(Number));
    });

    it('treats expired leases as unowned so the tab can reclaim them', async () => {
        await activeSessionStore.takeOver(USER_HANDLE, FIRST_TAB_SESSION_ID, {});

        withLeaseDb(tempRoot, db => {
            db.prepare('UPDATE active_leases SET expires_at = ?').run(Date.now() - 1);
        });

        const expiredStatus = await activeSessionStore.heartbeat(USER_HANDLE, FIRST_TAB_SESSION_ID);
        expect(expiredStatus).toEqual({
            active: false,
            hasActiveSession: false,
            canTakeOver: true,
            lease: null,
            ttlMs: activeSessionStore.ttlMs,
        });

        const reclaimedStatus = await activeSessionStore.claim(USER_HANDLE, FIRST_TAB_SESSION_ID, {});
        expect(reclaimedStatus.active).toBe(true);
        expect(reclaimedStatus.hasActiveSession).toBe(true);
    });

    it('refreshes lease expiration on heartbeat', async () => {
        await activeSessionStore.takeOver(USER_HANDLE, FIRST_TAB_SESSION_ID, {});

        const originalLastSeenAt = Date.now() - 10_000;
        withLeaseDb(tempRoot, db => {
            db.prepare('UPDATE active_leases SET last_seen_at = ?, expires_at = ?').run(originalLastSeenAt, Date.now() + 10_000);
        });

        const heartbeatStatus = await activeSessionStore.heartbeat(USER_HANDLE, FIRST_TAB_SESSION_ID);
        expect(heartbeatStatus.active).toBe(true);

        const refreshedLease = withLeaseDb(tempRoot, db => db.prepare('SELECT last_seen_at, expires_at FROM active_leases LIMIT 1').get());
        expect(refreshedLease.last_seen_at).toBeGreaterThan(originalLastSeenAt);
        expect(refreshedLease.expires_at).toBeGreaterThan(Date.now() + 100_000);
    });

    it('resets the active lease and cancels in-flight operations for a user', async () => {
        await activeSessionStore.takeOver(USER_HANDLE, FIRST_TAB_SESSION_ID, {});
        const operation = await activeSessionStore.beginOperation(USER_HANDLE, FIRST_TAB_SESSION_ID, 'POST /api/chats/save');

        const result = await activeSessionStore.resetUser(USER_HANDLE);

        expect(result).toEqual({ released: true, cancelled: 1 });
        await expect(activeSessionStore.assertActive(USER_HANDLE, FIRST_TAB_SESSION_ID)).rejects.toMatchObject({
            code: ACTIVE_SESSION_ERROR,
        });
        await expect(activeSessionStore.assertOperationAllowed(USER_HANDLE, FIRST_TAB_SESSION_ID, operation.operationId)).rejects.toMatchObject({
            code: ACTIVE_SESSION_ERROR,
        });
    });
});
