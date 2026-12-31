import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Crown, Lock, Star, X } from 'lucide-react';
import { nextRatingTier, PVP_TIERS, ratingToTier } from '@arcade-chess/shared';
import { Dialog } from './NavOverlays';
import './RankHallOfFame.css';

// All three divisions of a rank share its King's Mint coin.
function rankName(tier: string) {
  return tier.split(' ')[0].toLowerCase();
}

interface RankGroup {
  key: string;
  label: string;
  min: number;
  max: number | null;
  color: string;
  pillarHeight: number;
  coinSize: number;
  divisions: Array<{ title: string; code: string; min: number }>;
}

const RANK_STYLE: Record<string, { color: string; pillarHeight: number; coinSize: number }> = {
  bronze: { color: '#d9874c', pillarHeight: 156, coinSize: 52 },
  silver: { color: '#cbd8ee', pillarHeight: 168, coinSize: 54 },
  gold: { color: '#ffd565', pillarHeight: 180, coinSize: 56 },
  platinum: { color: '#46e59a', pillarHeight: 194, coinSize: 60 },
  diamond: { color: '#4ec4ff', pillarHeight: 208, coinSize: 62 },
  master: { color: '#c66bff', pillarHeight: 222, coinSize: 66 },
  grandmaster: { color: '#ff566a', pillarHeight: 238, coinSize: 72 },
};

const RANK_GROUPS: RankGroup[] = (() => {
  const groups: RankGroup[] = [];
  for (const tier of PVP_TIERS) {
    const key = rankName(tier.title);
    const parts = tier.title.split(' ');
    const code = parts[1] ?? 'GM';
    let group = groups.find((g) => g.key === key);
    if (!group) {
      const style = RANK_STYLE[key] ?? { color: '#ffd565', pillarHeight: 170, coinSize: 56 };
      group = {
        key,
        label: key.charAt(0).toUpperCase() + key.slice(1),
        min: tier.min,
        max: null,
        color: style.color,
        pillarHeight: style.pillarHeight,
        coinSize: style.coinSize,
        divisions: [],
      };
      groups.push(group);
    }
    group.divisions.push({ title: tier.title, code, min: tier.min });
  }
  for (let i = 0; i < groups.length - 1; i++) {
    groups[i].max = groups[i + 1].min - 1;
  }
  return groups;
})();

export function rankCoinUrl(rating: number) {
  return `/assets/kings-mint/${rankName(ratingToTier(rating))}.webp`;
}

export function rankAccentColor(rating: number) {
  const key = rankName(ratingToTier(rating));
  return RANK_STYLE[key]?.color ?? '#ffd565';
}

export const RankBadge = memo(function RankBadge({ rating, size = 24 }: { rating: number; size?: number }) {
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
});

export const InlineRank = memo(function InlineRank({ rating }: { rating: number }) {
  return (
    <span className="inline-rank">
      <RankBadge rating={rating} size={22} />
      {ratingToTier(rating)}
    </span>
  );
});

export function RankHallOfFame({
  rating,
  onClose,
}: {
  rating: number;
  onClose: () => void;
}) {
  const currentTier = ratingToTier(rating);
  const currentKey = rankName(currentTier);
  const [selectedKey, setSelectedKey] = useState<string>(currentKey);
  const selectedPillar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    selectedPillar.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedKey]);

  const currentGroup = useMemo(
    () => RANK_GROUPS.find((g) => g.key === currentKey) ?? RANK_GROUPS[0],
    [currentKey],
  );
  const inspected = useMemo(
    () => RANK_GROUPS.find((g) => g.key === selectedKey) ?? currentGroup,
    [selectedKey, currentGroup],
  );

  const nextDivision = nextRatingTier(rating);
  const gmMin = RANK_GROUPS[RANK_GROUPS.length - 1].min;
  const gmRemaining = Math.max(0, gmMin - rating);
  const ladderPct = Math.min(100, Math.max(4, Math.round((rating / gmMin) * 100)));
  const claimedCount = RANK_GROUPS.filter((g) => rating >= g.min).length;

  const inspectedUnlocked = rating >= inspected.min;
  const inspectedIsCurrent = inspected.key === currentKey;
  const inspectedEloNeeded = Math.max(0, inspected.min - rating);

  return (
    <Dialog title="Hall of Ranks" onClose={onClose} hideHeader className="dialog-hof">
      <div className="hof-corridor-shell">
        {/* Header */}
        <header className="hof-header">
          <div className="hof-title-group">
            <h2><Crown aria-hidden="true" /> Hall of Ranks</h2>
          </div>
          <div className="hof-header-right">
            <span
              className="hof-you-pill"
              style={{ '--rank-c': currentGroup.color } as React.CSSProperties}
            >
              <RankBadge rating={rating} size={26} />
              <span>{currentTier}</span>
              <small>{rating.toLocaleString()} Elo</small>
            </span>
            <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
              <X />
            </button>
          </div>
        </header>

        {/* 7 Ascending Trophy Pillars */}
        <ol className="hof-corridor" aria-label="Rank ascension pillars">
          {RANK_GROUPS.map((group) => {
            const isCurrent = group.key === currentKey;
            const isApex = group.key === 'grandmaster';
            const isLocked = rating < group.min;
            const isSelected = group.key === inspected.key;
            const eloAway = Math.max(0, group.min - rating);
            return (
              <li key={group.key}>
                <button
                  type="button"
                  className={
                    'hof-pillar' +
                    (isCurrent ? ' current' : '') +
                    (isApex ? ' apex' : '') +
                    (isLocked ? ' locked' : '') +
                    (isSelected ? ' selected' : '')
                  }
                  style={
                    {
                      '--rank-c': group.color,
                      '--pillar-h': `${group.pillarHeight}px`,
                    } as React.CSSProperties
                  }
                  aria-pressed={isSelected}
                  ref={isSelected ? selectedPillar : null}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => setSelectedKey(group.key)}
                >
                  {isCurrent ? (
                    <span className="hof-pillar-badge you">
                      <Star /> You
                    </span>
                  ) : isLocked ? (
                    <span className={'hof-pillar-badge ' + (isApex ? 'apex-locked' : 'locked')}>
                      {isApex ? <Crown /> : <Lock />} +{eloAway.toLocaleString()}
                    </span>
                  ) : (
                    <span className="hof-pillar-badge claimed">
                      <Check /> Claimed
                    </span>
                  )}

                  <span className="hof-coin-wrap">
                    <RankBadge rating={group.min} size={group.coinSize} />
                  </span>
                  <span className="hof-plinth" aria-hidden="true" />
                  <span className="hof-pillar-name">{group.label}</span>
                  <span className="hof-pillar-elo">
                    {group.min.toLocaleString()}
                    {group.max !== null ? `–${group.max.toLocaleString()}` : '+'}
                  </span>
                  <span className="hof-pips" aria-hidden="true">
                    {isApex ? (
                      <i className={'apex-bar' + (!isLocked ? ' on' : '')} />
                    ) : (
                      group.divisions.map((div) => (
                        <i key={div.title} className={rating >= div.min ? 'on' : ''} />
                      ))
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Clickable Division Inspector Plaque */}
        <section
          className="hof-inspector"
          style={{ '--rank-c': inspected.color } as React.CSSProperties}
          aria-label={`${inspected.label} divisions`}
        >
          <div className="hof-inspector-left">
            <RankBadge rating={inspected.min} size={42} />
            <div className="hof-inspector-copy">
              <strong>
                {inspected.label}
                <span
                  className={
                    'hof-inspector-status ' +
                    (inspectedIsCurrent ? 'you' : inspectedUnlocked ? 'claimed' : 'locked')
                  }
                >
                  {inspectedIsCurrent
                    ? `Current · ${currentTier}`
                    : inspectedUnlocked
                      ? 'Tier Claimed'
                      : `${inspectedEloNeeded.toLocaleString()} Elo to unlock`}
                </span>
              </strong>
              <small>
                {inspected.min.toLocaleString()}
                {inspected.max !== null ? `–${inspected.max.toLocaleString()}` : '+'} Elo ·{' '}
                {inspected.divisions.length === 1
                  ? 'Apex Immortal Crown'
                  : `${inspected.divisions.length} divisions (click any pillar to inspect)`}
              </small>
            </div>
          </div>

          <div className="hof-div-chips">
            {inspected.divisions.map((div) => {
              const isNow = div.title === currentTier;
              const isDone = rating >= div.min;
              return (
                <span
                  key={div.title}
                  className={'hof-div-chip' + (isNow ? ' now' : isDone ? ' done' : '')}
                >
                  {isNow ? <Star /> : isDone ? <Check /> : <Lock />}
                  <span>
                    {div.code} · {div.min.toLocaleString()}
                    {inspected.key === 'grandmaster' ? '+' : ''}
                  </span>
                </span>
              );
            })}
          </div>
        </section>

        {/* Full Grandmaster Journey Progress Footer */}
        <div className="hof-journey">
          <div className="hof-journey-labels">
            <span>
              {nextDivision ? (
                <>
                  Next milestone: <b>{nextDivision.title}</b> (
                  {(nextDivision.min - rating).toLocaleString()} Elo to go)
                </>
              ) : (
                <>
                  <b>Grandmaster Apex Reached!</b> You stand atop the Hall of Fame.
                </>
              )}
            </span>
            <span>
              <b>{claimedCount} / {RANK_GROUPS.length}</b> tiers ·{' '}
              {gmRemaining > 0
                ? `${gmRemaining.toLocaleString()} Elo to Grandmaster`
                : '2,000+ Immortal'}
            </span>
          </div>
          <div className="hof-journey-track" role="progressbar" aria-valuenow={ladderPct} aria-valuemin={0} aria-valuemax={100}>
            <div className="hof-journey-fill" style={{ width: `${ladderPct}%` }} />
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export const RankPill = memo(function RankPill({ rating }: { rating: number }) {
  const [open, setOpen] = useState(false);
  const tier = ratingToTier(rating);
  return (
    <>
      <button
        type="button"
        className="rank-pill"
        aria-haspopup="dialog"
        aria-label={`${tier} · Open Hall of Ranks`}
        onClick={() => setOpen(true)}
      >
        <RankBadge rating={rating} size={32} />
        {tier}
        <ChevronRight />
      </button>
      {open && <RankHallOfFame rating={rating} onClose={() => setOpen(false)} />}
    </>
  );
});
