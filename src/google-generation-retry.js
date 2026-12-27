import { setTimeout as delay } from 'node:timers/promises';
import fetch from 'node-fetch';

/** Parses a provider's Retry-After as seconds or an HTTP date. */
export function parseRetryAfterHeader(value) {
    if (typeof value !== 'string') return null;
    const normalized = value.trim();
    if (/^\d+(?:\.\d+)?$/.test(normalized)) {
        const milliseconds = Math.round(Number(normalized) * 1000);
        return Number.isSafeInteger(milliseconds) ? milliseconds : null;
    }
    // HTTP dates begin with a weekday. Date.parse also accepts unrelated numeric strings.
    if (!/^(?:Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)[, ]/i.test(normalized)) return null;
    const date = Date.parse(normalized);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

/** Creates one cancellable 503 retry budget shared by a generation's Google API calls. */
export function createGoogleGenerationFetch(limit, signal, onRetry, { fetchImpl = fetch, wait = delay, initialAttempt = 0 } = {}) {
    let attempt = initialAttempt;
    const retry = async (retryAfter) => {
        signal.throwIfAborted();
        if (attempt >= limit) return false;
        let remaining = parseRetryAfterHeader(retryAfter);
        if (remaining === null) {
            // Leave room for 25% jitter under the 60-second ceiling.
            const backoff = Math.min(2000 * 2 ** attempt, 48_000);
            remaining = backoff + Math.floor(Math.random() * backoff / 4);
        }
        onRetry(++attempt, limit);
        // Node timers above 2^31-1 ms fire immediately. Split exceptionally long provider waits.
        while (remaining > 0) {
            const interval = Math.min(remaining, 2 ** 31 - 1);
            await wait(interval, undefined, { signal });
            remaining -= interval;
        }
        return true;
    };
    const send = async (url, options) => {
        while (true) {
            signal.throwIfAborted();
            const response = await fetchImpl(url, options);
            // A gateway can return 502 after Google accepted the POST.
            if (limit === 0 || response.status !== 503) return response;
            response.body?.destroy();
            if (!await retry(response.headers.get('retry-after'))) {
                const error = new Error('Google AI Studio is temporarily unavailable. Please try again manually.');
                throw Object.assign(error, { code: 'GOOGLE_503_EXHAUSTED', upstreamStatus: 503 });
            }
        }
    };
    send.retry = retry;
    return send;
}
