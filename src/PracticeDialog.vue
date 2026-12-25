<script setup>
import ChapterArt from './ChapterArt.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Atom, CheckCircle2, Mic, Pencil, RefreshCw, Square, Upload, X } from 'lucide-vue-next'
import { api, chapterNumber, durationLabel } from './api'
import ReferencePane from './ReferencePane.vue'
import { compactSpeech } from './speechAudio'

const props = defineProps({ card: { type: Object, required: true }, user: { type: Object, default: null }, dailyDay: String })
const emit = defineEmits(['close', 'login', 'submitted', 'daily-saved', 'edit'])
const dialog = ref()
const fileInput = ref()
const state = ref('idle')
const elapsed = ref(0)
const url = ref('')
const error = ref('')
const canRecord = computed(() => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder))
const uploadLabel = computed(() => props.dailyDay ? '上传录音解惑' : '上传录音')
let stream, recorder, tick, start, blob, key
let chunks = []
let mounted = true

onMounted(() => dialog.value.showModal())
function releaseMic() {
  clearInterval(tick)
  stream?.getTracks().forEach(track => track.stop())
  stream = null
}
function resetClip() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
  error.value = ''
  blob = null
  key = null
  elapsed.value = 0
  state.value = 'idle'
}
onBeforeUnmount(() => {
  mounted = false
  if (recorder?.state === 'recording') recorder.stop()
  releaseMic()
  if (url.value) URL.revokeObjectURL(url.value)
})

function attachClip(file, duration) {
  blob = file
  elapsed.value = duration
  key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
  url.value = URL.createObjectURL(file)
  state.value = 'ready'
}
function stop() {
  if (recorder?.state !== 'recording') return
  elapsed.value = Math.min(180, Math.max(1, Math.round((Date.now() - start) / 1000)))
  recorder.stop()
  releaseMic()
}
async function record() {
  if (!props.user && !props.dailyDay) return emit('login')
  resetClip()
  state.value = 'requesting'
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
    if (!mounted) return releaseMic()
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
      .find(type => MediaRecorder.isTypeSupported(type))
    try {
      recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 20000 })
    } catch {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    }
    chunks = []
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    recorder.onstop = () => {
      if (!mounted || state.value !== 'recording') return
      if (!chunks.length) {
        resetClip()
        error.value = '没有录到声音，请重试。'
        return
      }
      attachClip(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }), elapsed.value)
    }
    recorder.onerror = () => {
      releaseMic()
      resetClip()
      error.value = '录音中断，请重试或上传音频文件。'
    }
    recorder.start(250)
    start = Date.now()
    state.value = 'recording'
    tick = setInterval(() => {
      elapsed.value = Math.min(180, Math.floor((Date.now() - start) / 1000))
      if (elapsed.value === 180) stop()
    }, 250)
  } catch {
    releaseMic()
    resetClip()
    error.value = '无法使用麦克风。请检查权限，或上传已有录音。'
  }
}
async function selectFile(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  resetClip()
  const extensions = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4',
    webm: 'audio/webm', wav: 'audio/wav', ogg: 'audio/ogg' }
  const type = extensions[file.name.split('.').at(-1).toLowerCase()]
  if (!type || file.size > 20 * 1024 * 1024) {
    error.value = '请选择不超过 20 MB 的 MP3、M4A、WebM、WAV 或 OGG 音频。'
    return
  }
  state.value = 'requesting'
  const audio = new Audio()
  const audioUrl = URL.createObjectURL(file)
  const duration = await new Promise(resolve => {
    const timeout = setTimeout(() => resolve(0), 3000)
    const done = value => { clearTimeout(timeout); resolve(value) }
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? Math.ceil(audio.duration) : 0)
    audio.onerror = () => done(-1)
    audio.src = audioUrl
  })
  URL.revokeObjectURL(audioUrl)
  if (!mounted) return
  if (duration < 0 || duration > 180) {
    resetClip()
    error.value = duration < 0 ? '当前浏览器无法播放此音频。' : '录音时长不能超过 3 分钟。'
    return
  }
  attachClip(new Blob([file], { type }), duration)
}

async function submit() {
  if (!props.user) return emit('login')
  state.value = 'saving'
  error.value = ''
  try {
    blob = await compactSpeech(blob, elapsed.value).catch(() => blob)
    if (!mounted) return
    const params = new URLSearchParams({ duration: String(elapsed.value) })
    if (props.dailyDay) {
      const saved = await api(`/daily-cards/${props.dailyDay}/audio?${params}`, { method: 'PUT', body: blob })
      emit('daily-saved', saved)
    } else {
      params.set('cardId', props.card.id)
      await api(`/recordings?${params}`, { method: 'POST', body: blob, headers: { 'Idempotency-Key': key } })
    }
    state.value = 'submitted'
    await nextTick()
    dialog.value?.querySelector('.success-panel button')?.focus()
  } catch (err) {
    state.value = 'ready'
    error.value = err.message
  }
}
function close() {
  if (state.value === 'saving') return
  if (['recording', 'ready'].includes(state.value) && !window.confirm('关闭会舍弃本次尚未提交的录音。确定关闭吗？')) return
  dialog.value.close()
  emit('close')
}
</script>

<template>
  <dialog ref="dialog" class="dialog practice-dialog" aria-labelledby="practice-title" @cancel.prevent="close">
    <button type="button" class="icon-button practice-close" aria-label="关闭" @click="close"><X :size="22" /></button>
    <div class="practice-layout">
      <article class="question-card">
        <div class="question-copy">
          <Atom class="question-emblem" :size="32" :stroke-width="1.1" aria-hidden="true" />
          <p class="question-series">{{ dailyDay ? card.section : `第${chapterNumber(card.chapterId)}章 · ${card.section}` }}</p>
          <h2 id="practice-title">{{ card.title }}</h2>
          <p class="practice-question">{{ card.prompt }}</p>
        </div>
        <ChapterArt v-if="!dailyDay" class="question-art" :chapter-id="card.chapterId" />
      </article>
      <div class="practice-work">
      <div v-if="state === 'submitted'" class="success-panel">
        <CheckCircle2 :size="28" />
        <div><strong>{{ dailyDay ? '今日录音已保存' : '讲解已提交' }}</strong><p>{{ dailyDay ? '点学习日历上的日期即可回听。' : '管理员评阅后，你可以在「我的讲解」里查看反馈。' }}</p></div>
        <button type="button" class="button primary" @click="dailyDay ? close() : $emit('submitted')">{{ dailyDay ? '返回学习牌' : '查看我的讲解' }}</button>
      </div>
      <div v-else class="recorder">
        <div class="record-title"><Mic :size="26" :stroke-width="1.6" /><h3>录音讲解</h3></div>
        <p class="record-guide">{{ dailyDay ? '试着说出一个概念、一个例子，或一个还没想通的问题。' : '用自己的话说清概念、原因和一个例子。' }}录音仅本人和管理员可听。</p>
        <div v-if="state === 'recording'" class="record-actions">
          <span class="recording-time"><i></i>{{ durationLabel(elapsed) }} / 03:00</span>
          <button type="button" class="button primary" @click="stop"><Square :size="16" /> 结束录音</button>
        </div>
        <template v-else-if="state === 'ready' || state === 'saving'">
          <audio :src="url" controls preload="metadata"></audio>
          <div class="record-actions">
            <button type="button" class="button secondary" :disabled="state === 'saving'" @click="resetClip"><RefreshCw :size="16" /> 重新录制</button>
            <button type="button" class="button primary" :disabled="state === 'saving'" @click="submit">{{ state === 'saving' ? '正在提交…' : dailyDay ? (user ? '保存录音' : uploadLabel) : '提交讲解' }}</button>
          </div>
        </template>
        <p v-else-if="state === 'requesting'" class="muted" role="status">正在准备音频…</p>
        <div v-else class="record-actions">
          <button v-if="canRecord" type="button" class="button primary" @click="record"><Mic :size="17" /> 开始录音</button>
          <button type="button" class="button secondary" @click="user ? fileInput.click() : $emit('login')"><Upload :size="16" /> {{ uploadLabel }}</button>
          <span class="muted">最长 3 分钟</span>
        </div>
        <input ref="fileInput" type="file" accept="audio/*,.m4a,.webm,.mp4" hidden @change="selectFile" />
        <p v-if="!canRecord" class="muted">当前页面无法直接访问麦克风，可以上传已录制的音频。</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </div>
      <ReferencePane v-if="!dailyDay" :card-id="card.id" />
      <button v-if="!dailyDay && user?.role === 'admin' && state === 'idle'" type="button"
        class="button secondary compact" @click="$emit('edit')">
        <Pencil :size="16" /> 编辑卡片
      </button>
      </div>
    </div>
  </dialog>
</template>
