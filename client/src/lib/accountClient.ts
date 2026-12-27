import type { AccountProfile, LeaderboardEntry, MatchOptions } from '@arcade-chess/shared';

const CREDS_KEY = 'arcade-chess:account-creds:v1';

interface AccountCreds {
  id: string;
  secret: string;
}

export function loadAccountCreds(): AccountCreds | null {
  try {
    const raw = window.localStorage.getItem(CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AccountCreds>;
    if (typeof parsed.id === 'string' && typeof parsed.secret === 'string') {
      return { id: parsed.id, secret: parsed.secret };
    }
    return null;
  } catch {
    return null;
  }
}

function saveAccountCreds(creds: AccountCreds): void {
  try {
    window.localStorage.setItem(CREDS_KEY, JSON.stringify(creds));
  } catch {
    // Ignore storage errors
  }
}

export async function syncServerAccount(payload: {
  nickname: string;
  champion: number;
  level: number;
  xp: number;
  coins: number;
  gems: number;
  wins: number;
  winStreak: number;
  ownedIds: string[];
}): Promise<AccountProfile | null> {
  try {
    const creds = loadAccountCreds();
    const res = await fetch('/api/account/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        id: creds?.id,
        secret: creds?.secret,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { account?: AccountProfile; secret?: string };
    if (data.account && data.secret) {
      saveAccountCreds({ id: data.account.id, secret: data.secret });
      return data.account;
    }
    return null;
  } catch {
    return null;
  }
}

export async function recordServerBotMatch(
  outcome: 'win' | 'loss' | 'draw',
  difficulty: MatchOptions['difficulty'],
): Promise<AccountProfile | null> {
  const creds = loadAccountCreds();
  if (!creds) return null;
  try {
    const res = await fetch('/api/account/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: creds.id,
        secret: creds.secret,
        outcome,
        difficulty,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; account?: AccountProfile };
    return data.account ?? null;
  } catch {
    return null;
  }
}

export interface LiveLeaderboardPayload {
  entries: LeaderboardEntry[];
  totalPlayers: number;
  onlineNow: number;
  updatedAt: number;
}

export async function fetchLiveLeaderboard(): Promise<LiveLeaderboardPayload | null> {
  try {
    const res = await fetch('/api/leaderboard', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as LiveLeaderboardPayload;
  } catch {
    return null;
  }
}
