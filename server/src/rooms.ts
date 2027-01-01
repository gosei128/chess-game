import Database from 'better-sqlite3';
import { presenceHub } from './presence.js';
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
import type { RoomSnapshot, StoredRoom } from './roomStorage.js';
import { getSessionTokenFromHeader, hashSessionToken } from './auth.js';
import type { AccountStore, OnlineMatchInput } from './store.js';

const GRACE_MS = 45_000;
const RESTART_GRACE_MS = 120_000;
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
  recoveringRooms: number;
  recoveredRooms: number;
  failedRoomSaves: number;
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
  chargedThisTurn = 0;
  roomId = randomBytes(16).toString('hex');
  recoveryTimer?: ReturnType<typeof setTimeout>;
  lastActivity = Date.now();
  disconnected = new Set<Seat>();
  seatSockets: Partial<Record<Seat, string>> = {};
  spectatorIds = new Set<string>();
  resumeTokens: [string, string] = [
    randomBytes(16).toString('hex'),
    randomBytes(16).toString('hex'),
  ];
  resumeHashes: [string, string] = [hashSessionToken(this.resumeTokens[0]), hashSessionToken(this.resumeTokens[1])];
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

  snapshot(): RoomSnapshot {
    return {
      version: 1,
      roomId: this.roomId,
      state: this.state,
      pool: this.pool,
      seriesPlies: this.seriesPlies,
      lastActivity: this.lastActivity,
      chargedThisTurn: this.chargedThisTurn,
      resumeHashes: this.resumeHashes,
    };
  }

  static restore(json: string, row?: StoredRoom) {
    const saved = JSON.parse(json) as RoomSnapshot;
    const s = saved.state;
    const validCounter = (n: number) => Number.isSafeInteger(n) && n >= 0;
    if (saved.version !== 1 || !/^[a-f0-9]{32}$/.test(saved.roomId) ||
        !/^[A-Z2-9]{6}$/.test(s.code) || (row && row.code !== s.code) ||
        !['bullet', 'blitz', 'series', 'friend'].includes(saved.pool) ||
        !Array.isArray(s.names) || ![1, 2].includes(s.names.length) ||
        s.playerIds?.length !== s.names.length || !s.playerIds.every(id => typeof id === 'string') ||
        saved.resumeHashes.length !== 2 || !saved.resumeHashes.every(hash => /^[a-f0-9]{64}$/.test(hash)) ||
        !validCounter(saved.seriesPlies) || !validCounter(saved.lastActivity) ||
        !validCounter(s.seq ?? 0) || !validCounter(s.matchId) || !validCounter(s.round) ||
        !Array.isArray(s.moves) || s.wins.length !== 2 || !s.wins.every(n => validCounter(n) && n <= 2) ||
        (s.result !== null && (!['w', 'b', 'draw'].includes(s.result.winner) || typeof s.result.reason !== 'string')) ||
        (s.settlement && !s.result) ||
        s.ready.length !== 2 || typeof s.options.series !== 'boolean' ||
        ![0, 60, 180, 300, 600].includes(s.options.seconds) ||
        (s.recoveryUntil !== undefined && !validCounter(s.recoveryUntil))) {
      throw new Error('Invalid room data');
    }
    const duel = new Duel(s.code, s.names[0], s.options, s.champions[0]);
    // Replaying the legal line retains castling, en passant and repetition
    // history. Do not call move() here: it charges increments and settles games.
    for (const move of s.moves) {
      if (duel.game.isGameOver()) throw new Error('Move after game end');
      duel.game.move(move);
    }
    if (!s.result && duel.game.isGameOver()) throw new Error('Missing game result');
    if (s.result?.reason === 'checkmate' && (!duel.game.isCheckmate() || s.result.winner === duel.game.turn())) {
      throw new Error('Invalid checkmate');
    }
    if (row) s.clocks = [row.whiteMs, row.blackMs];
    duel.chargedThisTurn = row?.charged ?? saved.chargedThisTurn;
    if (s.clocks.length !== 2 || !s.clocks.every(validCounter) || !validCounter(duel.chargedThisTurn)) {
      throw new Error('Invalid room clocks');
    }
    duel.roomId = saved.roomId;
    duel.resumeHashes = saved.resumeHashes;
    duel.lastActivity = saved.lastActivity;
    duel.pool = saved.pool;
    duel.seriesPlies = saved.seriesPlies;
    duel.state = s;
    s.spectators = 0;
    delete s.forfeitAt;
    return duel;
  }

  get gameKey() {
    return this.roomId + ':' + this.state.matchId;
  }

  get idleLimit() {
    return this.state.names.length < 2 ? IDLE_WAITING_TTL_MS
      : this.state.result ? IDLE_FINISHED_TTL_MS : IDLE_ACTIVE_TTL_MS;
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
    if (s.recoveryUntil || (!isOpenRatedSeries(s) && !isOpenRatedSingle(s))) return false;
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
    delete s.rewards;
    delete s.settlement;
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
    if (!this.disconnected.size && this.state.recoveryUntil) {
      clearTimeout(this.recoveryTimer);
      delete this.state.recoveryUntil;
    }
    const away = this.disconnected.values().next().value ?? null;
    this.state.away = away;
    this.state.forfeitAt = away == null ? undefined : this.deadlines[away];
    this.touch();
  }

  clearAllTimers() {
    clearTimeout(this.recoveryTimer);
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

export function attachRooms(
  server: HttpServer, store?: AccountStore, graceMs = GRACE_MS, recoveryMs = RESTART_GRACE_MS,
): AttachedRoomsHandle {
  const rooms = new Map<string, Duel>();
  const matchQueue: QueueEntry[] = [];
  const unsaved = new Set<Duel>();
  const pendingDeletes = new Set<string>();
  let recoveredRooms = 0;
  let failedRoomSaves = 0;
  let stopping = false;
  const io = new Server(server, {
    path: '/duel',
    serveClient: false,
    destroyUpgrade: false,
    maxHttpBufferSize: 4096,
    pingInterval: 10_000,
    pingTimeout: 8_000,
    perMessageDeflate: { threshold: 1024 },
    connectionStateRecovery: { maxDisconnectionDuration: graceMs, skipMiddlewares: false },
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

  const retries = new Set<ReturnType<typeof setTimeout>>();
  function cancelRetries() {
    for (const timer of retries) clearTimeout(timer);
    retries.clear();
  }

  function wireStoreHooks(duel: Duel) {
    if (!store) return;
    duel.onFinished = (result) => {
      const ids = duel.state.playerIds;
      if (!ids || ids.length < 2) return;
      const whiteSeat: Seat = duel.color(0) === 'w' ? 0 : 1;
      const blackSeat: Seat = whiteSeat === 0 ? 1 : 0;
      const matchId = duel.state.matchId;
      const input: OnlineMatchInput = {
        idempotencyKey: duel.gameKey,
        history: duel.game.history({ verbose: true }),
        comeback: duel.state.options.series && result.reason !== 'forfeit' &&
          duel.state.firstWinner !== undefined && duel.state.wins[duel.state.firstWinner] !== 2 &&
          duel.state.wins.includes(2),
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
      };

      // A write can fail after both players have already finished. Retry the
      // frozen game even if a rematch starts, without overwriting its state.
      const settle = (attempt: number) => {
        const current = duel.state.matchId === matchId && rooms.get(duel.state.code) === duel;
        let updated;
        try {
          if (current) {
            duel.state.settlement = 'retrying';
            save(duel);
          }
          updated = store.recordOnlineMatch(input);
          store.rooms.settled(input.idempotencyKey);
        } catch (error) {
          if (!(error instanceof Database.SqliteError)) throw error;
          console.error('Match settlement failed', input.idempotencyKey, error.code);
          const retry = attempt < 3;
          if (current) {
            duel.state.settlement = retry ? 'retrying' : 'failed';
            if (!retry) publish(duel);
          }
          if (retry) {
            const timer = setTimeout(() => {
              retries.delete(timer);
              settle(attempt + 1);
            }, 500 * 2 ** attempt);
            timer.unref();
            retries.add(timer);
          }
          return;
        }
        if (!updated) return;
        for (const { userId, achievement } of updated.unlocks) {
          presenceHub.notifyAchievementUnlocked(userId, achievement);
        }
        if (!current) {
          // An older round can settle while a rematch is in progress.
          const live = rooms.get(duel.state.code);
          if (live?.roomId === duel.roomId && !live.state.result && live.state.playerIds) {
            live.state.ratings = live.state.playerIds.map(id => store.getRating(id));
            publish(live);
          }
          return;
        }
        delete duel.state.settlement;
        duel.state.rewards = whiteSeat === 0
          ? [updated.whiteReward, updated.blackReward] : [updated.blackReward, updated.whiteReward];
        const ratingsBySeat: [number, number] = [0, 0];
        const deltasBySeat: [number, number] = [0, 0];
        ratingsBySeat[whiteSeat] = updated.whiteAfter;
        ratingsBySeat[blackSeat] = updated.blackAfter;
        deltasBySeat[whiteSeat] = updated.deltaWhite;
        deltasBySeat[blackSeat] = updated.deltaBlack;
        duel.state.ratings = ratingsBySeat;
        duel.state.ratingDeltas = updated.ratedApplied ? deltasBySeat : null;
        if (attempt) publish(duel);
      };
      settle(0);
    };
  }

  function nextRoomCode(): string {
    let key: string;
    do {
      key = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
    } while (rooms.has(key) || pendingDeletes.has(key));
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

  function save(room: Duel) {
    const expiry = room.state.recoveryUntil ?? room.lastActivity + room.idleLimit;
    store?.rooms.save(room.snapshot(), expiry);
  }

  function checkpoint(room: Duel) {
    try {
      save(room);
      unsaved.delete(room);
      return true;
    } catch (error) {
      if (!(error instanceof Database.SqliteError)) throw error;
      if (!unsaved.has(room)) {
        console.error('Room checkpoint failed', room.state.code, error.code);
        failedRoomSaves++;
        unsaved.add(room);
      }
      return false;
    }
  }

  function forget(code: string) {
    try {
      store?.rooms.remove(code);
      pendingDeletes.delete(code);
    } catch (error) {
      if (!(error instanceof Database.SqliteError)) throw error;
      if (!pendingDeletes.has(code)) {
        console.error('Room removal failed', code, error.code);
        failedRoomSaves++;
        pendingDeletes.add(code);
      }
    }
  }

  function publish(room: Duel) {
    room.state.seq = (room.state.seq ?? 0) + 1;
    room.state.serverTime = Date.now();
    // A move is only visible and acknowledged after its checkpoint commits.
    if (!checkpoint(room)) return false;
    io.to(room.state.code).emit('state', room.state);
    return true;
  }

  function destroyRoom(code: string, reasonMessage?: string) {
    const duel = rooms.get(code);
    if (!duel) return;
    duel.clearAllTimers();
    rooms.delete(code);
    unsaved.delete(duel);
    forget(code);
    if (reasonMessage) {
      io.to(code).emit('problem', reasonMessage);
    }
    io.in(code).disconnectSockets();
  }

  function getMetrics(): RoomMetrics {
    let seatedPlayers = 0;
    let recoveringRooms = 0;
    let spectators = 0;
    let liveMatches = 0;
    for (const duel of rooms.values()) {
      if (duel.state.recoveryUntil) recoveringRooms++;
      seatedPlayers += Math.max(0, duel.state.names.length - duel.disconnected.size);
      spectators += duel.spectatorIds.size;
      if (duel.state.names.length === 2 && !duel.state.result && duel.state.away === null) {
        liveMatches++;
      }
    }
    return {
      activeRooms: liveMatches,
      recoveringRooms,
      recoveredRooms,
      failedRoomSaves,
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

  let nextClockSave = Date.now() + 1000;
  const ticker = setInterval(() => {
    const now = Date.now();
    const saveClocks = store && now >= nextClockSave;
    const clocks: Array<[number, number, number, string]> = [];
    for (const room of rooms.values()) {
      if (unsaved.has(room)) {
        room.lastTick = now;
        publish(room);
      } else if (room.tick()) {
        publish(room);
      } else if (saveClocks) {
        const s = room.state;
        if (!s.result && s.away === null && s.moves.length && getRoundSeconds(s.options, s.round)) {
          clocks.push([s.clocks[0], s.clocks[1], room.chargedThisTurn, s.code]);
        }
      }
    }
    if (saveClocks) {
      nextClockSave = now + 1000;
      for (const code of pendingDeletes) forget(code);
      try {
        store.rooms.saveClocks(clocks);
      } catch (error) {
        if (!(error instanceof Database.SqliteError)) throw error;
        failedRoomSaves++;
        console.error('Clock checkpoint failed', error.code);
      }
    }
  }, 250);
  ticker.unref();

  // Periodic idle room garbage collector so abandoned rooms never leak RAM
  const gcTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, duel] of rooms.entries()) {
      const idleMs = now - duel.lastActivity;
      if (!duel.state.recoveryUntil && idleMs > duel.idleLimit) {
        destroyRoom(code, 'Room expired due to inactivity.');
      }
    }
  }, 60_000);
  gcTimer.unref();

  function restoreRooms() {
    if (!store) return;
    const now = Date.now();
    const active = new Map<string, Duel>();
    for (const row of store.rooms.load(now)) {
      let duel: Duel;
      try {
        duel = Duel.restore(row.snapshot, row);
      } catch {
        console.error('Skipping invalid room checkpoint', row.code);
        forget(row.code);
        continue;
      }
      const s = duel.state;
      duel.disconnected = new Set(s.names.length === 1 ? [0] : [0, 1]);
      s.away = 0;
      // Keep the original deadline if a deployment restarts twice.
      s.recoveryUntil ??= now + recoveryMs;
      rooms.set(s.code, duel);
      active.set(duel.gameKey, duel);
      wireStoreHooks(duel);
      duel.recoveryTimer = setTimeout(() => {
        if (rooms.get(s.code) !== duel || !s.recoveryUntil) return;
        destroyRoom(s.code, 'The reconnect window ended. No forfeit was recorded.');
      }, Math.max(0, s.recoveryUntil - Date.now()));
      duel.recoveryTimer.unref();
      // If a result committed just before the crash, saving its pending
      // snapshot requeues it. Its game key will recover the original receipt.
      checkpoint(duel);
    }

    // Preserve finish order, including earlier rounds with an active rematch.
    for (const pending of store.rooms.pending()) {
      let duel = active.get(pending.key);
      if (!duel) {
        try {
          duel = Duel.restore(pending.snapshot);
        } catch {
          console.error('Invalid pending game retained for inspection', pending.key);
          continue;
        }
        wireStoreHooks(duel);
      }
      if (duel.gameKey !== pending.key || !duel.state.result) continue;
      duel.onFinished?.(duel.state.result);
      if (active.has(pending.key)) checkpoint(duel);
    }
  }

  restoreRooms();

  server.once('close', () => {
    cancelRetries();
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
      if (room.seatSockets[seat] !== socket.id || room.state.playerIds?.[seat] !== socket.data.userId) {
        socket.disconnect();
        return;
      }
      room.tick();
      room.resumeSeat(seat);
      publish(room);
    }

    function enterSeat(duel: Duel, id: Seat, token = duel.resumeTokens[id]) {
      room = duel;
      seat = id;
      duel.seatSockets[id] = socket.id;
      // A waiting room restored with just the host has never issued its second
      // token. Bind the actual token handed to each seat before checkpointing.
      duel.resumeHashes[id] = hashSessionToken(token);
      isSpectator = false;
      const recovering = Boolean(duel.state.recoveryUntil);
      duel.resumeSeat(id);
      if (recovering && !duel.state.recoveryUntil) recoveredRooms++;
      socket.data.code = duel.state.code;
      socket.data.seat = id;
      socket.data.spectator = false;
      socket.join(duel.state.code);
      socket.emit('seat', id);
      socket.emit('spectator', false);
      socket.emit('resumeToken', { code: duel.state.code, token });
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
      if (unsaved.has(room) && !publish(room)) return ack({ ok: false, reason: 'save-failed' });
      if (room.tick()) {
        if (!publish(room)) return ack({ ok: false, reason: 'save-failed' });
      } else socket.emit('state', { ...room.state, serverTime: Date.now() });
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
        const hash = hashSessionToken(token);
        const matchedSeat: Seat | null =
          duel.resumeHashes[0] === hash
            ? 0
            : duel.resumeHashes[1] === hash && duel.state.names.length > 1
              ? 1
              : null;
        if (matchedSeat === null || duel.state.playerIds?.[matchedSeat] !== socket.data.userId) {
          ack?.({ ok: false, reason: 'invalid-token' });
          return fail('Unable to resume that seat. Rejoin with the room code.');
        }
        if (duel.state.recoveryUntil && Date.now() >= duel.state.recoveryUntil) {
          ack?.({ ok: false, reason: 'room-not-found' });
          return fail('The reconnect window ended. No forfeit was recorded.');
        }
        enterSeat(duel, matchedSeat, token);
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
        if (s.recoveryUntil || unsaved.has(room)) {
          ack?.({ ok: false, reason: s.recoveryUntil ? 'recovering' : 'save-failed' });
          return;
        }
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

        if (publish(room)) ack?.({ ok: true, seq: room.state.seq });
        else ack?.({ ok: false, reason: 'save-failed' });
      },
    );

    socket.on('disconnect', (reason) => {
      removeFromQueue(socket.id);
      if (stopping || !room) return;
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
      if (duel.state.recoveryUntil) {
        if (reason === 'client namespace disconnect') {
          destroyRoom(code, 'The other player left during recovery. No forfeit was recorded.');
        } else {
          duel.state.away = seat;
          publish(duel);
        }
        return;
      }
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
      stopping = true;
      cancelRetries();
      clearInterval(queueSweeper);
      clearInterval(ticker);
      clearInterval(gcTimer);
      // Let the transport close naturally. A namespace disconnect or problem
      // would make the browser stop reconnecting and discard its seat token.
      for (const duel of rooms.values()) {
        duel.clearAllTimers();
        if (!unsaved.has(duel)) duel.tick();
        checkpoint(duel);
      }
      cancelRetries();
      rooms.clear();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
