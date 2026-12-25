import { describe, it, expect } from 'vitest'
import { beatStress, beatsIn, getSongMeter } from './meter'

describe('time signature', () => {
  it('stresses 1 and 4 in 6/8, only 1 otherwise', () => {
    const bar = (n) => Array.from({ length: n }, (_, i) => beatStress(i, n))
    expect(bar(beatsIn('6/8'))).toEqual([2, 0, 0, 1, 0, 0])
    expect(bar(beatsIn('4/4'))).toEqual([2, 0, 0, 0])
    expect(bar(beatsIn('3/4'))).toEqual([2, 0, 0])
  })
  it('treats unset or unknown as 4/4', () => {
    expect(getSongMeter({ id: 'a' })).toBe('4/4')
    expect(getSongMeter({ id: 'a', meter: '7/8' })).toBe('4/4')
    expect(getSongMeter({ id: 'a', meter: '6/8' })).toBe('6/8')
    expect(beatsIn(undefined)).toBe(4)
  })
})
