import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  RefreshCw,
  ShieldCheck,
  Swords,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AccountProfile,
  FriendEntry,
  FriendsOverview,
  LiveRoomSummary,
  PresenceSnapshot,
} from '@arcade-chess/shared';
import { ARCADE_EMOTES } from '../../lib/arcadeState';
import {
  fetchFriendsOverview,
  fetchLiveRooms,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
} from '../../lib/socialClient';
import type { AuthModalMode } from './AuthModal';
import { Dialog } from './NavOverlays';
import { InlineRank } from './RankBadge';

export type SocialTab = 'live' | 'friends';

interface SocialArenaModalProps {
  initialTab?: SocialTab;
  account: AccountProfile | null;
  presence: PresenceSnapshot | null;
  onClose: () => void;
  onSpectate: (roomCode: string) => void;
  onChallengeFriend: (friend: FriendEntry) => void;
  onOpenAuth: (mode: AuthModalMode) => void;
  onPresenceDirty: () => void;
}

function formatClockTag(room: LiveRoomSummary): string {
  if (room.seconds === 0) return 'Untimed';
  const base = `${room.seconds / 60}m`;
  return room.increment ? `${base}+${room.increment}` : base;
}

function championImage(champ: number): string {
  const idx = ((champ || 4) - 1 + ARCADE_EMOTES.length) % ARCADE_EMOTES.length;
  return ARCADE_EMOTES[idx].image;
}

export function SocialArenaModal({
  initialTab = 'live',
  account,
  presence,
  onClose,
  onSpectate,
  onChallengeFriend,
  onOpenAuth,
  onPresenceDirty,
}: SocialArenaModalProps) {
  const [tab, setTab] = useState<SocialTab>(initialTab);
  const [rooms, setRooms] = useState<LiveRoomSummary[]>([]);
  const [friendsData, setFriendsData] = useState<FriendsOverview>({
    friends: [],
    incoming: [],
    outgoing: [],
  });
  const [loading, setLoading] = useState(true);
  const [usernameInput, setUsernameInput] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isRegistered = account?.kind === 'registered';

  const loadData = useCallback(async () => {
    setLoading(true);
    const [liveList, overview] = await Promise.all([
      fetchLiveRooms(),
      isRegistered ? fetchFriendsOverview() : Promise.resolve(null),
    ]);
    setRooms(liveList);
    if (overview) setFriendsData(overview);
    setLoading(false);
  }, [isRegistered]);

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  async function handleAddByUsername(e: React.FormEvent) {
    e.preventDefault();
    const clean = usernameInput.trim();
    if (!clean) return;
    setNotice(null);
    setBusyId('add-form');
    const res = await sendFriendRequest({ username: clean });
    setBusyId(null);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error ?? 'Could not send request.' });
      return;
    }
    setUsernameInput('');
    setNotice({
      kind: 'ok',
      text:
        res.status === 'accepted'
          ? `You and @${clean.replace(/^@+/, '')} are now friends!`
          : `Friend request sent to @${clean.replace(/^@+/, '')}.`,
    });
    await loadData();
    onPresenceDirty();
  }

  async function handleRespond(requesterId: string, accept: boolean) {
    setBusyId(requesterId);
    setNotice(null);
    const res = await respondFriendRequest(requesterId, accept);
    setBusyId(null);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error ?? 'Action failed.' });
      return;
    }
    setNotice({ kind: 'ok', text: accept ? 'Friend added!' : 'Request declined.' });
    await loadData();
    onPresenceDirty();
  }

  async function handleRemove(userId: string) {
    setBusyId(userId);
    await removeFriend(userId);
    setBusyId(null);
    await loadData();
    onPresenceDirty();
  }

  const onlineCount = presence?.online ?? 0;
  const playingCount = presence?.playing ?? 0;
  const queuedCount = presence?.queued ?? 0;
  const incomingCount = friendsData.incoming.length;

  return (
    <Dialog title="Live Arena & Friends" onClose={onClose} className="dialog-social">
      <div className="social-modal">
        {/* Presence Summary Strip */}
        <div className="social-summary-strip">
          <span className="social-stat live">
            <b>{onlineCount}</b> larpers online
          </span>
          <span className="social-stat">
            <b>{playingCount}</b> playing
          </span>
          <span className="social-stat">
            <b>{queuedCount}</b> in queue
          </span>
          <button
            type="button"
            className="social-refresh-btn"
            disabled={loading}
            onClick={() => void loadData()}
            title="Refresh live list"
            aria-label="Refresh live list"
          >
            <RefreshCw className={loading ? 'queue-spin' : undefined} />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="social-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'live'}
            className={'dash-chip' + (tab === 'live' ? ' active' : '')}
            onClick={() => setTab('live')}
          >
            <Eye />
            Live Matches ({rooms.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'friends'}
            className={'dash-chip' + (tab === 'friends' ? ' active' : '')}
            onClick={() => setTab('friends')}
          >
            <Users />
            Friends ({friendsData.friends.length})
            {incomingCount > 0 && <span className="social-badge">{incomingCount}</span>}
          </button>
        </div>

        {notice && (
          <div className={'social-notice ' + notice.kind} role="status">
            {notice.text}
          </div>
        )}

        {tab === 'live' ? (
          <div className="social-list">
            {rooms.length === 0 ? (
              <div className="social-empty">
                <Eye />
                <strong>No live matches right now</strong>
                <p>Start a Find Match duel or challenge a friend to kick off the arena.</p>
              </div>
            ) : (
              rooms.map((r) => (
                <article key={r.code} className="social-match-row">
                  <div className="social-match-players">
                    <div className="social-match-side">
                      <img src={championImage(r.champions[0])} alt="" decoding="async" />
                      <span>
                        <b>{r.names[0]}</b>
                        {r.ratings?.[0] != null && <small>{r.ratings[0]}</small>}
                      </span>
                    </div>
                    <span className="social-vs">vs</span>
                    <div className="social-match-side">
                      <img src={championImage(r.champions[1])} alt="" decoding="async" />
                      <span>
                        <b>{r.names[1]}</b>
                        {r.ratings?.[1] != null && <small>{r.ratings[1]}</small>}
                      </span>
                    </div>
                  </div>
                  <div className="social-match-meta">
                    <span>
                      {r.rated ? 'Rated' : 'Normal'} · {formatClockTag(r)}
                      {r.series ? ` · R${r.round}` : ''} · Move {Math.max(1, Math.ceil(r.plyCount / 2))}
                      {r.spectators > 0 ? ` · ${r.spectators} watching` : ''}
                    </span>
                    <button
                      type="button"
                      className="primary social-action-btn"
                      onClick={() => {
                        onClose();
                        onSpectate(r.code);
                      }}
                    >
                      <Eye />
                      Spectate
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        ) : !isRegistered ? (
          <div className="social-guest-gate">
            <ShieldCheck />
            <strong>Create a free account for Friends</strong>
            <p>
              Add opponents you meet, see when friends are online or in a match, and send 1-click
              match challenges.
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                onClose();
                onOpenAuth('register');
              }}
            >
              Sign Up Free
            </button>
          </div>
        ) : (
          <div className="social-friends-panel">
            <form className="social-add-form" onSubmit={(e) => void handleAddByUsername(e)}>
              <input
                type="text"
                maxLength={20}
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Add friend by @username"
                aria-label="Add friend by username"
              />
              <button
                type="submit"
                className="primary"
                disabled={!usernameInput.trim() || busyId === 'add-form'}
              >
                <UserPlus />
                Add
              </button>
            </form>

            {friendsData.incoming.length > 0 && (
              <div className="social-section">
                <h3>Friend Requests ({friendsData.incoming.length})</h3>
                <div className="social-list">
                  {friendsData.incoming.map((req) => (
                    <div key={req.id} className="social-friend-row">
                      <img src={championImage(req.champion)} alt="" decoding="async" />
                      <div className="social-friend-info">
                        <b>{req.nickname}</b>
                        <small>
                          {req.username ? `@${req.username} · ` : ''}
                          <InlineRank rating={req.rating} /> · {req.rating}
                        </small>
                      </div>
                      <div className="social-friend-actions">
                        <button
                          type="button"
                          className="primary social-action-btn"
                          disabled={busyId === req.id}
                          onClick={() => void handleRespond(req.id, true)}
                        >
                          <Check /> Accept
                        </button>
                        <button
                          type="button"
                          className="soft social-icon-btn"
                          disabled={busyId === req.id}
                          onClick={() => void handleRespond(req.id, false)}
                          title="Decline request"
                          aria-label="Decline request"
                        >
                          <X />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="social-section">
              <h3>Your Friends ({friendsData.friends.length})</h3>
              {friendsData.friends.length === 0 ? (
                <div className="social-empty compact">
                  <p>No friends added yet. Add by @username above or right after any online match!</p>
                </div>
              ) : (
                <div className="social-list">
                  {friendsData.friends.map((fr) => (
                    <div key={fr.id} className="social-friend-row">
                      <span className="social-avatar-wrap">
                        <img src={championImage(fr.champion)} alt="" decoding="async" />
                        <i className={'status-dot ' + fr.status} aria-label={fr.status} />
                      </span>
                      <div className="social-friend-info">
                        <b>{fr.nickname}</b>
                        <small>
                          {fr.status === 'in-match'
                            ? 'In Match'
                            : fr.status === 'online'
                              ? 'Online'
                              : 'Offline'}{' '}
                          · {fr.rating} Elo
                        </small>
                      </div>
                      <div className="social-friend-actions">
                        {fr.status === 'in-match' && fr.activeRoomCode ? (
                          <button
                            type="button"
                            className="soft social-action-btn"
                            onClick={() => {
                              onClose();
                              onSpectate(fr.activeRoomCode!);
                            }}
                          >
                            <Eye /> Spectate
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="primary social-action-btn"
                            onClick={() => {
                              onClose();
                              onChallengeFriend(fr);
                            }}
                          >
                            <Swords /> Challenge
                          </button>
                        )}
                        <button
                          type="button"
                          className="soft social-icon-btn"
                          disabled={busyId === fr.id}
                          onClick={() => void handleRemove(fr.id)}
                          title="Remove friend"
                          aria-label={`Remove ${fr.nickname}`}
                        >
                          <UserMinus />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {friendsData.outgoing.length > 0 && (
              <div className="social-section">
                <h3>Pending Sent ({friendsData.outgoing.length})</h3>
                <div className="social-list">
                  {friendsData.outgoing.map((req) => (
                    <div key={req.id} className="social-friend-row muted">
                      <img src={championImage(req.champion)} alt="" decoding="async" />
                      <div className="social-friend-info">
                        <b>{req.nickname}</b>
                        <small>@{req.username} · Waiting for reply</small>
                      </div>
                      <button
                        type="button"
                        className="soft social-icon-btn"
                        disabled={busyId === req.id}
                        onClick={() => void handleRemove(req.id)}
                        title="Cancel request"
                        aria-label="Cancel request"
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
