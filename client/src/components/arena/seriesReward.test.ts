import { describe, expect, it } from 'vitest';
import { seriesReward } from './seriesReward';

describe('best-of-three king rewards', () => {
  it('keeps the first point off the scoreboard until impact', () => {
    const score: [number, number] = [1, 0];
    expect(seriesReward(true, 'w', 'w', score)).toEqual({
      side: 'player', slot: 1, before: [0, 0],
    });
    expect(score).toEqual([1, 0]);
  });

  it('targets the same player after a color swap and handles a deciding round', () => {
    expect(seriesReward(true, 'b', 'b', [2, 0])).toEqual({
      side: 'player', slot: 2, before: [1, 0],
    });
    expect(seriesReward(true, 'b', 'w', [1, 2])).toEqual({
      side: 'rival', slot: 2, before: [1, 1],
    });
  });

  it('never awards a king for a draw, single game or missing point', () => {
    expect(seriesReward(true, 'draw', 'w', [1, 1])).toBeNull();
    expect(seriesReward(false, 'b', 'b', [1, 0])).toBeNull();
    expect(seriesReward(true, undefined, 'w', [1, 0])).toBeNull();
    expect(seriesReward(true, 'b', 'w', [1, 0])).toBeNull();
  });
});
