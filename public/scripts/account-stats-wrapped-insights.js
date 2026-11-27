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

const archetypes = [
    archetype('novelist', 'The Novelist', 'fa-pen-nib', 'writing', 100, 'userWords', 80_000, 'User-authored words'),
    scopeArchetype('ensemble-director', 'The Ensemble Director', 'fa-users', 'group'),
    scopeArchetype('duet-storyteller', 'The Duet Storyteller', 'fa-user', 'individual'),
    archetype('wordsmith', 'The Wordsmith', 'fa-feather', 'writing', 85, 'averageUserMessageLength', DETAILED_WORDS, 'Average words per user message', {
        qualifies: ({ metrics }) => metrics.userMessages >= WRAPPED_MINIMUMS.userStyleMessages,
    }),
    archetype('spark', 'The Spark', 'fa-bolt', 'writing', 84, 'characterToUserWordRatio', 8, 'Character words per user word', {
        qualifies: ({ metrics }) => metrics.userMessages >= WRAPPED_MINIMUMS.userStyleMessages && metrics.averageUserMessageLength <= CONCISE_WORDS,
    }),
    archetype('saga-weaver', 'The Saga Weaver', 'fa-book-open', 'volume', 80, 'words', 400_000, 'Collaborative words'),
    archetype('worldbuilder', 'The Worldbuilder', 'fa-globe', 'collection', 75, 'lorebookTotal', WRAPPED_MINIMUMS.lorebooks, 'Owned and co-owned lorebooks', {
        requiresChats: false,
        qualifies: ({ lorebooks }) => lorebooks.complete,
    }),
    archetype('casting-director', 'The Casting Director', 'fa-masks-theater', 'cast', 70, 'participatingCharacters', 10, 'Participating characters'),
    archetype('versatile-storyteller', 'The Versatile Storyteller', 'fa-comments', 'scope', 65, 'messages', WRAPPED_MINIMUMS.chatPreferenceMessages, 'Messages', {
        qualifies: ({ scope, metrics }) => scope === 'combined' && metrics.groupWordProportion >= 0.25
            && metrics.individualWordProportion >= 0.25 && !dominantChatScope(metrics, 0.75),
        evidence: ({ metrics }) => [
            ['Words in individual chats', metrics.individualWords],
            ['Words in group chats', metrics.groupWords],
        ],
    }),
    archetype('chronicler', 'The Chronicler', 'fa-calendar-days', 'activity', 60, 'wordsPerActiveDay', 10_000, 'Words per active day', {
        qualifies: ({ metrics }) => metrics.activeDays >= WRAPPED_MINIMUMS.activeDays,
    }),
    archetype('dedicated-storyteller', 'The Dedicated Storyteller', 'fa-calendar-days', 'activity', 55, 'activeDays', 30, 'Active days'),
    archetype('conversationalist', 'The Conversationalist', 'fa-comments', 'volume', 50, 'messages', 1_000, 'Messages'),
    archetype('story-collector', 'The Story Collector', 'fa-book-bookmark', 'breadth', 45, 'activeChats', 10, 'Active chats'),
];

/** Defines the usual metric minimum and evidence for a storytelling archetype. */
function archetype(id, title, icon, trait, priority, metric, minimum, label, options = {}) {
    return {
        id, title, icon, trait, priority,
        requiresChats: options.requiresChats ?? true,
        eligible: context => Number.isFinite(context.metrics[metric]) && context.metrics[metric] >= minimum
            && (!options.qualifies || options.qualifies(context)),
        evidence: options.evidence ?? (({ metrics }) => [[label, metrics[metric]]]),
    };
}

function scopeArchetype(id, title, icon, scopeName) {
    const metric = `${scopeName}WordProportion`;
    const label = scopeName === 'group' ? 'Group words as a share of combined words' : 'Individual words as a share of combined words';
    return archetype(id, title, icon, 'scope', 90, 'messages', WRAPPED_MINIMUMS.chatPreferenceMessages, 'Messages', {
        qualifies: ({ scope, metrics }) => scope === 'combined' && dominantChatScope(metrics, 0.75) === scopeName,
        evidence: ({ metrics }) => [[label, metrics[metric], 'percent']],
    });
}

/** Selects a primary archetype and the strongest eligible trait from a different category. */
export function selectWrappedArchetypes(context) {
    const eligible = archetypes
        .filter(entry => (!entry.requiresChats || context.completeness.chatsComplete) && entry.eligible(context))
        .sort((left, right) => right.priority - left.priority || left.id.localeCompare(right.id, 'en'));
    const primary = eligible[0];
    if (!primary) return [];
    const secondary = eligible.find(entry => entry.trait !== primary.trait);
    return (secondary ? [primary, secondary] : [primary]).map(entry => ({
        id: entry.id, title: entry.title, icon: entry.icon, items: entry.evidence(context),
    }));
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
