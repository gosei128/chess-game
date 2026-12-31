import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Crown,
  Eye,
  Flame,
  Lock,
  Shield,
  Star,
  Swords,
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
  PublicPlayerProfile,
} from '@arcade-chess/shared';
import {
  fetchPublicPlayerProfile,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
} from '../../lib/socialClient';
import type { AuthModalMode } from './AuthModal';
import { Dialog } from './NavOverlays';
import { RankBadge } from './RankBadge';
import './FriendsHubCard.css';

interface PlayerProfileModalProps {
  playerIdOrUsername: string;
  viewerAccount: AccountProfile | null;
  onClose: () => void;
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

export function PlayerProfileModal({
  playerIdOrUsername,
  viewerAccount,
  onClose,
  onFriendshipChanged,
  onChallengeFriend,
  onSpectate,
  onOpenAuth,
}: PlayerProfileModalProps) {
  const [profile, setProfile] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchPublicPlayerProfile(playerIdOrUsername);
    setProfile(data);
    setLoading(false);
  }, [playerIdOrUsername]);

  useEffect(() => {
    void load();
  }, [load]);

  const isRegisteredViewer = viewerAccount?.kind === 'registered';

  async function handleAddFriend() {
    if (!profile) return;
    if (!isRegisteredViewer) {
      onClose();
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

  return (
    <Dialog
      title={profile ? `${profile.nickname}’s Profile` : 'Player Profile'}
      onClose={onClose}
      className="dialog-player-profile"
    >
      {loading ? (
        <div className="pp-loading">Loading player dossier…</div>
      ) : !profile ? (
        <div className="pp-empty">
          <strong>Player not found</strong>
          <p>We couldn’t load this player’s profile right now.</p>
        </div>
      ) : (
        <div className="pp-shell">
          {/* Hero Identity Strip */}
          <div className="pp-hero">
            <div className="pp-avatar-wrap">
              <img
                src={`/assets/emote-${profile.champion}.webp`}
                alt=""
                className="pp-avatar"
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

            <div className="pp-identity">
              <div className="pp-name-row">
                <h3>{profile.nickname}</h3>
                {profile.isSeed && <span className="pp-house-tag">House Rival</span>}
                <span className="pp-level-tag">Lv. {profile.level}</span>
              </div>
              <div className="pp-meta-row">
                {profile.username && <span className="pp-handle">@{profile.username}</span>}
                <span className="pp-rank-inline">
                  <RankBadge rating={profile.rating} size={18} />
                  <b>{profile.tier}</b> · {profile.rating}
                  {profile.provisional ? '?' : ''} Elo
                </span>
                <span className="pp-joined">Joined {formatMemberSince(profile.createdAt)}</span>
              </div>
            </div>

            {/* Relationship / Friend Actions */}
            <div className="pp-actions">
              {profile.friendship === 'self' ? (
                <span className="pp-status-pill">Your Profile</span>
              ) : profile.isSeed ? (
                <span className="pp-status-pill muted">Bot Ladder Rival</span>
              ) : profile.friendship === 'friends' ? (
                <>
                  {onChallengeFriend && (
                    <button
                      type="button"
                      className="primary pp-btn"
                      onClick={() => {
                        onClose();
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
                        });
                      }}
                    >
                      <Swords /> Challenge
                    </button>
                  )}
                  {profile.activeRoomCode && onSpectate && (
                    <button
                      type="button"
                      className="soft pp-btn"
                      onClick={() => {
                        onClose();
                        onSpectate(profile.activeRoomCode!);
                      }}
                    >
                      <Eye /> Watch
                    </button>
                  )}
                  <button
                    type="button"
                    className="soft pp-btn"
                    disabled={busy}
                    onClick={() => void handleRemove()}
                    title="Remove friend"
                  >
                    <UserMinus /> Unfriend
                  </button>
                </>
              ) : profile.friendship === 'incoming' ? (
                <>
                  <button
                    type="button"
                    className="primary pp-btn pp-accept-btn"
                    disabled={busy}
                    onClick={() => void handleRespond(true)}
                  >
                    <Check /> Accept Friend
                  </button>
                  <button
                    type="button"
                    className="soft pp-btn"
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
                    className="soft pp-btn"
                    disabled={busy}
                    onClick={() => void handleRemove()}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="primary pp-btn"
                  disabled={busy}
                  onClick={() => void handleAddFriend()}
                >
                  {isRegisteredViewer ? <UserPlus /> : <UserCheck />}
                  {isRegisteredViewer ? 'Add Friend' : 'Sign In to Add'}
                </button>
              )}
            </div>
          </div>

          {notice && (
            <p className={'pp-notice ' + notice.kind} role="status">
              {notice.text}
            </p>
          )}

          {/* Core Stats Strip */}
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

          {/* Achievements Section */}
          <section className="pp-section" aria-label="Player achievements">
            <div className="pp-section-head">
              <h4>
                <Award /> Achievements
              </h4>
              <span className="pp-ach-count">
                {unlockedCount} / {profile.achievements.length} Unlocked
              </span>
            </div>
            <div className="pp-ach-grid">
              {profile.achievements.map((ach) => {
                const pct = Math.min(100, Math.round((ach.progress / Math.max(1, ach.target)) * 100));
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

          {/* Recent Matches Preview */}
          {profile.recentMatches.length > 0 && (
            <section className="pp-section" aria-label="Recent matches">
              <div className="pp-section-head">
                <h4>
                  <Trophy /> Recent Duels
                </h4>
                <span className="pp-ach-count">Last {profile.recentMatches.length}</span>
              </div>
              <div className="pp-matches-list">
                {profile.recentMatches.slice(0, 4).map((m) => {
                  const isWhite = m.whiteId === profile.id;
                  const opp = isWhite ? m.blackName : m.whiteName;
                  const outcome =
                    m.winner === 'draw'
                      ? 'draw'
                      : (m.winner === 'w' && isWhite) || (m.winner === 'b' && !isWhite)
                        ? 'win'
                        : 'loss';
                  return (
                    <div key={m.id} className="pp-match-row">
                      <span className={'hub-wl-badge ' + outcome}>
                        {outcome === 'win' ? 'W' : outcome === 'loss' ? 'L' : 'D'}
                      </span>
                      <div className="pp-match-copy">
                        <b>vs {opp}</b>
                        <small>
                          {m.pool.toUpperCase()} · {m.rated ? 'Rated' : 'Normal'} ·{' '}
                          {Math.ceil(m.plyCount / 2)} moves
                        </small>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}
