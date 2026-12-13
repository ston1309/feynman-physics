<script setup>
import { computed, ref } from 'vue'
import MarkdownIt from 'markdown-it'
import { BookOpen, ChevronDown } from 'lucide-vue-next'
import { api } from './api'

const props = defineProps({ cardId: { type: String, required: true } })
const visible = ref(false)
const loading = ref(false)
const reference = ref(null)
const lesson = ref(null)
const error = ref('')
const md = new MarkdownIt({ html: false, breaks: true })
const imageRule = md.renderer.rules.image
md.renderer.rules.image = (tokens, index, options, env, self) => {
  const token = tokens[index]
  let path
  try { path = decodeURIComponent(token.attrGet('src') || '') }
  catch { return '' }
  const match = path.match(/^八年级物理原文图片\/(上册|下册)\/([\w.-]+\.(?:png|jpe?g|gif|webp))$/i)
  if (!match) return ''
  token.attrSet('src', `/source-images/${encodeURIComponent(match[1])}/${match[2]}`)
  token.attrSet('loading', 'lazy')
  return imageRule(tokens, index, options, env, self)
}
md.renderer.rules.link_open = () => '<span>'
md.renderer.rules.link_close = () => '</span>'
const renderSource = source => md.render(source.replace(/<br\s*\/?>/gi, ' · '))
const rendered = computed(() => reference.value ? renderSource(reference.value.reference) : '')
const lessonHtml = computed(() => lesson.value ? renderSource(lesson.value.reference) : '')

async function toggle() {
  visible.value = !visible.value
  if (!visible.value || reference.value) return
  loading.value = true
  error.value = ''
  try { reference.value = await api(`/cards/${props.cardId}/reference`) }
  catch (err) { error.value = err.message }
  finally { loading.value = false }
}

async function loadLesson(event) {
  if (!event.target.open || lesson.value) return
  error.value = ''
  try { lesson.value = await api(`/lessons/${reference.value.lessonId}`) }
  catch (err) { error.value = err.message }
}
</script>

<template>
  <div class="reference">
    <button class="reference-toggle" type="button" :aria-expanded="visible" @click="toggle">
      <BookOpen :size="18" /> 参考要点与原文 <ChevronDown :size="16" :class="{ rotated: visible }" />
    </button>
    <div v-if="visible" class="reference-body">
      <p v-if="loading" class="muted">正在读取原文…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <template v-if="reference">
        <div v-if="reference.points.length" class="chips">
          <span v-for="point in reference.points" :key="point" class="chip">{{ point }}</span>
        </div>
        <p v-if="reference.start" class="source-line">《八年级物理原文逐项转写》 第 {{ reference.start }}–{{ reference.end }} 行</p>
        <div v-if="rendered" class="markdown" v-html="rendered"></div>
        <details v-if="reference.lessonId" class="lesson-source" @toggle="loadLesson">
          <summary>查看本节完整原文与例题</summary>
          <div v-if="lesson" class="markdown" v-html="lessonHtml"></div>
          <p v-else-if="!error" class="muted">正在读取…</p>
        </details>
      </template>
    </div>
  </div>
</template>
