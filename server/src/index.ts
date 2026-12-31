import { attachRooms } from './rooms.js';
import { AccountStore } from './store.js';
import { closePresenceStreams, handleApiRequest } from './api.js';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const brotliCompressAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT ?? 3001);
const DATA_FILE = process.env.DATA_FILE ?? path.resolve(__dirname, '../data/crown-duel.db');
const store = new AccountStore(DATA_FILE);

// Periodic cleanup of expired sessions and stale 0-game guests (every 6 hours)
const guestPruneTimer = setInterval(() => {
  store.pruneInactiveGuests();
}, 6 * 60 * 60 * 1000);
guestPruneTimer.unref();

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

// Only compress text, WASM, and Rive formats (skip already-compressed .webp, .png, .woff2).
const COMPRESSIBLE_MIME_MAP: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.riv': 'application/octet-stream',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

// Bounded in-memory cache for pre-compressed static assets (zero repeated CPU/disk I/O for 100+ users)
const MAX_CACHE_ENTRIES = 128;
const MAX_COMPRESSIBLE_BYTES = 4 * 1024 * 1024;
type CachedAssetEntry = {
  buf: Buffer;
  mime: string;
  cacheControl: string;
  encoding: 'br' | 'gzip';
};
const compressedStaticCache = new Map<string, CachedAssetEntry>();
const inFlightCompression = new Map<string, Promise<CachedAssetEntry | null>>();

function cacheHeaderFor(normalizedPath: string): string {
  if (normalizedPath.endsWith('/index.html')) {
    return 'no-cache, no-store, must-revalidate';
  }
  if (
    normalizedPath.includes('/assets/') &&
    /\-[A-Za-z0-9_-]{6,}\.(js|css|wasm|riv|webp|woff2|png|svg)$/.test(normalizedPath)
  ) {
    return 'public, max-age=31536000, immutable';
  }
  if (
    normalizedPath.includes('/engine/') ||
    normalizedPath.includes('/fonts/') ||
    normalizedPath.includes('/pieces/') ||
    normalizedPath.includes('/cursors/') ||
    normalizedPath.includes('/assets/')
  ) {
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  return 'public, max-age=300';
}

async function loadCompressedAsset(
  fullPath: string,
  mime: string,
  encoding: 'br' | 'gzip',
): Promise<CachedAssetEntry | null> {
  try {
    const stat = await fs.promises.stat(fullPath);
    if (!stat.isFile() || stat.size < 1024 || stat.size > MAX_COMPRESSIBLE_BYTES) return null;
    const raw = await fs.promises.readFile(fullPath);
    const buf =
      encoding === 'br'
        ? await brotliCompressAsync(raw, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : await gzipAsync(raw, { level: 6 });

    return {
      buf,
      mime,
      cacheControl: cacheHeaderFor(fullPath.replace(/\\/g, '/')),
      encoding,
    };
  } catch {
    return null;
  }
}

function sendCompressedEntry(req: Request, res: Response, entry: CachedAssetEntry) {
  res.setHeader('Content-Type', entry.mime);
  res.setHeader('Content-Encoding', entry.encoding);
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('Cache-Control', entry.cacheControl);
  res.setHeader('Content-Length', String(entry.buf.length));
  if (req.method === 'HEAD') {
    res.status(200).end();
  } else {
    res.status(200).send(entry.buf);
  }
}

function createStaticCompressionMiddleware(distDir: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const accept = String(req.headers['accept-encoding'] ?? '');
    const encoding: 'br' | 'gzip' | null = accept.includes('br')
      ? 'br'
      : accept.includes('gzip')
        ? 'gzip'
        : null;
    if (!encoding) return next();

    const ext = path.extname(req.path).toLowerCase();
    const mime = COMPRESSIBLE_MIME_MAP[ext];
    if (!mime) return next();

    const safeRel = path.posix.normalize(req.path).replace(/^\/+/, '');
    if (safeRel.includes('..')) return next();
    const fullPath = path.resolve(distDir, safeRel);
    if (!fullPath.startsWith(distDir)) return next();

    const cacheKey = `${encoding}:${fullPath}`;
    const cached = compressedStaticCache.get(cacheKey);
    if (cached) {
      sendCompressedEntry(req, res, cached);
      return;
    }

    let pending = inFlightCompression.get(cacheKey);
    if (!pending) {
      pending = loadCompressedAsset(fullPath, mime, encoding)
        .then((entry) => {
          if (entry) {
            if (compressedStaticCache.size >= MAX_CACHE_ENTRIES) {
              const oldest = compressedStaticCache.keys().next().value;
              if (oldest) compressedStaticCache.delete(oldest);
            }
            compressedStaticCache.set(cacheKey, entry);
          }
          return entry;
        })
        .finally(() => {
          inFlightCompression.delete(cacheKey);
        });
      inFlightCompression.set(cacheKey, pending);
    }

    void pending.then((entry) => {
      if (res.headersSent) return;
      if (!entry) {
        next();
        return;
      }
      sendCompressedEntry(req, res, entry);
    });
  };
}

let roomsHandle: ReturnType<typeof attachRooms> | null = null;

app.use('/api', (req, res, next) => {
  return handleApiRequest(req, res, store, () => roomsHandle).then((handled) => {
    if (!handled) next();
  });
});

// Single-origin production hosting with pre-compressed caching + tiered Cache-Control headers
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(createStaticCompressionMiddleware(clientDistDir));
  app.use(
    express.static(clientDistDir, {
      etag: true,
      lastModified: true,
      setHeaders(res, filePath) {
        res.setHeader('Cache-Control', cacheHeaderFor(filePath.replace(/\\/g, '/')));
      },
    }),
  );

  app.get('/{*splat}', (req, res) => {
    const destination = req.get('Sec-Fetch-Dest');
    if (
      (destination && destination !== 'document' && destination !== 'iframe') ||
      !req.get('Accept')?.includes('text/html') ||
      path.extname(req.path) ||
      /^\/(assets|engine|fonts|pieces|cursors)(\/|$)/.test(req.path)
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).type('text').send('Resource not found');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const server = app.listen(PORT, () => {
  console.log(`[arcade-chess] server listening on http://localhost:${PORT}`);
});
roomsHandle = attachRooms(server, store);

// Graceful shutdown on SIGTERM / SIGINT
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[arcade-chess] received ${signal}, draining rooms...`);
  clearInterval(guestPruneTimer);
  try {
    closePresenceStreams();
    await roomsHandle?.close();
    store.close();
  } finally {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  }
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
