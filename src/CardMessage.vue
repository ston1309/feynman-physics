<script setup>
import { computed, onMounted, ref } from 'vue'
import { api, base, dateLabel } from './api'
import VoiceRecorder from './VoiceRecorder.vue'

const props = defineProps({ cardKey: { type: String, required: true }, userId: String, initial: Object })
const emit = defineEmits(['updated'])
const path = (props.userId ? '/admin/messages/' + encodeURIComponent(props.userId) : '/messages')
  + '/' + encodeURIComponent(props.cardKey)
const entry = ref(props.initial ?? null)
const recorder = ref()
const state = computed(() => recorder.value?.state)
defineExpose({ state })
const hasReply = computed(() => Boolean(entry.value?.repliedAt))
const audioUrl = part => `${base}${path}/${part}?revision=${entry.value.revision}&v=${entry.value.repliedAt || ''}`
const busy = ref(false)
const error = ref('')
const editing = ref(false)
const loaded = ref(Boolean(props.initial))

async function refresh() {
  busy.value = true
  error.value = ''
  try {
    entry.value = await api(path)
    if (entry.value) emit('updated', entry.value)
    loaded.value = true
    editing.value = false
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
onMounted(() => { if (!loaded.value) refresh() })

function send(blob, params) {
  params.set('revision', entry.value.revision)
  return api(`${path}?${params}`, { method: 'PUT', body: blob })
}
function saved(result) {
  entry.value = result
  emit('updated', result)
  editing.value = false
}
function messageUrl() {
  if (entry.value.source === 'recording') return `${base}/recordings/${entry.value.revision}/audio`
  if (entry.value.source === 'daily') return `${base}/admin/daily-cards/${props.cardKey.slice(6)}/audio/${props.userId}?v=${entry.value.revision}`
  return audioUrl('message')
}
</script>

<template>
  <section v-if="entry || error" class="card-message" aria-label="星语">
    <div class="records-toolbar">
      <strong v-if="userId && initial">学员录音</strong>
      <strong v-else-if="userId">星语</strong>
      <strong v-else-if="entry">{{ hasReply ? '谛听星语' : '静候星语' }}</strong>
      <button type="button" class="text-button" :disabled="busy || editing" @click="refresh">刷新</button>
    </div>
    <div v-if="entry && (userId || hasReply)" class="message-copy">
      <template v-if="userId && initial">
        <audio v-if="entry.hasAudio" :src="messageUrl()" controls preload="none" aria-label="播放学员录音"></audio>
        <p v-else>{{ entry.message }}</p>
      </template>
      <div v-if="hasReply" class="message-reply">
        <strong v-if="userId && initial">星语 </strong><small class="muted">{{ dateLabel(entry.repliedAt, 'Asia/Shanghai') }}</small>
        <audio v-if="entry.hasReplyAudio" :src="audioUrl('reply')" controls preload="none" aria-label="谛听星语"></audio>
        <p v-else>{{ entry.reply }}</p>
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template v-if="userId && entry">
      <button v-if="!editing" type="button" class="button secondary compact" :disabled="busy"
        @click="editing = true">{{ hasReply ? '重新回复' : '语音回复' }}</button>
      <template v-else>
        <p v-if="hasReply" class="muted">发送后将替换之前的回复。</p>
        <VoiceRecorder ref="recorder" authenticated :save="send" submit-label="发送回复" @saved="saved" />
        <button type="button" class="text-button" :disabled="state === 'saving'" @click="editing = false">取消</button>
      </template>
    </template>
  </section>
</template>

<style scoped>
.card-message { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--rule); text-align: left; }
.message-copy { margin-bottom: 12px; }
.message-copy p { white-space: pre-wrap; overflow-wrap: anywhere; }
.message-reply { padding: 12px; margin-top: 12px; border-left: 2px solid var(--metal); background: var(--ground); }
.message-reply strong { color: var(--gold); }
</style>
