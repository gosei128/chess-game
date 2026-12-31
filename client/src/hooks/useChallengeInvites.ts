import { useCallback, useEffect, useState } from 'react';
import type {
  AchievementUnlockPush,
  FriendChallenge,
  LiveFriendRequestPush,
} from '@arcade-chess/shared';
import { soundEngine } from '../lib/sfx';

export interface ChallengeDeclinedEvent {
  id: string;
  roomCode: string;
  byNickname: string;
  at: number;
}

export interface FriendAcceptedEvent {
  byUserId: string;
  byNickname: string;
  at: number;
}

/**
 * Subscribes a signed-in registered player to real-time social & achievement events
 * via Server-Sent Events (`/api/challenges/stream`):
 * - Incoming duel challenges + cancellations + decline notifications
 * - Incoming friend requests + friend accepts + live friends-list refresh triggers
 * - Live achievement unlock celebration toasts
 */
export function useChallengeInvites(
  enabled: boolean,
  accountKey: string | undefined,
  soundEnabled: boolean,
) {
  const [incomingChallenges, setIncomingChallenges] = useState<FriendChallenge[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<LiveFriendRequestPush[]>([]);
  const [achievementToasts, setAchievementToasts] = useState<AchievementUnlockPush[]>([]);
  const [declinedEvent, setDeclinedEvent] = useState<ChallengeDeclinedEvent | null>(null);
  const [acceptedFriendEvent, setAcceptedFriendEvent] = useState<FriendAcceptedEvent | null>(null);
  const [friendsPulse, setFriendsPulse] = useState(0);

  const removeLocalChallenge = useCallback((challengeId: string) => {
    setIncomingChallenges((prev) => prev.filter((c) => c.id !== challengeId));
  }, []);

  const removeLocalFriendRequest = useCallback((fromUserId: string) => {
    setIncomingFriendRequests((prev) => prev.filter((r) => r.fromUserId !== fromUserId));
  }, []);

  const dismissAchievementToast = useCallback((achievementId: string) => {
    setAchievementToasts((prev) => prev.filter((a) => a.id !== achievementId));
  }, []);

  const pushAchievementToast = useCallback(
    (ach: AchievementUnlockPush) => {
      setAchievementToasts((prev) => {
        if (prev.some((x) => x.id === ach.id)) return prev;
        return [ach, ...prev].slice(0, 3);
      });
      soundEngine.playDiamondReward(soundEnabled);
    },
    [soundEnabled],
  );

  const clearDeclinedEvent = useCallback(() => {
    setDeclinedEvent(null);
  }, []);

  const clearAcceptedFriendEvent = useCallback(() => {
    setAcceptedFriendEvent(null);
  }, []);

  useEffect(() => {
    setIncomingChallenges([]);
    setIncomingFriendRequests([]);
    setAchievementToasts([]);
    setDeclinedEvent(null);
    setAcceptedFriendEvent(null);
  }, [accountKey]);

  useEffect(() => {
    if (!enabled || !accountKey) {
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

    const onFriendRequest = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const req = JSON.parse(e.data) as LiveFriendRequestPush;
        if (!req || !req.fromUserId) return;
        setIncomingFriendRequests((prev) => {
          const without = prev.filter((r) => r.fromUserId !== req.fromUserId);
          return [req, ...without].slice(0, 3);
        });
        setFriendsPulse((n) => n + 1);
        soundEngine.playMove(soundEnabled);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const onFriendAccepted = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const data = JSON.parse(e.data) as { byUserId?: string; byNickname?: string };
        if (data.byNickname) {
          setAcceptedFriendEvent({
            byUserId: data.byUserId ?? '',
            byNickname: data.byNickname,
            at: Date.now(),
          });
        }
        setFriendsPulse((n) => n + 1);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const onFriendsDirty = () => {
      if (closed) return;
      setFriendsPulse((n) => n + 1);
    };

    const onAchievement = (e: MessageEvent<string>) => {
      if (closed) return;
      try {
        const ach = JSON.parse(e.data) as AchievementUnlockPush;
        if (!ach || !ach.id) return;
        pushAchievementToast(ach);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    source.addEventListener('challenges', onChallenges as EventListener);
    source.addEventListener('challenge', onChallenge as EventListener);
    source.addEventListener('challenge_removed', onRemoved as EventListener);
    source.addEventListener('challenge_declined', onDeclined as EventListener);
    source.addEventListener('friend_request', onFriendRequest as EventListener);
    source.addEventListener('friend_accepted', onFriendAccepted as EventListener);
    source.addEventListener('friends_dirty', onFriendsDirty as EventListener);
    source.addEventListener('achievement_unlocked', onAchievement as EventListener);

    return () => {
      closed = true;
      source.removeEventListener('challenges', onChallenges as EventListener);
      source.removeEventListener('challenge', onChallenge as EventListener);
      source.removeEventListener('challenge_removed', onRemoved as EventListener);
      source.removeEventListener('challenge_declined', onDeclined as EventListener);
      source.removeEventListener('friend_request', onFriendRequest as EventListener);
      source.removeEventListener('friend_accepted', onFriendAccepted as EventListener);
      source.removeEventListener('friends_dirty', onFriendsDirty as EventListener);
      source.removeEventListener('achievement_unlocked', onAchievement as EventListener);
      source.close();
    };
  }, [enabled, accountKey, soundEnabled, pushAchievementToast]);

  // Periodically prune expired challenges locally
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

  // Auto-dismiss achievement unlock toasts after 6s
  useEffect(() => {
    if (achievementToasts.length === 0) return;
    const timer = window.setTimeout(() => {
      setAchievementToasts((prev) => prev.slice(0, -1));
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [achievementToasts]);

  return {
    incomingChallenges,
    incomingFriendRequests,
    achievementToasts,
    declinedEvent,
    acceptedFriendEvent,
    friendsPulse,
    clearDeclinedEvent,
    clearAcceptedFriendEvent,
    removeLocalChallenge,
    removeLocalFriendRequest,
    dismissAchievementToast,
    pushAchievementToast,
  };
}
