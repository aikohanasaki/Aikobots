import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const api = fs.readFileSync(new URL('../public/scripts/stmb-api.js', import.meta.url), 'utf8');
const source = api.slice(api.indexOf('async function dispatchStmbOperation('), api.indexOf('/** Maps recovery failures'));

test('a switch before dispatch addresses the source without the new chat revision', async () => {
    for (const when of ['before', 'queued', 'factory']) {
        let current = when !== 'before';
        let saved = 0;
        const writes = [];
        const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
            createAikobotsUuid: () => 'mutation',
            getRequestHeaders: () => ({}),
            queueAcknowledgedChatRevisionRequest: async factory => {
                current = false;
                if (when === 'factory') assert.equal(factory({ baseRevision: 90 }), null);
                return { outcome: 'blocked' };
            },
            fetch: async (_, options) => {
                writes.push(JSON.parse(options.body));
                return { ok: true, json: async () => ({ chat_revision: 2, operation: { id: 'memory' } }) };
            },
        });
        const payload = { chatRef: { type: 'group', chatId: 'A' }, operation: { id: 'memory' } };
        const result = await dispatch('save-memory', payload, {
            isCurrent: () => current, onAcknowledged: () => assert.fail(), onSaved: () => saved++,
        });
        assert.deepEqual(writes, [{ ...payload, operation_id: 'mutation' }]);
        assert.equal(saved, 1);
        assert.equal(result.outcome, 'saved_requires_sync');
    }
});

test('a switch after dispatch records the save once and never resends it', async () => {
    let current = true;
    let saved = 0;
    const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
        fetch: () => assert.fail(),
        queueAcknowledgedChatRevisionRequest: async factory => {
            factory({ baseRevision: 1 });
            current = false;
            return { outcome: 'saved_requires_sync', responseData: { chat_revision: 2, operation: { id: 'memory' } } };
        },
    });
    await dispatch('save-memory', { operation: { id: 'memory' } }, { isCurrent: () => current, onSaved: () => saved++ });
    assert.equal(saved, 1);
});

test('cancellation before inactive dispatch prevents the write', async () => {
    const dispatch = vm.runInNewContext(source + '; dispatchStmbOperation', {
        DOMException, createAikobotsUuid: () => 'mutation', fetch: () => assert.fail(),
    });
    await assert.rejects(dispatch('save-memory', {}, { isCurrent: () => false, signal: AbortSignal.abort() }), { name: 'AbortError' });
});
