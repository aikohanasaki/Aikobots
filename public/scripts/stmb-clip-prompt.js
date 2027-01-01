import { stableHashString } from './hashing.js';
import { readFormattedClip, renderClipFormat } from './stmb-clip-format-policy.js';
import { isClipEntryTitle } from './stmb-combine-clips-policy.js';
import { compiledSceneToText } from './stmb-core.js';

export function getClipHeadlineFromTitle(title) {
    const raw = String(title || '').trimEnd();
    if (!isClipEntryTitle(raw)) return raw.trim();
    return raw.slice(0, raw.length - '[STMB Clip]'.length).trim();
}

export function getEntryKeys(entry) {
    return Array.isArray(entry?.key) ? entry.key.map(key => String(key || '').trim()).filter(Boolean) : [];
}

export function stableHashTopicalSourceEntry(entry) {
    return stableHashString(JSON.stringify({
        uid: entry?.uid ?? null,
        id: entry?.id ?? null,
        title: entry?.comment ?? entry?.title ?? '',
        keys: getEntryKeys(entry),
        content: entry?.content ?? '',
    }));
}

export function snapshotTopicalSourceEntries(entries) {
    return (entries || []).map(entry => ({
        uid: entry?.uid ?? entry?.id ?? null,
        hash: stableHashTopicalSourceEntry(entry),
        title: String(entry?.comment ?? entry?.title ?? ''),
    }));
}

export function buildEntryDataWithTopicalMetadata(entry, metadata) {
    const data = entry?.data && typeof entry.data === 'object' && !Array.isArray(entry.data)
        ? structuredClone(entry.data)
        : {};
    data.extensions = data.extensions && typeof data.extensions === 'object' && !Array.isArray(data.extensions)
        ? data.extensions
        : {};
    data.extensions.aikobots = data.extensions.aikobots && typeof data.extensions.aikobots === 'object' && !Array.isArray(data.extensions.aikobots)
        ? data.extensions.aikobots
        : {};
    data.extensions.aikobots.topical_clip = metadata;
    return data;
}

export function formatSourceMemoriesForPrompt(entries) {
    return (entries || []).map((entry, index) => {
        const number = String(index + 1).padStart(3, '0');
        const title = String(entry?.comment || entry?.title || 'Untitled');
        const keys = getEntryKeys(entry).join(', ');
        const content = String(entry?.content || '').trim();
        return [
            `=== SOURCE MEMORY ${number} ===`,
            `UID: ${entry?.uid ?? entry?.id ?? ''}`,
            `Title: ${title}`,
            `Keywords: ${keys}`,
            'Content:',
            content,
            `=== END SOURCE MEMORY ${number} ===`,
        ].join('\n');
    }).join('\n\n');
}

export function extractClipInnerContent(entry) {
    const formatted = readFormattedClip(entry);
    if (formatted) return formatted.body.trim();
    const content = String(entry?.content || '');
    const headline = getClipHeadlineFromTitle(entry?.comment || '');
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    const startIndex = content.indexOf(startMarker);
    const endIndex = content.indexOf(endMarker);
    if (startIndex >= 0 && endIndex > startIndex) {
        return content.slice(startIndex + startMarker.length, endIndex).trim();
    }
    return stripWrapperMarkerLines(content);
}

export function renderTopicalClipPrompt({ mode, topic, keywords, sourceEntries, sourceMessages = null, existingClip, template }) {
    const replacements = {
        MODE: String(mode || ''),
        TOPIC: String(topic || ''),
        KEYWORDS: (keywords || []).join(', '),
        SOURCE_MEMORIES: formatSourceMemoriesForPrompt(sourceEntries),
        SOURCE_MESSAGES: sourceMessages ? compiledSceneToText(sourceMessages) : '',
        EXISTING_CLIP: String(existingClip || ''),
        EXISTING_ENTRY_CONTENT: String(existingClip || ''),
    };
    return String(template).replace(
        /\{\{(MODE|TOPIC|KEYWORDS|SOURCE_MEMORIES|SOURCE_MESSAGES|EXISTING_CLIP|EXISTING_ENTRY_CONTENT)\}\}/g,
        (_match, token) => replacements[token] ?? '',
    );
}

export function createTopicalClipRunMetadata({ topic, keywords, lorebookName, sourceSnapshot, messageSource = null }) {
    return {
        version: 2,
        topic,
        keywords,
        source_memory_book: lorebookName,
        last_successful_run_at: new Date().toISOString(),
        last_source_snapshot: sourceSnapshot,
        last_message_source: messageSource,
    };
}

export function stripLeadingBulletMarker(line) {
    return String(line || '').replace(/^\s*(?:[-*\u2022]\s+|\d+[.)]\s+)/, '');
}

export function formatClipBullet(text) {
    const lines = String(text || '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map(line => stripLeadingBulletMarker(line).trim())
        .filter(Boolean);

    if (lines.length === 0) {
        throw new Error('Selected text cannot be empty.');
    }

    const [first, ...rest] = lines;
    return [`- ${first}`, ...rest.map(line => `  ${line}`)].join('\n');
}

export function createClipEntryContent(headline, bulletText) {
    return `${makeClipStartMarker(headline)}\n\n${formatClipBullet(bulletText)}\n\n${makeClipEndMarker(headline)}`;
}

export function normalizeBulletForDuplicate(text) {
    return stripLeadingBulletMarker(String(text || ''))
        .trim()
        .replace(/\s+/g, ' ');
}

export function collectBulletBlocks(content) {
    const blocks = [];
    let current = null;
    const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n');

    for (const line of lines) {
        if (/^\s*-\s+/.test(line)) {
            if (current) blocks.push(current.join('\n'));
            current = [line];
        } else if (current && /^\s{2,}\S/.test(line)) {
            current.push(line);
        } else if (current) {
            blocks.push(current.join('\n'));
            current = null;
        }
    }

    if (current) blocks.push(current.join('\n'));
    return blocks;
}

export function hasDuplicateBullet(content, bulletText) {
    const target = normalizeBulletForDuplicate(bulletText);
    return collectBulletBlocks(content).some(block => normalizeBulletForDuplicate(block) === target);
}

export function appendBulletBeforeEndMarker(content, headline, bulletText) {
    const endMarker = makeClipEndMarker(headline);
    const endIndex = String(content || '').indexOf(endMarker);
    if (endIndex < 0) {
        throw new Error('Expected clip end marker was not found.');
    }

    const before = String(content || '').slice(0, endIndex).replace(/[ \t]*$/g, '');
    const after = String(content || '').slice(endIndex);
    const separator = before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    return `${before}${separator}${formatClipBullet(bulletText)}\n\n${after}`;
}

export function getWrapperMarkerHeadlines(content, kind) {
    const pattern = kind === 'end'
        ? /^=== END (.+) ===$/gm
        : /^=== (?!END )(.+) ===$/gm;
    return Array.from(String(content || '').matchAll(pattern), match => match[1]);
}

export function analyzeClipWrapper(content, headline) {
    const text = String(content || '');
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    const startIndex = text.indexOf(startMarker);
    const endIndex = text.indexOf(endMarker);
    const startHeadlines = getWrapperMarkerHeadlines(text, 'start');
    const endHeadlines = getWrapperMarkerHeadlines(text, 'end');

    if (startIndex >= 0 && endIndex > startIndex) return { type: 'valid' };
    if (startHeadlines.length > 1 || endHeadlines.length > 1) return { type: 'multiple' };
    if (startHeadlines.length === 1 && endHeadlines.length === 1) {
        return { type: 'mismatch', wrapperHeadline: startHeadlines[0], wrapperEndHeadline: endHeadlines[0] };
    }
    return { type: 'none' };
}

export function replaceSingleWrapperHeadline(content, fromHeadline, toHeadline, fromEndHeadline = fromHeadline) {
    return String(content || '')
        .replace(makeClipStartMarker(fromHeadline), makeClipStartMarker(toHeadline))
        .replace(makeClipEndMarker(fromEndHeadline), makeClipEndMarker(toHeadline));
}



export function convertExistingContentToWrappedContent(content, headline, bulletText) {
    const existing = String(content || '').trim();
    if (!existing) return createClipEntryContent(headline, bulletText);
    return `${makeClipStartMarker(headline)}\n\n${existing}\n\n${formatClipBullet(bulletText)}\n\n${makeClipEndMarker(headline)}`;
}

/** Preserve the existing Clip wrapper and format while adding a new bullet. */
export function appendClipBullet(entry, bulletText, headline) {
    const formatted = readFormattedClip(entry);
    if (formatted) return renderClipFormat(formatted.template, headline, `${formatted.body.trim()}\n\n${formatClipBullet(bulletText)}`.trim());
    const analysis = analyzeClipWrapper(entry.content || '', headline);
    if (analysis.type === 'valid') return appendBulletBeforeEndMarker(entry.content || '', headline, bulletText);
    if (analysis.type === 'multiple') return convertExistingContentToWrappedContent(stripWrapperMarkerLines(entry.content || ''), headline, bulletText);
    if (analysis.type === 'mismatch') {
        const repairedContent = replaceSingleWrapperHeadline(entry.content || '', analysis.wrapperHeadline, headline, analysis.wrapperEndHeadline);
        return appendBulletBeforeEndMarker(repairedContent, headline, bulletText);
    }
    return convertExistingContentToWrappedContent(entry.content || '', headline, bulletText);
}

export function buildCompactionPrompt(entry, entryKind, template) {
    const replacements = {
        ENTRY_CONTENT: String(entry?.content || ''),
        ENTRY_KIND: String(entryKind || ''),
        ENTRY_TITLE: String(entry?.comment || ''),
    };

    return String(template).replace(
        /\{\{(ENTRY_CONTENT|ENTRY_KIND|ENTRY_TITLE)\}\}/g,
        (_match, token) => replacements[token] ?? '',
    );
}


export function makeClipStartMarker(headline) {
    return `=== ${headline} ===`;
}

export function makeClipEndMarker(headline) {
    return `=== END ${headline} ===`;
}


export function stripWrapperMarkerLines(content) {
    return String(content || '')
        .replace(/^=== (?!END ).+ ===\s*$/gm, '')
        .replace(/^=== END .+ ===\s*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}


function stripTopicalClipDraftFence(body) {
    const raw = String(body || '').trim();
    const fullFence = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fullFence) return fullFence[1].trim();

    const jsonFence = raw.match(/```json\s*([\s\S]*?)\s*```/i);
    return jsonFence ? jsonFence[1].trim() : raw;
}

function extractTopicalClipDraftContent(body) {
    const raw = stripTopicalClipDraftFence(body);
    if (!raw) return '';

    try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.content === 'string') {
            return parsed.content.trim();
        }
    } catch {
        // Non-JSON drafts are expected; use the raw model text.
    }

    return raw;
}

export function normalizeTopicalClipDraftBody(body, headline) {
    const raw = extractTopicalClipDraftContent(body);
    if (!raw) return '';
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    const startIndex = raw.indexOf(startMarker);
    const endIndex = raw.indexOf(endMarker);
    if (startIndex >= 0 && endIndex > startIndex) {
        return raw.slice(startIndex + startMarker.length, endIndex).trim();
    }
    return stripWrapperMarkerLines(raw);
}
