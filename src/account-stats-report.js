import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { collectRecords, modelFamily, personaLookup, wordCounter } from './account-stats-records.js';
import moment from 'moment';
import { getDeduplicatedChatHistoryFileNames, isHeadChatFile } from './chat-paths.js';
import { addChatMetadataReferences, collectReferencedLorebookNames } from './lorebook-cleanup.js';
import { countOwnedLorebookBindings } from './lorebook-repository.js';

const MAX_RECORD_BYTES = 16 * 1024 * 1024;
const YIELD_INTERVAL = 256;
const DAY_FORMAT = 'YYYY-MM-DD';
const HASH = value => createHash('sha256').update(value).digest('hex');

/** Validates the browser's date and locale inputs before accepting a job. */
export function normalizeStatsRequest(body) {
    const { startDate, endDate, timeZone, locale } = body ?? {};
    const allTime = startDate === null && endDate === null;
    const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && value > '0000-12-31' && moment.utc(value, DAY_FORMAT, true).isValid();
    if (!allTime && (!validDay(startDate) || !validDay(endDate) || startDate > endDate)) return null;
    if (typeof timeZone !== 'string' || timeZone.length > 100 || /^[+-]/.test(timeZone)
        || typeof locale !== 'string' || locale.length > 64) return null;
    try {
        return {
            startDate, endDate,
            timeZone: new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone,
            locale: new Intl.Segmenter(locale).resolvedOptions().locale,
        };
    } catch {
        return null;
    }
}

/** Resolves offset-bearing dates in the report zone and preserves stored wall dates. */
function makeMessageDay(timeZone) {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    function instant(value, includeClock) {
        const date = new Date(value);
        if (!Number.isFinite(date.getTime())) return null;
        if (!includeClock) return { day: formatter.format(date) };
        const [hour, minute] = clock.format(date).split(':').map(Number);
        return { day: formatter.format(date), minute: hour * 60 + minute };
    }
    return (value, includeClock) => {
        if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) {
            const number = Number(value);
            return number > 0 ? instant(number, includeClock) : null;
        }
        if (typeof value !== 'string' || !value.trim()) return null;
        const raw = value.trim();
        const legacy = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s?@(\d{1,2})h\s?(\d{1,2})m\s?(\d{1,2})s(?:\s(\d{1,3})ms)?$/);
        if (legacy) {
            const [, year, month, day, hour, minute, second, ms = '0'] = legacy;
            const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:${second.padStart(2, '0')}.${ms.padStart(3, '0')}Z`;
            const parsed = moment.utc(iso, moment.ISO_8601, true);
            return parsed.isValid() ? instant(parsed.valueOf(), includeClock) : null;
        }
        const wall = moment.utc(raw, 'MMMM D, YYYY h:mma', 'en', true);
        if (wall.isValid()) return { day: wall.format(DAY_FORMAT), minute: wall.hours() * 60 + wall.minutes() };
        const iso = moment.parseZone(raw, moment.ISO_8601, true);
        if (!iso.isValid()) return null;
        return /[T ].*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(raw) ? instant(iso.valueOf(), includeClock) : {
            day: iso.format(DAY_FORMAT),
            minute: /[T ]\d/.test(raw) ? iso.hours() * 60 + iso.minutes() : null,
        };
    };
}

/** Enumerates each logical chat once, including histories without a current card. */
function* listChats(directory, group, incomplete, relative = '') {
    let entries;
    try {
        entries = fs.readdirSync(path.join(directory, relative), { withFileTypes: true });
    } catch (error) {
        if (error?.code !== 'ENOENT' || relative) incomplete.unreadableDirectories++;
        return;
    }
    for (const name of getDeduplicatedChatHistoryFileNames(entries).sort()) {
        yield { file: path.join(directory, relative, name), group, avatar: relative ? `${relative.split(path.sep)[0]}.png` : '' };
    }
    for (const entry of entries.filter(entry => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
        yield* listChats(directory, group, incomplete, path.join(relative, entry.name));
    }
}

/** Streams complete UTF-8 JSONL lines with a bounded buffer, including an unterminated last line. */
async function* jsonlLines(file) {
    let pieces = [];
    let length = 0;
    let lineNumber = 0;
    const stream = fs.createReadStream(file);
    try {
        for await (const chunk of stream) {
            let start = 0;
            for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, start)) {
                const part = chunk.subarray(start, end);
                const line = length + part.length > MAX_RECORD_BYTES ? null : Buffer.concat([...pieces, part]).toString('utf8').trim();
                lineNumber++;
                if (line !== '') yield [line, lineNumber];
                pieces = [];
                length = 0;
                start = end + 1;
            }
            const rest = chunk.subarray(start);
            length += rest.length;
            if (length <= MAX_RECORD_BYTES && rest.length) pieces.push(rest);
            else if (length > MAX_RECORD_BYTES) pieces = [];
        }
        if (length) {
            const line = length > MAX_RECORD_BYTES ? null : Buffer.concat(pieces).toString('utf8').trim();
            if (line !== '') yield [line, lineNumber + 1];
        }
    } finally {
        stream.destroy();
    }
}

/** Streams a database snapshot or a JSONL history. The callback distinguishes headers from messages. */
async function scanChat(file, consume) {
    if (path.extname(file).toLowerCase() === '.sqlite') {
        const db = new Database(file, { readonly: true, fileMustExist: true, timeout: 2000 });
        try {
            const statement = db.prepare(`
                SELECT rowid AS row_id, order_index, content IS NULL AS missing,
                    CASE WHEN length(CAST(content AS BLOB)) <= ? THEN content END AS content
                FROM messages ORDER BY order_index
            `);
            let count = 0;
            for (const row of statement.iterate(MAX_RECORD_BYTES)) {
                consume(row.content, row.order_index === 0, file, {
                    rowId: row.row_id,
                    orderIndex: Number.isFinite(row.order_index) ? row.order_index : null,
                }, row.missing ? 'missing-content' : undefined);
                if (++count % YIELD_INTERVAL === 0) await setImmediate();
            }
        } finally {
            db.close();
        }
        return;
    }

    let count = 0;
    let split = null;
    for await (const [line, lineNumber] of jsonlLines(file)) {
        if (count === 0 && line !== null) {
            const header = JSON.parse(line);
            if (header?.chat_storage?.mode === 'split-tail') split = header.chat_storage;
            else if (header?.split_part) throw new Error('Unsupported legacy split history');
        }
        consume(line, count++ === 0, file, { lineNumber });
    }
    if (!split) return;
    const fallback = `${path.parse(file).name}.head.jsonl`;
    const name = split.head_file ?? fallback;
    if (typeof name !== 'string' || /[/\\:\0]/.test(name) || !isHeadChatFile(name)) throw new Error('Invalid legacy split history');
    const head = path.join(path.dirname(file), name);
    if (!fs.lstatSync(head).isFile()) throw new Error('Invalid legacy split history');
    let headCount = 0;
    for await (const [line, lineNumber] of jsonlLines(head)) {
        if (headCount++ === 0) {
            const header = JSON.parse(line);
            if (!header || typeof header !== 'object' || typeof header.mes === 'string'
                || header.chat_storage?.mode === 'split-tail' || (header.split_part && header.split_part !== 'head')) {
                throw new Error('Invalid legacy split history');
            }
            continue;
        }
        consume(line, false, head, { lineNumber });
    }
    if (!headCount || split.head_count > headCount - 1 || split.tail_count > count - 1) throw new Error('Incomplete legacy split history');
}

function bucket() {
    return { userMessages: 0, userWords: 0, characterMessages: 0, characterWords: 0, activeChats: 0, days: new Set(), seen: new Set() };
}

function serializeBucket({ days, seen: _seen, ...counts }) {
    return {
        ...counts,
        messages: counts.userMessages + counts.characterMessages,
        words: counts.userWords + counts.characterWords,
        activeDays: days.size,
    };
}

function isCharacterAvatar(value) {
    return typeof value === 'string' && value !== 'none' && /^[^/\\:\0]+\.png$/i.test(value);
}

/** Aggregates saved activity and optionally reports rejected record locations and reason codes. */
export async function buildAccountStatsReport(user, options, { onUnreadableRecord } = {}) {
    const startedAt = new Date().toISOString();
    const dayOf = makeMessageDay(options.timeZone);
    const segmenter = new Intl.Segmenter(options.locale, { granularity: 'word' });
    const combined = bucket();
    const individual = bucket();
    const group = bucket();
    const vocabulary = wordCounter(options.locale);
    const records = new Map([[combined, collectRecords('combined')], [individual, collectRecords('individual')], [group, collectRecords('group')]]);
    const names = new Set();
    const resolvePersona = personaLookup(user.directories, HASH, names);
    const chats = [];
    const ids = new Map();
    const characterId = avatar => {
        if (!avatar) return null;
        if (!ids.has(avatar)) ids.set(avatar, HASH(avatar));
        return ids.get(avatar);
    };
    const unattributed = { combined: bucket(), individual: bucket(), group: bucket() };
    const characters = new Map();
    const labels = new Map();
    const groupMembers = new Map();
    const references = new Set();
    const incomplete = { unreadableDirectories: 0, unreadableChats: 0, unreadableRecords: 0, undatedMessages: 0 };
    const rejectRecord = (file, location, reason) => {
        incomplete.unreadableRecords++;
        onUnreadableRecord?.({
            chatPath: path.relative(user.directories.root, file),
            format: path.extname(file).toLowerCase() === '.sqlite' ? 'sqlite' : 'jsonl',
            ...location,
            reason,
        });
    };
    let referencesComplete = true;
    try {
        await collectReferencedLorebookNames(user, {
            chatReferences: references,
            onCharacter: (avatar, name) => { if (typeof name === 'string' && name) labels.set(avatar, name.slice(0, 256)); },
            onGroup: definition => {
                for (const id of new Set([definition.chat_id, ...(Array.isArray(definition.chats) ? definition.chats : [])])) {
                    if (id == null) continue;
                    const key = String(id);
                    groupMembers.set(key, groupMembers.has(key) ? null : definition.members);
                }
            },
        });
    } catch {
        referencesComplete = false;
    }

    for (const directory of [user.directories.chats, user.directories.groupChats]) {
        for (const chat of listChats(directory, directory === user.directories.groupChats, incomplete)) {
            const active = new Set();
            const members = groupMembers.get(path.parse(chat.file).name);
            const type = chat.group ? 'group' : 'individual';
            const record = { chat: chats.length + 1, type, character: chat.group ? null : characterId(chat.avatar),
                messages: 0, words: 0, userWords: 0, first: null, last: null };
            // Split JSONL is read tail first. Defer only its leading reply totals until the head ends.
            const pending = new Map();
            let persona;
            let head = false;
            try {
                await scanChat(chat.file, (line, mayBeHeader, file, location, missingReason) => {
                    if (!head && file !== chat.file) {
                        head = true;
                        persona = null;
                    }
                    if (line === null) {
                        rejectRecord(file, location, missingReason ?? 'record-over-16-mib');
                        return;
                    }
                    let message;
                    try {
                        message = JSON.parse(line);
                    } catch {
                        rejectRecord(file, location, 'invalid-json');
                        return;
                    }
                    if (mayBeHeader && message && typeof message === 'object' && typeof message.mes !== 'string') {
                        addChatMetadataReferences(references, message.chat_metadata);
                        if (message.chat_storage?.mode === 'split-tail' && path.extname(chat.file).toLowerCase() === '.sqlite') {
                            rejectRecord(file, location, 'split-tail-header-in-sqlite');
                        }
                        return;
                    }
                    if (typeof message?.mes !== 'string') {
                        rejectRecord(file, location, 'missing-or-non-string-mes');
                        return;
                    }
                    if (typeof message.name === 'string' && message.name) names.add(message.name);
                    const isUser = message.is_user === true;
                    const { day = null, minute } = dayOf(message.send_date, isUser) ?? {};
                    if (isUser) persona = resolvePersona(message.force_avatar);
                    if (day && (!record.first || day < record.first)) record.first = day;
                    if (day && (!record.last || day > record.last)) record.last = day;
                    if (!day) incomplete.undatedMessages++;
                    if (options.startDate && (!day || day < options.startDate || day > options.endDate)) return;

                    let avatar = chat.group ? '' : chat.avatar;
                    if (!isUser) {
                        if (isCharacterAvatar(message.original_avatar)) avatar = message.original_avatar;
                        else if (chat.group && Array.isArray(members) && typeof message.name === 'string') {
                            const matches = members.filter(member => labels.get(member) === message.name);
                            if (matches.length === 1) avatar = matches[0];
                        }
                    }
                    const targets = [combined, chat.group ? group : individual];
                    if (avatar) {
                        if (!characters.has(avatar)) characters.set(avatar, { combined: bucket(), individual: bucket(), group: bucket() });
                        const character = characters.get(avatar);
                        targets.push(character.combined, character[type]);
                    } else if (!isUser) {
                        targets.push(unattributed.combined, unattributed[type]);
                    }

                    // One hash per distinct saved version and scope. Move this set into temporary
                    // SQLite if accounts outgrow the scan process's memory budget.
                    const identity = typeof message.aikobots_message_uuid === 'string' && message.aikobots_message_uuid
                        ? HASH(JSON.stringify([message.aikobots_message_uuid, isUser ? ['user'] : ['character', avatar || message.name || null], message.mes]))
                        : null;
                    const fresh = [];
                    const counted = [];
                    for (const target of targets) {
                        active.add(target);
                        if (day) target.days.add(day);
                        const scope = records.get(target);
                        if (scope && isUser) scope.active(persona, day, record.chat);
                        if (identity && target.seen.has(identity)) continue;
                        if (identity) target.seen.add(identity);
                        counted.push(target);
                        if (scope) fresh.push(scope);
                    }
                    let words = 0;
                    for (const part of segmenter.segment(message.mes)) {
                        if (!part.isWordLike) continue;
                        words++;
                        if (isUser && fresh.length) vocabulary.count(part.segment, fresh);
                    }
                    record.messages++;
                    record.words += words;
                    if (isUser) record.userWords += words;
                    const family = !isUser && modelFamily(message.extra?.model);
                    const character = characterId(avatar);
                    for (const scope of fresh) {
                        const id = chat.group && !isUser ? null : persona;
                        scope.message({ day, minute, chat: record.chat, character, id, isUser, words, family });
                        if (!chat.group && character && persona === undefined && !isUser) {
                            if (!pending.has(scope)) pending.set(scope, new Map());
                            const replies = pending.get(scope);
                            const tally = replies.get(character) ?? { words: 0, messages: 0 };
                            tally.words += words;
                            tally.messages++;
                            replies.set(character, tally);
                        }
                    }
                    for (const target of counted) {
                        if (isUser) {
                            target.userMessages++;
                            target.userWords += words;
                        } else {
                            target.characterMessages++;
                            target.characterWords += words;
                        }
                    }
                });
            } catch {
                incomplete.unreadableChats++;
            }
            if (head && persona) {
                for (const [scope, replies] of pending) {
                    for (const [id, tally] of replies) scope.pair(persona, id, tally.words, tally.messages);
                }
            }
            if (record.messages) chats.push(record);
            for (const target of active) target.activeChats++;
            await setImmediate();
        }
    }

    const chatsComplete = !incomplete.unreadableChats && !incomplete.unreadableDirectories && !incomplete.unreadableRecords;
    let lorebooks;
    try {
        lorebooks = countOwnedLorebookBindings(user, referencesComplete && chatsComplete ? references : null);
    } catch {
        lorebooks = { total: null, bound: null, unbound: null, complete: false };
    }
    for (const name of labels.values()) names.add(name);
    for (const avatar of characters.keys()) {
        if (!labels.has(avatar)) names.add(path.parse(avatar).name);
    }
    const favorites = vocabulary.finish(names, segmenter);
    const breakdown = scopes => Object.fromEntries(Object.entries(scopes).map(([type, aggregate]) => [type, serializeBucket(aggregate)]));
    return {
        schemaVersion: 1,
        range: options,
        startedAt,
        generatedAt: new Date().toISOString(),
        counting: {
            source: 'retained_selected_messages',
            deduplication: 'uuid_text_and_speaker_per_scope',
            undated: options.startDate ? 'excluded' : 'included',
            zoneLessDates: 'stored_calendar_date',
            lorebooks: 'current_owned_and_co_owned',
        },
        records: {
            chats,
            combined: records.get(combined).finish(favorites.combined),
            individual: records.get(individual).finish(favorites.individual),
            group: records.get(group).finish(favorites.group),
        },
        totals: breakdown({ combined, individual, group }),
        characters: [...characters.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([avatar, scopes]) => ({
            id: HASH(avatar),
            name: labels.get(avatar) ?? path.parse(avatar).name,
            ...breakdown(scopes),
        })),
        unattributed: breakdown(unattributed),
        lorebooks,
        completeness: { chatsComplete, ...incomplete },
    };
}
