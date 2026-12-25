import { describe, it, expect } from 'vitest'
import { canShift, clampShift, keyChoices, keyForSong, keyLabel, movedKey, relativeKey, shiftFor } from './shift'
import { transposeKey } from './transposition'

describe('moving a recording to another key', () => {
  it('stays within an octave either way', () => {
    expect([clampShift(13), clampShift(-20), clampShift(5)]).toEqual([12, -12, 5])
  })
  it('changes key on recordings up to 20 minutes', () => {
    expect([canShift(1200), canShift(1201)]).toEqual([true, false])
  })
  it('names the relative minor or major', () => {
    expect([relativeKey('E'), relativeKey('Bb'), relativeKey('Em'), relativeKey(null)]).toEqual(['C#m', 'Gm', 'G', null])
  })
  it('follows the chart when asked to match it', () => {
    expect(shiftFor({ key: 'E', match: true, shift: 5 }, 'G')).toBe(3)
    expect(shiftFor({ key: 'E', match: true }, 'A')).toBe(5)
    expect(shiftFor({ key: null, match: true }, 'G')).toBe(0)
  })
  it('keeps a fixed move whatever the chart does', () => {
    expect(shiftFor({ key: 'E', match: false, shift: -4 }, 'G')).toBe(-4)
    // Saved before fixed moves existed.
    expect(shiftFor({ key: 'E', match: false }, 'G')).toBe(0)
  })
  it('offers all twelve keys, naming the minor each could be', () => {
    expect(new Set(keyChoices()).size).toBe(12)
    expect(keyChoices()[0]).toBe('C')
    expect(keyLabel('E')).toBe('E (or C#m)')
    expect(keyLabel('Em')).toBe('Em (or G)')
  })
  it('always goes the shorter way to a chosen key', () => {
    for (const a of keyChoices()) {
      for (const b of keyChoices()) {
        const n = shiftFor({ key: a, match: true }, b)
        expect(n).toBeGreaterThanOrEqual(-5)
        expect(n).toBeLessThanOrEqual(6)
        // …and that key's own button is the one that lights up.
        expect(movedKey(a, n)).toBe(b)
      }
    }
  })
  it('names the recording like the song it is kept with', () => {
    expect(keyForSong('E', 'C#m')).toBe('C#m')
    expect(keyForSong('E', 'G')).toBe('E')
    expect(keyForSong('E', null)).toBe('E')
    expect(keyForSong(null, 'Am')).toBeNull()
    // Practice offers exactly these for a minor song.
    const offered = Array.from({ length: 12 }, (_, n) => transposeKey('Cm', n))
    for (const key of keyChoices()) expect(offered).toContain(keyForSong(key, 'Am'))
  })
  it('names minor keys the way the minor list does', () => {
    expect(keyChoices(true)[0]).toBe('Cm')
    for (const key of keyChoices(true)) {
      for (let n = -12; n <= 12; n++) expect(keyChoices(true)).toContain(movedKey(key, n))
    }
    expect(movedKey('Am', 2)).toBe('Bm')
  })
})
