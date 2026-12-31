import { playerKey, type Owner } from './playerStorage';
import type {
  BoardThemeId,
  CursorStyleId,
  PennantFrameId,
  TrailFxId,
  UserPreferences,
} from '@arcade-chess/shared';

const STORAGE_KEY = 'arcade-chess:preferences:v3';
const VALID_THEMES: readonly BoardThemeId[] = ['ivory', 'emerald', 'midnight', 'sandstone', 'obsidian'];
const VALID_TRAILS: readonly TrailFxId[] = ['cloud', 'gold', 'frost'];
const VALID_FRAMES: readonly PennantFrameId[] = ['classic', 'champion'];
const VALID_CURSORS: readonly CursorStyleId[] = [
  'arcade-glove',
  'royal-gauntlet',
  'ink-quill',
  'star-wand',
  'system',
];

export interface CursorStyleMeta {
  id: CursorStyleId;
  label: string;
  desc: string;
  previews?: readonly [string, string, string];
}

export const CURSOR_STYLES: readonly CursorStyleMeta[] = [
  {
    id: 'arcade-glove',
    label: 'Cartoon Glove',
    desc: 'Classic retro rubber-hose white arcade glove with 4-way grab palm.',
    previews: [
      '/cursors/arcade-glove/default.svg',
      '/cursors/arcade-glove/pointer.svg',
      '/cursors/arcade-glove/grab.svg',
    ],
  },
  {
    id: 'royal-gauntlet',
    label: 'Crown Gauntlet',
    desc: 'Gilded royal knight armor glove with sapphire crest trim.',
    previews: [
      '/cursors/royal-gauntlet/default.svg',
      '/cursors/royal-gauntlet/pointer.svg',
      '/cursors/royal-gauntlet/grab.svg',
    ],
  },
  {
    id: 'ink-quill',
    label: 'Classic Ink',
    desc: 'Vintage fountain nib pointer with spinning black-ink crosshair & ink bursts.',
    previews: [
      '/cursors/ink-quill/default.svg',
      '/cursors/ink-quill/pointer.svg',
      '/cursors/ink-quill/grab.svg',
    ],
  },
  {
    id: 'star-wand',
    label: 'Crown Wand',
    desc: 'Animated golden arcade star wand leaving twinkling stardust trails.',
    previews: [
      '/cursors/star-wand/default.svg',
      '/cursors/star-wand/pointer.svg',
      '/cursors/star-wand/grab.svg',
    ],
  },
  {
    id: 'system',
    label: 'System Default',
    desc: 'Use your operating system’s standard mouse cursor.',
  },
];

export const PIECE_SETS = [
  { id: 'porcelain', label: 'Porcelain' },
  { id: 'arcade', label: 'Arcade Ceramic' },
  { id: 'cburnett', label: 'Classic Outline' },
] as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  nickname: 'Sam',
  champion: 4,
  pieceSet: 'porcelain',
  boardTheme: 'ivory',
  trailFx: 'cloud',
  pennantFrame: 'classic',
  cursorStyle: 'system',
  soundEnabled: true,
  volume: 0.75,
  reducedFx: false,
  liveEngineGrading: false,
  autoFlipSolo: false,
};

export function loadPreferences(owner: Owner = null): UserPreferences {
  try {
    const raw = window.localStorage.getItem(playerKey(STORAGE_KEY, owner));
    const device = window.localStorage.getItem('arcade-chess:accessibility') ??
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem('arcade-chess:preferences:v2') ??
      window.localStorage.getItem('arcade-chess:preferences:v1');
    if (!raw && !device) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw ?? '{}') as Partial<UserPreferences>;
    if (device) {
      const { soundEnabled, volume, reducedFx } = JSON.parse(device);
      Object.assign(parsed, { soundEnabled, volume, reducedFx });
    }
    return {
      champion: [1, 2, 3, 4, 5, 6].includes(parsed.champion ?? 0) ? parsed.champion : 4,
      nickname:
        typeof parsed.nickname === 'string' && parsed.nickname.trim().length > 0
          ? parsed.nickname.slice(0, 18)
          : DEFAULT_PREFERENCES.nickname,
      pieceSet:
        (raw && PIECE_SETS.find((set) => set.id === parsed.pieceSet)?.id) ||
        DEFAULT_PREFERENCES.pieceSet,
      boardTheme: VALID_THEMES.includes(parsed.boardTheme as BoardThemeId)
        ? (parsed.boardTheme as BoardThemeId)
        : DEFAULT_PREFERENCES.boardTheme,
      trailFx: VALID_TRAILS.includes(parsed.trailFx as TrailFxId)
        ? (parsed.trailFx as TrailFxId)
        : 'cloud',
      pennantFrame: VALID_FRAMES.includes(parsed.pennantFrame as PennantFrameId)
        ? (parsed.pennantFrame as PennantFrameId)
        : 'classic',
      cursorStyle: VALID_CURSORS.includes(parsed.cursorStyle as CursorStyleId)
        ? (parsed.cursorStyle as CursorStyleId)
        : 'arcade-glove',
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_PREFERENCES.soundEnabled,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : 0.75,
      reducedFx:
        typeof parsed.reducedFx === 'boolean' ? parsed.reducedFx : DEFAULT_PREFERENCES.reducedFx,
      liveEngineGrading:
        typeof parsed.liveEngineGrading === 'boolean'
          ? parsed.liveEngineGrading
          : DEFAULT_PREFERENCES.liveEngineGrading,
      autoFlipSolo:
        typeof parsed.autoFlipSolo === 'boolean'
          ? parsed.autoFlipSolo
          : DEFAULT_PREFERENCES.autoFlipSolo,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences, owner: Owner = null): void {
  try {
    const { soundEnabled, volume, reducedFx } = prefs;
    window.localStorage.setItem('arcade-chess:accessibility', JSON.stringify({ soundEnabled, volume, reducedFx }));
    window.localStorage.setItem(playerKey(STORAGE_KEY, owner), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
