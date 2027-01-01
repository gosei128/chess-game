import { Chess } from 'chess.js';
import type { PieceType, PromotionPiece, Square, TacticalPuzzle } from '@arcade-chess/shared';
import type { MoveQuality } from './moveQuality';

export type SimonTutorPose = 'idle' | 'portrait' | 'thinking' | 'laugh' | 'check' | 'pawn' | 'mate';

export interface TutorVerdict {
  kind: 'intro' | 'wrong' | 'step-good' | 'solved';
  badge: string;
  headline: string;
  explanation: string;
  pose: SimonTutorPose;
  boardGrade?: MoveQuality;
}

const PIECE_NAME: Record<PieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const PIECE_VAL: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 99,
};

export function getPuzzleElo(puzzle: TacticalPuzzle): number {
  if (typeof puzzle.rating === 'number' && puzzle.rating > 0) return puzzle.rating;
  return puzzle.difficulty === 'Warmup' ? 700 : puzzle.difficulty === 'Tactical' ? 1250 : 1750;
}

export function getPuzzleTeaser(puzzle: TacticalPuzzle): string {
  const theme = puzzle.theme.toLowerCase();
  if (theme.includes('mate in 3')) {
    return 'Three forcing moves lock the King in — calculate every check to the final blow!';
  }
  if (theme.includes('mate in 2')) {
    return 'Two surgical moves end the game — look for a forcing sacrifice or deflection!';
  }
  if (theme.includes('double check')) {
    return 'Hit the King with two pieces at once — no block or capture can save them!';
  }
  if (theme.includes('discovered')) {
    return 'Uncover a hidden check while your moving piece snipes an unprotected target!';
  }
  if (theme.includes('underpromotion')) {
    return 'Don’t auto-queen! A sneaky Knight promotion flips the entire board.';
  }
  if (theme.includes('remove defender') || theme.includes('deflection')) {
    return 'Overload or eliminate the key defender, then cash in on the collapsing square!';
  }
  if (theme.includes('hanging')) {
    return 'Spot the unprotected piece sitting out in the open and claim it cleanly!';
  }
  if (theme.includes('smothered')) {
    return 'Their own pieces are trapping the King. Find the unstoppable Knight leap!';
  }
  if (theme.includes('mate')) {
    return 'One killer move delivers checkmate. Scan every check before you blink!';
  }
  if (theme.includes('fork')) {
    return 'Spot the double attack! Hit two high-value targets on a single turn.';
  }
  if (theme.includes('skewer')) {
    return 'Line up the King and the heavy piece behind it — pierce straight through!';
  }
  if (theme.includes('pin')) {
    return 'Freeze a defender right in front of the King so it cannot move a muscle.';
  }
  return puzzle.prompt;
}

export function createIntroVerdict(puzzle: TacticalPuzzle): TutorVerdict {
  const sideLabel = puzzle.orientation === 'w' ? 'White' : 'Black';
  return {
    kind: 'intro',
    badge: puzzle.theme.toUpperCase(),
    headline: `${sideLabel} to move`,
    explanation: puzzle.prompt,
    pose: 'idle',
  };
}

/**
 * Simulates an incorrect player move in `chess.js` and explains concretely WHY it fails
 * (allows checkmate, hangs the moved piece, right piece wrong square, or too passive).
 */
export function judgeWrongPuzzleMove(
  fenBefore: string,
  puzzle: TacticalPuzzle,
  stepIndex: number,
  from: Square,
  to: Square,
  promotion?: PromotionPiece,
): TutorVerdict {
  const sim = new Chess(fenBefore);
  const expectedUci = puzzle.line[stepIndex] ?? '';
  const expectedFrom = expectedUci.slice(0, 2) as Square;
  const expectedPieceCell = expectedFrom ? sim.get(expectedFrom) : null;
  const expectedPieceName = expectedPieceCell ? PIECE_NAME[expectedPieceCell.type as PieceType] : 'key piece';

  const tried = sim.move({ from, to, promotion: promotion ?? 'q' });
  if (!tried) {
    return {
      kind: 'wrong',
      badge: '?! Try Again',
      headline: 'Not the winning move',
      explanation: `Look closer at your ${expectedPieceName} on ${expectedFrom.toUpperCase() || puzzle.hintSquare.toUpperCase()}.`,
      pose: 'thinking',
      boardGrade: 'mistake',
    };
  }

  const movedName = PIECE_NAME[tried.piece as PieceType];
  const oppReplies = sim.moves({ verbose: true });

  // 1. Does this move allow an immediate opponent checkmate?
  const mateReply = oppReplies.find((m) => m.san.includes('#'));
  if (mateReply) {
    return {
      kind: 'wrong',
      badge: '?? Blunder',
      headline: `${tried.san} walks into mate!`,
      explanation: `Watch out — after ${tried.san}, your opponent immediately checkmates with ${mateReply.san}! Look for a forcing move with your ${expectedPieceName}.`,
      pose: 'check',
      boardGrade: 'blunder',
    };
  }

  // 2. Did the player hang the piece they just moved?
  const captureBack = oppReplies.find((m) => m.to === to && m.captured);
  const movedVal = PIECE_VAL[tried.piece as PieceType];
  const capturedVal = tried.captured ? PIECE_VAL[tried.captured as PieceType] : 0;
  if (captureBack && movedVal > capturedVal && !tried.san.includes('+')) {
    return {
      kind: 'wrong',
      badge: '?? Hangs Piece',
      headline: `${tried.san} drops your ${movedName}!`,
      explanation: `Their ${PIECE_NAME[captureBack.piece as PieceType]} simply captures your ${movedName} on ${to} (${captureBack.san}). Try a forcing tactic instead!`,
      pose: 'pawn',
      boardGrade: 'blunder',
    };
  }

  // 3. Moved the right piece, just to the wrong square
  if (expectedFrom && from === expectedFrom) {
    return {
      kind: 'wrong',
      badge: '?! So Close',
      headline: `Right ${movedName} — wrong square!`,
      explanation: `Your ${movedName} on ${from.toUpperCase()} IS the star piece for this ${puzzle.theme}, but ${tried.san} lets them escape. Find the deadlier target!`,
      pose: 'thinking',
      boardGrade: 'inaccuracy',
    };
  }

  // 4. Gave check, but opponent escapes safely
  if (tried.san.includes('+')) {
    return {
      kind: 'wrong',
      badge: '?! Escapes',
      headline: `They slip away from ${tried.san}`,
      explanation: `${tried.san} gives check, but it doesn’t seal the ${puzzle.theme}. Check what your ${expectedPieceName} on ${expectedFrom.toUpperCase()} can do!`,
      pose: 'thinking',
      boardGrade: 'inaccuracy',
    };
  }

  // 5. Quiet / too slow move
  return {
    kind: 'wrong',
    badge: '?! Too Slow',
    headline: `${tried.san} loses the initiative`,
    explanation: `${tried.san} gives your opponent time to defend. In a ${puzzle.theme}, look for a forcing check, capture, or double attack from ${expectedFrom.toUpperCase()}!`,
    pose: 'thinking',
    boardGrade: 'mistake',
  };
}

/**
 * Celebrates and explains WHY a correct puzzle move works (Brilliant sacrifice, Checkmate,
 * forcing Fork/Skewer/Pin setup, or clean tactical finish).
 */
export function judgeCorrectPuzzleMove(
  fenAfter: string,
  san: string,
  movedPiece: PieceType,
  toSquare: Square,
  puzzle: TacticalPuzzle,
  isFinalStep: boolean,
): TutorVerdict {
  const after = new Chess(fenAfter);
  const movedName = PIECE_NAME[movedPiece];

  if (after.isCheckmate()) {
    return {
      kind: 'solved',
      badge: '!! Checkmate',
      headline: `Checkmate with ${san}!`,
      explanation: `Surgical ${puzzle.theme}! Their King has zero escape squares — King Simon salutes you.`,
      pose: 'mate',
      boardGrade: 'brilliant',
    };
  }

  // Detect dramatic sacrifice on a multi-move setup (e.g., Queen sac on e8/b8/e1)
  if (!isFinalStep) {
    const oppCapturesMoved = after.moves({ verbose: true }).some((m) => m.to === toSquare && m.captured);
    if (oppCapturesMoved && PIECE_VAL[movedPiece] >= 5) {
      return {
        kind: 'step-good',
        badge: '!! Brilliant Sac',
        headline: `Brilliant ${san}!`,
        explanation: `Offering your ${movedName} on ${toSquare} drags the defender off its post — finish them after they take!`,
        pose: 'laugh',
        boardGrade: 'brilliant',
      };
    }

    return {
      kind: 'step-good',
      badge: '! Sharp Move',
      headline: `Spot-on ${san}!`,
      explanation: `That forces their hand in this ${puzzle.theme}. Watch their reply and deliver the follow-up!`,
      pose: 'laugh',
      boardGrade: 'best',
    };
  }

  return {
    kind: 'solved',
    badge: '★ Solved!',
    headline: `Clinical ${san}!`,
    explanation: `Textbook ${puzzle.theme} — you locked in a decisive material win cleanly.`,
    pose: 'laugh',
    boardGrade: 'best',
  };
}
