import type {
  AccountProfile,
  AchievementUnlockPush,
  AuthCapabilities,
  AuthSessionResponse,
  LeaderboardEntry,
  MatchOptions,
  MatchSummary,
  PuzzleLeaderboardEntry,
  UserProgressSync,
} from '@arcade-chess/shared';
import { cachedQuery, currentViewer, invalidateQueryCache } from './queryCache';

export interface AuthMutationResult {
  ok: boolean;
  account?: AccountProfile;
  upgradedGuest?: boolean;
  capabilities?: AuthCapabilities;
  error?: string;
}

export interface LiveLeaderboardPayload {
  entries: LeaderboardEntry[];
  viewerRank?: LeaderboardEntry | null;
  totalPlayers: number;
  onlineNow: number;
  updatedAt: number;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T | null }> {
  const viewer = currentViewer();
  try {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
      headers: {
        ...(viewer.id ? { 'X-Expected-Account': viewer.id } : {}),
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const data = (await res.json().catch(() => null)) as T | null;
    if (currentViewer().revision !== viewer.revision) return { status: 409, data: null };
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

export async function fetchAuthSession(): Promise<AuthSessionResponse | null> {
  const { status, data } = await apiJson<AuthSessionResponse>('/api/auth/me');
  return status >= 200 && status < 300 ? data : null;
}

export async function ensureGuestSession(
  nickname?: string,
  champion?: number,
): Promise<AccountProfile | null> {
  const { status, data } = await apiJson<{ ok?: boolean; account?: AccountProfile }>('/api/auth/guest', {
    method: 'POST',
    body: JSON.stringify({ nickname, champion }),
  });
  return status >= 200 && status < 300 && data?.account ? data.account : null;
}

export async function registerAccount(payload: {
  username: string;
  email: string;
  password: string;
  displayName?: string;
  champion?: number;
}): Promise<AuthMutationResult> {
  const { status, data } = await apiJson<AuthMutationResult>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (status >= 200 && status < 300 && data?.ok) {
    invalidateQueryCache();
    return data;
  }
  return { ok: false, error: data?.error ?? 'Unable to create account right now.' };
}

export async function loginAccount(payload: {
  identifier: string;
  password: string;
}): Promise<AuthMutationResult> {
  const { status, data } = await apiJson<AuthMutationResult>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (status >= 200 && status < 300 && data?.ok) {
    invalidateQueryCache();
    return data;
  }
  return { ok: false, error: data?.error ?? 'Unable to sign in right now.' };
}

export async function logoutAccount(): Promise<boolean> {
  const { status, data } = await apiJson<{ ok?: boolean }>('/api/auth/logout', { method: 'POST' });
  if (status < 200 || status >= 300 || !data?.ok) return false;
  invalidateQueryCache();
  return true;
}

export async function updateServerProfile(patch: {
  nickname?: string;
  champion?: number;
}): Promise<AccountProfile | null> {
  const { status, data } = await apiJson<{ ok?: boolean; account?: AccountProfile }>(
    '/api/auth/profile',
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
  return status >= 200 && status < 300 && data?.account ? data.account : null;
}

export async function recordServerBotMatch(
  outcome: 'win' | 'loss' | 'draw',
  difficulty: MatchOptions['difficulty'],
): Promise<{ account: AccountProfile; diamondsAwarded: number; botDelta: number } | null> {
  const { status, data } = await apiJson<{
    ok?: boolean;
    account?: AccountProfile;
    diamondsAwarded?: number;
    botDelta?: number;
  }>('/api/matches/bot', {
    method: 'POST',
    body: JSON.stringify({ outcome, difficulty }),
  });
  if (status >= 200 && status < 300 && data?.account) {
    return {
      account: data.account,
      diamondsAwarded: data.diamondsAwarded ?? 0,
      botDelta: data.botDelta ?? 0,
    };
  }
  return null;
}

export async function purchaseServerShopItem(
  sku: string,
): Promise<{ ok: boolean; account?: AccountProfile; error?: string }> {
  const { status, data } = await apiJson<{ ok?: boolean; account?: AccountProfile; error?: string }>(
    '/api/shop/purchase',
    {
      method: 'POST',
      body: JSON.stringify({ sku }),
    },
  );
  if (status >= 200 && status < 300 && data?.ok && data.account) {
    return { ok: true, account: data.account };
  }
  return { ok: false, error: data?.error ?? 'Purchase could not be completed.' };
}

export async function claimServerQuest(
  questId: string,
  dateKey: string,
): Promise<{ ok: boolean; account?: AccountProfile; error?: string }> {
  const { status, data } = await apiJson<{ ok?: boolean; account?: AccountProfile; error?: string }>(
    '/api/quests/claim',
    {
      method: 'POST',
      body: JSON.stringify({ questId, dateKey }),
    },
  );
  if (status >= 200 && status < 300 && data?.ok && data.account) {
    return { ok: true, account: data.account };
  }
  return { ok: false, error: data?.error ?? 'Quest claim failed.' };
}

export async function fetchLiveLeaderboard(
  pool: 'pvp' | 'bullet' | 'blitz' | 'series' = 'pvp',
  force = false,
): Promise<LiveLeaderboardPayload | null> {
  return cachedQuery(
    `lb:${pool}`,
    async () => {
      const query = pool === 'pvp' ? '' : `?pool=${encodeURIComponent(pool)}`;
      const { status, data } = await apiJson<LiveLeaderboardPayload>(`/api/leaderboard${query}`);
      return status >= 200 && status < 300 ? data : null;
    },
    { ttlMs: 15_000, force },
  );
}

export async function fetchMatchHistory(): Promise<MatchSummary[]> {
  const { status, data } = await apiJson<{ ok?: boolean; matches?: MatchSummary[] }>('/api/matches/me');
  return status >= 200 && status < 300 && Array.isArray(data?.matches) ? data.matches : [];
}

export interface ServerMatchReplay {
  id: string;
  pool: string;
  rated: boolean;
  whiteId: string | null;
  blackId: string | null;
  whiteName: string;
  blackName: string;
  winner: 'w' | 'b' | 'draw';
  reason: string;
  plyCount: number;
  pgn: string;
  finishedAt: number;
}

export async function fetchMatchReplay(matchId: string): Promise<ServerMatchReplay | null> {
  return cachedQuery(
    `replay:${matchId}`,
    async () => {
      const { status, data } = await apiJson<{ ok?: boolean; replay?: ServerMatchReplay }>(
        `/api/matches/${encodeURIComponent(matchId)}`,
      );
      return status >= 200 && status < 300 && data?.ok && data.replay ? data.replay : null;
    },
    // Finished match replays are immutable
    { ttlMs: Infinity },
  );
}

export async function fetchServerProgress(): Promise<UserProgressSync | null> {
  const { status, data } = await apiJson<{ ok?: boolean; progress?: UserProgressSync }>('/api/progress');
  return status >= 200 && status < 300 && data?.ok && data.progress ? data.progress : null;
}

export async function saveServerProgress(
  patch: Partial<UserProgressSync>,
): Promise<{
  ok: boolean;
  progress?: UserProgressSync;
  newlyUnlocked?: AchievementUnlockPush[];
  account?: AccountProfile;
}> {
  const { status, data } = await apiJson<{
    ok?: boolean;
    progress?: UserProgressSync;
    newlyUnlocked?: AchievementUnlockPush[];
    account?: AccountProfile;
  }>('/api/progress', {
    method: 'POST',
    body: JSON.stringify(patch),
  });
  if (status >= 200 && status < 300 && data?.ok) {
    return {
      ok: true,
      progress: data.progress,
      newlyUnlocked: data.newlyUnlocked ?? [],
      account: data.account,
    };
  }
  return { ok: false };
}

export async function triggerAchievementEvent(
  eventId: 'trap-master' | 'gm-slayer' | 'quick-mate' | 'bo3-comeback',
): Promise<{ ok: boolean; unlocked?: AchievementUnlockPush | null; account?: AccountProfile | null }> {
  const { status, data } = await apiJson<{
    ok?: boolean;
    unlocked?: AchievementUnlockPush | null;
    account?: AccountProfile | null;
  }>('/api/achievements/event', {
    method: 'POST',
    body: JSON.stringify({ eventId }),
  });
  if (status >= 200 && status < 300 && data?.ok) {
    return { ok: true, unlocked: data.unlocked ?? null, account: data.account ?? null };
  }
  return { ok: false };
}

export async function fetchPuzzleLeaderboard(force = false): Promise<PuzzleLeaderboardEntry[]> {
  return cachedQuery(
    'lb:puzzles',
    async () => {
      const { status, data } = await apiJson<{ ok?: boolean; entries?: PuzzleLeaderboardEntry[] }>(
        '/api/leaderboard/puzzles',
      );
      return status >= 200 && status < 300 && Array.isArray(data?.entries) ? data.entries : [];
    },
    { ttlMs: 15_000, force },
  );
}

export async function updateAccountCredentials(input: {
  currentPassword: string;
  newPassword?: string;
  newEmail?: string;
}): Promise<{ ok: boolean; account?: AccountProfile; error?: string }> {
  const { status, data } = await apiJson<{ ok?: boolean; account?: AccountProfile; error?: string }>(
    '/api/auth/credentials',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
  if (status >= 200 && status < 300 && data?.ok && data.account) {
    return { ok: true, account: data.account };
  }
  return { ok: false, error: data?.error ?? 'Could not update credentials.' };
}
