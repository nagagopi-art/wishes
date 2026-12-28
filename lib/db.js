// SQLite database using Node's built-in driver (Node >= 22.5). No native build needed.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'wishes.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS wishes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    slug            TEXT NOT NULL UNIQUE,
    user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    occasion        TEXT NOT NULL,
    sender_name     TEXT NOT NULL,
    recipient_name  TEXT NOT NULL,
    message         TEXT NOT NULL,
    reveal_at       TEXT,               -- ISO UTC; page shows a countdown until then
    recipient_email TEXT,
    recipient_phone TEXT,
    views           INTEGER NOT NULL DEFAULT 0,
    first_opened_at TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_wishes_user ON wishes(user_id);

  -- Scheduled outgoing messages, processed by the worker in server.js.
  -- channel: 'email' (Gmail SMTP) or 'whatsapp' (WhatsApp Cloud API, or manual one-tap send from the dashboard)
  -- status:  pending -> sent | failed | manual (due, waiting for the sender to tap "Send on WhatsApp")
  CREATE TABLE IF NOT EXISTS message_queue (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    wish_id    INTEGER NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
    channel    TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
    to_address TEXT NOT NULL,
    send_at    TEXT NOT NULL,           -- ISO UTC
    status     TEXT NOT NULL DEFAULT 'pending',
    attempts   INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    sent_at    TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_queue_pending ON message_queue(status, send_at);
`);

module.exports = db;
