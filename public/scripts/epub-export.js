import { DOMPurify, css } from '../lib.js';

export const EPUB_DEFAULTS = {
    title: '{{chat}}', author: '{{user}} (Aikobots)', language: '',
    strategy: 'messages', messages: 100, words: 5000,
    speaker: true, timestamps: true, avatars: true, numbers: true, borders: true, css: '',
};

/** Normalize XML text without damaging supplementary Unicode characters. */
export function xmlText(value) {
    return Array.from(String(value ?? ''), char => {
        const code = char.codePointAt(0);
        if (code >= 0xd800 && code <= 0xdfff) return '\ufffd';
        return code === 9 || code === 10 || code === 13 || code >= 32 && code !== 0xfffe && code !== 0xffff ? char : '';
    }).join('');
}

/** Strip reasoning blocks, including incomplete or nested blocks. */
export function stripThinking(value) {
    let depth = 0;
    let offset = 0;
    let result = '';
    for (const match of String(value).matchAll(/<\/?think\b[^>]*(?:>|$)/gi)) {
        if (!depth) result += value.slice(offset, match.index);
        depth = match[0].startsWith('</') ? Math.max(0, depth - 1) : depth + 1;
        offset = match.index + match[0].length;
    }
    return result + (depth ? '' : value.slice(offset));
}

const tags = 'p br hr strong b em i u s del mark small div span blockquote pre code h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table thead tbody tfoot tr th td caption sub sup q ruby rt rp img'.split(' ');
const phrasing = new Set('span strong b em i u s del mark small code sub sup q ruby rt rp'.split(' '));
const blocks = new Set('p div blockquote pre h1 h2 h3 h4 h5 h6 ul ol dl table hr'.split(' '));

/** Reject styles that could reference resources outside the publication. */
export function validateEpubCss(value) {
    const parsed = css.parse(value);
    if (/\\|url\s*\(|@import|expression\s*\(|@font-face/i.test(value) || parsed.stylesheet?.parsingErrors?.length) {
        throw new Error('Invalid EPUB stylesheet');
    }
    return value;
}

/** Normalize supported HTML structures before copying them into XHTML. */
function repair(root) {
    for (const node of [...root.querySelectorAll('*')].reverse()) {
        const tag = node.localName;
        if ((phrasing.has(tag) || ['p','pre','h1','h2','h3','h4','h5','h6'].includes(tag)) && [...node.children].some(child => blocks.has(child.localName))) {
            node.replaceWith(...node.childNodes);
        } else if (tag === 'li' && !['ul', 'ol'].includes(node.parentElement?.localName)) {
            const list = node.ownerDocument.createElement('ul');
            node.before(list);
            list.append(node);
        } else if (['dt','dd'].includes(tag) && node.parentElement?.localName !== 'dl') {
            const block = node.ownerDocument.createElement('div');
            block.append(...node.childNodes);
            node.replaceWith(block);
        } else if (['td','th','tr','thead','tbody','tfoot','caption','rt','rp'].includes(tag)) {
            const allowed = { td:['tr'], th:['tr'], tr:['table','thead','tbody','tfoot'], thead:['table'], tbody:['table'], tfoot:['table'], caption:['table'], rt:['ruby'], rp:['ruby'] };
            if (!allowed[tag].includes(node.parentElement?.localName)) node.replaceWith(...node.childNodes);
        } else if (['ul','ol'].includes(tag)) {
            for (const child of [...node.childNodes]) {
                if (child.nodeType === 1 && child.localName === 'li' || !child.textContent.trim() && child.nodeType === 3) continue;
                const li = node.ownerDocument.createElement('li');
                child.before(li);
                li.append(child);
            }
        }
    }
    for (const row of root.querySelectorAll('tr')) {
        for (const child of [...row.childNodes]) {
            if (['td','th'].includes(child.localName) || child.nodeType === 3 && !child.textContent.trim()) continue;
            const cell = row.ownerDocument.createElement('td');
            child.before(cell);
            cell.append(child);
        }
    }
    // Tables with invalid section ordering or lists with incomplete term groups
    // can be flattened to flow content while preserving every readable cell.
    for (const node of root.querySelectorAll('table,dl')) {
        const children = [...node.children].map(child => child.localName);
        const valid = node.localName === 'table'
            ? /^(caption )?(thead )?(?:(tbody )+|(tr )+)(tfoot )?$/.test(children.map(tag => tag + ' ').join(''))
                && [...node.querySelectorAll('thead,tbody,tfoot')].every(section => section.children.length && [...section.children].every(child => child.localName === 'tr'))
                && [...node.querySelectorAll('tr')].every(row => row.children.length && [...row.children].every(cell => ['td','th'].includes(cell.localName)))
            : /^(?:(?:dt )+(?:dd )+)+$/.test(children.map(tag => tag + ' ').join(''));
        if (valid && ![...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim())) continue;
        const structural = node.localName === 'table' ? 'caption,thead,tbody,tfoot,tr,td,th' : 'dt,dd';
        for (const child of [...node.querySelectorAll(structural)].reverse()) {
            const block = node.ownerDocument.createElement('div');
            block.append(...child.childNodes);
            child.replaceWith(block);
        }
        const block = node.ownerDocument.createElement('div');
        block.append(...node.childNodes);
        node.replaceWith(block);
    }
    let paragraph = null;
    for (const child of [...root.childNodes]) {
        if (child.nodeType === 1 && blocks.has(child.localName)) {
            paragraph = null;
        } else if (child.nodeType === 1 || child.nodeType === 3) {
            if (!paragraph && child.nodeType === 3 && !child.textContent.trim()) continue;
            if (!paragraph) {
                paragraph = root.ownerDocument.createElement('p');
                child.before(paragraph);
            }
            paragraph.append(child);
        }
    }
}

/** Create a network-isolated document for visibility checks. */
async function visibilityDocument() {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.style.cssText = 'position:fixed;width:800px;height:600px;left:-10000px;top:0;visibility:hidden';
    frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><body></body>';
    await new Promise(resolve => { frame.onload = resolve; document.body.append(frame); });
    return frame;
}

async function messageBody(raw, format, frame, image) {
    const doc = frame.contentDocument;
    const host = doc.createElement('div');
    host.className = 'message-text';
    // Retain styles for display:none evaluation only. All resource loads are blocked.
    host.innerHTML = DOMPurify.sanitize(format(stripThinking(String(raw))), {
        FORCE_BODY: true, ADD_TAGS: ['style'], FORBID_TAGS: ['script','iframe','object','embed','svg','form','think'],
        FORBID_CONTENTS: ['script','iframe','object','embed','svg','think'],
    });
    doc.body.append(host);
    if (frame.contentWindow.getComputedStyle(host).display === 'none' || frame.contentWindow.getComputedStyle(doc.body).display === 'none') {
        host.remove();
        return document.createElement('div');
    }
    for (const node of [...host.querySelectorAll('*')]) {
        if (frame.contentWindow.getComputedStyle(node).display === 'none' && node.localName !== 'style') node.remove();
    }
    const clean = DOMPurify.sanitize(host.innerHTML, {
        ALLOWED_TAGS: tags, ALLOWED_ATTR: ['src','alt','colspan','rowspan','start','value','lang','dir'],
        ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, FORBID_CONTENTS: ['style','script','think','svg'],
        RETURN_DOM_FRAGMENT: true,
    });
    host.remove();
    for (const img of clean.querySelectorAll('img')) {
        const alt = xmlText(img.getAttribute('alt'));
        const resource = await image(img.getAttribute('src'));
        if (!resource) img.replaceWith(document.createTextNode(alt));
        else { img.setAttribute('src', '../' + resource); img.setAttribute('alt', alt); }
    }
    const root = document.createElement('div');
    root.append(clean);
    repair(root);
    return root;
}

const XHTML = 'http://www.w3.org/1999/xhtml';
const OPF = 'http://www.idpf.org/2007/opf';
const DC = 'http://purl.org/dc/elements/1.1/';
const EPUB = 'http://www.idpf.org/2007/ops';
function element(parent, tag, value, attrs = {}, ns = parent.namespaceURI) {
    const node = parent.ownerDocument.createElementNS(ns, tag);
    for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, xmlText(val));
    if (value != null) node.textContent = xmlText(value);
    parent.append(node);
    return node;
}
function xmlDocument(ns, root) { return document.implementation.createDocument(ns, root); }
function serialize(doc) {
    const result = new XMLSerializer().serializeToString(doc);
    if (new DOMParser().parseFromString(result, 'application/xml').querySelector('parsererror')) throw new Error('Invalid XML');
    return result;
}
function page(title, lang, stylesheet) {
    const doc = xmlDocument(XHTML, 'html');
    const root = doc.documentElement;
    root.setAttribute('lang', lang);
    root.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:lang', lang);
    const head = element(root, 'head');
    element(head, 'title', title);
    element(head, 'link', null, { rel:'stylesheet', href:stylesheet, type:'text/css' });
    return { doc, body:element(root, 'body') };
}
function copyBody(parent, source) {
    for (const child of source.childNodes) {
        if (child.nodeType === 3) parent.append(parent.ownerDocument.createTextNode(xmlText(child.textContent)));
        else if (child.nodeType === 1) {
            const tag = child.localName;
            const attrs = {};
            if (tag === 'img') {
                attrs.src = child.getAttribute('src');
                attrs.alt = child.getAttribute('alt') || '';
            }
            if (['td','th'].includes(tag)) {
                for (const name of ['colspan','rowspan']) {
                    const value = child.getAttribute(name);
                    if (value !== null && /^\d+$/.test(value) && Number(value) >= (name === 'colspan' ? 1 : 0) && Number(value) <= (name === 'colspan' ? 1000 : 65534)) attrs[name] = value;
                }
            }
            const integerAttr = tag === 'ol' ? 'start' : tag === 'li' ? 'value' : null;
            if (integerAttr && /^-?\d+$/.test(child.getAttribute(integerAttr))) attrs[integerAttr] = child.getAttribute(integerAttr);
            if (['ltr','rtl','auto'].includes(child.getAttribute('dir'))) attrs.dir = child.getAttribute('dir');
            try {
                if (child.hasAttribute('lang')) attrs.lang = Intl.getCanonicalLocales(child.getAttribute('lang'))[0];
            } catch { /* Invalid language metadata is omitted. */ }
            const node = element(parent, tag, null, attrs);
            copyBody(node, child);
        }
    }
}

/** Generate a self-contained EPUB from an already authorized chat snapshot. */
export async function generateEpub({ messages, settings, title, author, language, cover, boundaries = [], format, avatar, speaker = message => message.name || '', chapterLabel, prologue = 'Prologue', onStage = () => {}, progress = () => {} }) {
    onStage('css');
    const stylesheet = validateEpubCss(settings.css);
    onStage('library');
    if (!window.JSZip) await import(/* webpackIgnore: true */ '../lib/jszip.min.js');
    const zip = new window.JSZip();
    onStage('format');
    zip.file('mimetype', 'application/epub+zip', { compression:'STORE' });
    const manifest = [];
    const spine = [];
    function add(path, data, type, properties) {
        const id = properties === 'cover-image' ? 'cover' : 'item' + (manifest.length + 1);
        zip.file('EPUB/' + path, data, { createFolders:false });
        manifest.push({ id, href:path, 'media-type':type, ...(properties ? { properties } : {}) });
        return id;
    }
    const cache = new Map();
    async function image(src) {
        if (!src) return null;
        if (cache.has(src)) return cache.get(src);
        let resource = null;
        try {
            const url = new URL(src, location.href);
            const inline = /^data:image\/(png|jpeg|webp|gif);base64,/i.test(src);
            if (!inline && (url.origin !== location.origin || !/^\/(user\/images\/|characters\/|User%20Avatars\/|thumbnail(?:\?|$)|img\/)/i.test(url.pathname + url.search))) return null;
            const response = await fetch(url.href, { redirect:'error' });
            if (!response.ok) return null;
            const blob = await response.blob();
            if (!/^image\/(png|jpeg|webp|gif)$/i.test(blob.type)) return null;
            const bitmap = await createImageBitmap(blob);
            const canvas = document.createElement('canvas');
            const scale = Math.min(1, 1600 / bitmap.width, 2560 / bitmap.height);
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            bitmap.close();
            const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            resource = 'images/image-' + (cache.size + 1) + '.png';
            add(resource, await png.arrayBuffer(), 'image/png');
        } catch { /* Missing images use alt text. */ }
        cache.set(src, resource);
        return resource;
    }
    add('styles.css', 'body{line-height:1.5} img{max-width:100%;height:auto} .message{margin:1em 0} .message-metadata{margin-bottom:.5em} .message-avatar{width:3em;vertical-align:middle} .message-border{border:1px solid;padding:.6em} .epub-cover{text-align:center} pre{white-space:pre-wrap} table{max-width:100%}\n' + stylesheet, 'text/css');
    if (cover) {
        add('images/cover.png', await cover.arrayBuffer(), 'image/png', 'cover-image');
        const p = page(title, language, 'styles.css');
        element(p.body, 'img', null, { class:'epub-cover', src:'images/cover.png', alt:title });
        spine.push(add('cover.xhtml', serialize(p.doc), 'application/xhtml+xml'));
    }
    const titlePage = page(title, language, 'styles.css');
    element(titlePage.body, 'h1', title, { class:'epub-title' });
    if (author) element(titlePage.body, 'p', author, { class:'epub-author' });
    spine.push(add('title.xhtml', serialize(titlePage.doc), 'application/xhtml+xml'));
    const nav = page(title, language, 'styles.css');
    const navigation = element(nav.body, 'nav');
    navigation.setAttributeNS(EPUB, 'epub:type', 'toc');
    element(navigation, 'h1', title);
    const list = element(navigation, 'ol');
    const usedTitles = new Set();
    let chapter = null, count = 0, words = 0, ordinal = 0, part = 0, messageNumber = 0;
    let chapterTitle = '', size = 0;
    const segmenter = settings.strategy === 'words' ? new Intl.Segmenter(language, { granularity:'word' }) : null;
    function uniqueTitle(label) {
        let resolved = xmlText(label).trim().replace(/\s+/g,' ');
        if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(resolved)) resolved = chapterLabel(ordinal);
        const base = resolved;
        let suffix = 2;
        while (usedTitles.has(resolved)) resolved = base + ' (' + suffix++ + ')';
        usedTitles.add(resolved);
        return resolved;
    }
    function flush() {
        if (!chapter) return;
        spine.push(add('text/chapter-' + ordinal + '-' + part + '.xhtml', serialize(chapter.doc), 'application/xhtml+xml'));
        chapter = null;
    }
    function start(label, continuation = false) {
        if (!continuation) {
            ordinal++;
            chapterTitle = uniqueTitle(label);
            part = 0;
            count = words = 0;
        }
        part++;
        chapter = page(chapterTitle, language, '../styles.css');
        chapter.body.setAttribute('class','chapter');
        size = 0;
        if (!continuation) {
            element(chapter.body, 'h1', chapterTitle, { class:'chapter-title' });
            element(element(list,'li'), 'a', chapterTitle, { href:'text/chapter-' + ordinal + '-1.xhtml' });
        }
    }
    const frame = await visibilityDocument();
    try {
        let boundaryIndex = 0;
        let pendingBoundary = null;
        for (let i = 0; i < messages.length; i++) {
            const message = messages[i];
            while (boundaryIndex < boundaries.length && boundaries[boundaryIndex].index <= i) pendingBoundary = boundaries[boundaryIndex++];
            const body = await messageBody(message.extra?.display_text || message.mes || '', format, frame, image);
            if (!body.textContent.trim() && !body.querySelector('img')) continue;
            messageNumber++;
            const limit = settings.strategy === 'messages' ? count >= settings.messages : settings.strategy === 'words' && words >= settings.words;
            if (!chapter || limit || pendingBoundary) {
                flush();
                start(pendingBoundary ? pendingBoundary.title : !ordinal && boundaries.length ? prologue : '');
                for (const alias of pendingBoundary?.aliases || []) element(element(list,'li'), 'a', uniqueTitle(alias), { href:'text/chapter-' + ordinal + '-1.xhtml' });
                pendingBoundary = null;
            } else if ((count % 100 === 0 && count) || size > 250 * 1024) {
                flush(); start(chapterTitle, true);
            }
            const raw = String(message.extra?.display_text || message.mes || '');
            const block = element(chapter.body,'div',null,{ class:'message ' + (settings.borders ? 'message-border ' : '') + (raw.includes('[OOC:') || raw.includes('[Okia:') ? 'ooc-message' : message.is_system ? 'system-message' : message.is_user ? 'user-message' : 'character-message') });
            if (settings.speaker || settings.timestamps || settings.avatars || settings.numbers) {
                const meta = element(block,'div',null,{ class:'message-metadata' });
                if (settings.avatars) {
                    const resource = await image(avatar(message));
                    if (resource) element(meta,'img',null,{ class:'message-avatar',src:'../' + resource,alt:'' });
                }
                if (settings.speaker) element(meta,'strong',speaker(message),{ class:'message-speaker' });
                if (settings.numbers) element(meta,'span',' #' + messageNumber,{ class:'message-number' });
                if (settings.timestamps) element(meta,'div',message.send_date || '',{ class:'message-timestamp' });
            }
            copyBody(element(block,'div',null,{ class:'message-text' }),body);
            count++; size += body.innerHTML.length;
            if (segmenter) for (const word of segmenter.segment(body.textContent)) if (word.isWordLike) words++;
            if (i % 20 === 0) { progress(i, messages.length); await new Promise(resolve => setTimeout(resolve,0)); }
        }
        progress(messages.length,messages.length);
        if (!ordinal) element(element(list,'li'),'a',title,{ href:'title.xhtml' });
        flush();
    } finally { frame.remove(); }
    onStage('package');
    add('nav.xhtml',serialize(nav.doc),'application/xhtml+xml','nav');
    const packageDoc = xmlDocument(OPF,'package');
    const root = packageDoc.documentElement;
    root.setAttribute('version','3.0'); root.setAttribute('unique-identifier','book-id');
    const metadata = element(root,'metadata');
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    const uuid = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    element(metadata,'dc:identifier','urn:uuid:' + uuid,{ id:'book-id' },DC);
    element(metadata,'dc:title',title,{},DC);
    element(metadata,'dc:language',language,{},DC);
    if (author) element(metadata,'dc:creator',author,{},DC);
    element(metadata,'dc:publisher','Aikobots',{},DC);
    const modified = new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
    element(metadata,'dc:date',modified.slice(0,10),{},DC);
    element(metadata,'meta',modified,{ property:'dcterms:modified' });
    const manifestNode = element(root,'manifest');
    for (const item of manifest) element(manifestNode,'item',null,item);
    const spineNode = element(root,'spine');
    for (const id of spine) element(spineNode,'itemref',null,{ idref:id });
    zip.file('EPUB/content.opf',serialize(packageDoc),{ createFolders:false });
    const container = xmlDocument('urn:oasis:names:tc:opendocument:xmlns:container','container');
    container.documentElement.setAttribute('version','1.0');
    element(element(container.documentElement,'rootfiles'),'rootfile',null,{ 'full-path':'EPUB/content.opf','media-type':'application/oebps-package+xml' });
    zip.file('META-INF/container.xml',serialize(container),{ createFolders:false });
    return zip.generateAsync({ type:'blob',compression:'DEFLATE',mimeType:'application/epub+zip' });
}
