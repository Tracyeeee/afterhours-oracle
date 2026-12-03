CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,csrf TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS draws(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('daily','moment','weekly')),period TEXT NOT NULL,drawn_at TEXT NOT NULL,revealed INTEGER NOT NULL DEFAULT 0,result_json TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS fixed_draw_per_period ON draws(user_id,kind,period) WHERE kind!='moment';
CREATE INDEX IF NOT EXISTS draws_history ON draws(user_id,drawn_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS draw_requests(user_id TEXT NOT NULL,request_key TEXT NOT NULL,kind TEXT NOT NULL,mood TEXT NOT NULL,draw_id TEXT NOT NULL,PRIMARY KEY(user_id,request_key));
