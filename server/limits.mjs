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
    if (take(req, res, 'read', 45, Date.now() + 60_000, message, req.user.id)) next()
  }

  function saveRecording(req, res, write) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const changed = write()
      const reset = Date.parse(`${dailyToday()}T00:00:00+08:00`) + 86_400_000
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
  return { limitRegistration, saveRecording, limitReads }
}
