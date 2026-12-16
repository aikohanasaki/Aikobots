import { characters, default_avatar, default_user_avatar, getThumbnailUrl } from '../script.js';
import { t, translate } from './i18n.js';
import { user_avatar } from './personas.js';
import { deriveStatsMetrics, getStatsPortrait, indexStatsCharacters, selectStatsScope } from './account-stats-presentation.js';

import { power_user } from './power-user.js';
import { statsRankings } from './account-stats-rankings.js';

const PAGE_SIZE = 24;

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function portrait(type, avatar, fallback) {
    const image = element('img', undefined, 'stats-avatar');
    const { src } = getStatsPortrait(type, avatar, getThumbnailUrl, fallback);
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => { image.src = fallback; }, { once: true });
    image.src = src;
    return image;
}

/** Uses the current persona as a representative portrait for account views. */
function personaPortrait() {
    return portrait('persona', user_avatar, default_user_avatar);
}

/** Renders name-value pairs as a definition list with optional emphasis and icons. */
function metrics(items, className = 'stats-metrics') {
    const list = element('dl', undefined, className);
    for (const [label, value, icon] of items) {
        const card = element('div', undefined, 'stats-card');
        const term = element('dt', label);
        if (icon) {
            const glyph = element('i', undefined, `fa-solid ${icon}`);
            glyph.setAttribute('aria-hidden', 'true');
            term.prepend(glyph, ' ');
        }
        card.append(term, element('dd', value));
        list.append(card);
    }
    return list;
}

function section(title, ...content) {
    const block = element('section', undefined, 'stats-section');
    block.append(element('h4', title), ...content);
    return block;
}

/** Render private word frequencies with visible counts and a bounded type scale. */
function wordCloud(words, count) {
    const cloud = element('ul', undefined, 'stats-word-cloud');
    const peak = Math.max(...words.map(item => item.count));
    for (const item of words) {
        const entry = element('li', item.word);
        entry.style.fontSize = (1 + 1.5 * Math.sqrt(item.count / peak)) + 'rem';
        entry.append(element('sup', ' ×' + count(item.count)));
        cloud.append(entry);
    }
    return section(translate('Your most-used words'), cloud);
}

/** Shows two independent scope counts side by side so overlap never implies a partition. */
function breakdown(individual, group, labels, number) {
    const table = element('table', undefined, 'stats-breakdown');
    const header = table.createTHead().insertRow();
    header.append(element('td'));
    for (const name of [translate('Individual chats'), translate('Group chats')]) {
        const cell = element('th', name);
        cell.scope = 'col';
        header.append(cell);
    }
    const body = table.createTBody();
    for (const [key, label] of labels) {
        const row = body.insertRow();
        const cell = element('th', label);
        cell.scope = 'row';
        row.append(cell, element('td', number(individual[key])), element('td', number(group[key])));
    }
    return table;
}

function bar(proportion) {
    const track = element('div', undefined, 'stats-bar');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span');
    fill.style.setProperty('--stats-fill', `${proportion * 100}%`);
    track.append(fill);
    return track;
}

/** Attaches dashboard controls to the current popup and renders only the active view. */
export function createStatsDashboard(root, format) {
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const panels = [...root.querySelectorAll('[role="tabpanel"]')];
    const overview = panels[0];
    const characterList = root.querySelector('.stats-character-list');
    const characterNote = root.querySelector('.stats-character-note');
    const sort = root.querySelector('.stats-character-sort');
    const more = root.querySelector('.stats-more');
    const lorebookPanel = panels[5];
    const collator = new Intl.Collator(format.locale);
    const count = value => value === null ? translate('Unavailable') : format.number(value);
    const percent = value => value === null ? translate('Unavailable') : format.percent(value);
    const inlineCount = (label, value) => t`${label}: ${count(value)}`;
    const core = [
        ['words', translate('Words'), 'fa-book-open'],
        ['messages', translate('Messages'), 'fa-comments'],
        ['activeChats', translate('Active chats'), 'fa-comment-dots'],
        ['activeDays', translate('Active days'), 'fa-calendar-days'],
    ];
    const sortLabels = Object.fromEntries([...sort.options].map(option => [option.value, option.textContent]));
    let snapshot;
    let scope;
    let activeTab = 0;
    let rows = [];
    let avatarIndex;
    let displayed = 0;

    /** Resolves a report ID through the authorized, locally loaded card index. */
    async function characterAvatar(id) {
        avatarIndex ??= indexStatsCharacters(characters).catch(() => new Map());
        return (await avatarIndex).get(id);
    }

    /** Shares the authorized portrait lookup across dashboard rows and Wrapped slides. */
    function characterPortrait(id) {
        const image = portrait('avatar', null, default_avatar);
        void characterAvatar(id).then(avatar => {
            if (avatar && image.isConnected) image.src = getThumbnailUrl('avatar', avatar);
        });
        return image;
    }

    function renderOverview() {
        const { totals } = selectStatsScope(snapshot, scope);
        const derived = deriveStatsMetrics(totals);
        const yourWriting = section(translate('Your writing'), metrics([
            [translate('Words'), count(totals.userWords)],
            [translate('Messages'), count(totals.userMessages)],
            [translate('Average words per message'), count(derived.averageUserMessageLength)],
            [translate('Share of words'), percent(derived.userWordContribution)],
        ]));
        yourWriting.querySelector('h4').prepend(personaPortrait());
        const characterWriting = section(translate('Character writing'), metrics([
            [translate('Words'), count(totals.characterWords)],
            [translate('Messages'), count(totals.characterMessages)],
            [translate('Average words per message'), count(derived.averageCharacterMessageLength)],
            [translate('Share of words'), percent(derived.characterWordContribution)],
        ]));
        const writing = section(translate('Collaborative writing'), yourWriting, characterWriting);
        writing.classList.add('stats-writing');
        const comparison = section(translate('Chat scope comparison'),
            breakdown(snapshot.totals.individual, snapshot.totals.group, core, count),
            element('p', translate('Activity can overlap between chat scopes.')));
        overview.replaceChildren(
            metrics(core.map(([key, label, icon]) => [label, count(totals[key]), icon]), 'stats-metrics stats-headlines'),
            writing,
            section(translate('Writing in perspective'), metrics([
                [translate('Collaborative novel equivalents'), count(derived.collaborativeNovels)],
                [translate('Words per active day'), count(derived.wordsPerActiveDay)],
            ]), element('p', translate('Novel equivalents use an estimated 80,000 words per novel.'))),
            comparison,
        );
    }

    function renderCharacterDetails(character, counts) {
        const derived = deriveStatsMetrics(counts);
        return [
            metrics([
                [translate('Attributed user words'), count(counts.userWords)],
                [translate('Attributed user messages'), count(counts.userMessages)],
                [translate('Character words'), count(counts.characterWords)],
                [translate('Character messages'), count(counts.characterMessages)],
                [translate('Total attributed words'), count(counts.words)],
                [translate('Total attributed messages'), count(counts.messages)],
                [translate('Average user message length'), count(derived.averageUserMessageLength)],
                [translate('Average character message length'), count(derived.averageCharacterMessageLength)],
                [translate('Active chats'), count(counts.activeChats)],
                [translate('Active days'), count(counts.activeDays)],
                [translate('Character novel equivalents'), count(derived.characterNovels)],
            ]),
            section(translate('Chat scope comparison'), breakdown(character.individual, character.group, core, count)),
        ];
    }

    /** Adds only the next page and looks up authorized portraits for its rows. */
    function appendCharacters() {
        const fragment = document.createDocumentFragment();
        const greatest = sort.value === 'name' ? 0 : rows[0]?.value;
        for (const { character, counts, value } of rows.slice(displayed, displayed + PAGE_SIZE)) {
            const details = element('details', undefined, 'stats-character-row');
            const summary = element('summary');
            const heading = element('span', character.name, 'stats-character-name');
            heading.prepend(characterPortrait(character.id));
            summary.append(heading);
            if (sort.value !== 'name') {
                if (sort.value !== 'activeChats' && sort.value !== 'activeDays') summary.append(element('span', inlineCount(sortLabels[sort.value], value)));
                if (greatest > 0 && value !== null) summary.append(bar(value / greatest));
            }
            summary.append(
                element('span', inlineCount(translate('Active chats'), counts.activeChats)),
                element('span', inlineCount(translate('Active days'), counts.activeDays)),
            );
            details.append(summary);
            details.addEventListener('toggle', () => {
                if (details.open && details.childElementCount === 1) {
                    const content = element('div', undefined, 'stats-character-details');
                    content.append(...renderCharacterDetails(character, counts));
                    details.append(content);
                }
            });
            fragment.append(details);
        }
        characterList.append(fragment);
        displayed += PAGE_SIZE;
        more.disabled = displayed >= rows.length;
        more.parentElement.hidden = more.disabled;
    }

    function renderCharacters() {
        const { characters: records, unattributed } = selectStatsScope(snapshot, scope);
        const key = sort.value;
        rows = records.flatMap(character => {
            const counts = character[scope];
            if (!counts.activeChats && !counts.messages) return [];
            const value = key === 'averageCharacterMessageLength' ? deriveStatsMetrics(counts).averageCharacterMessageLength : counts[key];
            return [{ character, counts, value }];
        });
        rows.sort((left, right) => {
            const ranking = key === 'name' ? 0 : (right.value ?? -1) - (left.value ?? -1);
            return ranking || collator.compare(left.character.name, right.character.name) || left.character.id.localeCompare(right.character.id);
        });
        const notes = [translate('Group-chat user messages count toward account totals and may have no character attribution.')];
        if (unattributed.characterMessages) {
            notes.push(t`Unattributed character messages: ${count(unattributed.characterMessages)}`);
            notes.push(t`Unattributed character words: ${count(unattributed.characterWords)}`);
        }
        if (!rows.length) notes.push(translate('No character activity in this scope.'));
        panels[1].querySelector('.stats-rankings')?.remove();
        panels[1].append(renderRankings('Characters'));
        characterNote.textContent = notes.join(' ');
        characterList.replaceChildren();
        displayed = 0;
        appendCharacters();
    }

    function renderLorebooks() {
        const { lorebooks } = snapshot;
        const content = metrics([
            [translate('Owned and co-owned lorebooks'), count(lorebooks.total), 'fa-book-bookmark'],
            [translate('Bound lorebooks'), count(lorebooks.bound)],
            [translate('Unbound lorebooks'), count(lorebooks.unbound)],
        ]);
        lorebookPanel.replaceChildren(
            section(translate('Current lorebook collection'), content,
                element('p', translate('This collection is independent of the selected date range and chat scope.'))),
        );
        if (lorebooks.complete && lorebooks.total) lorebookPanel.append(bar(lorebooks.bound / lorebooks.total));
    }

    let rankings;
    let personaIndex;
    let names;

    /** Resolve only identities already loaded for this account. */
    async function identity(type, id, showName, showImage) {
        let avatar;
        let name;
        if (type === 'persona') {
            personaIndex ??= indexStatsCharacters(Object.keys(power_user.personas).map(avatar => ({ avatar }))).catch(() => new Map());
            avatar = (await personaIndex).get(id);
            if (avatar) name = power_user.personas[avatar];
        } else {
            avatar = await characterAvatar(id);
            if (avatar) name = characters.find(card => card?.avatar === avatar)?.name;
        }
        return { name: showName && name || '', src: showImage && avatar ? getThumbnailUrl(type, avatar) : '' };
    }

    /** Format the same rows for both surfaces. Only explicitly shared identities enter a PNG. */
    function sections() {
        if (rankings) return rankings;
        names = new Map(snapshot.characters.map(({ id, name }) => [id, name]));
        const aliases = { persona: new Map(), avatar: new Map() };
        rankings = statsRankings(snapshot, scope, format);
        for (const list of rankings) {
            for (const row of list.rows) {
                row.people = [];
                for (const [type, id, title] of [['persona', row.persona, 'Persona'], ['avatar', row.character, 'Character']]) {
                    if (!id) continue;
                    const index = aliases[type];
                    if (!index.has(id)) index.set(id, translate(title) + ' ' + count(index.size + 1));
                    row.people.push({ type, id, alias: index.get(id) });
                }
                const date = row.day ?? row.first;
                row.detail = [row.title && translate(row.title), row.label, row.chat && translate('Chat') + ' ' + count(row.chat),
                    date && format.range(date, row.last ?? date), row.count > 1 && '×' + count(row.count)].filter(Boolean).join(' · ');
                row.value = list.unit === '%' ? percent(row.amount) : count(row.amount);
                if (['Busiest three hours', 'Busiest weekday', 'AI model families', 'Your biggest contribution'].includes(list.title)) {
                    row.value += ' ' + translate(list.unit);
                }
                if (list.title === 'Most-used persona') row.value += ' ' + translate('Messages') + ' · ' + count(row.words) + ' ' + translate('Words');
            }
        }
        return rankings;
    }

    /** Resolve opted-in images and names before drawing the preview. */
    async function posterRows(options) {
        const lists = sections().filter(list => list.share && (options.word || list.title !== 'Your most-used word'));
        const headings = { 'The Co-Author': 'Total attributed words', 'Many Stories': 'Active chats', 'The Conversation Partner': 'Total attributed messages' };
        return Promise.all(lists.flatMap(list => list.rows.map(async (row, i) => {
            const people = await Promise.all(row.people.map(async ({ type, id, alias }) => {
                const key = type === 'avatar' ? 'character' : 'persona';
                const name = options[key + 'Name'];
                const image = options[key + 'Image'];
                const item = name || image ? await identity(type, id, name, image) : {};
                return { name: item.name || alias, src: item.src, portraitType: key + 'Image' };
            }));
            return { heading: i ? '' : translate(headings[list.title] ?? list.title), rank: row.rank && count(row.rank), people,
                title: people.map(item => item.name).join(' × '), detail: row.detail, value: row.value,
                featured: list.title === 'Most-used persona' };
        })));
    }

    /** Render ranked cards with text labels even when portraits cannot be loaded. */
    function renderRankings(category) {
        const grid = element('div', undefined, 'stats-rankings');
        for (const list of sections().filter(list => list.section === category)) {
            if (list.title === 'Your most-used word' && snapshot.records[scope].topWords?.length) {
                grid.append(wordCloud(snapshot.records[scope].topWords, count));
                continue;
            }
            const card = section(translate(list.title));
            const detail = {
                'The Devoted': 'Share of your words in individual chats',
                'The Scene Stealer': 'Share of character words in groups',
                'Pairings by words': 'Individual chats only',
                'Pairings by messages': 'Individual chats only',
            }[list.title] ?? list.unit;
            if (detail && detail !== '%') card.append(element('small', translate(detail)));
            if (list.title === 'The Muse') {
                const average = deriveStatsMetrics(snapshot.totals.individual).averageUserMessageLength;
                card.append(element('p', translate('Individual chats') + ' · ' + count(average)));
            }
            for (const row of list.rows) {
                const line = element('div', undefined, 'stats-rank');
                if (row.rank) line.append(element('b', count(row.rank)));
                const label = element('span', undefined, 'stats-rank-label');
                for (const { id, type, alias } of row.people) {
                    if (type === 'avatar') {
                        label.append(characterPortrait(id), element('span', names.get(id) || alias));
                    } else {
                        const image = portrait('persona', null, default_user_avatar);
                        const name = element('span', alias);
                        label.append(image, name);
                        void identity(type, id, true, true).then(item => {
                            if (item.name) name.textContent = item.name;
                            if (item.src) image.src = item.src;
                        });
                    }
                }
                if (row.detail) label.append(element('span', row.detail));
                line.append(label, element('strong', row.value));
                if (row.rank) line.style.setProperty('--rank', (row.amount / list.rows[0].amount * 100) + '%');
                card.append(line);
            }
            grid.append(card);
        }
        return grid;
    }

    function renderPanel(index, category) {
        const content = renderRankings(category);
        panels[index].replaceChildren(content.childElementCount ? content : element('p', translate(snapshot.records ? 'No records for this selection.' : 'Generate a new report to see more records.')));
    }

    const render = [renderOverview, renderCharacters, () => renderPanel(2, 'Personas'),
        () => renderPanel(3, 'Records'), () => renderPanel(4, 'Activity'), renderLorebooks];
    function activate(index) {
        activeTab = index;
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
        render[index]();
    }
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => { if (index !== activeTab) activate(index); });
        tab.addEventListener('keydown', event => {
            const positions = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
            const next = positions[event.key];
            if (next === undefined) return;
            event.preventDefault();
            activate(next);
            tabs[next].focus();
        });
    });
    sort.addEventListener('change', renderCharacters);
    more.addEventListener('click', () => {
        const firstNew = characterList.childElementCount;
        appendCharacters();
        characterList.children[firstNew]?.querySelector('summary').focus();
    });

    return {
        renderRankings,
        posterRows,
        update(nextSnapshot, nextScope) {
            if (nextSnapshot === snapshot && nextScope === scope) return;
            const refresh = nextSnapshot !== snapshot || activeTab !== 5;
            rankings = undefined;
            names = undefined;
            personaIndex = undefined;
            panels[1].querySelector('.stats-rankings')?.remove();
            for (const panel of panels.slice(2, 5)) panel.replaceChildren();
            snapshot = nextSnapshot;
            scope = nextScope;
            root.hidden = !snapshot;
            if (!snapshot) {
                overview.replaceChildren();
                characterList.replaceChildren();
                characterNote.textContent = '';
                lorebookPanel.replaceChildren();
                rows = [];
                avatarIndex = undefined;
            } else if (refresh) {
                render[activeTab]();
            }
        },
    };
}
