import { computed, onMounted, onUnmounted, ref } from 'vue'

export function useVisibleMotion(element, threshold = 0) {
  const inView = ref(false)
  const pageVisible = ref(false)
  let observer

  function updateVisibility() {
    pageVisible.value = !document.hidden
  }

  onMounted(() => {
    updateVisibility()
    document.addEventListener('visibilitychange', updateVisibility)
    observer = new IntersectionObserver(([entry]) => {
      inView.value = entry.isIntersecting && entry.intersectionRatio >= threshold
    }, { threshold })
    observer.observe(element.value)
  })

  onUnmounted(() => {
    observer?.disconnect()
    document.removeEventListener('visibilitychange', updateVisibility)
  })

  return computed(() => inView.value && pageVisible.value)
}
