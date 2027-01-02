import { Chess } from 'chess.js';
import { chooseGoalDefenseMove } from './botAi.js';
import type { PieceColor, PieceType, PuzzleGoal, PuzzleGoalStatus, Square } from './types.js';

export type PuzzleDifficulty = 'Warmup' | 'Tactical' | 'Master';

export interface TacticalPuzzle {
  id: string;
  title: string;
  theme: string;
  difficulty: PuzzleDifficulty;
  /** Calibrated Elo rating ascending smoothly from 450 (Page 1) to 2050 (Page 3). */
  rating: number;
  fen: string;
  orientation: PieceColor;
  prompt: string;
  hintSquare: Square;
  /** Alternating player move, forced opponent reply, player move... in UCI form (e.g. 'd1d8') */
  line: readonly string[];
  xpReward: number;
  diamondReward: number;
  /** Present on Open-Goal ("Solve Your Way") challenges where any legal line achieving the goal within maxMoves solves the puzzle. */
  goal?: PuzzleGoal;
  /** Optional spoiler-free strategic nudge (never names a piece or square) for opt-in Level 1 hints. */
  strategicHint?: string;
}

export function solvesPuzzleStep(puzzle: TacticalPuzzle, step: number, game: Chess, uci: string): boolean {
  const expected = puzzle.line[step];
  if (!expected) return false;
  if (step !== puzzle.line.length - 1 || !puzzle.theme.includes('Mate')) return uci === expected;
  const trial = new Chess(game.fen());
  const move = trial.moves({ verbose: true }).find((candidate) => candidate.lan === uci);
  if (!move) return false;
  trial.move(move);
  return trial.isCheckmate();
}

export function remainingRushSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/**
 * 60 curated, chess.js-verified tactical challenges arranged in strictly ascending Elo order:
 * - Page 1 (#01–#20): Warmup   (450 – 950 Elo)
 * - Page 2 (#21–#40): Tactical (1000 – 1500 Elo)
 * - Page 3 (#41–#60): Master   (1550 – 2050 Elo)
 */
export const TACTICAL_PUZZLES: readonly TacticalPuzzle[] = [
  // =========================================================================
  // PAGE 1 (#01–#20) — WARMUP (450 – 950 Elo)
  // =========================================================================
  {
    id: 'back-rank-thunder',
    title: 'Back-Rank Thunder',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 450,
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'd1',
    line: ['d1d8'],
    xpReward: 40,
    diamondReward: 35,
  },
  {
    id: 'ladder-finish',
    title: 'Twin Rook Ladder',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 480,
    fen: '4k3/R7/1R6/8/8/8/8/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'b6',
    line: ['b6b8'],
    xpReward: 40,
    diamondReward: 35,
  },
  {
    id: 'queen-kiss-corner',
    title: 'Corner Check',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 510,
    fen: '7k/5K2/8/8/8/8/6Q1/8 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'g2',
    line: ['g2g7'],
    xpReward: 45,
    diamondReward: 35,
  },
  {
    id: 'queen-guard-mate',
    title: 'Guarded Kiss',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 540,
    fen: '4k3/8/4K3/2Q5/8/8/8/8 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'c5',
    line: ['c5e7'],
    xpReward: 40,
    diamondReward: 35,
  },
  {
    id: 'black-back-rank',
    title: 'Shadow Corridor',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 570,
    fen: '2r3k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'c8',
    line: ['c8c1'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'edge-rook-mate',
    title: 'King & Rook Box',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 600,
    fen: 'k7/8/1K6/8/8/8/7R/8 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'h2',
    line: ['h2h8'],
    xpReward: 45,
    diamondReward: 35,
  },
  {
    id: 'arabian-mate',
    title: 'Arabian Corner',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 630,
    fen: '7k/R7/5N2/8/8/8/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'a7',
    line: ['a7h7'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'black-ladder-mate',
    title: 'Dark Twin Rooks',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 660,
    fen: '6k1/8/8/8/8/1r6/r7/4K3 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'b3',
    line: ['b3b1'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'kiss-of-death',
    title: 'Royal Battery',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 690,
    fen: '6k1/5p1p/5Qp1/8/8/8/1B3PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'f6',
    line: ['f6g7'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'scholars-strike',
    title: "Scholar's Strike",
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 720,
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'f3',
    line: ['f3f7'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'free-queen-grab',
    title: 'Undefended Monarch',
    theme: 'Win Queen',
    difficulty: 'Warmup',
    rating: 750,
    fen: '4k3/ppp2ppp/8/3q4/8/2N5/PPP2PPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen?',
    hintSquare: 'c3',
    line: ['c3d5'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'promotion-thunder',
    title: 'Coronation Mate',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 780,
    fen: '6k1/4Pppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'e7',
    line: ['e7e8q'],
    xpReward: 50,
    diamondReward: 40,
  },
  {
    id: 'black-battery-mate',
    title: 'Obsidian Battery',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 800,
    fen: '6k1/1b3ppp/8/8/8/5qP1/5P1P/6K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'f3',
    line: ['f3g2'],
    xpReward: 50,
    diamondReward: 40,
  },
  {
    id: 'bishop-corridor-mate',
    title: 'Twin Bishop Snare',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 825,
    fen: '7k/5B1p/7K/8/8/8/3B4/8 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'd2',
    line: ['d2c3'],
    xpReward: 50,
    diamondReward: 40,
  },
  {
    id: 'pawn-fork-royal',
    title: "Peasant's Strike",
    theme: 'Win Piece',
    difficulty: 'Warmup',
    rating: 850,
    fen: '6k1/5ppp/8/2b1n3/8/2P5/3P1PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win a piece in 2 moves?',
    hintSquare: 'd2',
    line: ['d2d4', 'c5d6', 'd4e5'],
    xpReward: 50,
    diamondReward: 45,
  },
  {
    id: 'epaulette-mate',
    title: 'Epaulette Finish',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 875,
    fen: '3rkr2/8/8/8/8/8/4QPPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'e2',
    line: ['e2e6'],
    xpReward: 50,
    diamondReward: 45,
  },
  {
    id: 'simple-knight-fork-win',
    title: 'Starter Tactic',
    theme: 'Win Rook',
    difficulty: 'Warmup',
    rating: 900,
    fen: 'r3k3/pp3ppp/8/3N4/8/8/PPP2PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 2 moves?',
    hintSquare: 'd5',
    line: ['d5c7', 'e8d7', 'c7a8'],
    xpReward: 55,
    diamondReward: 45,
  },
  {
    id: 'black-promotion-mate',
    title: 'Dark Coronation',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 920,
    fen: '6k1/5ppp/8/8/8/8/4pPPP/6K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'e2',
    line: ['e2e1q'],
    xpReward: 55,
    diamondReward: 45,
  },
  {
    id: 'swallows-tail-mate',
    title: "Swallow's Tail",
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    rating: 935,
    fen: '8/3r1r2/4k3/8/3P4/4Q3/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'e3',
    line: ['e3e5'],
    xpReward: 55,
    diamondReward: 45,
  },
  {
    id: 'corner-pin-rook',
    title: 'Corner Snare',
    theme: 'Win Rook',
    difficulty: 'Warmup',
    rating: 950,
    fen: '7k/6pp/5r2/8/8/8/5PPP/2B3K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you trap my rook?',
    hintSquare: 'c1',
    line: ['c1b2'],
    xpReward: 55,
    diamondReward: 45,
  },

  // =========================================================================
  // PAGE 2 (#21–#40) — TACTICAL (1000 – 1500 Elo)
  // =========================================================================
  {
    id: 'smothered-crown',
    title: 'Crowned Corner',
    theme: 'Mate in 1',
    difficulty: 'Tactical',
    rating: 1000,
    fen: '6rk/6pp/8/6N1/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'g5',
    line: ['g5f7'],
    xpReward: 60,
    diamondReward: 50,
  },
  {
    id: 'anastasia-edge',
    title: "Anastasia's Trap",
    theme: 'Mate in 1',
    difficulty: 'Tactical',
    rating: 1030,
    fen: '8/4N1pk/8/8/8/R7/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'a3',
    line: ['a3h3'],
    xpReward: 60,
    diamondReward: 50,
  },
  {
    id: 'rook-pin-queen',
    title: 'File Freeze',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1060,
    fen: '4k3/ppp2ppp/8/4q3/8/8/PPP2PPP/R5K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you trap my queen?',
    hintSquare: 'a1',
    line: ['a1e1'],
    xpReward: 60,
    diamondReward: 50,
  },
  {
    id: 'discovered-check-queen',
    title: 'Hidden Strike',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1090,
    fen: '4k3/ppp2ppp/8/4B3/1q6/8/PPP2PPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'e5',
    line: ['e5c3', 'e8d7', 'c3b4'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'royal-knight-fork',
    title: 'Royal Strike',
    theme: 'Win Rook',
    difficulty: 'Tactical',
    rating: 1120,
    fen: 'r3k2r/pppb1ppp/2n5/1N6/8/8/PPP2PPP/R3K2R w KQkq - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 2 moves?',
    hintSquare: 'b5',
    line: ['b5c7', 'e8e7', 'c7a8'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'black-smothered',
    title: 'Midnight Leap',
    theme: 'Mate in 1',
    difficulty: 'Tactical',
    rating: 1150,
    fen: '6k1/5ppp/8/8/6n1/8/6PP/6RK b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'g4',
    line: ['g4f2'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'royal-skewer',
    title: 'Back-Rank Hunt',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1180,
    fen: '3k3q/8/8/8/8/8/5PPP/R5K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'a1',
    line: ['a1a8', 'd8e7', 'a8h8'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'queen-fork-rook',
    title: 'Double Strike',
    theme: 'Win Rook',
    difficulty: 'Tactical',
    rating: 1210,
    fen: 'r5k1/5ppp/8/8/8/8/3Q1PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 2 moves?',
    hintSquare: 'd2',
    line: ['d2d5', 'g8f8', 'd5a8'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'diagonal-bishop-skewer',
    title: 'Long Diagonal',
    theme: 'Win Rook',
    difficulty: 'Tactical',
    rating: 1240,
    fen: '1r6/8/3k4/8/8/8/3B4/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 2 moves?',
    hintSquare: 'd2',
    line: ['d2f4', 'd6e6', 'f4b8'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'black-knight-fork',
    title: 'Shadow Strike',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1270,
    fen: '6k1/5ppp/8/8/5n2/8/5PPP/2Q1K3 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'f4',
    line: ['f4d3', 'e1d2', 'd3c1'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'remove-defender-queen',
    title: 'Broken Guard',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1300,
    fen: '4k3/ppp2ppp/5n2/3q2B1/8/8/PPP2PPP/3Q2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'g5',
    line: ['g5f6', 'g7f6', 'd1d5'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'double-check-mate',
    title: 'Unstoppable Check',
    theme: 'Mate in 1',
    difficulty: 'Tactical',
    rating: 1330,
    fen: '3rkb2/3p1ppp/4N3/8/8/8/5PPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 1?',
    hintSquare: 'e6',
    line: ['e6g7'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'overloaded-rook-deflection',
    title: 'Overloaded Guard',
    theme: 'Mate in 2',
    difficulty: 'Tactical',
    rating: 1360,
    fen: '3r2k1/5ppp/8/8/3q4/8/4QPPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'd1',
    line: ['d1d4', 'd8d4', 'e2e8'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'black-skewer-queen',
    title: 'Dark Diagonal',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1390,
    fen: '6k1/3b4/8/8/8/3K4/8/1Q6 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'd7',
    line: ['d7f5', 'd3e3', 'f5b1'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'battery-back-rank-2',
    title: 'Back-Rank Breach',
    theme: 'Mate in 2',
    difficulty: 'Tactical',
    rating: 1415,
    fen: 'r5k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'e2',
    line: ['e2e8', 'a8e8', 'e1e8'],
    xpReward: 75,
    diamondReward: 65,
  },
  {
    id: 'black-discovered-attack',
    title: 'Shadow Discovery',
    theme: 'Win Queen',
    difficulty: 'Tactical',
    rating: 1440,
    fen: '4r1k1/ppp2ppp/8/1Q6/4b3/8/PPP2PPP/4K3 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'e4',
    line: ['e4c6', 'e1d2', 'c6b5'],
    xpReward: 75,
    diamondReward: 65,
  },
  {
    id: 'black-queen-check-fork',
    title: 'Dark Ambush',
    theme: 'Win Rook',
    difficulty: 'Tactical',
    rating: 1460,
    fen: '6k1/3q1ppp/8/8/R7/5P2/6PP/6K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you win my rook in 2 moves?',
    hintSquare: 'd7',
    line: ['d7d4', 'g1f1', 'd4a4'],
    xpReward: 75,
    diamondReward: 65,
  },
  {
    id: 'double-rook-corridor-2',
    title: 'Corridor Exchange',
    theme: 'Mate in 2',
    difficulty: 'Tactical',
    rating: 1475,
    fen: '2r3k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'd2',
    line: ['d2d8', 'c8d8', 'd1d8'],
    xpReward: 75,
    diamondReward: 65,
  },
  {
    id: 'black-corridor-exchange-2',
    title: 'Obsidian Corridor',
    theme: 'Mate in 2',
    difficulty: 'Tactical',
    rating: 1490,
    fen: '3r2k1/3r1ppp/8/8/8/8/5PPP/2R3K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'd7',
    line: ['d7d1', 'c1d1', 'd8d1'],
    xpReward: 75,
    diamondReward: 65,
  },
  {
    id: 'anastasia-mate-in-2',
    title: "Anastasia's Finish",
    theme: 'Mate in 2',
    difficulty: 'Tactical',
    rating: 1500,
    fen: '7k/4N1pp/8/7Q/8/4R3/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'h5',
    line: ['h5h7', 'h8h7', 'e3h3'],
    xpReward: 80,
    diamondReward: 70,
  },

  // =========================================================================
  // PAGE 3 (#41–#60) — MASTER (1550 – 2050 Elo)
  // =========================================================================
  {
    id: 'queen-sac-corridor',
    title: 'Royal Corridor',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1550,
    fen: 'r5k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'e2',
    line: ['e2e8', 'a8e8', 'e1e8'],
    xpReward: 85,
    diamondReward: 75,
  },
  {
    id: 'knight-family-fork',
    title: 'Royal Ambush',
    theme: 'Win Queen',
    difficulty: 'Master',
    rating: 1580,
    fen: '2q1k3/5ppp/8/5N2/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'f5',
    line: ['f5d6', 'e8d7', 'd6c8'],
    xpReward: 85,
    diamondReward: 75,
  },
  {
    id: 'dark-queen-sac',
    title: 'Obsidian Gambit',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1610,
    fen: '4r1k1/4qppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'e7',
    line: ['e7e1', 'a1e1', 'e8e1'],
    xpReward: 90,
    diamondReward: 80,
  },
  {
    id: 'bodens-mate-sac',
    title: "Boden's Legacy",
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1640,
    fen: '2kr4/pp1p4/2p5/8/5B2/2Q5/PPP2PPP/5BK1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'c3',
    line: ['c3c6', 'b7c6', 'f1a6'],
    xpReward: 90,
    diamondReward: 80,
  },
  {
    id: 'opera-deflection',
    title: 'Opera Night',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1670,
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'b3',
    line: ['b3b8', 'd7b8', 'd1d8'],
    xpReward: 95,
    diamondReward: 85,
  },
  {
    id: 'black-anastasia-mate-2',
    title: 'Dark Anastasia',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1700,
    fen: '6k1/6pp/4r3/8/7q/8/4n1PP/7K b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'h4',
    line: ['h4h2', 'h1h2', 'e6h6'],
    xpReward: 95,
    diamondReward: 85,
  },
  {
    id: 'underpromotion-fork',
    title: 'Surprise Coronation',
    theme: 'Win Queen',
    difficulty: 'Master',
    rating: 1730,
    fen: '8/3q1P1k/8/8/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    hintSquare: 'f7',
    line: ['f7f8n', 'h7g7', 'f8d7'],
    xpReward: 95,
    diamondReward: 85,
  },
  {
    id: 'smothered-queen-sac-2',
    title: 'Sealed Corner',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1760,
    fen: '5r1k/6pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'c4',
    line: ['c4g8', 'f8g8', 'h6f7'],
    xpReward: 100,
    diamondReward: 90,
  },
  {
    id: 'black-smothered-sac-2',
    title: 'Nightmare Corner',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1790,
    fen: '6k1/5ppp/8/2q5/8/7n/6PP/5R1K b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'c5',
    line: ['c5g1', 'f1g1', 'h3f2'],
    xpReward: 100,
    diamondReward: 90,
  },
  {
    id: 'back-rank-f7-storm',
    title: 'Fortress Collapse',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1820,
    fen: '4r1k1/5ppp/8/7Q/2B5/8/5PPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'h5',
    line: ['h5f7', 'g8h8', 'e1e8'],
    xpReward: 100,
    diamondReward: 90,
  },
  {
    id: 'deflection-corridor-2',
    title: 'Royal Trap',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1840,
    fen: '6k1/5ppp/4q3/8/8/5Q2/5PPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'f3',
    line: ['f3a8', 'e6e8', 'e1e8'],
    xpReward: 100,
    diamondReward: 90,
  },
  {
    id: 'clearance-knight-sac-2',
    title: 'Diagonal Storm',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1860,
    fen: 'r4rk1/ppp2ppp/8/8/4N3/3B3Q/PPP2PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'e4',
    line: ['e4f6', 'g7f6', 'h3h7'],
    xpReward: 105,
    diamondReward: 95,
  },
  {
    id: 'black-opera-deflection',
    title: 'Obsidian Opera',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 1880,
    fen: '2kr4/ppp2ppp/1q6/4p3/4P1b1/4Q3/P2N1PPP/4KB1R b K - 0 16',
    orientation: 'b',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'b6',
    line: ['b6b1', 'd2b1', 'd8d1'],
    xpReward: 105,
    diamondReward: 95,
  },
  {
    id: 'damianos-mate-3',
    title: "Damiano's Legacy",
    theme: 'Mate in 3',
    difficulty: 'Master',
    rating: 1900,
    fen: '5rk1/5p2/5P2/8/8/3B4/7R/3Q2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 3?',
    hintSquare: 'h2',
    line: ['h2h8', 'g8h8', 'd1h5', 'h8g8', 'h5h7'],
    xpReward: 110,
    diamondReward: 100,
  },
  {
    id: 'philidors-legacy-3',
    title: "Philidor's Legacy",
    theme: 'Mate in 3',
    difficulty: 'Master',
    rating: 1925,
    fen: '5rk1/5Npp/8/8/2Q5/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 3?',
    hintSquare: 'f7',
    line: ['f7h6', 'g8h8', 'c4g8', 'f8g8', 'h6f7'],
    xpReward: 115,
    diamondReward: 100,
  },
  {
    id: 'alekhine-gun-mate-3',
    title: "Alekhine's Gun",
    theme: 'Mate in 3',
    difficulty: 'Master',
    rating: 1950,
    fen: 'r2r2k1/5ppp/8/8/8/4Q3/4RPPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 3?',
    hintSquare: 'e3',
    line: ['e3e8', 'd8e8', 'e2e8', 'a8e8', 'e1e8'],
    xpReward: 115,
    diamondReward: 100,
  },
  {
    id: 'black-philidor-3',
    title: 'Midnight Philidor',
    theme: 'Mate in 3',
    difficulty: 'Master',
    rating: 1975,
    fen: '6k1/5ppp/8/2q5/8/8/5nPP/5RK1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 3?',
    hintSquare: 'f2',
    line: ['f2h3', 'g1h1', 'c5g1', 'f1g1', 'h3f2'],
    xpReward: 115,
    diamondReward: 105,
  },
  {
    id: 'anastasia-mate-3',
    title: 'Grandmaster Anastasia',
    theme: 'Mate in 3',
    difficulty: 'Master',
    rating: 2000,
    fen: '5rk1/6pp/8/3N3Q/8/4R3/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 3?',
    hintSquare: 'd5',
    line: ['d5e7', 'g8h8', 'h5h7', 'h8h7', 'e3h3'],
    xpReward: 120,
    diamondReward: 105,
  },
  {
    id: 'black-damiano-3',
    title: 'Obsidian Damiano',
    theme: 'Mate in 3',
    difficulty: 'Master',
    rating: 2025,
    fen: '3q2k1/7r/3b4/8/8/5p2/5P2/5RK1 b - - 0 1',
    orientation: 'b',
    prompt: 'Can you mate me in 3?',
    hintSquare: 'h7',
    line: ['h7h1', 'g1h1', 'd8h4', 'h1g1', 'h4h2'],
    xpReward: 120,
    diamondReward: 110,
  },
  {
    id: 'crown-of-the-knight',
    title: 'Royal Finale',
    theme: 'Mate in 2',
    difficulty: 'Master',
    rating: 2050,
    fen: '3Q3b/4nPpk/6pp/8/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you mate me in 2?',
    hintSquare: 'd8',
    line: ['d8g8', 'e7g8', 'f7f8n'],
    xpReward: 125,
    diamondReward: 115,
  },
];

export const RUSH_DURATION_SEC = 180;
export const RUSH_MAX_HEARTS = 3;

export function buildRushOrder(): number[] {
  const rank = (d: PuzzleDifficulty) => (d === 'Warmup' ? 0 : d === 'Tactical' ? 1 : 2);
  return TACTICAL_PUZZLES.map((p, idx) => ({ idx, r: rank(p.difficulty), jitter: Math.random() }))
    .sort((a, b) => a.r - b.r || a.jitter - b.jitter)
    .map((x) => x.idx);
}

const WEEKDAY_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

export interface DailyPuzzleInfo {
  puzzle: TacticalPuzzle;
  index: number;
  dayLabel: string;
  tier: PuzzleDifficulty;
}

/**
 * Deterministic Daily Puzzle with a Weekly Difficulty Ramp across all 80 challenges
 * (both classic tactical and Open-Goal "Solve Your Way" puzzles):
 * - Mon–Tue: Warmup   (450–950 Elo)
 * - Wed–Fri: Tactical (980–1500 Elo)
 * - Sat–Sun: Master   (1500–2050 Elo)
 * Cycles cleanly through every puzzle in each tier so no daily repeats for ~8–11 weeks.
 */
export function getDailyPuzzleInfo(dateKey: string): DailyPuzzleInfo {
  const ms = Date.parse(dateKey);
  const safeMs = Number.isFinite(ms) ? ms : 0;
  const dayNum = Math.floor(safeMs / 86400000);
  const utcDay = new Date(safeMs).getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat

  let tier: PuzzleDifficulty;
  let slotInWeek: number;
  let daysPerWeekInTier: number;

  if (utcDay === 1 || utcDay === 2) {
    tier = 'Warmup';
    slotInWeek = utcDay - 1; // Mon=0, Tue=1
    daysPerWeekInTier = 2;
  } else if (utcDay >= 3 && utcDay <= 5) {
    tier = 'Tactical';
    slotInWeek = utcDay - 3; // Wed=0, Thu=1, Fri=2
    daysPerWeekInTier = 3;
  } else {
    tier = 'Master';
    slotInWeek = utcDay === 6 ? 0 : 1; // Sat=0, Sun=1
    daysPerWeekInTier = 2;
  }

  const tierEntries = ALL_PUZZLES.map((puzzle, index) => ({ puzzle, index })).filter(
    ({ puzzle }) => puzzle.difficulty === tier,
  );
  // Align week index to Monday (1970-01-01 was Thursday = day 4, so (dayNum + 3) / 7 starts weeks on Monday)
  const weekNum = Math.floor((dayNum + 3) / 7);
  const rotationIdx =
    (((weekNum * daysPerWeekInTier + slotInWeek) % tierEntries.length) + tierEntries.length) %
    tierEntries.length;
  const picked = tierEntries[rotationIdx] ?? { puzzle: ALL_PUZZLES[0], index: 0 };

  return {
    puzzle: picked.puzzle,
    index: picked.index,
    dayLabel: WEEKDAY_SHORT[utcDay] ?? 'DAY',
    tier,
  };
}

export function dailyPuzzle(dateKey: string): TacticalPuzzle {
  return getDailyPuzzleInfo(dateKey).puzzle;
}

const GOAL_MAT_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

function materialScore(chess: Chess, color: PieceColor): number {
  let score = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color) {
        score += GOAL_MAT_VALUES[cell.type as PieceType];
      }
    }
  }
  return score;
}

export interface GoalEvaluationResult {
  status: PuzzleGoalStatus;
  playerMovesUsed: number;
  netMaterialGain: number;
  reason?: string;
}

/**
 * Deterministic goal evaluator for Open-Goal ("Solve Your Way") puzzles.
 * Used identically by client and server to validate any creative legal solution.
 */
export function evaluatePuzzleGoal(
  puzzle: TacticalPuzzle,
  movesUci: readonly string[],
): GoalEvaluationResult {
  const goal = puzzle.goal;
  if (!goal) {
    return { status: 'in_progress', playerMovesUsed: 0, netMaterialGain: 0 };
  }

  const chess = new Chess(puzzle.fen);
  const playerColor = puzzle.orientation;
  const oppColor: PieceColor = playerColor === 'w' ? 'b' : 'w';
  const startDiff = materialScore(chess, playerColor) - materialScore(chess, oppColor);

  let playerMovesUsed = 0;
  let capturedTargetPiece = false;
  let lastTargetCaptureSq: Square | null = null;
  let lastTargetCapturerPiece: PieceType | null = null;
  let lastPlayerMove: {
    to: Square;
    piece: PieceType;
    captured?: PieceType;
    promotion?: string;
  } | null = null;
  let lastMoverWasPlayer = false;

  for (const uci of movesUci) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
      return { status: 'failed', playerMovesUsed, netMaterialGain: 0, reason: 'Invalid move format' };
    }
    let applied;
    try {
      applied = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      });
    } catch {
      return { status: 'failed', playerMovesUsed, netMaterialGain: 0, reason: 'Illegal move' };
    }
    if (!applied) {
      return { status: 'failed', playerMovesUsed, netMaterialGain: 0, reason: 'Illegal move' };
    }

    if (applied.color === playerColor) {
      playerMovesUsed += 1;
      lastMoverWasPlayer = true;
      lastPlayerMove = {
        to: applied.to as Square,
        piece: applied.piece as PieceType,
        captured: applied.captured as PieceType | undefined,
        promotion: applied.promotion,
      };
      if (goal.kind === 'capture' && applied.captured === goal.targetPiece) {
        capturedTargetPiece = true;
        lastTargetCaptureSq = applied.to as Square;
        lastTargetCapturerPiece = applied.piece as PieceType;
      } else if (lastTargetCaptureSq && applied.from === lastTargetCaptureSq) {
        // Capturing piece moved away safely
        lastTargetCaptureSq = null;
        lastTargetCapturerPiece = null;
      }
    } else {
      lastMoverWasPlayer = false;
      if (lastTargetCaptureSq && applied.to === lastTargetCaptureSq) {
        lastTargetCaptureSq = null;
        lastTargetCapturerPiece = null;
      }
    }

    if (playerMovesUsed > goal.maxMoves) {
      const diff = materialScore(chess, playerColor) - materialScore(chess, oppColor);
      return {
        status: 'out_of_moves',
        playerMovesUsed,
        netMaterialGain: diff - startDiff,
        reason: 'Move budget exceeded',
      };
    }

    // Immediate terminal board checks after each ply
    if (chess.isCheckmate()) {
      const diff = materialScore(chess, playerColor) - materialScore(chess, oppColor);
      if (chess.turn() === oppColor) {
        if (goal.kind === 'checkmate') {
          return { status: 'solved', playerMovesUsed, netMaterialGain: diff - startDiff };
        }
        // Delivering checkmate on a capture/promote puzzle also wins if the player actually captured/promoted on this move
        if (
          goal.kind === 'capture' &&
          capturedTargetPiece &&
          diff - startDiff >= goal.minNetGain
        ) {
          return { status: 'solved', playerMovesUsed, netMaterialGain: diff - startDiff };
        }
        if (goal.kind === 'promote' && lastPlayerMove?.promotion) {
          return { status: 'solved', playerMovesUsed, netMaterialGain: diff - startDiff };
        }
        // Checkmate before capturing/promoting still wins the game cleanly!
        return {
          status: 'solved',
          playerMovesUsed,
          netMaterialGain: diff - startDiff,
          reason: 'Checkmate!',
        };
      }
      return {
        status: 'failed',
        playerMovesUsed,
        netMaterialGain: diff - startDiff,
        reason: 'Checkmated',
      };
    }

    if (chess.isDraw()) {
      const diff = materialScore(chess, playerColor) - materialScore(chess, oppColor);
      return {
        status: 'failed',
        playerMovesUsed,
        netMaterialGain: diff - startDiff,
        reason: 'Stalemate or draw',
      };
    }

    // Check goal achievement right after a player move
    if (lastMoverWasPlayer && lastPlayerMove) {
      const curDiff = materialScore(chess, playerColor) - materialScore(chess, oppColor);
      const checkSq =
        goal.kind === 'capture' && lastTargetCaptureSq ? lastTargetCaptureSq : lastPlayerMove.to;
      const oppRecaptures = chess
        .moves({ verbose: true })
        .filter((m) => m.to === checkSq && m.captured);
      const vulnerablePiece =
        goal.kind === 'capture' && lastTargetCaptureSq && lastTargetCapturerPiece
          ? lastTargetCapturerPiece
          : lastPlayerMove.piece;
      const recapturePenalty =
        oppRecaptures.length > 0 ? GOAL_MAT_VALUES[vulnerablePiece] : 0;
      const netGain = curDiff - recapturePenalty - startDiff;

      if (goal.kind === 'capture' && capturedTargetPiece && netGain >= goal.minNetGain) {
        return { status: 'solved', playerMovesUsed, netMaterialGain: netGain };
      }

      if (goal.kind === 'promote' && lastPlayerMove.promotion) {
        if (!goal.mustSurvive || oppRecaptures.length === 0) {
          return { status: 'solved', playerMovesUsed, netMaterialGain: curDiff - startDiff };
        }
      }
    }
  }

  const finalDiff = materialScore(chess, playerColor) - materialScore(chess, oppColor);
  if (playerMovesUsed >= goal.maxMoves && lastMoverWasPlayer) {
    return {
      status: 'out_of_moves',
      playerMovesUsed,
      netMaterialGain: finalDiff - startDiff,
      reason: 'Out of moves',
    };
  }

  return {
    status: 'in_progress',
    playerMovesUsed,
    netMaterialGain: finalDiff - startDiff,
  };
}

/**
 * Returns King Simon's deterministic reply UCI for an Open-Goal puzzle after the given move history.
 * Uses the curated sharpest defense while on the reference line, then switches seamlessly to the
 * deterministic goal-aware defender (`chooseGoalDefenseMove`) on any creative alternate line.
 */
export function getOpenGoalReplyMove(
  puzzle: TacticalPuzzle,
  movesUci: readonly string[],
): string | null {
  if (!puzzle.goal) return null;
  const chess = new Chess(puzzle.fen);
  for (const uci of movesUci) {
    const applied = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    if (!applied) return null;
  }
  if (chess.turn() === puzzle.orientation || chess.isGameOver()) return null;

  const onReferencePrefix =
    movesUci.length < puzzle.line.length &&
    movesUci.every((uci, idx) => puzzle.line[idx] === uci);

  if (onReferencePrefix) {
    const expectedReply = puzzle.line[movesUci.length];
    if (expectedReply) {
      const legal = chess
        .moves({ verbose: true })
        .find((m) => m.lan === expectedReply);
      if (legal) return legal.lan;
    }
  }

  const decision = chooseGoalDefenseMove(chess.fen(), puzzle.goal, puzzle.orientation);
  if (!decision) return null;
  return `${decision.from}${decision.to}${decision.promotion ?? ''}`;
}

/**
 * 20 curated, chess.js-verified Open-Goal ("Solve Your Way") challenges.
 * - Zero spoilers in prompts: only the goal & move budget are stated.
 * - Dynamic King Simon defense allows any creative legal solution within `goal.maxMoves`.
 * - Ascending Elo from 600 (#01) to 1800 (#20).
 */
export const OPEN_GOAL_PUZZLES: readonly TacticalPuzzle[] = [
  // #01 — Capture Queen in 2 moves (600 ELO)
  {
    id: 'og-queen-in-the-net',
    title: 'Queen in the Net',
    theme: 'Capture Queen',
    difficulty: 'Warmup',
    rating: 600,
    fen: '6k1/5ppp/2q5/3N4/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    strategicHint: 'Look for a check that attacks both my king and my queen at the same time.',
    hintSquare: 'd5',
    line: ['d5e7', 'g8f8', 'e7c6'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 5, maxMoves: 2 },
    xpReward: 50,
    diamondReward: 45,
  },
  // #02 — Win Rook in 2 moves (650 ELO)
  {
    id: 'og-cornered-castle',
    title: 'Cornered Castle',
    theme: 'Win Rook',
    difficulty: 'Warmup',
    rating: 650,
    fen: '7r/8/5k2/8/1B6/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 2 moves?',
    strategicHint: 'Line up a diagonal check that pierces straight through my king to the corner.',
    hintSquare: 'b4',
    line: ['b4c3', 'f6f7', 'c3h8'],
    goal: { kind: 'capture', targetPiece: 'r', minNetGain: 4, maxMoves: 2 },
    xpReward: 50,
    diamondReward: 45,
  },
  // #03 — Checkmate in 2 moves (700 ELO — multiple valid orders!)
  {
    id: 'og-two-step-checkmate',
    title: 'Two-Step Checkmate',
    theme: 'Checkmate',
    difficulty: 'Warmup',
    rating: 700,
    fen: 'r5k1/5ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you checkmate me in 2 moves?',
    strategicHint: 'My back rank only has one defender — overload it!',
    hintSquare: 'e1',
    line: ['e1e8', 'a8e8', 'b5e8'],
    goal: { kind: 'checkmate', maxMoves: 2 },
    xpReward: 55,
    diamondReward: 45,
  },
  // #04 — Capture Queen in 2 moves (750 ELO — trapped queen, multiple winning moves!)
  {
    id: 'og-no-safe-square',
    title: 'No Safe Square',
    theme: 'Capture Queen',
    difficulty: 'Warmup',
    rating: 750,
    fen: '6k1/pp3ppp/qp6/8/P7/1P4P1/3B1PBP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    strategicHint: 'Check every escape square around my queen — one sharp attack traps it completely.',
    hintSquare: 'g2',
    line: ['g2f1', 'a6f1', 'g1f1'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 5, maxMoves: 2 },
    xpReward: 55,
    diamondReward: 50,
  },
  // #05 — Win Rook in 2 moves (800 ELO — discovered check!)
  {
    id: 'og-tower-snare',
    title: 'Tower Snare',
    theme: 'Win Rook',
    difficulty: 'Warmup',
    rating: 800,
    fen: '6k1/5p1p/8/6B1/8/8/1r3P1P/6RK w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 2 moves?',
    strategicHint: 'Unleash a hidden check on the g-file while aiming straight at my rook.',
    hintSquare: 'g5',
    line: ['g5f6', 'g8f8', 'f6b2'],
    goal: { kind: 'capture', targetPiece: 'r', minNetGain: 4, maxMoves: 2 },
    xpReward: 60,
    diamondReward: 50,
  },
  // #06 — Win Bishop in 2 moves (850 ELO — pawn cage trap!)
  {
    id: 'og-trapped-bishop',
    title: 'Trapped Bishop',
    theme: 'Win Bishop',
    difficulty: 'Warmup',
    rating: 850,
    fen: '6k1/p1p2ppp/1b6/8/1PP5/P7/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my bishop in 2 moves?',
    strategicHint: 'Close the pawn cage so my bishop has nowhere safe to retreat.',
    hintSquare: 'c4',
    line: ['c4c5', 'b6c5', 'b4c5'],
    goal: { kind: 'capture', targetPiece: 'b', minNetGain: 2, maxMoves: 2 },
    xpReward: 60,
    diamondReward: 55,
  },
  // #07 — Capture Queen in 2 moves (920 ELO — royal skewer!)
  {
    id: 'og-royal-skewer',
    title: 'Royal Skewer',
    theme: 'Capture Queen',
    difficulty: 'Warmup',
    rating: 920,
    fen: '4q3/5ppp/8/4k3/8/8/5PPP/R5K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 2 moves?',
    strategicHint: 'My king and queen share the same open file — exploit the alignment.',
    hintSquare: 'a1',
    line: ['a1e1', 'e5d6', 'e1e8'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 4, maxMoves: 2 },
    xpReward: 65,
    diamondReward: 55,
  },
  // #08 — Win Rook in 3 moves (980 ELO — forcing check into double attack!)
  {
    id: 'og-back-rank-collapse',
    title: 'Back-Rank Collapse',
    theme: 'Win Rook',
    difficulty: 'Tactical',
    rating: 980,
    fen: '6k1/5pp1/r1p4p/8/8/8/5PPP/3Q2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 3 moves?',
    strategicHint: 'Force my king onto an awkward diagonal first, then strike both targets at once.',
    hintSquare: 'd1',
    line: ['d1d8', 'g8h7', 'd8d3', 'h7g8', 'd3a6'],
    goal: { kind: 'capture', targetPiece: 'r', minNetGain: 4, maxMoves: 3 },
    xpReward: 70,
    diamondReward: 60,
  },
  // #09 — Capture Queen in 3 moves (1040 ELO — deflection into royal fork; both orders work!)
  {
    id: 'og-queen-hunt',
    title: 'Queen Hunt',
    theme: 'Capture Queen',
    difficulty: 'Tactical',
    rating: 1040,
    fen: '2q4k/6pp/8/4N3/8/8/5PPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 3 moves?',
    strategicHint: 'Lure my queen onto a square where a check forks both king and queen.',
    hintSquare: 'd1',
    line: ['d1d8', 'c8d8', 'e5f7', 'h8g8', 'f7d8'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 3, maxMoves: 3 },
    xpReward: 75,
    diamondReward: 65,
  },
  // #10 — Promote Pawn in 3 moves (1100 ELO — interference blockade!)
  {
    id: 'og-runaway-pawn',
    title: 'Runaway Pawn',
    theme: 'Promotion',
    difficulty: 'Tactical',
    rating: 1100,
    fen: '7k/6pp/P7/2Nb4/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you promote a pawn in 3 moves?',
    strategicHint: 'Cut off the long diagonal defending the promotion square before sprinting home.',
    hintSquare: 'c5',
    line: ['c5b7', 'd5b7', 'a6b7', 'h8g8', 'b7b8q'],
    goal: { kind: 'promote', mustSurvive: true, maxMoves: 3 },
    xpReward: 80,
    diamondReward: 65,
  },
  // #11 — Checkmate in 3 moves (1160 ELO — open multi-path king box!)
  {
    id: 'og-kings-box',
    title: 'King’s Box',
    theme: 'Checkmate',
    difficulty: 'Tactical',
    rating: 1160,
    fen: '8/8/1k6/3K4/8/8/8/R6Q w - - 0 1',
    orientation: 'w',
    prompt: 'Can you checkmate me in 3 moves?',
    strategicHint: 'Drive my king toward the edge and coordinate your heavy pieces to seal every escape.',
    hintSquare: 'a1',
    line: ['a1b1', 'b6a5', 'h1e1', 'a5a4', 'e1b4'],
    goal: { kind: 'checkmate', maxMoves: 3 },
    xpReward: 80,
    diamondReward: 70,
  },
  // #12 — Capture Queen in 3 moves (1220 ELO — forced attraction + discovered double attack!)
  {
    id: 'og-overloaded-guard',
    title: 'Overloaded Guard',
    theme: 'Capture Queen',
    difficulty: 'Tactical',
    rating: 1220,
    fen: '5bkr/3p1ppp/8/8/6q1/1B3N2/5PPP/3Q2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 3 moves?',
    strategicHint: 'Drag my king into the open first — then unleash a check that uncovers an attack on my queen.',
    hintSquare: 'b3',
    line: ['b3f7', 'g8f7', 'f3e5', 'f7e8', 'e5g4'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 5, maxMoves: 3 },
    xpReward: 85,
    diamondReward: 75,
  },
  // #13 — Win Knight in 3 moves (1280 ELO — rim knight cage, multiple winning paths!)
  {
    id: 'og-loose-knight',
    title: 'Loose Knight',
    theme: 'Win Knight',
    difficulty: 'Tactical',
    rating: 1280,
    fen: 'n6k/6pp/3K4/8/8/3B4/5PPP/8 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my knight in 3 moves?',
    strategicHint: 'Steal both escape squares from the cornered knight before closing in for the capture.',
    hintSquare: 'd6',
    line: ['d6c6', 'h8g8', 'c6b7', 'g8f7', 'b7a8'],
    goal: { kind: 'capture', targetPiece: 'n', minNetGain: 3, maxMoves: 3 },
    xpReward: 85,
    diamondReward: 75,
  },
  // #14 — Win Rook in 3 moves (1340 ELO — forced king drive into diagonal fork!)
  {
    id: 'og-rook-ambush',
    title: 'Rook Ambush',
    theme: 'Win Rook',
    difficulty: 'Tactical',
    rating: 1340,
    fen: '6k1/r4p1p/6p1/8/8/8/5PPP/3Q2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 3 moves?',
    strategicHint: 'Nudge my king onto a vulnerable light-square diagonal, then attack king and rook together.',
    hintSquare: 'd1',
    line: ['d1d8', 'g8g7', 'd8d4', 'g7g8', 'd4a7'],
    goal: { kind: 'capture', targetPiece: 'r', minNetGain: 4, maxMoves: 3 },
    xpReward: 90,
    diamondReward: 80,
  },
  // #15 — Checkmate in 3 moves (1420 ELO — classic smothered finish!)
  {
    id: 'og-stepping-stones',
    title: 'Stepping Stones',
    theme: 'Checkmate',
    difficulty: 'Tactical',
    rating: 1420,
    fen: '5rk1/5Npp/8/3Q4/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you checkmate me in 3 moves?',
    strategicHint: 'Use a double check to force my king into the corner, then box it in with its own pieces.',
    hintSquare: 'f7',
    line: ['f7h6', 'g8h8', 'd5g8', 'f8g8', 'h6f7'],
    goal: { kind: 'checkmate', maxMoves: 3 },
    xpReward: 95,
    diamondReward: 85,
  },
  // #16 — Promote Pawn in 4 moves (1500 ELO — remove the stopper and sprint!)
  {
    id: 'og-pawn-breakthrough',
    title: 'Pawn Breakthrough',
    theme: 'Promotion',
    difficulty: 'Master',
    rating: 1500,
    fen: '7k/6pp/8/P1N2p2/4b3/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you promote a pawn in 4 moves?',
    strategicHint: 'Eliminate the only defender watching the corner before racing down the file.',
    hintSquare: 'c5',
    line: ['c5e4', 'f5e4', 'a5a6', 'h8g8', 'a6a7', 'g8f7', 'a7a8q'],
    goal: { kind: 'promote', mustSurvive: true, maxMoves: 4 },
    xpReward: 100,
    diamondReward: 90,
  },
  // #17 — Capture Queen in 4 moves (1580 ELO — double back-rank clearance into royal fork!)
  {
    id: 'og-closing-the-cage',
    title: 'Closing the Cage',
    theme: 'Capture Queen',
    difficulty: 'Master',
    rating: 1580,
    fen: '2qr3k/4b1pp/8/4N3/8/8/3R1PPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 4 moves?',
    strategicHint: 'Keep clearing the back rank with forcing checks until a royal fork lands.',
    hintSquare: 'd2',
    line: ['d2d8', 'e7d8', 'd1d8', 'c8d8', 'e5f7', 'h8g8', 'f7d8'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 5, maxMoves: 4 },
    xpReward: 105,
    diamondReward: 95,
  },
  // #18 — Win Rook in 3 moves (1660 ELO — multi-order back-rank pin & double rook collapse!)
  {
    id: 'og-fortress-crumbles',
    title: 'Fortress Crumbles',
    theme: 'Win Rook',
    difficulty: 'Master',
    rating: 1660,
    fen: '6k1/r3rpp1/7p/8/8/7P/5PP1/3QR1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you win my rook in 3 moves?',
    strategicHint: 'My back rank is weak — combine a trade with a check to scoop up the loose defender.',
    hintSquare: 'e1',
    line: ['e1e7', 'a7e7', 'd1d8', 'g8h7', 'd8e7'],
    goal: { kind: 'capture', targetPiece: 'r', minNetGain: 4, maxMoves: 3 },
    xpReward: 110,
    diamondReward: 100,
  },
  // #19 — Capture Queen in 4 moves (1730 ELO — classic 4-move Windmill!)
  {
    id: 'og-royal-chase',
    title: 'Royal Chase',
    theme: 'Capture Queen',
    difficulty: 'Master',
    rating: 1730,
    fen: '5nk1/q1p2R2/5B1p/8/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you capture my queen in 4 moves?',
    strategicHint: 'Start a rhythmic windmill of discovered checks along the seventh rank to sweep the board.',
    hintSquare: 'f7',
    line: ['f7g7', 'g8h8', 'g7c7', 'h8g8', 'c7g7', 'g8h8', 'g7a7'],
    goal: { kind: 'capture', targetPiece: 'q', minNetGain: 6, maxMoves: 4 },
    xpReward: 115,
    diamondReward: 105,
  },
  // #20 — Checkmate in 4 moves (1800 ELO — open 4-move Philidor smothered finale!)
  {
    id: 'og-grand-finale',
    title: 'Grand Finale',
    theme: 'Checkmate',
    difficulty: 'Master',
    rating: 1800,
    fen: '5r1k/6pp/8/3Q2N1/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'Can you checkmate me in 4 moves?',
    strategicHint: 'A classic sequence of checks forces my own pieces to trap my king.',
    hintSquare: 'g5',
    line: ['g5f7', 'h8g8', 'f7h6', 'g8h8', 'd5g8', 'f8g8', 'h6f7'],
    goal: { kind: 'checkmate', maxMoves: 4 },
    xpReward: 125,
    diamondReward: 115,
  },
];

/**
 * All 80 challenges combined into one unified ascending-Elo path (#01 → #80):
 * weaves the 60 classic tactical puzzles and 20 Open-Goal ("Solve Your Way") puzzles together
 * smoothly by calibrated rating (450 → 2050 ELO).
 */
export const ALL_PUZZLES: readonly TacticalPuzzle[] = [
  ...TACTICAL_PUZZLES,
  ...OPEN_GOAL_PUZZLES,
].sort((a, b) => a.rating - b.rating);

export function findAnyPuzzleById(id: string): TacticalPuzzle | undefined {
  return ALL_PUZZLES.find((p) => p.id === id);
}
