import { Chess, type Move } from 'chess.js';
import type {
  BotDifficulty,
  PieceColor,
  PieceType,
  PromotionPiece,
  PuzzleGoal,
  Square,
} from './types.js';

export interface BotMoveDecision {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export interface AnalyzedPosition {
  scoreCp: number;
  mateIn: number | null;
  bestMove?: BotMoveDecision | null;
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

// Endgame king table: centralize the king so Simon actively hunts in winning endgames
const KING_EG_PST: readonly number[] = [
  -50, -35, -25, -20, -20, -25, -35, -50,
  -30, -15, -5, 0, 0, -5, -15, -30,
  -25, -5, 15, 25, 25, 15, -5, -25,
  -20, 0, 25, 38, 38, 25, 0, -20,
  -20, 0, 25, 38, 38, 25, 0, -20,
  -25, -5, 15, 25, 25, 15, -5, -25,
  -30, -15, -5, 0, 0, -5, -15, -30,
  -50, -35, -25, -20, -20, -25, -35, -50,
];

// Passed pawn advancement bonus by rank from the pawn's own perspective (0 = back rank, 7 = promo)
const PASSED_PAWN_BONUS = [0, 8, 16, 28, 48, 78, 120, 0] as const;

const PHASE_WEIGHT: Record<PieceType, number> = {
  p: 0,
  n: 1,
  b: 1,
  r: 2,
  q: 4,
  k: 0,
};

// Principled human opening replies keyed by the first 3 FEN fields (board + turn + castling)
const OPENING_BOOK: Record<string, readonly string[]> = {
  // Starting position (White move 1)
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
  // After 1. e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': ['e7e5', 'c7c5', 'e7e6', 'c7c6', 'd7d5'],
  // After 1. d4
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq': ['d7d5', 'g8f6', 'e7e6'],
  // After 1. Nf3
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq': ['d7d5', 'g8f6', 'c7c5'],
  // After 1. c4
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq': ['e7e5', 'g8f6', 'c7c5'],
  // After 1. e4 e5
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'f1c4', 'b1c3'],
  // After 1. e4 c5
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'b1c3', 'c2c3'],
  // After 1. d4 d5
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  // After 1. e4 e5 2. Nf3
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['b8c6', 'g8f6', 'd7d6'],
  // After 1. e4 e5 2. Bc4
  'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq': ['g8f6', 'f8c5', 'b8c6'],
};

function fenPositionKey(fen: string): string {
  const parts = fen.split(' ');
  return `${parts[0] ?? ''} ${parts[1] ?? ''} ${parts[2] ?? ''}`;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function centerDistance(r: number, c: number): number {
  const dr = Math.max(3 - r, r - 4);
  const dc = Math.max(3 - c, c - 4);
  return dr + dc;
}

export function evaluateBoard(chess: Chess, perspective: PieceColor): number {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  const board = chess.board();
  let phase = 0;
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let wKingR = 7;
  let wKingC = 4;
  let bKingR = 0;
  let bKingC = 4;

  // Track pawn ranks per file for fast passed-pawn detection
  const whitePawns: Array<{ r: number; c: number }> = [];
  const blackPawns: Array<{ r: number; c: number }> = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const type = cell.type as PieceType;
      phase += PHASE_WEIGHT[type];
      if (type === 'k') {
        if (cell.color === 'w') {
          wKingR = r;
          wKingC = c;
        } else {
          bKingR = r;
          bKingC = c;
        }
      } else {
        const cp = PIECE_CP[type];
        if (cell.color === 'w') whiteMaterial += cp;
        else blackMaterial += cp;
        if (type === 'p') {
          if (cell.color === 'w') whitePawns.push({ r, c });
          else blackPawns.push({ r, c });
        }
      }
    }
  }

  const mgWeight = Math.min(24, phase) / 24;
  const egWeight = 1 - mgWeight;

  let whiteScore = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const type = cell.type as PieceType;
      const idx = cell.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      let pst = PST[type][idx];
      if (type === 'k') {
        pst = Math.round(pst * mgWeight + KING_EG_PST[idx] * egWeight);
      }
      const value = PIECE_CP[type] + pst;
      whiteScore += cell.color === 'w' ? value : -value;
    }
  }

  // Passed pawn drive toward promotion
  for (const wp of whitePawns) {
    let blocked = false;
    for (const bp of blackPawns) {
      if (Math.abs(bp.c - wp.c) <= 1 && bp.r < wp.r) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const rankFromWhite = 7 - wp.r;
      whiteScore += Math.round(PASSED_PAWN_BONUS[rankFromWhite] * (0.85 + 0.45 * egWeight));
    }
  }
  for (const bp of blackPawns) {
    let blocked = false;
    for (const wp of whitePawns) {
      if (Math.abs(wp.c - bp.c) <= 1 && wp.r > bp.r) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const rankFromBlack = bp.r;
      whiteScore -= Math.round(PASSED_PAWN_BONUS[rankFromBlack] * (0.85 + 0.45 * egWeight));
    }
  }

  // Endgame mop-up: when materially ahead in low-piece positions, actively force enemy king to edge
  // and bring our own king closer to deliver checkmate instead of shuffling passively.
  const matDiff = whiteMaterial - blackMaterial;
  if (egWeight >= 0.4 && Math.abs(matDiff) >= 250) {
    const kingManhattan = Math.abs(wKingR - bKingR) + Math.abs(wKingC - bKingC);
    if (matDiff > 0) {
      const enemyEdge = centerDistance(bKingR, bKingC);
      whiteScore += Math.round((enemyEdge * 18 + (14 - kingManhattan) * 7) * egWeight);
    } else {
      const enemyEdge = centerDistance(wKingR, wKingC);
      whiteScore -= Math.round((enemyEdge * 18 + (14 - kingManhattan) * 7) * egWeight);
    }
  }

  return perspective === 'w' ? whiteScore : -whiteScore;
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_CP[move.captured as PieceType] - PIECE_CP[move.piece as PieceType];
  }
  if (move.promotion) score += PIECE_CP[move.promotion as PieceType];
  if (move.san.includes('#')) score += 100000;
  else if (move.san.includes('+')) score += 60;
  if (move.flags.includes('k') || move.flags.includes('q')) score += 45;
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
    return evalScore > 50000
      ? evalScore + depth * 100
      : evalScore < -50000
        ? evalScore - depth * 100
        : 0;
  }
  if (depth <= 0 || nowMs() > deadline) {
    return useQuiesce
      ? quiesce(chess, alpha, beta, maximizing, perspective, 2)
      : evaluateBoard(chess, perspective);
  }

  const moves = chess
    .moves({ verbose: true })
    .sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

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

function toDecision(move: Move): BotMoveDecision {
  return {
    from: move.from as Square,
    to: move.to as Square,
    promotion: move.promotion as PromotionPiece | undefined,
  };
}

function tryOpeningBook(
  fen: string,
  moves: Move[],
  probability: number,
): BotMoveDecision | null {
  const candidates = OPENING_BOOK[fenPositionKey(fen)];
  if (!candidates || candidates.length === 0 || Math.random() >= probability) {
    return null;
  }
  const legal = candidates
    .map((uci) => moves.find((m) => `${m.from}${m.to}` === uci))
    .filter((m): m is Move => Boolean(m));
  if (legal.length === 0) return null;
  return toDecision(legal[Math.floor(Math.random() * legal.length)]);
}

/**
 * Purposeful 400-Elo beginner personality:
 * - Always delivers Mate-in-1 when available.
 * - Filters out moves that allow an instant opponent Mate-in-1 when safer moves exist.
 * - Evaluates every legal move at 1-ply with recapture sanity so it grabs free pieces,
 *   develops, checks, and hunts the enemy king in winning endgames instead of moving randomly,
 *   while keeping realistic 400-Elo inaccuracies and shallow tactical vision.
 */
function chooseEasyMove(
  chess: Chess,
  moves: Move[],
  perspective: PieceColor,
  recentKeys: Set<string>,
): BotMoveDecision {
  // 1. Always deliver immediate checkmate
  const mateInOne = moves.find((m) => m.san.includes('#'));
  if (mateInOne) return toDecision(mateInOne);

  // 2. Natural human opening moves on early turns
  const book = tryOpeningBook(chess.fen(), moves, 0.78);
  if (book) return book;

  const baseEval = evaluateBoard(chess, perspective);
  const scored: Array<{ move: Move; cleanScore: number; allowsMate: boolean }> = [];

  for (const move of moves) {
    chess.move(move);

    if (chess.isDraw()) {
      // Avoid throwing away a winning game into stalemate / draw
      const drawScore = baseEval > 150 ? -600 : 0;
      scored.push({ move, cleanScore: drawScore, allowsMate: false });
      chess.undo();
      continue;
    }

    const staticScore = evaluateBoard(chess, perspective);
    const replies = chess.moves({ verbose: true });

    let allowsMate = false;
    let worstOpponentCapture = 0;

    for (const reply of replies) {
      if (reply.san.includes('#')) {
        allowsMate = true;
        break;
      }
      if (reply.captured) {
        const capVal = PIECE_CP[reply.captured as PieceType];
        if (capVal > worstOpponentCapture) {
          worstOpponentCapture = capVal;
        }
      }
    }

    let score = staticScore - Math.round(worstOpponentCapture * 0.65);

    // Beginners enjoy active checks (unless it immediately drops a major piece)
    if (move.san.includes('+') && worstOpponentCapture < PIECE_CP[move.piece as PieceType]) {
      score += 32;
    }

    // Encourage pawn promotion push
    if (move.promotion) {
      score += 180;
    }

    // Discourage repeating positions when already ahead
    if (baseEval > 150 && recentKeys.has(fenPositionKey(chess.fen()))) {
      score -= 180;
    }

    if (allowsMate) {
      score -= 50000;
    }

    scored.push({ move, cleanScore: score, allowsMate });
    chess.undo();
  }

  const safe = scored.filter((s) => !s.allowsMate);
  const pool = safe.length > 0 ? safe : scored;
  pool.sort((a, b) => b.cleanScore - a.cleanScore);

  const best = pool[0];
  const second = pool[1];

  // Clearly winning free-piece / major tactical gain: usually grab it (82%), occasionally miss (18%)
  if (second && best.cleanScore - second.cleanScore >= 240 && Math.random() < 0.82) {
    return toDecision(best.move);
  }

  // Realistic 400-Elo spread: add beginner noise and pick among plausible top candidates
  const noisy = pool
    .slice(0, Math.min(pool.length, 8))
    .map((entry) => ({
      move: entry.move,
      score: entry.cleanScore + (Math.random() - 0.5) * 190,
    }))
    .sort((a, b) => b.score - a.score);

  const topNoisy = noisy[0].score;
  const band = noisy.filter((entry) => entry.score >= topNoisy - 140);
  const chosen = band[Math.floor(Math.random() * band.length)]?.move ?? best.move;
  return toDecision(chosen);
}

/**
 * Pure-rules local chess bot with purposeful personalities across the Elo ladder:
 * - Easy (400): mate-in-1 aware, takes free pieces, develops, hunts kings, realistic beginner slips
 * - Medium (900): 2-ply alpha-beta search with club-novice variety & king-hunting endgames
 * - Hard (1400): 3-ply alpha-beta + capture quiescence (time-boxed <= 180ms)
 * - Master / Grandmaster fallback: tight 3-ply + quiescence when Stockfish is unavailable
 */
export function chooseBotMove(
  fen: string,
  difficulty: BotDifficulty = 'Medium',
  recentFens: readonly string[] = [],
): BotMoveDecision | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  const perspective = chess.turn() as PieceColor;
  const recentKeys = new Set(recentFens.map(fenPositionKey));

  if (difficulty === 'Easy') {
    return chooseEasyMove(chess, moves, perspective, recentKeys);
  }

  // Always play immediate checkmate on every tier
  const mateInOne = moves.find((m) => m.san.includes('#'));
  if (mateInOne) return toDecision(mateInOne);

  // Principled human opening variety on early turns
  const book = tryOpeningBook(fen, moves, difficulty === 'Medium' ? 0.85 : 0.8);
  if (book) return book;

  const isHighTier =
    difficulty === 'Hard' || difficulty === 'Master' || difficulty === 'Grandmaster';
  const depth = isHighTier ? 3 : 2;
  const useQuiesce = isHighTier;
  const jitter =
    difficulty === 'Grandmaster'
      ? 0
      : difficulty === 'Master'
        ? 3
        : difficulty === 'Hard'
          ? 10
          : 44;
  const margin =
    difficulty === 'Grandmaster'
      ? 0
      : difficulty === 'Master'
        ? 4
        : difficulty === 'Hard'
          ? 10
          : 40;
  const deadline = nowMs() + (isHighTier ? 180 : 95);
  const baseEval = evaluateBoard(chess, perspective);

  const ordered = moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  let bestScore = -Infinity;
  const scored: Array<{ move: Move; score: number }> = [];

  for (const move of ordered) {
    chess.move(move);
    let val =
      alphabeta(chess, depth - 1, -Infinity, Infinity, false, perspective, deadline, useQuiesce) +
      (Math.random() - 0.5) * jitter;
    if (baseEval > 150 && recentKeys.has(fenPositionKey(chess.fen()))) {
      val -= 160;
    }
    chess.undo();
    scored.push({ move, score: val });
    if (val > bestScore) bestScore = val;
  }

  const topCandidates = scored.filter((s) => s.score >= bestScore - margin);
  const chosen =
    topCandidates[Math.floor(Math.random() * topCandidates.length)]?.move ?? ordered[0];

  return toDecision(chosen);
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
  const deadline = nowMs() + 45;
  const moves = chess
    .moves({ verbose: true })
    .sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  if (moves.length === 0) return { scoreCp: 0, mateIn: null, bestMove: null };

  let bestVal = maximizing ? -Infinity : Infinity;
  let best: Move = moves[0];
  let alpha = -Infinity;
  let beta = Infinity;

  for (const move of moves) {
    chess.move(move);
    const val = alphabeta(
      chess,
      Math.max(0, depth - 1),
      alpha,
      beta,
      !maximizing,
      'w',
      deadline,
      false,
    );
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
    if (alpha >= beta || nowMs() > deadline) break;
  }

  const bestMove = toDecision(best);
  if (Math.abs(bestVal) > 50000) {
    return { scoreCp: bestVal > 0 ? 99999 : -99999, mateIn: bestVal > 0 ? 1 : -1, bestMove };
  }
  return { scoreCp: Math.round(bestVal), mateIn: null, bestMove };
}

export function analyzeGamePositions(fens: string[]): AnalyzedPosition[] {
  return fens.map((fen) => evaluatePosition(fen, 2));
}

const GOAL_PIECE_POINTS: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

function sideMaterialPoints(chess: Chess, color: PieceColor): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color) {
        total += GOAL_PIECE_POINTS[cell.type as PieceType];
      }
    }
  }
  return total;
}

/**
 * Deterministic, goal-aware defensive reply engine for Open-Goal ("Solve Your Way") puzzles.
 * Runs identically in browser and Node server (zero randomness, no wall-clock cutoffs) so
 * both client and server agree 100% on King Simon's defense along any creative alternate line.
 */
export function chooseGoalDefenseMove(
  fen: string,
  goal: PuzzleGoal,
  playerColor: PieceColor,
): BotMoveDecision | null {
  const chess = new Chess(fen);
  const oppColor: PieceColor = playerColor === 'w' ? 'b' : 'w';
  if (chess.turn() !== oppColor) return null;

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return toDecision(moves[0]);

  const ordered = moves.sort(
    (a, b) => moveOrderScore(b) - moveOrderScore(a) || a.lan.localeCompare(b.lan),
  );
  const baseDiff = sideMaterialPoints(chess, playerColor) - sideMaterialPoints(chess, oppColor);

  let bestMove = ordered[0];
  let bestScore = -Infinity;

  for (const move of ordered) {
    chess.move(move);
    let score: number;

    if (chess.isCheckmate()) {
      score = 99000;
    } else if (chess.isDraw()) {
      score = 55000;
    } else {
      const searchDepth = goal.kind === 'checkmate' ? 2 : 1;
      score = alphabeta(
        chess,
        searchDepth,
        -Infinity,
        Infinity,
        false,
        oppColor,
        Number.MAX_SAFE_INTEGER,
        false,
      );

      const playerReplies = chess.moves({ verbose: true });
      let allowsImmediateMate = false;
      let allowsImmediateGoal = false;

      for (const reply of playerReplies) {
        chess.move(reply);
        if (chess.isCheckmate()) {
          allowsImmediateMate = true;
          chess.undo();
          break;
        }

        if (goal.kind === 'capture' && reply.captured === goal.targetPiece) {
          // Check whether opponent can immediately recapture on `reply.to` to neutralize material gain
          const recaptures = chess
            .moves({ verbose: true })
            .filter((rc) => rc.to === reply.to && rc.captured);
          let bestRecaptureLoss = 0;
          if (recaptures.length > 0) {
            bestRecaptureLoss = GOAL_PIECE_POINTS[reply.piece as PieceType];
          }
          const postDiff =
            sideMaterialPoints(chess, playerColor) -
            sideMaterialPoints(chess, oppColor) -
            bestRecaptureLoss;
          if (postDiff - baseDiff >= goal.minNetGain) {
            allowsImmediateGoal = true;
          }
        } else if (goal.kind === 'promote' && reply.promotion) {
          const recaptures = chess
            .moves({ verbose: true })
            .filter((rc) => rc.to === reply.to && rc.captured);
          if (!goal.mustSurvive || recaptures.length === 0) {
            allowsImmediateGoal = true;
          }
        }
        chess.undo();
      }

      if (allowsImmediateMate) {
        score -= 90000;
      } else if (allowsImmediateGoal) {
        score -= 6000;
      }

      // Goal-specific strategic preference: prioritize saving target piece or stopping advanced pawns
      if (goal.kind === 'promote' && move.captured === 'p') {
        score += 900;
      }
    }

    chess.undo();

    if (
      score > bestScore ||
      (score === bestScore && move.lan.localeCompare(bestMove.lan) < 0)
    ) {
      bestScore = score;
      bestMove = move;
    }
  }

  return toDecision(bestMove);
}
