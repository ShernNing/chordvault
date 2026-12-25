import { describe, it, expect } from 'vitest'
import { PROGRESSIONS, resolveProgression } from './progressions'
import { STYLES, voiceSong } from './worship'

describe('progressions', () => {
  const by = (id) => PROGRESSIONS.find((p) => p.id === id)
  it('resolves numbers and slash basses in the key', () => {
    expect(resolveProgression(by('walkdown'), 'G')).toEqual(['G', 'D/F#', 'Em', 'C'])
    expect(resolveProgression(by('four-five-six'), 'Bb')).toEqual(['Eb', 'F', 'Gm', 'Bb/D'])
    expect(resolveProgression(by('ending'), 'E')).toEqual(['A', 'Bsus4', 'B', 'E'])
    expect(resolveProgression(by('minor-lift'), 'Em')).toEqual(['Em', 'C', 'G', 'D'])
  })
  it('every one can be played in every style', () => {
    for (const p of PROGRESSIONS) for (const { id: style } of STYLES) {
      const key = p.mode === 'minor' ? 'F#m' : 'A'
      const [{ items }] = voiceSong([{ label: 'Verse', chords: resolveProgression(p, key) }], { style, key })
      expect(items.every((i) => i.frets), `${p.id} ${style}`).toBe(true)
    }
  })
})
