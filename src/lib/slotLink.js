import { semitonesFromKeyToKey } from './transposition'

// A song opened from a setlist shows that entry's key and capo. They travel in
// the link (not in storage), so refresh and new tabs keep them and the player's
// own saved transpose for the song is left alone.

/** Link to a song in a setlist entry's key. Capo is always there: it marks the link as a setlist one. */
export function slotSongPath(songId, key, capo = 0) {
  const params = new URLSearchParams()
  if (key) params.set('key', key)
  params.set('capo', String(capo || 0))
  return `/songs/${songId}?${params}`
}

/** `{ semitones, capo }` asked for by such a link, or null for an ordinary song link. */
export function slotTranspose(params, originalKey) {
  if (!params.has('capo')) return null
  const capo = Math.max(0, Math.min(12, Math.floor(Number(params.get('capo'))) || 0))
  return { semitones: semitonesFromKeyToKey(originalKey, params.get('key')), capo }
}
