import { describe, it, expect } from 'vitest'
import {
  splitSections, defaultPlan, applyArrangement, packPlan, unpackPlan, arrangeSlot, planText,
} from './arrangement'

const content = [
  { type: 'section_header', text: 'Verse' },
  { type: 'chord_line', tokens: [{ text: 'G' }] },
  { type: 'lyric_line', text: 'v1' },
  { type: 'blank' },
  { type: 'section_header', text: 'Chorus' },
  { type: 'chord_line', tokens: [{ text: 'C' }] },
  { type: 'lyric_line', text: 'c1' },
]

describe('splitSections', () => {
  it('splits on headers and trims trailing blanks', () => {
    const segs = splitSections(content)
    expect(segs.map((s) => s.label)).toEqual(['Verse', 'Chorus'])
    expect(segs[0].lines.at(-1).type).toBe('lyric_line') // trailing blank removed
  })
  it('captures a pre-header section as Intro', () => {
    const segs = splitSections([
      { type: 'chord_line', tokens: [{ text: 'A' }] },
      { type: 'section_header', text: 'Verse' },
      { type: 'lyric_line', text: 'x' },
    ])
    expect(segs[0].label).toBe('Intro')
  })
})

describe('applyArrangement', () => {
  it('reorders and repeats sections', () => {
    // Chorus, Verse, Chorus×2
    const plan = [
      { index: 1, repeat: 1 },
      { index: 0, repeat: 1 },
      { index: 1, repeat: 2 },
    ]
    const out = applyArrangement(content, plan)
    const headers = out.filter((l) => l.type === 'section_header').map((l) => l.text)
    expect(headers).toEqual(['Chorus', 'Verse', 'Chorus', 'Chorus'])
    // blank separators inserted between sections, not leading
    expect(out[0].type).toBe('section_header')
  })
  it('default plan reproduces the original order', () => {
    const out = applyArrangement(content, defaultPlan(content))
    const headers = out.filter((l) => l.type === 'section_header').map((l) => l.text)
    expect(headers).toEqual(['Verse', 'Chorus'])
  })
  it('empty plan returns original content', () => {
    expect(applyArrangement(content, [])).toBe(content)
  })
})

describe('per-setlist arrangement', () => {
  const sec = (name, lyric) => [
    { type: 'section_header', text: `[${name}]` }, { type: 'lyric_line', text: lyric }, { type: 'blank' },
  ]
  const song = { id: 's', title: 'T', parsed_content: [...sec('Verse 1', 'a'), ...sec('Chorus', 'b'), ...sec('Verse 2', 'c'), ...sec('Chorus', 'd')] }
  const lyrics = (s) => s.parsed_content.filter((l) => l.type === 'lyric_line').map((l) => l.text).join('')
  const plan = [{ index: 0, repeat: 1 }, { index: 3, repeat: 2 }]
  const slot = (extra) => ({ id: 1, song, arrangement: packPlan(song.parsed_content, plan), ...extra })

  it('plays the chosen order and leaves the song alone', () => {
    const before = JSON.stringify(song)
    const out = arrangeSlot(slot())
    expect(lyrics(out.song)).toBe('add')
    expect(out.fullSong).toBe(song)
    expect(JSON.stringify(song)).toBe(before)
    expect(planText(out)).toBe('Verse 1, Chorus ×2')
  })
  it('round-trips, telling sections with the same name apart', () => {
    expect(unpackPlan(song.parsed_content, packPlan(song.parsed_content, plan))).toEqual(plan)
  })
  it('stores nothing when the order is as written', () => {
    expect(packPlan(song.parsed_content, defaultPlan(song.parsed_content))).toBeNull()
    expect(arrangeSlot({ id: 1, song }).song).toBe(song)
    expect(planText(arrangeSlot({ id: 1, song }))).toBeNull()
  })
  it('follows later edits to the song', () => {
    const edited = { ...song, parsed_content: [...sec('Intro', 'i'), ...sec('verse 1', 'A'), ...sec('Chorus', 'B')] }
    expect(lyrics(arrangeSlot(slot({ song: edited })).song)).toBe('ABB')
  })
  it('falls back to the song as written when no section is left, and ignores bad data', () => {
    const other = { ...song, parsed_content: sec('Tag', 'z') }
    expect(arrangeSlot(slot({ song: other })).song).toBe(other)
    for (const arrangement of [null, [], {}, 'x', [null], [{}]]) {
      expect(lyrics(arrangeSlot(slot({ arrangement })).song)).toBe('abcd')
    }
  })
  it('leaves dividers and missing songs alone', () => {
    const divider = { id: 2, song: null, label: 'Response' }
    expect(arrangeSlot(divider)).toBe(divider)
  })
})
