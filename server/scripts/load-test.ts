import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import type { ActionAck, MatchOptions, RoomState, Seat } from '@arcade-chess/shared';
import { attachRooms } from '../src/rooms.js';
import { AccountStore } from '../src/store.js';
import { handleApiRequest } from '../src/api.js';

const PLAYERS = Number(process.env.LOAD_PLAYERS ?? 100); // 50 simultaneous matches
const SPECTATORS = Number(process.env.LOAD_SPECTATORS ?? 10);
const EXTERNAL_URL = process.env.LOAD_TEST_URL ?? '';

const QUEUE_OPTS: MatchOptions = {
  mode: 'friend',
  seconds: 300,
  series: false,
  difficulty: 'Medium',
};

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx] * 10) / 10;
}

async function main() {
  let serverUrl = EXTERNAL_URL;
  let closeLocalServer: (() => Promise<void>) | null = null;

  if (!serverUrl) {
    const store = new AccountStore(null);
    let roomsHandle: ReturnType<typeof attachRooms> | null = null;
    const httpServer = http.createServer((req, res) => {
      void handleApiRequest(req, res, store, () => roomsHandle).then((handled) => {
        if (!handled) {
          res.statusCode = 404;
          res.end('Not found');
        }
      });
    });
    roomsHandle = attachRooms(httpServer, store);
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address() as AddressInfo;
    serverUrl = `http://127.0.0.1:${port}`;
    closeLocalServer = async () => {
      await roomsHandle?.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    };
  }

  console.log(
    `\n[load-test] Starting ${PLAYERS} concurrent players + ${SPECTATORS} spectators (${PLAYERS + SPECTATORS} WebSockets) against ${serverUrl}`,
  );

  const tStart = performance.now();
  const sockets: Socket[] = [];
  const connectLatencies: number[] = [];
  const rttLatencies: number[] = [];
  const moveAckLatencies: number[] = [];

  const matchedRooms = new Map<
    string,
    { p0?: Socket; p1?: Socket; matchId: number; moveCount: number }
  >();

  try {
    // 1. Connect all 100 players concurrently and join the Quick-Play matchmaking queue
    await Promise.all(
      Array.from({ length: PLAYERS }, async (_, idx) => {
        const c0 = performance.now();
        const sock = createClient(serverUrl, {
          path: '/duel',
          transports: ['websocket'],
          reconnection: false,
        });
        sockets.push(sock);

        let seat: Seat = 0;
        let roomCode = '';

        const matchedPromise = new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`Player ${idx} timed out waiting for match`)),
            15_000,
          );
          sock.on('seat', (s: Seat) => {
            seat = s;
          });
          sock.on('state', (state: RoomState) => {
            if (state.names.length === 2 && !roomCode) {
              roomCode = state.code;
              const entry = matchedRooms.get(roomCode) ?? {
                matchId: state.matchId,
                moveCount: 0,
              };
              if (seat === 0) entry.p0 = sock;
              else entry.p1 = sock;
              entry.matchId = state.matchId;
              matchedRooms.set(roomCode, entry);
              clearTimeout(timer);
              resolve();
            }
          });
          sock.once('connect_error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

        await new Promise<void>((resolve, reject) => {
          sock.once('connect', () => {
            connectLatencies.push(performance.now() - c0);
            resolve();
          });
          sock.once('connect_error', reject);
        });

        sock.emit('queue:join', `BotUser_${idx}`, QUEUE_OPTS, (idx % 6) + 1);
        await matchedPromise;
      }),
    );

    const expectedRooms = Math.floor(PLAYERS / 2);
    if (matchedRooms.size !== expectedRooms) {
      throw new Error(`Expected ${expectedRooms} matched rooms, got ${matchedRooms.size}`);
    }

    // 2. Attach spectators to the first N live rooms
    const roomCodes = Array.from(matchedRooms.keys());
    await Promise.all(
      Array.from({ length: Math.min(SPECTATORS, roomCodes.length) }, async (_, i) => {
        const spec = createClient(serverUrl, {
          path: '/duel',
          transports: ['websocket'],
          reconnection: false,
        });
        sockets.push(spec);
        await new Promise<void>((resolve, reject) => {
          spec.once('connect', resolve);
          spec.once('connect_error', reject);
        });
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Spectator join timeout')), 5000);
          spec.once('spectator', (isSpec: boolean) => {
            clearTimeout(timer);
            if (!isSpec) reject(new Error('Expected spectator=true'));
            else resolve();
          });
          spec.emit('enter', `Spec_${i}`, QUEUE_OPTS, roomCodes[i], 1);
        });
      }),
    );

    // 3. Measure pingCheck RTT across every connected client + play 2 moves in all 50 rooms simultaneously
    await Promise.all(
      sockets.map(
        (sock) =>
          new Promise<void>((resolve) => {
            const t0 = performance.now();
            sock.emit('pingCheck', Date.now(), () => {
              rttLatencies.push(performance.now() - t0);
              resolve();
            });
          }),
      ),
    );

    await Promise.all(
      Array.from(matchedRooms.values()).map(async (entry) => {
        if (!entry.p0 || !entry.p1) throw new Error('Incomplete room pair');
        const m0 = performance.now();
        const ack0 = await new Promise<ActionAck>((resolve) => {
          entry.p0!.emit(
            'action',
            'move',
            { from: 'e2', to: 'e4', expectedPly: 0 },
            entry.matchId,
            resolve,
          );
        });
        moveAckLatencies.push(performance.now() - m0);
        if (!ack0.ok) throw new Error(`White move failed: ${ack0.reason}`);

        const m1 = performance.now();
        const ack1 = await new Promise<ActionAck>((resolve) => {
          entry.p1!.emit(
            'action',
            'move',
            { from: 'e7', to: 'e5', expectedPly: 1 },
            entry.matchId,
            resolve,
          );
        });
        moveAckLatencies.push(performance.now() - m1);
        if (!ack1.ok) throw new Error(`Black move failed: ${ack1.reason}`);
      }),
    );

    // 4. Inspect live /api/health metrics while all 110 sockets are active
    const healthRes = await fetch(`${serverUrl}/api/health`);
    const health = (await healthRes.json()) as Record<string, unknown>;

    connectLatencies.sort((a, b) => a - b);
    rttLatencies.sort((a, b) => a - b);
    moveAckLatencies.sort((a, b) => a - b);

    const totalMs = Math.round(performance.now() - tStart);
    console.log('\n================ LOAD TEST REPORT ================');
    console.log(`Concurrent WebSockets : ${sockets.length} (${PLAYERS} players + ${SPECTATORS} spectators)`);
    console.log(`Matched Live Rooms    : ${matchedRooms.size} / ${expectedRooms} (100%)`);
    console.log(`Moves Played & Acked  : ${moveAckLatencies.length} / ${expectedRooms * 2} (100%)`);
    console.log(
      `Connect Latency (ms)  : p50=${percentile(connectLatencies, 50)}  p95=${percentile(connectLatencies, 95)}  p99=${percentile(connectLatencies, 99)}`,
    );
    console.log(
      `Ping RTT (ms)         : p50=${percentile(rttLatencies, 50)}  p95=${percentile(rttLatencies, 95)}  p99=${percentile(rttLatencies, 99)}`,
    );
    console.log(
      `Move Ack (ms)         : p50=${percentile(moveAckLatencies, 50)}  p95=${percentile(moveAckLatencies, 95)}  p99=${percentile(moveAckLatencies, 99)}`,
    );
    console.log(
      `Server /api/health    : rooms=${health.activeRooms}, seated=${health.seatedPlayers}, spectators=${health.spectators}, mem=${health.memoryMB} MB`,
    );
    console.log(`Total Elapsed         : ${totalMs} ms`);
    console.log('==================================================\n');
  } finally {
    for (const s of sockets) {
      if (s.connected) s.disconnect();
      s.close();
    }
    if (closeLocalServer) await closeLocalServer();
  }
}

void main().catch((err) => {
  console.error('[load-test] FAILED:', err);
  process.exit(1);
});
