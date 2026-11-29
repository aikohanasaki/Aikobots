const ICON_FONT = '900 48px "Font Awesome 6 Free"';
const WIDTH = 1080;
const INSET = 64;

/** Decodes local artwork for drawing. Missing portraits leave their award intact. */
async function artwork(src) {
    if (!src) return null;
    const url = new URL(src, document.baseURI);
    if (url.origin !== location.origin) return null;
    const image = new Image();
    image.src = url.href;
    return image.decode().then(() => image, () => null);
}

/** Paints display fields only. Measure each row before committing the canvas height. */
function paintPoster(data, preview, headerImage, hasIcons, portraitLabels) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    const ctx = canvas.getContext('2d', { alpha: false });
    const theme = getComputedStyle(preview.parentElement);
    const paper = theme.backgroundColor;
    const ink = theme.color;
    const accent = getComputedStyle(preview).color;
    const family = theme.fontFamily || 'system-ui';
    const commands = [];
    const description = ['Aikobots Wrapped'];
    const measure = new Intl.Segmenter(document.documentElement.lang || undefined, { granularity: 'word' });

    function text(value, x, y, size, weight, width, color = ink, wrap = true) {
        if (!value) return y;
        const font = `${weight} ${size}px ${family}`;
        ctx.font = font;
        const lines = [];
        let line = '';
        if (wrap) {
            for (const { segment } of measure.segment(value)) {
                if (line.trim() && ctx.measureText(line + segment).width > width) {
                    lines.push(line.trimEnd());
                    line = '';
                }
                line += line ? segment : segment.trimStart();
            }
        } else {
            line = value;
        }
        if (line) lines.push(line.trimEnd());
        description.push(value);
        for (const content of lines) {
            const top = y;
            commands.push(() => {
                ctx.font = font;
                ctx.fillStyle = color;
                ctx.fillText(content, x, top, width);
            });
            y += Math.ceil(size * 1.28);
        }
        return y;
    }

    function glyph(icon, x, y, size, color, opacity = 1) {
        if (!hasIcons) return;
        const probe = document.createElement('i');
        probe.className = `fa-solid ${icon}`;
        preview.append(probe);
        const content = getComputedStyle(probe, '::before').content;
        probe.remove();
        if (!/^["']/.test(content)) return;
        commands.push(() => {
            ctx.save();
            ctx.globalAlpha = opacity;
            ctx.font = `900 ${size}px "Font Awesome 6 Free"`;
            ctx.fillStyle = color;
            ctx.fillText(content.slice(1, -1), x, y);
            ctx.restore();
        });
    }

    function portrait(image, x, y, radius) {
        if (!image) return;
        commands.push(() => {
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, 2 * Math.PI);
            ctx.clip();
            const side = Math.min(image.naturalWidth, image.naturalHeight);
            ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
                side, side, x - radius, y - radius, radius * 2, radius * 2);
            ctx.restore();
        });
    }

    const width = WIDTH - INSET * 2;
    text('A I K O B O T S', INSET, 50, 30, 700, 640, accent);
    text('WRAPPED', INSET - 4, 92, 110, 900, 710);
    portrait(headerImage, 917, 138, 90);
    let y = text(data.caption, INSET, 259, 32, 600, width) + 32;
    const [[headline, number], ...support] = data.metrics;
    glyph('fa-book-open', 758, y - 10, 191, accent, 0.12);
    y = text(number, INSET - 6, y, 148, 900, width, ink, false);
    y = text(headline, INSET, y - 20, 48, 650, width, accent) + 42;
    if (data.archetype) {
        const top = y;
        let height;
        commands.push(() => {
            ctx.fillStyle = accent;
            ctx.fillRect(0, top, WIDTH, height);
        });
        glyph(data.archetype.icon, INSET, y + 36, 60, paper);
        y = text(data.archetype.label, 165, y + 22, 26, 650, width - 101, paper);
        y = text(data.archetype.title, 165, y, 53, 800, width - 101, paper) + 22;
        height = y - top;
        y += 38;
    }
    const metricIcons = ['fa-feather', 'fa-comments', 'fa-calendar-days'];
    y = Math.max(...support.map(([label, value], index) => {
        const x = INSET + index * 324;
        glyph(metricIcons[index], x, y, 39, accent);
        const bottom = text(value, x, y + 56, 56, 800, 294, ink, false);
        return text(label, x, bottom, 28, 550, 294);
    })) + 30;
    for (const row of data.rows) {
        if (!row.title && !row.name && !row.image) continue;
        const top = y;
        commands.push(() => {
            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.35;
            ctx.fillRect(INSET, top, width, 2);
            ctx.globalAlpha = 1;
        });
        glyph(row.icon, INSET, y + 36, 40, accent);
        const room = width - 80 - (row.image ? 110 : 0);
        portrait(row.image, WIDTH - INSET - 42, y + 67, 42);
        y = text(row.label, 144, y + 20, 24, 600, room, accent);
        y = text(row.title, 144, y, 39, 750, room);
        y = text(row.name, 144, y, 34, 650, room);
        y = text(row.note, 144, y, 27, 500, room);
        if (row.image) description.push(portraitLabels[row.portraitType]);
        y = Math.max(y + 20, top + (row.image ? 124 : 96));
    }
    y = text(data.note, INSET, y + 10, 28, 650, width);
    canvas.height = y + 44;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, WIDTH, canvas.height);
    const wash = ctx.createRadialGradient(917, 138, 90, 917, 138, 750);
    wash.addColorStop(0, accent);
    wash.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.19;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, WIDTH, canvas.height);
    ctx.strokeStyle = accent;
    for (const radius of [94, 102, 143, 194, 258, 330]) {
        ctx.globalAlpha = radius <= 102 ? 0.85 : 0.22;
        ctx.beginPath();
        ctx.arc(917, 138, radius, 0, 2 * Math.PI);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'top';
    for (const command of commands) command();
    return { canvas, description: description.join(' · ') };
}

/** Owns one local preview and its matching PNG until privacy changes or the dialog closes. */
export function createWrappedPoster(root, getDisplayData) {
    const dialog = root.querySelector('.wrapped-share');
    const open = root.querySelector('.wrapped-share-open');
    const save = dialog.querySelector('.wrapped-share-save');
    const preview = dialog.querySelector('.wrapped-share-preview');
    const error = dialog.querySelector('.wrapped-share-error');
    const controls = [...dialog.querySelectorAll('input[type="checkbox"]')];
    let revision = 0;
    let downloadUrl;

    function clear() {
        revision++;
        preview.replaceChildren();
        if (downloadUrl) URL.revokeObjectURL(downloadUrl);
        downloadUrl = undefined;
        save.disabled = true;
        error.hidden = true;
    }

    async function refresh() {
        clear();
        const version = revision;
        const options = Object.fromEntries(controls.map(input => [input.name, input.checked]));
        try {
            const [data, fonts] = await Promise.all([
                getDisplayData(options), document.fonts.load(ICON_FONT).catch(() => []),
            ]);
            if (version !== revision) return;
            const [persona, logo] = await Promise.all([
                artwork(data.personaSrc), artwork('img/okia.png'),
                ...data.rows.map(async row => { row.image = await artwork(row.src); }),
            ]);
            if (version !== revision) return;
            const labels = Object.fromEntries(controls.map(input => [input.name, input.labels[0].textContent.trim()]));
            const { canvas, description } = paintPoster(data, preview, persona ?? logo, fonts.length > 0, labels);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (version !== revision) return;
            if (!blob) throw new Error();
            downloadUrl = URL.createObjectURL(blob);
            const image = new Image(canvas.width, canvas.height);
            image.alt = persona ? `${labels.personaImage} · ${description}` : description;
            image.src = downloadUrl;
            await image.decode();
            if (version !== revision) return;
            preview.replaceChildren(image);
            save.disabled = false;
        } catch {
            if (version === revision) error.hidden = false;
        }
    }

    function close() {
        clear();
        controls.forEach(input => { input.checked = false; });
        if (dialog.open) {
            dialog.close();
            open.focus({ preventScroll: true });
        }
    }
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('change', refresh);
    dialog.querySelector('.wrapped-share-close').addEventListener('click', close);
    open.addEventListener('click', () => {
        dialog.showModal();
        void refresh();
    });
    save.addEventListener('click', () => {
        if (!downloadUrl) return;
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = 'aikobots-wrapped.png';
        dialog.append(link);
        link.click();
        link.remove();
    });
    return { close };
}
