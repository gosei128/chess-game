import { Chess, type Move } from 'chess.js';
import { PIECE_VALUES, type MoveRecord, type PieceType } from '@arcade-chess/shared';

export type MoveQuality =
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export const annotations: Record<MoveQuality, { label: string; symbol: string }> = {
  brilliant: { label: 'Brilliant', symbol: '!!' },
  best: { label: 'Best', symbol: '★' },
  excellent: { label: 'Excellent', symbol: '!' },
  good: { label: 'Good', symbol: '✓' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!' },
  mistake: { label: 'Mistake', symbol: '?' },
  blunder: { label: 'Blunder', symbol: '??' },
};

export interface EngineScore {
  /** Perspective of the side to move in the evaluated FEN. */
  type: 'cp' | 'mate';
  value: number;
}

export interface PvLine {
  multipv: number;
  score: EngineScore;
  bestMove: string;
  pv: string[];
  depth: number;
}

export interface PositionEval {
  fen: string;
  depth: number;
  lines: PvLine[];
}

export function negateScore(score: EngineScore): EngineScore {
  return { type: score.type, value: -score.value };
}

/**
 * Converts a Stockfish score (side-to-move perspective) into expected win probability [0, 100].
 * Uses the Lichess/Chess.com logistic curve so eval swings in already-decided games
 * are weighted far less than swings in balanced positions.
 */
export function scoreToWinPercent(score: EngineScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const clamped = Math.max(-2000, Math.min(2000, score.value));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Parses a Stockfish UCI `info` line into a PvLine, ignoring transient lowerbound/upperbound lines.
 */
export function parseUciInfoLine(line: string): PvLine | null {
  if (!line.startsWith('info ') || !line.includes(' score ') || !line.includes(' pv ')) {
    return null;
  }
  if (line.includes(' lowerbound') || line.includes(' upperbound')) {
    return null;
  }

  const depthMatch = /\bdepth (\d+)/.exec(line);
  const multipvMatch = /\bmultipv (\d+)/.exec(line);
  const scoreMatch = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const pvMatch = /\bpv ([a-h][1-8][a-h][1-8][qrbn]?(?:\s+[a-h][1-8][a-h][1-8][qrbn]?)*)/.exec(line);

  if (!depthMatch || !scoreMatch || !pvMatch) return null;

  const pv = pvMatch[1].trim().split(/\s+/);
  if (!pv.length) return null;

  return {
    depth: Number(depthMatch[1]),
    multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
    score: {
      type: scoreMatch[1] as 'cp' | 'mate',
      value: Number(scoreMatch[2]),
    },
    bestMove: pv[0],
    pv,
  };
}

/**
 * Computes terminal evaluation for positions with no legal moves (checkmate / draw)
 * without needing to query Stockfish.
 */
export function evaluateTerminalPosition(fen: string): PositionEval | null {
  const chess = new Chess(fen);
  const moves = chess.moves();
  if (moves.length > 0 && !chess.isDraw()) return null;

  if (chess.isCheckmate()) {
    // Side to move is checkmated -> mate -0 (lost for side to move).
    return {
      fen,
      depth: 0,
      lines: [{ multipv: 1, score: { type: 'mate', value: -1 }, bestMove: '', pv: [], depth: 0 }],
    };
  }
  if (chess.isDraw() || chess.isStalemate()) {
    return {
      fen,
      depth: 0,
      lines: [{ multipv: 1, score: { type: 'cp', value: 0 }, bestMove: '', pv: [], depth: 0 }],
    };
  }
  return null;
}

function gain(move: Pick<Move, 'captured' | 'promotion'>): number {
  return (move.captured ? PIECE_VALUES[move.captured as PieceType] : 0)
    + (move.promotion ? PIECE_VALUES[move.promotion as PieceType] - 1 : 0);
}

/**
 * Checks whether an opponent capture `reply` genuinely wins material (>= 2 pawns net)
 * even after allowing the mover's best immediate recapture on `reply.to`.
 */
function captureWinsMaterial(reply: Move, movedGain: number): boolean {
  const victimValue = reply.captured ? PIECE_VALUES[reply.captured as PieceType] : 0;
  if (victimValue < 3) return false;

  const rawLoss = victimValue - movedGain;
  if (rawLoss < 2) return false;

  const afterReply = new Chess(reply.after);
  const recaptures = afterReply
    .moves({ verbose: true })
    .filter((m) => m.to === reply.to);

  if (recaptures.length === 0) return true;

  // If every immediate recapture either loses net material >= 2 or allows immediate checkmate,
  // the offered piece is genuinely sacrificed.
  return recaptures.every((recap) => {
    const afterRecap = new Chess(recap.after);
    const oppReplies = afterRecap.moves({ verbose: true });
    if (oppReplies.some((m) => m.san.endsWith('#'))) return true;

    const oppTakesBack = oppReplies.some((m) => m.to === recap.to);
    const netLoss =
      victimValue
      - movedGain
      - gain(recap)
      + (oppTakesBack ? PIECE_VALUES[recap.piece as PieceType] : 0);
    return netLoss >= 2;
  });
}

/**
 * Detects whether `move` genuinely sacrifices a non-pawn piece (either the moved piece itself
 * or another piece worth >= 3 left en prise without equalizing material compensation).
 */
export function isSacrificeMove(move: MoveRecord): boolean {
  if (move.isCheckmate) return false;

  const positionAfter = new Chess(move.fenAfter);
  const replies = positionAfter.moves({ verbose: true });
  if (!replies.length) return false;

  const movedGain = gain(move);

  // Check captures of the moved piece first, then any other friendly non-pawn left hanging.
  for (const reply of replies) {
    if (!reply.captured) continue;
    if (reply.to === move.to && move.piece === 'p') continue;
    if (captureWinsMaterial(reply, movedGain)) {
      return true;
    }
  }

  return false;
}

/**
 * Classifies a chess move into one of the 7 standard tiers using Stockfish evaluations
 * of `fenBefore` (with MultiPV >= 2 when available) and `fenAfter`.
 */
export function classifyMoveFromEvals(
  fenBefore: string,
  move: MoveRecord,
  beforeEval: PositionEval,
  afterEval: PositionEval,
): MoveQuality {
  const bestBefore = beforeEval.lines[0];
  if (!bestBefore) return 'good';

  const secondBestBefore = beforeEval.lines[1];
  const playedUci = `${move.from}${move.to}${move.promotion ?? ''}`;
  const isEngineBest = bestBefore.bestMove === playedUci;

  const legalBeforeCount = new Chess(fenBefore).moves().length;

  // Compute mover's score after their move (negating opponent's score in fenAfter).
  let moverScoreAfter: EngineScore;
  if (move.isCheckmate) {
    moverScoreAfter = { type: 'mate', value: 1 };
  } else if (afterEval.lines[0]) {
    moverScoreAfter = negateScore(afterEval.lines[0].score);
  } else {
    moverScoreAfter = { type: 'cp', value: 0 };
  }

  const winBefore = scoreToWinPercent(bestBefore.score);
  const winAfter = scoreToWinPercent(moverScoreAfter);
  const winLoss = Math.max(0, winBefore - winAfter);

  const isForcedOnlyMove = legalBeforeCount <= 1;

  // Check for Brilliant (!!):
  // - Must be Best or near-Best (winLoss <= 2) and not a forced/checkmate move
  // - Must genuinely sacrifice a piece (value >= 3)
  // - Must stay viable after the move (winAfter >= 45)
  // - Position must not already be trivially won without this sacrifice
  if (!isForcedOnlyMove && !move.isCheckmate && (isEngineBest || winLoss <= 2.0) && winAfter >= 45) {
    const winSecondBest = secondBestBefore ? scoreToWinPercent(secondBestBefore.score) : null;
    const afterIsForcedMate = moverScoreAfter.type === 'mate' && moverScoreAfter.value > 0;
    const secondIsForcedMate =
      secondBestBefore?.score.type === 'mate' && secondBestBefore.score.value > 0;

    const standsOut =
      winSecondBest !== null
        ? winSecondBest < 85 && (isEngineBest || winAfter >= winSecondBest || (afterIsForcedMate && !secondIsForcedMate))
        : winBefore < 85;

    if (standsOut && isSacrificeMove(move)) {
      return 'brilliant';
    }
  }

  // Delivering checkmate is always Best.
  if (move.isCheckmate) return 'best';

  // Walking into an avoidable forced mate when not already getting mated.
  const wasBeingMated = bestBefore.score.type === 'mate' && bestBefore.score.value < 0;
  const nowBeingMated = moverScoreAfter.type === 'mate' && moverScoreAfter.value < 0;
  if (!wasBeingMated && nowBeingMated && winBefore >= 12) {
    return 'blunder';
  }

  // If already getting mated, only matching Stockfish's best defense (or not shortening mate) is Best.
  if (wasBeingMated && nowBeingMated) {
    if (isEngineBest || isForcedOnlyMove) return 'best';
    const bestDist = Math.abs(bestBefore.score.value);
    const afterDist = Math.abs(moverScoreAfter.value);
    if (afterDist >= bestDist - 1) return 'good';
    return 'inaccuracy';
  }

  // Throwing away a forced mate into a non-winning or worse position.
  const hadForcedMate = bestBefore.score.type === 'mate' && bestBefore.score.value > 0;
  const keptForcedMate = moverScoreAfter.type === 'mate' && moverScoreAfter.value > 0;
  if (hadForcedMate && !keptForcedMate) {
    if (winAfter < 65) return 'blunder';
    if (winAfter < 85) return 'mistake';
    return 'inaccuracy';
  }

  // Exact engine top move (or only legal move) is never penalized by depth-1 horizon noise.
  if (isEngineBest || isForcedOnlyMove) return 'best';

  if (winLoss <= 0.5) return 'best';
  if (winLoss <= 2.5) return 'excellent';
  if (winLoss <= 5.5) return 'good';
  if (winLoss <= 10.5) return 'inaccuracy';
  if (winLoss <= 20.0) return 'mistake';
  return 'blunder';
}

/**
 * Lightweight fallback used only if Stockfish WASM cannot initialize in the environment.
 */
export function gradeMoveFallback(move: MoveRecord): MoveQuality | undefined {
  if (move.isCheckmate) return 'best';
  const position = new Chess(move.fenAfter);
  const replies = position.moves({ verbose: true });
  if (!replies.length || position.isDraw()) return undefined;
  if (replies.some((m) => m.san.endsWith('#'))) return 'blunder';

  for (const reply of replies) {
    const loss = gain(reply) - gain(move);
    if (loss < 3) continue;
    const responses = new Chess(reply.after).moves({ verbose: true });
    if (responses.length && !responses.some((m) => m.san.endsWith('#') || loss - gain(m) < 3)) {
      return 'blunder';
    }
  }
  return undefined;
}
