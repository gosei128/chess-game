import type {
  FriendChallenge,
  FriendsOverview,
  LiveRoomSummary,
  MatchOptions,
  PlayerSearchResult,
  PresenceSnapshot,
  PublicPlayerProfile,
} from '@arcade-chess/shared';

async function jsonPost<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return data;
}

export async function fetchPresence(visitorId: string): Promise<PresenceSnapshot | null> {
  try {
    const res = await fetch(`/api/presence?vid=${encodeURIComponent(visitorId)}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as PresenceSnapshot;
  } catch {
    return null;
  }
}

export async function fetchLiveRooms(): Promise<LiveRoomSummary[]> {
  try {
    const res = await fetch('/api/rooms/live', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; rooms?: LiveRoomSummary[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export async function fetchFriendsOverview(): Promise<FriendsOverview | null> {
  try {
    const res = await fetch('/api/friends', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<FriendsOverview>;
    return {
      friends: Array.isArray(data.friends) ? data.friends : [],
      incoming: Array.isArray(data.incoming) ? data.incoming : [],
      outgoing: Array.isArray(data.outgoing) ? data.outgoing : [],
    };
  } catch {
    return null;
  }
}

export async function sendFriendRequest(target: {
  userId?: string;
  username?: string;
}): Promise<{ ok: boolean; status?: 'pending' | 'accepted'; error?: string }> {
  try {
    return await jsonPost('/api/friends/request', target);
  } catch {
    return { ok: false, error: 'Network error — could not send friend request.' };
  }
}

export async function respondFriendRequest(
  requesterId: string,
  accept: boolean,
): Promise<{ ok: boolean; error?: string }> {
  try {
    return await jsonPost('/api/friends/respond', { requesterId, accept });
  } catch {
    return { ok: false, error: 'Network error.' };
  }
}

export async function removeFriend(userId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    return await jsonPost('/api/friends/remove', { userId });
  } catch {
    return { ok: false, error: 'Network error.' };
  }
}

export async function sendFriendChallenge(
  toUserId: string,
  roomCode: string,
  options: MatchOptions,
): Promise<{ ok: boolean; challenge?: FriendChallenge; error?: string }> {
  try {
    return await jsonPost('/api/challenges', { toUserId, roomCode, options });
  } catch {
    return { ok: false, error: 'Network error — could not send challenge.' };
  }
}

export async function respondFriendChallenge(
  challengeId: string,
  accept: boolean,
): Promise<{ ok: boolean; challenge?: FriendChallenge; error?: string }> {
  try {
    return await jsonPost('/api/challenges/respond', { challengeId, accept });
  } catch {
    return { ok: false, error: 'Network error.' };
  }
}

export async function cancelFriendChallenge(
  roomCode: string,
): Promise<{ ok: boolean; removed?: number; error?: string }> {
  try {
    return await jsonPost('/api/challenges/cancel', { roomCode });
  } catch {
    return { ok: false, error: 'Network error.' };
  }
}

export async function searchPlayers(query: string, limit = 10): Promise<PlayerSearchResult[]> {
  try {
    const res = await fetch(
      `/api/users/search?q=${encodeURIComponent(query)}&limit=${encodeURIComponent(String(limit))}`,
      {
        credentials: 'include',
        cache: 'no-store',
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; players?: PlayerSearchResult[] };
    return Array.isArray(data.players) ? data.players : [];
  } catch {
    return [];
  }
}

export async function fetchPublicPlayerProfile(
  idOrUsername: string,
): Promise<PublicPlayerProfile | null> {
  try {
    const res = await fetch(`/api/users/${encodeURIComponent(idOrUsername)}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; profile?: PublicPlayerProfile };
    return data.profile ?? null;
  } catch {
    return null;
  }
}
