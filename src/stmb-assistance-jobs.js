import { compiledSceneToText } from '../public/scripts/stmb-core.js';
import { isClipEntryTitle } from '../public/scripts/stmb-combine-clips-policy.js';
import { appendClipBullet, getClipHeadlineFromTitle, hasDuplicateBullet } from '../public/scripts/stmb-clip-prompt.js';
import { readFormattedClip, withClipFormatData } from '../public/scripts/stmb-clip-format-policy.js';
import { CLIP_REVIEW_ENTRY_TITLE, LEGACY_CLIP_REVIEW_ENTRY_TITLE, CLIP_REVIEW_METADATA_KEY, CLIP_LONG_ENTRY_TOKEN_THRESHOLD,
    MEMORY_ASSISTANCE_MODE_AUTOMATIC, MEMORY_ASSISTANCE_MODE_SUGGEST, MEMORY_ASSISTANCE_MODE_UPDATE_AND_SUGGEST,
    normalizeMemoryAssistanceMode, packClipReviewBatches, parseClipReviewResponse, parseClipSuggestionsResponse,
    buildMessageSource, buildReviewPrompt, buildTopicPrompt, makeClipReviewRecord, renderClipReviewReport } from '../public/scripts/stmb-clip-review-policy.js';
import { createLorebookEntry, initializeLorebookEntryDefaults } from './endpoints/stmb.js';
import { getLorebookForManagement, withLorebookManagementTransaction } from './lorebook-repository.js';
import { hashStmbRollbackState } from './stmb-rollback.js';
import { stmbOperationConflict } from './stmb-operations.js';
import { resolveSqliteLogicalChatReference } from './endpoints/chats.js';
import { withChatSaveLock } from './chat-storage.js';

/** Keep the generation configuration, but resolve Clip records from ordinary storage at execution. */
export function normalizeAssistanceJob(input, body) {
    const { mode, threshold, topicPrompt } = body;
    if (normalizeMemoryAssistanceMode(mode) !== mode || mode === 'off' || typeof topicPrompt !== 'string'
        || !Number.isSafeInteger(threshold) || threshold < 1000) throw stmbOperationConflict();
    return { ...input, type: 'memoryAssistance', mode, threshold, topicPrompt, preview: false };
}

function getRecords(book) {
    return Object.values(book.entries).filter(entry => isClipEntryTitle(entry.comment) && !entry.disable)
        .sort((left, right) => String(left.comment || '').localeCompare(String(right.comment || ''))).map(makeClipReviewRecord);
}

/** Checkpoint each topic or update request separately. Selection and token approval release the slot. */
export async function generateAssistanceStep(input, book, scene, draft, request) {
    const { mode, threshold } = input;
    const records = getRecords(book);
    const automatic = mode === MEMORY_ASSISTANCE_MODE_AUTOMATIC;
    const suggest = mode === MEMORY_ASSISTANCE_MODE_SUGGEST || mode === MEMORY_ASSISTANCE_MODE_UPDATE_AND_SUGGEST;
    const step = draft || { candidates: [], topicSuggestions: [], index: 0 };
    if (!step.selectedUids && !automatic && mode !== MEMORY_ASSISTANCE_MODE_SUGGEST && records.length > 5) {
        step.approval = { kind: 'memoryAssistanceSelection', records: records.map(({ uid, title, type, topic, keywords, content }) => ({
            uid, title, type, topic, keywords, estimatedTokens: Math.ceil(content.length / 4),
        })) };
        return { state: 'awaiting_approval', draft: step };
    }
    const selected = mode === MEMORY_ASSISTANCE_MODE_SUGGEST ? [] : records.filter(record => !step.selectedUids || step.selectedUids.includes(record.uid));
    const batches = packClipReviewBatches(selected, compiledSceneToText(scene), threshold);
    const topic = suggest && !step.suggestionPassCompleted;
    const batch = batches[step.index];
    if (!topic && !batch) return { state: 'saving', draft: step };
    const prompt = topic ? buildTopicPrompt(input.topicPrompt, scene, records) : buildReviewPrompt(input.profile.promptText, scene, batch);
    const estimatedTokens = Math.ceil(prompt.length / 4) + (topic ? 400 : 800);
    if (!automatic && estimatedTokens > threshold && !step.runOnce) {
        step.approval = { kind: 'memoryAssistanceTokenWarning', threshold, estimatedTokens };
        return { state: 'awaiting_approval', draft: step };
    }
    delete step.runOnce;
    const response = await request(prompt);
    if (topic) {
        step.topicSuggestions = parseClipSuggestionsResponse(response, records, scene.metadata);
        step.suggestionPassCompleted = true;
    } else {
        step.candidates.push(...parseClipReviewResponse(response, batch, scene.messages).map(candidate => ({
            ...candidate, messageSource: buildMessageSource(scene),
        })));
        step.index++;
    }
    return { state: step.index < batches.length ? 'queued' : 'saving', draft: step };
}

/** Commit automatic additions and their report as one ordinary-book mutation. */
export async function saveAssistanceJob(user, input, draft, capture) {
    const { lorebookName, mode, attribution } = input;
    const automatic = mode === MEMORY_ASSISTANCE_MODE_AUTOMATIC;
    const result = { type: input.type, lorebookName, mode, status: automatic ? 'automatic' : 'complete', candidateCount: 0, topicSuggestionCount: 0 };
    return withLorebookManagementTransaction(async transaction => {
        const { data } = getLorebookForManagement(user, lorebookName, false, 'user', { rejectSecureShadow: true });
        const reports = Object.values(data.entries).filter(entry => [CLIP_REVIEW_ENTRY_TITLE, LEGACY_CLIP_REVIEW_ENTRY_TITLE].includes(entry.comment));
        if (!attribution || reports.length > 1) throw stmbOperationConflict();
        if (reports[0]?.STMB_assistanceJobId === attribution) return reports[0][CLIP_REVIEW_METADATA_KEY].result;
        if (input.bookVersion !== hashStmbRollbackState(data)) throw stmbOperationConflict();
        if (!reports.length && !draft.index && !draft.suggestionPassCompleted) return result;
        const chat = await resolveSqliteLogicalChatReference(user.directories, input.scene.chatRef);
        if (!chat.storageHealthy) throw stmbOperationConflict();
        return withChatSaveLock(chat.sqlitePath, async () => {
            const scene = await capture(user, input);
            const candidates = [];
            let appliedCount = 0;
            for (const candidate of draft.candidates) {
                if (!automatic || candidate.type === 'topical') {
                    candidates.push(candidate);
                    continue;
                }
                const entry = data.entries[candidate.uid];
                if (!entry || makeClipReviewRecord(entry).contentHash !== candidate.contentHash) throw stmbOperationConflict();
                const headline = getClipHeadlineFromTitle(entry.comment);
                const text = candidate.additions[0].text;
                if (hasDuplicateBullet(entry.content, text)) continue;
                const content = appendClipBullet(entry, text, headline);
                if (Math.ceil(content.length / 4) > CLIP_LONG_ENTRY_TOKEN_THRESHOLD) {
                    candidates.push(candidate);
                    continue;
                }
                const formatted = readFormattedClip(entry);
                entry.content = content;
                if (formatted) entry.data = withClipFormatData(entry.data, formatted.template, headline);
                appliedCount++;
            }
            const report = reports[0] || createLorebookEntry(data);
            if (!reports.length) initializeLorebookEntryDefaults(report, { vectorized: false, selective: true, order: 20, position: 0 });
            const { chatId, sceneStart, sceneEnd, sceneStartUuid, sceneEndUuid } = scene.metadata;
            const metadata = { version: 2, status: result.status, generatedAt: new Date().toISOString(),
                chatId, sceneStart, sceneEnd, sceneStartUuid, sceneEndUuid, candidates, appliedCount,
                topicSuggestions: draft.topicSuggestions, reviewCount: automatic ? candidates.length : 0,
                suggestionPassCompleted: draft.suggestionPassCompleted === true };
            Object.assign(result, { candidateCount: candidates.length, topicSuggestionCount: draft.topicSuggestions.length, appliedCount });
            Object.assign(report, { comment: CLIP_REVIEW_ENTRY_TITLE, content: renderClipReviewReport(metadata),
                disable: true, constant: false, vectorized: false, selective: true, preventRecursion: true, delayUntilRecursion: false,
                [CLIP_REVIEW_METADATA_KEY]: { ...metadata, result }, STMB_assistanceJobId: attribution });
            await transaction.save(user, lorebookName, data, 'user');
            return result;
        });
    });
}
