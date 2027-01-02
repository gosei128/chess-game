import type { GameResult, MoveRecord, PieceColor } from '@arcade-chess/shared';
import type { HighlightKind } from './simonReview';

// Frame boundaries in design/king-match at 60 fps.
export const frames = {
  idle: 68, thinking: 91, laugh: 104, pawn: 108, check: 107,
  queen: 109, rook: 113, streak: 141, mate: 239,
} as const;
export type KingClip = keyof typeof frames;
export type Prank = 'bellyLaugh' | 'tease';
export type TutorReaction = 'idle' | HighlightKind | Prank;
export type SimonTutorPose = KingClip | 'portrait' | TutorReaction;
// Each sheet is sampled at 30 fps in design/king-match/speech.mjs.
export const performances = {
  start: ['Your move.', 63], open: ['I’ll open.', 63], think: ['Hmm…', 45],
  check: ['Check!', 50], take: ['I’ll take that.', 54], crown: ['My crown!', 54],
  streak: ['Another one?!', 71], queen: ['My queen!', 54], pawn: ['I liked that pawn.', 80],
  rook: ['I needed that rook.', 58], bishop: ['There goes my bishop.', 81], knight: ['My knight!', 54],
  mate: ['Well played.', 120], win: ['Good game!', 65], draw: ['An even match.', 60], loss: ['You got me!', 55],
} as const;
export type KingVoice = keyof typeof performances;
export const kingVoices = Object.keys(performances) as KingVoice[];
export type KingCue = { clip: KingClip; line: string; voice?: KingVoice };

function cue(clip: KingClip, voice: KingVoice): KingCue {
  return { clip, voice, line: performances[voice][0] };
}

export function kingCue(
  moves: readonly MoveRecord[],
  player: PieceColor,
  result: GameResult | null,
): KingCue | null {
  if (result) {
    if (result.winner === 'draw') return cue('idle', 'draw');
    if (result.winner !== player) return cue('laugh', 'win');
    return result.reason === 'checkmate' ? cue('mate', 'mate') : cue('pawn', 'loss');
  }
  const last = moves.at(-1);
  if (!last) return player === 'b' ? cue('thinking', 'open') : null;
  if (last.color !== player) {
    // A quick reply should not cut short the reaction to the player's move.
    const previous = moves.at(-2);
    if (previous?.captured || previous?.isCheck) return null;
    if (last.isCheck) return cue('laugh', 'check');
    if (last.captured) return cue('laugh', 'take');
    return null;
  }
  if (last.isCheck) return cue('check', 'crown');
  if (last.captured) {
    if (moves.at(-3)?.captured) return cue('streak', 'streak');
    switch (last.captured) {
      case 'q': return cue('queen', 'queen');
      case 'r': return cue('rook', 'rook');
      case 'b': return cue('rook', 'bishop');
      case 'n': return cue('rook', 'knight');
      default: return cue('pawn', 'pawn');
    }
  }
  return cue('thinking', 'think');
}

// Keep the board responsive during blitz. Never queue commentary behind a move.
export function createKingCommentary() {
  let previous = -1;
  let lastSpoken = -Infinity;
  let busyUntil = -Infinity;
  const recent = new Map<KingVoice, number>();
  return (ply: number, voice: KingVoice | undefined, now: number): KingVoice | undefined => {
    const advancing = ply > previous;
    previous = ply;
    if (!advancing || !voice) return;
    const gap = voice === 'think' ? 5500 : 1550;
    const repeat = voice === 'think' ? 22000 : 6000;
    if (now < busyUntil || now - lastSpoken < gap || now - (recent.get(voice) ?? -Infinity) < repeat) return;
    recent.set(voice, now);
    lastSpoken = now;
    busyUntil = now + (performances[voice][1] - 5) * 1000 / 30;
    return voice;
  };
}
