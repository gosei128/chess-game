import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Crown, Lock, Star, X } from 'lucide-react';
import { nextRatingTier, PVP_TIERS, ratingToTier } from '@arcade-chess/shared';
import { cn } from '../../lib/cn';
import { Dialog } from './NavOverlays';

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
    <Dialog
      title="Hall of Ranks"
      onClose={onClose}
      hideHeader
      className="!w-[min(calc(100%-24px),980px)] !max-h-[min(94dvh,660px)] !overflow-visible [&>.sheet]:!gap-0 [&>.sheet]:!bg-surface [&>.sheet]:!px-[18px] [&>.sheet]:!pt-[18px] [&>.sheet]:!pb-4"
    >
      <div className="grid gap-[13px]">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-[3px]">
            <h2 className="m-0 inline-flex items-center gap-2 font-display text-[26px] leading-[1.06] font-normal tracking-[0.01em] text-ink [&_svg]:size-6 [&_svg]:text-amber-lip">
              <Crown aria-hidden="true" /> Hall of Ranks
            </h2>
          </div>
          <div className="inline-flex items-center gap-2.5">
            <span className="inline-flex items-center gap-[7px] rounded-xl border-2 border-cobalt bg-cobalt-tint py-[5px] pr-[11px] pl-[7px] font-mono text-xs leading-none font-extrabold text-ink shadow-lip-cobalt-sm">
              <RankBadge rating={rating} size={26} />
              <span>{currentTier}</span>
              <small className="font-mono text-[11.5px] leading-none font-extrabold text-cobalt">
                {rating.toLocaleString()} Elo
              </small>
            </span>
            <button
              type="button"
              className="sheet-close size-9 min-h-9 shrink-0 p-0"
              onClick={onClose}
              aria-label="Close"
            >
              <X />
            </button>
          </div>
        </header>

        {/* 7 Ascending Trophy Pillars */}
        <ol
          className="m-0 grid list-none grid-cols-7 items-end gap-2 rounded-[18px] border-2 border-sand bg-surface-2 px-[11px] pt-5 pb-[11px] max-[780px]:grid-cols-4 max-[480px]:grid-cols-2"
          aria-label="Rank ascension pillars"
        >
          {RANK_GROUPS.map((group) => {
            const isCurrent = group.key === currentKey;
            const isApex = group.key === 'grandmaster';
            const isLocked = rating < group.min;
            const isSelected = group.key === inspected.key;
            const eloAway = Math.max(0, group.min - rating);
            return (
              <li key={group.key} className="flex min-w-0">
                <button
                  type="button"
                  className={cn(
                    'group relative flex w-full cursor-pointer flex-col items-center justify-end gap-1.5 overflow-visible rounded-t-[15px] rounded-b-[11px] border-2 !px-1.5 !pt-3.5 !pb-2.5 text-center text-ink transition-colors active:translate-y-1 active:shadow-none max-[780px]:!min-h-[132px]',
                    isApex
                      ? 'border-amber bg-amber-tint shadow-lip-amber hover:border-cobalt'
                      : isCurrent
                        ? 'border-cobalt bg-cobalt-tint shadow-lip-cobalt'
                        : 'border-sand bg-surface shadow-lip hover:border-cobalt hover:bg-[#FAF9F4]',
                    isSelected && 'outline-3 outline-offset-2 outline-cobalt',
                  )}
                  style={{ minHeight: `${group.pillarHeight}px` }}
                  aria-pressed={isSelected}
                  ref={isSelected ? selectedPillar : null}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => setSelectedKey(group.key)}
                >
                  {isCurrent ? (
                    <span className="absolute -top-[11px] left-1/2 z-[3] inline-flex -translate-x-1/2 items-center gap-[3px] rounded-full border-2 border-mint-lip bg-mint px-[7px] py-[3px] font-mono text-[9.5px] leading-none font-extrabold whitespace-nowrap text-white uppercase [&_svg]:size-2.5">
                      <Star /> You
                    </span>
                  ) : isLocked ? (
                    <span
                      className={cn(
                        'absolute -top-[11px] left-1/2 z-[3] inline-flex -translate-x-1/2 items-center gap-[3px] rounded-full border-2 px-[7px] py-[3px] font-mono text-[9.5px] leading-none font-extrabold whitespace-nowrap uppercase [&_svg]:size-2.5',
                        isApex
                          ? 'border-amber-lip bg-amber text-[#291800]'
                          : 'border-sand bg-surface text-muted',
                      )}
                    >
                      {isApex ? <Crown /> : <Lock />} +{eloAway.toLocaleString()}
                    </span>
                  ) : (
                    <span className="absolute -top-[11px] left-1/2 z-[3] inline-flex -translate-x-1/2 items-center gap-[3px] rounded-full border-2 border-mint bg-mint-tint px-[7px] py-[3px] font-mono text-[9.5px] leading-none font-extrabold whitespace-nowrap text-mint-lip uppercase [&_svg]:size-2.5">
                      <Check /> Claimed
                    </span>
                  )}

                  <span
                    className={cn(
                      'relative mb-px grid place-items-center [&_img]:drop-shadow-[0_3px_3px_rgba(29,36,50,0.22)] [&_img]:transition-transform [&_img]:duration-150 group-hover:[&_img]:scale-[1.06]',
                      isLocked &&
                        !isSelected &&
                        '[&_img]:opacity-65 [&_img]:saturate-[0.45] group-hover:[&_img]:opacity-95 group-hover:[&_img]:saturate-[0.85]',
                    )}
                  >
                    <RankBadge rating={group.min} size={group.coinSize} />
                  </span>
                  <span
                    className={cn(
                      '-mt-0.5 h-1 w-[72%] rounded-full',
                      isApex ? 'bg-amber' : isCurrent ? 'bg-cobalt' : 'bg-sand',
                    )}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      'font-sans text-[12.5px] leading-[1.1] font-extrabold capitalize',
                      isApex ? 'text-amber-ink' : 'text-ink',
                    )}
                  >
                    {group.label}
                  </span>
                  <span className="font-mono text-[10px] leading-none font-bold text-muted">
                    {group.min.toLocaleString()}
                    {group.max !== null ? `–${group.max.toLocaleString()}` : '+'}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-[3px]" aria-hidden="true">
                    {isApex ? (
                      <i
                        className={cn(
                          'block h-[5px] w-12 rounded-full border',
                          !isLocked ? 'border-mint bg-mint' : 'border-sand bg-surface-2',
                        )}
                      />
                    ) : (
                      group.divisions.map((div) => (
                        <i
                          key={div.title}
                          className={cn(
                            'block h-[5px] w-[15px] rounded-full border',
                            rating >= div.min ? 'border-mint bg-mint' : 'border-sand bg-surface-2',
                          )}
                        />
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-[15px] border-2 border-sand bg-surface-2 px-3.5 py-[11px]"
          aria-label={`${inspected.label} divisions`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <RankBadge rating={inspected.min} size={42} />
            <div className="grid gap-0.5">
              <strong className="inline-flex flex-wrap items-center gap-1.5 font-sans text-[15px] leading-[1.15] font-extrabold text-ink">
                {inspected.label}
                <span
                  className={cn(
                    'rounded-full border px-2 py-0.5 font-mono text-[10px] leading-none font-extrabold uppercase',
                    inspectedIsCurrent
                      ? 'border-cobalt bg-cobalt-tint text-cobalt-lip'
                      : inspectedUnlocked
                        ? 'border-mint bg-mint-tint text-mint-lip'
                        : 'border-sand bg-surface text-muted',
                  )}
                >
                  {inspectedIsCurrent
                    ? `Current · ${currentTier}`
                    : inspectedUnlocked
                      ? 'Tier Claimed'
                      : `${inspectedEloNeeded.toLocaleString()} Elo to unlock`}
                </span>
              </strong>
              <small className="font-mono text-[11.5px] leading-[1.25] font-bold text-muted">
                {inspected.min.toLocaleString()}
                {inspected.max !== null ? `–${inspected.max.toLocaleString()}` : '+'} Elo ·{' '}
                {inspected.divisions.length === 1
                  ? 'Apex Immortal Crown'
                  : `${inspected.divisions.length} divisions (click any pillar to inspect)`}
              </small>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {inspected.divisions.map((div) => {
              const isNow = div.title === currentTier;
              const isDone = rating >= div.min;
              return (
                <span
                  key={div.title}
                  className={cn(
                    'inline-flex items-center gap-[5px] rounded-[10px] border-2 px-2.5 py-[5px] font-mono text-[11.5px] leading-none font-extrabold [&_svg]:size-3',
                    isNow
                      ? 'border-cobalt bg-cobalt text-white'
                      : isDone
                        ? 'border-mint bg-mint-tint text-mint-lip'
                        : 'border-sand bg-surface text-ink',
                  )}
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
        <div className="grid gap-1.5 rounded-[14px] border-2 border-sand bg-surface-2 px-[13px] py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px] leading-[1.2] font-bold text-muted [&_b]:text-ink">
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
          <div
            className="h-3 overflow-hidden rounded-full border-2 border-sand bg-surface"
            role="progressbar"
            aria-valuenow={ladderPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-mint" style={{ width: `${ladderPct}%` }} />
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
