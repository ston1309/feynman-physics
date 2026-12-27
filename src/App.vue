<script setup>
import ChapterArt from './ChapterArt.vue'
import DetectiveArt from './DetectiveArt.vue'
import CardSkin from './CardSkin.vue'
import CardArtSelector from './CardArtSelector.vue'
import { computed, onMounted, provide, ref, watch } from 'vue'
import { cardSkinKey } from './cardSkin'
import {
  BookOpen, CalendarDays, ClipboardCheck, LogIn, LogOut, Mic, Plus, Search, Shuffle, X,
} from 'lucide-vue-next'
import { api, chapterNumber } from './api'
import AuthDialog from './AuthDialog.vue'
import AdminDailyPage from './AdminDailyPage.vue'
import AccountReview from './AccountReview.vue'
import DailyPage from './DailyPage.vue'
import DrawTable from './DrawTable.vue'
import MeteorBackdrop from './MeteorBackdrop.vue'
import ZodiacWheel from './ZodiacWheel.vue'
import solarSeal from './assets/solar-seal.png'
import NewCardDialog from './NewCardDialog.vue'
import PracticeDialog from './PracticeDialog.vue'
import RecordsPanel from './RecordsPanel.vue'
import MessageBoard from './MessageBoard.vue'

const chapters = ref([])
const cards = ref([])
const user = ref(null)
const defaultPage = 'daily'
const page = ref(defaultPage)
const chapter = ref(null)
const range = ref('')
const query = ref('')
const offset = ref(0)
const matches = ref(0)
const opening = ref(false)
const card = ref(null)
const lastDrawn = ref('')
const auth = ref(false)
const accountReview = ref(false)
const newCard = ref(false)
const editing = ref(false)
const loading = ref(false)
const drawing = ref(false)
const turning = ref(null)
const error = ref('')
const notice = ref('')
const savedStyle = localStorage.getItem('physics-card-art-style')
const artStyle = ref(['detective', 'dam'].includes(savedStyle) ? savedStyle : 'physics')
provide(cardSkinKey, { style: artStyle })
watch(artStyle, value => localStorage.setItem('physics-card-art-style', value))
const total = computed(() => chapters.value.reduce((count, item) => count + item.count, 0))
const currentChapter = computed(() => chapters.value.find(item => item.id === chapter.value))
const nav = [
  { id: 'daily', title: '每日一牌' },
  { id: 'home', title: '抽卡练习' },
  { id: 'library', title: '章节卡库' },
  { id: 'records', title: '我的讲解' },
]
const headings = {
  records: ['我的讲解', '回听自己的讲解，查看掌握程度和管理员反馈。'],
  admin: ['讲解评阅', '听学生讲解，记录概念理解、表达与应用情况。'],
}
const cardGroups = computed(() => {
  const result = new Map()
  for (const item of cards.value) {
    const key = `${item.chapterId}:${item.section}`
    if (!result.has(key)) result.set(key, { chapterId: item.chapterId, section: item.section, cards: [] })
    result.get(key).cards.push(item)
  }
  return [...result.values()]
})

let catalogRequest = 0
async function loadCatalog() {
  const request = ++catalogRequest
  if (!['home', 'library'].includes(page.value)) return
  loading.value = true
  error.value = ''
  const params = new URLSearchParams({ offset: String(offset.value), q: query.value.trim() })
  if (chapter.value) params.set('chapterId', chapter.value)
  try {
    const [sections, result] = await Promise.all([
      chapters.value.length ? chapters.value : api('/chapters'),
      page.value === 'library' ? api('/cards?' + params, { includeTotal: true }) : null,
    ])
    if (request !== catalogRequest) return
    chapters.value = sections
    if (result) {
      cards.value = result.items
      matches.value = result.total
    }
  } catch (err) {
    if (request === catalogRequest) error.value = err.message
  } finally {
    if (request === catalogRequest) loading.value = false
  }
}
watch([chapter, query], () => { offset.value = 0 }, { flush: 'sync' })
watch([page, chapter, query, offset, user], ([, , term], previous, onCleanup) => {
  if (!['home', 'library'].includes(page.value)) {
    ++catalogRequest
    loading.value = false
    return
  }
  if (term !== previous[2]) {
    ++catalogRequest
    loading.value = true
    const timer = setTimeout(loadCatalog, 350)
    onCleanup(() => clearTimeout(timer))
  } else loadCatalog()
})
onMounted(async () => {
  try { user.value = (await api('/session')).user }
  catch { notice.value = '暂时无法读取登录状态。' }
})

let navigationVersion = 0
function navigate(destination, chapterId = null) {
  navigationVersion++
  page.value = destination
  chapter.value = chapterId
  query.value = ''
  offset.value = 0
  notice.value = ''
  window.scrollTo({ top: 0 })
}
async function openCard(item) {
  if (opening.value) return
  opening.value = true
  const version = navigationVersion
  try {
    const detail = await api('/cards/' + encodeURIComponent(item.id))
    if (version === navigationVersion) card.value = detail
  } catch (err) {
    if (version === navigationVersion) notice.value = err.message
  } finally { opening.value = false }
}
async function draw(slot = null) {
  if (drawing.value) return
  const version = navigationVersion
  const table = page.value === 'home'
  const id = table ? range.value : chapter.value
  const params = new URLSearchParams({ exclude: lastDrawn.value })
  if (id) params.set('chapterId', id)
  drawing.value = true
  turning.value = table ? slot : null
  notice.value = ''
  try {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const flip = table && !reducedMotion ? new Promise(resolve => setTimeout(resolve, 320)) : null
    const [nextCard] = await Promise.all([api(`/cards/draw?${params}`), flip])
    if (version === navigationVersion) {
      card.value = nextCard
      lastDrawn.value = nextCard.id
    }
  } catch (err) { if (version === navigationVersion) notice.value = err.message }
  finally {
    drawing.value = false
    turning.value = null
  }
}
async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' })
    user.value = null
    chapters.value = []
    cards.value = []
    matches.value = 0
    if (['admin', 'admin-daily', 'messages'].includes(page.value)) navigate(defaultPage)
  } catch (err) { notice.value = err.message }
}
function signedIn(account) {
  user.value = account
  auth.value = false
  if (account.role === 'admin' && page.value === 'records') navigate('admin')
}
function submitted() {
  card.value = null
  navigate('records')
}
async function cardSaved(saved) {
  const updated = editing.value
  editing.value = false
  newCard.value = false
  if (updated) {
    card.value = saved
    query.value = ''
    offset.value = 0
    if (page.value === 'library' && chapter.value) chapter.value = saved.chapterId
  } else {
    navigate('library', saved.chapterId)
  }
  chapters.value = []
  if (!loading.value) await loadCatalog()
  if (!error.value) notice.value = updated ? '卡片已更新。' : '卡片已发布。'
}
</script>

<template>
  <div class="shell">
    <div class="workspace">
      <header class="topbar">
        <button type="button" class="brand" @click="navigate(defaultPage)">
          <img class="brand-icon" :src="solarSeal" alt="" width="36" height="36" /><strong>费曼物理</strong>
        </button>
        <nav class="top-nav" aria-label="主导航">
          <button v-for="item in nav" :key="item.id" type="button" :aria-current="page === item.id ? 'page' : undefined" @click="navigate(item.id)">{{ item.title }}</button>
        </nav>
        <div class="top-actions">
          <CardArtSelector v-model="artStyle" />
          <button v-if="user?.role === 'admin'" type="button" class="button secondary compact" :aria-current="['admin', 'admin-daily', 'messages'].includes(page) ? 'page' : undefined" @click="navigate('admin')"><ClipboardCheck :size="17" /> 评阅</button>
          <template v-if="user">
            <div class="identity"><span class="avatar">{{ user.name.slice(0, 1) }}</span><strong>{{ user.name }}</strong></div>
            <button type="button" class="icon-button" aria-label="退出登录" @click="logout"><LogOut :size="18" /></button>
          </template>
          <button v-else class="button secondary compact" type="button" @click="auth = true"><LogIn :size="16" /> 登录</button>
        </div>
      </header>

      <main class="main" :class="{ 'home-main': page === 'home', 'library-main': page === 'library', 'daily-main': page === 'daily' }">
        <p v-if="notice" class="notice" role="status">{{ notice }} <button type="button" class="icon-button" aria-label="关闭提示" @click="notice = ''"><X :size="16" /></button></p>
        <template v-if="page === 'home'">
          <div class="zodiac-background" aria-hidden="true"><ZodiacWheel /><MeteorBackdrop /></div>
          <DrawTable v-model="range" :chapters="chapters" :busy="drawing" :disabled="loading || !total" :turning="turning" @draw="draw" />
          <section class="chapter-section" aria-labelledby="chapter-title">
            <div class="section-heading"><h2 id="chapter-title">按章节选卡</h2><span v-if="total" class="total-label">{{ chapters.length }} 章 · {{ total }} 张卡</span></div>
            <p v-if="loading" class="loading" role="status">正在读取章节…</p>
            <p v-else-if="error" class="error" role="alert">{{ error }} <button type="button" class="text-button" @click="loadCatalog">重试</button></p>
            <div v-else class="chapter-grid">
              <button v-for="item in chapters" :key="item.id" type="button" class="chapter-tile" :class="[`chapter-${item.id}`, { 'detective-tile': artStyle !== 'physics' }]" @click="navigate('library', item.id)">
                <span class="chapter-illustration"><CardSkin v-if="artStyle === 'dam'" :style-name="artStyle" :index="item.id - 1" /><DetectiveArt v-else-if="artStyle === 'detective'" :chapter-id="item.id" /><ChapterArt v-else :chapter-id="item.id" /></span>
                <strong>{{ item.title }}</strong>
                <span class="chapter-count">第{{ chapterNumber(item.id) }}章 · {{ item.count }} 张卡</span>
              </button>
            </div>
          </section>
        </template>

        <DailyPage v-else-if="page === 'daily'" :user="user" @login="auth = true" />

        <AdminDailyPage v-else-if="page === 'admin-daily' && user?.role === 'admin'" @reviews="navigate('admin')" />

        <template v-else-if="page === 'library'">
          <div class="page-heading page-actions">
            <div><h1>{{ currentChapter?.title || '章节卡库' }}</h1><p>选一张卡片，练习用自己的话解释物理概念。</p></div>
            <div class="page-buttons">
              <button v-if="user?.role === 'admin'" type="button" class="button secondary" @click="newCard = true"><Plus :size="18" /> 添加卡片</button>
              <button type="button" class="button primary" :disabled="drawing || loading || !total" @click="draw()"><Shuffle :size="17" /> 在此范围抽卡</button>
            </div>
          </div>
          <div class="library-toolbar">
            <label class="search-box"><Search :size="19" /><input v-model="query" type="search" aria-label="搜索卡片" placeholder="搜索标题、课节或讲解任务" /></label>
            <select v-model="chapter" aria-label="筛选章节"><option :value="null">全部章节</option><option v-for="item in chapters" :key="item.id" :value="item.id">第{{ chapterNumber(item.id) }}章 {{ item.title }}</option></select>
            <span class="muted">{{ matches }} 张卡片</span>
          </div>
          <p v-if="loading" class="loading">正在读取卡库…</p>
          <p v-else-if="error" class="error" role="alert">{{ error }} <button type="button" class="text-button" @click="loadCatalog">重试</button></p>
          <div v-else-if="!cardGroups.length" class="empty"><BookOpen :size="28" /><h3>没有找到匹配的卡片</h3><p>试试其他关键词，或选择全部章节。</p></div>
          <section v-for="group in cardGroups" :key="`${group.chapterId}-${group.section}`" class="library-group">
            <h2><span v-if="!chapter" class="chapter-tag">第{{ chapterNumber(group.chapterId) }}章</span>{{ group.section }}</h2>
            <div class="chapter-grid">
              <button v-for="item in group.cards" :key="item.id" type="button" class="chapter-tile library-card" :class="{ 'detective-tile': artStyle !== 'physics' }" :title="item.title" @click="openCard(item)">
                <span class="chapter-illustration"><CardSkin v-if="artStyle === 'dam'" :style-name="artStyle" :index="item.chapterId - 1" /><DetectiveArt v-else-if="artStyle === 'detective'" :chapter-id="item.chapterId" /><ChapterArt v-else :chapter-id="item.chapterId" /></span>
                <strong>{{ item.title }}</strong>
              </button>
            </div>
          </section>
          <div v-if="!loading && !error && matches > 30" class="pagination">
            <button class="button secondary" :disabled="!offset" @click="offset -= 30">上一页</button>
            <span>第 {{ offset / 30 + 1 }} / {{ Math.ceil(matches / 30) }} 页</span>
            <button class="button secondary" :disabled="offset + 30 >= matches" @click="offset += 30">下一页</button>
          </div>
        </template>

        <MessageBoard v-else-if="page === 'messages' && user?.role === 'admin'" @reviews="navigate('admin')" />
        <template v-else>
          <div class="page-heading page-actions">
            <div><h1>{{ headings[page][0] }}</h1><p>{{ headings[page][1] }}</p></div>
            <div v-if="page === 'admin' && user?.role === 'admin'" class="page-buttons">
              <button type="button" class="button secondary" @click="accountReview = true">账号审核</button>
              <button type="button" class="button secondary" @click="navigate('messages')">用户留言</button>
              <button type="button" class="button secondary" @click="navigate('admin-daily')"><CalendarDays :size="17" /> 学习牌记录</button>
              <button type="button" class="button primary" @click="newCard = true"><Plus :size="19" /> 添加知识卡</button>
            </div>
          </div>
          <div v-if="!user" class="empty"><span class="round-icon"><Mic :size="24" /></span><h3>登录后查看讲解记录</h3><button class="button primary" type="button" @click="auth = true"><LogIn :size="17" /> 登录</button></div>
          <RecordsPanel v-else :key="page" :admin="page === 'admin'" :student="user.role === 'student'" @browse="navigate('home')" />
        </template>
      </main>
    </div>

    <PracticeDialog v-if="card && !editing" :key="card.id" :card="card" :user="user" @close="card = null" @login="auth = true" @submitted="submitted" @edit="editing = true" />
    <AuthDialog v-if="auth" @close="auth = false" @authenticated="signedIn" />
    <AccountReview v-if="accountReview && user?.role === 'admin'" @close="accountReview = false" />
    <NewCardDialog v-if="newCard || editing" :card="editing ? card : null" :chapters="chapters"
      @close="newCard = false; editing = false" @saved="cardSaved" />
  </div>
</template>
