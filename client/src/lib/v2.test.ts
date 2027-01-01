import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { evaluateBoard, getSeatColor, KING_RATINGS } from '@arcade-chess/shared';
import { TACTICAL_PUZZLES, solvesPuzzleStep, remainingRushSeconds } from './puzzles';
import { chooseBotMove, evaluatePosition } from './botEngine';
import {
  buildPgn,
  computeReviewStats,
  evalToWhitePercent,
  findNextKeyMoment,
  formatEvalLabel,
  parsePgnOrFen,
} from './pgn';
import { toWhitePerspectiveEval } from './stockfishClient';
import { detectOpening } from './openings';
import { OPENING_LESSONS, describeMoveNotation } from './openingLessons';
import { buildBoardArrowGeometry } from './boardArrows';
import {
  DEFAULT_PROGRESSION,
  QUEST_DEFS,
  advanceQuest,
  applyDailyReset,
  type ProgressionState,
} from './progression';

describe('Tactical Puzzles integrity', () => {
  it('accepts all three Royal Battery mates without changing the puzzle board', () => {
    const puzzle = TACTICAL_PUZZLES.find(p => p.id === 'kiss-of-death')!;
    const game = new Chess(puzzle.fen);
    for (const uci of ['f6d8', 'f6g7', 'f6h8']) expect(solvesPuzzleStep(puzzle, 0, game, uci)).toBe(true);
    expect(solvesPuzzleStep(puzzle, 0, game, 'f6g5')).toBe(false);
    expect(solvesPuzzleStep(puzzle, 0, game, 'f6e4')).toBe(false);
    expect(game.fen()).toBe(puzzle.fen);
  });

  it('keeps Rush on the same deadline across score changes and suspended tabs', () => {
    expect([0, 500, 1050, 179999, 180000, 241000].map(now => remainingRushSeconds(180000, now)))
      .toEqual([180, 180, 179, 1, 0, 0]);
  });

  it('every puzzle has a valid FEN and every solution move is legal in chess.js', () => {
    expect(TACTICAL_PUZZLES.length).toBeGreaterThanOrEqual(12);

    for (const puzzle of TACTICAL_PUZZLES) {
      const game = new Chess(puzzle.fen);
      expect(game.turn()).toBe(puzzle.orientation);
      expect(puzzle.line.length).toBeGreaterThan(0);

      for (const uci of puzzle.line) {
        expect(solvesPuzzleStep(puzzle, game.history().length, game, uci)).toBe(true);
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length > 4 ? uci[4] : undefined;
        const result = game.move({ from, to, promotion });
        expect(result, `Illegal move ${uci} in puzzle ${puzzle.id}`).not.toBeNull();
      }

      if (puzzle.theme.toLowerCase().includes('mate')) {
        expect(game.isCheckmate(), `Puzzle ${puzzle.id} should end in checkmate`).toBe(true);
      }
    }
  });
});

describe('Bot Engine tactics, 400+ Elo ladder & legality', () => {
  it('calibrates KING_RATINGS starting at 400 Elo and climbing to 2200 Elo', () => {
    expect(KING_RATINGS.Easy).toBe(400);
    expect(KING_RATINGS.Medium).toBe(900);
    expect(KING_RATINGS.Hard).toBe(1400);
    expect(KING_RATINGS.Master).toBe(1800);
    expect(KING_RATINGS.Grandmaster).toBe(2200);
  });

  it('finds forced Mate-in-1 across Easy (400), Medium (900), and Hard (1400)', () => {
    const backRankFen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
    for (const diff of ['Easy', 'Medium', 'Hard'] as const) {
      const move = chooseBotMove(backRankFen, diff);
      expect(move).not.toBeNull();
      expect(move!.from).toBe('d1');
      expect(move!.to).toBe('d8');
    }
  });

  it('avoids allowing immediate opponent Mate-in-1 on Easy (400)', () => {
    const fen = '4r1k1/5ppp/8/8/8/8/5PPP/5RK1 w - - 0 1';
    for (let i = 0; i < 20; i++) {
      const move = chooseBotMove(fen, 'Easy');
      expect(move).not.toBeNull();
      const sim = new Chess(fen);
      sim.move({ from: move!.from, to: move!.to, promotion: move!.promotion });
      const oppHasMate = sim.moves().some((san) => san.endsWith('#'));
      expect(oppHasMate).toBe(false);
    }
  });

  it('rewards driving the enemy king to the edge in winning endgames', () => {
    const enemyCentered = new Chess('8/8/8/4k3/8/4K3/3Q4/8 w - - 0 1');
    const enemyCornered = new Chess('7k/8/5K2/8/8/8/3Q4/8 w - - 0 1');
    expect(evaluateBoard(enemyCornered, 'w')).toBeGreaterThan(evaluateBoard(enemyCentered, 'w'));
  });

  it('always returns a legal move from the starting position across all difficulties', () => {
    const startFen = new Chess().fen();
    for (const diff of ['Easy', 'Medium', 'Hard', 'Master', 'Grandmaster'] as const) {
      const move = chooseBotMove(startFen, diff);
      expect(move).not.toBeNull();
      const check = new Chess(startFen);
      expect(check.move({ from: move!.from, to: move!.to, promotion: move!.promotion })).not.toBeNull();
    }
  });
});

describe('Progression & Daily Quest auto-reset', () => {
  it('resets daily quests on a new calendar date while preserving unlocks, wins, and solved puzzles', () => {
    const yesterday: ProgressionState = {
      ...DEFAULT_PROGRESSION,
      ownedIds: ['board-emerald', 'board-midnight', 'trail-gold'],
      questDate: '2026-12-27',
      questProgress: {
        'castle-early': 1,
        'knight-fork': 1,
        'piece-hunter': 8,
        'arena-victor': 2,
        'daily-puzzle': 1,
      },
      claimedQuests: ['castle-early', 'arena-victor'],
      totalWins: 95,
      solvedPuzzles: ['back-rank-thunder', 'arabian-mate'],
      puzzleStreak: 4,
    };

    const reset = applyDailyReset(yesterday, '2026-12-28');
    expect(reset.questDate).toBe('2026-12-28');
    expect(reset.claimedQuests).toEqual([]);
    for (const q of QUEST_DEFS) {
      expect(reset.questProgress[q.id]).toBe(0);
    }
    // Permanent progression stays intact
    expect(reset.ownedIds).toEqual(yesterday.ownedIds);
    expect(reset.totalWins).toBe(95);
    expect(reset.solvedPuzzles).toEqual(['back-rank-thunder', 'arabian-mate']);
    expect(reset.puzzleStreak).toBe(4);
  });

  it('keeps quest progress untouched on the same date and clamps advanceQuest at target', () => {
    const sameDay = applyDailyReset(
      { ...DEFAULT_PROGRESSION, questDate: '2026-12-28', questProgress: { ...DEFAULT_PROGRESSION.questProgress, 'piece-hunter': 4 } },
      '2026-12-28',
    );
    expect(sameDay.questProgress['piece-hunter']).toBe(4);

    const capped = advanceQuest(sameDay, 'piece-hunter', 99);
    expect(capped.questProgress['piece-hunter']).toBe(10);
  });
});

describe('Post-Game Review, Evaluation Bar & PGN Export', () => {
  it('generates standard PGN with headers, SAN moves, and result tag', () => {
    const pgn = buildPgn({
      white: 'Sam',
      black: 'Grand Rook',
      result: { winner: 'b', reason: 'checkmate' },
      date: new Date(2026, 11, 28),
      moves: [
        { ply: 1, moveNumber: 1, color: 'w', from: 'f2', to: 'f3', piece: 'p', san: 'f3', flags: 'n', fenAfter: '', isCheck: false, isCheckmate: false, isCastle: null, isEnPassant: false },
        { ply: 2, moveNumber: 1, color: 'b', from: 'e7', to: 'e5', piece: 'p', san: 'e5', flags: 'b', fenAfter: '', isCheck: false, isCheckmate: false, isCastle: null, isEnPassant: false },
        { ply: 3, moveNumber: 2, color: 'w', from: 'g2', to: 'g4', piece: 'p', san: 'g4', flags: 'b', fenAfter: '', isCheck: false, isCheckmate: false, isCastle: null, isEnPassant: false },
        { ply: 4, moveNumber: 2, color: 'b', from: 'd8', to: 'h4', piece: 'q', san: 'Qh4#', flags: 'n', fenAfter: '', isCheck: true, isCheckmate: true, isCastle: null, isEnPassant: false },
      ],
    });
    expect(pgn).toContain('[White "Sam"]');
    expect(pgn).toContain('[Black "Grand Rook"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain('1. f3 e5 2. g4 Qh4# 0-1');
  });

  it('evaluates checkmate and winning positions accurately and maps eval bar percentages', () => {
    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const mateEval = evaluatePosition(mateFen);
    expect(mateEval.mateIn).toBe(-1);
    expect(evalToWhitePercent(mateEval)).toBe(0);
    expect(formatEvalLabel(mateEval)).toBe('-M1');

    const stats = computeReviewStats(
      [
        { ply: 1, moveNumber: 1, color: 'w', from: 'e2', to: 'e4', piece: 'p', san: 'e4', flags: 'b', fenAfter: '', isCheck: false, isCheckmate: false, isCastle: null, isEnPassant: false },
        { ply: 2, moveNumber: 1, color: 'b', from: 'f7', to: 'f6', piece: 'p', san: 'f6', flags: 'n', fenAfter: '', isCheck: false, isCheckmate: false, isCastle: null, isEnPassant: false },
      ],
      [
        { scoreCp: 20, mateIn: null },
        { scoreCp: 35, mateIn: null },
        { scoreCp: 340, mateIn: null },
      ],
      {},
    );
    expect(stats.blunders).toBe(1);
    expect(stats.swingTags[2]).toBe('blunder');
    expect(stats.whiteAccuracy).toBeGreaterThan(stats.blackAccuracy);
    expect(findNextKeyMoment(2, stats.swingTags, 0)).toBe(2);
  });

  it('detects classic ECO openings and gambits and includes them in exported PGN', () => {
    const italian = detectOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(italian?.eco).toBe('C50');
    expect(italian?.name).toBe('Italian Game');

    const friedLiver = detectOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5']);
    expect(friedLiver?.name).toBe('Fried Liver Attack');
    expect(friedLiver?.isGambit).toBe(true);

    const qg = detectOpening(['d4', 'd5', 'c4']);
    expect(qg?.name).toBe("Queen's Gambit");
    expect(qg?.isGambit).toBe(true);

    const pgn = buildPgn({
      white: 'Sam',
      black: 'Giga Knight',
      moves: [],
      result: null,
      eco: italian?.eco,
      opening: italian?.name,
    });
    expect(pgn).toContain('[ECO "C50"]');
    expect(pgn).toContain('[Opening "Italian Game"]');

    const startEval = evaluatePosition('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(startEval.bestMove).toBeTruthy();
  });

  it('every Opening Handbook lesson has 100% legal moves in chess.js', () => {
    expect(OPENING_LESSONS.length).toBeGreaterThanOrEqual(26);
    const trapIds = OPENING_LESSONS.filter((o) => o.style === 'Trap').map((o) => o.id);
    expect(trapIds.length).toBeGreaterThanOrEqual(9);
    const mateTrapIds = new Set([
      'englund-trap',
      'legals-mate',
      'blackburne-shilling',
      'scholars-mate-trap',
      'fools-mate-trap',
    ]);

    for (const lesson of OPENING_LESSONS) {
      const game = new Chess();
      for (const step of lesson.steps) {
        const res = game.move({
          from: step.uci.slice(0, 2),
          to: step.uci.slice(2, 4),
          promotion: step.uci[4],
        });
        expect(res, `Illegal move ${step.uci} in opening ${lesson.id}`).not.toBeNull();
        expect(step.note.length).toBeGreaterThan(5);
      }
      expect(lesson.steps.length).toBeGreaterThanOrEqual(game.isCheckmate() ? 4 : 6);
      // The handbook completes each lesson on the player's final move.
      expect(game.turn()).not.toBe(lesson.side);
      if (mateTrapIds.has(lesson.id)) {
        expect(game.isCheckmate(), `${lesson.id} should finish in checkmate`).toBe(true);
      }
    }
  });

  it('builds smooth rounded L-shaped arrows for Knight moves and straight arrows otherwise', () => {
    const knightTargets = ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'] as const;
    for (const target of knightTargets) {
      const geom = buildBoardArrowGeometry('d4', target, 'w');
      expect(geom.isKnight).toBe(true);
      expect(geom.shaftPath).toContain(' Q ');
      expect(geom.headPath).toContain(' Z');
    }

    const nf3White = buildBoardArrowGeometry('g1', 'f3', 'w');
    expect(nf3White.isKnight).toBe(true);
    // g1=(col 6,row 7)->(650,750), f3=(col 5,row 5)->(550,550), elbow=(650,550)
    expect(nf3White.shaftPath).toContain('Q 650 550');

    const nf3Black = buildBoardArrowGeometry('g1', 'f3', 'b');
    expect(nf3Black.isKnight).toBe(true);
    expect(nf3Black.shaftPath).toContain(' Q ');

    const e2e4 = buildBoardArrowGeometry('e2', 'e4', 'w');
    expect(e2e4.isKnight).toBe(false);
    expect(e2e4.shaftPath).not.toContain(' Q ');
    expect(e2e4.headPath).toContain(' Z');

    expect(describeMoveNotation({ san: 'Nc6', piece: 'n', to: 'c6' })).toBe('Knight to c6');
    expect(describeMoveNotation({ san: 'Bxf7+', piece: 'b', to: 'f7', captured: 'p' })).toBe(
      'Bishop takes f7 (check)',
    );
    expect(describeMoveNotation({ san: 'Qc1#', piece: 'q', to: 'c1' })).toBe(
      'Queen to c1 — checkmate!',
    );
    expect(describeMoveNotation({ san: 'O-O', piece: 'k', to: 'g1' })).toBe('Castle kingside');

    // Seat color alternation for White vs Black Round 1 choices
    expect(getSeatColor(1, 0, 'w')).toBe('w');
    expect(getSeatColor(1, 1, 'w')).toBe('b');
    expect(getSeatColor(2, 0, 'w')).toBe('b');
    expect(getSeatColor(1, 0, 'b')).toBe('b');
    expect(getSeatColor(1, 1, 'b')).toBe('w');
    expect(getSeatColor(2, 0, 'b')).toBe('w');
    expect(getSeatColor(3, 0, 'b')).toBe('b');

    // PGN / FEN Import Sandbox parser
    const parsedPgn = parsePgnOrFen('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5');
    expect(parsedPgn.ok).toBe(true);
    if (parsedPgn.ok) {
      expect(parsedPgn.data.moves.length).toBe(6);
      expect(parsedPgn.data.eco).toBe('C50');
    }
    const parsedFen = parsePgnOrFen('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
    expect(parsedFen.ok).toBe(true);
    if (parsedFen.ok) {
      expect(parsedFen.data.startFen).toContain('4k3/8/8/8/8/8/4Q3/4K3');
      expect(parsedFen.data.moves.length).toBe(0);
    }
    expect(parsePgnOrFen('not a valid chess game 999').ok).toBe(false);

    // Stockfish side-to-move -> White perspective conversion
    const blackToMove = toWhitePerspectiveEval('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', {
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      depth: 12,
      lines: [{ multipv: 1, depth: 12, score: { type: 'cp', value: -45 }, bestMove: 'e7e5', pv: ['e7e5'] }],
    });
    expect(blackToMove.scoreCp).toBe(45);
    expect(blackToMove.bestMove).toEqual({ from: 'e7', to: 'e5' });
  });
});
