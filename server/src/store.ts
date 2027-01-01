import { RoomStorage } from './roomStorage.js';
import type { Move } from 'chess.js';
import { completedOpening, matchEvents, verifySolution } from './rewards.js';
import { dailyPuzzle, getTodayKey, QUEST_DEFS, type QuestId, type RewardReceipt, type PieceColor } from '@arcade-chess/shared';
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
  AchievementUnlockPush,
  BoardThemeId,
  FriendEntry,
  FriendPresenceStatus,
  FriendRequestEntry,
  FriendsOverview,
  FriendshipStatus,
  HeadToHeadSummary,
  LeaderboardEntry,
  MatchSummary,
  PlayerAchievement,
  PlayerSearchResult,
  PoolRatingSummary,
  PublicPlayerProfile,
  PuzzleLeaderboardEntry,
  UserKind,
  UserPlan,
  UserProgressSync,
} from '@arcade-chess/shared';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  sanitizeDisplayName,
  SESSION_TTL_MS,
  verifyPassword,
} from './auth.js';
import { DEFAULT_OWNED_SKUS, SERVER_CATALOG } from './catalog.js';

export { computeEloDelta, DEFAULT_RATING, MIN_RATING, PROVISIONAL_GAMES_THRESHOLD, ratingToTier };
export { kFactorFor } from '@arcade-chess/shared';
export { MIN_RATED_PLIES };
export const MAX_RATED_FRIEND_MATCHES_PER_DAY = 3;
export const MAX_BOT_DIAMOND_MATCHES_PER_DAY = 15;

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
  diamonds: number;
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
    diamonds: 3910,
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
    diamonds: 3270,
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
    diamonds: 2210,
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
    diamonds: 1320,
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
    diamonds: 1060,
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

type Settlement = {
  receipt: RewardReceipt;
  duplicate: boolean;
  newlyUnlocked: AchievementUnlockPush[];
};

export interface OnlineMatchInput {
  history?: Move[];
  comeback?: boolean;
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
  whiteReward: RewardReceipt | null;
  blackReward: RewardReceipt | null;
  unlocks: Array<{ userId: string; achievement: AchievementUnlockPush }>;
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
  readonly rooms: RoomStorage;
  private readonly db: Database.Database;
  private readonly sessionCache = new Map<string, SessionCacheEntry>();
  private readonly leaderboardCache = new Map<string, { entries: LeaderboardEntry[]; totalPlayers: number; expiresAt: number }>();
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
    this.rooms = new RoomStorage(this.db);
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
      'SELECT pool, elo, peak_elo, games_played, wins, losses, draws, win_streak FROM ratings WHERE user_id = ?',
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
      SELECT COUNT(*) OVER () AS total_players, u.id, u.kind, u.username, u.display_name, u.champion, u.level, u.is_seed,
             r.elo, r.games_played, r.wins, r.losses, r.draws, r.win_streak
      FROM users u
      JOIN ratings r ON r.user_id = u.id AND r.pool = ?
      WHERE u.kind = 'registered' AND u.is_seed = 0
      ORDER BY r.elo DESC, r.wins DESC, u.created_at ASC
      LIMIT ?
    `);
    this.stmtLeaderboardHigher = this.db.prepare(`
      SELECT COUNT(*) AS c
      FROM users u
      JOIN ratings r ON r.user_id = u.id AND r.pool = ?
      WHERE u.kind = 'registered' AND u.is_seed = 0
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
        coins           INTEGER NOT NULL DEFAULT 0,
        gems            INTEGER NOT NULL DEFAULT 300,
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

    // Persistent achievements & cross-device progress/loadout sync.
    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = 4').get()) return;
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS user_achievements (
          user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          achievement_id TEXT NOT NULL,
          unlocked_at    INTEGER NOT NULL,
          PRIMARY KEY (user_id, achievement_id)
        );
        CREATE INDEX IF NOT EXISTS idx_user_achievements_user
          ON user_achievements (user_id, unlocked_at DESC);

        CREATE TABLE IF NOT EXISTS user_progress (
          user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          solved_puzzles_json TEXT NOT NULL DEFAULT '[]',
          puzzle_streak       INTEGER NOT NULL DEFAULT 0,
          puzzle_rush_best    INTEGER NOT NULL DEFAULT 0,
          trap_mastery_json   TEXT NOT NULL DEFAULT '{}',
          quest_progress_json TEXT NOT NULL DEFAULT '{}',
          quest_date_key      TEXT NOT NULL DEFAULT '',
          board_theme         TEXT,
          piece_set           TEXT,
          equipped_opening_id TEXT,
          updated_at          INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_user_progress_rush
          ON user_progress (puzzle_rush_best DESC, puzzle_streak DESC);
      `);
      this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?)').run(Date.now());
    }).immediate();

    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = 5').get()) return;
      // Preserve previously self-reported scores for audit, isolated from verified play.
      this.db.exec(`
        ALTER TABLE user_progress RENAME COLUMN puzzle_rush_best TO legacy_rush_best;
        ALTER TABLE user_progress RENAME COLUMN solved_puzzles_json TO legacy_solved_json;
        ALTER TABLE user_progress RENAME COLUMN puzzle_streak TO legacy_streak;
        ALTER TABLE user_progress RENAME COLUMN quest_progress_json TO legacy_quests_json;
        ALTER TABLE user_progress RENAME COLUMN trap_mastery_json TO legacy_traps_json;
        ALTER TABLE user_progress ADD COLUMN puzzle_rush_best INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE user_progress ADD COLUMN solved_puzzles_json TEXT NOT NULL DEFAULT '[]';
        ALTER TABLE user_progress ADD COLUMN puzzle_streak INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE user_progress ADD COLUMN quest_progress_json TEXT NOT NULL DEFAULT '{}';
        ALTER TABLE user_progress ADD COLUMN trap_mastery_json TEXT NOT NULL DEFAULT '{}';
        CREATE INDEX idx_verified_rush ON user_progress (puzzle_rush_best DESC, puzzle_streak DESC);
        CREATE TABLE reward_receipts (
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          id TEXT NOT NULL,
          xp INTEGER NOT NULL,
          diamonds INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, id)
        );
      `);
      this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (5, ?)').run(Date.now());
    }).immediate();

    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = 6').get()) return;
      this.db.exec(`
        CREATE TABLE live_rooms (
          code TEXT PRIMARY KEY,
          snapshot TEXT NOT NULL,
          white_ms INTEGER NOT NULL,
          black_ms INTEGER NOT NULL,
          charged INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE pending_games (
          game_key TEXT PRIMARY KEY,
          snapshot TEXT NOT NULL
        );
      `);
      this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (6, ?)').run(Date.now());
    }).immediate();

    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = 7').get()) return;
      this.db.exec(`
        CREATE TABLE bot_games (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          attempt_id TEXT NOT NULL,
          snapshot TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE INDEX bot_expiry ON bot_games (expires_at);
      `);
      this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (7, ?)').run(Date.now());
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
          0,
          s.diamonds,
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
      win_streak: number;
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
      diamonds: user.coins + user.gems,
      botWinStreak: allRatings.find((r) => r.pool === 'bot')?.win_streak ?? 0,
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
          VALUES (?, 'guest', NULL, ?, ?, 'free', 1, 0, 0, 300, 0, ?, ?, ?)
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
   * upgrades that user IN PLACE preserving their exact Elo, match history, diamonds & cosmetics,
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
            VALUES (?, 'registered', ?, ?, ?, 'free', 1, 0, 0, 300, 0, ?, ?, ?)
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
    delta: number,
    reason: string,
    refId?: string,
  ): number {
    // Retain SQLite storage names and fold legacy coins into diamonds on first write.
    const row = this.db.prepare('SELECT coins + gems AS bal FROM users WHERE id = ?').get(userId) as
      | { bal: number }
      | undefined;
    if (!row) return 0;
    const nextBal = Math.max(0, row.bal + delta);
    const now = Date.now();
    this.db.prepare(`UPDATE users SET coins = 0, gems = ?, updated_at = ? WHERE id = ?`).run(nextBal, now, userId);
    this.db
      .prepare(`
        INSERT INTO ledger_entries (id, user_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run('led_' + randomBytes(8).toString('hex'), userId, 'gems', delta, nextBal, reason, refId ?? null, now);
    return nextBal;
  }

  getReceipt(userId: string, id: string): RewardReceipt | null {
    return (this.db.prepare('SELECT id, xp, diamonds FROM reward_receipts WHERE user_id = ? AND id = ?')
      .get(userId, id) as RewardReceipt | undefined) ?? null;
  }

  // Called inside the transaction that records the match, solve or claim.
  // Achievement bonuses are part of the same receipt as their triggering event.
  private settle(userId: string, id: string, reason: string, xp: number, diamonds: number,
    events?: string[]): Settlement {
    const account = this.getAccountProfile(userId)!;
    const newlyUnlocked = events
      ? this.syncAndGetAchievements(account, true, events).newlyUnlocked : [];
    const receipt = { id, xp, diamonds };
    for (const bonus of newlyUnlocked) {
      receipt.xp += bonus.rewardXp;
      receipt.diamonds += bonus.rewardDiamonds;
    }
    const now = Date.now();
    this.db.prepare('INSERT INTO reward_receipts (user_id, id, xp, diamonds, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, id, receipt.xp, receipt.diamonds, now);
    const next = applyLevelXp(account.level, account.xp, receipt.xp);
    this.db.prepare('UPDATE users SET level = ?, xp = ?, updated_at = ?, last_seen_at = ? WHERE id = ?')
      .run(next.level, next.xp, now, now, userId);
    if (diamonds) this.creditLedger(userId, diamonds, reason, id);
    for (const bonus of newlyUnlocked) {
      if (bonus.rewardDiamonds) this.creditLedger(userId, bonus.rewardDiamonds, 'achievement_unlock', bonus.id);
    }
    this.invalidateUserCache(userId);
    return { receipt, duplicate: false, newlyUnlocked };
  }

  private advanceQuests(userId: string, progress: UserProgressSync, counts: Partial<Record<QuestId, number>>) {
    for (const { id, target } of QUEST_DEFS) {
      progress.questProgress[id] = Math.min(target, (progress.questProgress[id] ?? 0) + (counts[id] ?? 0));
    }
    this.db.prepare(`
      INSERT INTO user_progress (user_id, quest_date_key, quest_progress_json, trap_mastery_json, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET quest_date_key = excluded.quest_date_key,
        quest_progress_json = excluded.quest_progress_json, trap_mastery_json = excluded.trap_mastery_json,
        updated_at = excluded.updated_at
    `).run(userId, progress.questDateKey, JSON.stringify(progress.questProgress),
      JSON.stringify(progress.trapMastery), Date.now());
  }

  private gameEvents(userId: string, history: Move[], color: PieceColor, won: boolean, allowOpening: boolean,
    now: number, openingId?: string | null) {
    const progress = this.getUserProgress(userId, now);
    const opening = allowOpening && completedOpening(openingId === undefined ? progress.equippedOpeningId : openingId, color, history);
    if (opening) progress.trapMastery[opening] = (progress.trapMastery[opening] ?? 0) + 1;
    this.advanceQuests(userId, progress, matchEvents(history, color, won));
    return won && history.length <= 30 && history.at(-1)?.san.endsWith('#') ? ['quick-mate'] : [];
  }

  solvePuzzle(userId: string, puzzleId: string, moves: unknown, rushScore?: number): Settlement | null {
    const puzzle = verifySolution(puzzleId, moves);
    if (!puzzle) return null;
    return this.db.transaction((): Settlement => {
      const progress = this.getUserProgress(userId);
      const id = 'puzzle:' + puzzleId;
      const prior = this.getReceipt(userId, id);
      if (!prior) progress.solvedPuzzles.push(puzzleId);
      if (dailyPuzzle(progress.questDateKey).id === puzzleId) {
        this.advanceQuests(userId, progress, { 'daily-puzzle': 1 });
      }
      const best = Math.max(progress.puzzleRushBest, rushScore ?? 0);
      this.db.prepare(`
        INSERT INTO user_progress (user_id, solved_puzzles_json, puzzle_streak, puzzle_rush_best, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET solved_puzzles_json = excluded.solved_puzzles_json,
          puzzle_streak = excluded.puzzle_streak, puzzle_rush_best = excluded.puzzle_rush_best,
          updated_at = excluded.updated_at
      `).run(userId, JSON.stringify(progress.solvedPuzzles), progress.solvedPuzzles.length, best, Date.now());
      const sprinter = progress.puzzleRushBest < 10 && best >= 10;
      if (prior && !sprinter) return { receipt: prior, duplicate: true, newlyUnlocked: [] };
      if (prior) return this.settle(userId, 'rush:sprinter', 'rush_reward', 0, 0, []);
      return this.settle(userId, id, 'puzzle_reward', puzzle.xpReward, puzzle.diamondReward, sprinter ? [] : undefined);
    }).immediate();
  }

  /**
   * Server-authoritative PvP match completion:
   * - Idempotent via `idempotencyKey` (immune to double-scoring)
   * - Enforces the four-ply minimum except for rated series forfeits
   * - Enforces Friend-room anti-boost cap (max 3 rated matches per pair per 24h)
   * - Atomically updates both players' Elo, peak rating, streaks, XP, diamonds & match history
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
        whiteReward: input.whiteId ? this.getReceipt(input.whiteId, existing.id) : null,
        blackReward: input.blackId ? this.getReceipt(input.blackId, existing.id) : null,
        unlocks: [],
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

      const unlocks: OnlineMatchResult['unlocks'] = [];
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
        if (input.plyCount < MIN_RATED_PLIES || input.whiteId === input.blackId) return;
        const won = outcome === 'win';
        const color = user.id === validWhite?.id ? 'w' : 'b';
        const events = this.gameEvents(user.id, input.history ?? [], color, won, !input.rated, now);
        if (won && input.comeback) events.push('bo3-comeback');
        const settlement = this.settle(user.id, matchId, 'match_reward',
          won ? 80 : outcome === 'draw' ? 40 : 25,
          won ? 85 : outcome === 'draw' ? 45 : 30, events);
        for (const achievement of settlement.newlyUnlocked) unlocks.push({ userId: user.id, achievement });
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
        whiteReward: validWhite ? this.getReceipt(validWhite.id, matchId) : null,
        blackReward: validBlack ? this.getReceipt(validBlack.id, matchId) : null,
        unlocks,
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
   * Bot matches update ONLY the isolated 'bot' practice pool + XP + daily-capped diamonds.
   * They NEVER modify PvP Elo or the global PvP leaderboard (closing the bot-farming exploit).
   */
  recordBotMatch(
    userId: string,
    outcome: 'win' | 'loss' | 'draw',
    difficulty: 'Easy' | 'Medium' | 'Hard' | 'Master' | 'Grandmaster',
    attemptId: string,
    history: Move[],
    color: PieceColor,
    openingId: string | null,
  ): Settlement | null {
    const id = 'bot:' + attemptId;
    const prior = this.getReceipt(userId, id);
    if (prior) return { receipt: prior, duplicate: true, newlyUnlocked: [] };
    if (history.length < MIN_RATED_PLIES) return null;
    const user = this.db
      .prepare('SELECT id, level, xp, is_seed FROM users WHERE id = ?')
      .get(userId) as { id: string; level: number; xp: number; is_seed: number } | undefined;
    if (!user || user.is_seed) return null;

    const now = Date.now();
    const botRating = KING_RATINGS[difficulty];
    const score: 0 | 0.5 | 1 = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;

    let diamondsAwarded = 0;

    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM bot_games WHERE user_id = ? AND attempt_id = ?').run(userId, attemptId);
      const botRow = this.ensureRatingRow(userId, 'bot');
      const { deltaA } = computeEloDelta(botRow.elo, botRating, score, botRow.games_played, 30);
      const nextBotElo = Math.max(MIN_RATING, botRow.elo + deltaA);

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

      // Daily server cap on bot diamond payouts to prevent automated farming
      const since24h = now - 24 * 60 * 60 * 1000;
      const recentBotPayouts = (
        this.db
          .prepare(`
            SELECT COUNT(*) AS c FROM ledger_entries
            WHERE user_id = ? AND reason = 'bot_match_reward' AND created_at >= ?
          `)
          .get(userId, since24h) as { c: number }
      ).c;

      if (recentBotPayouts < MAX_BOT_DIAMOND_MATCHES_PER_DAY) {
        diamondsAwarded = outcome === 'win' ? 50 : outcome === 'draw' ? 30 : 20;
      }
      const events = this.gameEvents(userId, history, color, outcome === 'win', true, now, openingId);
      if (difficulty === 'Grandmaster' && outcome === 'win' && !openingId) events.push('gm-slayer');
      return this.settle(userId, id, 'bot_match_reward', outcome === 'win' ? 65 : outcome === 'draw' ? 35 : 20,
        diamondsAwarded, events);
    });
    return tx.immediate();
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

      const balance = user.coins + user.gems;
      if (balance < item.price) {
        return { ok: false, error: `Not enough ${item.currency}.`, status: 400 };
      }

      if (item.price > 0) {
        this.creditLedger(userId, -item.price, 'shop_purchase', sku);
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

  claimQuest(userId: string, questId: string, dateKey: string):
    | { ok: true; account: AccountProfile; receipt: RewardReceipt }
    | { ok: false; error: string; status: number } {
    const quest = QUEST_DEFS.find(q => q.id === questId);
    if (!quest) return { ok: false, error: 'Unknown quest.', status: 404 };
    return this.db.transaction(() => {
      const now = Date.now();
      const progress = this.getUserProgress(userId, now);
      if (dateKey !== progress.questDateKey) {
        return { ok: false as const, error: 'Quests reset at midnight UTC. Refresh today’s quests.', status: 400 };
      }
      if (!this.db.prepare('SELECT 1 FROM users WHERE id = ? AND is_seed = 0').get(userId)) {
        return { ok: false as const, error: 'Account not found.', status: 404 };
      }
      if (progress.claimedQuests.includes(quest.id)) {
        return { ok: false as const, error: 'Quest already claimed today.', status: 409 };
      }
      if ((progress.questProgress[quest.id] ?? 0) < quest.target) {
        return { ok: false as const, error: 'Quest incomplete.', status: 422 };
      }
      this.db.prepare('INSERT INTO quest_claims (user_id, quest_id, date_key, claimed_at) VALUES (?, ?, ?, ?)')
        .run(userId, quest.id, dateKey, now);
      const { receipt } = this.settle(userId, 'quest:' + dateKey + ':' + quest.id, 'quest_claim', quest.xp, quest.diamonds);
      return { ok: true as const, account: this.getAccountProfile(userId, true)!, receipt };
    }).immediate();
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
  ): { entries: LeaderboardEntry[]; totalPlayers: number; viewerRank: LeaderboardEntry | null } {
    const cacheKey = `${pool}:${limit}`;
    const now = Date.now();
    let entries: LeaderboardEntry[];
    let totalPlayers: number;
    const cached = this.leaderboardCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      entries = cached.entries;
      totalPlayers = cached.totalPlayers;
    } else {
      const rows = this.stmtLeaderboardTop.all(pool, limit) as Array<{
        total_players: number;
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
      totalPlayers = rows[0]?.total_players ?? 0;
      this.leaderboardCache.set(cacheKey, { entries, totalPlayers, expiresAt: now + LEADERBOARD_CACHE_TTL_MS });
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

    return { entries, totalPlayers, viewerRank };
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

  getFriendIds(userId: string): string[] {
    const rows = this.db
      .prepare(`
        SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS other_id
        FROM friendships
        WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)
      `)
      .all(userId, userId, userId) as Array<{ other_id: string }>;
    return rows.map((r) => r.other_id);
  }

  getHeadToHead(viewerId: string | null, targetId: string): HeadToHeadSummary | null {
    if (!viewerId || viewerId === targetId) return null;
    const rows = this.db
      .prepare(`
        SELECT white_user_id, black_user_id, winner
        FROM matches
        WHERE (white_user_id = ? AND black_user_id = ?)
           OR (white_user_id = ? AND black_user_id = ?)
      `)
      .all(viewerId, targetId, targetId, viewerId) as Array<{
      white_user_id: string | null;
      black_user_id: string | null;
      winner: 'w' | 'b' | 'draw';
    }>;

    let wins = 0;
    let losses = 0;
    let draws = 0;
    for (const r of rows) {
      if (r.winner === 'draw') {
        draws++;
      } else if (
        (r.white_user_id === viewerId && r.winner === 'w') ||
        (r.black_user_id === viewerId && r.winner === 'b')
      ) {
        wins++;
      } else {
        losses++;
      }
    }
    return { wins, losses, draws, total: rows.length };
  }

  getUserProgress(userId: string, now = Date.now()): UserProgressSync {
    const questDateKey = getTodayKey(new Date(now));
    const claimed = this.db.prepare('SELECT quest_id FROM quest_claims WHERE user_id = ? AND date_key = ?')
      .all(userId, questDateKey) as { quest_id: QuestId }[];
    const daily = {
      questDateKey,
      serverNow: now,
      nextResetAt: Date.parse(questDateKey) + 86_400_000,
      claimedQuests: claimed.map(row => row.quest_id),
    };
    const row = this.db
      .prepare(`
        SELECT solved_puzzles_json, puzzle_streak, puzzle_rush_best,
               trap_mastery_json, quest_progress_json, quest_date_key,
               board_theme, piece_set, equipped_opening_id, updated_at
        FROM user_progress
        WHERE user_id = ?
      `)
      .get(userId) as
      | {
          solved_puzzles_json: string;
          puzzle_streak: number;
          puzzle_rush_best: number;
          trap_mastery_json: string;
          quest_progress_json: string;
          quest_date_key: string;
          board_theme: string | null;
          piece_set: string | null;
          equipped_opening_id: string | null;
          updated_at: number;
        }
      | undefined;

    if (!row) {
      return {
        solvedPuzzles: [],
        puzzleStreak: 0,
        puzzleRushBest: 0,
        trapMastery: {},
        questProgress: {},
        ...daily,
        updatedAt: 0,
      };
    }

    const safeParse = <T,>(raw: string, fallback: T): T => {
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };

    const solvedRaw = safeParse<unknown>(row.solved_puzzles_json, []);
    const trapRaw = safeParse<unknown>(row.trap_mastery_json, {});
    const questRaw = safeParse<unknown>(row.quest_progress_json, {});

    return {
      solvedPuzzles: Array.isArray(solvedRaw)
        ? solvedRaw.filter((x): x is string => typeof x === 'string')
        : [],
      puzzleStreak: row.puzzle_streak,
      puzzleRushBest: row.puzzle_rush_best,
      trapMastery:
        trapRaw && typeof trapRaw === 'object' && !Array.isArray(trapRaw)
          ? (trapRaw as Record<string, number>)
          : {},
      questProgress:
        row.quest_date_key === questDateKey && questRaw && typeof questRaw === 'object' && !Array.isArray(questRaw)
          ? (questRaw as Record<string, number>)
          : {},
      ...daily,
      boardTheme: (row.board_theme as BoardThemeId | null) ?? undefined,
      pieceSet: row.piece_set ?? undefined,
      equippedOpeningId: row.equipped_opening_id ?? null,
      updatedAt: row.updated_at,
    };
  }

  saveUserProgress(
    userId: string,
    patch: Partial<UserProgressSync>,
  ): { progress: UserProgressSync; newlyUnlocked: AchievementUnlockPush[] } {
    const cur = this.getUserProgress(userId);
    const now = Date.now();

    const boardTheme =
      typeof patch.boardTheme === 'string' && patch.boardTheme.length <= 32
        ? (patch.boardTheme as BoardThemeId)
        : cur.boardTheme;
    const pieceSet =
      typeof patch.pieceSet === 'string' && patch.pieceSet.length <= 32
        ? patch.pieceSet
        : cur.pieceSet;
    const equippedOpeningId =
      patch.equippedOpeningId !== undefined
        ? typeof patch.equippedOpeningId === 'string'
          ? patch.equippedOpeningId.slice(0, 64)
          : null
        : (cur.equippedOpeningId ?? null);

    this.db.prepare(`
      INSERT INTO user_progress (user_id, board_theme, piece_set, equipped_opening_id, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        board_theme = excluded.board_theme, piece_set = excluded.piece_set,
        equipped_opening_id = excluded.equipped_opening_id, updated_at = excluded.updated_at
    `).run(userId, boardTheme ?? null, pieceSet ?? null, equippedOpeningId, now);
    return { progress: this.getUserProgress(userId), newlyUnlocked: [] };
  }

  getPuzzleLeaderboard(limit = 25): PuzzleLeaderboardEntry[] {
    const safeLimit = Math.min(50, Math.max(1, limit));
    const rows = this.db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.champion, u.is_seed,
               p.puzzle_rush_best, p.puzzle_streak, p.solved_puzzles_json
        FROM user_progress p
        JOIN users u ON u.id = p.user_id
        WHERE u.kind = 'registered' AND u.is_seed = 0
          AND (p.puzzle_rush_best > 0 OR p.solved_puzzles_json != '[]')
        ORDER BY p.puzzle_rush_best DESC, json_array_length(p.solved_puzzles_json) DESC, p.puzzle_streak DESC, u.id
        LIMIT ?
      `)
      .all(safeLimit) as Array<{
      id: string;
      username: string | null;
      display_name: string;
      champion: number;
      is_seed: number;
      puzzle_rush_best: number;
      puzzle_streak: number;
      solved_puzzles_json: string;
    }>;

    return rows.map((r, idx) => {
      let solvedCount = 0;
      try {
        const parsed = JSON.parse(r.solved_puzzles_json) as unknown;
        if (Array.isArray(parsed)) solvedCount = parsed.length;
      } catch {
        solvedCount = 0;
      }
      return {
        rank: idx + 1,
        id: r.id,
        username: r.username,
        nickname: r.display_name,
        champion: r.champion,
        puzzleRushBest: r.puzzle_rush_best,
        puzzlesSolved: solvedCount,
        puzzleStreak: r.puzzle_streak,
        isSeed: r.is_seed === 1,
      };
    });
  }

  async updateAccountCredentials(
    userId: string,
    input: { currentPassword: string; newPassword?: string; newEmail?: string },
  ): Promise<{ ok: true; account: AccountProfile } | { ok: false; error: string; status: number }> {
    const row = this.db
      .prepare(`
        SELECT id, provider_key, password_hash
        FROM auth_identities
        WHERE user_id = ? AND provider = 'password'
        LIMIT 1
      `)
      .get(userId) as { id: string; provider_key: string; password_hash: string | null } | undefined;

    if (!row || !row.password_hash) {
      return { ok: false, error: 'Password sign-in is not configured for this account.', status: 400 };
    }
    const valid = await verifyPassword(input.currentPassword, row.password_hash);
    if (!valid) {
      return { ok: false, error: 'Current password is incorrect.', status: 401 };
    }

    const nextEmail = input.newEmail?.trim().toLowerCase();
    if (nextEmail && nextEmail !== row.provider_key) {
      const taken = this.db
        .prepare("SELECT 1 FROM auth_identities WHERE provider = 'password' AND provider_key = ? AND user_id != ?")
        .get(nextEmail, userId);
      if (taken) {
        return { ok: false, error: 'That email is already linked to another account.', status: 409 };
      }
    }

    const nextHash = input.newPassword ? await hashPassword(input.newPassword) : row.password_hash;
    const finalEmail = nextEmail || row.provider_key;

    this.db
      .prepare('UPDATE auth_identities SET provider_key = ?, password_hash = ? WHERE id = ?')
      .run(finalEmail, nextHash, row.id);
    this.db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(Date.now(), userId);

    const account = this.getAccountProfile(userId, true);
    if (!account) return { ok: false, error: 'Account not found.', status: 404 };
    return { ok: true, account };
  }

  private getStoredAchievementsMap(userId: string): Map<string, number> {
    const rows = this.db
      .prepare('SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ?')
      .all(userId) as Array<{ achievement_id: string; unlocked_at: number }>;
    return new Map(rows.map((r) => [r.achievement_id, r.unlocked_at]));
  }

  private grantAchievementUnlock(
    userId: string,
    ach: {
      id: string;
      title: string;
      description: string;
      icon: PlayerAchievement['icon'];
      tier: PlayerAchievement['tier'];
      rewardDiamonds: number;
      rewardXp: number;
    },
  ): AchievementUnlockPush | null {
    const now = Date.now();
    const res = this.db
      .prepare('INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)')
      .run(userId, ach.id, now);
    if (res.changes === 0) return null;

    return {
      id: ach.id,
      title: ach.title,
      description: ach.description,
      icon: ach.icon,
      tier: ach.tier,
      rewardDiamonds: ach.rewardDiamonds,
      rewardXp: ach.rewardXp,
      unlockedAt: now,
    };
  }

  private syncAndGetAchievements(
    profile: AccountProfile,
    persistUnlocks = false,
    events: string[] = [],
  ): { achievements: PlayerAchievement[]; newlyUnlocked: AchievementUnlockPush[] } {
    const stored = this.getStoredAchievementsMap(profile.id);
    const progress = this.getUserProgress(profile.id);
    const totalGames = profile.wins + profile.losses + profile.draws;
    const peak = Math.max(profile.rating, profile.peakRating);
    const trapsSprung = Object.values(progress.trapMastery).reduce((sum, n) => sum + n, 0);
    const isSeedRow = this.db.prepare('SELECT is_seed FROM users WHERE id = ?').get(profile.id) as
      | { is_seed: number }
      | undefined;
    const isSeed = isSeedRow?.is_seed === 1;

    const specs: Array<{
      id: string;
      title: string;
      description: string;
      icon: PlayerAchievement['icon'];
      tier: PlayerAchievement['tier'];
      progress: number;
      target: number;
      rewardDiamonds: number;
      rewardXp: number;
    }> = [
      {
        id: 'first-blood',
        title: 'First Victory',
        description: 'Win your first recorded match in the arena.',
        icon: 'swords',
        tier: 'bronze',
        progress: Math.min(1, profile.wins),
        target: 1,
        rewardDiamonds: 15,
        rewardXp: 40,
      },
      {
        id: 'hot-streak',
        title: 'Hot Streak',
        description: 'String together 3 consecutive wins.',
        icon: 'flame',
        tier: 'silver',
        progress: Math.min(3, profile.bestStreak),
        target: 3,
        rewardDiamonds: 25,
        rewardXp: 70,
      },
      {
        id: 'arena-regular',
        title: 'Arena Regular',
        description: 'Complete 10 chess duels.',
        icon: 'shield',
        tier: 'silver',
        progress: Math.min(10, totalGames),
        target: 10,
        rewardDiamonds: 30,
        rewardXp: 80,
      },
      {
        id: 'gold-contender',
        title: 'Gold Contender',
        description: 'Reach 800+ peak Elo rating.',
        icon: 'star',
        tier: 'gold',
        progress: Math.min(800, peak),
        target: 800,
        rewardDiamonds: 40,
        rewardXp: 100,
      },
      {
        id: 'platinum-tactician',
        title: 'Platinum Tactician',
        description: 'Climb to 1,100+ peak Elo rating.',
        icon: 'trophy',
        tier: 'gold',
        progress: Math.min(1100, peak),
        target: 1100,
        rewardDiamonds: 50,
        rewardXp: 140,
      },
      {
        id: 'grandmaster-summit',
        title: 'Grandmaster Summit',
        description: 'Reach 2,000+ peak Elo rating.',
        icon: 'crown',
        tier: 'diamond',
        progress: Math.min(2000, peak),
        target: 2000,
        rewardDiamonds: 120,
        rewardXp: 300,
      },
      {
        id: 'puzzle-sprinter',
        title: 'Puzzle Sprinter',
        description: 'Score 10+ in a single Puzzle Rush run.',
        icon: 'star',
        tier: 'silver',
        progress: Math.min(10, progress.puzzleRushBest),
        target: 10,
        rewardDiamonds: 30,
        rewardXp: 75,
      },
      {
        id: 'trap-master',
        title: 'Trap Tactician',
        description: 'Successfully spring an equipped opening trap in live play.',
        icon: 'swords',
        tier: 'gold',
        progress: Math.min(1, trapsSprung + (stored.has('trap-master') ? 1 : 0)),
        target: 1,
        rewardDiamonds: 35,
        rewardXp: 90,
      },
      {
        id: 'quick-mate',
        title: 'Blitz Executioner',
        description: 'Deliver checkmate in 15 moves or fewer.',
        icon: 'flame',
        tier: 'silver',
        progress: events.includes('quick-mate') || stored.has('quick-mate') ? 1 : 0,
        target: 1,
        rewardDiamonds: 25,
        rewardXp: 60,
      },
      {
        id: 'gm-slayer',
        title: 'Regicide',
        description: 'Defeat King Simon on Grandmaster difficulty.',
        icon: 'crown',
        tier: 'diamond',
        progress: events.includes('gm-slayer') || stored.has('gm-slayer') ? 1 : 0,
        target: 1,
        rewardDiamonds: 100,
        rewardXp: 250,
      },
      {
        id: 'bo3-comeback',
        title: 'Reverse Sweep',
        description: 'Win a series after losing the first decisive game.',
        icon: 'trophy',
        tier: 'gold',
        progress: events.includes('bo3-comeback') || stored.has('bo3-comeback') ? 1 : 0,
        target: 1,
        rewardDiamonds: 45,
        rewardXp: 120,
      },
    ];

    const newlyUnlocked: AchievementUnlockPush[] = [];
    const achievements: PlayerAchievement[] = specs.map((spec) => {
      const meetsCriteria = spec.progress >= spec.target;
      let unlockedAt = stored.get(spec.id) ?? null;
      if (meetsCriteria && !unlockedAt && persistUnlocks) {
        const push = this.grantAchievementUnlock(profile.id, spec);
        if (push) {
          unlockedAt = push.unlockedAt;
          if (!isSeed) newlyUnlocked.push(push);
        } else {
          unlockedAt = Date.now();
        }
      }
      return {
        id: spec.id,
        title: spec.title,
        description: spec.description,
        icon: spec.icon,
        tier: spec.tier,
        unlocked: meetsCriteria || unlockedAt !== null,
        progress: unlockedAt !== null ? spec.target : spec.progress,
        target: spec.target,
        unlockedAt,
        rewardDiamonds: spec.rewardDiamonds,
        rewardXp: spec.rewardXp,
      };
    });

    return { achievements, newlyUnlocked };
  }

  private buildAchievements(profile: AccountProfile): PlayerAchievement[] {
    return this.syncAndGetAchievements(profile).achievements;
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
              WHERE u.kind = 'registered' AND u.is_seed = 0 AND (? IS NULL OR u.id != ?)
              ORDER BY elo DESC, wins DESC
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
              WHERE u.kind = 'registered' AND u.is_seed = 0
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
      headToHead: this.getHeadToHead(viewerId, row.id),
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
