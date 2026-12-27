import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const cardsFile = new URL('../content/cards.json', import.meta.url)

export function normalizeImageLinks(reference) {
  return reference.replace(/card-images\/laotan-(\d+-\d+-\d+\.jpg)/g, 'card-images/bohe-$1')
}

export function readCards() {
  const entries = JSON.parse(readFileSync(cardsFile, 'utf8'))
  const chapters = new Map()
  const cards = []
  for (const { id, chapterId, section, volume, title, pages } of entries) {
    if (!chapters.has(chapterId)) chapters.set(chapterId, { id: chapterId, title: section, volume })
    const alt = title.replace(/[\[\]]/g, '')
    cards.push({
      id, chapterId, lessonId: null, section, title,
      prompt: `用自己的话讲解「${title}」，说明关键概念、适用条件或解题步骤。`,
      points: [],
      reference: pages.map(page => `![${alt}](card-images/${page.image})`).join('\n\n'),
      start: null, end: null,
    })
  }
  cards.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  const catalog = [...chapters.values()].sort((a, b) => a.id - b.id)
  return { catalog, cards, lessons: [] }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { catalog, cards } = readCards()
  console.log(`合计 ${cards.length} 张卡片 · ${catalog.length} 个专题`)
}
