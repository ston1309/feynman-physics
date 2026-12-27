<script setup>
import ChapterArt from './ChapterArt.vue'
import { computed, nextTick, onMounted, ref } from 'vue'
import CardSkin from './CardSkin.vue'
import { dailySkinIndex, detectivePortraits, useCardSkin } from './cardSkin'
import { Atom, CheckCircle2, Mic, Pencil, X } from 'lucide-vue-next'
import { api, chapterNumber } from './api'
import ReferencePane from './ReferencePane.vue'
import CardMessage from './CardMessage.vue'
import VoiceRecorder from './VoiceRecorder.vue'

const props = defineProps({ card: { type: Object, required: true }, user: { type: Object, default: null }, dailyDay: String })
const emit = defineEmits(['close', 'login', 'submitted', 'daily-saved', 'edit'])
const dialog = ref()
const recorder = ref()
const submitted = ref(false)
const { style: skinStyle } = useCardSkin()
const portraitIndex = computed(() => props.dailyDay
  ? dailySkinIndex(props.dailyDay, skinStyle.value)
  : (Number(props.card.chapterId || 1) - 1) % detectivePortraits.length)
onMounted(() => dialog.value.showModal())

async function save(blob, params, key) {
  if (props.dailyDay) {
    return api(`/daily-cards/${props.dailyDay}/audio?${params}`, { method: 'PUT', body: blob })
  }
  params.set('cardId', props.card.id)
  return api(`/recordings?${params}`, { method: 'POST', body: blob, headers: { 'Idempotency-Key': key } })
}
async function saved(entry) {
  if (props.dailyDay) emit('daily-saved', entry)
  submitted.value = true
  await nextTick()
  dialog.value?.querySelector('.success-panel button')?.focus()
}
function close() {
  const state = recorder.value?.state
  if (state === 'saving') return
  if (['recording', 'ready'].includes(state) && !window.confirm('关闭会舍弃本次尚未提交的录音。确定关闭吗？')) return
  dialog.value.close()
  emit('close')
}
</script>

<template>
  <dialog ref="dialog" class="dialog practice-dialog" aria-labelledby="practice-title" @cancel.prevent="close">
    <button type="button" class="icon-button practice-close" aria-label="关闭" @click="close"><X :size="22" /></button>
    <div class="practice-layout">
      <article class="question-card" :class="{ 'question-detective': skinStyle === 'detective' }">
        <div class="question-copy">
          <Atom class="question-emblem" :size="32" :stroke-width="1.1" aria-hidden="true" />
          <p class="question-series">{{ dailyDay ? card.section : `第${chapterNumber(card.chapterId)}章 · ${card.section}` }}</p>
          <h2 id="practice-title">{{ card.title }}</h2>
          <p class="practice-question">{{ card.prompt }}</p>
        </div>
        <CardSkin v-if="skinStyle === 'detective'" class="question-portrait" :style-name="skinStyle" :index="portraitIndex" />
        <ChapterArt v-else-if="!dailyDay" class="question-art" :chapter-id="card.chapterId" />
      </article>
      <div class="practice-work">
      <div v-if="submitted" class="success-panel">
        <CheckCircle2 :size="28" />
        <div><strong>{{ dailyDay ? '今日录音已保存' : '讲解已提交' }}</strong><p>{{ dailyDay ? '点学习日历上的日期即可回听。' : '管理员评阅后，你可以在「我的讲解」里查看反馈。' }}</p></div>
        <button type="button" class="button primary" @click="dailyDay ? close() : $emit('submitted')">{{ dailyDay ? '返回学习牌' : '查看我的讲解' }}</button>
      </div>
      <VoiceRecorder v-else ref="recorder" :authenticated="Boolean(user)" :daily-day="dailyDay" :save="save"
        @login="emit('login')" @saved="saved">
        <div class="record-title"><Mic :size="26" :stroke-width="1.6" /><h3>录音讲解</h3></div>
        <p class="record-guide">{{ dailyDay ? '试着说出一个概念、一个例子，或一个还没想通的问题。' : '用自己的话说清概念、原因和一个例子。' }}录音仅本人和管理员可听。</p>
      </VoiceRecorder>
      <ReferencePane v-if="!dailyDay" :key="user?.id" :card-id="card.id" :guest="!user" @login="emit('login')" />
      <CardMessage v-if="user?.role === 'student'" :key="user.id + ':' + submitted"
        :card-key="dailyDay ? 'daily:' + dailyDay : card.id" />
      <button v-if="!dailyDay && user?.role === 'admin' && recorder?.state === 'idle'" type="button"
        class="button secondary compact" @click="$emit('edit')">
        <Pencil :size="16" /> 编辑卡片
      </button>
      </div>
    </div>
  </dialog>
</template>
