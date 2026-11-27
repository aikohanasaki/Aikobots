import { deriveStatsMetrics, selectStatsScope, statsRatio } from './account-stats-presentation.js';
import { CONCISE_WORDS, DETAILED_WORDS, WRAPPED_MINIMUMS as MINIMUMS, dominantChatScope, selectWrappedArchetypes, selectWrappedMilestones } from './account-stats-wrapped-insights.js';
import { selectWrappedCandidates } from './account-stats-wrapped-selection.js';

const ALL_SCOPES = ['combined', 'individual', 'group'];
const DOMINANT_SHARE = 0.65;
const scopeAwards = {
    individual: { id: 'duet-partner', title: 'The Duet Partner', label: 'Character words in individual chats', icon: 'fa-user' },
    group: { id: 'ensemble-star', title: 'The Ensemble Star', label: 'Character words in group chats', icon: 'fa-users' },
};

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

function scopeComparison({ metrics }) {
    return {
        items: [
            ['Words in individual chats', metrics.individualWords],
            ['Words in group chats', metrics.groupWords],
        ],
        note: 'Activity can overlap between chat scopes.',
    };
}

function scopePreference(id, title, scopeName, icon, description) {
    return {
        id,
        category: 'adaptive',
        insightCategory: 'chat-scope-activity',
        position: 20,
        priority: 15,
        scopes: ['combined'],
        requiredMetrics: ['scopeWordLead'],
        minimums: { messages: MINIMUMS.chatPreferenceMessages },
        redundancyGroup: 'chat-scope-preference',
        requireCompleteChats: true,
        title,
        icon,
        eligible: ({ metrics }) => dominantChatScope(metrics, DOMINANT_SHARE) === scopeName,
        relevance: ({ metrics }) => Math.abs(metrics.scopeWordLead),
        render: context => ({ ...scopeComparison(context), description }),
    };
}

function writingStyle(id, title, description, eligible) {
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
            description,
        }),
    };
}

/** Combines scope awards when their winner already anchors this spotlight. */
function wordAwards(character, scopes) {
    return {
        awardIds: scopes.map(scope => scopeAwards[scope].id),
        items: scopes.map(scope => [scopeAwards[scope].label, character[scope].characterWords]),
    };
}

function scopeSpotlight(scopeName, position) {
    const award = scopeAwards[scopeName];
    return {
        id: award.id,
        category: 'adaptive',
        insightCategory: 'character-awards',
        position,
        priority: 17,
        scopes: ['combined'],
        requiredMetrics: ['characterWords'],
        requireCompleteChats: true,
        redundancyGroup: `character-output-ranking-${scopeName}`,
        title: award.title,
        icon: award.icon,
        eligible: ({ leader, scopeLeaders }) => {
            const winner = scopeLeaders[scopeName];
            return winner && winner.id !== leader?.id
                && (scopeName === 'group' || winner.id !== scopeLeaders.group?.id);
        },
        featuredCharacter: ({ scopeLeaders }) => scopeLeaders[scopeName].id,
        render: ({ scopeLeaders }) => {
            const winner = scopeLeaders[scopeName];
            const scopes = Object.keys(scopeAwards).filter(scope => scopeLeaders[scope]?.id === winner.id);
            return { characterName: winner.name, ...wordAwards(winner, scopes) };
        },
    };
}

function contributionSlide(id, title, isSpark) {
    return {
        id,
        category: 'adaptive',
        insightCategory: 'collaborative-writing',
        position: 32,
        priority: isSpark ? 17 : 11,
        scopes: ALL_SCOPES,
        requiredMetrics: ['userWordContribution', 'characterWordContribution', 'characterToUserWordRatio'],
        minimums: { userMessages: MINIMUMS.userStyleMessages, characterWords: 1 },
        requireCompleteChats: true,
        redundancyGroup: 'writing-contribution',
        title,
        icon: isSpark ? 'fa-bolt' : 'fa-pen-nib',
        eligible: ({ metrics }) => !isSpark || metrics.characterToUserWordRatio >= 8,
        render: ({ metrics }) => isSpark ? {
            items: [
                ['Character words per user word', metrics.characterToUserWordRatio],
                ['User-authored words', metrics.userWords],
            ],
            description: 'You provide the spark. Your characters bring the fireworks.',
        } : {
            items: [
                ['User share of words', metrics.userWordContribution, 'percent'],
                ['Character share of words', metrics.characterWordContribution, 'percent'],
            ],
        },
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
        render: ({ leader, scope, scopeLeaders }) => {
            if (scope !== 'combined') {
                return { title: scopeAwards[scope].title, icon: scopeAwards[scope].icon, characterName: leader.name, ...wordAwards(leader, [scope]) };
            }
            const matchingScopes = Object.keys(scopeAwards).filter(name => scopeLeaders[name]?.id === leader.id);
            const awards = wordAwards(leader, matchingScopes);
            return {
                characterName: leader.name,
                awardIds: ['leading-role', ...awards.awardIds],
                items: [['Character words', leader.combined.characterWords], ...awards.items],
            };
        },
    },
    scopeSpotlight('individual', 12),
    scopeSpotlight('group', 13),
    scopePreference('group-heavy', 'More words in group chats', 'group', 'fa-users', 'Three is a crowd worth writing about.'),
    scopePreference('individual-heavy', 'More words in individual chats', 'individual', 'fa-user', 'Some stories unfold one-on-one.'),
    {
        id: 'balanced-chat-activity',
        category: 'adaptive',
        insightCategory: 'chat-scope-activity',
        position: 20,
        priority: 14,
        scopes: ['combined'],
        requiredMetrics: ['groupWordProportion', 'individualWordProportion'],
        minimums: { messages: MINIMUMS.chatPreferenceMessages },
        redundancyGroup: 'chat-scope-preference',
        requireCompleteChats: true,
        title: 'The Best of Both Worlds',
        icon: 'fa-masks-theater',
        eligible: ({ metrics }) => metrics.groupWordProportion >= 0.25 && metrics.individualWordProportion >= 0.25
            && !dominantChatScope(metrics, DOMINANT_SHARE),
        render: scopeComparison,
    },
    writingStyle('concise-contributions', 'Concise contributions', 'A few words from you can set a scene in motion.',
        ({ metrics }) => metrics.averageUserMessageLength <= CONCISE_WORDS),
    writingStyle('detailed-contributions', 'Detailed contributions', 'You give your scenes room for detail.',
        ({ metrics }) => metrics.averageUserMessageLength >= DETAILED_WORDS),
    contributionSlide('written-together', 'Written Together', false),
    contributionSlide('provide-the-spark', 'You Provide the Spark', true),
    {
        id: 'finding-your-voice',
        category: 'adaptive',
        insightCategory: 'personal-writing',
        position: 34,
        priority: 11,
        scopes: ALL_SCOPES,
        requiredMetrics: ['personallyAuthoredNovels'],
        minimums: { userWords: 1_000, userMessages: MINIMUMS.userStyleMessages },
        requireCompleteChats: true,
        redundancyGroup: 'personal-word-equivalents',
        title: 'Finding Your Voice',
        icon: 'fa-feather',
        render: ({ metrics }) => ({
            items: [
                ['User-authored words', metrics.userWords],
                ['Personally authored novel equivalents', metrics.personallyAuthoredNovels],
            ],
            note: 'Novel equivalents use an estimated 80,000 words per novel.',
        }),
    },
    {
        id: 'storytelling-equivalents',
        category: 'adaptive',
        insightCategory: 'storytelling-comparisons',
        position: 36,
        priority: 13,
        scopes: ALL_SCOPES,
        requiredMetrics: ['readingMinutes', 'audiobookMinutes', 'printedPages', 'chapters'],
        minimums: { readingMinutes: 60 },
        requireCompleteChats: true,
        redundancyGroup: 'collaborative-word-equivalents',
        title: 'Quite the Reading Marathon',
        icon: 'fa-headphones',
        render: ({ metrics }) => ({
            items: [
                ['Estimated reading hours', metrics.readingMinutes / 60],
                ['Estimated audiobook hours', metrics.audiobookMinutes / 60],
                ['Printed page equivalents', metrics.printedPages],
                ['Chapter equivalents', metrics.chapters],
            ],
            note: 'These estimates describe the text length. Actual reading and play time vary.',
        }),
    },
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
            awardIds: ['monologuer'],
            items: [
                ['Average words per message', longestReply.average],
                ['Character messages', longestReply.character[scope].characterMessages],
            ],
            note: 'Only characters with enough retained replies are compared.',
        }),
    },
    {
        id: 'cast-of-characters',
        category: 'adaptive',
        insightCategory: 'character-cast',
        position: 45,
        priority: 12,
        scopes: ALL_SCOPES,
        requiredMetrics: ['participatingCharacters'],
        minimums: { participatingCharacters: 3 },
        requireCompleteChats: true,
        redundancyGroup: 'cast-size',
        title: 'Your Cast of Characters',
        icon: 'fa-masks-theater',
        render: ({ metrics }) => ({ items: [['Participating characters', metrics.participatingCharacters]] }),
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
        id: 'storytelling-milestones',
        category: 'adaptive',
        insightCategory: 'milestones',
        position: 55,
        priority: 16,
        scopes: ALL_SCOPES,
        requiredMetrics: [],
        redundancyGroup: 'storytelling-milestones',
        title: 'Look How Far You’ve Come',
        icon: 'fa-star',
        eligible: ({ milestones }) => milestones.length > 0,
        featuredCharacter: ({ milestones }) => milestones.find(entry => entry.characterId)?.characterId,
        render: ({ milestones, leader }) => ({
            milestones,
            characterName: milestones.some(entry => entry.characterId) ? leader.name : undefined,
            description: milestones.find(entry => entry.family === 'collaborative')?.title,
            items: milestones.map(entry => [entry.family === 'collaborative' ? 'Collaborative words' : entry.title, entry.threshold]),
            note: 'Milestones use the retained activity in this report.',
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
        minimums: { lorebookTotal: MINIMUMS.lorebooks },
        redundancyGroup: 'lorebook-inventory',
        title: 'Building your worlds',
        icon: 'fa-globe',
        eligible: ({ lorebooks }) => lorebooks.complete,
        render: ({ metrics, collectionMilestone }) => ({
            items: [
                ['Owned and co-owned lorebooks', metrics.lorebookTotal],
                ['Lorebook collection milestone', collectionMilestone.threshold],
            ],
            milestones: [collectionMilestone],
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
    const leaderFor = name => leadingCharacter(characters, name, report.unattributed[name].characterWords);
    const leader = completeness.chatsComplete ? leaderFor(scope) : null;
    const scopeLeaders = completeness.chatsComplete && scope === 'combined'
        ? { individual: leaderFor('individual'), group: leaderFor('group') }
        : {};
    const context = {
        scope,
        lorebooks,
        completeness,
        leader,
        scopeLeaders,
        metrics: {
            ...totals,
            ...deriveStatsMetrics(totals, report.totals),
            individualWords: report.totals.individual.words,
            groupWords: report.totals.group.words,
            scopeWordLead: statsRatio(report.totals.group.words - report.totals.individual.words, report.totals.combined.words),
            lorebookTotal: lorebooks.total,
            leaderWords: leader?.[scope].characterWords,
            participatingCharacters: characters.filter(character => character[scope].activeChats > 0 || character[scope].messages > 0).length,
        },
        longestReply: completeness.chatsComplete && !unattributed.characterMessages ? longestAverageReply(characters, scope) : null,
    };
    const milestones = selectWrappedMilestones(context);
    context.milestones = milestones.chat;
    context.collectionMilestone = milestones.collection;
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
        ...(slide.category === 'closing' ? { archetypes: selectWrappedArchetypes(context) } : {}),
        ...slide.render(context),
    }));
}
