import { useCallback, useEffect, useState, type ReactNode } from 'react';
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
import type { AuthModalMode } from '../hud/AuthModal';
import { RankBadge, RankPill } from '../hud/RankBadge';
import '../hud/FriendsHubCard.css';
import './PlayerProfilePage.css';

interface PlayerProfilePageProps {
  playerIdOrUsername: string;
  viewerAccount: AccountProfile | null;
  backLabel?: string;
  onBack: () => void;
  onSelectPlayer: (idOrUsername: string) => void;
  onFriendshipChanged?: () => void;
  onChallengeFriend?: (friend: FriendEntry) => void;
  onSpectate?: (roomCode: string) => void;
  onOpenAuth?: (mode: AuthModalMode) => void;
}

function AchievementIcon({ icon }: { icon: PlayerAchievement['icon'] }) {
  switch (icon) {
    case 'crown':
      return <Crown />;
    case 'flame':
      return <Flame />;
    case 'swords':
      return <Swords />;
    case 'shield':
      return <Shield />;
    case 'star':
      return <Star />;
    default:
      return <Trophy />;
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

  // Quick player search bar in the page header
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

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
          icon: <Flame />,
          summary: profile.poolRatings.blitz,
        },
        {
          id: 'bullet',
          label: 'Bullet',
          sub: '1 min sprint',
          icon: <Timer />,
          summary: profile.poolRatings.bullet,
        },
        {
          id: 'series',
          label: 'Best of 3',
          sub: 'Series ladder',
          icon: <Swords />,
          summary: profile.poolRatings.series,
        },
        {
          id: 'bot',
          label: 'Vs. King',
          sub: 'Bot ladder',
          icon: <Bot />,
          summary: profile.poolRatings.bot,
          fallbackElo: profile.botRating,
        },
      ]
    : [];

  return (
    <main className="subpage player-profile-page">
      <div className="subpage-shell player-page-shell">
        {/* Top Page Bar: Back + Quick Search Another Player */}
        <header className="player-page-topbar">
          <button type="button" className="soft player-back-btn" onClick={onBack}>
            <ArrowLeft />
            {backLabel}
          </button>

          <div className="player-quick-search">
            <div className="friends-search-wrap">
              <Search className="friends-search-ico" aria-hidden="true" />
              <input
                type="text"
                className="friends-search-input"
                aria-label="Search another player"
                placeholder="Find another player…"
                value={query}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
              />
              {query && (
                <button
                  type="button"
                  className="friends-search-clear"
                  onClick={() => {
                    setQuery('');
                    setSearchResults([]);
                  }}
                  aria-label="Clear player search"
                >
                  <X />
                </button>
              )}
            </div>

            {searchOpen && query.trim().length > 0 && (
              <div className="player-search-dropdown" role="listbox" aria-label="Matching players">
                {searchResults.length === 0 ? (
                  <p className="player-dropdown-empty">No players matched “{query.trim()}”</p>
                ) : (
                  searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="player-dropdown-row"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setQuery('');
                        setSearchOpen(false);
                        onSelectPlayer(p.id);
                      }}
                    >
                      <img
                        src={`/assets/emote-${p.champion}.webp`}
                        alt=""
                        className="player-dropdown-avatar"
                      />
                      <span className="player-dropdown-copy">
                        <b>{p.nickname}</b>
                        <small>
                          <RankBadge rating={p.rating} size={13} />
                          {p.rating} Elo{p.username ? ` · @${p.username}` : ''}
                        </small>
                      </span>
                      <span className="player-dropdown-go">View</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </header>

        {loading ? (
          <div className="dash-card player-state-card">
            <strong>Loading player profile…</strong>
            <p>Fetching Elo pools, achievements, and recent duels.</p>
          </div>
        ) : !profile ? (
          <div className="dash-card player-state-card">
            <strong>Player not found</strong>
            <p>This profile doesn’t exist or may have been removed.</p>
            <button type="button" className="primary" onClick={onBack}>
              Return to Play Hub
            </button>
          </div>
        ) : (
          <>
            {/* Hero Identity Card */}
            <section className="dash-card player-hero-card" aria-label="Player overview">
              <div className="player-hero-left">
                <div className="player-hero-avatar-wrap">
                  <img
                    src={`/assets/emote-${profile.champion}.webp`}
                    alt=""
                    className="player-hero-avatar"
                    decoding="async"
                  />
                  <span
                    className={'status-dot ' + profile.status}
                    title={
                      profile.status === 'in-match'
                        ? 'In a live match'
                        : profile.status === 'online'
                          ? 'Online now'
                          : 'Offline'
                    }
                  />
                </div>

                <div className="player-hero-copy">
                  <div className="player-hero-title-row">
                    <h1>{profile.nickname}</h1>
                    <span className="pp-level-tag">Lv. {profile.level}</span>
                    {profile.isSeed && <span className="pp-house-tag">House Rival</span>}
                    <span className={'player-presence-badge ' + profile.status}>
                      <i aria-hidden="true" />
                      {profile.status === 'in-match'
                        ? 'In Match'
                        : profile.status === 'online'
                          ? 'Online'
                          : 'Offline'}
                    </span>
                  </div>

                  <div className="player-hero-meta">
                    {profile.username && <span className="pp-handle">@{profile.username}</span>}
                    <RankPill rating={profile.rating} />
                    <span className="player-elo-chip">
                      {profile.rating}
                      {profile.provisional ? '?' : ''} Elo
                    </span>
                    <span className="pp-joined">Joined {formatMemberSince(profile.createdAt)}</span>
                  </div>
                </div>
              </div>

              <div className="player-hero-actions">
                {profile.friendship === 'self' ? (
                  <span className="pp-status-pill">Your Profile</span>
                ) : profile.isSeed ? (
                  <span className="pp-status-pill muted">Bot Ladder Rival</span>
                ) : profile.friendship === 'friends' ? (
                  <>
                    {onChallengeFriend && (
                      <button
                        type="button"
                        className="primary"
                        onClick={() =>
                          onChallengeFriend({
                            id: profile.id,
                            username: profile.username,
                            nickname: profile.nickname,
                            champion: profile.champion,
                            rating: profile.rating,
                            tier: profile.tier,
                            level: profile.level,
                            status: profile.status,
                            activeRoomCode: profile.activeRoomCode,
                          })
                        }
                      >
                        <Swords /> Challenge
                      </button>
                    )}
                    {profile.activeRoomCode && onSpectate && (
                      <button
                        type="button"
                        className="soft"
                        onClick={() => onSpectate(profile.activeRoomCode!)}
                      >
                        <Eye /> Watch Live
                      </button>
                    )}
                    <button
                      type="button"
                      className="soft"
                      disabled={busy}
                      onClick={() => void handleRemove()}
                    >
                      <UserMinus /> Unfriend
                    </button>
                  </>
                ) : profile.friendship === 'incoming' ? (
                  <>
                    <button
                      type="button"
                      className="primary pp-accept-btn"
                      disabled={busy}
                      onClick={() => void handleRespond(true)}
                    >
                      <Check /> Accept Friend
                    </button>
                    <button
                      type="button"
                      className="soft"
                      disabled={busy}
                      onClick={() => void handleRespond(false)}
                    >
                      <X /> Decline
                    </button>
                  </>
                ) : profile.friendship === 'outgoing' ? (
                  <>
                    <span className="pp-status-pill pending">
                      <Clock /> Request Sent
                    </span>
                    <button
                      type="button"
                      className="soft"
                      disabled={busy}
                      onClick={() => void handleRemove()}
                    >
                      Cancel Request
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => void handleAddFriend()}
                  >
                    {isRegisteredViewer ? <UserPlus /> : <UserCheck />}
                    {isRegisteredViewer ? 'Add Friend' : 'Sign In to Add'}
                  </button>
                )}
              </div>
            </section>

            {notice && (
              <p className={'pp-notice ' + notice.kind} role="status">
                {notice.text}
              </p>
            )}

            {/* Main 2-Column Stage: Left Stats + Achievements · Right Recent Duels */}
            <div className="player-page-grid">
              <div className="player-main-col">
                {/* Performance & Rating Pools Card */}
                <section className="dash-card player-card-block" aria-label="Ratings and stats">
                  <div className="dash-card-head">
                    <h2>
                      <Trophy />
                      Ratings &amp; Performance
                    </h2>
                    <small>{totalGames} Total Duels</small>
                  </div>

                  <div className="pp-stats-grid">
                    <div className="pp-stat">
                      <span>Current Elo</span>
                      <strong>{profile.rating}</strong>
                    </div>
                    <div className="pp-stat">
                      <span>Peak Elo</span>
                      <strong>{profile.peakRating}</strong>
                    </div>
                    <div className="pp-stat">
                      <span>Record ({winRate}% W)</span>
                      <strong>
                        {profile.wins}W · {profile.losses}L · {profile.draws}D
                      </strong>
                    </div>
                    <div className="pp-stat">
                      <span>Best Streak</span>
                      <strong>
                        <Flame className="pp-flame" /> {profile.bestStreak}
                      </strong>
                    </div>
                  </div>

                  <div className="player-pools-grid">
                    {poolCards.map((pc) => {
                      const elo = pc.summary?.elo ?? pc.fallbackElo;
                      const games = pc.summary?.gamesPlayed ?? 0;
                      return (
                        <div key={pc.id} className="player-pool-tile">
                          <div className="player-pool-head">
                            <span className="player-pool-ico">{pc.icon}</span>
                            <div>
                              <b>{pc.label}</b>
                              <small>{pc.sub}</small>
                            </div>
                          </div>
                          <div className="player-pool-val">
                            <strong>{elo !== undefined ? elo : '—'}</strong>
                            <span>
                              {games > 0
                                ? `${pc.summary!.wins}W-${pc.summary!.losses}L`
                                : elo !== undefined
                                  ? 'Active'
                                  : 'Unrated'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Achievements Showcase Card */}
                <section className="dash-card player-card-block" aria-label="Achievements">
                  <div className="dash-card-head">
                    <h2>
                      <Award />
                      Achievements
                    </h2>
                    <div className="player-ach-meta">
                      <span className="pp-ach-count">
                        {unlockedCount} / {profile.achievements.length} Unlocked
                      </span>
                    </div>
                  </div>

                  <div className="pp-ach-grid">
                    {profile.achievements.map((ach) => {
                      const pct = Math.min(
                        100,
                        Math.round((ach.progress / Math.max(1, ach.target)) * 100),
                      );
                      return (
                        <div
                          key={ach.id}
                          className={
                            'pp-ach-card ' + ach.tier + (ach.unlocked ? ' unlocked' : ' locked')
                          }
                        >
                          <div className="pp-ach-ico" aria-hidden="true">
                            {ach.unlocked ? <AchievementIcon icon={ach.icon} /> : <Lock />}
                          </div>
                          <div className="pp-ach-body">
                            <div className="pp-ach-top">
                              <strong>{ach.title}</strong>
                              <small>
                                {ach.unlocked ? 'Unlocked' : `${ach.progress}/${ach.target}`}
                              </small>
                            </div>
                            <p>{ach.description}</p>
                            {!ach.unlocked && (
                              <div className="pp-ach-bar">
                                <span style={{ width: `${pct}%` }} />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Right Column: Recent Duels */}
              <aside className="player-side-col">
                <section className="dash-card player-card-block" aria-label="Recent duels">
                  <div className="dash-card-head">
                    <h2>
                      <Swords />
                      Recent Duels
                    </h2>
                    <small>
                      {profile.recentMatches.length > 0
                        ? `Last ${profile.recentMatches.length}`
                        : '0 Recorded'}
                    </small>
                  </div>

                  {profile.recentMatches.length === 0 ? (
                    <div className="friends-empty-box">
                      <strong>No recent duels recorded</strong>
                      <p>
                        {profile.friendship === 'friends'
                          ? `Challenge ${profile.nickname} to start a match history together!`
                          : `Recorded games played by ${profile.nickname} will appear here.`}
                      </p>
                    </div>
                  ) : (
                    <div className="player-duels-list">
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
                          <div key={m.id} className="pp-match-row">
                            <span className={'hub-wl-badge ' + outcome}>
                              {outcome === 'win' ? 'W' : outcome === 'loss' ? 'L' : 'D'}
                            </span>
                            <div className="pp-match-copy">
                              <b>vs {opp}</b>
                              <small>
                                {m.pool.toUpperCase()} · {Math.ceil(m.plyCount / 2)}m ·{' '}
                                {formatRelativeTime(m.finishedAt)}
                              </small>
                            </div>
                            <span
                              className={
                                'hub-delta-tag ' +
                                (delta !== null ? (delta >= 0 ? 'up' : 'down') : '')
                              }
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
                </section>
              </aside>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
