import { selectStatsScope, statsRatio } from './account-stats-presentation.js';

const dayNumber = day => Date.parse(day) / 86400000;

/** Compare unrounded values, preserving competition ranks and all ties at the cutoff. */
export function rankStats(rows, score, limit = 3) {
    const sorted = rows.map(row => ({ ...row, amount: score(row) })).filter(row => row.amount > 0)
        .sort((a, b) => b.amount - a.amount || (a.character ?? '').localeCompare(b.character ?? '')
            || (a.persona ?? '').localeCompare(b.persona ?? '') || (a.chat ?? 0) - (b.chat ?? 0));
    let rank = 0;
    let position = 1;
    const result = [];
    for (const row of sorted) {
        if (row.amount !== result.at(-1)?.amount) rank = position;
        if (rank > limit) break;
        result.push({ ...row, rank });
        position += row.count ?? 1;
    }
    return result;
}

/** Derive calendar records from the original scope's unique, dated messages. */
function calendar(days, range, format, add) {
    const months = new Map();
    const weekdays = Array(7).fill(0);
    const averages = [{ days: 0, words: 0 }, { days: 0, words: 0 }];
    const dates = Object.keys(days).sort();
    let streak = 0;
    let longest = 0;
    let previous;
    let record = 0;
    let improvements = 0;
    let thousand = 0;
    let start = 0;
    let rolling = 0;
    let best = 0;
    let end;
    for (const date of dates) {
        const { messages, userMessages, userWords } = days[date];
        const weekday = new Date(date).getUTCDay();
        weekdays[weekday] += userMessages;
        const key = date.slice(0, 7);
        const month = months.get(key) ?? { messages: 0, userMessages: 0, userWords: 0 };
        month.messages += messages;
        month.userMessages += userMessages;
        month.userWords += userWords;
        months.set(key, month);
        if (!userMessages) continue;
        const average = averages[Number(weekday === 0 || weekday === 6)];
        average.days++;
        average.words += userWords;
        const n = dayNumber(date);
        streak = n === previous + 1 ? streak + 1 : 1;
        previous = n;
        longest = Math.max(longest, streak);
        if (userWords >= 1000) thousand++;
        if (userWords > record) {
            if (record) improvements++;
            record = userWords;
        }
        rolling += userWords;
        while (dayNumber(dates[start]) < n - 6) rolling -= days[dates[start++]].userWords;
        if (rolling > best) {
            best = rolling;
            end = date;
        }
    }
    const localized = options => new Intl.DateTimeFormat(format.locale, { ...options, timeZone: 'UTC' }).format;
    const weekdayName = localized({ weekday: 'long' });
    const monthName = localized({ year: 'numeric', month: 'long' });
    const week = weekdays.map((amount, i) => ({ label: weekdayName(new Date(Date.UTC(2023, 0, 1 + i))), amount }));
    const daily = dates.map(day => ({ label: format.range(day, day), ...days[day] }));
    const monthly = Array.from(months, ([key, values]) => ({ label: monthName(new Date(key + '-01')), ...values }));
    const by = (rows, key) => rankStats(rows, row => row[key], 1);
    add('Busiest weekday', by(week, 'amount'), true, 'User messages');
    add('Busiest day', by(daily, 'messages'), false, 'Messages');
    add('Busiest month', by(monthly, 'messages'), false, 'Messages');
    add('Most productive day', by(daily, 'userWords'), false, 'Your words');
    add('Most productive month', by(monthly, 'userWords'), false, 'Your words');
    // A window ending in the first week may extend past the start of a bounded report.
    if (end && (!range.startDate || dayNumber(range.endDate) - dayNumber(range.startDate) >= 6)) {
        const first = Math.max(dayNumber(end) - 6, dayNumber(range.startDate ?? '0001-01-01'));
        const date = n => new Date(n * 86400000).toISOString().slice(0, 10);
        add('Best seven days', [{ label: format.range(date(first), date(first + 6)), amount: best }], false, 'Your words');
    }
    add('Your writing', [
        { title: 'Longest writing streak', amount: longest },
        { title: 'Days with 1,000+ words', amount: thousand },
        { title: 'Daily records broken', amount: improvements },
        ...averages.map(({ words, days }, i) => ({ title: i ? 'Words per active weekend day' : 'Words per active weekday', amount: statsRatio(words, days) })),
    ].filter(row => row.amount));
    add('Average words per message', monthly.filter(row => row.userMessages).map(row => ({ label: row.label, amount: row.userWords / row.userMessages })));
}

/** Shared ranked sections for the dashboard, recap and privacy-filtered poster. */
export function statsRankings(report, scope, format) {
    const { characters, completeness, unattributed } = selectStatsScope(report, scope);
    const lists = [];
    if (!completeness.chatsComplete) return lists;
    let section = 'Characters';
    const add = (title, rows, share = false, unit = '') => {
        if (rows.length) lists.push({ section, title, rows, share, unit });
    };
    const cast = characters.map(item => ({ ...item[scope], character: item.id, individual: item.individual, group: item.group }));
    const rank = (title, score, unit, share = false) => add(title, rankStats(cast, score), share, unit);
    rank('The Co-Author', c => c.words, 'Total attributed words', true);
    rank('Many Stories', c => c.activeChats, 'Active chats', true);
    rank('The Conversation Partner', c => c.messages, 'Total attributed messages', true);
    rank('The Leading Role', c => c.characterWords, 'Character words');
    rank('The Chatterbox', c => c.characterMessages, 'Character messages');
    if (!unattributed.characterMessages) rank('The Monologuer', c => c.characterMessages >= 10 && c.characterWords / c.characterMessages, 'Average character message length');
    if (scope !== 'group') {
        rank('The Devoted', c => statsRatio(c.individual.userWords, report.totals.individual.userWords), '%');
        rank('The Muse', c => c.individual.userMessages >= 10 && c.individual.userWords / c.individual.userMessages, 'Average user message length');
        rank('The Correspondent', c => c.userMessages, 'Attributed user messages');
        rank('The Duet Partner', c => c.individual.characterWords, 'Character words in individual chats');
    }
    rank('The Constant', c => c.activeDays, 'Active days');
    if (scope !== 'individual') {
        rank('The Ensemble Star', c => c.group.characterWords, 'Character words in group chats');
        rank('The Scene Stealer', c => statsRatio(c.group.characterWords, report.totals.group.characterWords), '%');
    }
    if (scope === 'combined') rank('The Crossover', c => c.group.messages && c.individual.characterWords, 'Character words in individual chats');
    const supporting = rankStats(cast, c => c.characterMessages, Infinity);
    let remaining = Math.ceil(supporting.reduce((sum, row) => sum + row.amount, 0) * 0.8);
    const last = supporting.findIndex(row => (remaining -= row.amount) <= 0);
    add('The Supporting Cast', supporting.slice(0, last + 1), false, '80% of attributed replies');

    const data = report.records?.[scope];
    if (!data) return lists;
    section = 'Personas';
    const people = data.personas.filter(person => person.chats > 0).map(person => ({ ...person, persona: person.id }));
    const pairs = data.personas.flatMap(p => Object.entries(p.pairs).map(([character, pair]) => ({ persona: p.id, character, ...pair })));
    if (people.length >= 3) {
        add('Pairings by words', rankStats(pairs, p => p.words), true);
        add('Pairings by messages', rankStats(pairs, p => p.messages), true);
    }
    add('Most-used persona', rankStats(people, p => p.messages, 1), true);
    if (people.length) add('Personas', [{ title: 'Personas', amount: people.length }]);
    const identified = people.reduce((sum, p) => sum + p.messages, 0);
    for (const [title, key] of [['Messages', 'messages'], ['Words', 'words'], ['Active days', 'days'], ['Active chats', 'chats']]) {
        add(title, rankStats(people, p => p[key]));
    }
    add('Average words per message', rankStats(people, p => p.messages >= 10 && p.words / p.messages));
    add('Participating characters', rankStats(people, p => Object.values(p.pairs).filter(pair => pair.userMessages).length));
    add('Share of identified messages', rankStats(people, p => statsRatio(p.messages, identified)), false, '%');
    for (const [title, key] of [['Favorite character', 'persona'], ['Favorite persona', 'character']]) {
        const favorites = Object.values(Object.groupBy(pairs, pair => pair[key])).flatMap(group => rankStats(group, pair => pair.userMessages, 1));
        add(title, favorites, false, 'Attributed user messages');
    }

    section = 'Records';
    const chats = report.records.chats.filter(c => scope === 'combined' || c.type === scope);
    for (const [title, key] of [['Longest chats by messages', 'messages'], ['Longest chats by words', 'words'], ['Your biggest contribution', 'userWords']]) {
        add(title, rankStats(chats, c => c[key]), true, key === 'userWords' ? 'Your words' : '');
    }
    add('Longest-running chats', rankStats(chats, c => c.first && dayNumber(c.last) - dayNumber(c.first)), false, 'Days');
    add('Longest user messages', rankStats(data.user, m => m.words), false, 'Words');
    add('Longest character messages', rankStats(data.replies, m => m.words), false, 'Words');

    section = 'Activity';
    calendar(data.days, report.range, format, add);
    if (data.peak) {
        const clock = new Intl.DateTimeFormat(format.locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
        const time = minute => clock.format(new Date(minute * 60000));
        const { start, count } = data.peak;
        const period = ['Night', 'Morning', 'Afternoon', 'Evening'][Math.floor(((start + 90) % 1440) / 360)];
        add('Busiest three hours', [{ title: period, label: time(start) + ' – ' + time(start + 180), amount: count }], true, 'User messages');
    }
    if (data.favorite) add('Your most-used word', [{ label: data.favorite.word, amount: data.favorite.count }], true);
    add('AI model families', rankStats(Object.entries(data.models).map(([label, amount]) => ({ label, amount })), row => row.amount), true, 'Messages');
    return lists;
}
