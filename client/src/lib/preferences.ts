import type {
  BoardThemeId,
  PennantFrameId,
  TrailFxId,
  UserPreferences,
} from '@arcade-chess/shared';

const STORAGE_KEY = 'arcade-chess:preferences:v3';
const VALID_THEMES: readonly BoardThemeId[] = ['emerald', 'midnight', 'sandstone', 'obsidian'];
const VALID_TRAILS: readonly TrailFxId[] = ['cloud', 'gold', 'frost'];
const VALID_FRAMES: readonly PennantFrameId[] = ['classic', 'champion'];

export const PIECE_SETS = [
  { id: 'porcelain', label: 'Porcelain' },
  { id: 'arcade', label: 'Arcade Ceramic' },
  { id: 'cburnett', label: 'Classic Outline' },
] as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  nickname: 'Sam',
  champion: 4,
  pieceSet: 'porcelain',
  boardTheme: 'emerald',
  trailFx: 'cloud',
  pennantFrame: 'classic',
  soundEnabled: true,
  reducedFx: false,
  autoFlipSolo: false,
};

export function loadPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    // Adopt the new artwork once, keeping the rest of the saved profile intact.
    const source =
      raw ??
      window.localStorage.getItem('arcade-chess:preferences:v2') ??
      window.localStorage.getItem('arcade-chess:preferences:v1');
    if (!source) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(source) as Partial<UserPreferences>;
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
        : 'emerald',
      trailFx: VALID_TRAILS.includes(parsed.trailFx as TrailFxId)
        ? (parsed.trailFx as TrailFxId)
        : 'cloud',
      pennantFrame: VALID_FRAMES.includes(parsed.pennantFrame as PennantFrameId)
        ? (parsed.pennantFrame as PennantFrameId)
        : 'classic',
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_PREFERENCES.soundEnabled,
      reducedFx:
        typeof parsed.reducedFx === 'boolean' ? parsed.reducedFx : DEFAULT_PREFERENCES.reducedFx,
      autoFlipSolo:
        typeof parsed.autoFlipSolo === 'boolean'
          ? parsed.autoFlipSolo
          : DEFAULT_PREFERENCES.autoFlipSolo,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
