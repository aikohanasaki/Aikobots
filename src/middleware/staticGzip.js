import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import zlib from 'node:zlib';

const STATIC_GZIP_EXTENSIONS = new Set(['.js', '.css', '.svg', '.json', '.mjs']);
const MAX_STATIC_GZIP_CACHE_ENTRIES = 256;
const MAX_STATIC_GZIP_FILE_BYTES = 16 * 1024 * 1024;
const MAX_STATIC_GZIP_CACHE_BYTES = 32 * 1024 * 1024;
const gzip = util.promisify(zlib.gzip);
let staticGzipCacheBytes = 0;
/** @type {Map<string, { mtimeMs: number, size: number, etag: string, gz: Buffer }>} */
const staticGzipCache = new Map();

function setStaticGzipCacheEntry(filePath, entry) {
    const existing = staticGzipCache.get(filePath);
    if (existing) {
        staticGzipCacheBytes -= existing.gz.length;
        staticGzipCache.delete(filePath);
    }
    if (entry.gz.length > MAX_STATIC_GZIP_CACHE_BYTES / 2) {
        return;
    }
    staticGzipCache.set(filePath, entry);
    staticGzipCacheBytes += entry.gz.length;
    while (staticGzipCache.size > MAX_STATIC_GZIP_CACHE_ENTRIES || staticGzipCacheBytes > MAX_STATIC_GZIP_CACHE_BYTES) {
        const [oldestKey, oldestEntry] = staticGzipCache.entries().next().value;
        staticGzipCache.delete(oldestKey);
        staticGzipCacheBytes -= oldestEntry.gz.length;
    }
}

/**
 * Serves compressible static files from memory, already gzipped. Anything else goes to the next handler.
 * @param {string} publicDirectory Directory that holds the static files
 * @returns {import('express').RequestHandler}
 */
export default function createStaticGzipMiddleware(publicDirectory) {
    const publicRoot = path.resolve(publicDirectory);
    return async function staticGzipMiddleware(request, response, next) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return next();
        }
        if (request.headers.range || !request.acceptsEncodings('gzip')) {
            return next();
        }
        const reqPath = request.path;
        const ext = path.extname(reqPath).toLowerCase();
        if (!STATIC_GZIP_EXTENSIONS.has(ext) || /[\\/]\./.test(reqPath) || reqPath.includes('\0')) {
            return next();
        }
        const filePath = path.resolve(publicRoot, `.${reqPath}`);
        if (!filePath.startsWith(publicRoot + path.sep)) {
            return next();
        }
        let stat;
        try {
            stat = fs.statSync(filePath, { throwIfNoEntry: false });
        } catch {
            // Such as ENAMETOOLONG. Express 4 does not catch async errors, so throwing here would stop the server.
            return next();
        }
        if (!stat || !stat.isFile() || stat.size < 1024 || stat.size > MAX_STATIC_GZIP_FILE_BYTES) {
            return next();
        }

        let entry = staticGzipCache.get(filePath);
        if (entry && entry.mtimeMs === stat.mtimeMs && entry.size === stat.size) {
            staticGzipCache.delete(filePath);
            staticGzipCache.set(filePath, entry);
        } else {
            try {
                const raw = await fs.promises.readFile(filePath);
                const gz = await gzip(raw, { level: 6 });
                const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
                entry = { mtimeMs: stat.mtimeMs, size: stat.size, etag, gz };
                setStaticGzipCacheEntry(filePath, entry);
            } catch {
                return next();
            }
        }

        response.setHeader('Vary', 'Accept-Encoding');
        response.setHeader('ETag', entry.etag);
        response.setHeader('Last-Modified', new Date(entry.mtimeMs).toUTCString());
        response.setHeader('Cache-Control', 'public, max-age=0');
        response.type(ext);

        if (request.fresh) {
            return response.status(304).end();
        }

        response.setHeader('Content-Encoding', 'gzip');
        response.setHeader('Content-Length', String(entry.gz.length));
        if (request.method === 'HEAD') {
            return response.end();
        }
        return response.end(entry.gz);
    };
}
