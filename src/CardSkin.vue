<script setup>
import { computed } from 'vue'
import ChapterArt from './ChapterArt.vue'
import back from './assets/tarot-back.webp'
import { damPortraits, detectivePortraits, physicsPortraits } from './cardSkin'

const props = defineProps({ styleName: { type: String, required: true }, index: { type: Number, default: null } })
const images = import.meta.glob('./assets/detective/*.webp', { eager: true, import: 'default' })
const damImages = import.meta.glob('./assets/dam/*.webp', { eager: true, import: 'default' })
const portrait = computed(() => {
  const list = props.styleName === 'dam' ? damPortraits : detectivePortraits
  return list[(props.index ?? 0) % list.length]
})
const image = computed(() => props.styleName === 'dam'
  ? damImages[`./assets/dam/${portrait.value}.webp`]
  : images[`./assets/detective/${portrait.value}.webp`])
const chapter = computed(() => physicsPortraits[(props.index ?? 0) % physicsPortraits.length])
</script>

<template>
  <span class="card-skin" :class="`skin-${styleName}`" aria-hidden="true">
    <img v-if="styleName === 'detective' || styleName === 'dam'" :src="image" alt="" draggable="false" />
    <img v-else-if="index === null" :src="back" alt="" draggable="false" />
    <ChapterArt v-else class="skin-physics-art" :chapter-id="chapter" />
  </span>
</template>
