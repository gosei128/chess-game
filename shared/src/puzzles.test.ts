import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  ALL_PUZZLES,
  OPEN_GOAL_PUZZLES,
  TACTICAL_PUZZLES,
  dailyPuzzle,
  evaluatePuzzleGoal,
  getDailyPuzzleInfo,
  getOpenGoalReplyMove,
  solvesPuzzleStep,
} from './puzzles.js';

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

describe('20 Open-Goal ("Solve Your Way") puzzles & dynamic defense', () => {
  it('contains 20 unique Open-Goal puzzles ascending smoothly from 600 to 1800 Elo with spoiler-free prompts', () => {
    expect(OPEN_GOAL_PUZZLES).toHaveLength(20);
    const ids = new Set(OPEN_GOAL_PUZZLES.map((p) => p.id));
    expect(ids.size).toBe(20);

    // Ensure no ID collisions with TACTICAL_PUZZLES
    const tacticalIds = new Set(TACTICAL_PUZZLES.map((p) => p.id));
    for (const p of OPEN_GOAL_PUZZLES) {
      expect(tacticalIds.has(p.id), `Duplicate ID with TACTICAL_PUZZLES: ${p.id}`).toBe(false);
      expect(p.goal, `${p.id} must define goal`).toBeDefined();
      expect(p.strategicHint, `${p.id} must define strategicHint`).toBeTruthy();
      // Prompt must state the move budget and must NOT name any square coordinate like e4/d8/f7
      expect(p.prompt).toMatch(/in \d+ moves\?/i);
      expect(p.prompt).not.toMatch(/\b[a-h][1-8]\b/);
    }

    expect(OPEN_GOAL_PUZZLES[0].rating).toBe(600);
    expect(OPEN_GOAL_PUZZLES[OPEN_GOAL_PUZZLES.length - 1].rating).toBe(1800);
    for (let i = 1; i < OPEN_GOAL_PUZZLES.length; i++) {
      expect(OPEN_GOAL_PUZZLES[i].rating).toBeGreaterThanOrEqual(OPEN_GOAL_PUZZLES[i - 1].rating);
    }
  });

  it('verifies all 20 reference lines are legal in chess.js and satisfy evaluatePuzzleGoal within maxMoves', () => {
    const errors: string[] = [];
    for (const puzzle of OPEN_GOAL_PUZZLES) {
      try {
        const game = new Chess(puzzle.fen);
        if (game.turn() !== puzzle.orientation) {
          errors.push(`${puzzle.id}: turn mismatch`);
          continue;
        }
        if (game.inCheck()) {
          errors.push(`${puzzle.id}: starts in check`);
          continue;
        }
        const hintCell = game.get(puzzle.hintSquare);
        if (hintCell?.color !== puzzle.orientation) {
          errors.push(`${puzzle.id}: invalid hintSquare ${puzzle.hintSquare}`);
          continue;
        }
        const played: string[] = [];
        for (let i = 0; i < puzzle.line.length; i++) {
          const uci = puzzle.line[i];
          const applied = game.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci[4],
          });
          if (!applied) {
            errors.push(`${puzzle.id}: illegal reference move at ply ${i}: ${uci}`);
            break;
          }
          played.push(applied.lan);
        }
        const evalResult = evaluatePuzzleGoal(puzzle, played);
        if (evalResult.status !== 'solved') {
          errors.push(
            `${puzzle.id}: reference line did not solve goal (status=${evalResult.status}, gain=${evalResult.netMaterialGain}, reason=${evalResult.reason})`,
          );
        }
        if (puzzle.goal && evalResult.playerMovesUsed > puzzle.goal.maxMoves) {
          errors.push(
            `${puzzle.id}: used ${evalResult.playerMovesUsed} > maxMoves ${puzzle.goal.maxMoves}`,
          );
        }
      } catch (err) {
        errors.push(`${puzzle.id}: threw ${(err as Error).message}`);
      }
    }
    expect(errors).toEqual([]);
  });

  it('accepts creative alternate legal solutions against dynamic King Simon defense', () => {
    // #03 Two-Step Checkmate: reference is 1. Re8+ Rxe8 2. Qxe8#, alternate 1. Qe8+ Rxe8 2. Rxe8# also wins!
    const mate2 = OPEN_GOAL_PUZZLES.find((p) => p.id === 'og-two-step-checkmate')!;
    const reply1 = getOpenGoalReplyMove(mate2, ['b5e8']);
    expect(reply1).toBe('a8e8');
    expect(evaluatePuzzleGoal(mate2, ['b5e8', reply1!, 'e1e8']).status).toBe('solved');

    // #18 Fortress Crumbles: reference is 1. Rxe7 Rxe7 2. Qd8+ Kh7 3. Qxe7; alternate 1. Qd8+ Kh7 2. Rxe7 ALSO wins!
    const fortress = OPEN_GOAL_PUZZLES.find((p) => p.id === 'og-fortress-crumbles')!;
    const fReply1 = getOpenGoalReplyMove(fortress, ['d1d8']);
    expect(fReply1).toBeTruthy();
    if (fReply1 === 'g8h7') {
      const fReply2 = getOpenGoalReplyMove(fortress, ['d1d8', 'g8h7', 'e1e7']);
      expect(fReply2).toBeTruthy();
      const finishMove = fReply2 === 'a7e7' ? 'd8e7' : 'g1h2';
      expect(evaluatePuzzleGoal(fortress, ['d1d8', 'g8h7', 'e1e7', fReply2!, finishMove]).status).toBe(
        'solved',
      );
    } else if (fReply1 === 'e7e8') {
      expect(evaluatePuzzleGoal(fortress, ['d1d8', 'e7e8', 'e1e8']).status).toBe('solved');
    }

    // #09 Queen Hunt: reference is 1. Rd8+ Qxd8 2. Nf7+ Kg8 3. Nxd8, alternate 1. Nf7+ Kg8 2. Rd8+ Qxd8 3. Nxd8 ALSO wins!
    const hunt = OPEN_GOAL_PUZZLES.find((p) => p.id === 'og-queen-hunt')!;
    const r1 = getOpenGoalReplyMove(hunt, ['e5f7']);
    expect(r1).toBe('h8g8');
    const r2 = getOpenGoalReplyMove(hunt, ['e5f7', r1!, 'd1d8']);
    expect(r2).toBe('c8d8');
    expect(evaluatePuzzleGoal(hunt, ['e5f7', r1!, 'd1d8', r2!, 'f7d8']).status).toBe('solved');
  });

  it('defends dynamically when the player plays a passive off-line move and reports out_of_moves when budget expires', () => {
    const net = OPEN_GOAL_PUZZLES.find((p) => p.id === 'og-queen-in-the-net')!;
    // Passive move h2-h3 lets Simon save his queen or move actively
    const reply = getOpenGoalReplyMove(net, ['h2h3']);
    expect(reply).toBeTruthy();
    const eval1 = evaluatePuzzleGoal(net, ['h2h3', reply!]);
    expect(eval1.status).toBe('in_progress');
    expect(eval1.playerMovesUsed).toBe(1);

    // A second passive move uses up the 2-move budget without capturing the queen
    const eval2 = evaluatePuzzleGoal(net, ['h2h3', reply!, 'g2g3']);
    expect(eval2.status).toBe('out_of_moves');
  });

  it('combines all 80 puzzles into ALL_PUZZLES sorted smoothly in ascending Elo order with spoiler-free prompts', () => {
    expect(ALL_PUZZLES).toHaveLength(80);
    const ids = new Set(ALL_PUZZLES.map((p) => p.id));
    expect(ids.size).toBe(80);
    expect(ALL_PUZZLES.filter((p) => Boolean(p.goal))).toHaveLength(20);
    const spoilerPattern =
      /\b([a-h][1-8]|sacrifice|underpromote|fork|skewer|pin|smothered|deflect|ladder|discovered|battery)\b/i;
    for (let i = 0; i < ALL_PUZZLES.length; i++) {
      const p = ALL_PUZZLES[i];
      expect(p.prompt, `${p.id} prompt should not spoil solution: "${p.prompt}"`).not.toMatch(
        spoilerPattern,
      );
      if (i > 0) {
        expect(p.rating).toBeGreaterThanOrEqual(ALL_PUZZLES[i - 1].rating);
      }
    }
  });
});
