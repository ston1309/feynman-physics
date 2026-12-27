<script setup>
import { computed, ref } from 'vue'
import MarkdownIt from 'markdown-it'
import { BookOpen, ChevronDown } from 'lucide-vue-next'
import { api, base } from './api'

const props = defineProps({ cardId: { type: String, required: true }, guest: Boolean })
defineEmits(['login'])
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
  const match = path.match(/^card-images\/(laotan-\d+-\d+-\d+\.jpg)$/)
  if (!match) return ''
  token.attrSet('src', base + '/source-images/' + match[1])
  token.attrSet('loading', 'lazy')
  return imageRule(tokens, index, options, env, self)
}
md.renderer.rules.link_open = () => '<span>'
md.renderer.rules.link_close = () => '</span>'
const renderSource = source => md.render(source.replace(/<br\s*\/?>/gi, ' · '))
const rendered = computed(() => reference.value ? renderSource(reference.value.reference) : '')
const lessonHtml = computed(() => lesson.value ? renderSource(lesson.value.reference) : '')

function toggle() {
  visible.value = !visible.value
  if (visible.value && !reference.value) loadReference()
}

async function loadReference() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const data = await api(`/cards/${props.cardId}/reference`)
    if (!data || typeof data.reference !== 'string' || !Array.isArray(data.points)) {
      error.value = '暂时无法读取卡片内容，请稍后重试。'
      return
    }
    reference.value = data
  } catch (err) {
    error.value = err instanceof TypeError ? '无法连接到网站服务，请稍后重试。' : err.message
  } finally {
    loading.value = false
  }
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
      <BookOpen :size="18" /> 查看卡片内容 <ChevronDown :size="16" :class="{ rotated: visible }" />
    </button>
    <div v-if="visible" class="reference-body">
      <p v-if="loading" class="muted">正在读取卡片…</p>
      <p v-if="error" class="error" role="alert">
        {{ error }}
        <button v-if="guest" type="button" class="text-button" @click="$emit('login')">登录或注册</button>
        <button v-else-if="!reference" type="button" class="text-button" @click="loadReference">重试</button>
      </p>
      <template v-if="reference">
        <p v-if="!reference.points.length && !rendered && !reference.lessonId" class="muted">这张卡暂无参考内容。</p>
        <div v-if="reference.points.length" class="chips">
          <span v-for="point in reference.points" :key="point" class="chip">{{ point }}</span>
        </div>
        <div v-if="rendered" class="markdown" v-html="rendered"></div>
        <details v-if="reference.lessonId && !guest" class="lesson-source" @toggle="loadLesson">
          <summary>查看本节完整原文与例题</summary>
          <div v-if="lesson" class="markdown" v-html="lessonHtml"></div>
          <p v-else-if="!error" class="muted">正在读取…</p>
        </details>
      </template>
    </div>
  </div>
</template>
