import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Crown,
  FileUp,
  Flame,
  LogIn,
  LogOut,
  Palette,
  Pencil,
  Puzzle,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smile,
  Swords,
  Timer,
  Trophy,
  Volume2,
} from 'lucide-react';
import { DEFAULT_RATING, nextRatingTier, ratingToTier } from '@arcade-chess/shared';
import type {
  AccountProfile,
  MatchSummary,
  PoolRatingSummary,
  UserPreferences,
} from '@arcade-chess/shared';
import {
  fetchMatchHistory,
  fetchMatchReplay,
  logoutAccount,
  updateAccountCredentials,
} from '../../lib/accountClient';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { cn } from '../../lib/cn';
import {
  findArchivedMatch,
  loadArchivedMatches,
  type ArchivedMatch,
} from '../../lib/matchArchive';
import { parsePgnOrFen } from '../../lib/pgn';
import { PIECE_SETS } from '../../lib/preferences';
import { SHOP_CATALOG, type ProgressionState } from '../../lib/progression';
import { soundEngine } from '../../lib/sfx';
import { ImportAnalysisDialog } from '../arena/ImportAnalysisDialog';
import { ReviewReplayDialog } from '../arena/ReviewReplayDialog';
import { DiamondIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';
import type { AuthModalMode } from '../hud/AuthModal';
import { EmoteBubble } from '../hud/EmoteBubble';
import { RankBadge, RankPill } from '../hud/RankBadge';
import { LevelBar, type Section } from '../hud/TopNavBar';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';

interface ProfilePageProps {
  profile: ArcadeProfile;
  account: AccountProfile | null;
  preferences: UserPreferences;
  progression: ProgressionState;
  inRoom?: boolean;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onOpenAuth: (mode: AuthModalMode) => void;
  onAccountUpdated?: (next: AccountProfile) => void;
  onLogout: () => void;
  confirmSignOut: () => boolean;
  onPlay: (queue: 'normal' | 'rated') => void;
  onOpenSection: (section: Section) => void;
  onOpenSettings: () => void;
}

type HistoryFilter = 'all' | 'rated' | 'normal';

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

function formatMemberSince(ts?: number): string {
  if (!ts) return 'Public Launch Season';
  return `Joined ${new Date(ts).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
}

export function ProfilePage({
  profile,
  account,
  preferences,
  progression,
  inRoom = false,
  onUpdatePreferences,
  onOpenAuth,
  onAccountUpdated,
  onLogout,
  confirmSignOut,
  onPlay,
  onOpenSection,
  onOpenSettings,
}: ProfilePageProps) {
  const [credOpen, setCredOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState(account?.email ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [credBusy, setCredBusy] = useState(false);
  const [credNotice, setCredNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  async function handleUpdateCredentials(e: React.FormEvent) {
    e.preventDefault();
    setCredNotice(null);
    setCredBusy(true);
    const res = await updateAccountCredentials({
      currentPassword,
      newEmail: newEmail.trim() && newEmail.trim() !== account?.email ? newEmail.trim() : undefined,
      newPassword: newPassword || undefined,
    });
    setCredBusy(false);
    if (!res.ok) {
      setCredNotice({ kind: 'err', text: res.error ?? 'Could not update account security.' });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    if (res.account) onAccountUpdated?.(res.account);
    setCredNotice({ kind: 'ok', text: 'Account credentials updated.' });
  }

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [archived, setArchived] = useState<ArchivedMatch[]>(() =>
    loadArchivedMatches(account?.id ?? null),
  );
  const [reviewMatch, setReviewMatch] = useState<ArchivedMatch | null>(null);
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(preferences.nickname);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [selectedEmote, setSelectedEmote] = useState(0);
  const activeEmote = ARCADE_EMOTES[selectedEmote];

  const isRegistered = account?.kind === 'registered';
  const isGuest = !isRegistered;
  const champion = preferences.champion ?? account?.champion ?? 4;
  const displayName = account?.nickname || preferences.nickname.trim() || 'Sam';
  const pvpRating = account?.rating ?? profile.rating;
  const peakRating = account?.peakRating ?? pvpRating;
  const gamesPlayed = account?.gamesPlayed ?? 0;
  const wins = account?.wins ?? 0;
  const losses = account?.losses ?? 0;
  const draws = account?.draws ?? 0;
  const totalDecided = wins + losses + draws;
  const winRate = totalDecided > 0 ? Math.round((wins / totalDecided) * 100) : null;
  const provisional = account ? account.provisional : true;
  const tier = account?.tier ?? ratingToTier(pvpRating);
  const nextTier = nextRatingTier(pvpRating);
  const championFrame = preferences.pennantFrame === 'champion';

  const loadHistory = useCallback(async () => {
    setArchived(loadArchivedMatches(account?.id ?? null));
    if (!account) {
      setMatches([]);
      return;
    }
    setLoadingMatches(true);
    const rows = await fetchMatchHistory();
    setMatches(rows);
    setLoadingMatches(false);
  }, [account]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, account?.updatedAt]);

  useEffect(() => {
    setDraftName(preferences.nickname);
  }, [preferences.nickname]);

  function handleSaveIdentity(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = draftName.trim().slice(0, 18);
    if (cleaned) onUpdatePreferences({ nickname: cleaned });
    setEditing(false);
  }

  async function handleSignOut() {
    if (!confirmSignOut()) return;
    setSigningOut(true);
    const ok = await logoutAccount();
    setSigningOut(false);
    if (!ok) return setLogoutFailed(true);
    onLogout();
  }

  const filteredMatches = matches.filter((m) => {
    const rated = m.rated || m.ratedSeriesRound != null;
    if (filter === 'rated') return rated;
    if (filter === 'normal') return !rated;
    return true;
  });

  const boardItem =
    SHOP_CATALOG.find(
      (i) => i.category === 'boards' && i.value === (preferences.boardTheme ?? 'ivory'),
    ) ?? SHOP_CATALOG[0];
  const trailItem =
    SHOP_CATALOG.find(
      (i) => i.category === 'trails' && i.value === (preferences.trailFx ?? 'cloud'),
    ) ?? SHOP_CATALOG[4];
  const frameItem =
    SHOP_CATALOG.find(
      (i) => i.category === 'frames' && i.value === (preferences.pennantFrame ?? 'classic'),
    ) ?? SHOP_CATALOG[7];
  const pieceSet = PIECE_SETS.find((s) => s.id === preferences.pieceSet) ?? PIECE_SETS[0];

  const poolCards: ReadonlyArray<{
    id: string;
    label: string;
    subtitle: string;
    Icon: typeof Timer;
    data?: PoolRatingSummary;
    fallbackElo?: number;
  }> = [
    {
      id: 'blitz',
      label: 'Blitz',
      subtitle: '3m & 5m Ranked',
      Icon: Flame,
      data: account?.poolRatings?.blitz,
    },
    {
      id: 'bullet',
      label: 'Bullet',
      subtitle: '1m Sudden Death',
      Icon: Timer,
      data: account?.poolRatings?.bullet,
    },
    {
      id: 'series',
      label: 'First to 2 wins',
      subtitle: 'Crown Duel Sets',
      Icon: Crown,
      data: account?.poolRatings?.series,
    },
    {
      id: 'bot',
      label: 'Vs. King Simon',
      subtitle: 'Practice Rating',
      Icon: Crown,
      data: account?.poolRatings?.bot,
      fallbackElo: account?.botRating ?? DEFAULT_RATING,
    },
  ];

  const calibrationPct = Math.min(100, Math.round((Math.min(15, gamesPlayed) / 15) * 100));

  return (
    <main className="subpage" aria-label="Player Profile">
      <div className="subpage-shell grid gap-5">
        {/* Hero Identity Card */}
        <IvoryCard className="grid gap-4 p-5 sm:p-6" aria-label="Duelist summary">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div
                className={cn(
                  'relative grid size-[74px] flex-none place-items-center rounded-[20px] border-[3px] bg-surface-2 shadow-lip-sm',
                  championFrame ? 'border-amber bg-amber-tint' : 'border-sand',
                )}
                aria-hidden="true"
              >
                <img
                  src={`/assets/emote-${champion}.webp`}
                  alt=""
                  decoding="async"
                  className="size-[60px] object-contain"
                />
                {championFrame && (
                  <span className="absolute -top-2.5 -right-2 grid size-6 place-items-center rounded-full border-2 border-ink bg-amber text-[#2B1400]">
                    <Crown className="size-3.5" />
                  </span>
                )}
              </div>

              <div className="grid min-w-0 gap-1.5">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h1 className="m-0 truncate font-display text-[clamp(24px,2.4vw,32px)] leading-none font-normal text-ink">
                    {displayName}
                  </h1>
                  {isRegistered && account?.username ? (
                    <span className="font-mono text-sm font-bold text-muted">
                      @{account.username}
                    </span>
                  ) : (
                    <PillBadge tone="amber">GUEST</PillBadge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <RankPill rating={pvpRating} />
                  <PillBadge tone="mint" className="gap-1">
                    <ShieldCheck className="size-3.5" />
                    {isRegistered
                      ? account?.plan === 'pro'
                        ? 'Crown Pro'
                        : 'Free Public Access'
                      : 'Unsaved Guest Session'}
                  </PillBadge>
                  <span className="font-mono text-xs font-bold text-muted">
                    {formatMemberSince(account?.createdAt)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isGuest ? (
                <>
                  <ChunkyButton
                    variant="primary"
                    size="sm"
                    onClick={() => onOpenAuth('register')}
                  >
                    <ShieldCheck className="size-4" />
                    {account ? 'Save Progress' : 'Create Free Account'}
                  </ChunkyButton>
                  <ChunkyButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenAuth('login')}
                  >
                    <LogIn className="size-4" />
                    Sign In
                  </ChunkyButton>
                </>
              ) : (
                <>
                  <ChunkyButton variant="primary" size="sm" onClick={() => onPlay('rated')}>
                    <Swords className="size-4" />
                    Play Rated
                  </ChunkyButton>
                  <ChunkyButton
                    variant="secondary"
                    size="sm"
                    disabled={inRoom}
                    onClick={() => setEditing((v) => !v)}
                    title={
                      inRoom ? 'Identity locked during an active room' : 'Edit name and pennant'
                    }
                  >
                    <Pencil className="size-4" />
                    {editing ? 'Close Edit' : 'Edit'}
                  </ChunkyButton>
                  <ChunkyButton
                    variant="danger"
                    size="sm"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                  >
                    <LogOut className="size-4" />
                    Sign Out
                  </ChunkyButton>
                  {logoutFailed && (
                    <p
                      role="alert"
                      className="m-0 w-full text-xs font-extrabold text-crimson-lip"
                    >
                      Couldn’t sign out. Check your connection and try again.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Inline Guest Upgrade Nudge */}
          {isGuest && (
            <div className="flex items-start gap-2.5 rounded-2xl border-2 border-amber bg-amber-tint px-4 py-3 text-[13px] leading-snug font-medium text-ink">
              <span>
                Playing as Guest — create a free account anytime to lock in your{' '}
                <b>
                  {pvpRating}
                  {provisional ? '?' : ''} Elo
                </b>
                , <b>{profile.diamonds.toLocaleString()} diamonds</b>, unlocked cosmetics, and claim
                your spot on the Global Leaderboard.
              </span>
            </div>
          )}

          {/* Optional Inline Identity Editor */}
          {editing && !inRoom && (
            <form
              className="grid gap-3.5 rounded-2xl border-2 border-sand bg-surface-2 p-4"
              onSubmit={handleSaveIdentity}
            >
              <label className="grid gap-1.5 text-left">
                <span className="text-xs font-extrabold tracking-wider text-muted uppercase">
                  Display Name
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={18}
                    placeholder="Your duelist name"
                    className="h-10 min-w-0 flex-1 rounded-xl border-2 border-sand bg-surface px-3 font-sans text-sm font-semibold text-ink focus:border-cobalt focus:outline-none"
                  />
                  <ChunkyButton type="submit" variant="primary" size="sm">
                    <Check className="size-4" />
                    Save
                  </ChunkyButton>
                </div>
              </label>

              <div className="grid gap-2">
                <span className="text-xs font-extrabold tracking-wider text-muted uppercase">
                  Choose Champion Pennant
                </span>
                <div className="grid grid-cols-6 gap-2 sm:max-w-[360px]">
                  {ARCADE_EMOTES.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      aria-label={'Select ' + e.label}
                      aria-pressed={champion === e.hotkey}
                      onClick={() => onUpdatePreferences({ champion: e.hotkey })}
                      className={cn(
                        'grid aspect-square cursor-pointer place-items-center rounded-xl border-2 bg-surface p-1 transition-transform active:translate-y-0.5',
                        champion === e.hotkey
                          ? 'border-cobalt bg-cobalt-tint shadow-lip-cobalt-sm'
                          : 'border-sand hover:border-cobalt/60',
                      )}
                    >
                      <img src={e.image} alt="" className="size-10 object-contain" />
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* Level & Balances Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-sand pt-3.5">
            <div className="min-w-[220px] flex-1">
              <LevelBar profile={profile} />
            </div>
            <div className="dash-balances">
              <span className="hud-pill streak" title="Current win streak">
                <WinStreakFlameIcon value={profile.winStreak} />
                {profile.winStreak} streak
              </span>
              <span className="hud-pill diamonds" data-reward-target="diamonds" title="Diamonds">
                <DiamondIcon value={profile.diamonds} />
                {profile.diamonds.toLocaleString()}
              </span>
            </div>
          </div>
        </IvoryCard>

        {/* Elo & Mode Rating Breakdown */}
        <section
          className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]"
          aria-label="Ratings and statistics"
        >
          <IvoryCard className="grid gap-3.5 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 inline-flex items-center gap-2 font-display text-lg font-normal text-ink">
                <Trophy className="size-5 text-amber-ink" />
                Overall PvP Elo
              </h2>
              <small className="font-mono text-xs font-bold text-muted">
                {provisional ? 'Provisional (K=40)' : 'Established'}
              </small>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <RankBadge rating={pvpRating} size={60} />
              <strong className="font-mono text-[42px] leading-none font-extrabold text-ink">
                {pvpRating}
                {provisional && (
                  <span
                    className="ml-0.5 text-muted"
                    title="Provisional rating (fewer than 15 rated matches)"
                  >
                    ?
                  </span>
                )}
              </strong>
              <PillBadge tone="cobalt" className="ml-auto">
                Peak {peakRating}
              </PillBadge>
            </div>

            <div className="flex items-center justify-between gap-2 font-mono text-xs font-bold">
              <b className="text-ink">{tier}</b>
              <span className="text-muted">
                {nextTier ? `${nextTier.min - pvpRating} Elo to ${nextTier.title}` : 'Highest rank'}
              </span>
            </div>

            {provisional && (
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between font-mono text-[11px] font-bold text-muted">
                  <span>Rating calibration</span>
                  <span>{Math.min(15, gamesPlayed)} / 15 rated matches</span>
                </div>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full border border-sand bg-surface-2"
                  role="progressbar"
                  aria-label="Calibration progress"
                  aria-valuenow={Math.min(15, gamesPlayed)}
                  aria-valuemin={0}
                  aria-valuemax={15}
                >
                  <div
                    className="h-full rounded-full bg-cobalt transition-[width]"
                    style={{ width: `${calibrationPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {[
                ['Record', `${wins}W-${losses}L${draws > 0 ? `-${draws}D` : ''}`],
                ['Win Rate', winRate !== null ? `${winRate}%` : '—'],
                ['Best Streak', String(account?.bestStreak ?? profile.winStreak)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="grid gap-0.5 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2"
                >
                  <span className="font-mono text-[10px] font-extrabold tracking-wider text-muted uppercase">
                    {label}
                  </span>
                  <strong className="font-mono text-base font-extrabold text-ink">{value}</strong>
                </div>
              ))}
            </div>
          </IvoryCard>

          <div className="grid grid-cols-2 gap-3.5">
            {poolCards.map(({ id, label, subtitle, Icon, data, fallbackElo }) => {
              const elo = data?.elo ?? fallbackElo ?? null;
              const games = data?.gamesPlayed ?? 0;
              return (
                <IvoryCard key={id} className="flex flex-col justify-between gap-3 p-4">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl border-2 border-sand bg-cobalt-tint text-cobalt-lip">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="m-0 truncate font-display text-base leading-tight font-normal text-ink">
                        {label}
                      </h3>
                      <small className="block truncate text-[11px] font-bold text-muted">
                        {subtitle}
                      </small>
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <strong className="font-mono text-2xl leading-none font-extrabold text-ink">
                      {elo !== null && (games > 0 || id === 'bot') ? elo : '—'}
                    </strong>
                    <span className="font-mono text-[11px] font-bold text-muted">
                      {games > 0
                        ? `${data!.wins}W-${data!.losses}L${data!.draws ? `-${data!.draws}D` : ''}`
                        : 'Unplayed'}
                    </span>
                  </div>
                </IvoryCard>
              );
            })}
          </div>
        </section>

        {/* Lower 2-Column Area: Match History + Equipped Loadout */}
        <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
          {/* Match History */}
          <IvoryCard className="grid gap-3.5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 inline-flex items-center gap-2 font-display text-lg font-normal text-ink">
                <Timer className="size-5 text-cobalt" />
                Match History
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="inline-flex items-center gap-1 rounded-xl border-2 border-sand bg-surface-2 p-0.5"
                  role="tablist"
                  aria-label="Filter matches"
                >
                  {(['all', 'rated', 'normal'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={filter === tab}
                      onClick={() => setFilter(tab)}
                      className={cn(
                        'cursor-pointer rounded-lg px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase transition-colors',
                        filter === tab
                          ? 'bg-cobalt text-white'
                          : 'bg-transparent text-muted hover:text-ink',
                      )}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <ChunkyButton
                  variant="secondary"
                  size="sm"
                  className="size-9 px-0"
                  onClick={() => setImportOpen(true)}
                  title="Import PGN or FEN into Stockfish Analysis Studio"
                  aria-label="Import PGN or FEN"
                >
                  <FileUp className="size-4" />
                </ChunkyButton>
                <ChunkyButton
                  variant="secondary"
                  size="sm"
                  className="size-9 px-0"
                  disabled={loadingMatches}
                  onClick={() => void loadHistory()}
                  title="Refresh match history"
                  aria-label="Refresh match history"
                >
                  <RefreshCw className={cn('size-4', loadingMatches && 'queue-spin')} />
                </ChunkyButton>
              </div>
            </div>

            {loadingMatches ? (
              <p className="m-0 py-3 text-sm font-medium text-muted">Loading your recent games…</p>
            ) : filteredMatches.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-sand bg-surface-2 px-4 py-6 text-center">
                <p className="m-0 text-sm font-semibold text-muted">
                  {matches.length === 0
                    ? 'Play a Normal or Rated match to start your match history.'
                    : `No ${filter} matches yet.`}
                </p>
                <ChunkyButton
                  variant="primary"
                  size="sm"
                  onClick={() => onPlay(filter === 'normal' ? 'normal' : 'rated')}
                >
                  <Swords className="size-4" />
                  Find {filter === 'normal' ? 'Normal' : 'Rated'} Match
                </ChunkyButton>
              </div>
            ) : (
              <div className="grid gap-2">
                {filteredMatches.map((m) => {
                  const isWhite = account && m.whiteId === account.id;
                  const opp = isWhite ? m.blackName : m.whiteName;
                  const won = (isWhite && m.winner === 'w') || (!isWhite && m.winner === 'b');
                  const draw = m.winner === 'draw';
                  const before = isWhite ? m.whiteEloBefore : m.blackEloBefore;
                  const after = isWhite ? m.whiteEloAfter : m.blackEloAfter;
                  const delta =
                    m.rated && before !== null && after !== null ? after - before : null;
                  const moveCount = Math.ceil(m.plyCount / 2);
                  const savedReplay = findArchivedMatch(
                    {
                      whiteName: m.whiteName,
                      blackName: m.blackName,
                      plyCount: m.plyCount,
                      finishedAt: m.finishedAt,
                    },
                    account?.id ?? null,
                  );

                  return (
                    <div
                      key={m.id}
                      className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5"
                    >
                      <span
                        className={cn(
                          'inline-grid size-6 place-items-center rounded-md font-mono text-xs leading-none font-extrabold text-white',
                          draw ? 'bg-muted' : won ? 'bg-mint-lip' : 'bg-crimson-lip',
                        )}
                      >
                        {draw ? 'D' : won ? 'W' : 'L'}
                      </span>
                      <div className="min-w-0">
                        <strong className="block truncate text-sm font-extrabold text-ink">
                          vs {opp}
                        </strong>
                        <small className="block truncate font-mono text-[11px] font-bold text-muted">
                          {m.pool.toUpperCase()} · {m.reason} · {moveCount}{' '}
                          {moveCount === 1 ? 'move' : 'moves'}
                          {m.ratedSeriesRound != null && ` · Round ${m.ratedSeriesRound}`}
                        </small>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2 text-right">
                        {(savedReplay || m.plyCount > 0) && (
                          <button
                            type="button"
                            disabled={loadingReplayId === m.id}
                            onClick={() => {
                              if (savedReplay) {
                                setReviewMatch(savedReplay);
                                return;
                              }
                              setLoadingReplayId(m.id);
                              void fetchMatchReplay(m.id).then((replay) => {
                                setLoadingReplayId(null);
                                if (!replay) return;
                                const parsed = parsePgnOrFen(replay.pgn);
                                if (!parsed.ok) return;
                                setReviewMatch({
                                  id: replay.id,
                                  whiteName: replay.whiteName,
                                  blackName: replay.blackName,
                                  playerColor: isWhite ? 'w' : 'b',
                                  mode: 'friend',
                                  rated: replay.rated,
                                  opening: parsed.data.opening,
                                  eco: parsed.data.eco,
                                  result: {
                                    winner: replay.winner,
                                    reason: replay.reason as ArchivedMatch['result']['reason'],
                                  },
                                  moves: parsed.data.moves,
                                  finishedAt: replay.finishedAt,
                                });
                              });
                            }}
                            title="Open Stockfish 19 Post-Game Review (works cross-device)"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-sand bg-surface px-2.5 py-1 font-sans text-[11px] font-extrabold text-cobalt-lip uppercase shadow-lip-sm transition-transform hover:border-cobalt hover:bg-cobalt-tint active:translate-y-0.5 active:shadow-none disabled:opacity-50"
                          >
                            <BarChart3 className="size-3.5" />
                            {loadingReplayId === m.id ? '…' : 'Review'}
                          </button>
                        )}
                        <div className="grid justify-items-end">
                          {delta !== null ? (
                            <b className={'elo-delta ' + (delta >= 0 ? 'up' : 'down')}>
                              {m.ratedSeriesRound != null && 'Series '}
                              {delta > 0 ? `+${delta}` : delta} Elo
                            </b>
                          ) : (
                            <span className="font-mono text-[11px] font-extrabold text-muted">
                              {m.ratedSeriesRound != null ? 'Rated series' : 'Normal'}
                            </span>
                          )}
                          <small className="font-mono text-[10.5px] font-bold text-muted">
                            {formatRelativeTime(m.finishedAt)}
                          </small>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {archived.length > 0 && (
              <div className="mt-1 grid gap-2 border-t-2 border-sand pt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 font-display text-base font-normal text-ink">
                    Saved Local Replays
                  </h3>
                  <small className="font-mono text-xs font-bold text-muted">
                    {archived.length} ready to review
                  </small>
                </div>
                <div className="grid gap-2">
                  {archived.slice(0, 4).map((g) => {
                    const won = g.result.winner === g.playerColor;
                    const draw = g.result.winner === 'draw';
                    const opp = g.playerColor === 'w' ? g.blackName : g.whiteName;
                    return (
                      <div
                        key={g.id}
                        className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2"
                      >
                        <span
                          className={cn(
                            'inline-grid size-6 place-items-center rounded-md font-mono text-xs leading-none font-extrabold text-white',
                            draw ? 'bg-muted' : won ? 'bg-mint-lip' : 'bg-crimson-lip',
                          )}
                        >
                          {draw ? 'D' : won ? 'W' : 'L'}
                        </span>
                        <div className="min-w-0">
                          <strong className="block truncate text-sm font-extrabold text-ink">
                            vs {opp}
                          </strong>
                          <small className="block truncate font-mono text-[11px] font-bold text-muted">
                            {g.opening ? `${g.opening} · ` : ''}
                            {Math.ceil(g.moves.length / 2)} moves ·{' '}
                            {formatRelativeTime(g.finishedAt)}
                          </small>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReviewMatch(g)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-sand bg-surface px-2.5 py-1 font-sans text-[11px] font-extrabold text-cobalt-lip uppercase shadow-lip-sm transition-transform hover:border-cobalt hover:bg-cobalt-tint active:translate-y-0.5 active:shadow-none"
                        >
                          <BarChart3 className="size-3.5" /> Review
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </IvoryCard>

          {/* Loadout & Collection */}
          <IvoryCard className="grid gap-3.5 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 inline-flex items-center gap-2 font-display text-lg font-normal text-ink">
                <Palette className="size-5 text-amber-ink" />
                Equipped Loadout
              </h2>
              <small className="font-mono text-xs font-bold text-muted">
                {progression.ownedIds.length} / {SHOP_CATALOG.length} unlocked
              </small>
            </div>

            <div className="grid gap-2">
              {[
                { label: 'Board Theme', value: boardItem.name, swatch: boardItem.swatch },
                { label: 'Dash Trail FX', value: trailItem.name, swatch: trailItem.swatch },
                { label: 'Pennant Frame', value: frameItem.name, swatch: frameItem.swatch },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center gap-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5"
                >
                  <div className="grid size-9 shrink-0 grid-cols-3 overflow-hidden rounded-lg border-2 border-ink">
                    {row.swatch.map((c, idx) => (
                      <i key={idx} className="block size-full" style={{ background: c }} />
                    ))}
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[10.5px] font-bold text-muted uppercase">
                      {row.label}
                    </span>
                    <strong className="block truncate text-sm font-extrabold text-ink">
                      {row.value}
                    </strong>
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5">
                <div className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-sand bg-surface text-cobalt-lip">
                  <Crown className="size-4" />
                </div>
                <div className="min-w-0">
                  <span className="block font-mono text-[10.5px] font-bold text-muted uppercase">
                    Piece Set
                  </span>
                  <strong className="block truncate text-sm font-extrabold text-ink">
                    {pieceSet.label}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5">
                <div className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-sand bg-surface text-mint-ink">
                  <Puzzle className="size-4" />
                </div>
                <div className="min-w-0">
                  <span className="block font-mono text-[10.5px] font-bold text-muted uppercase">
                    Tactics &amp; Puzzles
                  </span>
                  <strong className="block truncate text-sm font-extrabold text-ink">
                    {progression.solvedPuzzles.length} solved · {progression.puzzleStreak} streak
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <ChunkyButton variant="secondary" size="sm" onClick={() => onOpenSection('Shop')}>
                <ShoppingBag className="size-4" />
                Arcade Shop
              </ChunkyButton>
              <ChunkyButton variant="secondary" size="sm" onClick={onOpenSettings}>
                <Settings className="size-4" />
                Settings
              </ChunkyButton>
            </div>
          </IvoryCard>
        </section>

        {/* Account Security & Credentials (Registered Accounts) */}
        {account?.kind === 'registered' && (
          <IvoryCard className="grid gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="m-0 inline-flex items-center gap-2 font-display text-[21px] leading-tight font-normal text-ink">
                  <ShieldCheck className="size-5 text-cobalt" />
                  Account Security
                </h2>
                <p className="m-0 text-xs font-semibold text-muted">
                  Update your recovery email or change your password.
                </p>
              </div>
              <ChunkyButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setCredOpen((v) => !v);
                  setCredNotice(null);
                  setNewEmail(account.email ?? '');
                }}
              >
                {credOpen ? 'Close' : 'Manage Email & Password'}
              </ChunkyButton>
            </div>

            {credOpen && (
              <form
                onSubmit={(e) => void handleUpdateCredentials(e)}
                className="grid gap-3 pt-1 sm:grid-cols-3"
              >
                <label className="grid gap-1 text-xs font-bold text-muted">
                  <span>Current Password *</span>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="mt-0 h-10 rounded-xl border-2 border-sand bg-surface-2 px-3 text-sm font-semibold text-ink focus:border-cobalt focus:bg-surface focus:outline-none"
                  />
                </label>
                <label className="grid gap-1 text-xs font-bold text-muted">
                  <span>Email Address</span>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-0 h-10 rounded-xl border-2 border-sand bg-surface-2 px-3 text-sm font-semibold text-ink focus:border-cobalt focus:bg-surface focus:outline-none"
                  />
                </label>
                <label className="grid gap-1 text-xs font-bold text-muted">
                  <span>New Password (optional)</span>
                  <input
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="mt-0 h-10 rounded-xl border-2 border-sand bg-surface-2 px-3 text-sm font-semibold text-ink focus:border-cobalt focus:bg-surface focus:outline-none"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-3">
                  {credNotice ? (
                    <span
                      role="status"
                      className={
                        credNotice.kind === 'ok'
                          ? 'text-xs font-extrabold text-mint-lip'
                          : 'text-xs font-extrabold text-crimson-lip'
                      }
                    >
                      {credNotice.text}
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-muted">
                      Leave New Password blank to only update email.
                    </span>
                  )}
                  <ChunkyButton type="submit" size="sm" variant="primary" disabled={credBusy}>
                    <Check className="size-4" />
                    {credBusy ? 'Saving…' : 'Save Credentials'}
                  </ChunkyButton>
                </div>
              </form>
            )}
          </IvoryCard>
        )}

        {/* Emotes & Reactions Deck */}
        <section aria-label="Emotes and reactions">
          <div className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <IvoryCard className="grid gap-3.5 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 inline-flex items-center gap-2 font-display text-lg font-normal text-ink">
                  <Smile className="size-5 text-amber-ink" />
                  Emotes &amp; Reactions
                </h2>
                <ChunkyButton
                  variant="secondary"
                  size="sm"
                  onClick={() => soundEngine.playEmote(preferences.soundEnabled, selectedEmote)}
                >
                  <Volume2 className="size-4" />
                  Replay SFX
                </ChunkyButton>
              </div>
              <div className="grid min-h-[164px] place-items-center rounded-2xl border-2 border-sand bg-surface-2 p-4">
                <EmoteBubble key={selectedEmote} emote={activeEmote} />
              </div>
              <p className="m-0 text-[13.5px] leading-snug font-medium text-muted">
                <b className="text-ink">{activeEmote.label}</b> — sends “{activeEmote.callout}” over
                your player pennant with hotkey <b className="text-ink">[{activeEmote.hotkey}]</b>{' '}
                during a match.
              </p>
            </IvoryCard>

            <IvoryCard className="grid gap-3.5 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 font-display text-lg font-normal text-ink">
                  Royal Reactions Deck
                </h2>
                <small className="font-mono text-xs font-bold text-muted">
                  6 / 6 Unlocked · Keys 1–6
                </small>
              </div>
              <div className="stickers min-h-[210px]">
                {ARCADE_EMOTES.map((e, i) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={selectedEmote === i}
                    onClick={() => {
                      setSelectedEmote(i);
                      soundEngine.playEmote(preferences.soundEnabled, i);
                    }}
                  >
                    <img src={e.image} alt={e.label} />
                    <kbd>{e.hotkey}</kbd>
                  </button>
                ))}
              </div>
            </IvoryCard>
          </div>
        </section>
      </div>
      {reviewMatch && (
        <ReviewReplayDialog
          match={reviewMatch}
          preferences={preferences}
          onClose={() => setReviewMatch(null)}
        />
      )}
      {importOpen && (
        <ImportAnalysisDialog preferences={preferences} onClose={() => setImportOpen(false)} />
      )}
    </main>
  );
}
