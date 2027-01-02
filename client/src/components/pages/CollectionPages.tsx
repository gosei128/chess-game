import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Crown,
  Flame,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Swords,
  Timer,
  Trophy,
  UserCheck,
  UserPlus,
  Volume2,
} from 'lucide-react';
import {
  DEFAULT_RATING,
  type AccountProfile,
  type LeaderboardEntry,
  type PuzzleLeaderboardEntry,
} from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { fetchLiveLeaderboard, fetchPuzzleLeaderboard } from '../../lib/accountClient';
import { cn } from '../../lib/cn';
import type { ProgressionState } from '../../lib/progression';
import { soundEngine } from '../../lib/sfx';
import { sendFriendRequest } from '../../lib/socialClient';
import { WinStreakFlameIcon } from '../hud/ArcadeIcons';
import type { AuthModalMode } from '../hud/AuthModal';
import { EmoteBubble } from '../hud/EmoteBubble';
import { RankBadge, RankPill } from '../hud/RankBadge';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';

type LeaderboardPool = 'pvp' | 'bullet' | 'blitz' | 'series' | 'puzzles';

const POOL_TABS: ReadonlyArray<{ id: LeaderboardPool; label: string }> = [
  { id: 'pvp', label: 'Overall' },
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'series', label: 'First to 2 wins' },
  { id: 'puzzles', label: 'Puzzle Rush' },
];

export function LeaderboardsPage({
  profile,
  account,
  onOpenAuth,
  onViewPlayer,
}: {
  profile: ArcadeProfile;
  account: AccountProfile | null;
  progression: ProgressionState;
  name: string;
  onOpenAuth?: (mode: AuthModalMode) => void;
  onViewPlayer?: (idOrUsername: string) => void;
}) {
  const [pool, setPool] = useState<LeaderboardPool>('pvp');
  const [liveEntries, setLiveEntries] = useState<LeaderboardEntry[] | null>(null);
  const [puzzleEntries, setPuzzleEntries] = useState<PuzzleLeaderboardEntry[]>([]);
  const [viewerRank, setViewerRank] = useState<LeaderboardEntry | null>(null);
  const [onlineNow, setOnlineNow] = useState<number>(0);
  const loadId = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [friendStates, setFriendStates] = useState<Record<string, 'pending' | 'accepted'>>({});

  async function handleAddLeaderboardPlayer(playerId: string) {
    if (!account || account.kind !== 'registered') {
      onOpenAuth?.('register');
      return;
    }
    const res = await sendFriendRequest({ userId: playerId });
    if (res.ok && res.status) {
      setFriendStates((prev) => ({ ...prev, [playerId]: res.status! }));
    }
  }

  const loadBoard = useCallback(
    async (targetPool: LeaderboardPool = pool, force = false) => {
      const id = ++loadId.current;
      setRefreshing(true);
      if (!force) {
        setLiveEntries(null);
        setViewerRank(null);
      }
      if (targetPool === 'puzzles') {
        const list = await fetchPuzzleLeaderboard(force);
        if (loadId.current !== id) return;
        setPuzzleEntries(list);
        setRefreshing(false);
        return;
      }
      const data = await fetchLiveLeaderboard(targetPool, force);
      if (loadId.current !== id) return;
      if (data) {
        setLiveEntries(data.entries);
        setViewerRank(data.viewerRank ?? null);
        setOnlineNow(data.onlineNow);
      }
      setRefreshing(false);
    },
    [pool],
  );

  useEffect(() => {
    void loadBoard(pool);
  }, [loadBoard, pool, account?.updatedAt, account?.kind]);

  const rows: Array<LeaderboardEntry & { isYou: boolean }> = liveEntries
    ? liveEntries.map((r) => ({
        ...r,
        isYou: Boolean(account && r.id === account.id),
      }))
    : [];

  const podiumTop = rows.slice(0, 3);
  const restRows = podiumTop.length === 3 ? rows.slice(3) : rows;
  const yourRow = rows.find((r) => r.isYou) ?? viewerRank;
  const isGuestViewer = !account || account.kind === 'guest';
  const headerRating = yourRow?.rating ?? account?.rating ?? profile.rating;

  return (
    <main className="subpage" aria-label="Season Leaderboards">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Live Elo Leaderboards</h1>
            <p>Win Rated matches against other players to climb the PvP leaderboard.</p>
          </div>
          <div className="subpage-header-actions">
            <RankPill rating={headerRating} />
            <ChunkyButton
              variant="secondary"
              size="sm"
              disabled={refreshing}
              onClick={() => void loadBoard(pool, true)}
            >
              <RefreshCw className={cn('size-4', refreshing && 'queue-spin')} />
              Refresh
            </ChunkyButton>
          </div>
        </header>

        <div
          className="subpage-tabs grid grid-cols-2 gap-2 sm:grid-cols-5"
          role="tablist"
          aria-label="Leaderboard rating pool"
        >
          {POOL_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={pool === tab.id}
              aria-pressed={pool === tab.id}
              className="dash-chip mode-tab"
              onClick={() => setPool(tab.id)}
            >
              {tab.id === 'pvp' ? (
                <Trophy />
              ) : tab.id === 'bullet' ? (
                <Timer />
              ) : tab.id === 'blitz' ? (
                <Flame />
              ) : tab.id === 'puzzles' ? (
                <Puzzle />
              ) : (
                <Swords />
              )}
              {tab.label}
            </button>
          ))}
        </div>

        {isGuestViewer && onOpenAuth && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border-2 border-amber bg-amber-tint px-4 py-3.5 shadow-lip-amber"
            role="region"
            aria-label="Claim leaderboard rank"
          >
            <div>
              <strong className="inline-flex items-center gap-1.5 font-display text-[15px] leading-tight text-amber-ink">
                <ShieldCheck className="size-4" />
                Playing as Guest ({account?.rating ?? DEFAULT_RATING}
                {account?.provisional !== false ? '?' : ''} Elo)
              </strong>
              <p className="mt-1 mb-0 text-[13px] font-medium text-muted">
                Create a free account to lock in your Elo, sync across devices, and appear on the
                verified Global Arena Ladder.
              </p>
            </div>
            <ChunkyButton variant="primary" size="sm" onClick={() => onOpenAuth('register')}>
              Claim Your Rank
            </ChunkyButton>
          </div>
        )}

        {pool === 'puzzles' ? (
          <IvoryCard className="grid gap-3.5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 inline-flex items-center gap-2 font-display text-lg leading-tight font-normal text-ink">
                <Puzzle className="size-5 text-cobalt" />
                Puzzle Rush &amp; Tactics Ladder
              </h2>
              <small className="font-mono text-xs font-bold text-muted">
                Top synced Tactics scores
              </small>
            </div>
            <div className="grid gap-2">
              {puzzleEntries.length === 0 && !refreshing && (
                <p className="m-0 py-3 text-sm font-medium text-muted">
                  Solve challenges while signed in to claim #1 on the Tactics Ladder!
                </p>
              )}
              {puzzleEntries.map((row) => {
                const isYou = Boolean(account && row.id === account.id);
                const champ =
                  ARCADE_EMOTES[(row.champion - 1 + ARCADE_EMOTES.length) % ARCADE_EMOTES.length];
                return (
                  <div
                    key={row.id}
                    className={cn(
                      'grid grid-cols-[44px_44px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border-2 px-3 py-2.5 transition-colors',
                      isYou
                        ? 'border-mint bg-mint-tint/50'
                        : 'border-sand bg-surface-2 hover:border-cobalt/50 hover:bg-surface',
                      onViewPlayer && !isYou && 'cursor-pointer',
                    )}
                    onClick={() => {
                      if (onViewPlayer && !isYou) onViewPlayer(row.id);
                    }}
                  >
                    <strong className="font-mono text-sm font-extrabold text-muted">
                      #{row.rank}
                    </strong>
                    <img
                      src={champ.image}
                      alt=""
                      className="size-10 rounded-xl border-2 border-sand bg-surface object-contain"
                    />
                    <div className="min-w-0">
                      <h3 className="m-0 flex items-center gap-1.5 truncate font-sans text-sm font-extrabold text-ink">
                        <span className="truncate">{row.nickname}</span>
                        {isYou && (
                          <PillBadge tone="mint" className="px-1.5 py-0.5 text-[10px]">
                            YOU
                          </PillBadge>
                        )}
                      </h3>
                      <small className="block truncate font-mono text-[11px] font-bold text-muted">
                        {row.username ? `@${row.username} · ` : ''}
                        {row.puzzlesSolved} puzzles solved · {row.puzzleStreak} streak
                      </small>
                    </div>
                    <div className="text-right font-mono text-sm font-extrabold text-ink">
                      {row.puzzleRushBest} Best
                    </div>
                  </div>
                );
              })}
            </div>
          </IvoryCard>
        ) : (
          <>
            {podiumTop.length === 3 && (
              <section
                className="grid grid-cols-1 items-end gap-3 pt-3 sm:grid-cols-[1fr_1.12fr_1fr]"
                aria-label="Top 3 players"
              >
                {[podiumTop[1], podiumTop[0], podiumTop[2]].map((entry) => {
                  const champ =
                    ARCADE_EMOTES[
                      (entry.champion - 1 + ARCADE_EMOTES.length) % ARCADE_EMOTES.length
                    ];
                  const isFirst = entry.rank === 1;
                  const isSecond = entry.rank === 2;
                  return (
                    <article
                      key={entry.id}
                      className={cn(
                        'relative flex flex-col items-center gap-1.5 rounded-[18px] border-2 bg-surface px-3 pb-3.5 text-center shadow-lip transition-transform hover:-translate-y-0.5',
                        isFirst
                          ? 'order-first border-amber bg-amber-tint/50 pt-6 shadow-lip-amber sm:order-none'
                          : isSecond
                            ? 'border-[#CBD8EE] pt-4'
                            : 'border-[#D9874C] pt-4',
                        entry.isYou && 'ring-2 ring-mint ring-offset-2 ring-offset-ivory',
                        onViewPlayer && !entry.isYou && 'cursor-pointer',
                      )}
                      onClick={() => {
                        if (onViewPlayer && !entry.isYou) onViewPlayer(entry.id);
                      }}
                    >
                      <span
                        className={cn(
                          'absolute -top-3 inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 font-mono text-[11px] leading-none font-extrabold',
                          isFirst
                            ? 'bg-amber text-[#2B1400]'
                            : isSecond
                              ? 'bg-surface-3 text-ink'
                              : 'bg-tangerine text-white',
                        )}
                      >
                        {isFirst && <Crown className="size-3" />} #{entry.rank}
                      </span>
                      <div
                        className={cn(
                          'relative grid place-items-center',
                          isFirst ? 'size-20' : 'size-[68px]',
                        )}
                      >
                        <img
                          src={champ.image}
                          alt=""
                          draggable={false}
                          className="size-full object-contain drop-shadow-[0_4px_4px_rgba(6,12,28,0.45)]"
                        />
                        <span className="absolute -right-1.5 -bottom-1">
                          <RankBadge rating={entry.rating} size={34} />
                        </span>
                      </div>
                      <h3 className="m-0 mt-0.5 flex items-center gap-1.5 font-display text-[15px] leading-tight font-normal text-ink">
                        <span>{entry.nickname}</span>
                        {entry.isYou && (
                          <PillBadge tone="mint" className="px-1.5 py-0.5 text-[10px]">
                            YOU
                          </PillBadge>
                        )}
                      </h3>
                      <b className="font-mono text-sm leading-none font-extrabold text-cobalt-lip">
                        {entry.rating}
                        {entry.provisional ? '?' : ''} Elo
                      </b>
                      <small className="font-mono text-[11px] leading-tight font-bold text-muted">
                        {entry.tier} · {entry.wins}W-{entry.losses}L
                      </small>
                    </article>
                  );
                })}
              </section>
            )}

            <IvoryCard className="grid gap-3.5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 inline-flex items-center gap-2 font-display text-lg leading-tight font-normal text-ink">
                  <Trophy className="size-5 text-amber-ink" />
                  {POOL_TABS.find((t) => t.id === pool)?.label} Arena Ladder
                </h2>
                <small className="font-mono text-xs font-bold text-muted">
                  {liveEntries
                    ? `Verified Players · ${onlineNow} larpers online`
                    : refreshing
                      ? 'Loading…'
                      : 'Unavailable'}
                </small>
              </div>

              <div className="grid gap-2">
                {rows.length === 0 && !refreshing && (
                  <p className="m-0 flex items-center gap-1.5 py-3 text-sm font-medium text-muted">
                    <Timer className="size-4 shrink-0" />
                    {liveEntries
                      ? 'No players in this pool yet. Play a rated game to get started.'
                      : 'Couldn’t load standings. Try refreshing.'}
                  </p>
                )}

                {restRows.map((row) => (
                  <div
                    key={row.id}
                    className={cn(
                      'grid grid-cols-[44px_44px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border-2 px-3 py-2.5 transition-colors',
                      row.isYou
                        ? 'border-mint bg-mint-tint/50'
                        : 'border-sand bg-surface-2 hover:border-cobalt/50 hover:bg-surface',
                      onViewPlayer && !row.isYou && 'cursor-pointer',
                    )}
                    onClick={() => {
                      if (onViewPlayer && !row.isYou) onViewPlayer(row.id);
                    }}
                  >
                    <strong className="font-mono text-sm font-extrabold text-muted">
                      #{row.rank}
                    </strong>
                    <RankBadge rating={row.rating} size={42} />
                    <div className="min-w-0">
                      <h3 className="m-0 flex items-center gap-1.5 truncate font-sans text-sm font-extrabold text-ink">
                        <span className="truncate">{row.nickname}</span>
                        {row.isYou && (
                          <PillBadge tone="mint" className="px-1.5 py-0.5 text-[10px]">
                            YOU
                          </PillBadge>
                        )}
                      </h3>
                      <small className="block truncate font-mono text-[11px] font-bold text-muted">
                        {row.tier} · Lv. {row.level} · {row.wins}W-{row.losses}L
                        {row.draws > 0 ? `-${row.draws}D` : ''}
                      </small>
                    </div>
                    <div className="grid justify-items-end gap-0.5 text-right">
                      <b className="font-mono text-sm leading-tight font-extrabold text-ink">
                        {row.rating}
                        {row.provisional ? '?' : ''} Elo
                      </b>
                      <small className="inline-flex items-center justify-end gap-1 font-mono text-[11px] font-bold text-muted [&_svg]:size-3.5">
                        <WinStreakFlameIcon /> {row.winStreak} streak
                      </small>
                      {!row.isYou && !row.isSeed && (
                        <button
                          type="button"
                          disabled={Boolean(friendStates[row.id])}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAddLeaderboardPlayer(row.id);
                          }}
                          title={
                            isGuestViewer
                              ? 'Sign up free to add friends'
                              : `Add ${row.nickname} as a friend`
                          }
                          className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-cobalt bg-cobalt-tint px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-cobalt-lip uppercase shadow-lip-cobalt-sm transition-transform active:translate-y-0.5 active:shadow-none disabled:cursor-default disabled:border-sand disabled:bg-surface disabled:text-muted disabled:shadow-none"
                        >
                          {friendStates[row.id] === 'accepted' ? (
                            <>
                              <UserCheck className="size-3" /> Friends
                            </>
                          ) : friendStates[row.id] === 'pending' ? (
                            <>
                              <Check className="size-3" /> Sent
                            </>
                          ) : (
                            <>
                              <UserPlus className="size-3" /> Add
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {viewerRank && !rows.some((r) => r.id === viewerRank.id) && (
                  <div className="grid grid-cols-[44px_44px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border-2 border-mint bg-mint-tint/50 px-3 py-2.5">
                    <strong className="font-mono text-sm font-extrabold text-muted">
                      #{viewerRank.rank}
                    </strong>
                    <RankBadge rating={viewerRank.rating} size={42} />
                    <div className="min-w-0">
                      <h3 className="m-0 flex items-center gap-1.5 truncate font-sans text-sm font-extrabold text-ink">
                        <span className="truncate">{viewerRank.nickname}</span>
                        <PillBadge tone="mint" className="px-1.5 py-0.5 text-[10px]">
                          {viewerRank.kind === 'guest' ? 'GUEST · PRIVATE' : 'YOU'}
                        </PillBadge>
                      </h3>
                      <small className="block truncate font-mono text-[11px] font-bold text-muted">
                        {viewerRank.tier} · Lv. {viewerRank.level} · {viewerRank.wins}W-
                        {viewerRank.losses}L{viewerRank.draws > 0 ? `-${viewerRank.draws}D` : ''}
                      </small>
                    </div>
                    <div className="grid justify-items-end gap-0.5 text-right">
                      <b className="font-mono text-sm leading-tight font-extrabold text-ink">
                        {viewerRank.rating}
                        {viewerRank.provisional ? '?' : ''} Elo
                      </b>
                      <small className="inline-flex items-center justify-end gap-1 font-mono text-[11px] font-bold text-muted [&_svg]:size-3.5">
                        <WinStreakFlameIcon /> {viewerRank.winStreak} streak
                      </small>
                    </div>
                  </div>
                )}
              </div>
            </IvoryCard>
          </>
        )}
      </div>
    </main>
  );
}

export function EmotesPage({ soundEnabled }: { soundEnabled: boolean }) {
  const [selected, setSelected] = useState(0);
  const activeEmote = ARCADE_EMOTES[selected];

  function handlePreview(idx: number) {
    setSelected(idx);
    soundEngine.playEmote(soundEnabled, idx);
  }

  return (
    <main className="subpage" aria-label="Emote Collection">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Emotes &amp; Reactions</h1>
            <p>
              Tap any reaction below to preview its animation and sound. Press keys 1–6 during a
              match!
            </p>
          </div>
          <ChunkyButton
            variant="secondary"
            size="sm"
            onClick={() => soundEngine.playEmote(soundEnabled, selected)}
          >
            <Volume2 className="size-4" />
            Replay SFX
          </ChunkyButton>
        </header>

        <div className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <IvoryCard className="grid gap-3.5 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 font-display text-lg font-normal text-ink">Live Bubble Preview</h2>
              <small className="font-mono text-xs font-bold text-muted">
                Hotkey [{activeEmote.hotkey}]
              </small>
            </div>
            <div className="grid min-h-[164px] place-items-center rounded-2xl border-2 border-sand bg-surface-2 p-4">
              <EmoteBubble key={selected} emote={activeEmote} />
            </div>
            <p className="m-0 text-[13.5px] leading-snug font-medium text-muted">
              <b className="text-ink">{activeEmote.label}</b> — sends “{activeEmote.callout}” over
              your player pennant with a 2.5s anti-spam cooldown.
            </p>
          </IvoryCard>

          <IvoryCard className="grid gap-3.5 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 font-display text-lg font-normal text-ink">
                Royal Reactions Deck
              </h2>
              <small className="font-mono text-xs font-bold text-muted">6 / 6 Unlocked</small>
            </div>
            <div className="stickers min-h-[210px]">
              {ARCADE_EMOTES.map((e, i) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={selected === i}
                  onClick={() => handlePreview(i)}
                >
                  <img src={e.image} alt={e.label} />
                  <kbd>{e.hotkey}</kbd>
                </button>
              ))}
            </div>
          </IvoryCard>
        </div>
      </div>
    </main>
  );
}
