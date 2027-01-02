import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { TACTICAL_PUZZLES, type Square } from '@arcade-chess/shared';
import {
  getPuzzleElo,
  judgeCorrectPuzzleMove,
  judgeWrongPuzzleMove,
  puzzleReaction,
} from './puzzleJudge';

describe('King Simon Smart Tutor & Move Judge', () => {
  it('only plays the two pranks on repeated incorrect puzzle moves', () => {
    const puzzle = TACTICAL_PUZZLES.find((p) => p.id === 'back-rank-thunder')!;
    const verdict = judgeWrongPuzzleMove(puzzle.fen, puzzle, 0, 'd1', 'd5');
    expect([1, 2, 3, 4].map(count => puzzleReaction(verdict, count))).toEqual([
      'missed', 'tease', 'bellyLaugh', 'missed',
    ]);
    expect(puzzleReaction({ ...verdict, kind: 'intro' }, 2)).toBe('missed');
  });

  it('detects hanging-piece mistakes and explains why the move drops material', () => {
    const puzzle = TACTICAL_PUZZLES.find((p) => p.id === 'scholars-strike')!;
    // Ba6 leaves the bishop exposed to bxa6.
    const verdict = judgeWrongPuzzleMove(puzzle.fen, puzzle, 0, 'c4', 'a6');
    expect(verdict.kind).toBe('wrong');
    expect(verdict.badge).toBe('?? Hangs Piece');
    expect(verdict.pose).toBe('mistake');
    expect(verdict.explanation.length).toBeGreaterThan(20);
  });

  it('shows the thinking pose for a missed knight fork', () => {
    const puzzle = TACTICAL_PUZZLES.find((p) => p.id === 'royal-knight-fork')!;
    const verdict = judgeWrongPuzzleMove(puzzle.fen, puzzle, 0, 'b5', 'd6');
    expect(verdict.kind).toBe('wrong');
    expect(verdict.pose).toBe('missed');
  });

  it('praises right piece on wrong square as So Close', () => {
    const backRank = TACTICAL_PUZZLES.find((p) => p.id === 'back-rank-thunder')!;
    // Moving Rook d1 -> d5 is the right piece (d1) on a safe non-mating square
    const verdict = judgeWrongPuzzleMove(backRank.fen, backRank, 0, 'd1', 'd5');
    expect(verdict.badge).toBe('?! So Close');
    expect(verdict.pose).toBe('missed');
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
    expect(verdict.pose).toBe('good');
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
