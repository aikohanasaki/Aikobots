import { deriveStatsMetrics, selectStatsScope, statsRatio } from './account-stats-presentation.js';
import { selectWrappedCandidates } from './account-stats-wrapped-selection.js';

const ALL_SCOPES = ['combined', 'individual', 'group'];
const MINIMUMS = {
    characterMessages: 1,
    characterAverageMessages: 10,
    userStyleMessages: 20,
    chatPreferenceMessages: 100,
    activeDays: 3,
};
const CONCISE_WORDS = 20;
const DETAILED_WORDS = 60;
const DOMINANT_SHARE = 0.65;
const DOMINANT_MARGIN = 0.20;
const MIN_LOREBOOK_COLLECTION = 10;

/** Finds a unique leader whose rank would survive assigning every unattributed word to a rival. */
function leadingCharacter(characters, scope, unattributedWords) {
    let leader;
    let mostWords = 0;
    let runnerUpWords = 0;
    for (const character of characters) {
        const words = character[scope].characterWords;
        if (words > mostWords) {
            runnerUpWords = mostWords;
            mostWords = words;
            leader = character;
        } else {
            runnerUpWords = Math.max(runnerUpWords, words);
        }
    }
    return mostWords - runnerUpWords > unattributedWords ? leader : null;
}

/** Finds a unique highest average among characters with enough retained replies. */
function longestAverageReply(characters, scope) {
    let winner;
    let highest = 0;
    let qualifying = 0;
    for (const character of characters) {
        const counts = character[scope];
        if (counts.characterMessages < MINIMUMS.characterAverageMessages) continue;
        qualifying++;
        const average = statsRatio(counts.characterWords, counts.characterMessages);
        if (average > highest) {
            winner = { character, average };
            highest = average;
        } else if (average === highest) {
            winner = undefined;
        }
    }
    return qualifying >= 2 ? winner : null;
}

function scopePreference(id, title, scopeName, icon) {
    const scopeMetric = `${scopeName}WordProportion`;
    const otherName = scopeName === 'group' ? 'individual' : 'group';
    const advantage = ({ metrics }) => statsRatio(metrics[`${scopeName}Words`] - metrics[`${otherName}Words`], metrics.words);
    return {
        id,
        category: 'adaptive',
        insightCategory: 'chat-scope-activity',
        position: 20,
        priority: 15,
        scopes: ['combined'],
        requiredMetrics: [scopeMetric],
        minimums: { messages: MINIMUMS.chatPreferenceMessages },
        redundancyGroup: 'chat-scope-preference',
        requireCompleteChats: true,
        title,
        icon,
        eligible: context => context.metrics[scopeMetric] >= DOMINANT_SHARE && advantage(context) >= DOMINANT_MARGIN,
        relevance: advantage,
        render: ({ metrics }) => ({
            items: [
                ['Words in individual chats', metrics.individualWords],
                ['Words in group chats', metrics.groupWords],
            ],
            note: 'Activity can overlap between chat scopes.',
        }),
    };
}

function writingStyle(id, title, eligible) {
    return {
        id,
        category: 'adaptive',
        insightCategory: 'personal-writing',
        position: 30,
        priority: 12,
        scopes: ALL_SCOPES,
        requiredMetrics: ['averageUserMessageLength'],
        minimums: { userMessages: MINIMUMS.userStyleMessages },
        redundancyGroup: 'user-message-length',
        requireCompleteChats: true,
        title,
        icon: 'fa-feather',
        eligible,
        render: ({ metrics }) => ({
            items: [
                ['Average words per user message', metrics.averageUserMessageLength],
                ['User-authored words', metrics.userWords],
            ],
        }),
    };
}

const slides = [
    {
        id: 'world-of-words',
        category: 'foundation',
        position: 0,
        priority: 0,
        scopes: ALL_SCOPES,
        requiredMetrics: ['words', 'collaborativeNovels'],
        title: 'A World of Words',
        icon: 'fa-book-open',
        render: ({ metrics }) => ({
            items: [
                ['Collaborative words', metrics.words],
                ['Collaborative novel equivalents', metrics.collaborativeNovels],
            ],
            note: 'Novel equivalents use an estimated 80,000 words per novel.',
        }),
    },
    {
        id: 'leading-role',
        category: 'adaptive',
        insightCategory: 'character-awards',
        position: 10,
        priority: 20,
        scopes: ALL_SCOPES,
        requiredMetrics: ['characterWords'],
        requireCompleteChats: true,
        redundancyGroup: 'character-output-ranking',
        title: 'The Leading Role',
        icon: 'fa-crown',
        eligible: ({ leader, scope }) => leader?.[scope].characterMessages >= MINIMUMS.characterMessages,
        featuredCharacter: ({ leader }) => leader.id,
        render: ({ leader, scope }) => ({
            characterName: leader.name,
            items: [['Character words', leader[scope].characterWords]],
        }),
    },
    scopePreference('group-heavy', 'More words in group chats', 'group', 'fa-users'),
    scopePreference('individual-heavy', 'More words in individual chats', 'individual', 'fa-user'),
    writingStyle('concise-contributions', 'Concise contributions', ({ metrics }) => metrics.averageUserMessageLength <= CONCISE_WORDS),
    writingStyle('detailed-contributions', 'Detailed contributions', ({ metrics }) => metrics.averageUserMessageLength >= DETAILED_WORDS),
    {
        id: 'longest-average-reply',
        category: 'adaptive',
        insightCategory: 'character-awards',
        position: 40,
        priority: 10,
        scopes: ALL_SCOPES,
        requiredMetrics: ['characterWords'],
        requireCompleteChats: true,
        redundancyGroup: 'character-message-length',
        title: 'Longest replies on average',
        icon: 'fa-pen-nib',
        eligible: ({ longestReply }) => Boolean(longestReply),
        featuredCharacter: ({ longestReply }) => longestReply.character.id,
        render: ({ longestReply, scope }) => ({
            characterName: longestReply.character.name,
            items: [
                ['Average words per message', longestReply.average],
                ['Character messages', longestReply.character[scope].characterMessages],
            ],
            note: 'Only characters with enough retained replies are compared.',
        }),
    },
    {
        id: 'writing-rhythm',
        category: 'adaptive',
        insightCategory: 'activity-frequency',
        position: 50,
        priority: 8,
        scopes: ALL_SCOPES,
        requiredMetrics: ['wordsPerActiveDay'],
        minimums: { activeDays: MINIMUMS.activeDays },
        requireCompleteChats: true,
        redundancyGroup: 'activity-frequency',
        title: 'Writing rhythm',
        icon: 'fa-calendar-days',
        render: ({ metrics }) => ({
            items: [
                ['Active days', metrics.activeDays],
                ['Words per active day', metrics.wordsPerActiveDay],
            ],
        }),
    },
    {
        id: 'novel-length-milestone',
        category: 'adaptive',
        insightCategory: 'milestones',
        position: 55,
        priority: 16,
        scopes: ALL_SCOPES,
        requiredMetrics: ['collaborativeNovels'],
        requireCompleteChats: true,
        redundancyGroup: 'collaborative-word-equivalents',
        title: 'A novel’s worth of words',
        icon: 'fa-star',
        eligible: ({ metrics }) => metrics.collaborativeNovels >= 1,
        render: ({ metrics }) => ({
            items: [['Collaborative novel equivalents', metrics.collaborativeNovels]],
            note: 'Novel equivalents use an estimated 80,000 words per novel.',
        }),
    },
    {
        id: 'building-your-worlds',
        category: 'adaptive',
        insightCategory: 'worldbuilding',
        position: 58,
        priority: 8,
        scopes: ALL_SCOPES,
        requiredMetrics: ['lorebookTotal'],
        minimums: { lorebookTotal: MIN_LOREBOOK_COLLECTION },
        redundancyGroup: 'lorebook-inventory',
        title: 'Building your worlds',
        icon: 'fa-globe',
        eligible: ({ lorebooks }) => lorebooks.complete,
        render: ({ metrics }) => ({
            items: [['Owned and co-owned lorebooks', metrics.lorebookTotal]],
            note: 'This collection is independent of the selected date range and chat scope.',
        }),
    },
    {
        id: 'your-story-continues',
        category: 'closing',
        position: 60,
        priority: 0,
        scopes: ALL_SCOPES,
        requiredMetrics: ['words', 'userWords', 'messages', 'activeDays'],
        title: 'Your Story Continues',
        icon: 'fa-book-bookmark',
        render: ({ metrics }) => ({
            items: [
                ['Collaborative words', metrics.words],
                ['User-authored words', metrics.userWords],
                ['Messages', metrics.messages],
                ['Active days', metrics.activeDays],
            ],
        }),
    },
];

/** Evaluates eligibility and priority before preparing the selected slides for rendering. */
export function selectWrappedSlides(report, scope) {
    const { totals, characters, unattributed, completeness, lorebooks } = selectStatsScope(report, scope);
    const context = {
        scope,
        lorebooks,
        metrics: {
            ...totals,
            ...deriveStatsMetrics(totals, report.totals),
            individualWords: report.totals.individual.words,
            groupWords: report.totals.group.words,
            lorebookTotal: lorebooks.total,
        },
        leader: completeness.chatsComplete ? leadingCharacter(characters, scope, unattributed.characterWords) : null,
        longestReply: completeness.chatsComplete && !unattributed.characterMessages ? longestAverageReply(characters, scope) : null,
    };
    const candidates = slides
        .filter(slide => slide.scopes.includes(scope)
            && (!slide.requireCompleteChats || completeness.chatsComplete)
            && slide.requiredMetrics.every(metric => Number.isFinite(context.metrics[metric]))
            && Object.entries(slide.minimums ?? {}).every(([metric, minimum]) => context.metrics[metric] >= minimum)
            && (!slide.eligible || slide.eligible(context)))
        .map(slide => ({
            ...slide,
            priority: slide.priority + (slide.relevance?.(context) ?? 0),
            featuredCharacterId: slide.featuredCharacter?.(context),
        }));
    return selectWrappedCandidates(candidates).map(slide => ({
        id: slide.id,
        category: slide.category,
        title: slide.title,
        icon: slide.icon,
        featuredCharacterId: slide.featuredCharacterId,
        ...slide.render(context),
    }));
}
