import { getRegenerationSequenceNumber } from './stmb-regeneration.js';
import { getEntrySummaryTier } from './stmb-summary.js';

/** Resolve ordinary base memories against the selected chat, never guessing a missing UUID. */
export function epubMemoryRanges(entries, uuids, filename) {
    const indices = new Map();
    uuids.forEach((uuid, index) => {
        if (uuid) indices.set(uuid, indices.has(uuid) ? -1 : index);
    });
    const ranges = [];
    entries.forEach((entry, id) => {
        if (entry.stmemorybooks !== true || getEntrySummaryTier(entry) !== 0 || entry.STMB_canonical === false
            || (entry.STMB_chatId && String(entry.STMB_chatId) !== filename)) return;
        const number = getRegenerationSequenceNumber(entry);
        if (number === null) return;
        const anchored = entry.STMB_startUuid || entry.STMB_endUuid;
        ranges.push({
            id, number, title: entry.comment || entry.title || '',
            index: anchored ? indices.get(entry.STMB_startUuid) : entry.STMB_start,
            end: anchored ? indices.get(entry.STMB_endUuid) : entry.STMB_end,
        });
    });
    return ranges;
}

/** Find every invalid or overlapping inclusive range, including nested ranges. */
export function conflictingEpubRanges(ranges, count) {
    const conflicts = new Set();
    let furthest;
    const valid = ranges.filter(range => {
        const { index, end } = range;
        if (Number.isInteger(index) && Number.isInteger(end) && index >= 0 && index <= end && end < count) return true;
        conflicts.add(range);
        return false;
    });
    for (const range of valid.sort((a, b) => a.index - b.index)) {
        if (furthest && range.index <= furthest.end) {
            conflicts.add(furthest);
            conflicts.add(range);
        }
        if (!furthest || range.end > furthest.end) furthest = range;
    }
    return conflicts;
}
