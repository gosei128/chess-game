import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AccountProfile, LeaderboardEntry } from '@arcade-chess/shared';

interface StoredAccount extends AccountProfile {
  secret: string;
  isSeed?: boolean;
}

const DEFAULT_RATING = 1200;
const ELO_K = 32;

export function ratingToTier(rating: number): string {
  if (rating >= 1800) return 'CHAMPION I';
  if (rating >= 1650) return 'PLATINUM I';
  if (rating >= 1500) return 'GOLD I';
  if (rating >= 1350) return 'GOLD II';
  if (rating >= 1200) return 'GOLD III';
  if (rating >= 1050) return 'SILVER I';
  return 'BRONZE I';
}

export function computeEloDelta(
  ratingA: number,
  ratingB: number,
  scoreA: 0 | 0.5 | 1,
): { deltaA: number; deltaB: number } {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const deltaA = Math.round(ELO_K * (scoreA - expectedA));
  return { deltaA, deltaB: -deltaA };
}

const SEED_ACCOUNTS: Omit<StoredAccount, 'secret' | 'updatedAt'>[] = [
  {
    id: 'seed-rooksmasher',
    nickname: 'RookSmasher99',
    champion: 3,
    rating: 1620,
    level: 29,
    xp: 80,
    coins: 3400,
    gems: 510,
    wins: 142,
    losses: 48,
    draws: 11,
    winStreak: 9,
    bestStreak: 12,
    ownedIds: ['board-emerald', 'board-obsidian', 'trail-gold', 'frame-champion'],
    isSeed: true,
  },
  {
    id: 'seed-queengambit',
    nickname: 'QueenGambit_X',
    champion: 5,
    rating: 1510,
    level: 26,
    xp: 60,
    coins: 2850,
    gems: 420,
    wins: 128,
    losses: 53,
    draws: 14,
    winStreak: 6,
    bestStreak: 9,
    ownedIds: ['board-emerald', 'board-midnight', 'trail-frost', 'frame-classic'],
    isSeed: true,
  },
  {
    id: 'seed-gigaknight',
    nickname: 'Giga_Knight',
    champion: 1,
    rating: 1380,
    level: 22,
    xp: 40,
    coins: 1920,
    gems: 290,
    wins: 94,
    losses: 61,
    draws: 9,
    winStreak: 4,
    bestStreak: 7,
    ownedIds: ['board-emerald', 'board-sandstone', 'trail-cloud', 'frame-classic'],
    isSeed: true,
  },
  {
    id: 'seed-forkmaster',
    nickname: 'ForkMaster_Kai',
    champion: 4,
    rating: 1160,
    level: 16,
    xp: 55,
    coins: 1140,
    gems: 180,
    wins: 67,
    losses: 59,
    draws: 8,
    winStreak: 2,
    bestStreak: 5,
    ownedIds: ['board-emerald', 'trail-cloud', 'frame-classic'],
    isSeed: true,
  },
  {
    id: 'seed-castlecrusher',
    nickname: 'CastleCrusher',
    champion: 2,
    rating: 1085,
    level: 14,
    xp: 30,
    coins: 920,
    gems: 140,
    wins: 52,
    losses: 57,
    draws: 6,
    winStreak: 1,
    bestStreak: 4,
    ownedIds: ['board-emerald', 'trail-cloud', 'frame-classic'],
    isSeed: true,
  },
];

function toPublic(a: StoredAccount): AccountProfile {
  return {
    id: a.id,
    nickname: a.nickname,
    champion: a.champion,
    rating: a.rating,
    level: a.level,
    xp: a.xp,
    coins: a.coins,
    gems: a.gems,
    wins: a.wins,
    losses: a.losses,
    draws: a.draws,
    winStreak: a.winStreak,
    bestStreak: a.bestStreak,
    ownedIds: a.ownedIds,
    updatedAt: a.updatedAt,
  };
}

export class AccountStore {
  private readonly accounts = new Map<string, StoredAccount>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  constructor(private readonly filePath: string | null = null) {
    this.load();
    this.ensureSeeds();
  }

  private load() {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredAccount[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.id === 'string' && typeof item.secret === 'string') {
            this.accounts.set(item.id, item);
          }
        }
      }
    } catch {
      // Fall back gracefully to seeded accounts if file is unreadable
    }
  }

  private ensureSeeds() {
    const now = Date.now();
    for (const seed of SEED_ACCOUNTS) {
      if (!this.accounts.has(seed.id)) {
        this.accounts.set(seed.id, {
          ...seed,
          secret: 'seed-readonly',
          updatedAt: now,
        });
      }
    }
  }

  private scheduleSave() {
    if (!this.filePath) return;
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 500);
    this.saveTimer.unref();
  }

  flushSync() {
    if (!this.filePath || !this.dirty) return;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      const data = JSON.stringify(Array.from(this.accounts.values()), null, 2);
      fs.writeFileSync(tmp, data, 'utf8');
      fs.renameSync(tmp, this.filePath);
      this.dirty = false;
    } catch {
      // Ignore disk write errors in read-only environments
    }
  }

  count(): number {
    let real = 0;
    for (const a of this.accounts.values()) {
      if (!a.isSeed) real++;
    }
    return real;
  }

  getRating(id?: string): number {
    if (!id) return DEFAULT_RATING;
    return this.accounts.get(id)?.rating ?? DEFAULT_RATING;
  }

  syncAccount(payload: {
    id?: string;
    secret?: string;
    nickname?: string;
    champion?: number;
    level?: number;
    xp?: number;
    coins?: number;
    gems?: number;
    wins?: number;
    winStreak?: number;
    ownedIds?: string[];
  }): { account: AccountProfile; secret: string } {
    const now = Date.now();
    const cleanName =
      typeof payload.nickname === 'string' && payload.nickname.trim()
        ? payload.nickname.trim().slice(0, 18)
        : 'Sam';
    const champion =
      typeof payload.champion === 'number' && [1, 2, 3, 4, 5, 6].includes(payload.champion)
        ? payload.champion
        : 4;

    if (
      typeof payload.id === 'string' &&
      typeof payload.secret === 'string' &&
      this.accounts.has(payload.id)
    ) {
      const existing = this.accounts.get(payload.id)!;
      if (!existing.isSeed && existing.secret === payload.secret) {
        existing.nickname = cleanName;
        existing.champion = champion;
        if (typeof payload.level === 'number' && payload.level >= existing.level) {
          existing.level = Math.min(999, Math.floor(payload.level));
        }
        if (typeof payload.xp === 'number' && payload.xp >= 0) {
          existing.xp = Math.min(999999, Math.floor(payload.xp));
        }
        if (typeof payload.coins === 'number' && payload.coins >= 0) {
          existing.coins = Math.min(9_999_999, Math.floor(payload.coins));
        }
        if (typeof payload.gems === 'number' && payload.gems >= 0) {
          existing.gems = Math.min(9_999_999, Math.floor(payload.gems));
        }
        if (Array.isArray(payload.ownedIds)) {
          const merged = new Set([
            ...existing.ownedIds,
            ...payload.ownedIds.filter((s) => typeof s === 'string').slice(0, 40),
          ]);
          existing.ownedIds = Array.from(merged);
        }
        existing.updatedAt = now;
        this.scheduleSave();
        return { account: toPublic(existing), secret: existing.secret };
      }
    }

    // Create a fresh persistent player account seeded from their local client progress
    const id = 'p_' + randomBytes(8).toString('hex');
    const secret = randomBytes(16).toString('hex');
    const created: StoredAccount = {
      id,
      secret,
      nickname: cleanName,
      champion,
      rating: DEFAULT_RATING,
      level: typeof payload.level === 'number' && payload.level >= 1 ? Math.floor(payload.level) : 18,
      xp: typeof payload.xp === 'number' && payload.xp >= 0 ? Math.floor(payload.xp) : 40,
      coins: typeof payload.coins === 'number' && payload.coins >= 0 ? Math.floor(payload.coins) : 1250,
      gems: typeof payload.gems === 'number' && payload.gems >= 0 ? Math.floor(payload.gems) : 320,
      wins: typeof payload.wins === 'number' && payload.wins >= 0 ? Math.floor(payload.wins) : 0,
      losses: 0,
      draws: 0,
      winStreak:
        typeof payload.winStreak === 'number' && payload.winStreak >= 0
          ? Math.floor(payload.winStreak)
          : 0,
      bestStreak:
        typeof payload.winStreak === 'number' && payload.winStreak >= 0
          ? Math.floor(payload.winStreak)
          : 0,
      ownedIds: Array.isArray(payload.ownedIds)
        ? Array.from(new Set(['board-emerald', 'trail-cloud', 'frame-classic', ...payload.ownedIds]))
        : ['board-emerald', 'trail-cloud', 'frame-classic'],
      updatedAt: now,
    };
    this.accounts.set(id, created);
    this.scheduleSave();
    return { account: toPublic(created), secret };
  }

  recordOnlineMatch(
    id0: string | undefined,
    id1: string | undefined,
    outcome: 0 | 1 | 'draw',
  ): { rating0: number; rating1: number; delta0: number; delta1: number } | null {
    const a0 = id0 ? this.accounts.get(id0) : undefined;
    const a1 = id1 ? this.accounts.get(id1) : undefined;
    const r0 = a0?.rating ?? DEFAULT_RATING;
    const r1 = a1?.rating ?? DEFAULT_RATING;
    const score0: 0 | 0.5 | 1 = outcome === 'draw' ? 0.5 : outcome === 0 ? 1 : 0;
    const { deltaA, deltaB } = computeEloDelta(r0, r1, score0);
    const now = Date.now();

    if (a0 && !a0.isSeed) {
      a0.rating = Math.max(400, a0.rating + deltaA);
      if (outcome === 0) {
        a0.wins++;
        a0.winStreak++;
        a0.bestStreak = Math.max(a0.bestStreak, a0.winStreak);
        a0.coins += 85;
      } else if (outcome === 'draw') {
        a0.draws++;
        a0.coins += 45;
      } else {
        a0.losses++;
        a0.winStreak = 0;
        a0.coins += 30;
      }
      a0.updatedAt = now;
    }

    if (a1 && !a1.isSeed) {
      a1.rating = Math.max(400, a1.rating + deltaB);
      if (outcome === 1) {
        a1.wins++;
        a1.winStreak++;
        a1.bestStreak = Math.max(a1.bestStreak, a1.winStreak);
        a1.coins += 85;
      } else if (outcome === 'draw') {
        a1.draws++;
        a1.coins += 45;
      } else {
        a1.losses++;
        a1.winStreak = 0;
        a1.coins += 30;
      }
      a1.updatedAt = now;
    }

    if (a0 || a1) this.scheduleSave();
    return {
      rating0: a0?.rating ?? r0,
      rating1: a1?.rating ?? r1,
      delta0: deltaA,
      delta1: deltaB,
    };
  }

  recordSoloMatch(
    id: string,
    secret: string,
    outcome: 'win' | 'loss' | 'draw',
    difficulty: 'Easy' | 'Medium' | 'Hard' = 'Medium',
  ): AccountProfile | null {
    const acc = this.accounts.get(id);
    if (!acc || acc.isSeed || acc.secret !== secret) return null;
    const botRating = difficulty === 'Hard' ? 1450 : difficulty === 'Medium' ? 1200 : 950;
    const score: 0 | 0.5 | 1 = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
    // Half-weight Elo adjustment for bot matches so online play remains primary ladder
    const { deltaA } = computeEloDelta(acc.rating, botRating, score);
    acc.rating = Math.max(400, acc.rating + Math.round(deltaA * 0.5));
    if (outcome === 'win') {
      acc.wins++;
      acc.winStreak++;
      acc.bestStreak = Math.max(acc.bestStreak, acc.winStreak);
    } else if (outcome === 'draw') {
      acc.draws++;
    } else {
      acc.losses++;
      acc.winStreak = 0;
    }
    acc.updatedAt = Date.now();
    this.scheduleSave();
    return toPublic(acc);
  }

  getLeaderboard(limit = 25): LeaderboardEntry[] {
    const sorted = Array.from(this.accounts.values()).sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      return b.wins - a.wins;
    });
    return sorted.slice(0, limit).map((a, idx) => ({
      rank: idx + 1,
      id: a.id,
      nickname: a.nickname,
      champion: a.champion,
      rating: a.rating,
      tier: ratingToTier(a.rating),
      level: a.level,
      wins: a.wins,
      losses: a.losses,
      draws: a.draws,
      winStreak: a.winStreak,
      isSeed: a.isSeed,
    }));
  }
}
