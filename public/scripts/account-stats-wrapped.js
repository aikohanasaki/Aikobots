import { t, translate } from './i18n.js';
import { selectWrappedSlides } from './account-stats-wrapped-slides.js';

/** Runs a manually navigated Wrapped presentation over a pinned snapshot. */
export function createStatsWrapped(root, { format, characterPortrait, onReturn, onExit }) {
    const deck = root.querySelector('.wrapped-slide');
    const heading = deck.querySelector('.wrapped-headline');
    const icon = deck.querySelector('.wrapped-decoration');
    const featured = deck.querySelector('.wrapped-featured');
    const values = deck.querySelector('.wrapped-values');
    const note = deck.querySelector('.wrapped-note');
    const caption = root.querySelector('.wrapped-selection');
    const incomplete = root.querySelector('.wrapped-incomplete');
    const progress = root.querySelector('progress');
    const position = root.querySelector('.wrapped-position');
    const previous = root.querySelector('.wrapped-previous');
    const next = root.querySelector('.wrapped-next');
    const finale = root.querySelector('.wrapped-finale');
    let slides = [];
    let current = 0;

    function show(index) {
        const slide = slides[index];
        if (!slide) return;
        current = index;
        deck.dataset.slideId = slide.id;
        heading.textContent = translate(slide.title);
        icon.className = `wrapped-decoration fa-solid ${slide.icon}`;
        featured.replaceChildren();
        featured.hidden = !slide.featuredCharacterId;
        if (slide.featuredCharacterId) {
            featured.append(characterPortrait(slide.featuredCharacterId), document.createTextNode(slide.characterName));
        }
        values.replaceChildren();
        for (const [label, amount] of slide.items) {
            const metric = document.createElement('div');
            const term = document.createElement('dt');
            const value = document.createElement('dd');
            term.textContent = translate(label);
            value.className = 'wrapped-value';
            value.textContent = format.number(amount);
            metric.append(term, value);
            values.append(metric);
        }
        note.hidden = !slide.note;
        note.textContent = slide.note ? translate(slide.note) : '';
        progress.max = slides.length;
        progress.value = index + 1;
        position.textContent = t`Slide ${format.number(index + 1)} of ${format.number(slides.length)}`;
        previous.disabled = index === 0;
        next.disabled = index === slides.length - 1;
        finale.hidden = slide.category !== 'closing';
        heading.focus();
    }

    previous.addEventListener('click', () => show(current - 1));
    next.addEventListener('click', () => show(current + 1));
    root.querySelector('.wrapped-replay').addEventListener('click', () => show(0));
    root.querySelector('.wrapped-return').addEventListener('click', onReturn);
    root.querySelector('.wrapped-exit').addEventListener('click', onExit);
    root.addEventListener('keydown', event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            show(current + (event.key === 'ArrowLeft' ? -1 : 1));
        }
    });

    return {
        open(report, scope, scopeLabel) {
            slides = selectWrappedSlides(report, scope);
            const { startDate, endDate } = report.range;
            const range = startDate ? format.range(startDate, endDate) : translate('All time');
            caption.textContent = t`${range} · ${scopeLabel}`;
            incomplete.hidden = report.completeness.chatsComplete;
            root.hidden = false;
            show(0);
        },
        close() {
            root.hidden = true;
            slides = [];
            caption.textContent = '';
            featured.replaceChildren();
            values.replaceChildren();
        },
    };
}
