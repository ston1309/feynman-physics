import express from 'express'

const isMp4 = audio => audio.toString('ascii', 4, 8) === 'ftyp'
const mimeSignatures = {
  'audio/webm': audio => audio.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  'audio/mp4': isMp4,
  'audio/x-m4a': isMp4,
  'audio/ogg': audio => audio.toString('ascii', 0, 4) === 'OggS',
  'audio/wav': audio => audio.toString('ascii', 0, 4) === 'RIFF' && audio.toString('ascii', 8, 12) === 'WAVE',
  'audio/mpeg': audio => audio.toString('ascii', 0, 3) === 'ID3' || (audio[0] === 255 && (audio[1] & 224) === 224),
}

export const audioBody = express.raw({ type: 'audio/*', limit: '20mb' })
export const validDuration = duration => Number.isInteger(duration) && duration >= 0 && duration <= 180

export function readAudio(req) {
  const mime = (req.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
  const audio = req.body
  if (!Object.hasOwn(mimeSignatures, mime) || !Buffer.isBuffer(audio) || audio.length < 16 || !mimeSignatures[mime](audio)) return { error: '无法识别这段音频，请上传 WebM、M4A、OGG、WAV 或 MP3。' }
  return { audio, mime }
}

export function sendAudio(req, res, row) {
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
}
