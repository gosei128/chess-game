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
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { PIECE_SETS } from '../../lib/preferences';
import { SHOP_CATALOG, type ProgressionState } from '../../lib/progression';
import { fetchMatchHistory, fetchMatchReplay, logoutAccount, updateAccountCredentials } from '../../lib/accountClient';
import { ChunkyButton, IvoryCard } from '../ui';
import {
  findArchivedMatch,
  loadArchivedMatches,
  type ArchivedMatch,
} from '../../lib/matchArchive';
import { parsePgnOrFen } from '../../lib/pgn';
import { ImportAnalysisDialog } from '../arena/ImportAnalysisDialog';
import { ReviewReplayDialog } from '../arena/ReviewReplayDialog';
import { soundEngine } from '../../lib/sfx';
import { EmoteBubble } from '../hud/EmoteBubble';
import { RankBadge, RankPill } from '../hud/RankBadge';
import {
  DiamondIcon,
  WinStreakFlameIcon,
} from '../hud/ArcadeIcons';
import { LevelBar, type Section } from '../hud/TopNavBar';
import type { AuthModalMode } from '../hud/AuthModal';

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
  const [archived, setArchived] = useState<ArchivedMatch[]>(() => loadArchivedMatches(account?.id ?? null));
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

  return (
    <main className="subpage" aria-label="Player Profile">
      <div className="subpage-shell profile-shell">
        {/* Hero Identity Card */}
        <section className="dash-card profile-hero-card" aria-label="Duelist summary">
          <div className="profile-hero-top">
            <div className="profile-identity-cluster">
              <div
                className={'profile-pennant-frame' + (championFrame ? ' champion' : '')}
                aria-hidden="true"
              >
                <img src={`/assets/emote-${champion}.webp`} alt="" decoding="async" />
                {championFrame && (
                  <span className="profile-pennant-crown">
                    <Crown />
                  </span>
                )}
              </div>

              <div className="profile-name-block">
                <div className="profile-title-row">
                  <h1>{displayName}</h1>
                  {isRegistered && account?.username ? (
                    <span className="profile-handle">@{account.username}</span>
                  ) : (
                    <span className="profile-guest-chip">GUEST</span>
                  )}
                </div>

                <div className="profile-badges-row">
                  <RankPill rating={pvpRating} />
                  <span className="profile-plan-badge">
                    <ShieldCheck />
                    {isRegistered
                      ? account?.plan === 'pro'
                        ? 'Crown Pro'
                        : 'Free Public Access'
                      : 'Unsaved Guest Session'}
                  </span>
                  <span className="profile-joined">{formatMemberSince(account?.createdAt)}</span>
                </div>
              </div>
            </div>

            <div className="profile-hero-actions">
              {isGuest ? (
                <>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onOpenAuth('register')}
                  >
                    <ShieldCheck />
                    {account ? 'Save Progress' : 'Create Free Account'}
                  </button>
                  <button type="button" className="soft" onClick={() => onOpenAuth('login')}>
                    <LogIn />
                    Sign In
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="primary" onClick={() => onPlay('rated')}>
                    <Swords />
                    Play Rated
                  </button>
                  <button
                    type="button"
                    className="soft"
                    disabled={inRoom}
                    onClick={() => setEditing((v) => !v)}
                    title={inRoom ? 'Identity locked during an active room' : 'Edit name and pennant'}
                  >
                    <Pencil />
                    {editing ? 'Close Edit' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                  >
                    <LogOut />
                    Sign Out
                  </button>
                  {logoutFailed && <p role="alert">Couldn’t sign out. Check your connection and try again.</p>}
                </>
              )}
            </div>
          </div>

          {/* Inline Guest Upgrade Nudge */}
          {isGuest && (
            <div className="profile-guest-strip">
              <span>
                Playing as Guest — create a free account anytime to lock in your{' '}
                <b>
                  {pvpRating}
                  {provisional ? '?' : ''} Elo
                </b>
                , <b>{profile.diamonds.toLocaleString()} diamonds</b>, unlocked cosmetics, and claim your
                spot on the Global Leaderboard.
              </span>
            </div>
          )}

          {/* Optional Inline Identity Editor */}
          {editing && !inRoom && (
            <form className="profile-editor" onSubmit={handleSaveIdentity}>
              <label className="auth-field">
                <span>Display Name</span>
                <div className="profile-editor-row">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={18}
                    placeholder="Your duelist name"
                  />
                  <button type="submit" className="primary">
                    <Check />
                    Save
                  </button>
                </div>
              </label>
              <div className="profile-champ-picker">
                <span>Choose Champion Pennant</span>
                <div className="profile-champ-grid">
                  {ARCADE_EMOTES.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className={'profile-champ-btn' + (champion === e.hotkey ? ' active' : '')}
                      aria-label={'Select ' + e.label}
                      aria-pressed={champion === e.hotkey}
                      onClick={() => onUpdatePreferences({ champion: e.hotkey })}
                    >
                      <img src={e.image} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* Level & Balances Strip */}
          <div className="profile-progress-strip">
            <div className="profile-level-wrap">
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
        </section>

        {/* Elo & Mode Rating Breakdown */}
        <section className="profile-ratings-section" aria-label="Ratings and statistics">
          <div className="dash-card profile-elo-hero">
            <div className="dash-card-head">
              <h2>
                <Trophy /> Overall PvP Elo
              </h2>
              <small>{provisional ? 'Provisional (K=40)' : 'Established'}</small>
            </div>
            <div className="profile-elo-big">
              <RankBadge rating={pvpRating} size={60} />
              <strong>
                {pvpRating}
                {provisional && <span className="provisional-mark" title="Provisional rating (fewer than 15 rated matches)">?</span>}
              </strong>
              <span className="profile-elo-peak">Peak {peakRating}</span>
            </div>
            <div className="profile-cal-head">
              <b>{tier}</b>
              <span>{nextTier ? `${nextTier.min - pvpRating} Elo to ${nextTier.title}` : 'Highest rank'}</span>
            </div>

            {provisional && (
              <div className="profile-calibration">
                <div className="profile-cal-head">
                  <span>Rating calibration</span>
                  <span>{Math.min(15, gamesPlayed)} / 15 rated matches</span>
                </div>
                <progress value={Math.min(15, gamesPlayed)} max={15} aria-label="Calibration progress" />
              </div>
            )}

            <div className="profile-kpi-row">
              <div>
                <span>Record</span>
                <strong>
                  {wins}W-{losses}L{draws > 0 ? `-${draws}D` : ''}
                </strong>
              </div>
              <div>
                <span>Win Rate</span>
                <strong>{winRate !== null ? `${winRate}%` : '—'}</strong>
              </div>
              <div>
                <span>Best Streak</span>
                <strong>{account?.bestStreak ?? profile.winStreak}</strong>
              </div>
            </div>
          </div>

          <div className="profile-pools-grid">
            {poolCards.map(({ id, label, subtitle, Icon, data, fallbackElo }) => {
              const elo = data?.elo ?? fallbackElo ?? null;
              const games = data?.gamesPlayed ?? 0;
              return (
                <article key={id} className="dash-card profile-pool-card">
                  <div className="profile-pool-head">
                    <span className="profile-pool-icon">
                      <Icon />
                    </span>
                    <div>
                      <h3>{label}</h3>
                      <small>{subtitle}</small>
                    </div>
                  </div>
                  <div className="profile-pool-elo">
                    <strong>{elo !== null && (games > 0 || id === 'bot') ? elo : '—'}</strong>
                    <span>
                      {games > 0
                        ? `${data!.wins}W-${data!.losses}L${data!.draws ? `-${data!.draws}D` : ''}`
                        : 'Unplayed'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Lower 2-Column Area: Match History + Equipped Loadout */}
        <section className="profile-lower-grid">
          {/* Match History */}
          <div className="dash-card profile-history-card">
            <div className="dash-card-head">
              <h2>
                <Timer /> Match History
              </h2>
              <div className="profile-history-controls">
                <div className="profile-filter-tabs" role="tablist" aria-label="Filter matches">
                  {(['all', 'rated', 'normal'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={filter === tab}
                      className={filter === tab ? 'active' : ''}
                      onClick={() => setFilter(tab)}
                    >
                      {tab[0].toUpperCase() + tab.slice(1)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="soft profile-refresh-btn"
                  onClick={() => setImportOpen(true)}
                  title="Import PGN or FEN into Stockfish Analysis Studio"
                  aria-label="Import PGN or FEN"
                >
                  <FileUp />
                </button>
                <button
                  type="button"
                  className="soft profile-refresh-btn"
                  disabled={loadingMatches}
                  onClick={() => void loadHistory()}
                  title="Refresh match history"
                  aria-label="Refresh match history"
                >
                  <RefreshCw className={loadingMatches ? 'queue-spin' : undefined} />
                </button>
              </div>
            </div>

            {loadingMatches ? (
              <p className="profile-empty-note">Loading your recent games…</p>
            ) : filteredMatches.length === 0 ? (
              <div className="profile-empty-state">
                <p>
                  {matches.length === 0
                    ? 'Play a Normal or Rated match to start your match history.'
                    : `No ${filter} matches yet.`}
                </p>
                <button type="button" className="primary" onClick={() => onPlay(filter === 'normal' ? 'normal' : 'rated')}>
                  <Swords />
                  Find {filter === 'normal' ? 'Normal' : 'Rated'} Match
                </button>
              </div>
            ) : (
              <div className="profile-match-rows">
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
                  const savedReplay = findArchivedMatch({
                    whiteName: m.whiteName,
                    blackName: m.blackName,
                    plyCount: m.plyCount,
                    finishedAt: m.finishedAt,
                  }, account?.id ?? null);

                  return (
                    <div key={m.id} className="profile-match-item">
                      <span className={'auth-res ' + (draw ? 'draw' : won ? 'win' : 'loss')}>
                        {draw ? 'D' : won ? 'W' : 'L'}
                      </span>
                      <div className="profile-match-main">
                        <strong>vs {opp}</strong>
                        <small>
                          {m.pool.toUpperCase()} · {m.reason} · {moveCount}{' '}
                          {moveCount === 1 ? 'move' : 'moves'}
                          {m.ratedSeriesRound != null && ` · Round ${m.ratedSeriesRound}`}
                        </small>
                      </div>
                      <div className="profile-match-right">
                        {(savedReplay || m.plyCount > 0) && (
                          <button
                            type="button"
                            className="profile-review-btn"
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
                          >
                            <BarChart3 /> {loadingReplayId === m.id ? '…' : 'Review'}
                          </button>
                        )}
                        {delta !== null ? (
                          <b className={'elo-delta ' + (delta >= 0 ? 'up' : 'down')}>
                            {m.ratedSeriesRound != null && 'Series '}{delta > 0 ? `+${delta}` : delta} Elo
                          </b>
                        ) : (
                          <span className="profile-casual-tag">{m.ratedSeriesRound != null ? 'Rated series' : 'Normal'}</span>
                        )}
                        <small>{formatRelativeTime(m.finishedAt)}</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {archived.length > 0 && (
              <div className="profile-archive-strip">
                <div className="profile-archive-head">
                  <h3>Saved Local Replays</h3>
                  <small>{archived.length} ready to review</small>
                </div>
                <div className="profile-archive-list">
                  {archived.slice(0, 4).map((g) => {
                    const won = g.result.winner === g.playerColor;
                    const draw = g.result.winner === 'draw';
                    const opp = g.playerColor === 'w' ? g.blackName : g.whiteName;
                    return (
                      <div key={g.id} className="profile-archive-row">
                        <span className={'auth-res ' + (draw ? 'draw' : won ? 'win' : 'loss')}>
                          {draw ? 'D' : won ? 'W' : 'L'}
                        </span>
                        <div className="profile-match-main">
                          <strong>vs {opp}</strong>
                          <small>
                            {g.opening ? `${g.opening} · ` : ''}
                            {Math.ceil(g.moves.length / 2)} moves · {formatRelativeTime(g.finishedAt)}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="profile-review-btn"
                          onClick={() => setReviewMatch(g)}
                        >
                          <BarChart3 /> Review
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Loadout & Collection */}
          <div className="dash-card profile-loadout-card">
            <div className="dash-card-head">
              <h2>
                <Palette /> Equipped Loadout
              </h2>
              <small>
                {progression.ownedIds.length} / {SHOP_CATALOG.length} unlocked
              </small>
            </div>

            <div className="profile-loadout-list">
              <div className="profile-loadout-row">
                <div className="profile-swatch">
                  {boardItem.swatch.map((c, idx) => (
                    <i key={idx} style={{ background: c }} />
                  ))}
                </div>
                <div>
                  <span>Board Theme</span>
                  <strong>{boardItem.name}</strong>
                </div>
              </div>

              <div className="profile-loadout-row">
                <div className="profile-swatch">
                  {trailItem.swatch.map((c, idx) => (
                    <i key={idx} style={{ background: c }} />
                  ))}
                </div>
                <div>
                  <span>Dash Trail FX</span>
                  <strong>{trailItem.name}</strong>
                </div>
              </div>

              <div className="profile-loadout-row">
                <div className="profile-swatch">
                  {frameItem.swatch.map((c, idx) => (
                    <i key={idx} style={{ background: c }} />
                  ))}
                </div>
                <div>
                  <span>Pennant Frame</span>
                  <strong>{frameItem.name}</strong>
                </div>
              </div>

              <div className="profile-loadout-row">
                <div className="profile-icon-pill">
                  <Crown />
                </div>
                <div>
                  <span>Piece Set</span>
                  <strong>{pieceSet.label}</strong>
                </div>
              </div>

              <div className="profile-loadout-row">
                <div className="profile-icon-pill">
                  <Puzzle />
                </div>
                <div>
                  <span>Tactics &amp; Puzzles</span>
                  <strong>
                    {progression.solvedPuzzles.length} solved · {progression.puzzleStreak} streak
                  </strong>
                </div>
              </div>
            </div>

            <div className="pair profile-loadout-actions">
              <button type="button" className="soft" onClick={() => onOpenSection('Shop')}>
                <ShoppingBag />
                Arcade Shop
              </button>
              <button type="button" className="soft" onClick={onOpenSettings}>
                <Settings />
                Settings
              </button>
            </div>
          </div>
        </section>

        {/* Account Security & Credentials (Registered Accounts) */}
        {account?.kind === 'registered' && (
          <IvoryCard className="gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="inline-flex items-center gap-2 font-display text-[21px] leading-tight font-normal text-ink">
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
                    <Check />
                    {credBusy ? 'Saving…' : 'Save Credentials'}
                  </ChunkyButton>
                </div>
              </form>
            )}
          </IvoryCard>
        )}

        {/* Emotes & Reactions Deck (moved inside Profile) */}
        <section className="profile-emotes-section" aria-label="Emotes and reactions">
          <div className="emotes-page-grid">
            <div className="dash-card emote-showcase-card">
              <div className="dash-card-head">
                <h2>
                  <Smile /> Emotes &amp; Reactions
                </h2>
                <button
                  type="button"
                  className="soft profile-emote-sfx"
                  onClick={() => soundEngine.playEmote(preferences.soundEnabled, selectedEmote)}
                >
                  <Volume2 />
                  Replay SFX
                </button>
              </div>
              <div className="emote-stage-well">
                <EmoteBubble key={selectedEmote} emote={activeEmote} />
              </div>
              <p className="emote-caption">
                <b>{activeEmote.label}</b> — sends “{activeEmote.callout}” over your player pennant
                with hotkey <b>[{activeEmote.hotkey}]</b> during a match.
              </p>
            </div>

            <div className="dash-card">
              <div className="dash-card-head">
                <h2>Royal Reactions Deck</h2>
                <small>6 / 6 Unlocked · Keys 1–6</small>
              </div>
              <div className="stickers emotes-gallery">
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
            </div>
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
        <ImportAnalysisDialog
          preferences={preferences}
          onClose={() => setImportOpen(false)}
        />
      )}
    </main>
  );
}
