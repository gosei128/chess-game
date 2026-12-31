import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Check, Clock, Swords, UserPlus, X } from 'lucide-react';
import type {
  AchievementUnlockPush,
  FriendChallenge,
  FriendEntry,
  LiveFriendRequestPush,
  MatchOptions,
} from '@arcade-chess/shared';
import { cn } from '../../lib/cn';
import { RankBadge } from './RankBadge';
import { ChunkyButton, PillBadge } from '../ui';

export interface OutgoingDuelInvite {
  target: FriendEntry;
  roomCode: string | null;
  status: 'opening' | 'sent' | 'error';
  message: string;
  options: MatchOptions;
  createdAt?: number;
  expiresAt?: number;
}

interface DuelInviteBannerProps {
  incomingChallenges: FriendChallenge[];
  incomingFriendRequests?: LiveFriendRequestPush[];
  achievementToasts?: AchievementUnlockPush[];
  outgoingInvite: OutgoingDuelInvite | null;
  notice: { id?: number; kind: 'info' | 'error'; text: string } | null;
  busyChallengeId: string | null;
  busyFriendReqId?: string | null;
  onAccept: (challenge: FriendChallenge) => void;
  onDecline: (challenge: FriendChallenge) => void;
  onAcceptFriendRequest?: (req: LiveFriendRequestPush) => void;
  onDeclineFriendRequest?: (req: LiveFriendRequestPush) => void;
  onDismissAchievement?: (id: string) => void;
  onCancelOutgoing: () => void;
  onDismissNotice: () => void;
}

const EXIT_MS = 220;
const EMPTY_FRIEND_REQS: LiveFriendRequestPush[] = [];
const EMPTY_ACHIEVEMENTS: AchievementUnlockPush[] = [];

interface PresenceEntry<T> {
  key: string;
  item: T;
  exiting: boolean;
}

/** Keeps removed items mounted for EXIT_MS so they slide & collapse out smoothly. */
function usePresenceList<T>(items: T[], getKey: (item: T) => string): PresenceEntry<T>[] {
  const [entries, setEntries] = useState<PresenceEntry<T>[]>(() =>
    items.map((item) => ({ key: getKey(item), item, exiting: false })),
  );
  const timersRef = useRef<Map<string, number>>(new Map());
  const getKeyRef = useRef(getKey);
  getKeyRef.current = getKey;

  useEffect(() => {
    const keyOf = getKeyRef.current;
    const activeByKey = new Map(items.map((i) => [keyOf(i), i]));

    setEntries((prev) => {
      const next: PresenceEntry<T>[] = [];
      const seen = new Set<string>();

      for (const item of items) {
        const k = keyOf(item);
        seen.add(k);
        const timer = timersRef.current.get(k);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timersRef.current.delete(k);
        }
        next.push({ key: k, item, exiting: false });
      }

      for (const entry of prev) {
        if (seen.has(entry.key)) continue;
        if (!activeByKey.has(entry.key)) {
          next.push({ ...entry, exiting: true });
          if (!timersRef.current.has(entry.key)) {
            const t = window.setTimeout(() => {
              timersRef.current.delete(entry.key);
              setEntries((cur) => cur.filter((e) => e.key !== entry.key || !e.exiting));
            }, EXIT_MS);
            timersRef.current.set(entry.key, t);
          }
        }
      }

      if (
        next.length === prev.length &&
        next.every(
          (entry, idx) =>
            entry.key === prev[idx].key &&
            entry.item === prev[idx].item &&
            entry.exiting === prev[idx].exiting,
        )
      ) {
        return prev;
      }

      return next;
    });
  }, [items]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  return entries;
}

/** Keeps a single optional banner mounted for EXIT_MS on dismissal so it animates out cleanly. */
function useSinglePresence<T>(value: T | null): { item: T | null; exiting: boolean } {
  const [rendered, setRendered] = useState<T | null>(value);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (value) {
      setRendered(value);
      setExiting(false);
      return;
    }
    if (!rendered) return;
    setExiting(true);
    const timer = window.setTimeout(() => {
      setRendered(null);
      setExiting(false);
    }, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [value, rendered]);

  return { item: rendered, exiting };
}

function formatChallengeFormat(opts: MatchOptions): string {
  const clock =
    opts.seconds === 0
      ? 'Untimed'
      : opts.increment
        ? `${opts.seconds / 60}m+${opts.increment}`
        : `${opts.seconds / 60}m`;
  const kind = opts.rated ? 'Rated' : 'Normal';
  const series = opts.series ? (opts.escalating ? ' · 5→3→1m' : ' · First to 2 wins') : '';
  return `${clock} · ${kind}${series}`;
}

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function DuelInviteBanner({
  incomingChallenges,
  incomingFriendRequests = EMPTY_FRIEND_REQS,
  achievementToasts = EMPTY_ACHIEVEMENTS,
  outgoingInvite,
  notice,
  busyChallengeId,
  busyFriendReqId = null,
  onAccept,
  onDecline,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onDismissAchievement,
  onCancelOutgoing,
  onDismissNotice,
}: DuelInviteBannerProps) {
  const [now, setNow] = useState(() => Date.now());
  const cappedIncoming = useMemo(() => incomingChallenges.slice(0, 3), [incomingChallenges]);
  const cappedReqs = useMemo(() => incomingFriendRequests.slice(0, 2), [incomingFriendRequests]);
  const cappedAch = useMemo(() => achievementToasts.slice(0, 2), [achievementToasts]);

  const visibleIncoming = usePresenceList(cappedIncoming, (c) => c.id);
  const visibleReqs = usePresenceList(cappedReqs, (r) => r.fromUserId);
  const visibleAch = usePresenceList(cappedAch, (a) => a.id);
  const outgoingState = useSinglePresence(outgoingInvite);
  const noticeState = useSinglePresence(notice);

  const hasOutgoingTimer =
    outgoingState.item?.status === 'sent' && typeof outgoingState.item.expiresAt === 'number';

  useEffect(() => {
    if (visibleIncoming.length === 0 && !hasOutgoingTimer) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [visibleIncoming.length, hasOutgoingTimer]);

  if (
    visibleIncoming.length === 0 &&
    visibleReqs.length === 0 &&
    visibleAch.length === 0 &&
    !outgoingState.item &&
    !noticeState.item
  ) {
    return null;
  }

  return (
    <aside
      aria-label="Duel invitations and alerts"
      className="pointer-events-none fixed inset-x-3 top-3 z-[70] flex flex-col gap-2.5 sm:inset-x-auto sm:top-4 sm:right-4 sm:w-[372px]"
    >
      {/* Achievement Unlocked Celebration Toasts */}
      {visibleAch.map(({ key, item: ach, exiting }) => (
        <div
          key={key}
          className={cn(
            'grid transition-[grid-template-rows,margin] duration-200 ease-out',
            exiting ? 'grid-rows-[0fr] -mb-2.5' : 'grid-rows-[1fr]',
          )}
        >
          <div className="min-h-0 overflow-hidden pb-1.5 -mb-1.5">
            <div
              role="status"
              className={cn(
                'rounded-[20px] border-2 border-amber bg-surface p-3.5 text-ink shadow-lip-amber',
                exiting
                  ? 'pointer-events-none animate-banner-out'
                  : 'pointer-events-auto animate-banner-in',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <PillBadge tone="amber" className="gap-1.5">
                  <Award className="size-3.5" />
                  Achievement Unlocked
                </PillBadge>
                <button
                  type="button"
                  disabled={exiting}
                  onClick={() => onDismissAchievement?.(ach.id)}
                  aria-label="Dismiss achievement notification"
                  className="grid size-6 min-h-6 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="grid gap-1">
                <strong className="font-sans text-[14.5px] leading-tight font-extrabold text-ink">
                  {ach.title}
                </strong>
                <p className="m-0 text-xs font-semibold text-muted">{ach.description}</p>
                {(ach.rewardDiamonds > 0 || ach.rewardXp > 0) && (
                  <div className="mt-1 flex items-center gap-2 font-mono text-[11px] font-extrabold text-amber-ink">
                    {ach.rewardDiamonds > 0 && <span>+{ach.rewardDiamonds} Diamonds</span>}
                    {ach.rewardXp > 0 && <span>+{ach.rewardXp} XP</span>}
                  </div>
                )}
              </div>
              <div
                aria-hidden="true"
                className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full border border-sand bg-surface-2"
              >
                <div className="h-full w-full origin-left rounded-full bg-amber animate-banner-countdown-6s" />
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* Incoming Duel Invite Cards */}
      {visibleIncoming.map(({ key, item: ch, exiting }) => {
        const total = Math.max(1, ch.expiresAt - ch.createdAt);
        const remaining = Math.max(0, ch.expiresAt - now);
        const ratio = Math.max(0, Math.min(1, remaining / total));
        const pct = Math.round(ratio * 100);
        const isCritical = remaining <= 15_000 || ratio <= 0.15;
        const isLow = !isCritical && ratio <= 0.3;
        const busy = busyChallengeId === ch.id;

        return (
          <div
            key={key}
            className={cn(
              'grid transition-[grid-template-rows,margin] duration-200 ease-out',
              exiting ? 'grid-rows-[0fr] -mb-2.5' : 'grid-rows-[1fr]',
            )}
          >
            <div className="min-h-0 overflow-hidden pb-1.5 -mb-1.5">
              <div
                role="alert"
                className={cn(
                  'overflow-hidden rounded-[20px] border-2 bg-surface p-3.5 text-ink',
                  isCritical
                    ? 'border-crimson shadow-lip-crimson'
                    : 'border-cobalt shadow-lip-cobalt',
                  exiting
                    ? 'pointer-events-none animate-banner-out'
                    : 'pointer-events-auto animate-banner-in',
                )}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <PillBadge tone={isCritical ? 'crimson' : 'cobalt'} className="gap-1.5">
                    <Swords className="size-3.5" />
                    Duel Invite
                  </PillBadge>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums transition-colors',
                        isCritical
                          ? 'border-crimson/40 bg-crimson-tint text-crimson'
                          : isLow
                            ? 'border-amber/50 bg-amber-tint text-amber-ink'
                            : 'border-sand bg-surface-2 text-muted',
                      )}
                    >
                      <Clock className="size-3" />
                      {formatCountdown(remaining)}
                    </span>
                    <button
                      type="button"
                      disabled={busy || exiting}
                      onClick={() => onDecline(ch)}
                      aria-label={`Dismiss invite from ${ch.fromNickname}`}
                      className="grid size-6 min-h-6 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mb-3 flex items-center gap-3">
                  <img
                    src={`/assets/emote-${ch.fromChampion}.webp`}
                    alt=""
                    decoding="async"
                    className="size-11 shrink-0 rounded-[12px] border-2 border-sand bg-surface-2 object-contain"
                  />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <strong className="truncate font-sans text-[14.5px] leading-tight font-extrabold text-ink">
                        {ch.fromNickname}
                      </strong>
                      {ch.fromUsername && (
                        <span className="truncate font-mono text-[11px] font-bold text-cobalt">
                          @{ch.fromUsername}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-bold text-muted">
                      <span className="inline-flex items-center gap-1">
                        <RankBadge rating={ch.fromRating} size={14} />
                        {ch.fromRating} Elo
                      </span>
                      <span>·</span>
                      <span className="text-ink">{formatChallengeFormat(ch.options)}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <ChunkyButton
                    variant="mint"
                    size="sm"
                    disabled={busy || exiting}
                    onClick={() => onAccept(ch)}
                    className="w-full"
                  >
                    <Check />
                    {busy ? 'Joining…' : 'Accept'}
                  </ChunkyButton>
                  <ChunkyButton
                    variant="secondary"
                    size="sm"
                    disabled={busy || exiting}
                    onClick={() => onDecline(ch)}
                    className="w-full"
                  >
                    <X />
                    Decline
                  </ChunkyButton>
                </div>

                <div
                  role="progressbar"
                  aria-label="Duel invite time remaining"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  className="mt-3 h-2 w-full overflow-hidden rounded-full border border-sand bg-surface-2"
                >
                  <div
                    className={cn(
                      'h-full w-full origin-left rounded-full transition-[transform,background-color] duration-100 ease-linear',
                      isCritical ? 'bg-crimson' : isLow ? 'bg-amber' : 'bg-cobalt',
                    )}
                    style={{ transform: `scaleX(${ratio})` }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Incoming Friend Request Banners */}
      {visibleReqs.map(({ key, item: req, exiting }) => {
        const busy = busyFriendReqId === req.fromUserId;
        return (
          <div
            key={key}
            className={cn(
              'grid transition-[grid-template-rows,margin] duration-200 ease-out',
              exiting ? 'grid-rows-[0fr] -mb-2.5' : 'grid-rows-[1fr]',
            )}
          >
            <div className="min-h-0 overflow-hidden pb-1.5 -mb-1.5">
              <div
                role="alert"
                className={cn(
                  'rounded-[20px] border-2 border-mint bg-surface p-3.5 text-ink shadow-lip-mint',
                  exiting
                    ? 'pointer-events-none animate-banner-out'
                    : 'pointer-events-auto animate-banner-in',
                )}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <PillBadge tone="mint" className="gap-1.5">
                    <UserPlus className="size-3.5" />
                    Friend Request
                  </PillBadge>
                  <button
                    type="button"
                    disabled={busy || exiting}
                    onClick={() => onDeclineFriendRequest?.(req)}
                    aria-label={`Dismiss friend request from ${req.fromNickname}`}
                    className="grid size-6 min-h-6 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="mb-3 flex items-center gap-2.5">
                  <img
                    src={`/assets/emote-${req.fromChampion}.webp`}
                    alt=""
                    decoding="async"
                    className="size-10 shrink-0 rounded-[11px] border-2 border-sand bg-surface-2 object-contain"
                  />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <strong className="truncate font-sans text-[14px] leading-tight font-extrabold text-ink">
                      {req.fromNickname}
                    </strong>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-muted">
                      <RankBadge rating={req.fromRating} size={13} />
                      {req.fromRating} Elo{req.fromUsername ? ` · @${req.fromUsername}` : ''}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <ChunkyButton
                    variant="mint"
                    size="xs"
                    disabled={busy || exiting}
                    onClick={() => onAcceptFriendRequest?.(req)}
                    className="w-full"
                  >
                    <Check /> Accept
                  </ChunkyButton>
                  <ChunkyButton
                    variant="secondary"
                    size="xs"
                    disabled={busy || exiting}
                    onClick={() => onDeclineFriendRequest?.(req)}
                    className="w-full"
                  >
                    <X /> Decline
                  </ChunkyButton>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Outgoing Invite Waiting Banner */}
      {outgoingState.item && (() => {
        const out = outgoingState.item;
        const hasTimer = out.status === 'sent' && typeof out.expiresAt === 'number';
        const total = hasTimer
          ? Math.max(1, (out.expiresAt ?? 0) - (out.createdAt ?? (out.expiresAt ?? 0) - 120_000))
          : 1;
        const remaining = hasTimer ? Math.max(0, (out.expiresAt ?? 0) - now) : 0;
        const ratio = hasTimer ? Math.max(0, Math.min(1, remaining / total)) : 1;
        const pct = Math.round(ratio * 100);
        const isCritical = hasTimer && (remaining <= 15_000 || ratio <= 0.15);

        return (
          <div
            className={cn(
              'grid transition-[grid-template-rows,margin] duration-200 ease-out',
              outgoingState.exiting ? 'grid-rows-[0fr] -mb-2.5' : 'grid-rows-[1fr]',
            )}
          >
            <div className="min-h-0 overflow-hidden pb-1.5 -mb-1.5">
              <div
                role="status"
                className={cn(
                  'rounded-[20px] border-2 bg-surface p-3.5 text-ink',
                  out.status === 'error' || isCritical
                    ? 'border-crimson shadow-lip-crimson'
                    : 'border-sand shadow-lip',
                  outgoingState.exiting
                    ? 'pointer-events-none animate-banner-out'
                    : 'pointer-events-auto animate-banner-in',
                )}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <PillBadge
                    tone={out.status === 'error' || isCritical ? 'crimson' : 'amber'}
                  >
                    <Swords className="size-3.5" />
                    {out.status === 'error' ? 'Invite Failed' : 'Duel Invite Sent'}
                  </PillBadge>
                  <div className="flex items-center gap-1.5">
                    {hasTimer && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums transition-colors',
                          isCritical
                            ? 'border-crimson/40 bg-crimson-tint text-crimson'
                            : 'border-sand bg-surface-2 text-muted',
                        )}
                      >
                        <Clock className="size-3" />
                        {formatCountdown(remaining)}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={outgoingState.exiting}
                      onClick={onCancelOutgoing}
                      aria-label="Cancel duel invite"
                      className="grid size-6 min-h-6 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <img
                    src={`/assets/emote-${out.target.champion}.webp`}
                    alt=""
                    decoding="async"
                    className="size-10 shrink-0 rounded-[11px] border-2 border-sand bg-surface-2 object-contain"
                  />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <strong className="truncate font-sans text-[13.5px] leading-tight font-extrabold text-ink">
                      {out.target.nickname}
                    </strong>
                    <p className="m-0 text-xs font-semibold text-muted">{out.message}</p>
                  </div>
                  <ChunkyButton
                    variant="secondary"
                    size="xs"
                    disabled={outgoingState.exiting}
                    onClick={onCancelOutgoing}
                  >
                    Cancel
                  </ChunkyButton>
                </div>
                {out.status !== 'error' && (
                  <div
                    role="progressbar"
                    aria-label="Outgoing duel invite time remaining"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={hasTimer ? pct : 100}
                    className="mt-3 h-2 w-full overflow-hidden rounded-full border border-sand bg-surface-2"
                  >
                    <div
                      className={cn(
                        'h-full w-full origin-left rounded-full transition-[transform,background-color] duration-100 ease-linear',
                        out.status === 'opening'
                          ? 'animate-pulse bg-amber/70'
                          : isCritical
                            ? 'bg-crimson'
                            : 'bg-amber',
                      )}
                      style={{ transform: `scaleX(${ratio})` }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Transient Declined / Info Notice */}
      {noticeState.item && (
        <div
          className={cn(
            'grid transition-[grid-template-rows,margin] duration-200 ease-out',
            noticeState.exiting ? 'grid-rows-[0fr] -mb-2.5' : 'grid-rows-[1fr]',
          )}
        >
          <div className="min-h-0 overflow-hidden pb-1.5 -mb-1.5">
            <div
              role="status"
              className={cn(
                'overflow-hidden rounded-2xl border-2 border-sand bg-surface px-3.5 pt-2.5 pb-2 text-xs font-bold text-ink shadow-lip',
                noticeState.exiting
                  ? 'pointer-events-none animate-banner-out'
                  : 'pointer-events-auto animate-banner-in',
              )}
            >
              <div className="flex items-center justify-between gap-2.5">
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Swords
                    className={
                      noticeState.item.kind === 'error'
                        ? 'size-4 shrink-0 text-crimson'
                        : 'size-4 shrink-0 text-cobalt'
                    }
                  />
                  <span className="truncate">{noticeState.item.text}</span>
                </span>
                <button
                  type="button"
                  disabled={noticeState.exiting}
                  onClick={onDismissNotice}
                  aria-label="Dismiss notification"
                  className="grid size-6 min-h-6 shrink-0 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div
                aria-hidden="true"
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full border border-sand bg-surface-2"
              >
                <div
                  key={noticeState.item.id ?? noticeState.item.text}
                  className={cn(
                    'h-full w-full origin-left rounded-full animate-banner-countdown-5s',
                    noticeState.item.kind === 'error' ? 'bg-crimson' : 'bg-cobalt',
                  )}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
