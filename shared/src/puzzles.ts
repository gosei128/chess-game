import { Chess } from 'chess.js';
import type { PieceColor, Square } from './types.js';

export interface TacticalPuzzle {
  id: string;
  title: string;
  theme: string;
  difficulty: 'Warmup' | 'Tactical' | 'Master';
  fen: string;
  orientation: PieceColor;
  prompt: string;
  hintSquare: Square;
  /** Alternating player move, forced opponent reply, player move... in UCI form (e.g. 'd1d8') */
  line: readonly string[];
  xpReward: number;
  diamondReward: number;
}

export function solvesPuzzleStep(puzzle: TacticalPuzzle, step: number, game: Chess, uci: string): boolean {
  const expected = puzzle.line[step];
  if (!expected) return false;
  if (step !== puzzle.line.length - 1 || !puzzle.theme.includes('Mate')) return uci === expected;
  const trial = new Chess(game.fen());
  const move = trial.moves({ verbose: true }).find(candidate => candidate.lan === uci);
  if (!move) return false;
  trial.move(move);
  return trial.isCheckmate();
}

export function remainingRushSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export const TACTICAL_PUZZLES: readonly TacticalPuzzle[] = [
  {
    id: 'back-rank-thunder',
    title: 'Back-Rank Thunder',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — deliver checkmate in 1!',
    hintSquare: 'd1',
    line: ['d1d8'],
    xpReward: 40,
    diamondReward: 35,
  },
  {
    id: 'arabian-mate',
    title: 'Arabian Corner',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: '7k/R7/5N2/8/8/8/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — trap the cornered King with Rook & Knight!',
    hintSquare: 'a7',
    line: ['a7h7'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'black-back-rank',
    title: 'Shadow Corridor',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: '2r3k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Black to move — slam the door on the first rank!',
    hintSquare: 'c8',
    line: ['c8c1'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'kiss-of-death',
    title: 'Royal Battery',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: '6k1/5p1p/5Qp1/8/8/8/1B3PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — strike with the Queen & Bishop battery!',
    hintSquare: 'f6',
    line: ['f6g7'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'smothered-crown',
    title: 'Smothered Crown',
    theme: 'Smothered Mate',
    difficulty: 'Tactical',
    fen: '6rk/6pp/8/6N1/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — leap in for a classic smothered checkmate!',
    hintSquare: 'g5',
    line: ['g5f7'],
    xpReward: 55,
    diamondReward: 45,
  },
  {
    id: 'scholars-strike',
    title: "Scholar's Strike",
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    orientation: 'w',
    prompt: 'White to move — punish Black on the weak f7 square!',
    hintSquare: 'f3',
    line: ['f3f7'],
    xpReward: 45,
    diamondReward: 40,
  },
  {
    id: 'anastasia-edge',
    title: "Anastasia's Trap",
    theme: 'Mate in 1',
    difficulty: 'Tactical',
    fen: '8/4N1pk/8/8/8/R7/6PP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — your Knight cuts off the escape squares; finish with the Rook!',
    hintSquare: 'a3',
    line: ['a3h3'],
    xpReward: 55,
    diamondReward: 50,
  },
  {
    id: 'black-smothered',
    title: 'Midnight Leap',
    theme: 'Smothered Mate',
    difficulty: 'Tactical',
    fen: '6k1/5ppp/8/8/6n1/8/6PP/6RK b - - 0 1',
    orientation: 'b',
    prompt: 'Black to move — deliver a smothered checkmate with the Knight!',
    hintSquare: 'g4',
    line: ['g4f2'],
    xpReward: 60,
    diamondReward: 50,
  },
  {
    id: 'royal-knight-fork',
    title: 'Royal Knight Fork',
    theme: 'Knight Fork',
    difficulty: 'Tactical',
    fen: 'r3k2r/pppb1ppp/2n5/1N6/8/8/PPP2PPP/R3K2R w KQkq - 0 1',
    orientation: 'w',
    prompt: 'White to move — fork the King and Rook, then win the Rook!',
    hintSquare: 'b5',
    line: ['b5c7', 'e8e7', 'c7a8'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'royal-skewer',
    title: 'Back-Rank Skewer',
    theme: 'Skewer',
    difficulty: 'Tactical',
    fen: '3k3q/8/8/8/8/8/5PPP/R5K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — skewer the King on the 8th rank to win the Queen!',
    hintSquare: 'a1',
    line: ['a1a8', 'd8e7', 'a8h8'],
    xpReward: 70,
    diamondReward: 60,
  },
  {
    id: 'queen-sac-corridor',
    title: 'Queen Sacrifice',
    theme: 'Mate in 2',
    difficulty: 'Master',
    fen: 'r5k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — sacrifice the Queen to force a back-rank checkmate in 2!',
    hintSquare: 'e2',
    line: ['e2e8', 'a8e8', 'e1e8'],
    xpReward: 85,
    diamondReward: 75,
  },
  {
    id: 'dark-queen-sac',
    title: 'Obsidian Gambit',
    theme: 'Mate in 2',
    difficulty: 'Master',
    fen: '4r1k1/4qppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
    orientation: 'b',
    prompt: 'Black to move — sacrifice the Queen on e1 to force a lethal back-rank mate!',
    hintSquare: 'e7',
    line: ['e7e1', 'a1e1', 'e8e1'],
    xpReward: 90,
    diamondReward: 80,
  },
  {
    id: 'ladder-finish',
    title: 'Twin Rook Ladder',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: '4k3/R7/1R6/8/8/8/8/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — complete the classic two-rook ladder checkmate!',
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
    fen: '7k/5K2/8/8/8/8/6Q1/8 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — finish cleanly without stalemating the cornered King!',
    hintSquare: 'g2',
    line: ['g2g7'],
    xpReward: 45,
    diamondReward: 35,
  },
  {
    id: 'diagonal-bishop-skewer',
    title: 'Royal Diagonal Skewer',
    theme: 'Skewer',
    difficulty: 'Tactical',
    fen: '1r6/8/3k4/8/8/8/3B4/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — skewer the King along the diagonal to win the Rook!',
    hintSquare: 'd2',
    line: ['d2f4', 'd6e6', 'f4b8'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'queen-fork-rook',
    title: 'Queen Double Strike',
    theme: 'Queen Fork',
    difficulty: 'Tactical',
    fen: 'r5k1/5ppp/8/8/8/8/3Q1PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — fork the Black King and the undefended a8 Rook!',
    hintSquare: 'd2',
    line: ['d2d5', 'g8f8', 'd5a8'],
    xpReward: 65,
    diamondReward: 55,
  },
  {
    id: 'rook-pin-queen',
    title: 'Absolute File Pin',
    theme: 'Pin',
    difficulty: 'Tactical',
    fen: '4k3/ppp2ppp/8/4q3/8/8/PPP2PPP/R5K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — pin the Black Queen directly to the King on the e-file!',
    hintSquare: 'a1',
    line: ['a1e1'],
    xpReward: 60,
    diamondReward: 50,
  },
  {
    id: 'promotion-thunder',
    title: 'Coronation Mate',
    theme: 'Mate in 1',
    difficulty: 'Warmup',
    fen: '6k1/4Pppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — promote your pawn to a Queen for instant checkmate!',
    hintSquare: 'e7',
    line: ['e7e8q'],
    xpReward: 50,
    diamondReward: 40,
  },
  {
    id: 'knight-family-fork',
    title: 'Royal Queen Fork',
    theme: 'Knight Fork',
    difficulty: 'Master',
    fen: '2q1k3/5ppp/8/5N2/8/8/5PPP/6K1 w - - 0 1',
    orientation: 'w',
    prompt: 'White to move — leap into d6 to fork the King and Queen, then capture the Queen!',
    hintSquare: 'f5',
    line: ['f5d6', 'e8d7', 'd6c8'],
    xpReward: 75,
    diamondReward: 65,
  },
  {
    id: 'opera-deflection',
    title: 'Opera Deflection',
    theme: 'Mate in 2',
    difficulty: 'Master',
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
    orientation: 'w',
    prompt: 'White to move — sacrifice the Queen on b8 to clear the d-file for Opera Mate!',
    hintSquare: 'b3',
    line: ['b3b8', 'd7b8', 'd1d8'],
    xpReward: 95,
    diamondReward: 85,
  },
];

export const RUSH_DURATION_SEC = 180;
export const RUSH_MAX_HEARTS = 3;

export function buildRushOrder(): number[] {
  const rank = (d: TacticalPuzzle['difficulty']) =>
    d === 'Warmup' ? 0 : d === 'Tactical' ? 1 : 2;
  return TACTICAL_PUZZLES.map((p, idx) => ({ idx, r: rank(p.difficulty), jitter: Math.random() }))
    .sort((a, b) => a.r - b.r || a.jitter - b.jitter)
    .map((x) => x.idx);
}

export function dailyPuzzle(dateKey: string): TacticalPuzzle {
  return TACTICAL_PUZZLES[Math.floor(Date.parse(dateKey) / 86400000) % TACTICAL_PUZZLES.length];
}
