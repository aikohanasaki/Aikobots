import { randomUUID } from 'node:crypto';
import { buildBriefsFromEntries, buildSummaryAnalysisPrompt, createSummaryCandidatesFromResponse, fingerprintLorebookEntry,
    getSummaryTierLabel, identifyManagedSummaryEntries, migrateLorebookSummarySchema, parseSummaryJsonResponse,
    resolveSelectedSummarySourceEntries, buildConsolidationKeywordPrompt, parseConsolidationKeywordsResponse,
    resolveConsolidationCandidateKeywords, STMB_SUMMARY_RESPONSE_SCHEMA } from '../public/scripts/stmb-summary.js';
import { normalizeLorebookEntrySettings, parseSequenceFromTitle } from '../public/scripts/stmb-core.js';
import { isSummaryTarget } from '../public/scripts/stmb-tiers.js';
import { hasStmbSharedRoles } from '../public/scripts/stmb-group-policy.js';
import { stableHashString } from '../public/scripts/hashing.js';
import { stmbOperationConflict } from './stmb-operations.js';
import { readStmbConsolidationRecovery, writeStmbConsolidationRecovery } from './stmb-consolidation-commit.js';
import { commitSummaryBatch } from './endpoints/stmb.js';
import { withLorebookManagementTransaction } from './lorebook-repository.js';

/** Admit only exact ordinary sources. A summary job holds no copy of the original memories. */
export function normalizeConsolidationJob(body, provider) {
    const { id, lorebookName, scene, summary } = body;
    const { targetTier, sources, titleFormat, promptText, maxItemsPerPass, maxPasses, requiredMin, tokenTarget } = summary;
    if (!isSummaryTarget(targetTier) || !Array.isArray(sources) || !sources.length || new Set(sources.map(item => item.uid)).size !== sources.length
        || typeof promptText !== 'string' || !promptText.trim() || typeof titleFormat !== 'string' || !titleFormat.trim()
        || ![maxItemsPerPass, maxPasses, requiredMin, tokenTarget].every(value => Number.isSafeInteger(value) && value > 0)
        || requiredMin > sources.length || scene?.chatRef?.type !== 'character' || scene.chatId !== scene.chatRef.fileName
        || !scene.chatId || typeof scene.chatRef.avatarUrl !== 'string' || !scene.chatRef.avatarUrl) throw stmbOperationConflict();
    return {
        id, type: 'consolidation', lorebookName, provider, targetTier, titleFormat, promptText, maxItemsPerPass, maxPasses, requiredMin, tokenTarget,
        scene: { chatId: scene.chatId, characterName: String(scene.characterName || ''),
            chatRef: { type: 'character', avatarUrl: scene.chatRef.avatarUrl, fileName: scene.chatId } },
        sources: sources.map(({ uid, hash }) => {
            if (!Number.isSafeInteger(uid) || typeof hash !== 'string') throw stmbOperationConflict();
            return { uid, hash };
        }),
        order: summary.order?.filter(key => typeof key === 'string'),
        preview: body.preview === true, disableOriginals: summary.disableOriginals === true,
        summaryEntrySettings: normalizeLorebookEntrySettings(summary.summaryEntrySettings),
        skipStructuredOutput: summary.skipStructuredOutput === true,
    };
}

/** Resolve the selected subset in chronology order, excluding already committed sources. */
export function consolidationSources(input, book, checkpoint = {}) {
    if (hasStmbSharedRoles(Object.values(book.entries))) throw stmbOperationConflict();
    migrateLorebookSummarySchema(book);
    const pending = input.sources.filter(item => !(checkpoint.consumed || []).includes(String(item.uid)));
    const entries = resolveSelectedSummarySourceEntries(book.entries, input.targetTier, pending.map(item => String(item.uid)));
    if (entries.length !== pending.length || pending.some(item => stableHashString(fingerprintLorebookEntry(book.entries[item.uid])) !== item.hash)) throw stmbOperationConflict();
    return entries;
}

/** Advance one paid provider request. Keep completed passes and enrichment across worker restarts. */
export async function generateConsolidationStep(input, book, checkpoint, request) {
    const entries = consolidationSources(input, book, checkpoint || {});
    const { targetTier, promptText, order, preview } = input;
    const step = checkpoint || {};
    step.candidates ||= [];
    if (!step.analysisDone) {
        const previous = identifyManagedSummaryEntries(book.entries, targetTier).at(-1);
        const remaining = entries.filter(entry => !step.candidates.some(candidate => candidate.memberIds.includes(String(entry.uid))));
        const batch = remaining.slice(0, input.maxItemsPerPass);
        const latest = step.candidates.at(-1);
        const prompt = buildSummaryAnalysisPrompt({
            briefs: buildBriefsFromEntries(batch), targetTier, promptText, blockOrder: order, lockedSummaries: step.locked || [],
            previousSummary: latest?.summary || previous?.content, previousOrder: latest ? step.previousOrder : parseSequenceFromTitle(previous?.comment),
        });
        const schema = input.skipStructuredOutput ? null : { name: 'stmb_summary', strict: true, value: STMB_SUMMARY_RESPONSE_SCHEMA };
        const response = await request(prompt, schema);
        const { summaryCandidates, leftovers } = createSummaryCandidatesFromResponse(parseSummaryJsonResponse(response), batch, { allowAmbiguousAssignments: preview });
        const consumed = batch.length - leftovers.length;
        step.pass = (step.pass || 0) + 1;
        step.previousOrder = step.pass * 10 + summaryCandidates.length - 1;
        step.candidates.push(...summaryCandidates);
        step.analysisDone = consumed === 0 || step.pass >= input.maxPasses || consumed === remaining.length
            || (step.pass > 1 && consumed < input.requiredMin);
        if (!step.analysisDone) return { state: 'queued', draft: step };
        if (!step.candidates.length) throw stmbOperationConflict();
        if (step.candidates.some(candidate => !candidate.keywords.length)) return { state: 'queued', draft: step };
    }
    const missing = step.candidates.find(candidate => !candidate.keywords.length);
    if (missing) {
        const keywords = parseConsolidationKeywordsResponse(await request(buildConsolidationKeywordPrompt(missing.summary, targetTier)));
        const result = await resolveConsolidationCandidateKeywords(missing, () => keywords, {
            fallbackKeywords: missing.memberIds.flatMap(uid => book.entries[uid].key || []),
        });
        missing.keywords = result.keywords;
        if (step.candidates.some(candidate => !candidate.keywords.length)) return { state: 'queued', draft: step };
    }
    step.sourceFingerprints = Object.fromEntries(entries.map(entry => [String(entry.uid), fingerprintLorebookEntry(entry)]));
    step.batchId = randomUUID();
    step.batchCreatedAt = Date.now();
    return { state: preview ? 'awaiting_approval' : 'saving', draft: step };
}



/** Use the existing batch receipt to recover a save, then advance to any unassigned sources. */
export async function saveConsolidationJob(user, input, draft) {
    const { candidates, rejected = [], batchId, batchCreatedAt } = draft;
    const { lorebookName, targetTier, titleFormat, disableOriginals, summaryEntrySettings } = input;
    const consumed = [...new Set([...(draft.consumed || []), ...[...candidates, ...rejected].flatMap(item => item.memberIds)])];
    const locked = [...(draft.locked || []), ...candidates];
    if (candidates.length) {
        await withLorebookManagementTransaction(async transaction => {
            const sourceIds = candidates.flatMap(item => item.memberIds);
            // A recovered write may already have disabled the originals. Use the exact pre-write request.
            const request = { batchId, batchCreatedAt, lorebookName, storage: 'user', targetTier, titleFormat, disableOriginals,
                summaryEntrySettings, summaryCandidates: candidates, sourceIds, sourceFingerprints: draft.sourceFingerprints };
            await commitSummaryBatch({ user, stmbJobId: input.id }, transaction, request, true);
            const receipt = readStmbConsolidationRecovery(user.profile.handle, batchId);
            if (receipt?.state === 'saved') {
                writeStmbConsolidationRecovery(user.profile.handle, { ...receipt, state: 'completed', updatedAt: Date.now() });
            }
        });
    }
    if (input.preview && consumed.length < input.sources.length) return { state: 'queued', draft: { consumed, locked } };
    return { state: 'completed', result: { type: 'consolidation', lorebookName, targetTier, created: locked.length } };
}
