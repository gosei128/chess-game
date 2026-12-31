import { memo, useCallback, useEffect, useState } from 'react';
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
  FriendPresenceStatus,
  FriendsOverview,
  PlayerSearchResult,
} from '@arcade-chess/shared';
import {
  fetchFriendsOverview,
  respondFriendRequest,
  searchPlayers,
} from '../../lib/socialClient';
import { cn } from '../../lib/cn';
import type { AuthModalMode } from '../hud/AuthModal';
import { RankBadge } from '../hud/RankBadge';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';

interface FriendsHubCardProps {
  account: AccountProfile | null;
  onViewProfile: (idOrUsername: string) => void;
  onChallengeFriend: (friend: FriendEntry) => void;
  onSpectate: (roomCode: string) => void;
  onOpenAuth: (mode: AuthModalMode) => void;
  refreshSignal?: number;
  onFriendsChanged?: () => void;
}

const STATUS_DOT: Record<FriendPresenceStatus, string> = {
  online: 'bg-mint',
  'in-match': 'bg-amber',
  offline: 'bg-[#9AA4B8]',
};

export const FriendsHubCard = memo(function FriendsHubCard({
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
    <IvoryCard className="gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 font-display text-[21px] leading-tight font-normal text-ink">
          <Users className="size-5 shrink-0 text-cobalt" />
          Friends
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {overview.incoming.length > 0 && (
            <PillBadge tone="crimson">{overview.incoming.length} New</PillBadge>
          )}
          <PillBadge tone="neutral">
            {isRegistered ? `${onlineCount} Online · ${overview.friends.length}` : 'Find Players'}
          </PillBadge>
        </div>
      </div>

      {/* Live Search Bar */}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 size-4 text-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          aria-label="Search players by name or username"
          placeholder="Search players or @username…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mt-0 h-[42px] w-full rounded-[13px] border-2 border-sand bg-surface-2 pr-9 pl-9 font-sans text-[13.5px] font-semibold text-ink placeholder:text-muted focus:border-cobalt focus:bg-surface focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-1.5 grid size-7 min-h-7 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted hover:bg-ink/5 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* Mode 1: Active Search Results */}
      {trimmed ? (
        <div className="grid gap-2.5" aria-live="polite">
          {searching ? (
            <p className="m-0 text-xs font-semibold text-muted">Searching players…</p>
          ) : searchResults.length === 0 ? (
            <IvoryCard tone="inset" className="items-center text-center">
              <strong className="text-[13.5px] font-extrabold text-ink">
                No players matched “{trimmed}”
              </strong>
              <p className="mt-1 text-xs text-muted">
                Try searching by display name or @username.
              </p>
            </IvoryCard>
          ) : (
            <div className="grid gap-2">
              {searchResults.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onViewProfile(p.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onViewProfile(p.id);
                    }
                  }}
                  className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border-2 border-sand bg-surface-2 px-2.5 py-2 transition-colors hover:border-cobalt hover:bg-cobalt-tint"
                >
                  <div className="relative shrink-0">
                    <img
                      src={`/assets/emote-${p.champion}.webp`}
                      alt=""
                      decoding="async"
                      className="size-9 rounded-[10px] border-2 border-sand bg-surface object-contain"
                    />
                    <span
                      className={cn(
                        'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface',
                        STATUS_DOT[p.status],
                      )}
                    />
                  </div>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <b className="truncate font-sans text-[13.5px] leading-tight font-extrabold text-ink">
                        {p.nickname}
                      </b>
                      {p.friendship === 'friends' && (
                        <span className="shrink-0 rounded-md bg-mint-tint px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-extrabold uppercase text-mint-lip">
                          Friend
                        </span>
                      )}
                      {p.friendship === 'outgoing' && (
                        <span className="shrink-0 rounded-md bg-amber-tint px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-extrabold uppercase text-amber-ink">
                          Sent
                        </span>
                      )}
                      {p.friendship === 'incoming' && (
                        <span className="shrink-0 rounded-md bg-cobalt-tint px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-extrabold uppercase text-cobalt">
                          Requested
                        </span>
                      )}
                    </div>
                    <small className="inline-flex min-w-0 items-center gap-1 font-mono text-[11px] leading-tight font-bold text-muted">
                      <RankBadge rating={p.rating} size={14} />
                      <span className="truncate">
                        {p.rating} Elo{p.username ? ` · @${p.username}` : ''}
                      </span>
                    </small>
                  </div>
                  <ChunkyButton
                    size="xs"
                    variant="secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewProfile(p.id);
                    }}
                  >
                    View
                  </ChunkyButton>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-2.5">
          {/* Incoming Friend Requests */}
          {overview.incoming.length > 0 && (
            <div className="grid gap-1.5">
              <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-muted">
                Incoming Requests
              </span>
              <div className="grid gap-2">
                {overview.incoming.map((req) => (
                  <div
                    key={req.id}
                    className="flex min-w-0 items-center gap-2.5 rounded-[14px] border-2 border-sand bg-surface-2 px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(req.id)}
                      className="flex min-w-0 flex-1 items-center justify-start gap-2.5 border-0 bg-transparent p-0 text-left hover:bg-transparent"
                    >
                      <img
                        src={`/assets/emote-${req.champion}.webp`}
                        alt=""
                        decoding="async"
                        className="size-9 shrink-0 rounded-[10px] border-2 border-sand bg-surface object-contain"
                      />
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        <b className="truncate font-sans text-[13.5px] leading-tight font-extrabold text-ink">
                          {req.nickname}
                        </b>
                        <small className="truncate font-mono text-[11px] font-bold text-muted">
                          {req.rating} Elo{req.username ? ` · @${req.username}` : ''}
                        </small>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <ChunkyButton
                        size="xs"
                        variant="mint"
                        disabled={busyId === req.id}
                        onClick={() => void handleRespondRequest(req.id, true)}
                        aria-label={`Accept ${req.nickname}`}
                        title="Accept"
                        className="size-[30px] min-h-[30px] px-0"
                      >
                        <Check />
                      </ChunkyButton>
                      <ChunkyButton
                        size="xs"
                        variant="secondary"
                        disabled={busyId === req.id}
                        onClick={() => void handleRespondRequest(req.id, false)}
                        aria-label={`Decline ${req.nickname}`}
                        title="Decline"
                        className="size-[30px] min-h-[30px] px-0"
                      >
                        <X />
                      </ChunkyButton>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Accepted Friends List */}
          {isRegistered && overview.friends.length > 0 ? (
            <div className="grid gap-2">
              {overview.friends.slice(0, 5).map((f) => (
                <div
                  key={f.id}
                  onClick={() => onViewProfile(f.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onViewProfile(f.id);
                    }
                  }}
                  className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border-2 border-sand bg-surface-2 px-2.5 py-2 transition-colors hover:border-cobalt hover:bg-cobalt-tint"
                >
                  <div className="relative shrink-0">
                    <img
                      src={`/assets/emote-${f.champion}.webp`}
                      alt=""
                      decoding="async"
                      className="size-9 rounded-[10px] border-2 border-sand bg-surface object-contain"
                    />
                    <span
                      className={cn(
                        'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface',
                        STATUS_DOT[f.status],
                      )}
                    />
                  </div>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <b className="truncate font-sans text-[13.5px] leading-tight font-extrabold text-ink">
                      {f.nickname}
                    </b>
                    <small className="inline-flex min-w-0 items-center gap-1 font-mono text-[11px] leading-tight font-bold text-muted">
                      <RankBadge rating={f.rating} size={14} />
                      <span className="truncate">
                        {f.rating} Elo ·{' '}
                        {f.status === 'in-match'
                          ? 'In match'
                          : f.status === 'online'
                            ? 'Online'
                            : 'Offline'}
                      </span>
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {f.activeRoomCode ? (
                      <ChunkyButton
                        size="xs"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSpectate(f.activeRoomCode!);
                        }}
                        title="Watch live game"
                      >
                        <Eye /> Watch
                      </ChunkyButton>
                    ) : (
                      <ChunkyButton
                        size="xs"
                        variant="primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChallengeFriend(f);
                        }}
                        title={`Challenge ${f.nickname}`}
                      >
                        <Swords /> Duel
                      </ChunkyButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {!isRegistered ? (
                <div className="flex items-center justify-between gap-2.5 rounded-[13px] border-2 border-amber bg-amber-tint px-3 py-2 text-xs font-bold text-amber-ink">
                  <span>Sign in to save friends &amp; send challenges.</span>
                  <ChunkyButton
                    size="xs"
                    variant="primary"
                    onClick={() => onOpenAuth(account?.kind === 'guest' ? 'register' : 'login')}
                  >
                    <UserCheck /> Sign In
                  </ChunkyButton>
                </div>
              ) : (
                <IvoryCard tone="inset" className="items-center text-center">
                  <strong className="text-[13.5px] font-extrabold text-ink">No friends yet</strong>
                  <p className="mt-1 text-xs text-muted">
                    Search above or click any player below to inspect their profile &amp; add them.
                  </p>
                </IvoryCard>
              )}

              {discoverPlayers.length > 0 && (
                <div className="grid gap-1.5">
                  <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-muted">
                    Discover Players
                  </span>
                  <div className="grid gap-2">
                    {discoverPlayers.slice(0, 3).map((p) => (
                      <div
                        key={p.id}
                        onClick={() => onViewProfile(p.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onViewProfile(p.id);
                          }
                        }}
                        className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border-2 border-sand bg-surface-2 px-2.5 py-2 transition-colors hover:border-cobalt hover:bg-cobalt-tint"
                      >
                        <div className="relative shrink-0">
                          <img
                            src={`/assets/emote-${p.champion}.webp`}
                            alt=""
                            decoding="async"
                            className="size-9 rounded-[10px] border-2 border-sand bg-surface object-contain"
                          />
                          <span
                            className={cn(
                              'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface',
                              STATUS_DOT[p.status],
                            )}
                          />
                        </div>
                        <div className="grid min-w-0 flex-1 gap-0.5">
                          <b className="truncate font-sans text-[13.5px] leading-tight font-extrabold text-ink">
                            {p.nickname}
                          </b>
                          <small className="inline-flex min-w-0 items-center gap-1 font-mono text-[11px] leading-tight font-bold text-muted">
                            <RankBadge rating={p.rating} size={14} />
                            <span className="truncate">
                              {p.rating} Elo · {p.tier}
                            </span>
                          </small>
                        </div>
                        <ChunkyButton
                          size="xs"
                          variant="secondary"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewProfile(p.id);
                          }}
                        >
                          <UserPlus /> View
                        </ChunkyButton>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </IvoryCard>
  );
});
