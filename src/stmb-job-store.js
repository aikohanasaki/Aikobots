import { createHash, randomUUID } from 'node:crypto';
import { accountKey } from './account-stats-store.js';
import { openStmbJobDatabase } from './generation-job-store.js';
import { stmbOperationConflict } from './stmb-operations.js';

import { validateMemoryObject } from '../public/scripts/stmb-core.js';
import { normalizeTopicalClipDraftBody } from '../public/scripts/stmb-clip-prompt.js';

const leaseMs = 45000;
const TERMINAL_STATES = new Set(['completed', 'failed', 'canceled']);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Store only the validated workflow inputs and a hash of the original submission. */
export function admitStmbJob(profile, authorization, input) {
    const db = openStmbJobDatabase();
    const owner = accountKey(profile);
    const fingerprint = hash({ ...input, id: undefined, operation: { ...input.operation, id: undefined }, bookVersion: undefined });
    const chatKey = hash(input.scene.chatRef);
    const now = Date.now();
    return db.transaction(() => {
        const existing = db.prepare('SELECT owner, fingerprint FROM stmb_jobs WHERE id = ?').get(input.id);
        if (existing) {
            if (existing.owner !== owner || existing.fingerprint !== fingerprint) throw stmbOperationConflict();
            return input.id;
        }
        db.prepare(`DELETE FROM stmb_jobs WHERE owner = ? AND state IN ('completed','failed','canceled') AND updated_at < ?
            AND id NOT IN (SELECT json_extract(input, '$.dependsOn') FROM stmb_jobs
                WHERE owner = ? AND state NOT IN ('completed','failed','canceled') AND json_extract(input, '$.dependsOn') IS NOT NULL)`)
            .run(owner, now - 7 * 24 * 60 * 60 * 1000, owner);
        const duplicate = db.prepare("SELECT id FROM stmb_jobs WHERE owner = ? AND chat_key = ? AND fingerprint = ? AND state NOT IN ('completed','failed','canceled')")
            .get(owner, chatKey, fingerprint);
        if (duplicate) return duplicate.id;
        if (db.prepare("SELECT COUNT(*) AS count FROM stmb_jobs WHERE owner = ? AND state NOT IN ('completed','canceled','failed')").get(owner).count >= 100) throw stmbOperationConflict();
        db.prepare(`INSERT INTO stmb_jobs (id, owner, user_key, handle, chat_key, fingerprint, authorization, input, state, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`).run(input.id, owner, createHash('sha256').update(profile.handle).digest('hex'),
            profile.handle, chatKey, fingerprint, JSON.stringify(authorization), JSON.stringify(input.type ? { ...input, attribution: randomUUID() } : input), now, now);
        return input.id;
    }).immediate();
}

/** Admit the complete dependency chain or roll back every insert. */
export function admitStmbJobBatch(profile, authorization, steps) {
    const db = openStmbJobDatabase();
    return db.transaction(() => {
        const bundle = hash(steps.map(step => ({ ...step, id: undefined, operation: { ...step.operation, id: undefined }, bookVersion: undefined,
            items: step.items?.map(item => ({ ...item, id: undefined, operation: { ...item.operation, id: undefined } })) })));
        let parent;
        for (const step of steps) {
            const id = admitStmbJob(profile, authorization, { ...step, bundle, dependsOn: parent });
            if (id !== step.id) {
                if (parent) throw stmbOperationConflict();
                return id;
            }
            parent = id;
        }
        return steps[0].id;
    }).immediate();
}

/** Only a confirmed process exit can stand in for the dispatcher's acknowledgement. */
function reclaimStoppedProviders(db) {
    const interrupted = db.prepare(`SELECT id, provider_owner FROM stmb_jobs
        WHERE provider_owner IS NOT NULL AND state <> 'generating'`).all();
    for (const { id, provider_owner: owner } of interrupted) {
        try {
            process.kill(Number(owner.split(':')[0]), 0);
        } catch (error) {
            if (error.code === 'ESRCH') {
                db.prepare('UPDATE stmb_jobs SET provider_owner = NULL, slot_type = NULL WHERE id = ? AND provider_owner = ?').run(id, owner);
            }
        }
    }
}

/** Release only this settled dispatch, even if expiry or cancellation fenced its result. */
export function releaseStmbProvider({ id, token }) {
    try {
        openStmbJobDatabase().prepare('UPDATE stmb_jobs SET provider_owner = NULL, slot_type = NULL WHERE id = ? AND provider_owner = ?')
            .run(id, `${process.pid}:${token}`);
    } catch {
        // A storage outage can also prevent acknowledgement. Retry only the release while this PID is live.
        setTimeout(releaseStmbProvider, 5000, { id, token }).unref();
    }
}

/** Claim only a ready step. An expired provider dispatch is never automatically repeated. */
export function claimStmbJob(now = Date.now()) {
    const db = openStmbJobDatabase();
    return db.transaction(() => {
        db.prepare(`UPDATE stmb_jobs SET state = 'needs_review', token = NULL, lease_until = NULL, version = version + 1, updated_at = ?
            WHERE state = 'generating' AND lease_until <= ?`).run(now, now);
        reclaimStoppedProviders(db);
        const row = db.prepare(`SELECT * FROM stmb_jobs j WHERE state IN ('queued','saving','canceling')
            AND provider_owner IS NULL AND (lease_until IS NULL OR lease_until <= ?) AND (state <> 'queued' OR NOT EXISTS (
                SELECT 1 FROM stmb_jobs earlier WHERE earlier.owner = j.owner AND earlier.chat_key = j.chat_key
                AND earlier.state NOT IN ('completed','failed','canceled') AND earlier.rowid < j.rowid
            )) ORDER BY updated_at, rowid LIMIT 1`).get(now);
        if (!row) return null;
        const dependency = JSON.parse(row.input).dependsOn;
        if (dependency && row.state === 'queued') {
            const parent = db.prepare('SELECT state FROM stmb_jobs WHERE owner = ? AND id = ?').get(row.owner, dependency);
            if (parent?.state !== 'completed') {
                db.prepare("UPDATE stmb_jobs SET state = 'canceling' WHERE id = ?").run(row.id);
                row.state = 'canceling';
            }
        }
        row.token = randomUUID();
        db.prepare('UPDATE stmb_jobs SET token = ?, lease_until = ? WHERE id = ?').run(row.token, now + leaseMs, row.id);
        return row;
    }).immediate();
}

/** Fence every state transition with the current worker's unexpired lease. */
export function updateStmbClaim(row, state, { draft = row.draft, result = row.result, resume = null } = {}) {
    const now = Date.now();
    const terminal = TERMINAL_STATES.has(state);
    const input = JSON.parse(row.input);
    const storedInput = terminal ? JSON.stringify({ scene: input.scene, range: input.range, lorebookName: input.lorebookName, type: input.type }) : row.input;
    const updated = openStmbJobDatabase().prepare(`UPDATE stmb_jobs SET state = ?, draft = ?, result = ?, resume_state = ?, input = ?,
        updated_at = ?, version = version + 1, token = NULL, lease_until = NULL, slot_type = NULL, provider_owner = NULL
        WHERE id = ? AND token = ? AND lease_until > ?`).run(state, terminal ? null : draft, result, resume, storedInput, now, row.id, row.token, now);
    if (!updated.changes) throw stmbOperationConflict();
}

/** Pin a dependent's destination after its parent has finished writing. */
export function pinStmbJobBook(row, input, bookVersion) {
    if (!input.dependsOn || input.bookVersion) return;
    input.bookVersion = bookVersion;
    row.input = JSON.stringify(input);
    const updated = openStmbJobDatabase().prepare('UPDATE stmb_jobs SET input = ? WHERE id = ? AND token = ? AND lease_until > ?')
        .run(row.input, row.id, row.token, Date.now());
    if (!updated.changes) throw stmbOperationConflict();
}

/** Check ownership before dispatch and renew during a provider call. */
export function renewStmbClaim(row) {
    const now = Date.now();
    return openStmbJobDatabase().prepare('UPDATE stmb_jobs SET lease_until = ? WHERE id = ? AND token = ? AND lease_until > ?')
        .run(now + leaseMs, row.id, row.token, now).changes === 1;
}

function summarize(row) {
    const scene = JSON.parse(row.scene);
    const range = row.range ? JSON.parse(row.range) : null;
    const { lorebookName, type = 'memory' } = row;
    return {
        id: row.id, version: row.version, state: row.state, type, durable: true,
        createdAt: row.created_at, updatedAt: row.updated_at,
        finishedAt: TERMINAL_STATES.has(row.state) ? row.updated_at : null,
        sceneContext: scene, range, lorebookName,
        chatTitle: scene.chatId, characterName: scene.characterName,
        approvalRequest: row.state === 'awaiting_approval' ? {
            kind: row.approval_kind || (['memory', 'sidePrompt', 'regeneration', 'consolidation'].includes(type) ? `${type}Approval` : 'topicalClipApproval'),
        } : null,
        result: row.result ? JSON.parse(row.result) : null,
    };
}

/** Jobs lists omit provider settings and drafts. */
export function listStmbJobs(profile) {
    return openStmbJobDatabase().prepare(`SELECT id, version, state, created_at, updated_at, result,
        CASE WHEN state = 'awaiting_approval' THEN json_extract(draft, '$.approval.kind') END AS approval_kind,
        json_extract(input, '$.scene') AS scene, json_extract(input, '$.range') AS range,
        json_extract(input, '$.lorebookName') AS lorebookName, COALESCE(json_extract(input, '$.type'), 'memory') AS type
        FROM stmb_jobs WHERE owner = ? ORDER BY state IN ('completed','failed','canceled'), updated_at DESC LIMIT 120`).all(accountKey(profile)).map(summarize);
}

/** Get an account-owned job for a review or a versioned action. */
export function readStmbJob(profile, id) {
    const row = openStmbJobDatabase().prepare('SELECT * FROM stmb_jobs WHERE owner = ? AND id = ?').get(accountKey(profile), id);
    if (!row) throw stmbOperationConflict();
    return row;
}

/** Review edits cannot alter source assignment or silently drop a candidate. */
function editConsolidationJob(draft, edit, approve) {
    const candidates = [...edit.acceptedCandidates, ...edit.rejectedCandidates];
    const originals = [...draft.candidates];
    if (originals.length !== candidates.length) throw stmbOperationConflict();
    const revise = candidate => {
        const index = originals.findIndex(item => JSON.stringify(item.memberIds) === JSON.stringify(candidate.memberIds));
        if (index < 0 || typeof candidate.title !== 'string' || typeof candidate.summary !== 'string'
            || !Array.isArray(candidate.keywords) || candidate.keywords.some(key => typeof key !== 'string')
            || (approve && (!candidate.title.trim() || !candidate.summary.trim()))) throw stmbOperationConflict();
        return { ...originals.splice(index, 1)[0], title: candidate.title, summary: candidate.summary, keywords: candidate.keywords };
    };
    const accepted = edit.acceptedCandidates.map(revise);
    const rejected = edit.rejectedCandidates.map(revise);
    if (approve) return { ...draft, candidates: accepted, rejected };
    return { ...draft, candidates: [...accepted, ...rejected], rejectedIds: rejected.map(item => item.memberIds) };
}

/** Commit the decision and its idempotency receipt in one transaction. */
export function actOnStmbJob(profile, authorization, body) {
    const db = openStmbJobDatabase();
    return db.transaction(() => {
        const row = readStmbJob(profile, body.id);
        const receipt = db.prepare('SELECT * FROM stmb_job_actions WHERE job_id = ? AND action_id = ?').get(row.id, body.actionId);
        const fingerprint = hash(body);
        if (receipt) {
            if (receipt.fingerprint !== fingerprint) throw stmbOperationConflict();
            return JSON.parse(receipt.result);
        }
        if (body.version !== row.version || typeof body.actionId !== 'string' || !body.actionId) throw stmbOperationConflict();
        let state = row.state;
        let draft = row.draft;
        const input = JSON.parse(row.input);
        let resume = null;
        if (body.action === 'continue' && ['paused', 'awaiting_approval', 'needs_review'].includes(state)) {
            if (state === 'paused') state = row.resume_state;
            else resume = row.resume_state;
        } else if (body.action === 'retry' && ['needs_review', 'awaiting_approval'].includes(state)) {
            state = row.resume_state === 'saving' && draft ? 'saving' : 'queued';
            if (state === 'queued' && input.type === 'consolidation' && draft) {
                const { consumed, locked } = JSON.parse(draft);
                if (row.state === 'awaiting_approval') draft = JSON.stringify({ consumed, locked });
            } else if (state === 'queued' && input.items && draft) {
                draft = JSON.stringify({ outputs: JSON.parse(draft).outputs });
            } else if (state === 'queued' && !(row.state === 'needs_review' && (input.routing || input.type === 'memoryAssistance'))) draft = null;
        } else if (['approve', 'draft'].includes(body.action) && state === 'awaiting_approval') {
            const { type } = input;
            if (type === 'memoryAssistance') {
                if (body.action !== 'approve') throw stmbOperationConflict();
                const step = JSON.parse(draft);
                if (step.approval.kind === 'memoryAssistanceSelection') {
                    const eligible = step.approval.records.map(record => record.uid);
                    const selected = body.memory?.selectAll ? eligible : body.memory?.selectedUids;
                    if (!Array.isArray(selected) || !selected.length || selected.some(uid => !eligible.includes(uid))) throw stmbOperationConflict();
                    step.selectedUids = selected;
                } else if (step.approval.kind === 'memoryAssistanceTokenWarning') step.runOnce = true;
                else throw stmbOperationConflict();
                delete step.approval;
                draft = JSON.stringify(step);
            } else if (type === 'consolidation') {
                draft = JSON.stringify(editConsolidationJob(JSON.parse(draft), body.memory, body.action === 'approve'));
            } else if (type && type !== 'regeneration') {
                const { content, disableOriginals } = body.memory || JSON.parse(draft);
                if (typeof content !== 'string' || (body.action === 'approve' && !content.trim())) throw stmbOperationConflict();
                if (type === 'topicalClip' && body.action === 'approve' && !normalizeTopicalClipDraftBody(content, input.title)) throw stmbOperationConflict();
                if (input.items) {
                    const { outputs } = JSON.parse(draft);
                    if (body.action === 'approve') outputs.push(content);
                    draft = JSON.stringify({ outputs, content });
                } else draft = JSON.stringify({ content, disableOriginals: disableOriginals === true });
            } else if (body.action === 'draft') {
                const { title, content, keywords } = body.memory || {};
                if (typeof title !== 'string' || typeof content !== 'string' || !Array.isArray(keywords)
                    || keywords.some(key => typeof key !== 'string')) throw stmbOperationConflict();
                draft = JSON.stringify({ title, content, keywords });
            } else {
                draft = JSON.stringify(validateMemoryObject(body.memory || JSON.parse(draft)));
            }
            if (input.routing) {
                draft = JSON.stringify({ primary: JSON.parse(draft), copies: [] });
                if (body.action === 'approve') state = 'queued';
            } else if (body.action === 'approve') {
                state = type === 'memoryAssistance' || (input.items && JSON.parse(draft).outputs.length < input.items.length) ? 'queued' : 'saving';
            }
        } else if (['reject', 'cancel'].includes(body.action) && ['queued', 'generating', 'awaiting_approval', 'paused', 'needs_review'].includes(state)) {
            state = 'canceling';
            if (row.resume_state !== 'saving' || input.type) draft = null;
        } else throw stmbOperationConflict();
        const result = { id: row.id, state, version: row.version + 1 };
        db.prepare(`UPDATE stmb_jobs SET state = ?, version = ?, updated_at = ?, draft = ?, authorization = ?,
            token = NULL, lease_until = NULL, resume_state = ? WHERE id = ?`)
            .run(state, result.version, Date.now(), draft, JSON.stringify(authorization), resume, row.id);
        db.prepare('INSERT INTO stmb_job_actions VALUES (?, ?, ?, ?)').run(row.id, body.actionId, fingerprint, JSON.stringify(result));
        return result;
    }).immediate();
}
