import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import test from 'node:test';
import {
    createStatsFormatters, createStatsSnapshot, deriveStatsMetrics, getStatsPortrait,
    getStatsRange, indexStatsCharacters, selectStatsScope, validateStatsReport,
} from '../public/scripts/account-stats-presentation.js';
import { selectWrappedSlides } from '../public/scripts/account-stats-wrapped-slides.js';

const avatar = 'Synthetic-Cast-例.png';
const characterId = createHash('sha256').update(avatar).digest('hex');
const empty = {
    userMessages: 0, userWords: 0, characterMessages: 0, characterWords: 0,
    activeChats: 0, messages: 0, words: 0, activeDays: 0,
};
const combined = {
    userMessages: 2041, userWords: 62740, characterMessages: 2307, characterWords: 890195,
    activeChats: 8, messages: 4348, words: 952935, activeDays: 34,
};
const individual = {
    userMessages: 441, userWords: 12740, characterMessages: 507, characterWords: 200775,
    activeChats: 3, messages: 948, words: 213515, activeDays: 14,
};
const group = {
    userMessages: 1600, userWords: 50000, characterMessages: 1800, characterWords: 689420,
    activeChats: 5, messages: 3400, words: 739420, activeDays: 24,
};
const groupReply = { ...empty, characterMessages: 1, characterWords: 10, messages: 1, words: 10, activeChats: 1, activeDays: 1 };
const attributedGroup = {
    ...group, userMessages: 0, userWords: 0,
    characterMessages: group.characterMessages - 1, characterWords: group.characterWords - 10,
    messages: group.characterMessages - 1, words: group.characterWords - 10,
};
const attributedCombined = {
    ...combined, userMessages: individual.userMessages, userWords: individual.userWords,
    characterMessages: combined.characterMessages - 1, characterWords: combined.characterWords - 10,
    messages: individual.messages + attributedGroup.messages, words: individual.words + attributedGroup.words,
};

function report(generatedAt = '2026-01-01T00:00:00.000Z') {
    return {
        schemaVersion: 1,
        range: { startDate: null, endDate: null, timeZone: 'UTC', locale: 'en' },
        startedAt: '2025-12-31T23:00:00.000Z',
        generatedAt,
        counting: {
            source: 'retained_selected_messages', undated: 'included',
            deduplication: 'uuid_text_and_speaker_per_scope', zoneLessDates: 'stored_calendar_date',
            lorebooks: 'current_owned_and_co_owned',
        },
        totals: { combined, individual, group },
        characters: [{ id: characterId, name: 'Synthetic Character', combined: attributedCombined, individual, group: attributedGroup }],
        unattributed: { combined: groupReply, individual: empty, group: groupReply },
        lorebooks: { total: 9, bound: 7, unbound: 2, complete: true },
        completeness: { chatsComplete: true, unreadableDirectories: 0, unreadableChats: 0, unreadableRecords: 0, undatedMessages: 4 },
    };
}

test('selects a deterministic Wrapped story using the current scope and shared metrics', () => {
    const snapshot = report();
    const groupSlides = selectWrappedSlides(snapshot, 'group');
    assert.equal(groupSlides[0].id, 'world-of-words');
    assert.equal(groupSlides[1].id, 'leading-role');
    assert.equal(groupSlides.at(-1).id, 'your-story-continues');
    assert.deepEqual(groupSlides[0].items.map(([, value]) => value), [739420, 739420 / 80_000]);
    assert.equal(groupSlides[1].featuredCharacterId, characterId);
    assert.deepEqual(groupSlides[1].items.map(([, value]) => value), [689410]);
    assert.deepEqual(groupSlides.at(-1).items.map(([, value]) => value), [739420, 50000, 3400, 24]);
    assert.deepEqual(selectWrappedSlides(snapshot, 'group'), groupSlides);
});

test('omits the character spotlight when the selected scope cannot support a unique leader', () => {
    const snapshot = report();
    const ids = candidate => selectWrappedSlides(candidate, 'group').map(slide => slide.id);
    const expected = ids(snapshot).filter(id => id !== 'leading-role');
    assert.deepEqual(ids({
        ...snapshot,
        completeness: { ...snapshot.completeness, chatsComplete: false, unreadableChats: 1 },
    }), ['world-of-words', 'your-story-continues']);
    assert.deepEqual(ids({ ...snapshot, characters: [] }), expected);
    assert.deepEqual(ids({
        ...snapshot,
        characters: [...snapshot.characters, { ...snapshot.characters[0], id: '0'.repeat(64) }],
    }), expected);
    assert.deepEqual(ids({
        ...snapshot,
        unattributed: { ...snapshot.unattributed, group: { ...groupReply, characterWords: attributedGroup.characterWords } },
    }), expected);
    const emptyGroup = { ...snapshot, totals: { ...snapshot.totals, group: empty }, characters: [] };
    assert.deepEqual(selectWrappedSlides(emptyGroup, 'group')[0].items.map(([, value]) => value), [0, 0]);
});

function sampleCounts(userMessages, userWords, characterMessages, characterWords, activeDays) {
    return {
        userMessages, userWords, characterMessages, characterWords, activeDays,
        messages: userMessages + characterMessages, words: userWords + characterWords, activeChats: activeDays ? 1 : 0,
    };
}

function sampleReport(individualCounts, groupCounts) {
    const sum = key => individualCounts[key] + groupCounts[key];
    return {
        ...report(),
        totals: {
            individual: individualCounts,
            group: groupCounts,
            combined: sampleCounts(sum('userMessages'), sum('userWords'), sum('characterMessages'), sum('characterWords'), Math.max(individualCounts.activeDays, groupCounts.activeDays)),
        },
        characters: [],
        unattributed: { combined: empty, individual: empty, group: empty },
    };
}

test('uses the sample cutoffs and distinguishes scope and user-writing profiles', () => {
    const ids = (sample, scope = 'combined') => selectWrappedSlides(sample, scope).map(slide => slide.id);
    const concise = sampleCounts(20, 400, 0, 0, 3);
    const detailed = sampleCounts(20, 1200, 0, 0, 3);
    const neutral = sampleCounts(80, 3200, 0, 0, 2);
    assert.ok(ids(sampleReport(neutral, concise)).includes('individual-heavy'));
    assert.ok(ids(sampleReport(concise, neutral)).includes('group-heavy'));
    assert.deepEqual(ids(sampleReport(concise, empty), 'individual'), ['world-of-words', 'concise-contributions', 'writing-rhythm', 'your-story-continues']);
    assert.ok(ids(sampleReport(detailed, empty), 'individual').includes('detailed-contributions'));
    assert.deepEqual(ids(sampleReport(sampleCounts(19, 380, 0, 0, 2), empty), 'individual'), ['world-of-words', 'your-story-continues']);
    assert.equal(ids(sampleReport(concise, sampleCounts(79, 3160, 0, 0, 2))).includes('group-heavy'), false);
    const balanced = ids(sampleReport(neutral, neutral));
    assert.ok(balanced.includes('balanced-chat-activity'));
    assert.equal(balanced.some(id => id.endsWith('-heavy')), false);
    const overlap = sampleReport(sampleCounts(50, 500, 0, 0, 4), sampleCounts(70, 700, 0, 0, 4));
    overlap.totals.combined = sampleCounts(100, 1000, 0, 0, 4);
    assert.equal(ids(overlap).includes('group-heavy'), true);
});

test('limits the average-length award to eligible characters with attributable replies', () => {
    const first = sampleCounts(0, 0, 10, 200, 1);
    const second = sampleCounts(0, 0, 10, 400, 1);
    const volumeLeader = sampleCounts(0, 0, 50, 500, 1);
    const sample = sampleReport(sampleCounts(0, 0, 70, 1100, 1), empty);
    const characters = [first, second, volumeLeader].map((counts, index) => ({
        id: String(index).repeat(64), name: `Synthetic ${index}`, combined: counts, individual: counts, group: empty,
    }));
    const award = value => selectWrappedSlides(value, 'individual').find(slide => slide.id === 'longest-average-reply');
    assert.equal(award({ ...sample, characters }).featuredCharacterId, characters[1].id);
    const belowMinimum = { ...characters[1], individual: sampleCounts(0, 0, 9, 400, 1) };
    assert.equal(award({ ...sample, characters: [characters[0], belowMinimum, characters[2]] }).featuredCharacterId, characters[0].id);
    assert.equal(award({ ...sample, characters, unattributed: { ...sample.unattributed, individual: groupReply } }), undefined);
});

test('builds a full representative deck with a milestone and a separately scoped collection', () => {
    const sample = sampleReport(sampleCounts(100, 6000, 20, 24000, 3), sampleCounts(400, 24000, 100, 90000, 10));
    const volumeLeader = sampleCounts(0, 0, 100, 90000, 10);
    sample.characters = [
        { id: '1'.repeat(64), name: 'Synthetic Group', combined: volumeLeader, individual: empty, group: volumeLeader },
        { id: '2'.repeat(64), name: 'Synthetic Individual', combined: sample.totals.individual, individual: sample.totals.individual, group: empty },
    ];
    sample.lorebooks = { total: 10, bound: 4, unbound: 6, complete: true };
    const expected = [
        'world-of-words', 'leading-role', 'duet-partner', 'group-heavy', 'detailed-contributions', 'written-together',
        'finding-your-voice', 'storytelling-equivalents', 'writing-rhythm', 'storytelling-milestones', 'building-your-worlds', 'your-story-continues',
    ];
    assert.deepEqual(selectWrappedSlides(sample, 'combined').map(slide => slide.id), expected);
    const partial = {
        ...sample,
        completeness: { ...sample.completeness, chatsComplete: false, unreadableChats: 1 },
    };
    assert.deepEqual(selectWrappedSlides(partial, 'combined').map(slide => slide.id), ['world-of-words', 'building-your-worlds', 'your-story-continues']);
    const unknownInventory = { ...sample, lorebooks: { total: 10, bound: null, unbound: null, complete: false } };
    assert.equal(selectWrappedSlides(unknownInventory, 'combined').some(slide => slide.id === 'building-your-worlds'), false);
    const hasMilestone = words => selectWrappedSlides(sampleReport(sampleCounts(1, words, 0, 0, 1), empty), 'combined')
        .some(slide => slide.milestones?.some(milestone => milestone.id === 'collaborative-80000'));
    assert.equal(hasMilestone(79_999), false);
    assert.equal(hasMilestone(80_000), true);
});

test('uses precomputed scopes and preserves attribution, overlapping dates and inventory', () => {
    const snapshot = report();
    assert.equal(validateStatsReport(snapshot), true);
    for (const [scope, totals] of Object.entries(snapshot.totals)) {
        assert.equal(selectStatsScope(snapshot, scope).totals, totals);
    }
    const selection = selectStatsScope(snapshot, 'group');
    assert.equal(selection.totals.userMessages, 1600);
    assert.equal(selection.characters[0].group.userMessages, 0);
    assert.equal(selection.unattributed.characterMessages, 1);
    assert.equal(selection.lorebooks.total, 9);
    assert.equal(selection.completeness.chatsComplete, true);
    assert.equal(combined.activeDays, 34);
    assert.equal(individual.activeDays + group.activeDays, 38);
});

test('calculates equivalents and ratios without rounding, including empty and large counts', () => {
    const metrics = deriveStatsMetrics(combined, report().totals);
    assert.equal(metrics.collaborativeNovels, 11.9116875);
    assert.equal(metrics.personallyAuthoredNovels, 0.78425);
    assert.equal(metrics.characterNovels, 11.1274375);
    assert.equal(metrics.readingMinutes, 3811.74);
    assert.equal(metrics.audiobookMinutes, 6352.9);
    assert.equal(metrics.printedPages, 3811.74);
    assert.equal(metrics.chapters, 317.645);
    assert.equal(metrics.wordsPerActiveDay, 952935 / 34);
    assert.equal(metrics.groupWordProportion, 739420 / 952935);
    assert.equal(metrics.averageCharacterMessageLength, 890195 / 2307);
    assert.equal(metrics.averageUserMessageLength, 62740 / 2041);
    assert.equal(metrics.characterToUserWordRatio, 890195 / 62740);
    const zero = deriveStatsMetrics(empty, { combined: empty, individual: empty, group: empty });
    assert.equal(zero.collaborativeNovels, 0);
    assert.equal(zero.wordsPerActiveChat, null);
    assert.equal(zero.averageUserMessageLength, null);
    assert.equal(zero.groupWordProportion, null);
    const large = Number.MAX_SAFE_INTEGER;
    assert.equal(deriveStatsMetrics({ ...empty, words: large, activeDays: 2 }).wordsPerActiveDay, large / 2);
    assert.equal(createStatsFormatters('de-DE').number(12345.5), '12.345,5');
});

test('checks schema compatibility and accepts empty and explicitly incomplete reports', () => {
    const snapshot = report();
    const totals = { combined: empty, individual: empty, group: empty };
    assert.equal(validateStatsReport({ ...snapshot, totals, unattributed: totals, characters: [] }), true);
    assert.equal(validateStatsReport({ ...snapshot, schemaVersion: 2 }), false);
    assert.equal(validateStatsReport({ ...snapshot, totals: { ...totals, group: { ...empty, words: -1 } } }), false);
    assert.equal(validateStatsReport({ ...snapshot, characters: [...snapshot.characters, ...snapshot.characters] }), false);
    assert.equal(validateStatsReport({
        ...snapshot, lorebooks: { total: 9, bound: null, unbound: null, complete: false },
        completeness: { ...snapshot.completeness, chatsComplete: false, unreadableChats: 1 },
    }), true);
    assert.equal(validateStatsReport({
        ...snapshot, range: { ...snapshot.range, startDate: '2025-02-30', endDate: '2025-03-31' },
        counting: { ...snapshot.counting, undated: 'excluded' },
    }), false);
});

test('uses inclusive local calendar presets across leap days and year boundaries', () => {
    const now = new Date(2024, 2, 5, 23, 59);
    assert.deepEqual(getStatsRange('all', now), { startDate: null, endDate: null });
    assert.deepEqual(getStatsRange('thisYear', now), { startDate: '2024-01-01', endDate: '2024-03-05' });
    assert.deepEqual(getStatsRange('lastYear', now), { startDate: '2023-01-01', endDate: '2023-12-31' });
    assert.deepEqual(getStatsRange('thisMonth', now), { startDate: '2024-03-01', endDate: '2024-03-05' });
    assert.deepEqual(getStatsRange('lastMonth', now), { startDate: '2024-02-01', endDate: '2024-02-29' });
    assert.deepEqual(getStatsRange('lastMonth', new Date(2024, 0, 1)), { startDate: '2023-12-01', endDate: '2023-12-31' });
    assert.equal(createStatsFormatters('en-US').range('2024-03-01', '2024-03-01'), 'Mar 1, 2024');
});

test('canonicalizes the report locale and falls back when the browser provides an invalid language tag', () => {
    assert.equal(createStatsFormatters('fr-fr').locale, 'fr-FR');
    const fallback = createStatsFormatters('undefined');
    assert.equal(fallback.locale, 'en');
    assert.equal(fallback.number(12_345.5), '12,345.5');
    assert.equal(fallback.range('2024-03-01', '2024-03-01'), 'Mar 1, 2024');
    assert.ok(fallback.timestamp('2024-03-01T12:00:00Z'));
});

test('resolves portraits by the exact avatar filename and falls back when missing', async () => {
    const index = await indexStatsCharacters([{ avatar, name: 'Renamed' }, { avatar: 'none' }], webcrypto.subtle);
    const thumbnail = (type, file) => `thumbnail?type=${type}&file=${encodeURIComponent(file)}`;
    assert.equal(index.get(characterId), avatar);
    assert.equal(index.size, 1);
    assert.equal(getStatsPortrait('avatar', index.get(characterId), thumbnail, 'default.png').src, thumbnail('avatar', avatar));
    assert.deepEqual(getStatsPortrait('avatar', index.get('missing'), thumbnail, 'default.png'), { src: 'default.png', fallback: 'default.png' });
    assert.equal(getStatsPortrait('persona', 'persona.png', thumbnail, 'user-default.png').src, thumbnail('persona', 'persona.png'));
    assert.equal((await indexStatsCharacters([{ avatar }], null)).size, 0);
});

test('reuses a snapshot across scope changes and ignores superseded or closed requests', async () => {
    const reads = [];
    const presentation = createStatsSnapshot(signal => new Promise(resolve => reads.push({ signal, resolve })), () => {});
    const older = report();
    const newer = report('2026-01-02T00:00:00.000Z');
    const first = presentation.sync('old', older.generatedAt);
    const second = presentation.sync('new', newer.generatedAt);
    assert.equal(reads[0].signal.aborted, true);
    reads[1].resolve(newer);
    await second;
    reads[0].resolve(older);
    await first;
    assert.equal(presentation.snapshot, newer);
    for (const scope of ['combined', 'individual', 'group']) {
        selectStatsScope(presentation.snapshot, scope);
        await presentation.sync('new', newer.generatedAt);
    }
    assert.equal(reads.length, 2);
    const third = presentation.sync('latest', newer.generatedAt);
    presentation.dispose();
    assert.equal(reads[2].signal.aborted, true);
    reads[2].resolve(newer);
    await third;
    assert.equal(presentation.snapshot, null);
});

test('keeps the prior snapshot when a replacement is invalid and retries explicitly', async () => {
    const initial = report();
    let response = initial;
    const presentation = createStatsSnapshot(async () => response, () => {});
    await presentation.sync(null);
    assert.equal(presentation.state, 'empty');
    await presentation.sync('initial', initial.generatedAt);
    const newer = report('2026-01-02T00:00:00.000Z');
    await presentation.sync('latest', newer.generatedAt);
    assert.equal(presentation.state, 'error');
    assert.equal(presentation.snapshot, initial);
    response = newer;
    await presentation.sync('latest', newer.generatedAt, true);
    assert.equal(presentation.state, 'ready');
    assert.equal(presentation.snapshot, newer);
});
