import { playerKey, type Owner } from './playerStorage';
import type { GameMode, GameResult, MoveRecord, PieceColor } from '@arcade-chess/shared';

export interface ArchivedMatch {
  id: string;
  whiteName: string;
  blackName: string;
  playerColor: PieceColor;
  mode: GameMode;
  rated?: boolean;
  opening?: string | null;
  eco?: string | null;
  result: GameResult;
  moves: MoveRecord[];
  finishedAt: number;
}

const ARCHIVE_KEY = 'arcade-chess:match-archive:v1';
const MAX_ARCHIVED = 20;

export function loadArchivedMatches(owner: Owner): ArchivedMatch[] {
  try {
    const raw = window.localStorage.getItem(playerKey(ARCHIVE_KEY, owner));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ArchivedMatch[]) : [];
  } catch {
    return [];
  }
}

export function saveArchivedMatch(entry: ArchivedMatch, owner: Owner): void {
  try {
    const existing = loadArchivedMatches(owner).filter((m) => m.id !== entry.id);
    const next = [entry, ...existing].slice(0, MAX_ARCHIVED);
    window.localStorage.setItem(playerKey(ARCHIVE_KEY, owner), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function findArchivedMatch(params: {
  whiteName: string;
  blackName: string;
  plyCount: number;
  finishedAt: number;
}, owner: Owner): ArchivedMatch | null {
  const list = loadArchivedMatches(owner);
  return (
    list.find(
      (m) =>
        m.whiteName === params.whiteName &&
        m.blackName === params.blackName &&
        m.moves.length === params.plyCount &&
        Math.abs(m.finishedAt - params.finishedAt) < 120_000,
    ) ?? null
  );
}
