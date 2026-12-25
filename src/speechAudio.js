const sampleRate = 16000
const bitrate = 24

export async function compactSpeech(original, seconds) {
  if (seconds && original.size <= seconds * bitrate * 125) return original
  if (!window.OfflineAudioContext) return original

  const context = new OfflineAudioContext(1, 1, sampleRate)
  const decoded = await context.decodeAudioData(await original.arrayBuffer())
  if (!decoded.length || decoded.duration > 181) return original
  const { Mp3Encoder } = await import('@breezystack/lamejs')
  const encoder = new Mp3Encoder(1, sampleRate, bitrate)
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index))
  const parts = []
  const samples = new Int16Array(sampleRate)
  for (let offset = 0; offset < decoded.length; offset += samples.length) {
    const length = Math.min(samples.length, decoded.length - offset)
    for (let index = 0; index < length; index++) {
      let value = 0
      for (const channel of channels) value += channel[offset + index]
      const mono = Math.max(-1, Math.min(1, value / channels.length))
      samples[index] = Math.round(mono * 32767)
    }
    parts.push(encoder.encodeBuffer(samples.subarray(0, length)))
    if (offset % (sampleRate * 5) === 0) await new Promise(resolve => setTimeout(resolve, 0))
  }
  parts.push(encoder.flush())
  const compressed = new Blob(parts, { type: 'audio/mpeg' })
  return compressed.size && compressed.size < original.size ? compressed : original
}
