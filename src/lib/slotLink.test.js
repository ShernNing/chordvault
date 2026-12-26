import { describe, it, expect } from 'vitest'
import { slotSongPath, slotTranspose } from './slotLink'
import { ALL_KEYS, semitonesFromKeyToKey } from './transposition'

const open = (path, originalKey) =>
  slotTranspose(new URL(path, 'https://x.test').searchParams, originalKey)

describe('setlist entry links', () => {
  it('open the song in the entry key and capo', () => {
    expect(open(slotSongPath('s1', 'A', 2), 'G')).toEqual({ semitones: 2, capo: 2 })
    expect(open(slotSongPath('s1', 'Bm'), 'Am')).toEqual({ semitones: 2, capo: 0 })
  })

  it('carry every key, sharps included', () => {
    for (const k of ALL_KEYS)
      expect(open(slotSongPath('s1', k), 'C').semitones).toBe(semitonesFromKeyToKey('C', k))
    expect(open(slotSongPath('s1', 'F#'), 'E').semitones).toBe(2)
  })

  it('an entry in the original key still counts, so a saved transpose does not show', () => {
    expect(open(slotSongPath('s1', 'G'), 'G')).toEqual({ semitones: 0, capo: 0 })
  })

  it('ordinary links and bad values are safe', () => {
    expect(open('/songs/s1', 'G')).toBeNull()
    expect(open('/songs/s1?key=zzz&capo=99', 'G')).toEqual({ semitones: 0, capo: 12 })
    expect(open(slotSongPath('s1', null, 1), null)).toEqual({ semitones: 0, capo: 1 })
  })
})
