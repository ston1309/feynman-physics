import express from 'express'
import helmet from 'helmet'
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { openStore, matchesPassword, passwordHash } from './db.mjs'
import { normalizeImageLinks } from '../scripts/import-cards.mjs'
import { mountDailyCards } from './daily-cards.mjs'
import { createLimits } from './limits.mjs'
import { audioBody, readAudio, sendAudio, validDuration } from './audio.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const envFile = resolve(root, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const directory = resolve(root, process.env.DATA_DIR || 'data')
const { db, catalog, lessons } = openStore(directory)
const dev = process.argv.includes('--dev')
const app = express()
if (process.env.TRUST_PROXY === 'loopback') app.set('trust proxy', 'loopback')
const api = express.Router()
const ttl = 7 * 24 * 60 * 60 * 1000
const cookie = { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === '1', path: '/api/v1' }
const cardSummary = 'id, chapter_id AS chapterId, lesson_id AS lessonId, section, title, prompt'
const userFields = 'id, username, name, role'
const apiError = (res, status, message) => res.status(status).json({ message })
const hashToken = token => createHash('sha256').update(token).digest('hex')
const cookieName = 'feynman_session'
const chapterIds = new Set(catalog.map(chapter => chapter.id))

app.use(helmet({ contentSecurityPolicy: dev ? false : {
  directives: { upgradeInsecureRequests: null, mediaSrc: ["'self'", 'blob:'] },
} }))
app.use((_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  next()
})
app.get('/robots.txt', (_req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /api/\nDisallow: /source-images/\n'))
app.use('/api/v1', api)
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('Sec-Fetch-Site') === 'cross-site') {
    return apiError(res, 403, '请求来源无权进行此操作。')
  }
  next()
})
api.use(express.json({ limit: '64kb' }))

function tokenFrom(req) {
  return req.get('Authorization')?.match(/^Bearer ([\da-f]{64})$/i)?.[1]
    ?? req.get('Cookie')?.match(/(?:^|;\s*)feynman_session=([\da-f]{64})(?:;|$)/i)?.[1]
}

function session(req, res, user) {
  const token = randomBytes(32).toString('hex')
  const expires = Date.now() + ttl
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hashToken(token), user.id, expires)
  if (req.body.client === 'native') return res.json({ user, token, expiresAt: new Date(expires).toISOString() })
  res.cookie(cookieName, token, { ...cookie, maxAge: ttl }).json({ user })
}

api.use((req, _res, next) => {
  const token = tokenFrom(req)
  req.sessionHash = token ? hashToken(token) : null
  req.user = req.sessionHash && db.prepare(`SELECT u.id, u.username, u.name, u.role FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.approval='approved'`).get(req.sessionHash, Date.now())
  next()
})

const authAttempts = new Map()
function limitAuth(req, res, next) {
  const now = Date.now()
  for (const [ip, entry] of authAttempts) if (entry.until <= now) authAttempts.delete(ip)
  const entry = authAttempts.get(req.ip) ?? { count: 0, until: now + 60_000 }
  if (++entry.count > 20) return apiError(res, 429, '尝试次数过多，请稍后再试。')
  authAttempts.set(req.ip, entry)
  next()
}

const requireLogin = (req, res, next) => req.user ? next() : apiError(res, 401, '请先登录。')
const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : apiError(res, 403, '需要管理员权限。')
const tidy = value => typeof value === 'string' ? value.trim() : ''

const { limitRegistration, saveRecording, limitReads, limitGuestCards, allowReference, hasReference } = createLimits(db, apiError)
mountDailyCards(api, { db, requireLogin, requireAdmin, apiError, saveRecording })

api.get('/session', (req, res) => res.json({ user: req.user || null }))
api.post('/auth/register', limitAuth, limitRegistration, (req, res) => {
  const username = tidy(req.body?.username).toLowerCase()
  const name = tidy(req.body?.name)
  const wechat = tidy(req.body?.wechat)
  const password = req.body?.password
  if (!/^[a-z0-9_]{3,24}$/.test(username) || !name || name.length > 24 ||
      typeof password !== 'string' || !password) {
    return apiError(res, 400, '账号须为 3–24 位字母、数字或下划线，昵称 1–24 字，密码不能为空。')
  }
  if ((req.body.wechat !== undefined && typeof req.body.wechat !== 'string') ||
      wechat.length > 64 || /[\s\p{Cc}]/u.test(wechat)) {
    return apiError(res, 400, '微信号最多 64 个字符，不能包含空格或换行。')
  }
  const result = db.prepare(`INSERT INTO users (id,username,name,password,role,wechat,approval)
    VALUES (?,?,?,?,'student',?,'pending') ON CONFLICT(username) DO NOTHING`)
    .run(randomUUID(), username, name, passwordHash(password), wechat)
  if (!result.changes) return apiError(res, 409, '这个账号已经被使用。')
  res.status(201).json({ status: 'pending' })
})
const dummyPassword = passwordHash(randomBytes(24).toString('hex'))
api.post('/auth/login', limitAuth, (req, res) => {
  const username = tidy(req.body?.username).toLowerCase()
  const password = req.body?.password
  if (typeof password !== 'string' || !password) return apiError(res, 401, '账号或密码不正确。')
  const user = db.prepare(`SELECT ${userFields}, password, approval FROM users WHERE username=?`).get(username)
  if (!matchesPassword(password, user?.password ?? dummyPassword) || !user) {
    return apiError(res, 401, '账号或密码不正确。')
  }
  if (user.approval === 'pending') return apiError(res, 403, '账号正在等待管理员审核，请通过后再登录。')
  if (user.approval === 'rejected') return apiError(res, 403, '账号未通过审核，请联系管理员。')
  delete user.password
  delete user.approval
  session(req, res, user)
})
api.post('/auth/logout', (req, res) => {
  if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessionHash)
  res.clearCookie(cookieName, cookie).status(204).end()
})

db.exec(`CREATE TEMP VIEW card_messages AS
  WITH clips AS (
    SELECT user_id, card_id AS card_key, id AS revision, created_at AS sent_at, 'recording' AS source
    FROM current_recordings
    UNION ALL
    SELECT user_id, 'daily:' || day, updated_at, updated_at, 'daily' FROM daily_card_audio
  )
  SELECT c.*, m.reply, m.replied_at, m.reply_audio IS NOT NULL AS hasReplyAudio,
    1 AS hasAudio, NULL AS message
  FROM clips c LEFT JOIN student_messages m
    ON m.user_id=c.user_id AND m.card_key=c.card_key AND m.revision=c.revision
  UNION ALL
  SELECT m.user_id, m.card_key, m.revision, m.sent_at, 'legacy', m.reply, m.replied_at,
    m.reply_audio IS NOT NULL, m.audio IS NOT NULL, m.message
  FROM student_messages m
  WHERE (m.audio IS NOT NULL OR m.message<>'') AND NOT EXISTS (
    SELECT 1 FROM clips c WHERE c.user_id=m.user_id AND c.card_key=m.card_key
  )`)
const messageFields = 'revision, sent_at AS sentAt, replied_at AS repliedAt, hasReplyAudio, hasAudio, message, reply, source'
const readMessage = db.prepare(`SELECT ${messageFields} FROM card_messages WHERE user_id=? AND card_key=?`)
const saveReply = db.prepare(`INSERT INTO student_messages (user_id, card_key, revision, message, sent_at, reply_audio, reply_mime, replied_at)
  VALUES (?,?,?,'',?,?,?,?) ON CONFLICT(user_id, card_key) DO UPDATE SET
  revision=excluded.revision, sent_at=excluded.sent_at, reply=NULL, reply_audio=excluded.reply_audio,
  reply_mime=excluded.reply_mime, replied_at=excluded.replied_at`)
const requireStudent = (req, res, next) => req.user.role === 'student' ? next() : apiError(res, 403, '仅学员可查看自己的回复。')

api.get('/messages/:key', requireLogin, requireStudent, (req, res) => {
  const entry = readMessage.get(req.user.id, req.params.key)
  res.json(entry ? { revision: entry.revision, repliedAt: entry.repliedAt, hasReplyAudio: entry.hasReplyAudio } : null)
})
function playReply(req, res, owner) {
  const key = req.params.key
  const revision = tidy(req.query.revision)
  const entry = readMessage.get(owner, key)
  if (!entry?.hasReplyAudio || entry.revision !== revision) return apiError(res, 404, '请刷新后重新播放。')
  const row = db.prepare('SELECT reply_audio AS audio, reply_mime AS mime FROM student_messages WHERE user_id=? AND card_key=? AND revision=?')
    .get(owner, key, revision)
  if (!row?.audio) return apiError(res, 404, '请刷新后重新播放。')
  return sendAudio(req, res, row)
}
api.get('/messages/:key/reply', requireLogin, requireStudent, (req, res) => playReply(req, res, req.user.id))
api.get('/admin/messages/:id/:key/reply', requireAdmin, (req, res) => playReply(req, res, req.params.id))
api.get('/admin/messages/:id/:key/message', requireAdmin, (req, res) => {
  const row = db.prepare('SELECT audio, mime FROM student_messages WHERE user_id=? AND card_key=? AND revision=?')
    .get(req.params.id, req.params.key, tidy(req.query.revision))
  if (!row?.audio) return apiError(res, 404, '未找到录音。')
  return sendAudio(req, res, row)
})
api.get('/admin/messages/:id/:key', requireAdmin, (req, res) => {
  res.json(readMessage.get(req.params.id, req.params.key) ?? null)
})
api.get('/admin/messages', requireAdmin, (req, res) => {
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) return apiError(res, 400, '分页参数无效。')
  const { user = '', from = '', to = '' } = req.query
  if (typeof user !== 'string' || user.length > 24) return apiError(res, 400, '请输入有效的账号或昵称。')
  const validDate = value => typeof value === 'string' && (!value ||
    (/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value))
  if (!validDate(from) || !validDate(to) || (from && to && from > to)) {
    return apiError(res, 400, '请选择有效的日期范围。')
  }
  const midnight = day => Date.parse(`${day}T00:00:00+08:00`)
  const start = from ? new Date(midnight(from)).toISOString() : ''
  const end = to ? new Date(midnight(to) + 86_400_000).toISOString() : ''
  const keyword = user.trim().toLowerCase()
  const items = db.prepare(`SELECT u.id AS userId, u.name, u.username, card_key AS cardKey,
    COALESCE(c.title, '每日一牌 · ' || substr(card_key, 7)) AS title, ${messageFields}
    FROM card_messages JOIN users u ON u.id=user_id LEFT JOIN cards c ON c.id=card_key
    WHERE u.role='student' AND (instr(lower(u.username), ?) OR instr(lower(u.name), ?))
      AND sent_at >= ? AND (?='' OR sent_at < ?)
    ORDER BY replied_at IS NOT NULL, sent_at DESC, user_id, card_key LIMIT 31 OFFSET ?`)
    .all(keyword, keyword, start, end, end, offset)
  res.json({ items: items.slice(0, 30), hasMore: items.length > 30 })
})
api.put('/admin/messages/:id/:key', requireAdmin, audioBody, (req, res) => {
  if (!validDuration(Number(req.query.duration ?? 0))) return apiError(res, 400, '录音时长不能超过 3 分钟。')
  const { audio, mime, error } = readAudio(req)
  if (error) return apiError(res, 415, error)
  const owner = req.params.id
  const key = req.params.key
  const revision = tidy(req.query.revision)
  const entry = readMessage.get(owner, key)
  if (!entry || entry.revision !== revision) return apiError(res, 409, '学员已更新录音，请刷新后再回复。')
  const saved = saveRecording(req, res, () =>
    saveReply.run(owner, key, revision, entry.sentAt, audio, mime, new Date().toISOString()).changes)
  if (saved) res.json(readMessage.get(owner, key))
})

api.get('/admin/accounts', requireAdmin, (req, res) => {
  const status = req.query.status ?? 'pending'
  const offset = Number(req.query.offset ?? 0)
  if (!['pending', 'rejected'].includes(status) || !Number.isSafeInteger(offset) || offset < 0) {
    return apiError(res, 400, '审核状态或分页参数无效。')
  }
  const items = db.prepare(`SELECT id, username, name, wechat FROM users
    WHERE role='student' AND approval=? ORDER BY rowid LIMIT 31 OFFSET ?`).all(status, offset)
  res.json({ items: items.slice(0, 30), hasMore: items.length > 30 })
})
api.put('/admin/accounts/:id/approval', requireAdmin, (req, res) => {
  const status = req.body?.status
  if (!['approved', 'rejected'].includes(status)) return apiError(res, 400, '请选择通过或拒绝。')
  const result = db.prepare(`UPDATE users SET approval=? WHERE id=? AND role='student'
    AND (approval='pending' OR (approval='rejected' AND ?='approved'))`).run(status, req.params.id, status)
  if (!result.changes) return apiError(res, 409, '账号状态已变更，请刷新审核列表。')
  res.json({ status })
})

api.use(['/chapters', '/cards', '/lessons', '/source-images'], limitReads)
api.use('/lessons', requireLogin)
const imageDirectory = resolve(root, 'content', 'card-images')
api.get('/source-images/:filename', (req, res, next) => {
  const filename = req.params.filename.replace(/^laotan-/, 'bohe-')
  const match = /^bohe-(\d+-\d+)-\d+\.jpg$/.exec(filename)
  if (!match) return next()
  if (!req.user) {
    const cardId = `laotan-${match[1]}`
    if (!hasReference(req, cardId)) return apiError(res, 401, '请先查看对应卡片内容。')
    const card = db.prepare('SELECT reference FROM cards WHERE id=?').get(cardId)
    if (!card?.reference.includes(`(card-images/${filename})`)) return apiError(res, 404, '未找到教材图片。')
  }
  res.sendFile(filename, { root: imageDirectory, cacheControl: false })
})
api.use('/source-images', requireLogin, express.static(imageDirectory, {
  cacheControl: false, index: false, redirect: false, fallthrough: true,
}))
api.get('/chapters', (_req, res) => {
  const counts = new Map(db.prepare('SELECT chapter_id, COUNT(*) AS total FROM cards GROUP BY chapter_id').all()
    .map(row => [row.chapter_id, row.total]))
  res.json(catalog.map(chapter => ({ ...chapter, count: counts.get(chapter.id) || 0 })))
})
api.get('/cards', (req, res) => {
  const chapter = req.query.chapterId === undefined ? null : Number(req.query.chapterId)
  if (chapter !== null && !chapterIds.has(chapter)) return apiError(res, 400, '章节无效。')
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) return apiError(res, 400, '分页参数无效。')
  const search = tidy(req.query.q).toLowerCase().slice(0, 80)
  const cards = db.prepare(`SELECT ${cardSummary} FROM cards WHERE (? IS NULL OR chapter_id=?)
    ORDER BY chapter_id, source_start IS NULL, source_start, rowid`).all(chapter, chapter)
  const matches = search ? cards.filter(card => `${card.title} ${card.section} ${card.prompt}`.toLowerCase().includes(search)) : cards
  res.set('X-Total-Count', String(matches.length))
  res.json(matches.slice(offset, offset + 30).map(({ id, chapterId, lessonId, section, title }) =>
    ({ id, chapterId, lessonId, section, title })))
})
api.get('/cards/draw', limitGuestCards, (req, res) => {
  const chapter = req.query.chapterId === undefined ? null : Number(req.query.chapterId)
  if (chapter !== null && !chapterIds.has(chapter)) return apiError(res, 400, '章节无效。')
  const cards = db.prepare(`SELECT ${cardSummary} FROM cards WHERE (? IS NULL OR chapter_id=?)`).all(chapter, chapter)
  const candidates = cards.filter(card => card.id !== req.query.exclude)
  const pool = candidates.length ? candidates : cards
  if (!pool.length) return apiError(res, 404, '这个范围暂无卡片。')
  res.json(pool[randomInt(pool.length)])
})
api.get('/cards/:id', limitGuestCards, (req, res) => {
  const card = db.prepare(`SELECT ${cardSummary} FROM cards WHERE id=?`).get(req.params.id)
  if (!card) return apiError(res, 404, '未找到卡片。')
  res.json(card)
})
api.get('/cards/:id/reference', (req, res) => {
  const row = db.prepare(`SELECT points, reference, lesson_id AS lessonId,
    source_start AS start, source_end AS end FROM cards WHERE id=?`).get(req.params.id)
  if (!row) return apiError(res, 404, '未找到卡片。')
  if (!allowReference(req, res, req.params.id)) return
  res.json({ ...row, points: JSON.parse(row.points) })
})
api.get('/lessons/:id', (req, res) => {
  const lesson = lessons.find(item => item.id === req.params.id)
  if (!lesson) return apiError(res, 404, '未找到原文章节。')
  res.json(lesson)
})
function editableCard(id) {
  const row = db.prepare(`SELECT ${cardSummary}, points, reference FROM cards WHERE id=?`).get(id)
  if (!row) return null
  return { ...row, points: JSON.parse(row.points), revision: hashToken(JSON.stringify(row)) }
}
api.get('/admin/cards/:id', requireAdmin, (req, res) => {
  const card = editableCard(req.params.id)
  if (!card) return apiError(res, 404, '未找到卡片。')
  res.json(card)
})
function saveCard(req, res) {
  const { chapterId, points } = req.body ?? {}
  const title = tidy(req.body?.title)
  const section = tidy(req.body?.section)
  const prompt = tidy(req.body?.prompt)
  const reference = normalizeImageLinks(tidy(req.body?.reference))
  if (!chapterIds.has(chapterId) || !title || title.length > 80 || !section || section.length > 40 ||
      !prompt || prompt.length > 1000 || reference.length > 12000 || !Array.isArray(points) ||
      points.length > 10 || points.some(point => !tidy(point) || point.length > 120)) {
    return apiError(res, 400, '请填写有效的章节、课节、卡片标题和讲解任务。')
  }
  const id = req.params.id ?? randomUUID()
  const values = [chapterId, section, title, prompt, JSON.stringify(points.map(tidy)), reference]
  const summary = { id, chapterId, section, title, prompt }
  if (!req.params.id) {
    db.prepare('INSERT INTO cards VALUES (?,?,NULL,?,?,?,?,?,NULL,NULL)').run(id, ...values)
    return res.status(201).json(summary)
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = editableCard(id)
    if (!current) {
      db.exec('ROLLBACK')
      return apiError(res, 404, '未找到卡片。')
    }
    if (req.body.revision !== undefined && req.body.revision !== current.revision) {
      db.exec('ROLLBACK')
      return apiError(res, 409, '卡片已被修改，请重新打开编辑窗口查看最新内容。')
    }
    db.prepare(`UPDATE cards SET chapter_id=?, section=?, title=?, prompt=?, points=?, reference=?
      WHERE id=?`).run(...values, id)
    db.prepare('INSERT INTO edited_cards (card_id) VALUES (?) ON CONFLICT DO NOTHING').run(id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  res.json(summary)
}
api.post('/cards', requireAdmin, saveCard)
api.put('/cards/:id', requireAdmin, saveCard)

const recordingFields = `r.id, r.card_id AS cardId, c.title AS cardTitle, c.chapter_id AS chapterId,
  u.name AS studentName, u.username, r.duration, r.created_at AS createdAt,
  r.mastery, r.accuracy, r.clarity, r.transfer, r.feedback, r.reviewed_at AS reviewedAt`
const recordingsFrom = 'FROM current_recordings r JOIN cards c ON c.id=r.card_id JOIN users u ON u.id=r.user_id'
function listRecordings(req, res, admin) {
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) return apiError(res, 400, '分页参数无效。')
  const status = req.query.status ?? 'all'
  if (!['all', 'pending', 'reviewed'].includes(status)) return apiError(res, 400, '评阅状态无效。')
  const userId = admin ? null : req.user.id
  const where = `WHERE (? IS NULL OR r.user_id=?) AND (?='all' OR (?='pending' AND r.mastery IS NULL)
    OR (?='reviewed' AND r.mastery IS NOT NULL))`
  const params = [userId, userId, status, status, status]
  const total = db.prepare(`SELECT COUNT(*) AS total ${recordingsFrom} ${where}`).get(...params).total
  const items = db.prepare(`SELECT ${recordingFields}${admin ? ', u.wechat, u.id AS userId' : ''} ${recordingsFrom} ${where}
    ORDER BY r.created_at DESC, r.id DESC LIMIT 30 OFFSET ?`).all(...params, offset)
  res.json({ items, total })
}
api.get('/recordings', requireLogin, (req, res) => listRecordings(req, res, false))
api.get('/admin/recordings', requireAdmin, (req, res) => listRecordings(req, res, true))

api.post('/recordings', requireLogin, audioBody, (req, res) => {
  const duration = Number(req.query.duration ?? 0)
  const cardId = tidy(req.query.cardId)
  if (!validDuration(duration) || !cardId) {
    return apiError(res, 400, '录音时长上限为 3 分钟，请选择有效卡片。')
  }
  const { audio, mime, error } = readAudio(req)
  if (error) return apiError(res, 415, error)
  if (!db.prepare('SELECT 1 FROM cards WHERE id=?').get(cardId)) return apiError(res, 404, '未找到卡片。')
  const idempotencyKey = req.get('Idempotency-Key')
  if (idempotencyKey && !/^[a-zA-Z0-9_-]{16,80}$/.test(idempotencyKey)) return apiError(res, 400, '提交标识无效。')
  const id = idempotencyKey ? hashToken(`${req.user.id}:${idempotencyKey}`) : randomUUID()
  const createdAt = new Date().toISOString()
  const saved = saveRecording(req, res, () => {
    const result = db.prepare(`INSERT INTO recordings (id,user_id,card_id,audio,mime,duration,created_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(id, req.user.id, cardId, audio, mime, duration, createdAt)
    return result.changes
  })
  if (!saved) return
  const row = db.prepare('SELECT id, card_id AS cardId, created_at AS createdAt FROM recordings WHERE id=?').get(id)
  if (row.cardId !== cardId) return apiError(res, 409, '这段录音已用于另一张卡片。')
  res.status(201).json(row)
})
api.get('/recordings/:id/audio', requireLogin, (req, res) => {
  const row = db.prepare('SELECT user_id, audio, mime FROM current_recordings WHERE id=?').get(req.params.id)
  if (!row || (row.user_id !== req.user.id && req.user.role !== 'admin')) return apiError(res, 404, '未找到录音。')
  return sendAudio(req, res, row)
})
api.put('/admin/recordings/:id/review', requireAdmin, (req, res) => {
  const { mastery, accuracy, clarity, transfer } = req.body ?? {}
  const feedback = tidy(req.body?.feedback)
  if (!['understood', 'partial', 'retry'].includes(mastery) ||
      [accuracy, clarity, transfer].some(score => !Number.isInteger(score) || score < 1 || score > 5) ||
      !feedback || feedback.length > 2000) {
    return apiError(res, 400, '请选择掌握程度，为三个维度打分，并填写评语。')
  }
  const reviewedAt = new Date().toISOString()
  const result = db.prepare(`UPDATE recordings SET mastery=?, accuracy=?, clarity=?, transfer=?,
    feedback=?, reviewed_at=?, reviewer_id=? WHERE id IN (SELECT id FROM current_recordings WHERE id=?)`)
    .run(mastery, accuracy, clarity, transfer, feedback, reviewedAt, req.user.id, req.params.id)
  if (!result.changes) return apiError(res, 404, '未找到录音。')
  res.json({ mastery, accuracy, clarity, transfer, feedback, reviewedAt })
})
api.use((_req, res) => apiError(res, 404, '接口不存在。'))

if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve(root, 'dist')))
  app.get('/', (_req, res) => res.sendFile(resolve(root, 'dist/index.html')))
}
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.type === 'entity.too.large') return apiError(res, 413, '文件或内容过大。录音最大 20 MB。')
  if (error.status === 400) return apiError(res, 400, '请求格式不正确。')
  console.error(error)
  apiError(res, 500, '服务暂时无法处理此请求。')
})

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 4173)
const server = app.listen(port, host, () => {
  console.log(`费曼物理 http://${host}:${server.address().port}`)
  const credentials = resolve(directory, 'admin-login.txt')
  if (existsSync(credentials)) console.log(`初始管理员凭据：${credentials}`)
})
