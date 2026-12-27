<script setup>
import { nextTick, onMounted, ref } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import { api, dateLabel } from './api'
import CardMessage from './CardMessage.vue'

defineEmits(['reviews'])
const items = ref([])
const offset = ref(0)
const hasMore = ref(false)
const busy = ref(false)
const error = ref('')
const expanded = ref(null)
const list = ref()
const details = ref()
const filters = ref({ user: '', from: '', to: '' })
const applied = ref({ ...filters.value })
async function load(start = 0) {
  const paging = start !== offset.value
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ ...applied.value, offset: String(start) })
    const result = await api('/admin/messages?' + params)
    items.value = result.items
    expanded.value = null
    hasMore.value = result.hasMore
    offset.value = start
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
  if (paging && !error.value) {
    await nextTick()
    list.value?.scrollIntoView({ block: 'start' })
  }
}
function toggle(item) {
  const state = details.value?.[0]?.state
  if (state === 'saving') return
  if (['recording', 'ready'].includes(state) && !window.confirm('切换留言会放弃尚未发送的录音，确定继续吗？')) return
  expanded.value = expanded.value === item ? null : item
}
function search() {
  applied.value = { ...filters.value }
  load()
}
function reset() {
  filters.value = { user: '', from: '', to: '' }
  search()
}
onMounted(() => load())
</script>

<template>
  <div class="page-heading page-actions">
    <div><h1>用户留言</h1><p>按留言提交时间筛选（北京时间），待回复的卡牌排在前面。</p></div>
    <div class="page-buttons">
      <button class="button secondary" :disabled="busy" @click="load()">刷新</button>
      <button class="button secondary" @click="$emit('reviews')">返回评阅</button>
    </div>
  </div>
  <form class="library-toolbar form message-filters" @submit.prevent="search">
    <label>用户<input v-model.trim="filters.user" type="search" maxlength="24" placeholder="账号或昵称" /></label>
    <label>开始日期<input v-model="filters.from" type="date" :max="filters.to || undefined" /></label>
    <label>结束日期<input v-model="filters.to" type="date" :min="filters.from || undefined" /></label>
    <div class="page-buttons">
      <button class="button primary" :disabled="busy">筛选</button>
      <button type="button" class="button secondary" :disabled="busy" @click="reset">清空</button>
    </div>
  </form>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else-if="busy" class="loading">正在读取留言…</p>
  <p v-else-if="!items.length" class="muted">{{ Object.values(applied).some(Boolean) ? '没有符合条件的留言。' : '暂无用户留言。' }}</p>
  <template v-else>
    <div ref="list" class="record-list">
      <article v-for="item in items" :key="item.userId + ':' + item.cardKey" class="message-row">
        <button type="button" class="record-row" :aria-expanded="expanded === item"
          @click="toggle(item)">
          <span class="record-summary">
            <strong>{{ item.title }}</strong>
            <small>{{ item.name }} · @{{ item.username }} · {{ dateLabel(item.sentAt, 'Asia/Shanghai') }}</small>
          </span>
          <span class="status" :class="item.repliedAt ? 'understood' : 'partial'">{{ item.repliedAt ? '已回复' : '待回复' }}</span>
          <ChevronDown :size="17" aria-hidden="true" />
        </button>
        <CardMessage v-if="expanded === item" ref="details" :card-key="item.cardKey" :user-id="item.userId" :initial="item"
          @updated="Object.assign(item, $event)" />
      </article>
    </div>
    <div v-if="offset || hasMore" class="pagination">
      <button class="button secondary" :disabled="!offset" @click="load(offset - 30)">上一页</button>
      <span>第 {{ offset / 30 + 1 }} 页</span>
      <button class="button secondary" :disabled="!hasMore" @click="load(offset + 30)">下一页</button>
    </div>
  </template>
</template>

<style scoped>
.message-filters {
  grid-template-columns: minmax(0, 1fr) repeat(2, minmax(132px, 1fr)) auto;
  align-items: end; gap: 8px; padding: 9px 10px; margin-bottom: 14px;
}
.message-filters label { min-width: 0; gap: 3px; font-size: .82rem; }
.message-filters input { min-width: 0; height: 34px; padding: 4px 7px; color-scheme: dark; }
.message-filters .page-buttons { gap: 6px; flex-wrap: nowrap; }
.message-filters .button { min-height: 34px; padding: 5px 9px; font-size: .84rem; }
@media (max-width: 560px) {
  .message-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .message-filters label:first-child { grid-column: 1; grid-row: 1; }
  .message-filters .page-buttons { grid-column: 2; grid-row: 1; justify-content: flex-end; }
}
.record-list { scroll-margin-top: 16px; }
.message-row { background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; }
.message-row:has([aria-expanded="true"]) { border-color: var(--metal); }
.message-row .record-row { width: 100%; border: 0; padding: 9px 12px; background: transparent; }
.message-row .record-row:hover strong { color: var(--gold); }
.message-row .record-summary strong { font-size: 1rem; line-height: 1.35; }
.message-row .record-summary small { margin-top: 2px; font-size: .84rem; }
.message-row svg { flex-shrink: 0; color: var(--gold); }
.message-row [aria-expanded="true"] svg { transform: rotate(180deg); }
.message-row :deep(.card-message) { margin: 0 12px; padding: 10px 0 12px; }
.message-row :deep(.records-toolbar) { margin-bottom: 4px; }
.message-row :deep(.message-copy audio) { margin-top: 6px; }
</style>
