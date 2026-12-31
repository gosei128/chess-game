import { useCallback, useEffect, useState } from 'react';
import type { FriendChallenge } from '@arcade-chess/shared';
import { soundEngine } from '../lib/sfx';

export interface ChallengeDeclinedEvent {
  id: string;
  roomCode: string;
  byNickname: string;
  at: number;
}

/**
 * Subscribes a signed-in registered player to real-time duel challenge invites
 * via Server-Sent Events (`/api/challenges/stream`), keeping incoming invites
 * synced instantaneously across tabs and surfacing decline notifications.
 */
export function useChallengeInvites(
  enabled: boolean,
  accountKey: string | undefined,
  soundEnabled: boolean,
) {
  const [incomingChallenges, setIncomingChallenges] = useState<FriendChallenge[]>([]);
  const [declinedEvent, setDeclinedEvent] = useState<ChallengeDeclinedEvent | null>(null);

  const removeLocalChallenge = useCallback((challengeId: string) => {
    setIncomingChallenges((prev) => prev.filter((c) => c.id !== challengeId));
  }, []);

  const clearDeclinedEvent = useCallback(() => {
    setDeclinedEvent(null);
  }, []);

  useEffect(() => {
    if (!enabled || !accountKey) {
      setIncomingChallenges([]);
      return;
    }

    let closed = false;
    const source = new EventSource('/api/challenges/stream', { withCredentials: true });

    const onChallenges = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(e.data) as { challenges?: FriendChallenge[] };
        const now = Date.now();
        const list = Array.isArray(parsed.challenges)
          ? parsed.challenges.filter((c) => c.expiresAt > now)
          : [];
        setIncomingChallenges(list);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const onChallenge = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const ch = JSON.parse(e.data) as FriendChallenge;
        if (!ch || !ch.id || ch.expiresAt <= Date.now()) return;
        setIncomingChallenges((prev) => {
          const withoutSame = prev.filter(
            (item) => item.id !== ch.id && item.fromUserId !== ch.fromUserId,
          );
          return [ch, ...withoutSame];
        });
        soundEngine.playMatchFound(soundEnabled);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const onRemoved = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(e.data) as { id?: string };
        if (parsed.id) {
          setIncomingChallenges((prev) => prev.filter((item) => item.id !== parsed.id));
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const onDeclined = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(e.data) as {
          id?: string;
          roomCode?: string;
          byNickname?: string;
        };
        if (parsed.byNickname) {
          setDeclinedEvent({
            id: parsed.id ?? String(Date.now()),
            roomCode: parsed.roomCode ?? '',
            byNickname: parsed.byNickname,
            at: Date.now(),
          });
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    source.addEventListener('challenges', onChallenges as EventListener);
    source.addEventListener('challenge', onChallenge as EventListener);
    source.addEventListener('challenge_removed', onRemoved as EventListener);
    source.addEventListener('challenge_declined', onDeclined as EventListener);

    return () => {
      closed = true;
      source.removeEventListener('challenges', onChallenges as EventListener);
      source.removeEventListener('challenge', onChallenge as EventListener);
      source.removeEventListener('challenge_removed', onRemoved as EventListener);
      source.removeEventListener('challenge_declined', onDeclined as EventListener);
      source.close();
    };
  }, [enabled, accountKey, soundEnabled]);

  // Periodically prune expired invites locally so banners disappear right on schedule.
  useEffect(() => {
    if (incomingChallenges.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setIncomingChallenges((prev) => {
        const next = prev.filter((c) => c.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [incomingChallenges.length]);

  return {
    incomingChallenges,
    declinedEvent,
    clearDeclinedEvent,
    removeLocalChallenge,
  };
}
