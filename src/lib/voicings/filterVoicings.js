import { difficultyOf } from './difficulty.js'
import { favoriteKey } from './favorites.js'

/** The page's filters: search text (name, kind, strings), difficulty, favourites. */
export function filterVoicings(voicings, { searchQuery = '', difficulty = 'all', favoritesOnly = false, favoriteIds = [] } = {}) {
  const favs = new Set(favoriteIds.map(favoriteKey))
  const q = searchQuery.trim().toLowerCase()
  return voicings.filter((v) => {
    if (favoritesOnly && !favs.has(favoriteKey(v.id))) return false
    if (difficulty !== 'all' && difficultyOf(v.frets, v.tags || []).level !== difficulty) return false
    if (!q) return true
    return [v.displayName, v.rootChord, v.shape, v.description, v.frets.map((f) => f ?? 'x').join(' '), ...(v.tags || [])]
      .join(' ').toLowerCase().includes(q)
  })
}
