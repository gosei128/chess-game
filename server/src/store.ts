import { randomBytes, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  computeEloDelta,
  KING_RATINGS,
  DEFAULT_RATING,
  MIN_RATED_PLIES,
  MIN_RATING,
  PROVISIONAL_GAMES_THRESHOLD,
  ratingToTier,
} from '@arcade-chess/shared';
import type {
  AccountProfile,
  FriendEntry,
  FriendPresenceStatus,
  FriendRequestEntry,
  FriendsOverview,
  FriendshipStatus,
  LeaderboardEntry,
  MatchSummary,
  PlayerAchievement,
  PlayerSearchResult,
  PoolRatingSummary,
  PublicPlayerProfile,
  UserKind,
  UserPlan,
} from '@arcade-chess/shared';
import { generateSessionToken, hashSessionToken, sanitizeDisplayName, SESSION_TTL_MS } from './auth.js';
import { DEFAULT_OWNED_SKUS, SERVER_CATALOG, SERVER_QUESTS } from './catalog.js';

export { computeEloDelta, DEFAULT_RATING, MIN_RATING, PROVISIONAL_GAMES_THRESHOLD, ratingToTier };
export { kFactorFor } from '@arcade-chess/shared';
export { MIN_RATED_PLIES };
export const MAX_RATED_FRIEND_MATCHES_PER_DAY = 3;
export const MAX_BOT_COIN_MATCHES_PER_DAY = 15;

function xpThresholdForLevel(level: number): number {
  return Math.max(250, Math.round(250 * Math.pow(1.12, Math.max(0, level - 1))));
}

function applyLevelXp(level: number, xp: number, gain: number): { level: number; xp: number } {
  let nextLevel = Math.max(1, level);
  let nextXp = Math.max(0, xp) + Math.max(0, Math.floor(gain));
  while (nextXp >= xpThresholdForLevel(nextLevel) && nextLevel < 999) {
    nextXp -= xpThresholdForLevel(nextLevel);
    nextLevel += 1;
  }
  return { level: nextLevel, xp: nextXp };
}

interface SeedAccountDef {
  id: string;
  username: string;
  nickname: string;
  champion: number;
  rating: number;
  level: number;
  xp: number;
  coins: number;
  gems: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestStreak: number;
  ownedIds: string[];
}

const SEED_ACCOUNTS: readonly SeedAccountDef[] = [
  {
    id: 'seed-rooksmasher',
    username: 'RookSmasher99',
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
  },
  {
    id: 'seed-queengambit',
    username: 'QueenGambit_X',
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
  },
  {
    id: 'seed-gigaknight',
    username: 'Giga_Knight',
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
  },
  {
    id: 'seed-forkmaster',
    username: 'ForkMaster_Kai',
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
  },
  {
    id: 'seed-castlecrusher',
    username: 'CastleCrusher',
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
  },
];

interface UserRow {
  id: string;
  kind: UserKind;
  username: string | null;
  display_name: string;
  champion: number;
  plan: UserPlan;
  plan_expires_at: number | null;
  level: number;
  xp: number;
  coins: number;
  gems: number;
  is_seed: number;
  created_at: number;
  updated_at: number;
}

interface RatingRow {
  elo: number;
  peak_elo: number;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  win_streak: number;
  best_streak: number;
}

interface SessionCacheEntry {
  userId: string;
  profile: AccountProfile;
  expiresAt: number;
  cachedAt: number;
}

const SESSION_CACHE_MAX = 2000;
const SESSION_CACHE_TTL_MS = 30_000;
const LEADERBOARD_CACHE_TTL_MS = 8_000;

function resolveDbPaths(filePath: string | null): { dbPath: string; legacyJsonPath: string | null } {
  if (!filePath) return { dbPath: ':memory:', legacyJsonPath: null };
  if (filePath.toLowerCase().endsWith('.json')) {
    const dir = path.dirname(filePath);
    return {
      dbPath: path.join(dir, 'crown-duel.db'),
      legacyJsonPath: filePath,
    };
  }
  return {
    dbPath: filePath,
    legacyJsonPath: path.join(path.dirname(filePath), 'accounts.json'),
  };
}

export interface OnlineMatchInput {
  idempotencyKey: string;
  pool: 'bullet' | 'blitz' | 'series' | 'friend';
  rated: boolean;
  series?: { round: number; complete: boolean; plies: number };
  whiteId: string | null;
  blackId: string | null;
  whiteName: string;
  blackName: string;
  winner: 'w' | 'b' | 'draw';
  reason: string;
  plyCount: number;
  pgn?: string;
}

export interface OnlineMatchResult {
  matchId: string;
  ratedApplied: boolean;
  whiteBefore: number;
  whiteAfter: number;
  blackBefore: number;
  blackAfter: number;
  deltaWhite: number;
  deltaBlack: number;
}

export class AccountStore {
  private readonly db: Database.Database;
  private readonly sessionCache = new Map<string, SessionCacheEntry>();
  private readonly leaderboardCache = new Map<string, { entries: LeaderboardEntry[]; expiresAt: number }>();
  private readonly isMemory: boolean;
  private closed = false;

  // Cached prepared statements for hot read paths
  private readonly stmtSelectUser: Database.Statement;
  private readonly stmtSelectRating: Database.Statement;
  private readonly stmtInsertRating: Database.Statement;
  private readonly stmtSelectAllRatings: Database.Statement;
  private readonly stmtSelectEntitlements: Database.Statement;
  private readonly stmtSelectEmail: Database.Statement;
  private readonly stmtCountUsers: Database.Statement;
  private readonly stmtCountRegistered: Database.Statement;
  private readonly stmtSelectPvpElo: Database.Statement;
  private readonly stmtSelectSession: Database.Statement;
  private readonly stmtDeleteSession: Database.Statement;
  private readonly stmtLeaderboardTop: Database.Statement;
  private readonly stmtLeaderboardHigher: Database.Statement;

  constructor(filePath: string | null = null) {
    const { dbPath, legacyJsonPath } = resolveDbPaths(filePath);
    this.isMemory = dbPath === ':memory:';
    if (!this.isMemory) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.configurePragmas();
    this.runMigrations();
    this.ensureSeeds();
    if (legacyJsonPath && !this.isMemory) {
      this.migrateLegacyJsonIfNeeded(legacyJsonPath);
    }

    this.stmtSelectUser = this.db.prepare(`
      SELECT id, kind, username, display_name, champion, plan, plan_expires_at,
             level, xp, coins, gems, is_seed, created_at, updated_at
      FROM users WHERE id = ?
    `);
    this.stmtSelectRating = this.db.prepare(
      'SELECT elo, peak_elo, games_played, wins, losses, draws, win_streak, best_streak FROM ratings WHERE user_id = ? AND pool = ?',
    );
    this.stmtInsertRating = this.db.prepare(`
      INSERT OR IGNORE INTO ratings
        (user_id, pool, elo, peak_elo, games_played, wins, losses, draws, win_streak, best_streak, updated_at)
      VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, 0, ?)
    `);
    this.stmtSelectAllRatings = this.db.prepare(
      'SELECT pool, elo, peak_elo, games_played, wins, losses, draws FROM ratings WHERE user_id = ?',
    );
    this.stmtSelectEntitlements = this.db.prepare(
      'SELECT sku FROM entitlements WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)',
    );
    this.stmtSelectEmail = this.db.prepare(
      "SELECT provider_key FROM auth_identities WHERE user_id = ? AND provider = 'password' LIMIT 1",
    );
    this.stmtCountUsers = this.db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_seed = 0');
    this.stmtCountRegistered = this.db.prepare(
      "SELECT COUNT(*) AS c FROM users WHERE is_seed = 0 AND kind = 'registered'",
    );
    this.stmtSelectPvpElo = this.db.prepare(
      "SELECT elo FROM ratings WHERE user_id = ? AND pool = 'pvp'",
    );
    this.stmtSelectSession = this.db.prepare(
      'SELECT user_id, expires_at FROM sessions WHERE token_hash = ?',
    );
    this.stmtDeleteSession = this.db.prepare('DELETE FROM sessions WHERE token_hash = ?');
    this.stmtLeaderboardTop = this.db.prepare(`
      SELECT u.id, u.kind, u.username, u.display_name, u.champion, u.level, u.is_seed,
             r.elo, r.games_played, r.wins, r.losses, r.draws, r.win_streak
      FROM users u
      JOIN ratings r ON r.user_id = u.id AND r.pool = ?
      WHERE u.kind = 'registered'
      ORDER BY r.elo DESC, r.wins DESC, u.created_at ASC
      LIMIT ?
    `);
    this.stmtLeaderboardHigher = this.db.prepare(`
      SELECT COUNT(*) AS c
      FROM users u
      JOIN ratings r ON r.user_id = u.id AND r.pool = ?
      WHERE u.kind = 'registered'
        AND (r.elo > ? OR (r.elo = ? AND r.wins > ?))
    `);
  }

  private configurePragmas() {
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 3000');
    this.db.pragma('temp_store = MEMORY');
    if (!this.isMemory) {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('cache_size = -16000'); // 16 MB page cache
    }
  }

  private runMigrations() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id              TEXT PRIMARY KEY,
        kind            TEXT NOT NULL CHECK (kind IN ('guest', 'registered')),
        username        TEXT UNIQUE,
        display_name    TEXT NOT NULL,
        champion        INTEGER NOT NULL DEFAULT 4,
        plan            TEXT NOT NULL DEFAULT 'free',
        plan_expires_at INTEGER,
        level           INTEGER NOT NULL DEFAULT 1,
        xp              INTEGER NOT NULL DEFAULT 0,
        coins           INTEGER NOT NULL DEFAULT 250,
        gems            INTEGER NOT NULL DEFAULT 50,
        is_seed         INTEGER NOT NULL DEFAULT 0,
        created_at      INTEGER NOT NULL,
        updated_at      INTEGER NOT NULL,
        last_seen_at    INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
        ON users (LOWER(username)) WHERE username IS NOT NULL;

      CREATE TABLE IF NOT EXISTS auth_identities (
        id              TEXT PRIMARY KEY,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider        TEXT NOT NULL,
        provider_key    TEXT NOT NULL,
        password_hash   TEXT,
        email_verified  INTEGER NOT NULL DEFAULT 0,
        created_at      INTEGER NOT NULL,
        UNIQUE(provider, provider_key)
      );
      CREATE INDEX IF NOT EXISTS idx_auth_user ON auth_identities (user_id);

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash      TEXT PRIMARY KEY,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at      INTEGER NOT NULL,
        expires_at      INTEGER NOT NULL,
        last_active_at  INTEGER NOT NULL,
        user_agent      TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_exp  ON sessions (expires_at);

      CREATE TABLE IF NOT EXISTS ratings (
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        pool            TEXT NOT NULL,
        elo             INTEGER NOT NULL DEFAULT ${DEFAULT_RATING},
        peak_elo        INTEGER NOT NULL DEFAULT ${DEFAULT_RATING},
        games_played    INTEGER NOT NULL DEFAULT 0,
        wins            INTEGER NOT NULL DEFAULT 0,
        losses          INTEGER NOT NULL DEFAULT 0,
        draws           INTEGER NOT NULL DEFAULT 0,
        win_streak      INTEGER NOT NULL DEFAULT 0,
        best_streak     INTEGER NOT NULL DEFAULT 0,
        updated_at      INTEGER NOT NULL,
        PRIMARY KEY (user_id, pool)
      );
      CREATE INDEX IF NOT EXISTS idx_ratings_leaderboard
        ON ratings (pool, elo DESC, wins DESC);

      CREATE TABLE IF NOT EXISTS matches (
        id               TEXT PRIMARY KEY,
        idempotency_key  TEXT NOT NULL UNIQUE,
        pool             TEXT NOT NULL,
        rated            INTEGER NOT NULL,
        white_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
        black_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
        white_name       TEXT NOT NULL,
        black_name       TEXT NOT NULL,
        winner           TEXT NOT NULL,
        reason           TEXT NOT NULL,
        ply_count        INTEGER NOT NULL,
        white_elo_before INTEGER,
        white_elo_after  INTEGER,
        black_elo_before INTEGER,
        black_elo_after  INTEGER,
        pgn              TEXT,
        finished_at      INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_matches_players
        ON matches (white_user_id, black_user_id, finished_at DESC);
      CREATE INDEX IF NOT EXISTS idx_matches_white ON matches (white_user_id, finished_at DESC);
      CREATE INDEX IF NOT EXISTS idx_matches_black ON matches (black_user_id, finished_at DESC);

      CREATE TABLE IF NOT EXISTS entitlements (
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sku             TEXT NOT NULL,
        source          TEXT NOT NULL,
        granted_at      INTEGER NOT NULL,
        expires_at      INTEGER,
        PRIMARY KEY (user_id, sku)
      );

      CREATE TABLE IF NOT EXISTS ledger_entries (
        id              TEXT PRIMARY KEY,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        currency        TEXT NOT NULL CHECK (currency IN ('coins', 'gems')),
        delta           INTEGER NOT NULL,
        balance_after   INTEGER NOT NULL,
        reason          TEXT NOT NULL,
        ref_id          TEXT,
        created_at      INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger_entries (user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS quest_claims (
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        quest_id        TEXT NOT NULL,
        date_key        TEXT NOT NULL,
        claimed_at      INTEGER NOT NULL,
        PRIMARY KEY (user_id, quest_id, date_key)
      );

      CREATE TABLE IF NOT EXISTS billing_events (
        provider_event_id TEXT PRIMARY KEY,
        provider          TEXT NOT NULL,
        user_id           TEXT REFERENCES users(id) ON DELETE SET NULL,
        event_type        TEXT NOT NULL,
        status            TEXT NOT NULL,
        payload_json      TEXT NOT NULL,
        processed_at      INTEGER NOT NULL
      );
    `);

    this.db
      .prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)')
      .run(1, Date.now());

    // Keep round history separate from the single row that actually changes Elo.
    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = 2').get()) return;
      this.db.exec('ALTER TABLE matches ADD COLUMN rated_series_round INTEGER');
      this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)').run(Date.now());
    }).immediate();

    // Friendships table for registered player friend requests and direct challenges.
    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = 3').get()) return;
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS friendships (
          requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          status       TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
          created_at   INTEGER NOT NULL,
          updated_at   INTEGER NOT NULL,
          PRIMARY KEY (requester_id, addressee_id)
        );
        CREATE INDEX IF NOT EXISTS idx_friendships_addressee
          ON friendships (addressee_id, status);
      `);
      this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)').run(Date.now());
    }).immediate();
  }

  private ensureSeeds() {
    const now = Date.now();
    const insertUser = this.db.prepare(`
      INSERT OR IGNORE INTO users
        (id, kind, username, display_name, champion, plan, level, xp, coins, gems, is_seed, created_at, updated_at, last_seen_at)
      VALUES (?, 'registered', ?, ?, ?, 'free', ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    const insertRating = this.db.prepare(`
      INSERT OR IGNORE INTO ratings
        (user_id, pool, elo, peak_elo, games_played, wins, losses, draws, win_streak, best_streak, updated_at)
      VALUES (?, 'pvp', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertEnt = this.db.prepare(`
      INSERT OR IGNORE INTO entitlements (user_id, sku, source, granted_at)
      VALUES (?, ?, 'default', ?)
    `);

    const tx = this.db.transaction(() => {
      for (const s of SEED_ACCOUNTS) {
        insertUser.run(
          s.id,
          s.username,
          s.nickname,
          s.champion,
          s.level,
          s.xp,
          s.coins,
          s.gems,
          now,
          now,
          now,
        );
        const games = s.wins + s.losses + s.draws;
        insertRating.run(
          s.id,
          s.rating,
          s.rating,
          games,
          s.wins,
          s.losses,
          s.draws,
          s.winStreak,
          s.bestStreak,
          now,
        );
        for (const sku of s.ownedIds) {
          insertEnt.run(s.id, sku, now);
        }
      }
    });
    tx();
  }

  private migrateLegacyJsonIfNeeded(legacyPath: string) {
    if (!fs.existsSync(legacyPath)) return;
    const realCount = (
      this.db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_seed = 0').get() as { c: number }
    ).c;
    if (realCount > 0) return;

    try {
      const raw = fs.readFileSync(legacyPath, 'utf8');
      const parsed = JSON.parse(raw) as Array<{
        id?: string;
        nickname?: string;
        champion?: number;
        rating?: number;
        level?: number;
        xp?: number;
        coins?: number;
        gems?: number;
        wins?: number;
        losses?: number;
        draws?: number;
        winStreak?: number;
        bestStreak?: number;
        ownedIds?: string[];
        isSeed?: boolean;
        updatedAt?: number;
      }>;
      if (!Array.isArray(parsed)) return;
      const now = Date.now();
      const tx = this.db.transaction(() => {
        for (const item of parsed) {
          if (!item || item.isSeed || typeof item.id !== 'string') continue;
          const display = sanitizeDisplayName(item.nickname, 'Guest');
          const champion = [1, 2, 3, 4, 5, 6].includes(Number(item.champion))
            ? Number(item.champion)
            : 4;
          const updatedAt = typeof item.updatedAt === 'number' ? item.updatedAt : now;
          this.db
            .prepare(`
              INSERT OR IGNORE INTO users
                (id, kind, username, display_name, champion, plan, level, xp, coins, gems, is_seed, created_at, updated_at, last_seen_at)
              VALUES (?, 'guest', NULL, ?, ?, 'free', ?, ?, ?, ?, 0, ?, ?, ?)
            `)
            .run(
              item.id,
              display,
              champion,
              Math.max(1, Math.floor(item.level ?? 1)),
              Math.max(0, Math.floor(item.xp ?? 0)),
              Math.max(0, Math.floor(item.coins ?? 250)),
              Math.max(0, Math.floor(item.gems ?? 50)),
              updatedAt,
              updatedAt,
              updatedAt,
            );
          const elo = Math.max(MIN_RATING, Math.floor(item.rating ?? DEFAULT_RATING));
          const wins = Math.max(0, Math.floor(item.wins ?? 0));
          const losses = Math.max(0, Math.floor(item.losses ?? 0));
          const draws = Math.max(0, Math.floor(item.draws ?? 0));
          this.db
            .prepare(`
              INSERT OR IGNORE INTO ratings
                (user_id, pool, elo, peak_elo, games_played, wins, losses, draws, win_streak, best_streak, updated_at)
              VALUES (?, 'pvp', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              item.id,
              elo,
              elo,
              wins + losses + draws,
              wins,
              losses,
              draws,
              Math.max(0, Math.floor(item.winStreak ?? 0)),
              Math.max(0, Math.floor(item.bestStreak ?? 0)),
              updatedAt,
            );
          const skus = new Set([
            ...DEFAULT_OWNED_SKUS,
            ...(Array.isArray(item.ownedIds) ? item.ownedIds.filter((s) => SERVER_CATALOG.has(s)) : []),
          ]);
          for (const sku of skus) {
            this.db
              .prepare('INSERT OR IGNORE INTO entitlements (user_id, sku, source, granted_at) VALUES (?, ?, ?, ?)')
              .run(item.id, sku, 'default', updatedAt);
          }
        }
      });
      tx();
    } catch {
      // Ignore unreadable legacy json
    }
  }

  private invalidateUserCache(userId: string) {
    this.leaderboardCache.clear();
    for (const [key, entry] of this.sessionCache.entries()) {
      if (entry.userId === userId) this.sessionCache.delete(key);
    }
  }

  private putSessionCache(tokenHash: string, entry: SessionCacheEntry) {
    if (this.sessionCache.size >= SESSION_CACHE_MAX) {
      const oldestKey = this.sessionCache.keys().next().value;
      if (oldestKey !== undefined) this.sessionCache.delete(oldestKey);
    }
    this.sessionCache.set(tokenHash, entry);
  }

  private ensureRatingRow(userId: string, pool: string): RatingRow {
    const existing = this.stmtSelectRating.get(userId, pool) as RatingRow | undefined;
    if (existing) return existing;
    const now = Date.now();
    this.stmtInsertRating.run(userId, pool, DEFAULT_RATING, DEFAULT_RATING, now);
    return {
      elo: DEFAULT_RATING,
      peak_elo: DEFAULT_RATING,
      games_played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      win_streak: 0,
      best_streak: 0,
    };
  }

  private getEmailForUser(userId: string): string | null {
    const row = this.stmtSelectEmail.get(userId) as { provider_key: string } | undefined;
    return row?.provider_key ?? null;
  }

  getAccountProfile(userId: string, includePrivate = false): AccountProfile | null {
    const user = this.stmtSelectUser.get(userId) as UserRow | undefined;
    if (!user) return null;

    const pvp = this.ensureRatingRow(userId, 'pvp');
    const allRatings = this.stmtSelectAllRatings.all(userId) as Array<{
      pool: string;
      elo: number;
      peak_elo: number;
      games_played: number;
      wins: number;
      losses: number;
      draws: number;
    }>;

    const poolRatings: AccountProfile['poolRatings'] = {};
    let botRating = DEFAULT_RATING;
    for (const r of allRatings) {
      const summary: PoolRatingSummary = {
        elo: r.elo,
        peakElo: r.peak_elo,
        gamesPlayed: r.games_played,
        wins: r.wins,
        losses: r.losses,
        draws: r.draws,
      };
      if (r.pool === 'bullet') poolRatings.bullet = summary;
      else if (r.pool === 'blitz') poolRatings.blitz = summary;
      else if (r.pool === 'series') poolRatings.series = summary;
      else if (r.pool === 'bot') {
        poolRatings.bot = summary;
        botRating = r.elo;
      }
    }

    const now = Date.now();
    const entRows = this.stmtSelectEntitlements.all(userId, now) as Array<{ sku: string }>;

    const ownedSet = new Set<string>(DEFAULT_OWNED_SKUS);
    for (const r of entRows) ownedSet.add(r.sku);

    const activePlan: UserPlan =
      user.plan === 'pro' && (!user.plan_expires_at || user.plan_expires_at > now)
        ? 'pro'
        : 'free';

    return {
      id: user.id,
      kind: user.kind,
      username: user.username,
      ...(includePrivate ? { email: this.getEmailForUser(userId) } : {}),
      nickname: user.display_name,
      champion: user.champion,
      plan: activePlan,
      planExpiresAt: user.plan_expires_at,
      rating: pvp.elo,
      peakRating: pvp.peak_elo,
      gamesPlayed: pvp.games_played,
      provisional: pvp.games_played < PROVISIONAL_GAMES_THRESHOLD,
      tier: ratingToTier(pvp.elo),
      botRating,
      poolRatings,
      level: user.level,
      xp: user.xp,
      coins: user.coins,
      gems: user.gems,
      wins: pvp.wins,
      losses: pvp.losses,
      draws: pvp.draws,
      winStreak: pvp.win_streak,
      bestStreak: pvp.best_streak,
      ownedIds: Array.from(ownedSet),
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };
  }

  count(): number {
    const row = this.stmtCountUsers.get() as { c: number };
    return row.c;
  }

  countRegistered(): number {
    const row = this.stmtCountRegistered.get() as { c: number };
    return row.c;
  }

  getRating(userId?: string): number {
    if (!userId) return DEFAULT_RATING;
    const row = this.stmtSelectPvpElo.get(userId) as { elo: number } | undefined;
    return row?.elo ?? DEFAULT_RATING;
  }

  createSession(userId: string, userAgent?: string): { account: AccountProfile; sessionToken: string } {
    const now = Date.now();
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = now + SESSION_TTL_MS;

    this.db
      .prepare(`
        INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_active_at, user_agent)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(tokenHash, userId, now, expiresAt, now, (userAgent ?? '').slice(0, 180));

    this.db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, userId);

    const account = this.getAccountProfile(userId, true)!;
    this.putSessionCache(tokenHash, { userId, profile: account, expiresAt, cachedAt: now });
    return { account, sessionToken: token };
  }

  resolveSession(rawToken: string | null): AccountProfile | null {
    if (!rawToken) return null;
    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();

    const cached = this.sessionCache.get(tokenHash);
    if (cached) {
      if (cached.expiresAt <= now) {
        this.sessionCache.delete(tokenHash);
      } else if (now - cached.cachedAt < SESSION_CACHE_TTL_MS) {
        return cached.profile;
      }
    }

    const row = this.stmtSelectSession.get(tokenHash) as
      | { user_id: string; expires_at: number }
      | undefined;

    if (!row) return null;
    if (row.expires_at <= now) {
      this.stmtDeleteSession.run(tokenHash);
      this.sessionCache.delete(tokenHash);
      return null;
    }

    const profile = this.getAccountProfile(row.user_id, true);
    if (!profile) return null;

    this.putSessionCache(tokenHash, {
      userId: row.user_id,
      profile,
      expiresAt: row.expires_at,
      cachedAt: now,
    });
    return profile;
  }

  logoutSession(rawToken: string | null): void {
    if (!rawToken) return;
    const tokenHash = hashSessionToken(rawToken);
    this.sessionCache.delete(tokenHash);
    this.stmtDeleteSession.run(tokenHash);
  }

  createGuest(opts: { nickname?: string; champion?: number; userAgent?: string } = {}): {
    account: AccountProfile;
    sessionToken: string;
  } {
    const now = Date.now();
    const id = 'u_' + randomBytes(8).toString('hex');
    const fallbackName = `Guest-${randomInt(1000, 9999)}`;
    const displayName = sanitizeDisplayName(opts.nickname, fallbackName);
    const champion = [1, 2, 3, 4, 5, 6].includes(Number(opts.champion)) ? Number(opts.champion) : 4;

    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          INSERT INTO users
            (id, kind, username, display_name, champion, plan, level, xp, coins, gems, is_seed, created_at, updated_at, last_seen_at)
          VALUES (?, 'guest', NULL, ?, ?, 'free', 1, 0, 250, 50, 0, ?, ?, ?)
        `)
        .run(id, displayName, champion, now, now, now);

      this.db
        .prepare(`
          INSERT INTO ratings
            (user_id, pool, elo, peak_elo, games_played, wins, losses, draws, win_streak, best_streak, updated_at)
          VALUES (?, 'pvp', ?, ?, 0, 0, 0, 0, 0, 0, ?)
        `)
        .run(id, DEFAULT_RATING, DEFAULT_RATING, now);

      for (const sku of DEFAULT_OWNED_SKUS) {
        this.db
          .prepare('INSERT OR IGNORE INTO entitlements (user_id, sku, source, granted_at) VALUES (?, ?, ?, ?)')
          .run(id, sku, 'default', now);
      }
    });
    tx();

    return this.createSession(id, opts.userAgent);
  }

  /**
   * Registers a permanent account. If `guestUserId` points to an active guest user,
   * upgrades that user IN PLACE preserving their exact Elo, match history, coins, gems & cosmetics,
   * and rotates their session token to prevent session fixation.
   */
  registerAccount(input: {
    username: string;
    email: string;
    passwordHash: string;
    displayName?: string;
    champion?: number;
    guestUserId?: string | null;
    oldSessionToken?: string | null;
    userAgent?: string;
  }): { ok: true; account: AccountProfile; sessionToken: string; upgradedGuest: boolean } | { ok: false; error: string; status: number } {
    const emailLower = input.email.trim().toLowerCase();
    const username = input.username.trim();
    const displayName = sanitizeDisplayName(input.displayName ?? username, username);
    const champion = [1, 2, 3, 4, 5, 6].includes(Number(input.champion)) ? Number(input.champion) : 4;
    const now = Date.now();

    // Check username & email uniqueness upfront
    const existingUser = this.db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
      .get(username) as { id: string } | undefined;
    if (existingUser) {
      return { ok: false, error: 'That username is already taken.', status: 409 };
    }

    const existingEmail = this.db
      .prepare("SELECT id FROM auth_identities WHERE provider = 'password' AND provider_key = ?")
      .get(emailLower) as { id: string } | undefined;
    if (existingEmail) {
      return { ok: false, error: 'An account with that email already exists.', status: 409 };
    }

    let targetUserId: string;
    let upgradedGuest = false;

    const tx = this.db.transaction(() => {
      if (input.guestUserId) {
        const guest = this.db
          .prepare("SELECT id, kind, champion FROM users WHERE id = ? AND kind = 'guest' AND is_seed = 0")
          .get(input.guestUserId) as { id: string; kind: UserKind; champion: number } | undefined;
        if (guest) {
          targetUserId = guest.id;
          upgradedGuest = true;
          this.db
            .prepare(`
              UPDATE users
              SET kind = 'registered', username = ?, display_name = ?, updated_at = ?, last_seen_at = ?
              WHERE id = ?
            `)
            .run(username, displayName, now, now, targetUserId);
          // Rotate old guest sessions to prevent session fixation
          this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetUserId);
        } else {
          targetUserId = 'u_' + randomBytes(8).toString('hex');
        }
      } else {
        targetUserId = 'u_' + randomBytes(8).toString('hex');
      }

      if (!upgradedGuest) {
        this.db
          .prepare(`
            INSERT INTO users
              (id, kind, username, display_name, champion, plan, level, xp, coins, gems, is_seed, created_at, updated_at, last_seen_at)
            VALUES (?, 'registered', ?, ?, ?, 'free', 1, 0, 250, 50, 0, ?, ?, ?)
          `)
          .run(targetUserId, username, displayName, champion, now, now, now);

        this.db
          .prepare(`
            INSERT INTO ratings
              (user_id, pool, elo, peak_elo, games_played, wins, losses, draws, win_streak, best_streak, updated_at)
            VALUES (?, 'pvp', ?, ?, 0, 0, 0, 0, 0, 0, ?)
          `)
          .run(targetUserId, DEFAULT_RATING, DEFAULT_RATING, now);

        for (const sku of DEFAULT_OWNED_SKUS) {
          this.db
            .prepare('INSERT OR IGNORE INTO entitlements (user_id, sku, source, granted_at) VALUES (?, ?, ?, ?)')
            .run(targetUserId, sku, 'default', now);
        }
      }

      const identityId = 'id_' + randomBytes(8).toString('hex');
      this.db
        .prepare(`
          INSERT INTO auth_identities (id, user_id, provider, provider_key, password_hash, email_verified, created_at)
          VALUES (?, ?, 'password', ?, ?, 0, ?)
        `)
        .run(identityId, targetUserId, emailLower, input.passwordHash, now);
    });

    try {
      tx();
    } catch {
      return { ok: false, error: 'Username or email is already in use.', status: 409 };
    }

    if (input.oldSessionToken) {
      this.logoutSession(input.oldSessionToken);
    }
    this.invalidateUserCache(targetUserId!);
    const { account, sessionToken } = this.createSession(targetUserId!, input.userAgent);
    return { ok: true, account, sessionToken, upgradedGuest };
  }

  lookupPasswordIdentity(identifier: string): { userId: string; passwordHash: string } | null {
    const clean = identifier.trim().toLowerCase();
    if (!clean) return null;

    // Match by email first, then by case-insensitive username
    const byEmail = this.db
      .prepare(`
        SELECT ai.user_id, ai.password_hash
        FROM auth_identities ai
        JOIN users u ON u.id = ai.user_id
        WHERE ai.provider = 'password' AND ai.provider_key = ? AND u.is_seed = 0
        LIMIT 1
      `)
      .get(clean) as { user_id: string; password_hash: string | null } | undefined;
    if (byEmail?.password_hash) {
      return { userId: byEmail.user_id, passwordHash: byEmail.password_hash };
    }

    const byUsername = this.db
      .prepare(`
        SELECT ai.user_id, ai.password_hash
        FROM users u
        JOIN auth_identities ai ON ai.user_id = u.id AND ai.provider = 'password'
        WHERE LOWER(u.username) = ? AND u.is_seed = 0
        LIMIT 1
      `)
      .get(clean) as { user_id: string; password_hash: string | null } | undefined;
    if (byUsername?.password_hash) {
      return { userId: byUsername.user_id, passwordHash: byUsername.password_hash };
    }
    return null;
  }

  updateProfile(
    userId: string,
    patch: { nickname?: string; champion?: number },
  ): AccountProfile | null {
    const user = this.db
      .prepare('SELECT id, display_name, champion, is_seed FROM users WHERE id = ?')
      .get(userId) as { id: string; display_name: string; champion: number; is_seed: number } | undefined;
    if (!user || user.is_seed) return null;

    const nextName =
      patch.nickname !== undefined ? sanitizeDisplayName(patch.nickname, user.display_name) : user.display_name;
    const nextChamp =
      patch.champion !== undefined && [1, 2, 3, 4, 5, 6].includes(patch.champion)
        ? patch.champion
        : user.champion;
    const now = Date.now();

    this.db
      .prepare('UPDATE users SET display_name = ?, champion = ?, updated_at = ?, last_seen_at = ? WHERE id = ?')
      .run(nextName, nextChamp, now, now, userId);

    this.invalidateUserCache(userId);
    return this.getAccountProfile(userId, true);
  }

  private creditLedger(
    userId: string,
    currency: 'coins' | 'gems',
    delta: number,
    reason: string,
    refId?: string,
  ): number {
    const col = currency === 'coins' ? 'coins' : 'gems';
    const row = this.db.prepare(`SELECT ${col} AS bal FROM users WHERE id = ?`).get(userId) as
      | { bal: number }
      | undefined;
    if (!row) return 0;
    const nextBal = Math.max(0, row.bal + delta);
    const now = Date.now();
    this.db.prepare(`UPDATE users SET ${col} = ?, updated_at = ? WHERE id = ?`).run(nextBal, now, userId);
    this.db
      .prepare(`
        INSERT INTO ledger_entries (id, user_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run('led_' + randomBytes(8).toString('hex'), userId, currency, delta, nextBal, reason, refId ?? null, now);
    return nextBal;
  }

  /**
   * Server-authoritative PvP match completion:
   * - Idempotent via `idempotencyKey` (immune to double-scoring)
   * - Enforces the four-ply minimum except for rated series forfeits
   * - Enforces Friend-room anti-boost cap (max 3 rated matches per pair per 24h)
   * - Atomically updates both players' Elo, peak rating, streaks, XP, coins & match history
   */
  recordOnlineMatch(input: OnlineMatchInput): OnlineMatchResult | null {
    const existing = this.db
      .prepare(`
        SELECT id, rated, white_elo_before, white_elo_after, black_elo_before, black_elo_after
        FROM matches WHERE idempotency_key = ?
      `)
      .get(input.idempotencyKey) as
      | {
          id: string;
          rated: number;
          white_elo_before: number | null;
          white_elo_after: number | null;
          black_elo_before: number | null;
          black_elo_after: number | null;
        }
      | undefined;

    if (existing) {
      const wb = existing.white_elo_before ?? DEFAULT_RATING;
      const wa = existing.white_elo_after ?? wb;
      const bb = existing.black_elo_before ?? DEFAULT_RATING;
      const ba = existing.black_elo_after ?? bb;
      return {
        matchId: existing.id,
        ratedApplied: existing.rated === 1,
        whiteBefore: wb,
        whiteAfter: wa,
        blackBefore: bb,
        blackAfter: ba,
        deltaWhite: wa - wb,
        deltaBlack: ba - bb,
      };
    }

    const now = Date.now();
    const matchId = 'm_' + randomBytes(8).toString('hex');

    const tx = this.db.transaction((): OnlineMatchResult => {
      const whiteUser =
        input.whiteId &&
        (this.db.prepare('SELECT id, level, xp, is_seed FROM users WHERE id = ?').get(input.whiteId) as
          | { id: string; level: number; xp: number; is_seed: number }
          | undefined);
      const blackUser =
        input.blackId &&
        (this.db.prepare('SELECT id, level, xp, is_seed FROM users WHERE id = ?').get(input.blackId) as
          | { id: string; level: number; xp: number; is_seed: number }
          | undefined);

      const validWhite = whiteUser && !whiteUser.is_seed ? whiteUser : null;
      const validBlack = blackUser && !blackUser.is_seed ? blackUser : null;

      // Apply Elo once per completed contest. A short resignation in the last
      // round must not erase eligibility earned in earlier rounds.
      const ratingPlies = input.series?.plies ?? input.plyCount;
      const seriesForfeit = input.series?.complete && input.reason === 'forfeit';
      let ratedApplied = input.rated && (input.series?.complete ?? true) &&
        (ratingPlies >= MIN_RATED_PLIES || seriesForfeit === true);
      if (ratedApplied && validWhite && validBlack && validWhite.id === validBlack.id) {
        ratedApplied = false; // Never let a player farm Elo against themselves
      }

      if (ratedApplied && input.pool === 'friend' && validWhite && validBlack) {
        const since24h = now - 24 * 60 * 60 * 1000;
        const pairCount = (
          this.db
            .prepare(`
              SELECT COUNT(*) AS c FROM matches
              WHERE rated = 1 AND pool = 'friend' AND finished_at >= ?
                AND ((white_user_id = ? AND black_user_id = ?) OR (white_user_id = ? AND black_user_id = ?))
            `)
            .get(since24h, validWhite.id, validBlack.id, validBlack.id, validWhite.id) as { c: number }
        ).c;
        if (pairCount >= MAX_RATED_FRIEND_MATCHES_PER_DAY) {
          ratedApplied = false;
        }
      }

      const wPvp = validWhite ? this.ensureRatingRow(validWhite.id, 'pvp') : null;
      const bPvp = validBlack ? this.ensureRatingRow(validBlack.id, 'pvp') : null;

      const whiteBefore = wPvp?.elo ?? DEFAULT_RATING;
      const blackBefore = bPvp?.elo ?? DEFAULT_RATING;
      let deltaWhite = 0;
      let deltaBlack = 0;

      if (ratedApplied && (validWhite || validBlack)) {
        const scoreW: 0 | 0.5 | 1 = input.winner === 'draw' ? 0.5 : input.winner === 'w' ? 1 : 0;
        const { deltaA, deltaB } = computeEloDelta(
          whiteBefore,
          blackBefore,
          scoreW,
          wPvp?.games_played ?? PROVISIONAL_GAMES_THRESHOLD,
          bPvp?.games_played ?? PROVISIONAL_GAMES_THRESHOLD,
        );
        deltaWhite = deltaA;
        deltaBlack = deltaB;
      }

      const whiteAfter = Math.max(MIN_RATING, whiteBefore + deltaWhite);
      const blackAfter = Math.max(MIN_RATING, blackBefore + deltaBlack);
      const actualDeltaW = whiteAfter - whiteBefore;
      const actualDeltaB = blackAfter - blackBefore;

      const updatePoolStats = (
        userId: string,
        pool: string,
        newElo: number,
        outcome: 'win' | 'loss' | 'draw',
      ) => {
        const cur = this.ensureRatingRow(userId, pool);
        const nextWins = cur.wins + (outcome === 'win' ? 1 : 0);
        const nextLosses = cur.losses + (outcome === 'loss' ? 1 : 0);
        const nextDraws = cur.draws + (outcome === 'draw' ? 1 : 0);
        const nextStreak = outcome === 'win' ? cur.win_streak + 1 : outcome === 'loss' ? 0 : cur.win_streak;
        const nextBest = Math.max(cur.best_streak, nextStreak);
        const nextPeak = Math.max(cur.peak_elo, newElo);

        this.db
          .prepare(`
            UPDATE ratings
            SET elo = ?, peak_elo = ?, games_played = games_played + 1,
                wins = ?, losses = ?, draws = ?, win_streak = ?, best_streak = ?, updated_at = ?
            WHERE user_id = ? AND pool = ?
          `)
          .run(newElo, nextPeak, nextWins, nextLosses, nextDraws, nextStreak, nextBest, now, userId, pool);
      };

      const rewardPlayer = (
        user: { id: string; level: number; xp: number },
        outcome: 'win' | 'loss' | 'draw',
        newElo: number,
      ) => {
        if (ratedApplied) {
          updatePoolStats(user.id, 'pvp', newElo, outcome);
          if (input.pool !== 'friend') {
            const sub = this.ensureRatingRow(user.id, input.pool);
            const subDelta = user.id === validWhite?.id ? actualDeltaW : actualDeltaB;
            updatePoolStats(user.id, input.pool, Math.max(MIN_RATING, sub.elo + subDelta), outcome);
          }
        }
        if (input.plyCount >= MIN_RATED_PLIES) {
          const coins = outcome === 'win' ? 85 : outcome === 'draw' ? 45 : 30;
          const xpGain = outcome === 'win' ? 80 : outcome === 'draw' ? 40 : 25;
          const { level, xp } = applyLevelXp(user.level, user.xp, xpGain);
          this.db
            .prepare('UPDATE users SET level = ?, xp = ?, updated_at = ?, last_seen_at = ? WHERE id = ?')
            .run(level, xp, now, now, user.id);
          this.creditLedger(user.id, 'coins', coins, 'match_reward', matchId);
        }
      };

      if (validWhite) {
        const wOutcome = input.winner === 'draw' ? 'draw' : input.winner === 'w' ? 'win' : 'loss';
        rewardPlayer(validWhite, wOutcome, whiteAfter);
      }
      if (validBlack) {
        const bOutcome = input.winner === 'draw' ? 'draw' : input.winner === 'b' ? 'win' : 'loss';
        rewardPlayer(validBlack, bOutcome, blackAfter);
      }

      this.db
        .prepare(`
          INSERT INTO matches
            (id, idempotency_key, pool, rated, white_user_id, black_user_id, white_name, black_name,
             winner, reason, ply_count, white_elo_before, white_elo_after, black_elo_before, black_elo_after, pgn, finished_at,
             rated_series_round)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          matchId,
          input.idempotencyKey,
          input.pool,
          ratedApplied ? 1 : 0,
          validWhite?.id ?? null,
          validBlack?.id ?? null,
          input.whiteName.slice(0, 18),
          input.blackName.slice(0, 18),
          input.winner,
          input.reason,
          input.plyCount,
          whiteBefore,
          whiteAfter,
          blackBefore,
          blackAfter,
          (input.pgn ?? '').slice(0, 4096),
          now,
          input.rated && input.series ? input.series.round : null,
        );

      return {
        matchId,
        ratedApplied,
        whiteBefore,
        whiteAfter,
        blackBefore,
        blackAfter,
        deltaWhite: actualDeltaW,
        deltaBlack: actualDeltaB,
      };
    });

    const result = tx();
    if (input.whiteId) this.invalidateUserCache(input.whiteId);
    if (input.blackId) this.invalidateUserCache(input.blackId);
    return result;
  }

  /**
   * Bot matches update ONLY the isolated 'bot' practice pool + XP + daily-capped coins.
   * They NEVER modify PvP Elo or the global PvP leaderboard (closing the bot-farming exploit).
   */
  recordBotMatch(
    userId: string,
    outcome: 'win' | 'loss' | 'draw',
    difficulty: 'Easy' | 'Medium' | 'Hard' | 'Master' | 'Grandmaster' = 'Medium',
  ): { account: AccountProfile; coinsAwarded: number; botDelta: number } | null {
    const user = this.db
      .prepare('SELECT id, level, xp, is_seed FROM users WHERE id = ?')
      .get(userId) as { id: string; level: number; xp: number; is_seed: number } | undefined;
    if (!user || user.is_seed) return null;

    const now = Date.now();
    const botRating = KING_RATINGS[difficulty];
    const score: 0 | 0.5 | 1 = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;

    let coinsAwarded = 0;
    let botDelta = 0;

    const tx = this.db.transaction(() => {
      const botRow = this.ensureRatingRow(userId, 'bot');
      const { deltaA } = computeEloDelta(botRow.elo, botRating, score, botRow.games_played, 30);
      const nextBotElo = Math.max(MIN_RATING, botRow.elo + deltaA);
      botDelta = nextBotElo - botRow.elo;

      const nextWins = botRow.wins + (outcome === 'win' ? 1 : 0);
      const nextLosses = botRow.losses + (outcome === 'loss' ? 1 : 0);
      const nextDraws = botRow.draws + (outcome === 'draw' ? 1 : 0);
      const nextStreak = outcome === 'win' ? botRow.win_streak + 1 : outcome === 'loss' ? 0 : botRow.win_streak;

      this.db
        .prepare(`
          UPDATE ratings
          SET elo = ?, peak_elo = ?, games_played = games_played + 1,
              wins = ?, losses = ?, draws = ?, win_streak = ?, best_streak = ?, updated_at = ?
          WHERE user_id = ? AND pool = 'bot'
        `)
        .run(
          nextBotElo,
          Math.max(botRow.peak_elo, nextBotElo),
          nextWins,
          nextLosses,
          nextDraws,
          nextStreak,
          Math.max(botRow.best_streak, nextStreak),
          now,
          userId,
        );

      const xpGain = outcome === 'win' ? 65 : outcome === 'draw' ? 35 : 20;
      const { level, xp } = applyLevelXp(user.level, user.xp, xpGain);
      this.db
        .prepare('UPDATE users SET level = ?, xp = ?, updated_at = ?, last_seen_at = ? WHERE id = ?')
        .run(level, xp, now, now, userId);

      // Daily server cap on bot coin payouts to prevent automated farming
      const since24h = now - 24 * 60 * 60 * 1000;
      const recentBotPayouts = (
        this.db
          .prepare(`
            SELECT COUNT(*) AS c FROM ledger_entries
            WHERE user_id = ? AND reason = 'bot_match_reward' AND created_at >= ?
          `)
          .get(userId, since24h) as { c: number }
      ).c;

      if (recentBotPayouts < MAX_BOT_COIN_MATCHES_PER_DAY) {
        coinsAwarded = outcome === 'win' ? 50 : outcome === 'draw' ? 30 : 20;
        this.creditLedger(userId, 'coins', coinsAwarded, 'bot_match_reward', difficulty);
      }
    });

    tx();
    this.invalidateUserCache(userId);
    const account = this.getAccountProfile(userId, true)!;
    return { account, coinsAwarded, botDelta };
  }

  purchaseShopItem(
    userId: string,
    sku: string,
  ): { ok: true; account: AccountProfile } | { ok: false; error: string; status: number } {
    const item = SERVER_CATALOG.get(sku);
    if (!item) {
      return { ok: false, error: 'Unknown shop item.', status: 404 };
    }

    const tx = this.db.transaction((): { ok: true } | { ok: false; error: string; status: number } => {
      const user = this.db
        .prepare('SELECT id, coins, gems, plan, is_seed FROM users WHERE id = ?')
        .get(userId) as { id: string; coins: number; gems: number; plan: UserPlan; is_seed: number } | undefined;
      if (!user || user.is_seed) return { ok: false, error: 'Account not found.', status: 404 };

      const already = this.db
        .prepare('SELECT 1 FROM entitlements WHERE user_id = ? AND sku = ?')
        .get(userId, sku);
      if (already || DEFAULT_OWNED_SKUS.includes(sku)) {
        return { ok: true };
      }

      const balance = item.currency === 'coins' ? user.coins : user.gems;
      if (balance < item.price) {
        return { ok: false, error: `Not enough ${item.currency}.`, status: 400 };
      }

      if (item.price > 0) {
        this.creditLedger(userId, item.currency, -item.price, 'shop_purchase', sku);
      }
      this.db
        .prepare('INSERT OR IGNORE INTO entitlements (user_id, sku, source, granted_at) VALUES (?, ?, ?, ?)')
        .run(userId, sku, item.currency, Date.now());
      return { ok: true };
    });

    const outcome = tx();
    if (!outcome.ok) return outcome;
    this.invalidateUserCache(userId);
    return { ok: true, account: this.getAccountProfile(userId, true)! };
  }

  claimQuest(
    userId: string,
    questId: string,
    dateKey: string,
  ): { ok: true; account: AccountProfile } | { ok: false; error: string; status: number } {
    const quest = SERVER_QUESTS.get(questId);
    if (!quest) return { ok: false, error: 'Unknown quest.', status: 404 };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return { ok: false, error: 'Invalid quest date.', status: 400 };
    }

    const tx = this.db.transaction((): { ok: true } | { ok: false; error: string; status: number } => {
      const user = this.db
        .prepare('SELECT id, level, xp, is_seed FROM users WHERE id = ?')
        .get(userId) as { id: string; level: number; xp: number; is_seed: number } | undefined;
      if (!user || user.is_seed) return { ok: false, error: 'Account not found.', status: 404 };

      const existing = this.db
        .prepare('SELECT 1 FROM quest_claims WHERE user_id = ? AND quest_id = ? AND date_key = ?')
        .get(userId, questId, dateKey);
      if (existing) {
        return { ok: false, error: 'Quest already claimed today.', status: 409 };
      }

      const now = Date.now();
      this.db
        .prepare('INSERT INTO quest_claims (user_id, quest_id, date_key, claimed_at) VALUES (?, ?, ?, ?)')
        .run(userId, questId, dateKey, now);

      const { level, xp } = applyLevelXp(user.level, user.xp, quest.xp);
      this.db
        .prepare('UPDATE users SET level = ?, xp = ?, updated_at = ? WHERE id = ?')
        .run(level, xp, now, userId);

      if (quest.coins > 0) this.creditLedger(userId, 'coins', quest.coins, 'quest_claim', questId);
      if (quest.gems > 0) this.creditLedger(userId, 'gems', quest.gems, 'quest_claim', questId);
      return { ok: true };
    });

    const res = tx();
    if (!res.ok) return res;
    this.invalidateUserCache(userId);
    return { ok: true, account: this.getAccountProfile(userId, true)! };
  }

  hasEntitlement(userId: string, sku: string): boolean {
    if (DEFAULT_OWNED_SKUS.includes(sku)) return true;
    const now = Date.now();
    const row = this.db
      .prepare('SELECT 1 FROM entitlements WHERE user_id = ? AND sku = ? AND (expires_at IS NULL OR expires_at > ?)')
      .get(userId, sku, now);
    if (row) return true;
    const plan = this.db
      .prepare("SELECT 1 FROM users WHERE id = ? AND plan = 'pro' AND (plan_expires_at IS NULL OR plan_expires_at > ?)")
      .get(userId, now);
    return Boolean(plan);
  }

  /**
   * Public Top-N Leaderboard (Registered accounts only) plus an optional private `viewerRank`
   * so both Guests and lower-ranked Registered players see exactly where they stand.
   */
  getLeaderboard(
    limit = 30,
    viewerUserId?: string,
    pool: 'pvp' | 'bullet' | 'blitz' | 'series' = 'pvp',
  ): { entries: LeaderboardEntry[]; viewerRank: LeaderboardEntry | null } {
    const cacheKey = `${pool}:${limit}`;
    const now = Date.now();
    let entries: LeaderboardEntry[];
    const cached = this.leaderboardCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      entries = cached.entries;
    } else {
      const rows = this.stmtLeaderboardTop.all(pool, limit) as Array<{
        id: string;
        kind: UserKind;
        username: string | null;
        display_name: string;
        champion: number;
        level: number;
        is_seed: number;
        elo: number;
        games_played: number;
        wins: number;
        losses: number;
        draws: number;
        win_streak: number;
      }>;

      entries = rows.map((r, idx) => ({
        rank: idx + 1,
        id: r.id,
        kind: r.kind,
        username: r.username,
        nickname: r.display_name,
        champion: r.champion,
        rating: r.elo,
        tier: ratingToTier(r.elo),
        level: r.level,
        wins: r.wins,
        losses: r.losses,
        draws: r.draws,
        gamesPlayed: r.games_played,
        provisional: r.games_played < PROVISIONAL_GAMES_THRESHOLD,
        winStreak: r.win_streak,
        isSeed: r.is_seed === 1,
      }));
      this.leaderboardCache.set(cacheKey, { entries, expiresAt: now + LEADERBOARD_CACHE_TTL_MS });
    }

    let viewerRank: LeaderboardEntry | null = null;
    if (viewerUserId) {
      const inTop = entries.find((e) => e.id === viewerUserId);
      if (inTop) {
        viewerRank = inTop;
      } else {
        const viewer = this.getAccountProfile(viewerUserId);
        if (viewer) {
          const poolRow =
            pool === 'pvp'
              ? {
                  elo: viewer.rating,
                  wins: viewer.wins,
                  losses: viewer.losses,
                  draws: viewer.draws,
                  gamesPlayed: viewer.gamesPlayed,
                }
              : viewer.poolRatings?.[pool]
                ? {
                    elo: viewer.poolRatings[pool]!.elo,
                    wins: viewer.poolRatings[pool]!.wins,
                    losses: viewer.poolRatings[pool]!.losses,
                    draws: viewer.poolRatings[pool]!.draws,
                    gamesPlayed: viewer.poolRatings[pool]!.gamesPlayed,
                  }
                : null;
          if (poolRow) {
            const higherCount = (
              this.stmtLeaderboardHigher.get(pool, poolRow.elo, poolRow.elo, poolRow.wins) as {
                c: number;
              }
            ).c;
            viewerRank = {
              rank: higherCount + 1,
              id: viewer.id,
              kind: viewer.kind,
              username: viewer.username,
              nickname: viewer.nickname,
              champion: viewer.champion,
              rating: poolRow.elo,
              tier: ratingToTier(poolRow.elo),
              level: viewer.level,
              wins: poolRow.wins,
              losses: poolRow.losses,
              draws: poolRow.draws,
              gamesPlayed: poolRow.gamesPlayed,
              provisional: poolRow.gamesPlayed < PROVISIONAL_GAMES_THRESHOLD,
              winStreak: viewer.winStreak,
              isSeed: false,
            };
          }
        }
      }
    }

    return { entries, viewerRank };
  }

  getMatchReplay(
    matchId: string,
    requesterId: string,
  ): {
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
  } | null {
    const row = this.db
      .prepare(`
        SELECT id, pool, rated, white_user_id, black_user_id, white_name, black_name,
               winner, reason, ply_count, pgn, finished_at
        FROM matches
        WHERE id = ?
      `)
      .get(matchId) as
      | {
          id: string;
          pool: string;
          rated: number;
          white_user_id: string | null;
          black_user_id: string | null;
          white_name: string;
          black_name: string;
          winner: 'w' | 'b' | 'draw';
          reason: string;
          ply_count: number;
          pgn: string | null;
          finished_at: number;
        }
      | undefined;

    if (!row || !row.pgn) return null;
    if (row.white_user_id !== requesterId && row.black_user_id !== requesterId) return null;

    return {
      id: row.id,
      pool: row.pool,
      rated: row.rated === 1,
      whiteId: row.white_user_id,
      blackId: row.black_user_id,
      whiteName: row.white_name,
      blackName: row.black_name,
      winner: row.winner,
      reason: row.reason,
      plyCount: row.ply_count,
      pgn: row.pgn,
      finishedAt: row.finished_at,
    };
  }

  getRecentMatches(userId: string, limit = 20): MatchSummary[] {
    const rows = this.db
      .prepare(`
        SELECT id, pool, rated, rated_series_round, white_user_id, black_user_id, white_name, black_name,
               winner, reason, ply_count, white_elo_before, white_elo_after,
               black_elo_before, black_elo_after, finished_at
        FROM matches
        WHERE white_user_id = ? OR black_user_id = ?
        ORDER BY finished_at DESC
        LIMIT ?
      `)
      .all(userId, userId, Math.min(50, Math.max(1, limit))) as Array<{
        id: string;
        pool: string;
        rated: number;
        rated_series_round: number | null;
        white_user_id: string | null;
        black_user_id: string | null;
        white_name: string;
        black_name: string;
        winner: 'w' | 'b' | 'draw';
        reason: string;
        ply_count: number;
        white_elo_before: number | null;
        white_elo_after: number | null;
        black_elo_before: number | null;
        black_elo_after: number | null;
        finished_at: number;
      }>;

    return rows.map((r) => ({
      id: r.id,
      pool: r.pool,
      rated: r.rated === 1,
      ratedSeriesRound: r.rated_series_round ?? undefined,
      whiteId: r.white_user_id,
      blackId: r.black_user_id,
      whiteName: r.white_name,
      blackName: r.black_name,
      winner: r.winner,
      reason: r.reason,
      plyCount: r.ply_count,
      whiteEloBefore: r.white_elo_before,
      whiteEloAfter: r.white_elo_after,
      blackEloBefore: r.black_elo_before,
      blackEloAfter: r.black_elo_after,
      finishedAt: r.finished_at,
    }));
  }

  countPendingFriendRequests(userId: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS c FROM friendships WHERE addressee_id = ? AND status = 'pending'")
      .get(userId) as { c: number };
    return row.c;
  }

  areFriends(userA: string, userB: string): boolean {
    if (!userA || !userB || userA === userB) return false;
    const row = this.db
      .prepare(`
        SELECT 1 FROM friendships
        WHERE status = 'accepted'
          AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
        LIMIT 1
      `)
      .get(userA, userB, userB, userA);
    return Boolean(row);
  }

  getFriendsOverview(
    userId: string,
    getPresence: (friendId: string) => { status: FriendPresenceStatus; activeRoomCode?: string | null },
  ): FriendsOverview {
    const friendRows = this.db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.champion, u.level, COALESCE(r.elo, ?) AS elo
        FROM friendships f
        JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
        LEFT JOIN ratings r ON r.user_id = u.id AND r.pool = 'pvp'
        WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
        ORDER BY u.display_name COLLATE NOCASE ASC
      `)
      .all(DEFAULT_RATING, userId, userId, userId) as Array<{
      id: string;
      username: string | null;
      display_name: string;
      champion: number;
      level: number;
      elo: number;
    }>;

    const statusOrder: Record<FriendPresenceStatus, number> = {
      online: 0,
      'in-match': 1,
      offline: 2,
    };

    const friends: FriendEntry[] = friendRows
      .map((r) => {
        const pres = getPresence(r.id);
        return {
          id: r.id,
          username: r.username,
          nickname: r.display_name,
          champion: r.champion,
          rating: r.elo,
          tier: ratingToTier(r.elo),
          level: r.level,
          status: pres.status,
          activeRoomCode: pres.activeRoomCode ?? null,
        };
      })
      .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || b.rating - a.rating);

    const incomingRows = this.db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.champion, COALESCE(r.elo, ?) AS elo, f.created_at
        FROM friendships f
        JOIN users u ON u.id = f.requester_id
        LEFT JOIN ratings r ON r.user_id = u.id AND r.pool = 'pvp'
        WHERE f.addressee_id = ? AND f.status = 'pending'
        ORDER BY f.created_at DESC
      `)
      .all(DEFAULT_RATING, userId) as Array<{
      id: string;
      username: string | null;
      display_name: string;
      champion: number;
      elo: number;
      created_at: number;
    }>;

    const outgoingRows = this.db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.champion, COALESCE(r.elo, ?) AS elo, f.created_at
        FROM friendships f
        JOIN users u ON u.id = f.addressee_id
        LEFT JOIN ratings r ON r.user_id = u.id AND r.pool = 'pvp'
        WHERE f.requester_id = ? AND f.status = 'pending'
        ORDER BY f.created_at DESC
      `)
      .all(DEFAULT_RATING, userId) as Array<{
      id: string;
      username: string | null;
      display_name: string;
      champion: number;
      elo: number;
      created_at: number;
    }>;

    const incoming: FriendRequestEntry[] = incomingRows.map((r) => ({
      id: r.id,
      direction: 'incoming',
      username: r.username,
      nickname: r.display_name,
      champion: r.champion,
      rating: r.elo,
      tier: ratingToTier(r.elo),
      createdAt: r.created_at,
    }));

    const outgoing: FriendRequestEntry[] = outgoingRows.map((r) => ({
      id: r.id,
      direction: 'outgoing',
      username: r.username,
      nickname: r.display_name,
      champion: r.champion,
      rating: r.elo,
      tier: ratingToTier(r.elo),
      createdAt: r.created_at,
    }));

    return { friends, incoming, outgoing };
  }

  sendFriendRequest(
    requesterId: string,
    target: { userId?: string; username?: string },
  ):
    | { ok: true; status: 'pending' | 'accepted'; targetId: string }
    | { ok: false; status: number; error: string } {
    const requester = this.db
      .prepare('SELECT id, kind FROM users WHERE id = ?')
      .get(requesterId) as { id: string; kind: UserKind } | undefined;
    if (!requester || requester.kind !== 'registered') {
      return { ok: false, status: 403, error: 'Sign in with a free account to add friends.' };
    }

    let targetRow: { id: string; kind: UserKind; is_seed: number } | undefined;
    if (target.userId) {
      targetRow = this.db
        .prepare('SELECT id, kind, is_seed FROM users WHERE id = ?')
        .get(target.userId) as { id: string; kind: UserKind; is_seed: number } | undefined;
    } else if (target.username) {
      const clean = target.username.trim().replace(/^@+/, '');
      if (!clean) {
        return { ok: false, status: 400, error: 'Enter a username to add.' };
      }
      targetRow = this.db
        .prepare('SELECT id, kind, is_seed FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1')
        .get(clean) as { id: string; kind: UserKind; is_seed: number } | undefined;
    }

    if (!targetRow) {
      return { ok: false, status: 404, error: 'Player not found. Check the @username and try again.' };
    }
    if (targetRow.id === requesterId) {
      return { ok: false, status: 400, error: 'You cannot add yourself as a friend.' };
    }
    if (targetRow.is_seed === 1) {
      return { ok: false, status: 400, error: 'House bots cannot be added as friends.' };
    }
    if (targetRow.kind !== 'registered') {
      return { ok: false, status: 400, error: 'Only registered players can be added as friends.' };
    }

    const now = Date.now();
    const existing = this.db
      .prepare(`
        SELECT requester_id, addressee_id, status FROM friendships
        WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
        LIMIT 1
      `)
      .get(requesterId, targetRow.id, targetRow.id, requesterId) as
      | { requester_id: string; addressee_id: string; status: 'pending' | 'accepted' }
      | undefined;

    if (existing) {
      if (existing.status === 'accepted') {
        return { ok: true, status: 'accepted', targetId: targetRow.id };
      }
      // If the other player already sent us a request, accept it immediately!
      if (existing.requester_id === targetRow.id) {
        this.db
          .prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE requester_id = ? AND addressee_id = ?")
          .run(now, targetRow.id, requesterId);
        return { ok: true, status: 'accepted', targetId: targetRow.id };
      }
      return { ok: true, status: 'pending', targetId: targetRow.id };
    }

    this.db
      .prepare(`
        INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at)
        VALUES (?, ?, 'pending', ?, ?)
      `)
      .run(requesterId, targetRow.id, now, now);

    return { ok: true, status: 'pending', targetId: targetRow.id };
  }

  respondFriendRequest(
    userId: string,
    requesterId: string,
    accept: boolean,
  ): { ok: boolean; status?: number; error?: string } {
    const existing = this.db
      .prepare("SELECT 1 FROM friendships WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'")
      .get(requesterId, userId);
    if (!existing) {
      return { ok: false, status: 404, error: 'Friend request not found.' };
    }
    if (accept) {
      this.db
        .prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE requester_id = ? AND addressee_id = ?")
        .run(Date.now(), requesterId, userId);
    } else {
      this.db
        .prepare('DELETE FROM friendships WHERE requester_id = ? AND addressee_id = ?')
        .run(requesterId, userId);
    }
    return { ok: true };
  }

  removeFriend(userId: string, otherId: string): void {
    this.db
      .prepare(`
        DELETE FROM friendships
        WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
      `)
      .run(userId, otherId, otherId, userId);
  }

  getFriendshipStatus(viewerId: string | null, targetId: string): FriendshipStatus {
    if (!viewerId) return 'none';
    if (viewerId === targetId) return 'self';
    const row = this.db
      .prepare(`
        SELECT requester_id, addressee_id, status FROM friendships
        WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
        LIMIT 1
      `)
      .get(viewerId, targetId, targetId, viewerId) as
      | { requester_id: string; addressee_id: string; status: 'pending' | 'accepted' }
      | undefined;
    if (!row) return 'none';
    if (row.status === 'accepted') return 'friends';
    return row.requester_id === viewerId ? 'outgoing' : 'incoming';
  }

  private buildAchievements(profile: AccountProfile): PlayerAchievement[] {
    const totalGames = profile.wins + profile.losses + profile.draws;
    const peak = Math.max(profile.rating, profile.peakRating);
    return [
      {
        id: 'first-blood',
        title: 'First Victory',
        description: 'Win your first recorded match in the arena.',
        icon: 'swords',
        unlocked: profile.wins >= 1,
        progress: Math.min(1, profile.wins),
        target: 1,
        tier: 'bronze',
      },
      {
        id: 'hot-streak',
        title: 'Hot Streak',
        description: 'String together 3 consecutive wins.',
        icon: 'flame',
        unlocked: profile.bestStreak >= 3,
        progress: Math.min(3, profile.bestStreak),
        target: 3,
        tier: 'silver',
      },
      {
        id: 'arena-regular',
        title: 'Arena Regular',
        description: 'Complete 10 chess duels.',
        icon: 'shield',
        unlocked: totalGames >= 10,
        progress: Math.min(10, totalGames),
        target: 10,
        tier: 'silver',
      },
      {
        id: 'gold-contender',
        title: 'Gold Contender',
        description: 'Reach 800+ peak Elo rating.',
        icon: 'star',
        unlocked: peak >= 800,
        progress: Math.min(800, peak),
        target: 800,
        tier: 'gold',
      },
      {
        id: 'platinum-tactician',
        title: 'Platinum Tactician',
        description: 'Climb to 1,100+ peak Elo rating.',
        icon: 'trophy',
        unlocked: peak >= 1100,
        progress: Math.min(1100, peak),
        target: 1100,
        tier: 'gold',
      },
      {
        id: 'grandmaster-summit',
        title: 'Grandmaster Summit',
        description: 'Reach 2,000+ peak Elo rating.',
        icon: 'crown',
        unlocked: peak >= 2000,
        progress: Math.min(2000, peak),
        target: 2000,
        tier: 'diamond',
      },
    ];
  }

  searchPlayers(
    query: string,
    viewerId: string | null,
    getPresence: (userId: string) => { status: FriendPresenceStatus; activeRoomCode?: string | null },
    limit = 10,
  ): PlayerSearchResult[] {
    const clean = query.trim().replace(/^@+/, '');
    const safeLimit = Math.min(20, Math.max(1, limit));
    const likeTerm = `%${clean.toLowerCase()}%`;
    const prefixTerm = `${clean.toLowerCase()}%`;

    const rows = (
      clean.length === 0
        ? this.db
            .prepare(`
              SELECT u.id, u.username, u.display_name, u.champion, u.level,
                     COALESCE(r.wins, 0) AS wins, COALESCE(r.losses, 0) AS losses,
                     COALESCE(r.draws, 0) AS draws, u.is_seed, COALESCE(r.elo, ?) AS elo
              FROM users u
              LEFT JOIN ratings r ON r.user_id = u.id AND r.pool = 'pvp'
              WHERE u.kind = 'registered' AND (? IS NULL OR u.id != ?)
              ORDER BY u.is_seed ASC, elo DESC, wins DESC
              LIMIT ?
            `)
            .all(DEFAULT_RATING, viewerId, viewerId, safeLimit)
        : this.db
            .prepare(`
              SELECT u.id, u.username, u.display_name, u.champion, u.level,
                     COALESCE(r.wins, 0) AS wins, COALESCE(r.losses, 0) AS losses,
                     COALESCE(r.draws, 0) AS draws, u.is_seed, COALESCE(r.elo, ?) AS elo
              FROM users u
              LEFT JOIN ratings r ON r.user_id = u.id AND r.pool = 'pvp'
              WHERE u.kind = 'registered'
                AND (? IS NULL OR u.id != ?)
                AND (LOWER(COALESCE(u.username, '')) LIKE ? OR LOWER(u.display_name) LIKE ?)
              ORDER BY
                CASE
                  WHEN LOWER(COALESCE(u.username, '')) = LOWER(?) THEN 0
                  WHEN LOWER(u.display_name) = LOWER(?) THEN 1
                  WHEN LOWER(COALESCE(u.username, '')) LIKE ? THEN 2
                  WHEN LOWER(u.display_name) LIKE ? THEN 3
                  ELSE 4
                END,
                u.is_seed ASC,
                elo DESC
              LIMIT ?
            `)
            .all(
              DEFAULT_RATING,
              viewerId,
              viewerId,
              likeTerm,
              likeTerm,
              clean,
              clean,
              prefixTerm,
              prefixTerm,
              safeLimit,
            )
    ) as Array<{
      id: string;
      username: string | null;
      display_name: string;
      champion: number;
      level: number;
      wins: number;
      losses: number;
      draws: number;
      is_seed: number;
      elo: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      nickname: r.display_name,
      champion: r.champion,
      rating: r.elo,
      tier: ratingToTier(r.elo),
      level: r.level,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
      status: getPresence(r.id).status,
      friendship: this.getFriendshipStatus(viewerId, r.id),
      isSeed: r.is_seed === 1,
    }));
  }

  getPublicPlayerProfile(
    identifier: string,
    viewerId: string | null,
    getPresence: (userId: string) => { status: FriendPresenceStatus; activeRoomCode?: string | null },
  ): PublicPlayerProfile | null {
    const clean = identifier.trim().replace(/^@+/, '');
    if (!clean) return null;

    const row = this.db
      .prepare(`
        SELECT id, is_seed FROM users
        WHERE id = ? OR LOWER(COALESCE(username, '')) = LOWER(?)
        LIMIT 1
      `)
      .get(clean, clean) as { id: string; is_seed: number } | undefined;

    if (!row) return null;
    const profile = this.getAccountProfile(row.id, false);
    if (!profile) return null;

    const pres = getPresence(row.id);
    return {
      id: profile.id,
      kind: profile.kind,
      username: profile.username,
      nickname: profile.nickname,
      champion: profile.champion,
      rating: profile.rating,
      peakRating: profile.peakRating,
      gamesPlayed: profile.gamesPlayed,
      provisional: profile.provisional,
      tier: profile.tier,
      botRating: profile.botRating,
      poolRatings: profile.poolRatings ?? {},
      level: profile.level,
      wins: profile.wins,
      losses: profile.losses,
      draws: profile.draws,
      winStreak: profile.winStreak,
      bestStreak: profile.bestStreak,
      createdAt: profile.createdAt ?? profile.updatedAt,
      status: pres.status,
      activeRoomCode: pres.activeRoomCode ?? null,
      friendship: this.getFriendshipStatus(viewerId, row.id),
      isSeed: row.is_seed === 1,
      recentMatches: this.getRecentMatches(row.id, 6),
      achievements: this.buildAchievements(profile),
    };
  }

  pruneInactiveGuests(maxAgeMs = 30 * 24 * 60 * 60 * 1000): { sessionsDeleted: number; guestsDeleted: number } {
    const now = Date.now();
    const cutoff = now - maxAgeMs;
    const sRes = this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    const gRes = this.db
      .prepare(`
        DELETE FROM users
        WHERE kind = 'guest' AND is_seed = 0 AND last_seen_at < ?
          AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.white_user_id = users.id OR m.black_user_id = users.id)
      `)
      .run(cutoff);
    return { sessionsDeleted: sRes.changes, guestsDeleted: gRes.changes };
  }

  flushSync() {
    if (this.closed || this.isMemory) return;
    try {
      this.db.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      // Ignore checkpoint errors if read-only
    }
  }

  close() {
    if (this.closed) return;
    this.flushSync();
    this.closed = true;
    this.sessionCache.clear();
    this.db.close();
  }
}
