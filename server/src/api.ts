import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AttachedRoomsHandle } from './rooms.js';
import type { AccountStore } from './store.js';

const startedAt = Date.now();

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  res.end(payload);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  // Support Express already having parsed req.body
  const maybeExpress = req as IncomingMessage & { body?: unknown };
  if (maybeExpress.body && typeof maybeExpress.body === 'object') {
    return Promise.resolve(maybeExpress.body as Record<string, unknown>);
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      if (raw.length < 24_000) raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(raw || '{}');
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

/**
 * Framework-agnostic HTTP handler for `/api/*` endpoints so both the Express
 * production server and the Vite dev server share one identical code path.
 * Returns `true` if handled, `false` to pass through.
 */
export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  store: AccountStore,
  getRooms: () => AttachedRoomsHandle | null,
): Promise<boolean> {
  const rawUrl = (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? '';
  const url = rawUrl.split('?')[0];
  if (!url.startsWith('/api/')) return false;

  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'GET' && url === '/api/health') {
    const metrics = getRooms()?.getMetrics() ?? {
      activeRooms: 0,
      seatedPlayers: 0,
      spectators: 0,
      queuedPlayers: 0,
    };
    const mem = process.memoryUsage();
    sendJson(res, 200, {
      ok: true,
      service: 'arcade-chess-server',
      version: '3.0',
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      memoryMB: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      registeredAccounts: store.count(),
      ...metrics,
    });
    return true;
  }

  if (method === 'GET' && url === '/api/leaderboard') {
    const metrics = getRooms()?.getMetrics();
    const entries = store.getLeaderboard(30);
    sendJson(res, 200, {
      entries,
      totalPlayers: entries.length,
      onlineNow: (metrics?.seatedPlayers ?? 0) + (metrics?.spectators ?? 0) + (metrics?.queuedPlayers ?? 0),
      updatedAt: Date.now(),
    });
    return true;
  }

  if (method === 'POST' && url === '/api/account/sync') {
    const body = await readJsonBody(req);
    const result = store.syncAccount({
      id: typeof body.id === 'string' ? body.id : undefined,
      secret: typeof body.secret === 'string' ? body.secret : undefined,
      nickname: typeof body.nickname === 'string' ? body.nickname : undefined,
      champion: typeof body.champion === 'number' ? body.champion : undefined,
      level: typeof body.level === 'number' ? body.level : undefined,
      xp: typeof body.xp === 'number' ? body.xp : undefined,
      coins: typeof body.coins === 'number' ? body.coins : undefined,
      gems: typeof body.gems === 'number' ? body.gems : undefined,
      wins: typeof body.wins === 'number' ? body.wins : undefined,
      winStreak: typeof body.winStreak === 'number' ? body.winStreak : undefined,
      ownedIds: Array.isArray(body.ownedIds) ? (body.ownedIds as string[]) : undefined,
    });
    sendJson(res, 200, result);
    return true;
  }

  if (method === 'POST' && url === '/api/account/match') {
    const body = await readJsonBody(req);
    const id = typeof body.id === 'string' ? body.id : '';
    const secret = typeof body.secret === 'string' ? body.secret : '';
    const outcome =
      body.outcome === 'win' || body.outcome === 'loss' || body.outcome === 'draw'
        ? body.outcome
        : null;
    const difficulty =
      body.difficulty === 'Easy' || body.difficulty === 'Medium' || body.difficulty === 'Hard'
        ? body.difficulty
        : 'Medium';
    if (!id || !secret || !outcome) {
      sendJson(res, 400, { ok: false, error: 'Invalid match payload' });
      return true;
    }
    const account = store.recordSoloMatch(id, secret, outcome, difficulty);
    if (!account) {
      sendJson(res, 404, { ok: false, error: 'Account not found' });
      return true;
    }
    sendJson(res, 200, { ok: true, account });
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' });
  return true;
}
