<script setup>
import original from './assets/chapter-atlas.webp'
import mechanics from './assets/mechanics.webp'
import electricity from './assets/electricity.webp'
import lever from './assets/lever.webp'

defineProps({ chapterId: { type: Number, required: true } })

const art = {}
const backgrounds = ['#020f35', '#2a0524', '#022022']
const originalBackgrounds = ['#051439', '#31092b', '#012b2d', '#0a0b38', '#2b0723', '#02251e']

function registerAtlas(image, columns, rows, chapters, rowEdges) {
  chapters.forEach((id, index) => {
    const x = columns === 1 ? 0 : (index % columns) / (columns - 1)
    const row = Math.floor(index / columns)
    const top = rowEdges ? rowEdges[row] : row
    const height = rowEdges ? rowEdges[row + 1] - top : 1
    const totalHeight = rowEdges ? rowEdges[rows] : rows
    const y = rows === 1 ? 0 : top / (totalHeight - height)
    art[id] = {
      '--art-color': image === original ? originalBackgrounds[index] : backgrounds[index % 3],
      backgroundImage: 'url(' + image + ')',
      backgroundSize: columns * 100 + '% ' + totalHeight / height * 100 + '%',
      backgroundPosition: x * 100 + '% ' + y * 100 + '%',
    }
  })
}

registerAtlas(original, 3, 2, [3, 6, 9, 4, 25, 12])
registerAtlas(mechanics, 5, 4, [
  1, 2, 5, 7, 8,
  10, 11, 13, 14, 15,
  16, 17, 18, 19, 20,
  21, 22, 23, 24, 27,
], [0, 280, 560, 825, 1122])
registerAtlas(electricity, 6, 3, [
  28, 29, 30, 31, 32, 33,
  34, 35, 36, 37, 38, 39,
  40, 41, 42, 43, 44,
])
registerAtlas(lever, 1, 1, [26])
art[26]['--art-color'] = '#011f1c'
</script>

<template>
  <span class="chapter-art" :style="art[chapterId]" aria-hidden="true"></span>
</template>
