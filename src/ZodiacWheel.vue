<script setup>
import { ref } from 'vue'
import { useVisibleMotion } from './useVisibleMotion'

const wheel = ref(null)
const wheelVisible = useVisibleMotion(wheel)

const signs = [
  ['Aries', 'M12 21V9c0-7-9-8-9-2 0 2 1 4 3 5M12 9c0-7 9-8 9-2 0 2-1 4-3 5'],
  ['Taurus', 'M2 3c5 0 4 7 10 7s5-7 10-7M18 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z'],
  ['Gemini', 'M3 4c6 3 12 3 18 0M3 20c6-3 12-3 18 0M8 6v12M16 6v12'],
  ['Cancer', 'M9 6c3-3 8-3 12 0M3 18c4 3 9 3 12 0M10 9a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM22 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  ['Leo', 'M9 15c0-4-3-6-3-9a5 5 0 0 1 10 0c0 4-4 8-4 12 0 4 6 4 8 0M9 15a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z'],
  ['Virgo', 'M2 6c2 0 3 1 3 4v9M5 10c0-5 5-5 5 0v9M10 10c0-5 5-5 5 0v5c0 5 4 7 7 7M15 15c0-7 7-7 7-2 0 4-6 6-10 8'],
  ['Libra', 'M3 19h18M3 14h5a5 5 0 1 1 8 0h5'],
  ['Scorpio', 'M1 5c3 0 4 1 4 4v9M5 9c0-5 5-5 5 0v9M10 9c0-5 5-5 5 0v8c0 4 4 4 7 2M19 17l3 2-2 3'],
  ['Sagittarius', 'M4 20 20 4M12 4h8v8M6 10l8 8'],
  ['Capricorn', 'M2 6c3 0 4 3 4 6v6M6 12c0-7 6-8 7-2l1 6c1 6 8 6 8 1 0-4-6-4-7 0l-2 5'],
  ['Aquarius', 'm2 9 4-4 4 4 4-4 4 4 4-4M2 18l4-4 4 4 4-4 4 4 4-4'],
  ['Pisces', 'M4 3c5 5 5 13 0 18M20 3c-5 5-5 13 0 18M3 12h18'],
]

const starFigures = [
  [[-22, 8], [-10, -6], [8, -10], [21, -15]],
  [[-25, -17], [-10, 1], [3, 12], [10, -8], [24, -19]],
  [[-18, 19], [-14, 2], [-22, -15], [2, -15], [5, 1], [20, 16]],
  [[-17, 14], [-2, 1], [-12, -17], [-2, 1], [17, 10]],
  [[-25, 14], [-23, 0], [-13, -10], [5, -5], [12, 7], [23, -3], [17, -19], [5, -5]],
  [[-24, -13], [-13, -5], [0, -3], [12, 6], [24, 0], [12, 6], [1, 21]],
  [[-16, 4], [-3, -17], [15, -9], [18, 10], [-16, 4], [-10, 20]],
  [[-25, -5], [-13, -11], [-7, 1], [7, 8], [12, 21], [26, 16], [24, 4]],
  [[-24, 3], [-10, -8], [3, -5], [9, -19], [19, -7], [11, 8], [3, -5], [11, 8], [21, 15]],
  [[-26, -6], [-11, 11], [8, 14], [24, -10], [6, -5], [-26, -6]],
  [[-26, -2], [-12, -9], [-1, 0], [8, -10], [22, -5], [8, -10], [12, 11], [22, 19]],
  [[-28, -7], [-18, -15], [-9, -7], [-17, 0], [-28, -7], [-17, 0], [2, 5], [22, 17], [25, 5]],
]
</script>

<template>
  <svg ref="wheel" class="zodiac-wheel" :class="{ 'is-turning': wheelVisible }"
    viewBox="-360 -360 720 720" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" stroke-width=".65">
      <circle v-for="radius in [351, 339, 296, 225]" :key="radius" :r="radius" />
      <line v-for="tick in 180" :key="tick" x1="0" x2="0" y1="-339"
        :y2="tick % 15 === 0 ? -346 : tick % 5 === 0 ? -344 : -342"
        :opacity="tick % 5 === 0 ? .9 : .55" :transform="'rotate(' + tick * 2 + ')'" />
      <g v-for="([name, path], index) in signs" :key="name" :transform="'rotate(' + index * 30 + ')'">
        <path d="M0-351V-225" opacity=".6" />
        <g transform="rotate(15)">
          <path :d="path" transform="translate(-7.8 -328) scale(.65)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          <text y="-303" text-anchor="middle" fill="currentColor" stroke="none">{{ name.toUpperCase() }}</text>
          <g class="zodiac-constellation" transform="translate(0 -256)">
            <polyline :points="starFigures[index].map(point => point.join(',')).join(' ')" stroke-width=".58" />
            <circle v-for="([x, y], pointIndex) in starFigures[index]" :key="pointIndex"
              :cx="x" :cy="y" r="1.15" fill="currentColor" stroke="none" />
          </g>
        </g>
      </g>
    </g>
  </svg>
</template>
