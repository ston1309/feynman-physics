<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { ClipboardCheck } from 'lucide-vue-next'
import { api, base, durationLabel } from './api'
import DailyCalendar from './DailyCalendar.vue'
import CardMessage from './CardMessage.vue'
import { dailyToday } from '../shared/daily-dates.js'

defineEmits(['reviews'])
const today = ref(dailyToday())
const selected = ref(today.value)
const month = computed(() => selected.value.slice(0, 7))
const marked = ref([])
const rows = ref([])
const offset = ref(0)
const hasMore = ref(false)
const calendarBusy = ref(false)
const busy = ref(false)
const calendarError = ref('')
const error = ref('')
const results = ref(null)
const formatDay = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' })
let monthRequest = 0
let dayRequest = 0

async function loadCalendar() {
  const version = ++monthRequest
  calendarBusy.value = true
  calendarError.value = ''
  marked.value = []
  try {
    const data = await api(`/admin/daily-cards/calendar?month=${month.value}`)
    if (version === monthRequest) {
      today.value = data.today
      marked.value = data.entries.map(row => row.day)
    }
  } catch (err) { if (version === monthRequest) calendarError.value = err.message }
  finally { if (version === monthRequest) calendarBusy.value = false }
}
async function loadDay() {
  const version = ++dayRequest
  busy.value = true
  error.value = ''
  rows.value = []
  hasMore.value = false
  try {
    const data = await api(`/admin/daily-cards?day=${selected.value}&offset=${offset.value}`)
    if (version === dayRequest) {
      rows.value = data.items
      hasMore.value = data.hasMore
    }
  } catch (err) { if (version === dayRequest) error.value = err.message }
  finally { if (version === dayRequest) busy.value = false }
}
watch(month, loadCalendar, { immediate: true })
watch([selected, offset], loadDay, { immediate: true })

function selectDay(day) {
  offset.value = 0
  selected.value = day
}
async function selectFromCalendar(day) {
  selectDay(day)
  if (!window.matchMedia('(max-width: 690px)').matches) return
  await nextTick()
  results.value?.focus()
  results.value?.scrollIntoView({ block: 'start' })
}
function selectMonth(next) {
  selectDay(next === today.value.slice(0, 7) ? today.value : `${next}-01`)
}
</script>

<template>
  <section aria-labelledby="admin-daily-title">
    <div class="page-heading page-actions">
      <div><h1 id="admin-daily-title">学习牌记录</h1><p>按日期回听学生的每日学习回顾。</p></div>
      <button class="button secondary" type="button" @click="$emit('reviews')"><ClipboardCheck :size="17" /> 讲解评阅</button>
    </div>
    <div class="daily-layout daily-admin">
      <section ref="results" aria-labelledby="admin-daily-date" class="daily-admin-results" tabindex="-1">
        <h2 id="admin-daily-date">{{ formatDay.format(new Date(`${selected}T00:00:00Z`)) }}</h2>
        <p v-if="busy" class="loading" role="status">正在读取记录…</p>
        <p v-else-if="error" class="error" role="alert">{{ error }} <button class="text-button" type="button" @click="loadDay">重试</button></p>
        <p v-else-if="!rows.length" class="muted">这一天没有学习记录。</p>
        <div v-else class="daily-admin-list">
          <details v-for="row in rows" :key="row.userId">
            <summary><strong>{{ row.name }}</strong><span class="muted"> @{{ row.username }}</span><span v-if="row.duration" class="muted"> · {{ durationLabel(row.duration) }}</span></summary>
            <p v-if="row.wechat" class="muted">微信号 {{ row.wechat }}</p>
            <audio v-if="row.duration !== null" :src="`${base}/admin/daily-cards/${row.day}/audio/${row.userId}`"
              controls preload="none" :aria-label="`播放${row.name}的学习录音`"></audio>
            <p v-if="row.content" class="daily-written">{{ row.content }}</p>
            <CardMessage :card-key="'daily:' + row.day" :user-id="row.userId" />
          </details>
        </div>
        <nav v-if="!busy && (offset || hasMore)" class="pagination" aria-label="学习牌记录分页">
          <button v-if="offset" class="button secondary" type="button" @click="offset -= 30">上一页</button>
          <button v-if="hasMore" class="button secondary" type="button" @click="offset += 30">下一页</button>
        </nav>
      </section>
      <div class="daily-admin-calendar">
        <DailyCalendar :month="month" :today="today" :selected="selected" :recorded="marked" :loading="calendarBusy"
          @month="selectMonth" @select="selectFromCalendar" />
        <p v-if="calendarError" class="error" role="alert">{{ calendarError }} <button class="text-button" type="button" @click="loadCalendar">重试</button></p>
      </div>
    </div>
  </section>
</template>
