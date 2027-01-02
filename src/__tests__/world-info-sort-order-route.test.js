import fs from 'node:fs';
import path from 'node:path';

import { beforeAll, describe, expect, it, jest } from '@jest/globals';

import { setConfigFilePath } from '../util.js';

const CONFIG_PATH = fs.existsSync(path.resolve(process.cwd(), 'config.yaml'))
    ? path.resolve(process.cwd(), 'config.yaml')
    : path.resolve(process.cwd(), '..', 'config.yaml');

setConfigFilePath(CONFIG_PATH);

let router;
let updateWorldInfoSortOrder;
let saveWorldInfoSnapshot;

beforeAll(async () => {
    const worldInfoEndpoint = await import('../endpoints/worldinfo.js');
    router = worldInfoEndpoint.router;
    updateWorldInfoSortOrder = worldInfoEndpoint.updateWorldInfoSortOrder;
    saveWorldInfoSnapshot = worldInfoEndpoint.saveWorldInfoSnapshot;
});

it('rejects an editor snapshot that would erase a concurrent memory under the repository lock', async () => {
    const { hashStmbRollbackState } = await import('../stmb-rollback.js');
    const existing = { entries: { 1: { uid: 1 } } };
    const save = jest.fn(() => ({ storage: 'user' }));
    const deps = {
        withLorebookManagementTransaction: callback => callback({ save }),
        getLorebookForManagement: () => ({ data: existing, metadata: { storage: 'user' } }),
    };
    const edit = { name: 'Book', data: { entries: {} }, expectedVersion: hashStmbRollbackState({ entries: {} }) };
    await expect(saveWorldInfoSnapshot({}, edit, deps)).rejects.toMatchObject({ type: 'LorebookVersionConflict' });
    expect(save).not.toHaveBeenCalled();
    edit.expectedVersion = hashStmbRollbackState(existing);
    expect((await saveWorldInfoSnapshot({}, edit, deps)).version).toBe(hashStmbRollbackState(edit.data));
    expect(save).toHaveBeenCalledTimes(1);
});

it('creates a duplicate under the management lock without falling back to overwrite', async () => {
    const user = { profile: { handle: 'owner' } };
    const body = { name: 'Copy', data: { entries: {} }, storage: 'user', createOnly: true };
    const createUser = jest.fn().mockReturnValueOnce({ storage: 'user' })
        .mockRejectedValueOnce({ type: 'LorebookAlreadyExists', status: 409 });
    const save = jest.fn();
    const deps = {
        withLorebookManagementTransaction: callback => callback({ createUser, save }),
        getLorebookForManagement: jest.fn(),
    };
    expect((await saveWorldInfoSnapshot(user, body, deps)).version).toEqual(expect.any(String));
    expect(createUser).toHaveBeenCalledWith(user, body.name, body.data);
    await expect(saveWorldInfoSnapshot(user, body, deps)).rejects.toMatchObject({ type: 'LorebookAlreadyExists', status: 409 });
    for (const invalid of [{ storage: 'secure' }, { expectedVersion: 'source-version' }, { createOnly: 'true' }]) {
        await expect(saveWorldInfoSnapshot(user, { ...body, ...invalid }, deps)).rejects.toMatchObject({ status: 400 });
    }
    expect(createUser).toHaveBeenCalledTimes(2);
    expect(deps.getLorebookForManagement).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
});

describe('world info sort order endpoint', () => {
    it('registers the targeted sort-order route', () => {
        const hasRoute = router.stack.some(layer =>
            layer?.route?.path === '/sort-order'
            && layer.route.methods?.post,
        );

        expect(hasRoute).toBe(true);
    });

    it('updates the latest lorebook JSON without changing entries or unrelated metadata', async () => {
        const user = { profile: { handle: 'owner' } };
        const latestData = {
            entries: {
                1: {
                    uid: 1,
                    content: 'latest persisted entry',
                },
            },
            extensions: {
                existing: true,
                aikobots: {
                    existing: 'preserved',
                },
            },
        };
        const loadedMetadata = {
            name: 'Book',
            storage: 'secure',
        };
        const savedMetadata = {
            ...loadedMetadata,
            ownerHandle: 'owner',
        };
        const save = jest.fn(async () => savedMetadata);
        const getLorebookForManagement = jest.fn(async () => ({
            data: latestData,
            metadata: loadedMetadata,
        }));

        const result = await updateWorldInfoSortOrder(user, {
            name: 'Book',
            storage: 'secure',
            sortOrder: 10,
        }, {
            getLorebookForManagement,
            withLorebookManagementTransaction: operation => operation({ save }),
        });

        expect(getLorebookForManagement).toHaveBeenCalledWith(user, 'Book', false, 'secure');
        expect(save).toHaveBeenCalledWith(user, 'Book', result.data, 'secure');
        expect(result).toEqual({
            data: {
                entries: latestData.entries,
                extensions: {
                    existing: true,
                    aikobots: {
                        existing: 'preserved',
                        sort_order: '10',
                    },
                },
            },
            metadata: savedMetadata,
            sortOrder: '10',
        });
        expect(latestData.extensions.aikobots).not.toHaveProperty('sort_order');
    });

    it('rejects malformed metadata before saving', async () => {
        const save = jest.fn();

        await expect(updateWorldInfoSortOrder(
            { profile: { handle: 'owner' } },
            { name: 'Book', storage: 'user', sortOrder: '1' },
            {
                getLorebookForManagement: async () => ({
                    data: {
                        entries: {},
                        extensions: [],
                    },
                    metadata: {
                        name: 'Book',
                        storage: 'user',
                    },
                }),
                withLorebookManagementTransaction: operation => operation({ save }),
            },
        )).rejects.toMatchObject({
            type: 'LorebookInvalidData',
            status: 400,
        });
        expect(save).not.toHaveBeenCalled();
    });

    it('rejects temporary search sorting before reading or saving a lorebook', async () => {
        const getLorebookForManagement = jest.fn();
        const withLorebookManagementTransaction = jest.fn();

        await expect(updateWorldInfoSortOrder(
            { profile: { handle: 'owner' } },
            { name: 'Book', storage: 'user', sortOrder: '14' },
            { getLorebookForManagement, withLorebookManagementTransaction },
        )).rejects.toMatchObject({
            type: 'LorebookSortOrderInvalid',
            status: 400,
        });
        expect(getLorebookForManagement).not.toHaveBeenCalled();
        expect(withLorebookManagementTransaction).not.toHaveBeenCalled();
    });
});
