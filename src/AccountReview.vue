<script setup>
import { onMounted, ref } from 'vue'
import { X } from 'lucide-vue-next'
import { api } from './api'

defineEmits(['close'])
const dialog = ref()
const filter = ref('pending')
const items = ref([])
const offset = ref(0)
const hasMore = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')

async function load(status = filter.value, start = offset.value) {
  busy.value = true
  error.value = ''
  try {
    const result = await api(`/admin/accounts?status=${status}&offset=${start}`)
    items.value = result.items
    hasMore.value = result.hasMore
    offset.value = start
    filter.value = status
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}

async function review(account, status) {
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await api(`/admin/accounts/${account.id}/approval`, { method: 'PUT', body: { status } })
    notice.value = `${account.username} ${status === 'approved' ? '已通过审核' : '已拒绝'}`
    const start = items.value.length === 1 && !hasMore.value ? Math.max(0, offset.value - 30) : offset.value
    await load(filter.value, start)
  } catch (err) {
    error.value = err.message
    busy.value = false
  }
}

onMounted(() => {
  dialog.value.showModal()
  load()
})
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="account-title" @cancel.prevent="$emit('close')">
    <header class="dialog-header">
      <h2 id="account-title">账号审核</h2>
      <button class="icon-button" type="button" aria-label="关闭" @click="$emit('close')"><X :size="22" /></button>
    </header>
    <div class="dialog-content">
      <div class="records-toolbar">
        <div class="tabs">
          <button type="button" :class="{ selected: filter === 'pending' }" :disabled="busy" @click="load('pending', 0)">待审核</button>
          <button type="button" :class="{ selected: filter === 'rejected' }" :disabled="busy" @click="load('rejected', 0)">已拒绝</button>
        </div>
        <button class="text-button" type="button" :disabled="busy" @click="load()">刷新</button>
      </div>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="busy" class="muted">正在处理…</p>
      <p v-else-if="!items.length && !error" class="muted">{{ filter === 'pending' ? '暂无待审核账号。' : '暂无已拒绝账号。' }}</p>
      <div v-else class="record-list">
        <div v-for="account in items" :key="account.id" class="record-row account-row">
          <div class="record-summary">
            <strong>{{ account.name }}</strong>
            <small>账号 {{ account.username }}</small>
            <small v-if="account.wechat">微信号 {{ account.wechat }}</small>
          </div>
          <button v-if="filter === 'pending'" class="button secondary compact" type="button" @click="review(account, 'rejected')">拒绝</button>
          <button class="button primary compact" type="button" @click="review(account, 'approved')">通过</button>
        </div>
      </div>
      <div v-if="offset || hasMore" class="pagination">
        <button class="button secondary" :disabled="busy || !offset" @click="load(filter, offset - 30)">上一页</button>
        <button class="button secondary" :disabled="busy || !hasMore" @click="load(filter, offset + 30)">下一页</button>
      </div>
    </div>
  </dialog>
</template>
