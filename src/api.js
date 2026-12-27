export const base = '/api/v1'

export async function api(path, { method = 'GET', body, headers = {}, includeTotal = false } = {}) {
  const binary = body instanceof Blob
  if (body !== undefined) headers['Content-Type'] = binary ? body.type : 'application/json'
  const response = await fetch(base + path, {
    method, headers, body: binary || body === undefined ? body : JSON.stringify(body),
  })
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.message || '请求失败，请稍后重试。')
  return includeTotal ? { items: data, total: Number(response.headers.get('X-Total-Count')) } : data
}

export const chapterNumber = id => '一二三四五六'[id - 1] ?? id
export const durationLabel = value => value ? `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}` : '00:00'
export const dateLabel = (value, timeZone) => new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone,
}).format(new Date(value))
