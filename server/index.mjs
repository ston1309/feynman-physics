import express from 'express'
import helmet from 'helmet'
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { openStore, matchesPassword, passwordHash } from './db.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const envFile = resolve(root, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const directory = resolve(root, process.env.DATA_DIR || 'data')
const { db, catalog, lessons } = openStore(directory)
const dev = process.argv.includes('--dev')
const app = express()
const api = express.Router()
const ttl = 7 * 24 * 60 * 60 * 1000
const cookie = { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === '1', path: '/api/v1' }
const cardSummary = 'id, chapter_id AS chapterId, lesson_id AS lessonId, section, title, prompt'
const userFields = 'id, username, name, role'
const apiError = (res, status, message) => res.status(status).json({ message })
const hashToken = token => createHash('sha256').update(token).digest('hex')
const cookieName = 'feynman_session'
const passwordPattern = /^.{8,128}$/su
const chapterIds = new Set(catalog.map(chapter => chapter.id))

app.use(helmet({ contentSecurityPolicy: dev ? false : {
  directives: { upgradeInsecureRequests: null, mediaSrc: ["'self'", 'blob:'] },
} }))
app.use('/source-images', express.static(resolve(root, 'content', 'card-images'), {
  immutable: true, maxAge: '7d', index: false, redirect: false,
}))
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
    JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?`).get(req.sessionHash, Date.now())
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

api.get('/session', (req, res) => res.json({ user: req.user || null }))
api.post('/auth/register', limitAuth, (req, res) => {
  const username = tidy(req.body?.username).toLowerCase()
  const name = tidy(req.body?.name)
  const password = req.body?.password
  if (!/^[a-z0-9_]{3,24}$/.test(username) || !name || name.length > 24 ||
      typeof password !== 'string' || !passwordPattern.test(password)) {
    return apiError(res, 400, '账号须为 3–24 位字母、数字或下划线，昵称 1–24 字，密码 8–128 位。')
  }
  const user = { id: randomUUID(), username, name, role: 'student' }
  const result = db.prepare('INSERT INTO users VALUES (?,?,?,?,?) ON CONFLICT(username) DO NOTHING')
    .run(user.id, username, name, passwordHash(password), user.role)
  if (!result.changes) return apiError(res, 409, '这个账号已经被使用。')
  session(req, res, user)
})
const dummyPassword = passwordHash(randomBytes(24).toString('hex'))
api.post('/auth/login', limitAuth, (req, res) => {
  const username = tidy(req.body?.username).toLowerCase()
  const password = req.body?.password
  if (typeof password !== 'string' || !passwordPattern.test(password)) return apiError(res, 401, '账号或密码不正确。')
  const user = db.prepare(`SELECT ${userFields}, password FROM users WHERE username=?`).get(username)
  if (!matchesPassword(password, user?.password ?? dummyPassword) || !user) {
    return apiError(res, 401, '账号或密码不正确。')
  }
  delete user.password
  session(req, res, user)
})
api.post('/auth/logout', (req, res) => {
  if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessionHash)
  res.clearCookie(cookieName, cookie).status(204).end()
})

api.get('/chapters', (_req, res) => {
  const counts = new Map(db.prepare("SELECT chapter_id, COUNT(*) AS total FROM cards WHERE id NOT LIKE 'source-%' GROUP BY chapter_id").all()
    .map(row => [row.chapter_id, row.total]))
  res.json(catalog.map(chapter => ({ ...chapter, count: counts.get(chapter.id) || 0 })))
})
api.get('/cards', (req, res) => {
  const chapter = req.query.chapterId === undefined ? null : Number(req.query.chapterId)
  if (chapter !== null && !chapterIds.has(chapter)) return apiError(res, 400, '章节无效。')
  const cards = db.prepare(`SELECT ${cardSummary} FROM cards WHERE id NOT LIKE 'source-%' AND (? IS NULL OR chapter_id=?)
    ORDER BY chapter_id, source_start IS NULL, source_start, rowid`).all(chapter, chapter)
  const search = tidy(req.query.q).toLowerCase().slice(0, 80)
  res.json(search ? cards.filter(card => `${card.title} ${card.section} ${card.prompt}`.toLowerCase().includes(search)) : cards)
})
api.get('/cards/draw', (req, res) => {
  const chapter = req.query.chapterId === undefined ? null : Number(req.query.chapterId)
  if (chapter !== null && !chapterIds.has(chapter)) return apiError(res, 400, '章节无效。')
  const cards = db.prepare(`SELECT ${cardSummary} FROM cards WHERE id NOT LIKE 'source-%' AND (? IS NULL OR chapter_id=?)`).all(chapter, chapter)
  const candidates = cards.filter(card => card.id !== req.query.exclude)
  const pool = candidates.length ? candidates : cards
  if (!pool.length) return apiError(res, 404, '这个范围暂无卡片。')
  res.json(pool[randomInt(pool.length)])
})
api.get('/cards/:id', (req, res) => {
  const card = db.prepare(`SELECT ${cardSummary} FROM cards WHERE id=? AND id NOT LIKE 'source-%'`).get(req.params.id)
  if (!card) return apiError(res, 404, '未找到卡片。')
  res.json(card)
})
api.get('/cards/:id/reference', (req, res) => {
  const row = db.prepare(`SELECT points, reference, lesson_id AS lessonId,
    source_start AS start, source_end AS end FROM cards WHERE id=?`).get(req.params.id)
  if (!row) return apiError(res, 404, '未找到卡片。')
  res.json({ ...row, points: JSON.parse(row.points) })
})
api.get('/lessons/:id', (req, res) => {
  const lesson = lessons.find(item => item.id === req.params.id)
  if (!lesson) return apiError(res, 404, '未找到原文章节。')
  res.json(lesson)
})
api.post('/cards', requireAdmin, (req, res) => {
  const { chapterId, points } = req.body ?? {}
  const title = tidy(req.body?.title)
  const section = tidy(req.body?.section)
  const prompt = tidy(req.body?.prompt)
  const reference = tidy(req.body?.reference)
  if (!chapterIds.has(chapterId) || !title || title.length > 80 || !section || section.length > 40 ||
      !prompt || prompt.length > 1000 || reference.length > 12000 || !Array.isArray(points) ||
      points.length > 10 || points.some(point => !tidy(point) || point.length > 120)) {
    return apiError(res, 400, '请填写有效的章节、课节、卡片标题和讲解任务。')
  }
  const id = randomUUID()
  db.prepare('INSERT INTO cards VALUES (?,?,NULL,?,?,?,?,?,NULL,NULL)')
    .run(id, chapterId, section, title, prompt, JSON.stringify(points.map(tidy)), reference)
  res.status(201).json({ id, chapterId, section, title, prompt })
})

const recordingFields = `r.id, r.card_id AS cardId, c.title AS cardTitle, c.chapter_id AS chapterId,
  u.name AS studentName, u.username, r.duration, r.created_at AS createdAt,
  r.mastery, r.accuracy, r.clarity, r.transfer, r.feedback, r.reviewed_at AS reviewedAt`
const recordingsFrom = 'FROM recordings r JOIN cards c ON c.id=r.card_id JOIN users u ON u.id=r.user_id'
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
  const items = db.prepare(`SELECT ${recordingFields} ${recordingsFrom} ${where}
    ORDER BY r.created_at DESC, r.id DESC LIMIT 30 OFFSET ?`).all(...params, offset)
  res.json({ items, total })
}
api.get('/recordings', requireLogin, (req, res) => listRecordings(req, res, false))
api.get('/admin/recordings', requireAdmin, (req, res) => listRecordings(req, res, true))

const isMp4 = audio => audio.toString('ascii', 4, 8) === 'ftyp'
const mimeSignatures = {
  'audio/webm': audio => audio.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  'audio/mp4': isMp4,
  'audio/x-m4a': isMp4,
  'audio/ogg': audio => audio.toString('ascii', 0, 4) === 'OggS',
  'audio/wav': audio => audio.toString('ascii', 0, 4) === 'RIFF' && audio.toString('ascii', 8, 12) === 'WAVE',
  'audio/mpeg': audio => audio.toString('ascii', 0, 3) === 'ID3' || (audio[0] === 255 && (audio[1] & 224) === 224),
}
api.post('/recordings', requireLogin, express.raw({ type: 'audio/*', limit: '20mb' }), (req, res) => {
  const mime = (req.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
  const audio = req.body
  const duration = Number(req.query.duration ?? 0)
  const cardId = tidy(req.query.cardId)
  if (!Number.isInteger(duration) || duration < 0 || duration > 180 || !cardId) {
    return apiError(res, 400, '录音时长上限为 3 分钟，请选择有效卡片。')
  }
  if (!Object.hasOwn(mimeSignatures, mime) || !Buffer.isBuffer(audio) || audio.length < 16 || !mimeSignatures[mime](audio)) {
    return apiError(res, 415, '无法识别这段音频，请上传 WebM、M4A、OGG、WAV 或 MP3。')
  }
  if (!db.prepare("SELECT 1 FROM cards WHERE id=? AND id NOT LIKE 'source-%'").get(cardId)) return apiError(res, 404, '未找到卡片。')
  const idempotencyKey = req.get('Idempotency-Key')
  if (idempotencyKey && !/^[a-zA-Z0-9_-]{16,80}$/.test(idempotencyKey)) return apiError(res, 400, '提交标识无效。')
  const id = idempotencyKey ? hashToken(`${req.user.id}:${idempotencyKey}`) : randomUUID()
  const createdAt = new Date().toISOString()
  db.prepare(`INSERT INTO recordings (id,user_id,card_id,audio,mime,duration,created_at)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(id, req.user.id, cardId, audio, mime, duration, createdAt)
  const row = db.prepare('SELECT id, card_id AS cardId, created_at AS createdAt FROM recordings WHERE id=?').get(id)
  if (row.cardId !== cardId) return apiError(res, 409, '这段录音已用于另一张卡片。')
  res.status(201).json(row)
})
api.get('/recordings/:id/audio', requireLogin, (req, res) => {
  const row = db.prepare('SELECT user_id, audio, mime FROM recordings WHERE id=?').get(req.params.id)
  if (!row || (row.user_id !== req.user.id && req.user.role !== 'admin')) return apiError(res, 404, '未找到录音。')
  const audio = Buffer.from(row.audio)
  res.type(row.mime).set('Accept-Ranges', 'bytes')
  const range = req.get('Range')
  if (!range) return res.send(audio)
  const match = range.match(/^bytes=(\d*)-(\d*)$/)
  const start = match?.[1] ? Number(match[1]) : Math.max(0, audio.length - Number(match?.[2]))
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), audio.length - 1) : audio.length - 1
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || start > end) {
    return res.status(416).set('Content-Range', `bytes */${audio.length}`).end()
  }
  res.status(206).set('Content-Range', `bytes ${start}-${end}/${audio.length}`).send(audio.subarray(start, end + 1))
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
    feedback=?, reviewed_at=?, reviewer_id=? WHERE id=?`)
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
