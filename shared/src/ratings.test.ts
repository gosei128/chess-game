import { describe, expect, it } from 'vitest';
import { previewElo } from './ratings.js';

describe('Rated match preview', () => {
  it('limits losses at the floor and just above it', () => {
    expect(previewElo(400, 400, 0)).toEqual({ win: 20, loss: 0 });
    expect(previewElo(405, 405, 1)).toEqual({ win: 20, loss: -5 });
  });

  it('uses the player’s current rating and calibration status', () => {
    expect(previewElo(1200, 1200, 15)).toEqual({ win: 12, loss: -12 });
    expect(previewElo(2000, 2000, 30)).toEqual({ win: 8, loss: -8 });
  });
});
