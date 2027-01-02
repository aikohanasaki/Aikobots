import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as tiers from '../public/scripts/stmb-tiers.js';
import * as summaries from '../public/scripts/stmb-summary.js';
import { buildConsolidationRecoveryContext, saveConsolidationBatch } from '../public/scripts/stmb-consolidation-commit.js';
import { hasValidConsolidationSources } from '../src/stmb-consolidation-commit.js';
import { getRegenerationEligibility } from '../public/scripts/stmb-regeneration.js';
import { filterStmbMemoryRole, hasStmbSharedRoles } from '../public/scripts/stmb-group-policy.js';

const source = fs.readFileSync(new URL('../public/scripts/stmb.js', import.meta.url), 'utf8');
const stmbFunction = name => source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}$`, 'm'))[0];

test('tier selection rejects invalid values and preserves ascending opt-in order', () => {
    for (const invalid of [0, 18, 16.7, null, undefined, '', 'abc', true, [1]]) {
        assert.throws(() => tiers.requireSummaryTarget(invalid), RangeError);
    }
    assert.deepEqual(tiers.normalizeAutoConsolidationTargetTiers([17, '7', 0, 7.5, 18, 17]), [7, 17]);
    assert.deepEqual(tiers.normalizeAutoConsolidationTargetTiers([]), []);
    for (const value of ['', 0, -1, 0.5]) assert.equal(summaries.normalizeSummaryMinChildren(value), 1);
    assert.equal(summaries.normalizeSummaryMinChildren(undefined), 5);
});

test('consolidation previews the draft minimum and commits it on blur or submit', async () => {
    const popups = fs.readFileSync(new URL('../public/scripts/stmb-popups.js', import.meta.url), 'utf8');
    const fn = popups.match(/async function showSummaryConsolidationOptionsPopup\([\s\S]*?^}$/m)[0];
    const input = Object.assign(new EventTarget(), { value: '5' });
    const saved = [];
    const show = vm.runInNewContext(`(${fn})`, {
        normalizeSummaryMinChildren: summaries.normalizeSummaryMinChildren,
        escapeHtml: String, translate: String, DOMPurify: { sanitize: String },
        POPUP_TYPE: { TEXT: 1 }, POPUP_RESULT: { AFFIRMATIVE: 1 },
        Popup: class {
            constructor(html, type, value, options) {
                this.options = options;
                this.okButton = { style: {} };
                this.dlg = Object.assign(new EventTarget(), {
                    querySelector: selector => selector === '#stmb-summary-required-min' ? input : null,
                    querySelectorAll: () => [{ checked: true, value: '1' }, { checked: true, value: '2' }],
                });
            }
            show() {
                assert.equal(this.okButton.disabled, true);
                input.value = '';
                input.dispatchEvent(new Event('input'));
                assert.equal(input.value, '');
                input.value += '2';
                input.dispatchEvent(new Event('input'));
                assert.equal(input.value, '2');
                assert.equal(this.okButton.disabled, false);
                assert.deepEqual(saved, []);
                input.value = '2.5';
                input.dispatchEvent(new Event('input'));
                assert.equal(input.value, '2.5');
                input.dispatchEvent(new Event('blur'));
                assert.equal(input.value, '2');
                assert.deepEqual(saved, [2]);
                input.value = '';
                input.dispatchEvent(new Event('input'));
                this.result = 1;
                assert.equal(this.options.onClosing(this), true);
                assert.equal(input.value, '1');
                this.options.onClose();
                return this.result;
            }
        },
    });
    const result = await show({ onPersist: payload => saved.push(payload.requiredMin) });
    assert.equal(result.requiredMin, 1);
    assert.deepEqual(saved, [2, 1]);
});

test('all target selectors have intact translations and only Cosmogony has no implicit parent', () => {
    for (const locale of ['de-de', 'fr-fr', 'ja-jp', 'pt-pt', 'ru-ru']) {
        const labels = JSON.parse(fs.readFileSync(new URL(`../public/locales/${locale}.json`, import.meta.url), 'utf8'));
        for (const { key } of tiers.SUMMARY_TARGETS) {
            assert.match(labels['STMemoryBooks_Tier_' + key], /^[^?\uFFFD]+$/, locale + ' ' + key);
        }
    }
    const prompt = '{{stmbchildtier}}|{{stmbtier}}|{{stmbparenttier}}';
    assert.equal(summaries.resolveSummaryPromptPlaceholders(prompt, { targetTier: 16 }), 'Canon|Pantheon|Cosmogony');
    assert.equal(summaries.resolveSummaryPromptPlaceholders(prompt, { targetTier: '17' }), 'Pantheon|Cosmogony|');
    assert.equal(summaries.resolveSummaryPromptPlaceholders(prompt, { targetTier: 17, parentTier: 1 }), 'Pantheon|Cosmogony|Arc');
});

test('legacy type-only summaries retain tier numbering and protect their children from regeneration', () => {
    const child = { uid: 1, stmemorybooks: true, type: 'Pantheon', comment: '[PANTHEON 001]' };
    const parent = { uid: 2, stmemorybooks: true, type: ' CoSmOgOnY ', comment: '[COSMOGONY 003]', stmbSourceEntryUids: [1] };
    const data = { entries: { 1: child, 2: parent } };
    assert.equal(summaries.getNextSummaryNumber(data, 17), 4);
    assert.deepEqual(summaries.identifyEligibleSummarySourceEntries(data.entries, 1), []);
    assert.deepEqual(summaries.identifyEligibleSummarySourceEntries(data.entries, 17), [child]);
    assert.equal(getRegenerationEligibility(parent, data).kind, 'consolidation');
    assert.equal(getRegenerationEligibility(child, data).reason, 'active-parent');
    data.entries[3] = { ...child };
    assert.throws(() => summaries.verifySummarySourceFingerprints(data, { 1: summaries.fingerprintLorebookEntry(child) }), { type: 'StmbSourceChanged' });
});

function createAutoPromptFlow(settings, hooks) {
    const state = {};
    const code = ['maybePromptAutoConsolidation', 'clearAutoConsolidationPromptState', 'runPostConsolidationCommitFlow'].map(stmbFunction).join('\n');
    return vm.runInNewContext(code + '\n;({check: maybePromptAutoConsolidation, after: runPostConsolidationCommitFlow})', {
        ...tiers, ...summaries, hasStmbSharedRoles, filterStmbMemoryRole,
        getModuleSettings: () => settings, getStmbState: () => state,
        console: { error: () => assert.fail('Prompt failed') },
        ...hooks,
    });
}

test('auto prompts skip unready and previously offered tiers, count group entries once and stop after Cosmogony', async () => {
    const settings = { autoConsolidationPromptEnabled: true, autoConsolidationTargetTiers: [17, 7, 1], summaryTierMinimums: { 7: 2, 17: 1 } };
    const entries = [
        { stmemorybooks: true, type: 'epic', STMB_memoryRole: 'group' },
        { stmemorybooks: true, type: 'epic', STMB_memoryRole: 'character' },
        { stmemorybooks: true, type: 'epic', STMB_memoryRole: 'group', disable: true },
        { stmemorybooks: true, type: 'pantheon', STMB_memoryRole: 'group' },
    ];
    let reads = 0;
    const opened = [];
    const { check, after } = createAutoPromptFlow(settings, {
        loadWorldInfo: async () => { reads++; return { entries }; },
        showAutoConsolidationPromptPopup: async () => true,
        showSummaryConsolidationPopup: async options => opened.push([options.initialTargetTier, options.initialLorebookName]),
    });
    await check(1, { lorebookName: 'Selected' });
    assert.deepEqual(opened, [[17, 'Selected']]);
    assert.equal(reads, 1);
    await after({ created: 1, normalizedTargetTier: 15, lorebookName: 'Selected' });
    assert.equal(opened.length, 1);
    await after({ created: 1, normalizedTargetTier: 17, lorebookName: 'Selected' });
    assert.equal(reads, 2);
    settings.summaryTierMinimums[7] = 1;
    await after({ created: 1, normalizedTargetTier: 6, lorebookName: 'Selected' });
    assert.deepEqual(opened[1], [7, 'Selected']);

    settings.autoConsolidationTargetTiers = [1, 2];
    for (let i = 0; i < 5; i++) {
        entries.push({ stmemorybooks: true, type: 'memory', STMB_memoryRole: 'group' });
        entries.push({ stmemorybooks: true, type: 'arc', STMB_memoryRole: 'group' });
    }
    await check(1, { lorebookName: 'Selected' });
    await check(1, { lorebookName: 'Selected' });
    assert.deepEqual(opened.slice(2), [[1, 'Selected'], [2, 'Selected']]);
});

test('declined consolidation prompts stay suppressed independently until the count changes or that tier commits', async () => {
    const settings = { autoConsolidationPromptEnabled: true, autoConsolidationTargetTiers: [2, 3], summaryTierMinimums: { 2: 1, 3: 1 } };
    const entries = ['arc', 'chapter'].map(type => ({ stmemorybooks: true, type }));
    const prompts = [];
    const { check, after } = createAutoPromptFlow(settings, {
        loadWorldInfo: async () => ({ entries }),
        showAutoConsolidationPromptPopup: async ({ targetLabel, eligibleCount }) => {
            prompts.push([targetLabel, eligibleCount]);
            return false;
        },
    });
    const options = { lorebookName: 'Selected' };
    for (let i = 0; i < 3; i++) {
        entries.push({ stmemorybooks: true, type: 'memory' });
        await check(1, options);
    }
    assert.deepEqual(prompts, [['chapter', 1], ['book', 1]]);

    entries.push({ stmemorybooks: true, type: 'arc' });
    await check(1, options);
    await check(1, options);
    assert.deepEqual(prompts.slice(2), [['chapter', 2]]);

    await after({ ...options, created: 1, normalizedTargetTier: 2 });
    await check(1, options);
    assert.deepEqual(prompts.slice(3), [['chapter', 2]]);
});

test('manual repair sends canonical group source UIDs and fingerprints, then releases the task before follow-up', async () => {
    const code = ['getSummarySourceUid', 'buildSummarySourceFingerprints', 'commitSummaryCandidates', 'buildSummaryRepairHandler'].map(stmbFunction).join('\n');
    const data = { entries: {
        42: { uid: 42, comment: '[014] First', type: 'canon', stmemorybooks: true, STMB_memoryRole: 'group' },
        0: { uid: 0, comment: '[015] Second', type: 'canon', stmemorybooks: true, STMB_memoryRole: 'group' },
    } };
    const events = [];
    let request;
    const handler = vm.runInNewContext(code + '\n; buildSummaryRepairHandler', {
        ...tiers, ...summaries, lastFailedSummaryContext: null,
        createStmbTask: () => ({ cleanup: () => events.push('idle') }),
        loadWorldInfo: async () => structuredClone(data),
        buildConsolidationRecoveryContext, buildStmbSceneContext: () => ({}), createAikobotsUuid: () => 'run',
        normalizeLorebookEntrySettings: () => ({}), getModuleSettings: () => ({}),
        throwIfStmbAborted() {}, getLorebookStorageForRequest: () => 'user', saveConsolidationBatch,
        commitStmbSummaries: async pending => {
            request = pending;
            events.push('saved');
            return { createdEntries: [{ uid: 43 }] };
        },
        worldInfoCache: new Map(), refreshStmbMacroCache() {}, applyPostSummarySaveLorebookEffects() {}, showOrderClampNotifications() {},
        runPostConsolidationCommitFlow: async ({ created }) => events.push('follow-up ' + created),
        completeConsolidationCheckpoints: async () => events.push('complete'),
    });
    const repair = handler({ normalizedTargetTier: 16, lorebookName: 'Book', selectedEntryIds: ['42', '0'] });
    // Each prompt number identifies one entry, even when the entries share the group role.
    const prompt = summaries.buildSummaryAnalysisPrompt({
        briefs: summaries.buildBriefsFromEntries(Object.values(data.entries)), targetTier: 16, promptText: 'Summarize.',
    });
    assert.ok(prompt.includes('=== Canon 001 ===\nTitle: [014] First'));
    assert.ok(prompt.includes('=== Canon 002 ===\nTitle: [015] Second'));
    for (const { displayIds, uids } of [
        { displayIds: ['001'], uids: ['42'] },
        { displayIds: ['001', '002'], uids: ['42', '0'] },
    ]) {
        await repair(JSON.stringify({ summaries: [{ title: 'Test', summary: 'Test', member_ids: displayIds }] }));
        assert.deepEqual(events, ['saved', 'idle', 'follow-up 1', 'complete']);
        events.length = 0;
        assert.deepEqual(request.summaryCandidates[0].memberIds, uids);
        for (const uid of uids) {
            assert.equal(request.sourceFingerprints[uid], summaries.fingerprintLorebookEntry(data.entries[uid]));
        }
        summaries.verifySummarySourceFingerprints(data, request.sourceFingerprints, uids);
        assert.equal(hasValidConsolidationSources(data, request), true);
    }
    await assert.rejects(repair('bad JSON'));
    assert.deepEqual(events, ['idle']);
});
