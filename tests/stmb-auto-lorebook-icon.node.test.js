import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/scripts/stmb-lorebook.js', import.meta.url), 'utf8');
const start = source.indexOf('async function autoCreateAndBindLorebook(');
const end = source.indexOf('export async function getLorebookStats(', start);
assert.ok(start >= 0 && end > start);

test('binding uses the source identity and updates only the originating view', async () => {
    for (const outcome of ['saved', 'failed', 'switched', 'reselected']) {
        const metadata = {};
        let currentMetadata = metadata;
        let iconUpdates = 0;
        const context = vm.createContext({
            buildStmbSceneContext: () => ({ chatRef: { chatId: currentMetadata === metadata ? 'A' : 'B' } }),
            getStmbChatKey: source => source.chatRef.chatId,
            getChatSaveRevision: () => 4,
            generateAutoLorebookName: async () => 'Test Book',
            METADATA_KEY: 'world',
            bindStmbLorebook: async (payload, current, mirror) => {
                assert.equal(payload.chatRef.chatId, 'A');
                assert.equal(payload.expectedRevision, 4);
                assert.equal(payload.expectedBinding, null);
                if (outcome === 'failed') throw new Error('Rejected');
                if (outcome === 'switched') currentMetadata = {};
                if (outcome === 'reselected') metadata.world = 'Newer';
                assert.equal(current(), outcome !== 'switched');
                assert.equal(mirror(), outcome === 'saved');
                return { chat_revision: 5 };
            },
            updateWorldInfoList: async () => {},
            document: { querySelectorAll: () => [{ classList: { add: () => { iconUpdates++; } } }] },
        });
        Object.defineProperty(context, 'chat_metadata', { get: () => currentMetadata });
        const create = vm.runInContext(`${source.slice(start, end)}; autoCreateAndBindLorebook`, context);
        if (outcome === 'failed') await assert.rejects(create('Test Book'), /Rejected/);
        else await create('Test Book');
        assert.equal(iconUpdates, outcome === 'saved' ? 1 : 0);
        assert.equal(metadata.world, outcome === 'saved' ? 'Test Book' : outcome === 'reselected' ? 'Newer' : undefined);
        if (outcome === 'switched') assert.deepEqual(currentMetadata, {});
    }
});

test('failed auto-create saves preserve the original binding on the original metadata', async () => {
    for (const initial of [{}, { world: 'Previous Book' }, { world: undefined }]) {
        for (const outcome of ['failed', 'rejected', 'reselected', 'switched']) {
            const metadata = { ...initial };
            let currentMetadata = metadata;
            const context = vm.createContext({
                buildStmbSceneContext: () => ({ chatRef: { chatId: 'A' } }),
                getChatSaveRevision: () => 4,
                generateAutoLorebookName: async () => 'Test Book',
                METADATA_KEY: 'world',
                bindStmbLorebook: async payload => {
                    assert.equal(payload.expectedBinding, initial.world ?? null);
                    if (outcome === 'reselected') metadata.world = 'Newer Book';
                    if (outcome === 'switched') currentMetadata = { world: 'Test Book' };
                    throw new Error(outcome === 'rejected' ? 'Save rejected' : 'Binding could not be saved');
                },
            });
            Object.defineProperty(context, 'chat_metadata', { get: () => currentMetadata });
            const create = vm.runInContext(`${source.slice(start, end)}; autoCreateAndBindLorebook`, context);
            await assert.rejects(create('Test Book'), outcome === 'rejected' ? /Save rejected/ : /could not be saved/);
            assert.deepEqual(metadata, outcome === 'reselected' ? { world: 'Newer Book' } : initial);
            if (outcome === 'switched') assert.deepEqual(currentMetadata, { world: 'Test Book' });
        }
    }
});
