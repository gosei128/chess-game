import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from './preferences';
import { DEFAULT_PROGRESSION, loadProgression, saveProgression, SHOP_CATALOG } from './progression';

describe('Grandmaster Ivory board', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is available to a new player without a purchase', () => {
    const theme = SHOP_CATALOG.find((item) => item.value === DEFAULT_PREFERENCES.boardTheme);
    expect(theme).toMatchObject({ id: 'board-ivory', category: 'boards', price: 0 });
    expect(DEFAULT_PROGRESSION.ownedIds).toContain('board-ivory');
  });

  it.each(['emerald', 'midnight', 'sandstone', 'obsidian'] as const)(
    'keeps the saved %s board and grants Ivory to returning players',
    (boardTheme) => {
      const storage = new Map<string, string>();
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (key: string) => storage.get(key) ?? null,
          setItem: (key: string, value: string) => storage.set(key, value),
        },
      });
      savePreferences({ ...DEFAULT_PREFERENCES, boardTheme });
      const ownedIds = ['board-emerald', 'board-' + boardTheme, 'trail-gold'];
      saveProgression({ ...DEFAULT_PROGRESSION, ownedIds });
      expect(loadPreferences().boardTheme).toBe(boardTheme);
      expect(loadProgression().ownedIds).toEqual(expect.arrayContaining([...ownedIds, 'board-ivory']));
    },
  );
});
