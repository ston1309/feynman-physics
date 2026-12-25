import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { dailyToday, shiftMonth } from '../shared/daily-dates.js'

function waveFixture() {
  const rate = 8000
  const length = rate * 2
  const wave = Buffer.alloc(44 + length)
  wave.write('RIFF', 0)
  wave.writeUInt32LE(36 + length, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(rate, 24)
  wave.writeUInt32LE(rate * 2, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(length, 40)
  for (let i = 0; i < rate; i++) wave.writeInt16LE(Math.round(500 * Math.sin(i * 2 * Math.PI * 440 / rate)), 44 + i * 2)
  return wave
}

test('students submit private audio and receive a persistent admin review', { timeout: 20000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'feynman-test-'))
  const password = randomBytes(18).toString('hex')
  let processHandle
  async function stop() {
    if (!processHandle || processHandle.exitCode !== null) return
    const stopped = once(processHandle, 'exit')
    processHandle.kill()
    await stopped
  }
  t.after(async () => {
    await stop()
    await rm(directory, { recursive: true, force: true })
  })

  async function start() {
    processHandle = spawn(process.execPath, ['server/index.mjs'], {
      env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: directory, ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: password, TRUST_PROXY: '' },
    })
    processHandle.stderr.resume()
    return new Promise((resolve, reject) => {
      let output = ''
      processHandle.stdout.on('data', data => {
        output += data.toString()
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+/)
        if (match) resolve(match[0])
      })
      processHandle.once('error', reject)
      processHandle.once('exit', code => reject(new Error(`Test server exited with code ${code}`)))
    })
  }
  let origin = await start()
  const request = (path, { token, body, method = 'GET', headers } = {}) => {
    const binary = Buffer.isBuffer(body)
    return fetch(origin + '/api/v1' + path, {
      method, headers: { ...(body ? { 'Content-Type': binary ? 'audio/wav' : 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: binary || body === undefined ? body : JSON.stringify(body),
    })
  }
  const json = async (path, options, status = 200) => {
    const response = await request(path, options)
    assert.equal(response.status, status)
    return response.json()
  }
  const authenticate = (action, username, extra = {}, status = 200) => json(`/auth/${action}`, {
    method: 'POST', body: { username, password, client: 'native', ...extra },
  }, status)
  const { token: admin } = await authenticate('login', 'admin')
  const application = await authenticate('register', 'student_one', { name: '同学一', role: 'admin', wechat: ' wx_test01 ' }, 201)
  assert.deepEqual(application, { status: 'pending' })
  await authenticate('login', 'student_one', {}, 403)
  await json('/auth/register', { method: 'POST', body: { username: 'invalid_wx', name: '测试', password, wechat: 'wx test' } }, 400)
  const webRegistration = await request('/auth/register', {
    method: 'POST', body: { username: 'student_two', name: '同学二', password },
  })
  assert.equal(webRegistration.status, 201)
  assert.equal(webRegistration.headers.get('set-cookie'), null)
  const pending = await json('/admin/accounts', { token: admin })
  assert.equal(pending.items.length, 2)
  const [first, second] = pending.items
  assert.equal(first.wechat, 'wx_test01')
  assert.equal(first.password, undefined)
  const reviewAccount = (account, status, token = admin, expected = 200) =>
    json(`/admin/accounts/${account.id}/approval`, { token, method: 'PUT', body: { status } }, expected)
  await reviewAccount(first, 'approved')
  const { token: student, user } = await authenticate('login', 'student_one')
  assert.equal(user.role, 'student')
  assert.equal(user.wechat, undefined)
  await json('/admin/accounts', { token: student }, 403)
  await reviewAccount(second, 'approved', student, 403)
  await reviewAccount(second, 'rejected')
  await authenticate('login', 'student_two', {}, 403)
  assert.equal((await json('/admin/accounts?status=rejected', { token: admin })).items[0].id, second.id)
  await reviewAccount(second, 'approved')
  await reviewAccount(second, 'rejected', admin, 409)
  const { token: other } = await authenticate('login', 'student_two')
  const today = dailyToday()
  const audio = waveFixture()
  const dailyRoute = `/daily-cards/${today}/audio`
  const saveDaily = { token: student, method: 'PUT', body: audio }
  await json('/daily-cards', {}, 401)
  await json('/admin/daily-cards/calendar', { token: other }, 403)
  await json(`/admin/daily-cards?day=${today}`, { token: other }, 403)
  await json('/daily-cards?month=2026-99', { token: student }, 400)
  await json('/daily-cards/2000-01-01/audio', saveDaily, 409)
  await json(`${dailyRoute}?duration=181`, saveDaily, 400)
  await json(dailyRoute, { ...saveDaily, body: Buffer.alloc(32) }, 415)
  const firstDaily = await json(`${dailyRoute}?duration=1`, saveDaily)
  assert.equal(firstDaily.duration, 1)
  assert.deepEqual(await json(`${dailyRoute}?duration=1`, saveDaily), firstDaily)
  const revisedDaily = Buffer.from(audio)
  revisedDaily.writeInt16LE(100, 44)
  await json(`${dailyRoute}?duration=1`, { ...saveDaily, body: revisedDaily })
  const personalDaily = await json('/daily-cards', { token: student })
  assert.equal(personalDaily.entries.length, 1)
  assert.equal(personalDaily.entries[0].duration, 1)
  assert.deepEqual(Buffer.from(await (await request(dailyRoute, { token: student })).arrayBuffer()), revisedDaily)
  assert.equal((await request(dailyRoute)).status, 401)
  assert.equal((await request(dailyRoute, { token: other })).status, 404)
  assert.deepEqual((await json('/daily-cards', { token: other })).entries, [])
  assert.deepEqual((await json(`/daily-cards?month=${shiftMonth(today.slice(0, 7), -1)}`, { token: student })).entries, [])
  assert.deepEqual((await json('/admin/daily-cards/calendar', { token: admin })).entries, [{ day: today, count: 1 }])
  const adminDaily = await json(`/admin/daily-cards?day=${today}`, { token: admin })
  assert.equal(adminDaily.items[0].name, '同学一')
  assert.equal(adminDaily.items[0].wechat, 'wx_test01')
  const dailyAdminAudio = `/admin/daily-cards/${today}/audio/${adminDaily.items[0].userId}`
  assert.equal((await request(dailyAdminAudio, { token: other })).status, 403)
  const dailyRange = await request(dailyAdminAudio, { token: admin, headers: { Range: 'bytes=40-49' } })
  assert.equal(dailyRange.status, 206)
  assert.deepEqual(Buffer.from(await dailyRange.arrayBuffer()), revisedDaily.subarray(40, 50))
  assert.equal(adminDaily.hasMore, false)
  await json('/admin/daily-cards?day=2026-02-30', { token: admin }, 400)
  assert.equal((await request('/admin/recordings', { token: student })).status, 403)
  for (const path of ['/chapters', '/cards', '/cards/draw', '/cards/laotan-01-01',
    '/cards/laotan-01-01/reference', '/lessons/test', '/source-images/laotan-01-01-1.jpg']) {
    await json(path, {}, 401)
  }
  assert.equal((await fetch(origin + '/source-images/laotan-01-01-1.jpg')).status, 404)
  const chapters = await json('/chapters', { token: student })
  assert.equal(chapters.length, 44)
  assert.equal(chapters.reduce((total, item) => total + item.count, 0), 247)
  const list = await request('/cards', { token: student })
  assert.equal(list.headers.get('X-Total-Count'), '247')
  assert.match(list.headers.get('X-Robots-Tag'), /noindex/)
  const firstPage = await list.json()
  assert.equal(firstPage.length, 30)
  assert.equal(firstPage[0].prompt, undefined)
  const secondPage = await json('/cards?offset=30', { token: student })
  assert.equal(secondPage.length, 30)
  assert.notEqual(secondPage[0].id, firstPage[0].id)
  const card = await json('/cards/draw?chapterId=1', { token: student })
  assert.equal(card.chapterId, 1)
  assert.notEqual((await json(`/cards/draw?chapterId=1&exclude=${card.id}`, { token: student })).id, card.id)
  const reference = await json('/cards/laotan-01-01/reference', { token: student })
  assert.match(reference.reference, /card-images\/laotan-01-01-1\.jpg/)
  const image = await request('/source-images/laotan-01-01-1.jpg', { token: student })
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('Cache-Control'), 'no-store')
  const add = { chapterId: 1, section: '声音是什么', title: '测试知识卡', prompt: '解释音叉怎样发声。', points: ['振动'] }
  await json('/cards', { token: student, method: 'POST', body: add }, 403)
  const custom = await json('/cards', { token: admin, method: 'POST', body: add }, 201)
  assert.equal((await json('/cards?q=测试知识卡', { token: student }))[0].id, custom.id)
  const editPath = '/cards/laotan-01-01'
  await json('/admin' + editPath, { token: student }, 403)
  const original = await json('/admin' + editPath, { token: admin })
  const changed = { ...original, title: '修订后的测量卡', points: ['读数'], reference: original.reference + '\n\n注意单位。' }
  const edit = { token: admin, method: 'PUT', body: changed }
  await json(editPath, { ...edit, token: student }, 403)
  await json(editPath, { ...edit, body: { ...changed, title: '' } }, 400)
  await json('/cards/missing', edit, 404)
  assert.equal((await json(editPath, edit)).id, original.id)
  await json(editPath, edit, 409)

  const upload = { token: student, method: 'POST', body: audio, headers: { 'Idempotency-Key': randomUUID() } }
  const route = `/recordings?cardId=${card.id}&duration=1`
  const record = await json(route, upload, 201)
  assert.equal((await json(route, upload, 201)).id, record.id)
  assert.equal((await json('/recordings', { token: student })).total, 1)
  assert.equal((await json('/recordings', { token: other })).total, 0)
  const audioRoute = `/recordings/${record.id}/audio`
  assert.equal((await request(audioRoute)).status, 401)
  assert.equal((await request(audioRoute, { token: other })).status, 404)
  const range = await request(audioRoute, { token: admin, headers: { Range: 'bytes=0-43' } })
  assert.equal(range.status, 206)
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), audio.subarray(0, 44))
  const review = { mastery: 'partial', accuracy: 4, clarity: 5, transfer: 2, feedback: '请再用一个生活例子说明。' }
  await json(`/admin/recordings/${record.id}/review`, { token: admin, method: 'PUT', body: review })

  await stop()
  const historyDay = `${shiftMonth(today.slice(0, 7), -1)}-15`
  const fixture = new DatabaseSync(join(directory, 'physics.sqlite'))
  fixture.prepare(`INSERT INTO daily_cards (user_id, day, content, updated_at)
    SELECT id, ?, ?, ? FROM users WHERE username='student_one'`)
    .run(historyDay, '以前学习了光的反射。', `${historyDay}T04:00:00.000Z`)
  fixture.close()
  origin = await start()
  assert.equal((await json(editPath, { token: student })).title, changed.title)
  const editedReference = await json(editPath + '/reference', { token: student })
  assert.equal(editedReference.reference, changed.reference)
  assert.deepEqual(editedReference.points, changed.points)
  assert.equal((await json('/daily-cards', { token: student })).entries[0].duration, 1)
  assert.deepEqual(Buffer.from(await (await request(dailyRoute, { token: student })).arrayBuffer()), revisedDaily)
  assert.equal((await json(`/daily-cards?month=${historyDay.slice(0, 7)}`, { token: student })).entries[0].day, historyDay)
  assert.equal((await json(`/admin/daily-cards?day=${historyDay}`, { token: admin })).items[0].content, '以前学习了光的反射。')
  const result = await json('/recordings?status=reviewed', { token: student })
  assert.equal(result.items[0].feedback, review.feedback)
  assert.equal(result.items[0].mastery, 'partial')
  assert.equal(result.items[0].wechat, undefined)
  assert.equal((await json('/admin/recordings', { token: admin })).items[0].wechat, 'wx_test01')
  assert.equal((await json('/admin/recordings?status=pending', { token: admin })).total, 0)
  assert.equal((await json('/cards?q=测试知识卡', { token: student }))[0].id, custom.id)
  const blockedRegistration = await request('/auth/register', {
    method: 'POST', body: { username: 'student_three', name: '同学三', password },
  })
  assert.equal(blockedRegistration.status, 429)
  assert.ok(Number(blockedRegistration.headers.get('Retry-After')) > 0)

  const anotherUpload = { token: other, method: 'POST', body: audio }
  await json(route, anotherUpload, 201)
  await json(route, anotherUpload, 201)
  const competing = await Promise.all([request(route, anotherUpload), request(route, anotherUpload)])
  assert.deepEqual(competing.map(response => response.status).sort(), [201, 429])
  assert.equal((await json('/recordings', { token: other })).total, 3)
  const refused = await request(route, { ...anotherUpload, headers: { 'X-Forwarded-For': '192.0.2.8' } })
  assert.equal(refused.status, 429)
  assert.ok(Number(refused.headers.get('Retry-After')) > 0)
  await json(dailyRoute, saveDaily, 429)
  await json(dailyRoute, { ...saveDaily, token: other }, 429)
  assert.deepEqual((await json('/daily-cards', { token: other })).entries, [])
  assert.deepEqual(Buffer.from(await (await request(dailyRoute, { token: student })).arrayBuffer()), revisedDaily)
  assert.equal((await json(route, upload, 201)).id, record.id)
  await json(`${dailyRoute}?duration=1`, { ...saveDaily, body: revisedDaily })

  const quota = new DatabaseSync(join(directory, 'physics.sqlite'))
  assert.equal(quota.prepare("SELECT expires FROM ip_limits WHERE kind='audio'").get().expires,
    Date.parse(`${today}T00:00:00+08:00`) + 86_400_000)
  quota.exec("UPDATE ip_limits SET expires=0 WHERE kind='audio'")
  quota.close()
  await json(route, anotherUpload, 201)
  for (let index = 0; index < 45; index++) await json('/cards?chapterId=1', { token: other })
  await json('/cards/draw', { token: other }, 429)
  assert.equal((await request('/source-images/laotan-01-01-1.jpg', { token: other })).status, 429)
  assert.equal((await request('/cards/draw', { token: student })).status, 200)
})
