import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getChatStorageCompanionPaths, withChatSaveLock } from './chat-storage.js';
import { loadDb, migrateFromJsonlRecords, verifyJsonlRecordsMatchSqlite } from './sqlite-manager.js';
import { ensureMessageIdentity, ensureSwipeIdentities, isValidAikobotsUuid, validateMessageSwipeState } from '../public/scripts/chat-identities.js';

const CHAT_STORAGE_KEY = 'chat_storage';
const CHAT_STORAGE_MODE_SPLIT_TAIL = 'split-tail';
const CHAT_HEAD_FILE_SUFFIX = '.head.jsonl';

/**
 * Reads the first non-empty JSONL record without loading long chats into memory.
 * @param {string} filePath JSONL file path.
 * @returns {Promise<object|null>} Parsed first record, or null for an empty file.
 */
async function readJsonlHeader(filePath) {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });

    try {
        for await (const line of lines) {
            if (line.trim()) {
                return parseRecord(line);
            }
        }
    } finally {
        lines.close();
        stream.destroy();
    }

    return null;
}

function isLegacySplitTailHeader(header) {
    return header?.[CHAT_STORAGE_KEY]?.mode === CHAT_STORAGE_MODE_SPLIT_TAIL;
}

function isUnsafeLegacyHeadFileName(fileName) {
    const normalized = String(fileName || '').trim();
    return !normalized
        || normalized === '.'
        || normalized === '..'
        || normalized.includes('\0')
        || normalized.includes('/')
        || normalized.includes('\\')
        || path.posix.isAbsolute(normalized)
        || path.win32.isAbsolute(normalized)
        || /^[a-zA-Z]:/.test(normalized)
        || !normalized.toLowerCase().endsWith(CHAT_HEAD_FILE_SUFFIX);
}

function resolveLegacySplitHeadPath(filePath, storage) {
    const defaultHeadFileName = `${path.parse(filePath).name}${CHAT_HEAD_FILE_SUFFIX}`;
    const headFileName = String(storage?.head_file || defaultHeadFileName).trim();

    if (isUnsafeLegacyHeadFileName(headFileName)) {
        throw new Error('invalid_split');
    }

    return path.join(path.dirname(path.resolve(filePath)), headFileName);
}

function stripLegacySplitMetadata(header) {
    if (!header || typeof header !== 'object' || Array.isArray(header)) {
        return header;
    }

    const result = { ...header };
    delete result[CHAT_STORAGE_KEY];
    delete result.split_part;
    return result;
}

/**
 * Builds a migration plan for a JSONL chat, including legacy split-tail companions.
 * @param {string} filePath Tail or complete JSONL chat path.
 * @returns {Promise<{type: 'full-jsonl', header: object|null}|{type: 'legacy-split-tail', tailPath: string, header: object, storage: object, headPath: string}>}
 */
async function createJsonlMigrationPlan(filePath) {
    const header = await readJsonlHeader(filePath);
    if (header?.split_part === 'head') throw new Error('invalid_split');
    if (header?.chat_storage && !isLegacySplitTailHeader(header)) throw new Error('invalid_split');
    if (!isLegacySplitTailHeader(header) && fs.existsSync(filePath.replace(/\.jsonl$/i, CHAT_HEAD_FILE_SUFFIX))) throw new Error('invalid_split');
    if (!header) {
        throw new Error('empty_history');
    }

    if (!isLegacySplitTailHeader(header)) {
        if (header.split_part) {
            throw new Error('invalid_split');
        }
        return { type: 'full-jsonl', header };
    }

    const storage = header[CHAT_STORAGE_KEY];
    for (const value of [storage.head_count, storage.tail_count]) {
        if (!Number.isSafeInteger(value) || value < 0) throw new Error('invalid_split');
    }
    const headPath = resolveLegacySplitHeadPath(filePath, storage);
    if (!fs.existsSync(headPath) || !fs.lstatSync(headPath).isFile() || headPath !== filePath.replace(/\.jsonl$/i, CHAT_HEAD_FILE_SUFFIX)) {
        throw new Error('invalid_split');
    }

    const headHeader = await readJsonlHeader(headPath);
    if (!headHeader) {
        throw new Error('invalid_split');
    }

    if (Object.hasOwn(headHeader, 'mes') || headHeader[CHAT_STORAGE_KEY]?.mode === CHAT_STORAGE_MODE_SPLIT_TAIL || (headHeader.split_part && headHeader.split_part !== 'head')) {
        throw new Error('invalid_split');
    }

    const headMetadata = stripLegacySplitMetadata(headHeader);
    const tailMetadata = stripLegacySplitMetadata(header);
    if (Object.keys(headMetadata).some(key => !isDeepStrictEqual(headMetadata[key], tailMetadata[key]))) {
        throw new Error('invalid_split');
    }
    return {
        type: 'legacy-split-tail',
        tailPath: filePath,
        header,
        storage,
        headPath,
    };
}

/**
 * Streams non-header JSONL records from a chat segment and counts yielded messages.
 * @param {string} filePath JSONL segment path.
 * @param {{count: number}} counter Mutable yielded-message counter.
 */
async function* readJsonlRecordsAfterHeader(filePath, counter) {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
    let foundHeader = false;

    try {
        for await (const line of lines) {
            if (!line.trim()) {
                continue;
            }

            if (!foundHeader) {
                foundHeader = true;
                continue;
            }

            counter.count++;
            yield { content: line };
        }
    } finally {
        lines.close();
        stream.destroy();
    }
}

/**
 * Rejects split chats whose declared head or tail message counts cannot be satisfied.
 * @param {{storage: object, headPath: string, tailPath: string}} plan Split migration plan.
 * @param {{head: number, tail: number}} counts Actual message counts.
 */
function assertLegacySplitCounts(plan, counts) {
    const declaredHeadCount = Number.isInteger(plan.storage?.head_count) ? Math.max(0, plan.storage.head_count) : null;
    const declaredTailCount = Number.isInteger(plan.storage?.tail_count) ? Math.max(0, plan.storage.tail_count) : null;

    if (declaredHeadCount !== null && counts.head !== declaredHeadCount) {
        throw new Error('invalid_split');
    }

    if (declaredTailCount !== null && counts.tail !== declaredTailCount) {
        throw new Error('invalid_split');
    }
}

/**
 * Streams a complete logical chat from a legacy head segment plus tail segment.
 * @param {{tailPath: string, headPath: string, header: object, storage: object}} plan Split migration plan.
 */
async function* readLegacySplitChatRecords(plan) {
    const headCounter = { count: 0 };
    const tailCounter = { count: 0 };

    yield {
        content: JSON.stringify(stripLegacySplitMetadata(plan.header)),
        label: `${plan.tailPath}:header`,
    };

    yield* readJsonlRecordsAfterHeader(plan.headPath, headCounter);
    yield* readJsonlRecordsAfterHeader(plan.tailPath, tailCounter);

    assertLegacySplitCounts(plan, {
        head: headCounter.count,
        tail: tailCounter.count,
    });
}

async function* readCompleteJsonlRecords(filePath) {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
    try {
        for await (const line of lines) {
            if (line.trim()) {
                yield { content: line };
            }
        }
    } finally {
        lines.close();
        stream.destroy();
    }
}

function getMigrationPlanRecords(plan, entryPath) {
    return plan.type === 'legacy-split-tail'
        ? readLegacySplitChatRecords(plan)
        : readCompleteJsonlRecords(entryPath);
}


/** Reject invalid records without exposing parser diagnostics. */
function parseRecord(line) {
    let record;
    try { record = JSON.parse(line); } catch { throw new Error('invalid_record'); }
    if (!record || typeof record !== 'object' || Array.isArray(record) || line.includes('\uFFFD')) throw new Error('invalid_record');
    return record;
}

/** Preserve existing identities and reject ambiguous rows before filling gaps. */
function prepareMessage(message, index, messageIds, swipeIds) {
    if (typeof message.mes !== 'string' || message.is_group_chat_header || message.split_part || message.chat_storage) throw new Error('invalid_message');
    const check = (value, seen) => {
        if (value !== undefined && (!isValidAikobotsUuid(value) || seen.has(value.toLowerCase()))) throw new Error('invalid_identity');
    };
    check(message.aikobots_message_uuid, messageIds);
    if (message.swipes !== undefined && (!Array.isArray(message.swipes) || message.swipes.some(value => typeof value !== 'string'))) throw new Error('invalid_swipes');
    if (message.swipe_info !== undefined && (!Array.isArray(message.swipe_info) || message.swipe_info.length > (message.swipes?.length ?? 0))) throw new Error('invalid_swipes');
    for (const info of message.swipe_info ?? []) {
        if (!info || typeof info !== 'object' || Array.isArray(info)) throw new Error('invalid_swipes');
        check(info.aikobots_swipe_uuid, swipeIds);
        if (info.aikobots_swipe_uuid) swipeIds.add(info.aikobots_swipe_uuid.toLowerCase());
    }
    const options = { generateUuid: randomUUID, repairDuplicates: false };
    ensureMessageIdentity(message, { ...options, seenMessageUuids: messageIds });
    ensureSwipeIdentities(message, { ...options, seenSwipeUuids: swipeIds });
    messageIds.add(message.aikobots_message_uuid.toLowerCase());
    const swipe = validateMessageSwipeState(message, { logicalChatIndex: index, allowMesMismatch: index === 0, allowMetadataMismatch: index === 0 });
    if (!swipe.ok || swipe.ambiguousConflicts.length) throw new Error('invalid_swipes');
}

/** Read each record once, retaining only identity sets and the current row. */
async function* conversionRecords(plan, source, groupHeader, validate) {
    const messages = new Set();
    const swipes = new Set();
    let index = -1;
    const headerless = Object.hasOwn(plan.header, 'mes');
    if (headerless && (!groupHeader || plan.type !== 'full-jsonl')) throw new Error('missing_header');
    if (headerless) {
        validate?.(groupHeader, index);
        yield JSON.stringify(groupHeader);
        index++;
    }
    for await (const { content } of getMigrationPlanRecords(plan, source)) {
        const record = parseRecord(content);
        if (index < 0) {
            if (record.split_part || record.chat_storage || (record.is_group_chat_header !== undefined && record.is_group_chat_header !== Boolean(groupHeader))) throw new Error('invalid_header');
            if (!groupHeader && !Object.hasOwn(record, 'chat_metadata') && !Object.hasOwn(record, 'user_name') && !Object.hasOwn(record, 'character_name')) throw new Error('invalid_header');
            if (groupHeader && !record.is_group_chat_header) {
                if (!record.chat_metadata && !record.user_name && !record.character_name) throw new Error('invalid_header');
                Object.assign(record, { is_group_chat_header: true, group_chat_header_version: groupHeader.group_chat_header_version });
            }
        } else {
            prepareMessage(record, index, messages, swipes);
        }
        if (record.id !== undefined || record.order_index !== undefined) throw new Error('ambiguous_row');
        validate?.(record, index);
        yield JSON.stringify(record);
        index++;
    }
}

/** Compare the backup with the staged database and confirm the source stayed stable. */
async function verifySource(plan, source, groupHeader, backup, staged, existing = false) {
    const iterator = (existing ? sqliteRecords(staged) : readCompleteJsonlRecords(backup))[Symbol.asyncIterator]();
    const messageIds = new Set();
    const swipeIds = new Set();
    let index = -1;
    try {
        for await (const { content } of getMigrationPlanRecords(plan, source)) {
            if (index < 0 && Object.hasOwn(plan.header, 'mes')) {
                const header = await iterator.next();
                if (header.done || !isDeepStrictEqual(parseRecord(header.value.content), groupHeader)) throw new Error('header_mismatch');
                index++;
            }
            const next = await iterator.next();
            if (next.done) throw new Error('record_mismatch');
            const expected = parseRecord(content);
            const actual = parseRecord(next.value.content);
            if (index < 0 && groupHeader && !expected.is_group_chat_header) {
                expected.is_group_chat_header = true;
                expected.group_chat_header_version = groupHeader.group_chat_header_version;
            }
            if (index >= 0) {
                if (!isValidAikobotsUuid(actual.aikobots_message_uuid) || actual.swipes?.some((_, i) => !isValidAikobotsUuid(actual.swipe_info?.[i]?.aikobots_swipe_uuid))) {
                    throw new Error('invalid_identity');
                }
                prepareMessage(actual, index, messageIds, swipeIds);
                if (expected.aikobots_message_uuid === undefined) delete actual.aikobots_message_uuid;
                if (expected.swipes) {
                    for (let i = 0; i < expected.swipes.length; i++) {
                        if (!isValidAikobotsUuid(actual.swipe_info?.[i]?.aikobots_swipe_uuid)) throw new Error('invalid_identity');
                        if (!expected.swipe_info?.[i]?.aikobots_swipe_uuid) delete actual.swipe_info[i].aikobots_swipe_uuid;
                    }
                    if (!expected.swipe_info) delete actual.swipe_info;
                    else actual.swipe_info.length = expected.swipe_info.length;
                }
            }
            if (!isDeepStrictEqual(expected, actual)) throw new Error('record_mismatch');
            index++;
        }
        if (!(await iterator.next()).done) throw new Error('record_mismatch');
    } finally {
        await iterator.return?.();
    }
    if (!existing) await verifyJsonlRecordsMatchSqlite(readCompleteJsonlRecords(backup), staged);
}

/** Read a stable, ordered snapshot for offline reconciliation. */
async function* sqliteRecords(file) {
    const db = await loadDb(file, { readonly: true });
    try {
        if (db.exec('PRAGMA integrity_check')[0]?.values?.[0]?.[0] !== 'ok') throw new Error('invalid_database');
        yield* db.database.prepare('SELECT content FROM messages ORDER BY order_index, id').iterate();
    } finally {
        db.close();
    }
}

/** Convert or reconcile one logical chat under its cross-worker lock. */
export async function convertLegacyChat(filePath, { groupHeader, backupPath, authorize, validate, reconcile = false } = {}) {
    const { jsonlPath, sqlitePath, walPath, shmPath } = getChatStorageCompanionPaths(filePath);
    return withChatSaveLock(sqlitePath, async lock => {
        await authorize?.();
        const exists = fs.existsSync(sqlitePath);
        if (!fs.existsSync(jsonlPath)) {
            if (exists) return false;
            throw new Error('chat_not_found');
        }
        if (exists && !reconcile) throw new Error('chat_storage_conflict');
        if (!fs.lstatSync(jsonlPath).isFile() || (!exists && (fs.existsSync(walPath) || fs.existsSync(shmPath)))) throw new Error('chat_storage_conflict');
        const plan = await createJsonlMigrationPlan(jsonlPath);
        const sources = [jsonlPath, ...(plan.headPath ? [plan.headPath] : [])];
        const fingerprint = () => sources.map(file => {
            const stat = fs.lstatSync(file);
            return [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs];
        });
        const before = fingerprint();
        const staged = sqlitePath + '.' + randomUUID() + '.tmp';
        const backup = backupPath ?? staged + '.records';
        const temporary = backup + '.' + randomUUID() + '.tmp';
        let createdBackup = false;
        let published = false;
        try {
            if (exists) {
                await verifySource(plan, jsonlPath, groupHeader, sqlitePath, sqlitePath, true);
            } else {
                const output = await fs.promises.open(temporary, 'wx', 0o600);
                try {
                    for await (const line of conversionRecords(plan, jsonlPath, groupHeader, validate)) {
                        await output.writeFile(line + '\n');
                    }
                    await output.sync();
                } finally {
                    await output.close();
                }
                await fs.promises.link(temporary, backup);
                createdBackup = true;
                await migrateFromJsonlRecords(readCompleteJsonlRecords(backup), staged);
                await verifySource(plan, jsonlPath, groupHeader, backup, staged);
            }
            await authorize?.();
            await lock.assertOwnership();
            if (!isDeepStrictEqual(before, fingerprint())) throw new Error('source_changed');
            if (!exists) {
                if (fs.existsSync(walPath) || fs.existsSync(shmPath)) throw new Error('chat_storage_conflict');
                if (!fs.existsSync(backup)) throw new Error('backup_unavailable');
                await fs.promises.link(staged, sqlitePath);
                published = true;
            }
            await lock.assertOwnership();
            for (const file of sources) await fs.promises.unlink(file);
            return true;
        } finally {
            for (const file of [temporary, staged, ...(createdBackup && (!backupPath || !published) ? [backup] : [])]) {
                if (fs.existsSync(file)) await fs.promises.unlink(file);
            }
        }
    });
}
