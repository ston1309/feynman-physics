import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import chapters from '../content/chapters.mjs'

const sourceFile = new URL('../content/八年级物理原文逐项转写.md', import.meta.url)

export function readCards() {
  const lines = readFileSync(sourceFile, 'utf8').split(/\r?\n/)
  const catalog = []
  const cards = []
  const lessons = []

  for (const [index, [id, title, icon, sections]] of chapters.entries()) {
    catalog.push({ id, title, icon, volume: id === 6 ? '八年级下册' : '八年级上册' })
    const chapterEnd = chapters[index + 1]?.[3][0][0] ?? lines.length + 1
    for (const [sectionIndex, [sectionStart, section, entries]] of sections.entries()) {
      const end = sections[sectionIndex + 1]?.[0] ?? chapterEnd
      const lessonId = `${id}-${sectionIndex + 1}`
      lessons.push({ id: lessonId, chapterId: id, title: section, start: sectionStart, end: end - 1,
        reference: lines.slice(sectionStart - 1, end - 1).join('\n').trim() })
      for (const [cardIndex, [start, title, prompt, points]] of entries.entries()) {
        const next = entries[cardIndex + 1]?.[0] ?? end
        // Keep the source range, including examples and illustrations, available after practice.
        const reference = lines.slice(start - 1, next - 1).join('\n').trim()
        if (start < sectionStart || next <= start || next > end || !reference) {
          throw new Error(`Invalid source range for ${title}`)
        }
        cards.push({ id: `source-${start}`, chapterId: id, lessonId, section, title, prompt,
          points: points.split('|'), start, end: next - 1, reference })
      }
    }
  }
  return { catalog, cards, lessons }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { catalog, cards, lessons } = readCards()
  for (const { id, title } of catalog) {
    console.log(`${title}：${cards.filter(card => card.chapterId === id).length} 张卡片`)
  }
  console.log(`合计 ${cards.length} 张卡片 · ${lessons.length} 节`)
}
