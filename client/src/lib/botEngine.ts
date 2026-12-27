import { Chess } from 'chess.js';
import {
  PIECE_VALUES,
  type PieceType,
  type PromotionPiece,
  type Square,
} from '@arcade-chess/shared';

export interface BotMoveDecision {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set([
  'c3',
  'd3',
  'e3',
  'f3',
  'c4',
  'f4',
  'c5',
  'f5',
  'c6',
  'd6',
  'e6',
  'f6',
]);

/**
 * Fast, deterministic-rules local bot using chess.js legal moves.
 * Biased toward checkmates, profitable captures, checks, and center development,
 * with light variety so casual matches feel lively and fun.
 */
export function chooseBotMove(
  fen: string,
  difficulty: 'Easy' | 'Medium' | 'Hard' = 'Medium',
): BotMoveDecision | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  if (difficulty === 'Easy') {
    const { from, to, promotion } = moves[Math.floor(Math.random() * moves.length)];
    return { from, to, promotion: promotion as PromotionPiece | undefined };
  }

  let bestScore = -Infinity;
  const scored: Array<{ move: (typeof moves)[number]; score: number }> = [];

  for (const move of moves) {
    let score = Math.random() * (difficulty === 'Hard' ? 0.15 : 1.4);

    if (move.captured) {
      const victimVal = PIECE_VALUES[move.captured as PieceType] ?? 1;
      const attackerVal = PIECE_VALUES[move.piece as PieceType] ?? 1;
      score += victimVal * 10 - attackerVal * 1.5 + 4;
    }

    if (move.promotion) {
      score += move.promotion === 'q' ? 24 : 8;
    }

    if (CENTER_SQUARES.has(move.to)) score += 2.6;
    else if (EXTENDED_CENTER.has(move.to)) score += 1.1;

    if (move.piece === 'n' || move.piece === 'b') score += 0.9;
    if (move.flags.includes('k') || move.flags.includes('q')) score += 4.5;

    // 1-ply lookahead for mate / check / hanging piece penalty
    const sim = new Chess(fen);
    const applied = sim.move(move);
    if (applied) {
      if (sim.isCheckmate()) {
        score += 1000;
      } else {
        if (sim.inCheck()) score += 5.5;
        // Penalize moving to a square immediately captured by a lower-value piece
        const replies = sim.moves({ verbose: true });
        let worstLoss = 0;
        for (const r of replies) {
          if (difficulty === 'Hard') {
            if (r.san.endsWith('#')) worstLoss = 2000;
            else if (r.captured) worstLoss = Math.max(worstLoss, 12 * PIECE_VALUES[r.captured]);
          }
          if (r.to === move.to && r.captured) {
            const myVal = PIECE_VALUES[move.piece as PieceType] ?? 1;
            const oppVal = PIECE_VALUES[r.piece as PieceType] ?? 1;
            worstLoss = Math.max(worstLoss, myVal * 8 - oppVal * 2);
          }
        }
        score -= worstLoss * 0.65;
      }
    }

    scored.push({ move, score });
    if (score > bestScore) bestScore = score;
  }

  // Pick among top moves within 1.5 points of bestScore for natural play
  const candidates = scored.filter(
    (s) => s.score >= bestScore - (difficulty === 'Hard' ? 0.1 : 1.5),
  );
  const chosen = candidates[Math.floor(Math.random() * candidates.length)]?.move ?? moves[0];

  return {
    from: chosen.from as Square,
    to: chosen.to as Square,
    promotion: chosen.promotion as PromotionPiece | undefined,
  };
}
