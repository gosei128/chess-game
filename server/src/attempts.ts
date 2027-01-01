import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';
import {
  buildRushOrder, chooseBotMove, KING_RATINGS, OPENING_LESSONS, RUSH_DURATION_SEC, RUSH_MAX_HEARTS,
  TACTICAL_PUZZLES, type BotDifficulty, type PieceColor, type RushAttempt,
} from '@arcade-chess/shared';
import type { BotSnapshot } from './roomStorage.js';
import type { AccountStore } from './store.js';

type BotGame = BotSnapshot & { game: Chess; busy: boolean };
type Rush = RushAttempt & { step: number; score: number; hearts: number };
type Body = Record<string, unknown>;
type Settlement = NonNullable<ReturnType<AccountStore['solvePuzzle']>>;

// Bound the in-memory cache. Verified games can also be resumed from SQLite.
function remember<T>(map: Map<string, T>, userId: string, value: T) {
  map.delete(userId);
  if (map.size >= 500) map.delete(map.keys().next().value!);
  map.set(userId, value);
}

let engines = 0;
const engineFile = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js');
const levels = { Medium: [0, 2], Hard: [5, 5], Master: [14, 8], Grandmaster: [20, 14] };

async function chooseReply(game: Chess, difficulty: BotDifficulty) {
  if (difficulty === 'Easy') {
    const decision = chooseBotMove(game.fen(), 'Easy');
    return decision ? `${decision.from}${decision.to}${decision.promotion ?? ''}` : null;
  }
  // Isolate engine work from the live room clock. Fail over to private practice
  // on the client if all slots are busy or the engine becomes unavailable.
  if (engines >= 4) return null;
  const [skill, depth] = levels[difficulty];
  const engine = spawn(process.execPath, [engineFile], { windowsHide: true });
  engines++;
  try {
    return await new Promise<string | null>(resolve => {
      const timer = setTimeout(() => engine.kill(), 4000);
      engine.once('close', () => { clearTimeout(timer); resolve(null); });
      engine.once('error', () => resolve(null));
      engine.stdin.on('error', () => resolve(null));
      engine.stderr.resume();
      const lines = createInterface({ input: engine.stdout });
      lines.on('line', line => {
        if (line.startsWith('bestmove ')) resolve(line.split(' ')[1]);
      });
      engine.stdin.write(`setoption name Skill Level value ${skill}\nposition fen ${game.fen()}\ngo depth ${depth} movetime 400\n`);
    });
  } finally {
    engine.kill();
    engines--;
  }
}

export class Attempts {
  private runs = new Map<string, Rush>();
  private games = new Map<string, BotGame>();

  startRush(userId: string): RushAttempt {
    const serverNow = Date.now();
    const ticket = { id: randomUUID(), serverNow, deadline: serverNow + RUSH_DURATION_SEC * 1000, order: buildRushOrder() };
    remember(this.runs, userId, { ...ticket, hearts: RUSH_MAX_HEARTS, score: 0, step: 0 });
    return ticket;
  }

  answerRush(store: AccountStore, userId: string, body: Body) {
    const run = this.runs.get(userId);
    if (!run || run.id !== body.id || Date.now() >= run.deadline || run.hearts <= 0 ||
        body.step !== run.step) return null;
    const puzzle = TACTICAL_PUZZLES[run.order[run.step % run.order.length]];
    if (body.puzzleId !== puzzle.id) return null;
    const settlement = store.solvePuzzle(userId, puzzle.id, body.moves, run.score + 1);
    run.step++;
    if (settlement) run.score++;
    else run.hearts--;
    return { score: run.score, hearts: run.hearts, settlement };
  }

  async bot(store: AccountStore, userId: string, body: Body, finish: boolean):
    Promise<{ id: string; move?: string; settlement?: Settlement } | null> {
    if (finish && typeof body.id === 'string') {
      const prior = store.getReceipt(userId, 'bot:' + body.id);
      if (prior) return { id: body.id, settlement: { receipt: prior, duplicate: true, newlyUnlocked: [] } };
    }
    let attempt = this.games.get(userId);
    if (!attempt && typeof body.id === 'string') {
      try {
        const saved = store.rooms.loadBot(userId, body.id);
        if (!saved || saved.id !== body.id || !Object.hasOwn(KING_RATINGS, saved.difficulty)) return null;
        const game = new Chess();
        for (const move of saved.moves) game.move(move);
        attempt = { ...saved, game, busy: false };
        remember(this.games, userId, attempt);
      } catch {
        return null;
      }
    }
    if (!finish && body.id === undefined) {
      const { difficulty, player } = body;
      if (typeof difficulty !== 'string' || !Object.hasOwn(KING_RATINGS, difficulty) ||
          (player !== 'w' && player !== 'b')) return null;
      attempt = {
        id: randomUUID(), game: new Chess(), moves: [], player, difficulty: difficulty as BotDifficulty,
        openingId: OPENING_LESSONS.find(o => o.id === body.openingId && o.side === player)?.id ?? null,
        expires: Date.now() + 3_600_000, busy: false,
      };
      remember(this.games, userId, attempt);
    } else if (!attempt || body.id !== attempt.id) return null;
    if (attempt.busy || attempt.expires <= Date.now()) return null;
    const { game, player, id } = attempt;
    const ply = attempt.moves.length;
    // A reply can be committed just before the HTTP connection drops.
    // Return that exact move only for a retry of the same player turn.
    if (!finish && body.id === id && body.ply === ply - 1 && ply > 0 &&
        body.move === attempt.moves[ply - 2]) {
      return { id, move: attempt.moves[ply - 1] };
    }
    if (body.ply !== ply + (body.move ? 1 : 0)) return null;
    if (body.move) {
      if (game.isGameOver() || game.turn() !== player || typeof body.move !== 'string' ||
          !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(body.move)) return null;
      try { game.move(body.move); } catch { return null; }
    }
    if (finish) {
      if (!game.isGameOver()) {
        if (body.move) game.undo();
        return null;
      }
      const outcome = game.isCheckmate() ? (game.turn() === player ? 'loss' : 'win') : 'draw';
      try {
        const settlement = store.recordBotMatch(userId, outcome, attempt.difficulty, id,
          game.history({ verbose: true }), player, attempt.openingId);
        this.games.delete(userId);
        return settlement ? { id, settlement } : null;
      } catch (error) {
        // Preserve the last confirmed position for a retry after rollback.
        if (body.move) game.undo();
        throw error;
      }
    }
    if (game.isGameOver() || game.turn() === player) {
      if (body.move) game.undo();
      return null;
    }
    attempt.busy = true;
    try {
      const book = OPENING_LESSONS.find(o => o.id === attempt.openingId);
      const line = typeof body.move === 'string' ? [...attempt.moves, body.move] : [...attempt.moves];
      const scripted = book && line.every((m, i) => m === book.steps[i]?.uci)
        ? book.steps[line.length]?.uci : undefined;
      const move = scripted ?? await chooseReply(game, attempt.difficulty);
      if (!move || this.games.get(userId) !== attempt) return null;
      const reply = game.move(move).lan;
      line.push(reply);
      store.rooms.saveBot(userId, {
        id, player, moves: line, openingId: attempt.openingId, difficulty: attempt.difficulty, expires: attempt.expires,
      });
      attempt.moves = line;
      return { id, move: reply };
    } finally {
      // Roll back any move the server could not durably acknowledge.
      if (attempt.moves.length === ply) {
        while ((game.moveNumber() - 1) * 2 + Number(game.turn() === 'b') > ply) game.undo();
      }
      attempt.busy = false;
    }
  }
}
