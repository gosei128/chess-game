import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { PVP_TIERS, ratingToTier } from '@arcade-chess/shared';
import { Dialog } from './NavOverlays';

// All three divisions of a rank share its King's Mint coin.
function rankName(tier: string) {
  return tier.split(' ')[0].toLowerCase();
}

const ranks = PVP_TIERS.filter((tier, i) =>
  i === 0 || rankName(tier.title) !== rankName(PVP_TIERS[i - 1].title),
);

export function rankCoinUrl(rating: number) {
  return `/assets/kings-mint/${rankName(ratingToTier(rating))}.webp`;
}

export function RankBadge({ rating, size = 24 }: { rating: number; size?: number }) {
  return (
    <img
      className="rank-coin"
      src={rankCoinUrl(rating)}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}

export function InlineRank({ rating }: { rating: number }) {
  return (
    <span className="inline-rank">
      <RankBadge rating={rating} size={22} />
      {ratingToTier(rating)}
    </span>
  );
}

export function RankPill({ rating }: { rating: number }) {
  const [open, setOpen] = useState(false);
  const tier = ratingToTier(rating);
  return (
    <>
      <button
        type="button"
        className="rank-pill"
        aria-haspopup="dialog"
        aria-label={`${tier} · View all rank badges`}
        onClick={() => setOpen(true)}
      >
        <RankBadge rating={rating} size={32} />
        {tier}
        <ChevronRight />
      </button>
      {open && (
        <Dialog title="Rank badges" onClose={() => setOpen(false)}>
          <ol className="rank-collection">
            {ranks.map(({ min, title }, i) => {
              const next = ranks[i + 1];
              const current = rankName(tier) === rankName(title);
              return (
                <li key={title} aria-current={current ? 'true' : undefined}>
                  <RankBadge rating={min} size={52} />
                  <div>
                    <b>{rankName(title)}</b>
                    {current && <small>You · {tier} · {rating} Elo</small>}
                  </div>
                  <span>{min.toLocaleString()}{next ? '–' + (next.min - 1).toLocaleString() : '+'} Elo</span>
                </li>
              );
            })}
          </ol>
        </Dialog>
      )}
    </>
  );
}
