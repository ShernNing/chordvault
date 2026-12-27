import { describe, it, expect } from 'vitest'
import { pitchClassIndex } from './voicings/transpose'
import { followMove, ownKey, recordingKeys, slotDisplay, slotKeys, triedKey } from './setlistKey'

const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const slot = (over = {}) => ({ song: { original_key: 'G' }, chosen_key: 'A', capo: 0, ...over })
const mod12 = (n) => ((n % 12) + 12) % 12

describe('the key a setlist entry is played in', () => {
  it('is the setlist key, else the song key', () => {
    expect(slotDisplay(slot())).toMatchObject({ displayKey: 'A', semitones: 2, shapeSemitones: 2 })
    expect(slotDisplay(slot({ chosen_key: null }))).toMatchObject({ displayKey: 'G', semitones: 0 })
    expect(slotDisplay(slot({ song: {}, chosen_key: null }))).toMatchObject({ displayKey: null, semitones: 0 })
  })
  it('keeps the sounding key with a capo and moves only the shapes', () => {
    expect(slotDisplay(slot({ capo: 2 }))).toMatchObject({ displayKey: 'A', semitones: 2, shapeSemitones: 0, shapeKey: 'G' })
  })
  it('gives way to a key being tried', () => {
    expect(slotDisplay(slot(), 'C')).toMatchObject({ displayKey: 'C', semitones: 5 })
  })
  it('moves the recording to the key on the chart, whatever key it was recorded in', () => {
    for (const recorded of KEYS) for (const chosen of KEYS) {
      const { displayKey } = slotDisplay(slot({ chosen_key: chosen }))
      const move = followMove(recorded, displayKey)
      expect(mod12(pitchClassIndex(recorded) + move), `${recorded} to ${chosen}`).toBe(pitchClassIndex(chosen))
      expect(Math.abs(move)).toBeLessThanOrEqual(6)
    }
  })
  it('leaves the recording alone when either key is unknown', () => {
    expect(followMove(null, 'A')).toBe(0)
    expect(followMove('G', null)).toBe(0)
  })
  it('treats a minor key and its relative major as the same notes', () => {
    expect(followMove('G', 'Em')).toBe(0)
    expect(followMove('G', 'F#m')).toBe(2)
  })
})

describe('trying another key', () => {
  it('offers twelve different keys, with the one showing among them', () => {
    for (const chosen of [...KEYS, 'Gb', 'C#']) {
      const keys = slotKeys(slot({ chosen_key: chosen }), chosen)
      expect(new Set(keys.map(pitchClassIndex)).size).toBe(12)
      expect(keys).toContain(chosen)
    }
  })
  it('keeps minor songs in minor keys, and needs a key to start from', () => {
    expect(slotKeys({ song: { original_key: 'Em' } }, 'Em').every((k) => k.endsWith('m'))).toBe(true)
    expect(slotKeys({ song: {} }, null)).toEqual([])
  })
  it('forgets it once back on the setlist key, however it is spelled', () => {
    expect(triedKey(slot(), 'B')).toBe('B')
    expect(triedKey(slot(), 'A')).toBeNull()
    expect(triedKey(slot({ chosen_key: 'Gb' }), 'F#')).toBeNull()
  })
})

describe('a key for the recording alone', () => {
  it('offers twelve different keys, the starting one among them', () => {
    for (const base of [...KEYS, 'Em', 'F#m', 'Bbm']) {
      const keys = recordingKeys(base)
      expect(keys).toContain(base)
      expect(new Set(keys.map((k) => pitchClassIndex(k.replace(/m$/, '')))).size, base).toBe(12)
    }
    expect(recordingKeys(null)).toEqual([])
  })
  it('goes back to following when its starting key is picked', () => {
    expect(ownKey('A', 'B')).toBe('B')
    expect(ownKey('A', 'A')).toBeNull()
    expect(ownKey('Db', 'C#')).toBeNull()
  })
})
