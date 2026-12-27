import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import type { ActionAck, RoomState, Seat } from '@arcade-chess/shared';
import { attachRooms, Duel } from '../src/rooms.js';
import { AccountStore, computeEloDelta } from '../src/store.js';
import { handleApiRequest } from '../src/api.js';

function createDuel(series = true) {
  return new Duel('ABC123', 'Sam', { mode: 'friend', series, seconds: 180, difficulty: 'Medium' }, 4);
}

test('rejects illegal moves and turns belonging to the other seat', () => {
  const duel = createDuel();
  duel.move(1, { from: 'e2', to: 'e4' });
  duel.move(0, { from: 'e2', to: 'e5' });
  assert.equal(duel.state.moves.length, 0);
  duel.move(0, { from: 'e2', to: 'e4' });
  assert.equal(duel.state.moves.length, 1);
  assert.equal(duel.game.turn(), 'b');
});

test('awards the winning seat a crown, waits for both players and swaps colors', () => {
  const duel = createDuel();
  duel.move(0, { from: 'f2', to: 'f3' });
  duel.move(1, { from: 'e7', to: 'e5' });
  duel.move(0, { from: 'g2', to: 'g4' });
  duel.move(1, { from: 'd8', to: 'h4' });
  assert.deepEqual(duel.state.result, { winner: 'b', reason: 'checkmate' });
  duel.advance(0);
  assert.equal(duel.state.round, 1);
  duel.advance(1);
  assert.equal(duel.color(1), 'w');
  assert.deepEqual(duel.state.wins, [0, 1]);
  duel.finish({ winner: 'w', reason: 'resignation' });
  assert.deepEqual(duel.state.wins, [0, 2]);
  duel.advance(1);
  duel.advance(0);
  assert.deepEqual(duel.state.wins, [0, 0]);
  assert.equal(duel.state.round, 1);
  assert.equal(duel.state.matchId, 3);
});

test('single-game rematches reset the position even though the round stays at one', () => {
  const duel = createDuel(false);
  duel.move(0, { from: 'd2', to: 'd4' });
  duel.finish({ winner: 'draw', reason: 'draw-agreement' });
  duel.advance(0);
  duel.advance(1);
  assert.equal(duel.state.matchId, 2);
  assert.equal(duel.state.round, 1);
  assert.deepEqual(duel.state.moves, []);
  assert.equal(duel.game.turn(), 'w');
});

test('clock pauses before the opening move and while a player reconnects', () => {
  const duel = createDuel();
  duel.lastTick -= 200000;
  assert.equal(duel.tick(), false);
  duel.move(0, { from: 'e2', to: 'e4' });
  duel.state.away = 1;
  duel.lastTick -= 200000;
  assert.equal(duel.tick(), false);
  duel.state.away = null;
  duel.lastTick -= 200000;
  assert.equal(duel.tick(), true);
  assert.deepEqual(duel.state.result, { winner: 'w', reason: 'timeout' });
  assert.equal(duel.tick(), false);
  assert.deepEqual(duel.state.wins, [1, 0]);
});

test('escalating Bo3 steps round clocks from 5m to 3m to 1m tiebreaker', () => {
  const duel = new Duel(
    'ESC123',
    'Sam',
    { mode: 'friend', series: true, escalating: true, seconds: 300, difficulty: 'Medium' },
    4,
  );
  assert.deepEqual(duel.state.clocks, [300000, 300000]);
  duel.finish({ winner: 'w', reason: 'resignation' });
  duel.advance(0);
  duel.advance(1);
  assert.equal(duel.state.round, 2);
  assert.deepEqual(duel.state.clocks, [180000, 180000]);
  duel.finish({ winner: 'w', reason: 'resignation' });
  duel.advance(0);
  duel.advance(1);
  assert.equal(duel.state.round, 3);
  assert.deepEqual(duel.state.clocks, [60000, 60000]);
});

// =========================================================================
// Live Socket.io Integration Tests (Ephemeral Server + Real WebSocket Clients)
// =========================================================================

async function startTestServer() {
  const store = new AccountStore(null);
  let roomsRef: ReturnType<typeof attachRooms> | null = null;
  const httpServer = http.createServer((req, res) => {
    void handleApiRequest(req, res, store, () => roomsRef).then((handled) => {
      if (!handled) {
        res.statusCode = 404;
        res.end();
      }
    });
  });
  const rooms = attachRooms(httpServer, store);
  roomsRef = rooms;
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  const sockets: Socket[] = [];

  function connect(): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const sock = createClient(url, {
        path: '/duel',
        transports: ['websocket'],
        reconnection: false,
      });
      sockets.push(sock);
      sock.once('connect', () => resolve(sock));
      sock.once('connect_error', reject);
    });
  }

  async function cleanup() {
    for (const s of sockets) {
      if (s.connected) s.disconnect();
      s.close();
    }
    await rooms.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }

  return { rooms, store, url, connect, cleanup };
}

function waitForEvent<T>(socket: Socket, event: string, predicate?: (val: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, 4000);
    const handler = (val: T) => {
      if (!predicate || predicate(val)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(val);
      }
    };
    socket.on(event, handler);
  });
}

function emitAction(
  socket: Socket,
  kind: string,
  payload?: unknown,
  matchId = 1,
): Promise<ActionAck> {
  return new Promise((resolve) => {
    socket.emit('action', kind, payload, matchId, (ack: ActionAck) => resolve(ack));
  });
}

const DEFAULT_OPTS = { mode: 'friend' as const, series: false, seconds: 180, difficulty: 'Medium' as const };

test('live Socket.io: create, join, acked move, and stale-ply idempotency guard', async () => {
  const env = await startTestServer();
  try {
    const p1 = await env.connect();
    const p2 = await env.connect();

    const p1TokenP = waitForEvent<{ code: string; token: string }>(p1, 'resumeToken');
    const p1StateP = waitForEvent<RoomState>(p1, 'state');
    p1.emit('enter', 'Alice', DEFAULT_OPTS, null, 1);

    const [{ code, token }, initialState] = await Promise.all([p1TokenP, p1StateP]);
    assert.equal(code.length, 6);
    assert.ok(token.length >= 16);
    assert.equal(initialState.names.length, 1);

    const bothReadyP = waitForEvent<RoomState>(p1, 'state', (s) => s.names.length === 2);
    p2.emit('enter', 'Bob', DEFAULT_OPTS, code, 2);
    const readyState = await bothReadyP;
    assert.deepEqual(readyState.names, ['Alice', 'Bob']);

    // Valid opening move with expectedPly = 0
    const ackOk = await emitAction(
      p1,
      'move',
      { from: 'e2', to: 'e4', expectedPly: 0, clientLagMs: 40 },
      readyState.matchId,
    );
    assert.equal(ackOk.ok, true);
    assert.ok(typeof ackOk.seq === 'number' && ackOk.seq > 0);

    // Duplicate retry with stale expectedPly = 0 must be rejected idempotently
    const ackStale = await emitAction(
      p1,
      'move',
      { from: 'e2', to: 'e4', expectedPly: 0 },
      readyState.matchId,
    );
    assert.equal(ackStale.ok, false);
    assert.equal(ackStale.reason, 'stale-ply');
  } finally {
    await env.cleanup();
  }
});

test('live Socket.io: hard disconnect and fresh socket resume restores seat', async () => {
  const env = await startTestServer();
  try {
    const p1 = await env.connect();
    const p2 = await env.connect();

    const p1TokenP = waitForEvent<{ code: string; token: string }>(p1, 'resumeToken');
    p1.emit('enter', 'Alice', DEFAULT_OPTS, null, 1);
    const { code, token } = await p1TokenP;

    const p2JoinedP = waitForEvent<RoomState>(p2, 'state', (s) => s.names.length === 2);
    p2.emit('enter', 'Bob', DEFAULT_OPTS, code, 2);
    await p2JoinedP;

    // P1 suffers an abrupt transport drop (simulating browser refresh / Wi-Fi->5G switch)
    const awayP = waitForEvent<RoomState>(p2, 'state', (s) => s.away === 0);
    p1.io.engine.close();
    const awayState = await awayP;
    assert.equal(awayState.away, 0);

    // Fresh socket resumes P1's seat using resumeToken
    const p1Reloaded = await env.connect();
    const restoredSeatP = waitForEvent<Seat>(p1Reloaded, 'seat');
    const backOnlineP = waitForEvent<RoomState>(p2, 'state', (s) => s.away === null);
    const resumeAck = await new Promise<ActionAck>((resolve) => {
      p1Reloaded.emit('resume', code, token, (ack: ActionAck) => resolve(ack));
    });

    assert.equal(resumeAck.ok, true);
    const restoredSeat = await restoredSeatP;
    const onlineState = await backOnlineP;
    assert.equal(restoredSeat, 0);
    assert.equal(onlineState.away, null);
    assert.equal(env.rooms.getMetrics().seatedPlayers, 2);
  } finally {
    await env.cleanup();
  }
});

test('live Socket.io: 3rd client enters as read-only spectator without disrupting room', async () => {
  const env = await startTestServer();
  try {
    const p1 = await env.connect();
    const p2 = await env.connect();
    const spec = await env.connect();

    const p1TokenP = waitForEvent<{ code: string; token: string }>(p1, 'resumeToken');
    p1.emit('enter', 'Alice', DEFAULT_OPTS, null, 1);
    const { code } = await p1TokenP;

    const p2JoinedP = waitForEvent<RoomState>(p2, 'state', (s) => s.names.length === 2);
    p2.emit('enter', 'Bob', DEFAULT_OPTS, code, 2);
    await p2JoinedP;

    const specFlagP = waitForEvent<boolean>(spec, 'spectator');
    const specCountUpP = waitForEvent<RoomState>(p1, 'state', (s) => (s.spectators ?? 0) === 1);
    spec.emit('enter', 'Watcher', DEFAULT_OPTS, code, 3);

    assert.equal(await specFlagP, true);
    const stateWithSpec = await specCountUpP;
    assert.equal(stateWithSpec.spectators, 1);
    assert.equal(env.rooms.getMetrics().spectators, 1);

    // Spectators cannot send game actions
    const blockedAck = await emitAction(spec, 'move', { from: 'e2', to: 'e4' }, stateWithSpec.matchId);
    assert.equal(blockedAck.ok, false);
    assert.equal(blockedAck.reason, 'room-not-ready');

    // Disconnecting spectator decrements count and leaves match intact
    const specCountDownP = waitForEvent<RoomState>(p1, 'state', (s) => (s.spectators ?? 0) === 0);
    spec.disconnect();
    const stateAfterSpec = await specCountDownP;
    assert.equal(stateAfterSpec.spectators, 0);
    assert.equal(env.rooms.getMetrics().activeRooms, 1);
  } finally {
    await env.cleanup();
  }
});

test('live Socket.io: pingCheck RTT echo and sliding-window action rate limiter', async () => {
  const env = await startTestServer();
  try {
    const p1 = await env.connect();
    const p2 = await env.connect();

    // Verify pingCheck returns clientTs + serverTs
    const sentTs = Date.now();
    const pong = await new Promise<{ clientTs: number; serverTs: number }>((resolve) => {
      p1.emit('pingCheck', sentTs, resolve);
    });
    assert.equal(pong.clientTs, sentTs);
    assert.ok(typeof pong.serverTs === 'number' && pong.serverTs > 0);

    const p1TokenP = waitForEvent<{ code: string; token: string }>(p1, 'resumeToken');
    p1.emit('enter', 'Alice', DEFAULT_OPTS, null, 1);
    const { code } = await p1TokenP;
    const p2JoinedP = waitForEvent<RoomState>(p2, 'state', (s) => s.names.length === 2);
    p2.emit('enter', 'Bob', DEFAULT_OPTS, code, 2);
    const readyState = await p2JoinedP;

    // Burst 20 actions rapidly — limiter caps at 18 / 5s
    const acks: ActionAck[] = [];
    for (let i = 0; i < 20; i++) {
      acks.push(await emitAction(p1, 'emote', 0, readyState.matchId));
    }
    assert.equal(acks[0].ok, true);
    assert.equal(acks[1].reason, 'cooldown');
    assert.equal(acks[17].reason, 'cooldown');
    assert.equal(acks[18].ok, false);
    assert.equal(acks[18].reason, 'rate-limited');
  } finally {
    await env.cleanup();
  }
});

test('live Socket.io + API: Quick-Play matchmaking pairs players and updates persistent Elo leaderboard', async () => {
  const env = await startTestServer();
  try {
    // 1. Register two persistent accounts via /api/account/sync
    const accA = (await (
      await fetch(`${env.url}/api/account/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'AlphaKing', champion: 1 }),
      })
    ).json()) as { account: { id: string; rating: number }; secret: string };

    const accB = (await (
      await fetch(`${env.url}/api/account/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'BetaQueen', champion: 5 }),
      })
    ).json()) as { account: { id: string; rating: number }; secret: string };

    assert.equal(accA.account.rating, 1200);
    assert.equal(accB.account.rating, 1200);

    // 2. Both join the Quick-Play queue for 3m single game
    const sA = await env.connect();
    const sB = await env.connect();
    const queuedStatusP = waitForEvent<{ queued: boolean; waitingCount: number }>(sA, 'queue:status');
    sA.emit('queue:join', 'AlphaKing', DEFAULT_OPTS, 1, accA.account.id);
    const qStatus = await queuedStatusP;
    assert.equal(qStatus.queued, true);
    assert.equal(qStatus.waitingCount, 1);

    const matchAP = waitForEvent<RoomState>(sA, 'state', (s) => s.names.length === 2);
    const matchBP = waitForEvent<RoomState>(sB, 'state', (s) => s.names.length === 2);
    sB.emit('queue:join', 'BetaQueen', DEFAULT_OPTS, 5, accB.account.id);

    const [stateA, stateB] = await Promise.all([matchAP, matchBP]);
    assert.equal(stateA.code, stateB.code);
    assert.deepEqual(stateA.names, ['AlphaKing', 'BetaQueen']);
    assert.equal(env.rooms.getMetrics().queuedPlayers, 0);

    // 3. Seat 1 resigns -> Seat 0 (AlphaKing) gains Elo, BetaQueen loses Elo
    const endedP = waitForEvent<RoomState>(sA, 'state', (s) => s.result !== null);
    const resignAck = await emitAction(sB, 'resign', undefined, stateA.matchId);
    assert.equal(resignAck.ok, true);
    await endedP;

    const { deltaA } = computeEloDelta(1200, 1200, 1);
    assert.equal(env.store.getRating(accA.account.id), 1200 + deltaA);
    assert.equal(env.store.getRating(accB.account.id), 1200 - deltaA);

    // 4. Verify live /api/leaderboard reflects AlphaKing ranked above BetaQueen
    const lb = (await (await fetch(`${env.url}/api/leaderboard`)).json()) as {
      entries: Array<{ id: string; rating: number }>;
    };
    const idxA = lb.entries.findIndex((e) => e.id === accA.account.id);
    const idxB = lb.entries.findIndex((e) => e.id === accB.account.id);
    assert.ok(idxA !== -1 && idxB !== -1 && idxA < idxB);
  } finally {
    await env.cleanup();
  }
});
