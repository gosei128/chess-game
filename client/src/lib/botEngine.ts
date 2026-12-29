import { Chess, type Move } from 'chess.js';
import type { MatchOptions, PieceColor, PieceType, PromotionPiece, Square } from '@arcade-chess/shared';
import { analyzePositionStockfish } from './stockfishClient';

export interface BotMoveDecision {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export interface BotProfile {
  difficulty: MatchOptions['difficulty'];
  name: string;
  tagline: string;
  elo: number;
  champion: number;
}

export const BOT_PROFILES: Record<MatchOptions['difficulty'], BotProfile> = {
  Easy: {
    difficulty: 'Easy',
    name: 'Pawn Pal',
    tagline: 'Playful beginner',
    elo: 600,
    champion: 4,
  },
  Medium: {
    difficulty: 'Medium',
    name: 'Giga Knight',
    tagline: 'Tactical rival',
    elo: 1150,
    champion: 1,
  },
  Hard: {
    difficulty: 'Hard',
    name: 'Grand Rook',
    tagline: 'Arcade boss',
    elo: 1450,
    champion: 3,
  },
  Master: {
    difficulty: 'Master',
    name: 'Iron Bishop',
    tagline: 'Relentless tactician',
    elo: 1750,
    champion: 6,
  },
  Grandmaster: {
    difficulty: 'Grandmaster',
    name: 'Apex Queen',
    tagline: 'Stockfish 19 Boss',
    elo: 2050,
    champion: 5,
  },
};

const DEFEATED_BOTS_KEY = 'arcade-chess:defeated-bots:v1';

export function loadDefeatedBots(): MatchOptions['difficulty'][] {
  try {
    const raw = window.localStorage.getItem(DEFEATED_BOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is MatchOptions['difficulty'] => typeof x === 'string' && x in BOT_PROFILES)
      : [];
  } catch {
    return [];
  }
}

export function recordDefeatedBot(diff: MatchOptions['difficulty']): MatchOptions['difficulty'][] {
  const next = Array.from(new Set([...loadDefeatedBots(), diff]));
  try {
    window.localStorage.setItem(DEFEATED_BOTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

const PIECE_CP: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (index 0 = a8 ... 63 = h1)
const PST: Record<PieceType, readonly number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 27, 27, 10, 5, 5,
    0, 0, 0, 24, 24, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 12, 16, 16, 12, 0, -30,
    -30, 5, 16, 22, 22, 16, 5, -30,
    -30, 0, 16, 22, 22, 16, 0, -30,
    -30, 5, 12, 16, 16, 12, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 6, 12, 12, 6, 0, -10,
    -10, 6, 6, 12, 12, 6, 6, -10,
    -10, 0, 12, 12, 12, 12, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 6, 0, 0, 0, 0, 6, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    6, 12, 12, 12, 12, 12, 12, 6,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 2, 6, 6, 2, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

function evaluateBoard(chess: Chess, perspective: PieceColor): number {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const type = cell.type as PieceType;
      const idx = cell.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const value = PIECE_CP[type] + PST[type][idx];
      score += cell.color === perspective ? value : -value;
    }
  }
  return score;
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_CP[move.captured as PieceType] - PIECE_CP[move.piece as PieceType];
  }
  if (move.promotion) score += PIECE_CP[move.promotion as PieceType];
  if (move.san.includes('+')) score += 60;
  if (move.flags.includes('k') || move.flags.includes('q')) score += 40;
  return score;
}

function quiesce(
  chess: Chess,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: PieceColor,
  depthLeft: number,
): number {
  const standPat = evaluateBoard(chess, perspective);
  if (depthLeft <= 0) return standPat;

  if (maximizing) {
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
  } else {
    if (standPat <= alpha) return alpha;
    if (standPat < beta) beta = standPat;
  }

  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.captured || m.promotion)
    .sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  for (const move of captures) {
    chess.move(move);
    const score = quiesce(chess, alpha, beta, !maximizing, perspective, depthLeft - 1);
    chess.undo();

    if (maximizing) {
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    } else {
      if (score <= alpha) return alpha;
      if (score < beta) beta = score;
    }
  }
  return maximizing ? alpha : beta;
}

function alphabeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: PieceColor,
  deadline: number,
  useQuiesce: boolean,
): number {
  if (chess.isGameOver()) {
    const evalScore = evaluateBoard(chess, perspective);
    // Prefer faster checkmates
    return evalScore > 50000 ? evalScore + depth * 100 : evalScore < -50000 ? evalScore - depth * 100 : 0;
  }
  if (depth <= 0 || performance.now() > deadline) {
    return useQuiesce
      ? quiesce(chess, alpha, beta, maximizing, perspective, 2)
      : evaluateBoard(chess, perspective);
  }

  const moves = chess.moves({ verbose: true }).sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      chess.move(move);
      const val = alphabeta(chess, depth - 1, alpha, beta, false, perspective, deadline, useQuiesce);
      chess.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      chess.move(move);
      const val = alphabeta(chess, depth - 1, alpha, beta, true, perspective, deadline, useQuiesce);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

/**
 * Pure-rules local chess bot with three distinct personalities:
 * - Easy (Pawn Pal): casual play with occasional tactical captures
 * - Medium (Giga Knight): 2-ply alpha-beta search with light variety
 * - Hard (Grand Rook): 3-ply alpha-beta + capture quiescence (time-boxed <= 180ms)
 */
export function chooseBotMove(
  fen: string,
  difficulty: MatchOptions['difficulty'] = 'Medium',
): BotMoveDecision | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  const perspective = chess.turn() as PieceColor;

  if (difficulty === 'Easy') {
    const captures = moves.filter((m) => m.captured);
    const pool = captures.length > 0 && Math.random() < 0.35 ? captures : moves;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return {
      from: chosen.from as Square,
      to: chosen.to as Square,
      promotion: chosen.promotion as PromotionPiece | undefined,
    };
  }

  const isHighTier = difficulty === 'Hard' || difficulty === 'Master' || difficulty === 'Grandmaster';
  const depth = isHighTier ? 3 : 2;
  const useQuiesce = isHighTier;
  const jitter = difficulty === 'Grandmaster' ? 0 : difficulty === 'Master' ? 2 : difficulty === 'Hard' ? 6 : 24;
  const deadline = performance.now() + (isHighTier ? 180 : 90);

  const ordered = moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  let bestScore = -Infinity;
  const scored: Array<{ move: Move; score: number }> = [];

  for (const move of ordered) {
    chess.move(move);
    const val =
      alphabeta(chess, depth - 1, -Infinity, Infinity, false, perspective, deadline, useQuiesce) +
      (Math.random() - 0.5) * jitter;
    chess.undo();
    scored.push({ move, score: val });
    if (val > bestScore) bestScore = val;
  }

  const margin = difficulty === 'Hard' ? 8 : 26;
  const topCandidates = scored.filter((s) => s.score >= bestScore - margin);
  const chosen = topCandidates[Math.floor(Math.random() * topCandidates.length)]?.move ?? ordered[0];

  return {
    from: chosen.from as Square,
    to: chosen.to as Square,
    promotion: chosen.promotion as PromotionPiece | undefined,
  };
}

export interface AnalyzedPosition {
  scoreCp: number;
  mateIn: number | null;
  bestMove?: { from: Square; to: Square } | null;
}

/**
 * Evaluates a single FEN position from White's perspective using a shallow
 * alpha-beta search, returning both centipawn score and engine best move.
 */
export function evaluatePosition(fen: string, depth = 2): AnalyzedPosition {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    return {
      scoreCp: chess.turn() === 'w' ? -99999 : 99999,
      mateIn: chess.turn() === 'w' ? -1 : 1,
      bestMove: null,
    };
  }
  if (chess.isDraw()) {
    return { scoreCp: 0, mateIn: null, bestMove: null };
  }
  const maximizing = chess.turn() === 'w';
  const deadline = performance.now() + 45;
  const moves = chess.moves({ verbose: true }).sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  if (moves.length === 0) return { scoreCp: 0, mateIn: null, bestMove: null };

  let bestVal = maximizing ? -Infinity : Infinity;
  let best: Move = moves[0];
  let alpha = -Infinity;
  let beta = Infinity;

  for (const move of moves) {
    chess.move(move);
    const val = alphabeta(chess, Math.max(0, depth - 1), alpha, beta, !maximizing, 'w', deadline, false);
    chess.undo();
    if (maximizing) {
      if (val > bestVal) {
        bestVal = val;
        best = move;
      }
      if (bestVal > alpha) alpha = bestVal;
    } else {
      if (val < bestVal) {
        bestVal = val;
        best = move;
      }
      if (bestVal < beta) beta = bestVal;
    }
    if (alpha >= beta || performance.now() > deadline) break;
  }

  const bestMove = { from: best.from as Square, to: best.to as Square };
  if (Math.abs(bestVal) > 50000) {
    return { scoreCp: bestVal > 0 ? 99999 : -99999, mateIn: bestVal > 0 ? 1 : -1, bestMove };
  }
  return { scoreCp: Math.round(bestVal), mateIn: null, bestMove };
}

export function analyzeGamePositions(fens: string[]): AnalyzedPosition[] {
  return fens.map((fen) => evaluatePosition(fen, 2));
}

let botWorkerInstance: Worker | null = null;
let botWorkerBroken = false;
let botReqId = 0;
const pendingBotRequests = new Map<
  number,
  { resolve: (payload: unknown) => void }
>();

function getBotWorker(): Worker | null {
  if (botWorkerBroken || typeof Worker === 'undefined') return null;
  if (botWorkerInstance) return botWorkerInstance;
  try {
    const worker = new Worker(new URL('./botWorker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener(
      'message',
      (event: MessageEvent<{ id: number; move?: BotMoveDecision | null; evals?: AnalyzedPosition[] }>) => {
        const entry = pendingBotRequests.get(event.data.id);
        if (entry) {
          pendingBotRequests.delete(event.data.id);
          entry.resolve(event.data.evals !== undefined ? event.data.evals : event.data.move ?? null);
        }
      },
    );
    worker.addEventListener('error', () => {
      botWorkerBroken = true;
      worker.terminate();
      botWorkerInstance = null;
      for (const [, entry] of pendingBotRequests) {
        entry.resolve(null);
      }
      pendingBotRequests.clear();
    });
    botWorkerInstance = worker;
    return worker;
  } catch {
    botWorkerBroken = true;
    return null;
  }
}

/**
 * Computes the bot's move off the main UI thread via a dedicated Web Worker,
 * keeping 60fps animations silky smooth during 3-ply Grand Rook searches.
 * Falls back transparently to synchronous `chooseBotMove` if Workers are unavailable.
 */
export async function chooseBotMoveAsync(
  fen: string,
  difficulty: MatchOptions['difficulty'] = 'Medium',
): Promise<BotMoveDecision | null> {
  // Master & Grandmaster bots use Stockfish 19 WASM for true high-Elo play (with fast worker fallback)
  if (difficulty === 'Master' || difficulty === 'Grandmaster') {
    const sf = await analyzePositionStockfish(fen);
    if (sf?.bestMove) {
      const sim = new Chess(fen);
      const legal = sim
        .moves({ square: sf.bestMove.from, verbose: true })
        .find((m) => m.to === sf.bestMove!.to);
      if (legal) {
        return {
          from: legal.from as Square,
          to: legal.to as Square,
          promotion: legal.promotion ? 'q' : undefined,
        };
      }
    }
  }
  const worker = getBotWorker();
  if (!worker) {
    return chooseBotMove(fen, difficulty);
  }
  const id = ++botReqId;
  return new Promise<BotMoveDecision | null>((resolve) => {
    pendingBotRequests.set(id, { resolve: (val) => resolve(val as BotMoveDecision | null) });
    worker.postMessage({ type: 'move', id, fen, difficulty });
  });
}

/**
 * Evaluates every ply of a finished game off the main thread for Post-Game Review.
 */
export function analyzeGameAsync(fens: string[]): Promise<AnalyzedPosition[]> {
  const worker = getBotWorker();
  if (!worker) {
    return Promise.resolve(analyzeGamePositions(fens));
  }
  const id = ++botReqId;
  return new Promise((resolve) => {
    pendingBotRequests.set(id, {
      resolve: (val) =>
        resolve(Array.isArray(val) ? (val as AnalyzedPosition[]) : analyzeGamePositions(fens)),
    });
    worker.postMessage({ type: 'analyze', id, fens });
  });
}
