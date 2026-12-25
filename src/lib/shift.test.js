import { describe, it, expect } from 'vitest'
import { canShift, clampShift, relativeKey, shiftFor } from './shift'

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
})
