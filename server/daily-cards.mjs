import { dailyToday, shiftMonth } from '../shared/daily-dates.js'
import { audioBody, readAudio, sendAudio, validDuration } from './audio.mjs'

const monthPattern = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/
const datePattern = /^[1-9]\d{3}-\d{2}-\d{2}$/
const entryFields = 'd.day, d.content, a.duration, COALESCE(a.updated_at, d.updated_at) AS updatedAt'
const entriesFrom = 'FROM daily_cards d LEFT JOIN daily_card_audio a USING (user_id, day)'

function validDay(day) {
  if (!datePattern.test(day)) return false
  const date = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day
}

export function mountDailyCards(api, { db, requireLogin, requireAdmin, apiError }) {
  function monthRange(req, res) {
    const today = dailyToday()
    const month = req.query.month ?? today.slice(0, 7)
    if (typeof month !== 'string' || !monthPattern.test(month) || month > today.slice(0, 7)) {
      apiError(res, 400, '请选择有效的月份。')
      return null
    }
    return { today, month, start: `${month}-01`, end: `${shiftMonth(month, 1)}-01` }
  }

  api.get('/daily-cards', requireLogin, (req, res) => {
    const range = monthRange(req, res)
    if (!range) return
    const entries = db.prepare(`SELECT ${entryFields} ${entriesFrom}
      WHERE d.user_id=? AND d.day>=? AND d.day<? ORDER BY d.day`).all(req.user.id, range.start, range.end)
    res.json({ today: range.today, month: range.month, entries })
  })

  api.put('/daily-cards/:day/audio', requireLogin, audioBody, (req, res) => {
    const today = dailyToday()
    if (req.params.day !== today) return apiError(res, 409, '只能保存今天的学习牌，请切换到今天。')
    const duration = Number(req.query.duration ?? 0)
    if (!validDuration(duration)) return apiError(res, 400, '录音时长不能超过 3 分钟。')
    const { audio, mime, error } = readAudio(req)
    if (error) return apiError(res, 415, error)
    const owner = req.user.id
    const now = new Date().toISOString()
    db.exec('BEGIN IMMEDIATE')
    let entry
    try {
      db.prepare(`INSERT INTO daily_cards (user_id, day, content, updated_at) VALUES (?,?,'',?)
        ON CONFLICT(user_id, day) DO NOTHING`).run(owner, today, now)
      db.prepare(`INSERT INTO daily_card_audio (user_id, day, audio, mime, duration, updated_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(user_id, day) DO UPDATE SET audio=excluded.audio, mime=excluded.mime,
          duration=excluded.duration, updated_at=excluded.updated_at
        WHERE daily_card_audio.audio<>excluded.audio OR daily_card_audio.mime<>excluded.mime
          OR daily_card_audio.duration<>excluded.duration`).run(owner, today, audio, mime, duration, now)
      entry = db.prepare(`SELECT ${entryFields} ${entriesFrom} WHERE d.user_id=? AND d.day=?`).get(owner, today)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    res.json(entry)
  })

  function play(req, res, userId) {
    const row = db.prepare('SELECT audio, mime FROM daily_card_audio WHERE user_id=? AND day=?').get(userId, req.params.day)
    if (!row) return apiError(res, 404, '未找到录音。')
    return sendAudio(req, res, row)
  }

  api.get('/daily-cards/:day/audio', requireLogin, (req, res) => play(req, res, req.user.id))
  api.get('/admin/daily-cards/:day/audio/:userId', requireAdmin, (req, res) => play(req, res, req.params.userId))

  api.get('/admin/daily-cards/calendar', requireAdmin, (req, res) => {
    const range = monthRange(req, res)
    if (!range) return
    const entries = db.prepare(`SELECT day, COUNT(*) AS count FROM daily_cards
      WHERE day>=? AND day<? GROUP BY day ORDER BY day`).all(range.start, range.end)
    res.json({ today: range.today, month: range.month, entries })
  })

  api.get('/admin/daily-cards', requireAdmin, (req, res) => {
    const { day } = req.query
    const offset = Number(req.query.offset ?? 0)
    if (typeof day !== 'string' || !validDay(day) || day > dailyToday() ||
        !Number.isSafeInteger(offset) || offset < 0) {
      return apiError(res, 400, '请选择有效的日期和页码。')
    }
    const items = db.prepare(`SELECT ${entryFields}, u.id AS userId, u.name, u.username
      ${entriesFrom} JOIN users u ON u.id=d.user_id
      WHERE d.day=? ORDER BY updatedAt DESC, u.id LIMIT 31 OFFSET ?`).all(day, offset)
    res.json({ items: items.slice(0, 30), hasMore: items.length > 30 })
  })
}
