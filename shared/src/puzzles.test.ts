import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { TACTICAL_PUZZLES, dailyPuzzle, getDailyPuzzleInfo, solvesPuzzleStep } from './puzzles.js';

const LEGACY_IDS = [
  'back-rank-thunder',
  'arabian-mate',
  'black-back-rank',
  'kiss-of-death',
  'smothered-crown',
  'scholars-strike',
  'anastasia-edge',
  'black-smothered',
  'royal-knight-fork',
  'royal-skewer',
  'queen-sac-corridor',
  'dark-queen-sac',
  'ladder-finish',
  'queen-kiss-corner',
  'diagonal-bishop-skewer',
  'queen-fork-rook',
  'rook-pin-queen',
  'promotion-thunder',
  'knight-family-fork',
  'opera-deflection',
];

describe('60-puzzle gradual difficulty ladder & Weekly Daily Ramp', () => {
  it('contains 60 unique puzzles (20 Warmup, 20 Tactical, 20 Master) preserving all 20 legacy IDs', () => {
    expect(TACTICAL_PUZZLES).toHaveLength(60);
    const ids = new Set(TACTICAL_PUZZLES.map((p) => p.id));
    const titles = new Set(TACTICAL_PUZZLES.map((p) => p.title));
    expect(ids.size).toBe(60);
    expect(titles.size).toBe(60);

    for (const legacyId of LEGACY_IDS) {
      expect(ids.has(legacyId), `Missing legacy puzzle ID: ${legacyId}`).toBe(true);
    }

    expect(TACTICAL_PUZZLES.filter((p) => p.difficulty === 'Warmup')).toHaveLength(20);
    expect(TACTICAL_PUZZLES.filter((p) => p.difficulty === 'Tactical')).toHaveLength(20);
    expect(TACTICAL_PUZZLES.filter((p) => p.difficulty === 'Master')).toHaveLength(20);
  });

  it('ascends strictly in Elo from 450 (Page 1) to 2050 (Page 3)', () => {
    expect(TACTICAL_PUZZLES[0].rating).toBeLessThanOrEqual(500);
    expect(TACTICAL_PUZZLES[TACTICAL_PUZZLES.length - 1].rating).toBeGreaterThanOrEqual(2000);
    for (let i = 1; i < TACTICAL_PUZZLES.length; i++) {
      expect(
        TACTICAL_PUZZLES[i].rating,
        `Puzzle #${i + 1} (${TACTICAL_PUZZLES[i].id}) rating should be >= #${i}`,
      ).toBeGreaterThanOrEqual(TACTICAL_PUZZLES[i - 1].rating);
    }
  });

  it('verifies every FEN, hintSquare, legal UCI line, and checkmate finish in chess.js', () => {
    const errors: string[] = [];
    for (const puzzle of TACTICAL_PUZZLES) {
      try {
        const game = new Chess(puzzle.fen);
        if (game.turn() !== puzzle.orientation) {
          errors.push(`${puzzle.id}: turn mismatch`);
          continue;
        }
        const hintPiece = game.get(puzzle.hintSquare);
        if (hintPiece?.color !== puzzle.orientation) {
          errors.push(`${puzzle.id}: hintSquare ${puzzle.hintSquare} invalid`);
          continue;
        }
        if (puzzle.line.length % 2 !== 1) {
          errors.push(`${puzzle.id}: line length must be odd`);
          continue;
        }
        let stepFailed = false;
        for (let i = 0; i < puzzle.line.length; i++) {
          const uci = puzzle.line[i];
          if (!solvesPuzzleStep(puzzle, i, game, uci)) {
            errors.push(`${puzzle.id}: step ${i} (${uci}) failed solvesPuzzleStep`);
            stepFailed = true;
            break;
          }
          const applied = game.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci[4],
          });
          if (!applied) {
            errors.push(`${puzzle.id}: step ${i} (${uci}) illegal`);
            stepFailed = true;
            break;
          }
        }
        if (stepFailed) continue;
        if (game.turn() === puzzle.orientation) {
          errors.push(`${puzzle.id}: did not end on opponent turn`);
        }
        if (puzzle.theme.includes('Mate') && !game.isCheckmate()) {
          errors.push(`${puzzle.id} (${puzzle.theme}): did not end in checkmate`);
        }
      } catch (err) {
        errors.push(`${puzzle.id}: threw ${(err as Error).message}`);
      }
    }
    expect(errors).toEqual([]);
  });

  it('follows the Weekly Difficulty Ramp (Mon-Tue Warmup, Wed-Fri Tactical, Sat-Sun Master) without immediate repeats', () => {
    // 2027-01-04 is a Monday
    const week = [
      { date: '2027-01-04', day: 'MON', tier: 'Warmup' },
      { date: '2027-01-05', day: 'TUE', tier: 'Warmup' },
      { date: '2027-01-06', day: 'WED', tier: 'Tactical' },
      { date: '2027-01-07', day: 'THU', tier: 'Tactical' },
      { date: '2027-01-08', day: 'FRI', tier: 'Tactical' },
      { date: '2027-01-09', day: 'SAT', tier: 'Master' },
      { date: '2027-01-10', day: 'SUN', tier: 'Master' },
    ] as const;

    const seen = new Set<string>();
    for (const item of week) {
      const info = getDailyPuzzleInfo(item.date);
      expect(info.dayLabel).toBe(item.day);
      expect(info.tier).toBe(item.tier);
      expect(info.puzzle.difficulty).toBe(item.tier);
      expect(dailyPuzzle(item.date).id).toBe(info.puzzle.id);
      seen.add(info.puzzle.id);
    }
    expect(seen.size).toBe(7);

    // Next Monday should pick a different Warmup puzzle than this Monday
    const nextMon = getDailyPuzzleInfo('2027-01-11');
    expect(nextMon.tier).toBe('Warmup');
    expect(nextMon.puzzle.id).not.toBe(getDailyPuzzleInfo('2027-01-04').puzzle.id);
  });
});
