import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { accountKey } from './account-stats-store.js';
import { activeSessionStore } from './active-session-store.js';
import { getBackgroundUser, withUserRecordLock } from './users.js';
import { claimScheduledGenerationJob } from './generation-job-store.js';
import { generationShutdown, startTrackedGenerationTask } from './generation-drain.js';
import { getGenerationJobLimits, handleChatCompletionsGenerate } from './endpoints/backends/chat-completions.js';
import { captureStmbJobScene, saveStmbMemory, saveStmbGroupMemory } from './endpoints/stmb.js';
import { captureClipMessages, normalizeClipJob, resolveClipInputs, saveClipJob } from './stmb-clip-jobs.js';
import { normalizeAssistanceJob, generateAssistanceStep, saveAssistanceJob } from './stmb-assistance-jobs.js';
import { normalizeConsolidationJob, consolidationSources, generateConsolidationStep, saveConsolidationJob } from './stmb-consolidation-jobs.js';
import { getSummaryTierLabel } from '../public/scripts/stmb-summary.js';
import { prepareRegenerationJob, saveRegenerationJob } from './stmb-regeneration-jobs.js';
import { normalizeSidePromptJob, prepareSidePromptJob, saveSidePromptJob } from './stmb-sideprompt-jobs.js';
import { hasCompleteSidePromptFormat } from '../public/scripts/stmb-sideprompt-text.js';
import { normalizeTopicalClipDraftBody } from '../public/scripts/stmb-clip-prompt.js';
import { resolveSqliteLogicalChatReference } from './endpoints/chats.js';
import { getLorebookForManagement } from './lorebook-repository.js';
import { isReservedRecommendedTemplateSource } from './recommended-chat-template-store.js';
import { resolveStmbOperations } from './stmb-operation-service.js';
import { hashStmbRollbackState } from './stmb-rollback.js';
import { stmbOperationConflict } from './stmb-operations.js';
import { actOnStmbJob, admitStmbJobBatch, pinStmbJobBook, claimStmbJob, listStmbJobs, readStmbJob, releaseStmbProvider, renewStmbClaim, updateStmbClaim } from './stmb-job-store.js';
import { getStmbContextSetting, resolveStmbContextSettingEntries } from './stmb-context-settings.js';
import { isValidAikobotsUuid } from '../public/scripts/chat-identities.js';
import { assembleMemoryPromptText } from '../public/scripts/stmb-memory-prompt.js';
import { applyStmbGroupPolicy } from '../public/scripts/stmb-group-policy.js';
import { findOverlappingManagedMemoryEntry, getStmbProviderTruncationCode, parseStructuredMemoryResponse, STMB_DEFAULT_MEMORY_SCHEMA } from '../public/scripts/stmb-core.js';

const providers = new Set(['openai', 'openrouter', 'groq', 'deepseek', 'mistralai', 'claude', 'xai', 'navy']);
const profileFields = ['name', 'promptText', 'titleFormat', 'constVectMode', 'position', 'outletName', 'orderMode', 'orderValue', 'reverseStart',
    'preventRecursion', 'delayUntilRecursion', 'ignoreBudget', 'skipStructuredOutput', 'useGroupSpecificPrompts', 'characterPromptText', 'groupPromptText'];

/** Admit only ordinary memory jobs with explicit range identities and an allowlisted provider configuration. */
function normalizeSubmission(body) {
    const { id, range, scene, operation, profile, provider, lorebookName } = body;
    if (!isValidAikobotsUuid(id) || typeof lorebookName !== 'string' || !lorebookName
        || !providers.has(provider?.chat_completion_source) || !/^[\w./:@+-]{1,200}$/.test(provider.model)
        || !Number.isSafeInteger(provider.max_tokens ?? provider.max_completion_tokens) || (provider.max_tokens ?? provider.max_completion_tokens) <= 0) throw stmbOperationConflict();
    const options = {};
    for (const key of ['chat_completion_source', 'model', 'temperature', 'max_tokens', 'max_completion_tokens', 'max_output_tokens', 'max_new_tokens',
        'reasoning_effort', 'openai_cache_mode', 'automatic_prompt_cache_mode', 'automatic_prompt_cache_ttl', 'service_tier', 'secret_id']) {
        if (provider[key] == null) continue;
        if (key === 'secret_id' && !isValidAikobotsUuid(provider[key])) throw stmbOperationConflict();
        if (typeof provider[key] !== 'number' && (typeof provider[key] !== 'string' || !/^[\w./:@+-]{1,200}$/.test(provider[key]))) throw stmbOperationConflict();
        options[key] = provider[key];
    }
    if (['custom_api_key', 'custom_include_headers', 'custom_include_body', 'reverse_proxy', 'proxy_password', 'custom_url', 'stream'].some(key => provider[key])
        || profile?.connection?.apiKey || profile?.connectionSnapshot || body.contextSettingKey || body.additionalContextEntries) throw stmbOperationConflict();

    if (body.type === 'consolidation') return normalizeConsolidationJob(body, options);
    if (['compaction', 'combineClips', 'topicalClip'].includes(body.type)) return normalizeClipJob(body, options);
    const group = scene?.chatRef?.type === 'group';
    const validSource = group ? scene.chatRef.chatId === scene.chatId && typeof scene.groupId === 'string' && scene.groupId
        : scene?.chatRef?.type === 'character' && scene.chatRef.fileName === scene.chatId && typeof scene.chatRef.avatarUrl === 'string';
    if (!isValidAikobotsUuid(id) || !isValidAikobotsUuid(operation?.startUuid) || !isValidAikobotsUuid(operation?.endUuid)
        || !Number.isSafeInteger(range?.sceneStart) || !Number.isSafeInteger(range?.sceneEnd) || range.sceneStart < 0 || range.sceneEnd < range.sceneStart
        || !validSource || !scene.chatId
        || typeof operation.fingerprint !== 'string'
        || typeof profile?.promptText !== 'string' || !profile.promptText.trim()
        || !Number.isInteger(body.summaryCount) || body.summaryCount < 0 || body.summaryCount > 7) throw stmbOperationConflict();
    const savedProfile = Object.fromEntries(profileFields.filter(key => ['string', 'number', 'boolean'].includes(typeof profile[key])).map(key => [key, profile[key]]));
    const order = body.order?.filter(key => ['instructions','additionalContext','previousMemories','sceneTranscript','sceneText','priorEntry','responseFormat'].includes(key));
    const input = {
        id, lorebookName, profile: savedProfile, provider: options, preview: body.preview === true,
        summaryCount: body.summaryCount, order, allowOverlap: body.allowOverlap === true,
        range: { sceneStart: range.sceneStart, sceneEnd: range.sceneEnd },
        scene: {
            chatRef: group ? { type: 'group', chatId: scene.chatId } : { type: 'character', fileName: scene.chatId, avatarUrl: scene.chatRef.avatarUrl },
            ...(group ? {
                isGroupChat: true, groupId: scene.groupId, groupName: String(scene.groupName || ''),
                groupParticipants: (scene.groupParticipants || []).map(member => Object.fromEntries(
                    ['key', 'avatar', 'memberId', 'name', 'characterFilterName'].map(key => [key, String(member[key] || '')]),
                )),
            } : {}),
            chatId: scene.chatId, characterName: String(scene.characterName || ''), userName: String(scene.userName || ''),
            skipSystemMessages: scene.skipSystemMessages !== false,
        },
        groupPolicy: { isGroupChat: group, characterAware: body.characterAware !== false },
        operation: { id, startUuid: operation.startUuid, endUuid: operation.endUuid, fingerprint: operation.fingerprint,
            clearScene: operation.clearScene === true, hideRanges: (operation.hideRanges || []).map(({ start, end }) => ({ start, end })) },
    };
    if (body.ordinaryContextKey) {
        if (typeof body.ordinaryContextKey !== 'string' || body.ordinaryContextKey.length > 256) throw stmbOperationConflict();
        input.ordinaryContextKey = body.ordinaryContextKey;
    }
    if (body.type === 'regeneration') {
        if (typeof body.uid !== 'string' || !body.uid || !/^[a-f0-9]{8}$/i.test(body.expectedTargetHash)
            || !Number.isSafeInteger(body.expectedChatRevision)) throw stmbOperationConflict();
        return { ...input, type: 'regeneration', uid: body.uid, expectedTargetHash: body.expectedTargetHash,
            expectedChatRevision: body.expectedChatRevision, preview: true };
    }
    if (body.type === 'memoryAssistance') return normalizeAssistanceJob(input, body.assistance);
    if (body.type === 'sidePrompt') return normalizeSidePromptJob(input, body.sidePrompt);
    if (body.type && body.type !== 'memory') throw stmbOperationConflict();
    if (body.routing) input.routing = normalizeRouting(body.routing, group);
    return input;
}

/** Keep only the confirmed participants and their destinations, without live character objects. */
function normalizeRouting(raw, group) {
    const { targets, mode, characterFilterNames, participantIds, presentCharacterNames } = raw;
    if (mode !== (group ? 'group' : 'narrator') || !Array.isArray(targets) || targets.length > 100) throw stmbOperationConflict();
    const identities = values => {
        if (!Array.isArray(values) || values.length > 100 || values.some(value => typeof value !== 'string' || !value.trim())
            || new Set(values).size !== values.length) throw stmbOperationConflict();
        return values;
    };
    const names = identities(characterFilterNames);
    const participants = identities(participantIds);
    const copies = targets.map(target => {
        if (typeof target.lorebookName !== 'string' || !target.lorebookName.trim()) throw stmbOperationConflict();
        const filters = identities(target.characterFilterNames);
        const owners = identities(target.narratorOwnerIds);
        if (group ? owners.length || !filters.length || filters.some(name => !names.includes(name))
            : filters.length || owners.length !== 1 || !participants.includes(owners[0])) throw stmbOperationConflict();
        return { lorebookName: target.lorebookName, storage: 'user', characterFilterNames: filters, narratorOwnerIds: owners,
            characterName: typeof target.characterName === 'string' ? target.characterName : '' };
    });
    if (new Set(copies.map(target => target.lorebookName)).size !== copies.length
        || (!group && new Set(copies.flatMap(target => target.narratorOwnerIds)).size !== copies.length)) throw stmbOperationConflict();
    return { mode, targets: copies, characterFilterNames: names, participantIds: participants, presentCharacterNames: identities(presentCharacterNames) };
}

/** Recheck ordinary storage before any read or review. */
function loadBook(user, name) {
    if (isReservedRecommendedTemplateSource(user.profile.handle, name)) throw stmbOperationConflict();
    const book = getLorebookForManagement(user, name, false, 'user', { rejectSecureShadow: true });
    if (book.metadata.storage !== 'user' || book.metadata.name !== name) throw stmbOperationConflict();
    return book.data;
}

async function capture(user, input) {
    const { compiledScene, capture: source } = await captureStmbJobScene({ user }, {
        ...input.scene, sceneStartUuid: input.operation.startUuid, sceneEndUuid: input.operation.endUuid,
    });
    const metadata = compiledScene.metadata;
    if (input.ordinaryContextKey) {
        const setting = getStmbContextSetting(user, input.ordinaryContextKey);
        if (!setting || setting.entries.some(ref => ref.storage !== 'user')) throw stmbOperationConflict();
        for (const name of new Set(setting.entries.map(ref => ref.lorebookName))) loadBook(user, name);
        const resolved = resolveStmbContextSettingEntries(user, setting);
        if (resolved.warnings.length) throw stmbOperationConflict();
        const version = hashStmbRollbackState([setting, resolved.entries]);
        if (input.contextVersion && input.contextVersion !== version) throw stmbOperationConflict();
        input.contextVersion = version;
        compiledScene.additionalContextEntries = resolved.entries;
    }
    if (input.type === 'regeneration' && source.chatRevision !== input.expectedChatRevision) throw stmbOperationConflict();
    if (input.routing) {
        metadata.stmbPromptTarget = 'group';
        metadata.characterFilterNames = input.routing.characterFilterNames;
        metadata.narratorParticipantIds = input.routing.participantIds;
        metadata.presentCharacterNames = input.routing.presentCharacterNames;
    }
    if (input.type !== 'sidePrompt') applyStmbGroupPolicy(input.profile, compiledScene, input.groupPolicy);
    if (metadata.sourceFingerprint !== input.operation.fingerprint || metadata.sceneStart !== input.range.sceneStart
        || metadata.sceneEnd !== input.range.sceneEnd) throw stmbOperationConflict();
    return compiledScene;
}

/** Validate every step before any part of a batch is admitted. */
async function prepareSubmission(current, body) {
    if (body.type === 'sidePromptBatch') {
        if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw stmbOperationConflict();
        const items = [];
        for (const item of body.items) {
            if (item.type !== 'sidePrompt') throw stmbOperationConflict();
            const step = await prepareSubmission(current, { ...item, id: body.id });
            const first = items[0];
            if (first && (step.lorebookName !== first.lorebookName || step.bookVersion !== first.bookVersion
                || JSON.stringify(step.scene) !== JSON.stringify(first.scene) || step.operation.fingerprint !== first.operation.fingerprint
                || step.preview !== first.preview)) throw stmbOperationConflict();
            items.push(step);
        }
        return { ...items[0], items };
    }
    const input = normalizeSubmission(body);
    const book = loadBook(current, input.lorebookName);
    if (input.type === 'consolidation') {
        consolidationSources(input, book);
        return input;
    }
    if (input.type && !['sidePrompt', 'regeneration', 'memoryAssistance'].includes(input.type)) {
        resolveClipInputs(input, book, await captureClipMessages(current, input));
        input.bookVersion = hashStmbRollbackState(book);
        return input;
    }
    const compiled = await capture(current, input);
    if (input.type === 'sidePrompt') prepareSidePromptJob(input, compiled, book);
    if (input.type === 'regeneration') prepareRegenerationJob(input, book);
    input.sceneMetadata = {
        messageCount: compiled.metadata.messageCount,
        stmbPromptTarget: compiled.metadata.stmbPromptTarget,
        presentCharacterNames: compiled.metadata.presentCharacterNames,
        characterFilterNames: compiled.metadata.characterFilterNames,
    };
    input.bookVersion = hashStmbRollbackState(book);
    if (input.routing) {
        input.routing.versions = Object.fromEntries(input.routing.targets.map(target => [
            target.lorebookName, hashStmbRollbackState(loadBook(current, target.lorebookName)),
        ]));
    }
    return input;
}

/** Authenticate every job API action against the current account and active tab. */
export async function handleStmbJobs(request, action) {
    const { user, body } = request;
    const handle = user.profile.handle;
    return withUserRecordLock(handle, async () => {
        const current = await getBackgroundUser(handle);
        if (!current || accountKey(current.profile) !== accountKey(user.profile) || current.profile.sessionEpoch !== user.profile.sessionEpoch) throw stmbOperationConflict();
        return activeSessionStore.withBackgroundAuthorization(handle, activeSessionStore.getTabSessionId(request), async auth => {
            const authorization = { ...auth, epoch: current.profile.sessionEpoch || '' };
            if (action === 'list') {
                const jobs = listStmbJobs(current.profile);
                for (const job of jobs) {
                    if (!['awaiting_approval', 'needs_review', 'paused'].includes(job.state)) continue;
                    const row = readStmbJob(current.profile, job.id);
                    const previous = JSON.parse(row.authorization);
                    if ((previous.revoked || '') !== (auth.revoked || '') || previous.epoch !== authorization.epoch) {
                        job.state = 'needs_review';
                        job.approvalRequest = null;
                        job.revoked = true;
                    } else if (previous.takeover !== auth.takeover) {
                        job.state = 'paused';
                        job.approvalRequest = null;
                    }
                }
                return { jobs };
            }
            if (action === 'submit') {
                const steps = body.steps || [body];
                if (!Array.isArray(steps) || !steps.length || steps.length > 100) throw stmbOperationConflict();
                const inputs = [];
                for (const step of steps) {
                    const input = await prepareSubmission(current, step);
                    if (inputs.length && (JSON.stringify(input.scene.chatRef) !== JSON.stringify(inputs[0].scene.chatRef)
                        || (input.type && !['sidePrompt', 'memoryAssistance'].includes(input.type)))) throw stmbOperationConflict();
                    if (inputs.length) {
                        delete input.bookVersion;
                        if (input.routing) delete input.routing.versions;
                    }
                    inputs.push(input);
                }
                return { id: admitStmbJobBatch(current.profile, authorization, inputs) };
            }
            const row = readStmbJob(current.profile, body.id);
            const previous = JSON.parse(row.authorization);
            const cancel = action === 'action' && ['cancel', 'reject'].includes(body.action);
            const resume = action === 'action' && body.action === 'continue';
            if (!cancel && ((previous.revoked || '') !== (auth.revoked || '') || previous.epoch !== authorization.epoch)) throw stmbOperationConflict();
            if (!cancel && !resume && previous.takeover !== auth.takeover) throw stmbOperationConflict();
            if (!cancel) loadBook(current, JSON.parse(row.input).lorebookName);
            if (action === 'get') {
                if (row.state !== 'awaiting_approval') throw stmbOperationConflict();
                const input = JSON.parse(row.input);
                for (const target of input.routing?.targets || []) loadBook(current, target.lorebookName);
                if (input.type === 'memoryAssistance') {
                    const book = loadBook(current, input.lorebookName);
                    if (hashStmbRollbackState(book) !== input.bookVersion) throw stmbOperationConflict();
                    return { version: row.version, ...JSON.parse(row.draft).approval };
                }
                if (input.type === 'consolidation') {
                    const draft = JSON.parse(row.draft);
                    const selectedEntries = consolidationSources(input, loadBook(current, input.lorebookName), draft);
                    const memberIds = draft.candidates.flatMap(candidate => candidate.memberIds);
                    return { version: row.version, summaryCandidates: draft.candidates, selectedEntries,
                        targetLabel: getSummaryTierLabel(input.targetTier), sourceLabel: getSummaryTierLabel(input.targetTier - 1),
                        lockedCount: draft.locked?.length || 0, pendingCount: selectedEntries.length - new Set(memberIds).size,
                        ambiguousAssignments: draft.candidates.length > 1 && (new Set(memberIds).size !== memberIds.length
                            || draft.candidates.some(candidate => !candidate.memberIdsClear)) };
                }
                if (input.type === 'regeneration') {
                    const book = loadBook(current, input.lorebookName);
                    if (input.bookVersion !== hashStmbRollbackState(book)) throw stmbOperationConflict();
                    const { target, sequenceNumber } = prepareRegenerationJob(input, book);
                    return { version: row.version, memory: JSON.parse(row.draft), entry: target, sequenceNumber,
                        titleFormat: input.profile.titleFormat, sceneData: { ...input.range, ...input.sceneMetadata,
                            characterName: input.scene.characterName, userName: input.scene.userName, profileName: input.profile.name } };
                }
                if (input.type === 'sidePrompt') {
                    const draft = JSON.parse(row.draft);
                    const item = input.items ? input.items[draft.outputs.length] : input;
                    return { version: row.version, title: item.title, content: draft.content, lockTitle: true,
                        profile: { name: item.profile.name }, sceneData: { ...item.range, messageCount: item.sceneMetadata.messageCount } };
                }
                if (input.type) {
                    const book = loadBook(current, input.lorebookName);
                    if (input.bookVersion !== hashStmbRollbackState(book)) throw stmbOperationConflict();
                    const { entry } = resolveClipInputs(input, book);
                    const draft = JSON.parse(row.draft);
                    if (input.type === 'topicalClip') delete draft.disableOriginals;
                    return { version: row.version, draft, entry, title: input.title };
                }
                const memory = JSON.parse(row.draft);
                return { version: row.version, memory: input.routing ? memory.primary : memory, profile: { name: input.profile.name },
                    sceneData: { ...input.range, messageCount: input.sceneMetadata.messageCount } };
            }
            return actOnStmbJob(current.profile, authorization, body);
        });
    });
}

/** Run a private provider call with an in-memory sink. Only the parsed memory crosses the checkpoint. */
async function generate(user, input, scene, book, signal, request = requestProvider) {
    const side = input.type === 'sidePrompt' ? prepareSidePromptJob(input, scene, book) : null;
    const memoryBook = input.type === 'regeneration' ? prepareRegenerationJob(input, book) : book;
    const memory = !input.type || input.type === 'regeneration';
    const prompt = side ? side.finalPrompt : !memory ? resolveClipInputs(input, book, scene).prompt : assembleMemoryPromptText(scene, input.profile, memoryBook, {
        moduleSettings: { defaultMemoryCount: input.summaryCount, promptBlockOrders: { summary: input.order } },
    });
    const schema = memory && !input.profile.skipStructuredOutput ? { name: 'stmb_memory', strict: true, value: STMB_DEFAULT_MEMORY_SCHEMA } : null;
    const value = await request(user, input, signal, prompt, schema);
    if (!memory) {
        const text = value.choices?.[0]?.message?.content;
        if (typeof text !== 'string' || !text.trim()) throw stmbOperationConflict();
        if (side) {
            if (!hasCompleteSidePromptFormat(text, side.resolvedFormat)) throw stmbOperationConflict();
            return { content: text.trim() };
        }
        const content = input.type === 'compaction' ? text.trim() : normalizeTopicalClipDraftBody(text, input.title);
        if (input.type === 'topicalClip' && !content) throw stmbOperationConflict();
        return { content, disableOriginals: input.disableOriginals };
    }
    return parseStructuredMemoryResponse(value);
}

async function requestProvider(user, input, signal, prompt, schema) {
    const body = { ...input.provider, stream: false, include_reasoning: false, messages: [{ role: 'user', content: prompt }] };
    if (schema) body.json_schema = schema;
    const response = new EventEmitter();
    response.setHeader = () => {};
    response.status = code => { response.statusCode = code; return response; };
    response.send = value => { response.value = value; };
    response.end = () => {};
    await handleChatCompletionsGenerate({
        user, body, stmbJobId: input.id, requestId: randomUUID(), socket: new EventEmitter(),
        activeSessionOperation: { signal, assertAllowed: () => signal.throwIfAborted() },
    }, response);
    if (response.statusCode !== 200 || !response.value || getStmbProviderTruncationCode(response.value)) throw stmbOperationConflict();
    return response.value;
}

/** Hold account and takeover locks only for admission and mutation, never during provider I/O. */
async function authorized(row, step, resume) {
    return withUserRecordLock(row.handle, async () => {
        const user = await getBackgroundUser(row.handle);
        return activeSessionStore.withBackgroundAuthorization(row.handle, null, async auth => {
            if (!renewStmbClaim(row)) throw stmbOperationConflict();
            const previous = JSON.parse(row.authorization);
            if (!user || row.owner !== accountKey(user.profile) || previous.epoch !== (user.profile.sessionEpoch || '')
                || (previous.revoked || '') !== (auth.revoked || '')) {
                // A prepared journal must stay recoverable by the same account after session revocation.
                const pending = user && row.owner === accountKey(user.profile) && !JSON.parse(row.input).type;
                updateStmbClaim(row, pending ? 'needs_review' : 'failed', { draft: null });
                return;
            }
            if (previous.takeover !== auth.takeover) {
                updateStmbClaim(row, 'paused', { resume });
                return;
            }
            return step(user);
        });
    });
}

/** Each separate character request has its own checkpoint. Shared targets reuse the approved primary. */
async function generateGroupStep(input, dispatch, draft, provider, signal) {
    const { user, compiled, book } = dispatch;
    const separate = input.profile.useGroupSpecificPrompts
        ? input.routing.targets.filter(target => target.characterName && target.characterFilterNames.length <= 1)
        : [];
    if (!draft) {
        const primary = await provider(user, input, compiled, book, signal);
        return { state: input.preview ? 'awaiting_approval' : separate.length ? 'queued' : 'saving', draft: { primary, copies: [] } };
    }
    const target = separate[draft.copies.length];
    if (!target) return { state: 'saving', draft };
    const scene = structuredClone(compiled);
    Object.assign(scene.metadata, {
        characterName: target.characterName, stmbPromptTarget: 'character', characterFilterNames: target.characterFilterNames,
        narratorParticipantIds: target.narratorOwnerIds,
    });
    const targetBook = loadBook(user, target.lorebookName);
    if (hashStmbRollbackState(targetBook) !== input.routing.versions[target.lorebookName]) throw stmbOperationConflict();
    const memory = await provider(user, input, scene, targetBook, signal);
    draft.copies.push({ lorebookName: target.lorebookName, memory });
    return { state: draft.copies.length === separate.length ? 'saving' : 'queued', draft };
}

/** Commit the entire linked set using the same validation and attribution as the direct route. */
function saveGroupJob(request, input, draft) {
    const { routing, lorebookName, profile, scene, sceneMetadata, range } = input;
    return saveStmbGroupMemory({
        ...request, expectedBookVersions: { ...routing.versions, [lorebookName]: input.bookVersion },
        body: {
            ...request.body, profile, routingMode: routing.mode, sceneContext: { ...scene, ...range, ...sceneMetadata },
            primary: { lorebookName, storage: 'user', memoryObject: draft.primary, characterFilterNames: routing.characterFilterNames,
                narratorParticipantIds: routing.participantIds },
            targets: routing.targets.map(target => {
                const copy = draft.copies.find(item => item.lorebookName === target.lorebookName);
                return { ...target, memoryObject: copy?.memory || draft.primary, usePrimaryTitle: !copy };
            }),
        },
    });
}

/** Resume a known save through the existing attributed journal, including an interrupted commit. */
export async function runStmbJob(row, provider = generate, request = requestProvider) {
    const input = JSON.parse(row.input);
    const { operation, lorebookName, scene, range } = input;
    const controller = new AbortController();
    const timer = setInterval(() => {
        try { if (!renewStmbClaim(row)) controller.abort(); } catch { controller.abort(); }
    }, 5000).unref();
    try {
        const dispatch = await authorized(row, async user => {
            if (input.type) {
                if (row.state === 'canceling') return updateStmbClaim(row, 'canceled');
                const book = loadBook(user, lorebookName);
                if (row.state === 'saving') {
                    if (input.type === 'memoryAssistance') {
                        const result = await saveAssistanceJob(user, input, JSON.parse(row.draft), capture);
                        return updateStmbClaim(row, 'completed', { result: JSON.stringify(result) });
                    }
                    if (input.type === 'consolidation') {
                        const next = await saveConsolidationJob(user, input, JSON.parse(row.draft));
                        return updateStmbClaim(row, next.state, { draft: JSON.stringify(next.draft), result: JSON.stringify(next.result) });
                    }
                    if (input.type === 'sidePrompt') await saveSidePromptJob(user, input, JSON.parse(row.draft), capture);
                    else if (input.type === 'regeneration') await saveRegenerationJob(user, input, JSON.parse(row.draft), capture);
                    else await saveClipJob(user, input, JSON.parse(row.draft), book);
                    return updateStmbClaim(row, 'completed', { result: JSON.stringify({ type: input.type, lorebookName, saved: true }) });
                }
                pinStmbJobBook(row, input, hashStmbRollbackState(book));
                if (input.type !== 'consolidation' && hashStmbRollbackState(book) !== input.bookVersion) throw stmbOperationConflict();
                const step = input.items?.[JSON.parse(row.draft)?.outputs.length || 0] || input;
                const compiled = ['regeneration', 'sidePrompt', 'memoryAssistance'].includes(input.type) ? await capture(user, step) : await captureClipMessages(user, step);
                if (!claimScheduledGenerationJob(row.id, row.handle, getGenerationJobLimits({ user }), row.token).claimed) return updateStmbClaim(row, 'queued');
                return { user, book, compiled, step };
            }
            const chat = await resolveSqliteLogicalChatReference(user.directories, scene.chatRef);
            if (!chat.storageHealthy) throw stmbOperationConflict();
            const request = { user, stmbJobId: row.id, body: { chatRef: scene.chatRef, operation } };
            if (row.state === 'canceling') {
                request.body = { action: 'cancel-unstarted', id: row.id };
                const canceled = await resolveStmbOperations(request, chat.sqlitePath);
                updateStmbClaim(row, canceled.canceled || !canceled.operation ? 'canceled' : 'needs_review',
                    { draft: canceled.canceled || !canceled.operation ? null : row.draft, resume: 'saving' });
                return;
            }
            const book = loadBook(user, lorebookName);
            if (input.routing) {
                const copies = input.routing.targets.map(target => loadBook(user, target.lorebookName));
                if (row.state === 'saving') {
                    const result = await saveGroupJob(request, input, JSON.parse(row.draft));
                    return updateStmbClaim(row, 'completed', { result: JSON.stringify({ type: 'memory', lorebookName,
                        lorebookNames: input.routing.targets.map(target => target.lorebookName), chat_revision: result.chat_revision }) });
                }
                const versions = Object.fromEntries(input.routing.targets.map((target, index) => [target.lorebookName, hashStmbRollbackState(copies[index])]));
                if (input.routing.versions && JSON.stringify(input.routing.versions) !== JSON.stringify(versions)) throw stmbOperationConflict();
                input.routing.versions = versions;
            }
            if (row.state === 'saving') {
                const result = await saveStmbMemory({ ...request, body: {
                    ...request.body, storage: 'user', lorebookName, profile: input.profile, memoryObject: JSON.parse(row.draft),
                    sceneContext: { ...scene, ...range, ...input.sceneMetadata },
                }, expectedBookVersion: input.bookVersion });
                updateStmbClaim(row, 'completed', { draft: null, result: JSON.stringify({ type: 'memory', lorebookName, chat_revision: result.chat_revision }) });
                return;
            }
            pinStmbJobBook(row, input, hashStmbRollbackState(book));
            if (input.bookVersion !== hashStmbRollbackState(book) || (!input.allowOverlap && findOverlappingManagedMemoryEntry(book.entries, range))) throw stmbOperationConflict();
            const compiled = await capture(user, input);
            const prepared = await resolveStmbOperations({ ...request, body: { ...request.body, action: 'prepare', targets: [lorebookName, ...(input.routing?.targets || []).map(target => target.lorebookName)]
                .map(name => ({ name, storage: 'user' })) } }, chat.sqlitePath);
            if (prepared.operation.state !== 'prepared') throw stmbOperationConflict();
            if (!claimScheduledGenerationJob(row.id, row.handle, getGenerationJobLimits(request), row.token).claimed) {
                updateStmbClaim(row, 'queued');
                return;
            }
            return { user, compiled, book };
        }, row.state);
        if (!dispatch) return;
        controller.signal.throwIfAborted();
        if (['consolidation', 'memoryAssistance'].includes(input.type)) {
            const send = async (prompt, schema) => {
                const response = await request(dispatch.user, input, controller.signal, prompt, schema);
                return response.choices?.[0]?.message?.content;
            };
            const next = input.type === 'consolidation'
                ? await generateConsolidationStep(input, dispatch.book, JSON.parse(row.draft), send)
                : await generateAssistanceStep(input, dispatch.book, dispatch.compiled, JSON.parse(row.draft), send);
            row.draft = JSON.stringify(next.draft);
            return await authorized(row, () => updateStmbClaim(row, next.state), next.state);
        }
        if (input.routing) {
            const next = await generateGroupStep(input, dispatch, JSON.parse(row.draft), provider, controller.signal);
            row.draft = JSON.stringify(next.draft);
            return await authorized(row, () => updateStmbClaim(row, next.state), next.state);
        }
        const draft = await provider(dispatch.user, dispatch.step || input, dispatch.compiled, dispatch.book, controller.signal, request);
        let next = input.preview ? 'awaiting_approval' : 'saving';
        if (input.items) {
            draft.outputs = JSON.parse(row.draft)?.outputs || [];
            if (!input.preview) {
                draft.outputs.push(draft.content);
                if (draft.outputs.length < input.items.length) next = 'queued';
            }
        }
        row.draft = JSON.stringify(draft);
        await authorized(row, () => updateStmbClaim(row, next), next);
    } catch {
        try {
            updateStmbClaim(row, 'needs_review', { resume: row.state });
        } catch {
            // The claim can be gone while this worker still holds the provider slot.
            releaseStmbProvider(row);
        }
    } finally {
        clearInterval(timer);
    }
}

/** Each worker polls the shared queue. SQLite assigns exclusive ownership. */
export function startStmbJobs() {
    const poll = () => {
        if (generationShutdown.draining) return;
        try {
            const row = claimStmbJob();
            if (row) startTrackedGenerationTask(() => runStmbJob(row));
        } catch { /* A transient storage error is retried on the next poll. */ }
    };
    setInterval(poll, 1000).unref();
    poll();
}
