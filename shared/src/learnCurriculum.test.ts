import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  ALL_LEARN_LESSONS,
  applyStarDrillMove,
  LEARN_UNITS,
  solvesLearnTacticStep,
  TACTICAL_PUZZLES,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
} from './index.js';

describe('Learn with King Simon curriculum integrity', () => {
  it('defines 4 structured units with 16 lessons and 4 reward chests', () => {
    expect(LEARN_UNITS).toHaveLength(4);
    expect(ALL_LEARN_LESSONS).toHaveLength(16);
    for (const unit of LEARN_UNITS) {
      expect(unit.lessons.length).toBe(4);
      expect(unit.chest.unitId).toBe(unit.id);
    }
  });

  it('validates every Star-Collection drill solution legally clears all stars', () => {
    for (const lesson of ALL_LEARN_LESSONS) {
      for (const ex of lesson.exercises) {
        if (ex.kind !== 'stars') continue;
        let pieces = new Map<Square, { color: PieceColor; type: PieceType }>(
          ex.pieces.map((p) => [p.square, { color: p.color, type: p.type }]),
        );
        let stars = new Set<Square>(ex.stars);
        expect(ex.solution.length, `${lesson.id}/${ex.id} empty solution`).toBeGreaterThan(0);

        for (const uci of ex.solution) {
          const from = uci.slice(0, 2) as Square;
          const to = uci.slice(2, 4) as Square;
          const promo = uci[4] as PromotionPiece | undefined;
          const res = applyStarDrillMove(pieces, stars, from, to, ex.orientation, promo);
          expect(res, `Illegal star drill move ${uci} in ${lesson.id}/${ex.id}`).not.toBeNull();
          pieces = res!.nextPieces;
          stars = res!.nextStars;
        }
        expect(stars.size, `Uncollected stars remain in ${lesson.id}/${ex.id}`).toBe(0);
      }
    }
  });

  it('validates every tactical & rule drill move line in chess.js', () => {
    for (const lesson of ALL_LEARN_LESSONS) {
      for (const ex of lesson.exercises) {
        if (ex.kind !== 'tactic') continue;
        const chess = new Chess(ex.fen);
        expect(chess.turn(), `Turn mismatch in ${lesson.id}/${ex.id}`).toBe(ex.orientation);
        for (let i = 0; i < ex.line.length; i++) {
          const uci = ex.line[i];
          if (i % 2 === 0) {
            expect(
              solvesLearnTacticStep(ex, i, chess, uci),
              `Player move ${uci} rejected in ${lesson.id}/${ex.id}`,
            ).toBe(true);
          }
          const from = uci.slice(0, 2) as Square;
          const to = uci.slice(2, 4) as Square;
          const promotion = uci[4] as PromotionPiece | undefined;
          const applied = chess.move({ from, to, promotion });
          expect(applied, `Illegal tactic move ${uci} in ${lesson.id}/${ex.id}`).not.toBeNull();
        }
        if (ex.acceptAnyMate) {
          expect(chess.isCheckmate(), `Expected checkmate in ${lesson.id}/${ex.id}`).toBe(true);
        }
      }
    }
  });

  it('validates all 20 tactical puzzles in TACTICAL_PUZZLES', () => {
    expect(TACTICAL_PUZZLES.length).toBeGreaterThanOrEqual(20);
    for (const p of TACTICAL_PUZZLES) {
      const chess = new Chess(p.fen);
      expect(chess.turn(), `Turn mismatch in puzzle ${p.id}`).toBe(p.orientation);
      for (const uci of p.line) {
        const applied = chess.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: uci[4] as PromotionPiece | undefined,
        });
        expect(applied, `Illegal move ${uci} in puzzle ${p.id}`).not.toBeNull();
      }
      if (p.theme.includes('Mate')) {
        expect(chess.isCheckmate(), `Puzzle ${p.id} must end in checkmate`).toBe(true);
      }
    }
  });
});
