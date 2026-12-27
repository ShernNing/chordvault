import { describe, it, expect } from 'vitest'
import { parseRawContent } from '../ingestion'
import { NO_SHAPES, dropOwn, mergeStores, movedChords, pickShape, readShapes, setSection, unpickShape, voiceWith, writeOwn, writeShapes } from './songShapes'
import { sectionSets, shapeOptions, stringsName } from './switching'
import { moveCost, planKey, voiceSong } from './worship'
import { formatFrets } from './notes'

const x = null
const G5 = { frets: [x, x, 5, 7, 8, x], colour: 'five' }
const SONG = parseRawContent('[Verse]\nG   D   Em   C\nline one of the song\n\n[Chorus]\nG   D   Em   C\nline two\nG   D   Em   C\nline three\n\n[Bridge]\nC   G\nline four\n\n[Chorus]\nG   D   Em   C\nagain')
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const at = (key, n) => NAMES[(NAMES.indexOf(key) + n) % 12]
const voice = (state, style = 'ring', key = 'G') => voiceWith(SONG, { style, key, ...state })
const frets = (section) => section.items.map((i) => formatFrets(i.frets))
const hand = (f) => Math.min(...f.filter((v) => v != null))

describe('picking a shape', () => {
  const before = voice(NO_SHAPES)
  const slot = before[1].items[0].slot

  it('changes that chord in every matching section, and nowhere else', () => {
    const after = voice(pickShape(NO_SHAPES, before, slot, G5))
    for (const s of [after[1], after[3]]) {
      for (const i of s.items.filter((c) => c.chord === 'G')) expect(i).toMatchObject({ name: 'G5', picked: true, frets: G5.frets })
    }
    expect(frets(after[0])).toEqual(frets(before[0]))
    expect(frets(after[2])).toEqual(frets(before[2]))
  })

  it('moves the chords around it so two strings never move', () => {
    const after = voice(pickShape(NO_SHAPES, before, slot, G5))
    expect(frets(after[1]).slice(0, 4)).toEqual(['x x 5 7 8 x', 'x x 7 7 8 x', 'x x 9 7 8 x', 'x x 10 7 8 x'])
    expect(after[1].items[1].move).toBe('Hold strings 2 and 3; move string 4 up 2')
    expect(movedChords(before, after)).toEqual(['D', 'Em', 'C'])
  })

  it('can change one place only, leaving the same chord elsewhere alone', () => {
    const after = voice(pickShape(NO_SHAPES, before, slot, G5, false))
    expect(after[1].items.filter((i) => i.picked)).toHaveLength(1)
    expect(frets(after[1])[4]).toBe(frets(before[1])[4])
    expect(frets(after[3])).toEqual(frets(before[3]))
  })

  it('never moves another picked shape', () => {
    let state = pickShape(NO_SHAPES, before, slot, G5)
    const c = { frets: [x, x, x, 5, 5, 3], colour: null }
    state = pickShape(state, voice(state), before[1].items[3].slot, c)
    const after = voice(state)[1]
    expect(frets(after)[0]).toBe('x x 5 7 8 x')
    expect(frets(after)[3]).toBe('x x x 5 5 3')
  })

  it('goes back to the suggestion', () => {
    const state = pickShape(NO_SHAPES, before, slot, G5)
    expect(unpickShape(state, voice(state), slot)).toEqual(NO_SHAPES)
  })

  it('ignores a pick whose place now holds another chord', () => {
    const [d] = before[1].items.filter((i) => i.chord === 'D')
    const picks = { [d.slot]: { name: 'G', frets: G5.frets, displayedName: 'G5' } }
    expect(voice({ picks, plan: {} }).map(frets)).toEqual(before.map(frets))
  })
})

describe('flow around a pick', () => {
  it.each(NAMES)('stays connected in %s, in every style', (key) => {
    const chords = [at(key, 0), at(key, 7), `${at(key, 9)}m`, at(key, 5)]
    for (const style of ['best', 'open', 'high', 'ring', 'flow']) for (const which of [0, 1, 2, 3]) {
      for (const option of shapeOptions(chords[which], { style, key }).groups.filter((g) => g.kind === 'open').flatMap((g) => g.items)) {
        const pins = [...chords, ...chords].map((c) => (c === chords[which] ? { name: c, ...option } : null))
        const [{ items }] = voiceSong([{ label: 'Chorus', chords: [...chords, ...chords], pins }], { style, key })
        // A pick at either end of the neck is a reach by choice; allow one fret more.
        const edge = hand(option.frets) < 3 || Math.max(...option.frets) > 12
        const biggest = Math.max(...items.slice(1).map((it, i) => Math.abs(hand(it.frets) - hand(items[i].frets))))
        expect(biggest, `${style} ${items.map((i) => formatFrets(i.frets)).join(' | ')}`).toBeLessThanOrEqual(edge ? 7 : 6)
      }
    }
  })
  it('copes with a pick on a chord the app cannot read, and with no key', () => {
    const [{ items }] = voiceSong([{ label: '', chords: ['Gxyz', 'C'], pins: [{ name: 'Gxyz', ...G5 }, null] }], { style: 'flow' })
    expect(items[0].frets).toEqual(G5.frets)
    expect(items[1].frets).toBeTruthy()
  })
})

describe('sets for a section', () => {
  const chords = ['G', 'D', 'Em', 'C']
  it.each(['best', 'open', 'high', 'ring', 'flow', 'ambient', 'rhythm'])('%s offers several connected ones, each a real change', (style) => {
    for (const key of NAMES) {
      const list = [at(key, 0), at(key, 7), `${at(key, 9)}m`, at(key, 5)]
      const sets = sectionSets('Chorus', list, { style, key })
      expect(sets.length, key).toBeGreaterThanOrEqual({ rhythm: 2, high: 1 }[style] ?? 3)
      expect(sets.length).toBeLessThanOrEqual(6)
      expect(sets[0].area).toBeNull()
      expect(new Set(sets.map((s) => s.shapes.map(String).join('|'))).size).toBe(sets.length)
      for (const s of sets.slice(1)) {
        // Every set after the suggestion stays on one group of strings.
        expect(new Set(s.shapes.map((f) => f.map((v) => v != null).join())).size).toBe(1)
      }
    }
  })
  it('always has a set of open fifths on the top three strings', () => {
    for (const key of NAMES) {
      const sets = sectionSets('Chorus', [at(key, 0), at(key, 7), `${at(key, 9)}m`, at(key, 5)], { style: 'open', key })
      expect(sets.map((s) => stringsName(s.shapes)), key).toEqual(expect.arrayContaining(['top strings', 'middle strings', 'low strings']))
    }
    const top = sectionSets('Chorus', chords, { style: 'open', key: 'G' }).find((s) => stringsName(s.shapes) === 'top strings')
    expect(top.shapes.map(formatFrets).slice(0, 2)).toEqual(['x x x 7 8 10', 'x x x 7 10 10'])
  })
  it('names the strings only when the whole set shares them', () => {
    expect(stringsName([[x, x, 5, 7, 8, x], [x, x, x, 7, 8, 10]])).toBe('')
    expect(stringsName([])).toBe('')
  })
  it('is what the chart then shows, in any key', () => {
    const before = voice(NO_SHAPES, 'open')
    const [, second] = sectionSets('Chorus', chords, { style: 'open', key: 'G' })
    const state = setSection(NO_SHAPES, before, 'Chorus', { area: second.area }, 'open')
    const after = voice(state, 'open')
    expect(after[1].items.slice(0, 4).map((i) => i.frets)).toEqual(second.shapes)
    expect(frets(after[3])).toEqual(frets(after[1]).slice(0, 4))
    expect(frets(after[0])).toEqual(frets(before[0]))
  })
  it('gives one section its own style, dropping its picks but no others', () => {
    const before = voice(NO_SHAPES)
    let state = pickShape(NO_SHAPES, before, before[0].items[0].slot, G5)
    state = pickShape(state, voice(state), before[1].items[0].slot, G5)
    const next = setSection(state, voice(state), 'chorus', { style: 'rhythm' }, 'ring')
    expect(Object.keys(next.picks)).toEqual([before[0].items[0].slot])
    const after = voice(next)
    expect(after.map((s) => s.style)).toEqual(['ring', 'rhythm', 'ring', 'rhythm'])
    expect(setSection(next, after, 'Chorus', { style: 'ring' }, 'ring').plan).toEqual({})
  })
  it('treats headings as the same section however they are written', () => {
    expect(planKey('[Chorus]')).toBe(planKey('chorus:'))
    expect(sectionSets('Chorus', ['???'], { style: 'open' })).toEqual([])
  })
})

describe('options for one chord', () => {
  const prev = [x, x, 7, 7, 8, x]
  it('offers x x 5 7 8 x for G in every style', () => {
    for (const style of ['open', 'ring', 'flow', 'ambient', 'rhythm']) {
      const open = shapeOptions('G', { style, key: 'G', prev, next: prev }).groups.find((g) => g.id === 'open')
      expect(open.items.map((c) => formatFrets(c.frets))).toContain('x x 5 7 8 x')
    }
  })
  it('lists the top string fifths by themselves, for every root', () => {
    const top = (chord, style = 'ring') => shapeOptions(chord, { style, key: 'G' }).groups.find((g) => g.id === 'open-top')?.items || []
    for (const style of ['open', 'ring', 'flow', 'ambient', 'rhythm']) {
      expect(top('G', style).map((c) => formatFrets(c.frets))).toContain('x x x 7 8 10')
      expect(top('D', style).map((c) => formatFrets(c.frets))).toContain('x x x 7 10 10')
    }
    // Both kinds everywhere they fit below the 15th fret: [0, 1, 3] and [0, 3, 3] from the first finger.
    for (const n of NAMES) for (const q of ['', 'm']) {
      const kinds = top(n + q).map((c) => c.frets.slice(3).map((f) => f - c.frets[3]).join())
      expect(kinds, n + q).toContain('0,1,3')
      expect(kinds, n + q).toContain('0,3,3')
    }
  })
  it('follows a pick off the top strings in High fifths, and comes back without it', () => {
    const go = (pin) => voiceSong([{ label: 'Chorus', chords: ['G', 'D', 'Em', 'C'], pins: [pin, null, null, null] }], { style: 'high', key: 'G' })[0].items.map((i) => i.frets)
    expect(stringsName(go({ name: 'G', ...G5 }))).toBe('middle strings')
    expect(stringsName(go({ name: 'G', frets: [x, x, x, 7, 8, 10], colour: 'five' }))).toBe('top strings')
    expect(stringsName(go(null))).toBe('top strings')
  })
  it('puts the top strings first when High fifths is the style', () => {
    const { groups } = shapeOptions('G', { style: 'high', key: 'G' })
    expect(groups[0].id).toBe('open-top')
    expect(formatFrets(groups[0].items[0].frets)).toBe('x x x 7 8 10')
  })
  it('brings the next chord onto the top strings with it', () => {
    const { best } = shapeOptions('D', { style: 'ring', key: 'G', prev: [x, x, x, 7, 8, 10] })
    expect(formatFrets(best[0].frets)).toBe('x x x 7 10 10')
    for (const key of NAMES) {
      const loop = [at(key, 0), at(key, 7), `${at(key, 9)}m`, at(key, 5)]
      const g = shapeOptions(loop[0], { style: 'open', key }).groups.find((o) => o.id === 'open-top').items[0]
      const [{ items }] = voiceSong([{ label: 'Chorus', chords: loop, pins: [{ name: loop[0], ...g }, null, null, null] }], { style: 'open', key })
      expect(stringsName(items.map((i) => i.frets)), `${key} ${items.map((i) => formatFrets(i.frets)).join(' | ')}`).toBe('top strings')
    }
  })
  it('leads with what is smoothest from the chords either side', () => {
    const { best } = shapeOptions('G', { style: 'ring', key: 'G', prev, next: prev, current: [x, x, x, 4, 3, 3] })
    const work = (f) => moveCost(prev, f) + moveCost(f, prev)
    expect(best.length).toBeGreaterThan(1)
    for (const c of best) expect(work(c.frets)).toBeLessThan(work([x, x, x, 4, 3, 3]))
    expect(best.some((c) => c.name === 'G' && !c.colour)).toBe(true)
  })
  it('never offers open fifths on a diminished chord, or anything for a word', () => {
    expect(shapeOptions('F#dim', { key: 'G' }).groups.map((g) => g.id)).not.toContain('open')
    expect(shapeOptions('Hello')).toEqual({ best: [], groups: [] })
  })
})

describe('saving', () => {
  const pick = { name: 'G', frets: G5.frets, displayedName: 'G5', colour: 'five' }
  const plan = { chorus: { style: 'open', area: '2,3,4@7' } }
  it('round trips, and keeps other styles, keys and older picks', () => {
    const old = { '1:0': { '0:0': { name: 'C', frets: [x, x, x, 5, 5, 3] } }, 'flow:2': { '0:1': pick } }
    const saved = writeShapes(old, 'ring', 0, { picks: { '1:0': pick }, plan })
    expect(saved).toMatchObject(old)
    expect(readShapes(saved, 'ring', 0)).toEqual({ picks: { '1:0': pick }, plan })
    // Section settings hold in every key; picks are frets, so they do not.
    expect(readShapes(saved, 'ring', 2)).toEqual({ picks: {}, plan })
    expect(readShapes(saved, 'open', 0)).toEqual(NO_SHAPES)
    expect(writeShapes(writeShapes({}, 'open', 0, { picks: {}, plan }), 'open', 0, NO_SHAPES)).toEqual({})
  })
  it('keeps one person\'s choices apart, and forgets them cleanly', () => {
    const shared = { 'ring:0': { '1:0': pick } }
    const own = writeOwn(null, 'ring', 0, NO_SHAPES, shared)
    // Someone who went back to the suggestions must not get the song's pick again.
    expect(readShapes(mergeStores(shared, own), 'ring', 0)).toEqual(NO_SHAPES)
    expect(dropOwn(own, 'ring', 0)).toBeNull()
    expect(dropOwn(own, 'open', 0)).toBe(own)
    const two = writeOwn(own, 'open', 2, { picks: { '1:0': pick }, plan })
    expect(readShapes(dropOwn(two, 'ring', 0), 'open', 2)).toEqual({ picks: { '1:0': pick }, plan })
    expect(dropOwn(null, 'ring', 0)).toBeNull()
  })
  it('keeps nothing on the device that covers nothing', () => {
    // An empty plan left behind would hide section styles the team saves later.
    const own = writeOwn(null, 'ring', 0, { picks: { '1:0': pick }, plan: {} })
    expect(own).toEqual({ 'ring:0': { '1:0': pick } })
    expect(dropOwn(own, 'ring', 1)).toBe(own)
    expect(writeOwn(own, 'ring', 0, NO_SHAPES)).toBeNull()
  })
  it("puts a player's own choices over the song's", () => {
    const shared = { 'ring:0': { a: pick }, plan: { ring: plan, open: plan } }
    const own = { 'ring:0': {}, plan: { ring: {} } }
    expect(readShapes(mergeStores(shared, own), 'ring', 0)).toEqual(NO_SHAPES)
    expect(readShapes(mergeStores(shared, own), 'open', 0).plan).toEqual(plan)
    expect(mergeStores(shared, null)).toBe(shared)
    expect(mergeStores(null, null)).toBeNull()
  })
})
