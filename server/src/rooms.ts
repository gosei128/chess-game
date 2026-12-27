import { randomInt } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Chess } from 'chess.js';
import { Server } from 'socket.io';
import type { GameResult, MatchOptions, RoomMove, RoomState, Seat } from '@arcade-chess/shared';

const GRACE = 45000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class Duel {
  game = new Chess();
  state: RoomState;
  lastTick = Date.now();
  disconnected = new Set<Seat>();
  constructor(code: string, name: string, options: MatchOptions, champion: number) {
    const ms = options.seconds * 1000;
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
    };
  }

  color(seat: Seat) {
    return this.state.round % 2 !== seat ? 'w' : 'b';
  }

  finish(result: GameResult) {
    const s = this.state;
    s.result = result;
    s.drawOffer = null;
    if (result.winner !== 'draw') s.wins[result.winner === this.color(0) ? 0 : 1]++;
  }

  tick() {
    const s = this.state;
    const now = Date.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    if (s.away !== null || !s.options.seconds || !s.moves.length || s.result) return false;
    const active = this.game.turn() === 'w' ? 0 : 1;
    s.clocks[active] = Math.max(0, s.clocks[active] - elapsed);
    if (s.clocks[active]) return false;
    this.finish({ winner: active ? 'w' : 'b', reason: 'timeout' });
    return true;
  }

  move(seat: Seat, data: RoomMove) {
    if (this.game.turn() !== this.color(seat) || !data || typeof data !== 'object') return;
    const { from, to, promotion } = data;
    try {
      const move = this.game.move({ from, to, promotion });
      this.state.moves.push({
        from: move.from,
        to: move.to,
        promotion: move.promotion as RoomMove['promotion'],
      });
    } catch {
      return;
    }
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
  }

  advance(seat: Seat) {
    const s = this.state;
    s.ready[seat] = true;
    if (!s.ready.every(Boolean)) return;
    if (!s.options.series || s.wins.includes(2)) {
      s.wins = [0, 0];
      s.round = 1;
    } else s.round++;
    s.matchId++;
    this.game.reset();
    s.clocks.fill(s.options.seconds * 1000);
    s.moves = [];
    s.result = null;
    s.ready.fill(false);
  }
}

export function attachRooms(server: HttpServer) {
  const rooms = new Map<string, Duel>();
  const io = new Server(server, {
    path: '/duel',
    serveClient: false,
    destroyUpgrade: false,
    maxHttpBufferSize: 4096,
    connectionStateRecovery: { maxDisconnectionDuration: GRACE },
  });
  function publish(room: Duel) {
    io.to(room.state.code).emit('state', room.state);
  }
  const ticker = setInterval(() => {
    for (const room of rooms.values()) if (room.tick()) publish(room);
  }, 250);
  ticker.unref();
  server.once('close', () => clearInterval(ticker));

  io.on('connection', (socket) => {
    const fail = (message: string) => socket.emit('problem', message);
    let room = rooms.get(socket.data.code);
    let seat: Seat = socket.data.seat;
    if (room && socket.recovered) {
      room.tick();
      room.disconnected.delete(seat);
      room.state.away = room.disconnected.values().next().value ?? null;
      publish(room);
    }
    function enter(duel: Duel, id: Seat) {
      room = duel;
      seat = id;
      socket.data.code = duel.state.code;
      socket.data.seat = id;
      socket.join(duel.state.code);
      socket.emit('seat', id);
      publish(duel);
    }
    socket.on(
      'enter',
      (name: string, options: MatchOptions, code: string | null, choice: number) => {
        const champion = [1, 2, 3, 4, 5, 6].includes(choice) ? choice : 4;
        if (room || typeof name !== 'string') return;
        const player = name.trim().slice(0, 18) || 'Guest';
        if (code !== null) {
          const duel = rooms.get(code);
          if (!duel || duel.state.away !== null)
            return fail('Room unavailable. Check the code with your friend.');
          if (duel.state.names.length > 1) return fail('Both seats are taken. Try another code.');
          duel.state.names.push(player);
          duel.state.champions.push(champion);
          enter(duel, 1);
        } else {
          if (
            !options ||
            ![0, 180, 300].includes(options.seconds) ||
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
              difficulty: 'Medium',
            },
            champion,
          );
          rooms.set(key, duel);
          enter(duel, 0);
        }
      },
    );
    let lastReaction = 0;
    socket.on('action', (action: string, data: RoomMove | number, matchId: number) => {
      if (
        !room ||
        room.state.names.length < 2 ||
        room.state.away !== null ||
        matchId !== room.state.matchId
      )
        return;
      const s = room.state;
      if (room.tick()) return publish(room);
      if (s.result) {
        if (action === 'next') room.advance(seat);
      } else if (action === 'move' && typeof data === 'object') room.move(seat, data);
      else if (action === 'resign')
        room.finish({ winner: seat ? room.color(0) : room.color(1), reason: 'resignation' });
      else if (action === 'draw') {
        if (s.drawOffer === null) s.drawOffer = seat;
        else if (s.drawOffer !== seat) room.finish({ winner: 'draw', reason: 'draw-agreement' });
      } else if (action === 'decline') s.drawOffer = null;
      else if (
        action === 'emote' &&
        typeof data === 'number' &&
        Number.isInteger(data) &&
        data >= 0 &&
        data < 6
      ) {
        if (Date.now() - lastReaction >= 2500) {
          socket.to(s.code).emit('emote', data);
          lastReaction = Date.now();
        }
        return;
      } else return;
      publish(room);
    });
    socket.on('disconnect', (reason) => {
      if (!room) return;
      const duel = room;
      const code = duel.state.code;
      duel.tick();
      duel.disconnected.add(seat);
      duel.state.away = seat;
      function close() {
        if (rooms.get(code) !== duel || !duel.disconnected.has(seat)) return;
        rooms.delete(code);
        io.to(code).emit('problem', 'Your friend left the room. Start another game from the hub.');
        io.in(code).disconnectSockets();
      }
      if (reason === 'client namespace disconnect') close();
      else {
        publish(duel);
        setTimeout(close, GRACE).unref();
      }
    });
  });
}
