import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Swords, X } from 'lucide-react';
import type { FriendChallenge, FriendEntry, MatchOptions } from '@arcade-chess/shared';
import { cn } from '../../lib/cn';
import { RankBadge } from './RankBadge';
import { ChunkyButton, PillBadge } from '../ui';

export interface OutgoingDuelInvite {
  target: FriendEntry;
  roomCode: string | null;
  status: 'opening' | 'sent' | 'error';
  message: string;
  options: MatchOptions;
}

interface DuelInviteBannerProps {
  incomingChallenges: FriendChallenge[];
  outgoingInvite: OutgoingDuelInvite | null;
  notice: { kind: 'info' | 'error'; text: string } | null;
  busyChallengeId: string | null;
  onAccept: (challenge: FriendChallenge) => void;
  onDecline: (challenge: FriendChallenge) => void;
  onCancelOutgoing: () => void;
  onDismissNotice: () => void;
}

const EXIT_MS = 220;

interface PresenceEntry<T> {
  key: string;
  item: T;
  exiting: boolean;
}

/** Keeps removed incoming invites mounted for EXIT_MS so they slide & collapse out smoothly. */
function usePresenceList<T extends { id: string }>(items: T[]): PresenceEntry<T>[] {
  const [entries, setEntries] = useState<PresenceEntry<T>[]>(() =>
    items.map((item) => ({ key: item.id, item, exiting: false })),
  );
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const activeById = new Map(items.map((i) => [i.id, i]));

    setEntries((prev) => {
      const next: PresenceEntry<T>[] = [];
      const seen = new Set<string>();

      // Add/update active items in current order first
      for (const item of items) {
        seen.add(item.id);
        const timer = timersRef.current.get(item.id);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timersRef.current.delete(item.id);
        }
        next.push({ key: item.id, item, exiting: false });
      }

      // Retain previously visible items briefly in exiting state
      for (const entry of prev) {
        if (seen.has(entry.key)) continue;
        if (!activeById.has(entry.key)) {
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
  const series = opts.series ? (opts.escalating ? ' · 5→3→1m' : ' · Bo3') : '';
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
  outgoingInvite,
  notice,
  busyChallengeId,
  onAccept,
  onDecline,
  onCancelOutgoing,
  onDismissNotice,
}: DuelInviteBannerProps) {
  const [now, setNow] = useState(() => Date.now());
  const cappedIncoming = useMemo(() => incomingChallenges.slice(0, 3), [incomingChallenges]);
  const visibleIncoming = usePresenceList(cappedIncoming);
  const outgoingState = useSinglePresence(outgoingInvite);
  const noticeState = useSinglePresence(notice);

  useEffect(() => {
    if (visibleIncoming.length === 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [visibleIncoming.length]);

  if (visibleIncoming.length === 0 && !outgoingState.item && !noticeState.item) {
    return null;
  }

  return (
    <aside
      aria-label="Duel invitations"
      className="pointer-events-none fixed top-4 right-4 z-[70] flex w-[min(372px,calc(100vw-32px))] flex-col gap-2.5"
    >
      {/* Incoming Duel Invite Cards */}
      {visibleIncoming.map(({ key, item: ch, exiting }) => {
        const total = Math.max(1, ch.expiresAt - ch.createdAt);
        const remaining = Math.max(0, ch.expiresAt - now);
        const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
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
                  'overflow-hidden rounded-[20px] border-2 border-cobalt bg-surface p-3.5 text-ink shadow-lip-cobalt',
                  exiting
                    ? 'pointer-events-none animate-banner-out'
                    : 'pointer-events-auto animate-banner-in',
                )}
              >
                {/* Header Strip */}
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <PillBadge tone="cobalt" className="gap-1.5">
                    <Swords className="size-3.5" />
                    Duel Invite
                  </PillBadge>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-extrabold text-muted">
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

                {/* Challenger Identity */}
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

                {/* Accept / Decline Chunky Actions */}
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

                {/* Live Expiry Bar */}
                <div className="-mx-3.5 -mb-3.5 mt-3 h-1 w-[calc(100%+28px)] bg-surface-2">
                  <div
                    className="h-full bg-cobalt transition-[width] duration-500 ease-linear"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Outgoing Invite Waiting Banner */}
      {outgoingState.item && (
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
                'rounded-[20px] border-2 border-sand bg-surface p-3.5 text-ink shadow-lip',
                outgoingState.exiting
                  ? 'pointer-events-none animate-banner-out'
                  : 'pointer-events-auto animate-banner-in',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <PillBadge tone={outgoingState.item.status === 'error' ? 'crimson' : 'amber'}>
                  <Swords className="size-3.5" />
                  {outgoingState.item.status === 'error' ? 'Invite Failed' : 'Duel Invite Sent'}
                </PillBadge>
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
              <div className="flex items-center gap-2.5">
                <img
                  src={`/assets/emote-${outgoingState.item.target.champion}.webp`}
                  alt=""
                  decoding="async"
                  className="size-10 shrink-0 rounded-[11px] border-2 border-sand bg-surface-2 object-contain"
                />
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <strong className="truncate font-sans text-[13.5px] leading-tight font-extrabold text-ink">
                    {outgoingState.item.target.nickname}
                  </strong>
                  <p className="m-0 text-xs font-semibold text-muted">
                    {outgoingState.item.message}
                  </p>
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
            </div>
          </div>
        </div>
      )}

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
                'flex items-center justify-between gap-2.5 rounded-2xl border-2 border-sand bg-surface px-3.5 py-2.5 text-xs font-bold text-ink shadow-lip',
                noticeState.exiting
                  ? 'pointer-events-none animate-banner-out'
                  : 'pointer-events-auto animate-banner-in',
              )}
            >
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
          </div>
        </div>
      )}
    </aside>
  );
}
