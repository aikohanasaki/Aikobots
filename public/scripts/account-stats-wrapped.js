import { t, translate } from './i18n.js';
import { selectStatsScope, statsRatio } from './account-stats-presentation.js';
import { selectWrappedSlides } from './account-stats-wrapped-slides.js';
import { createWrappedPoster } from './account-stats-wrapped-poster.js';

const LAYOUTS = {
    'world-of-words': 'shelf',
    'building-your-worlds': 'shelf',
    'storytelling-equivalents': 'book-stack',
    'finding-your-voice': 'author',
    'concise-contributions': 'author',
    'detailed-contributions': 'author',
    'written-together': 'contribution',
    'provide-the-spark': 'contribution',
    'cast-of-characters': 'cast',
    'storytelling-milestones': 'milestone',
    'group-heavy': 'comparison',
    'individual-heavy': 'comparison',
    'balanced-chat-activity': 'comparison',
    'your-story-continues': 'finale',
};

function decorativeIcon(icon) {
    const glyph = document.createElement('i');
    glyph.className = `fa-solid ${icon}`;
    glyph.setAttribute('aria-hidden', 'true');
    return glyph;
}

/** Uses a bounded number of CSS shapes to represent a growing collection. */
function bookShelf(amount) {
    const shelf = document.createElement('div');
    shelf.className = 'wrapped-bookshelf';
    const size = Math.min(9, 2 + Math.floor(Math.log2(1 + amount)));
    for (let index = 0; index < size; index++) shelf.append(document.createElement('span'));
    return shelf;
}

function proportionalBar(proportion, className = 'wrapped-bar') {
    const track = document.createElement('span');
    track.className = className;
    track.setAttribute('aria-hidden', 'true');
    track.style.setProperty('--wrapped-fill', `${Math.min(1, Math.max(0, proportion)) * 100}%`);
    return track;
}

/** Runs a manually navigated Wrapped presentation over a pinned snapshot. */
export function createStatsWrapped(root, { format, characterPortrait, personaPortrait, shareIdentity, onReturn, onExit }) {
    const stage = root.querySelector('.wrapped-stage');
    const deck = root.querySelector('.wrapped-slide');
    const heading = deck.querySelector('.wrapped-headline');
    const icon = deck.querySelector('.wrapped-decoration');
    const art = deck.querySelector('.wrapped-art');
    const illustration = deck.querySelector('.wrapped-illustration');
    const description = deck.querySelector('.wrapped-description');
    const featured = deck.querySelector('.wrapped-featured');
    const values = deck.querySelector('.wrapped-values');
    const note = deck.querySelector('.wrapped-note');
    const archetypes = deck.querySelector('.wrapped-archetypes');
    const archetypeDetails = archetypes.querySelector('.wrapped-archetype-details');
    const summaryHighlights = deck.querySelector('.wrapped-summary-highlights');
    const caption = root.querySelector('.wrapped-selection');
    const incomplete = root.querySelector('.wrapped-incomplete');
    const progress = root.querySelector('progress');
    const position = root.querySelector('.wrapped-position');
    const jump = root.querySelector('.wrapped-jump');
    const previous = root.querySelector('.wrapped-previous');
    const next = root.querySelector('.wrapped-next');
    const finale = root.querySelector('.wrapped-finale');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let snapshot;
    let totals;
    let cast = [];
    let slides = [];
    let current = 0;
    let animation;
    let swipe;
    let exportUrl;

    /** Displays the registry's translated labels and keeps rounding at the display boundary. */
    function renderItems(items, comparisonTotal) {
        return items.map(([label, amount, unit]) => {
            const metric = document.createElement('div');
            const term = document.createElement('dt');
            const value = document.createElement('dd');
            term.textContent = translate(label);
            value.className = 'wrapped-value';
            value.textContent = unit === 'percent' ? format.percent(amount) : format.number(amount);
            if (comparisonTotal) value.append(proportionalBar(statsRatio(amount, comparisonTotal)));
            metric.append(term, value);
            return metric;
        });
    }

    function renderArchetype(entry, index) {
        const block = document.createElement('div');
        block.className = 'wrapped-archetype';
        const name = document.createElement('p');
        const title = translate(entry.title);
        name.append(decorativeIcon(entry.icon), ' ', index === 0 ? title : t`Secondary trait: ${title}`);
        const evidence = document.createElement('dl');
        evidence.className = 'wrapped-values';
        evidence.append(...renderItems(entry.items));
        block.append(name, evidence);
        return block;
    }

    /** Builds the artwork for the visible slide using the current theme and authorized portraits. */
    function renderArtwork(layout, slide) {
        illustration.replaceChildren();
        art.hidden = layout === 'spotlight';
        icon.className = `wrapped-decoration fa-solid ${slide.icon}`;
        switch (layout) {
            case 'shelf': {
                const [collection, equivalents] = slide.items;
                illustration.append(bookShelf(slide.id === 'world-of-words' ? equivalents[1] : collection[1]));
                break;
            }
            case 'book-stack':
                illustration.append(bookShelf(6));
                break;
            case 'author':
            case 'finale':
                illustration.append(personaPortrait());
                break;
            case 'contribution': {
                const portraits = document.createElement('div');
                portraits.className = 'wrapped-contribution-portraits';
                portraits.append(personaPortrait(), decorativeIcon('fa-masks-theater'));
                illustration.append(portraits, proportionalBar(statsRatio(totals.userWords, totals.words), 'wrapped-bar wrapped-contribution-bar'));
                break;
            }
            case 'cast':
                illustration.append(...cast.map(characterPortrait));
                break;
        }
    }

    /** Curates character and milestone highlights from the slides that made this deck. */
    function selectedHighlights() {
        const highlights = new Map();
        for (const slide of slides) {
            if (slide.awardIds?.length && !highlights.has(slide.featuredCharacterId)) {
                highlights.set(slide.featuredCharacterId, slide);
            }
        }
        const milestones = slides.flatMap(slide => slide.milestones ?? []).slice(0, 2);
        return { awards: [...highlights.values()].slice(0, 2), milestones };
    }

    function renderHighlights() {
        const { awards, milestones } = selectedHighlights();
        const groups = [
            [translate('Character highlights'), awards.map(slide => slide.characterName)],
            [translate('Milestones'), milestones.map(entry => t`${translate(entry.title)} · ${format.number(entry.threshold)}`)],
        ];
        const blocks = groups.filter(([, entries]) => entries.length).map(([label, entries]) => {
            const section = document.createElement('section');
            const title = document.createElement('h5');
            title.textContent = label;
            const list = document.createElement('ul');
            for (const entry of entries) {
                const item = document.createElement('li');
                item.textContent = entry;
                list.append(item);
            }
            section.append(title, list);
            return section;
        });
        summaryHighlights.replaceChildren(...blocks);
        summaryHighlights.hidden = !blocks.length;
    }

    function show(index) {
        const slide = slides[index];
        if (!slide) return;
        current = index;
        const layout = LAYOUTS[slide.id] ?? (slide.featuredCharacterId ? 'spotlight' : 'emblem');
        deck.dataset.slideId = slide.id;
        deck.dataset.layout = layout;
        deck.classList.toggle('wrapped-summary', layout === 'finale');
        heading.textContent = translate(slide.title);
        renderArtwork(layout, slide);
        description.hidden = !slide.description;
        description.textContent = slide.description ? translate(slide.description) : '';
        featured.replaceChildren();
        featured.hidden = !slide.featuredCharacterId;
        if (slide.featuredCharacterId) {
            const portrait = document.createElement('span');
            portrait.className = 'wrapped-character-portrait';
            const glyph = decorativeIcon(slide.icon);
            glyph.classList.add('wrapped-portrait-emblem');
            portrait.append(characterPortrait(slide.featuredCharacterId), glyph);
            const name = document.createElement('span');
            name.textContent = slide.characterName;
            featured.append(portrait, name);
        }
        values.replaceChildren(...renderItems(slide.items, layout === 'comparison' ? totals.words : 0));
        note.hidden = !slide.note;
        note.textContent = slide.note ? translate(slide.note) : '';
        archetypes.hidden = !slide.archetypes?.length;
        archetypeDetails.replaceChildren(...(slide.archetypes ?? []).map(renderArchetype));
        summaryHighlights.hidden = true;
        summaryHighlights.replaceChildren();
        if (layout === 'finale') renderHighlights();
        progress.max = slides.length;
        progress.value = index + 1;
        position.textContent = t`Slide ${format.number(index + 1)} of ${format.number(slides.length)}`;
        jump.selectedIndex = index;
        previous.disabled = index === 0;
        next.disabled = index === slides.length - 1;
        finale.hidden = slide.category !== 'closing';
        stage.scrollTop = 0;
        heading.focus({ preventScroll: true });
        animation?.cancel();
        if (!reducedMotion.matches) {
            animation = deck.animate([{ opacity: 0.84 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
        }
    }

    const poster = createWrappedPoster(root, async options => {
        const closing = slides[current];
        const primary = closing.archetypes?.[0];
        const { awards, milestones } = selectedHighlights();
        const rows = await Promise.all(awards.map(async slide => {
            const identity = options.characterName || options.characterImage
                ? await shareIdentity.character(slide.featuredCharacterId, options.characterName, options.characterImage)
                : {};
            return { label: translate('Character highlights'), title: translate(slide.title), icon: slide.icon, portraitType: 'characterImage', ...identity };
        }));
        for (const entry of milestones) {
            rows.push({
                label: translate('Milestones'), title: t`${translate(entry.title)} · ${format.number(entry.threshold)}`, icon: 'fa-star',
                note: entry.family === 'lorebooks' ? translate('This collection is independent of the selected date range and chat scope.') : '',
            });
        }
        if (options.personaName || options.personaImage) {
            const identity = shareIdentity.persona(options.personaName, options.personaImage);
            if (identity.name || identity.src) rows.push({ label: translate('Current persona'), icon: 'fa-feather', portraitType: 'personaImage', ...identity });
        }
        return {
            caption: caption.textContent,
            metrics: closing.items.map(([label, amount]) => [translate(label), format.number(amount)]),
            archetype: primary && { label: translate('Your Storytelling Archetype'), title: translate(primary.title), icon: primary.icon },
            rows, note: incomplete.hidden ? '' : incomplete.textContent,
        };
    });

    previous.addEventListener('click', () => show(current - 1));
    next.addEventListener('click', () => show(current + 1));
    root.querySelector('.wrapped-replay').addEventListener('click', () => show(0));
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
    jump.addEventListener('change', () => show(jump.selectedIndex));
    root.addEventListener('keydown', event => {
        if (event.target === jump || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            show(current + (event.key === 'ArrowLeft' ? -1 : 1));
        }
    });
    deck.addEventListener('pointerdown', event => {
        swipe = event.isPrimary && event.pointerType === 'touch'
            ? { id: event.pointerId, x: event.clientX, y: event.clientY }
            : null;
    });
    deck.addEventListener('pointercancel', () => { swipe = null; });
    deck.addEventListener('pointerup', event => {
        if (event.pointerId !== swipe?.id) return;
        const x = event.clientX - swipe.x;
        const y = event.clientY - swipe.y;
        swipe = null;
        if (Math.abs(x) >= 50 && Math.abs(x) > Math.abs(y) * 1.25) show(current + (x < 0 ? 1 : -1));
    });

    return {
        open(report, scope, scopeLabel) {
            snapshot = report;
            slides = selectWrappedSlides(report, scope);
            const selected = selectStatsScope(report, scope);
            totals = selected.totals;
            cast = slides.some(slide => slide.id === 'cast-of-characters')
                ? selected.characters
                    .filter(character => character[scope].messages > 0 || character[scope].activeChats > 0)
                    .sort((left, right) => right[scope].characterWords - left[scope].characterWords || left.id.localeCompare(right.id, 'en'))
                    .slice(0, 4).map(character => character.id)
                : [];
            jump.replaceChildren(...slides.map((slide, index) => new Option(t`${format.number(index + 1)} · ${translate(slide.title)}`, String(index))));
            const { startDate, endDate } = report.range;
            const range = startDate ? format.range(startDate, endDate) : translate('All time');
            caption.textContent = t`${range} · ${scopeLabel}`;
            incomplete.hidden = report.completeness.chatsComplete;
            root.hidden = false;
            show(0);
        },
        close() {
            poster.close();
            root.hidden = true;
            animation?.cancel();
            swipe = null;
            if (exportUrl) URL.revokeObjectURL(exportUrl);
            exportUrl = undefined;
            snapshot = undefined;
            totals = undefined;
            cast = [];
            slides = [];
            caption.textContent = '';
            featured.replaceChildren();
            values.replaceChildren();
            illustration.replaceChildren();
            archetypeDetails.replaceChildren();
            summaryHighlights.replaceChildren();
            jump.replaceChildren();
        },
    };
}
