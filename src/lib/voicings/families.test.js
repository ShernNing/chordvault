import { beforeAll, describe, it, expect } from 'vitest'
import { chordTones, colourText, rankShapes, shapesFor, soundingName, voiceSong } from './worship'
import { lowFifths, lowTriads, octaves, openFifths, wideTriads } from './families'
import { STRING_OPEN_MIDI, formatFrets } from './notes'
import { fingersNeeded, isPlayable, reachMm } from './playability'

const x = null
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const list = (shapes) => shapes.map((s) => formatFrets(s.frets))
const pcs = (frets, root) => frets.flatMap((f, i) => (f == null ? [] : [(STRING_OPEN_MIDI[i] + f - root + 120) % 12]))
const of = (build, name, ...rest) => list(build(chordTones(name), ...rest))

describe('playability', () => {
  it('measures the stretch in millimetres, not frets', () => {
    expect(reachMm([x, x, 1, x, 5, x])).toBeGreaterThan(105)
    expect(reachMm([x, x, 9, x, 13, x])).toBeLessThan(85)
    expect(isPlayable([x, x, 5, 4, 3, 1])).toBe(false)
  })
  it('counts a barre as one finger, unless a lower note breaks it', () => {
    expect(fingersNeeded([x, x, x, 5, 5, 5])).toBe(1)
    expect(fingersNeeded([x, x, 5, 3, 5, x])).toBe(3)
    expect(fingersNeeded([x, x, 5, 7, 8, x])).toBe(3)
  })
})

describe('open fifths', () => {
  it('has x x 5 7 8 x for G, major or minor', () => {
    for (const g of ['G', 'Gm', 'G7', 'Gmaj7', 'Gm7', 'G/B', 'G5']) expect(of(openFifths, g), g).toContain('x x 5 7 8 x')
    expect(rankShapes('G', { style: 'open', key: 'G' }).map((s) => formatFrets(s.frets))).toContain('x x 5 7 8 x')
  })
  it('has the same shape for all 12 roots', () => {
    NAMES.forEach((name) => {
      const shape = of(openFifths, name).map((s) => s.split(' '))
        .find(([, a, d, g, b, e]) => a === 'x' && e === 'x' && d !== 'x' && g - d === 2 && b - d === 3)
      expect(shape, name).toBeTruthy()
    })
  })
  it('is never offered where the 5th would be a wrong note', () => {
    for (const q of ['dim', 'm7b5', 'aug', 'dim7', '7#5']) expect(of(openFifths, `G${q}`), q).toEqual([])
    // The style still gives those chords a real shape.
    expect(shapesFor('Gdim', 'open').length).toBeGreaterThan(0)
  })
  it('keeps a written colour, and adds the 9th only on the 1 and 4', () => {
    for (const { frets } of openFifths(chordTones('Dsus4'))) expect(new Set(pcs(frets, 2))).toEqual(new Set([0, 5, 7]))
    for (const { frets } of openFifths(chordTones('Cadd9'))) expect(new Set(pcs(frets, 0))).toEqual(new Set([0, 2, 7]))
    const colours = (name, key) => new Set(openFifths(chordTones(name), chordTones(key).root).map((s) => s.colour))
    expect(colours('D', 'D')).toContain('sus2')
    expect(colours('D', 'A')).toContain('sus2')
    expect(colours('D', 'G')).toEqual(new Set(['five']))
    expect(colours('Dm', 'C')).toEqual(new Set(['five']))
  })
  it('is named for what it is', () => {
    expect(soundingName('G', 'five')).toBe('G5')
    expect(soundingName('Bbm7/F', 'five')).toBe('Bb5')
    expect(soundingName('Cadd9', 'sus2')).toBe('Csus2')
    expect(soundingName('G', 'octave')).toBe('G octaves')
    expect(colourText('five', 'G')).toMatch(/no 3rd/)
    expect(colourText('five', 'G7')).toMatch(/7th/)
  })
  it.each(NAMES)('flows through 1 5 6 4 in %s on one set of strings', (key) => {
    const at = (n) => NAMES[(NAMES.indexOf(key) + n) % 12]
    for (const label of ['Verse', 'Chorus']) {
      const items = voiceSong([{ label, chords: [at(0), at(7), `${at(9)}m`, at(5)] }], { style: 'open', key })[0].items
      const strings = items.map((i) => i.frets.map((f) => (f == null ? 0 : 1)).join(''))
      expect(new Set(strings).size, items.map((i) => formatFrets(i.frets)).join(' | ')).toBe(1)
      items.slice(1).forEach((it, i) => {
        const hand = (f) => Math.min(...f.filter((v) => v != null))
        expect(Math.abs(hand(it.frets) - hand(items[i].frets))).toBeLessThanOrEqual(5)
      })
    }
  })
})

describe('open fifths in a loop', () => {
  it('come round to the same shapes, and never climb away', () => {
    for (const key of NAMES) {
      const at = (n) => NAMES[(NAMES.indexOf(key) + n) % 12]
      const loop = [at(0), at(7), `${at(9)}m`, at(5)]
      for (const label of ['Verse', 'Chorus']) {
        const go = (chords) => list(voiceSong([{ label, chords }], { style: 'open', key })[0].items)
        const once = go(loop)
        expect(go([...loop, ...loop, ...loop.slice(0, 2)])).toEqual([...once, ...once, ...once.slice(0, 2)])
      }
    }
  })
  it('gives G D Em C the shapes a player would reach for', () => {
    const [{ items }] = voiceSong([{ label: 'Chorus', chords: ['G', 'D', 'Em', 'C'] }], { style: 'open', key: 'G' })
    expect(list(items)).toEqual(['x x 5 7 8 x', 'x x 7 7 10 x', 'x x 9 9 12 x', 'x x 5 5 8 x'])
  })
})

describe('high fifths', () => {
  const kind = (frets) => frets.slice(3).map((f) => f - frets[3]).join()
  it('plays G D Em C on the top three strings', () => {
    for (const label of ['Verse', 'Chorus', 'Bridge']) {
      const [{ items }] = voiceSong([{ label, chords: ['G', 'D', 'Em', 'C'] }], { style: 'high', key: 'G' })
      expect(list(items), label).toEqual(['x x x 7 8 10', 'x x x 7 10 10', 'x x x 4 5 7', 'x x x 5 8 8'])
      expect(items.map((i) => i.name)).toEqual(['G5', 'D5', 'E5', 'C5'])
    }
  })
  it.each(NAMES)('stays up there, without big jumps, through 1 5 6 4 in %s', (key) => {
    const at = (n) => NAMES[(NAMES.indexOf(key) + n) % 12]
    for (const label of ['Verse', 'Chorus', 'Bridge']) {
      const [{ items }] = voiceSong([{ label, chords: [at(0), at(7), `${at(9)}m`, at(5)] }], { style: 'high', key })
      const hands = items.map((i) => i.frets[3])
      for (const { frets } of items) {
        expect(frets.slice(0, 3)).toEqual([x, x, x])
        expect(['0,1,3', '0,3,3']).toContain(kind(frets))
      }
      hands.forEach((h, i) => expect(Math.abs(h - hands[(i + 1) % 4]), list(items).join(' | ')).toBeLessThanOrEqual(5))
    }
  })
  it('gives chords with an altered 5th their real shape, still on top', () => {
    for (const c of ['F#dim', 'Baug', 'F#m7b5', 'Ddim7']) for (const { frets } of shapesFor(c, 'high')) expect(frets.slice(0, 3), c).toEqual([x, x, x])
  })
})

describe('best mix', () => {
  const LOOPS = [
    [[0, ''], [7, ''], [9, 'm'], [5, '']], [[9, 'm'], [5, ''], [0, ''], [7, '']], [[5, ''], [0, ''], [7, ''], [9, 'm']],
    [[0, ''], [9, 'm'], [5, ''], [7, '']], [[2, 'm'], [5, ''], [0, ''], [7, '']],
    [[0, ''], [7, ''], [9, 'm'], [4, 'm'], [5, ''], [0, ''], [5, ''], [7, '']],
  ]
  const chordsIn = (key, loop) => loop.map(([n, q]) => NAMES[(NAMES.indexOf(key) + n) % 12] + q)
  const play = (style, key, label, chords) => voiceSong([{ label, chords }], { style, key })[0].items
  const hand = (f) => Math.min(...f.filter((v) => v != null))
  // Frets the hand moves each time round, the way back included.
  const travel = (items) => items.reduce((sum, it, i) => sum + Math.abs(hand(it.frets) - hand(items[(i + 1) % items.length].frets)), 0)
  const each = (run) => { for (const key of NAMES) for (const loop of LOOPS) for (const label of ['Verse', 'Chorus', 'Bridge']) run(key, chordsIn(key, loop), label) }

  const total = (style) => {
    let sum = 0
    each((key, chords, label) => { sum += travel(play(style, key, label, chords)) })
    return sum
  }
  let best
  beforeAll(() => { best = total('best') }, 20000)
  it.each(['flow', 'open', 'high', 'rhythm', 'ambient'])('moves the hand less than %s', (style) => {
    expect(best).toBeLessThan(total(style))
  }, 20000)
  // Ringing leaves roots out to stay still, so Best mix may move a touch more.
  it('moves about as little as ringing', () => expect(best).toBeLessThan(total('ring') * 1.1), 20000)
  it('is always playable, on one set of strings, with every root there and every change heard', () => {
    each((key, chords, label) => {
      const items = play('best', key, label, chords)
      const text = `${key} ${label} ${list(items).join(' | ')}`
      expect(new Set(items.map((i) => i.frets.map((f) => f != null).join())).size, text).toBe(1)
      items.forEach((it, i) => {
        const next = items[(i + 1) % items.length].frets
        expect(isPlayable(it.frets), text).toBe(true)
        expect(pcs(it.frets, chordTones(it.chord).root), text).toContain(0)
        expect(it.frets, text).not.toEqual(next)
        expect(Math.abs(hand(it.frets) - hand(next)), text).toBeLessThanOrEqual(4)
      })
    })
  })
  it('really mixes: a close verse, then a wide chorus around a note that keeps ringing', () => {
    const chords = ['D', 'A', 'Bm', 'G']
    expect(list(play('best', 'D', 'Verse', chords))).toEqual(['x x 7 7 7 x', 'x x 7 7 5 x', 'x x 9 7 7 x', 'x x 7 7 8 x'])
    const chorus = play('best', 'D', 'Chorus', chords)
    expect(list(chorus)).toEqual(['x x 7 7 10 x', 'x x 7 9 10 x', 'x x 9 7 10 x', 'x x 7 7 8 x'])
    expect(chorus.map((i) => i.name)).toEqual(['D5', 'A5', 'Bm7', 'Gsus2'])
  })
  it('plays a repeated line the same way each time', () => {
    const loop = ['G', 'D', 'Em', 'C']
    for (const label of ['Verse', 'Chorus']) {
      const once = list(play('best', 'G', label, loop))
      expect(list(play('best', 'G', label, [...loop, ...loop, ...loop]))).toEqual([...once, ...once, ...once])
    }
  })
  it('copes with slash, altered and unreadable chords, and no key', () => {
    const items = voiceSong([{ label: 'Chorus', chords: ['G/B', 'F#dim', 'Baug', 'E7', '???', 'Gmaj9'] }], { style: 'best' })[0].items
    expect(items.map((i) => !!i.frets)).toEqual([true, true, true, true, false, true])
  })
})

describe('other families', () => {
  it('has the shapes a player would expect for G and Gm', () => {
    expect(of(wideTriads, 'G')).toContain('x x 5 7 x 7')
    expect(of(wideTriads, 'Gm')).toContain('x x 5 7 x 6')
    expect(of(octaves, 'G')).toEqual(expect.arrayContaining(['x 10 x 12 x x', 'x x 5 x 8 x', 'x x x 12 x 15']))
    expect(of(lowTriads, 'G')).toEqual(expect.arrayContaining(['x 5 5 4 x x', 'x 10 9 7 x x']))
    expect(of(lowFifths, 'G')).toEqual(expect.arrayContaining(['3 5 5 x x x', 'x 5 5 7 x x', 'x 10 12 12 x x']))
  })
  it('has a wide and a low shape for every major and minor chord', () => {
    for (const n of NAMES) for (const q of ['', 'm']) {
      expect(of(wideTriads, n + q).length, n + q).toBeGreaterThan(0)
      expect(of(lowTriads, n + q).length, n + q).toBeGreaterThan(0)
    }
  })
  it('keeps a flat 5th flat down low', () => {
    for (const { frets } of lowFifths(chordTones('Bdim'))) expect(new Set(pcs(frets, 11))).toEqual(new Set([0, 6]))
  })
  it('low rhythm stays on the same strings through 1 5 6 4', () => {
    const items = voiceSong([{ label: 'Chorus', chords: ['G', 'D', 'Em', 'C'] }], { style: 'rhythm', key: 'G' })[0].items
    expect(items.map((i) => formatFrets(i.frets))).toEqual(['x 5 5 7 x x', 'x 5 7 7 x x', 'x 2 2 4 x x', 'x 3 5 5 x x'])
  })
})
