<script setup>
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { shiftMonth } from '../shared/daily-dates.js'

const props = defineProps({
  month: { type: String, required: true },
  today: { type: String, required: true },
  selected: { type: String, required: true },
  recorded: { type: Array, default: () => [] },
  loading: Boolean,
})
const emit = defineEmits(['month', 'select'])
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const monthLabel = computed(() => `${props.month.slice(0, 4)}年${Number(props.month.slice(5))}月`)
const daySet = computed(() => new Set(props.recorded))
const days = computed(() => {
  const first = new Date(`${props.month}-01T00:00:00Z`)
  const blanks = (first.getUTCDay() + 6) % 7
  const end = new Date(`${shiftMonth(props.month, 1)}-01T00:00:00Z`)
  const size = (end - first) / 86_400_000
  return Array.from({ length: blanks + size }, (_, index) => {
    const number = index - blanks + 1
    return number > 0 ? { number, date: `${props.month}-${String(number).padStart(2, '0')}` } : null
  })
})
</script>

<template>
  <aside class="daily-calendar" aria-label="学习日历">
    <div class="daily-calendar-title"><h2>学习日历</h2></div>
    <div class="daily-month">
      <button type="button" class="icon-button" aria-label="上个月" :disabled="month <= '1000-01'" @click="emit('month', shiftMonth(month, -1))"><ChevronLeft :size="20" /></button>
      <h3 aria-live="polite">{{ monthLabel }}</h3>
      <button type="button" class="icon-button" aria-label="下个月" :disabled="month >= today.slice(0, 7)" @click="emit('month', shiftMonth(month, 1))"><ChevronRight :size="20" /></button>
    </div>
    <div class="daily-week" aria-hidden="true"><span v-for="day in weekdays" :key="day">周{{ day }}</span></div>
    <div class="daily-days" role="group" :aria-label="monthLabel" :aria-busy="loading">
      <template v-for="(day, index) in days" :key="day?.date ?? index">
        <button v-if="day" type="button" class="daily-day" :class="{ 'has-entry': daySet.has(day.date) }"
          :disabled="day.date > today" :aria-current="day.date === today ? 'date' : undefined"
          :aria-pressed="day.date === selected" :aria-label="`${monthLabel}${day.number}日${daySet.has(day.date) ? '，有记录' : ''}`"
          @click="emit('select', day.date)">{{ day.number }}</button>
        <span v-else aria-hidden="true"></span>
      </template>
    </div>
    <div class="daily-calendar-foot">
      <span class="daily-marker">有记录</span>
      <button v-if="month !== today.slice(0, 7) || selected !== today" type="button" class="text-button" @click="emit('select', today)">回到今天</button>
    </div>
  </aside>
</template>
