import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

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

let KokoroTtsProvider;
let activeSessionDelivery;

beforeEach(async () => {
    jest.resetModules();
    ({ KokoroTtsProvider } = await import('../public/scripts/extensions/tts/kokoro.js'));
    ({ activeSessionDelivery } = await import('../public/scripts/active-session-status.js'));
});

afterEach(() => {
    delete globalThis.Worker;
    delete globalThis.Audio;
    jest.restoreAllMocks();
    jest.useRealTimers();
});

it('pauses a playing preview and releases its URL on lock without waiting for ended', async () => {
    const started = Promise.withResolvers();
    globalThis.Audio = class {
        play = async () => started.resolve(this);
        pause = jest.fn();
    };
    const revoke = jest.spyOn(URL, 'revokeObjectURL');
    const provider = new KokoroTtsProvider();
    provider.ready = true;
    provider.generateTts = () => [new Response('preview')];

    const preview = provider.previewTtsVoice('af_heart');
    const audio = await started.promise;
    activeSessionDelivery.abort();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    await expect(preview).rejects.toBe(activeSessionDelivery.signal.reason);
    expect(revoke).toHaveBeenCalledWith(audio.src);
});

it('does not start playback if the session locks while reading the preview blob', async () => {
    globalThis.Audio = jest.fn();
    const provider = new KokoroTtsProvider();
    provider.ready = true;
    provider.generateTts = () => [{
        blob: async () => {
            activeSessionDelivery.abort();
            return new Blob(['preview']);
        },
    }];

    await expect(provider.previewTtsVoice('af_heart')).rejects.toMatchObject({ name: 'AbortError' });
    expect(globalThis.Audio).not.toHaveBeenCalled();
});

/** Initialize the provider with a worker whose replies the test controls. */
async function initializeProvider() {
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
    return { provider, worker };
}

it('rejects synthesis with the lock reason while the worker audio blob is being read', async () => {
    const { provider, worker } = await initializeProvider();
    const reading = Promise.withResolvers();
    const conversion = Promise.withResolvers();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        blob: () => {
            reading.resolve();
            return conversion.promise;
        },
    });
    const revoke = jest.spyOn(URL, 'revokeObjectURL');
    const synthesis = provider.generateTts('Hello', 'af_heart').next();
    const { requestId } = worker.postMessage.mock.lastCall[0].data;
    const blobUrl = 'blob:synthetic-audio';
    const handling = worker.onmessage({ data: { action: 'generatedTts', success: true, requestId, blobUrl } });
    await reading.promise;

    const reason = new Error('Session locked');
    activeSessionDelivery.abort(reason);
    await expect(synthesis).rejects.toBe(reason);
    expect(provider.pendingRequests.size).toBe(0);

    conversion.resolve(new Blob(['audio']));
    await handling;
    expect(revoke).toHaveBeenCalledWith(blobUrl);
});

it('rejects pending synthesis and initialization on session lock', async () => {
    jest.useFakeTimers();
    const { provider, worker } = await initializeProvider();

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
