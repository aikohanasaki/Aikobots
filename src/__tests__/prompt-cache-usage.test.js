import { describe, expect, it } from '@jest/globals';

import {
    extractPromptCacheUsage,
    extractPromptCacheUsageFromSseEvent,
    getAutomaticClaudeCacheTTL,
    getClaudeCacheMode,
    normalizePromptCacheUsage,
} from '../prompt-cache-usage.js';

describe('prompt cache usage', () => {
    it.each([
        ['OpenAI-compatible', { usage: { prompt_tokens_details: { cached_tokens: 1200 } } }, 1200],
        ['OpenAI Responses', { usage: { input_tokens_details: { cached_tokens: 1300 } } }, 1300],
        ['Claude and ElectronHub', { usage: { cache_read_input_tokens: 1400 } }, 1400],
        ['Claude streaming', { message: { usage: { cache_read_input_tokens: 1500 } } }, 1500],
        ['Gemini', { usageMetadata: { cachedContentTokenCount: 1600 } }, 1600],
    ])('extracts %s usage', (_provider, payload, expected) => {
        expect(extractPromptCacheUsage(payload)).toEqual({
            cachedInputTokens: expected,
            scope: 'request',
        });
    });

    it('distinguishes an explicit cache miss from unavailable usage', () => {
        expect(extractPromptCacheUsage({ usage: { prompt_tokens_details: { cached_tokens: 0 } } })).toEqual({
            cachedInputTokens: 0,
            scope: 'request',
        });
        expect(extractPromptCacheUsage({ usage: {} })).toBeNull();
        expect(normalizePromptCacheUsage(-1)).toBeNull();
        expect(normalizePromptCacheUsage(null)).toBeNull();
        expect(normalizePromptCacheUsage(false)).toBeNull();
    });

    it('extracts usage from the final SSE event without treating DONE as usage', () => {
        expect(extractPromptCacheUsageFromSseEvent('event: message_start\ndata: {"message":{"usage":{"cache_read_input_tokens":321}}}')).toEqual({
            cachedInputTokens: 321,
            scope: 'request',
        });
        expect(extractPromptCacheUsageFromSseEvent('data: [DONE]')).toBeNull();
    });

    it('allows automatic caching only for eligible Claude requests when server caching is off', () => {
        const body = { automatic_prompt_cache: true, automatic_prompt_cache_ttl: '5m', model: 'claude-sonnet-4-6', chat_completion_source: 'claude' };
        expect(getAutomaticClaudeCacheTTL(body, false)).toBe('5m');
        expect(getAutomaticClaudeCacheTTL({ ...body, automatic_prompt_cache_ttl: '1h', model: 'anthropic/claude-sonnet-4-6', chat_completion_source: 'openrouter' }, false)).toBe('1h');
        expect(getAutomaticClaudeCacheTTL({ ...body, chat_completion_source: 'electronhub' }, false)).toBe('5m');
        expect(getAutomaticClaudeCacheTTL(body, true)).toBeNull();
        expect(getAutomaticClaudeCacheTTL({ ...body, automatic_prompt_cache: false }, false)).toBeNull();
        expect(getAutomaticClaudeCacheTTL({ ...body, model: 'gpt-5' }, false)).toBeNull();
        expect(getAutomaticClaudeCacheTTL({ ...body, automatic_prompt_cache_ttl: '2h' }, false)).toBeNull();
    });

    it('requires opt-in for server caching and validates explicit choices across server settings', () => {
        const body = { model: 'claude-sonnet-4-6', chat_completion_source: 'claude', automatic_prompt_cache_ttl: '5m' };
        for (const serverEnabled of [false, true]) {
            expect(getClaudeCacheMode(body, serverEnabled)).toEqual({ mode: 'off' });
            expect(getClaudeCacheMode({ ...body, automatic_prompt_cache_mode: 'inherit' }, serverEnabled)).toEqual({ mode: 'off' });
            expect(getClaudeCacheMode({ ...body, automatic_prompt_cache_mode: 'server' }, serverEnabled)).toEqual({ mode: 'inherit' });
            expect(getClaudeCacheMode({ ...body, automatic_prompt_cache_mode: 'off' }, serverEnabled)).toEqual({ mode: 'off' });
            expect(getAutomaticClaudeCacheTTL({ ...body, automatic_prompt_cache_mode: 'automatic' }, serverEnabled)).toBe('5m');
            expect(getAutomaticClaudeCacheTTL({ ...body, automatic_prompt_cache_mode: 'automatic', automatic_prompt_cache_ttl: '1h' }, serverEnabled)).toBe('1h');
            expect(getClaudeCacheMode({ ...body, automatic_prompt_cache_mode: 'invalid' }, serverEnabled).error).toBe('Invalid Claude cache mode.');
            expect(getClaudeCacheMode({ ...body, automatic_prompt_cache_mode: 'automatic', automatic_prompt_cache_ttl: '2h' }, serverEnabled).error).toBe('Invalid Claude cache lifetime.');
        }
    });
});
