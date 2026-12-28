import { afterEach, expect, it, jest } from '@jest/globals';

jest.unstable_mockModule('../public/scripts/i18n.js', () => ({ translate: text => text }));
jest.unstable_mockModule('../public/scripts/constants.js', () => ({ debounce_timeout: {} }));
jest.unstable_mockModule('../public/scripts/utils.js', () => ({
    debounceAsync: fn => fn,
    splitRecursive: text => [text],
}));
jest.unstable_mockModule('../public/scripts/extensions/tts/index.js', () => ({
    getPreviewString: () => 'Preview',
    saveTtsProviderSettings: jest.fn(),
}));

const { KokoroTtsProvider } = await import('../public/scripts/extensions/tts/kokoro.js');
const { activeSessionDelivery } = await import('../public/scripts/active-session-status.js');

afterEach(() => {
    delete globalThis.Worker;
    jest.useRealTimers();
});

it('rejects pending synthesis and initialization on session lock', async () => {
    jest.useFakeTimers();
    globalThis.Worker = class {
        postMessage = jest.fn();
        terminate = jest.fn();
    };
    const provider = new KokoroTtsProvider();
    provider.updateStatusDisplay = jest.fn();
    const started = provider.initializeWorker();
    const worker = provider.worker;
    worker.onmessage({ data: { action: 'initialized', success: true } });
    await started;

    const preview = provider.previewTtsVoice('af_heart');
    const synthesis = provider.generateTts('Hello', 'af_heart').next();
    const loading = new KokoroTtsProvider();
    loading.updateStatusDisplay = jest.fn();
    const initializing = loading.initializeWorker();
    expect(provider.pendingRequests.size).toBe(2);
    expect(jest.getTimerCount()).toBe(1);

    const reason = new Error('Session locked');
    activeSessionDelivery.abort(reason);
    expect(worker.terminate).toHaveBeenCalled();
    expect(provider.pendingRequests.size).toBe(0);
    expect(loading.pendingRequests.size).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    await Promise.all([preview, synthesis, initializing].map(promise => expect(promise).rejects.toBe(reason)));
});
