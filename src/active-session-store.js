import path from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';

import Database from 'better-sqlite3';

const LEASE_TTL_MS = 120_000;
const OPERATION_TTL_MS = 60 * 60_000;
const SQLITE_BUSY_TIMEOUT_MS = 10_000;
const SQLITE_BUSY_RETRY_MS = 10;
const PRUNE_INTERVAL_MS = 30_000;
const OPERATION_TOUCH_INTERVAL_MS = 5_000;
const STORE_DIRECTORY_NAME = '_active-session-leases';
const STORE_DB_FILE_NAME = 'leases.sqlite';
const LEGACY_STORE_FILE_NAME = 'leases.json';
const STORE_VERSION = 1;
export const TAB_SESSION_HEADER = 'x-tab-session-id';
export const ACTIVE_SESSION_ERROR = 'active_session_required';
export const ACTIVE_SESSION_LOCK_MESSAGE = 'Aikobots is open in another tab or browser session. This session is now read-only. Reload this page to make this tab active.';

let databasePath = null;
let database = null;
let statements = null;
let lastPruneAt = 0;

function getStoreDirectory() {
    return path.join(globalThis.DATA_ROOT, STORE_DIRECTORY_NAME);
}

function getDatabasePath() {
    return path.join(getStoreDirectory(), STORE_DB_FILE_NAME);
}

function getLeaseKey(userHandle) {
    return createHash('sha256').update(String(userHandle || '')).digest('hex');
}

function normalizeTabSessionId(tabSessionId) {
    const normalized = String(tabSessionId || '').trim();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)
        ? normalized
        : '';
}

function sanitizeMetadata(metadata) {
    return {
        userAgent: String(metadata?.userAgent || '').slice(0, 512),
        clientInstallId: normalizeTabSessionId(metadata?.clientInstallId),
        runtimeId: normalizeTabSessionId(metadata?.runtimeId),
    };
}

function parseMetadata(metadataJson) {
    if (typeof metadataJson !== 'string' || !metadataJson) {
        return {};
    }

    try {
        const parsed = JSON.parse(metadataJson);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function rowToLease(row) {
    if (!row) {
        return null;
    }

    return {
        userHandle: row.user_handle,
        tabSessionId: row.tab_session_id,
        claimedAt: Number(row.claimed_at),
        lastTakeoverAt: Number(row.last_takeover_at),
        lastSeenAt: Number(row.last_seen_at),
        expiresAt: Number(row.expires_at),
        metadata: parseMetadata(row.metadata_json),
    };
}

function isLeaseActive(lease, now = Date.now()) {
    return Boolean(lease?.tabSessionId) && Number(lease?.expiresAt || 0) > now;
}

function toPublicStatus(lease, tabSessionId, now = Date.now()) {
    if (!isLeaseActive(lease, now)) {
        return {
            active: false,
            hasActiveSession: false,
            canTakeOver: true,
            lease: null,
            ttlMs: LEASE_TTL_MS,
        };
    }

    const active = lease.tabSessionId === tabSessionId;
    return {
        active,
        hasActiveSession: true,
        canTakeOver: !active,
        lease: {
            claimedAt: lease.claimedAt,
            lastTakeoverAt: lease.lastTakeoverAt,
            lastSeenAt: lease.lastSeenAt,
            expiresAt: lease.expiresAt,
            metadata: lease.metadata || {},
        },
        ttlMs: LEASE_TTL_MS,
    };
}

function createActiveSessionError(message = ACTIVE_SESSION_LOCK_MESSAGE) {
    const error = new Error(message);
    error.status = 423;
    error.code = ACTIVE_SESSION_ERROR;
    error.canTakeOver = true;
    return error;
}

/** Carries unexpired leases over from the old JSON store once, so an upgrade does not lock out open tabs. */
function importLegacyLeases(db, stmts) {
    if (db.pragma('user_version', { simple: true }) >= STORE_VERSION) {
        return;
    }

    db.transaction(() => {
        if (db.pragma('user_version', { simple: true }) >= STORE_VERSION) {
            return;
        }

        let legacyLeases = {};
        try {
            const parsed = JSON.parse(readFileSync(path.join(getStoreDirectory(), LEGACY_STORE_FILE_NAME), 'utf8'));
            if (parsed && typeof parsed === 'object') {
                legacyLeases = parsed.leases && typeof parsed.leases === 'object' ? parsed.leases : parsed;
            }
        } catch (error) {
            if (error?.code !== 'ENOENT') {
                throw error;
            }
        }
        const now = Date.now();
        for (const lease of Object.values(legacyLeases)) {
            const tabSessionId = normalizeTabSessionId(lease?.tabSessionId || lease?.browserSessionId);
            const key = getLeaseKey(lease?.userHandle);
            if (!lease?.userHandle || !tabSessionId || Number(lease?.expiresAt || 0) <= now || stmts.getLease.get(key)) {
                continue;
            }
            stmts.upsertLease.run(
                key,
                String(lease.userHandle),
                tabSessionId,
                Number(lease.claimedAt) || now,
                Number(lease.lastTakeoverAt) || now,
                Number(lease.lastSeenAt) || now,
                Math.min(Number(lease.expiresAt), now + LEASE_TTL_MS),
                JSON.stringify(sanitizeMetadata(lease.metadata)),
            );
        }
        db.pragma(`user_version = ${STORE_VERSION}`);
    }).immediate();
}

/** Switching a new database to WAL can fail with SQLITE_BUSY without waiting for busy_timeout. */
function enableWalMode(db) {
    const deadline = Date.now() + SQLITE_BUSY_TIMEOUT_MS;
    while (true) {
        try {
            db.pragma('journal_mode = WAL');
            return;
        } catch (error) {
            if (!String(error?.code).startsWith('SQLITE_BUSY') || Date.now() >= deadline) {
                throw error;
            }
            globalThis.Atomics.wait(new Int32Array(new globalThis.SharedArrayBuffer(4)), 0, 0, SQLITE_BUSY_RETRY_MS);
        }
    }
}

function openStore() {
    const nextPath = getDatabasePath();
    if (database?.open && databasePath === nextPath && statements) {
        return { db: database, stmts: statements };
    }

    closeActiveSessionStore();
    databasePath = nextPath;
    mkdirSync(path.dirname(databasePath), { recursive: true });
    database = new Database(databasePath);
    database.pragma(`busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
    enableWalMode(database);
    database.pragma('synchronous = NORMAL');
    database.exec(`
        CREATE TABLE IF NOT EXISTS active_leases (
            lease_key TEXT PRIMARY KEY,
            user_handle TEXT NOT NULL,
            tab_session_id TEXT NOT NULL,
            claimed_at INTEGER NOT NULL,
            last_takeover_at INTEGER NOT NULL,
            last_seen_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            metadata_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS active_operations (
            operation_id TEXT PRIMARY KEY,
            user_handle TEXT NOT NULL,
            tab_session_id TEXT NOT NULL,
            operation_type TEXT NOT NULL,
            started_at INTEGER NOT NULL,
            last_seen_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            cancelled_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_active_operations_user
            ON active_operations(user_handle, cancelled_at);
        CREATE INDEX IF NOT EXISTS idx_active_operations_expires
            ON active_operations(expires_at);
    `);

    statements = {
        getLease: database.prepare('SELECT * FROM active_leases WHERE lease_key = ?'),
        upsertLease: database.prepare(`
            INSERT OR REPLACE INTO active_leases (
                lease_key, user_handle, tab_session_id, claimed_at,
                last_takeover_at, last_seen_at, expires_at, metadata_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `),
        refreshLease: database.prepare(`
            UPDATE active_leases SET last_seen_at = ?, expires_at = ? WHERE lease_key = ? AND tab_session_id = ?
        `),
        deleteLeaseByKey: database.prepare('DELETE FROM active_leases WHERE lease_key = ?'),
        deleteLeaseIfOwner: database.prepare('DELETE FROM active_leases WHERE lease_key = ? AND tab_session_id = ?'),
        getOperation: database.prepare('SELECT * FROM active_operations WHERE operation_id = ?'),
        insertOperation: database.prepare(`
            INSERT INTO active_operations (
                operation_id, user_handle, tab_session_id, operation_type,
                started_at, last_seen_at, expires_at, cancelled_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
        `),
        refreshOperation: database.prepare(`
            UPDATE active_operations SET last_seen_at = ?, expires_at = ?
            WHERE operation_id = ? AND cancelled_at IS NULL
        `),
        deleteOperationIfOwner: database.prepare(`
            DELETE FROM active_operations WHERE operation_id = ? AND user_handle = ? AND tab_session_id = ?
        `),
        cancelUserOperationsExcept: database.prepare(`
            UPDATE active_operations
            SET cancelled_at = ?, expires_at = ?
            WHERE user_handle = ? AND tab_session_id != ? AND cancelled_at IS NULL
        `),
        cancelAllUserOperations: database.prepare(`
            UPDATE active_operations
            SET cancelled_at = ?, expires_at = ?
            WHERE user_handle = ? AND cancelled_at IS NULL
        `),
        pruneExpiredOperations: database.prepare('DELETE FROM active_operations WHERE expires_at <= ?'),
    };

    try {
        importLegacyLeases(database, statements);
    } catch (error) {
        closeActiveSessionStore();
        throw error;
    }

    lastPruneAt = 0;
    return { db: database, stmts: statements };
}

export function closeActiveSessionStore() {
    if (database?.open) {
        database.close();
    }
    database = null;
    databasePath = null;
    statements = null;
    lastPruneAt = 0;
}

function maybePruneExpiredOperations(stmts, now) {
    if (now - lastPruneAt >= PRUNE_INTERVAL_MS) {
        stmts.pruneExpiredOperations.run(now);
        lastPruneAt = now;
    }
}

export const activeSessionStore = {
    ttlMs: LEASE_TTL_MS,

    getTabSessionId(request) {
        return normalizeTabSessionId(request.headers[TAB_SESSION_HEADER]);
    },

    getMetadata(request) {
        return {
            userAgent: request.headers['user-agent'],
            clientInstallId: request.headers['x-client-install-id'],
            runtimeId: request.headers['x-tab-runtime-id'],
        };
    },

    async getStatus(userHandle, tabSessionId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        const { stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const now = Date.now();
        const lease = rowToLease(stmts.getLease.get(key));
        return toPublicStatus(lease, normalizedSessionId, now);
    },

    async verify(userHandle, tabSessionId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        const { stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const now = Date.now();
        const lease = rowToLease(stmts.getLease.get(key));
        const hasActiveSession = isLeaseActive(lease, now);
        return {
            active: Boolean(normalizedSessionId) && hasActiveSession && lease.tabSessionId === normalizedSessionId,
            hasActiveSession,
        };
    },

    async claim(userHandle, tabSessionId, metadata) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId) {
            throw createActiveSessionError();
        }

        const { db, stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const sanitized = sanitizeMetadata(metadata);

        const txn = db.transaction(() => {
            const now = Date.now();
            maybePruneExpiredOperations(stmts, now);
            const existing = rowToLease(stmts.getLease.get(key));

            if (!isLeaseActive(existing, now) || existing.tabSessionId === normalizedSessionId) {
                const expiresAt = now + LEASE_TTL_MS;
                stmts.upsertLease.run(key, userHandle, normalizedSessionId, now, now, now, expiresAt, JSON.stringify(sanitized));
                return toPublicStatus({
                    userHandle,
                    tabSessionId: normalizedSessionId,
                    claimedAt: now,
                    lastTakeoverAt: now,
                    lastSeenAt: now,
                    expiresAt,
                    metadata: sanitized,
                }, normalizedSessionId, now);
            }

            return toPublicStatus(existing, normalizedSessionId, now);
        });

        return txn.immediate();
    },

    async takeOver(userHandle, tabSessionId, metadata) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId) {
            throw createActiveSessionError();
        }

        const { db, stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const sanitized = sanitizeMetadata(metadata);

        const txn = db.transaction(() => {
            const now = Date.now();
            const expiresAt = now + LEASE_TTL_MS;
            stmts.upsertLease.run(key, userHandle, normalizedSessionId, now, now, now, expiresAt, JSON.stringify(sanitized));
            stmts.cancelUserOperationsExcept.run(now, now + OPERATION_TTL_MS, userHandle, normalizedSessionId);
            return toPublicStatus({
                userHandle,
                tabSessionId: normalizedSessionId,
                claimedAt: now,
                lastTakeoverAt: now,
                lastSeenAt: now,
                expiresAt,
                metadata: sanitized,
            }, normalizedSessionId, now);
        });

        return txn.immediate();
    },

    async heartbeat(userHandle, tabSessionId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId) {
            throw createActiveSessionError();
        }

        const { db, stmts } = openStore();
        const key = getLeaseKey(userHandle);

        const txn = db.transaction(() => {
            const now = Date.now();
            const lease = rowToLease(stmts.getLease.get(key));
            if (!isLeaseActive(lease, now)) {
                if (lease) {
                    stmts.deleteLeaseByKey.run(key);
                }
                return toPublicStatus(null, normalizedSessionId, now);
            }

            if (lease.tabSessionId !== normalizedSessionId) {
                throw createActiveSessionError();
            }

            lease.lastSeenAt = now;
            lease.expiresAt = now + LEASE_TTL_MS;
            stmts.refreshLease.run(lease.lastSeenAt, lease.expiresAt, key, normalizedSessionId);
            return toPublicStatus(lease, normalizedSessionId, now);
        });

        return txn.immediate();
    },

    async assertActive(userHandle, tabSessionId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId) {
            throw createActiveSessionError();
        }

        const { stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const now = Date.now();
        const lease = rowToLease(stmts.getLease.get(key));
        if (!isLeaseActive(lease, now) || lease.tabSessionId !== normalizedSessionId) {
            throw createActiveSessionError();
        }

        return true;
    },

    async release(userHandle, tabSessionId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId) {
            return false;
        }

        const { stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const result = stmts.deleteLeaseIfOwner.run(key, normalizedSessionId);
        return result.changes > 0;
    },

    /** Removes a user's active lease and cancels every in-flight protected operation. */
    async resetUser(userHandle) {
        const { db, stmts } = openStore();
        const key = getLeaseKey(userHandle);

        const txn = db.transaction(() => {
            const now = Date.now();
            const leaseResult = stmts.deleteLeaseByKey.run(key);
            const opsResult = stmts.cancelAllUserOperations.run(now, now + OPERATION_TTL_MS, userHandle);
            return {
                released: leaseResult.changes > 0,
                cancelled: opsResult.changes,
            };
        });

        return txn.immediate();
    },

    async beginOperation(userHandle, tabSessionId, operationType) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId) {
            throw createActiveSessionError();
        }

        const { db, stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const opType = String(operationType || 'write').slice(0, 128);

        const txn = db.transaction(() => {
            const now = Date.now();
            maybePruneExpiredOperations(stmts, now);
            const lease = rowToLease(stmts.getLease.get(key));

            if (!isLeaseActive(lease, now)) {
                if (lease) {
                    stmts.deleteLeaseByKey.run(key);
                }
                throw createActiveSessionError();
            }

            if (lease.tabSessionId !== normalizedSessionId) {
                throw createActiveSessionError();
            }

            const operation = {
                operationId: randomUUID(),
                userHandle,
                tabSessionId: normalizedSessionId,
                operationType: opType,
                startedAt: now,
                lastSeenAt: now,
                expiresAt: now + OPERATION_TTL_MS,
                cancelledAt: null,
            };

            stmts.insertOperation.run(
                operation.operationId,
                operation.userHandle,
                operation.tabSessionId,
                operation.operationType,
                operation.startedAt,
                operation.lastSeenAt,
                operation.expiresAt,
            );
            stmts.refreshLease.run(now, now + LEASE_TTL_MS, key, normalizedSessionId);
            return operation;
        });

        return txn.immediate();
    },

    async endOperation(userHandle, tabSessionId, operationId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId || !operationId) {
            return false;
        }

        const { stmts } = openStore();
        const result = stmts.deleteOperationIfOwner.run(operationId, userHandle, normalizedSessionId);
        return result.changes > 0;
    },

    async cancelOperationsForUserExcept(userHandle, activeTabSessionId) {
        const normalizedSessionId = normalizeTabSessionId(activeTabSessionId);
        const { stmts } = openStore();
        const now = Date.now();
        const result = stmts.cancelUserOperationsExcept.run(now, now + OPERATION_TTL_MS, userHandle, normalizedSessionId);
        return result.changes;
    },

    async assertOperationAllowed(userHandle, tabSessionId, operationId) {
        const normalizedSessionId = normalizeTabSessionId(tabSessionId);
        if (!normalizedSessionId || !operationId) {
            throw createActiveSessionError();
        }

        const { stmts } = openStore();
        const key = getLeaseKey(userHandle);
        const now = Date.now();
        const lease = rowToLease(stmts.getLease.get(key));

        if (!isLeaseActive(lease, now) || lease.tabSessionId !== normalizedSessionId) {
            throw createActiveSessionError();
        }

        const operation = stmts.getOperation.get(operationId);
        if (!operation
            || operation.user_handle !== userHandle
            || operation.tab_session_id !== normalizedSessionId
            || operation.cancelled_at !== null
            || Number(operation.expires_at) <= now) {
            throw createActiveSessionError();
        }

        if (now - Number(operation.last_seen_at) >= OPERATION_TOUCH_INTERVAL_MS) {
            // Another worker can take over between the reads above and these writes.
            if (!stmts.refreshOperation.run(now, now + OPERATION_TTL_MS, operationId).changes) {
                throw createActiveSessionError();
            }
            stmts.refreshLease.run(now, now + LEASE_TTL_MS, key, normalizedSessionId);
        }

        return true;
    },
};

export function sendActiveSessionRequired(response) {
    return response.status(423).json({
        error: ACTIVE_SESSION_ERROR,
        message: ACTIVE_SESSION_LOCK_MESSAGE,
        canTakeOver: true,
    });
}

export function isActiveSessionError(error) {
    return error?.code === ACTIVE_SESSION_ERROR || error?.status === 423;
}
