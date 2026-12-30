export const STMB_SUMMARY_TIERS = Object.freeze([
    { tier: 0, key: 'memory', label: 'Memory' },
    { tier: 1, key: 'arc', label: 'Arc' },
    { tier: 2, key: 'chapter', label: 'Chapter' },
    { tier: 3, key: 'book', label: 'Book' },
    { tier: 4, key: 'legend', label: 'Legend' },
    { tier: 5, key: 'series', label: 'Series' },
    { tier: 6, key: 'epic', label: 'Epic' },
    { tier: 7, key: 'odyssey', label: 'Odyssey' },
    { tier: 8, key: 'saga', label: 'Saga' },
    { tier: 9, key: 'annal', label: 'Annal' },
    { tier: 10, key: 'chronicle', label: 'Chronicle' },
    { tier: 11, key: 'era', label: 'Era' },
    { tier: 12, key: 'dynasty', label: 'Dynasty' },
    { tier: 13, key: 'age', label: 'Age' },
    { tier: 14, key: 'mythos', label: 'Mythos' },
    { tier: 15, key: 'canon', label: 'Canon' },
    { tier: 16, key: 'pantheon', label: 'Pantheon' },
    { tier: 17, key: 'cosmogony', label: 'Cosmogony' },
]);
export const SUMMARY_TARGETS = Object.freeze(STMB_SUMMARY_TIERS.slice(1));
export const MAX_SUMMARY_TIER = SUMMARY_TARGETS.at(-1).tier;
