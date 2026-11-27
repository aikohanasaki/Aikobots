import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateStatsReport } from '../public/scripts/account-stats-presentation.js';
import { selectWrappedSlides } from '../public/scripts/account-stats-wrapped-slides.js';

const fixture = name => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8');
const reference = JSON.parse(fixture('wrapped-synthetic-reference'));
const empty = reference.unattributed.combined;

/** Compares stable selection and evidence without including locale, render markup, or timestamps. */
function canonical(slides) {
    const archetypes = slides.at(-1).archetypes;
    const result = {
        slideIds: slides.map(slide => slide.id),
        archetypeId: archetypes[0]?.id ?? null,
        secondaryTraitId: archetypes[1]?.id ?? null,
        awards: slides.flatMap(slide => (slide.awardIds ?? []).map(id => ({ id, characterId: slide.featuredCharacterId }))),
        milestones: slides.flatMap(slide => (slide.milestones ?? []).map(({ id, threshold, value, characterId }) => ({
            id, threshold, value, characterId: characterId ?? null,
        }))),
        slideValues: slides.map(slide => slide.items.map(([, value]) => value)),
        archetypeEvidence: archetypes.map(entry => entry.items.map(([, value]) => value)),
    };
    return `${JSON.stringify(result, null, 2)}\n`;
}

test('matches the fixed synthetic reference deck byte for byte', () => {
    assert.equal(validateStatsReport(reference), true);
    const expected = fixture('wrapped-synthetic-reference.expected').replaceAll('\r\n', '\n');
    assert.equal(canonical(selectWrappedSlides(reference, 'combined')), expected);
    const reversed = { ...reference, startedAt: '', generatedAt: '', characters: reference.characters.toReversed() };
    assert.equal(canonical(selectWrappedSlides(reversed, 'combined')), expected);
});

function counts(userMessages, userWords, characterMessages, characterWords, activeDays, activeChats) {
    return {
        userMessages, userWords, characterMessages, characterWords, activeDays, activeChats,
        messages: userMessages + characterMessages, words: userWords + characterWords,
    };
}

/** Creates disjoint word and message scopes with a deliberately overlapping activity calendar. */
function profile(individual, group, mean) {
    const volume = individual + group;
    const characters = [
        ['individual', 2 * individual, 700 * individual],
        ['individual', individual, 300 * individual],
        ['group', 2 * group, 600 * group],
        ['group', group, 400 * group],
    ].map(([scope, messages, words], index) => {
        const attributedUser = index === 0 ? individual : 0;
        const record = counts(attributedUser, attributedUser * mean, messages, words, 10, 2);
        return { id: createHash('sha256').update(`character-${index}`).digest('hex'), name: `Synthetic ${index}`,
            individual: empty, group: empty, combined: record, [scope]: record };
    });
    return {
        ...reference,
        totals: {
            individual: counts(individual, individual * mean, individual * 3, individual * 1_000, 10, 3),
            group: counts(group, group * mean, group * 3, group * 1_000, 20, 4),
            combined: counts(volume, volume * mean, volume * 3, volume * 1_000, 25, 7),
        },
        characters,
        lorebooks: { total: 12, bound: 9, unbound: 3, complete: true },
    };
}

test('well-sampled chat and writing profiles choose distinct supported decks and archetypes', () => {
    const cases = [
        [profile(60, 300, 35), 'group-heavy', 'ensemble-director'],
        [profile(300, 60, 35), 'individual-heavy', 'duet-storyteller'],
        [profile(180, 180, 80), 'detailed-contributions', 'wordsmith'],
        [profile(180, 180, 14), 'concise-contributions', 'spark'],
    ];
    const adaptiveIds = cases.map(([sample, expectedSlide, expectedArchetype]) => {
        assert.equal(validateStatsReport(sample), true);
        const slides = selectWrappedSlides(sample, 'combined');
        assert.ok(slides.length >= 8 && slides.length <= 12);
        assert.ok(slides.some(slide => slide.id === expectedSlide), expectedSlide);
        assert.equal(slides.at(-1).archetypes[0].id, expectedArchetype);
        if (expectedArchetype === 'wordsmith' || expectedArchetype === 'spark') {
            assert.ok(slides.some(slide => slide.id === 'balanced-chat-activity'));
        }
        assert.equal(canonical(slides), canonical(selectWrappedSlides(sample, 'combined')));
        return new Set(slides.filter(slide => slide.category === 'adaptive').map(slide => slide.id));
    });
    for (const [first, second] of [[0, 1], [2, 3]]) {
        assert.ok(adaptiveIds[first].symmetricDifference(adaptiveIds[second]).size >= 2);
    }
});

test('handles a single character, a large cast, and independent inventory', () => {
    const single = {
        ...reference,
        characters: [reference.characters[0]],
        totals: { combined: reference.characters[0].combined, individual: reference.characters[0].individual, group: reference.characters[0].group },
    };
    const soloSlides = selectWrappedSlides(single, 'combined');
    assert.deepEqual(soloSlides.find(slide => slide.id === 'leading-role').awardIds, ['leading-role', 'duet-partner', 'ensemble-star']);
    assert.ok(!soloSlides.some(slide => ['duet-partner', 'ensemble-star', 'cast-of-characters', 'longest-average-reply'].includes(slide.id)));

    const large = profile(180, 180, 35);
    const extras = Array.from({ length: 64 }, (_, index) => {
        const group = counts(0, 0, 1, 1, 1, 1);
        return { id: createHash('sha256').update(`extra-${index}`).digest('hex'), name: `Synthetic Extra ${index}`, combined: group, group, individual: empty };
    });
    const [ , , donor] = large.characters;
    donor.combined = donor.group = counts(0, 0, donor.group.characterMessages - extras.length, donor.group.characterWords - extras.length, 10, 2);
    large.characters.push(...extras);
    large.lorebooks = { total: 50, bound: 45, unbound: 5, complete: true };
    const largeSlides = selectWrappedSlides(large, 'combined');
    assert.equal(largeSlides.find(slide => slide.id === 'cast-of-characters').items[0][1], 68);
    const partial = { ...large, completeness: { ...large.completeness, unreadableRecords: 1, chatsComplete: false } };
    const group = selectWrappedSlides(partial, 'group');
    assert.deepEqual(group.map(slide => slide.id), ['world-of-words', 'building-your-worlds', 'your-story-continues']);
    assert.equal(group[1].milestones[0].id, 'lorebooks-50');
    assert.equal(group.at(-1).archetypes[0].id, 'worldbuilder');
});

test('keeps sparse and empty reports short', () => {
    const sparse = counts(1, 20, 0, 0, 1, 1);
    for (const stats of [sparse, empty]) {
        const report = { ...reference, totals: { combined: stats, individual: stats, group: empty }, characters: [] };
        const slides = selectWrappedSlides(report, 'combined');
        assert.deepEqual(slides.map(slide => slide.id), ['world-of-words', 'your-story-continues']);
        assert.deepEqual(slides.at(-1).archetypes, []);
    }
});
