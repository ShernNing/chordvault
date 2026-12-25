import { describe, it, expect } from 'vitest'
import { parseRawContent } from './ingestion'
import { SUGGEST_PLANS, pickedLine, suggestPart } from './egSuggest'
import { delayTimes } from './playStyles'
import { detectNotes, midisToLick } from './pitchTab'
import { lickToTab, partBlocks, blocksToText, paginateBlocks, pickPart } from './egTab'
import { TONE_TAGS, normalizePart, partSections } from './egParts'
import { parseLickText } from './egLicks'
import { fretToMidi } from './voicings/notes'

const SONG = `[Verse 1]
G        D/F#   Em7   C
Line one of the song here now

[Chorus]
C    D    G    G
Line two

[Verse 1]
G   Bdim
Again`
const parsed = parseRawContent(SONG)

describe('suggestPart', () => {
  const opts = { key: 'G', bpm: 72 }
  const chords = (part, section) => part.entries.filter((e) => e.type === 'chord' && e.section === section)

  it.each(['ambient', 'ring', 'flow', 'rhythm'])('%s: one playable shape per distinct chord per section, with a note', (role) => {
    const part = suggestPart(parsed, role, opts)
    expect(chords(part, 'Verse 1')).toHaveLength(4)
    expect(chords(part, 'Chorus')).toHaveLength(3)
    expect(Object.keys(part.section_notes)).toEqual(['Verse 1', 'Chorus'])
    for (const n of Object.values(part.section_notes)) {
      expect(n.text).toBeTruthy()
      for (const t of n.tags) expect(TONE_TAGS).toContain(t)
    }
    expect(new Set(part.entries.map((e) => e.id)).size).toBe(part.entries.length)
    expect(partSections(part, parsed).map((g) => g.section)).toEqual(['Verse 1', 'Chorus'])
  })
  it('two electrics stay on different strings', () => {
    const { roles } = SUGGEST_PLANS.find((p) => p.id === 'duo')
    const [high, low] = roles.map((r) => suggestPart(parsed, r, opts))
    for (const e of chords(high, 'Chorus')) expect(e.frets.slice(0, 2)).toEqual([null, null])
    for (const e of chords(low, 'Chorus')) expect(e.frets.slice(4)).toEqual([null, null])
    expect(low.section_notes['Verse 1'].tags).toEqual(['Sit out'])
  })
  it('puts a picked line where there is no vocal, else in the chorus', () => {
    const licks = (p) => p.entries.filter((e) => e.type === 'lick').map((e) => e.section)
    expect(licks(suggestPart(parsed, 'ring', opts))).toEqual(['Chorus'])
    const withIntro = parseRawContent(`[Intro]\nG   C   D\n\n${SONG}`)
    expect(licks(suggestPart(withIntro, 'ring', opts))).toEqual(['Intro'])
    expect(licks(suggestPart(withIntro, 'rhythm', opts))).toEqual([])
    expect(pickedLine([[null, null, null, 4, 3, 3]]).map((n) => n.string)).toEqual([3, 5, 4, 5])
  })
  it('gives the delay time for the tempo, and none without one', () => {
    expect(delayTimes(72)).toEqual({ dottedEighth: 625, quarter: 833 })
    expect(delayTimes(null)).toBeNull()
    expect(suggestPart(parsed, 'ring', opts).section_notes.Chorus.text).toContain('625 ms')
    expect(suggestPart(parsed, 'ring', { key: 'G' }).section_notes.Chorus.text).not.toContain('ms')
  })
  it('lyric-only songs give nothing rather than junk', () => {
    expect(suggestPart([{ type: 'lyric_line', text: 'x' }], 'ring').entries).toEqual([])
  })
})

// Plucked-string-ish tone: decaying harmonics.
function play(midis, { rate = 44100, dur = 0.35, noise = 0 } = {}) {
  const n = Math.floor(rate * dur)
  const out = new Float32Array(n * midis.length + rate / 2)
  midis.forEach((m, k) => {
    const hz = 440 * 2 ** ((m - 69) / 12)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      let v = 0
      for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * hz * h * t) / h
      out[k * n + i] = v * 0.3 * Math.exp(-4 * t) * Math.min(1, i / 200) * Math.min(1, (n - i) / 200)
    }
  })
  let seed = 1
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647
    out[i] += noise * (seed / 1073741823.5 - 1)
  }
  return out
}

describe('recording to draft lick', () => {
  const line = [40, 45, 52, 57, 60, 64, 67, 72, 76, 83, 88]
  it.each([44100, 48000])('hears each note across the neck at %i Hz', (rate) => {
    expect(detectNotes(play(line, { rate }), rate).map((n) => n.midi)).toEqual(line)
  })
  it('splits repeated notes and copes with hiss', () => {
    expect(detectNotes(play([64, 64, 67, 67], { noise: 0.01 }), 44100).map((n) => n.midi)).toEqual([64, 64, 67, 67])
  })
  it('silence and noise give no notes', () => {
    expect(detectNotes(new Float32Array(44100), 44100)).toEqual([])
    expect(detectNotes(play([], { noise: 0.05 }), 44100)).toEqual([])
  })
  it('places notes at the right pitch, close together', () => {
    const midis = [64, 67, 69, 72, 69, 67]
    const lick = midisToLick(midis)
    expect(lick.map((n) => fretToMidi(n.string, n.fret))).toEqual(midis)
    const frets = lick.map((n) => n.fret)
    expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(5)
  })
})

describe('tab text', () => {
  it('lines up and wraps', () => {
    const [row] = lickToTab(parseLickText('G 5/7 B 8b e 12'))
    expect(row).toEqual(['e|--------12-|', 'B|-----8b----|', 'G|-5/7-------|', 'D|-----------|', 'A|-----------|', 'E|-----------|'])
    const rows = lickToTab(parseLickText('G ' + '12 '.repeat(60)), 72)
    expect(rows.length).toBeGreaterThan(1)
    for (const l of rows.flat()) expect(l.length).toBeLessThanOrEqual(72)
    expect(rows.flat().join('').match(/12/g)).toHaveLength(60)
  })
  const part = normalizePart({
    id: 'p', name: 'EG 2', position: 0, base_shift: 0, section_notes: { Chorus: { tags: ['Drive'], text: 'Push' } },
    entries: [
      { id: '1', type: 'lick', notes: parseLickText('G 5 7'), label: 'Hook', section: 'Chorus' },
      { id: '2', type: 'chord', chord: 'G', frets: [null, null, null, 4, 3, 3], section: 'Verse 1' },
    ],
  })
  it('follows song order, transposes, and includes tone notes', () => {
    const text = blocksToText(partBlocks({ title: 'T', eg_shift: 0, parsed_content: parsed }, part, { semitones: 2, displayKey: 'A' }))
    expect(text.indexOf('Verse 1')).toBeLessThan(text.indexOf('Chorus'))
    expect(text).toContain('T (A)')
    expect(text).toContain('Drive. Push')
    expect(text).toContain('G|-7-9-|')
    expect(text).toMatch(/A\s+x x x 6 5 5/)
  })
  it('paginates without dropping or splitting blocks', () => {
    const blocks = Array.from({ length: 9 }, (_, i) => Array.from({ length: (i % 4) + 1 }, () => ({ text: String(i) })))
    const pages = paginateBlocks(blocks, 50, () => 10, 5)
    expect(pages.flat()).toEqual(blocks)
    for (const p of pages) expect(p.reduce((h, b) => h + b.length * 10 + 5, -5)).toBeLessThanOrEqual(50)
    expect(pages[0].length).toBeGreaterThan(0)
  })
  it('picks the preferred part, else the first', () => {
    const parts = [part, { ...part, id: 'q', name: 'EG 1', position: 1 }]
    expect(pickPart(parts, 'eg 1').id).toBe('q')
    expect(pickPart(parts, 'EG 9').id).toBe('p')
    expect(pickPart([], 'EG 1')).toBeNull()
  })
})
