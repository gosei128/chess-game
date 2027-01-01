import { playerKey, type Owner } from './playerStorage';
import type { PieceColor, PieceType } from '@arcade-chess/shared';

import { OPENING_LESSONS, type OpeningLesson } from '@arcade-chess/shared';
export { OPENING_LESSONS, type LessonStep, type HandbookLesson, type OpeningLesson } from '@arcade-chess/shared';

const MASTERED_KEY = 'arcade-chess:mastered-openings:v1';
const EQUIPPED_OPENING_KEY = 'arcade-chess:equipped-opening:v1';

export function getOpeningById(id: string | null | undefined): OpeningLesson | null {
  if (!id) return null;
  return OPENING_LESSONS.find((o) => o.id === id) ?? null;
}

export function loadEquippedOpeningId(owner: Owner): string | null {
  try {
    const raw = window.localStorage.getItem(playerKey(EQUIPPED_OPENING_KEY, owner));
    if (!raw) return null;
    return OPENING_LESSONS.some((o) => o.id === raw) ? raw : null;
  } catch {
    return null;
  }
}

const PIECE_WORD: Record<PieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

/**
 * Turns a chess.js move into spoken notation dictation so players learn both
 * SAN (e.g. "Nc6", "Bxf7+") and square coordinates without board arrows.
 */
export function describeMoveNotation(move: {
  san: string;
  piece: PieceType;
  to: string;
  captured?: string;
}): string {
  if (move.san.startsWith('O-O-O')) return 'Castle queenside';
  if (move.san.startsWith('O-O')) return 'Castle kingside';
  const pieceWord = PIECE_WORD[move.piece];
  const action = move.captured ? 'takes' : 'to';
  const suffix = move.san.endsWith('#')
    ? ' — checkmate!'
    : move.san.endsWith('+')
      ? ' (check)'
      : '';
  return `${pieceWord} ${action} ${move.to}${suffix}`;
}

export function saveEquippedOpeningId(id: string | null, owner: Owner): void {
  try {
    if (!id) window.localStorage.removeItem(playerKey(EQUIPPED_OPENING_KEY, owner));
    else window.localStorage.setItem(playerKey(EQUIPPED_OPENING_KEY, owner), id);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMasteredOpenings(owner: Owner): string[] {
  try {
    const raw = window.localStorage.getItem(playerKey(MASTERED_KEY, owner));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveMasteredOpenings(ids: string[], owner: Owner): void {
  try {
    window.localStorage.setItem(playerKey(MASTERED_KEY, owner), JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage quota errors
  }
}
