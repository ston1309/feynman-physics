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
  position: absolute;
  top: 19%;
  left: 0;
  width: clamp(30px, 7cqw, 96px);
  height: 1px;
  opacity: .65;
  transform: translateX(calc(-100% - 24px));
  background: linear-gradient(90deg, transparent, #e5af687a 48%, #ffe7ae);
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
  background: #fff9de;
  box-shadow: 0 0 5px 1px #ffd48680;
}
.meteor-trail-lower {
  top: 36%;
  animation-duration: 31s;
  animation-delay: 14s;
}
.is-visible .meteor-trail { animation-play-state: running; }
@keyframes meteor-flight {
  0% { transform: translateX(calc(-100% - 24px)); }
  10%, 100% { transform: translateX(calc(100cqw + 24px)); }
}
</style>
