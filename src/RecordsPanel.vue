<script setup>
import { onMounted, ref } from 'vue'
import { AudioLines, ClipboardCheck, Headphones, Mic, X } from 'lucide-vue-next'
import { api, base, dateLabel, durationLabel } from './api'
import ReferencePane from './ReferencePane.vue'
import CardMessage from './CardMessage.vue'

const props = defineProps({ admin: Boolean, student: Boolean })
const emit = defineEmits(['browse'])
const items = ref([])
const total = ref(0)
const offset = ref(0)
const status = ref('all')
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const reviewError = ref('')
const active = ref(null)
const form = ref({})
const labels = { understood: '已理解', partial: '部分理解', retry: '需再练习' }
const scores = { accuracy: '概念准确', clarity: '表达清晰', transfer: '举例迁移' }
const tabs = [['all', '全部'], ['pending', '待评阅'], ['reviewed', '已评阅']]
let latestRequest = 0

async function load(nextOffset = 0) {
  const request = ++latestRequest
  loading.value = true
  error.value = ''
  try {
    const path = props.admin ? '/admin/recordings' : '/recordings'
    const result = await api(`${path}?status=${status.value}&offset=${nextOffset}`)
    if (request !== latestRequest) return
    items.value = result.items
    total.value = result.total
    offset.value = nextOffset
  } catch (err) { if (request === latestRequest) error.value = err.message }
  finally { if (request === latestRequest) loading.value = false }
}
onMounted(() => load())

function selectTab(value) {
  status.value = value
  active.value = null
  load()
}

function open(item) {
  active.value = item
  reviewError.value = ''
  form.value = { mastery: item.mastery || '', accuracy: item.accuracy || '',
    clarity: item.clarity || '', transfer: item.transfer || '', feedback: item.feedback || '' }
}

async function review() {
  const item = active.value
  saving.value = true
  reviewError.value = ''
  try {
    const reviewed = await api(`/admin/recordings/${item.id}/review`, { method: 'PUT', body: form.value })
    Object.assign(item, reviewed)
    active.value = null
    await load(status.value === 'pending' ? 0 : offset.value)
  } catch (err) { reviewError.value = err.message }
  finally { saving.value = false }
}
</script>

<template>
  <div class="records-panel">
    <div class="records-toolbar">
      <div class="tabs" aria-label="评阅状态">
        <button v-for="[value, label] in tabs" :key="value" type="button" :class="{ selected: value === status }" :aria-pressed="value === status" @click="selectTab(value)">{{ label }}</button>
      </div>
      <span class="muted">共 {{ total }} 条</span>
    </div>
    <p v-if="loading" class="loading" role="status">正在读取录音…</p>
    <p v-else-if="error" class="error" role="alert">{{ error }} <button class="text-button" @click="load(offset)">重试</button></p>
    <div v-else-if="!items.length" class="empty">
      <span class="round-icon"><Headphones :size="25" /></span>
      <h3>{{ status === 'all' ? '还没有讲解录音' : '暂无此状态的录音' }}</h3>
      <p>{{ admin ? '学生提交讲解后，录音会出现在这里。' : '挑一张卡片，用自己的话讲一遍。' }}</p>
      <button v-if="!admin" class="button primary" type="button" @click="$emit('browse')">去练习</button>
    </div>
    <template v-else>
      <div class="record-list">
        <button v-for="item in items" :key="item.id" class="record-row" type="button" @click="open(item)">
          <span class="round-icon"><AudioLines :size="21" /></span>
          <span class="record-summary"><strong>{{ item.cardTitle }}</strong><small>{{ admin ? item.studentName + ' · ' : '' }}{{ dateLabel(item.createdAt) }}{{ item.duration ? ' · ' + durationLabel(item.duration) : '' }}</small></span>
          <span class="status" :class="item.mastery || 'pending'">{{ labels[item.mastery] || '待评阅' }}</span>
          <span class="record-link">{{ admin ? '评阅' : '查看' }}</span>
        </button>
      </div>
      <div v-if="total > 30" class="pagination">
        <button class="button secondary" :disabled="offset === 0" @click="load(offset - 30)">上一页</button>
        <span>第 {{ Math.floor(offset / 30) + 1 }} 页</span>
        <button class="button secondary" :disabled="offset + 30 >= total" @click="load(offset + 30)">下一页</button>
      </div>
    </template>
    <div v-if="active" class="review-panel" :key="active.id">
      <div class="review-header">
        <div><p class="dialog-eyebrow"><Mic :size="16" /> {{ admin ? active.studentName + ' · ' : '' }}{{ dateLabel(active.createdAt) }}</p><h2>{{ active.cardTitle }}</h2></div>
        <button class="icon-button" aria-label="关闭录音详情" type="button" @click="active = null"><X :size="20" /></button>
      </div>
      <p v-if="admin && active.wechat" class="muted">微信号 {{ active.wechat }}</p>
      <audio :src="`${base}/recordings/${active.id}/audio`" controls preload="metadata"></audio>
      <ReferencePane v-if="admin" :card-id="active.cardId" />
      <form v-if="admin" class="form" @submit.prevent="review">
        <label>掌握程度<select v-model="form.mastery" required><option disabled value="">请选择判定</option><option v-for="(label, value) in labels" :key="value" :value="value">{{ label }}</option></select></label>
        <p class="muted review-guide">各维度按 1–5 分评定。听是否说清关键概念、理由，能否用自己的例子解释。</p>
        <div class="score-grid">
          <label v-for="(label, key) in scores" :key="key">{{ label }}<select v-model.number="form[key]" required><option disabled value="">打分</option><option v-for="n in 5" :key="n" :value="n">{{ n }} 分</option></select></label>
        </div>
        <label>评语<textarea v-model.trim="form.feedback" required maxlength="2000" rows="4" placeholder="写下讲得好的地方、具体误区，或一个追问。"></textarea></label>
        <p v-if="reviewError" class="error" role="alert">{{ reviewError }}</p>
        <button class="button primary" :disabled="saving"><ClipboardCheck :size="17" /> {{ saving ? '正在保存…' : '保存评阅' }}</button>
      </form>
      <div v-else-if="active.mastery" class="feedback">
        <span class="status" :class="active.mastery">{{ labels[active.mastery] }}</span>
        <div class="score-grid"><div v-for="(label, key) in scores" :key="key"><small>{{ label }}</small><strong>{{ active[key] }} / 5</strong></div></div>
        <p>{{ active.feedback }}</p>
      </div>
      <p v-else class="muted">等待管理员评阅。</p>
      <CardMessage v-if="student || admin" :card-key="active.cardId" :user-id="active.userId" />
    </div>
  </div>
</template>
