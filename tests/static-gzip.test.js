import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import express from 'express';

import createStaticGzipMiddleware from '../src/middleware/staticGzip.js';

let root;
let server;
let baseUrl;

beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'aikobots-static-gzip-'));
    fs.writeFileSync(path.join(root, 'app.js'), '// script\n'.repeat(500));
    const app = express();
    app.use(createStaticGzipMiddleware(root));
    app.use(express.static(root));
    server = await new Promise(resolve => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
    jest.restoreAllMocks();
    await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
    });
    fs.rmSync(root, { recursive: true, force: true });
});

it('passes a file name too long for the filesystem on instead of throwing', async () => {
    const longName = `${'a'.repeat(300)}.js`;
    const statSync = fs.statSync;
    // Linux throws this for names over 255 bytes. Windows reports the file as missing.
    jest.spyOn(fs, 'statSync').mockImplementation((target, options) => {
        if (String(target).endsWith(longName)) {
            throw Object.assign(new Error('name too long'), { code: 'ENAMETOOLONG' });
        }
        return statSync(target, options);
    });

    const response = await fetch(`${baseUrl}/${longName}`, { signal: AbortSignal.timeout(5000) });
    expect(response.status).toBe(404);

    const script = await fetch(`${baseUrl}/app.js`);
    expect(script.headers.get('content-encoding')).toBe('gzip');
    expect(await script.text()).toBe('// script\n'.repeat(500));
});
