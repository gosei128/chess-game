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
import { cn } from '../../lib/cn';
import {
  fetchFriendsOverview,
  fetchLiveRooms,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
} from '../../lib/socialClient';
import { ChunkyButton } from '../ui';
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
    <Dialog
      title="Live Arena & Friends"
      onClose={onClose}
      className="!max-h-[88dvh] !w-[min(calc(100%-24px),540px)] overflow-hidden !p-0 !pb-2 [&>.sheet]:max-h-[84dvh] [&>.sheet]:overflow-x-hidden [&>.sheet]:overflow-y-auto"
    >
      <div className="flex flex-col gap-3">
        {/* Presence Summary Strip */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2 text-xs font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-mint" aria-hidden="true" />
            <b className="font-mono text-ink">{onlineCount}</b> larpers online
          </span>
          <span className="inline-flex items-center gap-1">
            <b className="font-mono text-ink">{playingCount}</b> playing
          </span>
          <span className="inline-flex items-center gap-1">
            <b className="font-mono text-ink">{queuedCount}</b> in queue
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            title="Refresh live list"
            aria-label="Refresh live list"
            className="ml-auto inline-grid size-7 cursor-pointer place-items-center rounded-lg border-2 border-sand bg-surface text-ink shadow-lip-sm transition-transform hover:border-cobalt active:translate-y-0.5 active:shadow-none disabled:opacity-50"
          >
            <RefreshCw className={cn('size-3.5', loading && 'queue-spin')} />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="grid grid-cols-2 gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'live'}
            onClick={() => setTab('live')}
            className={cn(
              'inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 font-sans text-xs font-extrabold uppercase transition-transform active:translate-y-0.5 active:shadow-none',
              tab === 'live'
                ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
                : 'border-sand bg-surface-2 text-muted shadow-lip-sm hover:bg-surface hover:text-ink',
            )}
          >
            <Eye className="size-4" />
            Live Matches ({rooms.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'friends'}
            onClick={() => setTab('friends')}
            className={cn(
              'inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 font-sans text-xs font-extrabold uppercase transition-transform active:translate-y-0.5 active:shadow-none',
              tab === 'friends'
                ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
                : 'border-sand bg-surface-2 text-muted shadow-lip-sm hover:bg-surface hover:text-ink',
            )}
          >
            <Users className="size-4" />
            Friends ({friendsData.friends.length})
            {incomingCount > 0 && (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-crimson px-1 font-mono text-[10px] leading-none font-extrabold text-white">
                {incomingCount}
              </span>
            )}
          </button>
        </div>

        {notice && (
          <div
            role="status"
            className={cn(
              'rounded-xl border-2 px-3 py-2 text-xs font-extrabold',
              notice.kind === 'ok'
                ? 'border-mint bg-mint-tint text-mint-ink'
                : 'border-crimson bg-crimson-tint text-crimson-lip',
            )}
          >
            {notice.text}
          </div>
        )}

        {tab === 'live' ? (
          <div className="flex flex-col gap-2">
            {rooms.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-sand bg-surface-2 px-4 py-6 text-center">
                <Eye className="size-6 text-muted" />
                <strong className="font-display text-base font-normal text-ink">
                  No live matches right now
                </strong>
                <p className="m-0 text-xs font-medium text-muted">
                  Start a Find Match duel or challenge a friend to kick off the arena.
                </p>
              </div>
            ) : (
              rooms.map((r) => (
                <article
                  key={r.code}
                  className="flex flex-col gap-2 rounded-2xl border-2 border-sand bg-surface-2 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <img
                        src={championImage(r.champions[0])}
                        alt=""
                        decoding="async"
                        className="size-8 shrink-0 rounded-lg border border-sand bg-surface object-contain"
                      />
                      <span className="min-w-0 truncate">
                        <b className="block truncate text-xs font-extrabold text-ink">
                          {r.names[0]}
                        </b>
                        {r.ratings?.[0] != null && (
                          <small className="font-mono text-[10.5px] font-bold text-muted">
                            {r.ratings[0]}
                          </small>
                        )}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] font-extrabold text-muted uppercase">
                      vs
                    </span>
                    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
                      <span className="min-w-0 truncate">
                        <b className="block truncate text-xs font-extrabold text-ink">
                          {r.names[1]}
                        </b>
                        {r.ratings?.[1] != null && (
                          <small className="font-mono text-[10.5px] font-bold text-muted">
                            {r.ratings[1]}
                          </small>
                        )}
                      </span>
                      <img
                        src={championImage(r.champions[1])}
                        alt=""
                        decoding="async"
                        className="size-8 shrink-0 rounded-lg border border-sand bg-surface object-contain"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand/80 pt-2">
                    <span className="font-mono text-[11px] font-bold text-muted">
                      {r.rated ? 'Rated' : 'Normal'} · {formatClockTag(r)}
                      {r.series ? ` · R${r.round}` : ''} · Move{' '}
                      {Math.max(1, Math.ceil(r.plyCount / 2))}
                      {r.spectators > 0 ? ` · ${r.spectators} watching` : ''}
                    </span>
                    <ChunkyButton
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onClose();
                        onSpectate(r.code);
                      }}
                    >
                      <Eye className="size-3.5" />
                      Spectate
                    </ChunkyButton>
                  </div>
                </article>
              ))
            )}
          </div>
        ) : !isRegistered ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-sand bg-surface-2 px-5 py-6 text-center">
            <ShieldCheck className="size-7 text-cobalt" />
            <strong className="font-display text-lg font-normal text-ink">
              Create a free account for Friends
            </strong>
            <p className="m-0 text-[13px] leading-snug font-medium text-muted">
              Add opponents you meet, see when friends are online or in a match, and send 1-click
              match challenges.
            </p>
            <ChunkyButton
              variant="primary"
              size="md"
              className="mt-1"
              onClick={() => {
                onClose();
                onOpenAuth('register');
              }}
            >
              Sign Up Free
            </ChunkyButton>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => void handleAddByUsername(e)}
            >
              <input
                type="text"
                maxLength={20}
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Add friend by @username"
                aria-label="Add friend by username"
                className="h-10 min-w-0 flex-1 rounded-xl border-2 border-sand bg-surface-2 px-3 font-sans text-sm font-semibold text-ink placeholder:text-muted focus:border-cobalt focus:bg-surface focus:outline-none"
              />
              <ChunkyButton
                type="submit"
                variant="primary"
                size="sm"
                disabled={!usernameInput.trim() || busyId === 'add-form'}
              >
                <UserPlus className="size-3.5" />
                Add
              </ChunkyButton>
            </form>

            {friendsData.incoming.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="m-0 font-mono text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  Friend Requests ({friendsData.incoming.length})
                </h3>
                <div className="flex flex-col gap-2">
                  {friendsData.incoming.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center gap-2.5 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2"
                    >
                      <img
                        src={championImage(req.champion)}
                        alt=""
                        decoding="async"
                        className="size-9 shrink-0 rounded-lg border border-sand bg-surface object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <b className="block truncate text-sm font-extrabold text-ink">
                          {req.nickname}
                        </b>
                        <small className="flex items-center gap-1 truncate font-mono text-[11px] font-bold text-muted">
                          {req.username ? `@${req.username} · ` : ''}
                          <InlineRank rating={req.rating} /> · {req.rating}
                        </small>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <ChunkyButton
                          variant="primary"
                          size="sm"
                          disabled={busyId === req.id}
                          onClick={() => void handleRespond(req.id, true)}
                        >
                          <Check className="size-3.5" /> Accept
                        </ChunkyButton>
                        <ChunkyButton
                          variant="secondary"
                          size="sm"
                          className="w-9 px-0"
                          disabled={busyId === req.id}
                          onClick={() => void handleRespond(req.id, false)}
                          title="Decline request"
                          aria-label="Decline request"
                        >
                          <X className="size-3.5" />
                        </ChunkyButton>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <h3 className="m-0 font-mono text-[11px] font-extrabold tracking-wider text-muted uppercase">
                Your Friends ({friendsData.friends.length})
              </h3>
              {friendsData.friends.length === 0 ? (
                <div className="rounded-xl border-2 border-sand bg-surface-2 px-3.5 py-4 text-center text-xs font-medium text-muted">
                  No friends added yet. Add by @username above or right after any online match!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {friendsData.friends.map((fr) => (
                    <div
                      key={fr.id}
                      className="flex items-center gap-2.5 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2"
                    >
                      <span className="relative shrink-0">
                        <img
                          src={championImage(fr.champion)}
                          alt=""
                          decoding="async"
                          className="size-9 rounded-lg border border-sand bg-surface object-contain"
                        />
                        <i
                          aria-label={fr.status}
                          className={cn(
                            'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface',
                            fr.status === 'online'
                              ? 'bg-mint'
                              : fr.status === 'in-match'
                                ? 'bg-amber'
                                : 'bg-muted/50',
                          )}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <b className="block truncate text-sm font-extrabold text-ink">
                          {fr.nickname}
                        </b>
                        <small className="block truncate font-mono text-[11px] font-bold text-muted">
                          {fr.status === 'in-match'
                            ? 'In Match'
                            : fr.status === 'online'
                              ? 'Online'
                              : 'Offline'}{' '}
                          · {fr.rating} Elo
                        </small>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {fr.status === 'in-match' && fr.activeRoomCode ? (
                          <ChunkyButton
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              onClose();
                              onSpectate(fr.activeRoomCode!);
                            }}
                          >
                            <Eye className="size-3.5" /> Spectate
                          </ChunkyButton>
                        ) : (
                          <ChunkyButton
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              onClose();
                              onChallengeFriend(fr);
                            }}
                          >
                            <Swords className="size-3.5" /> Challenge
                          </ChunkyButton>
                        )}
                        <ChunkyButton
                          variant="secondary"
                          size="sm"
                          className="w-9 px-0"
                          disabled={busyId === fr.id}
                          onClick={() => void handleRemove(fr.id)}
                          title="Remove friend"
                          aria-label={`Remove ${fr.nickname}`}
                        >
                          <UserMinus className="size-3.5" />
                        </ChunkyButton>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {friendsData.outgoing.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="m-0 font-mono text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  Pending Sent ({friendsData.outgoing.length})
                </h3>
                <div className="flex flex-col gap-2">
                  {friendsData.outgoing.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center gap-2.5 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2 opacity-80"
                    >
                      <img
                        src={championImage(req.champion)}
                        alt=""
                        decoding="async"
                        className="size-9 shrink-0 rounded-lg border border-sand bg-surface object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <b className="block truncate text-sm font-extrabold text-ink">
                          {req.nickname}
                        </b>
                        <small className="block truncate font-mono text-[11px] font-bold text-muted">
                          @{req.username} · Waiting for reply
                        </small>
                      </div>
                      <ChunkyButton
                        variant="secondary"
                        size="sm"
                        className="w-9 shrink-0 px-0"
                        disabled={busyId === req.id}
                        onClick={() => void handleRemove(req.id)}
                        title="Cancel request"
                        aria-label="Cancel request"
                      >
                        <X className="size-3.5" />
                      </ChunkyButton>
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
