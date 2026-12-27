import { createHash } from 'node:crypto'
import { isIPv6 } from 'node:net'
import { dailyToday } from '../shared/daily-dates.js'

function ipHash(req) {
  let ip = req.ip
  if (isIPv6(ip)) {
    ip = new URL(`http://[${ip}]/`).hostname
    const mapped = ip.match(/^\[::ffff:([a-f0-9]+):([a-f0-9]+)\]$/)
    if (mapped) {
      const high = parseInt(mapped[1], 16)
      const low = parseInt(mapped[2], 16)
      ip = [high >> 8, high & 255, low >> 8, low & 255].join('.')
    }
  }
  return createHash('sha256').update(ip).digest('hex')
}

export function createLimits(db, apiError) {
  db.exec(`CREATE TABLE IF NOT EXISTS guest_references (
    ip_hash TEXT NOT NULL, card_id TEXT NOT NULL, expires INTEGER NOT NULL,
    PRIMARY KEY (ip_hash, card_id)
  ) STRICT`)
  const expireReferences = db.prepare('DELETE FROM guest_references WHERE expires <= ?')
  const unlocked = db.prepare('SELECT 1 FROM guest_references WHERE ip_hash=? AND card_id=? AND expires>?')
  const unlock = db.prepare(`INSERT OR IGNORE INTO guest_references (ip_hash, card_id, expires)
    SELECT ?, ?, ? WHERE (SELECT count(*) FROM guest_references WHERE ip_hash=?) < 6`)
  const cleanup = db.prepare('DELETE FROM ip_limits WHERE expires <= ?')
  const consume = db.prepare(`INSERT INTO ip_limits (kind, ip_hash, expires, used) VALUES (?, ?, ?, 1)
    ON CONFLICT(kind, ip_hash) DO UPDATE SET used = used + 1
    WHERE used < ?`)
  const current = db.prepare('SELECT expires FROM ip_limits WHERE kind=? AND ip_hash=?')

  function take(req, res, kind, maximum, expires, message, identity = ipHash(req)) {
    const now = Date.now()
    cleanup.run(now)
    if (consume.run(kind, identity, expires, maximum).changes) return true
    const reset = current.get(kind, identity)?.expires ?? now
    res.set('Retry-After', String(Math.max(1, Math.ceil((reset - now) / 1000))))
    apiError(res, 429, message)
    return false
  }

  function limitRegistration(req, res, next) {
    const message = '注册过于频繁，同一 IP 每 10 分钟最多尝试 3 次，请稍后再试。'
    if (take(req, res, 'register', 3, Date.now() + 600_000, message)) next()
  }

  function limitReads(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const message = '卡片读取过于频繁，请稍后再试。'
    const expires = Date.now() + 60_000
    const allowed = req.user
      ? take(req, res, 'read', 45, expires, message, req.user.id)
      : take(req, res, 'guest-read', 30, expires, message)
    if (allowed) next()
  }

  function limitGuestCards(req, res, next) {
    if (req.user) return next()
    const message = '今日游客翻牌次数已达上限，请登录继续练习，或明天再试。'
    if (take(req, res, 'guest-card', 60, nextMidnight(), message)) next()
  }

  function nextMidnight() {
    return Date.parse(`${dailyToday()}T00:00:00+08:00`) + 86_400_000
  }

  function hasReference(req, cardId) {
    return Boolean(req.user || unlocked.get(ipHash(req), cardId, Date.now()))
  }

  function allowReference(req, res, cardId) {
    if (hasReference(req, cardId)) return true
    const ip = ipHash(req)
    const reset = nextMidnight()
    expireReferences.run(Date.now())
    if (unlock.run(ip, cardId, reset, ip).changes || hasReference(req, cardId)) return true
    res.set('Retry-After', String(Math.max(1, Math.ceil((reset - Date.now()) / 1000))))
    apiError(res, 429, '今天已查看 6 张卡牌的内容。请登录继续查看，或明天再试。')
    return false
  }

  function saveRecording(req, res, write) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const changed = write()
      const reset = nextMidnight()
      const message = '当前 IP 今天已提交 6 次录音，请在北京时间明天零点后再试。'
      if (changed && !take(req, res, 'audio', 6, reset, message)) {
        db.exec('ROLLBACK')
        return false
      }
      db.exec('COMMIT')
      return true
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return { limitRegistration, saveRecording, limitReads, limitGuestCards, allowReference, hasReference }
}
