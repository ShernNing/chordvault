import { describe, it, expect } from 'vitest'
import { changeShape, isAutoLabel, likelyStyle, sectionChords, writtenChord } from './egShapes'
import { suggestPart } from './egSuggest'
import { parseRawContent } from './ingestion'
import { formatFrets } from './voicings/notes'

const x = null
const SONG = parseRawContent('[Chorus]\nG   D   Em   C\nsome words here\n\n[Bridge]\nC   G/B\nmore words here')
const chords = sectionChords(SONG).get('chorus')
const G5 = { name: 'G5', frets: [x, x, 5, 7, 8, x], colour: 'five' }
const part = (style = 'ring') => suggestPart(SONG, style, { key: 'G' }).entries.filter((e) => e.section === 'Chorus' && e.type === 'chord')
const opts = { chords, style: 'ring', key: 'G', section: 'Chorus' }

describe('electric part shapes', () => {
  it('knows the written chord behind what is played', () => {
    expect(chords).toEqual(['G', 'D', 'Em', 'C'])
    expect(writtenChord('Cadd9', chords)).toBe('C')
    expect(writtenChord('G5', chords)).toBe('G')
    expect(writtenChord('Bm', chords)).toBe('Bm')
  })
  it('works out the style a suggested part was made in', () => {
    for (const style of ['ambient', 'open', 'high', 'flow', 'rhythm']) expect(likelyStyle(part(style), chords, 'G', 'ring'), style).toBe(style)
  })
  it('changes one shape and leaves the rest', () => {
    const before = part()
    const changed = changeShape(before, before[0].id, G5, opts)
    expect(changed.find((e) => e.id === before[0].id)).toMatchObject({ chord: 'G5', frets: G5.frets, picked: true })
    for (const e of changed.slice(1)) expect(e.frets).toEqual(before.find((b) => b.id === e.id).frets)
  })
  it('re-fits the others when asked, but never one picked before', () => {
    const before = part()
    const apply = (list, changed) => list.map((e) => changed.find((c) => c.id === e.id) || e)
    const one = apply(before, changeShape(before, before[0].id, G5, { ...opts, fit: true }))
    expect(one.map((e) => formatFrets(e.frets))).toEqual(['x x 5 7 8 x', 'x x 7 7 8 x', 'x x 9 7 8 x', 'x x 10 7 8 x'])
    expect(one[1].label).toMatch(/^Hold strings 2 and 3/)
    const two = apply(one, changeShape(one, one[3].id, { name: 'C', frets: [x, x, 10, 9, 8, x], colour: null }, { ...opts, fit: true }))
    expect(formatFrets(two[0].frets)).toBe('x x 5 7 8 x')
    expect(formatFrets(two[3].frets)).toBe('x x 10 9 8 x')
  })
  it("rewrites the app's own notes and never a player's", () => {
    for (const style of ['best', 'ambient', 'ring', 'open', 'high', 'rhythm']) for (const e of part(style)) expect(isAutoLabel(e.label), e.label).toBe(true)
    expect(isAutoLabel('Hold this one until the drums come in')).toBe(false)
    const mine = part().map((e) => ({ ...e, label: 'Swell in' }))
    for (const e of changeShape(mine, mine[0].id, G5, { ...opts, fit: true })) expect(e.label).toBe('Swell in')
  })
  it('puts shapes saved on the chart into a suggested part', () => {
    const slot = '1:0'
    const { entries } = suggestPart(SONG, 'ring', { key: 'G', picks: { [slot]: { ...G5, name: 'G', displayedName: 'G5' } }, plan: { bridge: { style: 'rhythm' } } })
    expect(entries[0]).toMatchObject({ chord: 'G5', frets: G5.frets })
    expect(entries.filter((e) => e.section === 'Bridge').every((e) => e.frets[5] == null && e.frets[4] == null)).toBe(true)
  })
})
