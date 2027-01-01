import { Chess } from 'chess.js';
import type { PieceColor, PieceType, PromotionPiece, Square } from './types.js';

export type LearnUnitTheme = 'cobalt' | 'mint' | 'amber' | 'tangerine';

export interface LearnBoardPiece {
  square: Square;
  color: PieceColor;
  type: PieceType;
}

export interface StarDrillExercise {
  id: string;
  kind: 'stars';
  badge: string;
  title: string;
  /** Coach sentence with optional **highlighted keyword** wrapped in double asterisks. */
  coachLine: string;
  successLine: string;
  wrongHint: string;
  orientation: PieceColor;
  /** Player's active movable piece(s) + optional blocking/target pieces on a clean board. */
  pieces: readonly LearnBoardPiece[];
  /** Squares containing glowing stars the learner must visit/capture. */
  stars: readonly Square[];
  /** Optional first-move arrow scaffolding for intro exercises. */
  guideFirstMove?: { from: Square; to: Square };
  /** Example solution sequence (used for Hint button & automated solvability tests). */
  solution: readonly string[];
}

export interface TacticDrillExercise {
  id: string;
  kind: 'tactic';
  badge: string;
  title: string;
  coachLine: string;
  successLine: string;
  wrongHint: string;
  fen: string;
  orientation: PieceColor;
  /** Alternating player UCI move, forced opponent reply, player UCI move... */
  line: readonly string[];
  /** Optional alternative legal player first moves that also solve single-move drills. */
  acceptAnyMate?: boolean;
  /** Optional first-move arrow scaffolding on intro drills. */
  guideFirstMove?: { from: Square; to: Square };
  hintSquare: Square;
}

export type LearnExercise = StarDrillExercise | TacticDrillExercise;

export interface LearnLesson {
  id: string;
  unitId: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: 'rook' | 'queen' | 'bishop' | 'knight' | 'pawn' | 'target' | 'shield' | 'crown' | 'castle' | 'spark' | 'fork' | 'bolt' | 'trophy';
  xpReward: number;
  diamondReward: number;
  exercises: readonly LearnExercise[];
}

export interface LearnChest {
  id: string;
  unitId: string;
  title: string;
  xpReward: number;
  diamondReward: number;
}

export interface LearnUnit {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  theme: LearnUnitTheme;
  simonQuip: string;
  lessons: readonly LearnLesson[];
  chest: LearnChest;
}

const FILES = 'abcdefgh';

function sqToRC(sq: Square): [number, number] {
  const c = FILES.indexOf(sq[0]);
  const r = 8 - Number(sq[1]);
  return [r, c];
}

function rcToSq(r: number, c: number): Square | null {
  if (r < 0 || r > 7 || c < 0 || c > 7) return null;
  return `${FILES[c]}${8 - r}` as Square;
}

/**
 * Pure piece-movement generator for uncluttered Star-Collection drills (no required kings).
 * Friendly pieces block sliding rays; enemy pieces can be captured and stop sliding rays.
 */
export function getStarDrillLegalTargets(
  pieces: Map<Square, { color: PieceColor; type: PieceType }>,
  from: Square,
  playerColor: PieceColor,
): Square[] {
  const piece = pieces.get(from);
  if (!piece || piece.color !== playerColor) return [];
  const [r, c] = sqToRC(from);
  const targets: Square[] = [];

  const addSlide = (dirs: ReadonlyArray<[number, number]>) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
        const sq = rcToSq(nr, nc)!;
        const occ = pieces.get(sq);
        if (!occ) {
          targets.push(sq);
        } else {
          if (occ.color !== playerColor) targets.push(sq);
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  };

  switch (piece.type) {
    case 'r':
      addSlide([[-1, 0], [1, 0], [0, -1], [0, 1]]);
      break;
    case 'b':
      addSlide([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
      break;
    case 'q':
      addSlide([[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]);
      break;
    case 'n':
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const) {
        const sq = rcToSq(r + dr, c + dc);
        if (!sq) continue;
        const occ = pieces.get(sq);
        if (!occ || occ.color !== playerColor) targets.push(sq);
      }
      break;
    case 'k':
      for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const) {
        const sq = rcToSq(r + dr, c + dc);
        if (!sq) continue;
        const occ = pieces.get(sq);
        if (!occ || occ.color !== playerColor) targets.push(sq);
      }
      break;
    case 'p': {
      const dir = playerColor === 'w' ? -1 : 1;
      const startRow = playerColor === 'w' ? 6 : 1;
      const one = rcToSq(r + dir, c);
      if (one && !pieces.get(one)) {
        targets.push(one);
        if (r === startRow) {
          const two = rcToSq(r + dir * 2, c);
          if (two && !pieces.get(two)) targets.push(two);
        }
      }
      for (const dc of [-1, 1] as const) {
        const diag = rcToSq(r + dir, c + dc);
        if (!diag) continue;
        const occ = pieces.get(diag);
        if (occ && occ.color !== playerColor) targets.push(diag);
      }
      break;
    }
  }

  return targets;
}

export function applyStarDrillMove(
  pieces: Map<Square, { color: PieceColor; type: PieceType }>,
  stars: Set<Square>,
  from: Square,
  to: Square,
  playerColor: PieceColor,
  promotion?: PromotionPiece,
): {
  nextPieces: Map<Square, { color: PieceColor; type: PieceType }>;
  nextStars: Set<Square>;
  movedPiece: PieceType;
  captured?: PieceType;
  collectedStar: boolean;
} | null {
  const legal = getStarDrillLegalTargets(pieces, from, playerColor);
  if (!legal.includes(to)) return null;
  const mover = pieces.get(from)!;
  const captured = pieces.get(to)?.type;
  const nextPieces = new Map(pieces);
  nextPieces.delete(from);
  const [toRow] = sqToRC(to);
  const promotes = mover.type === 'p' && (toRow === 0 || toRow === 7);
  nextPieces.set(to, {
    color: mover.color,
    type: promotes ? (promotion ?? 'q') : mover.type,
  });
  const nextStars = new Set(stars);
  const collectedStar = nextStars.delete(to);
  return { nextPieces, nextStars, movedPiece: mover.type, captured, collectedStar };
}

export const LEARN_UNITS: readonly LearnUnit[] = [
  // =========================================================================
  // UNIT 1: MEET THE PIECES (Star-Collection 3D Board Drills)
  // =========================================================================
  {
    id: 'unit-1-pieces',
    number: 1,
    title: 'Meet the Pieces',
    subtitle: 'Master how every piece glides, leaps, and captures across the board.',
    theme: 'cobalt',
    simonQuip: 'Every Grandmaster starts by commanding each piece with precision!',
    chest: {
      id: 'chest-unit-1',
      unitId: 'unit-1-pieces',
      title: 'Piece Commander Chest',
      xpReward: 80,
      diamondReward: 60,
    },
    lessons: [
      {
        id: 'learn-rook-queen',
        unitId: 'unit-1-pieces',
        title: 'The Rook & Queen',
        shortTitle: 'Rook & Queen',
        subtitle: 'Straight lines and royal diagonals',
        icon: 'queen',
        xpReward: 40,
        diamondReward: 30,
        exercises: [
          {
            id: 'rq-1',
            kind: 'stars',
            badge: 'NEW PIECE',
            title: 'Command the Rook',
            coachLine: 'The **Rook** slides straight horizontally or vertically. Collect all 3 stars!',
            successLine: 'Clean lines! Rooks dominate open files and ranks.',
            wrongHint: 'Rooks only move in straight lines — horizontally or vertically.',
            orientation: 'w',
            pieces: [{ square: 'a1', color: 'w', type: 'r' }],
            stars: ['a6', 'f6', 'f2'],
            guideFirstMove: { from: 'a1', to: 'a6' },
            solution: ['a1a6', 'a6f6', 'f6f2'],
          },
          {
            id: 'rq-2',
            kind: 'stars',
            badge: 'NEW PIECE',
            title: 'Unleash the Queen',
            coachLine: 'The **Queen** moves horizontally, vertically, AND diagonally. Sweep every star!',
            successLine: 'Effortless! The Queen is your strongest weapon on the board.',
            wrongHint: 'Combine straight moves and diagonals to sweep all three stars.',
            orientation: 'w',
            pieces: [{ square: 'd4', color: 'w', type: 'q' }],
            stars: ['b4', 'b7', 'g2'],
            guideFirstMove: { from: 'd4', to: 'b4' },
            solution: ['d4b4', 'b4b7', 'b7g2'],
          },
          {
            id: 'rq-3',
            kind: 'stars',
            badge: 'DRILL',
            title: 'Navigate Around Blockers',
            coachLine: 'Sliding pieces **cannot jump** over friendly pawns. Route your Queen cleanly around them!',
            successLine: 'Sharp vision! Always keep open lanes for your heavy pieces.',
            wrongHint: 'Friendly pawns block sliding paths — go around them to collect both stars.',
            orientation: 'w',
            pieces: [
              { square: 'a1', color: 'w', type: 'q' },
              { square: 'b2', color: 'w', type: 'p' },
              { square: 'd4', color: 'w', type: 'p' },
            ],
            stars: ['a7', 'g7', 'g2'],
            solution: ['a1a7', 'a7g7', 'g7g2'],
          },
        ],
      },
      {
        id: 'learn-bishop',
        unitId: 'unit-1-pieces',
        title: 'The Bishop',
        shortTitle: 'Bishop',
        subtitle: 'Diagonal snipers & color squares',
        icon: 'bishop',
        xpReward: 40,
        diamondReward: 30,
        exercises: [
          {
            id: 'bi-1',
            kind: 'stars',
            badge: 'NEW PIECE',
            title: 'Slice the Diagonals',
            coachLine: 'The **Bishop** glides diagonally across squares of the **same color** forever.',
            successLine: 'Bullseye! Notice every star sat on a light square.',
            wrongHint: 'Slide diagonally — start by heading to f4!',
            orientation: 'w',
            pieces: [{ square: 'c1', color: 'w', type: 'b' }],
            stars: ['f4', 'c7', 'a5'],
            guideFirstMove: { from: 'c1', to: 'f4' },
            solution: ['c1f4', 'f4c7', 'c7a5'],
          },
          {
            id: 'bi-2',
            kind: 'stars',
            badge: 'DRILL',
            title: 'Dark-Squared Sniper',
            coachLine: 'Thread your dark-squared **Bishop** between the pawns to sweep all 3 stars!',
            successLine: 'Surgical! Open diagonals turn Bishops into board-long lasers.',
            wrongHint: 'Follow the dark diagonals around the blocking pawns.',
            orientation: 'w',
            pieces: [
              { square: 'b2', color: 'w', type: 'b' },
              { square: 'd4', color: 'w', type: 'p' },
            ],
            stars: ['a3', 'e7', 'h4'],
            solution: ['b2a3', 'a3e7', 'e7h4'],
          },
          {
            id: 'bi-3',
            kind: 'stars',
            badge: 'TEAMWORK',
            title: 'The Bishop Pair',
            coachLine: 'One Bishop sees **light squares** and its partner sees **dark squares**. Use both!',
            successLine: 'Together the Bishop pair controls every color on the board!',
            wrongHint: 'Use the light-squared Bishop for f4 and the dark-squared Bishop for g5.',
            orientation: 'w',
            pieces: [
              { square: 'c1', color: 'w', type: 'b' },
              { square: 'f1', color: 'w', type: 'b' },
            ],
            stars: ['f4', 'b8', 'c4', 'g8'],
            solution: ['c1f4', 'f4b8', 'f1c4', 'c4g8'],
          },
        ],
      },
      {
        id: 'learn-knight',
        unitId: 'unit-1-pieces',
        title: 'The Knight',
        shortTitle: 'Knight',
        subtitle: 'L-shaped leaps over any wall',
        icon: 'knight',
        xpReward: 45,
        diamondReward: 35,
        exercises: [
          {
            id: 'kn-1',
            kind: 'stars',
            badge: 'NEW PIECE',
            title: 'The L-Shaped Leap',
            coachLine: 'The **Knight** hops in an **L-shape** (2 squares + 1 sideways) and switches square colors every move!',
            successLine: 'Nailed it! Knights are tricky because opponents forget their jump geometry.',
            wrongHint: 'Move 2 squares in one direction and 1 square to the side.',
            orientation: 'w',
            pieces: [{ square: 'b1', color: 'w', type: 'n' }],
            stars: ['c3', 'd5', 'f6'],
            guideFirstMove: { from: 'b1', to: 'c3' },
            solution: ['b1c3', 'c3d5', 'd5f6'],
          },
          {
            id: 'kn-2',
            kind: 'stars',
            badge: 'SUPERPOWER',
            title: 'Jump Over Walls',
            coachLine: 'The **Knight** is the **only piece** that can leap straight over pawns!',
            successLine: 'Nothing fences in a Knight! Use it in closed, crowded positions.',
            wrongHint: 'Hop right over the pawn wall in front of your Knight.',
            orientation: 'w',
            pieces: [
              { square: 'g1', color: 'w', type: 'n' },
              { square: 'f2', color: 'w', type: 'p' },
              { square: 'g2', color: 'w', type: 'p' },
              { square: 'h2', color: 'w', type: 'p' },
            ],
            stars: ['f3', 'e5', 'g6'],
            guideFirstMove: { from: 'g1', to: 'f3' },
            solution: ['g1f3', 'f3e5', 'e5g6'],
          },
          {
            id: 'kn-3',
            kind: 'stars',
            badge: 'DRILL',
            title: 'Knight Tour Sprint',
            coachLine: 'Chain three clean **Knight hops** across the center to collect every star!',
            successLine: 'A Knight in the center controls up to 8 squares at once!',
            wrongHint: 'Start by leaping from d4 to f5, then chain to e7 and c6.',
            orientation: 'w',
            pieces: [{ square: 'd4', color: 'w', type: 'n' }],
            stars: ['f5', 'e7', 'c6'],
            solution: ['d4f5', 'f5e7', 'e7c6'],
          },
        ],
      },
      {
        id: 'learn-pawn-king',
        unitId: 'unit-1-pieces',
        title: 'The Pawn & King',
        shortTitle: 'Pawn & King',
        subtitle: 'Forward march, diagonal capture & royal step',
        icon: 'pawn',
        xpReward: 45,
        diamondReward: 35,
        exercises: [
          {
            id: 'pk-1',
            kind: 'stars',
            badge: 'NEW PIECE',
            title: 'Pawn March & Capture',
            coachLine: 'Pawns march **forward** (2 squares on their first move) and capture **diagonally**!',
            successLine: 'Well done! Remember: pawns never move backward.',
            wrongHint: 'Push your pawn two squares to e4, then capture diagonally on d5!',
            orientation: 'w',
            pieces: [
              { square: 'e2', color: 'w', type: 'p' },
              { square: 'd5', color: 'b', type: 'p' },
            ],
            stars: ['e4', 'd5'],
            guideFirstMove: { from: 'e2', to: 'e4' },
            solution: ['e2e4', 'e4d5'],
          },
          {
            id: 'pk-2',
            kind: 'stars',
            badge: 'PROMOTION',
            title: 'Crown Your Pawn',
            coachLine: 'Reach the **8th rank** to promote your pawn into a **Queen**, then grab the far star!',
            successLine: 'A humble pawn just became a Queen! Always watch passed pawns.',
            wrongHint: 'Push the pawn to e8 to become a Queen, then sweep across to a8!',
            orientation: 'w',
            pieces: [{ square: 'e7', color: 'w', type: 'p' }],
            stars: ['e8', 'a8'],
            guideFirstMove: { from: 'e7', to: 'e8' },
            solution: ['e7e8', 'e8a8'],
          },
          {
            id: 'pk-3',
            kind: 'stars',
            badge: 'NEW PIECE',
            title: 'The Royal Step',
            coachLine: 'The **King** moves **one square** in any direction. Step through all 3 stars!',
            successLine: 'Slow and steady — protect your King early, activate him in endgames!',
            wrongHint: 'The King moves 1 square at a time in any direction (straight or diagonal).',
            orientation: 'w',
            pieces: [{ square: 'e4', color: 'w', type: 'k' }],
            stars: ['f5', 'g5', 'f4'],
            guideFirstMove: { from: 'e4', to: 'f5' },
            solution: ['e4f5', 'f5g5', 'g5f4'],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // UNIT 2: CAPTURE & DEFEND (Real Chess Positions)
  // =========================================================================
  {
    id: 'unit-2-capture',
    number: 2,
    title: 'Capture & Defend',
    subtitle: 'Spot hanging pieces, win smart trades, and escape danger cleanly.',
    theme: 'mint',
    simonQuip: 'Never give away free material — and ALWAYS punish undefended pieces!',
    chest: {
      id: 'chest-unit-2',
      unitId: 'unit-2-capture',
      title: 'Tactician’s Vault',
      xpReward: 100,
      diamondReward: 80,
    },
    lessons: [
      {
        id: 'learn-free-pieces',
        unitId: 'unit-2-capture',
        title: 'Free Pieces',
        shortTitle: 'Free Pieces',
        subtitle: 'Spot & grab undefended pieces',
        icon: 'target',
        xpReward: 50,
        diamondReward: 35,
        exercises: [
          {
            id: 'fp-1',
            kind: 'tactic',
            badge: 'FUNDAMENTAL',
            title: 'Grab the Undefended Rook',
            coachLine: 'Check which enemy piece has **zero defenders**. Take the free Rook!',
            successLine: 'Easy +5 points! Always scan for undefended pieces every turn.',
            wrongHint: 'Look along the e-file — Black left the Rook on e5 completely unguarded.',
            fen: '6k1/5ppp/8/4r3/8/8/5PPP/4R1K1 w - - 0 1',
            orientation: 'w',
            line: ['e1e5'],
            guideFirstMove: { from: 'e1', to: 'e5' },
            hintSquare: 'e1',
          },
          {
            id: 'fp-2',
            kind: 'tactic',
            badge: 'OBSERVATION',
            title: 'Skip the Trap, Take the Free Piece',
            coachLine: 'The pawn on e5 is **defended**, but the **Knight on c6** is hanging. Snipe it!',
            successLine: 'Smart discipline! Leave defended bait alone and claim free material.',
            wrongHint: 'Your Bishop on g2 eyes the undefended Knight on c6.',
            fen: '4k3/ppp2ppp/2n5/4p3/8/8/PPPPPPBP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['g2c6'],
            hintSquare: 'g2',
          },
          {
            id: 'fp-3',
            kind: 'tactic',
            badge: 'DRILL',
            title: 'Punish the Greedy Queen',
            coachLine: 'Black parked their **Queen** on an undefended square. Catch it with your Knight!',
            successLine: 'Boom — a free Queen! Always double-check where Knights can jump.',
            wrongHint: 'Your Knight on f3 can jump straight onto the Black Queen on d4!',
            fen: '4k3/ppp2ppp/8/8/3q4/5N2/PPP2PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['f3d4'],
            hintSquare: 'f3',
          },
        ],
      },
      {
        id: 'learn-smart-trades',
        unitId: 'unit-2-capture',
        title: 'Smart Trades',
        shortTitle: 'Smart Trades',
        subtitle: 'Piece values: P=1, N/B=3, R=5, Q=9',
        icon: 'spark',
        xpReward: 50,
        diamondReward: 35,
        exercises: [
          {
            id: 'st-1',
            kind: 'tactic',
            badge: 'PIECE VALUES',
            title: 'Win the Exchange',
            coachLine: 'A **Bishop (3)** is worth less than a **Rook (5)**. Trade up!',
            successLine: 'Up the exchange (+2)! Trading a cheaper piece for a stronger one wins games.',
            wrongHint: 'Capture the Rook on d5 with your Bishop on b3.',
            fen: '4k3/ppp2ppp/4p3/3r4/8/1B6/PPP2PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['b3d5'],
            guideFirstMove: { from: 'b3', to: 'd5' },
            hintSquare: 'b3',
          },
          {
            id: 'st-2',
            kind: 'tactic',
            badge: 'COUNT DEFENDERS',
            title: '2 Attackers vs 1 Defender',
            coachLine: 'Two White pieces attack d5 while only **one** Black pawn defends it. Lead with your **Knight** first!',
            successLine: 'Textbook! Lead with the cheaper attacker so you come out way ahead after the trade.',
            wrongHint: 'Capture d5 with your Knight on f4 first, then recapture with your Queen!',
            fen: '6k1/pp3ppp/2p5/3r4/5N2/8/PPP2PPP/3Q2K1 w - - 0 1',
            orientation: 'w',
            line: ['f4d5', 'c6d5', 'd1d5'],
            hintSquare: 'f4',
          },
          {
            id: 'st-3',
            kind: 'tactic',
            badge: 'DRILL',
            title: 'Pawn Takes Queen',
            coachLine: 'Even a **1-point Pawn** can topple a **9-point Queen**!',
            successLine: 'Massive +8 swing! Never underestimate humble pawns.',
            wrongHint: 'Your pawn on d4 can capture diagonally on e5!',
            fen: '4k3/ppp2ppp/8/4q3/3P4/8/PPP2PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['d4e5'],
            hintSquare: 'd4',
          },
        ],
      },
      {
        id: 'learn-save-piece',
        unitId: 'unit-2-capture',
        title: 'Save Your Piece',
        shortTitle: 'Save Pieces',
        subtitle: 'Retreat, defend, or capture the attacker',
        icon: 'shield',
        xpReward: 50,
        diamondReward: 40,
        exercises: [
          {
            id: 'sp-1',
            kind: 'tactic',
            badge: 'DEFENSE',
            title: 'Capture the Attacker',
            coachLine: 'Black’s Bishop threatens your Queen — best defense? **Capture the attacker** safely!',
            successLine: 'The strongest defense is often a counter-capture!',
            wrongHint: 'Your Queen on d4 can capture the undefended Bishop on g7.',
            fen: '4k3/ppp2pbp/8/8/3Q4/8/PPP2PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['d4g7'],
            hintSquare: 'd4',
          },
          {
            id: 'sp-2',
            kind: 'tactic',
            badge: 'DEFENSE',
            title: 'Defend with a Teammate',
            coachLine: 'Black’s Rook attacks your Knight on e5. Push a **pawn** to protect it!',
            successLine: 'Rock-solid! Now if Black takes on e5, your pawn recaptures.',
            wrongHint: 'Push your d2 pawn to d4 (or f2 to f4? Check which pawn guards e5!) — d4 protects e5.',
            fen: '4k3/ppp2ppp/8/4N3/8/8/PPPP1PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['d2d4'],
            guideFirstMove: { from: 'd2', to: 'd4' },
            hintSquare: 'd2',
          },
          {
            id: 'sp-3',
            kind: 'tactic',
            badge: 'COUNTERATTACK',
            title: 'Rescue the Rook with Check',
            coachLine: 'Your Rook on d4 is attacked by Black’s pawn. Escape to a safe square — **with check**!',
            successLine: 'Brilliant active defense! Moving out of danger with check keeps the initiative.',
            wrongHint: 'Slide your Rook up the d-file to d8 with check!',
            fen: '4k3/5ppp/8/2p5/3R4/8/5PPP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['d4d8'],
            hintSquare: 'd4',
          },
        ],
      },
      {
        id: 'learn-check-escape',
        unitId: 'unit-2-capture',
        title: 'Check & Escape',
        shortTitle: 'Check & Escape',
        subtitle: 'Move, Block, or Capture to save your King',
        icon: 'crown',
        xpReward: 55,
        diamondReward: 40,
        exercises: [
          {
            id: 'ce-1',
            kind: 'tactic',
            badge: 'ESCAPE RULE 1',
            title: 'Capture the Checker',
            coachLine: 'Your King is in **check**! Whenever it’s safe, **capture** the attacking piece.',
            successLine: 'Threat eliminated AND you won a whole Queen!',
            wrongHint: 'Your Rook on d1 can capture the checking Black Queen on d5.',
            fen: '6k1/5ppp/8/3q4/8/8/5PPP/3R2K1 w - - 0 1',
            orientation: 'w',
            line: ['d1d5'],
            hintSquare: 'd1',
          },
          {
            id: 'ce-2',
            kind: 'tactic',
            badge: 'ESCAPE RULE 2',
            title: 'Block the Check',
            coachLine: 'You can’t capture the Rook, and your King is boxed in — **block** the check with your Bishop!',
            successLine: 'Saved! Interposing a piece breaks a sliding check from Rook, Bishop, or Queen.',
            wrongHint: 'Move your Bishop from c3 to e1 to block the 1st-rank check.',
            fen: '6k1/5ppp/8/8/8/2B5/5PPP/r5K1 w - - 0 1',
            orientation: 'w',
            line: ['c3e1'],
            guideFirstMove: { from: 'c3', to: 'e1' },
            hintSquare: 'c3',
          },
          {
            id: 'ce-3',
            kind: 'tactic',
            badge: 'ESCAPE RULE 3',
            title: 'Sidestep Knight Check',
            coachLine: 'You can **never block** a Knight check! Step your King to a safe square.',
            successLine: 'Safe! Knights jump over blockers, so you must capture them or move the King.',
            wrongHint: 'Move your King out of the Knight’s check to g1 or f1.',
            fen: '6k1/5ppp/8/8/8/5n2/5PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['e1f1'],
            hintSquare: 'e1',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // UNIT 3: SPECIAL RULES & OPENINGS
  // =========================================================================
  {
    id: 'unit-3-special',
    number: 3,
    title: 'Special Rules & Openings',
    subtitle: 'Master castling, promotion, en passant, and opening golden rules.',
    theme: 'amber',
    simonQuip: 'Know the special rules — they decide half of all real club games!',
    chest: {
      id: 'chest-unit-3',
      unitId: 'unit-3-special',
      title: 'Royal Scholar Chest',
      xpReward: 120,
      diamondReward: 100,
    },
    lessons: [
      {
        id: 'learn-castling',
        unitId: 'unit-3-special',
        title: 'Castling',
        shortTitle: 'Castling',
        subtitle: 'Tuck your King safe & activate the Rook',
        icon: 'castle',
        xpReward: 55,
        diamondReward: 40,
        exercises: [
          {
            id: 'ca-1',
            kind: 'tactic',
            badge: 'SPECIAL MOVE',
            title: 'Kingside Castle (O-O)',
            coachLine: 'Move your King **two squares toward the h1 Rook** to castle kingside!',
            successLine: 'Safe King + active Rook in a single move!',
            wrongHint: 'Move your King from e1 directly to g1 — the Rook hops over automatically.',
            fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
            orientation: 'w',
            line: ['e1g1'],
            guideFirstMove: { from: 'e1', to: 'g1' },
            hintSquare: 'e1',
          },
          {
            id: 'ca-2',
            kind: 'tactic',
            badge: 'SPECIAL MOVE',
            title: 'Queenside Castle (O-O-O)',
            coachLine: 'Now castle **queenside** — slide your King two squares toward the a1 Rook!',
            successLine: 'Queenside castling immediately puts your Rook on the central d-file!',
            wrongHint: 'Move your King from e1 two squares left to c1.',
            fen: 'r3k2r/pppq1ppp/2npbn2/4p3/4P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 6 6',
            orientation: 'w',
            line: ['e1c1'],
            guideFirstMove: { from: 'e1', to: 'c1' },
            hintSquare: 'e1',
          },
          {
            id: 'ca-3',
            kind: 'tactic',
            badge: 'CASTLE & CHECK',
            title: 'Castle Into Attack',
            coachLine: 'Castle **queenside** so your Rook swings straight onto the d-file with **check**!',
            successLine: 'Style points! Castling can be both defensive and fiercely attacking.',
            wrongHint: 'Castle queenside (e1 → c1) to land your Rook on d1 with check!',
            fen: '3k4/ppp2ppp/8/8/8/8/PPP2PPP/R3K3 w Q - 0 1',
            orientation: 'w',
            line: ['e1c1'],
            hintSquare: 'e1',
          },
        ],
      },
      {
        id: 'learn-promo-ep',
        unitId: 'unit-3-special',
        title: 'Promotion & En Passant',
        shortTitle: 'Promo & EP',
        subtitle: 'Crown passed pawns & catch double-steps',
        icon: 'spark',
        xpReward: 55,
        diamondReward: 40,
        exercises: [
          {
            id: 'pe-1',
            kind: 'tactic',
            badge: 'SPECIAL MOVE',
            title: 'En Passant Capture',
            coachLine: 'Black just pushed d7→d5 past your e5 pawn. Capture **en passant** on d6 right now!',
            successLine: 'En passant! Remember: you only get ONE turn to take it, or the chance vanishes.',
            wrongHint: 'Move your e5 pawn diagonally onto the empty d6 square to capture the d5 pawn.',
            fen: '4k3/ppp1pppp/8/3pP3/8/8/PPPP1PPP/4K3 w - d6 0 2',
            orientation: 'w',
            line: ['e5d6'],
            guideFirstMove: { from: 'e5', to: 'd6' },
            hintSquare: 'e5',
          },
          {
            id: 'pe-2',
            kind: 'tactic',
            badge: 'PROMOTION',
            title: 'Promote to Checkmate',
            coachLine: 'Push your 7th-rank pawn to the end and crown a **Queen** for immediate checkmate!',
            successLine: 'Checkmate on promotion! Passed pawns are pure endgame gold.',
            wrongHint: 'Push your e7 pawn to e8 and promote to a Queen.',
            fen: '6k1/4Pppp/8/8/8/8/5PPP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['e7e8q'],
            acceptAnyMate: true,
            hintSquare: 'e7',
          },
          {
            id: 'pe-3',
            kind: 'tactic',
            badge: 'DRILL',
            title: 'Capture & Promote',
            coachLine: 'Take Black’s Rook on f8 with your pawn to promote and win on the spot!',
            successLine: 'Double punch — capture + promotion in one move!',
            wrongHint: 'Your e7 pawn can capture the Rook on f8 and promote to a Queen.',
            fen: '5r1k/4P1pp/8/8/8/8/6PP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['e7f8q'],
            acceptAnyMate: true,
            hintSquare: 'e7',
          },
        ],
      },
      {
        id: 'learn-center',
        unitId: 'unit-3-special',
        title: 'Control the Center',
        shortTitle: 'Center Control',
        subtitle: 'Golden opening principles that win fast',
        icon: 'target',
        xpReward: 55,
        diamondReward: 40,
        exercises: [
          {
            id: 'ct-1',
            kind: 'tactic',
            badge: 'OPENING RULE 1',
            title: 'Claim the Center',
            coachLine: 'The **4 center squares (e4, d4, e5, d5)** are prime real estate. Claim e4!',
            successLine: 'Great opening! e4 claims center space and opens lines for both your Queen and Bishop.',
            wrongHint: 'Push your King’s pawn two squares forward: e2 → e4.',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            orientation: 'w',
            line: ['e2e4'],
            guideFirstMove: { from: 'e2', to: 'e4' },
            hintSquare: 'e2',
          },
          {
            id: 'ct-2',
            kind: 'tactic',
            badge: 'OPENING RULE 2',
            title: 'Develop with Tempo',
            coachLine: 'Bring your **Knight** toward the center while attacking Black’s e5 pawn!',
            successLine: 'Two goals in one move: piece development + attacking the center!',
            wrongHint: 'Develop your g1 Knight to f3 to attack the e5 pawn.',
            fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
            orientation: 'w',
            line: ['g1f3'],
            hintSquare: 'g1',
          },
          {
            id: 'ct-3',
            kind: 'tactic',
            badge: 'OPENING RULE 3',
            title: 'Aim at the Weak f7 Square',
            coachLine: 'Develop your **Bishop** to c4 to control the center and pressure Black’s weak **f7** pawn!',
            successLine: 'Classic Italian setup! Now you’re one move from castling safely.',
            wrongHint: 'Develop your f1 Bishop diagonally to c4.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
            orientation: 'w',
            line: ['f1c4'],
            hintSquare: 'f1',
          },
        ],
      },
      {
        id: 'learn-stalemate',
        unitId: 'unit-3-special',
        title: 'Checkmate vs Stalemate',
        shortTitle: 'Mate vs Draw',
        subtitle: 'Finish winning games without drawing!',
        icon: 'crown',
        xpReward: 60,
        diamondReward: 45,
        exercises: [
          {
            id: 'sm-1',
            kind: 'tactic',
            badge: 'ENDGAME TRAP',
            title: 'Don’t Stalemate — Deliver Mate!',
            coachLine: 'Careful! Qc7 would be a **Stalemate draw**! Find the true **Checkmate** in 1!',
            successLine: 'Crisp checkmate! Always give check when the enemy king has zero legal moves.',
            wrongHint: 'Look for a Queen move supported by your King that delivers CHECKMATE (Qb7# or Qa8#).',
            fen: 'k7/8/1K6/8/8/8/2Q5/8 w - - 0 1',
            orientation: 'w',
            line: ['c2c8'],
            acceptAnyMate: true,
            hintSquare: 'c2',
          },
          {
            id: 'sm-2',
            kind: 'tactic',
            badge: 'ENDGAME TRAP',
            title: 'Queen Kiss of Death',
            coachLine: 'Your King protects g7. Place your Queen right in front of Black’s King for **Checkmate**!',
            successLine: 'Clean finish! King + Queen right next to the edge seals every escape square.',
            wrongHint: 'Move your Queen to g7 — your King on f6 defends her!',
            fen: '6k1/8/5K2/8/8/8/6Q1/8 w - - 0 1',
            orientation: 'w',
            line: ['g2g7'],
            acceptAnyMate: true,
            hintSquare: 'g2',
          },
          {
            id: 'sm-3',
            kind: 'tactic',
            badge: 'AVOID STALEMATE',
            title: 'Rook Box Finish',
            coachLine: 'Opposition! Your King guards f7, g7, and h7 — finish with the **Rook** on the 8th rank!',
            successLine: 'Masterful King & Rook mate! No stalemate, pure victory.',
            wrongHint: 'Slide your Rook from a1 to a8 for checkmate.',
            fen: '6k1/8/6K1/8/8/8/8/R7 w - - 0 1',
            orientation: 'w',
            line: ['a1a8'],
            acceptAnyMate: true,
            hintSquare: 'a1',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // UNIT 4: TACTICS & CHECKMATES
  // =========================================================================
  {
    id: 'unit-4-tactics',
    number: 4,
    title: 'Tactics & Checkmates',
    subtitle: 'Forks, pins, skewers, and lethal checkmating patterns.',
    theme: 'tangerine',
    simonQuip: 'Tactics are 99% of chess — master these and you will crush 1000+ Elo!',
    chest: {
      id: 'chest-unit-4',
      unitId: 'unit-4-tactics',
      title: 'Grandmaster Graduation Chest',
      xpReward: 200,
      diamondReward: 150,
    },
    lessons: [
      {
        id: 'learn-forks',
        unitId: 'unit-4-tactics',
        title: 'Knight & Queen Forks',
        shortTitle: 'Forks',
        subtitle: 'Attack two targets at once',
        icon: 'fork',
        xpReward: 60,
        diamondReward: 45,
        exercises: [
          {
            id: 'fk-1',
            kind: 'tactic',
            badge: 'TACTIC',
            title: 'The Royal Knight Fork',
            coachLine: 'A **Fork** attacks two pieces at once! Leap to **c7** to fork the King and Rook, then win the Rook!',
            successLine: 'Devastating! When a fork includes check, the opponent MUST save the King first.',
            wrongHint: 'Jump your Knight from b5 to c7 with check, then take the a8 Rook!',
            fen: 'r3k2r/pppb1ppp/2n5/1N6/8/8/PPP2PPP/R3K2R w KQkq - 0 1',
            orientation: 'w',
            line: ['b5c7', 'e8e7', 'c7a8'],
            guideFirstMove: { from: 'b5', to: 'c7' },
            hintSquare: 'b5',
          },
          {
            id: 'fk-2',
            kind: 'tactic',
            badge: 'TACTIC',
            title: 'Queen Double Attack',
            coachLine: 'Check Black’s King AND attack the undefended Rook on a8 in a single **Queen Fork**!',
            successLine: 'Clean sweep! Queens are fork machines on open boards.',
            wrongHint: 'Move your Queen to d5 to check the King on g8 and hit the Rook on a8.',
            fen: 'r5k1/5ppp/8/8/8/8/3Q1PPP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['d2d5', 'g8f8', 'd5a8'],
            hintSquare: 'd2',
          },
          {
            id: 'fk-3',
            kind: 'tactic',
            badge: 'TACTIC',
            title: 'Pawn Fork!',
            coachLine: 'Even a **Pawn** can fork two major pieces! Advance to attack both Knights at once.',
            successLine: 'Classic pawn fork — cheap, clean, and impossible to stop both!',
            wrongHint: 'Push your e-pawn to e5 to attack both the d6 Bishop and f6 Knight.',
            fen: '4k3/ppp2ppp/3b1n2/8/4P3/8/PPP2PPP/4K3 w - - 0 1',
            orientation: 'w',
            line: ['e4e5'],
            hintSquare: 'e4',
          },
        ],
      },
      {
        id: 'learn-pins-skewers',
        unitId: 'unit-4-tactics',
        title: 'Pins & Skewers',
        shortTitle: 'Pins & Skewers',
        subtitle: 'Freeze defenders & pierce aligned pieces',
        icon: 'bolt',
        xpReward: 65,
        diamondReward: 45,
        exercises: [
          {
            id: 'ps-1',
            kind: 'tactic',
            badge: 'TACTIC',
            title: 'Absolute Pin',
            coachLine: 'A **Pin** freezes a piece in front of the King! Pin Black’s Queen to the King!',
            successLine: 'Frozen solid! Black’s Queen is legally stuck and lost.',
            wrongHint: 'Slide your Rook to e1 to pin the e5 Queen straight against the e8 King.',
            fen: '4k3/ppp2ppp/8/4q3/8/8/PPP2PPP/R5K1 w - - 0 1',
            orientation: 'w',
            line: ['a1e1'],
            guideFirstMove: { from: 'a1', to: 'e1' },
            hintSquare: 'a1',
          },
          {
            id: 'ps-2',
            kind: 'tactic',
            badge: 'TACTIC',
            title: 'Back-Rank Skewer',
            coachLine: 'A **Skewer** is a reverse pin — check the King so it steps aside, then grab the Queen behind it!',
            successLine: 'Pierced right through the King to win the Queen!',
            wrongHint: 'Check on a8 with your Rook, then capture the Queen on h8.',
            fen: '3k3q/8/8/8/8/8/5PPP/R5K1 w - - 0 1',
            orientation: 'w',
            line: ['a1a8', 'd8e7', 'a8h8'],
            hintSquare: 'a1',
          },
          {
            id: 'ps-3',
            kind: 'tactic',
            badge: 'TACTIC',
            title: 'Diagonal Skewer',
            coachLine: 'Spot the diagonal alignment! Check Black’s King with your **Bishop** to win the Rook behind it.',
            successLine: 'Deadly diagonal skewer! Always look for enemy Kings and Rooks on the same line.',
            wrongHint: 'Slide your Bishop from d2 to f4 to check the King on d6 and skewer the Rook on b8.',
            fen: '1r6/8/3k4/8/8/8/3B4/6K1 w - - 0 1',
            orientation: 'w',
            line: ['d2f4', 'd6e6', 'f4b8'],
            hintSquare: 'd2',
          },
        ],
      },
      {
        id: 'learn-mates',
        unitId: 'unit-4-tactics',
        title: 'Back-Rank & Ladder Mates',
        shortTitle: 'Classic Mates',
        subtitle: 'Deliver unstoppable checkmates',
        icon: 'rook',
        xpReward: 70,
        diamondReward: 50,
        exercises: [
          {
            id: 'lm-1',
            kind: 'tactic',
            badge: 'CHECKMATE',
            title: 'Back-Rank Strike',
            coachLine: 'Black’s own pawns trap their King on the 8th rank. Deliver **Back-Rank Mate**!',
            successLine: 'Boom! Always keep an eye on back-rank weaknesses (yours and theirs!).',
            wrongHint: 'Send your Rook straight down the d-file to d8#.',
            fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
            orientation: 'w',
            line: ['d1d8'],
            acceptAnyMate: true,
            hintSquare: 'd1',
          },
          {
            id: 'lm-2',
            kind: 'tactic',
            badge: 'CHECKMATE',
            title: 'Two-Rook Ladder Mate',
            coachLine: 'Your Rook on a7 cuts off the 7th rank. Swing your other Rook up for **Ladder Mate**!',
            successLine: 'Textbook Ladder Mate — the easiest way to win Rook endgames.',
            wrongHint: 'Move your b6 Rook straight up to b8#.',
            fen: '4k3/R7/1R6/8/8/8/8/6K1 w - - 0 1',
            orientation: 'w',
            line: ['b6b8'],
            acceptAnyMate: true,
            hintSquare: 'b6',
          },
          {
            id: 'lm-3',
            kind: 'tactic',
            badge: 'CHECKMATE',
            title: 'Queen Sacrifice Back-Rank',
            coachLine: 'Deflect the only back-rank defender with a **Queen sacrifice**, then mate with the Rook!',
            successLine: 'Brilliant deflection! Even a Queen is worth sacrificing for checkmate.',
            wrongHint: 'Sacrifice your Queen on e8+, wait for Rxe8, then recapture Rxe8#!',
            fen: 'r5k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
            orientation: 'w',
            line: ['e2e8', 'a8e8', 'e1e8'],
            acceptAnyMate: true,
            hintSquare: 'e2',
          },
        ],
      },
      {
        id: 'learn-final-exam',
        unitId: 'unit-4-tactics',
        title: 'King Simon’s Final Exam',
        shortTitle: 'Final Exam',
        subtitle: 'Prove your fundamentals across 4 mixed tests!',
        icon: 'trophy',
        xpReward: 100,
        diamondReward: 80,
        exercises: [
          {
            id: 'fe-1',
            kind: 'tactic',
            badge: 'EXAM 1/4',
            title: 'Spot the Free Queen',
            coachLine: 'Exam question 1: stay sharp and claim the hanging **Queen**!',
            successLine: '1 down! Free material never escapes you now.',
            wrongHint: 'Your Bishop on c1 can capture the undefended Black Queen on g5.',
            fen: '4k3/ppp2ppp/8/6q1/8/8/PPP2PPP/2B1K3 w - - 0 1',
            orientation: 'w',
            line: ['c1g5'],
            hintSquare: 'c1',
          },
          {
            id: 'fe-2',
            kind: 'tactic',
            badge: 'EXAM 2/4',
            title: 'Pin & Win',
            coachLine: 'Exam question 2: pin Black’s Rook to the King along the diagonal!',
            successLine: '2 down! Pins turn defenders into statues.',
            wrongHint: 'Slide your Bishop from b3 to a4 to pin the d7 Rook straight against the e8 King.',
            fen: '4k3/3r4/8/8/8/1B6/PPP2PPP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['b3a4'],
            hintSquare: 'b3',
          },
          {
            id: 'fe-3',
            kind: 'tactic',
            badge: 'EXAM 3/4',
            title: 'Royal Battery Mate',
            coachLine: 'Exam question 3: team up your Queen and Bishop for checkmate in 1!',
            successLine: '3 down! One final test stands between you and graduation.',
            wrongHint: 'Land your Queen on g7 supported by your b2 Bishop!',
            fen: '6k1/5p1p/5Qp1/8/8/8/1B3PPP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['f6g7'],
            acceptAnyMate: true,
            hintSquare: 'f6',
          },
          {
            id: 'fe-4',
            kind: 'tactic',
            badge: 'FINAL BOSS',
            title: 'Smothered Mate Finale',
            coachLine: 'Final exam! Leap your **Knight** in to deliver a classic smothered checkmate!',
            successLine: 'YOU GRADUATED! Ready to challenge me on the main board!',
            wrongHint: 'Jump your Knight from g5 to f7# — Black’s own Rook & pawns seal the King in!',
            fen: '6rk/6pp/8/6N1/8/8/5PPP/6K1 w - - 0 1',
            orientation: 'w',
            line: ['g5f7'],
            acceptAnyMate: true,
            hintSquare: 'g5',
          },
        ],
      },
    ],
  },
];

export const ALL_LEARN_LESSONS: readonly LearnLesson[] = LEARN_UNITS.flatMap((u) => u.lessons);
export const ALL_LEARN_CHESTS: readonly LearnChest[] = LEARN_UNITS.map((u) => u.chest);

export function getLearnLessonById(id: string): LearnLesson | undefined {
  return ALL_LEARN_LESSONS.find((l) => l.id === id);
}

/** Helper to check if a tactical drill move is accepted at `stepIndex`. */
export function solvesLearnTacticStep(
  exercise: TacticDrillExercise,
  stepIndex: number,
  chess: Chess,
  uci: string,
): boolean {
  const expected = exercise.line[stepIndex];
  if (!expected) return false;
  if (uci === expected) return true;
  if (exercise.acceptAnyMate && stepIndex === exercise.line.length - 1) {
    const trial = new Chess(chess.fen());
    const move = trial.moves({ verbose: true }).find((m) => m.lan === uci);
    if (!move) return false;
    trial.move(move);
    return trial.isCheckmate();
  }
  return false;
}
