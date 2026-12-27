import type { PieceColor, Square } from '@arcade-chess/shared';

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
  coinsReward: number;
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
    coinsReward: 35,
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
    coinsReward: 40,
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
    coinsReward: 45,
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
    coinsReward: 40,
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
    coinsReward: 55,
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
    coinsReward: 75,
  },
];
