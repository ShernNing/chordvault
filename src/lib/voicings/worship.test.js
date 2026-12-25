import { describe, it, expect } from 'vitest'
import {
  STYLES, chordTones, describeMove, keyTonic, rankShapes, sectionKind, sectionSummary,
  shapesFor, soundingName, voiceContent, voiceSong,
} from './worship'
import { STRING_OPEN_MIDI } from './notes'

const pcs = (frets, root = 0) =>
  frets.flatMap((f, i) => (f == null ? [] : [(STRING_OPEN_MIDI[i] + f - root + 120) % 12]))
const tops = (items) => items.map((i) => {
  const s = i.frets.findLastIndex((f) => f != null)
  return STRING_OPEN_MIDI[s] + i.frets[s]
})
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const up = (key, n) => SHARPS[(keyTonic(key) + n) % 12]
const one = (chords, opts, label = 'Chorus') => voiceSong([{ label, chords }], { style: 'flow', ...opts })[0].items

describe('chordTones', () => {
  it.each([
    ['C', [4]], ['Am', [3]], ['Cadd9', [4, 2]], ['C2', [4, 2]], ['C(add9)', [4, 2]], ['Csus2', [2]],
    ['Dsus', [5]], ['D4', [5]], ['A7sus4', [5, 10]], ['Bm7', [3, 10]], ['Gmaj7', [4, 11]], ['GM7', [4, 11]],
    ['G7', [4, 10]], ['G6', [4, 9]], ['C#m7b5', [3, 10, 6]], ['F#dim', [3, 6]], ['Bdim7', [3, 9, 6]],
    ['Am9', [3, 2, 10]], ['Bbmaj9', [4, 2, 11]], ['Dm11', [3, 5, 10]], ['G+', [4, 8]], ['E5', [0, 7]],
  ])('%s', (name, need) => {
    expect([...chordTones(name).need].sort()).toEqual([...need].sort())
  })
  it('reads the slash bass and rejects words', () => {
    expect(chordTones('D/F#').bass).toBe(6)
    for (const w of ['Hello', 'Goodness', 'Amen', '???', '', null]) expect(chordTones(w)).toBeNull()
  })
})

describe('shapes', () => {
  const names = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'add9', '2', '6', 'dim', 'm7b5', 'aug', '7sus4', 'm9', 'maj9', '5']
  it.each(STYLES.map((s) => s.id))('%s: only the notes the chord allows, always playable, for every root', (style) => {
    for (const key of KEYS) {
      for (const q of names) {
        const chord = key + q
        const list = shapesFor(chord, style, key)
        expect(list.length, chord).toBeGreaterThan(0)
        const t = chordTones(chord)
        for (const { frets, colour } of list) {
          const allowed = [0, ...t.need, ...t.may, ...({ add9: [2], sus2: [2], m7: [10], sus4: [5] }[colour] || [])]
          // Two-note shapes may hold the key's 1 or 5 through the change.
          if (style === 'ambient' && t.plain) allowed.push(...[0, 7].map((n) => (keyTonic(key) + n - t.root + 12) % 12))
          if (colour === 'add9') expect(pcs(frets, t.root)).toContain(4)
          for (const p of pcs(frets, t.root)) expect(allowed, `${chord} ${frets}`).toContain(p)
          const f = frets.filter((x) => x != null)
          expect(Math.max(...f) - Math.min(...f)).toBeLessThanOrEqual(4)
          expect(Math.min(...f)).toBeGreaterThan(0)
        }
      }
    }
  })
  it('Cadd9 really has its 9th', () => {
    for (const { frets } of rankShapes('Cadd9')) expect(pcs(frets)).toEqual(expect.arrayContaining([2, 4]))
  })
})

describe('Ambient', () => {
  it.each(KEYS)('two high notes in %s, one held over most changes, never a jump', (key) => {
    const chords = [up(key, 0), up(key, 5), `${up(key, 9)}m`, up(key, 7)]
    const items = one([...chords, ...chords], { key, style: 'ambient' })
    let held = 0
    items.forEach((it, i) => {
      const on = it.frets.flatMap((f, s) => (f == null ? [] : [s]))
      expect(on).toHaveLength(2)
      expect(on[0]).toBeGreaterThanOrEqual(2)
      expect(it.tones).toBeTruthy()
      if (!i) return
      const prev = items[i - 1].frets
      if (it.frets.some((f, s) => f != null && f === prev[s])) held++
      expect(Math.abs(tops(items)[i] - tops(items)[i - 1])).toBeLessThanOrEqual(4)
    })
    expect(held).toBeGreaterThanOrEqual(5)
  })
  it('keeps the V chord off its 4th when written plain', () => {
    const [, d] = one(['G', 'D', 'Em', 'C'], { key: 'G', style: 'ambient' })
    expect(pcs(d.frets, 2)).not.toContain(5)
  })
  it('plays the written colour when there is one', () => {
    const [c] = one(['Csus4'], { key: 'F', style: 'ambient' })
    expect(pcs(c.frets).some((p) => p === 5 || p === 0)).toBe(true)
    expect(pcs(c.frets)).not.toContain(4)
  })
})

describe('Full chords', () => {
  it.each(KEYS)('1 5 6 4 in %s: every change is small and the top line sings', (key) => {
    const items = one([up(key, 0), up(key, 7), `${up(key, 9)}m`, up(key, 5)], { key })
    expect(items.every((i) => i.colour === null)).toBe(true)
    const t = tops(items)
    for (let i = 1; i < t.length; i++) expect(Math.abs(t[i] - t[i - 1])).toBeLessThanOrEqual(4)
  })
  it('puts a written slash bass at the bottom', () => {
    const [, second] = one(['G', 'D/F#', 'Em'], { key: 'G' })
    expect(pcs(second.frets)[0]).toBe(6)
  })
  it('keeps one shape per chord through a loop, and across matching sections', () => {
    const loop = ['C', 'G', 'D', 'Em']
    const [a, b] = voiceSong([{ label: 'Verse 1', chords: [...loop, ...loop] }, { label: 'Verse 2', chords: [...loop, ...loop] }], { key: 'G', style: 'flow' })
    expect(a.items.slice(0, 4).map((i) => i.frets)).toEqual(a.items.slice(4).map((i) => i.frets))
    expect(b.items.map((i) => i.frets)).toEqual(a.items.map((i) => i.frets))
  })
  it.each(KEYS)('lifts the chorus above the verse in %s', (key) => {
    const loop = [up(key, 0), up(key, 7), `${up(key, 9)}m`, up(key, 5)]
    for (const style of ['flow', 'ring']) {
      const [v, c] = voiceSong([{ label: 'Verse', chords: loop }, { label: 'Chorus', chords: loop }], { key, style })
      const avg = (s) => tops(s.items).reduce((a, b) => a + b, 0) / 4
      // Ringing may stay put when moving would mean letting go of the held notes.
      if (style === 'ring') expect(avg(c)).toBeGreaterThanOrEqual(avg(v))
      else expect(avg(c)).toBeGreaterThan(avg(v))
    }
  })
  it('a pre-chorus climbs rather than sinks', () => {
    const t = tops(one(['Am', 'G/B', 'C', 'D'], { key: 'G' }, 'Pre-Chorus'))
    expect(t[3]).toBeGreaterThanOrEqual(t[0])
    expect(t[3]).toBeGreaterThanOrEqual(t[2])
  })
})

describe('Worship', () => {
  it.each(KEYS)("keeps the key's 1 and 5 sounding over 1 5 6 4 in %s", (key) => {
    const items = one([up(key, 0), up(key, 7), `${up(key, 9)}m`, up(key, 5)], { key, style: 'ring' })
    for (const i of items) {
      expect(pcs(i.frets, keyTonic(key)), i.name).toEqual(expect.arrayContaining([0, 7]))
    }
  })
  it('never suspends a chord whose 3rd is in the bass', () => {
    for (const { colour } of shapesFor('D/F#', 'ring', 'G')) expect(colour).toBeNull()
  })
  it('leaves chords from outside the key, and written colours, alone', () => {
    for (const c of ['F', 'A', 'Gmaj7', 'Dsus4']) {
      for (const { colour } of shapesFor(c, 'ring', 'G')) expect(colour).toBeNull()
    }
  })
  it('uses the relative major for minor keys and copes with no key', () => {
    expect(keyTonic('Em')).toBe(keyTonic('G'))
    expect(one(['G', 'C'], { style: 'ring', key: null }).every((i) => i.frets && !i.colour)).toBe(true)
  })
})

describe('explanations', () => {
  it('names the real chord', () => {
    expect(soundingName('C', 'add9')).toBe('Cadd9')
    expect(soundingName('Em', 'm7')).toBe('Em7')
    expect(soundingName('Bbm/F', 'm7')).toBe('Bbm7/F')
    expect(soundingName('G', null)).toBe('G')
  })
  it('describes moves by string and fret', () => {
    const x = null
    expect(describeMove([x, x, x, 4, 3, 3], [x, x, x, 5, 3, 3])).toBe('Hold strings 1 and 2; move string 3 up 1')
    expect(describeMove([x, x, x, 4, 3, 3], [x, x, x, 6, 5, 5])).toBe('Slide the whole shape up 2')
    expect(describeMove([x, x, x, 4, 3, 3], [x, x, x, 4, 3, 3])).toBe('Same shape')
    expect(describeMove([3, 5, 5, x, x, x], [x, x, x, 4, 3, 3])).toBe('Jump to strings 3, 2 and 1')
    expect(describeMove(null, [x, x, x, 4, 3, 3])).toBe('')
  })
  it('summarises a section from its shapes', () => {
    const items = one(['C', 'G', 'D', 'Em'], { style: 'ring', key: 'G' })
    expect(sectionSummary(items)).toMatch(/^Frets \d+ to \d+\. Strings \d and \d never move$/)
    expect(sectionSummary([])).toBe('')
  })
})

describe('sections', () => {
  it.each([
    ['Verse 1', 'verse'], ['V2', 'verse'], ['Pre-Chorus', 'prechorus'], ['Pre Chorus 2', 'prechorus'], ['Chorus', 'chorus'],
    ['C', 'chorus'], ['Bridge 2', 'bridge'], ['Intro', 'intro'], ['Turnaround', 'instrumental'], ['Tag', 'outro'],
    ['Korus', 'chorus'], ['Bait 1', 'verse'], ['', 'verse'], [null, 'verse'],
  ])('%s → %s', (label, kind) => expect(sectionKind(label)).toBe(kind))

  it('voiceContent keys each chord by line and token, skipping other text', () => {
    const line = (...t) => ({ type: 'chord_line', tokens: t.map((text) => ({ text })) })
    const out = voiceContent([
      line('G'), { type: 'section_header', text: '[Chorus]' }, line('(x2)', 'C', 'C', 'Xyz'), { type: 'lyric_line', text: 'A' },
    ], { key: 'G' })
    expect(out.map((s) => s.label)).toEqual(['', 'Chorus'])
    expect(out[1].items.map((i) => i.slot)).toEqual(['2:1', '2:2'])
    expect(out[1].items[1].move).toBe('Same shape')
    expect(voiceContent(null)).toEqual([])
  })
  it('an unreadable chord leaves a gap, not a wrong shape', () => {
    const items = one(['G', 'Gxyz', 'C'], { key: 'G' })
    expect(items[1].frets).toBeNull()
    expect(items[2].frets).not.toBeNull()
  })
})
