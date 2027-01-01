import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';

import Database from 'better-sqlite3';
import { CHAT_COMPLETION_SOURCES } from './constants.js';

export const GOOGLE_STATUS_TIMEOUT_MS = 30_000;
export const GOOGLE_RELEASE_DELAY_MS = 25_000;
const OCCUPIED_SLOTS = '(state IN (\'running\', \'cancel_requested\') OR (state = \'deferred\' AND google_job IS NOT NULL))';
// Include pre-migration dispatches and owners still stopping after expiry or cancellation.
const STMB_OCCUPIED_SLOTS = '(state = \'generating\' OR provider_owner IS NOT NULL)';

const SQLITE_BUSY_TIMEOUT_MS = 10_000;
const TERMINAL_JOB_RETENTION_MS = 24 * 60 * 60_000;
const UNRESOLVED_COMPLETED_JOB_RETENTION_MS = 7 * 24 * 60 * 60_000;
const TERMINAL_STATES = new Set(['completed', 'cancelled', 'failed']);
const RECOVERABLE_TYPES = new Set(['normal', 'regenerate', 'continue', 'swipe']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_ROUTING_VALUE_LENGTH = 1024;

let databasePath = null;
let database = null;

function getDatabasePath() {
    return path.join(globalThis.DATA_ROOT, '_generation-jobs', 'jobs.sqlite');
}

function getUserKey(userHandle) {
    if (typeof userHandle !== 'string' || !userHandle) {
        throw new TypeError('Generation job user handle is required.');
    }
    return createHash('sha256').update(userHandle).digest('hex');
}

/** Adds one generation-job column while the caller holds the migration transaction. */
function ensureGenerationJobColumn(db, name, definition, table = 'generation_jobs') {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some(column => column.name === name)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
    }
}

function openDatabase() {
    const nextPath = getDatabasePath();
    if (database?.open && databasePath === nextPath) {
        return database;
    }

    database?.close();
    databasePath = nextPath;
    mkdirSync(path.dirname(databasePath), { recursive: true });
    database = new Database(databasePath);
    database.pragma(`busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
    database.pragma('journal_mode = WAL');
    database.pragma('synchronous = NORMAL');
    database.pragma('foreign_keys = ON');
    database.exec(`
        CREATE TABLE IF NOT EXISTS generation_jobs (
            id TEXT PRIMARY KEY,
            user_key TEXT NOT NULL,
            request_fingerprint TEXT NOT NULL,
            state TEXT NOT NULL,
            request_id TEXT,
            response_headers_json TEXT,
            result_json TEXT,
            recovery_json TEXT,
            resolved_at INTEGER,
            cancel_requested_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            finished_at INTEGER,
            last_event_sequence INTEGER NOT NULL DEFAULT 0,
            slot_type TEXT
        );
        CREATE TABLE IF NOT EXISTS generation_events (
            job_id TEXT NOT NULL,
            sequence INTEGER NOT NULL,
            event_block TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (job_id, sequence),
            FOREIGN KEY (job_id) REFERENCES generation_jobs(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS generation_cancellations (
            id TEXT NOT NULL,
            user_key TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (id, user_key)
        );
        CREATE TABLE IF NOT EXISTS stmb_jobs (
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, user_key TEXT NOT NULL, handle TEXT NOT NULL,
            chat_key TEXT NOT NULL, fingerprint TEXT NOT NULL, authorization TEXT NOT NULL,
            input TEXT NOT NULL, state TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
            created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, lease_until INTEGER, token TEXT,
            draft TEXT, result TEXT, resume_state TEXT, slot_type TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_stmb_owner ON stmb_jobs(owner, updated_at);
        CREATE INDEX IF NOT EXISTS idx_stmb_queue ON stmb_jobs(state, created_at);
        CREATE INDEX IF NOT EXISTS idx_stmb_chat ON stmb_jobs(owner, chat_key, created_at);
        CREATE TABLE IF NOT EXISTS stmb_job_actions (
            job_id TEXT NOT NULL REFERENCES stmb_jobs(id) ON DELETE CASCADE,
            action_id TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL,
            PRIMARY KEY (job_id, action_id)
        );
    `);
    const migrate = database.transaction(() => {
        ensureGenerationJobColumn(database, 'recovery_json', 'recovery_json TEXT');
        ensureGenerationJobColumn(database, 'resolved_at', 'resolved_at INTEGER');
        ensureGenerationJobColumn(database, 'slot_type', 'slot_type TEXT');
        ensureGenerationJobColumn(database, 'google_retry_json', 'google_retry_json TEXT');
        ensureGenerationJobColumn(database, 'google_mode', 'google_mode TEXT');
        ensureGenerationJobColumn(database, 'google_job', 'google_job TEXT');
        ensureGenerationJobColumn(database, 'display_chat_json', 'display_chat_json TEXT');
        ensureGenerationJobColumn(database, 'provider_owner', 'provider_owner TEXT', 'stmb_jobs');
    });
    migrate.immediate();
    database.exec(`
        CREATE INDEX IF NOT EXISTS idx_stmb_provider ON stmb_jobs(user_key, slot_type) WHERE ${STMB_OCCUPIED_SLOTS};
        CREATE INDEX IF NOT EXISTS idx_generation_jobs_user_updated
            ON generation_jobs(user_key, updated_at);
        CREATE INDEX IF NOT EXISTS idx_generation_jobs_user_recovery
            ON generation_jobs(user_key, resolved_at, created_at)
            WHERE recovery_json IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_generation_google_active
            ON generation_jobs(state) WHERE google_job IS NOT NULL AND state IN ('running','cancel_requested','deferred');
        CREATE INDEX IF NOT EXISTS idx_generation_jobs_scheduler
            ON generation_jobs(state, created_at);
    `);
    return database;
}

/** Share the generation database and its WAL transaction boundaries with private MemoryBooks jobs. */
export function openStmbJobDatabase() {
    return openDatabase();
}

function parseJson(value, fallback = null) {
    if (typeof value !== 'string' || !value) {
        return fallback;
    }

    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

function serializeJob(row) {
    if (!row) {
        return null;
    }

    const result = parseJson(row.result_json);
    const recovery = parseJson(row.recovery_json);
    const googleJob = parseJson(row.google_job);
    const googleStatus = googleJobStatus(row, googleJob);
    if (recovery && row.state === 'failed' && googleStatus.google?.managed && googleStatus.google.status === 'failed'
        && (googleJob?.hasPartialReply === true || result?.choices?.[0]?.message?.content)) {
        recovery.hasPartialReply = true;
    }
    return {
        id: row.id,
        state: row.state,
        requestId: row.request_id || null,
        responseHeaders: parseJson(row.response_headers_json, {}),
        result,
        googleRetry: parseJson(row.google_retry_json) ?? googleJob?.googleRetry ?? null,
        ...googleStatus,
        recovery,
        resolvedAt: row.resolved_at || null,
        cancelRequestedAt: row.cancel_requested_at || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        finishedAt: row.finished_at || null,
        lastEventSequence: row.last_event_sequence,
        slotType: row.slot_type || null,
    };
}

function isValidRoutingValue(value, required = false) {
    const normalized = String(value || '');
    return normalized.length <= MAX_ROUTING_VALUE_LENGTH && (!required || normalized.length > 0);
}

/** Strips untrusted recovery metadata down to content-free routing fields. */
function normalizeGenerationRecovery(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }

    if (value.chatCompletionSource !== undefined && !Object.values(CHAT_COMPLETION_SOURCES).includes(value.chatCompletionSource)) {
        return null;
    }
    if (value.model !== undefined && value.model !== null
        && (typeof value.model !== 'string' || value.model.length > MAX_ROUTING_VALUE_LENGTH)) {
        return null;
    }
    const type = String(value.type || 'normal');
    const chatIdentity = value.chatIdentity;
    const anchorMessageUuid = String(value.anchorMessageUuid || '');
    const outputMessageUuid = String(value.outputMessageUuid || '');
    const createdAt = Number(value.createdAt);
    const startedAt = Number(value.startedAt);
    if (!RECOVERABLE_TYPES.has(type)
        || !chatIdentity || typeof chatIdentity !== 'object' || Array.isArray(chatIdentity)
        || !isValidRoutingValue(chatIdentity.chatId, true)
        || !isValidRoutingValue(chatIdentity.groupId)
        || !isValidRoutingValue(chatIdentity.characterId)
        || !isValidRoutingValue(chatIdentity.characterAvatar)
        || !UUID_PATTERN.test(anchorMessageUuid)
        || !Number.isFinite(createdAt) || createdAt <= 0
        || !Number.isFinite(startedAt) || startedAt <= 0
        || (['normal', 'regenerate'].includes(type) && !UUID_PATTERN.test(outputMessageUuid))
        || (!['normal', 'regenerate'].includes(type) && outputMessageUuid)) {
        return null;
    }

    const swipeTarget = value.swipeTarget && typeof value.swipeTarget === 'object' && !Array.isArray(value.swipeTarget)
        ? {
            messageId: Number(value.swipeTarget.messageId),
            swipeId: Number(value.swipeTarget.swipeId),
            swipeUuid: String(value.swipeTarget.swipeUuid || ''),
            previousSwipeId: Number(value.swipeTarget.previousSwipeId),
        }
        : null;
    if (swipeTarget && (!Number.isInteger(swipeTarget.messageId) || swipeTarget.messageId < 0
        || !Number.isInteger(swipeTarget.swipeId) || swipeTarget.swipeId < 0
        || !UUID_PATTERN.test(swipeTarget.swipeUuid)
        || !Number.isInteger(swipeTarget.previousSwipeId) || swipeTarget.previousSwipeId < 0)) {
        return null;
    }
    if ((type === 'swipe') !== Boolean(swipeTarget)) {
        return null;
    }

    const forceChid = value.forceChid === null || value.forceChid === undefined
        ? null
        : Number(value.forceChid);
    if (forceChid !== null && (!Number.isInteger(forceChid) || forceChid < 0)) {
        return null;
    }

    return {
        type,
        chatIdentity: {
            groupId: String(chatIdentity.groupId || ''),
            characterId: String(chatIdentity.characterId || ''),
            characterAvatar: String(chatIdentity.characterAvatar || ''),
            chatId: String(chatIdentity.chatId),
        },
        anchorMessageUuid,
        outputMessageUuid,
        createdAt,
        startedAt,
        stream: value.stream !== false,
        canMultiSwipe: Boolean(value.canMultiSwipe),
        ...(value.chatCompletionSource !== undefined ? { chatCompletionSource: value.chatCompletionSource } : {}),
        ...(value.model !== undefined ? { model: value.model } : {}),
        forceChid,
        swipeTarget,
    };
}

function getAuthorizedRow(db, id, userHandle) {
    return db.prepare(`
        SELECT * FROM generation_jobs WHERE id = ? AND user_key = ?
    `).get(String(id || ''), getUserKey(userHandle));
}

/** Applies terminal and unresolved-recovery retention without deleting healthy work. */
function pruneExpiredJobs(db, now = Date.now()) {
    db.prepare('DELETE FROM generation_cancellations WHERE created_at < ?').run(now - UNRESOLVED_COMPLETED_JOB_RETENTION_MS);
    db.prepare(`
        DELETE FROM generation_jobs
        WHERE (state = 'completed' AND recovery_json IS NOT NULL AND resolved_at IS NULL AND finished_at < @unresolvedCutoff)
           OR (state = 'completed' AND recovery_json IS NOT NULL AND resolved_at < @terminalCutoff)
           OR (state = 'completed' AND recovery_json IS NULL AND finished_at < @terminalCutoff)
           OR (state IN ('cancelled', 'failed') AND finished_at < @terminalCutoff)
    `).run({
        unresolvedCutoff: now - UNRESOLVED_COMPLETED_JOB_RETENTION_MS,
        terminalCutoff: now - TERMINAL_JOB_RETENTION_MS,
    });
}

/** Validates and canonicalizes the content-free recovery target for idempotency checks. */
function serializeRecovery(recovery) {
    const normalizedRecovery = recovery === null ? null : normalizeGenerationRecovery(recovery);
    if (recovery !== null && !normalizedRecovery) {
        const error = new Error('Generation recovery metadata is invalid.');
        error.status = 400;
        throw error;
    }
    return normalizedRecovery ? JSON.stringify(normalizedRecovery) : null;
}

/** Validates duplicate admission without creating a job or reading the chat again. */
export function getMatchingGenerationJob({ id, userHandle, requestFingerprint, recovery = null }) {
    const userKey = getUserKey(userHandle);
    const recoveryJson = serializeRecovery(recovery);
    const existing = openDatabase().prepare('SELECT * FROM generation_jobs WHERE id = ?').get(id);
    if (!existing) {
        if (openDatabase().prepare('SELECT 1 FROM generation_cancellations WHERE id = ? AND user_key = ?').get(id, userKey)) {
            throw Object.assign(new Error('Generation was cancelled.'), { status: 409, code: 'generation_cancelled' });
        }
        return null;
    }
    if (existing.user_key !== userKey || existing.request_fingerprint !== requestFingerprint || existing.recovery_json !== recoveryJson) {
        const error = new Error(existing.user_key === userKey
            ? 'Generation ID was already used for a different request or recovery target.'
            : 'Generation ID is not available.');
        error.status = 409;
        throw error;
    }
    return { created: false, job: serializeJob(existing) };
}

/** Creates an idempotent job without persisting prompt content. */
export function createGenerationJob({ id, userHandle, requestFingerprint, requestId, recovery = null, limits = null, chatRef = null }) {
    const db = openDatabase();
    const now = Date.now();
    const userKey = getUserKey(userHandle);
    const recoveryJson = serializeRecovery(recovery);
    // Quiet and impersonation jobs have no recovery record.
    const displayChat = !recoveryJson && chatRef ? JSON.stringify({
        chatId: chatRef.type === 'group' ? chatRef.chatId : chatRef.fileName,
        characterAvatar: chatRef.type === 'character' ? chatRef.avatarUrl : null,
    }) : null;
    const admit = db.transaction(() => {
        pruneExpiredJobs(db, now);
        const existing = getMatchingGenerationJob({ id, userHandle, requestFingerprint, recovery });
        if (existing) return existing;

        const maxConcurrentPerUser = Number(limits?.maxConcurrentPerUser);
        const configuredQueuedPerUser = Number(limits?.maxQueuedPerUser);
        const maxQueuedPerUser = Number.isInteger(configuredQueuedPerUser) && configuredQueuedPerUser >= 0
            ? configuredQueuedPerUser
            : 0;
        if (Number.isInteger(maxConcurrentPerUser) && maxConcurrentPerUser > 0
            && maxQueuedPerUser >= 0) {
            const userActive = db.prepare(`
                SELECT COUNT(*) AS count FROM generation_jobs
                WHERE user_key = ? AND (state = 'queued' OR ${OCCUPIED_SLOTS})
            `).get(userKey).count;
            if (userActive >= maxConcurrentPerUser + maxQueuedPerUser) {
                const error = new Error('Per-user generation queue is full.');
                error.status = 429;
                error.code = 'generation_user_limit_reached';
                throw error;
            }
        }

        const maxQueuedGlobal = Number(limits?.maxQueuedGlobal);
        if (Number.isInteger(maxQueuedGlobal) && maxQueuedGlobal >= 0) {
            const queued = db.prepare('SELECT COUNT(*) AS count FROM generation_jobs WHERE state = ?').get('queued').count;
            if (queued >= maxQueuedGlobal) {
                const error = new Error('Generation queue is full.');
                error.status = 503;
                error.code = 'generation_queue_full';
                throw error;
            }
        }

        db.prepare(`
            INSERT INTO generation_jobs (
                id, user_key, request_fingerprint, state, request_id, recovery_json, display_chat_json, created_at, updated_at
            ) VALUES (?, ?, ?, 'queued', ?, ?, ?, ?, ?)
        `).run(id, userKey, requestFingerprint, requestId, recoveryJson, displayChat, now, now);
        return { created: true, job: serializeJob(db.prepare('SELECT * FROM generation_jobs WHERE id = ?').get(id)) };
    });
    return admit.immediate();
}

/** Returns a generation job only when it belongs to the authenticated user. */
export function getGenerationJob(id, userHandle) {
    return serializeJob(getAuthorizedRow(openDatabase(), id, userHandle));
}

/** Lists unresolved content-free recovery records for the authenticated user. */
export function listGenerationRecoveries(userHandle, limit = 100) {
    const db = openDatabase();
    pruneExpiredJobs(db);
    // Recovery is currently single-generation UI state; paginate if users can retain over 100 concurrent jobs.
    return db.prepare(`
        SELECT * FROM generation_jobs
        WHERE user_key = ? AND recovery_json IS NOT NULL AND resolved_at IS NULL
        ORDER BY created_at
        LIMIT ?
    `).all(getUserKey(userHandle), Math.min(100, Math.max(1, Number(limit) || 100))).map(serializeJob);
}

/** Reads scheduling and chat label fields for active jobs owned by this account. */
export function listActiveGenerationJobs(userHandle) {
    return openDatabase().prepare(`
        SELECT id, state, google_job, google_mode, cancel_requested_at, created_at AS createdAt, updated_at AS updatedAt,
            coalesce(json_extract(recovery_json, '$.chatIdentity.chatId'), json_extract(display_chat_json, '$.chatId')) AS chatId,
            json_extract(recovery_json, '$.chatIdentity.groupId') AS groupId,
            coalesce(json_extract(recovery_json, '$.chatIdentity.characterAvatar'), json_extract(display_chat_json, '$.characterAvatar')) AS characterAvatar
        FROM generation_jobs
        WHERE user_key = ? AND (
            state IN ('queued', 'running', 'cancel_requested', 'deferred')
            OR (state = 'failed' AND google_job IS NOT NULL AND recovery_json IS NOT NULL AND resolved_at IS NULL)
        )
        ORDER BY created_at, id
    `).all(getUserKey(userHandle)).map(({ google_job, google_mode, cancel_requested_at, ...job }) => ({
        ...job, ...googleJobStatus({ google_job, google_mode, cancel_requested_at, state: job.state }),
    }));
}

/** Marks a recovery record as durably handled by the chat mutation path. */
export function resolveGenerationRecovery(id, userHandle) {
    const db = openDatabase();
    const now = Date.now();
    db.prepare(`
        UPDATE generation_jobs SET resolved_at = COALESCE(resolved_at, ?), updated_at = ?
        WHERE id = ? AND user_key = ? AND recovery_json IS NOT NULL AND (google_job IS NULL OR state IN ('completed', 'failed', 'cancelled'))
    `).run(now, now, id, getUserKey(userHandle));
    return serializeJob(getAuthorizedRow(db, id, userHandle));
}

/** Marks a queued job as running. */
export function markGenerationJobRunning(id, userHandle) {
    const now = Date.now();
    const db = openDatabase();
    const result = db.prepare(`
        UPDATE generation_jobs SET state = 'running', updated_at = ?
        WHERE id = ? AND user_key = ? AND state = 'queued'
    `).run(now, id, getUserKey(userHandle));
    return { claimed: result.changes === 1, job: serializeJob(getAuthorizedRow(db, id, userHandle)) };
}

/**
 * Atomically selects the next fair job and claims the requested job only when it wins.
 */
export function claimScheduledGenerationJob(id, userHandle, limits, stmbToken = null) {
    const db = openDatabase();
    const userKey = getUserKey(userHandle);
    const maxConcurrentGlobal = Math.max(1, Number(limits?.maxConcurrentGlobal) || 1);
    const reservedFirstGenerationSlots = Math.min(
        maxConcurrentGlobal,
        Math.max(0, Number(limits?.reservedFirstGenerationSlots) || 0),
    );
    const generalCapacity = maxConcurrentGlobal - reservedFirstGenerationSlots;
    const maxConcurrentPerUser = Math.max(1, Number(limits?.maxConcurrentPerUser) || 1);
    const secondaryPriorityAgeMs = Math.max(0, Number(limits?.secondaryPriorityAgeMs) || 0);
    const staleOwnerMs = Math.max(1, Number(limits?.staleOwnerMs) || 45_000);

    const claim = db.transaction(() => {
        const now = Date.now();
        finalizeStaleGenerationJobsInTransaction(db, now - staleOwnerMs);
        const requested = stmbToken ? db.prepare("SELECT id, state FROM stmb_jobs WHERE id = ? AND user_key = ? AND token = ? AND lease_until > ?")
            .get(id, userKey, stmbToken, now) : db.prepare(`
            SELECT * FROM generation_jobs WHERE id = ? AND user_key = ?
        `).get(id, userKey);
        if (!requested || requested.state !== 'queued') {
            return { claimed: false, job: stmbToken ? null : serializeJob(requested) };
        }

        const runningRows = db.prepare(`
            SELECT user_key, slot_type FROM generation_jobs
            WHERE ${OCCUPIED_SLOTS}
            UNION ALL SELECT user_key, slot_type FROM stmb_jobs
            WHERE ${STMB_OCCUPIED_SLOTS}
        `).all();
        if (runningRows.length >= maxConcurrentGlobal) {
            return { claimed: false, job: serializeJob(requested) };
        }

        const runningByUser = new Map();
        let reservedUsed = 0;
        let generalUsed = 0;
        for (const row of runningRows) {
            runningByUser.set(row.user_key, (runningByUser.get(row.user_key) || 0) + 1);
            if (row.slot_type === 'reserved') {
                reservedUsed++;
            } else {
                generalUsed++;
            }
        }

        if ((runningByUser.get(userKey) || 0) >= maxConcurrentPerUser) {
            return { claimed: false, job: serializeJob(requested) };
        }

        const queuedRows = db.prepare(`
            SELECT id, user_key, created_at FROM generation_jobs
            WHERE state = 'queued'
            UNION ALL SELECT id, user_key, created_at FROM stmb_jobs
            WHERE state = 'queued' AND lease_until > ?
            ORDER BY created_at, id
        `).all(now);
        const takeSlot = slot => {
            const updated = db.prepare(`UPDATE stmb_jobs SET state = 'generating', slot_type = ?, provider_owner = ?, updated_at = ?, version = version + 1
                WHERE id = ? AND token = ? AND state = 'queued' AND provider_owner IS NULL`)
                .run(slot, `${process.pid}:${stmbToken}`, now, id, stmbToken);
            return { claimed: updated.changes === 1 };
        };
        const oldestQueuedByUser = new Map();
        for (const row of queuedRows) {
            if (!oldestQueuedByUser.has(row.user_key)) {
                oldestQueuedByUser.set(row.user_key, row.id);
            }
        }
        const candidates = queuedRows
            .filter(row => (runningByUser.get(row.user_key) || 0) < maxConcurrentPerUser)
            .map(row => ({
                ...row,
                first: !runningByUser.has(row.user_key) && oldestQueuedByUser.get(row.user_key) === row.id,
                aged: now - row.created_at >= secondaryPriorityAgeMs,
            }));

        let reservedWinner = null;
        if (reservedUsed < reservedFirstGenerationSlots) {
            reservedWinner = candidates.find(candidate => candidate.first) || null;
        }
        if (reservedWinner?.id === id) {
            if (stmbToken) return takeSlot('reserved');
            const updated = db.prepare(`
                UPDATE generation_jobs SET state = 'running', slot_type = 'reserved', updated_at = ?
                WHERE id = ? AND user_key = ? AND state = 'queued'
            `).run(now, id, userKey);
            return { claimed: updated.changes === 1, job: serializeJob(getAuthorizedRow(db, id, userHandle)) };
        }

        if (generalUsed >= generalCapacity) {
            return { claimed: false, job: serializeJob(requested) };
        }
        const generalWinner = candidates
            .filter(candidate => candidate.id !== reservedWinner?.id)
            .sort((left, right) => {
                const leftPriority = left.first || left.aged ? 0 : 1;
                const rightPriority = right.first || right.aged ? 0 : 1;
                return leftPriority - rightPriority || left.created_at - right.created_at || left.id.localeCompare(right.id);
            })[0];
        if (generalWinner?.id !== id) {
            return { claimed: false, job: serializeJob(requested) };
        }

        if (stmbToken) return takeSlot('general');
        const updated = db.prepare(`
            UPDATE generation_jobs SET state = 'running', slot_type = 'general', updated_at = ?
            WHERE id = ? AND user_key = ? AND state = 'queued'
        `).run(now, id, userKey);
        return { claimed: updated.changes === 1, job: serializeJob(getAuthorizedRow(db, id, userHandle)) };
    });
    return claim.immediate();
}

/** Refreshes the owner heartbeat without changing externally visible state. */
export function touchGenerationJob(id, userHandle) {
    openDatabase().prepare(`
        UPDATE generation_jobs SET updated_at = ? WHERE id = ? AND user_key = ? AND google_job IS NULL
    `).run(Date.now(), id, getUserKey(userHandle));
}

/** Publishes only the non-stream job's retry counters to authenticated result polling. */
export function setGenerationGoogleRetry(id, userHandle, attempt, limit) {
    openDatabase().prepare(`
        UPDATE generation_jobs SET google_retry_json = ?, updated_at = ?
        WHERE id = ? AND user_key = ? AND google_job IS NULL AND state = 'running'
    `).run(JSON.stringify({ attempt, limit }), Date.now(), id, getUserKey(userHandle));
}

/** Persists safe response headers needed by a reconnecting client. */
export function setGenerationJobResponseHeaders(id, userHandle, headers) {
    openDatabase().prepare(`
        UPDATE generation_jobs SET response_headers_json = ?, updated_at = ?
        WHERE id = ? AND user_key = ? AND google_job IS NULL
    `).run(JSON.stringify(headers || {}), Date.now(), id, getUserKey(userHandle));
}

/** Appends one complete SSE event block and returns its durable sequence. */
export function appendGenerationEvent(id, userHandle, eventBlock) {
    const db = openDatabase();
    const userKey = getUserKey(userHandle);
    const append = db.transaction(() => {
        const row = db.prepare(`
            SELECT state, last_event_sequence FROM generation_jobs WHERE id = ? AND user_key = ? AND google_job IS NULL
        `).get(id, userKey);
        if (!row || TERMINAL_STATES.has(row.state)) {
            return null;
        }

        const sequence = Number(row.last_event_sequence) + 1;
        const now = Date.now();
        db.prepare(`
            INSERT INTO generation_events (job_id, sequence, event_block, created_at)
            VALUES (?, ?, ?, ?)
        `).run(id, sequence, String(eventBlock), now);
        db.prepare(`
            UPDATE generation_jobs SET last_event_sequence = ?, updated_at = ?
            WHERE id = ? AND user_key = ? AND google_job IS NULL
        `).run(sequence, now, id, userKey);
        return sequence;
    });
    return append.immediate();
}

/** Completes an already requested cancellation when its owner has stopped reporting. */
function finalizeStaleRow(db, row) {
    const eventBlocks = ['data: {"error":{"message":"Generation was cancelled."}}', 'data: [DONE]'];
    const now = Date.now();
    let sequence = Number(row.last_event_sequence);
    const insertEvent = db.prepare(`
        INSERT INTO generation_events (job_id, sequence, event_block, created_at)
        VALUES (?, ?, ?, ?)
    `);
    for (const eventBlock of eventBlocks) {
        insertEvent.run(row.id, ++sequence, eventBlock, now);
    }
    db.prepare(`
        UPDATE generation_jobs
        SET state = 'cancelled', last_event_sequence = ?,
            resolved_at = CASE WHEN recovery_json IS NOT NULL
                THEN COALESCE(resolved_at, ?) ELSE resolved_at END,
            updated_at = ?, finished_at = ?
        WHERE id = ? AND user_key = ?
    `).run(sequence, now, now, now, row.id, row.user_key);
    return serializeJob(db.prepare('SELECT * FROM generation_jobs WHERE id = ?').get(row.id));
}

/** Finalizes only requested cancellations under the generation-job write transaction. */
function finalizeStaleGenerationJobsInTransaction(db, staleBefore) {
    return db.prepare(`
        SELECT * FROM generation_jobs
        WHERE state = 'cancel_requested' AND google_job IS NULL AND updated_at <= ?
        ORDER BY created_at, id
    `).all(staleBefore).map(row => finalizeStaleRow(db, row));
}

/** Completes requested cancellations whose owners have stopped reporting. */
export function finalizeStaleGenerationJobs(staleBefore) {
    const db = openDatabase();
    const finalize = db.transaction(() => finalizeStaleGenerationJobsInTransaction(db, staleBefore));
    return finalize.immediate();
}

/** Completes a requested cancellation; heartbeat age alone never fails a job. */
export function finalizeStaleGenerationJob(id, userHandle, staleBefore) {
    const db = openDatabase();
    const finalize = db.transaction(() => {
        const row = getAuthorizedRow(db, id, userHandle);
        if (!row || row.google_job || row.state !== 'cancel_requested' || row.updated_at > staleBefore) {
            return serializeJob(row);
        }

        return finalizeStaleRow(db, row);
    });
    return finalize.immediate();
}

/** Reads a bounded ordered page of replayable SSE events. */
export function getGenerationEventsAfter(id, userHandle, afterSequence, limit = 256) {
    const db = openDatabase();
    const job = getAuthorizedRow(db, id, userHandle);
    if (!job) {
        return null;
    }

    const events = db.prepare(`
        SELECT sequence, event_block AS eventBlock
        FROM generation_events
        WHERE job_id = ? AND sequence > ?
        ORDER BY sequence
        LIMIT ?
    `).all(id, Math.max(0, Number(afterSequence) || 0), Math.min(1024, Math.max(1, Number(limit) || 256)));
    return { job: serializeJob(job), events };
}

/** Stores a non-stream provider result for resumable retrieval. */
export function setGenerationJobResult(id, userHandle, result) {
    openDatabase().prepare(`
        UPDATE generation_jobs SET result_json = ?, updated_at = ?
        WHERE id = ? AND user_key = ? AND google_job IS NULL
    `).run(JSON.stringify(result), Date.now(), id, getUserKey(userHandle));
}

/** Durably requests cancellation from whichever PM2 worker owns the provider call. */
export function requestGenerationCancellation(id, userHandle, intent = 'automatic_abort') {
    const db = openDatabase();
    return db.transaction(() => cancelGenerationInTransaction(db, id, userHandle, intent)).immediate();
}

/** Records cancellation even before admission, atomically with job creation across workers. */
function cancelGenerationInTransaction(db, id, userHandle, intent) {
    const row = getAuthorizedRow(db, id, userHandle);
    if (intent === 'release') {
        if (!row?.google_job) return null;
        const job = parseJson(row.google_job);
        if (row.state === 'cancelled' && job.status === 'locally_released') return serializeJob(row);
        if (!googleJobStatus(row, job).google.canRelease) return null;
        writeGoogleCheckpoint(db, row, { ...job, status: 'locally_released' }, 'cancelled');
        return serializeJob(getAuthorizedRow(db, id, userHandle));
    }
    if (intent === 'discard' && (!row?.recovery_json || !['completed', 'failed'].includes(row.state))) return null;
    if (row?.google_job && intent !== 'user_stop' && intent !== 'discard') {
        return { ...serializeJob(row), ignored: true };
    }
    if (row?.google_job && intent === 'user_stop' && ['completed', 'failed'].includes(row.state)) {
        return { ...serializeJob(row), ignored: true };
    }
    if (!row) {
        db.prepare(`INSERT INTO generation_cancellations (id, user_key, created_at) VALUES (?, ?, ?)
            ON CONFLICT (id, user_key) DO UPDATE SET created_at = excluded.created_at`)
            .run(id, getUserKey(userHandle), Date.now());
        return { id, state: 'cancelled' };
    }
    if (TERMINAL_STATES.has(row.state)) {
        if (parseJson(row.google_job)?.status === 'unverified') return serializeJob(row);
        if (row.recovery_json && !row.resolved_at) {
            const now = Date.now();
            db.prepare(`
                UPDATE generation_jobs SET resolved_at = ?, updated_at = ?
                WHERE id = ? AND user_key = ?
            `).run(now, now, id, getUserKey(userHandle));
            return serializeJob(getAuthorizedRow(db, id, userHandle));
        }
        return serializeJob(row);
    }

    const now = Date.now();
    const userKey = getUserKey(userHandle);
    if (row.google_job) {
        const firstStop = !row.cancel_requested_at;
        const job = parseJson(row.google_job);
        const startCancellation = canStartDeferredCancellation(row, job);
        if (startCancellation) {
            job.checkUntil = 0;
            job.epoch++;
            job.cancelPending = true;
            job.status = 'stopping';
        }
        db.prepare(`UPDATE generation_jobs SET google_job = ?, cancel_requested_at = COALESCE(cancel_requested_at, ?),
            state = CASE WHEN state = 'deferred' AND NOT ? THEN state ELSE 'cancel_requested' END
            WHERE id = ? AND user_key = ?`).run(JSON.stringify(job), now, Number(startCancellation), id, userKey);
        return { ...serializeJob(getAuthorizedRow(db, id, userHandle)), firstStop, startCancellation };
    }
    const queued = db.prepare(`
        UPDATE generation_jobs
        SET state = 'cancelled', cancel_requested_at = ?, resolved_at = COALESCE(resolved_at, ?), updated_at = ?, finished_at = ?
        WHERE id = ? AND user_key = ? AND state = 'queued'
    `).run(now, now, now, now, id, userKey);
    if (queued.changes === 1) {
        return serializeJob(getAuthorizedRow(db, id, userHandle));
    }

    db.prepare(`
        UPDATE generation_jobs
        SET state = 'cancel_requested', cancel_requested_at = COALESCE(cancel_requested_at, ?),
            resolved_at = COALESCE(resolved_at, ?), updated_at = ?
        WHERE id = ? AND user_key = ? AND state IN ('running', 'cancel_requested')
    `).run(now, now, now, id, userKey);
    return serializeJob(getAuthorizedRow(db, id, userHandle));
}

/** Returns whether a durable cancellation order is pending. */
export function isGenerationCancellationRequested(id, userHandle) {
    const row = getAuthorizedRow(openDatabase(), id, userHandle);
    return Boolean(row?.cancel_requested_at) || row?.state === 'cancel_requested';
}

/** Performs a compare-and-set terminal transition. */
export function finishGenerationJob(id, userHandle, state) {
    if (!TERMINAL_STATES.has(state)) {
        throw new TypeError(`Invalid terminal generation state: ${state}`);
    }

    const db = openDatabase();
    const now = Date.now();
    const terminalUpdate = state !== 'cancelled' ? db.prepare(`
        UPDATE generation_jobs
        SET state = ?, updated_at = ?, finished_at = ?
        WHERE id = ? AND user_key = ? AND google_job IS NULL
          AND state IN ('queued', 'running')
    `) : db.prepare(`
        UPDATE generation_jobs
        SET state = ?, resolved_at = CASE WHEN recovery_json IS NOT NULL
                THEN COALESCE(resolved_at, ?) ELSE resolved_at END,
            updated_at = ?, finished_at = ?
        WHERE id = ? AND user_key = ? AND google_job IS NULL
          AND state IN ('queued', 'running', 'cancel_requested')
    `);
    if (state === 'cancelled') {
        terminalUpdate.run(state, now, now, now, id, getUserKey(userHandle));
    } else {
        terminalUpdate.run(state, now, now, id, getUserKey(userHandle));
    }
    return serializeJob(getAuthorizedRow(db, id, userHandle));
}

/** Closes the process-local SQLite handle, primarily for shutdown and tests. */
export function closeGenerationJobStore() {
    database?.close();
    database = null;
    databasePath = null;
}

/** A recorded Stop can precede credential recovery. Only dispatch consumes the cancellation attempt. */
function canStartDeferredCancellation(row, job) {
    return row.state === 'deferred' && Boolean(job.interactionId) && !job.cancelDispatched;
}

/** Only these provider fields may be returned to a client. */
function googleJobStatus(row, googleJob = parseJson(row.google_job)) {
    const job = googleJob || (row.google_mode && { mode: row.google_mode });
    if (!job) return {};
    if (!row.google_job) return { google: { managed: false, mode: job.mode } };
    const now = Date.now();
    const paused = row.state === 'deferred';
    const holdsSlot = paused || ['running', 'cancel_requested'].includes(row.state);
    const releaseAt = holdsSlot && row.cancel_requested_at ? row.cancel_requested_at + GOOGLE_RELEASE_DELAY_MS : null;
    let status = job.status;
    if (paused && !job.interactionId) status = 'submission_unconfirmed';
    if (row.state === 'cancel_requested') status = 'stopping';
    const canRelease = holdsSlot && (paused || (releaseAt !== null && now >= releaseAt));
    return { google: { managed: true, mode: job.mode, status, holdsSlot, releaseAt, canRelease,
        canRetryCancellation: Boolean(row.cancel_requested_at) && canStartDeferredCancellation(row, job),
        canCheck: paused && Boolean(job.interactionId) && !(job.checkUntil > now) } };
}

/** Write the translated blocks and their bookmark under the same SQLite write lock. */
function writeGoogleCheckpoint(db, row, job, state, blocks = [], result = null) {
    const now = Date.now();
    let sequence = row.last_event_sequence;
    for (const block of blocks) {
        db.prepare('INSERT INTO generation_events (job_id, sequence, event_block, created_at) VALUES (?, ?, ?, ?)')
            .run(row.id, ++sequence, block, now);
    }
    const terminal = TERMINAL_STATES.has(state);
    const stored = terminal ? {
        mode: job.mode, status: job.status, googleRetry: job.googleRetry,
        ...(job.hasPartialReply === true ? { hasPartialReply: true } : {}),
    } : job;
    db.prepare(`UPDATE generation_jobs SET google_job = ?, state = ?, last_event_sequence = ?, updated_at = ?,
        slot_type = CASE WHEN ? THEN NULL ELSE slot_type END, finished_at = ?,
        resolved_at = CASE WHEN ? THEN ? ELSE resolved_at END, result_json = CASE WHEN ? THEN NULL ELSE COALESCE(?, result_json) END
        WHERE id = ? AND user_key = ?`).run(stored ? JSON.stringify(stored) : null, state, sequence, now,
        Number(terminal), terminal ? now : null, Number(state === 'cancelled'), now,
        Number(state === 'cancelled'), result ? JSON.stringify(result) : null, row.id, row.user_key);
}

/** Bind the remote request to an already admitted and scheduled generation before dispatch. */
export function beginGoogleJob(id, handle, metadata) {
    const db = openDatabase();
    return db.transaction(() => {
        const row = getAuthorizedRow(db, id, handle);
        if (!row || row.state !== 'running' || row.google_job) throw new Error('Generation unavailable.');
        const job = { ...metadata, epoch: 1, mode: 'pending', status: 'starting', cursor: null };
        writeGoogleCheckpoint(db, row, job, 'running');
        return job;
    }).immediate();
}

/** Compare the owner and previous opaque cursor before accepting any provider output. */
export function checkpointGoogleJob(id, handle, job, changes = {}, blocks = [], state, result) {
    const db = openDatabase();
    return db.transaction(() => {
        const row = getAuthorizedRow(db, id, handle);
        const current = parseJson(row?.google_job);
        if (!current || current.epoch !== job.epoch || current.cursor !== job.cursor || !current.epoch
            || current.interactionId !== job.interactionId) return false;
        if (current.released || current.cancelPending || (row.state === 'deferred' && !(current.checkUntil > Date.now()))) return false;
        if (row.cancel_requested_at && ['completed', 'failed'].includes(state)) {
            // Stop won the race with a definitive outcome. Commit only the cancellation.
            const stopped = { ...current, status: changes.status === 'cancelled' ? 'cancelled' : 'ended' };
            writeGoogleCheckpoint(db, row, stopped, 'cancelled', current.stream ? ['data: [DONE]'] : []);
            return stopped;
        }
        if (row.cancel_requested_at && state !== 'cancelled' && (blocks.length || result)) return false;
        if (row.cancel_requested_at && !['cancelled', 'deferred'].includes(state)) {
            if (!changes.interactionId && !changes.heartbeat && !changes.cancelDispatched && !changes.released) return false;
            state = row.state;
        }
        if (state === 'fallback') {
            const retry = current.googleRetry;
            writeGoogleCheckpoint(db, row, null, 'running');
            if (!current.stream && retry) setGenerationGoogleRetry(id, handle, retry.attempt, retry.limit);
            return true;
        }
        if (row.cancel_requested_at && state === 'deferred' && !current.cancelDispatched && current.interactionId
            && row.state === 'cancel_requested' && changes.status !== 'unverified') {
            // Stop raced a pause. Keep the cancellation claim available to the recovery sweep.
            state = 'cancel_requested';
            changes = { ...changes, status: 'stopping', cancelPending: true };
        }
        if (changes.cancelDispatched && (current.cancelDispatched || !row.cancel_requested_at)) return false;
        // A paused non-streaming answer is already durable. Reconcile it under the same lock as publication.
        if (!current.stream && result && row.result_json && state !== 'cancelled') {
            const saved = parseJson(row.result_json)?.choices?.[0]?.message?.content;
            const answer = result.choices?.[0]?.message?.content;
            if (saved?.trim() && answer === undefined && changes.status === 'failed') {
                result = { ...result, choices: [{ message: { content: saved } }] };
            } else if (saved?.trim() && !answer?.startsWith(saved)) {
                const mismatch = { ...current, status: 'mismatch', checkUntil: 0, epoch: current.epoch + 1 };
                writeGoogleCheckpoint(db, row, mismatch, 'deferred');
                return mismatch;
            }
        }
        const next = { ...current, ...changes };
        writeGoogleCheckpoint(db, row, next, state || row.state, blocks, result);
        return next;
    }).immediate();
}

/** Read only ownership and stop intent while the provider connection is open. */
export function googleOwnerState(id, handle, epoch) {
    return openDatabase().prepare(`SELECT cancel_requested_at AS stop, state FROM generation_jobs
        WHERE id = ? AND user_key = ? AND json_extract(google_job, '$.epoch') = ?`).get(id, getUserKey(handle), epoch);
}

/** Fence abandoned submissions and find recoverable leases without scanning event bodies. */
export function pendingGoogleJobs(staleBefore) {
    const db = openDatabase();
    const now = Date.now();
    return db.transaction(() => {
        const pending = [];
        const rows = db.prepare(`SELECT * FROM generation_jobs WHERE google_job IS NOT NULL
            AND state IN ('running','cancel_requested','deferred')`).all();
        for (const row of rows) {
            const job = parseJson(row.google_job);
            if (row.state === 'deferred' && job.checkUntil && now >= job.checkUntil) {
                job.checkUntil = 0;
                job.status = row.cancel_requested_at ? 'unverified' : 'deferred';
                job.epoch++;
                writeGoogleCheckpoint(db, row, job, 'deferred');
            } else if (row.state !== 'deferred' && (job.released || job.cancelPending || row.updated_at <= staleBefore)) {
                if (!job.interactionId) {
                    job.status = 'submission_unconfirmed';
                    job.epoch++;
                    writeGoogleCheckpoint(db, row, job, 'deferred');
                    continue;
                }
                pending.push({ id: row.id, userKey: row.user_key });
            }
        }
        return pending;
    }).immediate();
}

/** Claim an abandoned owner or one bounded manual check. Never create a second provider request. */
export function claimGoogleJob(id, handle, staleBefore, purpose = 'recovery') {
    const manual = purpose === 'check';
    const db = openDatabase();
    return db.transaction(() => {
        const row = getAuthorizedRow(db, id, handle);
        const job = parseJson(row?.google_job);
        const now = Date.now();
        if (!job?.epoch || row.resolved_at) return null;
        if (purpose === 'cancel' && (!row.cancel_requested_at || !job.cancelPending)) return null;
        if (manual) {
            if (row.state !== 'deferred' || job.checkUntil > now || !job.interactionId) return null;
            job.checkUntil = now + GOOGLE_STATUS_TIMEOUT_MS;
        } else if (!['running','cancel_requested'].includes(row.state)
            || (!job.released && !job.cancelPending && row.updated_at > staleBefore)) return null;
        if (!job.interactionId) return null;
        job.epoch++;
        job.released = false;
        delete job.cancelPending;
        delete job.deadline;
        delete job.expires;
        if (!manual) job.status = row.cancel_requested_at ? 'stopping' : 'recovering';
        writeGoogleCheckpoint(db, row, job, row.state);
        return job;
    }).immediate();
}

/** Label ordinary Gemini work without enabling takeover for a non-recoverable request. */
export function markGoogleMode(id, handle, mode) {
    openDatabase().prepare(`
        UPDATE generation_jobs SET google_mode = ?
        WHERE id = ? AND user_key = ? AND state = 'running' AND google_job IS NULL
    `)
        .run(mode, id, getUserKey(handle));
}
