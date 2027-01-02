import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

import { chromium, firefox, webkit } from 'playwright';
import { migrateFromJsonlRecords } from '../src/sqlite-manager.js';
import { fingerprintLorebookEntry, verifySummarySourceFingerprints } from '../public/scripts/stmb-summary.js';
import { normalizeStmbSettings } from '../public/scripts/stmb-core.js';
import { resolveSystemChromiumPath } from '../scripts/browser-path.mjs';
import { buildFrontend, defaultOutputDirectory, hashDirectory } from '../scripts/frontend-build-lib.mjs';
import { testLayoutSizing } from './layout-sizing-smoke.mjs';
import { testChatExtractor } from './chat-extractor-smoke.mjs';
import { testStmbClipJobs } from './stmb-clip-jobs-smoke.mjs';
import { testManageChatsSorting } from './manage-chats-sort-smoke.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverStartAttempts = 3;
const browserName = process.env.FRONTEND_SMOKE_BROWSER || 'chromium';
const layoutsOnly = process.argv.includes('--layouts');
const accountStatsOnly = process.argv.includes('--account-stats');
const extensionsEnabled = process.env.FRONTEND_SMOKE_DISABLE_EXTENSIONS !== '1';
const browserType = { chromium, firefox, webkit }[browserName];
if (!browserType) {
    throw new Error(`Unsupported FRONTEND_SMOKE_BROWSER: ${browserName}`);
}
const browserPath = browserName === 'chromium' ? resolveSystemChromiumPath() : '';
const readWrappedFixture = async name => JSON.parse(await fs.readFile(path.join(projectRoot, 'tests', 'fixtures', `${name}.json`), 'utf8'));

/** Exercises the real report job, dashboard navigation and existing JSON download. */
async function testAccountStats(page, dataRoot) {
    for (const [name, message, messages] of [['Synthetic Alpha', 'Short reply', 1], ['Synthetic Zeta', 'This reply contains more words', 100]]) {
        const chatPath = path.join(dataRoot, 'default-user', 'chats', name);
        await fs.mkdir(chatPath, { recursive: true });
        await migrateFromJsonlRecords([
            { chat_metadata: {} },
            ...Array.from({ length: messages }, () => ({ mes: message, name, is_user: false, send_date: '2026-02-12T12:00:00Z' })),
        ].map(record => JSON.stringify(record)), path.join(chatPath, 'dashboard.sqlite'));
    }
    const drawer = page.locator('#user-settings-button .drawer-toggle');
    await drawer.click();
    await page.locator('#account_button').click();
    await page.locator('.userStatsButton').click();
    const popup = page.locator('dialog.popup').filter({ has: page.locator('.accountStatsForm') });
    await popup.locator('[name="rangePreset"]').selectOption('custom');
    await popup.locator('[name="startDate"]').fill('2026-01-01');
    await popup.locator('[name="endDate"]').fill('2026-11-26');
    const accepted = page.waitForResponse(response => response.url().endsWith('/api/stats/report') && response.status() === 202);
    await popup.getByRole('button', { name: 'Generate statistics report' }).click();
    await accepted;
    await popup.locator('.popup-button-ok').click();
    await page.getByText('Statistics report is ready. Click to download JSON.').waitFor({ timeout: 20_000 });
    await page.locator('.userStatsButton').click();
    await popup.getByRole('link', { name: 'Download statistics JSON' }).waitFor();
    try {
        await popup.getByRole('tab', { name: 'Overview' }).waitFor({ timeout: 8000 });
    } catch (error) {
        throw new Error(`Dashboard did not open. ${await popup.locator('.accountStatsSaved').textContent()}`, { cause: error });
    }
    assert.equal(await popup.getByRole('button', { name: 'Generate statistics report' }).isEnabled(), true, 'The default admin can generate another report immediately.');
    const report = await page.evaluate(async () => (await fetch('/api/stats/report/download')).json());
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.range.startDate, '2026-01-01');
    assert.equal(report.range.endDate, '2026-11-26');
    assert.deepEqual(await popup.locator('.stats-headlines dd').allTextContents(),
        ['words', 'messages', 'activeChats', 'activeDays'].map(key => String(report.totals.combined[key])));
    const requests = [];
    const wrappedActivity = [];
    let watchingWrapped = false;
    const observe = request => {
        const { pathname, origin } = new URL(request.url());
        if (pathname.startsWith('/api/stats/report')) requests.push(request.method());
        // The surrounding app can flush a pending settings save while the popup is open.
        const sameOrigin = origin === new URL(page.url()).origin;
        const backgroundSettingsSave = sameOrigin && pathname === '/api/settings/save';
        if (watchingWrapped && !backgroundSettingsSave && (['fetch', 'xhr'].includes(request.resourceType()) || !sameOrigin)) {
            wrappedActivity.push(pathname);
        }
    };
    page.on('request', observe);
    try {
        const overview = popup.getByRole('tab', { name: 'Overview' });
        const characters = popup.getByRole('tab', { name: 'Characters' });
        await overview.focus();
        await overview.press('ArrowRight');
        assert.equal(await characters.getAttribute('aria-selected'), 'true');
        const names = popup.locator('.stats-character-name');
        assert.deepEqual(await names.allTextContents(), ['Synthetic Zeta', 'Synthetic Alpha']);
        assert.equal(await names.first().locator('img').getAttribute('src'), 'img/ai4.png');
        await popup.locator('.stats-character-sort').selectOption('name');
        assert.deepEqual(await names.allTextContents(), ['Synthetic Alpha', 'Synthetic Zeta']);
        await popup.locator('.stats-character-row summary').first().click();
        await popup.locator('.stats-character-details').getByText('Total attributed messages', { exact: true }).waitFor();
        await popup.locator('[name="scope"]').selectOption('group');
        await popup.getByText('No character activity in this scope.').waitFor();
        await popup.getByRole('tab', { name: 'Lorebooks' }).click();
        await popup.getByText('Current lorebook collection', { exact: true }).waitFor();
        const collection = await popup.locator('#stats-lorebooks').textContent();
        await popup.locator('[name="scope"]').selectOption('individual');
        assert.equal(await popup.locator('#stats-lorebooks').textContent(), collection);
        const viewport = page.viewportSize();
        await page.setViewportSize({ width: 390, height: 740 });
        await overview.click();
        assert.equal(await popup.locator('.stats-dashboard').evaluate(node => node.scrollWidth <= node.clientWidth), true);
        const customStyle = await page.addStyleTag({ content: '.stats-dashboard { --stats-surface: rgb(36, 54, 72); }' });
        assert.equal(await popup.locator('.stats-headlines .stats-card').first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(36, 54, 72)');
        await customStyle.evaluate(node => node.remove());
        const entry = popup.getByRole('button', { name: 'Aikobots Wrapped' });
        const wrapped = popup.locator('.wrapped-container');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        watchingWrapped = true;
        await entry.click();
        await wrapped.locator('.wrapped-hero').waitFor();
        assert.match(await wrapped.locator('.wrapped-selection').textContent(), /Individual chats/);
        assert.equal(await wrapped.locator('.wrapped-value').textContent(), String(report.totals.individual.words));
        assert.equal(await wrapped.evaluate(node => node.scrollWidth <= node.clientWidth), true);
        await wrapped.getByRole('heading', { name: 'The Duet Partner' }).waitFor();
        assert.match(await wrapped.locator('.stats-rank-label').first().textContent(), /Synthetic Zeta/);
        assert.equal(await wrapped.locator('.stats-rank-label img').first().getAttribute('src'), 'img/ai4.png');
        await wrapped.getByRole('button', { name: 'Return to dashboard' }).click();
        assert.equal(await popup.locator('[name="scope"]').inputValue(), 'individual');
        assert.equal(await overview.getAttribute('aria-selected'), 'true');
        await popup.locator('[name="scope"]').selectOption('combined');
        await entry.click();
        await wrapped.getByRole('heading', { name: 'More words in individual chats' }).waitFor();
        await wrapped.getByRole('heading', { name: 'Look How Far You’ve Come' }).waitFor();
        const pendingDownload = page.waitForEvent('download');
        await wrapped.getByRole('button', { name: 'Download statistics JSON' }).click();
        const download = await pendingDownload;
        assert.equal(download.suggestedFilename(), 'aikobots-stats.json');
        assert.deepEqual(JSON.parse(await fs.readFile(await download.path(), 'utf8')), report);
        await wrapped.getByRole('button', { name: 'Return to dashboard' }).click();
        await popup.locator('[name="scope"]').selectOption('group');
        await entry.click();
        assert.equal(await wrapped.locator('.wrapped-value').textContent(), '0');
        await wrapped.locator('.wrapped-share-open').click();
        const emptyPoster = wrapped.locator('.wrapped-share-preview img');
        await emptyPoster.waitFor();
        assert.doesNotMatch(await emptyPoster.getAttribute('alt'), /Character highlights|Your Storytelling Archetype|Milestones/);
        await page.keyboard.press('Escape');
        await wrapped.getByRole('button', { name: 'Exit Wrapped' }).click();
        await popup.waitFor({ state: 'detached' });
        watchingWrapped = false;
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.setViewportSize(viewport);
        assert.deepEqual(requests, [], 'Dashboard and Wrapped controls should reuse the saved report.');
        assert.deepEqual(wrappedActivity, [], 'Wrapped should not fetch statistics, infer, or contact external services.');
    } finally {
        page.off('request', observe);
    }
    await page.locator('dialog.popup').filter({ has: page.locator('.userStatsButton') }).locator('.popup-button-ok').click();
    await drawer.click();
}

/** Checks the PNG produced by the real finale and all four independent privacy controls. */
async function testWrappedPoster(page, wrapped, report) {
    const opener = wrapped.locator('.wrapped-share-open');
    const dialog = wrapped.locator('.wrapped-share');
    const preview = dialog.locator('.wrapped-share-preview img');
    const inputs = dialog.getByRole('checkbox');
    const save = dialog.locator('.wrapped-share-save');
    let privateSummary;

    const writes = [];
    const observe = request => {
        const url = new URL(request.url());
        if (url.origin === new URL(page.url()).origin && url.pathname === '/api/active-session/heartbeat' && !request.postData()) return;
        // The app flushes pending settings independently of Wrapped (as in testAccountStats).
        if (url.origin === new URL(page.url()).origin && url.pathname === '/api/settings/save') {
            const body = request.postData() ?? '';
            if (!body.includes('image/png') && !body.includes('iVBORw0KGgo') && !body.includes(report.characters[0].id)) return;
        }
        if (request.method() !== 'GET' || url.origin !== new URL(page.url()).origin) writes.push(`${request.method()} ${url.pathname}`);
    };
    page.on('request', observe);
    try {
        await opener.click();
        assert.equal(await dialog.locator('input:checked').count(), 5);
        await preview.waitFor();
        assert.match(await preview.getAttribute('alt'), /wildflowers/);
        assert.doesNotMatch(await preview.getAttribute('alt'), /sunflowers/);
        await inputs.nth(4).uncheck();
        for (let mask = 0; mask < 16; mask++) {
            for (let bit = 0; bit < 4; bit++) await inputs.nth(bit).setChecked(Boolean(mask & (1 << bit)));
            await preview.waitFor();
            const summary = await preview.getAttribute('alt');
            if (mask === 0) {
                privateSummary = summary;
                assert.match(summary, /Pairings by words.*Pairings by messages.*Most-used persona.*Longest chats by messages.*Chat 5.*Longest chats by words.*Your biggest contribution.*Sunday.*Claude.*GPT.*Gemini/);
            }
            assert.ok(!report.characters.some(card => summary.includes(card.id) || summary.includes(card.name)));
            assert.equal(summary.includes('Private Persona'), Boolean(mask & 1));
            assert.equal(summary.includes('Ghost'), Boolean(mask & 4));
            assert.equal(summary.includes('Persona portraits'), Boolean(mask & 2));
            assert.equal(summary.includes('Character portraits'), Boolean(mask & 8));
            if (mask === 0 && process.env.WRAPPED_SMOKE_SCREENSHOTS) {
                const pathToSample = path.join(process.env.WRAPPED_SMOKE_SCREENSHOTS, 'wrapped-poster.png');
                const pending = page.waitForEvent('download');
                await save.click();
                await (await pending).saveAs(pathToSample);
            }
        }
        assert.doesNotMatch(await preview.getAttribute('alt'), /wildflowers/);
        await inputs.nth(4).check();
        await preview.waitFor();
        assert.match(await preview.getAttribute('alt'), /wildflowers/);
        const pending = page.waitForEvent('download');
        await save.click();
        const download = await pending;
        assert.equal(download.suggestedFilename(), 'aikobots-wrapped.png');
        const bytes = await fs.readFile(await download.path());
        assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
        assert.equal(bytes.readUInt32BE(16), 1080);
        assert.equal(bytes.readUInt32BE(20), await preview.evaluate(node => node.naturalHeight));
        const previewHash = await preview.evaluate(async img => {
            const bytes = await (await fetch(img.src)).arrayBuffer();
            return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
        });
        assert.deepEqual(previewHash, [...createHash('sha256').update(bytes).digest()]);
        await inputs.nth(4).uncheck();
        await page.keyboard.press('Escape');
        assert.equal(await opener.evaluate(node => node === document.activeElement), true);
        await opener.click();
        assert.equal(await dialog.locator('input:checked').count(), 5);
        for (const input of await inputs.all()) await input.uncheck();
        await preview.waitFor();
        assert.equal(await preview.getAttribute('alt'), privateSummary);
        // Hold an authorized portrait decode across an opt-out, then release it.
        await page.evaluate(() => {
            const decode = HTMLImageElement.prototype.decode;
            HTMLImageElement.prototype.decode = async function () {
                if (this.src.includes('file=Ghost.png')) {
                    HTMLImageElement.prototype.decode = decode;
                    await new Promise(resolve => { window.releasePosterDecode = resolve; });
                }
                return decode.call(this);
            };
        });
        await inputs.nth(3).check();
        await page.waitForFunction(() => Boolean(window.releasePosterDecode));
        assert.equal(await save.isDisabled(), true);
        await inputs.nth(3).uncheck();
        await preview.waitFor();
        const optedOut = await preview.elementHandle();
        assert.equal(await preview.getAttribute('alt'), privateSummary);
        await page.evaluate(() => window.releasePosterDecode());
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.ok(await optedOut.evaluate(node => node.isConnected));
        await dialog.locator('.wrapped-share-close').click();
        assert.deepEqual(writes, []);
    } finally {
        page.off('request', observe);
    }
}

/** Exercises the annual report with known snapshot data and a bundled character card. */
async function testWrappedPresentation(page) {
    const report = await readWrappedFixture('wrapped-synthetic-reference');
    const avatar = await page.evaluate(() => {
        const context = globalThis.SillyTavern.getContext();
        const avatar = 'wrapped-synthetic.png';
        context.powerUserSettings.personas[avatar] = 'Private Persona';
        return avatar;
    });
    const empty = { days: {}, models: {}, peak: null, favorite: null, personas: [], replies: [], user: [] };
    report.characters[0].id = createHash('sha256').update('Ghost.png').digest('hex');
    const character = report.characters[0].id;
    const chats = Array.from({ length: 5 }, (_, i) => ({
        chat: i + 1, character, type: 'individual', first: '2025-12-01', last: '2025-12-31',
        words: 777, messages: 80, userWords: 300,
    }));
    report.records = { chats, individual: empty, group: empty, combined: {
        ...empty, favorite: { word: 'wildflowers', count: 15 },
        topWords: [{ word: 'wildflowers', count: 15 }, { word: 'sunflowers', count: 3 },
            ...Array.from({ length: 38 }, (_, i) => ({ word: 'petal' + String.fromCodePoint(0x4e00 + i), count: 1 }))],
        days: { '2025-12-21': { messages: 80, userMessages: 35, userWords: 300 } },
        peak: { start: 1200, count: 20 }, models: { Claude: 33, GPT: 15, Gemini: 7 },
        personas: [avatar, 'extra-a', 'extra-b'].map((name, i) => ({
            id: createHash('sha256').update(name).digest('hex'), chats: 2, days: 3, messages: 30 - i, words: 300,
            pairs: { [character]: { words: 540, messages: 48, userMessages: 30 - i } },
        })),
    } };
    let downloads = 0;
    const status = {
        jobId: 'wrapped-visual-fixture',
        state: 'completed',
        nextEligibleAt: null,
        reportId: 'wrapped-visual-fixture',
        reportGeneratedAt: report.generatedAt,
    };
    const statusRoute = '**/api/stats/report/status';
    const downloadRoute = '**/api/stats/report/download';
    const personaRoute = '**/thumbnail?type=persona&file=wrapped-synthetic.png';
    await page.route(personaRoute, route => route.fulfill({ path: path.join(projectRoot, 'public/img/ai4.png') }));
    const portraitRoute = /\/thumbnail\?type=avatar&file=Ghost\.png&statsFixtureFailure=1$/u;
    await page.route(statusRoute, route => route.fulfill({ json: status }));
    await page.route(downloadRoute, route => {
        downloads++;
        return route.fulfill({ json: report });
    });
    const drawer = page.locator('#user-settings-button .drawer-toggle');
    const popup = page.locator('dialog.popup').filter({ has: page.locator('.accountStatsForm') });
    const wrapped = popup.locator('.wrapped-container');
    const deck = wrapped.locator('.wrapped-stage');
    const viewport = page.viewportSize();
    const screenshot = async name => {
        if (process.env.WRAPPED_SMOKE_SCREENSHOTS) {
            await wrapped.screenshot({ path: path.join(process.env.WRAPPED_SMOKE_SCREENSHOTS, `${name}.png`) });
        }
    };
    try {
        await drawer.click();
        await page.locator('#account_button').click();
        await page.locator('.userStatsButton').click();
        await popup.getByText(/^Saved report for All time/).waitFor();
        for (const [tab, title] of [['Personas', 'Pairings by words'], ['Records', 'Longest chats by messages'], ['Activity', 'Busiest weekday']]) {
            await popup.getByRole('tab', { name: tab }).click();
            await popup.getByRole('heading', { name: title }).waitFor();
        }
        assert.deepEqual((await popup.locator('.stats-word-cloud li').allTextContents()).slice(0, 2), ['wildflowers ×15', 'sunflowers ×3']);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await popup.getByRole('button', { name: 'Aikobots Wrapped' }).click();
        const shelf = deck.locator('.wrapped-hero');
        await shelf.waitFor();
        const sizes = await deck.locator('.stats-word-cloud li').evaluateAll(items => items.map(item => parseFloat(getComputedStyle(item).fontSize)));
        assert.equal(sizes.length, 40);
        assert.ok(sizes[0] > sizes[1]);
        const initialDownloads = downloads;
        assert.equal(await deck.evaluate(node => node.getAnimations().length), 0);
        const portrait = deck.locator('.stats-rank-label img').first();
        await page.waitForFunction(() => document.querySelector('.wrapped-stage .stats-rank-label img')?.getAttribute('src') === '/thumbnail?type=avatar&file=Ghost.png');
        assert.equal(await portrait.evaluate(img => img.decode().then(() => img.naturalWidth > 0)), true);
        await screenshot('wrapped-report-desktop');
        await page.route(portraitRoute, route => route.fulfill({ status: 404 }));
        try {
            const failedPortrait = page.waitForResponse(response => portraitRoute.test(response.url()) && response.status() === 404);
            await portrait.evaluate(img => { img.src += '&statsFixtureFailure=1'; });
            await failedPortrait;
            await page.waitForFunction(() => {
                const img = document.querySelector('.wrapped-stage .stats-rank-label img');
                return img?.getAttribute('src') === 'img/ai4.png' && img.complete && img.naturalWidth > 0;
            });
        } finally {
            await page.unroute(portraitRoute);
        }
        assert.match(await deck.textContent(), /Synthetic Ensemble/);
        await page.setViewportSize({ width: 390, height: 740 });
        await screenshot('wrapped-report-mobile');
        await testWrappedPoster(page, wrapped, report);
        assert.equal(await deck.evaluate(node => node.scrollWidth <= node.clientWidth), true);
        assert.equal(await wrapped.locator(':scope > .wrapped-controls').evaluate(node => {
            const controls = node.getBoundingClientRect();
            const scrollport = node.closest('.popup-body').getBoundingClientRect();
            const stage = node.previousElementSibling.getBoundingClientRect();
            return controls.top >= stage.bottom && controls.bottom <= scrollport.bottom + 1;
        }), true, 'Report controls should fit below the mobile report.');
        assert.ok(await wrapped.locator('.wrapped-stage').evaluate(node => {
            node.scrollTop = node.scrollHeight;
            return node.scrollTop;
        }) > 0);
        await wrapped.getByRole('button', { name: 'Back to top' }).click();
        assert.equal(await deck.evaluate(node => node.scrollTop), 0);
        const originalTheme = await page.locator('#themes').inputValue();
        const originalCss = await page.locator('#customCSS').inputValue();
        const applyTheme = theme => page.evaluate(value => globalThis.jQuery('#themes').val(value).trigger('change'), theme);
        await applyTheme('Dark Lite');
        assert.equal(await shelf.evaluate(node => getComputedStyle(node).borderBottomColor), 'rgb(225, 138, 36)');
        const baseFont = await deck.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
        await applyTheme('Synthetic Light');
        assert.equal(await shelf.evaluate(node => getComputedStyle(node).borderBottomColor), 'rgb(22, 66, 82)');
        assert.ok(await deck.evaluate(node => parseFloat(getComputedStyle(node).fontSize)) > baseFont);
        const applyCss = value => page.evaluate(css => globalThis.jQuery('#customCSS').val(css).trigger('input'), value);
        await applyCss(`${originalCss}\n.wrapped-container { --wrapped-accent: rgb(32, 67, 107); --wrapped-surface: transparent; font-family: Georgia, serif; }`);
        assert.equal(await shelf.evaluate(node => getComputedStyle(node).borderBottomColor), 'rgb(32, 67, 107)');
        assert.equal(await deck.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
        assert.match(await deck.evaluate(node => getComputedStyle(node).fontFamily), /Georgia/);
        assert.equal(await deck.evaluate(node => node.scrollWidth <= node.clientWidth), true);
        await wrapped.locator('.wrapped-share-open').click();
        await wrapped.locator('.wrapped-share-preview img').waitFor();
        assert.equal(await wrapped.locator('.wrapped-share').evaluate(node => node.scrollWidth <= node.clientWidth), true);
        await page.keyboard.press('Escape');
        await applyTheme(originalTheme);
        await applyCss(originalCss);
        assert.equal(downloads, initialDownloads);
        await wrapped.getByRole('button', { name: 'Exit Wrapped' }).click();
        await popup.waitFor({ state: 'detached' });

        const largeWords = 1_000_000_000_000;
        for (let index = 0; index < 64; index++) {
            const words = index === 0 ? largeWords : 1;
            const counts = { ...report.unattributed.combined, characterWords: words, words, characterMessages: 1, messages: 1, activeDays: 1, activeChats: 1 };
            report.characters.push({
                id: createHash('sha256').update(`extra-stats-${index}`).digest('hex'),
                name: `Synthetic extra ${index}`, combined: counts, group: counts, individual: report.unattributed.individual,
            });
            for (const scope of ['combined', 'group']) {
                const totals = report.totals[scope];
                totals.characterWords += words;
                totals.words += words;
                totals.characterMessages++;
                totals.messages++;
            }
        }
        report.generatedAt = '2026-01-02T00:00:00.000Z';
        report.completeness.chatsComplete = false;
        report.completeness.unreadableChats = 1;
        status.reportGeneratedAt = report.generatedAt;
        status.reportId = status.jobId = 'wrapped-large-fixture';
        await page.locator('.userStatsButton').click();
        const totalWords = new Intl.NumberFormat('en-US').format(report.totals.combined.words);
        await popup.getByRole('tabpanel').getByText(totalWords, { exact: true }).waitFor();
        await popup.getByRole('tab', { name: 'Characters' }).click();
        assert.equal(await popup.locator('.stats-character-row').count(), 24);
        await popup.getByRole('button', { name: 'Show more characters' }).click();
        assert.equal(await popup.locator('.stats-character-row').count(), 48);
        await popup.getByRole('button', { name: 'Aikobots Wrapped' }).click();
        await wrapped.locator('.wrapped-share-open').click();
        const largePoster = wrapped.locator('.wrapped-share-preview img');
        await largePoster.waitFor();
        assert.ok((await largePoster.getAttribute('alt')).includes(totalWords));
        assert.ok((await largePoster.getAttribute('alt')).includes('Chat statistics are incomplete.'));
        await page.keyboard.press('Escape');
        await wrapped.locator('.wrapped-return').click();
        await popup.locator('.popup-button-ok').click();
        await popup.waitFor({ state: 'detached' });
        await page.locator('dialog.popup').filter({ has: page.locator('.userStatsButton') }).locator('.popup-button-ok').click();
        await drawer.click();
    } finally {
        await page.unroute(personaRoute);
        await page.evaluate(name => { delete globalThis.SillyTavern.getContext().powerUserSettings.personas[name]; }, avatar);
        await page.unroute(statusRoute);
        await page.unroute(downloadRoute);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.setViewportSize(viewport);
    }
}

/** Opens Wrapped in locales with long controls and localized dates. */
async function testWrappedLocalization(page) {
    const report = await readWrappedFixture('wrapped-synthetic-reference');
    report.range.startDate = '2026-02-01';
    report.range.endDate = '2026-05-31';
    report.counting.undated = 'excluded';
    const statusRoute = '**/api/stats/report/status';
    const downloadRoute = '**/api/stats/report/download';
    await page.route(statusRoute, route => route.fulfill({ json: {
        jobId: 'wrapped-localized-fixture', state: 'completed', reportId: 'wrapped-localized-fixture',
        reportGeneratedAt: report.generatedAt, nextEligibleAt: null,
    } }));
    await page.route(downloadRoute, route => route.fulfill({ json: report }));
    try {
        await page.setViewportSize({ width: 390, height: 740 });
        for (const language of ['de-de', 'fr-fr', 'ja-jp', 'pt-pt', 'ru-ru']) {
            const locale = JSON.parse(await fs.readFile(path.join(projectRoot, 'public', 'locales', `${language}.json`), 'utf8'));
            await page.evaluate(value => localStorage.setItem('language', value), language);
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => Boolean(globalThis.SillyTavern?.getContext().SlashCommandParser.commands['stmb-highest']));
            await page.locator('#user-settings-button .drawer-toggle').click();
            await page.locator('#account_button').click();
            await page.locator('.userStatsButton').click();
            const popup = page.locator('dialog.popup').filter({ has: page.locator('.accountStatsForm') });
            const entry = popup.getByRole('button', { name: 'Aikobots Wrapped' });
            await entry.click();
            const wrapped = popup.locator('.wrapped-container');
            await wrapped.getByRole('heading', { name: locale['Collaborative words'] }).waitFor();
            const expected = await page.evaluate(localeName => ({
                words: new Intl.NumberFormat(localeName).format(952935),
                share: new Intl.NumberFormat(localeName, { style: 'percent', maximumFractionDigits: 1 }).format(739420 / 952935),
                dates: new Intl.DateTimeFormat(localeName, { dateStyle: 'medium', timeZone: 'UTC' }).formatRange(new Date('2026-02-01'), new Date('2026-05-31')),
            }), language);
            assert.equal(await wrapped.locator('.wrapped-value').first().textContent(), expected.words);
            assert.ok((await wrapped.locator('.wrapped-selection').textContent()).includes(expected.dates));
            await wrapped.locator('.wrapped-share-open').click();
            const poster = wrapped.locator('.wrapped-share-preview img');
            await poster.waitFor();
            assert.ok((await poster.getAttribute('alt')).includes(expected.dates));
            assert.ok((await poster.getAttribute('alt')).includes(locale['Collaborative words']));
            await page.keyboard.press('Escape');
            const longControl = wrapped.getByRole('button', { name: locale['Return to dashboard'] });
            assert.equal(await longControl.evaluate(node => node.scrollWidth <= node.clientWidth), true);
            await wrapped.getByRole('button', { name: locale['Exit Wrapped'] }).click();
            await popup.waitFor({ state: 'detached' });
        }
    } finally {
        await page.unroute(statusRoute);
        await page.unroute(downloadRoute);
    }
}

/** Exercises the shared parameters dialog and provider isolation using the production bundle. */
async function testAdditionalParameters(page) {
    const originalSource = await page.locator('#chat_completion_source').inputValue();
    const sources = await page.locator('#chat_completion_source option').evaluateAll(options => options.map(option => option.value));
    for (const source of sources) {
        await page.locator('#chat_completion_source').evaluate((select, value) => {
            globalThis.jQuery(select).val(value).trigger('change');
        }, source);
        assert.notEqual(await page.locator('#customize_additional_parameters').evaluate(button => getComputedStyle(button).display), 'none');
        await page.locator('#customize_additional_parameters').evaluate(button => button.click());
        const popup = page.locator('dialog.popup').filter({ has: page.locator('#custom_include_body') });
        await popup.waitFor({ state: 'visible' });
        assert.match(await popup.locator('[data-i18n="additional_parameters_notice"]').textContent(), /For advanced users/);
        assert.equal(await popup.locator('#custom_include_body').inputValue(), '');
        await popup.locator('#custom_include_body').fill(`example_provider: ${source}`);
        await popup.locator('.popup-button-ok').click();
        await popup.waitFor({ state: 'detached' });
    }
    for (const source of sources) {
        await page.locator('#chat_completion_source').evaluate((select, value) => {
            globalThis.jQuery(select).val(value).trigger('change');
        }, source);
        await page.locator('#customize_additional_parameters').evaluate(button => button.click());
        const popup = page.locator('dialog.popup').filter({ has: page.locator('#custom_include_body') });
        await popup.waitFor({ state: 'visible' });
        assert.equal(await popup.locator('#custom_include_body').inputValue(), `example_provider: ${source}`);
        await popup.locator('#custom_include_body').fill('');
        await popup.locator('.popup-button-ok').click();
        await popup.waitFor({ state: 'detached' });
    }
    await page.locator('#chat_completion_source').evaluate((select, value) => {
        globalThis.jQuery(select).val(value).trigger('change');
    }, originalSource);
}

/** Checks Z.AI discovery, model selection through slash commands, and the static fallback. */
async function testZaiModelDiscovery(page) {
    const statusRoute = '**/api/backends/chat-completions/status';
    const endpoints = [];
    let unavailable = false;
    await page.route(statusRoute, async route => {
        const { chat_completion_source, zai_endpoint } = route.request().postDataJSON();
        if (chat_completion_source !== 'zai') return route.continue();
        endpoints.push(zai_endpoint);
        const data = [{ id: 'glm-4.6' }, { id: `glm-test-${zai_endpoint}` }, { id: `glm-test-${zai_endpoint}-other` }];
        await route.fulfill({ json: unavailable ? { error: true, bypass: true, data: [] } : { data } });
    });
    try {
        const connectAndSelect = endpoint => page.evaluate(async endpoint => {
            const { commands } = globalThis.SillyTavern.getContext().SlashCommandParser;
            await commands['api-url'].callback({ quiet: 'true' }, endpoint);
            return await commands.model.callback({ quiet: 'true' }, `glm-test-${endpoint}`);
        }, endpoint);
        await page.evaluate(() => {
            globalThis.jQuery('#chat_completion_source').val('zai').trigger('change');
            globalThis.jQuery('#api_key_zai').val('synthetic-zai-key');
        });
        const select = page.locator('#model_zai_select');
        assert.equal(await connectAndSelect('common'), 'glm-test-common');
        assert.equal(await select.inputValue(), 'glm-test-common');
        assert.equal(await select.locator('option[value="glm-4.6"]').count(), 1);
        assert.equal(await connectAndSelect('coding'), 'glm-test-coding');
        assert.equal(await select.locator('option[value="glm-test-common-other"]').count(), 0);
        unavailable = true;
        await page.evaluate(() => { globalThis.jQuery('#api_button_openai').trigger('click'); });
        await select.locator('option[value="glm-test-coding-other"]').waitFor({ state: 'detached' });
        assert.equal(await select.inputValue(), 'glm-test-coding');
        assert.equal(await select.locator('option[value="glm-4.7"]').count(), 1);
        assert.deepEqual(endpoints, ['common', 'coding', 'coding']);
    } finally {
        await page.unroute(statusRoute);
    }
}

/** Verify legacy admission, navigation and recovery with a disposable account. */
async function testChatMigration(page, dataRoot, avatar) {
    const confirm = () => page.locator('dialog[open] .popup-button-ok').last().click();
    const folder = path.join(dataRoot, 'default-user', 'chats', path.basename(avatar, '.png'));
    await fs.mkdir(folder, { recursive: true });
    // JSONL-only histories require migration before editing, even when addressed without an extension.
    const legacyRecords = [
        { chat_metadata: {}, character_name: 'Revision Smoke', user_name: 'User' },
        { mes: 'Synthetic legacy message', name: 'Revision Smoke', is_user: false,
            extra: { display_text: 'old text', reasoning: 'original', reasoning_display_text: 'old reasoning' } },
    ];
    const legacyFile = path.join(folder, 'unmigrated.jsonl');
    const legacyContent = legacyRecords.map(record => JSON.stringify(record)).join('\n');
    await fs.writeFile(legacyFile, legacyContent);
    const groupFolder = path.join(dataRoot, 'default-user', 'group chats');
    await fs.mkdir(groupFolder, { recursive: true });
    const legacyGroupFile = path.join(groupFolder, 'unmigrated-group.jsonl');
    const legacyGroupContent = JSON.stringify(legacyRecords[1]);
    await fs.writeFile(legacyGroupFile, legacyGroupContent);
    const migrationChecks = await page.evaluate(async ({ avatar, legacyRecords }) => {
        const ctx = SillyTavern.getContext();
        const post = async (url, body) => {
            const response = await fetch(url, { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(body) });
            return { status: response.status, error: (await response.json()).error };
        };
        return Promise.all([
            post('/api/chats/get', { avatar_url: avatar, file_name: 'unmigrated', chunked: true, for_editing: true }),
            post('/api/chats/group/get', { id: 'unmigrated-group', chunked: true, for_editing: true, with_metadata: true }),
            post('/api/chats/save', { avatar_url: avatar, file_name: 'unmigrated', chat: legacyRecords, full_chat: true, saved_message_count: 1, base_revision: 0 }),
            post('/api/chats/group/save', { id: 'unmigrated-group', chat: legacyRecords.slice(1), full_chat: true, saved_message_count: 1, base_revision: 0 }),
        ]);
    }, { avatar, legacyRecords });
    for (const result of migrationChecks) assert.deepEqual(result, { status: 409, error: 'chat_migration_required' });
    assert.equal(await fs.readFile(legacyFile, 'utf8'), legacyContent);
    assert.equal(await fs.readFile(legacyGroupFile, 'utf8'), legacyGroupContent);
    const legacyReads = await page.evaluate(async avatar => {
        const ctx = SillyTavern.getContext();
        const post = async (url, body) => {
            const response = await fetch(url, { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(body) });
            return [response.status, (await response.json()).error];
        };
        return Promise.all([
            post('/api/chats/get', { avatar_url: avatar, file_name: 'unmigrated', chunked: true }),
            post('/api/chats/get', { avatar_url: avatar, file_name: 'unmigrated.jsonl', for_editing: true }),
            post('/api/chats/group/get', { id: 'unmigrated-group', chunked: true, with_metadata: true }),
            post('/api/chats/message-visibility', { avatar_url: avatar, file_name: 'unmigrated.jsonl', start: 0, base_revision: 0 }),
        ]);
    }, avatar);
    for (const result of legacyReads) assert.deepEqual(result, [409, 'chat_migration_required']);
    await assert.rejects(fs.access(path.join(folder, 'unmigrated.sqlite')), { code: 'ENOENT' });
    await assert.rejects(fs.access(path.join(groupFolder, 'unmigrated-group.sqlite')), { code: 'ENOENT' });
    const before = await page.evaluate(() => SillyTavern.getContext().getCurrentChatId());
    const openLegacy = () => page.evaluate(() => SillyTavern.getContext().openCharacterChat('unmigrated'));
    const cancelled = openLegacy();
    await page.locator('dialog[open] .popup-button-cancel').last().click();
    await cancelled;
    assert.equal(await page.evaluate(() => SillyTavern.getContext().getCurrentChatId()), before);
    assert.equal(await fs.readFile(legacyFile, 'utf8'), legacyContent);
    await page.locator('#top_chat_bar_chat_manager').evaluate(button => button.click());
    const migration = page.locator('#select_chat_div').getByRole('button', { name: 'Convert and open' });
    await migration.waitFor();
    assert.equal(await page.locator('#select_chat_div .select_chat_block_filename').filter({ hasText: 'unmigrated' }).count(), 0);
    await migration.click();
    await confirm();
    await page.waitForFunction(() => SillyTavern.getContext().getCurrentChatId() === 'unmigrated');
    await migration.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chat[0].mes), legacyRecords[1].mes);
    await fs.access(path.join(folder, 'unmigrated.sqlite'));
    await assert.rejects(fs.access(legacyFile), { code: 'ENOENT' });

    const restored = await page.evaluate(async avatar => {
        const ctx = SillyTavern.getContext();
        const post = (url, body) => fetch(url, { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(body) });
        const backups = await (await post('/api/backups/chat/list', { owner_key: avatar.replace(/\.png$/, '') })).json();
        const backup = backups.find(entry => entry.file_name.includes('_migration_'));
        const data = await (await post('/api/backups/chat/download', { name: backup.file_name })).blob();
        const form = new FormData();
        form.set('avatar', data, 'restored.jsonl');
        form.set('avatar_url', avatar);
        form.set('file_type', 'jsonl');
        form.set('character_name', 'Revision Smoke');
        const imported = await (await fetch('/api/chats/import', { method: 'POST', headers: ctx.getRequestHeaders({ omitContentType: true }), body: form })).json();
        const result = await (await post('/api/chats/get', { avatar_url: avatar, file_name: imported.fileNames[0], chunked: true })).json();
        return [result.storageMode, result.messages[0].mes, result.messages[0].aikobots_message_uuid === ctx.chat[0].aikobots_message_uuid];
    }, avatar);
    assert.deepEqual(restored, ['sqlite', legacyRecords[1].mes, true]);
    if (await page.locator('#select_chat_div').isVisible()) await page.keyboard.press('Escape');
    await page.route('**/api/translate/**', route => route.fulfill({ body: 'translated ' + route.request().postDataJSON().text }));
    const row = page.locator('#chat .mes[mesid="0"]');
    const click = selector => row.locator(selector).evaluate(element => element.click());
    const mode = value => page.evaluate(value => globalThis.jQuery('#translation_auto_mode').val(value).trigger('change'), value);
    const edit = async (reasoning, value, expected) => {
        const button = reasoning ? '.mes_reasoning_edit' : '.mes_edit';
        const field = reasoning ? '.reasoning_edit_textarea' : '#curEditTextarea';
        const key = reasoning ? 'reasoning_display_text' : 'display_text';
        await row.locator('.mes_reasoning_details').evaluate((element, open) => { element.open = open; }, reasoning);
        await click(button);
        await row.locator(field).fill(value);
        const update = page.waitForResponse(response => response.url().endsWith('/api/chats/message/update')
            && response.request().postDataJSON().message.extra?.[key] === expected);
        await click(button + '_done');
        assert.equal((await update).status(), 200);
        await row.locator(field).waitFor({ state: 'detached' });
        await page.waitForFunction(({ selector, text }) => document.querySelector(selector)?.textContent.trim() === text,
            { selector: '#chat .mes[mesid="0"] ' + (reasoning ? '.mes_reasoning' : '.mes_text'), text: expected ?? value });
    };
    const verify = async (text, reason) => {
        const extra = await page.evaluate(async avatar => {
            const ctx = SillyTavern.getContext();
            const response = await fetch('/api/chats/get', { method: 'POST', headers: ctx.getRequestHeaders(),
                body: JSON.stringify({ avatar_url: avatar, file_name: 'unmigrated', chunked: true }) });
            return (await response.json()).messages[0].extra;
        }, avatar);
        assert.equal(extra.display_text, text);
        assert.equal(extra.reasoning_display_text, reason);
    };
    await mode('both');
    await edit(false, 'edited', 'translated edited');
    await edit(true, 'changed', 'translated changed');
    await verify('translated edited', 'translated changed');
    await mode('none');
    await edit(false, 'plain', undefined);
    await edit(true, 'plain reasoning', undefined);
    await verify(undefined, undefined);
    await mode('both');
    await edit(true, 'restore', 'translated restore');
    await click('.mes_reasoning_delete');
    const deletion = page.waitForResponse(response => response.url().endsWith('/api/chats/message/update'));
    await confirm();
    assert.equal((await deletion).status(), 200);
    await verify(undefined, undefined);
    await mode('none');
    await page.unroute('**/api/translate/**');
}

/** Check welcome ordering when a scroll fires while the previous chat is being cleared. */
async function testChatClose(page) {
    await page.evaluate(async () => {
        const context = globalThis.SillyTavern.getContext();
        context.chat.push({ name: 'User', is_user: true, mes: 'Synthetic reply.' });
        await context.saveChat();
        await context.reloadCurrentChat();
    });
    assert.equal(await page.locator('#chat > .mes').count(), 2);
    const scrollOnClear = () => page.locator('#chat').evaluate(chat => {
        // Deliver the scroll caused by removing the messages while clearChat awaits prompt storage.
        const observer = new MutationObserver(() => {
            if (chat.childElementCount) return;
            observer.disconnect();
            chat.dispatchEvent(new Event('scroll'));
        });
        observer.observe(chat, { childList: true });
    });
    const checkWelcome = async () => {
        await page.locator('#chat > .welcomePanel').waitFor();
        await page.locator('#chat > .mes[mesid="0"]').waitFor();
        assert.deepEqual(await page.locator('#chat > .welcomePanel, #chat > .mes').evaluateAll(elements =>
            elements.map(element => element.getAttribute('mesid') ?? 'panel')), ['panel', '0']);
        await page.locator('#chat > .mes .character_catalog_button').waitFor();
    };

    await scrollOnClear();
    await page.locator('#top_chat_bar_close_chat').click();
    await checkWelcome();

    await page.locator('#chat .recentChat .characterName').filter({ hasText: 'Revision Smoke' }).click();
    await page.locator('#chat > .mes[mesid="1"]').waitFor();
    await page.evaluate(() => { globalThis.SillyTavern.getContext().powerUserSettings.delete_current_chat_to_welcome = true; });
    await scrollOnClear();
    await page.locator('#top_chat_bar_delete_chat').click();
    await page.locator('dialog[open] .popup-button-ok').last().click();
    await checkWelcome();
}

/** Exercises revision recovery through the real chat UI and synthetic persisted chats. */
async function testChatRevisionRecovery(page, dataRoot) {
    const avatar = await page.evaluate(async () => {
        const ctx = SillyTavern.getContext();
        const result = await fetch('/api/characters/create', {
            method: 'POST', headers: ctx.getRequestHeaders(),
            body: JSON.stringify({ ch_name: 'Revision Smoke', first_mes: 'Synthetic greeting.' }),
        });
        if (!result.ok) throw new Error('Could not create synthetic character');
        const avatar = await result.text();
        await ctx.getCharacters();
        const current = SillyTavern.getContext();
        await current.selectCharacterById(current.characters.findIndex(character => character.avatar === avatar));
        return avatar;
    });
    const banner = page.locator('#form_sheld [role="status"]');
    const confirm = () => page.locator('dialog[open] .popup-button-ok').last().click();
    const refresh = async () => {
        const read = page.waitForResponse(response => response.url().endsWith('/api/chats/get'));
        await page.locator('#option_refresh_current_chat').evaluate(element => element.click());
        await confirm();
        await read;
        await page.getByText('Chat refreshed from server', { exact: true }).last().waitFor();
        await banner.waitFor({ state: 'detached' });
    };
    await page.locator('#option_refresh_current_chat').evaluate(element => element.click());
    await page.getByText('This temporary chat has not been saved yet.', { exact: true }).waitFor();
    assert.equal(await banner.count(), 0);

    await page.waitForFunction(() => { const button = document.querySelector('#top_chat_bar_rename_chat'); return button && !button.classList.contains('not-in-chat') && !button.disabled; });
    await page.locator('#top_chat_bar_rename_chat').evaluate(element => element.click());
    await page.locator('dialog[open] textarea').last().fill('Revision-renamed');
    await confirm();
    await page.waitForFunction(() => [...document.querySelectorAll('#top_chat_bar_chat_name option')].some(option => option.textContent === 'Revision-renamed'));
    const saveRoute = '**/api/chats/save';
    let attempts = 0;
    let operationId;
    await page.route(saveRoute, async route => {
        const body = route.request().postDataJSON();
        if (body.file_name !== 'Revision-renamed') return route.continue();
        operationId ??= body.operation_id;
        assert.equal(body.operation_id, operationId);
        if (++attempts <= 2) return route.fulfill({ json: {} });
        return route.continue();
    });
    assert.equal(await page.evaluate(() => SillyTavern.getContext().saveChat({ immediate: true, persistPristine: true })), 'failed');
    await page.locator('dialog[open] .popup-button-cancel').last().click();
    await banner.getByText('Retry pending save', { exact: true }).click();
    await confirm();
    await confirm();
    await banner.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chatId), 'Revision-renamed');
    assert.equal(attempts, 3);
    await page.unroute(saveRoute);

    // Cloning closes the editor before the server can reject the new message.
    const cloneRoute = '**/api/chats/message/clone';
    await page.route(cloneRoute, route => route.fulfill({ status: 409, json: { error: 'stale_revision' } }));
    const original = await page.evaluate(() => SillyTavern.getContext().chat);
    const draft = '  Synthetic clone draft\nsecond line  ';
    await page.locator('#chat .mes .mes_edit').last().evaluate(element => element.click());
    await page.locator('#curEditTextarea').fill(draft);
    await page.locator('#chat .mes .mes_edit_clone').last().evaluate(element => element.click());
    await page.locator('dialog[open] .popup-button-cancel').last().click();
    assert.deepEqual(await page.evaluate(() => SillyTavern.getContext().chat), original);
    await page.evaluate(() => { navigator.clipboard.writeText = async text => { window.copiedDraft = text; }; });
    await banner.getByText('Copy draft 1', { exact: true }).click();
    assert.equal(await page.evaluate(() => window.copiedDraft), draft);
    await page.evaluate(() => { delete navigator.clipboard.writeText; });
    await page.unroute(cloneRoute);
    await banner.getByText('Refresh Chat From Server', { exact: true }).click();
    await confirm();
    await banner.waitFor({ state: 'detached' });

    // A protected draft survives a stored destination disappearing while consent is open.
    await page.route(saveRoute, route => route.fulfill({ status: 409, json: { error: 'stale_revision' } }));
    await page.evaluate(async () => {
        const ctx = SillyTavern.getContext();
        ctx.chat[0].mes = 'Synthetic protected draft';
        await ctx.saveChat({ immediate: true });
    });
    await page.locator('dialog[open] .popup-button-cancel').last().click();
    await banner.waitFor();
    const listRoute = '**/api/characters/chats';
    await page.route(listRoute, route => route.fulfill({ json: [{ file_name: 'removed-destination.sqlite' }] }));
    await page.evaluate(() => { window.testNavigation = SillyTavern.getContext().openCharacterChat('removed-destination'); });
    await confirm();
    await page.evaluate(() => window.testNavigation);
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chatId), 'Revision-renamed');
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chat[0].mes), 'Synthetic protected draft');
    assert.equal(await banner.count(), 1);
    await page.locator('#send_textarea').fill('Synthetic unsent composer');
    await page.locator('#send_textarea').press('Enter');
    assert.equal(await page.locator('#send_textarea').inputValue(), 'Synthetic unsent composer');
    await page.unroute(listRoute);
    await page.unroute(saveRoute);
    await banner.getByText('Refresh Chat From Server', { exact: true }).click();
    await confirm();
    await banner.waitFor({ state: 'detached' });

    await page.evaluate(() => SillyTavern.getContext().SlashCommandParser.commands.send.callback({ return: 'none' }, 'Synthetic user message'));
    const regenerateRoute = '**/api/chats/regenerate-prepare';
    let regenerationAttempts = 0;
    let originalRegeneration;
    await page.route(regenerateRoute, async route => {
        const body = route.request().postDataJSON();
        originalRegeneration ??= body;
        assert.deepEqual(body, originalRegeneration);
        if (++regenerationAttempts <= 2) return route.fulfill({ json: {} });
        return route.continue();
    });
    assert.equal(await page.evaluate(() => SillyTavern.getContext().deleteLastMessage({ persist: true, regeneratePrepare: true })), 'failed');
    await page.locator('dialog[open] .popup-button-cancel').last().click();
    await banner.getByText('Retry pending save', { exact: true }).click();
    await confirm();
    await confirm();
    await banner.waitFor({ state: 'detached' });
    assert.equal(regenerationAttempts, 3);
    await page.unroute(regenerateRoute);

    await testChatMigration(page, dataRoot, avatar);

    // Native SQLite history with zero, one and multiple stored swipes.
    await page.evaluate(async avatar => {
        const ctx = SillyTavern.getContext();
        const messages = Array.from({ length: 2800 }, (_, index) => ({
            mes: 'Synthetic ' + index, name: 'Revision Smoke', is_user: false,
            ...(index === 21 && { swipes: ['Synthetic 21'], swipe_id: 0, swipe_info: [{ extra: {} }] }),
            ...(index === 22 && { swipes: ['Synthetic 22', 'Alternative'], swipe_id: 0, swipe_info: [{ extra: {} }, { extra: {} }] }),
        }));
        const response = await fetch('/api/chats/save', {
            method: 'POST', headers: ctx.getRequestHeaders(),
            body: JSON.stringify({ avatar_url: avatar, file_name: 'native-history', chat: [{ chat_metadata: { tainted: true } }, ...messages], full_chat: true, saved_message_count: messages.length, base_revision: 0, operation_id: crypto.randomUUID(), save_session_id: crypto.randomUUID() }),
        });
        if (!response.ok || (await response.json()).storage_mode !== 'sqlite') throw new Error('Synthetic SQLite chat creation failed');
    }, avatar);
    // Even an editable character should only save the selected chat when switching.
    const characterWrites = [];
    const recordCharacterWrite = response => {
        const endpoint = new URL(response.url()).pathname;
        if (endpoint === '/api/characters/edit' || endpoint === '/api/characters/merge-attributes') {
            characterWrites.push(response);
        }
    };
    page.on('response', recordCharacterWrite);
    await page.evaluate(() => SillyTavern.getContext().openCharacterChat('native-history'));
    page.off('response', recordCharacterWrite);
    assert.deepEqual(characterWrites.map(response => new URL(response.url()).pathname), ['/api/characters/merge-attributes']);
    assert.equal(characterWrites[0].status(), 200);
    assert.deepEqual(characterWrites[0].request().postDataJSON(), { avatar, chat: 'native-history' });
    await page.evaluate(() => SillyTavern.getContext().SlashCommandParser.commands['chat-jump'].callback({}, '20'));
    for (const index of [20, 21, 22]) {
        const before = await page.evaluate(index => { const message = SillyTavern.getContext().chat[index]; return { uuid: message.aikobots_message_uuid, count: message.swipes?.length || 0, sibling: message.swipes?.[1] }; }, index);
        assert.equal(before.count, index - 20);
        const historical = page.locator('#chat .mes[mesid="' + index + '"]');
        await historical.locator('.mes_edit').evaluate(element => element.click());
        await page.locator('#curEditTextarea').fill('Edited historical message ' + index);
        const update = page.waitForResponse(response => response.url().endsWith('/api/chats/message/update'));
        await historical.locator('.mes_edit_done').evaluate(element => element.click());
        const updated = await update;
        assert.equal(updated.request().postDataJSON().message_uuid, before.uuid);
        assert.equal(updated.status(), 200);
        await page.locator('#curEditTextarea').waitFor({ state: 'detached' });
        const persisted = await page.evaluate(async ({ avatar, index }) => {
            const ctx = SillyTavern.getContext();
            const response = await fetch('/api/chats/get', { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify({ avatar_url: avatar, file_name: 'native-history', chunked: true, range_start: index, count: 1 }) });
            const { messages: [message] } = await response.json();
            return { uuid: message.aikobots_message_uuid, count: message.swipes?.length || 0, sibling: message.swipes?.[1], text: message.mes };
        }, { avatar, index });
        assert.deepEqual(persisted, { ...before, text: 'Edited historical message ' + index });
    }
    await page.locator('#load_full_chat_for_editing').evaluate(element => element.click());
    await page.waitForFunction(() => SillyTavern.getContext().chat.filter(Boolean).length === 2800);

    // A pre-existing timer must not invalidate consent to discard during a slow refresh.
    const getRoute = '**/api/chats/get';
    await page.route(getRoute, async route => {
        await new Promise(resolve => setTimeout(resolve, 1300));
        await route.continue();
    });
    let reviews = 0;
    const countReview = request => {
        if (request.url().endsWith('/api/stmb/operations') && request.postDataJSON()?.action === '') reviews++;
    };
    page.on('request', countReview);
    await page.evaluate(() => SillyTavern.getContext().saveMetadataDebounced());
    await refresh();
    await page.waitForFunction(() => !document.querySelector('#form_sheld [role="status"]'));
    await page.unroute(getRoute);
    await page.waitForTimeout(300);
    assert.equal(reviews, 1);
    page.off('request', countReview);

    // Return to a persisted chat before testing a new group against its prior revision.
    await page.evaluate(() => SillyTavern.getContext().openCharacterChat('Revision-renamed', { flushPendingSave: false }));
    const groupCreated = await page.evaluate(async () => {
        const ctx = SillyTavern.getContext();
        const group = await fetch('/api/groups/create', {
            method: 'POST', headers: ctx.getRequestHeaders(),
            body: JSON.stringify({ name: 'Revision Group', avatar_url: 'img/five.png', members: [ctx.characters[ctx.characterId].avatar], chat_id: 'revision-group', chats: ['revision-group'] }),
        });
        if (!group.ok) return false;
        await ctx.getCharacters();
        await SillyTavern.getContext().SlashCommandParser.commands.go.callback({}, 'Revision Group');
        return true;
    });
    assert.equal(groupCreated, true);
    assert.ok(await page.evaluate(() => SillyTavern.getContext().groupId), 'Expected active group');
    assert.equal(await banner.count(), 0);
    const [appended] = await Promise.all([
        page.waitForResponse(response => response.url().endsWith('/api/chats/group/message/append')),
        page.evaluate(() => SillyTavern.getContext().SlashCommandParser.commands.send.callback({ return: 'none' }, 'Synthetic user message')),
    ]);
    assert.equal(appended.status(), 200);
    assert.equal(await banner.count(), 0);
    let groupDeletes = 0;
    await page.route('**/api/groups/delete', route => {
        groupDeletes++;
        return route.fulfill({ status: 409, json: { error: 'synthetic' } });
    });
    await page.route('**/api/chats/group/save', route => route.fulfill({ status: 409, json: { error: 'stale_revision' } }));
    await page.evaluate(() => {
        const ctx = SillyTavern.getContext();
        ctx.chatMetadata.regressionProbe = 'protected';
        return ctx.saveChat({ immediate: true });
    });
    await page.locator('dialog[open] .popup-button-cancel').last().click();
    await banner.waitFor();
    await page.locator('#rm_group_delete').evaluate(element => element.click());
    await confirm();
    await page.getByText('Chat out of sync. Retry the pending save or refresh the chat first.', { exact: true }).last().waitFor();
    assert.equal(groupDeletes, 0);
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chatMetadata.regressionProbe), 'protected');
    await page.unroute('**/api/groups/delete');
    await page.unroute('**/api/chats/group/save');
    await banner.getByText('Refresh Chat From Server', { exact: true }).click();
    await confirm();
    await banner.waitFor({ state: 'detached' });
    const deleted = page.waitForResponse(response => response.url().endsWith('/api/groups/delete'));
    await page.locator('#rm_group_delete').evaluate(element => element.click());
    await confirm();
    assert.equal((await deleted).status(), 200);
    await page.waitForFunction(() => !SillyTavern.getContext().groupId);
}

/** Verifies a direct streaming chat updates one toast and never renders retry progress as a reply. */
async function testGoogleRetryProgress(page) {
    await page.evaluate(async () => {
        const context = globalThis.SillyTavern.getContext();
        const originalFetch = window.fetch;
        let streamController;
        const stream = new ReadableStream({ start(controller) { streamController = controller; } });
        const encoder = new TextEncoder();
        const send = data => streamController.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        window.fetch = (url, ...args) => url === '/api/backends/chat-completions/generate'
            ? Promise.resolve(new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }))
            : originalFetch(url, ...args);
        try {
            const read = await context.sendGenerationRequest('normal', { prompt: [] }, {
                signal: new AbortController().signal,
                preparedRequest: { stream: true, generateData: { chat_completion_source: 'makersuite', stream: true } },
            });
            const reader = read();
            const first = reader.next();
            let notice;
            for (const attempt of [1, 2]) {
                send({ x_sillytavern: { googleRetry: { attempt, limit: 2 } } });
                const expected = `Google AI Studio returned 503. Retrying ${attempt} of 2…`;
                await new Promise((resolve, reject) => {
                    const timer = setTimeout(() => { observer.disconnect(); reject(new Error('Missing retry toast')); }, 3000);
                    const observer = new MutationObserver(() => {
                        const current = [...document.querySelectorAll('.toast-message')].find(node => node.textContent === expected);
                        if (!current) return;
                        clearTimeout(timer);
                        observer.disconnect();
                        if (notice && notice !== current) return reject(new Error('Duplicate retry toast'));
                        notice = current;
                        resolve();
                    });
                    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
                });
            }
            streamController.enqueue(encoder.encode('data: [DONE]\n\n'));
            streamController.close();
            if (!(await first).done) throw new Error('Retry progress appeared as model output');
        } finally {
            window.fetch = originalFetch;
        }
    });
    await page.getByText('Google AI Studio returned 503. Retrying 2 of 2…', { exact: true }).waitFor({ state: 'hidden' });
}

/** Checks Google API mode, sampler controls, and Gemini cache settings in the built UI. */
async function testGoogleInteractionsSampling(page) {
    await page.evaluate(() => {
        const settings = globalThis.SillyTavern.getContext().chatCompletionSettings;
        const ids = ['temp_openai', 'top_p_openai', 'top_k_openai', 'pres_pen_openai', 'freq_pen_openai'];
        const original = Object.fromEntries(['chat_completion_source', 'google_api_mode', 'gemini_cache_write_mode', 'openai_cache_mode', ...ids].map(key => [key, settings[key]]));
        const cacheControl = document.getElementById('gemini_cache_write_mode');
        const check = (value, message) => { if (!value) throw new Error(message); };
        try {
            for (const source of ['makersuite', 'vertexai']) {
                globalThis.jQuery('#chat_completion_source').val(source).trigger('change');
                const cacheControlShown = getComputedStyle(cacheControl.closest('[data-source]')).display !== 'none';
                check(cacheControlShown === (source === 'makersuite'), 'Gemini cache control visibility did not follow the provider');
                if (cacheControlShown) {
                    check(cacheControl.value === 'off', 'Gemini cache writes should default to off');
                    globalThis.jQuery(cacheControl).val('on').trigger('change');
                    check(settings.gemini_cache_write_mode === 'on', 'Gemini cache control did not update the active connection');
                }
                Object.assign(settings, { temp_openai: 0.4, top_p_openai: 0.6, top_k_openai: 40, pres_pen_openai: 0.7, freq_pen_openai: 0.8 });
                for (const mode of ['latest', 'stateful', 'preserve_compatibility']) {
                    globalThis.jQuery('#google_api_mode').val(mode).trigger('change');
                    const restricted = mode !== 'preserve_compatibility';
                    check(document.getElementById('google_interactions_sampling_warning').hidden === !restricted, 'Google warning did not follow API mode');
                    for (const id of ids) {
                        const slider = document.getElementById(id);
                        const counter = document.querySelector(`input[data-for="${id}"]`);
                        const row = slider.closest('.range-block');
                        check(slider.disabled === restricted && counter.disabled === restricted, `${id} disabled state is wrong`);
                        check(counter.value === String(restricted ? (id === 'temp_openai' ? 1 : '') : settings[id]), `${id} display is wrong`);
                        check(row.classList.contains('opacity50p') === restricted, `${id} disabled styling is wrong`);
                        if (restricted) {
                            check(getComputedStyle(row).display !== 'none', `${id} should be shown disabled`);
                            check(row.title.includes('Interactions API only allows temperature 1'), `${id} tooltip is missing`);
                        }
                    }
                    check(settings.temp_openai === 0.4 && settings.top_k_openai === 40, 'Google mode overwrote saved sampling');
                }
            }
            globalThis.jQuery('#google_api_mode').val('stateful').trigger('change');
            globalThis.jQuery('#chat_completion_source').val('openai').trigger('change');
            check(!document.getElementById('temp_openai').disabled, 'Switching providers left temperature disabled');
            check(document.getElementById('openai_cache_mode').value === 'off', 'OpenAI caching should default to off');
            check(document.getElementById('automatic_prompt_cache_mode').value === 'off', 'Claude caching should default to off');
            globalThis.jQuery('#openai_cache_mode').val('on').trigger('change');
            check(settings.openai_cache_mode === 'on', 'OpenAI cache control did not update the active connection');
        } finally {
            Object.assign(settings, original);
            globalThis.jQuery('#chat_completion_source').val(original.chat_completion_source).trigger('change');
            for (const id of ids) globalThis.jQuery(`#${id}`).val(original[id]).trigger('input');
            globalThis.jQuery('#google_api_mode').val(original.google_api_mode).trigger('change');
            globalThis.jQuery(cacheControl).val(original.gemini_cache_write_mode).trigger('change');
            globalThis.jQuery('#openai_cache_mode').val(original.openai_cache_mode).trigger('change');
        }
    });
}

/** Verifies all prompt-order entry points and a complete keyboard save/reset cycle. */
async function testStmbPromptOrderControls(page) {
    const openOrder = async manager => {
        await page.locator('#stmb-menu-item').evaluate(element => element.click());
        await page.locator(manager).click();
        await page.locator('dialog[open] [data-stmb-prompt-order]').click();
        const dialog = page.locator('dialog[open]').filter({ has: page.locator('[data-stmb-prompt-blocks]') });
        await dialog.waitFor();
        return dialog;
    };
    const readBlocks = dialog => dialog.locator('[data-stmb-block]').evaluateAll(rows => rows.map(row => row.dataset.stmbBlock));
    const waitForOrderSave = predicate => page.waitForEvent('requestfinished', {
        predicate: request => request.url().endsWith('/api/settings/save')
            && request.method() === 'POST'
            && predicate(request.postDataJSON().stmb_settings?.moduleSettings?.promptBlockOrders),
    }).then(request => request.response());
    const closeManagers = async () => {
        while (await page.locator('dialog[open]').count()) {
            const dialog = page.locator('dialog[open]').last();
            const id = await dialog.getAttribute('data-id');
            await page.keyboard.press('Escape');
            await page.locator(`dialog[data-id="${id}"]`).waitFor({ state: 'detached' });
        }
    };
    for (const [manager, expected] of [
        ['#stmb-settings-open-sideprompt-manager', ['instructions', 'priorEntry', 'additionalContext', 'previousMemories', 'sceneText', 'responseFormat']],
        ['#stmb-settings-open-arc-prompt-manager', ['instructions', 'acceptedSummaries', 'previousSummary', 'sourceEntries']],
    ]) {
        const dialog = await openOrder(manager);
        assert.deepEqual(await readBlocks(dialog), expected);
        await closeManagers();
    }

    const manager = '#stmb-settings-open-prompt-manager';
    let dialog = await openOrder(manager);
    const instructionsDown = dialog.locator('[data-stmb-block="instructions"] [data-stmb-move="down"]');
    await instructionsDown.focus();
    await instructionsDown.press('Space');
    const reordered = ['additionalContext', 'instructions', 'previousMemories', 'sceneTranscript'];
    assert.deepEqual(await readBlocks(dialog), reordered);
    const saved = waitForOrderSave(orders => orders?.summary?.[0] === 'additionalContext');
    await dialog.locator('.popup-button-ok').click();
    assert.equal((await saved).ok(), true);

    await page.reload();
    await page.waitForFunction(() => Boolean(globalThis.SillyTavern?.getContext().SlashCommandParser.commands['stmb-highest']));
    dialog = await openOrder(manager);
    assert.deepEqual(await readBlocks(dialog), reordered);
    await dialog.locator('[data-stmb-prompt-order-reset]').click();
    assert.deepEqual(await readBlocks(dialog), ['instructions', 'additionalContext', 'previousMemories', 'sceneTranscript']);
    await dialog.locator('.popup-button-cancel').click();
    await dialog.waitFor({ state: 'detached' });
    await page.locator('dialog[open] [data-stmb-prompt-order]').click();
    await dialog.waitFor();
    assert.deepEqual(await readBlocks(dialog), reordered);
    await dialog.locator('[data-stmb-prompt-order-reset]').click();
    const reset = waitForOrderSave(orders => !orders?.summary);
    await dialog.locator('.popup-button-ok').click();
    assert.equal((await reset).ok(), true);
    await closeManagers();
}

/** Exercises the actual STMB change listener, keyboard toggles, and saved settings payload. */
async function testStmbSettingsControls(page) {
    const closeAndWait = async () => {
        const dialog = page.locator('dialog[open]').last();
        const id = await dialog.getAttribute('data-id');
        await page.keyboard.press('Escape');
        await page.locator(`dialog[data-id="${id}"]`).waitFor({ state: 'detached' });
    };
    await page.locator('#stmb-menu-item').evaluate(element => element.click());
    await page.locator('#stmb-settings-open-automatic-settings').click();
    await page.locator('#stmb-settings-auto-summary-trigger-mode').selectOption('tokens');
    const threshold = page.locator('#stmb-settings-auto-summary-token-threshold');
    await threshold.fill('5555');
    await threshold.press('Tab');
    const awareness = page.locator('#stmb-settings-character-aware-memories');
    await awareness.focus();
    await awareness.press('Space');
    const groupDefaults = page.locator('#stmb-settings-separate-group-side-prompts');
    const saved = page.waitForResponse(response => response.url().endsWith('/api/settings/save') && response.request().method() === 'POST');
    await groupDefaults.focus();
    await groupDefaults.press('Space');
    const response = await saved;
    assert.equal(response.ok(), true);
    const settings = response.request().postDataJSON().stmb_settings.moduleSettings;
    assert.equal(settings.autoSummaryTriggerMode, 'tokens');
    assert.equal(settings.autoSummaryTokenThreshold, 5555);
    assert.equal(settings.characterAwareMemories, false);
    assert.equal(settings.useSeparateGroupSidePrompts, false);
    await threshold.fill('-1');
    await threshold.press('Tab');
    await closeAndWait();
    await closeAndWait();
    await page.locator('#stmb-menu-item').evaluate(element => element.click());
    await page.locator('#stmb-settings-open-automatic-settings').click();
    assert.equal(await page.locator('#stmb-settings-auto-summary-token-threshold').inputValue(), '5555');
    await closeAndWait();
    await closeAndWait();

    await page.locator('#stmb-menu-item').evaluate(element => element.click());
    await page.locator('#stmb-settings-open-sideprompt-manager').click();
    const versioning = page.locator('#stmb-sp-versioning-enabled');
    assert.equal(await versioning.isChecked(), false);
    const versioningSaved = page.waitForResponse(response => response.url().endsWith('/api/settings/save') && response.request().postDataJSON()?.stmb_settings?.moduleSettings?.sidePromptVersioningEnabled === true);
    await versioning.focus();
    await versioning.press('Space');
    assert.equal((await versioningSaved).ok(), true);
    await page.locator('#stmb-sp-new').click();
    await page.locator('#stmb-sp-editor-name').fill('Versioned Test');
    await page.locator('#stmb-sp-editor-prompt').fill('Assess the scene.');
    const saveAll = page.locator('#stmb-sp-editor-save-all-versions');
    assert.equal(await saveAll.isChecked(), false);
    await saveAll.focus();
    await saveAll.press('Space');
    const promptSaved = page.waitForResponse(response => response.url().endsWith('/api/stmb/side-prompts') && response.request().method() === 'PUT');
    await page.locator('dialog.popup').filter({ has: saveAll }).locator('.popup-button-ok').click();
    const savedPromptResponse = await promptSaved;
    assert.equal(savedPromptResponse.ok(), true);
    const prompt = Object.values(savedPromptResponse.request().postDataJSON().document.prompts).find(item => item.name === 'Versioned Test');
    assert.equal(prompt.settings.saveAllVersions, true);
    await saveAll.waitFor({ state: 'detached' });
    await closeAndWait();
    await versioning.waitFor({ state: 'detached' });
    await page.locator('#stmb-settings-open-sideprompt-manager').click();
    assert.equal(await page.locator('#stmb-sp-versioning-enabled').isChecked(), true);
    await closeAndWait();
    await versioning.waitFor({ state: 'detached' });
    await closeAndWait();
}

function getAvailablePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            server.close(error => error ? reject(error) : resolve(address.port));
        });
    });
}

/** Waits until the spawned server reports readiness and serves the frontend bundle. */
async function waitForServer(url, child, getOutput) {
    for (let attempt = 0; attempt < 120; attempt++) {
        if (child.exitCode !== null || child.signalCode !== null) {
            await Promise.allSettled([finished(child.stdout), finished(child.stderr)]);
            throw new Error(`Server exited before startup with code ${child.exitCode}.`);
        }
        if (!getOutput().includes('Aikobots is listening on')) {
            await new Promise(resolve => setTimeout(resolve, 250));
            continue;
        }
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
            if (response.ok) {
                return;
            }
        } catch {
            // Startup is still in progress.
        }
        await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error('Timed out waiting for the frontend smoke server.');
}

/** Stops a spawned smoke server if it is still running. */
async function stopServer(child) {
    if (!child || child.exitCode !== null || child.signalCode !== null) {
        return;
    }
    const serverExit = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGTERM');
    await serverExit;
}

/** Starts the smoke server, retrying only when another process claimed the probed port. */
async function startServer(configPath, dataRoot) {
    let lastError;
    for (let attempt = 0; attempt < serverStartAttempts; attempt++) {
        const port = await getAvailablePort();
        const child = spawn(process.execPath, [
            path.join(projectRoot, 'server.js'),
            '--configPath', configPath,
            '--dataRoot', dataRoot,
            '--port', String(port),
            '--browserLaunchEnabled', 'false',
        ], {
            cwd: projectRoot,
            env: { ...process.env, NODE_ENV: 'production' },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let output = '';
        child.stdout.on('data', chunk => output += chunk);
        child.stderr.on('data', chunk => output += chunk);

        try {
            await waitForServer(`http://127.0.0.1:${port}/dist/app.js`, child, () => output);
            return { child, output: () => output, port };
        } catch (error) {
            lastError = error;
            await stopServer(child);
            if (!output.includes('EADDRINUSE') || attempt === serverStartAttempts - 1) {
                throw new Error(`${error.message}\n${output}`);
            }
            console.warn(`Frontend smoke server port ${port} was occupied; retrying.`);
        }
    }
    throw lastError ?? new Error('Frontend smoke server did not start.');
}

/** Exercises Data Maid category selection and every deletion path against mocked reports. */
async function testDataMaidMultiSelect(page, fatalBrowserDiagnostics) {
    // The preceding startup assertions already require an empty list. Bootstrap can finish between those assertions and this call.
    const startingDiagnosticIndex = 0;
    await page.setViewportSize({ width: 390, height: 800 });
    const seedItems = [
        { name: 'alpha.txt', hash: 'hash-a', parent: 'files', size: 1024, mtime: 1 },
        { name: 'beta.txt', hash: 'hash-b', parent: 'files', size: 2048, mtime: 2 },
        { name: 'gamma.txt', hash: 'hash-c', parent: 'files', size: 4096, mtime: 3 },
    ];
    const emptyReport = {
        files: [],
        images: [],
        chats: [],
        groupChats: [],
        avatarThumbnails: [],
        backgroundThumbnails: [],
        personaThumbnails: [],
        layouts: [],
        layoutAssets: [],
        chatBackups: [],
        settingsBackups: [],
        lorebooks: [],
    };
    let remainingItems = seedItems.map(item => ({ ...item }));
    let reportMode = 'files';
    let deleteConflict = false;
    const deleteRequests = [];
    let resolveFinalized;
    const finalized = new Promise(resolve => resolveFinalized = resolve);

    await page.route('**/api/data-maid/report', async route => {
        const body = route.request().postDataJSON();
        assert.equal(body.batched, true);
        if (!body.token) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
                done: false, token: 'data-maid-smoke-token',
                progress: { phase: 'chats', completed: 1, total: 2, records: 500 },
            }) });
            return;
        }
        assert.equal(body.token, 'data-maid-smoke-token');
        assert.equal(await page.locator('.dataMaidProgress').textContent(), 'Scanning chats: 1 of 2; 500 records checked.');
        assert.equal(await page.locator('.dataMaidCategory').count(), 0, 'Partial scans must not expose cleanup actions.');
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(reportMode === 'unavailable'
                ? { report: emptyReport, token: 'data-maid-smoke-token', unavailableCategories: ['lorebooks'] }
                : {
                    report: {
                        ...emptyReport,
                        [reportMode]: reportMode === 'lorebooks'
                            ? [{ name: 'Unused.json', hash: 'lorebook-hash', size: 512, mtime: 4 }]
                            : remainingItems,
                    },
                    token: 'data-maid-smoke-token',
                }),
        });
    });
    await page.route('**/api/data-maid/delete', async route => {
        const request = route.request().postDataJSON();
        deleteRequests.push(request);
        if (deleteConflict) {
            await route.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"lorebook_cleanup_conflict"}' });
            return;
        }
        remainingItems = remainingItems.filter(item => !request.hashes.includes(item.hash));
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.route('**/api/data-maid/finalize', async route => {
        await route.fulfill({ status: 204 });
        resolveFinalized();
    });

    await page.locator('#data_maid_button').evaluate(button => button.click());
    const dialog = page.locator('.dataMaidDialog');
    await dialog.locator('.dataMaidStartButton').click();
    let category = dialog.locator('.dataMaidCategory');
    await category.waitFor();
    await category.locator('.inline-drawer-toggle').click();
    assert.equal(
        await category.locator('.dataMaidCategoryContent').evaluate(content => content.scrollWidth <= content.clientWidth + 1),
        true,
        'Data Maid category controls must not overflow a narrow viewport.',
    );

    const selectAll = category.locator('.dataMaidSelectAll');
    const deleteSelected = category.locator('.dataMaidDeleteSelected');
    assert.equal(await deleteSelected.isDisabled(), true, 'Delete Selected must start disabled.');
    await category.locator('.dataMaidItem[data-hash="hash-a"] .dataMaidItemSelect').check();
    assert.equal(await category.locator('.dataMaidSelectedCount').textContent(), '1 selected');
    assert.equal(await selectAll.evaluate(checkbox => checkbox.indeterminate), true, 'Partial selection must make Select All indeterminate.');
    assert.equal(await deleteSelected.isEnabled(), true, 'Delete Selected must enable when an item is checked.');

    await deleteSelected.click();
    let confirmation = page.locator('dialog.popup').filter({ hasText: 'This will permanently delete the selected files.' });
    await confirmation.locator('.popup-button-cancel').click();
    await confirmation.waitFor({ state: 'detached' });
    assert.equal(deleteRequests.length, 0, 'Canceling selected deletion must not send a request.');
    assert.equal(await category.locator('.dataMaidItem').count(), 3, 'Canceling selected deletion must preserve every row.');

    await selectAll.check();
    assert.equal(await category.locator('.dataMaidItemSelect:checked').count(), 3, 'Select All must check every item.');
    await selectAll.uncheck();
    assert.equal(await category.locator('.dataMaidItemSelect:checked').count(), 0, 'Clearing Select All must uncheck every item.');
    await selectAll.focus();
    await page.keyboard.press('Space');
    assert.equal(await category.locator('.dataMaidItemSelect:checked').count(), 3, 'Select All must support keyboard selection.');
    await page.keyboard.press('Space');
    assert.equal(await category.locator('.dataMaidItemSelect:checked').count(), 0, 'Select All must support keyboard clearing.');
    await category.locator('.dataMaidItem[data-hash="hash-a"] .dataMaidItemSelect').check();
    await category.locator('.dataMaidItem[data-hash="hash-b"] .dataMaidItemSelect').check();
    await deleteSelected.click();
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This will permanently delete the selected files.' });
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelectorAll('.dataMaidItem').length === 1);
    assert.deepEqual([...deleteRequests[0].hashes].sort(), ['hash-a', 'hash-b'], 'Selected deletion must send only checked hashes.');
    assert.equal(await category.locator('.dataMaidItem[data-hash="hash-c"]').count(), 1, 'Selected deletion must preserve unchecked rows.');
    assert.equal(await category.locator('.dataMaidCategoryItemCount').textContent(), '1');
    assert.equal(await category.locator('.dataMaidCategoryTotalSize').textContent(), '4.0 KiB');
    assert.equal(await deleteSelected.isDisabled(), true, 'Successful deletion must clear and disable the selected action.');

    await dialog.locator('.dataMaidStartButton').click();
    category = dialog.locator('.dataMaidCategory');
    await category.waitFor();
    assert.equal(await category.locator('.dataMaidItemSelect:checked').count(), 0, 'Rescanning must not retain selection.');
    assert.equal(await category.locator('.dataMaidDeleteSelected').isDisabled(), true, 'Rescanning must reset Delete Selected.');

    const expectedErrorIndex = fatalBrowserDiagnostics.length;
    await page.evaluate(() => {
        const originalFetch = window.fetch;
        window.fetch = (input, init) => {
            const url = typeof input === 'string' ? input : input.url;
            if (url === '/api/data-maid/delete') {
                window.fetch = originalFetch;
                return Promise.resolve(new Response('', { status: 503, statusText: 'Expected smoke failure' }));
            }
            return originalFetch(input, init);
        };
    });
    await category.locator('.dataMaidDeleteAll').click();
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This will permanently delete all files in this category.' });
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('.dataMaidItemDelete')?.disabled);
    assert.equal(await category.locator('.dataMaidItem').count(), 1, 'Failed Delete All must preserve its category and rows.');
    const expectedErrors = fatalBrowserDiagnostics.splice(expectedErrorIndex);
    assert.equal(expectedErrors.length, 1, `Expected one handled deletion error, got: ${expectedErrors.join('\n')}`);
    assert.match(expectedErrors[0], /Error deleting item/u);

    await category.locator('.inline-drawer-toggle').click();
    await category.locator('.dataMaidItemDelete').click();
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This will permanently delete the file.' });
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelectorAll('.dataMaidCategory').length === 0);
    assert.equal(deleteRequests.at(-1).hashes[0], 'hash-c', 'Individual delete must still send its item hash.');
    assert.equal(await dialog.locator('.dataMaidPlaceholder').textContent(), 'No items found to clean up. Come back later!');

    remainingItems = seedItems.map(item => ({ ...item }));
    await dialog.locator('.dataMaidStartButton').click();
    category = dialog.locator('.dataMaidCategory');
    await category.waitFor();
    await category.locator('.dataMaidDeleteAll').click();
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This will permanently delete all files in this category.' });
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelectorAll('.dataMaidCategory').length === 0);
    assert.deepEqual([...deleteRequests.at(-1).hashes].sort(), ['hash-a', 'hash-b', 'hash-c'], 'Delete All must still send every category hash.');

    reportMode = 'lorebooks';
    deleteConflict = true;
    await dialog.locator('.dataMaidStartButton').click();
    category = dialog.locator('.dataMaidCategory');
    await category.waitFor();
    assert.equal((await category.locator('.dataMaidCategoryName').textContent()).trim(), 'Lorebooks');
    assert.equal(await category.locator('.dataMaidItem').count(), 1, 'An unbound lorebook must populate the cleanup category.');
    await category.locator('.inline-drawer-toggle').click();
    const expectedConflictDiagnosticIndex = fatalBrowserDiagnostics.length;
    await category.locator('.dataMaidItemDelete').click();
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This will permanently delete the file.' });
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('.dataMaidItemDelete')?.disabled);
    assert.equal(await category.locator('.dataMaidItem').count(), 1, 'A lorebook conflict must preserve the cleanup row.');
    assert.deepEqual(deleteRequests.at(-1).hashes, ['lorebook-hash']);
    const expectedConflictDiagnostics = fatalBrowserDiagnostics.splice(expectedConflictDiagnosticIndex);
    assert.equal(expectedConflictDiagnostics.length, 2, `Expected the mocked 409 response diagnostics, got: ${expectedConflictDiagnostics.join('\n')}`);
    assert.match(expectedConflictDiagnostics.join('\n'), /409.*Conflict|response 409/u);

    reportMode = 'unavailable';
    await dialog.locator('.dataMaidStartButton').click();
    assert.equal(await dialog.locator('.dataMaidCategory').count(), 0);
    assert.match(
        await dialog.locator('.dataMaidResultsList .warning').textContent(),
        /Lorebooks could not be checked safely/u,
        'An uncertain lorebook scan must show a warning instead of candidates.',
    );

    await page.locator('dialog.popup').filter({ has: dialog }).locator('.popup-button-close').evaluate(button => button.click());
    await Promise.all([dialog.waitFor({ state: 'detached' }), finalized]);
    await page.waitForTimeout(100);
    for (let index = fatalBrowserDiagnostics.length - 1; index >= startingDiagnosticIndex; index--) {
        if (fatalBrowserDiagnostics[index].includes('/api/data-maid/finalize')) fatalBrowserDiagnostics.splice(index, 1);
    }

    // The longer interaction gives STMB's first-run prompt bootstrap time to observe and repair its three missing resources.
    const bootstrapDiagnostics = fatalBrowserDiagnostics.splice(startingDiagnosticIndex);
    const expectedBootstrapPaths = [
        '/api/stmb/side-prompts',
        '/user/files/stmb-arc-prompts.json',
        '/user/files/stmb-summary-prompts.json',
    ];
    const responsePaths = bootstrapDiagnostics
        .filter(diagnostic => diagnostic.startsWith('response 404: '))
        .map(diagnostic => new URL(diagnostic.slice('response 404: '.length)).pathname)
        .sort();
    assert.deepEqual(
        responsePaths.filter(responsePath => !expectedBootstrapPaths.includes(responsePath)),
        [],
        `Unexpected delayed bootstrap responses: ${bootstrapDiagnostics.join('\n')}`,
    );
    assert.equal(new Set(responsePaths).size, responsePaths.length, `Repeated delayed bootstrap responses: ${bootstrapDiagnostics.join('\n')}`);
    assert.equal(
        bootstrapDiagnostics.filter(diagnostic => diagnostic === 'error: Failed to load resource: the server responded with a status of 404 (Not Found)').length,
        responsePaths.length,
        `Unexpected delayed bootstrap console errors: ${bootstrapDiagnostics.join('\n')}`,
    );
    assert.equal(bootstrapDiagnostics.length, responsePaths.length * 2, `Unexpected delayed bootstrap diagnostics: ${bootstrapDiagnostics.join('\n')}`);
}

/** Checks that browsing never edits entries and strategy changes affect only their targets. */
async function testWorldInfoReadOnlyRendering(page) {
    const lorebookName = 'Editor Rendering Smoke';
    const original = makeEditorRenderingBook();
    const saves = [];
    const routeHandler = async route => {
        if (route.request().postDataJSON()?.name !== lorebookName) return route.fallback();
        saves.push(route.request().postDataJSON().data);
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    };
    await page.route('**/api/worldinfo/edit', routeHandler);
    await page.locator('#world_editor_select').evaluate((select, name) => {
        select.value = Array.from(select.options).find(option => option.textContent === name).value;
        globalThis.jQuery(select).trigger('change');
    }, lorebookName);
    const row = uid => page.locator(`#world_popup_entries_list .world_entry[uid="${uid}"]`);
    await row(0).waitFor({ state: 'attached' });
    const openDrawer = async uid => {
        await row(uid).locator('.inline-drawer').first().evaluate(element => globalThis.jQuery(element).trigger('inline-drawer-toggle'));
        await row(uid).locator('textarea[name="content"]').waitFor({ state: 'attached' });
    };
    await openDrawer(0);
    await row(0).locator('select[name="characterFilter"]').evaluate(element => globalThis.jQuery(element).trigger('mousedown'));
    await page.locator('#world_info_search').evaluate(element => globalThis.jQuery(element).val('Smoke entry 1').trigger('input'));
    await page.waitForFunction(() => !document.querySelector('#world_popup_entries_list .world_entry[uid="0"]'));
    await page.locator('#world_info_search').evaluate(element => globalThis.jQuery(element).val('').trigger('input'));
    await row(0).waitFor({ state: 'attached' });
    // Pagination and bulk selection must not fill defaults into the saved book either.
    await page.locator('#world_info_pagination').evaluate(element => globalThis.jQuery(element).pagination('go', 2));
    await row(29).waitFor({ state: 'attached' });
    await page.locator('#world_info_pagination').evaluate(element => globalThis.jQuery(element).pagination('go', 1));
    await row(0).waitFor({ state: 'attached' });
    await page.locator('#world_bulk_move_mode').evaluate(element => element.click());
    await row(0).locator('.wi-bulk-select-checkbox').evaluate(element => {
        element.checked = true;
        element.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.locator('#world_bulk_move_mode').evaluate(element => element.click());
    await openDrawer(0);
    await page.waitForTimeout(1200);
    assert.equal(saves.length, 0, 'Browsing and opening controls must not save.');

    const edit = async (uid, selector, value, event = 'input') => {
        const saved = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/edit') && response.request().postDataJSON()?.name === lorebookName);
        await row(uid).locator(selector).evaluate((element, { value, event }) => {
            globalThis.jQuery(element).val(value).trigger(event);
        }, { value, event });
        await saved;
    };
    for (const uid of [1, 2]) await edit(uid, 'select[name="entryStateSelector"]', 'vectorized');
    const expected = structuredClone(original);
    for (const uid of [1, 2]) {
        Object.assign(expected.entries[uid], { constant: false, vectorized: true });
        Object.assign(expected.originalData.entries[uid], { constant: false, extensions: { vectorized: true } });
    }
    assert.deepEqual(saves.at(-1), expected, 'Only the two edited strategies and their export metadata may change.');
    const fingerprints = { 0: fingerprintLorebookEntry(original.entries[0]) };
    verifySummarySourceFingerprints(saves.at(-1), fingerprints, ['0']);

    await edit(0, 'textarea[name="comment"]', 'Changed title');
    await edit(0, 'textarea[name="content"]', 'Changed source');
    await edit(0, 'textarea[name="key"]', 'alpha, beta', 'change');
    await edit(0, 'input[name="order"]', '123');
    await edit(0, 'input[name="probability"]', '45');
    await edit(0, 'select[name="position"]', '1');
    const edited = saves.at(-1).entries[0];
    assert.equal(edited.comment, 'Changed title');
    assert.equal(edited.content, 'Changed source');
    assert.deepEqual(edited.key, ['alpha', 'beta']);
    assert.equal(edited.order, 123);
    assert.equal(edited.probability, 45);
    assert.equal(edited.position, 1);
    assert.deepEqual(edited.characterFilter, original.entries[0].characterFilter, 'Opening controls must preserve unknown character references.');
    assert.throws(() => verifySummarySourceFingerprints(saves.at(-1), fingerprints, ['0']), { type: 'StmbSourceChanged' });
    // Destroy and rebuild the drawer after edits; its values must come from current data.
    await row(0).locator('.inline-drawer-outlet').evaluate(element => globalThis.jQuery(element).hide());
    await row(0).locator('.inline-drawer').first().evaluate(element => globalThis.jQuery(element).trigger('inline-drawer-toggle'));
    await row(0).locator('textarea[name="content"]').waitFor({ state: 'detached' });
    await openDrawer(0);
    assert.equal(await row(0).locator('textarea[name="content"]').inputValue(), 'Changed source');
    const count = saves.length;
    await page.waitForTimeout(1200);
    assert.equal(saves.length, count, 'Reopening an edited drawer must not save.');
    await row(0).locator('select[name="characterFilter"]').evaluate(element => {
        const option = new Option('Selected character', 'Selected character');
        option.dataset.type = 'character';
        element.append(option);
    });
    await edit(0, 'select[name="characterFilter"]', ['Selected character'], 'change');
    assert.deepEqual(saves.at(-1).entries[0].characterFilter, { isExclude: false, names: ['Selected character'], tags: [] });

    const beforeReorder = structuredClone(saves.at(-1));
    const reordered = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/edit'));
    const orderedIds = await page.locator('#world_popup_entries_list').evaluate(async element => {
        element.prepend(element.querySelector('.world_entry[uid="1"]'));
        const ids = [...element.querySelectorAll('.world_entry')].map(row => Number(row.getAttribute('uid')));
        await globalThis.jQuery(element).sortable('option', 'stop').call(element);
        return ids;
    });
    await reordered;
    orderedIds.forEach((uid, index) => {
        beforeReorder.entries[uid].displayIndex = 1 + index;
        const originalEntry = beforeReorder.originalData.entries[uid];
        originalEntry.extensions ||= {};
        originalEntry.extensions.display_index = 1 + index;
    });
    assert.deepEqual(saves.at(-1), beforeReorder, 'Intentional reorder must only change display order and its export metadata.');
    await page.unroute('**/api/worldinfo/edit', routeHandler);
}

/** Synthetic old entries deliberately omit optional fields and retain unknown metadata. */
function makeEditorRenderingBook() {
    return {
        entries: Object.fromEntries(Array.from({ length: 30 }, (_, uid) => [uid, {
            uid, comment: `Smoke entry ${uid}`, content: `Synthetic text ${uid}`, constant: true,
            ...(uid === 0 ? { characterFilter: { isExclude: false, names: ['Unavailable character'], tags: [] }, scanDepth: -1, probability: 110 } : {}),
        }])),
        originalData: { entries: Array.from({ length: 30 }, (_, uid) => ({ uid, constant: true })) },
        customMetadata: { retained: true },
    };
}

/** Exercises one-shot bulk lorebook deletion through the existing full-save route. */
async function testWorldInfoBulkDelete(page, fatalBrowserDiagnostics) {
    const lorebookName = 'Bulk Delete Smoke';
    const editRequests = [];
    let failNextSave = false;

    await page.route('**/api/worldinfo/edit', async route => {
        const request = route.request().postDataJSON();
        if (request?.name !== lorebookName) {
            await route.continue();
            return;
        }

        editRequests.push(request);
        if (failNextSave) {
            failNextSave = false;
            await route.fulfill({
                status: 503,
                contentType: 'application/json',
                body: JSON.stringify({ error: { message: 'Expected bulk delete smoke failure.' } }),
            });
            return;
        }

        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                ok: true,
                metadata: { name: lorebookName, storage: 'user', ownerHandle: 'default-user' },
            }),
        });
    });

    await page.waitForFunction(name => Array.from(document.querySelectorAll('#world_editor_select option')).some(option => option.textContent === name), lorebookName);
    await page.locator('#world_editor_select').evaluate((select, name) => {
        const option = Array.from(select.options).find(candidate => candidate.textContent === name);
        select.value = option.value;
        globalThis.jQuery(select).trigger('change');
    }, lorebookName);
    await page.waitForFunction(() => document.querySelectorAll('#world_popup_entries_list .world_entry').length === 3);

    await page.locator('#world_bulk_move_mode').evaluate(button => button.click());
    await page.evaluate(() => {
        for (const uid of ['0', '1']) {
            const checkbox = document.querySelector(`#world_popup_entries_list .world_entry[uid="${uid}"] .wi-bulk-select-checkbox`);
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        }
    });
    assert.equal(await page.locator('#world_bulk_delete_apply').getAttribute('title'), 'Delete 2 selected lorebook entries');

    await page.locator('#world_bulk_delete_apply').evaluate(button => button.click());
    let confirmation = page.locator('dialog.popup').filter({ hasText: 'This action is irreversible. Type YES to confirm.' });
    await confirmation.locator('.popup-input').fill('yes');
    await confirmation.locator('.popup-button-ok').click();
    assert.equal(await confirmation.count(), 1, 'Incorrect confirmation text must keep the popup open.');
    assert.equal(editRequests.length, 0, 'Incorrect confirmation text must not save the lorebook.');
    await confirmation.locator('.popup-button-cancel').click();
    await confirmation.waitFor({ state: 'detached' });
    assert.equal(editRequests.length, 0, 'Canceling bulk deletion must not save the lorebook.');

    const expectedFailureDiagnosticIndex = fatalBrowserDiagnostics.length;
    failNextSave = true;
    await page.locator('#world_bulk_delete_apply').evaluate(button => button.click());
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This action is irreversible. Type YES to confirm.' });
    await confirmation.locator('.popup-input').fill('YES');
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelector('#WorldInfo')?.getAttribute('aria-busy') === 'false');
    assert.equal(editRequests.length, 1, 'A confirmed bulk deletion must make one save attempt.');
    assert.equal(await page.locator('#world_popup_entries_list .world_entry').count(), 3, 'A failed save must preserve every entry.');
    assert.equal(await page.locator('#world_popup_entries_list .wi-bulk-select-checkbox:checked').count(), 2, 'A failed save must preserve selection.');
    const expectedFailureDiagnostics = fatalBrowserDiagnostics.splice(expectedFailureDiagnosticIndex);
    assert.match(expectedFailureDiagnostics.join('\n'), /503|Expected bulk delete smoke failure/u);

    await page.locator('#world_bulk_delete_apply').evaluate(button => button.click());
    confirmation = page.locator('dialog.popup').filter({ hasText: 'This action is irreversible. Type YES to confirm.' });
    await confirmation.locator('.popup-input').fill('YES');
    await confirmation.locator('.popup-button-ok').click();
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelectorAll('#world_popup_entries_list .world_entry').length === 1);

    assert.equal(editRequests.length, 2, 'Retrying bulk deletion must make exactly one additional save.');
    const savedLorebook = editRequests[1].data;
    assert.deepEqual(Object.keys(savedLorebook.entries), ['2'], 'Bulk deletion must preserve only the unselected entry.');
    assert.deepEqual(savedLorebook.originalData.entries.map(entry => entry.uid), [2], 'Bulk deletion must remove matching original-data entries.');
    assert.deepEqual(savedLorebook.smokeMetadata, { preserved: true }, 'Bulk deletion must preserve unrelated lorebook metadata.');
    assert.equal(await page.locator('#world_popup_entries_list .wi-bulk-select-checkbox:checked').count(), 0, 'Successful bulk deletion must clear selection.');
}

/** Verifies World Info preset changes redraw the global Select2 selection. */
async function testWorldInfoPresetSelectionUi(page) {
    const universeName = 'Synthetic Universe <b>plain text</b>';
    let universeAvailable = true;
    const catalogHandler = async route => {
        const response = await route.fetch();
        const catalog = await response.json();
        await route.fulfill({ json: { ...catalog, standalone_universe_names: universeAvailable ? [universeName] : [] } });
    };
    await page.route('**/api/worldinfo/list', catalogHandler);
    await page.evaluate(() => globalThis.SillyTavern.getContext().updateWorldInfoList());
    await page.locator('#world_info option').filter({ hasText: universeName }).waitFor({ state: 'attached' });
    assert.equal(await page.locator('#world_editor_select option').filter({ hasText: universeName }).count(), 0, 'Public universes must not enter the editor selector.');
    const worldSelect = page.locator('#world_info');
    await page.locator('#world_info option').filter({ hasText: 'Bulk Delete Smoke' }).waitFor({ state: 'attached' });
    await worldSelect.evaluate((select, universeName) => {
        for (const option of select.options) option.selected = ['Bulk Delete Smoke', universeName].includes(option.textContent);
        globalThis.jQuery(select).trigger('change');
    }, universeName);

    await page.locator('#world_info_locks_create').evaluate(button => button.click());
    const namePopup = page.locator('dialog.popup').filter({ hasText: 'Create World Info Preset' });
    await namePopup.locator('.popup-input').fill('Global Selection Smoke');
    await namePopup.locator('.popup-button-ok').click();
    await namePopup.waitFor({ state: 'detached' });
    const settingsPopup = page.locator('dialog.popup').filter({ hasText: 'World Info Settings Inclusion' });
    assert.equal(await settingsPopup.locator('.popup-button-ok').textContent(), 'Save');
    assert.equal(await settingsPopup.locator('.popup-button-cancel').textContent(), 'Cancel');
    await settingsPopup.locator('.popup-button-ok').click();
    await settingsPopup.waitFor({ state: 'detached' });

    const presetSelect = page.locator('#world_info_locks_preset');
    await page.locator('#world_info_locks_preset option[value="Global Selection Smoke"]').waitFor({ state: 'attached' });
    await worldSelect.evaluate(select => globalThis.jQuery(select).val(null).trigger('change'));
    await page.locator('#world_info option:checked:not([value=""])').first().waitFor({ state: 'detached' });
    await presetSelect.evaluate(select => {
        select.value = 'Global Selection Smoke';
        globalThis.jQuery(select).trigger('change');
    });
    await page.locator('#world_info option:checked').filter({ hasText: 'Bulk Delete Smoke' }).waitFor({ state: 'attached' });
    assert.equal(await page.locator('#world_info option:checked').filter({ hasText: universeName }).count(), 1, 'Presets must restore standalone universe selections.');
    assert.match(
        await page.locator('#world_info + .select2').textContent(),
        /Bulk Delete Smoke/u,
        'Activating a World Info preset must redraw the global lorebook selection.',
    );

    await presetSelect.evaluate(select => {
        select.value = '';
        globalThis.jQuery(select).trigger('change');
    });
    await page.locator('#world_info option:checked:not([value=""])').first().waitFor({ state: 'detached' });
    assert.doesNotMatch(
        await page.locator('#world_info + .select2').textContent(),
        /Bulk Delete Smoke/u,
        'Deactivating a World Info preset must remove stale global lorebook choices.',
    );

    await presetSelect.evaluate(select => {
        select.value = 'Global Selection Smoke';
        globalThis.jQuery(select).trigger('change');
    });
    await page.locator('#world_info option:checked').filter({ hasText: universeName }).waitFor({ state: 'attached' });
    universeAvailable = false;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.locator('#world_info option').filter({ hasText: universeName }).waitFor({ state: 'detached' });
    const withdrawal = page.locator('.toast-message').filter({ hasText: 'has been withdrawn as a standalone universe' });
    await withdrawal.waitFor();
    assert.equal(await withdrawal.locator('b').count(), 0, 'Withdrawal names must render as text.');
    assert.equal(await page.locator('#world_info option:checked').filter({ hasText: 'Bulk Delete Smoke' }).count(), 1, 'Withdrawal must preserve unrelated selections.');
    await page.locator('#world_info_locks_restore').evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelectorAll('.toast-message').length >= 2);
    assert.equal(await page.locator('#world_info option').filter({ hasText: universeName }).count(), 0, 'Restoring a stale preset must not reintroduce withdrawn universes.');
    await page.unroute('**/api/worldinfo/list', catalogHandler);
}

/** Exercises the author popup and JSON export against synthetic data only. */
async function testUniverseDirectory(page) {
    const name = '9Z Universe Smoke';
    if (!await page.locator('#WorldInfo').isVisible()) await page.locator('#WIDrawerIcon').click();
    await page.locator('#world_editor_select').evaluate((select, name) => {
        select.value = Array.from(select.options).find(option => option.textContent === name).value;
        globalThis.jQuery(select).trigger('change');
    }, name);
    const button = page.locator('#world_universe_info');
    await button.waitFor({ state: 'visible' });
    await page.locator('#world_standalone_universe').uncheck();
    await button.waitFor({ state: 'hidden' });
    await page.locator('#world_standalone_universe').check();
    await button.waitFor({ state: 'visible' });
    await button.click();
    let popup = page.locator('dialog.popup').filter({ has: page.locator('.universe-info-form') });
    assert.equal(await popup.locator('[name=name]').inputValue(), 'Universe Smoke');
    assert.equal(await popup.locator('[name=creator]').inputValue(), 'default-user');
    assert.equal(await popup.locator('[name=nameOverride]').inputValue(), '');
    assert.equal(await popup.locator('[name=creatorOverride]').inputValue(), '');
    await popup.locator('[name=nameOverride]').fill('Canceled title');
    await popup.locator('.popup-button-cancel').click();
    await popup.waitFor({ state: 'detached' });
    await button.click();
    popup = page.locator('dialog.popup').filter({ has: page.locator('.universe-info-form') });
    assert.equal(await popup.locator('[name=nameOverride]').inputValue(), '');
    await popup.locator('[name=nameOverride]').fill('Synthetic Directory Title');
    await popup.locator('[name=description]').fill('<script>synthetic text only</script>');
    await popup.locator('[name=audience]').fill('Explorers');
    await popup.locator('[name=tags]').fill('fantasy, exploration');
    await popup.locator('[name=imageUrl]').fill('https://images.example.test/missing.png');
    await popup.locator('.popup-button-ok').click();
    await popup.waitFor({ state: 'detached' });
    await button.click();
    assert.equal(await popup.locator('[name=nameOverride]').inputValue(), 'Synthetic Directory Title');
    await popup.locator('.popup-button-cancel').click();
    await popup.waitFor({ state: 'detached' });

    const readDownload = async selector => {
        const downloading = page.waitForEvent('download');
        await page.locator(selector).click();
        const download = await downloading;
        const chunks = [];
        for await (const chunk of await download.createReadStream()) chunks.push(chunk);
        return Buffer.concat(chunks).toString('utf8');
    };
    const json = await readDownload('#world_universe_export_json');
    const listing = JSON.parse(json).find(item => item.name === 'Synthetic Directory Title');
    assert.equal(listing.audience, 'Explorers');
    assert.equal(json.includes('SYNTHETIC_SECURE_DIRECTORY_ENTRY'), false);
    assert.equal(await page.locator('#world_universe_export_html').count(), 0);

    const exportedBook = await readDownload('#world_popup_export');
    const imported = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/import'));
    await page.locator('#world_import_file').setInputFiles({
        name: `${name}.json`, mimeType: 'application/json', buffer: Buffer.from(exportedBook),
    });
    const overwrite = page.locator('dialog.popup').filter({ hasText: 'Do you want to overwrite it?' });
    await overwrite.locator('.popup-button-ok').click();
    assert.equal((await imported).ok(), true, 'Re-importing the exported universe must succeed.');
    await page.locator('.toast-message').filter({ hasText: `World Info "${name}" imported successfully!` }).waitFor();
    await button.click();
    assert.equal(await popup.locator('[name=nameOverride]').inputValue(), 'Synthetic Directory Title');
    assert.equal(await popup.locator('[name=description]').inputValue(), listing.description);
    await popup.locator('.popup-button-cancel').click();
    await popup.waitFor({ state: 'detached' });
    const afterImport = JSON.parse(await readDownload('#world_universe_export_json'));
    assert.deepEqual(afterImport.find(item => item.name === listing.name), listing,
        'Exporting and re-importing a universe must preserve its directory information.');
}

/** Checks that surviving image integrations can open their shared key manager. */
async function testChatOnlyControls(page) {
    assert.equal(await page.locator('#cfgConfig, #option_toggle_CFG').count(), 0);
    if (!extensionsEnabled) return;
    for (const key of ['api_key_novel', 'api_key_huggingface']) {
        const button = page.locator(`button.manage-api-keys[data-key="${key}"]`).first();
        await button.waitFor({ state: 'attached' });
        await button.evaluate(element => element.click());
        const manager = page.locator('dialog .secretKeyManager');
        await manager.waitFor({ state: 'visible' });
        assert.equal(await manager.locator('code').textContent(), key);
        await page.keyboard.press('Escape');
        await manager.waitFor({ state: 'detached' });
    }
}

const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'aikobots-frontend-smoke-'));
const configPath = path.join(temporaryRoot, 'config.yaml');
const dataRoot = path.join(temporaryRoot, 'data');
const publicPath = value => value.split(path.sep).join('/');
const committedBundleHashes = await hashDirectory(defaultOutputDirectory);

await fs.mkdir(dataRoot);
await fs.writeFile(configPath, [
    `dataRoot: ${JSON.stringify(publicPath(dataRoot))}`,
    `defaultContentRoot: ${JSON.stringify(publicPath(path.join(projectRoot, 'default', 'content')))}`,
    `defaultScaffoldRoot: ${JSON.stringify(publicPath(path.join(projectRoot, 'default', 'scaffold')))}`,
    'listen: false',
    'browserLaunch:',
    '  enabled: false',
    'enableUserAccounts: false',
    'disableCsrfProtection: true',
    'extensions:',
    `  enabled: ${extensionsEnabled}`,
    '',
].join('\n'));

let server;
let getServerOutput = () => '';
let browser;
const pageErrors = [];
const browserDiagnostics = [];
const fatalBrowserDiagnostics = [];
try {
    const accountStatsBuild = accountStatsOnly ? path.join(temporaryRoot, 'dist') : null;
    if (accountStatsBuild) await buildFrontend(accountStatsBuild);
    const startedServer = await startServer(configPath, dataRoot);
    server = startedServer.child;
    getServerOutput = startedServer.output;
    const port = startedServer.port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const settingsPath = path.join(dataRoot, 'default-user', 'settings.json');
    const settings = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    settings.firstRun = false;
    settings.stmb_settings = normalizeStmbSettings(settings.stmb_settings);
    settings.stmb_settings.profiles[settings.stmb_settings.defaultProfile].modelOverride = 'gpt-4o-mini';
    // The synthetic provider is intercepted in the browser, so keep Clip requests in this tab.
    settings.stmb_settings.profiles[settings.stmb_settings.defaultProfile].streaming = true;
    settings.extension_settings.disabledExtensions = ['tts'];
    await fs.writeFile(settingsPath, `${JSON.stringify(settings, null, 4)}\n`);
    if (accountStatsOnly) {
        const themePath = path.join(dataRoot, 'default-user', 'themes');
        const theme = JSON.parse(await fs.readFile(path.join(themePath, 'Dark Lite.json'), 'utf8'));
        await fs.writeFile(path.join(themePath, 'Synthetic Light.json'), JSON.stringify({
            ...theme, name: 'Synthetic Light', main_text_color: 'rgba(28, 37, 46, 1)',
            blur_tint_color: 'rgba(245, 244, 240, 1)', quote_text_color: 'rgba(22, 66, 82, 1)',
            font_scale: 1.35, mobile_font_scale: 1.35,
        }));
    }
    const worldsPath = path.join(dataRoot, 'default-user', 'worlds');
    await fs.mkdir(worldsPath, { recursive: true });
    await fs.writeFile(path.join(worldsPath, '9Z Universe Smoke.json'), JSON.stringify({ entries: { 0: { uid: 0, content: 'SYNTHETIC_SECURE_DIRECTORY_ENTRY' } } }));
    await fs.mkdir(path.join(dataRoot, '_secure', 'worlds'), { recursive: true });
    await fs.writeFile(path.join(dataRoot, '_secure', 'worlds', 'index.json'), JSON.stringify({ version: 1, books: { '9Z Universe Smoke': { ownerHandle: 'default-user', standaloneUniverse: true } } }));
    await fs.writeFile(path.join(worldsPath, 'Editor Rendering Smoke.json'), JSON.stringify(makeEditorRenderingBook()));
    await fs.writeFile(path.join(worldsPath, 'Extractor Smoke.json'), JSON.stringify({ entries: {
        0: { uid: 0, comment: 'Necklace [STMB Clip]', content: 'Existing necklace details.', key: ['necklace'], keysecondary: [] },
    } }));
    await fs.writeFile(path.join(worldsPath, 'Bulk Delete Smoke.json'), JSON.stringify({
        entries: Object.fromEntries([0, 1, 2].map(uid => [uid, {
            uid,
            key: [`ordinary-${uid}`],
            keysecondary: [],
            comment: `Smoke entry ${uid}`,
            content: `Ordinary smoke content ${uid}`,
        }])),
        originalData: {
            entries: [0, 1, 2].map(uid => ({ uid, keys: [`ordinary-${uid}`], content: `Ordinary smoke content ${uid}` })),
        },
        smokeMetadata: { preserved: true },
    }, null, 4));

    browser = await browserType.launch({ ...(browserPath ? { executablePath: browserPath } : {}), headless: true });
    const page = await browser.newPage();
    if (accountStatsBuild) {
        await page.route(`${baseUrl}/dist/**`, route => route.fulfill({
            path: path.join(accountStatsBuild, new URL(route.request().url()).pathname.slice('/dist/'.length)),
        }));
    }
    const applicationRequests = new Set();

    page.on('request', request => {
        if (['script', 'stylesheet'].includes(request.resourceType())) {
            applicationRequests.add(new URL(request.url()).pathname);
        }
    });
    page.on('pageerror', error => pageErrors.push(error.stack || error.message));
    page.on('console', message => {
        if (['error', 'warning'].includes(message.type()) || /activating extension|extension settings/iu.test(message.text())) {
            const diagnostic = `${message.type()}: ${message.text()}`;
            browserDiagnostics.push(diagnostic);
            if (message.type() === 'error') {
                fatalBrowserDiagnostics.push(diagnostic);
            }
        }
    });
    page.on('requestfailed', request => {
        const diagnostic = `request failed: ${request.url()} ${request.failure()?.errorText || ''}`;
        browserDiagnostics.push(diagnostic);
        fatalBrowserDiagnostics.push(diagnostic);
    });
    page.on('response', response => {
        if (response.status() >= 400) {
            const diagnostic = `response ${response.status()}: ${response.url()}`;
            browserDiagnostics.push(diagnostic);
            fatalBrowserDiagnostics.push(diagnostic);
        }
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#top_chat_bar');
    await page.waitForFunction(() => Boolean(globalThis.SillyTavern?.getContext().SlashCommandParser.commands['stmb-highest']), null, { timeout: 30_000 });

    const requests = [...applicationRequests].sort();
    if (accountStatsOnly) {
        assert.equal(requests.some(request => request.includes('/account-stats-')), false);
        await testAccountStats(page, dataRoot);
        await testWrappedPresentation(page);
        await testWrappedLocalization(page);
        assert.deepEqual(pageErrors, [], 'Account Statistics produced browser errors.');
    } else if (process.argv.includes('--chat-migration') || process.argv.includes('--chat-close')) {
        const avatar = await page.evaluate(async () => {
            const ctx = SillyTavern.getContext();
            const result = await fetch('/api/characters/create', {
                method: 'POST', headers: ctx.getRequestHeaders(),
                body: JSON.stringify({ ch_name: 'Revision Smoke', first_mes: 'Synthetic greeting.' }),
            });
            if (!result.ok) throw new Error('Could not create synthetic character');
            const avatar = await result.text();
            await ctx.getCharacters();
            const current = SillyTavern.getContext();
            await current.selectCharacterById(current.characters.findIndex(character => character.avatar === avatar));
            return avatar;
        });
        if (process.argv.includes('--chat-close')) {
            await testChatClose(page);
        } else {
            await testChatMigration(page, dataRoot, avatar);
        }
        assert.deepEqual(pageErrors, []);
    } else if (process.argv.includes('--chat-revision')) {
        if (process.argv.includes('--zai-before-chat-revision')) await testZaiModelDiscovery(page);
        await testChatRevisionRecovery(page, dataRoot);
        assert.deepEqual(pageErrors, [], 'Chat recovery produced browser errors.');
    } else if (process.argv.includes('--google-retry')) {
        await testGoogleRetryProgress(page);
        assert.deepEqual(pageErrors, [], 'Google retry progress produced browser errors.');
    } else if (process.argv.includes('--zai-models')) {
        await testZaiModelDiscovery(page);
        assert.deepEqual(pageErrors, [], 'Z.AI model discovery produced browser errors.');
    } else if (process.argv.includes('--stmb-clips')) {
        await testChatExtractor(page);
        await testStmbClipJobs(page);
        assert.deepEqual(pageErrors, [], 'Clip jobs produced browser errors.');
    } else if (process.argv.includes('--stmb-prompt-order')) {
        await testStmbPromptOrderControls(page);
        assert.deepEqual(pageErrors, [], 'STMB prompt ordering produced browser errors.');
        assert.deepEqual(fatalBrowserDiagnostics.filter(diagnostic => diagnostic.includes('/api/settings/save')), [], 'STMB prompt ordering interrupted a settings save.');
    } else if (process.argv.includes('--manage-chats')) {
        await testManageChatsSorting(page);
        assert.deepEqual(pageErrors, [], 'Manage Chats sorting produced browser errors.');
    } else if (layoutsOnly) {
        await page.evaluate(() => new Promise(resolve => {
            const context = globalThis.SillyTavern.getContext();
            context.eventSource.once(context.eventTypes.APP_READY, resolve);
        }));
        await testLayoutSizing(page);
        assert.deepEqual(pageErrors, [], 'Layout checks produced browser errors.');
    } else {
        assert.deepEqual(fatalBrowserDiagnostics, [], `Fatal browser diagnostics: ${fatalBrowserDiagnostics.join('\n')}`);
        assert.ok(requests.length <= 12, `Expected at most 12 startup JS/CSS requests, got ${requests.length}: ${requests.join(', ')}`);
        assert.deepEqual(pageErrors, [], `Browser page errors: ${pageErrors.join('\n')}\nRequests: ${requests.join(', ')}`);
        assert.ok(requests.includes('/dist/stmb.js'), `STMB bundle was not loaded. Requests: ${requests.join(', ')}`);
        assert.equal(requests.includes('/dist/chunks/builtins.js'), extensionsEnabled, `Built-ins bundle loading did not match the extension setting. Requests: ${requests.join(', ')}`);
        assert.ok(requests.every(request => request.startsWith('/dist/') || request.startsWith('/css/layouts/') || request === '/css/user.css'), `Unexpected source request: ${requests.join(', ')}`);
        assert.ok(requests.every(request => !/(?:kokoro|pdf|epub)/iu.test(request)), `Optional engine loaded during startup: ${requests.join(', ')}`);
        assert.equal(await page.locator('#tts_provider').count(), 0, 'Disabled TTS built-in executed.');
        assert.equal(await page.locator('#tts-css').count(), 0, 'Disabled TTS built-in style was applied.');
        assert.equal(await page.evaluate(() => Boolean(globalThis.SillyTavern)), true, 'globalThis.SillyTavern is unavailable.');
        assert.equal(await page.locator('#world_info_locks_bar').count(), 1, 'Core World Info Locks bar was not initialized exactly once with extensions disabled.');
        assert.equal(await page.evaluate(() => Boolean(globalThis.SillyTavern.getContext().SlashCommandParser.commands.wipreset)), true, 'Core /wipreset command was not registered with extensions disabled.');
        assert.equal(await page.locator('#stmb-menu-item').count(), 1, 'STMB menu was not initialized.');
        assert.equal(await page.locator('#stmb-jobs-topbar-button[aria-controls="top_chat_stmb_jobs"]').count(), 1, 'STMB jobs UI was not initialized.');
        assert.equal(await page.locator('#aiko-layout-css[href="css/layouts/classic.css"]').count(), 1, 'Selected runtime layout link was not retained.');
        await testAccountStats(page, dataRoot);
        await testAdditionalParameters(page);
        await testGoogleInteractionsSampling(page);
        await testGoogleRetryProgress(page);
        await testDataMaidMultiSelect(page, fatalBrowserDiagnostics);
        await testStmbSettingsControls(page);
        await testStmbPromptOrderControls(page);
        assert.deepEqual(fatalBrowserDiagnostics, [], `Unexpected Data Maid browser diagnostics: ${fatalBrowserDiagnostics.join('\n')}`);
        await testWorldInfoPresetSelectionUi(page);
        await testUniverseDirectory(page);
        await testWorldInfoReadOnlyRendering(page);
        await testWorldInfoBulkDelete(page, fatalBrowserDiagnostics);
        assert.deepEqual(fatalBrowserDiagnostics, [], `Unexpected World Info bulk-delete diagnostics: ${fatalBrowserDiagnostics.join('\n')}`);
        await testLayoutSizing(page);
        assert.deepEqual(fatalBrowserDiagnostics, [], `Unexpected layout diagnostics: ${fatalBrowserDiagnostics.join('\n')}`);
        await testChatExtractor(page);
        await testStmbClipJobs(page);
        await testManageChatsSorting(page);
        await testChatOnlyControls(page);
        await testZaiModelDiscovery(page);
        assert.deepEqual(pageErrors, [], 'Chat extraction produced browser errors.');
    }
    assert.equal(await page.evaluate(async () => (await (await globalThis.fetch('/version')).json()).pkgVersion), '6.0.0', 'Runtime version is not v6.');
    assert.deepEqual(await hashDirectory(defaultOutputDirectory), committedBundleHashes, 'Production startup modified committed frontend artifacts.');
    console.log(`Frontend ${browserName} smoke passed with ${requests.length} JS/CSS requests: ${requests.join(', ')}`);
} catch (error) {
    throw new Error(`${error.message}\nPage errors:\n${pageErrors.join('\n')}\nBrowser diagnostics:\n${browserDiagnostics.join('\n')}\n${getServerOutput()}`, { cause: error });
} finally {
    await browser?.close();
    await stopServer(server);
    await fs.rm(temporaryRoot, { recursive: true, force: true });
}
