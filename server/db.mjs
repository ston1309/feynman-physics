import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readCards, normalizeImageLinks } from '../scripts/import-cards.mjs'

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}

export function matchesPassword(password, stored) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'))
}

export function openStore(directory) {
  mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(resolve(directory, 'physics.sqlite'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('student','admin'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS student_messages (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_key TEXT NOT NULL,
      revision TEXT NOT NULL, message TEXT NOT NULL, sent_at TEXT NOT NULL,
      reply TEXT, replied_at TEXT, PRIMARY KEY (user_id, card_key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ip_limits (
      kind TEXT NOT NULL, ip_hash TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL,
      PRIMARY KEY (kind, ip_hash)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ip_limits_expiry ON ip_limits(expires);
    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY, chapter_id INTEGER NOT NULL, lesson_id TEXT,
      section TEXT NOT NULL, title TEXT NOT NULL, prompt TEXT NOT NULL,
      points TEXT NOT NULL, reference TEXT NOT NULL, source_start INTEGER, source_end INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS edited_cards (
      card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      card_id TEXT NOT NULL REFERENCES cards(id), audio BLOB NOT NULL,
      mime TEXT NOT NULL, duration INTEGER NOT NULL, created_at TEXT NOT NULL,
      mastery TEXT CHECK(mastery IN ('understood','partial','retry')),
      accuracy INTEGER, clarity INTEGER, transfer INTEGER, feedback TEXT,
      reviewed_at TEXT, reviewer_id TEXT REFERENCES users(id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS recordings_user_created ON recordings(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS recordings_created ON recordings(created_at DESC);
    CREATE INDEX IF NOT EXISTS recordings_card_latest ON recordings(user_id, card_id, created_at DESC);
    CREATE VIEW IF NOT EXISTS current_recordings AS
      SELECT r.* FROM recordings r WHERE r.rowid = (
        SELECT latest.rowid FROM recordings latest
        WHERE latest.user_id=r.user_id AND latest.card_id=r.card_id
        ORDER BY latest.created_at DESC, latest.rowid DESC LIMIT 1
      );
    CREATE TABLE IF NOT EXISTS daily_cards (
      user_id TEXT NOT NULL REFERENCES users(id),
      day TEXT NOT NULL,
      content TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, day)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS daily_cards_day ON daily_cards(day, user_id);
    CREATE TABLE IF NOT EXISTS daily_card_audio (
      user_id TEXT NOT NULL,
      day TEXT NOT NULL,
      audio BLOB NOT NULL,
      mime TEXT NOT NULL,
      duration INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, day),
      FOREIGN KEY (user_id, day) REFERENCES daily_cards(user_id, day)
    ) STRICT;
  `)
  const { catalog, cards, lessons } = readCards()
  const insert = db.prepare(`INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET reference = excluded.reference
    WHERE cards.reference <> excluded.reference
      AND NOT EXISTS (SELECT 1 FROM edited_cards WHERE card_id = cards.id)`)
  db.exec('BEGIN IMMEDIATE')
  try {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('student_messages') WHERE name='audio'").get()) {
      db.exec(`ALTER TABLE student_messages ADD COLUMN audio BLOB;
        ALTER TABLE student_messages ADD COLUMN mime TEXT;
        ALTER TABLE student_messages ADD COLUMN reply_audio BLOB;
        ALTER TABLE student_messages ADD COLUMN reply_mime TEXT;`)
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name='wechat'").get()) {
      db.exec("ALTER TABLE users ADD COLUMN wechat TEXT NOT NULL DEFAULT ''")
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name='approval'").get()) {
      db.exec(`ALTER TABLE users ADD COLUMN approval TEXT NOT NULL DEFAULT 'approved'
        CHECK(approval IN ('pending','approved','rejected'))`)
    }
    db.exec(`DELETE FROM cards WHERE id LIKE 'source-%'
      AND id NOT IN (SELECT card_id FROM recordings)
      AND id NOT IN (SELECT card_id FROM edited_cards)`)
    for (const card of cards) insert.run(card.id, card.chapterId, card.lessonId, card.section,
      card.title, card.prompt, JSON.stringify(card.points), card.reference, card.start, card.end)
    const updateReference = db.prepare('UPDATE cards SET reference=? WHERE id=?')
    for (const row of db.prepare("SELECT id, reference FROM cards WHERE reference LIKE '%card-images/laotan-%'").all()) {
      const reference = normalizeImageLinks(row.reference)
      if (reference !== row.reference) updateReference.run(reference, row.id)
    }
    if (!db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
      const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase()
      const configured = process.env.ADMIN_PASSWORD
      if (configured && (configured.length < 10 || configured.length > 128)) {
        throw new Error('ADMIN_PASSWORD must be 10–128 characters')
      }
      if (!/^[a-z0-9_]{3,24}$/.test(username)) throw new Error('Invalid ADMIN_USERNAME')
      const credentialsFile = resolve(directory, 'admin-login.txt')
      // Recover the same bootstrap password if initialization was interrupted.
      const password = configured || (existsSync(credentialsFile)
        ? readBootstrapPassword(credentialsFile) : randomBytes(15).toString('base64url'))
      if (!configured && !existsSync(credentialsFile)) {
        writeFileSync(credentialsFile, `账号：${username}\n密码：${password}\n`, { mode: 0o600, flag: 'wx' })
      }
      db.prepare("INSERT INTO users (id,username,name,password,role) VALUES (?,?,?,?,'admin')")
        .run(randomBytes(16).toString('hex'), username, '管理员', passwordHash(password))
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    db.close()
    throw error
  }
  return { db, catalog, lessons }
}

function readBootstrapPassword(file) {
  return readFileSync(file, 'utf8').match(/^密码：(.+)$/m)?.[1]
}

