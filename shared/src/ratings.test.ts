import { describe, expect, it } from 'vitest';
import { nextRatingTier, previewElo, ratingToTier } from './ratings.js';
import { DEFAULT_RATING } from './types.js';

describe('PvP ranks', () => {
  it('starts in Bronze I with room for losses and a visible next promotion', () => {
    expect(ratingToTier(DEFAULT_RATING)).toBe('BRONZE I');
    expect(nextRatingTier(DEFAULT_RATING)).toEqual({ min: 500, title: 'SILVER III' });
    expect(ratingToTier(380)).toBe('BRONZE II');
    expect(ratingToTier(0)).toBe('BRONZE III');
  });

  it('promotes at each division boundary and demotes one point below it', () => {
    const ranks = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND', 'MASTER'];
    const titles = ranks.flatMap((rank) => ['III', 'II', 'I'].map((level) => `${rank} ${level}`));
    titles.push('GRANDMASTER');
    for (let i = 1; i < titles.length; i++) {
      const min = 200 + 100 * i;
      expect(ratingToTier(min - 1)).toBe(titles[i - 1]);
      expect(nextRatingTier(min - 1)).toEqual({ min, title: titles[i] });
      expect(ratingToTier(min)).toBe(titles[i]);
    }
  });

  it('keeps Grandmaster as the highest rank', () => {
    expect(ratingToTier(2500)).toBe('GRANDMASTER');
    expect(nextRatingTier(2000)).toBeUndefined();
  });
});

describe('Rated match preview', () => {
  it('allows losses at and below the starting rating', () => {
    expect(previewElo(400, 400, 0)).toEqual({ win: 20, loss: -20 });
    expect(previewElo(380, 380, 1)).toEqual({ win: 20, loss: -20 });
  });

  it('limits losses at zero and just above it', () => {
    expect(previewElo(0, 0, 0)).toEqual({ win: 20, loss: 0 });
    expect(previewElo(5, 5, 1)).toEqual({ win: 20, loss: -5 });
  });

  it('uses the player’s current rating and calibration status', () => {
    expect(previewElo(1200, 1200, 15)).toEqual({ win: 12, loss: -12 });
    expect(previewElo(2000, 2000, 30)).toEqual({ win: 8, loss: -8 });
  });
});
