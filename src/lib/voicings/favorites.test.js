import { describe, it, expect } from 'vitest'
import { favoriteKey, toggleFavorite } from './favorites'
import { RETIRED, VOICINGS } from './catalog'

describe('favourites', () => {
  it('still finds shapes starred under the old numbered ids', () => {
    const ids = new Set([...VOICINGS, ...RETIRED].map((v) => v.id))
    for (const old of ['v120-G-x-x-5-7-8-x', 'v1-G-x-x-5-4-3-3', 'v5-G-x-x-5-4-3-1', 'v67-Fm-x-x-16-14-14-12']) {
      expect(ids.has(favoriteKey(old)), old).toBe(true)
    }
  })
  it('unstars an old id by its new one, and leaves the rest', () => {
    expect(toggleFavorite(['v3-G-x-x-5-4-3-3', 'user-1'], 'G-x-x-5-4-3-3')).toEqual(['user-1'])
    expect(toggleFavorite(['user-1'], 'G-x-x-5-4-3-3')).toEqual(['user-1', 'G-x-x-5-4-3-3'])
    expect(toggleFavorite(null, 'a')).toEqual(['a'])
  })
})
