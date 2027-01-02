import { Chess } from 'chess.js';
import { OPEN_GOAL_PUZZLES, TACTICAL_PUZZLES, OPENING_LESSONS, MATE_LESSONS, dailyPuzzle, getTodayKey, type RushAttempt } from '@arcade-chess/shared';
import { Attempts } from '../src/attempts.js';
import { verifySolution } from '../src/rewards.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import type { AccountProfile, ActionAck, QueueStatus, RoomState, Seat } from '@arcade-chess/shared';
import { hashPassword, SESSION_COOKIE_NAME } from '../src/auth.js';
import { attachRooms, Duel } from '../src/rooms.js';
import { AccountStore, computeEloDelta } from '../src/store.js';
import { handleApiRequest } from '../src/api.js';

function createDuel(series = true) {
  return new Duel('ABC123', 'Sam', { mode: 'friend', series, seconds: 180, difficulty: 'Medium' }, 4);
}

test('a synthetic legacy guest migrates once and survives a database reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chess-migration-'));
  try {
    const file = join(dir, 'accounts.json');
    writeFileSync(file, JSON.stringify([{ id: 'fixture', nickname: 'Fixture', coins: 25, gems: 75 }]));
    for (let i = 0; i < 2; i++) {
      const store = new AccountStore(file);
      try {
        assert.equal(store.count(), 1);
        assert.equal(store.getAccountProfile('fixture')?.diamonds, 100);
      } finally {
        store.close();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('house rivals are excluded from public rankings, population and player search', () => {
  const store = new AccountStore(null);
  try {
    assert.deepEqual(store.getLeaderboard(), { entries: [], totalPlayers: 0, viewerRank: null });
    assert.deepEqual(store.searchPlayers('', null, () => ({ status: 'offline' })), []);
    for (let i = 0; i < 3; i++) {
      const { account } = store.createGuest();
      store['db'].prepare("UPDATE users SET kind = 'registered' WHERE id = ?").run(account.id);
    }
    const board = store.getLeaderboard(1);
    assert.equal(board.entries.length, 1);
    assert.equal(board.totalPlayers, 3);
    assert.equal(board.entries[0].isSeed, false);
  } finally {
    store.close();
  }
});

test('legacy balances combine once across repeat purchases and rewards', () => {
  const store = new AccountStore(null);
  try {
    const { account } = store.createGuest();
    store['db'].prepare('UPDATE users SET coins = 275, gems = 100 WHERE id = ?').run(account.id);
    assert.equal(store.getAccountProfile(account.id)!.diamonds, 375);
    assert.equal(store.purchaseShopItem(account.id, 'board-midnight').ok, true);
    assert.equal(store.getAccountProfile(account.id)!.diamonds, 25);
    assert.equal(store.purchaseShopItem(account.id, 'board-midnight').ok, true);
    const daily = dailyPuzzle(getTodayKey());
    store.solvePuzzle(account.id, daily.id, daily.line);
    assert.equal(store.claimQuest(account.id, 'daily-puzzle', getTodayKey()).ok, true);
    assert.equal(store.getAccountProfile(account.id)!.diamonds, 115 + daily.diamondReward);
  } finally {
    store.close();
  }
});

test('a single diamond wallet covers both shop tiers and keeps the bot streak separate', () => {
  const store = new AccountStore(null);
  try {
    const { account } = store.createGuest();
    const id = account.id;
    assert.equal(store.purchaseShopItem(id, 'board-obsidian').ok, true);
    assert.equal(store.getAccountProfile(id)!.diamonds, 160);
    const game = new Chess();
    for (const move of ['e4', 'e5', 'Nf3', 'Nc6']) game.move(move);
    function finish(attempt: string, outcome: 'win' | 'draw' | 'loss') {
      return store.recordBotMatch(id, outcome, 'Easy', attempt, game.history({ verbose: true }), 'w', null)!;
    }
    const win = finish('a', 'win');
    assert.equal(win.receipt.diamonds, 50);
    assert.equal(finish('a', 'win').duplicate, true);
    assert.equal(store.getAccountProfile(id)!.botWinStreak, 1);
    assert.equal(store.getAccountProfile(id)!.winStreak, 0);
    assert.equal(store.claimQuest(id, 'arena-victor', getTodayKey()).ok, false);
    finish('b', 'win');
    assert.equal(store.claimQuest(id, 'arena-victor', getTodayKey()).ok, true);
    assert.equal(store.getAccountProfile(id)!.diamonds, 405);
    assert.equal(store.purchaseShopItem(id, 'board-midnight').ok, true);
    assert.equal(store.getAccountProfile(id)!.diamonds, 55);
    finish('c', 'draw');
    assert.equal(store.getAccountProfile(id)!.botWinStreak, 2);
    finish('d', 'loss');
    assert.equal(store.getAccountProfile(id)!.botWinStreak, 0);
    for (let i = 4; i < 15; i++) assert.equal(finish(String(i), 'draw').receipt.diamonds, 30);
    assert.equal(finish('capped', 'win').receipt.diamonds, 0);
  } finally {
    store.close();
  }
});

test('all authored puzzle and lesson lines verify, and altered replies or incomplete lines fail', () => {
  for (const puzzle of TACTICAL_PUZZLES) {
    assert.equal(verifySolution(puzzle.id, puzzle.line), puzzle);
    assert.equal(verifySolution(puzzle.id, puzzle.line.slice(1)), null);
  }
  for (const lesson of [...OPENING_LESSONS, ...MATE_LESSONS]) {
    const id = ('group' in lesson ? 'mate-' : 'opening-') + lesson.id;
    assert.equal(verifySolution(id, lesson.steps.map(s => s.uci)), lesson, id);
  }
  for (const puzzle of OPEN_GOAL_PUZZLES) {
    assert.equal(verifySolution(puzzle.id, puzzle.line), puzzle, puzzle.id);
    assert.equal(verifySolution(puzzle.id, puzzle.line.slice(0, 1)), null, `${puzzle.id} incomplete`);
  }
  assert.equal(
    verifySolution('og-two-step-checkmate', ['b5e8', 'a8e8', 'e1e8'])?.id,
    'og-two-step-checkmate',
  );
  assert.equal(verifySolution('og-queen-in-the-net', ['h2h3', 'c6c5', 'd5e7']), null);
  assert.equal(verifySolution('royal-knight-fork', ['b5c7', 'e8d8', 'c7a8']), null);
  assert.equal(verifySolution('unknown', []), null);
});

test('midnight UTC rotates eligibility, with durable first clears, claims and receipts', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'chess-rewards-'));
  const path = join(dir, 'progress.db');
  let store = new AccountStore(path);
  let now = Date.parse('2026-12-31T23:59:59.999Z');
  t.mock.method(Date, 'now', () => now);
  try {
    const { account: { id } } = store.createGuest();
    const date = getTodayKey(new Date(now));
    const daily = dailyPuzzle(date);
    const next = dailyPuzzle('2027-01-01');
    assert.notEqual(next.id, daily.id);
    const forged = store.saveUserProgress(id, {
      questDateKey: date, questProgress: { 'daily-puzzle': 1, 'arena-victor': 2 }, claimedQuests: [],
    });
    assert.deepEqual(forged.progress.questProgress, {});
    assert.equal(forged.progress.nextResetAt, now + 1);
    assert.equal(store.claimQuest(id, 'arena-victor', date).ok, false);
    assert.equal(store.solvePuzzle(id, daily.id, ['a1a2']), null);
    store.solvePuzzle(id, next.id, next.line);
    assert.equal(store.claimQuest(id, 'daily-puzzle', date).ok, false);
    const solved = store.solvePuzzle(id, daily.id, daily.line)!;
    assert.equal(solved.receipt.diamonds, daily.diamondReward);
    assert.equal(store.claimQuest(id, 'daily-puzzle', '2027-01-01').ok, false);
    const claim = store.claimQuest(id, 'daily-puzzle', date);
    assert.ok(claim.ok);
    assert.equal(claim.receipt.xp, 90);
    assert.equal(claim.receipt.diamonds, 90);
    const balance = claim.account.diamonds;
    store.close();
    store = new AccountStore(path);
    assert.deepEqual(store.getReceipt(id, claim.receipt.id), claim.receipt);
    assert.deepEqual(store.getUserProgress(id).claimedQuests, ['daily-puzzle']);
    assert.equal(store.claimQuest(id, 'daily-puzzle', date).ok, false);
    now++;
    assert.equal(store.claimQuest(id, 'daily-puzzle', date).ok, false);
    const reset = store.getUserProgress(id);
    assert.equal(reset.questDateKey, '2027-01-01');
    assert.deepEqual(reset.claimedQuests, []);
    assert.deepEqual(reset.questProgress, {});
    assert.equal(store.solvePuzzle(id, next.id, next.line)!.duplicate, true);
    assert.equal(store.getAccountProfile(id)!.diamonds, balance);
    assert.equal(store.claimQuest(id, 'daily-puzzle', reset.questDateKey).ok, true);
    assert.equal(store.getAccountProfile(id)!.diamonds, balance + 90);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed ledger write rolls back the claim, receipt, XP and balance before a successful retry', async () => {
  const env = await startTestServer();
  try {
    const { account, sessionToken } = env.store.createGuest();
    const dateKey = getTodayKey();
    const daily = dailyPuzzle(dateKey);
    env.store.solvePuzzle(account.id, daily.id, daily.line);
    const before = env.store.getAccountProfile(account.id)!;
    const claim = () => fetch(env.url + '/api/quests/claim', {
      method: 'POST', headers: { cookie: SESSION_COOKIE_NAME + '=' + sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ questId: 'daily-puzzle', dateKey }),
    });
    env.store['db'].exec(`
      CREATE TEMP TRIGGER fail_reward BEFORE INSERT ON ledger_entries
      BEGIN SELECT RAISE(ABORT, 'test failure'); END;
    `);
    assert.equal((await claim()).status, 503);
    assert.deepEqual(env.store.getAccountProfile(account.id), before);
    assert.equal(env.store.getReceipt(account.id, 'quest:' + dateKey + ':daily-puzzle'), null);
    assert.deepEqual(env.store.getUserProgress(account.id).claimedQuests, []);
    env.store['db'].exec('DROP TRIGGER fail_reward');
    const responses = await Promise.all([claim(), claim()]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    for (const res of responses) {
      const result = await res.json() as { account: AccountProfile; progress: { claimedQuests: string[] } };
      assert.equal(result.account.diamonds, before.diamonds + 90);
      assert.deepEqual(result.progress.claimedQuests, ['daily-puzzle']);
    }
    assert.equal(env.store.resolveSession(sessionToken)!.diamonds, before.diamonds + 90);
  } finally {
    await env.cleanup();
  }
});

test('a verified game counts only the player’s own moves once, including castle, fork and captures', () => {
  const store = new AccountStore(null);
  try {
    const whiteId = store.createGuest().account.id;
    const blackId = store.createGuest().account.id;
    const game = new Chess();
    for (const move of ['e4','e5','Nf3','Nc6','Bc4','Bc5','O-O','Nf6','Ng5','d6','Nxf7']) game.move(move);
    const input = {
      idempotencyKey: 'fork', whiteName: 'W', blackName: 'B', whiteId, blackId, rated: false,
      winner: 'w', reason: 'resignation', pool: 'friend', plyCount: 11, history: game.history({ verbose: true }),
    } as const;
    const result = store.recordOnlineMatch(input)!;
    assert.equal(result.whiteReward?.diamonds, 85);
    assert.equal(result.blackReward?.xp, 25);
    assert.deepEqual(store.recordOnlineMatch(input)!.whiteReward, result.whiteReward);
    const progress = store.getUserProgress(whiteId).questProgress;
    for (const id of ['knight-fork', 'piece-hunter', 'castle-early', 'arena-victor']) {
      assert.equal(progress[id], 1, id);
      assert.equal(store.getUserProgress(blackId).questProgress[id], 0);
    }
    assert.equal(store.getAccountProfile(whiteId)!.diamonds, 385);
    assert.equal(store.claimQuest(whiteId, 'castle-early', getTodayKey()).ok, true);
    assert.equal(store.claimQuest(whiteId, 'arena-victor', getTodayKey()).ok, false);
    assert.equal(store.recordOnlineMatch({ ...input, idempotencyKey: 'self', blackId: whiteId })!.whiteReward, null);
    assert.equal(store.getUserProgress(whiteId).questProgress['arena-victor'], 1);
  } finally {
    store.close();
  }
});

test('Rush attempts reject other players, skipped steps, expired answers and play after three misses', t => {
  const store = new AccountStore(null);
  try {
    const id = store.createGuest().account.id;
    const attempts = new Attempts();
    const run = attempts.startRush(id);
    const answer = (step: number) => ({ id: run.id, step, puzzleId: TACTICAL_PUZZLES[run.order[step]].id, moves: [] });
    assert.equal(attempts.answerRush(store, 'other', answer(0)), null);
    assert.equal(attempts.answerRush(store, id, answer(1)), null);
    for (let step = 0; step < 3; step++) assert.equal(attempts.answerRush(store, id, answer(step))?.hearts, 2-step);
    assert.equal(attempts.answerRush(store, id, answer(3)), null);
    const again = attempts.startRush(id);
    t.mock.method(Date, 'now', () => again.deadline);
    const puzzle = TACTICAL_PUZZLES[again.order[0]];
    assert.equal(attempts.answerRush(store, id, { id: again.id, step: 0, puzzleId: puzzle.id, moves: puzzle.line }), null);
    assert.equal(store.getUserProgress(id).puzzleRushBest, 0);
  } finally {
    store.close();
  }
});

test('server bot verifies each reply, derives checkmate and returns the same receipt on retry', async () => {
  const env = await startTestServer();
  try {
    const { account, sessionToken } = env.store.createGuest();
    const post = (body: unknown, finish = false) => fetch(env.url + '/api/matches/bot' + (finish ? '' : '/move'), {
      method: 'POST', headers: { cookie: SESSION_COOKIE_NAME + '=' + sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const lesson = OPENING_LESSONS.find(o => o.id === 'legals-mate')!;
    let id: string | undefined;
    for (let i = 0; i < lesson.steps.length - 1; i += 2) {
      const response = await post({ id, openingId: lesson.id, difficulty: 'Easy', player: 'w', ply: i + 1, move: lesson.steps[i].uci });
      assert.equal(response.status, 200);
      const reply = await response.json() as { id: string; move: string };
      id = reply.id;
      assert.equal(reply.move, lesson.steps[i+1].uci);
      if (!i) assert.equal((await post({ id, ply: 2, outcome: 'win' }, true)).status, 422);
    }
    const finish = { id, ply: lesson.steps.length, move: lesson.steps.at(-1)!.uci, outcome: 'loss', difficulty: 'Grandmaster' };
    const result = await (await post(finish, true)).json() as {
      receipt: { xp: number; diamonds: number }; account: AccountProfile; newlyUnlocked: { id: string }[];
    };
    assert.equal(result.account.rating, account.rating);
    assert.equal(result.account.botWinStreak, 1);
    assert.deepEqual(result.newlyUnlocked.map(a => a.id).sort(), ['quick-mate', 'trap-master']);
    assert.equal(result.receipt.diamonds, 50 + 25 + 35);
    assert.equal(result.account.diamonds, account.diamonds + result.receipt.diamonds);
    assert.equal(result.receipt.xp, 65 + 60 + 90);
    const replay = await (await post(finish, true)).json() as { duplicate: boolean; receipt: unknown; account: AccountProfile };
    assert.equal(replay.duplicate, true);
    assert.deepEqual(replay.receipt, result.receipt);
    assert.equal(replay.account.diamonds, result.account.diamonds);
    assert.equal(replay.account.botWinStreak, 1);
    const engine = await post({ player: 'b', difficulty: 'Medium', ply: 0 });
    assert.equal(engine.status, 200);
    const opening = await engine.json() as { move: string };
    assert.equal(new Chess().move(opening.move).color, 'w');
  } finally {
    await env.cleanup();
  }
});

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

test('Fischer clocks bank consecutive increments and only refund time charged this turn', () => {
  const duel = createDuel(false);
  duel.state.options.increment = 2;
  const moves = [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6']] as const;
  for (const [i, [from, to]] of moves.entries()) {
    assert.ok(duel.move(i % 2 ? 1 : 0, { from, to, clientLagMs: 0 }).ok);
  }
  assert.deepEqual(duel.state.clocks, [184000, 184000]);
  duel.lastTick -= 500;
  duel.tick();
  const balance = duel.state.clocks[0];
  assert.ok(duel.move(0, { from: 'f1', to: 'c4', clientLagMs: 900 }).ok);
  assert.equal(duel.state.clocks[0], balance + 2150);
  duel.state.away = 1;
  duel.lastTick -= 9000;
  duel.resumeSeat(1);
  assert.ok(duel.move(1, { from: 'g8', to: 'f6', clientLagMs: 150 }).ok);
  assert.equal(duel.state.clocks[1], 186000);
  assert.ok(duel.move(0, { from: 'd2', to: 'd3' }).ok);
  assert.equal(duel.state.clocks[0], balance + 4150);
});

test('a lone king cannot win on time and a late move cannot reopen the game', () => {
  const duel = createDuel(false);
  duel.game.load('7k/8/8/8/8/8/R7/K7 b - - 0 1');
  assert.ok(duel.move(1, { from: 'h8', to: 'g8' }).ok);
  duel.lastTick -= 200000;
  assert.ok(duel.tick());
  assert.deepEqual(duel.state.result, { winner: 'draw', reason: 'insufficient' });
  assert.equal(duel.move(0, { from: 'a2', to: 'a3' }).ok, false);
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

test('draws preserve the first winner through a tied deciding game and reset on rematch', () => {
  const duel = createDuel();
  const advance = () => { duel.advance(0); duel.advance(1); };
  duel.finish({ winner: 'draw', reason: 'draw-agreement' });
  advance();
  assert.equal(duel.state.firstWinner, undefined);
  assert.equal(duel.color(0), 'b');
  duel.finish({ winner: duel.color(1), reason: 'resignation' });
  advance();
  duel.finish({ winner: duel.color(0), reason: 'resignation' });
  advance();
  duel.finish({ winner: 'draw', reason: 'draw-agreement' });
  advance();
  assert.equal(duel.state.round, 5);
  assert.deepEqual(duel.state.wins, [1, 1]);
  duel.finish({ winner: duel.color(0), reason: 'resignation' });
  assert.deepEqual(duel.state.wins, [2, 1]);
  assert.equal(duel.state.firstWinner, 1);
  advance();
  assert.equal(duel.state.firstWinner, undefined);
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

async function startTestServer(graceMs?: number, file: string | null = null, recoveryMs?: number) {
  const store = new AccountStore(file);
  let roomsRef: ReturnType<typeof attachRooms> | null = null;
  const httpServer = http.createServer((req, res) => {
    void handleApiRequest(req, res, store, () => roomsRef).then((handled) => {
      if (!handled) {
        res.statusCode = 404;
        res.end();
      }
    });
  });
  const rooms = attachRooms(httpServer, store, graceMs, recoveryMs);
  roomsRef = rooms;
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  const sockets: Socket[] = [];

  function connect(cookie?: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const sock = createClient(url, {
        path: '/duel',
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: cookie ? { cookie } : undefined,
      });
      sockets.push(sock);
      sock.once('connect', () => resolve(sock));
      sock.once('connect_error', reject);
    });
  }

  async function cleanup() {
    await rooms.close();
    for (const s of sockets) s.close();
    store.close();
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
const RATED_OPTS = { ...DEFAULT_OPTS, rated: true };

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
    const refreshed = waitForEvent<RoomState>(p1, 'state');
    const sync = await p1.timeout(2000).emitWithAck('room:sync');
    assert.equal(sync.ok, true);
    assert.equal((await refreshed).moves.length, 1);
    assert.equal(sync.seq, ackOk.seq);
  } finally {
    await env.cleanup();
  }
});

test('Royal Accord broadcasts a slap only for the matching opponent decline', async () => {
  const env = await startTestServer();
  try {
    const [a, b] = await Promise.all([env.connect(), env.connect()]);
    const created = waitForEvent<RoomState>(a, 'state');
    a.emit('enter', 'Alice', DEFAULT_OPTS, null, 1);
    const { code } = await created;
    const joined = [a, b].map(client => waitForEvent<RoomState>(client, 'state', s => s.names.length === 2));
    b.emit('enter', 'Bob', DEFAULT_OPTS, code, 2);
    const [{ matchId }] = await Promise.all(joined);

    async function sendBoth(socket: Socket, action: string, data?: unknown) {
      const updates = [a, b].map(client => waitForEvent<RoomState>(client, 'state'));
      const ack = await emitAction(socket, action, data, matchId);
      assert.equal(ack.ok, true, ack.reason);
      const [first, second] = await Promise.all(updates);
      assert.deepEqual(first, second);
      return first;
    }
    const offered = await sendBoth(a, 'offer-draw');
    assert.equal(offered.drawOffer, 0);
    assert.ok(offered.drawOfferId);
    const withdrawn = await sendBoth(a, 'withdraw-draw', offered.drawOfferId);
    assert.equal(withdrawn.drawOffer, null);
    assert.equal(withdrawn.drawDeclined, undefined);
    const fresh = await sendBoth(a, 'offer-draw');
    assert.notEqual(fresh.drawOfferId, offered.drawOfferId);
    for (const action of ['accept-draw', 'decline']) {
      assert.equal((await emitAction(b, action, offered.drawOfferId, matchId)).ok, false);
    }
    const declined = await sendBoth(b, 'decline', fresh.drawOfferId);
    assert.deepEqual(declined.drawDeclined, { offerId: fresh.drawOfferId, by: 1 });
    assert.equal(declined.drawOffer, null);
    assert.equal(declined.result, null);
    const reversed = await sendBoth(b, 'offer-draw');
    assert.equal(reversed.drawDeclined, undefined);
    const moved = await sendBoth(a, 'move', { from: 'e2', to: 'e4', expectedPly: 0 });
    assert.equal(moved.drawOffer, null);
    assert.equal(moved.drawDeclined, undefined);
    assert.equal((await emitAction(a, 'accept-draw', reversed.drawOfferId, matchId)).ok, false);
    const last = await sendBoth(b, 'offer-draw');
    const accepted = await sendBoth(a, 'accept-draw', last.drawOfferId);
    assert.equal(accepted.drawDeclined, undefined);
    assert.deepEqual(accepted.result, { winner: 'draw', reason: 'draw-agreement' });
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

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? '';
  return raw.split(';')[0] ?? '';
}

test('a stale tab cannot write its progress into the replacement cookie session', async () => {
  const env = await startTestServer();
  try {
    const a = env.store.createGuest();
    const b = env.store.createGuest();
    const response = await fetch(env.url + '/api/progress', {
      method: 'POST',
      headers: {
        cookie: SESSION_COOKIE_NAME + '=' + b.sessionToken,
        'X-Expected-Account': a.account.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ puzzleRushBest: 20 }),
    });
    assert.equal(response.status, 409);
    assert.equal(env.store.getUserProgress(b.account.id).puzzleRushBest, 0);
  } finally {
    await env.cleanup();
  }
});

test('Normal and Rated searches stay separate even with identical clocks and formats', async () => {
  const env = await startTestServer();
  try {
    const [normal, rated, p3, p4] = await Promise.all(Array.from({ length: 4 }, () => env.connect()));
    const waiting = waitForEvent<QueueStatus>(normal, 'queue:status');
    normal.emit('queue:join', 'NormalOne', DEFAULT_OPTS, 1);
    assert.equal((await waiting).rated, false);
    const ratedWaiting = waitForEvent<QueueStatus>(rated, 'queue:status');
    rated.emit('queue:join', 'RatedOne', RATED_OPTS, 2);
    const status = await ratedWaiting;
    assert.equal(status.rated, true);
    assert.equal(status.waitingCount, 1);
    assert.equal(env.rooms.getMetrics().queuedPlayers, 2);

    const normalReady = waitForEvent<RoomState>(normal, 'state');
    p3.emit('queue:join', 'NormalTwo', { ...DEFAULT_OPTS, rated: false }, 3);
    const normalRoom = await normalReady;
    assert.deepEqual(normalRoom.names, ['NormalOne', 'NormalTwo']);
    assert.equal(normalRoom.rated, false);
    const ratedReady = waitForEvent<RoomState>(rated, 'state');
    p4.emit('queue:join', 'RatedTwo', RATED_OPTS, 4);
    const ratedRoom = await ratedReady;
    assert.deepEqual(ratedRoom.names, ['RatedOne', 'RatedTwo']);
    assert.equal(ratedRoom.rated, true);
  } finally {
    await env.cleanup();
  }
});

test('Normal best-of-three records both rounds and rewards without changing either rating', async () => {
  const env = await startTestServer();
  try {
    const guests = [env.store.createGuest(), env.store.createGuest()];
    const [a, b] = await Promise.all(guests.map((g) => env.connect(`${SESSION_COOKIE_NAME}=${g.sessionToken}`)));
    const opts = { ...DEFAULT_OPTS, series: true, rated: false };
    const waiting = waitForEvent<QueueStatus>(a, 'queue:status');
    a.emit('queue:join', 'Alice', opts, 1);
    await waiting;
    const paired = waitForEvent<RoomState>(a, 'state');
    b.emit('queue:join', 'Bob', opts, 2);
    let state = await paired;
    for (const [white, black] of [[a, b], [b, a]]) {
      assert.equal(state.options.rated, false);
      const id = state.matchId;
      // Reach the minimum for rating eligibility in both rounds.
      for (const [ply, move] of ['e2e4', 'e7e5', 'g1f3', 'b8c6'].entries()) {
        const ack = await emitAction(ply % 2 ? black : white, 'move', {
          from: move.slice(0, 2), to: move.slice(2), expectedPly: ply,
        }, id);
        assert.equal(ack.ok, true);
      }
      const ended = waitForEvent<RoomState>(a, 'state', (s) => !!s.result);
      assert.equal((await emitAction(b, 'resign', undefined, id)).ok, true);
      state = await ended;
      assert.equal(state.rated, false);
      assert.equal(state.ratingDeltas, null);
      assert.deepEqual(state.ratings, [400, 400]);
      assert.equal(state.rewards?.[0]?.diamonds, 85);
      assert.equal(state.rewards?.[1]?.diamonds, 30);
      if (state.round === 1) {
        const advanced = waitForEvent<RoomState>(a, 'state', (s) => s.round === 2);
        await emitAction(a, 'next', undefined, id);
        await emitAction(b, 'next', undefined, id);
        state = await advanced;
        assert.equal(state.rewards, undefined);
      }
    }
    assert.deepEqual(state.wins, [2, 0]);
    for (const { account } of guests) {
      const after = env.store.getAccountProfile(account.id)!;
      assert.equal(after.rating, account.rating);
      assert.equal(after.gamesPlayed, 0);
      assert.equal(after.poolRatings?.series, undefined);
      assert.ok(after.diamonds > account.diamonds);
      assert.deepEqual(env.store.getRecentMatches(account.id).map((m) => m.rated), [false, false]);
    }
  } finally {
    await env.cleanup();
  }
});

for (const source of ['queue', 'friend'] as const) {
  test(`Rated best-of-three via ${source} applies one Elo result at two wins`, async () => {
    const env = await startTestServer();
    try {
      const a = env.store.createGuest();
      const b = env.store.createGuest();
      // Give Bob a higher starting rating to test an upset.
      env.store.recordOnlineMatch({
        idempotencyKey: 'prior-win', pool: 'blitz', rated: true,
        whiteId: b.account.id, blackId: env.store.createGuest().account.id,
        whiteName: 'Bob', blackName: 'Carol', winner: 'w', reason: 'resignation', plyCount: 4,
      });
      const alice = await env.connect(`${SESSION_COOKIE_NAME}=${a.sessionToken}`);
      const bob = await env.connect(`${SESSION_COOKIE_NAME}=${b.sessionToken}`);
      const opts = { ...RATED_OPTS, series: true, escalating: source === 'friend' };
      if (source === 'queue') {
        const waiting = waitForEvent<QueueStatus>(alice, 'queue:status');
        alice.emit('queue:join', 'Alice', opts, 1);
        await waiting;
        bob.emit('queue:join', 'Bob', opts, 2);
      } else {
        const created = waitForEvent<RoomState>(alice, 'state');
        alice.emit('enter', 'Alice', opts, null, 1);
        bob.emit('enter', 'Bob', opts, (await created).code, 2);
      }
      let state = await waitForEvent<RoomState>(alice, 'state', (s) => s.names.length === 2);
      assert.deepEqual(state.ratings, [400, 420]);
      const next = async () => {
        const id = state.matchId;
        const advanced = waitForEvent<RoomState>(alice, 'state', (s) => s.matchId > id);
        await emitAction(alice, 'next', undefined, id);
        await emitAction(bob, 'next', undefined, id);
        state = await advanced;
        assert.equal(state.ratingDeltas, null);
      };
      const play = async (loser: Socket | null, short = false) => {
        const id = state.matchId;
        const sides = state.round % 2 ? [alice, bob] : [bob, alice];
        if (!short) {
          for (const [ply, move] of ['e2e4', 'e7e5', 'g1f3', 'b8c6'].entries()) {
            const ack = await emitAction(sides[ply % 2], 'move', {
              from: move.slice(0, 2), to: move.slice(2), expectedPly: ply,
            }, id);
            assert.equal(ack.ok, true);
          }
        }
        const ended = waitForEvent<RoomState>(alice, 'state', (s) => !!s.result);
        if (loser) await emitAction(loser, 'resign', undefined, id);
        else {
          await emitAction(alice, 'draw', undefined, id);
          await emitAction(bob, 'draw', undefined, id);
        }
        state = await ended;
      };

      // Queue ends 2–0. The escalating friend series includes a draw and a 1–1 tie.
      for (const loser of source === 'queue' ? [bob] : [bob, null, alice]) {
        await play(loser);
        assert.equal(state.ratingDeltas, null);
        assert.deepEqual(state.ratings, [400, 420]);
        const profile = env.store.getAccountProfile(a.account.id)!;
        assert.equal(profile.gamesPlayed, 0);
        assert.equal(profile.poolRatings?.series, undefined);
        assert.ok(profile.diamonds > a.account.diamonds);
        assert.equal(env.store.getRating(b.account.id), 420);
        await next();
      }
      await play(bob, source === 'friend');
      assert.deepEqual(state.wins, [2, source === 'queue' ? 0 : 1]);
      assert.deepEqual(state.ratingDeltas, [21, -21]);
      assert.deepEqual(state.ratings, [421, 399]);
      const winner = env.store.getAccountProfile(a.account.id)!;
      assert.equal(winner.gamesPlayed, 1);
      assert.equal(winner.wins, 1);
      assert.equal(env.store.getAccountProfile(b.account.id)!.losses, 1);
      if (source === 'queue') assert.equal(winner.poolRatings?.series?.gamesPlayed, 1);
      const history = env.store.getRecentMatches(a.account.id);
      assert.equal(history.length, state.round);
      assert.equal(history.filter((m) => m.rated).length, 1);
      assert.equal(history.find((m) => m.rated)?.ratedSeriesRound, state.round);
      assert.ok(history.every((m) => m.ratedSeriesRound != null));

      // A rematch must earn eligibility again, even after a long previous series.
      await next();
      assert.equal(state.round, 1);
      await play(alice, true);
      await next();
      await play(alice, true);
      assert.deepEqual(state.wins, [0, 2]);
      assert.equal(state.ratingDeltas, null);
      assert.equal(env.store.getRating(a.account.id), 421);
    } finally {
      await env.cleanup();
    }
  });
}

async function startRatedMatch(env: Awaited<ReturnType<typeof startTestServer>>, series = true) {
  const a = env.store.createGuest();
  const b = env.store.createGuest();
  const alice = await env.connect(`${SESSION_COOKIE_NAME}=${a.sessionToken}`);
  const bob = await env.connect(`${SESSION_COOKIE_NAME}=${b.sessionToken}`);
  const opts = { ...RATED_OPTS, series };
  const queued = waitForEvent<QueueStatus>(alice, 'queue:status');
  const token = waitForEvent<{ code: string; token: string }>(alice, 'resumeToken');
  const bobToken = waitForEvent<{ code: string; token: string }>(bob, 'resumeToken');
  alice.emit('queue:join', 'Alice', opts, 1);
  await queued;
  const paired = waitForEvent<RoomState>(bob, 'state');
  bob.emit('queue:join', 'Bob', opts, 2);
  const state = await paired;
  return { alice, bob, state, resume: await token, a: a.account.id, b: b.account.id,
    aliceCookie: `${SESSION_COOKIE_NAME}=${a.sessionToken}`,
    bobCookie: `${SESSION_COOKIE_NAME}=${b.sessionToken}`, bobResume: await bobToken };
}

type Env = Awaited<ReturnType<typeof startTestServer>>;
type Resume = { code: string; token: string };

async function restartFixture(recoveryMs?: number) {
  const dir = mkdtempSync(join(tmpdir(), 'chess-restart-'));
  const file = join(dir, 'rooms.db');
  let env = await startTestServer(undefined, file, recoveryMs);
  return {
    first: env,
    async restart() {
      await env.cleanup();
      env = await startTestServer(undefined, file, recoveryMs);
      return env;
    },
    async close() {
      await env.cleanup();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function returnSeat(env: Env, cookie: string, saved: Resume) {
  const socket = await env.connect(cookie);
  const state = waitForEvent<RoomState>(socket, 'state');
  const ack: ActionAck = await socket.timeout(2000).emitWithAck('resume', saved.code, saved.token);
  assert.equal(ack.ok, true);
  return { socket, state: await state };
}

async function playLine(white: Socket, black: Socket, moves: string[], matchId = 1) {
  for (const [ply, lan] of moves.entries()) {
    const ack = await emitAction(ply % 2 ? black : white, 'move', {
      from: lan.slice(0, 2), to: lan.slice(2), expectedPly: ply,
    }, matchId);
    assert.ok(ack.ok, lan + ' ' + ack.reason);
  }
}

test('restart pauses a rated board until both original accounts resume and preserves en passant', async () => {
  const fixture = await restartFixture();
  try {
    const game = await startRatedMatch(fixture.first, false);
    const { alice, bob, resume, bobResume, aliceCookie, bobCookie } = game;
    await playLine(alice, bob, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
    const offered = waitForEvent<RoomState>(alice, 'state', s => s.drawOffer === 1);
    await emitAction(bob, 'offer-draw');
    const before = await offered;
    const stored = fixture.first.store.rooms.load(Date.now())[0];
    assert.ok(!stored.snapshot.includes(resume.token) && !stored.snapshot.includes(bobResume.token));
    const env = await fixture.restart();
    assert.equal(env.rooms.getMetrics().recoveringRooms, 1);
    assert.equal(env.rooms.getMetrics().seatedPlayers, 0);
    const impostor = await env.connect(bobCookie);
    const denied = await impostor.timeout(2000).emitWithAck('resume', resume.code, resume.token);
    assert.equal(denied.ok, false);
    const a = await returnSeat(env, aliceCookie, resume);
    assert.deepEqual(a.state.moves, before.moves);
    assert.equal(a.state.drawOfferId, before.drawOfferId);
    assert.equal(a.state.away, 1);
    assert.equal(a.state.forfeitAt, undefined);
    assert.ok(a.state.recoveryUntil! > Date.now());
    assert.equal((await emitAction(a.socket, 'forfeit')).ok, false);
    assert.equal((await emitAction(a.socket, 'move', { from: 'e5', to: 'd6' })).ok, false);
    await new Promise(resolve => setTimeout(resolve, 300));
    const b = await returnSeat(env, bobCookie, bobResume);
    assert.deepEqual(b.state.clocks, a.state.clocks);
    assert.equal(b.state.away, null);
    assert.equal(b.state.recoveryUntil, undefined);
    assert.ok(b.state.seq! > before.seq!);
    assert.equal(env.rooms.getMetrics().recoveredRooms, 1);
    const moved = waitForEvent<RoomState>(b.socket, 'state', s => s.moves.length === 5);
    assert.ok((await emitAction(a.socket, 'move', { from: 'e5', to: 'd6', expectedPly: 4 })).ok);
    assert.equal((await moved).drawOffer, null);
    assert.ok((await emitAction(b.socket, 'resign')).ok);
    assert.equal(env.store.getRecentMatches(game.a).length, 1);
    assert.equal(env.store.getRating(game.a), 420);
    assert.equal(env.store.getUserProgress(game.a).questProgress['piece-hunter'], 1);
  } finally {
    await fixture.close();
  }
});

test('a restored invitation assigns the new seat a reusable token and rebuilds repetition history', async () => {
  const fixture = await restartFixture();
  try {
    const host = await fixture.first.connect();
    const token = waitForEvent<Resume>(host, 'resumeToken');
    host.emit('enter', 'Alice', DEFAULT_OPTS, null, 1);
    const saved = await token;
    const env = await fixture.restart();
    const a = await returnSeat(env, '', saved);
    assert.equal(a.state.away, null);
    const friend = await env.connect();
    const joined = waitForEvent<Resume>(friend, 'resumeToken');
    friend.emit('enter', 'Bob', DEFAULT_OPTS, saved.code, 2);
    const second = await joined;
    await playLine(a.socket, friend, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6']);
    const next = await fixture.restart();
    const b = await returnSeat(next, '', second);
    const again = await returnSeat(next, '', saved);
    const draw = waitForEvent<RoomState>(b.socket, 'state', s => !!s.result);
    assert.ok((await emitAction(again.socket, 'move', { from: 'f3', to: 'g1', expectedPly: 6 })).ok);
    assert.ok((await emitAction(b.socket, 'move', { from: 'f6', to: 'g8', expectedPly: 7 })).ok);
    assert.deepEqual((await draw).result, { winner: 'draw', reason: 'threefold' });
  } finally {
    await fixture.close();
  }
});

test('an unpaid previous game settles after restart without replacing the rematch board', async () => {
  const fixture = await restartFixture();
  try {
    const game = await startRatedMatch(fixture.first, false);
    await playLine(game.alice, game.bob, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    fixture.first.store['db'].exec(`
      CREATE TEMP TRIGGER fail_previous BEFORE INSERT ON matches
      BEGIN SELECT RAISE(ABORT, 'test failure'); END;
    `);
    await emitAction(game.bob, 'resign');
    await emitAction(game.alice, 'next');
    await emitAction(game.bob, 'next');
    await playLine(game.alice, game.bob, ['d2d4'], 2);
    const next = await fixture.restart();
    const a = await returnSeat(next, game.aliceCookie, game.resume);
    assert.equal(a.state.matchId, 2);
    assert.equal(a.state.moves[0].to, 'd4');
    assert.deepEqual(a.state.ratings, [420, 380]);
    assert.equal(a.state.result, null);
    assert.equal(a.state.rewards, undefined);
    assert.equal(next.store.rooms.pending().length, 0);
    assert.equal(next.store.getRecentMatches(game.a).length, 1);
    assert.equal(next.store.getRating(game.a), 420);
  } finally {
    await fixture.close();
  }
});

test('a failed checkpoint withholds success, then syncs exactly one move after SQLite recovers', async () => {
  const env = await startTestServer();
  try {
    const game = await startRatedMatch(env, false);
    env.store['db'].exec(`
      CREATE TEMP TRIGGER fail_checkpoint BEFORE UPDATE ON live_rooms
      BEGIN SELECT RAISE(ABORT, 'test failure'); END;
    `);
    const move = { from: 'e2', to: 'e4', expectedPly: 0 };
    const ack = await emitAction(game.alice, 'move', move);
    assert.deepEqual(ack, { ok: false, reason: 'save-failed' });
    const snapshot = env.store.rooms.load(Date.now())[0];
    assert.equal(Duel.restore(snapshot.snapshot, snapshot).state.moves.length, 0);
    assert.equal(env.rooms.getMetrics().failedRoomSaves, 1);
    const synced = waitForEvent<RoomState>(game.bob, 'state', s => s.moves.length === 1);
    env.store['db'].exec('DROP TRIGGER fail_checkpoint');
    const after = await synced;
    assert.equal((await emitAction(game.alice, 'move', move)).ok, false);
    assert.deepEqual(JSON.parse(env.store.rooms.load(Date.now())[0].snapshot).state.moves, after.moves);
  } finally {
    await env.cleanup();
  }
});

test('a restored rated series keeps its first winner, ready seat, colors, aggregate plies and score', async () => {
  const fixture = await restartFixture();
  try {
    const game = await startRatedMatch(fixture.first);
    await playLine(game.alice, game.bob, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    await emitAction(game.alice, 'resign');
    await emitAction(game.bob, 'next');
    const env = await fixture.restart();
    const b = await returnSeat(env, game.bobCookie, game.bobResume);
    assert.deepEqual(b.state.wins, [0, 1]);
    assert.equal(b.state.firstWinner, 1);
    assert.deepEqual(b.state.ready, [false, true]);
    const a = await returnSeat(env, game.aliceCookie, game.resume);
    const next = waitForEvent<RoomState>(a.socket, 'state', s => s.round === 2);
    await emitAction(a.socket, 'next');
    assert.equal((await next).matchId, 2);
    await playLine(b.socket, a.socket, ['d2d4'], 2);
    await emitAction(b.socket, 'resign', undefined, 2);
    await emitAction(a.socket, 'next', undefined, 2);
    await emitAction(b.socket, 'next', undefined, 2);
    const ended = waitForEvent<RoomState>(b.socket, 'state', s => s.wins[0] === 2);
    await emitAction(b.socket, 'resign', undefined, 3);
    assert.deepEqual((await ended).ratingDeltas, [20, -20]);
    assert.equal(env.store.getRecentMatches(game.a).length, 3);
    assert.equal(env.store.getAccountProfile(game.a)!.wins, 1);
  } finally {
    await fixture.close();
  }
});

test('restart recovery expires neutrally and cannot be extended by a second restart', async () => {
  const fixture = await restartFixture(1500);
  try {
    const game = await startRatedMatch(fixture.first);
    const second = await fixture.restart();
    const a = await returnSeat(second, game.aliceCookie, game.resume);
    const third = await fixture.restart();
    const b = await returnSeat(third, game.bobCookie, game.bobResume);
    assert.equal(b.state.recoveryUntil, a.state.recoveryUntil);
    const message = await waitForEvent<string>(b.socket, 'problem');
    assert.match(message, /No forfeit/);
    assert.equal(third.store.getRating(game.a), 400);
    assert.equal(third.store.getRating(game.b), 400);
    assert.deepEqual(third.store.getRecentMatches(game.a), []);
    assert.equal(third.store.rooms.load(Date.now()).length, 0);
    const fourth = await fixture.restart();
    assert.equal(fourth.rooms.getMetrics().recoveringRooms, 0);
  } finally {
    await fixture.close();
  }
});

test('a verified King Simon game resumes the exact reply after restart and pays once', async () => {
  const fixture = await restartFixture();
  try {
    const { account, sessionToken } = fixture.first.store.createGuest();
    const lesson = OPENING_LESSONS.find(o => o.id === 'legals-mate')!;
    const post = async (env: Env, body: object, finish = false) => {
      const res = await fetch(env.url + '/api/matches/bot' + (finish ? '' : '/move'), {
        method: 'POST', headers: { cookie: SESSION_COOKIE_NAME + '=' + sessionToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      return res.json() as Promise<{ id: string; move: string; account: AccountProfile; duplicate: boolean }>;
    };
    let env = fixture.first;
    let id: string | undefined;
    for (let i = 0; i < lesson.steps.length - 1; i += 2) {
      const request = { id, openingId: lesson.id, player: 'w', difficulty: 'Easy', ply: i + 1, move: lesson.steps[i].uci };
      const reply = await post(env, request);
      id = reply.id;
      assert.equal(reply.move, lesson.steps[i + 1].uci);
      if (i === 2) {
        env = await fixture.restart();
        assert.deepEqual(await post(env, request), reply);
        assert.equal(env.store.rooms.loadBot('unrelated', id), null);
      }
    }
    const final = { id, move: lesson.steps.at(-1)!.uci, ply: lesson.steps.length };
    env = await fixture.restart();
    const result = await post(env, final, true);
    assert.equal(result.account.botWinStreak, 1);
    assert.equal(env.store.rooms.loadBot(account.id, id!), null);
    const retry = await post(await fixture.restart(), final, true);
    assert.equal(retry.duplicate, true);
    assert.equal(retry.account.diamonds, result.account.diamonds);
    assert.equal(retry.account.botWinStreak, 1);
  } finally {
    await fixture.close();
  }
});

test('a pending checkmate survives shutdown before retry and settles only once across two restarts', async () => {
  const fixture = await restartFixture();
  try {
    const game = await startRatedMatch(fixture.first, false);
    fixture.first.store['db'].exec(`
      CREATE TEMP TRIGGER fail_finish BEFORE INSERT ON matches
      BEGIN SELECT RAISE(ABORT, 'test failure'); END;
    `);
    await playLine(game.alice, game.bob, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    assert.equal(fixture.first.store.rooms.pending().length, 1);
    assert.equal(fixture.first.store.getRating(game.b), 400);
    const second = await fixture.restart();
    assert.equal(second.store.rooms.pending().length, 0);
    const b = await returnSeat(second, game.bobCookie, game.bobResume);
    assert.equal(b.state.result?.reason, 'checkmate');
    assert.equal(b.state.settlement, undefined);
    assert.equal(b.state.rewards?.[1]?.diamonds, 125);
    const third = await fixture.restart();
    const a = await returnSeat(third, game.aliceCookie, game.resume);
    assert.deepEqual(a.state.rewards, b.state.rewards);
    assert.equal(third.store.getAccountProfile(game.b)!.diamonds, 425);
    assert.equal(third.store.getRating(game.b), 420);
    assert.equal(third.store.getRecentMatches(game.b).length, 1);
    assert.equal(third.store.getAccountProfile(game.a)!.losses, 1);
  } finally {
    await fixture.close();
  }
});

test('live settlement retries a rolled-back game without a second move or double payout', async () => {
  const env = await startTestServer();
  try {
    const { alice, bob, state, a, b } = await startRatedMatch(env, false);
    for (const [i, move] of ['f2f3', 'e7e5', 'g2g4'].entries()) {
      await emitAction(i % 2 ? bob : alice, 'move', { from: move.slice(0, 2), to: move.slice(2) }, state.matchId);
    }
    env.store['db'].exec(`
      CREATE TEMP TRIGGER fail_match BEFORE INSERT ON matches
      BEGIN SELECT RAISE(ABORT, 'test failure'); END;
    `);
    const pending = waitForEvent<RoomState>(bob, 'state', s => s.settlement === 'retrying');
    const paid = waitForEvent<RoomState>(bob, 'state', s => !!s.rewards);
    await emitAction(bob, 'move', { from: 'd8', to: 'h4' }, state.matchId);
    assert.equal((await pending).result?.reason, 'checkmate');
    assert.equal(env.store.getAccountProfile(b)!.diamonds, 300);
    assert.equal(env.store.getAccountProfile(a)!.losses, 0);
    env.store['db'].exec('DROP TRIGGER fail_match');
    const final = await paid;
    assert.equal(final.settlement, undefined);
    assert.equal(final.rewards?.[0]?.diamonds, 30);
    assert.equal(final.rewards?.[1]?.diamonds, 85 + 15 + 25);
    assert.equal(final.rewards?.[1]?.xp, 80 + 40 + 60);
    assert.equal(env.store.getAccountProfile(b)!.diamonds, 425);
    assert.equal(env.store.getAccountProfile(a)!.losses, 1);
    assert.equal(env.store.getRecentMatches(b).length, 1);
  } finally {
    await env.cleanup();
  }
});

for (const departure of ['leave', 'drop', 'forfeit']) {
  test('rated single settles exactly once after four plies on ' + departure, async () => {
    const env = await startTestServer(250);
    try {
      const { alice, bob, state, a, b } = await startRatedMatch(env, false);
      for (const [i, m] of ['e2e4', 'e7e5', 'g1f3', 'b8c6'].entries()) {
        assert.ok((await emitAction(i % 2 ? bob : alice, 'move', { from: m.slice(0, 2), to: m.slice(2) }, state.matchId)).ok);
      }
      const ended = waitForEvent<RoomState>(bob, 'state', s => !!s.result);
      if (departure === 'drop') alice.io.engine.close();
      else if (departure === 'leave') alice.disconnect();
      else {
        assert.ok((await emitAction(alice, 'forfeit')).ok);
        assert.equal((await emitAction(alice, 'forfeit')).ok, false);
        alice.disconnect();
      }
      const final = await ended;
      assert.deepEqual(final.result, { winner: 'b', reason: 'forfeit' });
      assert.deepEqual(final.wins, [0, 1]);
      assert.deepEqual(final.ratingDeltas, [-20, 20]);
      assert.equal(env.store.getAccountProfile(a)!.losses, 1);
      assert.equal(env.store.getAccountProfile(b)!.wins, 1);
      assert.equal(env.store.getRecentMatches(b).length, 1);
    } finally {
      await env.cleanup();
    }
  });
}

test('simultaneous network loss cancels a rated single without awarding either side', async () => {
  const env = await startTestServer(200);
  try {
    const { alice, bob, a, b } = await startRatedMatch(env, false);
    for (const [i, m] of ['e2e4', 'e7e5', 'g1f3', 'b8c6'].entries()) {
      assert.ok((await emitAction(i % 2 ? bob : alice, 'move', { from: m.slice(0, 2), to: m.slice(2) })).ok);
    }
    alice.io.engine.close();
    bob.io.engine.close();
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(env.rooms.getMetrics().activeRooms, 0);
    assert.equal(env.store.getRecentMatches(a).length, 0);
    assert.equal(env.store.getRecentMatches(b).length, 0);
  } finally {
    await env.cleanup();
  }
});

test('an early departure aborts a rated single without recording a loss', async () => {
  const env = await startTestServer();
  try {
    const { alice, bob, a } = await startRatedMatch(env, false);
    const closed = waitForEvent<string>(bob, 'problem');
    alice.disconnect();
    await closed;
    assert.equal(env.store.getRecentMatches(a).length, 0);
    assert.equal(env.store.getRating(a), 400);
  } finally {
    await env.cleanup();
  }
});

test('leaving before the opening move forfeits the rated series exactly once', async () => {
  const env = await startTestServer();
  try {
    const { alice, bob, state, a, b } = await startRatedMatch(env);
    const ended = waitForEvent<RoomState>(bob, 'state', (s) => s.result?.reason === 'forfeit');
    assert.equal((await emitAction(alice, 'forfeit', undefined, state.matchId)).ok, true);
    const final = await ended;
    assert.deepEqual(final.wins, [0, 2]);
    assert.equal(final.result?.winner, 'b');
    assert.deepEqual(final.ratingDeltas, [-20, 20]);
    assert.equal((await emitAction(alice, 'forfeit', undefined, state.matchId)).ok, false);
    alice.disconnect();
    assert.equal((await emitAction(bob, 'next', undefined, state.matchId)).ok, false);
    assert.equal(env.store.getRating(a), 380);
    assert.equal(env.store.getAccountProfile(a)!.poolRatings?.series?.elo, 380);
    assert.equal(env.store.getRating(b), 420);
    assert.equal(env.store.getAccountProfile(b)!.poolRatings?.series?.wins, 1);
    assert.equal(env.store.getRecentMatches(b).length, 1);
    assert.equal(env.store.getAccountProfile(b)!.diamonds, 300);
  } finally {
    await env.cleanup();
  }
});

test('departing while ahead between rounds preserves the round and awards the opponent the series', async () => {
  const env = await startTestServer();
  try {
    const { alice, bob, state, a, b } = await startRatedMatch(env);
    for (const [i, m] of ['e2e4', 'e7e5', 'g1f3', 'b8c6'].entries()) {
      await emitAction(i % 2 ? bob : alice, 'move', { from: m.slice(0, 2), to: m.slice(2) }, state.matchId);
    }
    const first = waitForEvent<RoomState>(bob, 'state', (s) => !!s.result);
    await emitAction(bob, 'resign', undefined, state.matchId);
    assert.deepEqual((await first).wins, [1, 0]);
    await emitAction(bob, 'next', undefined, state.matchId);
    const diamonds = env.store.getAccountProfile(b)!.diamonds;
    const ended = waitForEvent<RoomState>(bob, 'state', (s) => s.result?.reason === 'forfeit');
    alice.disconnect();
    const final = await ended;
    assert.equal(final.result?.winner, 'w');
    assert.deepEqual(final.wins, [1, 2]);
    assert.deepEqual(final.ready, [false, false]);
    assert.equal(final.away, null);
    assert.equal(env.store.getAccountProfile(b)!.diamonds, diamonds);
    assert.equal(env.store.getAccountProfile(a)!.losses, 1);
    assert.equal(env.store.getAccountProfile(b)!.wins, 1);
    const history = env.store.getRecentMatches(b);
    assert.equal(history.length, 2);
    assert.equal(history.find((m) => m.rated)?.reason, 'forfeit');
    assert.equal(history.find((m) => !m.rated)?.reason, 'resignation');
  } finally {
    await env.cleanup();
  }
});

test('a dropped connection can resume, but an expired grace period awards a rated series win', async () => {
  const env = await startTestServer(500);
  try {
    const { alice, bob, state, resume, a, b, aliceCookie } = await startRatedMatch(env);
    const away = waitForEvent<RoomState>(bob, 'state', (s) => s.away === 0);
    alice.io.engine.close();
    const paused = await away;
    assert.equal(paused.result, null);
    assert.ok(paused.forfeitAt! > paused.serverTime!);
    const back = await env.connect(aliceCookie);
    const restored = waitForEvent<RoomState>(bob, 'state', (s) => s.away === null);
    back.emit('resume', resume.code, resume.token);
    const resumed = await restored;
    assert.equal(resumed.result, null);
    assert.equal(resumed.forfeitAt, undefined);
    assert.equal((await emitAction(back, 'move', { from: 'e2', to: 'e4' }, state.matchId)).ok, true);
    const dropped = waitForEvent<RoomState>(bob, 'state', (s) => s.away === 0);
    const ended = waitForEvent<RoomState>(bob, 'state', (s) => s.result?.reason === 'forfeit');
    back.io.engine.close();
    await dropped;
    assert.equal(env.store.getRating(a), 400);
    assert.equal(env.store.getRating(b), 400);
    const final = await ended;
    assert.equal(final.away, null);
    assert.equal(final.forfeitAt, undefined);
    assert.deepEqual(final.wins, [0, 2]);
    assert.deepEqual(final.ratings, [380, 420]);
  } finally {
    await env.cleanup();
  }
});

test('a spectator or replaced connection leaving a rated friend series cannot forfeit a seat', async () => {
  const env = await startTestServer();
  try {
    const host = await env.connect();
    const guest = await env.connect();
    const observer = await env.connect();
    const replacement = await env.connect();
    const opts = { ...RATED_OPTS, series: true };
    const token = waitForEvent<{ code: string; token: string }>(host, 'resumeToken');
    host.emit('enter', 'Alice', opts, null, 1);
    const saved = await token;
    const ready = waitForEvent<RoomState>(guest, 'state');
    guest.emit('enter', 'Bob', opts, saved.code, 2);
    const { matchId } = await ready;
    const watching = waitForEvent<RoomState>(observer, 'state');
    observer.emit('enter', 'Watcher', opts, saved.code, 3);
    await watching;
    assert.equal((await emitAction(observer, 'forfeit', undefined, matchId)).ok, false);
    observer.disconnect();
    const seated = waitForEvent<RoomState>(replacement, 'state');
    replacement.emit('resume', saved.code, saved.token);
    await seated;
    host.disconnect();
    assert.equal((await emitAction(replacement, 'move', { from: 'e2', to: 'e4' }, matchId)).ok, true);
    const ended = waitForEvent<RoomState>(guest, 'state', (s) => !!s.result);
    replacement.disconnect();
    assert.deepEqual((await ended).wins, [0, 2]);
  } finally {
    await env.cleanup();
  }
});

test('no forfeit for waiting rooms, Normal games, short singles or completed series', () => {
  const duel = new Duel('ABC123', 'Alice', { ...RATED_OPTS, series: true }, 1);
  assert.equal(duel.forfeit(0), false);
  duel.state.names.push('Bob');
  duel.state.rated = false;
  assert.equal(duel.forfeit(0), false);
  duel.state.rated = true;
  duel.state.options.series = false;
  assert.equal(duel.forfeit(0), false);
  duel.state.options.series = true;
  duel.state.wins = [1, 0];
  duel.finish({ winner: 'w', reason: 'checkmate' });
  assert.equal(duel.forfeit(0), false);
  assert.deepEqual(duel.state.wins, [2, 0]);
  assert.equal(duel.state.result?.reason, 'checkmate');
});

test('joining a rated friend room requires an explicit opt-in before taking the second seat', async () => {
  const env = await startTestServer();
  try {
    const host = await env.connect();
    const guest = await env.connect();
    const created = waitForEvent<RoomState>(host, 'state');
    host.emit('enter', 'Alice', RATED_OPTS, null, 1);
    const { code } = await created;
    const prompt = waitForEvent<string>(guest, 'room:rated');
    guest.emit('enter', 'Bob', { ...DEFAULT_OPTS, rated: false }, code, 2);
    assert.equal(await prompt, code);
    assert.equal(env.rooms.getMetrics().seatedPlayers, 1);
    const joined = waitForEvent<RoomState>(guest, 'state');
    guest.emit('enter', 'Bob', RATED_OPTS, code, 2);
    assert.equal((await joined).rated, true);
  } finally {
    await env.cleanup();
  }
});

test('live Socket.io + API: Quick-Play matchmaking pairs cookie-authenticated players and updates persistent Elo', async () => {
  const env = await startTestServer();
  try {
    // 1. Register two accounts via /api/auth/register and capture HttpOnly session cookies
    const regA = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'AlphaKing',
        email: 'alpha@example.com',
        password: 'password123',
        champion: 1,
      }),
    });
    assert.equal(regA.status, 201);
    const cookieA = extractCookie(regA);
    const accA = (await regA.json()) as { account: AccountProfile };

    const regB = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'BetaQueen',
        email: 'beta@example.com',
        password: 'password123',
        champion: 5,
      }),
    });
    assert.equal(regB.status, 201);
    const cookieB = extractCookie(regB);
    const accB = (await regB.json()) as { account: { id: string; rating: number; kind: string } };

    assert.equal(accA.account.rating, 400);
    assert.equal(accA.account.tier, 'BRONZE I');
    assert.equal(accA.account.peakRating, 400);
    assert.equal(accA.account.botRating, 400);
    assert.equal(accB.account.rating, 400);
    assert.equal(accA.account.kind, 'registered');

    // 2. Both join the Quick-Play queue authenticated strictly via cookie handshake
    const sA = await env.connect(cookieA);
    const sB = await env.connect(cookieB);
    const queuedStatusP = waitForEvent<{ queued: boolean; waitingCount: number }>(sA, 'queue:status');
    sA.emit('queue:join', 'AlphaKing', RATED_OPTS, 1);
    const qStatus = await queuedStatusP;
    assert.equal(qStatus.queued, true);
    assert.equal(qStatus.waitingCount, 1);

    const matchAP = waitForEvent<RoomState>(sA, 'state', (s) => s.names.length === 2);
    const matchBP = waitForEvent<RoomState>(sB, 'state', (s) => s.names.length === 2);
    sB.emit('queue:join', 'BetaQueen', RATED_OPTS, 5);

    const [stateA, stateB] = await Promise.all([matchAP, matchBP]);
    assert.equal(stateA.code, stateB.code);
    assert.equal(stateA.rated, true);
    assert.deepEqual(stateA.names, ['AlphaKing', 'BetaQueen']);
    assert.deepEqual(stateA.ratings, [400, 400]);
    assert.equal(env.rooms.getMetrics().queuedPlayers, 0);

    // 3. Play 4 legal plies (minimum for rated game) then Seat 1 resigns
    assert.equal((await emitAction(sA, 'move', { from: 'e2', to: 'e4', expectedPly: 0 }, stateA.matchId)).ok, true);
    assert.equal((await emitAction(sB, 'move', { from: 'e7', to: 'e5', expectedPly: 1 }, stateA.matchId)).ok, true);
    assert.equal((await emitAction(sA, 'move', { from: 'g1', to: 'f3', expectedPly: 2 }, stateA.matchId)).ok, true);
    assert.equal((await emitAction(sB, 'move', { from: 'b8', to: 'c6', expectedPly: 3 }, stateA.matchId)).ok, true);

    const endedP = waitForEvent<RoomState>(sA, 'state', (s) => s.result !== null);
    const resignAck = await emitAction(sB, 'resign', undefined, stateA.matchId);
    assert.equal(resignAck.ok, true);
    const endState = await endedP;

    const { deltaA } = computeEloDelta(400, 400, 1, 0, 0);
    assert.equal(deltaA, 20); // Provisional K=40 => +20 on equal rating
    assert.deepEqual(endState.ratingDeltas, [20, -20]);
    assert.equal(env.store.getRating(accA.account.id), 420);
    assert.equal(env.store.getRating(accB.account.id), 380);
    assert.equal(env.store.getAccountProfile(accB.account.id)!.tier, 'BRONZE II');
    assert.equal(env.store.getAccountProfile(accB.account.id)!.peakRating, 400);

    // 4. Live /api/leaderboard reflects AlphaKing ranked above BetaQueen
    const lb = (await (await fetch(`${env.url}/api/leaderboard`)).json()) as {
      entries: Array<{ id: string; rating: number; tier: string }>;
    };
    const idxA = lb.entries.findIndex((e) => e.id === accA.account.id);
    const idxB = lb.entries.findIndex((e) => e.id === accB.account.id);
    assert.ok(idxA !== -1 && idxB !== -1 && idxA < idxB);
    assert.equal(lb.entries[idxA].tier, 'BRONZE I');
    assert.equal(lb.entries[idxB].tier, 'BRONZE II');

    // 5. Match history endpoint returns the recorded match for AlphaKing
    const histRes = await fetch(`${env.url}/api/matches/me`, { headers: { cookie: cookieA } });
    const hist = (await histRes.json()) as { ok: boolean; matches: Array<{ rated: boolean; winner: string }> };
    assert.equal(hist.ok, true);
    assert.equal(hist.matches.length, 1);
    assert.equal(hist.matches[0].rated, true);
    assert.equal(hist.matches[0].winner, 'w');
  } finally {
    await env.cleanup();
  }
});

test('Auth + Guest lifecycle: Guest earns rated Elo, stays off public podium, then upgrades in place with session rotation', async () => {
  const env = await startTestServer();
  try {
    // Mint guest + register opponent
    const guestRes = await fetch(`${env.url}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'QuickGuest', champion: 2 }),
    });
    assert.equal(guestRes.status, 200);
    const guestCookie = extractCookie(guestRes);
    const guestData = (await guestRes.json()) as { account: AccountProfile };
    assert.equal(guestData.account.kind, 'guest');
    assert.equal(guestData.account.rating, 400);
    assert.equal(guestData.account.peakRating, 400);

    const oppRes = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'RivalOne', email: 'rival@example.com', password: 'password123' }),
    });
    const oppCookie = extractCookie(oppRes);

    // Guest wins a 4-ply Quick-Play game
    const sG = await env.connect(guestCookie);
    const sO = await env.connect(oppCookie);
    sG.emit('queue:join', 'QuickGuest', RATED_OPTS, 2);
    const readyP = waitForEvent<RoomState>(sG, 'state', (s) => s.names.length === 2);
    sO.emit('queue:join', 'RivalOne', RATED_OPTS, 4);
    const ready = await readyP;

    await emitAction(sG, 'move', { from: 'e2', to: 'e4', expectedPly: 0 }, ready.matchId);
    await emitAction(sO, 'move', { from: 'e7', to: 'e5', expectedPly: 1 }, ready.matchId);
    await emitAction(sG, 'move', { from: 'd2', to: 'd4', expectedPly: 2 }, ready.matchId);
    await emitAction(sO, 'move', { from: 'd7', to: 'd5', expectedPly: 3 }, ready.matchId);
    const endedP = waitForEvent<RoomState>(sG, 'state', (s) => s.result !== null);
    await emitAction(sO, 'resign', undefined, ready.matchId);
    await endedP;

    // Guest is hidden from public leaderboard entries, but sees private viewerRank
    const lbGuest = (await (
      await fetch(`${env.url}/api/leaderboard`, { headers: { cookie: guestCookie } })
    ).json()) as { entries: Array<{ id: string }>; viewerRank: { id: string; rating: number; kind: string } | null };
    assert.equal(lbGuest.entries.some((e) => e.id === guestData.account.id), false);
    assert.equal(lbGuest.viewerRank?.id, guestData.account.id);
    assert.equal(lbGuest.viewerRank?.rating, 420);
    assert.equal(lbGuest.viewerRank?.kind, 'guest');

    // Upgrade Guest in-place via /api/auth/register
    const upgradeRes = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: guestCookie },
      body: JSON.stringify({
        username: 'PromotedChamp',
        email: 'champ@example.com',
        password: 'securepassword99',
      }),
    });
    assert.equal(upgradeRes.status, 201);
    const newCookie = extractCookie(upgradeRes);
    assert.notEqual(newCookie, guestCookie); // Session rotated
    const upgraded = (await upgradeRes.json()) as {
      upgradedGuest: boolean;
      account: { id: string; kind: string; rating: number; diamonds: number; username: string };
    };
    assert.equal(upgraded.upgradedGuest, true);
    assert.equal(upgraded.account.id, guestData.account.id);
    assert.equal(upgraded.account.kind, 'registered');
    assert.equal(upgraded.account.rating, 420);
    assert.equal(upgraded.account.diamonds, guestData.account.diamonds + 85 + 15); // First victory

    // Old guest session cookie must now be invalid
    const staleMe = (await (
      await fetch(`${env.url}/api/auth/me`, { headers: { cookie: guestCookie } })
    ).json()) as { authenticated: boolean };
    assert.equal(staleMe.authenticated, false);

    // Upgraded account now appears on public verified leaderboard
    const lbAfter = (await (await fetch(`${env.url}/api/leaderboard`)).json()) as {
      entries: Array<{ id: string; rating: number }>;
    };
    assert.ok(lbAfter.entries.some((e) => e.id === guestData.account.id && e.rating === 420));

    // Logout & sign back in by username
    const outRes = await fetch(`${env.url}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie: newCookie },
    });
    assert.equal(outRes.status, 200);
    const loginRes = await fetch(`${env.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'promotedchamp', password: 'securepassword99' }),
    });
    assert.equal(loginRes.status, 200);
    const logged = (await loginRes.json()) as { account: { id: string; rating: number } };
    assert.equal(logged.account.id, guestData.account.id);
    assert.equal(logged.account.rating, 420);
  } finally {
    await env.cleanup();
  }
});

test('Security & Anti-Abuse: abort guard, casual friend default, bot Elo isolation, shop/quest authority, and CSRF guard', async () => {
  const env = await startTestServer();
  try {
    const reg = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'GuardTest', email: 'guard@example.com', password: 'password123' }),
    });
    const cookie = extractCookie(reg);
    const { account } = (await reg.json()) as { account: { id: string; rating: number; diamonds: number } };

    // 1. CSRF cross-origin POST rejected with 403
    const csrfRes = await fetch(`${env.url}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie, origin: 'https://evil.example' },
    });
    assert.equal(csrfRes.status, 403);

    // 2. A self-reported result cannot update bot rating, diamonds or PvP Elo.
    const botRes = await fetch(`${env.url}/api/matches/bot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ outcome: 'win', difficulty: 'Hard' }),
    });
    assert.equal(botRes.status, 422);
    assert.equal(env.store.getAccountProfile(account.id)!.botRating, 400);
    assert.equal(env.store.getAccountProfile(account.id)!.diamonds, account.diamonds);
    assert.equal(account.diamonds, 300);
    assert.ok(!('coins' in account) && !('gems' in account));

    // 3. Server-authoritative shop rejects unaffordable item (400 diamonds > 300 diamonds), succeeds after quest claim
    const buyFail = await fetch(`${env.url}/api/shop/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ sku: 'trail-gold' }),
    });
    assert.equal(buyFail.status, 400);

    const today = getTodayKey();
    const daily = dailyPuzzle(today);
    const solved = await fetch(`${env.url}/api/puzzles/solve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ puzzleId: daily.id, moves: daily.line, xp: 9999 }),
    });
    assert.equal(solved.status, 200);
    const claimOk = await fetch(`${env.url}/api/quests/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ questId: 'daily-puzzle', dateKey: today }),
    });
    assert.equal(claimOk.status, 200);
    // Duplicate same-day claim must return 409
    const claimDup = await fetch(`${env.url}/api/quests/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ questId: 'daily-puzzle', dateKey: today }),
    });
    assert.equal(claimDup.status, 409);

    const buyOk = await fetch(`${env.url}/api/shop/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ sku: 'trail-gold' }),
    });
    assert.equal(buyOk.status, 200);
    const bought = (await buyOk.json()) as { account: { ownedIds: string[]; diamonds: number } };
    assert.ok(bought.account.ownedIds.includes('trail-gold'));
    assert.equal(bought.account.diamonds, 300 + daily.diamondReward + 90 - 400);

    // 4. Abort guard (< 4 plies) on rated Quick-Play leaves Elo untouched
    const oppReg = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AbortOpp', email: 'abort@example.com', password: 'password123' }),
    });
    const oppCookie = extractCookie(oppReg);
    const s1 = await env.connect(cookie);
    const s2 = await env.connect(oppCookie);
    s1.emit('queue:join', 'GuardTest', RATED_OPTS, 1);
    const readyP = waitForEvent<RoomState>(s1, 'state', (s) => s.names.length === 2);
    s2.emit('queue:join', 'AbortOpp', RATED_OPTS, 2);
    const ready = await readyP;
    const endedP = waitForEvent<RoomState>(s1, 'state', (s) => s.result !== null);
    await emitAction(s2, 'resign', undefined, ready.matchId); // 0 plies played -> abort
    const endState = await endedP;
    assert.equal(endState.ratingDeltas, null);
    assert.equal(env.store.getRating(account.id), 400);
  } finally {
    await env.cleanup();
  }
});

test('Friend room host choosing Black assigns Seat 0 Black and Seat 1 White (who moves first)', async () => {
  const env = await startTestServer();
  try {
    const sHost = await env.connect();
    const sGuest = await env.connect();

    const createdP = waitForEvent<RoomState>(sHost, 'state', (s) => s.names.length === 1);
    sHost.emit(
      'enter',
      'BlackHost',
      { mode: 'friend', seconds: 300, series: false, rated: false, difficulty: 'Medium', playerColor: 'b' },
      null,
      4,
    );
    const created = await createdP;
    assert.equal(created.options.playerColor, 'b');

    const readyP = waitForEvent<RoomState>(sHost, 'state', (s) => s.names.length === 2);
    sGuest.emit(
      'enter',
      'WhiteFriend',
      { mode: 'friend', seconds: 300, series: false, rated: false, difficulty: 'Medium' },
      created.code,
      2,
    );
    const ready = await readyP;

    // Host (Seat 0 = Black) cannot play White's opening move
    const hostReject = await emitAction(sHost, 'move', { from: 'e2', to: 'e4', expectedPly: 0 }, ready.matchId);
    assert.equal(hostReject.ok, false);

    // Joining friend (Seat 1 = White) plays Move 1 cleanly, then Host (Black) answers
    const whiteOk = await emitAction(sGuest, 'move', { from: 'e2', to: 'e4', expectedPly: 0 }, ready.matchId);
    assert.equal(whiteOk.ok, true);
    const blackOk = await emitAction(sHost, 'move', { from: 'e7', to: 'e5', expectedPly: 1 }, ready.matchId);
    assert.equal(blackOk.ok, true);
  } finally {
    await env.cleanup();
  }
});

test('Fischer increment adds seconds on move and /api/matches/:id serves cross-device PGN replay', async () => {
  const env = await startTestServer();
  try {
    const r1 = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'IncWhite', email: 'incw@example.com', password: 'password123' }),
    });
    const c1 = extractCookie(r1);
    const r2 = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'IncBlack', email: 'incb@example.com', password: 'password123' }),
    });
    const c2 = extractCookie(r2);

    const s1 = await env.connect(c1);
    const s2 = await env.connect(c2);
    const createdP = waitForEvent<RoomState>(s1, 'state', (s) => s.names.length === 1);
    s1.emit(
      'enter',
      'IncWhite',
      { mode: 'friend', seconds: 180, increment: 2, series: false, rated: false, difficulty: 'Medium' },
      null,
      1,
    );
    const created = await createdP;
    assert.equal(created.options.increment, 2);

    const readyP = waitForEvent<RoomState>(s1, 'state', (s) => s.names.length === 2);
    s2.emit(
      'enter',
      'IncBlack',
      { mode: 'friend', seconds: 180, increment: 2, series: false, rated: false, difficulty: 'Medium' },
      created.code,
      2,
    );
    const ready = await readyP;

    const afterMove1P = waitForEvent<RoomState>(s1, 'state', (s) => s.moves.length === 1);
    await emitAction(s1, 'move', { from: 'f2', to: 'f3', expectedPly: 0 }, ready.matchId);
    const afterMove1 = await afterMove1P;
    // White started at 180,000ms and gained +2,000ms Fischer increment
    assert.ok(afterMove1.clocks[0] > 180_000);

    await emitAction(s2, 'move', { from: 'e7', to: 'e5', expectedPly: 1 }, ready.matchId);
    await emitAction(s1, 'move', { from: 'g2', to: 'g4', expectedPly: 2 }, ready.matchId);
    const endedP = waitForEvent<RoomState>(s1, 'state', (s) => s.result !== null);
    await emitAction(s2, 'move', { from: 'd8', to: 'h4', expectedPly: 3 }, ready.matchId);
    await endedP;

    const historyRes = await fetch(`${env.url}/api/matches/me`, { headers: { cookie: c1 } });
    const historyData = (await historyRes.json()) as { matches: Array<{ id: string }> };
    assert.ok(historyData.matches.length >= 1);

    const replayRes = await fetch(`${env.url}/api/matches/${historyData.matches[0].id}`, {
      headers: { cookie: c1 },
    });
    assert.equal(replayRes.status, 200);
    const replayData = (await replayRes.json()) as { ok: boolean; replay: { pgn: string } };
    assert.equal(replayData.ok, true);
    assert.ok(replayData.replay.pgn.includes('Qh4#'));

    const blitzLbRes = await fetch(`${env.url}/api/leaderboard?pool=blitz`);
    assert.equal(blitzLbRes.status, 200);
    const blitzLb = (await blitzLbRes.json()) as { pool: string };
    assert.equal(blitzLb.pool, 'blitz');
  } finally {
    await env.cleanup();
  }
});

test('Presence, live spectate list, friendships, and direct friend challenges work end-to-end', async () => {
  const env = await startTestServer();
  try {
    const rAlice = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AliceSocial', email: 'alice.social@example.com', password: 'password123' }),
    });
    const cAlice = extractCookie(rAlice);
    const aliceBody = (await rAlice.json()) as { account: { id: string } };

    const rBob = await fetch(`${env.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'BobSocial', email: 'bob.social@example.com', password: 'password123' }),
    });
    const cBob = extractCookie(rBob);
    const bobBody = (await rBob.json()) as { account: { id: string } };

    // Both ping presence
    const pAlice1 = await fetch(`${env.url}/api/presence?vid=tabA`, { headers: { cookie: cAlice } });
    assert.equal(pAlice1.status, 200);
    const pBob1 = await fetch(`${env.url}/api/presence?vid=tabB`, { headers: { cookie: cBob } });
    const pBob1Data = (await pBob1.json()) as { online: number; pendingFriendRequests: number };
    assert.ok(pBob1Data.online >= 2);
    assert.equal(pBob1Data.pendingFriendRequests, 0);

    // Alice sends friend request to @BobSocial
    const reqRes = await fetch(`${env.url}/api/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cAlice },
      body: JSON.stringify({ username: '@BobSocial' }),
    });
    assert.equal(reqRes.status, 200);
    const reqData = (await reqRes.json()) as { ok: boolean; status: string };
    assert.equal(reqData.ok, true);
    assert.equal(reqData.status, 'pending');

    // Bob sees pendingFriendRequests === 1 in presence heartbeat
    const pBob2 = await fetch(`${env.url}/api/presence?vid=tabB`, { headers: { cookie: cBob } });
    const pBob2Data = (await pBob2.json()) as { pendingFriendRequests: number };
    assert.equal(pBob2Data.pendingFriendRequests, 1);

    // Bob accepts Alice's request
    const accRes = await fetch(`${env.url}/api/friends/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cBob },
      body: JSON.stringify({ requesterId: aliceBody.account.id, accept: true }),
    });
    assert.equal(accRes.status, 200);

    // Alice sees Bob as online friend
    const friendsRes = await fetch(`${env.url}/api/friends`, { headers: { cookie: cAlice } });
    const friendsData = (await friendsRes.json()) as {
      friends: Array<{ id: string; status: string }>;
    };
    assert.equal(friendsData.friends.length, 1);
    assert.equal(friendsData.friends[0].id, bobBody.account.id);
    assert.equal(friendsData.friends[0].status, 'online');

    // Alice opens a waiting room and sends Bob a direct challenge
    const sAlice = await env.connect(cAlice);
    const createdP = waitForEvent<RoomState>(sAlice, 'state', (s) => s.names.length === 1);
    sAlice.emit(
      'enter',
      'AliceSocial',
      { mode: 'friend', seconds: 300, series: false, rated: false, difficulty: 'Medium' },
      null,
      4,
    );
    const created = await createdP;

    const chRes = await fetch(`${env.url}/api/challenges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cAlice },
      body: JSON.stringify({
        toUserId: bobBody.account.id,
        roomCode: created.code,
        options: created.options,
      }),
    });
    assert.equal(chRes.status, 200);

    // Bob sees the incoming challenge on his presence heartbeat
    const pBob3 = await fetch(`${env.url}/api/presence?vid=tabB`, { headers: { cookie: cBob } });
    const pBob3Data = (await pBob3.json()) as {
      incomingChallenges: Array<{ id: string; roomCode: string; fromNickname: string }>;
    };
    assert.equal(pBob3Data.incomingChallenges.length, 1);
    assert.equal(pBob3Data.incomingChallenges[0].roomCode, created.code);

    // Bob accepts the challenge and joins Alice's room
    const chAccRes = await fetch(`${env.url}/api/challenges/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cBob },
      body: JSON.stringify({ challengeId: pBob3Data.incomingChallenges[0].id, accept: true }),
    });
    assert.equal(chAccRes.status, 200);

    const sBob = await env.connect(cBob);
    const startedP = waitForEvent<RoomState>(sAlice, 'state', (s) => s.names.length === 2);
    sBob.emit('enter', 'BobSocial', created.options, created.code, 1);
    await startedP;

    // Live rooms endpoint lists the active match for Spectate!
    const liveRes = await fetch(`${env.url}/api/rooms/live`);
    const liveData = (await liveRes.json()) as { rooms: Array<{ code: string; names: string[] }> };
    assert.ok(liveData.rooms.some((r) => r.code === created.code));
  } finally {
    await env.cleanup();
  }
});

test('Player search, public profile + achievements view, and add-friend from viewed profile work end-to-end', async () => {
  const env = await startTestServer();
  try {
    const regViewer = env.store.registerAccount({
      username: 'ScoutViewer',
      email: 'scout.viewer@example.com',
      passwordHash: 'test-hash-viewer',
      displayName: 'Scout Viewer',
    });
    assert.equal(regViewer.ok, true);
    if (!regViewer.ok) throw new Error(regViewer.error);
    const cViewer = `${SESSION_COOKIE_NAME}=${encodeURIComponent(regViewer.sessionToken)}`;
    const viewerBody = { account: regViewer.account };

    const regTarget = env.store.registerAccount({
      username: 'GambitHunter',
      email: 'gambit.hunter@example.com',
      passwordHash: 'test-hash-target',
      displayName: 'Gambit Hunter',
    });
    assert.equal(regTarget.ok, true);
    if (!regTarget.ok) throw new Error(regTarget.error);
    const cTarget = `${SESSION_COOKIE_NAME}=${encodeURIComponent(regTarget.sessionToken)}`;
    const targetBody = { account: regTarget.account };

    // 1. Search by partial username/name
    const searchRes = await fetch(`${env.url}/api/users/search?q=Gambit`, {
      headers: { cookie: cViewer },
    });
    assert.equal(searchRes.status, 200);
    const searchData = (await searchRes.json()) as {
      ok: boolean;
      players: Array<{ id: string; username: string | null; nickname: string; friendship: string }>;
    };
    assert.equal(searchData.ok, true);
    const match = searchData.players.find((p) => p.id === targetBody.account.id);
    assert.ok(match, 'Expected GambitHunter to appear in search results');
    assert.equal(match.friendship, 'none');

    // 2. View searched player's public profile & achievements (must not leak private fields!)
    const profRes = await fetch(`${env.url}/api/users/${targetBody.account.id}`, {
      headers: { cookie: cViewer },
    });
    assert.equal(profRes.status, 200);
    const profData = (await profRes.json()) as {
      ok: boolean;
      profile: {
        id: string;
        username: string | null;
        nickname: string;
        friendship: string;
        achievements: Array<{ id: string; title: string; unlocked: boolean; progress: number; target: number }>;
        email?: string;
        diamonds?: number;
      };
    };
    assert.equal(profData.ok, true);
    assert.equal(profData.profile.username, 'GambitHunter');
    assert.equal(profData.profile.friendship, 'none');
    assert.equal(profData.profile.email, undefined, 'Private email must never be leaked on public profile');
    assert.equal(profData.profile.diamonds, undefined, 'Private diamonds must never be leaked on public profile');
    assert.ok(profData.profile.achievements.length >= 6, 'Public profile should return achievements list');
    const goldAch = profData.profile.achievements.find((a) => a.id === 'gold-contender');
    assert.ok(goldAch, 'Expected gold-contender achievement entry');
    assert.equal(goldAch.target, 800);
    assert.equal(goldAch.progress, Math.min(800, targetBody.account.rating));

    // 3. Add friend directly from the viewed profile
    const addRes = await fetch(`${env.url}/api/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cViewer },
      body: JSON.stringify({ userId: targetBody.account.id }),
    });
    assert.equal(addRes.status, 200);
    const addData = (await addRes.json()) as { ok: boolean; status: string };
    assert.equal(addData.ok, true);
    assert.equal(addData.status, 'pending');

    // 4. Re-viewing the profile reflects 'outgoing' for viewer and 'incoming' for target
    const profAfterViewer = (await (
      await fetch(`${env.url}/api/users/${targetBody.account.id}`, { headers: { cookie: cViewer } })
    ).json()) as { profile: { friendship: string } };
    assert.equal(profAfterViewer.profile.friendship, 'outgoing');

    const profFromTarget = (await (
      await fetch(`${env.url}/api/users/${viewerBody.account.id}`, { headers: { cookie: cTarget } })
    ).json()) as { profile: { friendship: string } };
    assert.equal(profFromTarget.profile.friendship, 'incoming');

    // 5. Target accepts from their profile view -> both now see friendship === 'friends'
    const acceptRes = await fetch(`${env.url}/api/friends/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cTarget },
      body: JSON.stringify({ requesterId: viewerBody.account.id, accept: true }),
    });
    assert.equal(acceptRes.status, 200);

    const profFriends = (await (
      await fetch(`${env.url}/api/users/GambitHunter`, { headers: { cookie: cViewer } })
    ).json()) as { profile: { friendship: string } };
    assert.equal(profFriends.profile.friendship, 'friends');
  } finally {
    await env.cleanup();
  }
});

test('Real-time SSE /api/challenges/stream pushes direct duel invites, declines, and cancellations', async () => {
  const env = await startTestServer();
  const acChallenger = new AbortController();
  const acTarget = new AbortController();
  try {
    const chUser = env.store.registerAccount({
      username: 'StreamHost',
      email: 'streamhost@example.com',
      passwordHash: 'test-hash-host',
      displayName: 'StreamHost',
    });
    const tgUser = env.store.registerAccount({
      username: 'StreamTarget',
      email: 'streamtarget@example.com',
      passwordHash: 'test-hash-target',
      displayName: 'StreamTarget',
    });
    assert.equal(chUser.ok, true);
    assert.equal(tgUser.ok, true);
    if (!chUser.ok || !tgUser.ok) return;

    const cHost = `${SESSION_COOKIE_NAME}=${encodeURIComponent(chUser.sessionToken)}`;
    const cTarget = `${SESSION_COOKIE_NAME}=${encodeURIComponent(tgUser.sessionToken)}`;

    // Establish accepted friendship via API
    await fetch(`${env.url}/api/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cHost },
      body: JSON.stringify({ userId: tgUser.account.id }),
    });
    await fetch(`${env.url}/api/friends/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cTarget },
      body: JSON.stringify({ requesterId: chUser.account.id, accept: true }),
    });

    // Helper to read SSE events from a fetch Response stream
    const openStream = async (cookie: string, signal: AbortSignal) => {
      const res = await fetch(`${env.url}/api/challenges/stream`, {
        headers: { cookie },
        signal,
      });
      assert.equal(res.status, 200);
      assert.ok(res.body);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      const events: Array<{ event: string; data: unknown }> = [];
      const waiters: Array<() => void> = [];

      const pump = (async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let idx: number;
            while ((idx = buf.indexOf('\n\n')) !== -1) {
              const block = buf.slice(0, idx);
              buf = buf.slice(idx + 2);
              let ev = 'message';
              let dataStr = '';
              for (const line of block.split('\n')) {
                if (line.startsWith('event:')) ev = line.slice(6).trim();
                else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
              }
              if (dataStr) {
                events.push({ event: ev, data: JSON.parse(dataStr) });
                while (waiters.length) waiters.shift()?.();
              }
            }
          }
        } catch {
          // Stream aborted on cleanup
        }
      })();

      const waitFor = async (predicate: (e: { event: string; data: unknown }) => boolean) => {
        const deadline = Date.now() + 4000;
        while (Date.now() < deadline) {
          const found = events.find(predicate);
          if (found) return found;
          await new Promise<void>((resolve) => {
            waiters.push(resolve);
            setTimeout(resolve, 100);
          });
        }
        throw new Error(`Timed out waiting for SSE event. Received: ${JSON.stringify(events)}`);
      };

      return { waitFor, pump };
    };

    const hostStream = await openStream(cHost, acChallenger.signal);
    const targetStream = await openStream(cTarget, acTarget.signal);
    await targetStream.waitFor((e) => e.event === 'challenges');

    // Host opens a waiting room and sends direct challenge
    const sHost = await env.connect(cHost);
    const roomP = waitForEvent<RoomState>(sHost, 'state', (s) => s.names.length === 1);
    sHost.emit(
      'enter',
      'StreamHost',
      { mode: 'friend', seconds: 300, series: true, rated: false, difficulty: 'Medium' },
      null,
      1,
    );
    const room = await roomP;

    const sendRes = await fetch(`${env.url}/api/challenges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cHost },
      body: JSON.stringify({
        toUserId: tgUser.account.id,
        roomCode: room.code,
        options: room.options,
      }),
    });
    assert.equal(sendRes.status, 200);
    const sentBody = (await sendRes.json()) as { challenge: { id: string } };

    // 1. Target immediately receives 'challenge' over SSE
    const received = await targetStream.waitFor(
      (e) => e.event === 'challenge' && (e.data as { id?: string }).id === sentBody.challenge.id,
    );
    assert.equal((received.data as { fromNickname: string }).fromNickname, 'StreamHost');

    // 2. Target declines -> target gets 'challenge_removed' AND host gets 'challenge_declined'
    const decRes = await fetch(`${env.url}/api/challenges/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cTarget },
      body: JSON.stringify({ challengeId: sentBody.challenge.id, accept: false }),
    });
    assert.equal(decRes.status, 200);

    await targetStream.waitFor(
      (e) =>
        e.event === 'challenge_removed' &&
        (e.data as { id?: string }).id === sentBody.challenge.id,
    );
    const declined = await hostStream.waitFor(
      (e) =>
        e.event === 'challenge_declined' &&
        (e.data as { roomCode?: string }).roomCode === room.code,
    );
    assert.equal((declined.data as { byNickname: string }).byNickname, 'StreamTarget');

    // 3. Host sends another challenge, then cancels -> target receives 'challenge_removed'
    const send2 = await fetch(`${env.url}/api/challenges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cHost },
      body: JSON.stringify({
        toUserId: tgUser.account.id,
        roomCode: room.code,
        options: room.options,
      }),
    });
    assert.equal(send2.status, 200);
    const sent2Body = (await send2.json()) as { challenge: { id: string } };

    await targetStream.waitFor(
      (e) => e.event === 'challenge' && (e.data as { id?: string }).id === sent2Body.challenge.id,
    );

    const cancelRes = await fetch(`${env.url}/api/challenges/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cHost },
      body: JSON.stringify({ roomCode: room.code }),
    });
    assert.equal(cancelRes.status, 200);

    await targetStream.waitFor(
      (e) =>
        e.event === 'challenge_removed' &&
        (e.data as { id?: string }).id === sent2Body.challenge.id,
    );
  } finally {
    acChallenger.abort();
    acTarget.abort();
    await env.cleanup();
  }
});

test('Progress sync, Puzzle Rush leaderboard, persistent achievements, credentials update, H2H, health SSE metrics, and quick callouts', async () => {
  const env = await startTestServer();
  try {
    const pwHash = await hashPassword('password123');
    const regA = env.store.registerAccount({
      username: 'SyncAlice',
      email: 'sync.alice@example.com',
      passwordHash: pwHash,
      displayName: 'SyncAlice',
    });
    assert.equal(regA.ok, true);
    if (!regA.ok) return;
    const cA = `${SESSION_COOKIE_NAME}=${encodeURIComponent(regA.sessionToken)}`;
    const aBody = { account: regA.account };

    const regB = env.store.registerAccount({
      username: 'SyncBob',
      email: 'sync.bob@example.com',
      passwordHash: pwHash,
      displayName: 'SyncBob',
    });
    assert.equal(regB.ok, true);
    if (!regB.ok) return;
    const cB = `${SESSION_COOKIE_NAME}=${encodeURIComponent(regB.sessionToken)}`;
    const bBody = { account: regB.account };

    // 1. Cross-device progress sync + auto-unlock 'puzzle-sprinter' achievement at Rush >= 10
    const saveRes = await fetch(`${env.url}/api/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cA },
      body: JSON.stringify({
        solvedPuzzles: ['p1', 'p2'],
        puzzleStreak: 5,
        puzzleRushBest: 12,
        trapMastery: { 'blackburne-shilling': 2 },
        boardTheme: 'royal',
        pieceSet: 'cburnett',
      }),
    });
    assert.equal(saveRes.status, 200);
    const saved = (await saveRes.json()) as {
      ok: boolean;
      progress: { puzzleRushBest: number; solvedPuzzles: string[]; trapMastery: Record<string, number> };
      newlyUnlocked: Array<{ id: string }>;
    };
    assert.equal(saved.ok, true);
    assert.equal(saved.progress.puzzleRushBest, 0);
    assert.deepEqual(saved.progress.trapMastery, {});
    assert.deepEqual(saved.progress.solvedPuzzles, []);
    assert.deepEqual(saved.newlyUnlocked, []);
    assert.deepEqual(env.store.getPuzzleLeaderboard(), []);
    assert.equal(env.store.getUserProgress(aBody.account.id).boardTheme, 'royal');
    const post = (path: string, body: unknown) => fetch(env.url + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cA },
      body: JSON.stringify(body),
    });
    const { attempt } = await (await post('/api/rush/start', {})).json() as { attempt: RushAttempt };
    for (let step = 0; step < 12; step++) {
      const puzzle = TACTICAL_PUZZLES[attempt.order[step]];
      const answer = { id: attempt.id, step, puzzleId: puzzle.id, moves: puzzle.line, score: 200 };
      const response = await post('/api/rush/answer', answer);
      assert.equal(response.status, 200, puzzle.id);
      const verified = await response.json() as { score: number; newlyUnlocked: { id: string }[] };
      assert.equal(verified.score, step + 1);
      assert.equal(verified.newlyUnlocked.some(a => a.id === 'puzzle-sprinter'), step === 9);
      if (step === 0) assert.equal((await post('/api/rush/answer', answer)).status, 422);
    }

    // 2. Puzzle Rush leaderboard includes SyncAlice ranked #1
    const lbRes = await fetch(`${env.url}/api/leaderboard/puzzles`);
    assert.equal(lbRes.status, 200);
    const lb = (await lbRes.json()) as {
      ok: boolean;
      entries: Array<{ id: string; puzzleRushBest: number; puzzlesSolved: number }>;
    };
    assert.equal(lb.ok, true);
    assert.equal(lb.entries[0]?.id, aBody.account.id);
    assert.equal(lb.entries[0]?.puzzleRushBest, 12);
    assert.equal(lb.entries[0]?.puzzlesSolved, 12);

    // 3. Achievement IDs alone are never proof of an event.
    const before = env.store.getAccountProfile(aBody.account.id)!;
    assert.equal((await post('/api/achievements/event', { eventId: 'quick-mate' })).status, 403);
    assert.equal(env.store.getAccountProfile(aBody.account.id)!.diamonds, before.diamonds);

    // 4. Credentials update: wrong current password rejected, valid update works
    const badCred = await env.store.updateAccountCredentials(aBody.account.id, {
      currentPassword: 'wrongpassword',
      newPassword: 'newpassword456',
    });
    assert.equal(badCred.ok, false);
    if (!badCred.ok) assert.equal(badCred.status, 401);

    const okCred = await env.store.updateAccountCredentials(aBody.account.id, {
      currentPassword: 'password123',
      newEmail: 'sync.alice.updated@example.com',
      newPassword: 'newpassword456',
    });
    assert.equal(okCred.ok, true);
    if (okCred.ok) assert.equal(okCred.account.email, 'sync.alice.updated@example.com');

    // 5. Socket quick callout delivery + H2H public profile summary + /api/health telemetry
    const sA = await env.connect(cA);
    const sB = await env.connect(cB);
    const createdP = waitForEvent<RoomState>(sA, 'state', (s) => s.names.length === 1);
    sA.emit(
      'enter',
      'SyncAlice',
      { mode: 'friend', seconds: 300, series: false, rated: false, difficulty: 'Medium' },
      null,
      1,
    );
    const created = await createdP;
    const readyP = waitForEvent<RoomState>(sA, 'state', (s) => s.names.length === 2);
    sB.emit(
      'enter',
      'SyncBob',
      { mode: 'friend', seconds: 300, series: false, rated: false, difficulty: 'Medium' },
      created.code,
      2,
    );
    const ready = await readyP;

    const calloutP = waitForEvent<number>(sB, 'callout');
    const calloutAck = await emitAction(sA, 'callout', 1, ready.matchId);
    assert.equal(calloutAck.ok, true);
    assert.equal(await calloutP, 1);

    // Check /api/health exposes dbReady & sseStreams
    const healthRes = await fetch(`${env.url}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; dbReady: boolean; sseStreams: number };
    assert.equal(health.ok, true);
    assert.equal(health.dbReady, true);
    assert.equal(typeof health.sseStreams, 'number');

    // Public profile returns headToHead object and persisted achievements
    const profRes = await fetch(`${env.url}/api/users/${bBody.account.id}`, {
      headers: { cookie: cA },
    });
    assert.equal(profRes.status, 200);
    const profData = (await profRes.json()) as {
      profile: { headToHead: { total: number } | null; achievements: Array<{ id: string }> };
    };
    assert.ok(profData.profile.headToHead !== null);
    assert.ok(profData.profile.achievements.length >= 10);
  } finally {
    await env.cleanup();
  }
});

test('HTTP ETag / 304 caching, immutable replay headers, and dual-key per-account login lockout with Retry-After', async () => {
  const env = await startTestServer();
  try {
    // 1. Public leaderboard returns Cache-Control, ETag, RateLimit-* headers, and 304 on If-None-Match
    const lb1 = await fetch(`${env.url}/api/leaderboard?pool=pvp`, {
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    assert.equal(lb1.status, 200);
    const etag = lb1.headers.get('etag');
    assert.ok(etag && etag.startsWith('W/"'), 'Expected weak ETag header on leaderboard');
    assert.ok(
      lb1.headers.get('cache-control')?.includes('max-age=15'),
      'Expected 15s Cache-Control on leaderboard',
    );
    assert.ok(lb1.headers.get('ratelimit-limit'), 'Expected RateLimit-Limit header');

    const lb2 = await fetch(`${env.url}/api/leaderboard?pool=pvp`, {
      headers: { 'x-forwarded-for': '203.0.113.10', 'if-none-match': etag! },
    });
    assert.equal(lb2.status, 304, 'Matching If-None-Match must return 304 Not Modified');

    // 2. Dual-key login lockout: 6 failed attempts across DIFFERENT IPs lock out the target account
    const pwHash = await hashPassword('CorrectPass99');
    const reg = env.store.registerAccount({
      username: 'LockoutTarget',
      email: 'lockout@example.com',
      passwordHash: pwHash,
      displayName: 'LockoutTarget',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    for (let i = 1; i <= 6; i++) {
      const bad = await fetch(`${env.url}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Simulate distributed brute-force from distinct IPs
          'x-forwarded-for': `198.51.100.${i}`,
        },
        body: JSON.stringify({ identifier: 'LockoutTarget', password: `WrongPass${i}` }),
      });
      assert.equal(bad.status, 401);
      assert.ok(bad.headers.get('ratelimit-remaining') !== null);
    }

    // 7th attempt from a brand-new IP is blocked with 429 + Retry-After!
    const locked = await fetch(`${env.url}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.99',
      },
      body: JSON.stringify({ identifier: 'LockoutTarget', password: 'CorrectPass99' }),
    });
    assert.equal(locked.status, 429);
    const retryAfter = Number(locked.headers.get('retry-after') ?? 0);
    assert.ok(retryAfter > 0, '429 lockout must include positive Retry-After header');
    const lockedBody = (await locked.json()) as { ok: boolean; retryAfterSec?: number };
    assert.equal(lockedBody.ok, false);
    assert.ok((lockedBody.retryAfterSec ?? 0) > 0);
  } finally {
    await env.cleanup();
  }
});
