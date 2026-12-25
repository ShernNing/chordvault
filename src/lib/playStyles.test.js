import { describe, it, expect } from 'vitest'
import { parseRawContent } from './ingestion'
import { chartNotes, playNotes, sectionPlay, styleGuide } from './playStyles'
import { STYLES } from './voicings/worship'
import { TONE_TAGS } from './egParts'
import { SUGGEST_PLANS } from './egSuggest'

const KINDS = ['intro', 'verse', 'verseLater', 'prechorus', 'chorus', 'bridge', 'instrumental', 'outro']

describe('play styles', () => {
  it.each(STYLES.map((s) => s.id))('%s covers every section, with tone tags the parts editor knows', (id) => {
    const texts = KINDS.map((k) => sectionPlay(id, k))
    for (const { tags, text } of texts) {
      expect(text).toBeTruthy()
      expect(tags.length).toBeGreaterThan(0)
      for (const t of tags) expect(TONE_TAGS).toContain(t)
    }
    expect(new Set(texts.map((t) => t.text)).size).toBe(KINDS.length)
    const g = styleGuide(id, { bpm: 72, key: 'G' })
    expect(g.touch.length).toBeGreaterThan(0)
    expect(g.setup.length).toBeGreaterThan(0)
    expect(SUGGEST_PLANS.some((p) => p.id === id)).toBe(true)
  })
  it('gives the first verse and later verses different notes, repeats the same', () => {
    const [v1, , v2, , again] = playNotes(['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Verse 1'], 'ambient')
    expect(v2.text).not.toBe(v1.text)
    expect(again.text).toBe(v1.text)
  })
  it('ties chart notes to the header lines, and survives songs without any', () => {
    const parsed = parseRawContent('[Verse 1]\nG  C\nline\n\n[Chorus]\nC  D\nline')
    const notes = chartNotes(parsed, 'ambient')
    expect([...notes.keys()].map((i) => parsed[i].type)).toEqual(['section_header', 'section_header'])
    expect(chartNotes(null, 'ambient').size).toBe(0)
  })
  it('works out the delay from the tempo and the held notes from the key', () => {
    const delay = (o) => styleGuide('ambient', o).setup.find(([w]) => w === 'Delay')[1]
    expect(delay({ bpm: 72 })).toContain('625 ms')
    expect(delay({})).not.toContain('ms')
    expect(styleGuide('ambient', { key: 'Bb' }).under).toContain('Bb and F')
    expect(styleGuide('ambient', {}).under).toBeNull()
    expect(styleGuide('ring', { key: 'G' }).under).toBeNull()
  })
})
