import { attachRooms } from './rooms.js';
import { AccountStore } from './store.js';
import { handleApiRequest } from './api.js';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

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

const MIME_MAP: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

// Bounded in-memory cache for pre-compressed static assets (zero repeated CPU/disk I/O for 100+ users)
const MAX_CACHE_ENTRIES = 128;
const compressedStaticCache = new Map<
  string,
  { buf: Buffer; mime: string; cacheControl: string; encoding: 'br' | 'gzip' }
>();

function cacheHeaderFor(normalizedPath: string): string {
  if (normalizedPath.endsWith('/index.html')) {
    return 'no-cache, no-store, must-revalidate';
  }
  if (
    normalizedPath.includes('/assets/') &&
    /\-[A-Za-z0-9_-]{6,}\.(js|css)$/.test(normalizedPath)
  ) {
    return 'public, max-age=31536000, immutable';
  }
  if (
    normalizedPath.includes('/fonts/') ||
    normalizedPath.includes('/pieces/') ||
    normalizedPath.includes('/cursors/') ||
    normalizedPath.includes('/assets/')
  ) {
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  return 'public, max-age=300';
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
    const mime = MIME_MAP[ext];
    if (!mime) return next();

    const safeRel = path.posix.normalize(req.path).replace(/^\/+/, '');
    if (safeRel.includes('..')) return next();
    const fullPath = path.resolve(distDir, safeRel);
    if (!fullPath.startsWith(distDir)) return next();

    const cacheKey = `${encoding}:${fullPath}`;
    let entry = compressedStaticCache.get(cacheKey);
    if (!entry) {
      if (!fs.existsSync(fullPath)) return next();
      const stat = fs.statSync(fullPath);
      if (!stat.isFile() || stat.size < 1024 || stat.size > 2 * 1024 * 1024) return next();
      const raw = fs.readFileSync(fullPath);
      const buf =
        encoding === 'br'
          ? zlib.brotliCompressSync(raw, {
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
            })
          : zlib.gzipSync(raw, { level: 6 });

      if (compressedStaticCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = compressedStaticCache.keys().next().value;
        if (oldest) compressedStaticCache.delete(oldest);
      }
      entry = {
        buf,
        mime,
        cacheControl: cacheHeaderFor(fullPath.replace(/\\/g, '/')),
        encoding,
      };
      compressedStaticCache.set(cacheKey, entry);
    }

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
  };
}

let roomsHandle: ReturnType<typeof attachRooms> | null = null;

app.use('/api', (req, res, next) => {
  void handleApiRequest(req, res, store, () => roomsHandle).then((handled) => {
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

  app.get('/{*splat}', (_req, res) => {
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
    await roomsHandle?.close();
    store.close();
  } finally {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  }
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
