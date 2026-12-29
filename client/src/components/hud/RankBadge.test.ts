import { existsSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PVP_TIERS } from '@arcade-chess/shared';
import { InlineRank, RankHallOfFame } from './RankBadge';

describe('King’s Mint', () => {
  it('renders the matching coin and division for every PvP tier', () => {
    const coins = new Set<string>();
    for (const { min, title } of PVP_TIERS) {
      const markup = renderToStaticMarkup(createElement(InlineRank, { rating: min }));
      const file = `/assets/kings-mint/${title.replace(/ I+$/, '').toLowerCase()}.webp`;
      expect(markup).toContain(title);
      expect(markup).toContain(`src="${file}"`);
      expect(existsSync('public' + file)).toBe(true);
      coins.add(file);
    }
    expect(coins.size).toBe(7);
  });

  it('renders all 7 ascension pillars, lock distances, and divisions in RankHallOfFame', () => {
    const markup = renderToStaticMarkup(
      createElement(RankHallOfFame, { rating: 1200, onClose: () => {} }),
    );
    expect(markup).toContain('Hall of Ranks');
    expect(markup).toContain('PLATINUM II');
    expect(markup).toContain('+200'); // Diamond distance from 1200
    expect(markup).toContain('+800'); // Grandmaster distance from 1200
    expect(markup).toContain('4 / 7');
  });
});
