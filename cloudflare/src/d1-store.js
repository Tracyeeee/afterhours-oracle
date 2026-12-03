import { randomBytes, randomUUID, createHash } from 'node:crypto';
const hash = text => createHash('sha256').update(text).digest('hex');
const problem = (status, message) => Object.assign(new Error(message), { status });
export class D1Store {
  constructor(db) { this.db = db; }
  statement(sql, ...params) { return this.db.prepare(sql).bind(...params); }
  health() { return this.db.prepare('SELECT 1').first(); }
  session(token) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    return this.statement('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?', hash(token), Date.now()).first();
  }
  async newSession() {
    const token = randomBytes(32).toString('hex');
    const row = { token_hash: hash(token), user_id: randomUUID(), csrf: randomBytes(32).toString('hex'), expires_at: Date.now() + 30 * 86400_000 };
    await this.db.batch([
      this.statement('DELETE FROM sessions WHERE expires_at<?', Date.now()),
      this.statement('INSERT INTO sessions VALUES(?,?,?,?)', row.token_hash, row.user_id, row.csrf, row.expires_at),
    ]);
    return { token, row };
  }
  serialize(row) {
    if (!row?.id) return null;
    return { id: row.id, kind: row.kind, period: row.period, drawnAt: row.drawn_at, revealed: Boolean(row.revealed), ...(row.revealed ? JSON.parse(row.result_json) : {}) };
  }
  async newDraw(user, kind, period, choose, request) {
    const id = randomUUID(), now = new Date().toISOString(), snapshot = JSON.stringify(choose());
    const limit = { daily: 7, moment: 30, weekly: 4 }[kind];
    // All dependent writes and the result read share a D1 transaction. Concurrent
    // isolates cannot create two records for a fixed period or the same request.
    const results = await this.db.batch([
      this.statement(`INSERT INTO draws(id,user_id,kind,period,drawn_at,result_json)
        SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM draw_requests WHERE user_id=? AND request_key=?)
        AND (?='moment' OR NOT EXISTS(SELECT 1 FROM draws WHERE user_id=? AND kind=? AND period=?))`,
        id,user,kind,period,now,snapshot,user,request.key,kind,user,kind,period),
      this.statement(`INSERT INTO draw_requests(user_id,request_key,kind,mood,draw_id)
        SELECT ?,?,?,?,id FROM draws WHERE user_id=? AND ((?='moment' AND id=?) OR (?!='moment' AND kind=? AND period=?))
        ON CONFLICT(user_id,request_key) DO NOTHING`,user,request.key,kind,request.mood,user,kind,id,kind,kind,period),
      this.statement(`SELECT d.*,r.kind AS request_kind,r.mood AS request_mood FROM draw_requests r
        LEFT JOIN draws d ON d.id=r.draw_id AND d.user_id=r.user_id WHERE r.user_id=? AND r.request_key=?`,user,request.key),
      this.statement(`DELETE FROM draws WHERE user_id=? AND kind=? AND id NOT IN
        (SELECT id FROM draws WHERE user_id=? AND kind=? ORDER BY drawn_at DESC,rowid DESC LIMIT ?)`,user,kind,user,kind,limit),
    ]);
    const row = results[2].results[0];
    if (!row) throw problem(503,'抽牌尚未确认，请重试原请求');
    if (row.request_kind !== kind || row.request_mood !== request.mood) throw problem(409,'该请求编号已经用于另一种抽牌，请重试原请求');
    if (!row.id) throw problem(410,'原抽牌已超出记录保留范围，本次没有重新抽牌');
    return this.serialize(row);
  }
  async draw(user,id) { return this.serialize(await this.statement('SELECT * FROM draws WHERE user_id=? AND id=?',user,id).first()); }
  async revealDraw(user,id) {
    const rows = await this.db.batch([
      this.statement('UPDATE draws SET revealed=1 WHERE user_id=? AND id=?',user,id),
      this.statement('SELECT * FROM draws WHERE user_id=? AND id=?',user,id),
    ]);
    return this.serialize(rows[1].results[0]);
  }
  async history(user,limit,offset) {
    const rows = await this.db.batch([
      this.statement('SELECT * FROM draws WHERE user_id=? ORDER BY drawn_at DESC,rowid DESC LIMIT ? OFFSET ?',user,limit,offset),
      this.statement('SELECT COUNT(*) AS total FROM draws WHERE user_id=?',user),
    ]);
    const records = rows[0].results.map(row => this.serialize(row)), total = rows[1].results[0].total;
    return { records,total,nextOffset: offset + records.length < total ? offset + records.length : null };
  }
}
