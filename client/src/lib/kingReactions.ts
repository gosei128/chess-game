import type { GameResult, MoveRecord, PieceColor } from '@arcade-chess/shared';

// Frame boundaries in design/king-match at 60 fps.
export const frames = {
  idle: 68, thinking: 91, laugh: 104, pawn: 108, check: 107,
  queen: 109, rook: 113, streak: 141, mate: 239,
} as const;
export type KingClip = keyof typeof frames;
export type KingCue = { clip: KingClip; line: string };

export function kingCue(
  moves: readonly MoveRecord[],
  player: PieceColor,
  result: GameResult | null,
): KingCue | null {
  if (result) {
    if (result.winner === 'draw') return { clip: 'idle', line: 'An even match.' };
    if (result.winner !== player) return { clip: 'laugh', line: 'Good game!' };
    return result.reason === 'checkmate'
      ? { clip: 'mate', line: 'Well played.' }
      : { clip: 'rook', line: 'You got me!' };
  }
  const last = moves.at(-1);
  if (!last) return player === 'b' ? { clip: 'thinking', line: 'I’ll open.' } : null;
  if (last.color !== player) {
    // A quick reply should not cut short the reaction to the player's move.
    const previous = moves.at(-2);
    if (previous?.captured || previous?.isCheck) return null;
    if (last.isCheck) return { clip: 'laugh', line: 'Check!' };
    if (last.captured) return { clip: 'laugh', line: 'I’ll take that.' };
    return null;
  }
  if (last.isCheck) return { clip: 'check', line: 'My crown!' };
  if (last.captured) {
    if (moves.at(-3)?.captured) return { clip: 'streak', line: 'Another one?!' };
    switch (last.captured) {
      case 'q': return { clip: 'queen', line: 'My queen!' };
      case 'r': return { clip: 'rook', line: 'I needed that rook.' };
      case 'b': return { clip: 'rook', line: 'There goes my bishop.' };
      case 'n': return { clip: 'rook', line: 'My knight!' };
      default: return { clip: 'pawn', line: 'I liked that pawn.' };
    }
  }
  return { clip: 'thinking', line: 'Hmm…' };
}
