import path from 'node:path';
import { promises as fsPromises } from 'node:fs';
import { createHash } from 'node:crypto';
import process from 'node:process';
import express from 'express';
import fetch from 'node-fetch';
import urlJoin from 'url-join';
import writeFileAtomic from 'write-file-atomic';
import { applyAdditionalParameters } from './chat-completion-parameters.js';

import {
    AIMLAPI_HEADERS,
    AZURE_OPENAI_KEYS,
    CHAT_COMPLETION_SOURCES,
    GEMINI_SAFETY,
    OPENAI_FIXED_REASONING_EFFORT,
    OPENAI_REASONING_EFFORT_MAP,
    OPENAI_REASONING_EFFORT_MODELS,
    OPENAI_VERBOSITY_MODELS,
    OPENROUTER_HEADERS,
    VERTEX_SAFETY,
    ZANITY_ENDPOINT,
    ZAI_ENDPOINT,
} from '../../constants.js';
import {
    getConfigValue,
    tryParse,
    uuidv4,
    mergeObjectWithYaml,
    color,
    trimTrailingSlash,
    flattenSchema,
} from '../../util.js';
import {
    convertClaudeMessages,
    convertGooglePrompt,
    convertCohereMessages,
    convertMistralMessages,
    convertAI21Messages,
    convertXAIMessages,
    cachingAtDepthForOpenRouterClaude,
    cachingAtDepthForClaude,
    getPromptNames,
    calculateClaudeBudgetTokens,
    getGoogleThinkingConfig,
    postProcessPrompt,
    PROMPT_PROCESSING_TYPE,
    addAssistantPrefix,
    addOpenRouterSignatures,
    embedOpenRouterMedia,
} from '../../prompt-converters.js';
import { assembleChatCompletionPrompt } from '../../prompting/chat-completion-assembly.js';
import { compareChatCompletionMessages } from '../../prompting/chat-completion-compare.js';
import { createMacroState, evaluatePromptMacros, resolveHistoryMacroValues } from '../../prompting/macro-evaluator.js';
import { getRegexedString, regex_placement } from '../../prompting/regex-runtime.js';
import { runServerGenerationExtensions } from '../../extensions/server-runtime.js';
import { withDirectoryLock } from '../../file-system-lock.js';
import {
    extractPromptCacheUsage,
    extractPromptCacheUsageFromSseEvent,
    getClaudeCacheMode,
    getAutomaticClaudeCacheTTL,
    normalizePromptCacheUsage,
} from '../../prompt-cache-usage.js';
import { prepareEntriesForScan, resolveSortedEntriesPayload } from '../worldinfo.js';
import { normalizeChatTimestamp, resolveCoreChatPayload, resolveLogicalChatReference, withChatReferenceLock } from '../chats.js';
import {
    ACTIVE_SESSION_ERROR,
    ACTIVE_SESSION_LOCK_MESSAGE,
    isActiveSessionError,
    sendActiveSessionRequired,
} from '../../active-session-store.js';
import {
    createGenerationJob,
    markGoogleMode,
    claimGoogleJob,
    pendingGoogleJobs,
    claimScheduledGenerationJob,
    finalizeStaleGenerationJob,
    finishGenerationJob,
    getGenerationEventsAfter,
    getGenerationJob,
    getMatchingGenerationJob,
    isGenerationCancellationRequested,
    listGenerationRecoveries,
    listActiveGenerationJobs,
    requestGenerationCancellation,
    resolveGenerationRecovery,
    touchGenerationJob,
} from '../../generation-job-store.js';
import { GenerationJobResponse } from '../../generation-job-response.js';
import { runGoogleJob } from '../../google-background.js';
import { getAllUserHandles, getUserDirectories } from '../../users.js';
import { generationShutdown, startTrackedGenerationTask } from '../../generation-drain.js';

import { readRequestSecret, readSecret, SECRET_KEYS } from '../secrets.js';
import {
    getTokenizerModel,
    getSentencepieceTokenizer,
    getTiktokenTokenizer,
    sentencepieceTokenizers,
    TEXT_COMPLETION_MODELS,
    webTokenizers,
    getWebTokenizer,
} from '../tokenizers.js';
import { getVertexAIAuth, getProjectIdFromServiceAccount } from '../google.js';
import { requiresLegacyGoogleApi, toGoogleInteraction, fromGoogleInteraction, streamGoogleInteraction, isGoogleInteractionsUnsupported } from '../../google-interactions.js';
import { prepareGoogleConversation } from '../../google-conversation-state.js';
import { createGoogleGenerationFetch, parseRetryAfterHeader } from '../../google-generation-retry.js';
import {
    CLAUDE_API_VERSION,
    getClaudeRequestPolicy,
    resolveClaudeCatalog,
} from '../../claude.js';

const API_OPENAI = 'https://api.openai.com/v1';
const API_CLAUDE = 'https://api.anthropic.com/v1';
const API_MISTRAL = 'https://api.mistral.ai/v1';
const API_COHERE_V1 = 'https://api.cohere.ai/v1';
const API_COHERE_V2 = 'https://api.cohere.ai/v2';
const API_PERPLEXITY = 'https://api.perplexity.ai';
const API_GROQ = 'https://api.groq.com/openai/v1';
const API_MAKERSUITE = 'https://generativelanguage.googleapis.com';
const API_VERTEX_AI = 'https://us-central1-aiplatform.googleapis.com';
const API_AI21 = 'https://api.ai21.com/studio/v1';
const API_ELECTRONHUB = 'https://api.electronhub.ai/v1';
const API_NAVY = 'https://api.navy/v1';
const API_NANOGPT = 'https://nano-gpt.com/api/v1';
const API_DEEPSEEK = 'https://api.deepseek.com/beta';
const API_XAI = 'https://api.x.ai/v1';
const API_AIMLAPI = 'https://api.aimlapi.com/v1';
const API_POLLINATIONS = 'https://text.pollinations.ai/openai';
const API_MOONSHOT = 'https://api.moonshot.ai/v1';
const API_FIREWORKS = 'https://api.fireworks.ai/inference/v1';
const API_COMETAPI = 'https://api.cometapi.com/v1';
const API_ZANITY_STANDARD = 'https://api.zanity.xyz/v1';
const API_ZANITY_ALTERNATE = 'https://api.zanity.xyz/rp';
const API_ZAI_COMMON = 'https://api.z.ai/api/paas/v4';
const API_ZAI_CODING = 'https://api.z.ai/api/coding/paas/v4';
const API_SILICONFLOW = 'https://api.siliconflow.com/v1';
const PROMPT_INSPECTION_DIRECTORY = ['_secure', 'prompt-inspection'];
const STREAM_HEARTBEAT_INTERVAL_MS = 15000;
const STALE_GENERATION_OWNER_MS = STREAM_HEARTBEAT_INTERVAL_MS * 3;
const PROMPT_INSPECTION_LOCK_RETRY_MS = 25;
const PROMPT_INSPECTION_LOCK_TIMEOUT_MS = 5000;
const PROMPT_INSPECTION_LOCK_STALE_MS = 60_000;
const PROMPT_INSPECTION_LOCK_HEARTBEAT_MS = 1000;
const DETACHED_GENERATION_POLL_MS = 250;
const DETACHED_GENERATION_MAX_CLAIM_POLL_MS = 1000;
const GENERATION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GENERATION_JOB_DEFAULTS = Object.freeze({
    maxConcurrentPerUser: 2,
    maxQueuedPerUser: 2,
    maxConcurrentGlobal: 20,
    reservedFirstGenerationSlots: 4,
    maxQueuedGlobal: 10,
    secondaryPriorityAgeSeconds: 60,
});

const REQUEST_SOCKET_ABORT_CLEANUPS = Symbol('requestSocketAbortCleanups');

function removeEmitterListener(emitter, eventName, listener) {
    if (typeof emitter?.off === 'function') {
        emitter.off(eventName, listener);
        return;
    }

    if (typeof emitter?.removeListener === 'function') {
        emitter.removeListener(eventName, listener);
    }
}

function cleanupRequestSocketAbortListeners(request) {
    const cleanups = request?.[REQUEST_SOCKET_ABORT_CLEANUPS];

    if (!Array.isArray(cleanups)) {
        return;
    }

    while (cleanups.length) {
        cleanups.pop()?.();
    }
}

function bindAbortControllerToRequestSocket(request, controller) {
    if (typeof request?.socket?.on !== 'function') {
        return;
    }

    const socket = request.socket;
    const activeSessionSignal = request.activeSessionOperation?.signal;
    const onClose = () => controller.abort();
    const onActiveSessionCancel = () => controller.abort();
    let cleanedUp = false;
    const cleanup = () => {
        if (cleanedUp) {
            return;
        }

        cleanedUp = true;
        removeEmitterListener(socket, 'close', onClose);
        activeSessionSignal?.removeEventListener?.('abort', onActiveSessionCancel);
        controller.signal.removeEventListener('abort', cleanup);
    };

    socket.on('close', onClose);
    activeSessionSignal?.addEventListener?.('abort', onActiveSessionCancel, { once: true });
    controller.signal.addEventListener('abort', cleanup, { once: true });

    if (!Array.isArray(request[REQUEST_SOCKET_ABORT_CLEANUPS])) {
        request[REQUEST_SOCKET_ABORT_CLEANUPS] = [];
    }

    request[REQUEST_SOCKET_ABORT_CLEANUPS].push(cleanup);
}

/**
 * @param {any} model
 * @returns {boolean}
 */
function isNavyChatModel(model) {
    if (!model || typeof model !== 'object') {
        return false;
    }

    const endpoint = typeof model.endpoint === 'string' ? model.endpoint : '';
    return endpoint.includes('/chat/completions');
}

/**
 * @param {unknown} value
 * @returns {string | undefined}
 */
function normalizeNavyReasoningEffort(value) {
    const normalized = String(value || '').trim().toLowerCase();
    switch (normalized) {
        case '':
        case 'auto':
            return undefined;
        case 'min':
        case 'minimum':
            return 'minimal';
        case 'max':
        case 'maximum':
            return 'xhigh';
        case 'none':
        case 'minimal':
        case 'low':
        case 'medium':
        case 'high':
        case 'xhigh':
            return normalized;
        default:
            return undefined;
    }
}

/**
 * @param {string} model
 * @returns {boolean}
 */
function isNavyRestrictedSamplingModel(model) {
    const normalized = String(model || '').trim().toLowerCase();
    return /^(o1|o3|o4)/.test(normalized)
        || (/^gpt-5/.test(normalized) && !/chat-latest/.test(normalized));
}

/**
 * @param {string} model
 * @returns {boolean}
 */
function isNavyReasoningEffortModel(model) {
    const normalized = String(model || '').trim().toLowerCase();
    return isNavyRestrictedSamplingModel(normalized)
        || normalized.includes('reasoning')
        || normalized.includes('thinking')
        || normalized.includes('deepseek-r1')
        || normalized.includes('gemini-2.5')
        || normalized.includes('grok-3-mini')
        || normalized.includes('grok-4');
}

/**
 * Navy exposes an OpenAI-compatible surface over several upstream providers.
 * Keep model-dependent optional controls out of the request unless they are
 * known to be valid for the selected model.
 * @param {Record<string, any>} bodyParams
 * @param {Record<string, any>} requestBody
 */
function applyNavyRequestCompatibility(bodyParams, requestBody) {
    if (requestBody.chat_completion_source !== CHAT_COMPLETION_SOURCES.NAVY) {
        return;
    }

    const topK = Number(requestBody.top_k);
    bodyParams.top_k = Number.isInteger(topK) && topK > 0 ? topK : undefined;

    if (!isNavyReasoningEffortModel(requestBody.model)) {
        bodyParams.reasoning_effort = undefined;
    }

    if (isNavyRestrictedSamplingModel(requestBody.model)) {
        bodyParams.temperature = undefined;
        bodyParams.top_p = undefined;
        bodyParams.top_k = undefined;
        bodyParams.stop = undefined;
        bodyParams.logit_bias = undefined;
        bodyParams.presence_penalty = undefined;
        bodyParams.frequency_penalty = undefined;
    }
}

/**
 * @param {string} endpoint
 * @returns {string}
 */
function getZanityApiUrl(endpoint) {
    return endpoint === ZANITY_ENDPOINT.ALTERNATE ? API_ZANITY_ALTERNATE : API_ZANITY_STANDARD;
}

/**
 * Accept either an OpenAI-compatible base URL or a full chat completions endpoint.
 * @param {string} apiUrl
 * @returns {string}
 */
function buildChatCompletionsEndpointUrl(apiUrl) {
    const url = new URL(String(apiUrl || ''));
    const normalizedPath = url.pathname.replace(/\/+$/, '');

    if (normalizedPath.endsWith('/chat/completions')) {
        url.pathname = normalizedPath;
        return url.toString();
    }

    url.pathname = `${normalizedPath}/chat/completions`;
    return url.toString();
}

/**
 * Gets OpenRouter transforms based on the request.
 * @param {import('express').Request} request Express request
 * @returns {string[] | undefined} OpenRouter transforms
 */
function getOpenRouterTransforms(request) {
    switch (request.body.middleout) {
        case 'on':
            return ['middle-out'];
        case 'off':
            return [];
        case 'auto':
            return undefined;
    }
}

/**
 * Gets OpenRouter plugins based on the request.
 * @param {import('express').Request} request
 * @returns {any[]} OpenRouter plugins
 */
function getOpenRouterPlugins(request) {
    const plugins = [];

    if (request.body.enable_web_search) {
        plugins.push({ 'id': 'web' });
    }

    return plugins;
}

/**
 * Hacky way to use JSON schema only if json_object format is supported.
 * @param {object} bodyParams Additional body parameters
 * @param {object[]} messages Array of messages
 * @param {object} jsonSchema JSON schema object
 */
function setJsonObjectFormat(bodyParams, messages, jsonSchema) {
    bodyParams['response_format'] = {
        type: 'json_object',
    };
    upsertJsonSchemaInstructionMessage(messages, jsonSchema);
}

/**
 * @param {Record<string, any> | string | undefined | null} responseFormat
 * @returns {'json_object' | 'json_schema' | 'text' | null}
 */
function getStructuredOutputMode(responseFormat) {
    if (typeof responseFormat === 'string') {
        return ['json_object', 'json_schema', 'text'].includes(responseFormat)
            ? responseFormat
            : null;
    }

    if (typeof responseFormat?.type === 'string') {
        return ['json_object', 'json_schema', 'text'].includes(responseFormat.type)
            ? responseFormat.type
            : null;
    }

    return null;
}

/**
 * Some OpenAI-compatible backends validate `response_format` directly as a string enum
 * instead of the OpenAI-style `{ type: ... }` object. Detect that from the provider error
 * so fallback retries can use the shape the backend actually accepts.
 * @param {string} responseText
 * @param {Record<string, any>} currentRequestBody
 * @returns {'object' | 'string'}
 */
function detectResponseFormatShape(responseText, currentRequestBody) {
    if (typeof currentRequestBody?.response_format === 'string') {
        return 'string';
    }

    const parsedPayload = tryParse(responseText);
    const providerMessage = extractProviderErrorMessage(parsedPayload ?? responseText, '');
    const normalized = `${String(responseText || '')}\n${providerMessage}`.toLowerCase();

    if (/"(?:path|loc)"\s*:\s*\[[^\]]*"response_format"[^\]]*\]/i.test(normalized)) {
        return 'string';
    }

    return 'object';
}

/**
 * @param {object[]} messages
 * @param {{ value?: Record<string, any> }} jsonSchema
 */
function upsertJsonSchemaInstructionMessage(messages, jsonSchema) {
    if (!Array.isArray(messages) || !jsonSchema?.value) {
        return;
    }

    const content = `JSON schema for the response:\n${JSON.stringify(jsonSchema.value, null, 4)}`;
    const existingInstructionIndex = messages.findIndex(message =>
        message?.role === 'user'
        && typeof message?.content === 'string'
        && message.content.startsWith('JSON schema for the response:\n'));

    if (existingInstructionIndex >= 0) {
        messages[existingInstructionIndex] = {
            ...messages[existingInstructionIndex],
            content,
        };
        return;
    }

    const message = {
        role: 'user',
        content,
    };
    messages.push(message);
}

/**
 * @param {object} bodyParams
 */
function setTextFormat(bodyParams) {
    delete bodyParams['response_format'];
}

/**
 * @param {string} responseText
 * @returns {Set<string>}
 */
function extractStructuredOutputModesFromError(responseText) {
    const supportedModes = new Set();
    const normalized = String(responseText || '').toLowerCase();
    const valuesMatch = normalized.match(/"values"\s*:\s*\[([^\]]+)\]/i);
    const valuesSegment = valuesMatch?.[1] || normalized;

    for (const match of valuesSegment.matchAll(/"(text|json_object|json_schema)"/g)) {
        supportedModes.add(match[1]);
    }

    return supportedModes;
}

/**
 * Detects provider structured-output capability mismatches and suggests a weaker fallback mode.
 * @param {string} responseText
 * @param {Record<string, any>} currentRequestBody
 * @param {{ value?: Record<string, any> }} jsonSchema
 * @param {string[]} attemptedModes
 * @returns {'json_object' | 'text' | null}
 */
function detectStructuredOutputFallbackMode(responseText, currentRequestBody, jsonSchema, attemptedModes = []) {
    if (!responseText || !jsonSchema?.value) {
        return null;
    }

    const parsedPayload = tryParse(responseText);
    const message = extractProviderErrorMessage(parsedPayload ?? responseText, '').toLowerCase();
    const combinedText = `${String(responseText || '')}\n${message}`.toLowerCase();
    const currentMode = getStructuredOutputMode(currentRequestBody?.response_format) || 'text';
    const supportedModes = extractStructuredOutputModesFromError(combinedText);
    const attempted = new Set(attemptedModes);
    const mentionsResponseFormat = combinedText.includes('response_format');
    const mentionsStructuredOutput = combinedText.includes('json_schema')
        || combinedText.includes('json_object')
        || combinedText.includes('json schema');
    const capabilityError = (mentionsResponseFormat || mentionsStructuredOutput)
        && (
            combinedText.includes('invalid option')
            || combinedText.includes('invalid_value')
            || combinedText.includes('input should be')
            || combinedText.includes('literal_error')
            || combinedText.includes('not supported')
            || combinedText.includes('unsupported')
            || combinedText.includes('expected one of')
        );

    if (!capabilityError) {
        return null;
    }

    if (currentMode === 'json_schema' && !attempted.has('json_object')) {
        const likelySupportsJsonObject = supportedModes.has('json_object')
            || !supportedModes.size
            || combinedText.includes('json_schema');

        if (likelySupportsJsonObject) {
            return 'json_object';
        }
    }

    const canUseText = !attempted.has('text')
        && (supportedModes.has('text') || currentMode === 'json_object');

    return canUseText ? 'text' : null;
}

/**
 * @param {Record<string, any>} requestBody
 * @param {{ value?: Record<string, any> }} jsonSchema
 * @param {'json_object' | 'text'} targetMode
 * @param {'object' | 'string'} responseFormatShape
 * @returns {Record<string, any>}
 */
function buildStructuredOutputFallbackRequestBody(requestBody, jsonSchema, targetMode, responseFormatShape = 'object') {
    const fallbackRequestBody = {
        ...requestBody,
        messages: Array.isArray(requestBody.messages)
            ? requestBody.messages.map(message => message && typeof message === 'object' ? { ...message } : message)
            : requestBody.messages,
    };

    if (targetMode === 'json_object') {
        if (responseFormatShape === 'string') {
            fallbackRequestBody['response_format'] = 'json_object';
            upsertJsonSchemaInstructionMessage(fallbackRequestBody.messages, jsonSchema);
        } else {
            setJsonObjectFormat(fallbackRequestBody, fallbackRequestBody.messages, jsonSchema);
        }
    } else {
        if (responseFormatShape === 'string') {
            fallbackRequestBody['response_format'] = 'text';
        } else {
            setTextFormat(fallbackRequestBody);
        }
        upsertJsonSchemaInstructionMessage(fallbackRequestBody.messages, jsonSchema);
    }

    return fallbackRequestBody;
}

/**
 * @param {'json_object' | 'text'} targetMode
 * @returns {string}
 */
function getStructuredOutputFallbackLabel(targetMode) {
    return targetMode === 'json_object' ? 'json_object' : 'text';
}

function createProviderJsonResult(body, { status = 200, ok = true, cacheUsage = null } = {}) {
    return {
        kind: 'json',
        ok: Boolean(ok),
        status,
        body,
        cacheUsage: normalizePromptCacheUsage(cacheUsage?.cachedInputTokens),
    };
}

function createProviderStreamResult(fetchResponse) {
    return {
        kind: 'stream',
        ok: Boolean(fetchResponse?.ok),
        response: fetchResponse,
    };
}

const MAX_ERROR_MESSAGE_LENGTH = 300;
const MAX_FLAGGED_INPUT_LENGTH = 200;

/**
 * @param {number} status
 * @returns {number}
 */
function getClientResponseStatus(status) {
    return status === 401 ? 400 : status;
}

/**
 * @param {number} status
 * @returns {boolean}
 */
function isRetryableStatus(status) {
    return status === 408 || status === 425 || status === 429 || status >= 500;
}

/**
 * @param {import('express').Request | undefined} request
 * @returns {string | undefined}
 */
function getRequestProvider(request) {
    const provider = request?.body?.chat_completion_source ?? request?.body?.prompt_context?.chatCompletionSource ?? null;
    return typeof provider === 'string' && provider.trim() ? provider : undefined;
}

/**
 * @param {import('express').Request | undefined} request
 * @returns {string | undefined}
 */
function getRequestModel(request) {
    const model = request?.body?.model ?? request?.body?.prompt_context?.model ?? null;
    return typeof model === 'string' && model.trim() ? model : undefined;
}

/** Returns provider diagnostics without prompt, tool-schema, or attachment content. */
function getSafeProviderRequestLog(body) {
    const messages = Array.isArray(body?.messages)
        ? body.messages
        : Array.isArray(body?.contents)
            ? body.contents
            : [];
    return {
        model: typeof body?.model === 'string' ? body.model : undefined,
        stream: typeof body?.stream === 'boolean' ? body.stream : undefined,
        messagesCount: messages.length,
        toolsCount: Array.isArray(body?.tools) ? body.tools.length : 0,
        hasSystemPrompt: Boolean(body?.system || body?.system_instruction),
    };
}

/**
 * @param {import('express').Request | undefined} request
 * @param {string} message
 * @param {{ stage?: string, provider?: string, upstreamStatus?: number | null }} [context]
 * @param {unknown} [detail]
 */
function logChatCompletionFailure(request, message, context = {}, detail) {
    if (request?.stmbJobId) return;
    const logContext = {
        requestId: request?.requestId || undefined,
        provider: context.provider || getRequestProvider(request),
        model: getRequestModel(request),
        stage: context.stage,
        upstreamStatus: context.upstreamStatus ?? undefined,
        stream: typeof request?.body?.stream === 'boolean' ? request.body.stream : undefined,
    };

    if (detail !== undefined) {
        console.error(message, logContext, detail);
        return;
    }

    console.error(message, logContext);
}

/**
 * @param {string} message
 * @param {number} statusCode
 * @param {{ stage?: string, provider?: string, retryable?: boolean }} [options]
 * @returns {Error & { statusCode: number, stage?: string, provider?: string, retryable?: boolean }}
 */
function createChatCompletionStageError(message, statusCode, options = {}) {
    const error = new Error(message);
    error.name = options.stage === 'provider_request' ? 'ProviderRequestError' : 'ChatCompletionStageError';
    error.statusCode = statusCode;

    if (options.stage) {
        error.stage = options.stage;
    }

    if (options.provider) {
        error.provider = options.provider;
    }

    if (typeof options.retryable === 'boolean') {
        error.retryable = options.retryable;
    }

    return error;
}

async function assertActiveSessionOperation(request) {
    if (request.activeSessionOperation) {
        await request.activeSessionOperation.assertAllowed();
    }
}

/**
 * @param {string} value
 * @param {number} maxLength
 * @returns {string}
 */
function truncateErrorText(value, maxLength) {
    const normalized = String(value || '').replace(/\s+/g, ' ').trim();

    if (!normalized) {
        return '';
    }

    if (normalized.length <= maxLength) {
        return normalized;
    }

    return `${normalized.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

/**
 * @param {unknown} value
 * @param {string} fallback
 * @returns {string}
 */
function sanitizeProviderErrorMessage(value, fallback = 'Unknown error occurred') {
    if (typeof value !== 'string') {
        return fallback;
    }

    const normalized = value.replace(/\s+/g, ' ').trim();

    if (!normalized) {
        return fallback;
    }

    const bodyMarkerMatch = normalized.match(/^(.*?)(?:\bbody\b\s*[:=]\s*)([\s\S]*)$/i);
    if (bodyMarkerMatch) {
        const prefix = truncateErrorText(bodyMarkerMatch[1], MAX_ERROR_MESSAGE_LENGTH);
        return prefix ? `${prefix} (body omitted)` : fallback;
    }

    return truncateErrorText(normalized, MAX_ERROR_MESSAGE_LENGTH);
}

/**
 * @param {any} source
 * @param {string} fallback
 * @returns {string}
 */
function extractProviderErrorMessage(source, fallback = 'Unknown error occurred') {
    const candidates = [
        source?.error?.message,
        source?.detail?.error?.message,
        source?.message,
        Array.isArray(source?.detail)
            ? source.detail
                .map(detail => detail?.msg || detail?.message || detail?.type || '')
                .filter(Boolean)
                .join('; ')
            : null,
        typeof source?.detail === 'string' ? source.detail : null,
        typeof source?.error === 'string' ? source.error : null,
        typeof source === 'string' ? source : null,
    ];

    const candidate = candidates.find(value => typeof value === 'string' && value.trim());
    return sanitizeProviderErrorMessage(candidate, fallback);
}

/**
 * @param {any} metadata
 * @returns {Record<string, any> | undefined}
 */
function sanitizeProviderErrorMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object') {
        return undefined;
    }

    const sanitized = {};

    if (Array.isArray(metadata.reasons)) {
        sanitized.reasons = metadata.reasons.filter(reason => typeof reason === 'string');
    }

    if (typeof metadata.flagged_input === 'string') {
        sanitized.flagged_input = truncateErrorText(metadata.flagged_input, MAX_FLAGGED_INPUT_LENGTH);
    }

    return Object.keys(sanitized).length ? sanitized : undefined;
}


/**
 * @param {any} payload
 * @param {string} fallbackMessage
 * @returns {{ error: Record<string, any>, quota_error?: boolean }}
 */
function sanitizeProviderErrorPayload(payload, fallbackMessage = 'Unknown error occurred') {
    const parsedPayload = typeof payload === 'string' ? tryParse(payload) : payload;
    const source = parsedPayload && typeof parsedPayload === 'object' ? parsedPayload : payload;
    const errorSource = source?.error && typeof source.error === 'object' ? source.error : null;
    const message = extractProviderErrorMessage(source, fallbackMessage);
    const error = { message };

    if (typeof errorSource?.type === 'string') {
        error.type = errorSource.type;
    }

    if (typeof errorSource?.code === 'string' || typeof errorSource?.code === 'number') {
        error.code = errorSource.code;
    }

    if (typeof errorSource?.param === 'string') {
        error.param = errorSource.param;
    }

    const metadata = sanitizeProviderErrorMetadata(errorSource?.metadata);
    if (metadata) {
        error.metadata = metadata;
    }

    const quotaError = Boolean(source?.quota_error) || errorSource?.type === 'insufficient_quota';

    return quotaError ? { error, quota_error: true } : { error };
}

/**
 * @param {any} payload
 * @param {{
 *   request?: import('express').Request | null,
 *   fallbackMessage?: string,
 *   type?: string | null,
 *   stage?: string | null,
 *   provider?: string | null,
 *   upstreamStatus?: number | null,
 *   retryable?: boolean | null,
 *   retryAfterMs?: number | null,
 * }} [options]
 * @returns {{ error: Record<string, any>, quota_error?: boolean }}
 */
function annotateErrorPayload(payload, {
    request = null,
    fallbackMessage = 'Unknown error occurred',
    type = null,
    stage = null,
    provider = null,
    upstreamStatus = null,
    retryable = null,
    retryAfterMs = null,
} = {}) {
    const existingError = payload?.error && typeof payload.error === 'object' ? payload.error : null;
    const result = sanitizeProviderErrorPayload(payload, fallbackMessage);

    if (!result.error || typeof result.error !== 'object') {
        result.error = { message: fallbackMessage };
    }

    if (type && typeof result.error.type !== 'string') {
        result.error.type = type;
    }

    if (typeof existingError?.type === 'string' && typeof result.error.type !== 'string') {
        result.error.type = existingError.type;
    }

    if (typeof existingError?.stage === 'string' && typeof result.error.stage !== 'string') {
        result.error.stage = existingError.stage;
    }

    if (typeof existingError?.provider === 'string' && typeof result.error.provider !== 'string') {
        result.error.provider = existingError.provider;
    }

    if (Number.isInteger(existingError?.upstream_status) && !Number.isInteger(result.error.upstream_status)) {
        result.error.upstream_status = existingError.upstream_status;
    }

    if (typeof existingError?.retryable === 'boolean' && typeof result.error.retryable !== 'boolean') {
        result.error.retryable = existingError.retryable;
    }

    if (typeof existingError?.request_id === 'string' && typeof result.error.request_id !== 'string') {
        result.error.request_id = existingError.request_id;
    }

    if (Number.isFinite(Number(existingError?.retry_after_ms)) && !Number.isFinite(Number(result.error.retry_after_ms))) {
        result.error.retry_after_ms = Math.max(0, Math.trunc(Number(existingError.retry_after_ms)));
    }

    if (stage && typeof result.error.stage !== 'string') {
        result.error.stage = stage;
    }

    const resolvedProvider = provider || getRequestProvider(request ?? undefined);
    if (resolvedProvider && typeof result.error.provider !== 'string') {
        result.error.provider = resolvedProvider;
    }

    if (Number.isInteger(upstreamStatus) && upstreamStatus > 0 && !Number.isInteger(result.error.upstream_status)) {
        result.error.upstream_status = upstreamStatus;
    }

    if (typeof retryable === 'boolean' && typeof result.error.retryable !== 'boolean') {
        result.error.retryable = retryable;
    }

    if (Number.isFinite(Number(retryAfterMs)) && Number(retryAfterMs) >= 0 && !Number.isFinite(Number(result.error.retry_after_ms))) {
        result.error.retry_after_ms = Math.max(0, Math.trunc(Number(retryAfterMs)));
    }

    if (request?.requestId) {
        result.error.request_id = request.requestId;
    }

    if (resolvedProvider === CHAT_COMPLETION_SOURCES.MAKERSUITE && stage === 'provider_response' && result.error.upstream_status === 503) {
        result.error.retry_count = request?.googleRetryCount ?? 0;
        result.error.retryable = false;
    }

    return result;
}

/**
 * @param {unknown} error
 * @returns {number}
 */
function getLocalProviderErrorStatus(error) {
    const code = String(error?.code || '');
    const networkCodes = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNRESET', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET', 'ERR_SOCKET_CONNECTION_TIMEOUT']);

    if (error?.name === 'AbortError') {
        return 504;
    }

    if (typeof error?.code === 'string' && networkCodes.has(code)) {
        return 502;
    }

    return 500;
}

/**
 * @param {unknown} error
 * @param {import('express').Request} request
 * @param {{ provider?: string | null, fallbackMessage?: string }} [options]
 * @returns {{ kind: string, ok: boolean, status: number, body: { error: Record<string, any>, quota_error?: boolean } }}
 */
function createLocalProviderErrorResult(error, request, { provider = null, fallbackMessage = 'Unknown error occurred' } = {}) {
    const status = getLocalProviderErrorStatus(error);
    const type = typeof error?.name === 'string' && error.name ? error.name : 'ProviderRequestError';
    const message = sanitizeProviderErrorMessage(error?.message, fallbackMessage);
    const body = annotateErrorPayload({
        error: {
            message,
            type: typeof error?.type === 'string' && error.type ? error.type : undefined,
            code: typeof error?.code === 'string' || typeof error?.code === 'number' ? error.code : undefined,
        },
    }, {
        request,
        type,
        stage: 'provider_request',
        provider,
        retryable: isRetryableStatus(status),
    });

    return createProviderJsonResult(body, { status, ok: false });
}

/**
 * @param {import('node-fetch').Response} fetchResponse
 * @param {import('express').Request} request
 * @param {{ stage?: string | null, provider?: string | null }} [options]
 * @returns {Promise<{ kind: string, ok: boolean, status: number, body: { error: Record<string, any>, quota_error?: boolean } }>}
 */
async function createSanitizedProviderErrorResult(fetchResponse, request, { stage = 'provider_response', provider = null } = {}) {
    const sanitizedError = await buildSanitizedErrorResponse(fetchResponse, { request, stage, provider });
    return createProviderJsonResult(sanitizedError.body, { status: sanitizedError.status, ok: false });
}

/**
 * @param {import('node-fetch').Response} fetchResponse
 * @param {{ request?: import('express').Request | null, stage?: string | null, provider?: string | null }} [options]
 * @returns {Promise<{ status: number, body: { error: Record<string, any>, quota_error?: boolean } }>}
 */
async function buildSanitizedErrorResponse(fetchResponse, { request = null, stage = 'provider_response', provider = null } = {}) {
    let responseText = '';

    try {
        responseText = await fetchResponse.text();
    } catch {
        responseText = '';
    }

    const fallbackMessage = fetchResponse.statusText || 'Unknown error occurred';
    const summarizedBody = responseText ? sanitizeProviderErrorMessage(responseText, fallbackMessage) : '';
    const retryAfterMs = fetchResponse.status === 429
        ? parseRetryAfterHeader(fetchResponse.headers?.get('retry-after'))
        : null;

    logChatCompletionFailure(request ?? undefined, 'Chat completion request error', {
        stage,
        provider,
        upstreamStatus: fetchResponse.status,
    }, `${fallbackMessage}: ${summarizedBody || '(empty response body)'}`);

    return {
        status: getClientResponseStatus(fetchResponse.status || 500),
        body: annotateErrorPayload(responseText || null, {
            request,
            fallbackMessage,
            stage,
            provider,
            upstreamStatus: fetchResponse.status || null,
            retryable: isRetryableStatus(fetchResponse.status || 500),
            retryAfterMs,
        }),
    };
}

async function sendProviderDispatchResult(result, request, response, {
    timedWorldInfo = null,
    worldInfoOverflowed = false,
    worldInfo = null,
    promptSnapshotKey = null,
    messagesCount = null,
    firstIncludedMessageId = null,
    promptTokenCount = null,
} = {}) {
    try {
        await assertActiveSessionOperation(request);
        if (!result || typeof result !== 'object') {
            return response.status(500).send({ error: true });
        }

        if (result.kind === 'stream') {
            if (!result.response) {
                return response.status(500).send({ error: true });
            }

            if (!result.ok) {
                const sanitizedError = await buildSanitizedErrorResponse(result.response, { request });
                if (response.headersSent) {
                    response.write(`data: ${JSON.stringify(sanitizedError.body)}\n\n`);
                    response.flush?.();
                    return response.end();
                }
                return response.status(sanitizedError.status).send(sanitizedError.body);
            }

            return await forwardFetchResponseWithWorldInfo(
                result.response,
                response,
                request,
                timedWorldInfo,
                worldInfoOverflowed,
                worldInfo,
                promptSnapshotKey,
                messagesCount,
                firstIncludedMessageId,
                promptTokenCount,
            );
        }

        if (result.kind !== 'json') {
            if (response.headersSent) {
                return response.end();
            }
            return response.status(500).send({ error: true });
        }

        if (result.ok && promptSnapshotKey) {
            await updatePromptInspectionSnapshotCacheUsage(
                promptSnapshotKey,
                result.cacheUsage || extractPromptCacheUsage(result.body),
            );
        }

        const payload = result.ok
            ? attachWorldInfoResponseData(result.body, request, timedWorldInfo, worldInfoOverflowed, worldInfo, promptSnapshotKey, messagesCount, firstIncludedMessageId, promptTokenCount)
            : annotateErrorPayload(result.body, {
                request,
                stage: 'provider_response',
                retryable: isRetryableStatus(result.status || 500),
            });

        await assertActiveSessionOperation(request);

        if (response.headersSent) {
            if (!result.ok) {
                response.write(`data: ${JSON.stringify(payload)}\n\n`);
                response.flush?.();
            }
            return response.end();
        }

        return response.status(result.status || 200).send(payload);
    } finally {
        cleanupRequestSocketAbortListeners(request);
    }
}

/**
 * Sends a request to Claude API.
 * @param {express.Request} request Express request
 */
async function sendClaudeRequest(request) {
    const apiUrl = new URL(request.body.reverse_proxy || API_CLAUDE).toString().replace(/\/$/, '');
    const apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.CLAUDE);
    const divider = '-'.repeat(process.stdout.columns);
    const enableSystemPromptCache = getConfigValue('claude.enableSystemPromptCache', false, 'boolean');
    const cacheMode = getClaudeCacheMode(request.body, enableSystemPromptCache).mode;
    const automaticCacheTTL = getAutomaticClaudeCacheTTL(request.body, enableSystemPromptCache);
    let cachingAtDepth = getConfigValue('claude.cachingAtDepth', -1, 'number');
    // Disabled if not an integer or negative
    if (!Number.isInteger(cachingAtDepth) || cachingAtDepth < 0) {
        cachingAtDepth = -1;
    }

    if (!apiKey && !request.body.reverse_proxy) {
        console.warn(color.red(`Claude API key is missing.\n${divider}`));
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    try {
        const controller = new AbortController();
        bindAbortControllerToRequestSocket(request, controller);
        const useTools = Array.isArray(request.body.tools) && request.body.tools.length > 0;
        const useSystemPrompt = Boolean(request.body.claude_use_sysprompt);
        const cacheTTL = getConfigValue('claude.extendedTTL', false, 'boolean') ? '1h' : '5m';
        let catalog = null;
        try {
            catalog = await resolveClaudeCatalog(apiUrl, apiKey);
        } catch {
            // Catalog failures must not reveal upstream content or block a proxy model.
        }
        const modelInfo = catalog?.data?.find(model => model.id === request.body.model);
        if (!request.body.reverse_proxy && catalog && !catalog.stale && !modelInfo) {
            return createProviderJsonResult({ error: { message: 'The selected Claude model is unavailable. Select a model returned by Anthropic.' } }, { status: 400, ok: false });
        }
        const effectiveMaxTokens = modelInfo?.max_tokens && Number.isFinite(request.body.max_tokens)
            ? Math.min(request.body.max_tokens, modelInfo.max_tokens)
            : request.body.max_tokens;
        const policy = getClaudeRequestPolicy({
            model: modelInfo,
            reasoningEffort: request.body.reasoning_effort,
            includeReasoning: Boolean(request.body.include_reasoning),
            maxTokens: effectiveMaxTokens,
            stream: Boolean(request.body.stream),
            temperature: request.body.temperature,
            topP: request.body.top_p,
            topK: request.body.top_k,
            prefill: request.body.assistant_prefill,
            hasTools: useTools || Boolean(request.body.enable_web_search),
            jsonSchema: request.body.json_schema,
            calculateBudget: calculateClaudeBudgetTokens,
        });
        if (policy.error) {
            return createProviderJsonResult({ error: { message: policy.error } }, { status: 400, ok: false });
        }
        const convertedPrompt = convertClaudeMessages(request.body.messages, policy.prefill, useSystemPrompt, useTools, getPromptNames(request));
        // Add custom stop sequences
        const stopSequences = [];
        if (Array.isArray(request.body.stop)) {
            stopSequences.push(...request.body.stop);
        }

        const requestBody = {
            /** @type {any} */ system: [],
            messages: convertedPrompt.messages,
            model: request.body.model,
            max_tokens: effectiveMaxTokens,
            stop_sequences: stopSequences,
            stream: request.body.stream,
            ...policy.body,
        };
        if (automaticCacheTTL) requestBody.cache_control = { type: 'ephemeral', ...(automaticCacheTTL === '1h' ? { ttl: '1h' } : {}) };
        delete requestBody.jsonTool;
        if (useSystemPrompt) {
            if (cacheMode === 'inherit' && enableSystemPromptCache && Array.isArray(convertedPrompt.systemPrompt) && convertedPrompt.systemPrompt.length) {
                convertedPrompt.systemPrompt[convertedPrompt.systemPrompt.length - 1]['cache_control'] = { type: 'ephemeral', ttl: cacheTTL };
            }

            requestBody.system = convertedPrompt.systemPrompt;
        } else {
            delete requestBody.system;
        }
        if (useTools) {
            requestBody.tool_choice = { type: request.body.tool_choice };
            requestBody.tools = request.body.tools
                .filter(tool => tool.type === 'function')
                .map(tool => tool.function)
                .map(fn => ({ name: fn.name, description: fn.description, input_schema: flattenSchema(fn.parameters, request.body.chat_completion_source) }));

            if (cacheMode === 'inherit' && enableSystemPromptCache && requestBody.tools.length) {
                requestBody.tools[requestBody.tools.length - 1]['cache_control'] = { type: 'ephemeral', ttl: cacheTTL };
            }
        }

        if (policy.body.jsonTool) {
            requestBody.tools = [...(requestBody.tools || []), policy.body.jsonTool];
            requestBody.tool_choice = { type: 'tool', name: policy.body.jsonTool.name };
        }

        if (request.body.enable_web_search) {
            const webSearchTool = [{
                'type': 'web_search_20250305',
                'name': 'web_search',
            }];
            requestBody.tools = [...webSearchTool, ...(requestBody.tools || [])];
        }

        if (cacheMode === 'inherit' && cachingAtDepth !== -1) {
            cachingAtDepthForClaude(convertedPrompt.messages, cachingAtDepth, cacheTTL);
        }

        if (requestBody.thinking?.type === 'enabled') {
            const minThinkTokens = 1024;
            if (requestBody.max_tokens <= minThinkTokens) {
                const newValue = requestBody.max_tokens + minThinkTokens;
                console.warn(color.yellow(`Claude thinking requires a minimum of ${minThinkTokens} response tokens.`));
                console.info(color.blue(`Increasing response length to ${newValue}.`));
                requestBody.max_tokens = newValue;
            }
        }

        console.debug('Claude request:', getSafeProviderRequestLog(requestBody));

        const generateResponse = await fetch(`${apiUrl}/messages`, applyAdditionalParameters(request.body, {
            method: 'POST',
            signal: controller.signal,
            body: requestBody,
            headers: {
                'Content-Type': 'application/json',
                'anthropic-version': CLAUDE_API_VERSION,
                ...(apiKey ? { 'x-api-key': apiKey } : {}),
            },
        }));

        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }

            /** @type {any} */
            const generateResponseJson = await generateResponse.json();
            const responseText = generateResponseJson?.content?.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('') || '';

            // Wrap it back to OAI format + save the original content
            const reply = {
                choices: [{ 'message': { 'content': responseText } }],
                content: generateResponseJson.content,
                stop_reason: generateResponseJson.stop_reason,
                model: generateResponseJson.model,
            };
            if (automaticCacheTTL && generateResponseJson.usage) {
                const usage = generateResponseJson.usage;
                reply.usage = {
                    input_tokens: usage.input_tokens,
                    cache_read_input_tokens: usage.cache_read_input_tokens,
                    cache_creation_input_tokens: usage.cache_creation_input_tokens,
                    cache_creation: usage.cache_creation && {
                        ephemeral_5m_input_tokens: usage.cache_creation.ephemeral_5m_input_tokens,
                        ephemeral_1h_input_tokens: usage.cache_creation.ephemeral_1h_input_tokens,
                    },
                };
            }
            return createProviderJsonResult(reply, { cacheUsage: extractPromptCacheUsage(generateResponseJson) });
        }
    } catch (error) {
        console.error(color.red(`Error communicating with Claude: ${error}\n${divider}`));
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with Claude API.' });
    }
}

/**
 * Sends a request to Google AI API.
 * @param {express.Request} request Express request
 * @param {(attempt: number, limit: number) => void} onRetry Publishes content-free retry progress.
 */
async function sendMakerSuiteRequest(request, onRetry) {
    const useVertexAi = request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.VERTEXAI;
    const apiName = useVertexAi ? 'Google Vertex AI' : 'Google AI Studio';
    const serviceTier = request.body.service_tier;
    if (!useVertexAi && serviceTier !== undefined && serviceTier !== '' && !['standard', 'flex', 'priority'].includes(serviceTier)) {
        return createProviderJsonResult({ error: true, message: 'Invalid Gemini service tier.' }, { status: 400, ok: false });
    }
    const cacheWriteMode = request.body.gemini_cache_write_mode;
    if (!useVertexAi && cacheWriteMode !== undefined && !['default', 'on', 'off'].includes(cacheWriteMode)) {
        return createProviderJsonResult({ error: { message: 'Invalid Gemini cache write mode.' } }, { status: 400, ok: false });
    }
    const retryLimit = request.body.google_503_retries ?? 3;
    if (!useVertexAi && (!Number.isInteger(retryLimit) || retryLimit < 0 || retryLimit > 10)) {
        return createProviderJsonResult({ error: { message: 'Invalid Google AI Studio retry limit.' } }, { status: 400, ok: false });
    }
    const reasoningEffort = request.body.reasoning_effort ?? 'auto';
    if (!['auto', 'min', 'low', 'medium', 'high', 'max', ''].includes(reasoningEffort)) {
        return createProviderJsonResult({ error: { message: 'Invalid Google reasoning effort.' } }, { status: 400, ok: false });
    }
    let apiUrl;
    let apiKey;

    let authHeader;
    let authType;

    if (useVertexAi) {
        apiUrl = new URL(request.body.reverse_proxy || API_VERTEX_AI);

        try {
            const auth = await getVertexAIAuth(request);
            authHeader = auth.authHeader;
            authType = auth.authType;
            console.debug(`Using Vertex AI authentication type: ${authType}`);
        } catch (error) {
            console.warn(`${apiName} authentication failed: ${error.message}`);
            return createProviderJsonResult({ error: true, message: error.message }, { status: 400, ok: false });
        }
    } else {
        apiUrl = new URL(request.body.reverse_proxy || API_MAKERSUITE);
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.MAKERSUITE);

        if (!request.body.reverse_proxy && !apiKey) {
            console.warn(`${apiName} API key is missing.`);
            return createProviderJsonResult({ error: true }, { status: 400, ok: false });
        }

        authHeader = `Bearer ${apiKey}`;
        authType = 'api_key';
    }

    const model = String(request.body.model);
    const disableCacheWrites = !useVertexAi && cacheWriteMode !== 'on' && /^gemini-4(?:[.-]|$)/i.test(model);
    const stream = Boolean(request.body.stream);
    const enableWebSearch = Boolean(request.body.enable_web_search);
    const requestImages = Boolean(request.body.request_images);
    const includeReasoning = Boolean(request.body.include_reasoning);
    const isGemma = model.includes('gemma');
    const isLearnLM = model.includes('learnlm');

    const responseMimeType = request.body.responseMimeType ?? (request.body.json_schema ? 'application/json' : undefined);
    const responseSchema = request.body.responseSchema ?? (request.body.json_schema ? request.body.json_schema.value : undefined);

    const { thinkingConfig, interactionThinkingConfig } = getGoogleThinkingConfig({
        model,
        reasoningEffort: reasoningEffort || 'auto',
        maxTokens: request.body.max_tokens,
        includeThoughts: includeReasoning,
        useVertexAi,
        directAiStudio: !useVertexAi && !request.body.reverse_proxy,
    });
    if (thinkingConfig?.thinkingBudget !== undefined && (!Number.isInteger(thinkingConfig.thinkingBudget) || thinkingConfig.thinkingBudget < 0)) {
        return createProviderJsonResult({ error: { message: 'Invalid Google thinking budget.' } }, { status: 400, ok: false });
    }

    const generationConfig = {
        stopSequences: request.body.stop,
        candidateCount: 1,
        maxOutputTokens: request.body.max_tokens,
        temperature: request.body.temperature,
        topP: request.body.top_p,
        topK: request.body.top_k || undefined,
        responseMimeType: responseMimeType,
        responseSchema: responseSchema,
        seed: request.body.seed,
        thinkingConfig,
    };

    function getGeminiBody() {
        // #region UGLY MODEL LISTS AREA
        const imageGenerationModels = [
            'gemini-2.0-flash-exp',
            'gemini-2.0-flash-exp-image-generation',
            'gemini-2.0-flash-preview-image-generation',
            'gemini-2.5-flash-image-preview',
            'gemini-2.5-flash-image',
            'gemini-3-pro-image-preview',
        ];

        const noSearchModels = [
            'gemini-2.0-flash-lite',
            'gemini-2.0-flash-lite-001',
            'gemini-2.0-flash-lite-preview-02-05',
            'gemini-robotics-er-1.5-preview',
        ];
        // #endregion

        if (!Array.isArray(generationConfig.stopSequences) || !generationConfig.stopSequences.length) {
            delete generationConfig.stopSequences;
        }

        const enableImageModality = requestImages && imageGenerationModels.includes(model);
        if (enableImageModality) {
            generationConfig.responseModalities = ['text', 'image'];
        }

        const useSystemPrompt = !enableImageModality && !isGemma && request.body.use_makersuite_sysprompt;

        const tools = [];
        const prompt = convertGooglePrompt(structuredClone(request.body.messages), model, useSystemPrompt, getPromptNames(request));
        const safetySettings = [...GEMINI_SAFETY, ...(useVertexAi ? VERTEX_SAFETY : [])];

        if (enableWebSearch && !enableImageModality && !isGemma && !isLearnLM && !noSearchModels.includes(model)) {
            tools.push({ google_search: {} });
        }

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0 && !enableImageModality && !isGemma) {
            const functionDeclarations = [];
            for (const tool of structuredClone(request.body.tools)) {
                if (tool.type === 'function') {
                    if (tool.function.parameters?.$schema) {
                        delete tool.function.parameters.$schema;
                    }
                    if (tool.function.parameters?.properties && Object.keys(tool.function.parameters.properties).length === 0) {
                        delete tool.function.parameters;
                    }
                    functionDeclarations.push(tool.function);
                }
            }
            tools.push({ function_declarations: functionDeclarations });
        }

        let body = {
            contents: prompt.contents,
            safetySettings: safetySettings,
            generationConfig: generationConfig,
        };

        if (!useVertexAi && serviceTier) {
            body.service_tier = serviceTier;
        }

        if (useSystemPrompt && Array.isArray(prompt.system_instruction.parts) && prompt.system_instruction.parts.length) {
            body.systemInstruction = prompt.system_instruction;
        }

        if (tools.length) {
            body.tools = tools;
        }

        return body;
    }

    const body = getGeminiBody();
    const compatible = request.body.google_api_mode === 'preserve_compatibility';
    if (!compatible) {
        body.generationConfig.temperature = 1;
        delete body.generationConfig.topP;
        delete body.generationConfig.topK;
    }
    const requiresThinkingBudget = thinkingConfig?.thinkingBudget !== undefined && !interactionThinkingConfig;
    const legacyModel = requiresLegacyGoogleApi(model) || requiresThinkingBudget || (compatible && (Boolean(request.body.reverse_proxy) || useVertexAi && request.body.vertexai_region && request.body.vertexai_region !== 'global'));
    let interactionBody;
    if (!legacyModel) {
        try {
            interactionBody = toGoogleInteraction(body, model, stream, request.body.messages, interactionThinkingConfig);
        } catch (error) {
            if (!compatible) return createProviderJsonResult({ error: { message: error.message } }, { status: 400, ok: false });
        }
    }
    console.debug(`${apiName} request:`, getSafeProviderRequestLog(body));

    try {
        const controller = new AbortController();
        bindAbortControllerToRequestSocket(request, controller);

        if (!useVertexAi) request.activeSessionOperation?.signal?.throwIfAborted();
        let fetchGoogle = useVertexAi ? fetch : createGoogleGenerationFetch(retryLimit, controller.signal, onRetry);
        const apiVersion = getConfigValue('gemini.apiVersion', 'v1beta');
        const responseType = (stream ? 'streamGenerateContent' : 'generateContent');

        let url;
        let headers = {
            'Content-Type': 'application/json',
        };

        if (useVertexAi) {
            if (authType === 'express') {
                // For Express mode (API key authentication), use the key parameter
                const keyParam = authHeader.replace('Bearer ', '');
                const region = request.body.vertexai_region || 'us-central1';
                const projectId = request.body.vertexai_express_project_id;
                const baseUrl = region === 'global'
                    ? 'https://aiplatform.googleapis.com'
                    : `https://${region}-aiplatform.googleapis.com`;
                url = projectId
                    ? `https://aiplatform.googleapis.com/v1/projects/${projectId}/locations/${region}/publishers/google/models/${model}:${responseType}${stream ? '?alt=sse' : ''}`
                    : `${baseUrl}/v1/publishers/google/models/${model}:${responseType}${stream ? '?alt=sse' : ''}`;
                headers['x-goog-api-key'] = keyParam;
            } else if (authType === 'full') {
                // For Full mode (service account authentication), use project-specific URL
                // Get project ID from Service Account JSON
                const serviceAccountJson = readRequestSecret(request, SECRET_KEYS.VERTEXAI_SERVICE_ACCOUNT);
                if (!serviceAccountJson) {
                    console.warn('Vertex AI Service Account JSON is missing.');
                    return createProviderJsonResult({ error: true }, { status: 400, ok: false });
                }

                let projectId;
                try {
                    const serviceAccount = JSON.parse(serviceAccountJson);
                    projectId = getProjectIdFromServiceAccount(serviceAccount);
                } catch (error) {
                    console.error('Failed to extract project ID from Service Account JSON:', error);
                    return createProviderJsonResult({ error: true }, { status: 400, ok: false });
                }
                const region = request.body.vertexai_region || 'us-central1';
                // Handle global region differently - no region prefix in hostname
                if (region === 'global') {
                    url = `https://aiplatform.googleapis.com/v1/projects/${projectId}/locations/${region}/publishers/google/models/${model}:${responseType}${stream ? '?alt=sse' : ''}`;
                } else {
                    url = `https://${region}-aiplatform.googleapis.com/v1/projects/${projectId}/locations/${region}/publishers/google/models/${model}:${responseType}${stream ? '?alt=sse' : ''}`;
                }
                headers['Authorization'] = authHeader;
            } else {
                // For proxy mode, use the original URL with Authorization header
                url = `${apiUrl.toString().replace(/\/$/, '')}/v1/publishers/google/models/${model}:${responseType}${stream ? '?alt=sse' : ''}`;
                headers['Authorization'] = authHeader;
            }
        } else {
            url = `${apiUrl.toString().replace(/\/$/, '')}/${apiVersion}/models/${model}:${responseType}${stream ? '?alt=sse' : ''}`;
            if (apiKey) headers['x-goog-api-key'] = apiKey;
        }

        if (interactionBody) {
            const region = request.body.vertexai_region || 'us-central1';
            let interactionsUrl;
            if (useVertexAi) {
                const base = request.body.reverse_proxy ? trimTrailingSlash(request.body.reverse_proxy) : region === 'global' ? 'https://aiplatform.googleapis.com' : `https://${region}-aiplatform.googleapis.com`;
                if (authType === 'full') {
                    const serviceAccount = JSON.parse(readRequestSecret(request, SECRET_KEYS.VERTEXAI_SERVICE_ACCOUNT));
                    interactionsUrl = `${base}/v1beta1/projects/${getProjectIdFromServiceAccount(serviceAccount)}/locations/${region}/interactions`;
                    headers.Authorization = authHeader;
                } else if (authType === 'express') {
                    const projectId = request.body.vertexai_express_project_id;
                    interactionsUrl = projectId ? `${base}/v1beta1/projects/${projectId}/locations/${region}/interactions` : `${base}/v1beta1/locations/${region}/interactions`;
                    headers['x-goog-api-key'] = authHeader.replace('Bearer ', '');
                } else {
                    interactionsUrl = `${base}/v1beta1/interactions`;
                    headers.Authorization = authHeader;
                }
            } else {
                interactionsUrl = `${trimTrailingSlash(request.body.reverse_proxy || API_MAKERSUITE)}/${apiVersion}/interactions`;
                if (apiKey) headers['x-goog-api-key'] = apiKey;
            }
            const options = applyAdditionalParameters(request.body, { body: interactionBody, method: 'POST', headers, signal: controller.signal });
            // Privacy and chat ownership cannot be overridden by user-supplied provider parameters.
            const finalBody = JSON.parse(options.body);
            // Interactions uses fixed sampling, including when additional parameters are supplied.
            for (const key of ['temperature', 'top_p', 'top_k', 'presence_penalty', 'frequency_penalty']) {
                delete finalBody[key];
                if (finalBody.generation_config && typeof finalBody.generation_config === 'object') {
                    delete finalBody.generation_config[key];
                }
            }
            finalBody.model = model;
            finalBody.stream = stream;
            finalBody.store = false;
            if (disableCacheWrites) {
                delete finalBody.cacheControl;
                finalBody.cache_control = { mode: 'off' };
            }
            delete finalBody.previous_interaction_id;
            delete finalBody.background;
            const chatScope = getPromptInspectionInfo(request)?.chatScope;
            const conversation = request.body.google_api_mode === 'stateful' && chatScope
                ? prepareGoogleConversation(finalBody, {
                    root: globalThis.DATA_ROOT,
                    user: request.user?.profile?.handle,
                    chat: request.body.prompt_context.promptInspection.chatScope || chatScope,
                    endpoint: interactionsUrl,
                    credential: JSON.stringify(options.headers.raw()),
                }) : null;
            const sink = request.googleSink;
            const background = conversation && sink && !useVertexAi && !request.body.reverse_proxy
                && options.headers.get('x-goog-api-key') === apiKey && !options.headers.has('authorization');
            if (background) {
                delete finalBody.continuation_token;
                if (serviceTier) finalBody.service_tier = serviceTier;
                const outcome = await runGoogleJob({
                    id: sink.id, handle: sink.userHandle, key: apiKey, version: apiVersion,
                    secretId: request.body.secret_id?.trim?.() || null,
                    body: finalBody, headers: options.headers, conversation, retryLimit,
                    metadata: request.googleMetadata,
                    cacheUsage: tokens => updatePromptInspectionSnapshotCacheUsage(request.googleMetadata.promptSnapshotKey, { cachedInputTokens: tokens }),
                });
                if (outcome?.kind !== 'legacy') return { kind: 'managed' };
                request.googleRetryCount = outcome.attempt;
                fetchGoogle = createGoogleGenerationFetch(retryLimit, controller.signal, onRetry, { initialAttempt: outcome.attempt });
            }
            options.body = JSON.stringify(finalBody);
            let result = background ? null : await fetchGoogle(interactionsUrl, options);
            if (result && !result.ok && finalBody.previous_interaction_id && [400, 404, 410].includes(result.status)) {
                const error = await result.clone().json().catch(() => null);
                if (/(?:previous_interaction_id|interaction)[^.]{0,100}(?:expired|not found|does not exist)/i.test(String(error?.error?.message || ''))) {
                    conversation.reset();
                    options.body = JSON.stringify(finalBody);
                    result = await fetchGoogle(interactionsUrl, options);
                }
            }
            if (!useVertexAi && result?.status === 503) {
                // With retries disabled the fetch helper returns the original HTTP failure.
                result.body?.destroy();
                return createProviderJsonResult({
                    error: { code: 'GOOGLE_503_EXHAUSTED', upstream_status: 503, message: 'Google AI Studio is temporarily unavailable. Please try again manually.' },
                }, { status: 503, ok: false });
            }
            if (!result) {
                // Background dispatch already established that Interactions is unsupported.
            } else if (!result.ok) {
                // Only a definitive unsupported endpoint/model/feature response can retry.
                const error = await result.clone().json().catch(() => null);
                const unsupported = isGoogleInteractionsUnsupported(result.status, String(error?.error?.message || ''));
                if (!unsupported) return createProviderJsonResult({ error: { message: 'Google Interactions request failed.' } }, { status: result.status, ok: false });
                // The original Gemini body is intact; retry once through generateContent.
            } else if (stream) {
                return createProviderStreamResult(streamGoogleInteraction(result, conversation?.complete, { retry: fetchGoogle.retry, refetch: () => fetchGoogle(interactionsUrl, options) }));
            } else {
                const interaction = await result.json();
                const reply = fromGoogleInteraction(interaction);
                if (!reply.responseContent.parts.length) return createProviderJsonResult({ error: { message: 'Google returned no model output.' } }, { status: 502, ok: false });
                conversation?.complete(interaction);
                return createProviderJsonResult(reply, { cacheUsage: { cachedInputTokens: interaction?.usage?.total_cached_tokens } });
            }
        }

        const options = applyAdditionalParameters(request.body, {
            body: body,
            method: 'POST',
            headers: headers,
            signal: controller.signal,
        });
        if (disableCacheWrites) {
            const finalBody = JSON.parse(options.body);
            delete finalBody.cache_control;
            finalBody.cacheControl = { mode: 'OFF' };
            options.body = JSON.stringify(finalBody);
        }
        if (request.googleSink) markGoogleMode(request.googleSink.id, request.googleSink.userHandle, 'legacy');
        const generateResponse = await fetchGoogle(url, options);

        if (stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }

            /** @type {any} */
            const generateResponseJson = await generateResponse.json();

            const candidates = generateResponseJson?.candidates;
            if (!candidates || candidates.length === 0) {
                let message = `${apiName} API returned no candidate`;
                console.warn(message);
                if (generateResponseJson?.promptFeedback?.blockReason) {
                    message += `\nPrompt was blocked due to : ${generateResponseJson.promptFeedback.blockReason}`;
                }
                return createProviderJsonResult({ error: { message } }, { ok: false });
            }

            const responseContent = candidates[0].content ?? candidates[0].output;
            const functionCall = (candidates?.[0]?.content?.parts ?? []).some(part => part.functionCall);
            const inlineData = (candidates?.[0]?.content?.parts ?? []).some(part => part.inlineData);
            console.debug(`${apiName} response:`, { candidatesCount: candidates.length });

            const responseText = typeof responseContent === 'string' ? responseContent : responseContent?.parts?.filter(part => !part.thought)?.map(part => part.text)?.join('\n\n');
            if (!responseText && !functionCall && !inlineData) {
                let message = `${apiName} Candidate text empty`;
                console.warn(message);
                return createProviderJsonResult({ error: { message } }, { ok: false });
            }

            // Wrap it back to OAI format
            const reply = { choices: [{ 'message': { 'content': responseText } }], responseContent };
            return createProviderJsonResult(reply, { cacheUsage: extractPromptCacheUsage(generateResponseJson) });
        }
    } catch (error) {
        if (error.code === 'GOOGLE_503_EXHAUSTED') {
            return createProviderJsonResult({
                error: { code: error.code, message: error.message, upstream_status: error.upstreamStatus, retryable: false },
            }, { status: error.upstreamStatus, ok: false });
        }
        if (request.googleSink) {
            const { id, userHandle } = request.googleSink;
            if (getGenerationJob(id, userHandle)?.google?.managed) {
                return createProviderJsonResult({ error: { message: 'Generation failed.' } }, { status: 502, ok: false });
            }
            const status = getLocalProviderErrorStatus(error);
            const safe = {
                name: status === 504 ? 'AbortError' : 'ProviderRequestError',
                code: status === 502 ? error.code : undefined,
            };
            logChatCompletionFailure(request, 'Google generation failed', { stage: 'provider_request' }, safe);
            return createLocalProviderErrorResult(safe, request, { fallbackMessage: 'Error communicating with Google AI Studio API.' });
        }
        console.error(`Error communicating with ${apiName} API:`, error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: `Error communicating with ${apiName} API.` });
    }
}

/**
 * Sends a request to AI21 API.
 * @param {express.Request} request Express request
 */
async function sendAI21Request(request) {
    if (!request.body) return createProviderJsonResult({ error: true }, { status: 400, ok: false });

    const apiKey = readRequestSecret(request, SECRET_KEYS.AI21);
    if (!apiKey) {
        console.warn('AI21 API key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    const bodyParams = {};
    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);
    // Hack to support JSON schema
    if (request.body.json_schema) {
        bodyParams.response_format = {
            type: 'json_object',
        };
        const message = {
            role: 'user',
            content: `JSON schema for the response:\n${JSON.stringify(request.body.json_schema.value, null, 4)}`,
        };
        request.body.messages.push(message);
    }
    const convertedPrompt = convertAI21Messages(request.body.messages, getPromptNames(request));
    const body = {
        messages: convertedPrompt,
        model: request.body.model,
        max_tokens: request.body.max_tokens,
        temperature: request.body.temperature,
        top_p: request.body.top_p,
        stop: request.body.stop,
        stream: request.body.stream,
        tools: request.body.tools,
        ...bodyParams,
    };
    const options = applyAdditionalParameters(request.body, {
        method: 'POST',
        headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
        },
        body: body,
        signal: controller.signal,
    });

    console.debug('AI21 request:', getSafeProviderRequestLog(body));

    try {
        const generateResponse = await fetch(API_AI21 + '/chat/completions', options);
        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('AI21 response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    } catch (error) {
        console.error('Error communicating with AI21 API: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with AI21 API.' });
    }
}

/**
 * Sends a request to MistralAI API.
 * @param {express.Request} request Express request
 */
async function sendMistralAIRequest(request) {
    const apiUrl = new URL(request.body.reverse_proxy || API_MISTRAL).toString();
    const apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.MISTRALAI);

    if (!apiKey) {
        console.warn('MistralAI API key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    try {
        const messages = convertMistralMessages(request.body.messages, getPromptNames(request));
        const controller = new AbortController();
        bindAbortControllerToRequestSocket(request, controller);

        const requestBody = {
            'model': request.body.model,
            'messages': messages,
            'temperature': request.body.temperature,
            'top_p': request.body.top_p,
            'frequency_penalty': request.body.frequency_penalty,
            'presence_penalty': request.body.presence_penalty,
            'max_tokens': request.body.max_tokens,
            'stream': request.body.stream,
            'safe_prompt': request.body.safe_prompt,
            'random_seed': request.body.seed === -1 ? undefined : request.body.seed,
            'stop': Array.isArray(request.body.stop) && request.body.stop.length > 0 ? request.body.stop : undefined,
        };

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            requestBody['tools'] = request.body.tools;
            requestBody['tool_choice'] = request.body.tool_choice;
        }

        if (request.body.json_schema) {
            requestBody['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: request.body.json_schema.name,
                    description: request.body.json_schema.description,
                    schema: request.body.json_schema.value,
                    strict: request.body.json_schema.strict ?? true,
                },
            };
        }

        const config = applyAdditionalParameters(request.body, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
            },
            body: requestBody,
            signal: controller.signal,
            timeout: 0,
        });

        console.debug('MisralAI request:', getSafeProviderRequestLog(requestBody));

        const generateResponse = await fetch(apiUrl + '/chat/completions', config);
        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('MistralAI response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    } catch (error) {
        console.error('Error communicating with MistralAI API: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with MistralAI API.' });
    }
}

/**
 * Sends a request to Cohere API.
 * @param {express.Request} request Express request
 */
async function sendCohereRequest(request) {
    const apiKey = readRequestSecret(request, SECRET_KEYS.COHERE);
    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);

    if (!apiKey) {
        console.warn('Cohere API key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    try {
        const convertedHistory = convertCohereMessages(request.body.messages, getPromptNames(request));
        const tools = [];

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            tools.push(...request.body.tools);
            tools.forEach(tool => {
                if (tool?.function?.parameters?.$schema) {
                    delete tool.function.parameters.$schema;
                }
            });
        }

        // https://docs.cohere.com/reference/chat
        const requestBody = {
            stream: Boolean(request.body.stream),
            model: request.body.model,
            messages: convertedHistory.chatHistory,
            temperature: request.body.temperature,
            max_tokens: request.body.max_tokens,
            k: request.body.top_k,
            p: request.body.top_p,
            seed: request.body.seed,
            stop_sequences: request.body.stop,
            frequency_penalty: request.body.frequency_penalty,
            presence_penalty: request.body.presence_penalty,
            documents: [],
            tools: tools,
        };

        const canDoSafetyMode = String(request.body.model).endsWith('08-2024');
        if (canDoSafetyMode) {
            requestBody.safety_mode = 'OFF';
        }

        if (request.body.json_schema) {
            requestBody.response_format = {
                type: 'json_schema',
                schema: request.body.json_schema.value,
            };
        }

        console.debug('Cohere request:', getSafeProviderRequestLog(requestBody));

        const config = applyAdditionalParameters(request.body, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
            },
            body: requestBody,
            signal: controller.signal,
            timeout: 0,
        });

        const apiUrl = API_COHERE_V2 + '/chat';

        if (request.body.stream) {
            const stream = await fetch(apiUrl, config);
            return createProviderStreamResult(stream);
        } else {
            const generateResponse = await fetch(apiUrl, config);
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('Cohere response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    } catch (error) {
        console.error('Error communicating with Cohere API: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with Cohere API.' });
    }
}

/**
 * Sends a request to DeepSeek API.
 * @param {express.Request} request Express request
 */
async function sendDeepSeekRequest(request) {
    const apiUrl = new URL(request.body.reverse_proxy || API_DEEPSEEK).toString();
    const apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.DEEPSEEK);

    if (!apiKey && !request.body.reverse_proxy) {
        console.warn('DeepSeek API key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);

    try {
        let bodyParams = {};

        if (request.body.logprobs > 0) {
            bodyParams['top_logprobs'] = request.body.logprobs;
            bodyParams['logprobs'] = true;
        }

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            bodyParams['tools'] = request.body.tools;
            bodyParams['tool_choice'] = request.body.tool_choice;

            // DeepSeek doesn't permit empty required arrays
            bodyParams.tools.forEach(tool => {
                const required = tool?.function?.parameters?.required;
                if (Array.isArray(required) && required.length === 0) {
                    delete tool.function.parameters.required;
                }
            });
        }

        // Hack to support JSON schema
        if (request.body.json_schema) {
            bodyParams.response_format = {
                type: 'json_object',
            };
            const message = {
                role: 'user',
                content: `JSON schema for the response:\n${JSON.stringify(request.body.json_schema.value, null, 4)}`,
            };
            request.body.messages.push(message);
        }

        const processedMessages = addAssistantPrefix(postProcessPrompt(request.body.messages, PROMPT_PROCESSING_TYPE.SEMI_TOOLS, getPromptNames(request)), bodyParams.tools, 'prefix');

        const requestBody = {
            'messages': processedMessages,
            'model': request.body.model,
            'temperature': request.body.temperature,
            'max_tokens': request.body.max_tokens,
            'stream': request.body.stream,
            'presence_penalty': request.body.presence_penalty,
            'frequency_penalty': request.body.frequency_penalty,
            'top_p': request.body.top_p,
            'stop': request.body.stop,
            'seed': request.body.seed,
            ...bodyParams,
        };

        const config = applyAdditionalParameters(request.body, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
            },
            body: requestBody,
            signal: controller.signal,
        });

        console.debug('DeepSeek request:', getSafeProviderRequestLog(requestBody));

        const generateResponse = await fetch(apiUrl + '/chat/completions', config);

        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('DeepSeek response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    } catch (error) {
        console.error('Error communicating with DeepSeek API: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with DeepSeek API.' });
    }
}

/**
 * Sends a request to XAI API.
 * @param {express.Request} request Express request
 */
async function sendXaiRequest(request) {
    const apiUrl = new URL(request.body.reverse_proxy || API_XAI).toString();
    const apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.XAI);

    if (!apiKey && !request.body.reverse_proxy) {
        console.warn('xAI API key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);

    try {
        let bodyParams = {};

        if (request.body.logprobs > 0) {
            bodyParams['top_logprobs'] = request.body.logprobs;
            bodyParams['logprobs'] = true;
        }

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            bodyParams['tools'] = request.body.tools;
            bodyParams['tool_choice'] = request.body.tool_choice;
        }

        if (Array.isArray(request.body.stop) && request.body.stop.length > 0) {
            bodyParams['stop'] = request.body.stop;
        }

        if (request.body.reasoning_effort) {
            bodyParams['reasoning_effort'] = request.body.reasoning_effort === 'high' ? 'high' : 'low';
        }

        if (request.body.enable_web_search) {
            bodyParams['search_parameters'] = {
                mode: 'on',
                sources: [
                    { type: 'web', safe_search: false },
                    { type: 'news', safe_search: false },
                    { type: 'x' },
                ],
            };
        }

        if (request.body.json_schema) {
            bodyParams['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: request.body.json_schema.name,
                    strict: request.body.json_schema.strict ?? true,
                    schema: request.body.json_schema.value,
                },
            };
        }

        const processedMessages = request.body.messages = convertXAIMessages(request.body.messages, getPromptNames(request));

        const requestBody = {
            'messages': processedMessages,
            'model': request.body.model,
            'temperature': request.body.temperature,
            'max_tokens': request.body.max_tokens,
            'max_completion_tokens': request.body.max_completion_tokens,
            'stream': request.body.stream,
            'presence_penalty': request.body.presence_penalty,
            'frequency_penalty': request.body.frequency_penalty,
            'top_p': request.body.top_p,
            'seed': request.body.seed,
            'n': request.body.n,
            ...bodyParams,
        };

        const config = applyAdditionalParameters(request.body, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
            },
            body: requestBody,
            signal: controller.signal,
        });

        console.debug('xAI request:', getSafeProviderRequestLog(requestBody));

        const generateResponse = await fetch(apiUrl + '/chat/completions', config);

        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('xAI response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    } catch (error) {
        console.error('Error communicating with xAI API: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with xAI API.' });
    }
}

/**
 * Sends a request to AI/ML API.
 * @param {express.Request} request Express request
 */
async function sendAimlapiRequest(request) {
    const apiUrl = API_AIMLAPI;
    const apiKey = readRequestSecret(request, SECRET_KEYS.AIMLAPI);

    if (!apiKey) {
        console.warn('AI/ML API key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);

    try {
        let bodyParams = {};

        if (request.body.logprobs > 0) {
            bodyParams['top_logprobs'] = request.body.logprobs;
            bodyParams['logprobs'] = true;
        }

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            bodyParams['tools'] = request.body.tools;
            bodyParams['tool_choice'] = request.body.tool_choice;
        }

        if (Array.isArray(request.body.stop) && request.body.stop.length > 0) {
            bodyParams['stop'] = request.body.stop;
        }

        if (request.body.reasoning_effort) {
            bodyParams['reasoning_effort'] = request.body.reasoning_effort;
        }

        if (request.body.json_schema) {
            bodyParams['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: request.body.json_schema.name,
                    description: request.body.json_schema.description,
                    schema: request.body.json_schema.value,
                    strict: request.body.json_schema.strict ?? true,
                },
            };
        }

        const requestBody = {
            'messages': request.body.messages,
            'model': request.body.model,
            'temperature': request.body.temperature,
            'max_tokens': request.body.max_tokens,
            'stream': request.body.stream,
            'presence_penalty': request.body.presence_penalty,
            'frequency_penalty': request.body.frequency_penalty,
            'top_p': request.body.top_p,
            'seed': request.body.seed,
            'n': request.body.n,
            ...bodyParams,
        };

        const config = applyAdditionalParameters(request.body, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
                ...AIMLAPI_HEADERS,
            },
            body: requestBody,
            signal: controller.signal,
        });

        console.debug('AI/ML API request:', getSafeProviderRequestLog(requestBody));

        const generateResponse = await fetch(apiUrl + '/chat/completions', config);

        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('AI/ML API response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    } catch (error) {
        console.error('Error communicating with AI/ML API: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with AI/ML API.' });
    }
}

/**
 * Sends a request to Electron Hub.
 * @param {express.Request} request Express request
 */
async function sendElectronHubRequest(request) {
    const apiUrl = API_ELECTRONHUB;
    const apiKey = readRequestSecret(request, SECRET_KEYS.ELECTRONHUB);

    if (!apiKey) {
        console.warn('Electron Hub key is missing.');
        return createProviderJsonResult({ error: true }, { status: 400, ok: false });
    }

    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);

    try {
        let bodyParams = {};

        if (request.body.enable_web_search) {
            bodyParams['web_search'] = true;
        }

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            bodyParams['tools'] = request.body.tools;
            bodyParams['tool_choice'] = request.body.tool_choice;
        }

        if (request.body.reasoning_effort) {
            bodyParams['reasoning_effort'] = request.body.reasoning_effort;
        }

        if (request.body.json_schema) {
            bodyParams['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: request.body.json_schema.name,
                    description: request.body.json_schema.description,
                    schema: request.body.json_schema.value,
                    strict: request.body.json_schema.strict ?? true,
                },
            };
        }

        const requestBody = {
            'messages': request.body.messages,
            'model': request.body.model,
            'temperature': request.body.temperature,
            'max_tokens': request.body.max_tokens,
            'stream': request.body.stream,
            'presence_penalty': request.body.presence_penalty,
            'frequency_penalty': request.body.frequency_penalty,
            'top_p': request.body.top_p,
            'top_k': request.body.top_k,
            'logit_bias': request.body.logit_bias,
            'seed': request.body.seed,
            'stream_options': request.body.stream ? { include_usage: true } : undefined,
            ...bodyParams,
        };
        const automaticCacheTTL = getAutomaticClaudeCacheTTL(request.body, getConfigValue('claude.enableSystemPromptCache', false, 'boolean'));
        if (automaticCacheTTL) requestBody.cache_control = { type: 'ephemeral', ...(automaticCacheTTL === '1h' ? { ttl: '1h' } : {}) };

        const config = applyAdditionalParameters(request.body, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
            },
            body: requestBody,
            signal: controller.signal,
        });

        console.debug('Electron Hub request:', getSafeProviderRequestLog(requestBody));

        const generateResponse = await fetch(apiUrl + '/chat/completions', config);

        if (request.body.stream) {
            return createProviderStreamResult(generateResponse);
        } else {
            if (!generateResponse.ok) {
                return await createSanitizedProviderErrorResult(generateResponse, request);
            }
            const generateResponseJson = await generateResponse.json();
            console.debug('Electron Hub response:', generateResponseJson);
            return createProviderJsonResult(generateResponseJson);
        }
    }
    catch (error) {
        console.error('Error communicating with Electron Hub: ', error);
        return createLocalProviderErrorResult(error, request, { fallbackMessage: 'Error communicating with Electron Hub.' });
    }
}

/**
 * Sends a chat completion request to Azure OpenAI.
 * @param {express.Request} request Express request object (contains request.body with all generate_data)
 */
async function sendAzureOpenAIRequest(request) {
    // 1. GATHER & VALIDATE SETTINGS
    const { azure_base_url, azure_deployment_name, azure_api_version } = request.body;
    const apiKey = typeof request.body.azure_api_key === 'string'
        ? request.body.azure_api_key
        : readRequestSecret(request, SECRET_KEYS.AZURE_OPENAI);
    if (!azure_base_url || !azure_deployment_name || !azure_api_version || !apiKey) {
        return createProviderJsonResult({
            error: {
                message: 'Azure OpenAI configuration is incomplete. Please provide Base URL, Deployment Name, API Version, and API Key in the connection settings.',
            },
        }, { status: 400, ok: false });
    }

    // 2. PREPARE THE REQUEST
    const url = new URL(`/openai/deployments/${azure_deployment_name}/chat/completions`, azure_base_url);
    url.searchParams.set('api-version', azure_api_version);
    const endpointUrl = url.toString();

    // Create the base payload with all standard parameters
    const apiRequestBody = /** @type {any} */ ({});
    for (const key of AZURE_OPENAI_KEYS) {
        if (Object.hasOwn(request.body, key)) {
            apiRequestBody[key] = request.body[key];
        }
    }

    // Handle Structured Output (JSON Mode) by translating the custom `json_schema` object.
    if (request.body.json_schema) {
        apiRequestBody['response_format'] = {
            type: 'json_schema',
            json_schema: {
                name: request.body.json_schema.name,
                strict: request.body.json_schema.strict ?? true,
                schema: request.body.json_schema.value,
            },
        };
    }

    // Adjust logprobs for Azure OpenAI, which follows the OpenAI Chat Completions API spec.
    if (typeof apiRequestBody.logprobs === 'number' && apiRequestBody.logprobs > 0) {
        apiRequestBody.top_logprobs = apiRequestBody.logprobs;
        apiRequestBody.logprobs = true;
    }

    // Do not send reasoning effort to models which do not support it
    apiRequestBody['reasoning_effort'] = OPENAI_REASONING_EFFORT_MODELS.includes(request.body.model)
        ? OPENAI_FIXED_REASONING_EFFORT[request.body.model] ?? OPENAI_REASONING_EFFORT_MAP[request.body.reasoning_effort] ?? request.body.reasoning_effort
        : undefined;

    const controller = new AbortController();
    bindAbortControllerToRequestSocket(request, controller);

    const config = applyAdditionalParameters(request.body, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'api-key': apiKey,
        },
        body: apiRequestBody,
        signal: controller.signal,
    });

    console.info(`Sending request to Azure OpenAI: ${endpointUrl}`);
    console.debug('Azure OpenAI request:', getSafeProviderRequestLog(apiRequestBody));
    try {
        const fetchResponse = await fetch(endpointUrl, config);

        if (request.body.stream) {
            return createProviderStreamResult(fetchResponse);
        }

        if (fetchResponse.ok) {
            /** @type {any} */
            const json = await fetchResponse.json();
            console.debug('Azure OpenAI response:', json);
            return createProviderJsonResult(json);
        }

        return await createSanitizedProviderErrorResult(fetchResponse, request);
    } catch (error) {
        return createLocalProviderErrorResult(error, request, {
            fallbackMessage: error?.name === 'AbortError'
                ? 'Request was aborted by the client.'
                : 'An unknown network error occurred.',
        });
    }
}

export const router = express.Router();

function getServerPromptMacroEnv(promptContext) {
    const groupNames = Array.isArray(promptContext.groupNames) ? promptContext.groupNames.filter(Boolean) : [];
    const groupValues = promptContext.groupMacroValues || {};
    return {
        user: promptContext.userName || '',
        char: promptContext.charName || promptContext.name2 || '',
        group: groupValues.group || groupNames.join(', '),
        charIfNotGroup: groupValues.charIfNotGroup || groupValues.group || promptContext.charName || promptContext.name2 || '',
        groupNotMuted: groupValues.groupNotMuted || groupNames.join(', '),
        notChar: groupValues.notChar || promptContext.userName || '',
    };
}

async function readServerPromptAttachment(directories, file) {
    if (typeof file?.text === 'string') {
        return file.text;
    }

    try {
        const pathname = new URL(String(file?.url || ''), 'http://localhost').pathname;
        if (!pathname.startsWith('/user/files/')) {
            return '';
        }
        const filename = path.basename(decodeURIComponent(pathname));
        const filesRoot = path.resolve(directories.files);
        const filePath = path.resolve(filesRoot, filename);
        if (!filename || (filePath !== filesRoot && !filePath.startsWith(`${filesRoot}${path.sep}`))) {
            return '';
        }
        return await fsPromises.readFile(filePath, 'utf8');
    } catch {
        return '';
    }
}

async function appendServerPromptFiles(directories, message, content) {
    const files = Array.isArray(message?.extra?.files) ? message.extra.files : [];
    if (!files.length) {
        return content;
    }
    const fileTexts = (await Promise.all(files.map(file => readServerPromptAttachment(directories, file)))).filter(Boolean);
    return fileTexts.length ? `${fileTexts.join('\n\n')}\n\n${content}` : content;
}

function appendServerPromptTitles(message, content) {
    const titles = [];
    if (message?.extra?.append_title && message.extra.title) {
        titles.push(String(message.extra.title));
    }
    for (const media of Array.isArray(message?.extra?.media) ? message.extra.media : []) {
        if (media?.append_title && media.title) {
            titles.push(String(media.title));
        }
    }
    return titles.length ? `${content}\n\n${titles.join('\n\n')}` : content;
}

function addServerPromptReasoning(coreChat, promptContext, macroState, env) {
    const settings = promptContext.powerUser?.reasoning || {};
    const regexScripts = promptContext.promptRegexScripts || [];
    const maxAdditions = Math.max(0, Number(settings.max_additions) || 0);
    let additions = 0;

    for (let index = coreChat.length - 1; index >= 0; index--) {
        const isPrefix = promptContext.type === 'continue' && index === coreChat.length - 1;
        if (!isPrefix && (!settings.add_to_prompts || additions >= maxAdditions)) {
            break;
        }
        const depth = coreChat.length - index - (promptContext.type === 'continue' ? 2 : 1);
        const reasoning = getRegexedString(
            String(coreChat[index]?.extra?.reasoning || ''),
            regex_placement.REASONING,
            regexScripts,
            env,
            { isPrompt: true, depth, macroState },
        );
        if (!reasoning || reasoning === '\u200B') {
            continue;
        }
        additions++;
        const prefix = evaluatePromptMacros(String(settings.prefix || ''), env, { macroState });
        const separator = evaluatePromptMacros(String(settings.separator || ''), env, { macroState });
        const suffix = evaluatePromptMacros(String(settings.suffix || ''), env, { macroState });
        const content = String(coreChat[index].mes || '');
        const vectorContent = String(coreChat[index].promptVectorMes || '');
        coreChat[index].mes = isPrefix && !content
            ? `${prefix}${reasoning}`
            : `${prefix}${reasoning}${suffix}${separator}${content}`;
        coreChat[index].promptVectorMes = isPrefix && !vectorContent
            ? `${prefix}${reasoning}`
            : `${prefix}${reasoning}${suffix}${separator}${vectorContent}`;
    }
}

/** Converts a revision-checked raw chat snapshot into the input expected by server prompt assembly. */
async function prepareServerCoreChat(directories, messages, promptContext) {
    const canUseTools = Boolean(promptContext.canUseTools);
    const macroState = createMacroState(promptContext.macroSnapshot || {}, promptContext.extensionPrompts || {});
    const env = getServerPromptMacroEnv(promptContext);
    env.__macroState = macroState;
    const regexScripts = promptContext.promptRegexScripts || [];
    const filtered = messages
        .map((message, messageId) => ({ message, messageId }))
        .filter(({ message }) => message
            && !message.extra?.ignore
            && (!message.is_system || (canUseTools && Array.isArray(message.extra?.tool_invocations))));

    if (promptContext.type === 'swipe') {
        filtered.pop();
    }
    if (filtered.length) {
        filtered[0].message = {
            ...filtered[0].message,
            mes: evaluatePromptMacros(String(filtered[0].message.mes || ''), env, { macroState }),
        };
    }

    const coreChat = await Promise.all(filtered.map(async ({ message, messageId }, index) => {
        const depth = filtered.length - index - (promptContext.type === 'continue' ? 2 : 1);
        const placement = message.is_user ? regex_placement.USER_INPUT : regex_placement.AI_OUTPUT;
        let content = getRegexedString(String(message.mes || ''), placement, regexScripts, env, {
            isPrompt: true,
            depth,
            macroState,
        });
        const promptVectorMes = appendServerPromptTitles(message, content);
        content = await appendServerPromptFiles(directories, message, content);
        content = appendServerPromptTitles(message, content);
        return { ...message, mes: content, promptVectorMes, index, messageId };
    }));
    addServerPromptReasoning(coreChat, promptContext, macroState, env);
    return coreChat;
}

/** Reads and validates one authoritative SQLite source snapshot. */
async function snapshotServerGenerationSource(request, preparation) {
    const promptContext = structuredClone(preparation.promptContext);
    const logicalChat = await resolveLogicalChatReference(request.user.directories, preparation.source.chatRef);
    if (logicalChat.storageMode !== 'sqlite' || !logicalChat.storageHealthy || !logicalChat.header) {
        throw Object.assign(new Error('Generation requires SQLite chat storage.'), { status: 409, code: 'generation_source_unavailable' });
    }
    const revision = Number(logicalChat.header.chat_revision) || 0;
    const lastMessage = logicalChat.messages.at(-1);
    if (revision !== preparation.source.expectedRevision
        || lastMessage?.aikobots_message_uuid !== preparation.source.anchorMessageUuid) {
        throw Object.assign(new Error('The chat changed before generation preparation.'), { status: 409, code: 'generation_source_changed' });
    }

    return { promptContext, messages: logicalChat.messages };
}

/** Converts a validated source snapshot into the existing in-memory provider request. */
async function prepareServerGenerationBody(request, preparation, snapshot) {
    const promptContext = snapshot.promptContext;
    promptContext.type = preparation.source.generationType;
    if (promptContext.macroSnapshot) {
        Object.assign(promptContext.macroSnapshot.values ??= {}, resolveHistoryMacroValues(snapshot.messages, promptContext.macroSnapshot, normalizeChatTimestamp));
        if (promptContext.worldInfoRequest) promptContext.worldInfoRequest.macroSnapshot = promptContext.macroSnapshot;
    }
    promptContext.coreChat = await prepareServerCoreChat(request.user.directories, snapshot.messages, promptContext);
    if (promptContext.type === 'continue') {
        const lastContent = String(promptContext.coreChat.at(-1)?.mes || '');
        promptContext.cyclePrompt = lastContent.endsWith(' ')
            ? lastContent
            : `${lastContent}${String(promptContext.oaiSettings?.continue_postfix || '')}`;
    }
    delete promptContext.generationSource;
    return {
        ...structuredClone(preparation.providerRequest),
        prompt_context: promptContext,
    };
}

export async function prepareServerPromptContext(user, directories, promptContext) {
    if (!promptContext || typeof promptContext !== 'object') {
        return { aborted: false, executedExtensions: [] };
    }

    promptContext.userDirectories = directories;

    if (!Array.isArray(promptContext.coreChat) && promptContext.coreChat && typeof promptContext.coreChat === 'object') {
        promptContext.coreChat = await resolveCoreChatPayload(directories.chats, promptContext.coreChat);
    }

    const runtimeResult = await runServerGenerationExtensions(directories, promptContext, user);
    if (runtimeResult.aborted) {
        throw createChatCompletionStageError('Generation aborted by server extension runtime.', 503, {
            stage: 'server_extension',
            retryable: false,
        });
    }

    const worldInfoRequest = promptContext.worldInfoRequest;
    if (worldInfoRequest && !Array.isArray(worldInfoRequest.sortedEntries)) {
        const promptState = promptContext.promptState && typeof promptContext.promptState === 'object'
            && !Array.isArray(promptContext.promptState)
            ? promptContext.promptState
            : null;
        const resolved = await resolveSortedEntriesPayload(user, worldInfoRequest);
        // Persist the prepared scan list on the request object so later assembly stages reuse it.
        worldInfoRequest.sortedEntries = prepareEntriesForScan(resolved.entries, {
            ...(worldInfoRequest.substitutionEnv || {}),
            macroSnapshot: worldInfoRequest.macroSnapshot || promptContext.macroSnapshot,
            extensionPrompts: promptContext.extensionPrompts || undefined,
            regexScripts: worldInfoRequest.regexScripts,
            promptState,
            quietPrompt: promptContext.quietPrompt || '',
            worldInfoPosition: worldInfoRequest.worldInfoPosition,
        });
    }

    return runtimeResult;
}

function getPromptAssemblyErrorStatus(error) {
    const explicitStatus = Number(error?.statusCode || error?.status);
    if (Number.isInteger(explicitStatus) && explicitStatus > 0) {
        return explicitStatus;
    }

    const errorName = String(error?.name || '');
    if (['TokenBudgetExceededError', 'IdentifierNotFoundError'].includes(errorName)) {
        return 422;
    }

    return 500;
}

function rewriteSystemMessagesForO1Model(model, chatCompletionSource, messages) {
    const normalizedModel = String(model || '');
    const normalizedSource = String(chatCompletionSource || '');
    if (
        !normalizedModel.startsWith('o1') ||
        ![
            CHAT_COMPLETION_SOURCES.OPENAI,
            CHAT_COMPLETION_SOURCES.AZURE_OPENAI,
        ].includes(normalizedSource) ||
        !Array.isArray(messages)
    ) {
        return messages;
    }

    for (const message of messages) {
        if (message?.role === 'system') {
            message.role = 'user';
        }
    }

    return messages;
}

// Prompt snapshots are intentionally scoped to last generation only.

/**
 * @param {any} user
 * @returns {boolean}
 */
function canViewPromptParityRawDebugData(user) {
    return Boolean(user?.profile?.admin);
}

function clonePromptInspectionSnapshot(snapshot) {
    return snapshot && typeof snapshot === 'object'
        ? structuredClone(snapshot)
        : null;
}

function sanitizePromptSnapshotKeyPart(value) {
    return String(value ?? '').replace(/\|/g, '').trim();
}

function getPromptInspectionSnapshotDirectory() {
    return path.join(path.resolve(String(globalThis.DATA_ROOT || '.')), ...PROMPT_INSPECTION_DIRECTORY);
}

/**
 * Uses the full snapshot key for a collision-resistant filesystem name.
 * @param {string} key
 * @returns {string}
 */
function getPromptInspectionSnapshotFilenameForKey(key) {
    return createHash('sha256').update(String(key)).digest('hex');
}

function getPromptInspectionSnapshotPathForKey(key) {
    if (!parsePromptSnapshotKey(key)) {
        throw new Error('Invalid prompt inspection key.');
    }

    const filename = getPromptInspectionSnapshotFilenameForKey(key);
    if (!filename) {
        throw new Error('Invalid prompt inspection key.');
    }

    return path.join(getPromptInspectionSnapshotDirectory(), `${filename}.json`);
}

/** Runs a prompt snapshot mutation under one or more deterministic cross-process locks. */
async function withPromptInspectionSnapshotLocks(keys, operation) {
    const lockPaths = [...new Set(keys.map(key => `${getPromptInspectionSnapshotPathForKey(key)}.lock`))].sort();
    return await withPromptInspectionSnapshotLockPaths(lockPaths, operation);
}

/** Shares snapshot locking between key-based mutations and startup expiry. */
async function withPromptInspectionSnapshotLockPaths(lockPaths, operation) {
    const runAt = async index => index >= lockPaths.length
        ? await operation()
        : await withDirectoryLock({
            lockPath: lockPaths[index],
            retryMs: PROMPT_INSPECTION_LOCK_RETRY_MS,
            timeoutMs: PROMPT_INSPECTION_LOCK_TIMEOUT_MS,
            staleMs: PROMPT_INSPECTION_LOCK_STALE_MS,
            heartbeatMs: PROMPT_INSPECTION_LOCK_HEARTBEAT_MS,
            timeoutMessage: 'Timed out waiting for prompt inspection snapshot lock.',
        }, async lock => await lock.run(async () => await runAt(index + 1)));

    return await runAt(0);
}

/** Deletes snapshot files last modified more than 24 hours ago, under their writer locks. */
export async function cleanupPromptInspectionSnapshots() {
    const directory = getPromptInspectionSnapshotDirectory();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    try {
        const entries = await fsPromises.readdir(directory, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isFile() || !/^[a-f0-9]{64}\.json$/.test(entry.name)) {
                continue;
            }
            const snapshotPath = path.join(directory, entry.name);
            try {
                const stat = await fsPromises.lstat(snapshotPath);
                if (!stat.isFile() || stat.mtimeMs >= cutoff) {
                    continue;
                }
                await withPromptInspectionSnapshotLockPaths([`${snapshotPath}.lock`], async () => {
                    const current = await fsPromises.lstat(snapshotPath);
                    if (current.isFile() && current.mtimeMs < cutoff) {
                        await fsPromises.unlink(snapshotPath);
                    }
                });
            } catch (error) {
                if (error?.code !== 'ENOENT') {
                    console.warn('Failed to expire a prompt inspection snapshot.', { code: error?.code });
                }
            }
        }
    } catch (error) {
        if (error?.code !== 'ENOENT') {
            console.warn('Failed to scan prompt inspection snapshots for expiry.', { code: error?.code });
        }
    }
}

async function readPromptInspectionSnapshotForKey(key) {
    if (!key) {
        return null;
    }

    try {
        const snapshotText = await fsPromises.readFile(getPromptInspectionSnapshotPathForKey(key), 'utf8');
        const parsedSnapshot = JSON.parse(snapshotText);
        if (parsedSnapshot?.key !== key) {
            return null;
        }

        return clonePromptInspectionSnapshot(parsedSnapshot);
    } catch (error) {
        if (error?.code === 'ENOENT' || error instanceof SyntaxError) {
            return null;
        }

        throw error;
    }
}

async function writePromptInspectionSnapshotForKey(key, snapshot) {
    if (!key || !snapshot || typeof snapshot !== 'object') {
        return;
    }

    const outputPath = getPromptInspectionSnapshotPathForKey(key);
    await fsPromises.mkdir(path.dirname(outputPath), { recursive: true });
    await writeFileAtomic(outputPath, JSON.stringify(clonePromptInspectionSnapshot(snapshot), null, 4));
}

function buildPromptSnapshotKey(username, chatScope, mesId, swipeId) {
    const normalizedUsername = sanitizePromptSnapshotKeyPart(username);
    const normalizedChatScope = sanitizePromptSnapshotKeyPart(chatScope);
    const normalizedMesId = Number(mesId);
    const normalizedSwipeId = Number(swipeId);

    if (!normalizedUsername || !normalizedChatScope || !Number.isFinite(normalizedMesId) || normalizedMesId < 0 || !Number.isFinite(normalizedSwipeId) || normalizedSwipeId < 0) {
        return null;
    }

    return `${normalizedUsername}|${normalizedChatScope}|${normalizedMesId}|${normalizedSwipeId}`;
}

function parsePromptSnapshotKey(key) {
    const parts = String(key || '').split('|');
    if (parts.length !== 4) {
        return null;
    }

    const [username, chatScope, mesIdText, swipeIdText] = parts;
    const mesId = Number(mesIdText);
    const swipeId = Number(swipeIdText);
    if (!username || !chatScope || !Number.isFinite(mesId) || mesId < 0 || !Number.isFinite(swipeId) || swipeId < 0) {
        return null;
    }

    return { username, chatScope, mesId, swipeId };
}

function getPromptInspectionUserHandle(request) {
    return sanitizePromptSnapshotKeyPart(request?.user?.profile?.handle || '');
}

function getPromptInspectionInfo(request) {
    const promptInspection = request?.body?.prompt_context?.promptInspection;
    if (!promptInspection || typeof promptInspection !== 'object') {
        return null;
    }

    const username = getPromptInspectionUserHandle(request);
    const chatScope = sanitizePromptSnapshotKeyPart(promptInspection.chatScope || request?.body?.prompt_context?.currentChatId || '');
    const mesId = Number(promptInspection.mesId);
    const swipeId = Number(promptInspection.swipeId);
    const key = buildPromptSnapshotKey(username, chatScope, mesId, swipeId);

    if (!key) {
        return null;
    }

    return { key, username, chatScope, mesId, swipeId };
}

async function setPromptInspectionSnapshot(key, snapshot) {
    await withPromptInspectionSnapshotLocks([key], async () => {
        await writePromptInspectionSnapshotForKey(key, snapshot);
    });
}

async function getPromptInspectionSnapshot(key) {
    return await readPromptInspectionSnapshotForKey(key);
}

async function deletePromptInspectionSnapshot(key) {
    if (!parsePromptSnapshotKey(key)) {
        return false;
    }

    return await withPromptInspectionSnapshotLocks([key], async () => await deletePromptInspectionSnapshotUnlocked(key));
}

async function deletePromptInspectionSnapshotUnlocked(key) {
    try {
        await fsPromises.unlink(getPromptInspectionSnapshotPathForKey(key));
        return true;
    } catch (error) {
        if (error?.code === 'ENOENT') {
            return false;
        }

        throw error;
    }
}

async function rekeyPromptInspectionSnapshot(fromKey, toKey) {
    const parsedFromKey = parsePromptSnapshotKey(fromKey);
    const parsedToKey = parsePromptSnapshotKey(toKey);

    if (!parsedFromKey || !parsedToKey || fromKey === toKey || parsedFromKey.username !== parsedToKey.username) {
        return false;
    }

    return await withPromptInspectionSnapshotLocks([fromKey, toKey], async () => {
        const snapshot = await readPromptInspectionSnapshotForKey(fromKey);
        if (!snapshot) {
            return false;
        }

        const rekeyedSnapshot = clonePromptInspectionSnapshot(snapshot);
        if (rekeyedSnapshot) {
            rekeyedSnapshot.key = toKey;
            rekeyedSnapshot.username = parsedToKey.username;
            rekeyedSnapshot.chatScope = parsedToKey.chatScope;
            rekeyedSnapshot.mesId = parsedToKey.mesId;
            rekeyedSnapshot.swipeId = parsedToKey.swipeId;
        }

        await writePromptInspectionSnapshotForKey(toKey, rekeyedSnapshot);
        await deletePromptInspectionSnapshotUnlocked(fromKey);
        return true;
    });
}

/** Stores provider-measured cached input tokens without retaining the raw usage payload. */
async function updatePromptInspectionSnapshotCacheUsage(key, cacheUsage) {
    const normalizedCacheUsage = normalizePromptCacheUsage(cacheUsage?.cachedInputTokens);
    if (!parsePromptSnapshotKey(key) || !normalizedCacheUsage) {
        return false;
    }

    try {
        return await withPromptInspectionSnapshotLocks([key], async () => {
            const snapshot = await readPromptInspectionSnapshotForKey(key);
            if (!snapshot) {
                return false;
            }

            snapshot.cacheUsage = normalizedCacheUsage;
            await writePromptInspectionSnapshotForKey(key, snapshot);
            return true;
        });
    } catch (error) {
        console.warn('Failed to update prompt inspection cache usage.', { code: error?.code });
        return false;
    }
}

function isPromptSnapshotAuthorizedForRequest(request, key) {
    const parsedKey = parsePromptSnapshotKey(key);
    if (!parsedKey) {
        return false;
    }

    return parsedKey.username === getPromptInspectionUserHandle(request);
}

function shouldRewriteSystemMessagesForO1Model(model, chatCompletionSource) {
    const normalizedModel = String(model || '');
    const normalizedSource = String(chatCompletionSource || '');

    return normalizedModel.startsWith('o1') && [
        CHAT_COMPLETION_SOURCES.OPENAI,
        CHAT_COMPLETION_SOURCES.AZURE_OPENAI,
    ].includes(normalizedSource);
}

function createPromptInspectionSnapshot(request, assembled, promptInspectionInfo) {
    if (!assembled || !promptInspectionInfo) {
        return null;
    }

    const model = request?.body?.prompt_context?.model ?? request?.body?.model ?? null;
    const source = request?.body?.prompt_context?.chatCompletionSource ?? request?.body?.chat_completion_source ?? null;

    return {
        key: promptInspectionInfo.key,
        username: promptInspectionInfo.username,
        chatScope: promptInspectionInfo.chatScope,
        mesId: promptInspectionInfo.mesId,
        swipeId: promptInspectionInfo.swipeId,
        createdAt: new Date().toISOString(),
        type: request?.body?.prompt_context?.type ?? request?.body?.type ?? null,
        source,
        model,
        assembly: structuredClone(assembled),
        worldInfo: structuredClone(assembled?.worldInfo || null),
        itemization: structuredClone(assembled?.itemization || null),
        dispatchMetadata: {
            source,
            model,
            custom_prompt_post_processing: request?.body?.custom_prompt_post_processing ?? null,
            willRewriteSystemMessagesForO1: shouldRewriteSystemMessagesForO1Model(model, source),
        },
    };
}

function getSecureLorebookOwnerHandleFromName(bookName) {
    const normalizedBookName = String(bookName || '').trim();
    const match = /^Z-([^-]+)-.+$/.exec(normalizedBookName);
    return match ? match[1] : '';
}

function getWorldInfoEntryOwnerHandle(entry) {
    const directOwnerHandle = String(entry?.ownerHandle || '').trim();
    if (directOwnerHandle) {
        return directOwnerHandle;
    }

    return entry?.storage === 'secure'
        ? getSecureLorebookOwnerHandleFromName(entry?.book)
        : '';
}

function getWorldInfoEntryOwnerHandles(entry) {
    const ownerHandles = Array.isArray(entry?.ownerHandles)
        ? entry.ownerHandles.map(handle => String(handle || '').trim()).filter(Boolean)
        : [];

    if (ownerHandles.length > 0) {
        return ownerHandles;
    }

    const ownerHandle = getWorldInfoEntryOwnerHandle(entry);
    return ownerHandle ? [ownerHandle] : [];
}

function isWorldInfoEntryHiddenForUser(user, entry) {
    if (user?.profile?.admin) {
        return false;
    }

    if (!entry || entry.storage !== 'secure') {
        return false;
    }

    const requestHandle = String(user?.profile?.handle || '');
    const ownerHandles = getWorldInfoEntryOwnerHandles(entry);
    return !requestHandle || ownerHandles.length === 0 || !ownerHandles.includes(requestHandle);
}

function canViewWorldInfoEntry(user, entry) {
    return !isWorldInfoEntryHiddenForUser(user, entry);
}

function sanitizeWorldInfoEntryForResponse(entry, user) {
    if (!entry || typeof entry !== 'object') {
        return null;
    }

    const canView = canViewWorldInfoEntry(user, entry);
    const sanitizedEntry = structuredClone(entry);

    sanitizedEntry.storage = entry.storage === 'secure' ? 'secure' : 'user';
    sanitizedEntry.ownerHandle = canView ? getWorldInfoEntryOwnerHandle(entry) : '';
    sanitizedEntry.ownerHandles = canView ? getWorldInfoEntryOwnerHandles(entry) : [];
    sanitizedEntry.hidden = !canView;
    sanitizedEntry.vectorized = canView ? Boolean(entry.vectorized) : false;
    sanitizedEntry.displayContent = canView
        ? String(entry.displayContent ?? entry.content ?? '')
        : '(hidden entry)';
    sanitizedEntry.content = canView ? String(entry.content ?? '') : '';

    if (!canView) {
        sanitizedEntry.key = null;
        sanitizedEntry.uid = null;
        sanitizedEntry.displayName = null;
        sanitizedEntry.comment = null;
        sanitizedEntry.matchedPrimaryKey = null;
        sanitizedEntry.matchedSecondaryKeys = [];
        delete sanitizedEntry.lorebookSource;
        delete sanitizedEntry.lorebookPriority;
    }

    return sanitizedEntry;
}

/** Redacts World Info debug data, including activation provenance, for the requesting user. */
export function sanitizeWorldInfoDebugDataForResponse(worldInfo, user) {
    if (!worldInfo || typeof worldInfo !== 'object') {
        return null;
    }

    const activatedEntries = Array.isArray(worldInfo.activatedEntries)
        ? worldInfo.activatedEntries.map(entry => sanitizeWorldInfoEntryForResponse(entry, user)).filter(Boolean)
        : [];
    const admittedEntries = activatedEntries.filter(entry => entry.status === 'admitted');
    const insertedEntries = admittedEntries.filter(entry => entry.inserted !== false && !entry.activationOnly);
    const rounds = Array.isArray(worldInfo.rounds)
        ? worldInfo.rounds.map(round => {
            const roundIndex = Number(round?.roundIndex ?? 0) || 0;
            const roundEntries = activatedEntries.filter(entry => (Number(entry.roundIndex ?? 0) || 0) === roundIndex);
            return {
                roundIndex,
                scanState: round?.scanState ?? null,
                entries: roundEntries,
                admittedEntries: roundEntries.filter(entry => entry.status === 'admitted').length,
                droppedEntries: roundEntries.filter(entry => entry.status !== 'admitted').length,
            };
        })
        : [];

    return {
        activatedEntries,
        beforeEntries: insertedEntries.filter(entry => entry.placement === 'before'),
        afterEntries: insertedEntries.filter(entry => entry.placement === 'after'),
        depthEntries: insertedEntries.filter(entry => String(entry.placement || '').startsWith('depth:')),
        exampleEntries: insertedEntries.filter(entry => String(entry.placement || '').startsWith('example_')),
        timedState: structuredClone(worldInfo.timedState || {}),
        overflowed: Boolean(worldInfo.overflowed),
        rounds,
        budgetUsed: structuredClone(worldInfo.budgetUsed || {}),
    };
}

function normalizeContentSegmentsForResponse(segments = []) {
    const normalizedSegments = [];

    for (const segment of Array.isArray(segments) ? segments : []) {
        if (!segment || typeof segment !== 'object') {
            continue;
        }

        if (segment.type === 'worldInfo' && (segment.activationOnly || segment.inserted === false || segment.notInsertedReason === 'activation_only')) {
            continue;
        }

        const text = String(segment.text ?? '');
        if (!text) {
            continue;
        }

        const normalizedSegment = segment.type === 'worldInfo'
            ? {
                type: 'worldInfo',
                text,
                storage: segment.storage === 'secure' ? 'secure' : 'user',
                ownerHandle: getWorldInfoEntryOwnerHandle(segment),
                book: segment.book ?? null,
                uid: segment.uid ?? null,
                placement: segment.placement ?? null,
                roundIndex: Number(segment.roundIndex ?? 0) || 0,
                status: segment.status ?? null,
                activationOnly: false,
                inserted: true,
            }
            : {
                type: 'text',
                text,
            };

        const previousSegment = normalizedSegments[normalizedSegments.length - 1];
        if (previousSegment && previousSegment.type === 'text' && normalizedSegment.type === 'text') {
            previousSegment.text += normalizedSegment.text;
        } else {
            normalizedSegments.push(normalizedSegment);
        }
    }

    return normalizedSegments;
}

function flattenContentSegmentsForResponse(segments = []) {
    return normalizeContentSegmentsForResponse(segments)
        .map(segment => String(segment.text ?? ''))
        .join('');
}

function sanitizePromptContentSegmentsForResponse(segments, user) {
    const sanitizedSegments = [];

    for (const segment of normalizeContentSegmentsForResponse(segments)) {
        if (segment.type !== 'worldInfo') {
            sanitizedSegments.push(segment);
            continue;
        }

        if (canViewWorldInfoEntry(user, segment)) {
            sanitizedSegments.push(segment);
            continue;
        }

        sanitizedSegments.push({
            type: 'text',
            text: '(hidden entry)',
        });
    }

    return normalizeContentSegmentsForResponse(sanitizedSegments);
}

function sanitizePromptMessageContentForResponse(content, contentSegments, user) {
    if (!Array.isArray(contentSegments) || !contentSegments.length) {
        return {
            content: structuredClone(content),
            contentSegments: undefined,
        };
    }

    const sanitizedSegments = sanitizePromptContentSegmentsForResponse(contentSegments, user);
    return {
        content: flattenContentSegmentsForResponse(sanitizedSegments),
        contentSegments: sanitizedSegments,
    };
}

function sanitizeMessagesStateForResponse(node, user) {
    if (!node || typeof node !== 'object') {
        return null;
    }

    if (node.type === 'collection') {
        const sanitizedCollection = structuredClone(node);
        sanitizedCollection.collection = Array.isArray(node.collection)
            ? node.collection
                .map(child => sanitizeMessagesStateForResponse(child, user))
                .filter(Boolean)
            : [];
        return sanitizedCollection;
    }

    if (node.type !== 'message') {
        return structuredClone(node);
    }

    const sanitizedMessage = structuredClone(node);
    const sanitizedContent = sanitizePromptMessageContentForResponse(sanitizedMessage.content, sanitizedMessage.contentSegments, user);
    sanitizedMessage.content = sanitizedContent.content;
    sanitizedMessage.contentSegments = sanitizedContent.contentSegments;
    return sanitizedMessage;
}

function buildChatFromMessagesState(node, result = []) {
    if (!node || typeof node !== 'object') {
        return result;
    }

    if (node.type === 'collection') {
        const collection = Array.isArray(node.collection) ? node.collection : [];
        collection.forEach(child => buildChatFromMessagesState(child, result));
        return result;
    }

    if (node.type !== 'message') {
        return result;
    }

    const message = {
        role: node.role,
        content: typeof node.content === 'string' || Array.isArray(node.content)
            ? structuredClone(node.content)
            : String(node.content ?? ''),
    };

    if (node.name !== undefined) {
        message.name = node.name;
    }

    if (node.tool_calls !== undefined) {
        message.tool_calls = structuredClone(node.tool_calls);
    }

    if (node.tool_call_id !== undefined) {
        message.tool_call_id = node.tool_call_id;
    }

    result.push(message);
    return result;
}

function buildPromptTextFromChat(chat = []) {
    return Array.isArray(chat)
        ? chat.map(message => String(message?.content ?? '')).join('\n')
        : '';
}

function buildRedactedChatForResponse(assembly, user) {
    const sourceMessagesState = assembly?.messagesState;

    if (sourceMessagesState && typeof sourceMessagesState === 'object') {
        const messagesState = sanitizeMessagesStateForResponse(sourceMessagesState, user);
        return {
            messagesState,
            chat: buildChatFromMessagesState(messagesState, []),
        };
    }

    return {
        messagesState: null,
        chat: Boolean(user?.profile?.admin) && Array.isArray(assembly?.chat)
            ? structuredClone(assembly.chat)
            : [],
    };
}

function sanitizePromptAssemblyForSnapshotResponse(assembly, user) {
    if (!assembly || typeof assembly !== 'object') {
        return assembly;
    }

    const sanitizedAssembly = structuredClone(assembly);
    const sanitizedWorldInfo = sanitizeWorldInfoDebugDataForResponse(assembly.worldInfo, user);
    const sanitizedPromptData = buildRedactedChatForResponse(assembly, user);

    sanitizedAssembly.worldInfo = sanitizedWorldInfo;
    sanitizedAssembly.messagesState = sanitizedPromptData.messagesState;
    sanitizedAssembly.chat = Array.isArray(sanitizedPromptData.chat) ? sanitizedPromptData.chat : [];
    sanitizedAssembly.redactedPromptText = buildPromptTextFromChat(sanitizedAssembly.chat);
    delete sanitizedAssembly.overriddenPrompts;
    delete sanitizedAssembly.comparison;

    return sanitizedAssembly;
}

function sanitizePromptAssemblyForResponse(assembly, user) {
    if (!assembly || typeof assembly !== 'object') {
        return assembly;
    }

    const canViewRawDebugData = canViewPromptParityRawDebugData(user);
    const sanitizedAssembly = sanitizePromptAssemblyForSnapshotResponse(assembly, user);

    if (!canViewRawDebugData) {
        delete sanitizedAssembly.chat;
    }

    return sanitizedAssembly;
}

function sanitizePromptInspectionSnapshotForResponse(snapshot, user) {
    if (!snapshot || typeof snapshot !== 'object') {
        return snapshot;
    }

    const assembly = sanitizePromptAssemblyForSnapshotResponse(snapshot.assembly, user);
    const { worldInfoSummary, worldInfoReport } = buildWorldInfoSummaryResponseData(assembly?.worldInfo, user);

    return {
        key: snapshot.key ?? null,
        username: snapshot.username ?? null,
        chatScope: snapshot.chatScope ?? null,
        mesId: snapshot.mesId ?? null,
        swipeId: snapshot.swipeId ?? null,
        createdAt: snapshot.createdAt ?? null,
        type: snapshot.type ?? null,
        source: snapshot.source ?? null,
        model: snapshot.model ?? null,
        assembly,
        worldInfo: structuredClone(assembly?.worldInfo || null),
        worldInfoSummary,
        worldInfoReport,
        itemization: structuredClone(assembly?.itemization || snapshot.itemization || null),
        dispatchMetadata: structuredClone(snapshot.dispatchMetadata || null),
        cacheUsage: normalizePromptCacheUsage(snapshot.cacheUsage?.cachedInputTokens),
    };
}

function buildWorldInfoSummaryResponseData(worldInfo, user) {
    const sanitizedWorldInfo = sanitizeWorldInfoDebugDataForResponse(worldInfo, user);
    if (!sanitizedWorldInfo) {
        return { sanitizedWorldInfo: null, worldInfoSummary: null, worldInfoReport: null };
    }

    const activatedEntries = sanitizedWorldInfo.activatedEntries;
    const admittedEntries = activatedEntries.filter(entry => entry.status === 'admitted');
    const insertedEntries = admittedEntries.filter(entry => entry.inserted !== false && !entry.activationOnly);
    const worldInfoReport = structuredClone(sanitizedWorldInfo);

    const worldInfoSummary = {
        activeEntries: admittedEntries.map(entry => ({
            key: entry.key,
            book: entry.book,
            lorebookSource: entry.lorebookSource,
            lorebookPriority: entry.lorebookPriority,
            uid: entry.uid,
            storage: entry.storage,
            ownerHandle: entry.ownerHandle,
            displayName: entry.displayName,
            displayContent: entry.displayContent,
            hidden: entry.hidden,
            tokens: Number(entry.tokens ?? 0) || 0,
            vectorized: Boolean(entry.vectorized),
            placement: entry.placement ?? null,
            roundIndex: Number(entry.roundIndex ?? 0) || 0,
            status: entry.status ?? null,
            activationOnly: Boolean(entry.activationOnly),
            inserted: entry.inserted !== false && !entry.activationOnly,
            notInsertedReason: entry.notInsertedReason ?? null,
        })),
        overflowed: Boolean(sanitizedWorldInfo.overflowed),
        totalTokens: insertedEntries.reduce((total, entry) => total + (Number(entry.tokens ?? 0) || 0), 0),
        activeEntriesCount: admittedEntries.length,
        budgetUsed: structuredClone(sanitizedWorldInfo.budgetUsed || {}),
    };

    return { sanitizedWorldInfo, worldInfoSummary, worldInfoReport };
}

function buildXSillyTavernPayload(request, timedWorldInfo, worldInfoOverflowed = false, worldInfo = null, promptSnapshotKey = null, messagesCount = null, firstIncludedMessageId = null, promptTokenCount = null) {
    void request;
    void worldInfo;
    const xSillyTavern = {};

    if (typeof promptSnapshotKey === 'string' && promptSnapshotKey) {
        xSillyTavern.promptSnapshotKey = promptSnapshotKey;
    }
    if (timedWorldInfo && typeof timedWorldInfo === 'object') {
        xSillyTavern.timedWorldInfo = timedWorldInfo;
    }
    if (worldInfoOverflowed) {
        xSillyTavern.worldInfoOverflowed = true;
    }
    if (messagesCount !== null) {
        xSillyTavern.messagesCount = Number(messagesCount);
    }
    const numericFirstIncludedMessageId = Number(firstIncludedMessageId);
    if (Number.isInteger(numericFirstIncludedMessageId) && numericFirstIncludedMessageId >= 0) {
        xSillyTavern.firstIncludedMessageId = numericFirstIncludedMessageId;
    }
    const numericPromptTokenCount = Number(promptTokenCount);
    if (Number.isFinite(numericPromptTokenCount) && numericPromptTokenCount >= 0) {
        xSillyTavern.promptTokenCount = numericPromptTokenCount;
    }

    return xSillyTavern;
}

function attachWorldInfoResponseData(payload, request, timedWorldInfo, worldInfoOverflowed = false, worldInfo = null, promptSnapshotKey = null, messagesCount = null, firstIncludedMessageId = null, promptTokenCount = null) {
    void request;
    void worldInfo;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return payload;
    }

    const xSillyTavern = {
        ...(payload.x_sillytavern && typeof payload.x_sillytavern === 'object' ? payload.x_sillytavern : {}),
        ...buildXSillyTavernPayload(request, timedWorldInfo, worldInfoOverflowed, worldInfo, promptSnapshotKey, messagesCount, firstIncludedMessageId, promptTokenCount),
    };

    if (!Object.keys(xSillyTavern).length) {
        return payload;
    }

    payload.x_sillytavern = {
        ...xSillyTavern,
    };
    return payload;
}

function writeWorldInfoSseEvent(response, request, timedWorldInfo, worldInfoOverflowed = false, worldInfo = null, promptSnapshotKey = null, messagesCount = null, firstIncludedMessageId = null, promptTokenCount = null) {
    if (response.writableEnded) {
        return;
    }

    const xSillyTavern = buildXSillyTavernPayload(request, timedWorldInfo, worldInfoOverflowed, worldInfo, promptSnapshotKey, messagesCount, firstIncludedMessageId, promptTokenCount);
    if (!Object.keys(xSillyTavern).length) {
        return;
    }

    response.write(`data: ${JSON.stringify({ x_sillytavern: xSillyTavern })}\n\n`);
    response.flush?.();
}

/**
 * @param {import('express').Response} response
 * @returns {NodeJS.Timeout | null}
 */
function startStreamHeartbeat(response) {
    if (response.writableEnded) {
        return null;
    }

    return setInterval(() => {
        if (response.writableEnded) {
            return;
        }

        response.write(': heartbeat\n\n');
        response.flush?.();
    }, STREAM_HEARTBEAT_INTERVAL_MS);
}

/**
 * @param {NodeJS.Timeout | null} heartbeat
 */
function stopStreamHeartbeat(heartbeat) {
    if (heartbeat) {
        clearInterval(heartbeat);
    }
}

async function forwardFetchResponseWithWorldInfo(from, to, request, timedWorldInfo, worldInfoOverflowed = false, worldInfo = null, promptSnapshotKey = null, messagesCount = null, firstIncludedMessageId = null, promptTokenCount = null) {
    let statusCode = from.status;
    let statusText = from.statusText;

    if (!from.ok) {
        console.warn(`Streaming request failed with status ${statusCode} ${statusText}`);
    }

    if (statusCode === 401) {
        statusCode = 400;
    }

    if (!to.headersSent) {
        to.statusCode = statusCode;
        to.statusMessage = statusText;
        to.setHeader('Content-Type', from.headers.get('content-type') || 'text/event-stream; charset=utf-8');
        to.setHeader('Cache-Control', from.headers.get('cache-control') || 'no-cache');
        to.setHeader('Connection', 'keep-alive');
        to.setHeader('X-Accel-Buffering', 'no');
        to.flushHeaders?.();
    }

    if (!from.body || !to.socket) {
        writeWorldInfoSseEvent(to, request, timedWorldInfo, worldInfoOverflowed, worldInfo, promptSnapshotKey, messagesCount, firstIncludedMessageId, promptTokenCount);
        to.end();
        return;
    }

    writeWorldInfoSseEvent(to, request, timedWorldInfo, worldInfoOverflowed, worldInfo, promptSnapshotKey, messagesCount, firstIncludedMessageId, promptTokenCount);
    const heartbeat = startStreamHeartbeat(to);
    const responseSocket = to.socket;

    const decoder = new TextDecoder();
    let buffer = '';
    let cacheUsage = null;
    let streamCompleted = false;
    let responseClosed = false;

    const flushEventBlock = (eventBlock) => {
        if (!eventBlock || to.writableEnded) {
            return;
        }

        cacheUsage = extractPromptCacheUsageFromSseEvent(eventBlock) || cacheUsage;
        to.write(`${eventBlock}\n\n`);
        to.flush?.();
    };

    const onSocketClose = function () {
        responseClosed = true;
        stopStreamHeartbeat(heartbeat);
        from.body.once?.('error', () => {});
        from.body.destroy?.();
        if (!to.writableEnded) {
            to.end();
        }
    };

    responseSocket.on('close', onSocketClose);

    try {
        for await (const chunk of from.body) {
            await assertActiveSessionOperation(request);
            buffer += decoder.decode(chunk, { stream: true });
            const events = buffer.split(/\r?\n\r?\n/);
            buffer = events.pop() ?? '';

            for (const eventBlock of events) {
                flushEventBlock(eventBlock);
            }
        }

        buffer += decoder.decode();

        if (buffer) {
            await assertActiveSessionOperation(request);
            flushEventBlock(buffer);
        }

        streamCompleted = !responseClosed;
        console.info('Streaming request finished');
    } catch (error) {
        // The provider transport handles safe pre-output retries before errors reach this stream.
        if (!responseClosed && !to.writableEnded && !request.activeSessionOperation?.signal?.aborted) {
            const unavailable = request.body?.chat_completion_source === CHAT_COMPLETION_SOURCES.MAKERSUITE && error?.upstreamStatus === 503;
            const failure = unavailable
                ? { code: 'GOOGLE_STREAM_UNAVAILABLE', upstream_status: 503, retry_count: request.googleRetryCount ?? 0, message: 'Google AI Studio is temporarily unavailable. Please try again manually.' }
                : { message: 'Generation failed.' };
            to.write(`data: ${JSON.stringify({ error: failure })}\n\n`);
            to.flush?.();
        }
    } finally {
        stopStreamHeartbeat(heartbeat);
        removeEmitterListener(responseSocket, 'close', onSocketClose);
        if (streamCompleted && promptSnapshotKey && cacheUsage) {
            await updatePromptInspectionSnapshotCacheUsage(promptSnapshotKey, cacheUsage);
        }
        if (!to.writableEnded) {
            to.end();
        }
    }
}

function toPromptAssemblyErrorBody(error) {
    const payload = {
        error: {
            message: String(error?.message || error),
            type: String(error?.name || 'Error'),
            stage: String(error?.stage || 'prompt_assembly'),
        },
    };

    if (error?.provider) {
        payload.error.provider = String(error.provider);
    }

    if (Number.isInteger(error?.upstreamStatus) && error.upstreamStatus > 0) {
        payload.error.upstream_status = error.upstreamStatus;
    }

    if (typeof error?.retryable === 'boolean') {
        payload.error.retryable = error.retryable;
    }

    if (typeof error?.requestId === 'string' && error.requestId) {
        payload.error.request_id = error.requestId;
    }

    return payload;
}

router.post('/status', async function (request, statusResponse) {
    if (!request.body) return statusResponse.sendStatus(400);
    request.requestId = request.requestId || uuidv4();
    statusResponse.setHeader('X-Request-Id', request.requestId);

    let apiUrl = '';
    let apiKey = '';
    let headers = {};
    let queryParams = {};

    if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI) {
        apiUrl = new URL(request.body.reverse_proxy || API_OPENAI).toString();
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.OPENAI);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.CLAUDE) {
        apiUrl = new URL(request.body.reverse_proxy || API_CLAUDE).toString().replace(/\/$/, '');
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.CLAUDE);
        if (!apiKey && !request.body.reverse_proxy) {
            console.warn('Claude API key is missing.');
            return statusResponse.status(400).send({ error: true });
        }
        try {
            const catalog = await resolveClaudeCatalog(apiUrl, apiKey);
            return statusResponse.send({ data: catalog.data, stale: Boolean(catalog.stale) });
        } catch {
            console.warn('Claude model discovery failed.');
            if (request.body.reverse_proxy) {
                return statusResponse.send({ error: true, bypass: true, data: [] });
            }
            return statusResponse.status(502).send({ error: true, data: [] });
        }
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENROUTER) {
        apiUrl = 'https://openrouter.ai/api/v1';
        apiKey = readRequestSecret(request, SECRET_KEYS.OPENROUTER);
        // OpenRouter needs to pass the Referer and X-Title: https://openrouter.ai/docs#requests
        headers = { ...OPENROUTER_HEADERS };
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.MISTRALAI) {
        apiUrl = new URL(request.body.reverse_proxy || API_MISTRAL).toString();
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.MISTRALAI);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.CUSTOM) {
        apiUrl = request.body.custom_url;
        apiKey = readRequestSecret(request, SECRET_KEYS.CUSTOM);
        headers = {};
        mergeObjectWithYaml(headers, request.body.custom_include_headers);
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.COHERE) {
        apiUrl = API_COHERE_V1;
        apiKey = readRequestSecret(request, SECRET_KEYS.COHERE);
        headers = {};
        queryParams = { endpoint: 'chat', page_size: 1000 };
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ELECTRONHUB) {
        apiUrl = API_ELECTRONHUB;
        apiKey = readRequestSecret(request, SECRET_KEYS.ELECTRONHUB);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NAVY) {
        apiUrl = API_NAVY;
        apiKey = readRequestSecret(request, SECRET_KEYS.NAVY);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZANITY) {
        apiUrl = request.body.custom_url || getZanityApiUrl(request.body.zanity_endpoint);
        apiKey = readRequestSecret(request, SECRET_KEYS.ZANITY);
        headers = {};
        mergeObjectWithYaml(headers, request.body.custom_include_headers);
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NANOGPT) {
        apiUrl = API_NANOGPT;
        apiKey = readRequestSecret(request, SECRET_KEYS.NANOGPT);
        headers = {};
        queryParams = { detailed: true };
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.DEEPSEEK) {
        apiUrl = new URL(request.body.reverse_proxy || API_DEEPSEEK.replace('/beta', '')).toString();
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.DEEPSEEK);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.XAI) {
        apiUrl = new URL(request.body.reverse_proxy || API_XAI).toString();
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.XAI);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZAI) {
        apiUrl = request.body.zai_endpoint === ZAI_ENDPOINT.CODING ? API_ZAI_CODING : API_ZAI_COMMON;
        apiKey = readRequestSecret(request, SECRET_KEYS.ZAI);
        if (!apiKey) return statusResponse.status(400).send({ error: true });
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.AIMLAPI) {
        apiUrl = API_AIMLAPI;
        apiKey = readRequestSecret(request, SECRET_KEYS.AIMLAPI);
        headers = { ...AIMLAPI_HEADERS };
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.POLLINATIONS) {
        apiUrl = 'https://text.pollinations.ai';
        apiKey = 'NONE';
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.GROQ) {
        apiUrl = API_GROQ;
        apiKey = readRequestSecret(request, SECRET_KEYS.GROQ);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.COMETAPI) {
        apiUrl = API_COMETAPI;
        apiKey = readRequestSecret(request, SECRET_KEYS.COMETAPI);
        headers = {};
        return statusResponse.status(503).send(annotateErrorPayload({ error: { message: 'This provider is temporarily disabled.' } }, {
            request,
            type: 'ProviderRequestError',
            stage: 'provider_request',
            retryable: false,
        }));
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.MOONSHOT) {
        apiUrl = API_MOONSHOT;
        apiKey = readRequestSecret(request, SECRET_KEYS.MOONSHOT);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.FIREWORKS) {
        apiUrl = API_FIREWORKS;
        apiKey = readRequestSecret(request, SECRET_KEYS.FIREWORKS);
        headers = {};
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.MAKERSUITE) {
        apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.MAKERSUITE);
        apiUrl = trimTrailingSlash(request.body.reverse_proxy || API_MAKERSUITE);
        const apiVersion = getConfigValue('gemini.apiVersion', 'v1beta');
        const modelsUrl = `${apiUrl}/${apiVersion}/models`;

        if (!apiKey && !request.body.reverse_proxy) {
            console.warn('Google AI Studio API key is missing.');
            return statusResponse.status(400).send({ error: true });
        }

        try {
            const response = await fetch(modelsUrl, { headers: apiKey ? { 'x-goog-api-key': apiKey } : {} });

            if (response.ok) {
                /** @type {any} */
                const data = await response.json();
                // Transform Google AI Studio models to OpenAI format
                const models = data.models
                    ?.filter(model => model.supportedGenerationMethods?.some(method => ['generateContent', 'CreateInteraction', 'createInteraction'].includes(method)))
                    ?.map(model => ({
                        id: model.name.replace('models/', ''),
                    })) || [];

                console.info('Available Google AI Studio models:', models.map(m => m.id));
                return statusResponse.send({ data: models });
            } else {
                console.warn('Google AI Studio models endpoint failed:', response.status, response.statusText);
                return statusResponse.send({ error: true, bypass: true, data: { data: [] } });
            }
        } catch (error) {
            console.error('Error fetching Google AI Studio models:', error);
            return statusResponse.send({ error: true, bypass: true, data: { data: [] } });
        }
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.AZURE_OPENAI) {
        const { azure_base_url, azure_deployment_name, azure_api_version } = request.body;
        const apiKey = typeof request.body.azure_api_key === 'string'
            ? request.body.azure_api_key
            : readRequestSecret(request, SECRET_KEYS.AZURE_OPENAI);

        // 1) Validate configuration from the frontend
        if (!apiKey || !azure_base_url || !azure_deployment_name || !azure_api_version) {
            console.warn('Azure OpenAI status check failed: missing config from frontend.');
            return statusResponse.status(400).send({ error: true, message: 'Azure configuration is incomplete.' });
        }
        // 2) Build URLs using the URL API for consistency and robustness.
        const modelsUrl = new URL('/openai/models', azure_base_url);
        modelsUrl.searchParams.set('api-version', azure_api_version);

        const chatUrl = new URL(`/openai/deployments/${azure_deployment_name}/chat/completions`, azure_base_url);
        chatUrl.searchParams.set('api-version', azure_api_version);

        // Map common status codes to user-friendly error messages
        const azureStatusErrorMap = {
            400: 'API version may be invalid for this resource.',
            401: 'Invalid API key or insufficient permissions.',
            403: 'Invalid API key or insufficient permissions.',
            404: 'Endpoint URL appears incorrect (404).',
        };

        try {
            // ---- A) GET /models: fast sanity check for endpoint + api key + api version ----
            const apiConfigTest = await fetch(modelsUrl, {
                method: 'GET',
                headers: { 'api-key': apiKey, 'Accept': 'application/json' },
            });

            if (!apiConfigTest.ok) {
                let errText = '';
                try { errText = await apiConfigTest.text(); } catch { /* response body may be empty */ }

                console.warn('Azure OpenAI GET /models failed:', apiConfigTest.status, apiConfigTest.statusText, errText || '');

                const defaultMessage = `Azure Models endpoint error: ${apiConfigTest.statusText}`;
                const message = azureStatusErrorMap[apiConfigTest.status] ?? defaultMessage;
                return statusResponse.status(apiConfigTest.status).send({ error: true, message });
            }

            // ---- B) POST /chat/completions: verify deployment + read underlying model ID ----
            // Small, deterministic probe to minimize cost/latency
            const modelPayload = {
                messages: [{ role: 'user', content: 'Say word Hi' }],
                stream: false,
                max_completion_tokens: 5,
            };

            const modelRequest = await fetch(chatUrl, {
                method: 'POST',
                headers: { 'api-key': apiKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify(modelPayload),
            });

            let modelResponse;
            try {
                modelResponse = await modelRequest.json();
            } catch {
                modelResponse = { raw: 'Failed to parse JSON response from chat completions probe.' };
            }

            const modelId = /** @type {any} */ (modelResponse)?.model;
            if (!modelId) {
                console.warn('Azure status check succeeded but could not find a model ID in the response.');
                console.debug('Azure Response Body:', modelResponse);
                // Keep a benign success to avoid UX disruption in the UI
                return statusResponse.send({ data: [] });
            }

            console.info(color.green('Azure OpenAI connection successful. Detected model:'), modelId);
            // Consistent response format: always an array of { id }
            return statusResponse.send({ data: [{ id: modelId }] });
        } catch (error) {
            console.error('Azure OpenAI status check connection error:', error);
            return statusResponse.status(500).send({ error: true, message: 'Failed to connect to the Azure endpoint.' });
        }
    } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.SILICONFLOW) {
        apiUrl = API_SILICONFLOW;
        apiKey = readRequestSecret(request, SECRET_KEYS.SILICONFLOW);
        headers = {};
    } else {
        console.warn('This chat completion source is not supported yet.');
        return statusResponse.status(400).send({ error: true });
    }

    if (!apiKey && !request.body.reverse_proxy && request.body.chat_completion_source !== CHAT_COMPLETION_SOURCES.CUSTOM) {
        console.warn('Chat Completion API key is missing.');
        return statusResponse.status(400).send({ error: true });
    }

    try {
        const modelsUrl = new URL(urlJoin(apiUrl, '/models'));
        Object.keys(queryParams).forEach(key => {
            modelsUrl.searchParams.append(key, queryParams[key]);
        });
        const response = await fetch(modelsUrl, {
            method: 'GET',
            headers: request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NAVY
                ? { ...headers }
                : {
                    'Authorization': 'Bearer ' + apiKey,
                    ...headers,
                },
        });

        if (response.ok) {
            /** @type {any} */
            let data = await response.json();

            if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZAI) {
                const models = Array.isArray(data?.data)
                    ? data.data.filter(model => typeof model?.id === 'string' && model.id.trim()).map(model => ({ id: model.id }))
                    : [];
                return statusResponse.send(models.length ? { data: models } : { error: true, bypass: true, data: [] });
            }

            if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.POLLINATIONS && Array.isArray(data)) {
                data = { data: data.map(model => ({ id: model.name, ...model })) };
            }

            if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NAVY && Array.isArray(data?.data)) {
                data = {
                    ...data,
                    data: data.data.filter(isNavyChatModel),
                };
            }

            if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.COHERE && Array.isArray(data?.models)) {
                data = {
                    ...data,
                    data: data.models
                        .filter(model => model?.name && (!Array.isArray(model?.endpoints) || model.endpoints.includes('chat')))
                        .map(model => ({ ...model, id: model.name })),
                };
            }

            if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENROUTER && Array.isArray(data?.data)) {
                const models = Object.fromEntries(data.data.map(model => {
                    const inputPrice = typeof model.pricing?.prompt === 'string' || typeof model.pricing?.prompt === 'number'
                        ? Number(model.pricing.prompt)
                        : NaN;
                    const outputPrice = typeof model.pricing?.completion === 'string' || typeof model.pricing?.completion === 'number'
                        ? Number(model.pricing.completion)
                        : NaN;

                    return [model.id, {
                        input_price_per_million: Number.isFinite(inputPrice) ? inputPrice * 1_000_000 : null,
                        output_price_per_million: Number.isFinite(outputPrice) ? outputPrice * 1_000_000 : null,
                        context_length: model.context_length,
                    }];
                }));

                console.info('Available OpenRouter models:', models);
            } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.MISTRALAI) {
                const models = data?.data;
                console.info(models);
            } else {
                const models = data?.data;

                if (Array.isArray(models)) {
                    const modelIds = models.filter(x => x && typeof x === 'object').map(x => x.id).sort();
                    console.info('Available models:', modelIds);
                } else {
                    console.warn('Chat Completion endpoint did not return a list of models.');
                }
            }

            return statusResponse.send(data);
        }
        else {
            if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZAI) {
                console.warn('Z.AI models endpoint status check failed:', response.status);
                return statusResponse.send({ error: true, bypass: true, data: [] });
            }

            console.error('Chat Completion status check failed. Either Access Token is incorrect or API endpoint is down.');
            statusResponse.send({ error: true, data: { data: [] } });
        }
    } catch (e) {
        if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZAI) {
            console.warn('Z.AI models status check connection error.');
            return statusResponse.send({ error: true, bypass: true, data: [] });
        }

        console.error(e);

        if (!statusResponse.headersSent) {
            statusResponse.send({ error: true });
        } else {
            statusResponse.end();
        }
    }
});

router.post('/bias', async function (request, response) {
    if (!request.body || !Array.isArray(request.body))
        return response.sendStatus(400);

    try {
        const result = {};
        const model = getTokenizerModel(String(request.query.model || ''));

        // no bias for claude
        if (model == 'claude') {
            return response.send(result);
        }

        let encodeFunction;

        if (sentencepieceTokenizers.includes(model)) {
            const tokenizer = getSentencepieceTokenizer(model);
            const instance = await tokenizer?.get();
            if (!instance) {
                console.error('Tokenizer not initialized:', model);
                return response.send({});
            }
            encodeFunction = (text) => new Uint32Array(instance.encodeIds(text));
        } else if (webTokenizers.includes(model)) {
            const tokenizer = getWebTokenizer(model);
            const instance = await tokenizer?.get();
            if (!instance) {
                console.warn('Tokenizer not initialized:', model);
                return response.send({});
            }
            encodeFunction = (text) => new Uint32Array(instance.encode(text));
        } else {
            const tokenizer = getTiktokenTokenizer(model);
            encodeFunction = (tokenizer.encode.bind(tokenizer));
        }

        for (const entry of request.body) {
            if (!entry || !entry.text) {
                continue;
            }

            try {
                const tokens = getEntryTokens(entry.text, encodeFunction);

                for (const token of tokens) {
                    result[token] = entry.value;
                }
            } catch {
                console.warn('Tokenizer failed to encode an entry.');
            }
        }

        // not needed for cached tokenizers
        //tokenizer.free();
        return response.send(result);

        /**
         * Gets tokenids for a given entry
         * @param {string} text Entry text
         * @param {(string) => Uint32Array} encode Function to encode text to token ids
         * @returns {Uint32Array} Array of token ids
         */
        function getEntryTokens(text, encode) {
            // Get raw token ids from JSON array
            if (text.trim().startsWith('[') && text.trim().endsWith(']')) {
                try {
                    const json = JSON.parse(text);
                    if (Array.isArray(json) && json.every(x => typeof x === 'number')) {
                        return new Uint32Array(json);
                    }
                } catch {
                    // ignore
                }
            }

            // Otherwise, get token ids from tokenizer
            return encode(text);
        }
    } catch (error) {
        console.error(error);
        return response.send({});
    }
});


export async function handleChatCompletionsGenerate(request, response) {
    if (!request.body) return response.status(400).send({ error: true });
    if (['claude', 'openrouter', 'electronhub'].includes(request.body.chat_completion_source)) {
        const cachePolicy = getClaudeCacheMode(request.body, getConfigValue('claude.enableSystemPromptCache', false, 'boolean'));
        if (cachePolicy.error) return response.status(400).send({ error: { message: cachePolicy.error } });
    }
    if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI
        && request.body.openai_cache_mode !== undefined && !['on', 'off'].includes(request.body.openai_cache_mode)) {
        return response.status(400).send({ error: { message: 'Invalid OpenAI cache mode.' } });
    }

    let heartbeat = null;
    const cleanup = () => {
        stopStreamHeartbeat(heartbeat);
        heartbeat = null;
    };
    const sendGenerateError = (status, payload) => {
        cleanup();

        if (request.body?.stream && response.headersSent && !response.writableEnded) {
            response.write(`data: ${JSON.stringify(payload)}\n\n`);
            response.flush?.();
            return response.end();
        }

        if (!response.headersSent) {
            return response.status(status).send(payload);
        }

        if (!response.writableEnded) {
            return response.end();
        }
    };

    return (async () => {
        await assertActiveSessionOperation(request);
        request.requestId = request.requestId || uuidv4();
        response.setHeader('X-Request-Id', request.requestId);

        if (request.body.json_schema?.value) {
            request.body.json_schema.value = flattenSchema(request.body.json_schema.value, request.body.chat_completion_source);
        }

        const postProcessingType = request.body.custom_prompt_post_processing;

        let assembledPromptContext = false;
        let assembledTimedWorldInfo = null;
        let assembledWorldInfoOverflowed = false;
        let assembledMessagesCount = null;
        let assembledFirstIncludedMessageId = null;
        let assembledPromptSnapshot = null;
        let promptInspectionInfo = null;
        let dispatchedPromptSnapshotKey = null;
        if (!Array.isArray(request.body.messages) && request.body.prompt_context && typeof request.body.prompt_context === 'object') {
            request.body.prompt_context.includeItemization = true;
            await prepareServerPromptContext(request.user, request.user.directories, request.body.prompt_context);
            const assembled = await assembleChatCompletionPrompt(request.body.prompt_context);
            promptInspectionInfo = getPromptInspectionInfo(request);
            if (promptInspectionInfo) {
                assembledPromptSnapshot = assembled;
                const promptSnapshotCount = Math.max(1, Number(request.body.n) || 1);
                for (let index = 0; index < promptSnapshotCount; index++) {
                    const snapshotInfo = index === 0
                        ? promptInspectionInfo
                        : {
                            ...promptInspectionInfo,
                            swipeId: promptInspectionInfo.swipeId + index,
                            key: buildPromptSnapshotKey(
                                promptInspectionInfo.username,
                                promptInspectionInfo.chatScope,
                                promptInspectionInfo.mesId,
                                promptInspectionInfo.swipeId + index,
                            ),
                        };
                    if (snapshotInfo?.key) {
                        const snapshot = createPromptInspectionSnapshot(request, assembled, snapshotInfo);
                        await assertActiveSessionOperation(request);
                        await setPromptInspectionSnapshot(snapshotInfo.key, snapshot);

                        if (index === 0) {
                            dispatchedPromptSnapshotKey = snapshotInfo.key;
                        }
                    }
                }
            }
            rewriteSystemMessagesForO1Model(request.body.prompt_context.model, request.body.prompt_context.chatCompletionSource, assembled.chat);
            request.body.messages = assembled.chat;
            assembledMessagesCount = Number(assembled.messagesCount) || 0;
            assembledFirstIncludedMessageId = Number.isInteger(Number(assembled.firstIncludedMessageId))
                ? Math.trunc(Number(assembled.firstIncludedMessageId))
                : null;
            response.setHeader('X-ST-Messages-Count', String(assembledMessagesCount));
            if (assembledFirstIncludedMessageId !== null) {
                response.setHeader('X-ST-First-Included-Message-Id', String(assembledFirstIncludedMessageId));
            }
            assembledTimedWorldInfo = assembled.timedWorldInfo;
            assembledWorldInfoOverflowed = Boolean(assembled.worldInfoOverflowed);
            assembledPromptContext = true;
        }

        if (!Array.isArray(request.body.messages) && typeof request.body.messages !== 'string') {
            return response.status(400).send({ error: { message: 'messages array or prompt_context is required' } });
        }

        const requestedTextCompletion = Boolean(request.body.model && TEXT_COMPLETION_MODELS.includes(request.body.model)) || typeof request.body.messages === 'string';
        if (requestedTextCompletion) {
            return response.status(410).send({ error: { message: 'Text completion is disabled in chat-completions-only mode.' } });
        }

        if (Array.isArray(request.body.messages) && postProcessingType && (!request.body.prompt_context || assembledPromptContext)) {
            console.info('Applying custom prompt post-processing of type', postProcessingType);
            request.body.messages = postProcessPrompt(
                request.body.messages,
                postProcessingType,
                getPromptNames(request));
        }

        rewriteSystemMessagesForO1Model(request.body.model, request.body.chat_completion_source, request.body.messages);

        if (assembledMessagesCount === null && Array.isArray(request.body.messages) && !response.headersSent) {
            assembledMessagesCount = request.body.messages.filter(message => !message?.tool_calls && ['user', 'assistant', 'tool'].includes(message?.role)).length || 0;
            response.setHeader('X-ST-Messages-Count', String(assembledMessagesCount));
        }

        if (request.body.stream && !response.headersSent) {
            response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            response.setHeader('Cache-Control', 'no-cache');
            response.setHeader('Connection', 'keep-alive');
            response.setHeader('X-Accel-Buffering', 'no');
            response.flushHeaders?.();
            heartbeat = startStreamHeartbeat(response);
        }

        let providerResult = null;
        switch (request.body.chat_completion_source) {
            case CHAT_COMPLETION_SOURCES.CLAUDE:
                providerResult = await sendClaudeRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.AI21:
                providerResult = await sendAI21Request(request);
                break;
            case CHAT_COMPLETION_SOURCES.MAKERSUITE:
            case CHAT_COMPLETION_SOURCES.VERTEXAI:
                if (response instanceof GenerationJobResponse && request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.MAKERSUITE) {
                    request.googleSink = response;
                    markGoogleMode(response.id, response.userHandle, 'foreground');
                    request.googleMetadata = buildXSillyTavernPayload(request, assembledTimedWorldInfo, assembledWorldInfoOverflowed,
                        null, dispatchedPromptSnapshotKey || promptInspectionInfo?.key || null, assembledMessagesCount,
                        assembledFirstIncludedMessageId, assembledPromptSnapshot?.itemization?.finalPromptTokens ?? null);
                }
                providerResult = await sendMakerSuiteRequest(request, (attempt, limit) => {
                    request.googleRetryCount = attempt;
                    if (request.body.stream) {
                        response.write(`data: ${JSON.stringify({ x_sillytavern: { googleRetry: { attempt, limit } } })}\n\n`);
                        response.flush?.();
                    } else if (response instanceof GenerationJobResponse) {
                        response.setGoogleRetry(attempt, limit);
                    }
                });
                break;
            case CHAT_COMPLETION_SOURCES.MISTRALAI:
                providerResult = await sendMistralAIRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.COHERE:
                providerResult = await sendCohereRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.DEEPSEEK:
                providerResult = await sendDeepSeekRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.AIMLAPI:
                providerResult = await sendAimlapiRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.XAI:
                providerResult = await sendXaiRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.ELECTRONHUB:
                providerResult = await sendElectronHubRequest(request);
                break;
            case CHAT_COMPLETION_SOURCES.AZURE_OPENAI:
                providerResult = await sendAzureOpenAIRequest(request);
                break;
        }

        if (providerResult?.kind === 'managed') {
            cleanup();
            return;
        }
        if (providerResult) {
            const result = await sendProviderDispatchResult(providerResult, request, response, {
                timedWorldInfo: assembledTimedWorldInfo,
                worldInfoOverflowed: assembledWorldInfoOverflowed,
                worldInfo: assembledPromptSnapshot?.worldInfo || null,
                promptSnapshotKey: dispatchedPromptSnapshotKey || promptInspectionInfo?.key || null,
                messagesCount: assembledMessagesCount,
                firstIncludedMessageId: assembledFirstIncludedMessageId,
                promptTokenCount: assembledPromptSnapshot?.itemization?.finalPromptTokens ?? null,
            });
            cleanup();
            return result;
        }

        let apiUrl;
        let apiKey;
        let headers;
        let bodyParams;

        if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI) {
            apiUrl = new URL(request.body.reverse_proxy || API_OPENAI).toString();
            apiKey = request.body.reverse_proxy ? request.body.proxy_password : readRequestSecret(request, SECRET_KEYS.OPENAI);
            headers = {};
            bodyParams = {
                logprobs: request.body.logprobs,
                top_logprobs: undefined,
            };

            // Adjust logprobs params for Chat Completions API, which expects { top_logprobs: number; logprobs: boolean; }
            if (bodyParams.logprobs > 0) {
                bodyParams.top_logprobs = bodyParams.logprobs;
                bodyParams.logprobs = true;
            }

            if (getConfigValue('openai.randomizeUserId', false, 'boolean')) {
                bodyParams['user'] = uuidv4();
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENROUTER) {
            apiUrl = 'https://openrouter.ai/api/v1';
            apiKey = readRequestSecret(request, SECRET_KEYS.OPENROUTER);
            // OpenRouter needs to pass the Referer and X-Title: https://openrouter.ai/docs#requests
            headers = { ...OPENROUTER_HEADERS };
            bodyParams = {
                'transforms': getOpenRouterTransforms(request),
                'plugins': getOpenRouterPlugins(request),
                'include_reasoning': Boolean(request.body.include_reasoning),
            };

            if (request.body.min_p !== undefined) {
                bodyParams['min_p'] = request.body.min_p;
            }

            if (request.body.top_a !== undefined) {
                bodyParams['top_a'] = request.body.top_a;
            }

            if (request.body.repetition_penalty !== undefined) {
                bodyParams['repetition_penalty'] = request.body.repetition_penalty;
            }

            if (Array.isArray(request.body.provider) && request.body.provider.length > 0) {
                bodyParams['provider'] = {
                    allow_fallbacks: request.body.allow_fallbacks ?? true,
                    order: request.body.provider ?? [],
                };
            }

            if (request.body.use_fallback) {
                bodyParams['route'] = 'fallback';
            }

            if (request.body.reasoning_effort) {
                bodyParams['reasoning'] = { effort: request.body.reasoning_effort };
            }

            if (request.body.verbosity) {
                bodyParams['verbosity'] = request.body.verbosity;
            }

            if (request.body.json_schema) {
                bodyParams['response_format'] = {
                    type: 'json_schema',
                    json_schema: {
                        name: request.body.json_schema.name,
                        strict: request.body.json_schema.strict ?? true,
                        schema: request.body.json_schema.value,
                    },
                };
            }

            const cachingAtDepth = getConfigValue('claude.cachingAtDepth', -1, 'number');
            const automaticCacheTTL = getAutomaticClaudeCacheTTL(request.body, getConfigValue('claude.enableSystemPromptCache', false, 'boolean'));
            if (automaticCacheTTL) bodyParams.cache_control = { type: 'ephemeral', ...(automaticCacheTTL === '1h' ? { ttl: '1h' } : {}) };
            const isClaude3or4 = /anthropic\/claude-(3|opus-4|sonnet-4|haiku-4)/.test(request.body.model);
            const cacheTTL = getConfigValue('claude.extendedTTL', false, 'boolean') ? '1h' : '5m';
            if (Array.isArray(request.body.messages)) {
                embedOpenRouterMedia(request.body.messages);
                addOpenRouterSignatures(request.body.messages, request.body.model);
                if (getClaudeCacheMode(request.body, getConfigValue('claude.enableSystemPromptCache', false, 'boolean')).mode === 'inherit'
                    && Number.isInteger(cachingAtDepth) && cachingAtDepth >= 0 && isClaude3or4) {
                    cachingAtDepthForOpenRouterClaude(request.body.messages, cachingAtDepth, cacheTTL);
                }
            }

            const isGemini = /google\/gemini/.test(request.body.model);
            if (isGemini) {
                bodyParams['safety_settings'] = GEMINI_SAFETY;
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.CUSTOM) {
            apiUrl = request.body.custom_url;
            apiKey = typeof request.body.custom_api_key === 'string'
                ? request.body.custom_api_key
                : readRequestSecret(request, SECRET_KEYS.CUSTOM);
            headers = {};
            bodyParams = {
                logprobs: request.body.logprobs,
                top_logprobs: undefined,
            };

            // Adjust logprobs params for Chat Completions API, which expects { top_logprobs: number; logprobs: boolean; }
            if (bodyParams.logprobs > 0) {
                bodyParams.top_logprobs = bodyParams.logprobs;
                bodyParams.logprobs = true;
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.PERPLEXITY) {
            apiUrl = API_PERPLEXITY;
            apiKey = readRequestSecret(request, SECRET_KEYS.PERPLEXITY);
            headers = {};
            bodyParams = {
                reasoning_effort: request.body.reasoning_effort,
            };
            request.body.messages = postProcessPrompt(request.body.messages, PROMPT_PROCESSING_TYPE.STRICT, getPromptNames(request));
            if (request.body.json_schema) {
                bodyParams['response_format'] = {
                    type: 'json_schema',
                    json_schema: {
                        schema: request.body.json_schema.value,
                    },
                };
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.GROQ) {
            apiUrl = API_GROQ;
            apiKey = readRequestSecret(request, SECRET_KEYS.GROQ);
            headers = {};
            bodyParams = {};
            if (request.body.json_schema) {
                bodyParams['response_format'] = {
                    type: 'json_schema',
                    json_schema: {
                        name: request.body.json_schema.name,
                        description: request.body.json_schema.description,
                        schema: request.body.json_schema.value,
                        strict: request.body.json_schema.strict ?? true,
                    },
                };
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.FIREWORKS) {
            apiUrl = API_FIREWORKS;
            apiKey = readRequestSecret(request, SECRET_KEYS.FIREWORKS);
            headers = {};
            bodyParams = {};
            if (request.body.json_schema) {
                bodyParams['response_format'] = {
                    type: 'json_schema',
                    json_schema: {
                        name: request.body.json_schema.name,
                        description: request.body.json_schema.description,
                        schema: request.body.json_schema.value,
                        strict: request.body.json_schema.strict ?? true,
                    },
                };
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NANOGPT) {
            apiUrl = API_NANOGPT;
            apiKey = readRequestSecret(request, SECRET_KEYS.NANOGPT);
            headers = {};
            bodyParams = {};
            if (request.body.enable_web_search && !/:online$/.test(request.body.model)) {
                request.body.model = `${request.body.model}:online`;
            }
            if (request.body.min_p !== undefined) {
                bodyParams['min_p'] = request.body.min_p;
            }
            if (request.body.top_a !== undefined) {
                bodyParams['top_a'] = request.body.top_a;
            }
            if (request.body.repetition_penalty !== undefined) {
                bodyParams['repetition_penalty'] = request.body.repetition_penalty;
            }
            const enableSystemPromptCache = getConfigValue('claude.enableSystemPromptCache', false, 'boolean');
            const isClaude3or4 = /claude-(3|opus-4|sonnet-4|haiku-4)/.test(request.body.model);
            const cacheTTL = getConfigValue('claude.extendedTTL', false, 'boolean') ? '1h' : '5m';
            if (request.body.automatic_prompt_cache_mode === 'server' && enableSystemPromptCache && isClaude3or4) {
                bodyParams['cache_control'] = {
                    'enabled': true,
                    'ttl': cacheTTL,
                };
            }
        }
        else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.POLLINATIONS) {
            apiUrl = API_POLLINATIONS;
            apiKey = 'NONE';
            headers = {
                'Authorization': '',
            };
            bodyParams = {
                reasoning_effort: request.body.reasoning_effort,
                private: true,
                referrer: 'sillytavern',
                seed: request.body.seed ?? Math.floor(Math.random() * 99999999),
            };
            if (request.body.json_schema) {
                setJsonObjectFormat(bodyParams, request.body.messages, request.body.json_schema);
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.MOONSHOT) {
            apiUrl = API_MOONSHOT;
            apiKey = readRequestSecret(request, SECRET_KEYS.MOONSHOT);
            headers = {};
            bodyParams = {};
            request.body.json_schema
                ? setJsonObjectFormat(bodyParams, request.body.messages, request.body.json_schema)
                : addAssistantPrefix(request.body.messages, [], 'partial');
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.COMETAPI) {
            apiUrl = API_COMETAPI;
            apiKey = readRequestSecret(request, SECRET_KEYS.COMETAPI);
            headers = {};
            bodyParams = {
                reasoning_effort: request.body.reasoning_effort,
            };
            throw createChatCompletionStageError('This provider is temporarily disabled.', 503, {
                stage: 'provider_request',
                provider: request.body.chat_completion_source,
                retryable: false,
            });
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZANITY) {
            apiUrl = request.body.custom_url || getZanityApiUrl(request.body.zanity_endpoint);
            apiKey = readRequestSecret(request, SECRET_KEYS.ZANITY);
            headers = {};
            bodyParams = {
                logprobs: request.body.logprobs,
                top_logprobs: undefined,
            };

            if (bodyParams.logprobs > 0) {
                bodyParams.top_logprobs = bodyParams.logprobs;
                bodyParams.logprobs = true;
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.ZAI) {
            apiUrl = request.body.zai_endpoint === ZAI_ENDPOINT.CODING ? API_ZAI_CODING : API_ZAI_COMMON;
            apiKey = readRequestSecret(request, SECRET_KEYS.ZAI);
            headers = {
                'Accept-Language': 'en-US,en',
            };
            bodyParams = {
                thinking: {
                    type: request.body.include_reasoning ? 'enabled' : 'disabled',
                },
            };
            if (request.body.json_schema) {
                setJsonObjectFormat(bodyParams, request.body.messages, request.body.json_schema);
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.SILICONFLOW) {
            apiUrl = API_SILICONFLOW;
            apiKey = readRequestSecret(request, SECRET_KEYS.SILICONFLOW);
            headers = {};
            bodyParams = {};
            if (request.body.json_schema) {
                setJsonObjectFormat(bodyParams, request.body.messages, request.body.json_schema);
            }
        } else if (request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NAVY) {
            apiUrl = API_NAVY;
            apiKey = readRequestSecret(request, SECRET_KEYS.NAVY);
            headers = {};
            bodyParams = {};
            const reasoningEffort = normalizeNavyReasoningEffort(request.body.reasoning_effort);
            if (reasoningEffort) {
                bodyParams.reasoning_effort = reasoningEffort;
            }
        } else {
            console.warn('This chat completion source is not supported yet.');
            return sendGenerateError(400, { error: true });
        }

        // A few of OpenAIs reasoning models support reasoning effort
        if (request.body.reasoning_effort && [CHAT_COMPLETION_SOURCES.CUSTOM, CHAT_COMPLETION_SOURCES.OPENAI].includes(request.body.chat_completion_source)) {
            if (OPENAI_REASONING_EFFORT_MODELS.includes(request.body.model)) {
                bodyParams['reasoning_effort'] = OPENAI_FIXED_REASONING_EFFORT[request.body.model] ?? OPENAI_REASONING_EFFORT_MAP[request.body.reasoning_effort] ?? request.body.reasoning_effort;
            }
        }

        if (request.body.verbosity && [CHAT_COMPLETION_SOURCES.CUSTOM, CHAT_COMPLETION_SOURCES.OPENAI].includes(request.body.chat_completion_source)) {
            if (OPENAI_VERBOSITY_MODELS.test(request.body.model)) {
                bodyParams['verbosity'] = request.body.verbosity;
            }
        }

        if (!apiKey && !request.body.reverse_proxy && request.body.chat_completion_source !== CHAT_COMPLETION_SOURCES.CUSTOM) {
            const providerName = request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.NAVY ? 'Navy' : 'OpenAI';
            console.warn(`${providerName} API key is missing.`);
            return sendGenerateError(400, { error: { message: `${providerName} API key is missing.` } });
        }

        // Add custom stop sequences
        if (Array.isArray(request.body.stop) && request.body.stop.length > 0) {
            bodyParams['stop'] = request.body.stop;
        }

        let endpointUrl;
        try {
            endpointUrl = buildChatCompletionsEndpointUrl(apiUrl);
        } catch {
            return sendGenerateError(400, {
                error: {
                    message: 'Invalid chat completion endpoint URL. Use a full absolute URL such as https://api.openai.com/v1 or http://127.0.0.1:1/v1.',
                },
            });
        }

        const controller = new AbortController();
        bindAbortControllerToRequestSocket(request, controller);

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            bodyParams['tools'] = request.body.tools;
            bodyParams['tool_choice'] = request.body.tool_choice;
        }

        if (request.body.json_schema && !bodyParams['response_format']) {
            bodyParams['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: request.body.json_schema.name,
                    strict: request.body.json_schema.strict ?? true,
                    schema: request.body.json_schema.value,
                },
            };
        }

        applyNavyRequestCompatibility(bodyParams, request.body);

        const requestBody = {
            'messages': request.body.messages,
            'model': request.body.model,
            'temperature': request.body.temperature,
            'max_tokens': request.body.max_tokens,
            'max_completion_tokens': request.body.max_completion_tokens,
            'stream': request.body.stream,
            'presence_penalty': request.body.presence_penalty,
            'frequency_penalty': request.body.frequency_penalty,
            'top_p': request.body.top_p,
            'top_k': request.body.top_k,
            'stop': request.body.stop,
            'logit_bias': request.body.logit_bias,
            'seed': request.body.seed,
            'n': request.body.n,
            ...bodyParams,
        };

        if (request.body.stream && request.body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI && !request.body.reverse_proxy) {
            requestBody.stream_options = { include_usage: true };
        }

        /** @type {import('node-fetch').RequestInit} */
        const config = applyAdditionalParameters(request.body, {
            method: 'post',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
                ...headers,
            },
            body: requestBody,
            signal: controller.signal,
        });

        await assertActiveSessionOperation(request);
        providerResult = await makeRequest(config, request);
        await assertActiveSessionOperation(request);
        const result = await sendProviderDispatchResult(providerResult, request, response, {
            timedWorldInfo: assembledTimedWorldInfo,
            worldInfoOverflowed: assembledWorldInfoOverflowed,
            worldInfo: assembledPromptSnapshot?.worldInfo || null,
            promptSnapshotKey: dispatchedPromptSnapshotKey || promptInspectionInfo?.key || null,
            messagesCount: assembledMessagesCount,
            firstIncludedMessageId: assembledFirstIncludedMessageId,
            promptTokenCount: assembledPromptSnapshot?.itemization?.finalPromptTokens ?? null,
        });
        cleanup();
        return result;

        /**
     * Makes a fetch request to the OpenAI API endpoint.
     * @param {import('node-fetch').RequestInit} config Fetch config
     * @param {express.Request} request Express request
     */
        async function makeRequest(config, request) {
            try {
                controller.signal.throwIfAborted();
                const fetchResponse = await fetch(endpointUrl, config);
                return await handleFetchResponse(fetchResponse);
            } catch (error) {
                logChatCompletionFailure(request, 'Generation failed', { stage: 'provider_request' }, error);
                const message = error.code === 'ECONNREFUSED'
                    ? `Connection refused: ${error.message}`
                    : error.message || 'Unknown error occurred';

                const payload = annotateErrorPayload({
                    error: {
                        message,
                        type: typeof error?.type === 'string' && error.type ? error.type : undefined,
                        code: typeof error?.code === 'string' || typeof error?.code === 'number' ? error.code : undefined,
                    },
                }, {
                    request,
                    type: typeof error?.name === 'string' && error.name ? error.name : 'ProviderRequestError',
                    stage: 'provider_request',
                    retryable: true,
                });
                return createProviderJsonResult(payload, { status: 502, ok: false });
            }
        }

        /**
     * @param {import("node-fetch").Response} fetchResponse
     */
        async function handleFetchResponse(fetchResponse, {
            currentRequestBody = requestBody,
            attemptedStructuredOutputFallbacks = [],
        } = {}) {
            if (request.body.stream && fetchResponse.ok) {
                console.info('Streaming request in progress');
                return createProviderStreamResult(fetchResponse);
            }

            if (fetchResponse.ok) {
            /** @type {any} */
                const json = await fetchResponse.json();
                return createProviderJsonResult(json);
            }

            return await handleErrorResponse(fetchResponse, {
                currentRequestBody,
                attemptedStructuredOutputFallbacks,
            });
        }

        /**
     * @param {import("node-fetch").Response} errorResponse
     */
        async function handleErrorResponse(errorResponse, {
            currentRequestBody = requestBody,
            attemptedStructuredOutputFallbacks = [],
        } = {}) {
            const canRetryStructuredOutput = request.body.json_schema
            && getStructuredOutputMode(currentRequestBody?.response_format);

            if (canRetryStructuredOutput) {
                const errorText = await errorResponse.clone().text().catch(() => '');
                const fallbackMode = detectStructuredOutputFallbackMode(
                    errorText,
                    currentRequestBody,
                    request.body.json_schema,
                    attemptedStructuredOutputFallbacks,
                );

                if (fallbackMode) {
                    const responseFormatShape = detectResponseFormatShape(errorText, currentRequestBody);
                    const fallbackRequestBody = buildStructuredOutputFallbackRequestBody(
                        currentRequestBody,
                        request.body.json_schema,
                        fallbackMode,
                        responseFormatShape,
                    );
                    const fallbackConfig = {
                        ...config,
                        body: JSON.stringify(fallbackRequestBody),
                    };

                    console.warn('Provider rejected structured output format; retrying with weaker fallback.', {
                        requestId: request.requestId,
                        provider: request.body.chat_completion_source,
                        model: request.body.model,
                        fallbackMode: getStructuredOutputFallbackLabel(fallbackMode),
                    });

                    try {
                        const fallbackResponse = await fetch(endpointUrl, fallbackConfig);
                        return await handleFetchResponse(fallbackResponse, {
                            currentRequestBody: fallbackRequestBody,
                            attemptedStructuredOutputFallbacks: [...attemptedStructuredOutputFallbacks, fallbackMode],
                        });
                    } catch (fallbackError) {
                        if (!request.stmbJobId) console.warn('Structured output fallback request failed:', fallbackError?.message || fallbackError);
                    }
                }
            }

            return await createSanitizedProviderErrorResult(errorResponse, request);
        }
    })().catch((error) => {
        cleanup();
        cleanupRequestSocketAbortListeners(request);
        if (isActiveSessionError(error)) {
            if (!response.headersSent) {
                return sendActiveSessionRequired(response);
            }

            return sendGenerateError(423, {
                error: ACTIVE_SESSION_ERROR,
                message: ACTIVE_SESSION_LOCK_MESSAGE,
                canTakeOver: true,
            });
        }
        if (request.requestId && !error?.requestId) {
            error.requestId = request.requestId;
        }
        logChatCompletionFailure(request, 'Chat completion generation failed', {
            stage: error?.stage || 'chat_completion',
            provider: error?.provider || getRequestProvider(request),
            upstreamStatus: error?.upstreamStatus || null,
        }, error);
        return sendGenerateError(getPromptAssemblyErrorStatus(error), toPromptAssemblyErrorBody(error));
    });
}

function getGenerationUserHandle(request) {
    const handle = request.user?.profile?.handle;
    if (typeof handle !== 'string' || !handle) {
        const error = new Error('Generation jobs require an authenticated user handle.');
        error.status = 401;
        throw error;
    }
    return handle;
}

/** Rejects generation-job access before an empty ownership key can reach storage. */
function requireGenerationUserHandle(request, response, next) {
    try {
        getGenerationUserHandle(request);
        return next();
    } catch (error) {
        return response.status(Number(error?.status) || 401).send({
            error: { message: 'Generation jobs require an authenticated user handle.' },
        });
    }
}

function getGenerationRequestFingerprint(body) {
    return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function invalidGenerationPreparation(message = 'A valid generation preparation envelope is required.') {
    const error = new Error(message);
    error.status = 400;
    error.code = 'invalid_generation_preparation';
    return error;
}

function hasOnlyKeys(value, allowedKeys) {
    return Object.keys(value).every(key => allowedKeys.includes(key));
}

/** Strictly validates the content-bearing envelope without copying any of it into shared job metadata. */
export function normalizeGenerationPreparation(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1
        || !hasOnlyKeys(value, ['version', 'nonce', 'source', 'provider_request', 'prompt_context'])) {
        throw invalidGenerationPreparation();
    }
    const nonce = value.nonce;
    const source = value.source;
    const providerRequest = value.provider_request;
    const promptContext = value.prompt_context;
    if (typeof nonce !== 'string' || !GENERATION_ID_PATTERN.test(nonce)
        || !source || typeof source !== 'object' || Array.isArray(source)
        || !hasOnlyKeys(source, ['generationType', 'expectedRevision', 'anchorMessageUuid', 'chatRef'])
        || !providerRequest || typeof providerRequest !== 'object' || Array.isArray(providerRequest)
        || !promptContext || typeof promptContext !== 'object' || Array.isArray(promptContext)) {
        throw invalidGenerationPreparation();
    }
    if (Object.hasOwn(providerRequest, 'prompt_context')
        || Object.hasOwn(providerRequest, 'messages')
        || Object.hasOwn(providerRequest, 'prompt')
        || Object.hasOwn(providerRequest, 'input')) {
        throw invalidGenerationPreparation('Prepared prompts are not accepted by the generation-job endpoint.');
    }
    if ((Array.isArray(promptContext.coreChat) && promptContext.coreChat.length)
        || (Array.isArray(promptContext.messages) && promptContext.messages.length)
        || Array.isArray(promptContext.worldInfoRequest?.sortedEntries)) {
        throw invalidGenerationPreparation('Chat or resolved lorebook content is not accepted in the preparation envelope.');
    }

    const generationType = source.generationType;
    const expectedRevision = source.expectedRevision;
    const anchorMessageUuid = source.anchorMessageUuid;
    const chatRef = source.chatRef;
    if (typeof generationType !== 'string'
        || !['normal', 'regenerate', 'swipe', 'continue', 'quiet', 'impersonate'].includes(generationType)
        || !Number.isInteger(expectedRevision) || expectedRevision < 0
        || typeof anchorMessageUuid !== 'string' || !GENERATION_ID_PATTERN.test(anchorMessageUuid)
        || !chatRef || typeof chatRef !== 'object' || Array.isArray(chatRef)) {
        throw invalidGenerationPreparation();
    }
    if (chatRef.type === 'group') {
        if (!hasOnlyKeys(chatRef, ['type', 'chatId']) || typeof chatRef.chatId !== 'string' || !chatRef.chatId.trim()) {
            throw invalidGenerationPreparation();
        }
    } else if (chatRef.type === 'character') {
        if (!hasOnlyKeys(chatRef, ['type', 'avatarUrl', 'fileName'])
            || typeof chatRef.avatarUrl !== 'string' || !chatRef.avatarUrl.trim()
            || typeof chatRef.fileName !== 'string' || !chatRef.fileName.trim()) {
            throw invalidGenerationPreparation();
        }
    } else {
        throw invalidGenerationPreparation();
    }

    return {
        version: 1,
        nonce,
        source: {
            generationType,
            expectedRevision,
            anchorMessageUuid,
            chatRef: structuredClone(chatRef),
        },
        providerRequest: structuredClone(providerRequest),
        promptContext: structuredClone(promptContext),
    };
}

function delayDetachedGeneration(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/** Returns a bounded jittered delay after an unsuccessful detached-generation claim. */
export function getDetachedGenerationClaimDelay(failedClaims, random = Math.random) {
    const nominalDelay = Math.min(
        DETACHED_GENERATION_MAX_CLAIM_POLL_MS,
        DETACHED_GENERATION_POLL_MS * (2 ** Math.max(0, Number(failedClaims) || 0)),
    );
    return Math.max(DETACHED_GENERATION_POLL_MS, nominalDelay * (0.8 + 0.2 * random()));
}

/** Returns validated scheduling limits, including account entitlement. */
export function getGenerationJobLimits(request, readConfig = getConfigValue) {
    const readInteger = (key, fallback, minimum = 0) => {
        const value = Number(readConfig(`generationJobs.${key}`, fallback));
        return Number.isInteger(value) && value >= minimum ? value : fallback;
    };
    const entitled = !readConfig('enableUserAccounts', false, 'boolean')
        || Boolean(request.user?.profile?.admin)
        || Boolean(request.user?.profile?.patron);
    const maxConcurrentGlobal = readInteger('maxConcurrentGlobal', GENERATION_JOB_DEFAULTS.maxConcurrentGlobal, 1);
    const patronConcurrentLimit = readInteger('maxConcurrentPerUser', GENERATION_JOB_DEFAULTS.maxConcurrentPerUser, 1);
    return {
        patronConcurrentLimit,
        maxConcurrentPerUser: entitled
            ? patronConcurrentLimit
            : 1,
        maxQueuedPerUser: readInteger('maxQueuedPerUser', GENERATION_JOB_DEFAULTS.maxQueuedPerUser),
        maxConcurrentGlobal,
        reservedFirstGenerationSlots: Math.min(
            maxConcurrentGlobal,
            readInteger('reservedFirstGenerationSlots', GENERATION_JOB_DEFAULTS.reservedFirstGenerationSlots),
        ),
        maxQueuedGlobal: readInteger('maxQueuedGlobal', GENERATION_JOB_DEFAULTS.maxQueuedGlobal),
        secondaryPriorityAgeMs: readInteger(
            'secondaryPriorityAgeSeconds',
            GENERATION_JOB_DEFAULTS.secondaryPriorityAgeSeconds,
        ) * 1000,
        staleOwnerMs: STALE_GENERATION_OWNER_MS,
    };
}

/** Returns whether a nonterminal generation has stopped receiving owner heartbeats. */
function isGenerationOwnerStale(job, now = Date.now()) {
    return !['completed', 'cancelled', 'failed', 'deferred'].includes(job?.state)
        && now - Number(job?.updatedAt || 0) >= STALE_GENERATION_OWNER_MS;
}

/** Runs the existing provider dispatch independently of the creating HTTP socket. */
async function runDetachedGeneration(sourceRequest, id, preparation, requestId, limits, snapshot) {
    const userHandle = getGenerationUserHandle(sourceRequest);
    const abortController = new AbortController();
    const cancelPoll = setInterval(() => {
        if (isGenerationCancellationRequested(id, userHandle)) {
            abortController.abort();
        }
    }, DETACHED_GENERATION_POLL_MS);
    cancelPoll.unref?.();
    const ownerHeartbeat = setInterval(() => touchGenerationJob(id, userHandle), STREAM_HEARTBEAT_INTERVAL_MS);
    ownerHeartbeat.unref?.();

    try {
        abortController.signal.throwIfAborted();
        let failedClaims = 0;
        while (true) {
            const job = getGenerationJob(id, userHandle);
            if (!job || ['completed', 'cancelled', 'failed', 'cancel_requested'].includes(job.state)) {
                return;
            }
            const claim = claimScheduledGenerationJob(id, userHandle, limits);
            if (claim.claimed) {
                break;
            }
            await delayDetachedGeneration(getDetachedGenerationClaimDelay(failedClaims++));
        }

        const generationBody = await prepareServerGenerationBody(sourceRequest, preparation, snapshot);
        abortController.signal.throwIfAborted();

        const sink = new GenerationJobResponse(id, userHandle, generationBody.stream);
        const detachedRequest = Object.create(sourceRequest);
        Object.assign(detachedRequest, {
            body: generationBody,
            requestId,
            socket: sink.socket,
            activeSessionOperation: {
                signal: abortController.signal,
                assertAllowed: () => abortController.signal.throwIfAborted(),
            },
        });
        if (isGenerationCancellationRequested(id, userHandle)) {
            abortController.abort();
        }
        try {
            await handleChatCompletionsGenerate(detachedRequest, sink);
        } catch {
            sink.failed = true;
            if (generationBody.stream && !sink.writableEnded) {
                sink.write(`data: ${JSON.stringify({ error: { message: 'Generation failed.' } })}\n\n`);
            }
        } finally {
            sink.ensureDoneEvent();
            if (!sink.writableEnded) {
                sink.end();
            }

            const cancelled = isGenerationCancellationRequested(id, userHandle);
            let job = finishGenerationJob(id, userHandle, cancelled ? 'cancelled' : sink.failed ? 'failed' : 'completed');
            if (job?.state === 'cancel_requested') {
                job = finishGenerationJob(id, userHandle, 'cancelled');
            }
        }
    } finally {
        clearInterval(cancelPoll);
        clearInterval(ownerHeartbeat);
    }
}

/** Records a content-free terminal response when the detached runner itself fails. */
function recordDetachedGenerationFailure(id, userHandle, stream) {
    try {
        const job = getGenerationJob(id, userHandle);
        if (!job || ['completed', 'cancelled', 'failed'].includes(job.state)) {
            return;
        }
        const cancelled = isGenerationCancellationRequested(id, userHandle);
        const sink = new GenerationJobResponse(id, userHandle, stream);
        if (!cancelled) {
            sink.status(500).send({ error: { message: 'Generation failed.' } });
        }
        sink.ensureDoneEvent();
        finishGenerationJob(id, userHandle, cancelled ? 'cancelled' : 'failed');
    } catch {
        // The original job remains available for retention cleanup if storage itself is unavailable.
    }
}

/** Captures the source before publishing a job; duplicate admission never recaptures it. */
export async function admitGenerationSnapshot(request, preparation, jobOptions, {
    withLock = withChatReferenceLock,
    readSnapshot = snapshotServerGenerationSource,
    findJob = getMatchingGenerationJob,
    createJob = createGenerationJob,
} = {}) {
    const existing = findJob(jobOptions);
    if (existing) return existing;
    return withLock(request.user.directories, preparation.source.chatRef, async () => {
        const replay = findJob(jobOptions);
        if (replay) return replay;
        const snapshot = await readSnapshot(request, preparation);
        await assertActiveSessionOperation(request);
        const created = createJob({ ...jobOptions, chatRef: preparation.source.chatRef });
        return { ...created, snapshot: created.created ? snapshot : undefined };
    });
}

router.use('/generations', requireGenerationUserHandle);

router.post('/generations', async function (request, response) {
    const id = String(request.body.generation_id || '');
    if (!GENERATION_ID_PATTERN.test(id)) {
        return response.status(400).send({ error: { message: 'A valid generation ID is required.' } });
    }

    const requestId = request.requestId || uuidv4();
    try {
        await assertActiveSessionOperation(request);
        const preparation = normalizeGenerationPreparation(request.body.preparation);
        const recovery = request.body.recovery ?? null;
        if (recovery?.chatCompletionSource !== undefined
            && (recovery.chatCompletionSource !== preparation.providerRequest.chat_completion_source
                || !Object.values(CHAT_COMPLETION_SOURCES).includes(recovery.chatCompletionSource)
                || recovery.stream !== Boolean(preparation.providerRequest.stream))) {
            throw invalidGenerationPreparation();
        }
        if (recovery?.model !== undefined && recovery.model !== preparation.providerRequest.model) {
            throw invalidGenerationPreparation();
        }
        const userHandle = getGenerationUserHandle(request);
        const limits = getGenerationJobLimits(request);
        let resolveAdmission;
        let rejectAdmission;
        const admission = new Promise((resolve, reject) => {
            resolveAdmission = resolve;
            rejectAdmission = reject;
        });
        const generationTask = startTrackedGenerationTask(async () => {
            let created;
            try {
                created = await admitGenerationSnapshot(request, preparation, {
                    id,
                    userHandle,
                    requestFingerprint: getGenerationRequestFingerprint({
                        version: preparation.version,
                        nonce: preparation.nonce,
                        source: preparation.source,
                    }),
                    requestId,
                    recovery,
                    limits,
                });
                resolveAdmission(created);
                if (created.created) {
                    await runDetachedGeneration(request, id, preparation, requestId, limits, created.snapshot);
                }
            } catch (error) {
                if (created) recordDetachedGenerationFailure(id, userHandle, Boolean(preparation.providerRequest.stream));
                else rejectAdmission(error);
            }
        });
        if (!generationTask) {
            return response.status(503).send({ error: { message: 'Could not start generation.' } });
        }
        const created = await admission;
        return response.status(created.created ? 202 : 200).send({
            id,
            state: created.job.state,
            request_id: created.job.requestId,
            snapshot_admitted: true,
            accepted_revision: preparation.source.expectedRevision,
        });
    } catch (error) {
        if (isActiveSessionError(error)) {
            return sendActiveSessionRequired(response);
        }
        const status = Number(error?.status) || 500;
        if (status === 503) {
            response.setHeader('Retry-After', '1');
        }
        const admissionMessages = {
            invalid_generation_preparation: 'Could not start generation.',
            generation_source_changed: 'The chat changed before generation preparation.',
            generation_source_unavailable: 'Could not start generation.',
            generation_cancelled: 'Generation was cancelled.',
            generation_user_limit_reached: 'Your generation queue is full. Wait for an existing generation to finish and try again.',
            generation_queue_full: 'The generation queue is full. Please try again later.',
        };
        const code = Object.hasOwn(admissionMessages, error?.code) ? error.code : 'generation_admission_failed';
        return response.status(status).send({
            error: {
                code,
                message: admissionMessages[code] ?? 'Could not start generation.',
                stage: 'generation_admission',
                request_id: requestId,
            },
        });
    }
});

router.get('/generations/recoverable', function (request, response) {
    const jobs = listGenerationRecoveries(getGenerationUserHandle(request)).map(job => ({
        generation_id: job.id,
        state: job.state,
        request_id: job.requestId,
        recovery: {
            ...job.recovery,
            createdAt: job.createdAt,
        },
    }));
    return response.send({ jobs });
});

router.get('/generations/active', function (request, response) {
    response.setHeader('Cache-Control', 'no-store');
    try {
        const limits = getGenerationJobLimits(request);
        return response.send({
            jobs: listActiveGenerationJobs(getGenerationUserHandle(request)),
            serverTime: Date.now(),
            staleAfterMs: limits.staleOwnerMs,
            account: {
                patron: Boolean(request.user?.profile?.patron),
                admin: Boolean(request.user?.profile?.admin),
                accountsEnabled: getConfigValue('enableUserAccounts', false, 'boolean'),
            },
            limits: {
                standardConcurrent: 1,
                patronConcurrent: limits.patronConcurrentLimit,
                concurrent: limits.maxConcurrentPerUser,
                outstanding: limits.maxConcurrentPerUser + limits.maxQueuedPerUser,
            },
        });
    } catch {
        return response.status(500).send({ error: { message: 'Could not load generation jobs.' } });
    }
});

/** Terminal jobs can replay their final events even without assembly headers. */
function isGenerationStreamReady(job) {
    return Object.keys(job.responseHeaders || {}).length > 0
        || ['completed', 'cancelled', 'failed', 'deferred'].includes(job.state);
}

/** Reattach to the original account's exact interaction using only its stored key reference. */
async function recoverGoogleJob(id, handle, purpose = 'recovery') {
    const job = claimGoogleJob(id, handle, Date.now() - STALE_GENERATION_OWNER_MS, purpose);
    if (!job) return false;
    let key;
    try {
        key = readSecret(getUserDirectories(handle), SECRET_KEYS.MAKERSUITE, job.secretId);
    } catch { /* Keep the job available if the secret store is temporarily unavailable. */ }
    await runGoogleJob({ id, handle, existing: job, key, purpose });
    return true;
}

/** Sweep only abandoned leases. SQLite serializes ownership across PM2 workers. */
export function startGoogleRecovery() {
    const sweep = async () => {
        if (generationShutdown.draining) return;
        const pending = pendingGoogleJobs(Date.now() - STALE_GENERATION_OWNER_MS);
        if (!pending.length) return;
        const users = new Map((await getAllUserHandles()).map(handle => [createHash('sha256').update(handle).digest('hex'), handle]));
        for (const { id, userKey } of pending) {
            const handle = users.get(userKey);
            if (handle) startTrackedGenerationTask(() => recoverGoogleJob(id, handle))?.catch(() => {});
        }
    };
    setInterval(() => sweep().catch(() => {}), STREAM_HEARTBEAT_INTERVAL_MS).unref();
}

router.post('/generations/:id/check', async (request, response) => {
    try {
        await assertActiveSessionOperation(request);
        const handle = getGenerationUserHandle(request);
        const id = request.params.id;
        const job = getGenerationJob(id, handle);
        if (!job) return response.sendStatus(404);
        if (!job.google?.canCheck) return response.sendStatus(409);
        const task = startTrackedGenerationTask(() => recoverGoogleJob(id, handle, 'check'));
        if (!task) return response.sendStatus(503);
        if (!await task) return response.sendStatus(409);
        const latest = getGenerationJob(id, handle);
        return response.send({ state: latest?.state, google: latest?.google });
    } catch {
        return response.sendStatus(503);
    }
});

router.get('/generations/:id', function (request, response) {
    const job = getGenerationJob(request.params.id, getGenerationUserHandle(request));
    if (!job) {
        return response.sendStatus(404);
    }
    response.setHeader('Cache-Control', 'no-store');
    return response.send({
        id: job.id, state: job.state, google: job.google, request_id: job.requestId, resolved_at: job.resolvedAt,
        streamReady: isGenerationStreamReady(job), ownerStale: isGenerationOwnerStale(job),
        recovery: job.recovery && !job.resolvedAt ? { ...job.recovery, createdAt: job.createdAt } : null,
    });
});

router.get('/generations/:id/result', function (request, response) {
    const job = getGenerationJob(request.params.id, getGenerationUserHandle(request));
    if (!job) {
        return response.sendStatus(404);
    }
    if (job.google?.managed && job.cancelRequestedAt) return response.status(409).send({ state: job.state, google: job.google });
    if (job.state === 'deferred') return response.status(409).send({ state: job.state, google: job.google });
    if (!['completed', 'cancelled', 'failed'].includes(job.state)) {
        return response.status(202).send({ id: job.id, state: job.state, googleRetry: job.googleRetry });
    }
    for (const [name, value] of Object.entries(job.responseHeaders || {})) {
        response.setHeader(name, value);
    }
    if (job.result !== null) {
        return response.status(job.state === 'completed' ? 200 : 502).send(job.result);
    }
    return response.status(job.state === 'cancelled' ? 409 : 502).send({
        error: { message: job.state === 'cancelled' ? 'Generation was cancelled.' : 'Generation failed.' },
    });
});

router.get('/generations/:id/stream', async function (request, response) {
    const userHandle = getGenerationUserHandle(request);
    let initial = getGenerationJob(request.params.id, userHandle);
    if (!initial) {
        return response.sendStatus(404);
    }

    let closed = false;
    response.on('close', () => { closed = true; });
    // The detached worker persists its safe headers atomically before provider dispatch.
    while (!closed && !isGenerationStreamReady(initial)) {
        if (isGenerationOwnerStale(initial)) {
            initial = finalizeStaleGenerationJob(
                request.params.id,
                userHandle,
                Date.now() - STALE_GENERATION_OWNER_MS,
            );
            if (['completed', 'cancelled', 'failed'].includes(initial?.state)) {
                break;
            }
            // An overdue owner is uncertain, not failed. Let the client reconnect.
            return response.sendStatus(503);
        }
        await delayDetachedGeneration(DETACHED_GENERATION_POLL_MS);
        if (closed) {
            return;
        }
        initial = getGenerationJob(request.params.id, userHandle);
        if (!initial) {
            return response.sendStatus(404);
        }
    }
    if (closed) {
        return;
    }

    for (const [name, value] of Object.entries(initial.responseHeaders || {})) {
        response.setHeader(name, value);
    }
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');
    if (initial.requestId) {
        response.setHeader('X-Request-Id', initial.requestId);
    }
    response.flushHeaders();

    let sequence = Math.max(0, Number(request.get('Last-Event-ID') || request.query.after) || 0);
    let lastHeartbeatAt = Date.now();
    while (!closed) {
        const page = getGenerationEventsAfter(request.params.id, userHandle, sequence);
        if (!page) {
            return response.end();
        }
        if (page.job.google?.managed && (page.job.cancelRequestedAt || page.job.google.status === 'locally_released')) {
            return response.end('data: {"error":{"code":"generation_cancelled","message":"Generation was cancelled."}}\n\ndata: [DONE]\n\n');
        }
        for (const event of page.events) {
            response.write(`id: ${event.sequence}\n${event.eventBlock}\n\n`);
            sequence = event.sequence;
        }
        if (page.events.length) {
            response.flush?.();
            lastHeartbeatAt = Date.now();
        }
        if (page.job.state === 'deferred' && sequence >= page.job.lastEventSequence) {
            return response.end('data: {"x_sillytavern":{"googleStatus":"deferred"}}\n\n');
        }
        if (['completed', 'cancelled', 'failed'].includes(page.job.state)
            && sequence >= page.job.lastEventSequence) {
            return response.end();
        }
        if (isGenerationOwnerStale(page.job)) {
            finalizeStaleGenerationJob(
                request.params.id,
                userHandle,
                Date.now() - STALE_GENERATION_OWNER_MS,
            );
            return response.end();
        }
        if (Date.now() - lastHeartbeatAt >= STREAM_HEARTBEAT_INTERVAL_MS) {
            response.write(': heartbeat\n\n');
            response.flush?.();
            lastHeartbeatAt = Date.now();
        }
        await delayDetachedGeneration(DETACHED_GENERATION_POLL_MS);
    }
});

router.post('/generations/:id/resolve', async function (request, response) {
    try {
        await assertActiveSessionOperation(request);
        const job = resolveGenerationRecovery(request.params.id, getGenerationUserHandle(request));
        if (!job) {
            return response.sendStatus(404);
        }
        if (!job.recovery) {
            return response.status(409).send({ error: { message: 'Generation has no recovery record.' } });
        }
        return response.send({ id: job.id, state: job.state, resolved_at: job.resolvedAt });
    } catch (error) {
        if (isActiveSessionError(error)) {
            return sendActiveSessionRequired(response);
        }
        return response.status(500).send({ error: { message: 'Could not resolve generation recovery.' } });
    }
});

router.post('/generations/:id/cancel', async function (request, response) {
    if (!GENERATION_ID_PATTERN.test(String(request.params.id || ''))) {
        return response.status(400).send({ error: { message: 'A valid generation ID is required.' } });
    }
    try {
        await assertActiveSessionOperation(request);
        const handle = getGenerationUserHandle(request);
        const intent = request.body?.intent ?? 'automatic_abort';
        if (!['user_stop', 'automatic_abort', 'discard', 'release'].includes(intent)) return response.sendStatus(400);
        const job = requestGenerationCancellation(request.params.id, handle, intent);
        if (job?.ignored) return response.send({ id: job.id, state: job.state, google: job.google, ignored: true });
        if (!job) {
            return response.sendStatus(404);
        }
        if (job.startCancellation) {
            startTrackedGenerationTask(() => recoverGoogleJob(job.id, handle, 'cancel'))?.catch(() => {});
        }
        // Give a fast provider acknowledgement time to arrive without holding the HTTP request indefinitely.
        let latest = job;
        if (job.google?.managed && job.firstStop) {
            for (let i = 0; i < 12 && ['cancel_requested', 'deferred'].includes(latest.state); i++) {
                await delayDetachedGeneration(250);
                latest = getGenerationJob(job.id, handle) ?? latest;
            }
        }
        return response.send({ id: latest.id, state: latest.state, google: latest.google });
    } catch (error) {
        if (isActiveSessionError(error)) {
            return sendActiveSessionRequired(response);
        }
        return response.status(500).send({ error: { message: 'Could not cancel generation.' } });
    }
});

router.post('/generate', function (request, response) {
    return handleChatCompletionsGenerate(request, response);
});

router.post('/assemble', async function (request, response) {
    try {
        if (!request.body) {
            return response.sendStatus(400);
        }

        request.requestId = request.requestId || uuidv4();
        response.setHeader('X-Request-Id', request.requestId);
        await prepareServerPromptContext(request.user, request.user.directories, request.body);
        const result = await assembleChatCompletionPrompt(request.body);
        rewriteSystemMessagesForO1Model(request.body.model, request.body.chatCompletionSource, result.chat);
        const sanitizedResult = sanitizePromptAssemblyForResponse(result, request.user);
        return response.send(attachWorldInfoResponseData(sanitizedResult, request, result.timedWorldInfo, result.worldInfoOverflowed, result.worldInfo));
    } catch (error) {
        if (request.requestId && !error?.requestId) {
            error.requestId = request.requestId;
        }
        logChatCompletionFailure(request, 'Chat completion assembly failed', {
            stage: error?.stage || 'prompt_assembly',
            upstreamStatus: error?.upstreamStatus || null,
        }, error);
        return response.status(getPromptAssemblyErrorStatus(error)).send(toPromptAssemblyErrorBody(error));
    }
});

router.post('/assemble/compare', async function (request, response) {
    try {
        if (!request.body) {
            return response.sendStatus(400);
        }

        request.requestId = request.requestId || uuidv4();
        response.setHeader('X-Request-Id', request.requestId);
        await prepareServerPromptContext(request.user, request.user.directories, request.body);
        const result = await assembleChatCompletionPrompt(request.body);
        rewriteSystemMessagesForO1Model(request.body.model, request.body.chatCompletionSource, result.chat);
        const sanitizedResult = sanitizePromptAssemblyForResponse(result, request.user);

        if (canViewPromptParityRawDebugData(request.user)) {
            sanitizedResult.comparison = compareChatCompletionMessages(request.body.clientChat || [], sanitizedResult.chat || [], {
                maxDifferences: request.body.maxDifferences,
            });
        }

        return response.send(attachWorldInfoResponseData(sanitizedResult, request, result.timedWorldInfo, result.worldInfoOverflowed, result.worldInfo));
    } catch (error) {
        if (request.requestId && !error?.requestId) {
            error.requestId = request.requestId;
        }
        logChatCompletionFailure(request, 'Chat completion assembly comparison failed', {
            stage: error?.stage || 'prompt_assembly',
            upstreamStatus: error?.upstreamStatus || null,
        }, error);
        return response.status(getPromptAssemblyErrorStatus(error)).send(toPromptAssemblyErrorBody(error));
    }
});

router.get('/debug/prompt-snapshot', async function (request, response) {
    const key = String(request.query.key || '');
    if (!isPromptSnapshotAuthorizedForRequest(request, key)) {
        return response.sendStatus(403);
    }

    const snapshot = await getPromptInspectionSnapshot(key);
    if (!snapshot) {
        return response.status(404).send({ error: { message: 'No prompt inspection snapshot is available for this key.' } });
    }

    return response.send(sanitizePromptInspectionSnapshotForResponse(snapshot, request.user));
});

router.post('/debug/prompt-snapshot/maintenance', async function (request, response) {
    const deletes = Array.isArray(request.body?.deletes) ? request.body.deletes : [];
    const rekeys = Array.isArray(request.body?.rekeys) ? request.body.rekeys : [];

    for (const key of deletes) {
        if (!isPromptSnapshotAuthorizedForRequest(request, key)) {
            return response.sendStatus(403);
        }
    }

    for (const rekey of rekeys) {
        if (!isPromptSnapshotAuthorizedForRequest(request, rekey?.from) || !isPromptSnapshotAuthorizedForRequest(request, rekey?.to)) {
            return response.sendStatus(403);
        }
    }

    for (const key of deletes) {
        await deletePromptInspectionSnapshot(String(key || ''));
    }

    for (const rekey of rekeys) {
        await rekeyPromptInspectionSnapshot(String(rekey?.from || ''), String(rekey?.to || ''));
    }

    return response.send({ ok: true });
});

const multimodalModels = express.Router();

multimodalModels.post('/pollinations', async (_req, res) => {
    try {
        const response = await fetch('https://text.pollinations.ai/models');

        if (!response.ok) {
            return res.json([]);
        }

        /** @type {any} */
        const data = await response.json();

        if (!Array.isArray(data)) {
            return res.json([]);
        }

        const multimodalModels = data.filter(m => m?.vision).map(m => m.name);
        return res.json(multimodalModels);
    } catch (error) {
        console.error(error);
        return res.sendStatus(500);
    }
});

multimodalModels.post('/aimlapi', async (_req, res) => {
    try {
        const response = await fetch('https://api.aimlapi.com/v1/models');

        if (!response.ok) {
            return res.json([]);
        }

        /** @type {any} */
        const data = await response.json();

        if (!Array.isArray(data?.data)) {
            return res.json([]);
        }

        const multimodalModels = data.data.filter(m => m?.features?.includes('openai/chat-completion.vision')).map(m => m.id);
        return res.json(multimodalModels);
    } catch (error) {
        console.error(error);
        return res.sendStatus(500);
    }
});

multimodalModels.post('/nanogpt', async (_req, res) => {
    try {
        const response = await fetch('https://nano-gpt.com/api/v1/models?detailed=true');

        if (!response.ok) {
            return res.json([]);
        }

        /** @type {any} */
        const data = await response.json();

        if (!Array.isArray(data?.data)) {
            return res.json([]);
        }

        const multimodalModels = data.data.filter(m => m?.capabilities?.vision).map(m => m.id);
        return res.json(multimodalModels);
    } catch (error) {
        console.error(error);
        return res.sendStatus(500);
    }
});

multimodalModels.post('/electronhub', async (_req, res) => {
    try {
        const response = await fetch('https://api.electronhub.ai/v1/models');

        if (!response.ok) {
            return res.json([]);
        }

        /** @type {any} */
        const data = await response.json();
        const multimodalModels = data.data.filter(m => m.metadata?.vision).map(m => m.id);
        return res.json(multimodalModels);
    } catch (error) {
        console.error(error);
        return res.sendStatus(500);
    }
});

multimodalModels.post('/mistral', async (req, res) => {
    try {
        const key = readSecret(req.user.directories, SECRET_KEYS.MISTRALAI);

        if (!key) {
            return res.json([]);
        }

        const response = await fetch('https://api.mistral.ai/v1/models', {
            headers: {
                'Authorization': `Bearer ${key}`,
            },
        });

        if (!response.ok) {
            return res.json([]);
        }

        /** @type {any} */
        const data = await response.json();
        const multimodalModels = data.data.filter(m => m.capabilities?.vision).map(m => m.id);
        return res.json(multimodalModels);
    } catch (error) {
        console.error(error);
        return res.sendStatus(500);
    }
});

multimodalModels.post('/xai', async (req, res) => {
    try {
        const key = readSecret(req.user.directories, SECRET_KEYS.XAI);

        if (!key) {
            return res.json([]);
        }

        // xAI's /models endpoint doesn't return modality info, so we must use /language-models instead
        const response = await fetch('https://api.x.ai/v1/language-models', {
            headers: {
                'Authorization': `Bearer ${key}`,
            },
        });

        if (!response.ok) {
            return res.json([]);
        }

        /** @type {any} */
        const data = await response.json();
        const multimodalModels = data.models.filter(m => m.input_modalities?.includes('image')).map(m => m.id);
        if (!multimodalModels.includes('grok-4-0709')) {
            // The endpoint says it doesn't support images, but it does
            multimodalModels.push('grok-4-0709');
        }
        return res.json(multimodalModels);
    } catch (error) {
        console.error(error);
        return res.sendStatus(500);
    }
});

router.use('/multimodal-models', multimodalModels);

router.post('/process', async function (request, response) {
    try {
        if (!Array.isArray(request.body.messages)) {
            return response.status(400).send({ error: 'Invalid messages format' });
        }

        if (!Object.values(PROMPT_PROCESSING_TYPE).includes(request.body.type)) {
            return response.status(400).send({ error: 'Unknown processing type' });
        }

        const messages = postProcessPrompt(request.body.messages, request.body.type, getPromptNames(request));
        return response.send({ messages });
    } catch (error) {
        console.error(error);
        return response.sendStatus(500);
    }
});
