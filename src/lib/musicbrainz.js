const quote = (s) => `"${String(s).trim().replace(/[\\"]/g, (ch) => '\\' + ch)}"`

/** Distinct { title, artist } from MusicBrainz results, best match first. */
export function recordingChoices(recordings, limit = 6) {
  const seen = new Set()
  const out = []
  for (const r of recordings || []) {
    const artist = (r['artist-credit'] || [])
      .map((c) => `${c.name || c.artist?.name || ''}${c.joinphrase || ''}`)
      .join('')
      .trim()
    const key = `${r.title}|${artist}`.toLowerCase()
    if (!r.title || !artist || seen.has(key)) continue
    seen.add(key)
    out.push({ title: r.title, artist })
    if (out.length >= limit) break
  }
  return out
}

/** Look a song up by title (and artist, when given). */
export async function searchRecordings(title, artist = '') {
  if (!title?.trim()) return []
  const query = `recording:${quote(title)}${artist.trim() ? ` AND artist:${quote(artist)}` : ''}`
  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(query)}&fmt=json&limit=25`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`MusicBrainz error: ${res.status}`)
  return recordingChoices((await res.json()).recordings)
}

export async function lookupArtist(title) {
  return (await searchRecordings(title))[0]?.artist || null
}
