import { characters, default_avatar, default_user_avatar, getThumbnailUrl, name1 } from '../script.js';
import { t, translate } from './i18n.js';
import { user_avatar } from './personas.js';
import { deriveStatsMetrics, getStatsPortrait, indexStatsCharacters, selectStatsScope } from './account-stats-presentation.js';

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
    const lorebookPanel = panels[2];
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

    const render = [renderOverview, renderCharacters, renderLorebooks];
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
        characterPortrait,
        personaPortrait,
        shareIdentity: {
            persona: (name, image) => ({
                name: name ? name1 : '',
                src: image ? getStatsPortrait('persona', user_avatar, getThumbnailUrl, default_user_avatar).src : '',
            }),
            async character(id, name, image) {
                const avatar = await characterAvatar(id);
                const card = avatar && characters.find(entry => entry?.avatar === avatar);
                return {
                    name: name && card ? card.name : '',
                    src: image && card ? getThumbnailUrl('avatar', avatar) : '',
                };
            },
        },
        update(nextSnapshot, nextScope) {
            if (nextSnapshot === snapshot && nextScope === scope) return;
            const refresh = nextSnapshot !== snapshot || activeTab !== 2;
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
