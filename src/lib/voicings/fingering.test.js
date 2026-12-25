import { describe, it, expect } from 'vitest'
import { fretToMidi } from './notes'
import { fingerLine, moveLine, positionsForMidi } from './fingering'

const N = (text) => text.split(' ').map((t) => {
  const [string, fret] = t.split(':').map(Number)
  return { string, fret }
})
const midi = (n) => fretToMidi(n.string, n.fret)
const steps = (notes) => notes.slice(1).map((n, i) => midi(n) - midi(notes[i]))
const span = (notes) => {
  const f = notes.map((n) => n.fret).filter((x) => x > 0)
  return Math.max(...f) - Math.min(...f)
}
const BOX = N('3:7 3:9 4:8 4:10 5:7 5:10 4:10 4:8')

describe('moving a line to another key', () => {
  it('gives the same line back for no move, as a copy', () => {
    const out = moveLine(BOX, 0)
    expect(out).toEqual(BOX)
    expect(out[0]).not.toBe(BOX[0])
  })

  it('keeps a familiar shape and just slides it when that works', () => {
    for (const s of [-5, -3, -1, 1, 2, 4, 5]) {
      expect(moveLine(BOX, s), `by ${s}`).toEqual(BOX.map((n) => ({ ...n, fret: n.fret + s })))
    }
  })

  it('never breaks the tune: every note moves by one same amount', () => {
    const lines = [BOX, N('5:0 5:3 4:0 4:3 3:0 3:2'), N('5:12 5:15 5:17 5:19 5:22'), N('0:0 0:3 1:0 1:2 2:0 2:2'), N('4:12 5:0 4:10 5:0 4:8 5:0')]
    for (const line of lines) for (let s = -12; s <= 12; s++) {
      const out = moveLine(line, s)
      expect(steps(out), `by ${s}`).toEqual(steps(line))
      expect((((midi(out[0]) - midi(line[0]) - s) % 12) + 12) % 12).toBe(0)
      for (const n of out) {
        expect(n.fret).toBeGreaterThanOrEqual(0)
        expect(n.fret).toBeLessThanOrEqual(22)
      }
    }
  })

  it('re-fingers an open-string line instead of leaving it split across the neck', () => {
    // Ringing open high e against notes at the 8th to 12th fret.
    const drone = N('4:12 5:0 4:10 5:0 4:8 5:0')
    for (const s of [1, 2, 3, 5]) expect(span(moveLine(drone, s)), `by ${s}`).toBeLessThanOrEqual(5)
  })

  it('drops a line an octave rather than running out of neck', () => {
    const high = N('5:12 5:15 5:17 4:15')
    const out = moveLine(high, 7)
    expect(Math.max(...out.map((n) => n.fret))).toBeLessThanOrEqual(17)
    expect(midi(out[0])).toBe(midi(high[0]) - 5)
  })

  it('does not climb to the last frets when the octave below is comfortable', () => {
    const lead = N('4:15 5:12 5:15 5:14 5:12 4:15 4:12 4:17 5:15 5:19 5:17 5:15') // in G
    const top = (s) => Math.max(...moveLine(lead, s).map((n) => n.fret))
    expect(top(2)).toBe(21) // A: still fine up there
    for (const s of [3, 4, 5, 6]) expect(top(s), `by ${s}`).toBeLessThanOrEqual(13)
  })

  it('keeps slides on one string with their size, and keeps bends', () => {
    const line = [{ string: 3, fret: 7, slideTo: 9 }, { string: 4, fret: 10, bend: 2 }, { string: 4, fret: 8 }]
    for (let s = -12; s <= 12; s++) {
      const out = moveLine(line, s)
      expect(out[0].slideTo - out[0].fret).toBe(2)
      expect(out[1].bend).toBe(2)
    }
    expect(line[0]).toEqual({ string: 3, fret: 7, slideTo: 9 })
  })
})

describe('placing a new line', () => {
  it('sits in one area of the neck', () => {
    const midis = [67, 69, 71, 74, 76, 74, 71, 69]
    const out = fingerLine(midis.map((m) => ({ midi: m })))
    expect(out.map(midi)).toEqual(midis)
    expect(span(out)).toBeLessThanOrEqual(4)
    expect(out.every((n) => n.fret > 0)).toBe(true)
  })
  it('keeps the octave it was heard in, even high up', () => {
    const midis = [76, 78, 81, 80, 78, 76, 73, 76, 78, 81, 85, 83, 81]
    expect(fingerLine(midis.map((m) => ({ midi: m }))).map(midi)).toEqual(midis)
  })
  it('moves a line that is off the guitar by whole octaves', () => {
    const out = fingerLine([91, 93, 95, 98].map((m) => ({ midi: m })))
    expect(steps(out)).toEqual([2, 2, 3])
    expect(Math.abs(midi(out[0]) - 91) % 12).toBe(0)
  })
  it('copes with nothing and with more range than a guitar has', () => {
    expect(fingerLine([])).toEqual([])
    expect(fingerLine([{ midi: 30 }, { midi: 100 }])).toHaveLength(2)
  })
  it('knows the neck', () => {
    expect(positionsForMidi(64)).toContainEqual({ string: 5, fret: 0 })
    expect(positionsForMidi(20)).toEqual([])
  })
})
