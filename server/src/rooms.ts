import { randomBytes, randomInt } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Chess } from 'chess.js';
import { Server } from 'socket.io';
import {
  getRoundSeconds,
  type ActionAck,
  type GameResult,
  type MatchOptions,
  type RoomMove,
  type RoomState,
  type Seat,
} from '@arcade-chess/shared';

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
}

export interface AttachedRoomsHandle {
  io: Server;
  getMetrics: () => RoomMetrics;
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
  lastTick = Date.now();
  lastActivity = Date.now();
  disconnected = new Set<Seat>();
  spectatorIds = new Set<string>();
  resumeTokens: [string, string] = [
    randomBytes(16).toString('hex'),
    randomBytes(16).toString('hex'),
  ];
  closeTimers: Partial<Record<Seat, ReturnType<typeof setTimeout>>> = {};

  constructor(code: string, name: string, options: MatchOptions, champion: number) {
    const ms = getRoundSeconds(options, 1) * 1000;
    this.state = {
      code,
      names: [name],
      champions: [champion],
      matchId: 1,
      options,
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

  color(seat: Seat) {
    return this.state.round % 2 !== seat ? 'w' : 'b';
  }

  touch() {
    this.lastActivity = Date.now();
  }

  finish(result: GameResult) {
    const s = this.state;
    s.result = result;
    s.drawOffer = null;
    this.touch();
    if (result.winner !== 'draw') s.wins[result.winner === this.color(0) ? 0 : 1]++;
  }

  tick() {
    const s = this.state;
    const now = Date.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    const roundSec = getRoundSeconds(s.options, s.round);
    if (s.away !== null || !roundSec || !s.moves.length || s.result) return false;
    const active = this.game.turn() === 'w' ? 0 : 1;
    s.clocks[active] = Math.max(0, s.clocks[active] - elapsed);
    if (s.clocks[active]) return false;
    this.finish({ winner: active ? 'w' : 'b', reason: 'timeout' });
    return true;
  }

  move(seat: Seat, data: RoomMove): { ok: boolean; reason?: string } {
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

    // Fair bounded lag compensation (<= 150ms) on timed games after opening move
    if (roundSec > 0 && this.state.moves.length > 1 && typeof data.clientLagMs === 'number') {
      const comp = Math.max(0, Math.min(MAX_LAG_COMP_MS, Math.round(data.clientLagMs)));
      const maxClock = roundSec * 1000;
      this.state.clocks[activeIdx] = Math.min(maxClock, clockBeforeMove + comp);
    }

    this.touch();
    this.state.drawOffer = null;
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

  advance(seat: Seat) {
    const s = this.state;
    s.ready[seat] = true;
    this.touch();
    if (!s.ready.every(Boolean)) return;
    if (!s.options.series || s.wins.includes(2)) {
      s.wins = [0, 0];
      s.round = 1;
    } else s.round++;
    s.matchId++;
    this.game.reset();
    s.clocks.fill(getRoundSeconds(s.options, s.round) * 1000);
    s.moves = [];
    s.result = null;
    s.ready.fill(false);
  }

  clearCloseTimer(seat: Seat) {
    const t = this.closeTimers[seat];
    if (t) {
      clearTimeout(t);
      delete this.closeTimers[seat];
    }
  }

  clearAllTimers() {
    this.clearCloseTimer(0);
    this.clearCloseTimer(1);
  }
}

export function attachRooms(server: HttpServer): AttachedRoomsHandle {
  const rooms = new Map<string, Duel>();
  const io = new Server(server, {
    path: '/duel',
    serveClient: false,
    destroyUpgrade: false,
    maxHttpBufferSize: 4096,
    pingInterval: 10_000,
    pingTimeout: 8_000,
    perMessageDeflate: { threshold: 1024 },
    connectionStateRecovery: { maxDisconnectionDuration: GRACE_MS },
  });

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
    for (const duel of rooms.values()) {
      seatedPlayers += Math.max(0, duel.state.names.length - duel.disconnected.size);
      spectators += duel.spectatorIds.size;
    }
    return { activeRooms: rooms.size, seatedPlayers, spectators };
  }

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
      room.tick();
      room.clearCloseTimer(seat);
      room.disconnected.delete(seat);
      room.state.away = room.disconnected.values().next().value ?? null;
      room.touch();
      publish(room);
    }

    function enterSeat(duel: Duel, id: Seat) {
      room = duel;
      seat = id;
      isSpectator = false;
      duel.clearCloseTimer(id);
      duel.disconnected.delete(id);
      duel.state.away = duel.disconnected.values().next().value ?? null;
      duel.touch();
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
      (name: string, options: MatchOptions, code: string | null, choice: number) => {
        const champion = [1, 2, 3, 4, 5, 6].includes(choice) ? choice : 4;
        if (room || typeof name !== 'string') return;
        const player = name.trim().slice(0, 18) || 'Guest';
        if (code !== null) {
          const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
          const duel = rooms.get(cleanCode);
          if (!duel || duel.state.away !== null)
            return fail('Room unavailable. Check the code with your friend.');
          if (duel.state.names.length > 1) {
            enterSpectator(duel);
            return;
          }
          duel.state.names.push(player);
          duel.state.champions.push(champion);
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
            ![0, 60, 180, 300].includes(options.seconds) ||
            typeof options.series !== 'boolean'
          )
            return;
          let key: string;
          do {
            key = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
          } while (rooms.has(key));
          const duel = new Duel(
            key,
            player,
            {
              mode: 'friend',
              seconds: options.seconds,
              series: options.series,
              escalating: Boolean(options.series && options.escalating),
              difficulty: 'Medium',
            },
            champion,
          );
          rooms.set(key, duel);
          enterSeat(duel, 0);
        }
      },
    );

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
          room.state.names.length < 2 ||
          room.state.away !== null ||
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
        if (s.result) {
          if (action === 'next') room.advance(seat);
          else {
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
        } else if (action === 'draw') {
          if (s.drawOffer === null) s.drawOffer = seat;
          else if (s.drawOffer !== seat) room.finish({ winner: 'draw', reason: 'draw-agreement' });
        } else if (action === 'decline') {
          s.drawOffer = null;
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
        } else {
          ack?.({ ok: false, reason: 'unknown-action' });
          return;
        }

        publish(room);
        ack?.({ ok: true, seq: room.state.seq });
      },
    );

    socket.on('disconnect', (reason) => {
      if (!room) return;
      const duel = room;
      const code = duel.state.code;
      if (isSpectator) {
        duel.spectatorIds.delete(socket.id);
        duel.state.spectators = duel.spectatorIds.size;
        publish(duel);
        return;
      }
      duel.tick();
      duel.disconnected.add(seat);
      duel.state.away = seat;
      const seatCopy = seat;
      function close() {
        if (rooms.get(code) !== duel || !duel.disconnected.has(seatCopy)) return;
        destroyRoom(code, 'Your friend left the room. Start another game from the hub.');
      }
      if (reason === 'client namespace disconnect') {
        close();
      } else {
        publish(duel);
        duel.clearCloseTimer(seatCopy);
        duel.closeTimers[seatCopy] = setTimeout(close, GRACE_MS);
        duel.closeTimers[seatCopy]?.unref();
      }
    });
  });

  return {
    io,
    getMetrics,
    async close() {
      clearInterval(ticker);
      clearInterval(gcTimer);
      for (const code of Array.from(rooms.keys())) {
        destroyRoom(code, 'Server restarting — please start a new room in a moment.');
      }
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
