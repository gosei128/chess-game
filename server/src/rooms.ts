import { randomBytes, randomInt } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Chess } from 'chess.js';
import { Server, type Socket } from 'socket.io';
import {
  DEFAULT_RATING,
  getRoundSeconds,
  getSeatColor,
  isOpenRatedSeries,
  isOpenRatedSingle,
  timeoutResult,
  QUICK_CALLOUTS,
  type ActionAck,
  type GameResult,
  type LiveRoomSummary,
  type MatchOptions,
  type QueueStatus,
  type RoomMove,
  type RoomState,
  type Seat,
  type UserKind,
} from '@arcade-chess/shared';
import { getSessionTokenFromHeader } from './auth.js';
import type { AccountStore } from './store.js';

const GRACE_MS = 45_000;
const MAX_LAG_COMP_MS = 150;
const MAX_ACTIVE_ROOMS = 200;
const IDLE_WAITING_TTL_MS = 15 * 60_000;
const IDLE_FINISHED_TTL_MS = 10 * 60_000;
const IDLE_ACTIVE_TTL_MS = 30 * 60_000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface RoomMetrics {
  activeRooms: number;
  seatedPlayers: number;
  spectators: number;
  queuedPlayers: number;
}

export interface AttachedRoomsHandle {
  io: Server;
  getMetrics: () => RoomMetrics;
  listLiveRooms: () => LiveRoomSummary[];
  getActiveRoomForUser: (userId: string) => string | null;
  hasOpenRoomOwnedBy: (code: string, userId: string) => boolean;
  hasWaitingRoom: (code: string) => boolean;
  close: () => Promise<void>;
}

class SlidingWindowLimiter {
  private hits: number[] = [];
  constructor(
    private readonly maxHits: number,
    private readonly windowMs: number,
  ) {}

  allow(now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    while (this.hits.length > 0 && this.hits[0] <= cutoff) {
      this.hits.shift();
    }
    if (this.hits.length >= this.maxHits) return false;
    this.hits.push(now);
    return true;
  }
}

export class Duel {
  game = new Chess();
  state: RoomState;
  seriesPlies = 0;
  pool: 'bullet' | 'blitz' | 'series' | 'friend';
  lastTick = Date.now();
  private chargedThisTurn = 0;
  lastActivity = Date.now();
  disconnected = new Set<Seat>();
  seatSockets: Partial<Record<Seat, string>> = {};
  spectatorIds = new Set<string>();
  resumeTokens: [string, string] = [
    randomBytes(16).toString('hex'),
    randomBytes(16).toString('hex'),
  ];
  closeTimers: Partial<Record<Seat, ReturnType<typeof setTimeout>>> = {};
  private deadlines: Partial<Record<Seat, number>> = {};

  constructor(
    code: string,
    name: string,
    options: MatchOptions,
    champion: number,
    playerId?: string,
    rating?: number,
    playerKind: UserKind = 'guest',
    pool: 'bullet' | 'blitz' | 'series' | 'friend' = 'friend',
  ) {
    this.pool = pool;
    const rated = options.rated === true;
    const ms = getRoundSeconds(options, 1) * 1000;
    this.state = {
      code,
      names: [name],
      champions: [champion],
      playerIds: [playerId ?? ''],
      playerKinds: [playerKind],
      ratings: [rating ?? DEFAULT_RATING],
      rated,
      matchId: 1,
      options: { ...options, rated },
      moves: [],
      round: 1,
      wins: [0, 0],
      clocks: [ms, ms],
      result: null,
      drawOffer: null,
      ready: [false, false],
      away: null,
      spectators: 0,
      seq: 0,
      serverTime: Date.now(),
    };
  }

  onFinished?: (result: GameResult) => void;

  color(seat: Seat) {
    return getSeatColor(this.state.round, seat, this.state.options.playerColor ?? 'w');
  }

  touch() {
    this.lastActivity = Date.now();
  }

  finish(result: GameResult) {
    const s = this.state;
    if (s.result) return;
    s.result = result;
    if (s.options.series) this.seriesPlies += s.moves.length;
    s.drawOffer = null;
    delete s.drawOfferId;
    delete s.drawDeclined;
    this.touch();
    if (result.winner !== 'draw') {
      const winner = result.winner === this.color(0) ? 0 : 1;
      if (s.options.series && result.reason !== 'forfeit') s.firstWinner ??= winner;
      s.wins[winner] = result.reason === 'forfeit' && s.options.series ? 2 : s.wins[winner] + 1;
    }
    this.onFinished?.(result);
  }

  forfeit(leaver: Seat): boolean {
    const s = this.state;
    if (!isOpenRatedSeries(s) && !isOpenRatedSingle(s)) return false;
    // A finished round has its own history, rewards and idempotency key.
    // Record a between-round departure separately without replaying that game.
    if (s.result) this.startNextGame();
    this.clearAllTimers();
    s.away = null;
    delete s.forfeitAt;
    this.finish({ winner: this.color(leaver === 0 ? 1 : 0), reason: 'forfeit' });
    return true;
  }

  tick() {
    const s = this.state;
    const now = Date.now();
    const elapsed = Math.max(0, now - this.lastTick);
    this.lastTick = now;
    const roundSec = getRoundSeconds(s.options, s.round);
    if (s.away !== null || !roundSec || !s.moves.length || s.result) return false;
    const active = this.game.turn() === 'w' ? 0 : 1;
    this.chargedThisTurn += elapsed;
    s.clocks[active] = Math.max(0, s.clocks[active] - elapsed);
    if (s.clocks[active]) return false;
    this.finish(timeoutResult(this.game, this.game.turn()));
    return true;
  }

  move(seat: Seat, data: RoomMove): { ok: boolean; reason?: string } {
    if (this.state.result) return { ok: false, reason: 'game-ended' };
    if (!data || typeof data !== 'object') return { ok: false, reason: 'invalid-payload' };
    if (
      typeof data.expectedPly === 'number' &&
      data.expectedPly !== this.state.moves.length
    ) {
      return { ok: false, reason: 'stale-ply' };
    }
    if (this.game.turn() !== this.color(seat)) return { ok: false, reason: 'not-your-turn' };

    const activeIdx = this.game.turn() === 'w' ? 0 : 1;
    const roundSec = getRoundSeconds(this.state.options, this.state.round);
    const clockBeforeMove = this.state.clocks[activeIdx];

    const { from, to, promotion } = data;
    try {
      const move = this.game.move({ from, to, promotion });
      this.state.moves.push({
        from: move.from,
        to: move.to,
        promotion: move.promotion as RoomMove['promotion'],
      });
    } catch {
      return { ok: false, reason: 'illegal-move' };
    }

    // Fair bounded lag compensation (<= 150ms) + Fischer increment on timed games
    if (roundSec > 0) {
      const lag = typeof data.clientLagMs === 'number' && Number.isFinite(data.clientLagMs)
        ? Math.max(0, Math.round(data.clientLagMs)) : 0;
      const refund = Math.min(this.chargedThisTurn, MAX_LAG_COMP_MS, lag);
      this.state.clocks[activeIdx] = clockBeforeMove + refund + (this.state.options.increment ?? 0) * 1000;
      this.chargedThisTurn = 0;
    }

    this.touch();
    this.state.drawOffer = null;
    delete this.state.drawOfferId;
    delete this.state.drawDeclined;
    if (this.game.isCheckmate()) this.finish({ winner: this.color(seat), reason: 'checkmate' });
    else if (this.game.isDraw())
      this.finish({
        winner: 'draw',
        reason: this.game.isStalemate()
          ? 'stalemate'
          : this.game.isThreefoldRepetition()
            ? 'threefold'
            : this.game.isInsufficientMaterial()
              ? 'insufficient'
              : 'fifty-move',
      });
    return { ok: true };
  }

  handleDraw(seat: Seat, action: string, offerId?: number) {
    const s = this.state;
    // Older clients send "draw" for both actions and "decline" to withdraw.
    // New clients identify the exact offer they saw, even after a racing move.
    if (action === 'offer-draw' || (action === 'draw' && s.drawOffer === null)) {
      if (s.drawOffer !== null) return false;
      s.drawOffer = seat;
      s.drawOfferId = (s.seq ?? 0) + 1;
      delete s.drawDeclined;
      return true;
    }
    if (s.drawOffer === null || s.drawOfferId === undefined) return false;
    if (offerId !== s.drawOfferId && !(offerId === undefined && (action === 'draw' || action === 'decline'))) {
      return false;
    }
    if (action === 'draw' || action === 'accept-draw') {
      if (s.drawOffer === seat) return false;
      this.finish({ winner: 'draw', reason: 'draw-agreement' });
      return true;
    }
    if (action === 'withdraw-draw' && s.drawOffer !== seat) return false;
    if (action === 'decline' && s.drawOffer !== seat) {
      s.drawDeclined = { offerId: s.drawOfferId, by: seat };
    }
    s.drawOffer = null;
    delete s.drawOfferId;
    return true;
  }

  advance(seat: Seat) {
    const s = this.state;
    if (s.result?.reason === 'forfeit') return;
    s.ready[seat] = true;
    this.touch();
    if (s.ready.every(Boolean)) this.startNextGame();
  }

  private startNextGame() {
    const s = this.state;
    if (!s.options.series || s.wins.includes(2)) {
      s.wins = [0, 0];
      delete s.firstWinner;
      s.round = 1;
      this.seriesPlies = 0;
    } else s.round++;
    s.matchId++;
    this.game.reset();
    this.chargedThisTurn = 0;
    s.clocks.fill(getRoundSeconds(s.options, s.round) * 1000);
    s.moves = [];
    s.result = null;
    s.ratingDeltas = null;
    s.ready.fill(false);
  }

  clearCloseTimer(seat: Seat) {
    delete this.deadlines[seat];
    const t = this.closeTimers[seat];
    if (t) {
      clearTimeout(t);
      delete this.closeTimers[seat];
    }
  }

  pauseForReconnect(seat: Seat, graceMs: number, close: () => void) {
    this.clearCloseTimer(seat);
    this.touch();
    this.state.away = seat;
    if (isOpenRatedSeries(this.state) || isOpenRatedSingle(this.state)) {
      this.deadlines[seat] = Date.now() + graceMs;
      this.state.forfeitAt = this.deadlines[seat];
    }
    this.closeTimers[seat] = setTimeout(close, graceMs);
    this.closeTimers[seat]?.unref();
  }

  resumeSeat(seat: Seat) {
    if (this.state.away !== null) this.lastTick = Date.now();
    this.clearCloseTimer(seat);
    this.disconnected.delete(seat);
    const away = this.state.result?.reason === 'forfeit' ? null : this.disconnected.values().next().value ?? null;
    this.state.away = away;
    this.state.forfeitAt = away == null ? undefined : this.deadlines[away];
    this.touch();
  }

  clearAllTimers() {
    this.clearCloseTimer(0);
    this.clearCloseTimer(1);
  }
}

interface QueueEntry {
  socket: Socket;
  name: string;
  champion: number;
  playerId: string;
  playerKind: UserKind;
  rating: number;
  options: MatchOptions;
  joinedAt: number;
  bindSeat: (duel: Duel, seat: Seat) => void;
}

function eloWindowFor(joinedAt: number, now = Date.now()): number {
  const steps = Math.floor(Math.max(0, now - joinedAt) / 5_000);
  return Math.min(600, 150 + steps * 50);
}

function poolForQuickMatch(options: MatchOptions): 'bullet' | 'blitz' | 'series' {
  if (options.series) return 'series';
  if (options.seconds === 60) return 'bullet';
  return 'blitz';
}

export function attachRooms(server: HttpServer, store?: AccountStore, graceMs = GRACE_MS): AttachedRoomsHandle {
  const rooms = new Map<string, Duel>();
  const matchQueue: QueueEntry[] = [];
  const io = new Server(server, {
    path: '/duel',
    serveClient: false,
    destroyUpgrade: false,
    maxHttpBufferSize: 4096,
    pingInterval: 10_000,
    pingTimeout: 8_000,
    perMessageDeflate: { threshold: 1024 },
    connectionStateRecovery: { maxDisconnectionDuration: graceMs },
  });

  // Authenticate every WebSocket handshake from its HttpOnly session cookie.
  // Never trust client-supplied playerIds.
  io.use((socket, next) => {
    if (store) {
      const token = getSessionTokenFromHeader(socket.handshake.headers.cookie);
      const account = store.resolveSession(token);
      if (account) {
        socket.data.userId = account.id;
        socket.data.userKind = account.kind;
        socket.data.displayName = account.nickname;
        socket.data.rating = account.rating;
      } else {
        socket.data.userId = '';
        socket.data.userKind = 'guest';
      }
    } else {
      socket.data.userId = '';
      socket.data.userKind = 'guest';
    }
    next();
  });

  function wireStoreHooks(duel: Duel) {
    if (!store) return;
    duel.onFinished = (result) => {
      const ids = duel.state.playerIds;
      if (!ids || ids.length < 2) return;
      const whiteSeat: Seat = duel.color(0) === 'w' ? 0 : 1;
      const blackSeat: Seat = whiteSeat === 0 ? 1 : 0;
      const updated = store.recordOnlineMatch({
        idempotencyKey: `${duel.state.code}:${duel.state.matchId}:${duel.state.round}`,
        pool: duel.pool,
        rated: Boolean(duel.state.rated),
        // finish() has already counted the point. The winner of the deciding
        // game is the series winner, even when the players have swapped colors.
        series: duel.state.options.series ? {
          round: duel.state.round,
          complete: duel.state.wins.includes(2),
          plies: duel.seriesPlies,
        } : undefined,
        whiteId: ids[whiteSeat] || null,
        blackId: ids[blackSeat] || null,
        whiteName: duel.state.names[whiteSeat] ?? 'White',
        blackName: duel.state.names[blackSeat] ?? 'Black',
        winner: result.winner,
        reason: result.reason,
        plyCount: duel.state.moves.length,
        pgn: duel.game.pgn(),
      });
      if (updated) {
        const ratingsBySeat: [number, number] = [0, 0];
        const deltasBySeat: [number, number] = [0, 0];
        ratingsBySeat[whiteSeat] = updated.whiteAfter;
        ratingsBySeat[blackSeat] = updated.blackAfter;
        deltasBySeat[whiteSeat] = updated.deltaWhite;
        deltasBySeat[blackSeat] = updated.deltaBlack;
        duel.state.ratings = ratingsBySeat;
        duel.state.ratingDeltas = updated.ratedApplied ? deltasBySeat : null;
      }
    };
  }

  function nextRoomCode(): string {
    let key: string;
    do {
      key = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
    } while (rooms.has(key));
    return key;
  }

  function broadcastQueueCounts() {
    const ratedCount = matchQueue.filter((entry) => entry.options.rated).length;
    for (const entry of matchQueue) {
      const status: QueueStatus = {
        queued: true,
        rated: entry.options.rated,
        seconds: entry.options.seconds,
        increment: entry.options.increment,
        series: entry.options.series,
        escalating: entry.options.escalating,
        waitingCount: entry.options.rated ? ratedCount : matchQueue.length - ratedCount,
        startedAt: entry.joinedAt,
      };
      entry.socket.emit('queue:status', status);
    }
  }

  function removeFromQueue(socketId: string): boolean {
    const idx = matchQueue.findIndex((q) => q.socket.id === socketId);
    if (idx === -1) return false;
    matchQueue.splice(idx, 1);
    broadcastQueueCounts();
    return true;
  }

  function publish(room: Duel) {
    room.state.seq = (room.state.seq ?? 0) + 1;
    room.state.serverTime = Date.now();
    io.to(room.state.code).emit('state', room.state);
  }

  function destroyRoom(code: string, reasonMessage?: string) {
    const duel = rooms.get(code);
    if (!duel) return;
    duel.clearAllTimers();
    rooms.delete(code);
    if (reasonMessage) {
      io.to(code).emit('problem', reasonMessage);
    }
    io.in(code).disconnectSockets();
  }

  function getMetrics(): RoomMetrics {
    let seatedPlayers = 0;
    let spectators = 0;
    let liveMatches = 0;
    for (const duel of rooms.values()) {
      seatedPlayers += Math.max(0, duel.state.names.length - duel.disconnected.size);
      spectators += duel.spectatorIds.size;
      if (duel.state.names.length === 2 && !duel.state.result && duel.state.away === null) {
        liveMatches++;
      }
    }
    return {
      activeRooms: liveMatches,
      seatedPlayers,
      spectators,
      queuedPlayers: matchQueue.length,
    };
  }

  function listLiveRooms(): LiveRoomSummary[] {
    const list: Array<{ summary: LiveRoomSummary; sortKey: number }> = [];
    for (const duel of rooms.values()) {
      const s = duel.state;
      if (s.names.length !== 2 || s.result || s.away !== null) continue;
      const r0 = s.ratings?.[0] ?? DEFAULT_RATING;
      const r1 = s.ratings?.[1] ?? DEFAULT_RATING;
      list.push({
        summary: {
          code: s.code,
          names: [s.names[0], s.names[1]],
          champions: [s.champions[0] ?? 4, s.champions[1] ?? 1],
          ratings: [r0, r1],
          rated: Boolean(s.rated),
          seconds: s.options.seconds,
          increment: s.options.increment,
          series: s.options.series,
          round: s.round,
          wins: [s.wins[0], s.wins[1]],
          plyCount: s.moves.length,
          spectators: duel.spectatorIds.size,
        },
        sortKey: (r0 + r1) / 2 + duel.spectatorIds.size * 150,
      });
    }
    list.sort((a, b) => b.sortKey - a.sortKey);
    return list.slice(0, 25).map((item) => item.summary);
  }

  function getActiveRoomForUser(userId: string): string | null {
    if (!userId) return null;
    for (const duel of rooms.values()) {
      const s = duel.state;
      if (s.names.length !== 2 || s.result || s.away !== null) continue;
      if (s.playerIds?.includes(userId)) return s.code;
    }
    return null;
  }

  function hasOpenRoomOwnedBy(code: string, userId: string): boolean {
    const duel = rooms.get(code.toUpperCase());
    if (!duel || !userId) return false;
    return (
      duel.state.names.length === 1 &&
      duel.state.away === null &&
      duel.state.playerIds?.[0] === userId
    );
  }

  function hasWaitingRoom(code: string): boolean {
    const duel = rooms.get(code.toUpperCase());
    return Boolean(duel && duel.state.names.length === 1 && duel.state.away === null);
  }

  function canPairEntries(a: QueueEntry, b: QueueEntry, now: number): boolean {
    if (a.socket.id === b.socket.id) return false;
    if (!a.socket.connected || !b.socket.connected) return false;
    // Prevent self-matching across two tabs of the same authenticated account
    if (a.playerId && b.playerId && a.playerId === b.playerId) return false;
    if (a.options.rated !== b.options.rated) return false;
    if (a.options.seconds !== b.options.seconds) return false;
    if (Number(a.options.increment ?? 0) !== Number(b.options.increment ?? 0)) return false;
    if (a.options.series !== b.options.series) return false;
    if (Boolean(a.options.escalating) !== Boolean(b.options.escalating)) return false;
    const maxGap = Math.max(eloWindowFor(a.joinedAt, now), eloWindowFor(b.joinedAt, now));
    return Math.abs(a.rating - b.rating) <= maxGap;
  }

  function pairQueueEntries(a: QueueEntry, b: QueueEntry) {
    const key = nextRoomCode();
    const normOpts = a.options;
    const duel = new Duel(
      key,
      a.name,
      normOpts,
      a.champion,
      a.playerId,
      a.rating,
      a.playerKind,
      poolForQuickMatch(normOpts),
    );
    duel.state.names.push(b.name);
    duel.state.champions.push(b.champion);
    duel.state.playerIds = [a.playerId, b.playerId];
    duel.state.playerKinds = [a.playerKind, b.playerKind];
    duel.state.ratings = [a.rating, b.rating];
    wireStoreHooks(duel);
    rooms.set(key, duel);

    const cleared: QueueStatus = {
      queued: false,
      seconds: normOpts.seconds,
      series: normOpts.series,
      escalating: normOpts.escalating,
      waitingCount: matchQueue.length,
    };
    a.socket.emit('queue:status', cleared);
    b.socket.emit('queue:status', cleared);
    a.bindSeat(duel, 0);
    b.bindSeat(duel, 1);
  }

  function sweepMatchQueue() {
    const now = Date.now();
    let pairedAny = false;
    for (let i = 0; i < matchQueue.length; i++) {
      if (!matchQueue[i].socket.connected) {
        matchQueue.splice(i, 1);
        i--;
        pairedAny = true;
        continue;
      }
      for (let j = i + 1; j < matchQueue.length; j++) {
        if (canPairEntries(matchQueue[i], matchQueue[j], now)) {
          const b = matchQueue.splice(j, 1)[0];
          const a = matchQueue.splice(i, 1)[0];
          pairQueueEntries(a, b);
          pairedAny = true;
          i--;
          break;
        }
      }
    }
    if (pairedAny) broadcastQueueCounts();
  }

  const queueSweeper = setInterval(sweepMatchQueue, 2_000);
  queueSweeper.unref();

  const ticker = setInterval(() => {
    for (const room of rooms.values()) if (room.tick()) publish(room);
  }, 250);
  ticker.unref();

  // Periodic idle room garbage collector so abandoned rooms never leak RAM
  const gcTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, duel] of rooms.entries()) {
      const idleMs = now - duel.lastActivity;
      const isWaiting = duel.state.names.length < 2;
      const isFinished = duel.state.result !== null;
      const ttl = isWaiting
        ? IDLE_WAITING_TTL_MS
        : isFinished
          ? IDLE_FINISHED_TTL_MS
          : IDLE_ACTIVE_TTL_MS;
      if (idleMs > ttl) {
        destroyRoom(code, 'Room expired due to inactivity.');
      }
    }
  }, 60_000);
  gcTimer.unref();

  server.once('close', () => {
    clearInterval(queueSweeper);
    clearInterval(ticker);
    clearInterval(gcTimer);
    for (const duel of rooms.values()) duel.clearAllTimers();
    rooms.clear();
  });

  io.on('connection', (socket) => {
    const fail = (message: string) => socket.emit('problem', message);
    const actionLimiter = new SlidingWindowLimiter(18, 5_000);
    const createLimiter = new SlidingWindowLimiter(6, 30_000);

    let room = rooms.get(socket.data.code);
    let seat: Seat = socket.data.seat;
    let isSpectator = Boolean(socket.data.spectator);

    if (room && socket.recovered && !isSpectator) {
      if (room.seatSockets[seat] !== socket.id) {
        socket.disconnect();
        return;
      }
      room.tick();
      room.resumeSeat(seat);
      publish(room);
    }

    function enterSeat(duel: Duel, id: Seat) {
      room = duel;
      seat = id;
      duel.seatSockets[id] = socket.id;
      isSpectator = false;
      duel.resumeSeat(id);
      socket.data.code = duel.state.code;
      socket.data.seat = id;
      socket.data.spectator = false;
      socket.join(duel.state.code);
      socket.emit('seat', id);
      socket.emit('spectator', false);
      socket.emit('resumeToken', { code: duel.state.code, token: duel.resumeTokens[id] });
      publish(duel);
    }

    function enterSpectator(duel: Duel) {
      room = duel;
      seat = 0;
      isSpectator = true;
      duel.spectatorIds.add(socket.id);
      duel.state.spectators = duel.spectatorIds.size;
      socket.data.code = duel.state.code;
      socket.data.spectator = true;
      socket.join(duel.state.code);
      socket.emit('seat', 0);
      socket.emit('spectator', true);
      publish(duel);
    }

    socket.on('room:sync', (ack?: (res: ActionAck) => void) => {
      if (typeof ack !== 'function') return;
      if (!room || isSpectator || room.seatSockets[seat] !== socket.id || rooms.get(room.state.code) !== room) {
        return ack({ ok: false, reason: 'room-not-ready' });
      }
      if (room.tick()) publish(room);
      else socket.emit('state', { ...room.state, serverTime: Date.now() });
      ack({ ok: true, seq: room.state.seq });
    });

    // Lightweight RTT & clock-sync heartbeat
    socket.on('pingCheck', (clientTs: number, ack?: (payload: { clientTs: number; serverTs: number }) => void) => {
      if (typeof ack === 'function') {
        ack({ clientTs, serverTs: Date.now() });
      }
    });

    // Explicit resume across hard reloads or network switches (Wi-Fi -> 5G)
    socket.on(
      'resume',
      (code: string, token: string, ack?: (res: ActionAck) => void) => {
        if (room || typeof code !== 'string' || typeof token !== 'string') {
          ack?.({ ok: false, reason: 'invalid-resume' });
          return;
        }
        const duel = rooms.get(code.toUpperCase());
        if (!duel) {
          ack?.({ ok: false, reason: 'room-not-found' });
          return fail('Your previous room has ended. Start a new match from the hub.');
        }
        const matchedSeat: Seat | null =
          duel.resumeTokens[0] === token
            ? 0
            : duel.resumeTokens[1] === token && duel.state.names.length > 1
              ? 1
              : null;
        if (matchedSeat === null) {
          ack?.({ ok: false, reason: 'invalid-token' });
          return fail('Unable to resume that seat. Rejoin with the room code.');
        }
        enterSeat(duel, matchedSeat);
        ack?.({ ok: true, seq: duel.state.seq });
      },
    );

    socket.on(
      'enter',
      (
        name: string,
        options: MatchOptions,
        code: string | null,
        choice: number,
      ) => {
        const champion = [1, 2, 3, 4, 5, 6].includes(choice) ? choice : 4;
        if (room || typeof name !== 'string') return;
        removeFromQueue(socket.id);
        const verifiedPid = typeof socket.data.userId === 'string' ? socket.data.userId : '';
        const verifiedKind: UserKind = socket.data.userKind === 'registered' ? 'registered' : 'guest';
        const player = name.trim().slice(0, 18) || socket.data.displayName || 'Guest';
        const playerRating = store?.getRating(verifiedPid) ?? DEFAULT_RATING;

        if (code !== null) {
          const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
          const duel = rooms.get(cleanCode);
          if (!duel || duel.state.away !== null)
            return fail('Room unavailable. Check the code with your friend.');
          if (duel.state.names.length > 1) {
            enterSpectator(duel);
            return;
          }
          // A room code alone is not consent to risk Elo.
          if (duel.state.rated && options?.rated !== true) {
            socket.emit('room:rated', cleanCode);
            return;
          }
          duel.state.names.push(player);
          duel.state.champions.push(champion);
          duel.state.playerIds = [...(duel.state.playerIds ?? ['']), verifiedPid];
          duel.state.playerKinds = [...(duel.state.playerKinds ?? ['guest']), verifiedKind];
          duel.state.ratings = [...(duel.state.ratings ?? [DEFAULT_RATING]), playerRating];
          enterSeat(duel, 1);
        } else {
          if (!createLimiter.allow()) {
            return fail('Too many rooms created. Please wait a moment and try again.');
          }
          if (rooms.size >= MAX_ACTIVE_ROOMS) {
            return fail('Arena is at capacity right now. Please try again in a moment.');
          }
          if (
            !options ||
            ![0, 60, 180, 300, 600].includes(options.seconds) ||
            typeof options.series !== 'boolean'
          )
            return;
          const inc =
            options.increment === 2 || options.increment === 3 || options.increment === 5
              ? options.increment
              : 0;
          const key = nextRoomCode();
          const duel = new Duel(
            key,
            player,
            {
              mode: 'friend',
              seconds: options.seconds,
              increment: options.seconds > 0 ? inc : 0,
              series: options.series,
              escalating: Boolean(options.series && options.escalating),
              rated: options.rated === true,
              difficulty: 'Medium',
              playerColor: options.playerColor === 'b' ? 'b' : 'w',
            },
            champion,
            verifiedPid,
            playerRating,
            verifiedKind,
            'friend',
          );
          wireStoreHooks(duel);
          rooms.set(key, duel);
          enterSeat(duel, 0);
        }
      },
    );

    // Normal and Rated games share the skill window, but never pair across modes.
    socket.on(
      'queue:join',
      (name: string, options: MatchOptions, choice: number) => {
        if (room || typeof name !== 'string') return;
        if (!createLimiter.allow()) {
          return fail('Too many queue attempts. Please wait a moment.');
        }
        if (rooms.size >= MAX_ACTIVE_ROOMS) {
          return fail('Arena is at capacity right now. Please try again in a moment.');
        }
        if (
          !options ||
          ![0, 60, 180, 300, 600].includes(options.seconds) ||
          typeof options.series !== 'boolean'
        ) {
          return;
        }
        const inc =
          options.increment === 2 || options.increment === 3 || options.increment === 5
            ? options.increment
            : 0;
        removeFromQueue(socket.id);
        const champion = [1, 2, 3, 4, 5, 6].includes(choice) ? choice : 4;
        const verifiedPid = typeof socket.data.userId === 'string' ? socket.data.userId : '';
        const verifiedKind: UserKind = socket.data.userKind === 'registered' ? 'registered' : 'guest';
        const player = name.trim().slice(0, 18) || socket.data.displayName || 'Guest';
        const rating = store?.getRating(verifiedPid) ?? DEFAULT_RATING;
        const normOpts: MatchOptions = {
          mode: 'friend',
          seconds: options.seconds,
          increment: options.seconds > 0 ? inc : 0,
          series: options.series,
          escalating: Boolean(options.series && options.escalating),
          rated: options.rated === true,
          difficulty: 'Medium',
        };

        const entry: QueueEntry = {
          socket,
          name: player,
          champion,
          playerId: verifiedPid,
          playerKind: verifiedKind,
          rating,
          options: normOpts,
          joinedAt: Date.now(),
          bindSeat: enterSeat,
        };

        const now = Date.now();
        let bestIdx = -1;
        let bestDiff = Infinity;
        for (let i = 0; i < matchQueue.length; i++) {
          if (canPairEntries(matchQueue[i], entry, now)) {
            const diff = Math.abs(matchQueue[i].rating - entry.rating);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestIdx = i;
            }
          }
        }

        if (bestIdx !== -1) {
          const opponent = matchQueue.splice(bestIdx, 1)[0];
          pairQueueEntries(opponent, entry);
          broadcastQueueCounts();
          return;
        }

        matchQueue.push(entry);
        broadcastQueueCounts();
      },
    );

    socket.on('queue:leave', () => {
      if (removeFromQueue(socket.id)) {
        socket.emit('queue:status', {
          queued: false,
          seconds: 300,
          series: false,
          waitingCount: matchQueue.length,
        } satisfies QueueStatus);
      }
    });

    let lastReaction = 0;
    socket.on(
      'action',
      (
        action: string,
        data: RoomMove | number | undefined,
        matchId: number,
        ack?: (res: ActionAck) => void,
      ) => {
        if (!actionLimiter.allow()) {
          ack?.({ ok: false, reason: 'rate-limited' });
          return;
        }
        if (
          !room ||
          isSpectator ||
          room.seatSockets[seat] !== socket.id ||
          room.state.names.length < 2 ||
          (room.state.away !== null && action !== 'forfeit') ||
          matchId !== room.state.matchId
        ) {
          ack?.({ ok: false, reason: 'room-not-ready' });
          return;
        }
        const s = room.state;
        if (room.tick()) {
          publish(room);
          ack?.({ ok: false, reason: 'timeout', seq: s.seq });
          return;
        }
        if (action === 'forfeit') {
          if (!room.forfeit(seat)) {
            ack?.({ ok: false, reason: 'match-not-active' });
            return;
          }
        } else if (s.result?.reason === 'forfeit') {
          ack?.({ ok: false, reason: 'series-ended' });
          return;
        } else if (s.result) {
          if (action === 'next') room.advance(seat);
          else if (
            action === 'callout' &&
            typeof data === 'number' &&
            Number.isInteger(data) &&
            data >= 0 &&
            data < QUICK_CALLOUTS.length
          ) {
            if (Date.now() - lastReaction >= 2000) {
              socket.to(s.code).emit('callout', data);
              lastReaction = Date.now();
              ack?.({ ok: true, seq: s.seq });
            } else {
              ack?.({ ok: false, reason: 'cooldown' });
            }
            return;
          } else {
            ack?.({ ok: false, reason: 'game-ended' });
            return;
          }
        } else if (action === 'move' && data && typeof data === 'object') {
          const outcome = room.move(seat, data);
          if (!outcome.ok) {
            ack?.({ ok: false, reason: outcome.reason, seq: s.seq });
            return;
          }
        } else if (action === 'resign') {
          room.finish({ winner: seat ? room.color(0) : room.color(1), reason: 'resignation' });
        } else if (['draw', 'offer-draw', 'accept-draw', 'decline', 'withdraw-draw'].includes(action)) {
          if (!room.handleDraw(seat, action, typeof data === 'number' ? data : undefined)) {
            ack?.({ ok: false, reason: 'stale-draw-offer', seq: s.seq });
            return;
          }
        } else if (
          action === 'emote' &&
          typeof data === 'number' &&
          Number.isInteger(data) &&
          data >= 0 &&
          data < 6
        ) {
          if (Date.now() - lastReaction >= 2500) {
            socket.to(s.code).emit('emote', data);
            lastReaction = Date.now();
            ack?.({ ok: true, seq: s.seq });
          } else {
            ack?.({ ok: false, reason: 'cooldown' });
          }
          return;
        } else if (
          action === 'callout' &&
          typeof data === 'number' &&
          Number.isInteger(data) &&
          data >= 0 &&
          data < QUICK_CALLOUTS.length
        ) {
          if (Date.now() - lastReaction >= 2000) {
            socket.to(s.code).emit('callout', data);
            lastReaction = Date.now();
            ack?.({ ok: true, seq: s.seq });
          } else {
            ack?.({ ok: false, reason: 'cooldown' });
          }
          return;
        } else {
          ack?.({ ok: false, reason: 'unknown-action' });
          return;
        }

        publish(room);
        ack?.({ ok: true, seq: room.state.seq });
      },
    );

    socket.on('disconnect', (reason) => {
      removeFromQueue(socket.id);
      if (!room) return;
      const duel = room;
      const code = duel.state.code;
      // Server shutdown, expiry and replaced seats are not player departures.
      if (rooms.get(code) !== duel) return;
      if (isSpectator) {
        duel.spectatorIds.delete(socket.id);
        duel.state.spectators = duel.spectatorIds.size;
        publish(duel);
        return;
      }
      if (duel.seatSockets[seat] !== socket.id) return;
      duel.tick();
      duel.disconnected.add(seat);
      if (duel.state.result?.reason === 'forfeit') {
        if (duel.disconnected.size === 2) destroyRoom(code);
        return;
      }
      const seatCopy = seat;
      function close() {
        if (rooms.get(code) !== duel || !duel.disconnected.has(seatCopy)) return;
        if (duel.disconnected.size === 2) {
          destroyRoom(code);
          return;
        }
        if (duel.forfeit(seatCopy)) {
          publish(duel);
          return;
        }
        destroyRoom(code, 'Your friend left the room. Start another game from the hub.');
      }
      if (reason === 'client namespace disconnect') {
        close();
      } else {
        duel.pauseForReconnect(seatCopy, graceMs, close);
        publish(duel);
      }
    });
  });

  return {
    io,
    getMetrics,
    listLiveRooms,
    getActiveRoomForUser,
    hasOpenRoomOwnedBy,
    hasWaitingRoom,
    async close() {
      clearInterval(queueSweeper);
      clearInterval(ticker);
      clearInterval(gcTimer);
      for (const code of Array.from(rooms.keys())) {
        destroyRoom(code, 'Server restarting — please start a new room in a moment.');
      }
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
