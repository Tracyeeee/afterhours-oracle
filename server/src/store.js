import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';

export const digest = (text) => createHash('sha256').update(text).digest('hex');
export class Store {
  constructor(filename) {
    if (filename !== ':memory:') mkdirSync(path.dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS draws(
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('daily','moment','weekly')),
        period TEXT NOT NULL, drawn_at TEXT NOT NULL, revealed INTEGER NOT NULL DEFAULT 0,
        result_json TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS fixed_draw_per_period ON draws(user_id,kind,period) WHERE kind != 'moment';
      CREATE INDEX IF NOT EXISTS draws_history ON draws(user_id,drawn_at DESC,id DESC);
      CREATE TABLE IF NOT EXISTS draw_requests(
        user_id TEXT NOT NULL, request_key TEXT NOT NULL, kind TEXT NOT NULL, mood TEXT NOT NULL,
        draw_id TEXT NOT NULL, PRIMARY KEY(user_id,request_key));
    `);
  }
  health() { return this.db.prepare('SELECT 1').get(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); this.db.exec('COMMIT'); return value; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  session(token) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return undefined;
    return this.db.prepare('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?').get(digest(token), Date.now());
  }
  newSession() {
    const token = randomBytes(32).toString('hex');
    const row = { token_hash: digest(token), user_id: randomUUID(), csrf: randomBytes(32).toString('hex'), expires_at: Date.now() + 30 * 86400_000 };
    this.db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());
    this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(row.token_hash, row.user_id, row.csrf, row.expires_at);
    return { token, row };
  }
  newDraw(user, kind, period, choose, request) {
    return this.transaction(() => {
      if (request) {
        const prior = this.db.prepare('SELECT * FROM draw_requests WHERE user_id=? AND request_key=?').get(user, request.key);
        if (prior) {
          if (prior.kind !== kind || prior.mood !== request.mood) throw Object.assign(new Error('该请求编号已经用于另一种抽牌，请重试原请求'), { status: 409 });
          const original = this.draw(user, prior.draw_id);
          if (!original) throw Object.assign(new Error('原抽牌已超出记录保留范围，本次没有重新抽牌'), { status: 410 });
          return original;
        }
      }
      const previous = kind === 'moment' ? null : this.db.prepare('SELECT * FROM draws WHERE user_id=? AND kind=? AND period=?').get(user, kind, period);
      if (previous) {
        if (request) this.db.prepare('INSERT INTO draw_requests VALUES(?,?,?,?,?)').run(user, request.key, kind, request.mood, previous.id);
        return this.serializeDraw(previous);
      }
      const result = choose();
      const id = randomUUID(), drawnAt = new Date().toISOString();
      this.db.prepare('INSERT INTO draws(id,user_id,kind,period,drawn_at,result_json) VALUES(?,?,?,?,?,?)')
        .run(id, user, kind, period, drawnAt, JSON.stringify(result));
      if (request) this.db.prepare('INSERT INTO draw_requests VALUES(?,?,?,?,?)').run(user, request.key, kind, request.mood, id);
      // Match the existing product: retain 7 daily, 30 moment and 4 weekly draws.
      const limit = { daily: 7, moment: 30, weekly: 4 }[kind];
      this.db.prepare(`DELETE FROM draws WHERE user_id=? AND kind=? AND id NOT IN
        (SELECT id FROM draws WHERE user_id=? AND kind=? ORDER BY drawn_at DESC,rowid DESC LIMIT ?)`)
        .run(user, kind, user, kind, limit);
      return this.serializeDraw(this.db.prepare('SELECT * FROM draws WHERE id=?').get(id));
    });
  }
  serializeDraw(row) {
    if (!row) return null;
    // Persist the result snapshot but keep it sealed until its owner reveals it.
    return {
      id: row.id, kind: row.kind, period: row.period, drawnAt: row.drawn_at, revealed: Boolean(row.revealed),
      ...(row.revealed ? JSON.parse(row.result_json) : {}),
    };
  }
  draw(user, id) { return this.serializeDraw(this.db.prepare('SELECT * FROM draws WHERE user_id=? AND id=?').get(user, id)); }
  revealDraw(user, id) {
    return this.transaction(() => {
      this.db.prepare('UPDATE draws SET revealed=1 WHERE user_id=? AND id=?').run(user, id);
      return this.draw(user, id);
    });
  }
  history(user, limit, offset) {
    const rows = this.db.prepare('SELECT * FROM draws WHERE user_id=? ORDER BY drawn_at DESC,rowid DESC LIMIT ? OFFSET ?').all(user, limit, offset);
    const { total } = this.db.prepare('SELECT COUNT(*) AS total FROM draws WHERE user_id=?').get(user);
    return { records: rows.map(row => this.serializeDraw(row)), total, nextOffset: offset + rows.length < total ? offset + rows.length : null };
  }
  close() { this.db.close(); }
}
