import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadArcadeProfile, saveArcadeProfile } from './arcadeState';
import { QUEST_DEFS, SHOP_CATALOG } from './progression';

describe('diamond wallet', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('merges saved coins and gems exactly once and preserves the win streak', () => {
    let saved = JSON.stringify({ coins: 750, gems: 125, winStreak: 4 });
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => saved,
        setItem: (_key: string, value: string) => { saved = value; },
      },
    });
    const migrated = loadArcadeProfile();
    expect(migrated).toMatchObject({ diamonds: 875, winStreak: 4, botWinStreak: 0 });
    saveArcadeProfile(migrated);
    expect(JSON.parse(saved)).not.toHaveProperty('coins');
    expect(JSON.parse(saved)).not.toHaveProperty('gems');
    expect(loadArcadeProfile()).toEqual(migrated);
  });

  it('uses one currency for every cosmetic and preserves combined quest rewards', () => {
    expect(SHOP_CATALOG.every((item) => item.currency === 'diamonds')).toBe(true);
    expect(QUEST_DEFS.find((q) => q.id === 'arena-victor')?.diamonds).toBe(145);
    expect(QUEST_DEFS.find((q) => q.id === 'daily-puzzle')?.diamonds).toBe(90);
  });
});
