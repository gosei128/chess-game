import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { WinStreakFlameIcon } from '../hud/ArcadeIcons';
import {
  ArrowLeft,
  Award,
  Bot,
  Check,
  Clock,
  Crown,
  Eye,
  Flame,
  Lock,
  Search,
  Shield,
  Star,
  Swords,
  Timer,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AccountProfile,
  FriendEntry,
  FriendPresenceStatus,
  MatchOptions,
  PlayerAchievement,
  PlayerSearchResult,
  PoolRatingSummary,
  PublicPlayerProfile,
} from '@arcade-chess/shared';
import {
  fetchPublicPlayerProfile,
  removeFriend,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
} from '../../lib/socialClient';
import { cn } from '../../lib/cn';
import type { AuthModalMode } from '../hud/AuthModal';
import { RankBadge, RankPill } from '../hud/RankBadge';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';

interface PlayerProfilePageProps {
  playerIdOrUsername: string;
  viewerAccount: AccountProfile | null;
  backLabel?: string;
  onBack: () => void;
  onSelectPlayer: (idOrUsername: string) => void;
  onFriendshipChanged?: () => void;
  onChallengeFriend?: (friend: FriendEntry, options?: Partial<MatchOptions>) => void;
  onSpectate?: (roomCode: string) => void;
  onOpenAuth?: (mode: AuthModalMode) => void;
}

const STATUS_DOT: Record<FriendPresenceStatus, string> = {
  online: 'bg-mint',
  'in-match': 'bg-amber',
  offline: 'bg-[#9AA4B8]',
};

function AchievementIcon({ icon }: { icon: PlayerAchievement['icon'] }) {
  switch (icon) {
    case 'crown':
      return <Crown className="size-[17px]" />;
    case 'flame':
      return <Flame className="size-[17px]" />;
    case 'swords':
      return <Swords className="size-[17px]" />;
    case 'shield':
      return <Shield className="size-[17px]" />;
    case 'star':
      return <Star className="size-[17px]" />;
    default:
      return <Trophy className="size-[17px]" />;
  }
}

function formatMemberSince(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  } catch {
    return 'Arena Member';
  }
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function PlayerProfilePage({
  playerIdOrUsername,
  viewerAccount,
  backLabel = 'Back to Play Hub',
  onBack,
  onSelectPlayer,
  onFriendshipChanged,
  onChallengeFriend,
  onSpectate,
  onOpenAuth,
}: PlayerProfilePageProps) {
  const [profile, setProfile] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [challengePickerOpen, setChallengePickerOpen] = useState(false);
  const [challengeSeconds, setChallengeSeconds] = useState<MatchOptions['seconds']>(300);
  const [challengeSeries, setChallengeSeries] = useState(true);
  const [challengeRated, setChallengeRated] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    const data = await fetchPublicPlayerProfile(playerIdOrUsername);
    setProfile(data);
    setLoading(false);
  }, [playerIdOrUsername]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void searchPlayers(trimmed, 6).then((rows) => {
        if (!active) return;
        setSearchResults(rows);
      });
    }, 160);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const isRegisteredViewer = viewerAccount?.kind === 'registered';

  async function handleAddFriend() {
    if (!profile) return;
    if (!isRegisteredViewer) {
      onOpenAuth?.(viewerAccount?.kind === 'guest' ? 'register' : 'login');
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await sendFriendRequest({ userId: profile.id });
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error ?? 'Could not send friend request.' });
      return;
    }
    setProfile((prev) =>
      prev
        ? { ...prev, friendship: res.status === 'accepted' ? 'friends' : 'outgoing' }
        : prev,
    );
    setNotice({
      kind: 'ok',
      text:
        res.status === 'accepted'
          ? `You and ${profile.nickname} are now friends!`
          : `Friend request sent to ${profile.nickname}!`,
    });
    onFriendshipChanged?.();
  }

  async function handleRespond(accept: boolean) {
    if (!profile) return;
    setBusy(true);
    setNotice(null);
    const res = await respondFriendRequest(profile.id, accept);
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error ?? 'Could not update request.' });
      return;
    }
    setProfile((prev) => (prev ? { ...prev, friendship: accept ? 'friends' : 'none' } : prev));
    setNotice({
      kind: 'ok',
      text: accept ? `${profile.nickname} added to your friends!` : 'Friend request declined.',
    });
    onFriendshipChanged?.();
  }

  async function handleRemove() {
    if (!profile) return;
    setBusy(true);
    setNotice(null);
    const res = await removeFriend(profile.id);
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error ?? 'Could not update friendship.' });
      return;
    }
    setProfile((prev) => (prev ? { ...prev, friendship: 'none' } : prev));
    setNotice({
      kind: 'ok',
      text: profile.friendship === 'outgoing' ? 'Friend request cancelled.' : 'Removed from friends.',
    });
    onFriendshipChanged?.();
  }

  const totalGames = profile ? profile.wins + profile.losses + profile.draws : 0;
  const winRate = totalGames > 0 && profile ? Math.round((profile.wins / totalGames) * 100) : 0;
  const unlockedCount = profile ? profile.achievements.filter((a) => a.unlocked).length : 0;

  const poolCards: Array<{
    id: string;
    label: string;
    sub: string;
    icon: ReactNode;
    summary?: PoolRatingSummary;
    fallbackElo?: number;
  }> = profile
    ? [
        {
          id: 'blitz',
          label: 'Blitz',
          sub: '3–5 min duels',
          icon: <Flame className="size-[15px]" />,
          summary: profile.poolRatings.blitz,
        },
        {
          id: 'bullet',
          label: 'Bullet',
          sub: '1 min sprint',
          icon: <Timer className="size-[15px]" />,
          summary: profile.poolRatings.bullet,
        },
        {
          id: 'series',
          label: 'First to 2 wins',
          sub: 'Series ladder',
          icon: <Swords className="size-[15px]" />,
          summary: profile.poolRatings.series,
        },
        {
          id: 'bot',
          label: 'Vs. King Simon',
          sub: 'Bot ladder',
          icon: <Bot className="size-[15px]" />,
          summary: profile.poolRatings.bot,
          fallbackElo: profile.botRating,
        },
      ]
    : [];

  return (
    <main className="player-profile-page flex flex-1 justify-center px-[clamp(16px,3vw,40px)] pt-[clamp(20px,3vh,34px)] pb-24 lg:pb-12">
      <div className="grid w-full max-w-[1120px] content-start gap-[18px]">
        {/* Top Page Bar: Back + Quick Player Switcher */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <ChunkyButton variant="secondary" size="md" onClick={onBack}>
            <ArrowLeft />
            {backLabel}
          </ChunkyButton>

          <div className="relative w-full max-w-[300px]">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3 size-4 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search another player"
                placeholder="Find another player…"
                value={query}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
                className="mt-0 h-[42px] w-full rounded-[13px] border-2 border-sand bg-surface pr-9 pl-9 font-sans text-[13.5px] font-semibold text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSearchResults([]);
                  }}
                  aria-label="Clear player search"
                  className="absolute right-1.5 grid size-7 min-h-7 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted hover:bg-ink/5 hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            {searchOpen && query.trim().length > 0 && (
              <div
                role="listbox"
                aria-label="Matching players"
                className="absolute inset-x-0 top-[calc(100%+6px)] z-40 grid gap-1.5 rounded-2xl border-2 border-sand bg-surface p-2 shadow-lip-lg"
              >
                {searchResults.length === 0 ? (
                  <p className="m-0 p-2.5 text-center text-xs font-bold text-muted">
                    No players matched “{query.trim()}”
                  </p>
                ) : (
                  searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setQuery('');
                        setSearchOpen(false);
                        onSelectPlayer(p.id);
                      }}
                      className="flex w-full items-center justify-start gap-2.5 rounded-xl border-2 border-transparent bg-surface-2 px-2.5 py-2 text-left transition-colors hover:border-cobalt hover:bg-cobalt-tint"
                    >
                      <img
                        src={`/assets/emote-${p.champion}.webp`}
                        alt=""
                        className="size-8 shrink-0 rounded-[9px] border-2 border-sand bg-surface object-contain"
                      />
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <b className="truncate font-sans text-[13px] leading-tight font-extrabold text-ink">
                          {p.nickname}
                        </b>
                        <small className="inline-flex items-center gap-1 truncate font-mono text-[10.5px] font-bold text-muted">
                          <RankBadge rating={p.rating} size={13} />
                          {p.rating} Elo{p.username ? ` · @${p.username}` : ''}
                        </small>
                      </span>
                      <span className="shrink-0 rounded-lg border border-sand bg-surface px-2 py-1 font-sans text-[10.5px] leading-none font-extrabold uppercase text-cobalt">
                        View
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </header>

        {loading ? (
          <IvoryCard className="items-center gap-2.5 px-6 py-9 text-center">
            <strong className="text-lg font-extrabold text-ink">Loading player profile…</strong>
            <p className="m-0 text-sm text-muted">
              Fetching Elo pools, achievements, and recent duels.
            </p>
          </IvoryCard>
        ) : !profile ? (
          <IvoryCard className="items-center gap-3 px-6 py-9 text-center">
            <strong className="text-lg font-extrabold text-ink">Player not found</strong>
            <p className="m-0 text-sm text-muted">
              This profile doesn’t exist or may have been removed.
            </p>
            <ChunkyButton variant="primary" onClick={onBack}>
              Return to Play Hub
            </ChunkyButton>
          </IvoryCard>
        ) : (
          <>
            {/* Hero Identity Card */}
            <IvoryCard
              aria-label="Player overview"
              className="gap-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-[260px] flex-1 items-center gap-4">
                <div className="relative shrink-0">
                  <img
                    src={`/assets/emote-${profile.champion}.webp`}
                    alt=""
                    decoding="async"
                    className="size-[82px] rounded-[20px] border-2 border-sand bg-surface-2 object-contain"
                  />
                  <span
                    className={cn(
                      'absolute right-0 bottom-0 size-3.5 rounded-full border-2 border-surface',
                      STATUS_DOT[profile.status],
                    )}
                    title={
                      profile.status === 'in-match'
                        ? 'In a live match'
                        : profile.status === 'online'
                          ? 'Online now'
                          : 'Offline'
                    }
                  />
                </div>

                <div className="grid min-w-0 gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="m-0 font-display text-[clamp(24px,2.6vw,34px)] leading-none font-normal text-ink">
                      {profile.nickname}
                    </h1>
                    <PillBadge tone="cobalt">Lv. {profile.level}</PillBadge>
                    {profile.isSeed && <PillBadge tone="amber">House Rival</PillBadge>}
                    <PillBadge
                      tone={
                        profile.status === 'online'
                          ? 'mint'
                          : profile.status === 'in-match'
                            ? 'amber'
                            : 'neutral'
                      }
                      className="rounded-full"
                    >
                      <span
                        className={cn('size-[7px] rounded-full', STATUS_DOT[profile.status])}
                        aria-hidden="true"
                      />
                      {profile.status === 'in-match'
                        ? 'In Match'
                        : profile.status === 'online'
                          ? 'Online'
                          : 'Offline'}
                    </PillBadge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[12.5px] font-bold text-muted">
                    {profile.username && (
                      <span className="font-mono text-cobalt">@{profile.username}</span>
                    )}
                    <RankPill rating={profile.rating} />
                    <span className="rounded-[9px] border-2 border-sand bg-surface-2 px-2.5 py-1 font-mono text-xs leading-none font-extrabold text-ink">
                      {profile.rating}
                      {profile.provisional ? '?' : ''} Elo
                    </span>
                    <span>Joined {formatMemberSince(profile.createdAt)}</span>
                  </div>
                </div>
              </div>

              {/* Contextual Friend & Duel Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {profile.friendship === 'self' ? (
                  <PillBadge tone="neutral">Your Profile</PillBadge>
                ) : profile.isSeed ? (
                  <PillBadge tone="neutral">Bot Ladder Rival</PillBadge>
                ) : profile.friendship === 'friends' ? (
                  <>
                    {onChallengeFriend && (
                      <ChunkyButton
                        variant="primary"
                        onClick={() => setChallengePickerOpen((v) => !v)}
                      >
                        <Swords /> {challengePickerOpen ? 'Hide Setup' : 'Challenge'}
                      </ChunkyButton>
                    )}
                    {profile.activeRoomCode && onSpectate && (
                      <ChunkyButton
                        variant="secondary"
                        onClick={() => onSpectate(profile.activeRoomCode!)}
                      >
                        <Eye /> Watch Live
                      </ChunkyButton>
                    )}
                    <ChunkyButton
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleRemove()}
                    >
                      <UserMinus /> Unfriend
                    </ChunkyButton>
                  </>
                ) : profile.friendship === 'incoming' ? (
                  <>
                    <ChunkyButton
                      variant="mint"
                      disabled={busy}
                      onClick={() => void handleRespond(true)}
                    >
                      <Check /> Accept Friend
                    </ChunkyButton>
                    <ChunkyButton
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleRespond(false)}
                    >
                      <X /> Decline
                    </ChunkyButton>
                  </>
                ) : profile.friendship === 'outgoing' ? (
                  <>
                    <PillBadge tone="amber" className="py-2">
                      <Clock /> Request Sent
                    </PillBadge>
                    <ChunkyButton
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleRemove()}
                    >
                      Cancel Request
                    </ChunkyButton>
                  </>
                ) : (
                  <ChunkyButton
                    variant="primary"
                    disabled={busy}
                    onClick={() => void handleAddFriend()}
                  >
                    {isRegisteredViewer ? <UserPlus /> : <UserCheck />}
                    {isRegisteredViewer ? 'Add Friend' : 'Sign In to Add'}
                  </ChunkyButton>
                )}
              </div>
              </div>

              {/* Inline Custom Challenge Setup Drawer */}
              {challengePickerOpen && profile.friendship === 'friends' && onChallengeFriend && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[15px] border-2 border-cobalt bg-cobalt-tint px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.05em] text-cobalt">
                      Clock
                    </span>
                    {([180, 300, 600] as const).map((sec) => (
                      <ChunkyButton
                        key={sec}
                        size="xs"
                        variant="secondary"
                        active={challengeSeconds === sec}
                        onClick={() => setChallengeSeconds(sec)}
                      >
                        {sec / 60}m
                      </ChunkyButton>
                    ))}
                    <span className="ml-1 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.05em] text-cobalt">
                      Mode
                    </span>
                    <ChunkyButton
                      size="xs"
                      variant="secondary"
                      active={!challengeSeries}
                      onClick={() => setChallengeSeries(false)}
                    >
                      Single
                    </ChunkyButton>
                    <ChunkyButton
                      size="xs"
                      variant="secondary"
                      active={challengeSeries}
                      onClick={() => setChallengeSeries(true)}
                    >
                      First to 2
                    </ChunkyButton>
                    <span className="ml-1 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.05em] text-cobalt">
                      Stakes
                    </span>
                    <ChunkyButton
                      size="xs"
                      variant="secondary"
                      active={!challengeRated}
                      onClick={() => setChallengeRated(false)}
                    >
                      Normal
                    </ChunkyButton>
                    <ChunkyButton
                      size="xs"
                      variant="secondary"
                      active={challengeRated}
                      onClick={() => setChallengeRated(true)}
                    >
                      Rated
                    </ChunkyButton>
                  </div>
                  <ChunkyButton
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setChallengePickerOpen(false);
                      onChallengeFriend(
                        {
                          id: profile.id,
                          username: profile.username,
                          nickname: profile.nickname,
                          champion: profile.champion,
                          rating: profile.rating,
                          tier: profile.tier,
                          level: profile.level,
                          status: profile.status,
                          activeRoomCode: profile.activeRoomCode,
                        },
                        {
                          seconds: challengeSeconds,
                          series: challengeSeries,
                          rated: challengeRated,
                        },
                      );
                    }}
                  >
                    <Swords /> Send Invite
                  </ChunkyButton>
                </div>
              )}

              {/* Head-to-Head Rivalry Strip */}
              {profile.headToHead &&
                (profile.headToHead.total > 0 || profile.friendship === 'friends') && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-2 border-sand bg-surface-2 px-3.5 py-2.5">
                    <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.04em] text-muted">
                      <Swords className="size-4 text-cobalt" />
                      Head-to-Head vs {profile.nickname}
                    </span>
                    {profile.headToHead.total === 0 ? (
                      <span className="font-mono text-xs font-bold text-muted">
                        0 duels yet — send an invite to start your rivalry!
                      </span>
                    ) : (
                      <div className="flex items-center gap-2 font-mono text-xs font-extrabold">
                        <span className="rounded-lg bg-mint-tint px-2 py-1 text-mint-lip">
                          {profile.headToHead.wins}W
                        </span>
                        <span className="rounded-lg bg-crimson-tint px-2 py-1 text-crimson-lip">
                          {profile.headToHead.losses}L
                        </span>
                        <span className="rounded-lg bg-surface px-2 py-1 text-muted">
                          {profile.headToHead.draws}D
                        </span>
                        <span className="text-muted">({profile.headToHead.total} total)</span>
                      </div>
                    )}
                  </div>
                )}
            </IvoryCard>

            {notice && (
              <p
                role="status"
                className={cn(
                  'm-0 rounded-xl border-2 px-3 py-2 text-[12.5px] font-bold',
                  notice.kind === 'ok'
                    ? 'border-mint bg-mint-tint text-mint-lip'
                    : 'border-crimson bg-crimson-tint text-crimson-lip',
                )}
              >
                {notice.text}
              </p>
            )}

            {/* Main 2-Column Stage */}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.38fr)_minmax(290px,0.85fr)]">
              <div className="grid min-w-0 gap-[18px]">
                {/* Ratings & Performance Card */}
                <IvoryCard aria-label="Ratings and stats" className="gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="inline-flex items-center gap-2 font-display text-[21px] leading-tight font-normal text-ink">
                      <Trophy className="size-5 shrink-0 text-cobalt" />
                      Ratings &amp; Performance
                    </h2>
                    <span className="font-mono text-[11.5px] font-bold uppercase tracking-[0.05em] text-muted">
                      {totalGames} Total Duels
                    </span>
                  </div>

                  {/* 4 Core KPI Tiles */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <IvoryCard tone="inset" className="gap-1 px-3 py-2.5">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.05em] text-muted">
                        Current Elo
                      </span>
                      <strong className="font-mono text-base leading-tight font-extrabold text-ink">
                        {profile.rating}
                      </strong>
                    </IvoryCard>
                    <IvoryCard tone="inset" className="gap-1 px-3 py-2.5">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.05em] text-muted">
                        Peak Elo
                      </span>
                      <strong className="font-mono text-base leading-tight font-extrabold text-ink">
                        {profile.peakRating}
                      </strong>
                    </IvoryCard>
                    <IvoryCard tone="inset" className="gap-1 px-3 py-2.5">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.05em] text-muted">
                        Record ({winRate}% W)
                      </span>
                      <strong className="font-mono text-[15px] leading-tight font-extrabold text-ink">
                        {profile.wins}W · {profile.losses}L · {profile.draws}D
                      </strong>
                    </IvoryCard>
                    <IvoryCard tone="inset" className="gap-1 px-3 py-2.5">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.05em] text-muted">
                        Best Streak
                      </span>
                      <strong className="inline-flex items-center gap-1 font-mono text-base leading-tight font-extrabold text-ink">
                        <WinStreakFlameIcon />
                        {profile.bestStreak}
                      </strong>
                    </IvoryCard>
                  </div>

                  {/* 4 Rating Pool Cards */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {poolCards.map((pc) => {
                      const elo = pc.summary?.elo ?? pc.fallbackElo;
                      const games = pc.summary?.gamesPlayed ?? 0;
                      return (
                        <IvoryCard key={pc.id} tone="inset" className="gap-2.5 p-3">
                          <div className="flex items-center gap-2">
                            <span className="grid size-[30px] shrink-0 place-items-center rounded-[9px] border-2 border-sand bg-surface text-cobalt">
                              {pc.icon}
                            </span>
                            <div className="min-w-0">
                              <b className="block truncate text-[12.5px] leading-tight font-extrabold text-ink">
                                {pc.label}
                              </b>
                              <small className="block truncate text-[10.5px] font-semibold text-muted">
                                {pc.sub}
                              </small>
                            </div>
                          </div>
                          <div className="flex items-baseline justify-between gap-1.5">
                            <strong className="font-mono text-lg leading-none font-extrabold text-ink">
                              {elo !== undefined ? elo : '—'}
                            </strong>
                            <span className="font-mono text-[10.5px] font-bold text-muted">
                              {games > 0
                                ? `${pc.summary!.wins}W-${pc.summary!.losses}L`
                                : elo !== undefined
                                  ? 'Active'
                                  : 'Unrated'}
                            </span>
                          </div>
                        </IvoryCard>
                      );
                    })}
                  </div>
                </IvoryCard>

                {/* Achievements Showcase Card */}
                <IvoryCard aria-label="Achievements" className="gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="inline-flex items-center gap-2 font-display text-[21px] leading-tight font-normal text-ink">
                      <Award className="size-5 shrink-0 text-cobalt" />
                      Achievements
                    </h2>
                    <PillBadge tone="cobalt">
                      {unlockedCount} / {profile.achievements.length} Unlocked
                    </PillBadge>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {profile.achievements.map((ach) => {
                      const pct = Math.min(
                        100,
                        Math.round((ach.progress / Math.max(1, ach.target)) * 100),
                      );
                      const cardStyle = ach.unlocked
                        ? ach.tier === 'gold'
                          ? 'border-amber bg-surface shadow-lip-amber-sm'
                          : ach.tier === 'diamond'
                            ? 'border-mint bg-surface shadow-lip-mint-sm'
                            : 'border-cobalt bg-surface shadow-lip-cobalt-sm'
                        : 'border-sand bg-surface-2 opacity-80';
                      const iconStyle = ach.unlocked
                        ? ach.tier === 'gold'
                          ? 'border-amber bg-amber-tint text-amber-ink'
                          : ach.tier === 'diamond'
                            ? 'border-mint bg-mint-tint text-mint-lip'
                            : 'border-cobalt bg-cobalt-tint text-cobalt'
                        : 'border-sand bg-surface text-muted';

                      return (
                        <div
                          key={ach.id}
                          className={cn(
                            'flex items-start gap-2.5 rounded-[14px] border-2 p-2.5',
                            cardStyle,
                          )}
                        >
                          <div
                            aria-hidden="true"
                            className={cn(
                              'grid size-[34px] shrink-0 place-items-center rounded-[10px] border-2',
                              iconStyle,
                            )}
                          >
                            {ach.unlocked ? (
                              <AchievementIcon icon={ach.icon} />
                            ) : (
                              <Lock className="size-[17px]" />
                            )}
                          </div>
                          <div className="grid min-w-0 flex-1 gap-0.5">
                            <div className="flex items-baseline justify-between gap-1.5">
                              <strong className="text-[13px] leading-tight font-extrabold text-ink">
                                {ach.title}
                              </strong>
                              <small
                                className={cn(
                                  'font-mono text-[10.5px] leading-none font-extrabold whitespace-nowrap',
                                  ach.unlocked ? 'text-mint-lip' : 'text-muted',
                                )}
                              >
                                {ach.unlocked ? 'Unlocked' : `${ach.progress}/${ach.target}`}
                              </small>
                            </div>
                            <p className="m-0 text-[11.5px] leading-snug text-muted">
                              {ach.description}
                            </p>
                            {!ach.unlocked && (
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand">
                                <span
                                  className="block h-full rounded-full bg-cobalt"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </IvoryCard>
              </div>

              {/* Right Column: Recent Duels */}
              <aside className="grid min-w-0 gap-[18px]">
                <IvoryCard aria-label="Recent duels" className="gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="inline-flex items-center gap-2 font-display text-[21px] leading-tight font-normal text-ink">
                      <Swords className="size-5 shrink-0 text-cobalt" />
                      Recent Duels
                    </h2>
                    <span className="font-mono text-[11.5px] font-bold uppercase tracking-[0.05em] text-muted">
                      {profile.recentMatches.length > 0
                        ? `Last ${profile.recentMatches.length}`
                        : '0 Recorded'}
                    </span>
                  </div>

                  {profile.recentMatches.length === 0 ? (
                    <IvoryCard tone="inset" className="items-center text-center">
                      <strong className="text-[13.5px] font-extrabold text-ink">
                        No recent duels recorded
                      </strong>
                      <p className="mt-1 text-xs text-muted">
                        {profile.friendship === 'friends'
                          ? `Challenge ${profile.nickname} to start a match history together!`
                          : `Recorded games played by ${profile.nickname} will appear here.`}
                      </p>
                    </IvoryCard>
                  ) : (
                    <div className="grid gap-2">
                      {profile.recentMatches.map((m) => {
                        const isWhite = m.whiteId === profile.id;
                        const opp = isWhite ? m.blackName : m.whiteName;
                        const outcome =
                          m.winner === 'draw'
                            ? 'draw'
                            : (m.winner === 'w' && isWhite) || (m.winner === 'b' && !isWhite)
                              ? 'win'
                              : 'loss';
                        const eloBefore = isWhite ? m.whiteEloBefore : m.blackEloBefore;
                        const eloAfter = isWhite ? m.whiteEloAfter : m.blackEloAfter;
                        const delta =
                          m.rated && eloBefore !== null && eloAfter !== null
                            ? eloAfter - eloBefore
                            : null;
                        return (
                          <div
                            key={m.id}
                            className="flex min-w-0 items-center justify-between gap-2.5 rounded-xl border-2 border-sand bg-surface-2 px-2.5 py-2"
                          >
                            <span
                              className={cn(
                                'grid size-7 shrink-0 place-items-center rounded-[9px] font-mono text-xs leading-none font-extrabold',
                                outcome === 'win'
                                  ? 'bg-mint text-white'
                                  : outcome === 'loss'
                                    ? 'bg-crimson text-white'
                                    : 'bg-sand text-ink',
                              )}
                            >
                              {outcome === 'win' ? 'W' : outcome === 'loss' ? 'L' : 'D'}
                            </span>
                            <div className="grid min-w-0 flex-1 gap-0.5">
                              <b className="truncate font-sans text-[12.5px] leading-tight font-extrabold text-ink">
                                vs {opp}
                              </b>
                              <small className="truncate font-mono text-[10.5px] font-semibold text-muted">
                                {m.pool.toUpperCase()} · {Math.ceil(m.plyCount / 2)}m ·{' '}
                                {formatRelativeTime(m.finishedAt)}
                              </small>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 rounded-lg border px-2 py-1 font-mono text-[11px] leading-none font-extrabold tabular-nums',
                                delta !== null
                                  ? delta >= 0
                                    ? 'border-mint bg-mint-tint text-mint-lip'
                                    : 'border-crimson bg-crimson-tint text-crimson-lip'
                                  : 'border-sand bg-surface text-muted',
                              )}
                            >
                              {delta !== null
                                ? `${delta >= 0 ? '+' : ''}${delta}`
                                : m.rated
                                  ? 'Rated'
                                  : 'Normal'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </IvoryCard>
              </aside>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
