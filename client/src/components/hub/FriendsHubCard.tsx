import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  Search,
  Swords,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AccountProfile,
  FriendEntry,
  FriendsOverview,
  PlayerSearchResult,
} from '@arcade-chess/shared';
import {
  fetchFriendsOverview,
  respondFriendRequest,
  searchPlayers,
} from '../../lib/socialClient';
import type { AuthModalMode } from '../hud/AuthModal';
import { RankBadge } from '../hud/RankBadge';
import '../hud/FriendsHubCard.css';

interface FriendsHubCardProps {
  account: AccountProfile | null;
  onViewProfile: (idOrUsername: string) => void;
  onChallengeFriend: (friend: FriendEntry) => void;
  onSpectate: (roomCode: string) => void;
  onOpenAuth: (mode: AuthModalMode) => void;
  refreshSignal?: number;
  onFriendsChanged?: () => void;
}

export function FriendsHubCard({
  account,
  onViewProfile,
  onChallengeFriend,
  onSpectate,
  onOpenAuth,
  refreshSignal = 0,
  onFriendsChanged,
}: FriendsHubCardProps) {
  const isRegistered = account?.kind === 'registered';
  const [overview, setOverview] = useState<FriendsOverview>({
    friends: [],
    incoming: [],
    outgoing: [],
  });
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [discoverPlayers, setDiscoverPlayers] = useState<PlayerSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    if (isRegistered) {
      const data = await fetchFriendsOverview();
      if (data) setOverview(data);
    } else {
      setOverview({ friends: [], incoming: [], outgoing: [] });
    }
    const suggested = await searchPlayers('', 4);
    setDiscoverPlayers(suggested);
  }, [isRegistered]);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends, refreshSignal]);

  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchPlayers(trimmed, 8).then((players) => {
        if (!active) return;
        setSearchResults(players);
        setSearching(false);
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [trimmed, refreshSignal]);

  async function handleRespondRequest(requesterId: string, accept: boolean) {
    setBusyId(requesterId);
    const res = await respondFriendRequest(requesterId, accept);
    setBusyId(null);
    if (res.ok) {
      void loadFriends();
      onFriendsChanged?.();
    }
  }

  const onlineCount = overview.friends.filter((f) => f.status !== 'offline').length;

  return (
    <div className="dash-card dash-friends-card">
      <div className="dash-card-head">
        <h2>
          <Users />
          Friends
        </h2>
        <div className="duel-head-pills">
          {overview.incoming.length > 0 && (
            <span className="friends-count-pill alert">
              {overview.incoming.length} New
            </span>
          )}
          <span className="friends-count-pill">
            {isRegistered
              ? `${onlineCount} Online · ${overview.friends.length}`
              : 'Find Players'}
          </span>
        </div>
      </div>

      {/* Live Search Bar */}
      <div className="friends-search-wrap">
        <Search className="friends-search-ico" aria-hidden="true" />
        <input
          type="text"
          className="friends-search-input"
          aria-label="Search players by name or username"
          placeholder="Search players or @username…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="friends-search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <X />
          </button>
        )}
      </div>

      {/* Mode 1: Active Search Results */}
      {trimmed ? (
        <div className="friends-list-wrap" aria-live="polite">
          {searching ? (
            <p className="friends-hint-note">Searching players…</p>
          ) : searchResults.length === 0 ? (
            <div className="friends-empty-box">
              <strong>No players matched “{trimmed}”</strong>
              <p>Try searching by display name or @username.</p>
            </div>
          ) : (
            <div className="friends-rows">
              {searchResults.map((p) => (
                <div
                  key={p.id}
                  className="friend-row clickable"
                  onClick={() => onViewProfile(p.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onViewProfile(p.id);
                    }
                  }}
                >
                  <div className="social-avatar-wrap">
                    <img
                      src={`/assets/emote-${p.champion}.webp`}
                      alt=""
                      className="friend-row-avatar"
                      decoding="async"
                    />
                    <span className={'status-dot ' + p.status} />
                  </div>
                  <div className="friend-row-info">
                    <div className="friend-row-name">
                      <b>{p.nickname}</b>
                      {p.friendship === 'friends' && (
                        <span className="friend-rel-tag friend">Friend</span>
                      )}
                      {p.friendship === 'outgoing' && (
                        <span className="friend-rel-tag pending">Sent</span>
                      )}
                      {p.friendship === 'incoming' && (
                        <span className="friend-rel-tag incoming">Requested</span>
                      )}
                    </div>
                    <small>
                      <RankBadge rating={p.rating} size={14} />
                      <span>
                        {p.rating} Elo{p.username ? ` · @${p.username}` : ''}
                      </span>
                    </small>
                  </div>
                  <button
                    type="button"
                    className="friend-view-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewProfile(p.id);
                    }}
                  >
                    View
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="friends-list-wrap">
          {/* Incoming Friend Requests */}
          {overview.incoming.length > 0 && (
            <div className="friends-subblock">
              <span className="friends-subhead">Incoming Requests</span>
              <div className="friends-rows">
                {overview.incoming.map((req) => (
                  <div key={req.id} className="friend-row">
                    <button
                      type="button"
                      className="friend-row-main-btn"
                      onClick={() => onViewProfile(req.id)}
                    >
                      <img
                        src={`/assets/emote-${req.champion}.webp`}
                        alt=""
                        className="friend-row-avatar"
                        decoding="async"
                      />
                      <div className="friend-row-info">
                        <b>{req.nickname}</b>
                        <small>
                          {req.username ? `@${req.username} · ` : ''}
                          {req.rating} Elo
                        </small>
                      </div>
                    </button>
                    <div className="friend-row-actions">
                      <button
                        type="button"
                        className="friend-mini-btn accept"
                        disabled={busyId === req.id}
                        onClick={() => void handleRespondRequest(req.id, true)}
                        aria-label={`Accept ${req.nickname}`}
                        title="Accept"
                      >
                        <Check />
                      </button>
                      <button
                        type="button"
                        className="friend-mini-btn"
                        disabled={busyId === req.id}
                        onClick={() => void handleRespondRequest(req.id, false)}
                        aria-label={`Decline ${req.nickname}`}
                        title="Decline"
                      >
                        <X />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Accepted Friends List */}
          {isRegistered && overview.friends.length > 0 ? (
            <div className="friends-rows">
              {overview.friends.slice(0, 5).map((f) => (
                <div
                  key={f.id}
                  className="friend-row clickable"
                  onClick={() => onViewProfile(f.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onViewProfile(f.id);
                    }
                  }}
                >
                  <div className="social-avatar-wrap">
                    <img
                      src={`/assets/emote-${f.champion}.webp`}
                      alt=""
                      className="friend-row-avatar"
                      decoding="async"
                    />
                    <span className={'status-dot ' + f.status} />
                  </div>
                  <div className="friend-row-info">
                    <b>{f.nickname}</b>
                    <small>
                      <RankBadge rating={f.rating} size={14} />
                      {f.rating} Elo ·{' '}
                      {f.status === 'in-match'
                        ? 'In match'
                        : f.status === 'online'
                          ? 'Online'
                          : 'Offline'}
                    </small>
                  </div>
                  <div className="friend-row-actions">
                    {f.activeRoomCode ? (
                      <button
                        type="button"
                        className="friend-view-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSpectate(f.activeRoomCode!);
                        }}
                        title="Watch live game"
                      >
                        <Eye /> Watch
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="friend-view-btn duel"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChallengeFriend(f);
                        }}
                        title={`Challenge ${f.nickname}`}
                      >
                        <Swords /> Duel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {!isRegistered ? (
                <div className="friends-guest-bar">
                  <span>Sign in to save friends &amp; send challenges.</span>
                  <button
                    type="button"
                    className="friend-view-btn duel"
                    onClick={() =>
                      onOpenAuth(account?.kind === 'guest' ? 'register' : 'login')
                    }
                  >
                    <UserCheck /> Sign In
                  </button>
                </div>
              ) : (
                <div className="friends-empty-box compact">
                  <strong>No friends yet</strong>
                  <p>Search above or click any player below to inspect their profile &amp; add them.</p>
                </div>
              )}

              {discoverPlayers.length > 0 && (
                <div className="friends-subblock">
                  <span className="friends-subhead">Discover Players</span>
                  <div className="friends-rows">
                    {discoverPlayers.slice(0, 3).map((p) => (
                      <div
                        key={p.id}
                        className="friend-row clickable"
                        onClick={() => onViewProfile(p.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onViewProfile(p.id);
                          }
                        }}
                      >
                        <div className="social-avatar-wrap">
                          <img
                            src={`/assets/emote-${p.champion}.webp`}
                            alt=""
                            className="friend-row-avatar"
                            decoding="async"
                          />
                          <span className={'status-dot ' + p.status} />
                        </div>
                        <div className="friend-row-info">
                          <b>{p.nickname}</b>
                          <small>
                            <RankBadge rating={p.rating} size={14} />
                            {p.tier} · {p.rating} Elo
                          </small>
                        </div>
                        <button
                          type="button"
                          className="friend-view-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewProfile(p.id);
                          }}
                        >
                          <UserPlus /> View
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
