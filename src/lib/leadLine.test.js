import { describe, it, expect } from 'vitest'
import { compare, makeBand } from './testBand'
import { hearLine, keyMove, keysOfRecording, lineWeights, placeLine, rankKeys, withoutStrays } from './leadLine'
import { fretToMidi } from './voicings/notes'

const G = [55, 59, 62], D = [62, 66, 69], EM = [64, 67, 71], C = [60, 64, 67]
const CHORDS = [G, D, EM, C]
// Pitch and length in beats, in G.
const SLOW = [[74, 1], [76, 1], [79, 1], [78, 0.5], [76, 0.5], [74, 1.5], [71, 0.5], [74, 2], [76, 1], [79, 1], [83, 1], [81, 1], [79, 3]]
const BUSY = [[79, 0.5], [79, 0.5], [78, 0.5], [79, 0.5], [74, 1], [71, 1], [79, 0.5], [79, 0.5], [78, 0.5], [79, 0.5], [81, 1], [76, 1], [67, 1], [69, 1], [71, 1], [74, 1], [72, 2], [71, 2]]

const hear = async (opts, songKey = 'A') => {
  const band = makeBand(opts)
  const heard = await hearLine(band.samples, band.rate, { songKey })
  return { ...heard, ...compare(band.truth, heard.notes.map((n) => n.midi)) }
}

describe('hearing a lead line', () => {
  it.each([
    ['guitar alone', { lead: SLOW, echo: 0 }, 0],
    ['guitar alone with delay', { lead: SLOW }, 1],
    ['over a band', { lead: SLOW, chords: CHORDS }, 2],
    ['over loud pads', { lead: SLOW, chords: CHORDS, padGain: 0.12, strumGain: 0.08 }, 3],
    ['heavy delay', { lead: SLOW, chords: CHORDS, echo: 0.6 }, 6],
    ['a busier line', { lead: BUSY, chords: CHORDS, bpm: 100 }, 1],
    ['a recording a third of a semitone flat', { lead: SLOW, chords: CHORDS, cents: -35 }, 2],
    ['48 kHz audio', { lead: SLOW, chords: CHORDS, rate: 48000 }, 2],
  ])('%s', async (_, opts, allowed) => {
    const r = await hear(opts)
    expect(r.found).toBeGreaterThanOrEqual(0.9)
    expect(r.extra).toBeLessThanOrEqual(allowed)
    expect(r.keys[0].key).toBe('G')
    expect(r.clear).toBeGreaterThan(0.4)
  }, 20000)

  it('says so when there is no lead to hear', async () => {
    expect((await hear({ chords: CHORDS })).clear).toBeLessThan(0.3)
    expect((await hearLine(new Float32Array(44100), 44100)).notes).toEqual([])
  }, 20000)

  it('judges the key from the band around the line, and reads only the part asked for', async () => {
    const band = makeBand({ lead: [[null, 16], [74, 1], [76, 1], [79, 2]], chords: [...CHORDS, ...CHORDS] })
    const r = await hearLine(band.samples, band.rate, { from: 13, to: 17.5 })
    expect(compare([74, 76, 79], r.notes.map((n) => n.midi)).found).toBe(1)
    expect(r.keys[0].key).toBe('G')
  }, 20000)

  it('names the key of a whole recording', async () => {
    const band = makeBand({ lead: SLOW, chords: CHORDS, cents: 200 })
    expect((await keysOfRecording(band.samples, band.rate, 'G'))[0].key).toBe('A')
  }, 20000)

  it('drops a lone note far from the rest', () => {
    const notes = [74, 76, 50, 79, 78, 76].map((midi) => ({ midi }))
    expect(withoutStrays(notes).map((n) => n.midi)).toEqual([74, 76, 79, 78, 76])
  })
})

describe('key of a line', () => {
  const line = (midis) => midis.map((midi, i) => ({ midi, start: i, end: i + 0.8 }))
  it('hears where home is', () => {
    expect(rankKeys(lineWeights(line([62, 64, 66, 67, 69, 71, 73, 74])))[0].key).toBe('D')
  })
  it('names minor keys for a minor song', () => {
    expect(rankKeys(lineWeights(line([64, 67, 69, 71, 74, 66, 64])), 'Am')[0].key).toBe('Em')
  })
  it('offers the other keys a pentatonic line fits', () => {
    const keys = rankKeys(lineWeights(line([62, 64, 66, 69, 71, 69, 66, 62])), 'G')
    expect(keys.filter((k) => k.fit > 0.6).map((k) => k.key)).toEqual(expect.arrayContaining(['D', 'G']))
  })
  it('moves by the shortest way, treating Em and G as the same notes', () => {
    expect(keyMove('A', 'G')).toBe(-2)
    expect(keyMove('C', 'G')).toBe(-5)
    expect(keyMove('Bb', 'A')).toBe(-1)
    expect(keyMove('Em', 'G')).toBe(0)
    expect(keyMove('G', 'Am')).toBe(5)
    expect(keyMove(null, 'G')).toBe(0)
  })
})

describe('placing a line in the song', () => {
  const heard = [76, 78, 81, 80, 78, 76].map((midi, i) => ({ midi, start: 2 + i / 2, end: 2.4 + i / 2 }))
  const midis = (r) => r.notes.map((n) => fretToMidi(n.string, n.fret))
  it('lands in the song key with the tune intact and its timing from zero', () => {
    const r = placeLine(heard, { from: 'A', to: 'G' })
    expect(r.moved).toBe(-2)
    expect(midis(r)).toEqual([74, 76, 79, 78, 76, 74])
    expect(r.times[0]).toEqual([0, 0.4])
    expect(r.times[1][0]).toBe(0.5)
    const frets = r.notes.map((n) => n.fret)
    expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(4)
  })
  it('stays put without a key, and shifts by octaves on request', () => {
    expect(midis(placeLine(heard))).toEqual(heard.map((n) => n.midi))
    expect(midis(placeLine(heard, { octave: -1 }))).toEqual(heard.map((n) => n.midi - 12))
  })
})
