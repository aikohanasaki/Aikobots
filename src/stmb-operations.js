import { isValidAikobotsUuid } from '../public/scripts/chat-identities.js';
import { randomUUID } from 'node:crypto';
import { fingerprintStmbSource } from '../public/scripts/stmb-source.js';
import { getChatHeader, getLogicalMessageRowByUuid, getMessageRange, getMetadata, setMetadata } from './sqlite-manager.js';

/** Safe conflict shared by mutation and recovery routes. */
export function stmbOperationConflict(code = 'StmbRecoveryConflict') {
    return Object.assign(new Error('Memory Books has unresolved work or changed source messages. Open pending operations to review.'), { status: 409, type: 'StmbOperationConflict', code });
}

/** Reads internal operation records; callers must hold the logical chat lock. */
export function readStmbOperations(db, { id, unresolved = false } = {}) {
    const select = 'SELECT operation_id, kind, state, data_json FROM stmb_operations';
    let rows;
    if (id !== undefined) {
        const statement = db.prepare(select + ' WHERE operation_id = ?');
        try {
            statement.bind([id]);
            rows = statement.step() ? [statement.get()] : [];
        } finally { statement.free(); }
    } else {
        rows = db.exec(select + (unresolved ? " WHERE state NOT IN ('applied', 'discarded')" : ''))[0]?.values || [];
    }
    return rows.map(([id, kind, state, json]) => ({ id, kind, state, data: JSON.parse(json) }));
}

/** Persists a content-free operation record inside the caller's transaction. */
export function writeStmbOperation(db, operation) {
    db.run('INSERT INTO stmb_operations (operation_id, kind, state, data_json) VALUES (?, ?, ?, ?) ON CONFLICT(operation_id) DO UPDATE SET state=excluded.state, data_json=excluded.data_json',
        [operation.id, operation.kind, operation.state, JSON.stringify(operation.data)]);
}

/** Captures an exact source precondition without retaining message content. */
export function captureStmbOperationSource(db, startUuid, endUuid) {
    const start = getLogicalMessageRowByUuid(db, startUuid);
    const end = getLogicalMessageRowByUuid(db, endUuid);
    if (!start || !end || start.logicalIndex > end.logicalIndex) throw stmbOperationConflict('StmbRecoverySourceChanged');
    return {
        startUuid, endUuid, start: start.logicalIndex, end: end.logicalIndex,
        fingerprint: fingerprintStmbSource(getMessageRange(db, start.logicalIndex, end.logicalIndex - start.logicalIndex + 1)),
    };
}

/** Starts a memory save or validates its stable retry identity. */
export function beginStmbOperation(db, input, targets, jobId) {
    if (!input || typeof input.id !== 'string' || !/^[\w-]{1,100}$/.test(input.id) || !input.fingerprint) throw stmbOperationConflict();
    const [existing] = readStmbOperations(db, { id: input.id });
    if (existing) {
        if (existing.kind !== 'memory' || existing.data.jobId !== jobId || existing.data.source.fingerprint !== input.fingerprint
            || existing.data.source.startUuid !== input.startUuid || existing.data.source.endUuid !== input.endUuid
            || JSON.stringify(existing.data.targets) !== JSON.stringify(targets)) throw stmbOperationConflict();
        return existing;
    }
    if (readStmbOperations(db, { unresolved: true }).length) throw stmbOperationConflict();
    const source = captureStmbOperationSource(db, input.startUuid, input.endUuid);
    if (source.fingerprint !== input.fingerprint) throw stmbOperationConflict();
    const markers = getChatHeader(db)?.chat_metadata?.STMemoryBooks || {};
    const hideRanges = input.hideRanges || [];
    if (!Array.isArray(hideRanges) || hideRanges.length > 1 || hideRanges.some(range => !Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.end < range.start || range.end > source.end)) throw stmbOperationConflict();
    const operation = {
        id: input.id, kind: 'memory', state: 'prepared',
        data: { source, targets, jobId, attribution: randomUUID(), plannedReceipts: [], hideRanges, clearScene: input.clearScene === true,
            sceneStart: markers.sceneStart ?? null, sceneEnd: markers.sceneEnd ?? null,
            effectsPending: false, highest: markers.highestMemoryProcessed ?? null, manuallySet: markers.highestMemoryProcessedManuallySet === true,
            progressRevision: getMetadata(db, 'stmb_progress_revision') || '', markerRevision: getMetadata(db, 'stmb_marker_revision') || '', receipts: [] },
    };
    writeStmbOperation(db, operation);
    return operation;
}

/** Applies progress only while both source and baseline still match; ordinary appends are allowed. */
export function validateStmbOperationSource(db, operation) {
    const source = captureStmbOperationSource(db, operation.data.source.startUuid, operation.data.source.endUuid);
    const header = getChatHeader(db);
    const markers = header?.chat_metadata?.STMemoryBooks || {};
    if (source.fingerprint !== operation.data.source.fingerprint
        || source.start !== operation.data.source.start || source.end !== operation.data.source.end) throw stmbOperationConflict('StmbRecoverySourceChanged');
    if ((markers.highestMemoryProcessed ?? null) !== operation.data.highest
        || (markers.highestMemoryProcessedManuallySet === true) !== operation.data.manuallySet
        || (Object.hasOwn(operation.data, 'progressRevision')
            ? (getMetadata(db, 'stmb_progress_revision') || '') !== operation.data.progressRevision
            : (getMetadata(db, 'stmb_marker_revision') || '') !== operation.data.markerRevision)) throw stmbOperationConflict('StmbRecoveryProgressChanged');
    return { source, header, markers };
}

/** Attribute only a client-initiated progress change. Background recovery has no session. */
export function advanceStmbRevision(header, sessionId) {
    header.chat_revision = Number(header.chat_revision || 0) + 1;
    if (typeof sessionId === 'string' && isValidAikobotsUuid(sessionId)) header.last_save_session_id = sessionId;
    else delete header.last_save_session_id;
}

/** Commits the processed marker and receipt together without rewriting messages. */
export function applyStmbProgress(db, operation, sessionId = null) {
    if (operation.state === 'applied') return;
    const { source, header, markers } = validateStmbOperationSource(db, operation);
    header.chat_metadata ||= {};
    header.chat_metadata.STMemoryBooks = { ...markers, highestMemoryProcessed: Math.max(markers.highestMemoryProcessed ?? -1, source.end) };
    delete header.chat_metadata.STMemoryBooks.highestMemoryProcessedManuallySet;
    const clearScene = operation.data.clearScene && (markers.sceneStart ?? null) === (operation.data.sceneStart ?? null)
        && (markers.sceneEnd ?? null) === (operation.data.sceneEnd ?? null);
    if (clearScene) {
        delete header.chat_metadata.STMemoryBooks.sceneStart;
        delete header.chat_metadata.STMemoryBooks.sceneEnd;
    }
    advanceStmbRevision(header, sessionId);
    delete header.id;
    delete header.order_index;
    db.run('BEGIN IMMEDIATE');
    try {
        for (const range of operation.data.hideRanges || []) {
            // Update only visibility on eligible rows, retaining every message and swipe identity.
            db.run('UPDATE messages SET content = json_set(content, \'$.is_system\', json(\'true\')) WHERE id IN (SELECT id FROM messages WHERE order_index > 0 ORDER BY order_index LIMIT ? OFFSET ?)', [range.end - range.start + 1, range.start]);
        }
        db.run('UPDATE messages SET content = ? WHERE order_index = 0', [JSON.stringify(header)]);
        setMetadata(db, 'stmb_progress_revision', randomUUID());
        operation.state = 'applied';
        operation.data.appliedRevision = header.chat_revision;
        operation.data.clearSceneApplied = clearScene;
        writeStmbOperation(db, operation);
        db.run('COMMIT');
    } catch (error) { db.run('ROLLBACK'); throw error; }
}

/** Records deletion intent atomically with message removal; never copies message text. */
export function recordStmbDeletion(db, header, start, end, operationId) {
    const settings = header?.chat_metadata?.STMemoryBooks?.autoRollbackPolicy;
    const markerRevision = randomUUID();
    setMetadata(db, 'stmb_marker_revision', markerRevision);
    if (settings?.enabled !== true || end < start) return;
    const deleted = getMessageRange(db, start, end - start + 1).map(message => message.aikobots_message_uuid);
    const markers = header.chat_metadata.STMemoryBooks;
    const books = [...new Set([markers.manualLorebook, header.chat_metadata.world_info,
        ...Object.values(markers.manualCharacterLorebooks || {}),
        ...(markers.narratorMode?.members || []).map(member => member.lorebookName),
        ...(Array.isArray(settings.books) ? settings.books : []),
        ...readStmbOperations(db).flatMap(operation => (operation.data.targets || []).filter(target => target.storage === 'user').map(target => target.name)),
    ].filter(value => typeof value === 'string' && value))];
    writeStmbOperation(db, { id: `rollback-${operationId}`, kind: 'rollback', state: 'prepared', data: {
        deleted, start, end, books, settings: {
            updateProgress: settings.updateProgress !== false,
            deleteMemories: settings.deleteMemories !== false,
            restoreSidePrompts: settings.restoreSidePrompts !== false,
        }, markerRevision, highest: markers.highestMemoryProcessed ?? null,
        manuallySet: markers.highestMemoryProcessedManuallySet === true,
    } });
}
