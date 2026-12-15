PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  age INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Singleton row: the database cannot contain more than one administrator.
CREATE TABLE IF NOT EXISTS admin_account (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS site_hours (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hours_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO site_hours (id, hours_json, updated_at)
VALUES (1, '[{"day":"Monday","open":null,"close":null,"closed":false},{"day":"Tuesday","open":null,"close":null,"closed":false},{"day":"Wednesday","open":null,"close":null,"closed":false},{"day":"Thursday","open":null,"close":null,"closed":false},{"day":"Friday","open":null,"close":null,"closed":false},{"day":"Saturday","open":null,"close":null,"closed":false},{"day":"Sunday","open":null,"close":null,"closed":false}]', CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS news_posts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('news', 'announcement')),
  media_key TEXT,
  media_type TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_created_at ON news_posts(created_at DESC);

CREATE TABLE IF NOT EXISTS chat_threads (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_customer ON chat_threads(customer_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES chat_threads(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'admin')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id, created_at ASC);
