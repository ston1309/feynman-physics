<script setup>
import { ref } from 'vue'
import { Shuffle } from 'lucide-vue-next'
import CardSkin from './CardSkin.vue'
import { useCardSkin } from './cardSkin'
import TwinklingStars from './TwinklingStars.vue'
import { useVisibleMotion } from './useVisibleMotion'

defineProps({ chapters: Array, busy: Boolean, disabled: Boolean, turning: Number })
defineEmits(['draw'])
const range = defineModel({ type: [String, Number], default: '' })
const fan = ref(null)
const deckVisible = useVisibleMotion(fan, 0.25)
const positions = ['左侧', '中间', '右侧']
const { style: skinStyle } = useCardSkin()
</script>

<template>
  <section class="draw-table" aria-labelledby="draw-title">
    <div class="draw-heading">
      <h1 id="draw-title">翻开一张物理牌</h1>
      <p>抽一张物理卡，用自己的话讲给同学听。</p>
    </div>
    <div class="deck">
      <TwinklingStars :active="deckVisible" />
      <div ref="fan" class="deck-fan" :class="{ 'is-lit': deckVisible }" role="group" aria-label="选择任意一张牌随机抽卡" :aria-busy="busy">
        <button v-for="(position, index) in positions" :key="position" class="deck-card"
          :class="['deck-card-' + index, { turning: turning === index }]" type="button"
          :aria-label="'翻开' + position + '的牌'" :disabled="disabled" :aria-disabled="busy"
          @click="$emit('draw', index)">
          <CardSkin :style-name="skinStyle" :index="skinStyle === 'detective' ? index : null" />
        </button>
      </div>
    </div>
    <div class="draw-controls">
      <select v-model="range" aria-label="抽卡范围">
        <option value="">全部章节</option>
        <option v-for="item in chapters" :key="item.id" :value="item.id">{{ item.title }}</option>
      </select>
      <button type="button" class="button primary" :disabled="disabled" :aria-disabled="busy" @click="$emit('draw', 1)">
        <Shuffle :size="18" />{{ busy ? '翻牌中…' : '随机抽一张' }}
      </button>
    </div>
    <p class="draw-hint">也可以点任意一张牌翻开</p>
  </section>
</template>
