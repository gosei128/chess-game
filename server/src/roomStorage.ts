import type Database from 'better-sqlite3';
import type { BotDifficulty, PieceColor, RoomState } from '@arcade-chess/shared';

export interface BotSnapshot {
  id: string;
  player: PieceColor;
  difficulty: BotDifficulty;
  openingId: string | null;
  moves: string[];
  expires: number;
}

export interface RoomSnapshot {
  version: 1;
  roomId: string;
  state: RoomState;
  pool: 'bullet' | 'blitz' | 'series' | 'friend';
  seriesPlies: number;
  lastActivity: number;
  chargedThisTurn: number;
  resumeHashes: [string, string];
}

export interface StoredRoom {
  code: string;
  snapshot: string;
  whiteMs: number;
  blackMs: number;
  charged: number;
}

// A single server owns all live rooms. Keep clock-only writes small and batch
// them in one transaction, independent of the size of the move histories.
export class RoomStorage {
  private readonly write;
  private readonly clock;
  private readonly enqueue;
  private readonly batch;

  constructor(private readonly db: Database.Database) {
    this.write = db.prepare(`
      INSERT INTO live_rooms (code, snapshot, white_ms, black_ms, charged, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET snapshot = excluded.snapshot, white_ms = excluded.white_ms,
        black_ms = excluded.black_ms, charged = excluded.charged, expires_at = excluded.expires_at
    `);
    this.clock = db.prepare('UPDATE live_rooms SET white_ms = ?, black_ms = ?, charged = ? WHERE code = ?');
    this.enqueue = db.prepare('INSERT OR IGNORE INTO pending_games (game_key, snapshot) VALUES (?, ?)');
    this.batch = db.transaction((rows: Array<[number, number, number, string]>) => {
      for (const row of rows) this.clock.run(...row);
    });
  }

  save(room: RoomSnapshot, expiresAt: number) {
    const { state, chargedThisTurn } = room;
    const json = JSON.stringify(room);
    const write = () => this.write.run(state.code, json, ...state.clocks, chargedThisTurn, expiresAt);
    if (!state.settlement) {
      write();
      return;
    }
    // A rematch or room expiry must never erase an unpaid result.
    this.db.transaction(() => {
      write();
      this.enqueue.run(room.roomId + ':' + state.matchId, json);
    })();
  }

  saveClocks(rows: Array<[number, number, number, string]>) {
    if (rows.length) this.batch(rows);
  }

  remove(code: string) {
    this.db.prepare('DELETE FROM live_rooms WHERE code = ?').run(code);
  }

  load(now: number): StoredRoom[] {
    this.db.prepare('DELETE FROM live_rooms WHERE expires_at <= ?').run(now);
    return this.db.prepare(`
      SELECT code, snapshot, white_ms AS whiteMs, black_ms AS blackMs, charged
      FROM live_rooms ORDER BY expires_at DESC
    `).all() as StoredRoom[];
  }

  pending() {
    return this.db.prepare('SELECT game_key AS key, snapshot FROM pending_games ORDER BY rowid')
      .all() as { key: string; snapshot: string }[];
  }

  saveBot(userId: string, snapshot: BotSnapshot) {
    this.db.prepare('DELETE FROM bot_games WHERE expires_at <= ?').run(Date.now());
    this.db.prepare(`
      INSERT INTO bot_games(user_id, attempt_id, snapshot, expires_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET attempt_id = excluded.attempt_id,
        snapshot = excluded.snapshot, expires_at = excluded.expires_at
    `).run(userId, snapshot.id, JSON.stringify(snapshot), snapshot.expires);
  }

  loadBot(userId: string, attemptId: string) {
    const row = this.db.prepare(`
      SELECT snapshot FROM bot_games WHERE user_id = ? AND attempt_id = ? AND expires_at > ?
    `).get(userId, attemptId, Date.now()) as { snapshot: string } | undefined;
    if (!row) return null;
    return JSON.parse(row.snapshot) as BotSnapshot;
  }

  settled(key: string) {
    this.db.prepare('DELETE FROM pending_games WHERE game_key = ?').run(key);
  }
}
