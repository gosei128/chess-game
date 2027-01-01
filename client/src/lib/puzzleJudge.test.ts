import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { TACTICAL_PUZZLES, type Square } from '@arcade-chess/shared';
import {
  getPuzzleElo,
  judgeCorrectPuzzleMove,
  judgeWrongPuzzleMove,
} from './puzzleJudge';

describe('King Simon Smart Tutor & Move Judge', () => {
  it('detects hanging-piece mistakes and explains why the move drops material', () => {
    const forkPuzzle = TACTICAL_PUZZLES.find((p) => p.id === 'royal-knight-fork')!;
    // Moving White Knight b5 -> d6 hangs it to Black's bishop/pawn
    const verdict = judgeWrongPuzzleMove(forkPuzzle.fen, forkPuzzle, 0, 'b5', 'd6');
    expect(verdict.kind).toBe('wrong');
    expect(verdict.badge).toMatch(/Hangs Piece|So Close/);
    expect(verdict.explanation.length).toBeGreaterThan(20);
  });

  it('praises right piece on wrong square as So Close', () => {
    const backRank = TACTICAL_PUZZLES.find((p) => p.id === 'back-rank-thunder')!;
    // Moving Rook d1 -> d5 is the right piece (d1) on a safe non-mating square
    const verdict = judgeWrongPuzzleMove(backRank.fen, backRank, 0, 'd1', 'd5');
    expect(verdict.badge).toBe('?! So Close');
    expect(verdict.explanation).toContain('Rook');
  });

  it('recognizes Brilliant Queen sacrifice on multi-move Mate-in-2 setup', () => {
    const qSac = TACTICAL_PUZZLES.find((p) => p.id === 'queen-sac-corridor')!;
    const chess = new Chess(qSac.fen);
    const moved = chess.move({ from: 'e2', to: 'e8' })!;
    const verdict = judgeCorrectPuzzleMove(
      chess.fen(),
      moved.san,
      'q',
      'e8' as Square,
      qSac,
      false,
    );
    expect(verdict.kind).toBe('step-good');
    expect(verdict.badge).toBe('!! Brilliant Sac');
    expect(verdict.boardGrade).toBe('brilliant');
  });

  it('celebrates Checkmate finishes and assigns monotonic Elo tiers', () => {
    const backRank = TACTICAL_PUZZLES.find((p) => p.id === 'back-rank-thunder')!;
    const chess = new Chess(backRank.fen);
    const moved = chess.move({ from: 'd1', to: 'd8' })!;
    const verdict = judgeCorrectPuzzleMove(
      chess.fen(),
      moved.san,
      'r',
      'd8' as Square,
      backRank,
      true,
    );
    expect(verdict.kind).toBe('solved');
    expect(verdict.badge).toBe('!! Checkmate');
    expect(verdict.pose).toBe('mate');

    const opera = TACTICAL_PUZZLES.find((p) => p.id === 'opera-deflection')!;
    expect(getPuzzleElo(opera)).toBeGreaterThan(getPuzzleElo(backRank));
  });
});
