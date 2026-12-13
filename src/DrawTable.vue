<script setup>
import { ref } from 'vue'
import { Shuffle } from 'lucide-vue-next'
import back from './assets/tarot-back.webp'
import { useVisibleMotion } from './useVisibleMotion'

defineProps({ chapters: Array, busy: Boolean, disabled: Boolean, turning: Number })
defineEmits(['draw'])
const range = defineModel({ type: [String, Number], default: '' })
const fan = ref(null)
const deckVisible = useVisibleMotion(fan, 0.25)
const positions = ['左侧', '中间', '右侧']
const stars = [
  [4, 63], [8, 34], [12, 54], [15, 19], [19, 37], [23, 67], [25, 10],
  [30, 78], [33, 24], [38, 7], [45, 71], [52, 16], [57, 85], [62, 25],
  [69, 9], [73, 55], [77, 31], [81, 70], [85, 13], [89, 48], [94, 31], [97, 72],
]
</script>

<template>
  <section class="draw-table" aria-labelledby="draw-title">
    <div class="draw-heading">
      <h1 id="draw-title">翻开一张物理牌</h1>
      <p>抽一张物理卡，用自己的话讲给同学听。</p>
    </div>
    <div class="deck">
      <div class="star-chart" :class="{ 'is-twinkling': deckVisible }" aria-hidden="true">
        <i v-for="([x, y], index) in stars" :key="index"
          :style="{ '--x': x + '%', '--y': y + '%', '--phase': -(index * 1.31) + 's' }"></i>
      </div>
      <div ref="fan" class="deck-fan" :class="{ 'is-lit': deckVisible }" role="group" aria-label="选择任意一张牌随机抽卡" :aria-busy="busy">
        <button v-for="(position, index) in positions" :key="position" class="deck-card"
          :class="['deck-card-' + index, { turning: turning === index }]" type="button"
          :aria-label="'翻开' + position + '的牌'" :disabled="disabled" :aria-disabled="busy"
          @click="$emit('draw', index)">
          <img :src="back" width="450" height="675" alt="" draggable="false" />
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
