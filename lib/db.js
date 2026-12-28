// Database with one small async API: get / all / run.
//  - TURSO_DATABASE_URL set  -> Turso cloud database (libSQL, free tier). Data survives restarts/redeploys,
//                               which Render's free plan needs because its disk is wiped on every restart.
//  - otherwise               -> local SQLite file via Node's built-in driver (Node >= 22.5).
const path = require('path');
const fs = require('fs');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS wishes (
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
    music           TEXT,               -- null = default song, or 'yt:<videoId>:<startSec>:<lang>:<lengthSec>'
    msg_font        TEXT,               -- message font style: classic | neon | typewriter | bubbly | handwritten
    photo           TEXT,               -- optional photo of the recipient: small JPEG data URL (resized in the browser)
    views           INTEGER NOT NULL DEFAULT 0,
    first_opened_at TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_wishes_user ON wishes(user_id)',
  // Scheduled outgoing messages, processed by the worker in server.js.
  // status: pending -> sent | failed | manual (due, waiting for the sender to send it themselves)
  `CREATE TABLE IF NOT EXISTS message_queue (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    wish_id    INTEGER NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
    channel    TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
    to_address TEXT NOT NULL,
    send_at    TEXT NOT NULL,           -- ISO UTC
    status     TEXT NOT NULL DEFAULT 'pending',
    attempts   INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    sent_at    TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_queue_pending ON message_queue(status, send_at)',
];

let backend, kind;

if (process.env.TURSO_DATABASE_URL) {
  const { createClient } = require('@libsql/client');
  const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  const toObjects = r => r.rows.map(row => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])));
  kind = 'turso';
  backend = {
    all: async (sql, args) => toObjects(await client.execute({ sql, args })),
    run: async (sql, args) => {
      const r = await client.execute({ sql, args });
      return { changes: r.rowsAffected, lastInsertRowid: r.lastInsertRowid == null ? null : Number(r.lastInsertRowid) };
    },
    init: async () => { await client.batch(SCHEMA, 'write'); },
  };
} else {
  const { DatabaseSync } = require('node:sqlite');
  const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'wishes.db');
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  kind = 'sqlite file';
  backend = {
    all: async (sql, args) => db.prepare(sql).all(...args),
    run: async (sql, args) => {
      const r = db.prepare(sql).run(...args);
      return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
    },
    init: async () => {
      SCHEMA.forEach(s => db.exec(s));
      // Migration: older local databases only allowed 'email'/'whatsapp' in message_queue.channel
      const qsql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'message_queue'").get()?.sql || '';
      if (!qsql.includes("'sms'")) {
        db.exec('PRAGMA foreign_keys = OFF');
        try {
          db.exec(`BEGIN;
            ALTER TABLE message_queue RENAME TO message_queue_old;
            ${SCHEMA[3]};
            INSERT INTO message_queue SELECT * FROM message_queue_old WHERE wish_id IN (SELECT id FROM wishes);
            DROP TABLE message_queue_old;
            ${SCHEMA[4]};
            COMMIT;`);
        } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
      }
    },
  };
}

const all = (sql, ...args) => backend.all(sql, args);
const get = async (sql, ...args) => (await backend.all(sql, args))[0];
const run = (sql, ...args) => backend.run(sql, args);

// Creates tables and adds columns that older databases are missing.
async function init() {
  await backend.init();
  const cols = (await all('PRAGMA table_info(wishes)')).map(c => c.name);
  if (!cols.includes('music')) await run('ALTER TABLE wishes ADD COLUMN music TEXT');
  if (!cols.includes('photo')) await run('ALTER TABLE wishes ADD COLUMN photo TEXT');
  if (!cols.includes('msg_font')) await run('ALTER TABLE wishes ADD COLUMN msg_font TEXT');
}

module.exports = { get, all, run, init, kind };
