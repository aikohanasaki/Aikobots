import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { loadDb, readRawJsonlFromSqlite, setMessages, withScopedSqliteConnections } from '../src/sqlite-manager.js';

describe('scoped SQLite connections', () => {
    let root;
    let filePath;

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'aikobots-sqlite-scope-'));
        filePath = path.join(root, 'chat.sqlite');
    });

    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it('shares one connection inside the scope and closes it afterwards', async () => {
        let first;
        await withScopedSqliteConnections(async () => {
            first = await loadDb(filePath);
            first.close();
            expect(await loadDb(filePath)).toBe(first);
        });
        expect(first.database.open).toBe(false);
    });

    it('lets work that outlives the scope close its own connection', async () => {
        let late;
        await withScopedSqliteConnections(async () => {
            late = new Promise(resolve => setTimeout(resolve, 20)).then(() => loadDb(filePath));
        });
        const db = await late;
        db.close();
        expect(db.database.open).toBe(false);
    });

    it('upgrades an older chat copied over a file that was already opened', async () => {
        const oldPath = path.join(root, 'old.sqlite');
        const old = new Database(oldPath);
        old.exec(`
            CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, order_index REAL, content TEXT);
            INSERT INTO messages (order_index, content) VALUES (0, '{}');
        `);
        old.close();
        (await loadDb(filePath)).close();

        fs.copyFileSync(oldPath, filePath);
        const db = await loadDb(filePath);
        const columns = db.database.pragma('table_info(messages)').map(column => column.name);
        db.close();
        expect(columns).toContain('message_uuid');
    });

    it('leaves storage details out of raw backups', async () => {
        const db = await loadDb(filePath);
        setMessages(db, [{ user_name: 'User', chat_metadata: {}, chat_storage: { mode: 'x' } }, { name: 'A', mes: 'says "chat_storage"' }]);
        db.close();
        const [header, message] = readRawJsonlFromSqlite(filePath).split('\n').map(line => JSON.parse(line));
        expect(header).not.toHaveProperty('chat_storage');
        expect(header.user_name).toBe('User');
        expect(message.mes).toBe('says "chat_storage"');
    });
});
