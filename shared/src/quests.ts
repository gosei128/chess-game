export type QuestId =
  | 'castle-early'
  | 'knight-fork'
  | 'piece-hunter'
  | 'arena-victor'
  | 'daily-puzzle';

export interface QuestDef {
  id: QuestId;
  title: string;
  desc: string;
  target: number;
  xp: number;
  diamonds: number;
}

export const QUEST_DEFS: readonly QuestDef[] = [
  {
    id: 'castle-early',
    title: 'Castle early',
    desc: 'Castle your King within your first ten moves.',
    target: 1,
    xp: 75,
    diamonds: 60,
  },
  {
    id: 'knight-fork',
    title: 'Knight fork',
    desc: 'Fork two non-pawn pieces with a Knight.',
    target: 1,
    xp: 100,
    diamonds: 85,
  },
  {
    id: 'piece-hunter',
    title: 'Piece hunter',
    desc: 'Capture 10 opponent pieces across your matches.',
    target: 10,
    xp: 120,
    diamonds: 100,
  },
  {
    id: 'arena-victor',
    title: 'Arena victor',
    desc: 'Win 2 matches against King Simon or friends.',
    target: 2,
    xp: 150,
    diamonds: 145,
  },
  {
    id: 'daily-puzzle',
    title: "Tactician's eye",
    desc: 'Solve a Daily Tactical Puzzle from the Puzzles page.',
    target: 1,
    xp: 90,
    diamonds: 90,
  },
];

export function getTodayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}
