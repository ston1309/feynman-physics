<script setup>
import { ref } from 'vue'
import { useVisibleMotion } from './useVisibleMotion'

const sky = ref(null)
const visible = useVisibleMotion(sky)
</script>

<template>
  <div ref="sky" class="meteor-backdrop" :class="{ 'is-visible': visible }" aria-hidden="true">
    <i class="meteor-trail"></i>
    <i class="meteor-trail meteor-trail-lower"></i>
  </div>
</template>

<style scoped>
.meteor-backdrop { position: absolute; inset: 0; pointer-events: none; }
.meteor-trail {
  --flight: 69cqw;
  --fall: 54px;
  position: absolute;
  top: 19%;
  left: 0;
  width: clamp(35px, 8cqw, 112px);
  height: 1px;
  opacity: 0;
  background: linear-gradient(90deg, transparent, #c3965e54 48%, #ffdf9eda);
  animation: meteor-flight 23s linear 3.5s infinite paused;
}
.meteor-trail::after {
  content: "";
  position: absolute;
  right: 0;
  top: -1px;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #fff0bd;
  box-shadow: 0 0 7px 2px #e7b76d88;
}
.meteor-trail-lower {
  --flight: 89cqw;
  --fall: 72px;
  top: 36%;
  animation-duration: 31s;
  animation-delay: 14s;
}
.is-visible .meteor-trail { animation-play-state: running; }
@keyframes meteor-flight {
  0% { opacity: 0; transform: translateX(-100%) rotate(8deg); }
  2% { opacity: .68; }
  5% { opacity: .46; }
  8%, 100% { opacity: 0; transform: translate(var(--flight), var(--fall)) rotate(8deg); }
}
</style>
