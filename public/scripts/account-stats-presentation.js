const SCOPES = ['combined', 'individual', 'group'];
const COUNTS = ['userMessages', 'userWords', 'characterMessages', 'characterWords', 'activeChats', 'messages', 'words', 'activeDays'];
const WORDS_PER_NOVEL = 80_000;
const WORDS_PER_READING_MINUTE = 250;
const WORDS_PER_AUDIO_MINUTE = 150;
const WORDS_PER_PAGE = 250;
const WORDS_PER_CHAPTER = 3_000;

const isCount = value => Number.isSafeInteger(value) && value >= 0;
const hasScopes = value => SCOPES.every(scope => COUNTS.every(key => isCount(value?.[scope]?.[key])));
const parseDay = value => new Date(`${value}T00:00:00Z`);
const isDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && value >= '0001-01-01' && Number.isFinite(+parseDay(value)) && parseDay(value).toISOString().slice(0, 10) === value;

/** Resolves inclusive calendar dates using the browser's local day. */
export function getStatsRange(preset, now = new Date()) {
    if (preset === 'all') return { startDate: null, endDate: null };
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = date => [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    const ranges = {
        thisYear: [new Date(year, 0, 1), now],
        lastYear: [new Date(year - 1, 0, 1), new Date(year - 1, 11, 31)],
        thisMonth: [new Date(year, month, 1), now],
        lastMonth: [new Date(year, month - 1, 1), new Date(year, month, 0)],
    };
    const [start, end] = ranges[preset];
    return { startDate: day(start), endDate: day(end) };
}

/** Accept the optional extension only when all scopes can be displayed safely. */
function validRecords(records) {
    const id = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
    const counts = (item, ...keys) => keys.every(key => isCount(item?.[key]));
    const entries = (value, check) => value && typeof value === 'object' && !Array.isArray(value)
        && Object.entries(value).every(([key, item]) => check(key, item));
    if (!Array.isArray(records?.chats) || !records.chats.every((chat, i) =>
        chat?.chat === i + 1 && ['individual', 'group'].includes(chat.type) && (!chat.character || id(chat.character))
        && counts(chat, 'messages', 'words', 'userWords')
        && ((chat.first === null && chat.last === null) || (isDay(chat.first) && isDay(chat.last) && chat.first <= chat.last)))) return false;
    return SCOPES.every(scope => {
        const data = records[scope];
        return entries(data?.days, (day, item) => isDay(day) && counts(item, 'messages', 'userWords', 'userMessages'))
            && entries(data.models, (_, n) => isCount(n))
            && (data.peak === null || (counts(data.peak, 'start', 'count') && data.peak.start < 1440))
            && (data.favorite === null || (typeof data.favorite?.word === 'string' && isCount(data.favorite.count)))
            && (data.topWords === undefined || (Array.isArray(data.topWords) && data.topWords.length <= 40
                && data.topWords.every(item => typeof item?.word === 'string' && item.word.length && isCount(item.count) && item.count > 0)))
            && [data.user, data.replies].every(rows => Array.isArray(rows) && rows.every(m => counts(m, 'chat', 'count', 'words')
                && m.chat && m.chat <= records.chats.length && (m.day === null || isDay(m.day)) && (!m.character || id(m.character))))
            && Array.isArray(data.personas) && data.personas.every(p => id(p?.id) && counts(p, 'days', 'chats', 'messages', 'words')
                && entries(p.pairs, (key, pair) => id(key) && counts(pair, 'messages', 'words', 'userMessages')));
    });
}

/** Checks the required shape of a supported report before it can reach either view. */
export function validateStatsReport(report) {
    if (report?.schemaVersion !== 1 || report.counting?.source !== 'retained_selected_messages') return false;
    const { range, lorebooks, completeness } = report;
    const allTime = range?.startDate === null && range?.endDate === null;
    const bounded = isDay(range?.startDate) && isDay(range?.endDate) && range.startDate <= range.endDate;
    if ((!allTime && !bounded) || report.counting.undated !== (allTime ? 'included' : 'excluded')
        || typeof range.timeZone !== 'string' || typeof range.locale !== 'string'
        || typeof report.generatedAt !== 'string' || !Number.isFinite(Date.parse(report.generatedAt))) return false;
    if (!hasScopes(report.totals) || !hasScopes(report.unattributed) || !Array.isArray(report.characters)) return false;
    const ids = new Set();
    for (const character of report.characters) {
        if (typeof character?.id !== 'string' || !/^[a-f0-9]{64}$/.test(character.id)
            || typeof character.name !== 'string' || ids.has(character.id) || !hasScopes(character)) return false;
        ids.add(character.id);
    }
    if (report.records !== undefined && !validRecords(report.records)) return false;
    return typeof completeness?.chatsComplete === 'boolean'
        && ['unreadableDirectories', 'unreadableChats', 'unreadableRecords', 'undatedMessages'].every(key => isCount(completeness[key]))
        && typeof lorebooks?.complete === 'boolean'
        && (lorebooks.complete
            ? isCount(lorebooks.total) && isCount(lorebooks.bound) && isCount(lorebooks.unbound) && lorebooks.bound + lorebooks.unbound === lorebooks.total
            : (lorebooks.total === null || isCount(lorebooks.total)) && lorebooks.bound === null && lorebooks.unbound === null);
}

/** Selects a precomputed scope and keeps the report's attribution and completeness signals. */
export function selectStatsScope(report, scope) {
    if (!SCOPES.includes(scope)) throw new RangeError('Invalid statistics scope');
    return { totals: report.totals[scope], unattributed: report.unattributed[scope], characters: report.characters,
        lorebooks: report.lorebooks, completeness: report.completeness };
}

/** Divides two report values. Null denotes an undefined ratio. */
export function statsRatio(value, divisor) {
    return divisor ? value / divisor : null;
}

/** Calculates unrounded metrics for the supplied counts. Null denotes an undefined ratio. */
export function deriveStatsMetrics(totals, scopes) {
    return {
        collaborativeNovels: totals.words / WORDS_PER_NOVEL,
        personallyAuthoredNovels: totals.userWords / WORDS_PER_NOVEL,
        characterNovels: totals.characterWords / WORDS_PER_NOVEL,
        readingMinutes: totals.words / WORDS_PER_READING_MINUTE,
        audiobookMinutes: totals.words / WORDS_PER_AUDIO_MINUTE,
        printedPages: totals.words / WORDS_PER_PAGE,
        chapters: totals.words / WORDS_PER_CHAPTER,
        wordsPerActiveDay: statsRatio(totals.words, totals.activeDays),
        messagesPerActiveDay: statsRatio(totals.messages, totals.activeDays),
        wordsPerActiveChat: statsRatio(totals.words, totals.activeChats),
        averageUserMessageLength: statsRatio(totals.userWords, totals.userMessages),
        averageCharacterMessageLength: statsRatio(totals.characterWords, totals.characterMessages),
        characterToUserWordRatio: statsRatio(totals.characterWords, totals.userWords),
        userWordContribution: statsRatio(totals.userWords, totals.words),
        characterWordContribution: statsRatio(totals.characterWords, totals.words),
        groupWordProportion: scopes ? statsRatio(scopes.group.words, scopes.combined.words) : null,
        individualWordProportion: scopes ? statsRatio(scopes.individual.words, scopes.combined.words) : null,
    };
}

/** Formats statistics in the requested locale and falls back to English for an invalid tag. */
export function createStatsFormatters(requestedLocale) {
    let locale = 'en';
    if (typeof requestedLocale === 'string' && requestedLocale.length <= 64) {
        try {
            locale = Intl.getCanonicalLocales(requestedLocale)[0] ?? locale;
        } catch (error) {
            if (!(error instanceof RangeError)) throw error;
        }
    }
    const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const percentages = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
    const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
    const timestamps = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
    return {
        locale,
        number: numbers.format,
        percent: percentages.format,
        range: (start, end) => dates.formatRange(parseDay(start), parseDay(end)),
        timestamp: value => timestamps.format(new Date(value)),
    };
}

/** Maps a report ID to an authorized card already loaded by the application. */
export async function indexStatsCharacters(characters, subtle = globalThis.crypto?.subtle) {
    if (!subtle) return new Map();
    const avatars = [...new Set(characters.map(card => card?.avatar).filter(avatar => typeof avatar === 'string' && avatar && avatar !== 'none'))];
    const encoder = new TextEncoder();
    const pairs = await Promise.all(avatars.map(async avatar => {
        const bytes = new Uint8Array(await subtle.digest('SHA-256', encoder.encode(avatar)));
        const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        return [id, avatar];
    }));
    return new Map(pairs);
}

/** Returns existing thumbnail URLs and a local fallback for each portrait. */
export function getStatsPortrait(type, avatar, getThumbnailUrl, fallback) {
    return { src: typeof avatar === 'string' && avatar && avatar !== 'none' ? getThumbnailUrl(type, avatar) : fallback, fallback };
}

/** Reuses the latest validated snapshot and fences superseded reads for one popup. */
export function createStatsSnapshot(readReport, onChange) {
    let target;
    let controller;
    let snapshot = null;
    let state = 'idle';
    return {
        get snapshot() { return snapshot; },
        get state() { return state; },
        async sync(reportId, generatedAt, retry = false) {
            if (target === reportId && !(retry && state === 'error')) return;
            target = reportId;
            controller?.abort();
            if (!reportId) {
                snapshot = null;
                state = 'empty';
                onChange();
                return;
            }
            const request = new AbortController();
            controller = request;
            state = 'loading';
            onChange();
            try {
                const report = await readReport(request.signal);
                if (request.signal.aborted) return;
                if (!validateStatsReport(report) || report.generatedAt !== generatedAt) throw new Error('Invalid statistics snapshot');
                snapshot = report;
                state = 'ready';
            } catch {
                if (request.signal.aborted) return;
                state = 'error';
            }
            onChange();
        },
        dispose() {
            controller?.abort();
            snapshot = null;
        },
    };
}
