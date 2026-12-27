<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { Mic } from 'lucide-vue-next'
import { api, base, durationLabel } from './api'
import DailyCalendar from './DailyCalendar.vue'
import MeteorBackdrop from './MeteorBackdrop.vue'
import PracticeDialog from './PracticeDialog.vue'
import CardMessage from './CardMessage.vue'
import TwinklingStars from './TwinklingStars.vue'
import ZodiacWheel from './ZodiacWheel.vue'
import { useVisibleMotion } from './useVisibleMotion'
import CardSkin from './CardSkin.vue'
import { dailySkinIndex, useCardSkin } from './cardSkin'
import { dailyToday } from '../shared/daily-dates.js'

const props = defineProps({ user: Object })
const emit = defineEmits(['login'])
const today = ref(dailyToday())
const month = ref(today.value.slice(0, 7))
const selected = ref(today.value)
const { style: skinStyle } = useCardSkin()
const skinIndex = computed(() => dailySkinIndex(selected.value, skinStyle.value))
const entries = ref([])
const loading = ref(Boolean(props.user))
const loadError = ref('')
const status = ref('')
const flipped = ref(false)
const recordingDay = ref(null)
const reopen = ref(null)
const stage = ref(null)
const face = ref(null)
const sky = ref(null)
const cardVisible = useVisibleMotion(stage, 0.25)
const skyVisible = useVisibleMotion(sky)
const stars = [
  [5, 9], [12, 5], [27, 12], [32, 4], [37, 15], [58, 6], [67, 11], [81, 4], [93, 8],
  [9, 20], [17, 16], [23, 24], [33, 28], [43, 21], [59, 26], [73, 19], [87, 24], [97, 17],
  [4, 35], [14, 37], [20, 31], [30, 42], [39, 34], [62, 38], [68, 32], [79, 39], [92, 34],
  [8, 47], [18, 51], [27, 46], [36, 53], [45, 47], [56, 50], [66, 47], [77, 53], [86, 44], [96, 51],
  [4, 63], [13, 58], [22, 65], [34, 60], [59, 64], [69, 59], [82, 64], [91, 58],
  [10, 76], [24, 73], [33, 79], [63, 76], [76, 72], [88, 79], [96, 71],
]
const ownEntry = computed(() => entries.value.find(entry => entry.day === selected.value))
const isToday = computed(() => selected.value === today.value)
const recorded = computed(() => entries.value.map(entry => entry.day))
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' })
const label = day => dateFormat.format(new Date(`${day}T00:00:00Z`))
const recordingCard = computed(() => ({
  section: recordingDay.value ? label(recordingDay.value) : '',
  title: '今日学习牌',
  prompt: '合上书本，回忆一下。用自己的话说说今天学到了什么，哪里不清楚。',
}))
let request = 0

async function loadMonth() {
  const version = ++request
  entries.value = []
  loadError.value = ''
  loading.value = Boolean(props.user)
  if (!props.user) return
  try {
    const result = await api(`/daily-cards?month=${month.value}`)
    if (version === request) entries.value = result.entries
  } catch (error) {
    if (version === request) loadError.value = error.message
  } finally {
    if (version === request) loading.value = false
  }
}
watch([month, () => props.user?.id], loadMonth, { immediate: true })
watch(() => props.user?.id, (id, previousId) => {
  if (!previousId || id === previousId) return
  recordingDay.value = null
  selectDay(today.value)
})

function selectDay(day) {
  status.value = ''
  flipped.value = false
  month.value = day.slice(0, 7)
  selected.value = day
}
async function selectFromCalendar(day) {
  selectDay(day)
  await nextTick()
  stage.value?.focus({ preventScroll: true })
  stage.value?.scrollIntoView({ block: 'start' })
}
function selectMonth(next) {
  selectDay(next === today.value.slice(0, 7) ? today.value : `${next}-01`)
}
function refreshToday() {
  const next = dailyToday()
  if (today.value === next) return
  const wasToday = isToday.value
  today.value = next
  if (wasToday && !recordingDay.value) selectDay(next)
}
let timer
onMounted(() => {
  timer = window.setInterval(refreshToday, 15_000)
  window.addEventListener('focus', refreshToday)
})
onUnmounted(() => {
  ++request
  window.clearInterval(timer)
  window.removeEventListener('focus', refreshToday)
})

async function flipCard() {
  if (!ownEntry.value) return openRecorder()
  flipped.value = true
  await nextTick()
  face.value?.focus({ preventScroll: true })
}
function openRecorder() {
  if (!isToday.value) return
  recordingDay.value = selected.value
  status.value = ''
}
async function closeRecorder() {
  const day = recordingDay.value
  recordingDay.value = null
  refreshToday()
  if (day !== today.value && selected.value === day) selectDay(today.value)
  await nextTick()
  reopen.value?.focus()
}
function recordingSaved(entry) {
  entries.value = [...entries.value.filter(item => item.day !== entry.day), entry]
  status.value = '今日录音已保存。'
  flipped.value = false
}
</script>

<template>
  <section class="daily-page" aria-labelledby="daily-title">
    <div ref="sky" class="daily-sky" aria-hidden="true">
      <ZodiacWheel />
      <TwinklingStars :active="skyVisible" :positions="stars" />
      <MeteorBackdrop />
    </div>
    <header class="daily-heading">
      <h1 id="daily-title">每日一牌</h1>
      <time :datetime="today">{{ label(today) }}</time>
      <p>合上书本，说说今天学习了什么...</p>
    </header>
    <div class="daily-layout">
      <section ref="stage" class="daily-stage" :class="{ 'is-lit': cardVisible && !recordingDay }" aria-label="学习牌" tabindex="-1">
        <p v-if="loading" class="loading" role="status">正在读取学习牌…</p>
        <div v-else-if="loadError" class="daily-message">
          <p class="error" role="alert">{{ loadError }}</p>
          <button type="button" class="button secondary" @click="loadMonth">重试</button>
        </div>
        <div v-else-if="ownEntry && (!isToday || flipped)" class="daily-entry">
          <article ref="face" class="daily-face" tabindex="-1" aria-labelledby="daily-face-title" :class="{ 'daily-face-detective': skinStyle === 'detective' }">
            <CardSkin v-if="skinStyle === 'detective'" :style-name="skinStyle" :index="skinIndex" />
            <time :datetime="ownEntry.day">{{ label(ownEntry.day) }}</time>
            <h2 id="daily-face-title">{{ isToday ? '今日学习牌' : '学习回顾' }}</h2>
            <div v-if="ownEntry.duration !== null" class="daily-playback">
              <Mic :size="28" :stroke-width="1.4" aria-hidden="true" />
              <span v-if="ownEntry.duration">{{ durationLabel(ownEntry.duration) }}</span>
              <audio :key="ownEntry.updatedAt" :src="`${base}/daily-cards/${ownEntry.day}/audio`" controls preload="metadata" aria-label="播放这一天的学习录音"></audio>
            </div>
            <p v-if="ownEntry.content" class="daily-written" tabindex="0">{{ ownEntry.content }}</p>
          </article>
          <button v-if="isToday" ref="reopen" type="button" class="button secondary" @click="openRecorder"><Mic :size="17" /> {{ ownEntry.duration !== null ? '重录今日学习牌' : '录制今日学习牌' }}</button>
          <CardMessage v-if="user?.role === 'student'" :key="ownEntry.day" :card-key="'daily:' + ownEntry.day" />
        </div>
        <div v-else-if="isToday" class="daily-entry">
          <button class="daily-card-back" type="button" aria-label="翻开牌背" @click="flipCard"><CardSkin :style-name="skinStyle" :index="skinStyle === 'detective' ? skinIndex : null" /></button>
          <button ref="reopen" class="button primary daily-open" type="button" @click="flipCard">{{ ownEntry ? '翻开今日学习牌' : '翻开今日空白牌' }}</button>
          <p v-if="!user" class="muted">可以先录音，上传时再登录或注册。</p>
        </div>
        <div v-else class="daily-message">
          <time :datetime="selected">{{ label(selected) }}</time>
          <p>{{ user ? '这一天没有学习记录。' : '登录后可以回听自己的学习牌。' }}</p>
          <button type="button" class="button secondary" @click="selectDay(today)">回到今天</button>
        </div>
        <p v-if="status" class="daily-status" role="status">{{ status }}</p>
      </section>
      <DailyCalendar :month="month" :today="today" :selected="selected" :recorded="recorded" :loading="loading"
        @month="selectMonth" @select="selectFromCalendar" />
    </div>
    <PracticeDialog v-if="recordingDay" :daily-day="recordingDay" :card="recordingCard" :user="user"
      @close="closeRecorder" @login="$emit('login')" @daily-saved="recordingSaved" />
  </section>
</template>
