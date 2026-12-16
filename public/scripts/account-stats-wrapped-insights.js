export const WRAPPED_MINIMUMS = {
    characterMessages: 1,
    characterAverageMessages: 10,
    userStyleMessages: 20,
    chatPreferenceMessages: 100,
    activeDays: 3,
    lorebooks: 10,
};

export const CONCISE_WORDS = 20;
export const DETAILED_WORDS = 60;

/** Compares overlapping scopes independently against combined words. */
export function dominantChatScope(metrics, minimumShare) {
    if (metrics.groupWordProportion >= minimumShare && metrics.scopeWordLead >= 0.20) return 'group';
    if (metrics.individualWordProportion >= minimumShare && metrics.scopeWordLead <= -0.20) return 'individual';
    return null;
}

const milestones = [
    {
        id: 'collaborative', metric: 'words',
        thresholds: [1_000, 10_000, 80_000, 400_000, 1_000_000, 5_000_000, 10_000_000],
        titles: ['Once Upon a Time', 'A Story Takes Shape', 'The First Novel', 'The Saga Begins', 'The Million Word Club', 'The Grand Archive', 'A Library of Worlds'],
    },
    { id: 'personal', metric: 'userWords', thresholds: [1_000, 10_000, 50_000, 80_000, 100_000, 500_000, 1_000_000], label: 'User-authored words' },
    { id: 'messages', metric: 'messages', thresholds: [100, 500, 1_000, 5_000, 10_000, 50_000], label: 'Messages' },
    { id: 'active-days', metric: 'activeDays', thresholds: [7, 30, 100, 365], label: 'Active days' },
    { id: 'cast', metric: 'participatingCharacters', thresholds: [1, 5, 10, 25, 50], minimum: 5, label: 'Participating characters' },
    { id: 'lorebooks', metric: 'lorebookTotal', thresholds: [1, 5, 10, 25, 50], minimum: WRAPPED_MINIMUMS.lorebooks, label: 'Owned and co-owned lorebooks' },
    { id: 'character', metric: 'leaderWords', thresholds: [80_000, 400_000, 1_000_000], label: 'Character words' },
];

/** Highlights up to two chat milestones and keeps the current collection milestone separate. */
export function selectWrappedMilestones({ metrics, leader, lorebooks, completeness }) {
    const reached = milestones.flatMap(entry => {
        const inventory = entry.id === 'lorebooks';
        if (inventory ? !lorebooks.complete : !completeness.chatsComplete) return [];
        const value = metrics[entry.metric];
        if (!Number.isFinite(value) || value < (entry.minimum ?? 0)) return [];
        const level = entry.thresholds.findLastIndex(threshold => value >= threshold);
        if (level < 0) return [];
        const threshold = entry.thresholds[level];
        return [{
            id: `${entry.id}-${threshold}`,
            family: entry.id,
            title: entry.titles?.[level] ?? entry.label,
            threshold,
            value,
            level,
            characterId: entry.id === 'character' ? leader.id : undefined,
        }];
    });
    const collaborative = reached.find(entry => entry.family === 'collaborative');
    const other = reached.filter(entry => !['collaborative', 'lorebooks'].includes(entry.family)).sort((left, right) => right.level - left.level);
    return {
        chat: collaborative ? [collaborative, ...other.slice(0, 1)] : other.slice(0, 2),
        collection: reached.find(entry => entry.family === 'lorebooks'),
    };
}
