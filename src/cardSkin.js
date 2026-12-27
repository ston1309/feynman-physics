import { inject } from 'vue'

export const cardSkinKey = Symbol('cardSkin')
export const detectivePortraits = ['conan', 'haibara', 'heiji', 'ran', 'megure', 'agasa', 'shinichi']
export const damPortraits = ['vyron', 'luna', 'stinger', 'shepherd', 'hackclaw']
export const physicsPortraits = [3, 6, 9, 4, 25, 12]

export function skinCount(style) {
  if (style === 'detective') return detectivePortraits.length
  if (style === 'dam') return damPortraits.length
  return physicsPortraits.length
}

// A date picks the same artwork across reloads and devices.
export function dailySkinIndex(day, style) {
  let value = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000) >>> 0
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) % skinCount(style)
}

export function useCardSkin() {
  return inject(cardSkinKey, { style: { value: 'physics' } })
}
