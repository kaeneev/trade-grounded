-- ── Trading Dashboard — D1 Schema ────────────────────────────────────────────
-- Apply with: wrangler d1 execute trading-dashboard-db --file=workers/schema.sql

CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,           -- UUID
  email        TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  plan         TEXT NOT NULL DEFAULT 'free', -- 'free' | 'pro'
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS trades (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  open_time    TEXT,
  symbol       TEXT NOT NULL,
  description  TEXT,
  side         TEXT NOT NULL,              -- 'long' | 'short'
  qty          INTEGER NOT NULL,
  entry_price  REAL NOT NULL,
  exit_price   REAL NOT NULL,
  fees         REAL NOT NULL DEFAULT 0,
  pnl          REAL NOT NULL,
  stop_loss    REAL,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS journals (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trade_id     TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  setup        TEXT,
  score        INTEGER,
  stop_loss    REAL,
  good         TEXT,
  bad          TEXT,
  takeaway     TEXT,
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(user_id, trade_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  notes        TEXT,
  mindset      TEXT,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_trades_user_date  ON trades(user_id, date);
CREATE INDEX IF NOT EXISTS idx_journals_user     ON journals(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user     ON sessions(user_id, date);
