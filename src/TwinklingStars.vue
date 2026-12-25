<script setup>
defineProps({
  active: Boolean,
  positions: {
    type: Array,
    default: () => [
      [4, 63], [8, 34], [12, 54], [15, 19], [19, 37], [23, 67], [25, 10],
      [30, 78], [33, 24], [38, 7], [45, 71], [52, 16], [57, 85], [62, 25],
      [69, 9], [73, 55], [77, 31], [81, 70], [85, 13], [89, 48], [94, 31], [97, 72],
    ],
  },
})
</script>

<template>
  <div class="star-chart" :class="{ 'is-twinkling': active }" aria-hidden="true">
    <i v-for="([x, y], index) in positions" :key="index"
      :style="{ '--x': x + '%', '--y': y + '%', '--phase': -(index * 1.31) + 's' }"></i>
  </div>
</template>
