import { describe, expect, it } from 'vitest';
import { rankPromotion } from './rankPromotion';

const room = {
  code: 'ABCDEF',
  matchId: 3,
  rated: true,
  ratings: [498, 501],
  ratingDeltas: [-12, 12] as [number, number],
};

describe('rank promotions', () => {
  it('uses the local seat’s confirmed ratings after a tier change', () => {
    expect(rankPromotion(room, 1, false, true)).toEqual({ id: 'ABCDEF:3:1', before: 489, after: 501 });
    expect(rankPromotion(room, 0, false, true)).toBeNull();
  });

  it('includes divisions and Grandmaster, including the exact threshold', () => {
    for (const after of [400, 2000]) {
      expect(rankPromotion({ ...room, ratings: [498, after] }, 1, false, true)?.after).toBe(after);
    }
  });

  it('waits for a completed series and an applied Elo change', () => {
    expect(rankPromotion(room, 1, false, false)).toBeNull();
    expect(rankPromotion({ ...room, ratingDeltas: null }, 1, false, true)).toBeNull();
    expect(rankPromotion({ ...room, ratings: undefined }, 1, false, true)).toBeNull();
  });

  it('ignores spectators, normal games and gains within a division', () => {
    expect(rankPromotion(room, 1, true, true)).toBeNull();
    expect(rankPromotion({ ...room, rated: false }, 1, false, true)).toBeNull();
    expect(rankPromotion({ ...room, ratings: [498, 540] }, 1, false, true)).toBeNull();
  });
});
