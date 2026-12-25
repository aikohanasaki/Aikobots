import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

import { readAndParseFromDirectory } from '../src/endpoints/settings.js';

let root;

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'aikobots-settings-cache-'));
    fs.writeFileSync(path.join(root, 'a.json'), '{"name":"a"}');
    fs.writeFileSync(path.join(root, 'b.json'), '{"name":"b"}');
});

afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

it('reads a preset again after a failed read', () => {
    const readFileSync = fs.readFileSync;
    const spy = jest.spyOn(fs, 'readFileSync').mockImplementation((target, options) => {
        if (String(target).endsWith('b.json')) {
            throw Object.assign(new Error('locked'), { code: 'EBUSY' });
        }
        return readFileSync(target, options);
    });
    expect(readAndParseFromDirectory(root)).toEqual([{ name: 'a' }]);

    spy.mockRestore();
    expect(readAndParseFromDirectory(root)).toEqual([{ name: 'a' }, { name: 'b' }]);
});

it('keeps using the cache when a file is not valid JSON', () => {
    fs.writeFileSync(path.join(root, 'b.json'), '{broken');
    expect(readAndParseFromDirectory(root)).toEqual([{ name: 'a' }]);

    const spy = jest.spyOn(fs, 'readFileSync');
    expect(readAndParseFromDirectory(root)).toEqual([{ name: 'a' }]);
    expect(spy).not.toHaveBeenCalled();
});
