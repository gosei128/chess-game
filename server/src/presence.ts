import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type {
  AchievementUnlockPush,
  FriendChallenge,
  LiveFriendRequestPush,
  MatchOptions,
} from '@arcade-chess/shared';
import type { RoomMetrics } from './rooms.js';

const PRESENCE_TTL_MS = 45_000;
const CHALLENGE_TTL_MS = 120_000;
const SUMMARY_CACHE_TTL_MS = 2_000;
const MAX_VISITORS = 10_000;
const MAX_CHALLENGES = 500;
const MAX_STREAMS_PER_USER = 5;
const MAX_TOTAL_STREAMS = 2_000;

interface VisitorEntry {
  lastSeen: number;
  userId: string | null;
}

export interface OnlineSummary {
  online: number;
  playing: number;
  queued: number;
  activeMatches: number;
}

/**
 * Pure in-memory presence & friend-challenge hub.
 * Zero SQLite writes; bounded maps with lazy pruning, 2s summary caching,
 * and instant SSE push for incoming / cancelled / declined duel challenges.
 */
export class PresenceHub {
  private readonly visitors = new Map<string, VisitorEntry>();
  private readonly userLastSeen = new Map<string, number>();
  private readonly challenges = new Map<string, FriendChallenge>();
  private readonly userStreams = new Map<string, Set<ServerResponse>>();
  private totalStreams = 0;
  private lastPruneAt = 0;
  private cachedSummary: { value: OnlineSummary; expiresAt: number } | null = null;

  subscribeUser(userId: string, res: ServerResponse): boolean {
    if (!userId || this.totalStreams >= MAX_TOTAL_STREAMS) return false;
    let set = this.userStreams.get(userId);
    if (!set) {
      set = new Set();
      this.userStreams.set(userId, set);
    }
    if (set.size >= MAX_STREAMS_PER_USER) {
      const oldest = set.values().next().value;
      if (oldest) {
        set.delete(oldest);
        this.totalStreams = Math.max(0, this.totalStreams - 1);
        try {
          oldest.end();
        } catch {
          // Ignore closed stream errors
        }
      }
    }
    set.add(res);
    this.totalStreams++;
    this.userLastSeen.set(userId, Date.now());
    return true;
  }

  unsubscribeUser(userId: string, res: ServerResponse): void {
    const set = this.userStreams.get(userId);
    if (!set) return;
    if (set.delete(res)) {
      this.totalStreams = Math.max(0, this.totalStreams - 1);
    }
    if (set.size === 0) {
      this.userStreams.delete(userId);
    }
  }

  pushToUser(userId: string, event: string, data: unknown): void {
    const set = this.userStreams.get(userId);
    if (!set || set.size === 0) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of Array.from(set)) {
      if (res.writableEnded || res.destroyed) {
        this.unsubscribeUser(userId, res);
        continue;
      }
      try {
        res.write(frame);
      } catch {
        this.unsubscribeUser(userId, res);
      }
    }
  }

  private prune(now = Date.now()): void {
    if (now - this.lastPruneAt < 10_000) return;
    this.lastPruneAt = now;
    const cutoff = now - PRESENCE_TTL_MS;

    for (const [key, entry] of this.visitors.entries()) {
      if (entry.lastSeen < cutoff) this.visitors.delete(key);
    }
    for (const [uid, ts] of this.userLastSeen.entries()) {
      if (ts < cutoff) this.userLastSeen.delete(uid);
    }
    for (const [id, ch] of this.challenges.entries()) {
      if (ch.expiresAt <= now) this.challenges.delete(id);
    }
  }

  touch(visitorKey: string, userId?: string | null, now = Date.now()): void {
    this.prune(now);
    const cleanKey = visitorKey.slice(0, 64);
    if (!cleanKey) return;

    const isNewVisitor = !this.visitors.has(cleanKey);
    if (this.visitors.size >= MAX_VISITORS && isNewVisitor) {
      const oldest = this.visitors.keys().next().value;
      if (oldest) this.visitors.delete(oldest);
    }
    const uid = userId || null;
    this.visitors.set(cleanKey, { lastSeen: now, userId: uid });
    if (uid) {
      this.userLastSeen.set(uid, now);
    }
    if (isNewVisitor) {
      this.cachedSummary = null;
    }
  }

  isUserOnline(userId: string, now = Date.now()): boolean {
    const ts = this.userLastSeen.get(userId);
    if (ts === undefined) return false;
    if (now - ts > PRESENCE_TTL_MS) {
      this.userLastSeen.delete(userId);
      return false;
    }
    return true;
  }

  getOnlineSummary(metrics: RoomMetrics, now = Date.now()): OnlineSummary {
    if (this.cachedSummary && this.cachedSummary.expiresAt > now) {
      return this.cachedSummary.value;
    }
    this.prune(now);
    const cutoff = now - PRESENCE_TTL_MS;
    let activeVisitors = 0;
    for (const entry of this.visitors.values()) {
      if (entry.lastSeen >= cutoff) activeVisitors++;
    }

    const inRooms = metrics.seatedPlayers + metrics.spectators + metrics.queuedPlayers;
    const value: OnlineSummary = {
      online: Math.max(activeVisitors, inRooms),
      playing: metrics.seatedPlayers,
      queued: metrics.queuedPlayers,
      activeMatches: metrics.activeRooms,
    };
    this.cachedSummary = { value, expiresAt: now + SUMMARY_CACHE_TTL_MS };
    return value;
  }

  createChallenge(input: {
    fromUserId: string;
    fromUsername: string | null;
    fromNickname: string;
    fromChampion: number;
    fromRating: number;
    toUserId: string;
    roomCode: string;
    options: MatchOptions;
  }): FriendChallenge {
    const now = Date.now();
    this.prune(now);

    // Replace any existing pending challenge from the same sender to the same target.
    for (const [id, existing] of this.challenges.entries()) {
      if (existing.fromUserId === input.fromUserId && existing.toUserId === input.toUserId) {
        this.challenges.delete(id);
      }
    }

    if (this.challenges.size >= MAX_CHALLENGES) {
      const oldest = this.challenges.keys().next().value;
      if (oldest) this.challenges.delete(oldest);
    }

    const challenge: FriendChallenge = {
      id: 'ch_' + randomBytes(6).toString('hex'),
      fromUserId: input.fromUserId,
      fromUsername: input.fromUsername,
      fromNickname: input.fromNickname,
      fromChampion: input.fromChampion,
      fromRating: input.fromRating,
      toUserId: input.toUserId,
      roomCode: input.roomCode,
      options: input.options,
      createdAt: now,
      expiresAt: now + CHALLENGE_TTL_MS,
    };
    this.challenges.set(challenge.id, challenge);
    this.pushToUser(input.toUserId, 'challenge', challenge);
    return challenge;
  }

  getIncomingChallenges(
    userId: string,
    isRoomActive?: (code: string) => boolean,
    now = Date.now(),
  ): FriendChallenge[] {
    const out: FriendChallenge[] = [];
    for (const [id, ch] of this.challenges.entries()) {
      if (ch.expiresAt <= now) {
        this.challenges.delete(id);
        continue;
      }
      if (ch.toUserId !== userId) continue;
      if (isRoomActive && !isRoomActive(ch.roomCode)) {
        this.challenges.delete(id);
        continue;
      }
      out.push(ch);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  consumeChallenge(challengeId: string, toUserId: string): FriendChallenge | null {
    const ch = this.challenges.get(challengeId);
    if (!ch) return null;
    if (ch.toUserId !== toUserId) return null;
    this.challenges.delete(challengeId);
    this.pushToUser(toUserId, 'challenge_removed', { id: ch.id });
    if (ch.expiresAt <= Date.now()) return null;
    return ch;
  }

  notifyChallengeDeclined(challenge: FriendChallenge, byNickname: string): void {
    this.pushToUser(challenge.fromUserId, 'challenge_declined', {
      id: challenge.id,
      roomCode: challenge.roomCode,
      byNickname,
    });
  }

  cancelChallengesForRoom(roomCode: string, fromUserId: string): number {
    const code = roomCode.trim().toUpperCase();
    if (!code) return 0;
    let removed = 0;
    for (const [id, ch] of this.challenges.entries()) {
      if (ch.roomCode === code && ch.fromUserId === fromUserId) {
        this.challenges.delete(id);
        this.pushToUser(ch.toUserId, 'challenge_removed', { id });
        removed++;
      }
    }
    return removed;
  }

  notifyFriendRequest(toUserId: string, payload: LiveFriendRequestPush): void {
    this.pushToUser(toUserId, 'friend_request', payload);
    this.pushToUser(toUserId, 'friends_dirty', { at: Date.now() });
  }

  notifyFriendAccepted(toUserId: string, byUserId: string, byNickname: string): void {
    this.pushToUser(toUserId, 'friend_accepted', {
      byUserId,
      byNickname,
      at: Date.now(),
    });
    this.pushToUser(toUserId, 'friends_dirty', { at: Date.now() });
  }

  notifyFriendsDirty(userIds: string[]): void {
    const at = Date.now();
    for (const uid of userIds) {
      if (uid) this.pushToUser(uid, 'friends_dirty', { at });
    }
  }

  notifyAchievementUnlocked(userId: string, achievement: AchievementUnlockPush): void {
    this.pushToUser(userId, 'achievement_unlocked', achievement);
  }

  getStreamStats(): { activeStreams: number; connectedUsers: number } {
    return {
      activeStreams: this.totalStreams,
      connectedUsers: this.userStreams.size,
    };
  }

  closeAllStreams(): void {
    for (const set of this.userStreams.values()) {
      for (const res of set) {
        try {
          res.end();
        } catch {
          // Ignore already closed streams
        }
      }
    }
    this.userStreams.clear();
    this.totalStreams = 0;
  }
}

export const presenceHub = new PresenceHub();
