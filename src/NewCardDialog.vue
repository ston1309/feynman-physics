<script setup>
import { onMounted, ref } from 'vue'
import { Layers3, X } from 'lucide-vue-next'
import { api, chapterNumber } from './api'

const props = defineProps({ chapters: { type: Array, required: true }, card: Object })
const emit = defineEmits(['close', 'saved'])
const dialog = ref()
const busy = ref(false)
const loading = ref(Boolean(props.card))
const error = ref('')
const form = ref({ chapterId: '', section: '', title: '', prompt: '', reference: '', points: '' })
onMounted(async () => {
  dialog.value.showModal()
  if (!props.card) return
  try {
    const data = await api(`/admin/cards/${props.card.id}`)
    form.value = { ...data, points: data.points.join('\n') }
    loading.value = false
  } catch (err) {
    error.value = err.message
  }
})
async function save() {
  if (busy.value || loading.value) return
  error.value = ''
  busy.value = true
  try {
    const path = props.card ? `/cards/${props.card.id}` : '/cards'
    const card = await api(path, { method: props.card ? 'PUT' : 'POST', body: {
      ...form.value, points: form.value.points.split('\n').map(value => value.trim()).filter(Boolean),
    } })
    emit('saved', card)
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
</script>

<template>
  <dialog ref="dialog" class="dialog new-dialog" @cancel.prevent="!busy && $emit('close')">
    <header class="dialog-header">
      <span class="brand-icon"><Layers3 :size="22" /></span>
      <button class="icon-button" :disabled="busy" type="button" aria-label="关闭" @click="$emit('close')"><X :size="22" /></button>
    </header>
    <p v-if="loading" class="dialog-content" role="status">{{ error || '正在读取卡片…' }}</p>
    <form v-else class="dialog-content form" @submit.prevent="save">
      <h2>{{ card ? '编辑卡片' : '添加知识卡' }}</h2>
      <div class="score-grid two">
        <label>所属章节<select v-model.number="form.chapterId" required><option disabled value="">选择章节</option><option v-for="chapter in chapters" :key="chapter.id" :value="chapter.id">第{{ chapterNumber(chapter.id) }}章 {{ chapter.title }}</option></select></label>
        <label>课节名称<input v-model.trim="form.section" required maxlength="40" placeholder="例如 声音是什么" /></label>
      </div>
      <label>卡片标题<input v-model.trim="form.title" required maxlength="80" placeholder="例如 声音为什么能传递能量？" /></label>
      <label>讲解任务<textarea v-model.trim="form.prompt" required maxlength="1000" rows="3" placeholder="让学生解释一个现象，或讲清一个实验。"></textarea></label>
      <label>参考要点<textarea v-model="form.points" maxlength="1200" rows="2" placeholder="选填，每行一个要点"></textarea></label>
      <label>参考内容<textarea v-model.trim="form.reference" maxlength="12000" rows="3" placeholder="选填，支持 Markdown"></textarea></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="button primary" :disabled="busy">{{ busy ? '正在保存…' : card ? '保存修改' : '发布卡片' }}</button>
    </form>
  </dialog>
</template>
