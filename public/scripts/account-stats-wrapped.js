import { t, translate } from './i18n.js';
import { deriveStatsMetrics } from './account-stats-presentation.js';
import { selectWrappedSlides } from './account-stats-wrapped-slides.js';
import { createWrappedPoster } from './account-stats-wrapped-poster.js';

function node(tag, text, className) {
    const item = document.createElement(tag);
    item.textContent = text;
    if (className) item.className = className;
    return item;
}

/** Present the saved scope as a continuous report with the original factual highlights. */
export function createStatsWrapped(root, { format, renderRankings, posterRows, onReturn, onExit }) {
    const stage = root.querySelector('.wrapped-stage');
    const caption = root.querySelector('.wrapped-selection');
    const incomplete = root.querySelector('.wrapped-incomplete');
    let snapshot;
    let selectedScope;
    let metrics;
    let exportUrl;
    const poster = createWrappedPoster(root, async options => ({
        caption: caption.textContent, metrics, rows: await posterRows(options),
        note: incomplete.hidden ? '' : incomplete.textContent,
    }));

    root.querySelector('.wrapped-return').addEventListener('click', onReturn);
    root.querySelector('.wrapped-exit').addEventListener('click', onExit);
    root.querySelector('.wrapped-export').addEventListener('click', () => {
        if (!snapshot) return;
        exportUrl ??= URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = exportUrl;
        link.download = 'aikobots-stats.json';
        root.append(link);
        link.click();
        link.remove();
    });
    return {
        matches: (report, scope) => report === snapshot && scope === selectedScope,
        open(report, scope, scopeLabel) {
            selectedScope = scope;
            snapshot = report;
            const totals = report.totals[scope];
            const { startDate, endDate } = report.range;
            const range = startDate ? format.range(startDate, endDate) : translate('All time');
            caption.textContent = t`${range} · ${scopeLabel}`;
            incomplete.hidden = report.completeness.chatsComplete && !report.unattributed[scope].characterMessages;
            incomplete.textContent = translate(report.completeness.chatsComplete ? 'Only identified replies are ranked.' : 'Chat statistics are incomplete.');
            metrics = [
                [translate('Collaborative words'), format.number(totals.words)],
                [translate('Collaborative novel equivalents'), format.number(deriveStatsMetrics(totals).collaborativeNovels)],
            ];
            const hero = node('div', '', 'wrapped-hero');
            const heading = node('h4', metrics[0][0]);
            heading.tabIndex = -1;
            const emblem = node('img', '', 'wrapped-emblem');
            emblem.src = 'img/okia.png';
            emblem.alt = '';
            hero.append(emblem, heading, node('strong', metrics[0][1], 'wrapped-value'),
                node('p', metrics[1].join(' · ')), node('small', translate('Novel equivalents use an estimated 80,000 words per novel.')));
            const nav = node('nav', '', 'wrapped-controls');
            stage.replaceChildren(hero, nav);
            function append(title, content) {
                if (!content.childElementCount) return;
                const label = node('h4', translate(title), 'wrapped-heading');
                label.tabIndex = -1;
                const button = node('button', label.textContent, 'menu_button');
                button.type = 'button';
                button.addEventListener('click', () => {
                    label.focus({ preventScroll: true });
                    label.scrollIntoView({ block: 'start' });
                });
                nav.append(button);
                stage.append(label, content);
            }
            for (const category of ['Characters', 'Personas', 'Records', 'Activity']) append(category, renderRankings(category));
            const highlights = node('div', '', 'stats-rankings');
            for (const fact of selectWrappedSlides(report, scope)) {
                if (fact.category === 'foundation' || (fact.featuredCharacterId && !fact.milestones)) continue;
                const card = node('section', '', 'stats-section');
                card.append(node('h5', translate(fact.title)));
                if (fact.characterName) card.append(node('p', fact.characterName));
                if (fact.description) card.append(node('p', translate(fact.description)));
                for (const [label, amount, unit] of fact.items) {
                    const line = node('div', '', 'stats-rank');
                    line.append(node('span', translate(label)), node('strong', unit === 'percent' ? format.percent(amount) : format.number(amount)));
                    card.append(line);
                }
                if (fact.note) card.append(node('small', translate(fact.note)));
                highlights.append(card);
            }
            append('Highlights', highlights);
            const top = node('button', translate('Back to top'), 'menu_button');
            top.type = 'button';
            top.addEventListener('click', () => { stage.scrollTop = 0; heading.focus({ preventScroll: true }); });
            stage.append(top);
            root.hidden = false;
            stage.scrollTop = 0;
            heading.focus({ preventScroll: true });
        },
        close() {
            poster.close();
            root.hidden = true;
            if (exportUrl) URL.revokeObjectURL(exportUrl);
            exportUrl = undefined;
            snapshot = undefined;
            metrics = undefined;
            caption.textContent = '';
            stage.replaceChildren();
        },
    };
}
