import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthCapabilities, MatchOptions } from '@arcade-chess/shared';
import {
  BILLING_ENABLED,
  buildClearSessionCookie,
  buildSessionCookie,
  getClientIp,
  getSessionTokenFromHeader,
  hashPassword,
  IpRateLimiter,
  isOriginAllowed,
  isSecureRequest,
  validateEmail,
  validatePassword,
  validateUsername,
  verifyPassword,
} from './auth.js';
import { PresenceHub } from './presence.js';
import type { AttachedRoomsHandle } from './rooms.js';
import type { AccountStore } from './store.js';

const startedAt = Date.now();
const presenceHub = new PresenceHub();
const authLimiter = new IpRateLimiter(12, 60_000);
const guestLimiter = new IpRateLimiter(30, 60_000);
const actionLimiter = new IpRateLimiter(30, 60_000);

function capabilitiesFor(kind: 'guest' | 'registered' | null): AuthCapabilities {
  return {
    billingEnabled: BILLING_ENABLED,
    isGuest: kind !== 'registered',
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown, cookie?: string) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  if (cookie) {
    res.setHeader('Set-Cookie', cookie);
  }
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  res.end(payload);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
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
  const isMutation = method !== 'GET' && method !== 'HEAD';

  if (isMutation && !isOriginAllowed(req)) {
    sendJson(res, 403, { ok: false, error: 'Cross-origin request rejected' });
    return true;
  }

  const rawToken = getSessionTokenFromHeader(req.headers.cookie);
  const secure = isSecureRequest(req);
  const ip = getClientIp(req);
  const userAgent = String(req.headers['user-agent'] ?? '');

  // ---- Health ----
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
      version: '4.0',
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      memoryMB: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      totalAccounts: store.count(),
      registeredAccounts: store.countRegistered(),
      billingEnabled: BILLING_ENABLED,
      ...metrics,
    });
    return true;
  }

  // ---- Auth: Current Session ----
  if (method === 'GET' && url === '/api/auth/me') {
    const account = store.resolveSession(rawToken);
    sendJson(res, 200, {
      authenticated: Boolean(account),
      account,
      capabilities: capabilitiesFor(account?.kind ?? null),
    });
    return true;
  }

  // ---- Auth: Guest Mint (zero-friction public entry) ----
  if (method === 'POST' && url === '/api/auth/guest') {
    const existing = store.resolveSession(rawToken);
    if (existing) {
      sendJson(res, 200, {
        ok: true,
        account: existing,
        capabilities: capabilitiesFor(existing.kind),
      });
      return true;
    }
    if (!guestLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many guest sessions created. Please wait a moment.' });
      return true;
    }
    const body = await readJsonBody(req);
    const { account, sessionToken } = store.createGuest({
      nickname: typeof body.nickname === 'string' ? body.nickname : undefined,
      champion: typeof body.champion === 'number' ? body.champion : undefined,
      userAgent,
    });
    sendJson(
      res,
      200,
      { ok: true, account, capabilities: capabilitiesFor(account.kind) },
      buildSessionCookie(sessionToken, secure),
    );
    return true;
  }

  // ---- Auth: Register (and seamlessly upgrade active Guest in-place) ----
  if (method === 'POST' && url === '/api/auth/register') {
    if (!authLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many attempts. Please wait a minute and try again.' });
      return true;
    }
    const body = await readJsonBody(req);
    const username = validateUsername(body.username);
    if (!username) {
      sendJson(res, 400, {
        ok: false,
        error: 'Username must be 3–18 letters, numbers, or underscores.',
      });
      return true;
    }
    const email = validateEmail(body.email);
    if (!email) {
      sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
      return true;
    }
    const password = validatePassword(body.password);
    if (!password) {
      sendJson(res, 400, { ok: false, error: 'Password must be at least 8 characters.' });
      return true;
    }

    const current = store.resolveSession(rawToken);
    const guestUserId = current?.kind === 'guest' ? current.id : null;
    const passwordHash = await hashPassword(password);

    const registered = store.registerAccount({
      username,
      email,
      passwordHash,
      displayName: typeof body.displayName === 'string' ? body.displayName : username,
      champion: typeof body.champion === 'number' ? body.champion : current?.champion,
      guestUserId,
      oldSessionToken: rawToken,
      userAgent,
    });

    if (!registered.ok) {
      sendJson(res, registered.status, { ok: false, error: registered.error });
      return true;
    }

    sendJson(
      res,
      201,
      {
        ok: true,
        account: registered.account,
        upgradedGuest: registered.upgradedGuest,
        capabilities: capabilitiesFor(registered.account.kind),
      },
      buildSessionCookie(registered.sessionToken, secure),
    );
    return true;
  }

  // ---- Auth: Login ----
  if (method === 'POST' && url === '/api/auth/login') {
    if (!authLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many login attempts. Please wait a minute.' });
      return true;
    }
    const body = await readJsonBody(req);
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!identifier || !password) {
      sendJson(res, 400, { ok: false, error: 'Enter your email or username and password.' });
      return true;
    }

    const identity = store.lookupPasswordIdentity(identifier);
    const valid = await verifyPassword(password, identity?.passwordHash ?? null);
    if (!identity || !valid) {
      sendJson(res, 401, { ok: false, error: 'Invalid username/email or password.' });
      return true;
    }

    if (rawToken) store.logoutSession(rawToken);
    const { account, sessionToken } = store.createSession(identity.userId, userAgent);
    sendJson(
      res,
      200,
      { ok: true, account, capabilities: capabilitiesFor(account.kind) },
      buildSessionCookie(sessionToken, secure),
    );
    return true;
  }

  // ---- Auth: Logout ----
  if (method === 'POST' && url === '/api/auth/logout') {
    store.logoutSession(rawToken);
    sendJson(res, 200, { ok: true }, buildClearSessionCookie(secure));
    return true;
  }

  // ---- Auth: Update Profile (displayName & champion only — no client currency/Elo edits!) ----
  if ((method === 'PATCH' || method === 'POST') && url === '/api/auth/profile') {
    const account = store.resolveSession(rawToken);
    if (!account) {
      sendJson(res, 401, { ok: false, error: 'Sign in or start a guest session first.' });
      return true;
    }
    const body = await readJsonBody(req);
    const updated = store.updateProfile(account.id, {
      nickname: typeof body.nickname === 'string' ? body.nickname : undefined,
      champion: typeof body.champion === 'number' ? body.champion : undefined,
    });
    if (!updated) {
      sendJson(res, 404, { ok: false, error: 'Account not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, account: updated, capabilities: capabilitiesFor(updated.kind) });
    return true;
  }

  // ---- Leaderboard (Public podium = Registered only; viewerRank private for self) ----
  if (method === 'GET' && url === '/api/leaderboard') {
    const viewer = store.resolveSession(rawToken);
    const metrics = getRooms()?.getMetrics();
    const qStr = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
    const params = new URLSearchParams(qStr);
    const rawPool = params.get('pool');
    const pool: 'pvp' | 'bullet' | 'blitz' | 'series' =
      rawPool === 'bullet' || rawPool === 'blitz' || rawPool === 'series' ? rawPool : 'pvp';
    const { entries, viewerRank } = store.getLeaderboard(30, viewer?.id, pool);
    sendJson(res, 200, {
      entries,
      viewerRank,
      pool,
      totalPlayers: entries.length,
      onlineNow:
        (metrics?.seatedPlayers ?? 0) + (metrics?.spectators ?? 0) + (metrics?.queuedPlayers ?? 0),
      updatedAt: Date.now(),
    });
    return true;
  }

  // ---- Match History & Server-Saved Cross-Device Replays ----
  if (method === 'GET' && url === '/api/matches/me') {
    const account = store.resolveSession(rawToken);
    if (!account) {
      sendJson(res, 401, { ok: false, error: 'Not authenticated' });
      return true;
    }
    sendJson(res, 200, { ok: true, matches: store.getRecentMatches(account.id, 20) });
    return true;
  }

  if (method === 'GET' && url.startsWith('/api/matches/') && url !== '/api/matches/me') {
    const account = store.resolveSession(rawToken);
    if (!account) {
      sendJson(res, 401, { ok: false, error: 'Not authenticated' });
      return true;
    }
    const matchId = decodeURIComponent(url.slice('/api/matches/'.length));
    const replay = store.getMatchReplay(matchId, account.id);
    if (!replay) {
      sendJson(res, 404, { ok: false, error: 'Replay not found' });
      return true;
    }
    sendJson(res, 200, { ok: true, replay });
    return true;
  }

  // ---- Bot Practice Match (Isolated bot pool + XP + daily-capped diamonds; NEVER alters PvP Elo) ----
  if (method === 'POST' && url === '/api/matches/bot') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Slow down — too many match reports.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account) {
      sendJson(res, 401, { ok: false, error: 'Not authenticated' });
      return true;
    }
    const body = await readJsonBody(req);
    const outcome =
      body.outcome === 'win' || body.outcome === 'loss' || body.outcome === 'draw'
        ? body.outcome
        : null;
    const difficulty =
      body.difficulty === 'Easy' ||
      body.difficulty === 'Medium' ||
      body.difficulty === 'Hard' ||
      body.difficulty === 'Master' ||
      body.difficulty === 'Grandmaster'
        ? body.difficulty
        : 'Medium';
    if (!outcome) {
      sendJson(res, 400, { ok: false, error: 'Invalid match outcome' });
      return true;
    }
    const result = store.recordBotMatch(account.id, outcome, difficulty);
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'Account not found' });
      return true;
    }
    sendJson(res, 200, { ok: true, ...result });
    return true;
  }

  // ---- Server-Authoritative Shop Purchase ----
  if (method === 'POST' && url === '/api/shop/purchase') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account) {
      sendJson(res, 401, { ok: false, error: 'Not authenticated' });
      return true;
    }
    const body = await readJsonBody(req);
    const sku = typeof body.sku === 'string' ? body.sku.trim() : '';
    if (!sku) {
      sendJson(res, 400, { ok: false, error: 'Missing item SKU.' });
      return true;
    }
    const result = store.purchaseShopItem(account.id, sku);
    if (!result.ok) {
      sendJson(res, result.status, { ok: false, error: result.error });
      return true;
    }
    sendJson(res, 200, { ok: true, account: result.account });
    return true;
  }

  // ---- Server-Authoritative Quest Claim ----
  if (method === 'POST' && url === '/api/quests/claim') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account) {
      sendJson(res, 401, { ok: false, error: 'Not authenticated' });
      return true;
    }
    const body = await readJsonBody(req);
    const questId = typeof body.questId === 'string' ? body.questId.trim() : '';
    const dateKey = typeof body.dateKey === 'string' ? body.dateKey.trim() : '';
    const result = store.claimQuest(account.id, questId, dateKey);
    if (!result.ok) {
      sendJson(res, result.status, { ok: false, error: result.error });
      return true;
    }
    sendJson(res, 200, { ok: true, account: result.account });
    return true;
  }

  // ---- Lightweight Presence Heartbeat (zero DB writes for counts) ----
  if (method === 'GET' && url === '/api/presence') {
    const account = store.resolveSession(rawToken);
    const qStr = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
    const params = new URLSearchParams(qStr);
    const vid = (params.get('vid') ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    const visitorKey = account?.id ? `u:${account.id}` : vid ? `v:${vid}` : `ip:${ip}`;
    presenceHub.touch(visitorKey, account?.id ?? null);

    const roomsHandle = getRooms();
    const metrics = roomsHandle?.getMetrics() ?? {
      activeRooms: 0,
      seatedPlayers: 0,
      spectators: 0,
      queuedPlayers: 0,
    };
    const summary = presenceHub.getOnlineSummary(metrics);
    const isRegistered = account?.kind === 'registered';
    const pendingFriendRequests = isRegistered
      ? store.countPendingFriendRequests(account.id)
      : 0;
    const incomingChallenges = isRegistered
      ? presenceHub.getIncomingChallenges(account.id, (code) =>
          Boolean(roomsHandle?.hasWaitingRoom(code)),
        )
      : [];

    sendJson(res, 200, {
      ...summary,
      pendingFriendRequests,
      incomingChallenges,
      updatedAt: Date.now(),
    });
    return true;
  }

  // ---- On-Demand Live Matches List (Spectate) ----
  if (method === 'GET' && url === '/api/rooms/live') {
    const roomsHandle = getRooms();
    sendJson(res, 200, {
      ok: true,
      rooms: roomsHandle?.listLiveRooms() ?? [],
      updatedAt: Date.now(),
    });
    return true;
  }

  // ---- Search Registered Players (by @username or nickname) ----
  if (method === 'GET' && url === '/api/users/search') {
    const account = store.resolveSession(rawToken);
    const qStr = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
    const params = new URLSearchParams(qStr);
    const query = (params.get('q') ?? '').trim();
    const limit = Math.min(20, Math.max(1, Number(params.get('limit') || 10) || 10));
    const roomsHandle = getRooms();
    const players = store.searchPlayers(
      query,
      account?.id ?? null,
      (userId) => {
        const activeRoomCode = roomsHandle?.getActiveRoomForUser(userId) ?? null;
        if (activeRoomCode) return { status: 'in-match', activeRoomCode };
        if (presenceHub.isUserOnline(userId)) return { status: 'online', activeRoomCode: null };
        return { status: 'offline', activeRoomCode: null };
      },
      limit,
    );
    sendJson(res, 200, { ok: true, players });
    return true;
  }

  // ---- View Public Player Profile & Achievements (by userId or @username) ----
  if (method === 'GET' && url.startsWith('/api/users/') && url !== '/api/users/search') {
    const account = store.resolveSession(rawToken);
    const identifier = decodeURIComponent(url.slice('/api/users/'.length));
    const roomsHandle = getRooms();
    const profile = store.getPublicPlayerProfile(identifier, account?.id ?? null, (userId) => {
      const activeRoomCode = roomsHandle?.getActiveRoomForUser(userId) ?? null;
      if (activeRoomCode) return { status: 'in-match', activeRoomCode };
      if (presenceHub.isUserOnline(userId)) return { status: 'online', activeRoomCode: null };
      return { status: 'offline', activeRoomCode: null };
    });
    if (!profile) {
      sendJson(res, 404, { ok: false, error: 'Player profile not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, profile });
    return true;
  }

  // ---- Friends List + Live Status ----
  if (method === 'GET' && url === '/api/friends') {
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 200, { ok: true, friends: [], incoming: [], outgoing: [] });
      return true;
    }
    const roomsHandle = getRooms();
    const overview = store.getFriendsOverview(account.id, (friendId) => {
      const activeRoomCode = roomsHandle?.getActiveRoomForUser(friendId) ?? null;
      if (activeRoomCode) return { status: 'in-match', activeRoomCode };
      if (presenceHub.isUserOnline(friendId)) return { status: 'online', activeRoomCode: null };
      return { status: 'offline', activeRoomCode: null };
    });
    sendJson(res, 200, { ok: true, ...overview });
    return true;
  }

  // ---- Send Friend Request (by userId or @username) ----
  if (method === 'POST' && url === '/api/friends/request') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a moment.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Create a free account to add friends.' });
      return true;
    }
    const body = await readJsonBody(req);
    const result = store.sendFriendRequest(account.id, {
      userId: typeof body.userId === 'string' ? body.userId.trim() : undefined,
      username: typeof body.username === 'string' ? body.username.trim() : undefined,
    });
    if (!result.ok) {
      sendJson(res, result.status, { ok: false, error: result.error });
      return true;
    }
    sendJson(res, 200, { ok: true, status: result.status, targetId: result.targetId });
    return true;
  }

  // ---- Accept or Decline Incoming Friend Request ----
  if (method === 'POST' && url === '/api/friends/respond') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Not authenticated.' });
      return true;
    }
    const body = await readJsonBody(req);
    const requesterId = typeof body.requesterId === 'string' ? body.requesterId.trim() : '';
    const accept = body.accept === true;
    if (!requesterId) {
      sendJson(res, 400, { ok: false, error: 'Missing requesterId.' });
      return true;
    }
    const resObj = store.respondFriendRequest(account.id, requesterId, accept);
    if (!resObj.ok) {
      sendJson(res, resObj.status ?? 400, { ok: false, error: resObj.error });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  // ---- Remove Friend / Cancel Outgoing Request ----
  if (method === 'POST' && url === '/api/friends/remove') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Not authenticated.' });
      return true;
    }
    const body = await readJsonBody(req);
    const otherId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!otherId) {
      sendJson(res, 400, { ok: false, error: 'Missing userId.' });
      return true;
    }
    store.removeFriend(account.id, otherId);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // ---- Real-Time Challenge Invite Stream (SSE) ----
  if (method === 'GET' && url === '/api/challenges/stream') {
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Sign in with a free account for live invites.' });
      return true;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const subscribed = presenceHub.subscribeUser(account.id, res);
    if (!subscribed) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: 'Stream capacity reached' })}\n\n`);
      res.end();
      return true;
    }

    const roomsHandle = getRooms();
    const initial = presenceHub.getIncomingChallenges(
      account.id,
      roomsHandle ? (code) => roomsHandle.hasWaitingRoom(code) : undefined,
    );
    res.write(`event: challenges\ndata: ${JSON.stringify({ challenges: initial })}\n\n`);

    const keepAlive = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(keepAlive);
        presenceHub.unsubscribeUser(account.id, res);
        return;
      }
      presenceHub.touch(`sse_${account.id}`, account.id);
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        presenceHub.unsubscribeUser(account.id, res);
      }
    }, 25_000);
    keepAlive.unref();

    const cleanup = () => {
      clearInterval(keepAlive);
      presenceHub.unsubscribeUser(account.id, res);
    };
    req.on('close', cleanup);
    req.on('aborted', cleanup);
    return true;
  }

  // ---- Direct Friend Challenge (uses challenger's waiting room) ----
  if (method === 'POST' && url === '/api/challenges') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many challenges sent. Please wait.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Sign in with a free account to challenge friends.' });
      return true;
    }
    const body = await readJsonBody(req);
    const toUserId = typeof body.toUserId === 'string' ? body.toUserId.trim() : '';
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';
    const rawOpts = body.options as Partial<MatchOptions> | undefined;

    if (!toUserId || !roomCode) {
      sendJson(res, 400, { ok: false, error: 'Missing friend or room code.' });
      return true;
    }
    if (!store.areFriends(account.id, toUserId)) {
      sendJson(res, 403, { ok: false, error: 'You can only send direct challenges to accepted friends.' });
      return true;
    }
    const roomsHandle = getRooms();
    if (roomsHandle && !roomsHandle.hasOpenRoomOwnedBy(roomCode, account.id)) {
      sendJson(res, 409, { ok: false, error: 'Open a waiting room first before inviting a friend.' });
      return true;
    }

    const seconds =
      rawOpts && [0, 60, 180, 300, 600].includes(Number(rawOpts.seconds))
        ? (Number(rawOpts.seconds) as MatchOptions['seconds'])
        : 300;
    const increment =
      rawOpts && [2, 3, 5].includes(Number(rawOpts.increment))
        ? (Number(rawOpts.increment) as MatchOptions['increment'])
        : 0;
    const options: MatchOptions = {
      mode: 'friend',
      seconds,
      increment: seconds > 0 ? increment : 0,
      series: Boolean(rawOpts?.series),
      escalating: Boolean(rawOpts?.series && rawOpts?.escalating),
      rated: Boolean(rawOpts?.rated),
      difficulty: 'Medium',
    };

    const challenge = presenceHub.createChallenge({
      fromUserId: account.id,
      fromUsername: account.username,
      fromNickname: account.nickname,
      fromChampion: account.champion,
      fromRating: account.rating,
      toUserId,
      roomCode,
      options,
    });
    sendJson(res, 200, { ok: true, challenge });
    return true;
  }

  // ---- Accept or Decline Direct Challenge ----
  if (method === 'POST' && url === '/api/challenges/respond') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Not authenticated.' });
      return true;
    }
    const body = await readJsonBody(req);
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const accept = body.accept === true;
    if (!challengeId) {
      sendJson(res, 400, { ok: false, error: 'Missing challengeId.' });
      return true;
    }
    const challenge = presenceHub.consumeChallenge(challengeId, account.id);
    if (!challenge) {
      sendJson(res, 404, { ok: false, error: 'Challenge expired or already handled.' });
      return true;
    }
    if (!accept) {
      presenceHub.notifyChallengeDeclined(challenge, account.nickname);
      sendJson(res, 200, { ok: true });
      return true;
    }
    const roomsHandle = getRooms();
    if (roomsHandle && !roomsHandle.hasWaitingRoom(challenge.roomCode)) {
      sendJson(res, 410, { ok: false, error: 'The challenger closed the room.' });
      return true;
    }
    sendJson(res, 200, { ok: true, challenge });
    return true;
  }

  // ---- Cancel Pending Challenges for a Waiting Room ----
  if (method === 'POST' && url === '/api/challenges/cancel') {
    if (!actionLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests.' });
      return true;
    }
    const account = store.resolveSession(rawToken);
    if (!account || account.kind !== 'registered') {
      sendJson(res, 403, { ok: false, error: 'Not authenticated.' });
      return true;
    }
    const body = await readJsonBody(req);
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';
    if (!roomCode) {
      sendJson(res, 400, { ok: false, error: 'Missing roomCode.' });
      return true;
    }
    const removed = presenceHub.cancelChallengesForRoom(roomCode, account.id);
    sendJson(res, 200, { ok: true, removed });
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' });
  return true;
}
