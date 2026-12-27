<script setup>
import { computed } from 'vue'
import { detectivePortraits } from './cardSkin'

const props = defineProps({ chapterId: { type: Number, required: true } })
const portraits = detectivePortraits
const images = import.meta.glob('./assets/detective/*.webp', { eager: true, import: 'default' })
const image = computed(() => images[`./assets/detective/${portraits[(props.chapterId - 1) % portraits.length]}.webp`])
</script>

<template>
  <img v-if="image" class="detective-art" :src="image" alt="" loading="lazy" decoding="async" draggable="false" />
</template>
