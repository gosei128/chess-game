import type { UserPreferences } from '@arcade-chess/shared';

const STORAGE_KEY = 'arcade-chess:preferences:v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  nickname: 'Sam',
  champion: 4,
  pieceSet: 'cburnett',
  soundEnabled: true,
  reducedFx: false,
  autoFlipSolo: false,
};

export function loadPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      champion: [1, 2, 3, 4, 5, 6].includes(parsed.champion ?? 0) ? parsed.champion : 4,
      nickname:
        typeof parsed.nickname === 'string' && parsed.nickname.trim().length > 0
          ? parsed.nickname.slice(0, 18)
          : DEFAULT_PREFERENCES.nickname,
      pieceSet:
        typeof parsed.pieceSet === 'string' ? parsed.pieceSet : DEFAULT_PREFERENCES.pieceSet,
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
