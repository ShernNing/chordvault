import { describe, it, expect } from 'vitest'
import { applyArrangement } from './arrangement'
import { parseRawContent } from './ingestion'
import { chartSections, sectionAt, shortName } from './sectionNav'

describe('short section names', () => {
  it.each([
    ['Verse', 'V'], ['Verse 1', 'V1'], ['VERSE 2', 'V2'], ['Verse 1a', 'V1a'],
    ['Pre-Chorus', 'PC'], ['Pre Chorus 2', 'PC2'], ['Prechorus', 'PC'], ['Post-Chorus', 'Post'],
    ['Chorus x2', 'C'], ['Chorus 2 (x4)', 'C2'], ['Chorus (2x)', 'C'], ['Bridge 1', 'B1'],
    ['Intro', 'In'], ['Outro', 'Out'], ['Instrumental', 'Inst'], ['Interlude', 'Int'],
    ['Tag', 'Tag'], ['Spontaneous', 'Spon'], ['V1', 'V1'],
  ])('%s is %s', (name, short) => expect(shortName(name)).toBe(short))
})

describe('sections of a chart', () => {
  const content = parseRawContent('G  D\nstart\n\n[Verse 1]\nG  D\nline\n\n[Chorus]\nC  D\nline')
  it('lists the headings, leaving out lines before the first', () => {
    expect(chartSections(content)).toEqual([
      { name: 'Verse 1', short: 'V1', nth: 1 }, { name: 'Chorus', short: 'C', nth: 1 },
    ])
    expect(chartSections(null)).toEqual([])
  })
  it('lists repeats of a rearranged song one by one', () => {
    const arranged = applyArrangement(content, [{ index: 2, repeat: 2 }, { index: 1, repeat: 1 }])
    expect(chartSections(arranged).map((s) => [s.short, s.nth])).toEqual([['C', 1], ['C', 2], ['V1', 1]])
  })
})

describe('the section being read', () => {
  it('is the last heading near the top', () => {
    expect(sectionAt([24, 300, 600], 500)).toBe(0)
    expect(sectionAt([-300, 90, 400], 500)).toBe(1)
    expect(sectionAt([200, 400], 500)).toBe(-1)
  })
  it('is the last one at the end of the chart', () => {
    expect(sectionAt([-300, 90, 400], 500, { atEnd: true })).toBe(2)
  })
  it('is the first one at the very top, however short it is', () => {
    expect(sectionAt([24, 100, 400], 640, { atStart: true })).toBe(0)
    expect(sectionAt([24, 100, 400], 640)).toBe(1)
  })
})
