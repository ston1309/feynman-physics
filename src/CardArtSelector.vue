<script setup>
const model = defineModel({ type: String, required: true })
</script>

<template>
  <label class="art-selector">
    <select v-model="model" aria-label="切换风格">
      <option value="physics">塔罗</option>
      <option value="detective">侦探</option>
      <option value="dam">大坝</option>
    </select>
  </label>
</template>
