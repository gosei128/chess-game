import { playerKey, type Owner } from './playerStorage';
import type { BoardThemeId, PennantFrameId, TrailFxId } from '@arcade-chess/shared';

export type ShopCategory = 'boards' | 'trails' | 'frames';

export interface ShopItem {
  id: string;
  category: ShopCategory;
  value: BoardThemeId | TrailFxId | PennantFrameId;
  name: string;
  desc: string;
  price: number;
  currency: 'diamonds';
  swatch: [string, string, string];
}

export const SHOP_CATALOG: readonly ShopItem[] = [
  // Board Themes
  {
    id: 'board-ivory',
    category: 'boards',
    value: 'ivory',
    name: 'Grandmaster Ivory',
    desc: 'Cream and walnut squares with a solid timber rim.',
    price: 0,
    currency: 'diamonds',
    swatch: ['#F5EBD6', '#B67D4B', '#7D512D'],
  },
  {
    id: 'board-emerald',
    category: 'boards',
    value: 'emerald',
    name: 'Tournament Emerald',
    desc: 'Warm timber frame with classic cream and jade squares.',
    price: 0,
    currency: 'diamonds',
    swatch: ['#F5EBD6', '#609888', '#7D512D'],
  },
  {
    id: 'board-midnight',
    category: 'boards',
    value: 'midnight',
    name: 'Royal Midnight',
    desc: 'Moonlit frost squares framed in brushed indigo steel.',
    price: 350,
    currency: 'diamonds',
    swatch: ['#dce8ff', '#4b68ab', '#2C4887'],
  },
  {
    id: 'board-sandstone',
    category: 'boards',
    value: 'sandstone',
    name: 'Sandstone Gold',
    desc: 'Warm alabaster & terracotta bronze squares in gilded walnut.',
    price: 450,
    currency: 'diamonds',
    swatch: ['#fff4dc', '#b87644', '#9E6231'],
  },
  {
    id: 'board-obsidian',
    category: 'boards',
    value: 'obsidian',
    name: 'Obsidian Crown',
    desc: 'Pearl quartz & deep obsidian squares with dark royal gold trim.',
    price: 140,
    currency: 'diamonds',
    swatch: ['#ebe6f2', '#494266', '#36314D'],
  },

  // Dash Trail FX
  {
    id: 'trail-cloud',
    category: 'trails',
    value: 'cloud',
    name: 'Cloud Poof',
    desc: 'Chunky cel-outlined cream smoke plumes and bouncy hop.',
    price: 0,
    currency: 'diamonds',
    swatch: ['#fff8ea', '#7c91c4', '#ffd565'],
  },
  {
    id: 'trail-gold',
    category: 'trails',
    value: 'gold',
    name: 'Solar Sparks',
    desc: 'Radiant golden cartoon clouds with amber landing shockwaves.',
    price: 400,
    currency: 'diamonds',
    swatch: ['#ffe985', '#bb651a', '#ffad1f'],
  },
  {
    id: 'trail-frost',
    category: 'trails',
    value: 'frost',
    name: 'Frost Mist',
    desc: 'Icy glacier smoke clouds with crisp sapphire crystal outlines.',
    price: 120,
    currency: 'diamonds',
    swatch: ['#ddf8ff', '#2b7ed4', '#8ce3ff'],
  },

  // Pennant Frames
  {
    id: 'frame-classic',
    category: 'frames',
    value: 'classic',
    name: 'Royal Cloth',
    desc: 'Stitched arcade pennant with classic brass rod.',
    price: 0,
    currency: 'diamonds',
    swatch: ['#307cef', '#87cdff', '#fdb33d'],
  },
  {
    id: 'frame-champion',
    category: 'frames',
    value: 'champion',
    name: 'Champion Gold Trim',
    desc: 'Gilded golden crest border and radiant crown finial on your pennant.',
    price: 180,
    currency: 'diamonds',
    swatch: ['#ffea7a', '#ffad1f', '#9e4b08'],
  },
];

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
    desc: 'Attack two enemy pieces with a single Knight move.',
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

export interface ProgressionState {
  ownedIds: string[];
  questDate: string;
  questProgress: Record<QuestId, number>;
  claimedQuests: QuestId[];
  totalWins: number;
  solvedPuzzles: string[];
  puzzleStreak: number;
}

const PROGRESSION_KEY = 'chess-arcade:progression:v1';

const DEFAULT_OWNED = ['board-ivory', 'board-emerald', 'trail-cloud', 'frame-classic'];

export function getTodayKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const FRESH_QUEST_PROGRESS: Record<QuestId, number> = {
  'castle-early': 0,
  'knight-fork': 0,
  'piece-hunter': 0,
  'arena-victor': 0,
  'daily-puzzle': 0,
};

export const DEFAULT_PROGRESSION: ProgressionState = {
  ownedIds: [...DEFAULT_OWNED],
  questDate: getTodayKey(),
  questProgress: { ...FRESH_QUEST_PROGRESS },
  claimedQuests: [],
  totalWins: 81,
  solvedPuzzles: [],
  puzzleStreak: 0,
};

export function applyDailyReset(
  state: ProgressionState,
  todayKey: string = getTodayKey(),
): ProgressionState {
  if (state.questDate === todayKey) return state;
  return {
    ...state,
    questDate: todayKey,
    questProgress: { ...FRESH_QUEST_PROGRESS },
    claimedQuests: [],
  };
}

export function loadProgression(owner: Owner = null): ProgressionState {
  const today = getTodayKey();
  try {
    const raw = window.localStorage.getItem(playerKey(PROGRESSION_KEY, owner));
    if (!raw) {
      return {
        ...DEFAULT_PROGRESSION,
        questDate: today,
        questProgress: { ...FRESH_QUEST_PROGRESS },
      };
    }
    const parsed = JSON.parse(raw) as Partial<ProgressionState>;
    const ownedSet = new Set([
      ...DEFAULT_OWNED,
      ...(Array.isArray(parsed.ownedIds) ? parsed.ownedIds : []),
    ]);
    const hydrated: ProgressionState = {
      ownedIds: Array.from(ownedSet),
      questDate: typeof parsed.questDate === 'string' ? parsed.questDate : today,
      questProgress: {
        ...FRESH_QUEST_PROGRESS,
        ...(parsed.questProgress ?? {}),
      },
      claimedQuests: Array.isArray(parsed.claimedQuests) ? parsed.claimedQuests : [],
      totalWins: typeof parsed.totalWins === 'number' ? parsed.totalWins : DEFAULT_PROGRESSION.totalWins,
      solvedPuzzles: Array.isArray(parsed.solvedPuzzles) ? parsed.solvedPuzzles : [],
      puzzleStreak: typeof parsed.puzzleStreak === 'number' ? parsed.puzzleStreak : 0,
    };
    return applyDailyReset(hydrated, today);
  } catch {
    return {
      ...DEFAULT_PROGRESSION,
      questDate: today,
      questProgress: { ...FRESH_QUEST_PROGRESS },
    };
  }
}

export function saveProgression(state: ProgressionState, owner: Owner = null): void {
  try {
    window.localStorage.setItem(playerKey(PROGRESSION_KEY, owner), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function advanceQuest(
  state: ProgressionState,
  id: QuestId,
  delta = 1,
): ProgressionState {
  const def = QUEST_DEFS.find((q) => q.id === id);
  if (!def) return state;
  const current = state.questProgress[id] ?? 0;
  const next = Math.min(def.target, current + delta);
  if (next === current) return state;
  return {
    ...state,
    questProgress: {
      ...state.questProgress,
      [id]: next,
    },
  };
}
