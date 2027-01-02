import { Chess } from 'chess.js';
import type {
  PieceType,
  PromotionPiece,
  PuzzleGoal,
  Square,
  TacticalPuzzle,
} from '@arcade-chess/shared';
import type { SimonTutorPose } from './kingReactions';
import type { MoveQuality } from './moveQuality';

export interface TutorVerdict {
  kind: 'intro' | 'wrong' | 'step-good' | 'solved';
  badge: string;
  headline: string;
  explanation: string;
  pose: SimonTutorPose;
  boardGrade?: MoveQuality;
}

// Count actual missed moves only. Keep the first coaching cue and let the
// player concentrate again after the two playful responses.
export function puzzleReaction(verdict: TutorVerdict, misses: number): SimonTutorPose {
  if (verdict.kind === 'wrong') {
    if (misses === 2) return 'tease';
    if (misses === 3) return 'bellyLaugh';
  }
  return verdict.pose;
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
  if (puzzle.goal) {
    return `${puzzle.prompt} Solve it any legal way you like — King Simon will defend dynamically!`;
  }
  return puzzle.prompt;
}

export function createIntroVerdict(puzzle: TacticalPuzzle): TutorVerdict {
  const sideLabel = puzzle.orientation === 'w' ? 'White' : 'Black';
  if (puzzle.goal) {
    return {
      kind: 'intro',
      badge: `SOLVE IN ${puzzle.goal.maxMoves} MOVES`,
      headline: `${sideLabel} to move · Solve your way`,
      explanation: puzzle.prompt,
      pose: 'idle',
    };
  }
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

  const tried = sim.move({ from, to, promotion: promotion ?? 'q' });
  if (!tried) {
    return {
      kind: 'wrong',
      badge: '?! Try Again',
      headline: 'Not the winning move',
      explanation: 'That move doesn’t solve it — take another look at the board!',
      pose: 'mistake',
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
      explanation: `Watch out — after ${tried.san}, I immediately checkmate you with ${mateReply.san}! Look for a stronger move.`,
      pose: 'mistake',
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
      explanation: `My ${PIECE_NAME[captureBack.piece as PieceType]} simply captures your ${movedName} on ${to} (${captureBack.san}). Try a sharper move!`,
      pose: 'mistake',
      boardGrade: 'blunder',
    };
  }

  // 3. Moved the right piece, just to the wrong square (does not spoil any other piece)
  if (expectedFrom && from === expectedFrom) {
    return {
      kind: 'wrong',
      badge: '?! So Close',
      headline: `Right ${movedName} — wrong square!`,
      explanation: `${tried.san} lets me escape. There is a deadlier square for your ${movedName}!`,
      pose: 'missed',
      boardGrade: 'inaccuracy',
    };
  }

  // 4. Gave check, but opponent escapes safely
  if (tried.san.includes('+')) {
    return {
      kind: 'wrong',
      badge: '?! Escapes',
      headline: `I slip away from ${tried.san}`,
      explanation: `${tried.san} gives check, but I escape cleanly. Keep calculating!`,
      pose: 'missed',
      boardGrade: 'inaccuracy',
    };
  }

  // 5. Quiet / too slow move
  return {
    kind: 'wrong',
    badge: '?! Too Slow',
    headline: `${tried.san} loses the initiative`,
    explanation: `${tried.san} gives me time to defend. Look for a sharper forcing move!`,
    pose: 'mistake',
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
        pose: 'good',
        boardGrade: 'brilliant',
      };
    }

    return {
      kind: 'step-good',
      badge: '! Sharp Move',
      headline: `Spot-on ${san}!`,
      explanation: `That forces their hand in this ${puzzle.theme}. Watch their reply and deliver the follow-up!`,
      pose: 'good',
      boardGrade: 'best',
    };
  }

  return {
    kind: 'solved',
    badge: '★ Solved!',
    headline: `Clinical ${san}!`,
    explanation: `Textbook ${puzzle.theme} — you locked in a decisive material win cleanly.`,
    pose: 'good',
    boardGrade: 'best',
  };
}

function goalTargetLabel(goal: PuzzleGoal): string {
  if (goal.kind === 'checkmate') return 'my king';
  if (goal.kind === 'promote') return 'a promotion';
  const names: Record<'q' | 'r' | 'b' | 'n', string> = {
    q: 'my queen',
    r: 'my rook',
    b: 'my bishop',
    n: 'my knight',
  };
  return names[goal.targetPiece];
}

export function judgeOpenGoalStep(
  playerSan: string,
  wasCapture: boolean,
  movesLeft: number,
  goal: PuzzleGoal,
): TutorVerdict {
  const unit = movesLeft === 1 ? 'move' : 'moves';
  if (playerSan.includes('+')) {
    return {
      kind: 'step-good',
      badge: `CHECK · ${movesLeft} LEFT`,
      headline: `Sharp check with ${playerSan}!`,
      explanation: `King Simon is responding… you have ${movesLeft} ${unit} left to finish the job.`,
      pose: 'good',
      boardGrade: 'best',
    };
  }
  if (wasCapture) {
    return {
      kind: 'step-good',
      badge: `${movesLeft} ${unit.toUpperCase()} LEFT`,
      headline: `Played ${playerSan}`,
      explanation: `Interesting trade! Watch how I defend ${goalTargetLabel(goal)} — ${movesLeft} ${unit} remaining.`,
      pose: 'thinking',
    };
  }
  return {
    kind: 'intro',
    badge: `${movesLeft} ${unit.toUpperCase()} LEFT`,
    headline: `Played ${playerSan}`,
    explanation: `Let’s see what you’re cooking — I’m defending now (${movesLeft} ${unit} left).`,
    pose: 'thinking',
  };
}

export function judgeOpenGoalSimonReply(
  replySan: string,
  movesLeft: number,
  goal: PuzzleGoal,
): TutorVerdict {
  const unit = movesLeft === 1 ? 'move' : 'moves';
  const verb = goal.kind === 'checkmate'
    ? 'checkmate me'
    : goal.kind === 'promote'
      ? 'promote a pawn'
      : `win ${goalTargetLabel(goal)}`;
  return {
    kind: 'intro',
    badge: `${movesLeft} ${unit.toUpperCase()} LEFT`,
    headline: `Simon played ${replySan}`,
    explanation: `Your move — ${movesLeft} ${unit} left to ${verb}!`,
    pose: 'idle',
  };
}

export function judgeOpenGoalSolved(
  puzzle: TacticalPuzzle,
  san: string,
  playerMovesUsed: number,
  isCreativeLine: boolean,
): TutorVerdict {
  const goal = puzzle.goal;
  const underBudget = goal ? playerMovesUsed < goal.maxMoves : false;
  const moveWord = playerMovesUsed === 1 ? 'move' : 'moves';
  const target = goal ? goalTargetLabel(goal) : 'the goal';
  const actionText =
    goal?.kind === 'checkmate'
      ? `Checkmate in ${playerMovesUsed} ${moveWord}!`
      : goal?.kind === 'promote'
        ? `Pawn promoted in ${playerMovesUsed} ${moveWord}!`
        : `You won ${target} in ${playerMovesUsed} ${moveWord}!`;

  const flair = isCreativeLine
    ? ' Creative alternate line — you solved it your own way!'
    : underBudget
      ? ' Even faster than the move budget!'
      : ' King Simon tips his crown.';

  return {
    kind: 'solved',
    badge: goal?.kind === 'checkmate' ? '!! CHECKMATE' : isCreativeLine ? '★ CREATIVE SOLVE' : '★ GOAL CLEARED',
    headline: `${san} — ${actionText}`,
    explanation: `Surgical calculation!${flair}`,
    pose: goal?.kind === 'checkmate' ? 'mate' : 'good',
    boardGrade: isCreativeLine || underBudget ? 'brilliant' : 'best',
  };
}

export function judgeOpenGoalFailed(
  puzzle: TacticalPuzzle,
  status: 'out_of_moves' | 'failed',
  reason?: string,
): TutorVerdict {
  const goal = puzzle.goal;
  if (status === 'failed') {
    const isMate = reason === 'Checkmated';
    return {
      kind: 'wrong',
      badge: isMate ? '?? CHECKMATED' : '?! STALEMATE',
      headline: isMate ? 'Walked into checkmate!' : 'That’s a draw!',
      explanation: 'Undo your last move to pivot, or tap Try Again for a fresh shot.',
      pose: 'mistake',
      boardGrade: 'blunder',
    };
  }

  const escapeLine =
    goal?.kind === 'checkmate'
      ? 'My king slipped away!'
      : goal?.kind === 'promote'
        ? 'No promotion in time!'
        : `My ${goal ? goalTargetLabel(goal).replace('my ', '') : 'piece'} escaped!`;

  return {
    kind: 'wrong',
    badge: 'OUT OF MOVES',
    headline: escapeLine,
    explanation: `You used all ${goal?.maxMoves ?? 0} moves without reaching the goal. Undo a move to try another plan, or restart!`,
    pose: 'laugh',
    boardGrade: 'mistake',
  };
}
