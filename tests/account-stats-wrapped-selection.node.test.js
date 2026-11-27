import assert from 'node:assert/strict';
import test from 'node:test';
import { selectWrappedCandidates } from '../public/scripts/account-stats-wrapped-selection.js';

const opening = { id: 'opening', category: 'foundation', position: 100, priority: 0 };
const closing = { id: 'closing', category: 'closing', position: 0, priority: 0 };
const adaptive = (id, insightCategory, priority, options) => ({
    id, category: 'adaptive', insightCategory, priority, position: 10, ...options,
});
const ids = candidates => selectWrappedCandidates([opening, ...candidates, closing]).map(slide => slide.id);

test('uses priority for redundant slides, stable IDs for ties, and position for telling the story', () => {
    const candidates = [
        adaptive('tie-z', 'writing', 20, { redundancyGroup: 'word-equivalents' }),
        adaptive('tie-a', 'writing', 20, { redundancyGroup: 'word-equivalents', position: 30 }),
        adaptive('lower', 'writing', 10, { redundancyGroup: 'word-equivalents' }),
        adaptive('earlier', 'character', 5, { position: 5 }),
    ];
    assert.deepEqual(ids(candidates), ['opening', 'earlier', 'tie-a', 'closing']);
    assert.deepEqual(ids(candidates.toReversed()), ids(candidates));
});

test('reserves three compatible categories when the highest-priority candidate would block variety', () => {
    assert.deepEqual(ids([
        adaptive('high', 'writing', 50, { redundancyGroup: 'same-fact' }),
        adaptive('chat', 'scope', 30, { redundancyGroup: 'same-fact' }),
        adaptive('cast', 'character', 20),
        adaptive('other-writing', 'writing', 5),
    ]), ['opening', 'chat', 'cast', 'other-writing', 'closing']);
});

test('limits a featured character to two distinct adaptive categories', () => {
    const spotlight = { featuredCharacterId: 'first' };
    const chosen = selectWrappedCandidates([
        opening,
        adaptive('volume', 'awards', 40, spotlight),
        adaptive('average', 'awards', 35, spotlight),
        adaptive('personal', 'writing', 30, spotlight),
        adaptive('frequency', 'activity', 20, spotlight),
        adaptive('another', 'activity', 10, { featuredCharacterId: 'second' }),
        { ...closing, ...spotlight },
    ]);
    assert.deepEqual(chosen.map(slide => slide.id), ['opening', 'volume', 'personal', 'another', 'closing']);
});

test('caps the deck at twelve including opening and closing, and leaves sparse decks short', () => {
    const candidates = Array.from({ length: 20 }, (_, index) => adaptive(`slide-${index}`, `category-${index % 3}`, index));
    const selected = ids(candidates);
    assert.equal(selected.length, 12);
    assert.equal(selected[0], 'opening');
    assert.equal(selected.at(-1), 'closing');
    assert.deepEqual(selected.slice(1, -1), Array.from({ length: 10 }, (_, index) => `slide-${19 - index}`));
    assert.deepEqual(ids([]), ['opening', 'closing']);
});
