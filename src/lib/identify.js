// "What song is this?": microphone clip → title/artist → songs in the library.
import { supabase } from './supabase'
import { normalizeText, wordMatches } from './fuzzySearch'

const MESSAGES = {
  not_configured: "Listening isn't set up yet. It needs the identify-song function and an AudD key (see README).",
  unauthorized: 'Sign in to identify songs.',
  limit: "Today's listening limit is reached. Try again tomorrow, or search by title.",
  too_large: 'That recording is too long.',
  no_audio: 'Nothing was recorded. Try again.',
}

/** { title, artist, album } or null when nothing matched. Throws a readable Error. */
export async function identifySong(clip) {
  const body = new FormData()
  body.append('audio', clip, 'clip')
  const { data, error } = await supabase.functions.invoke('identify-song', { body })
  if (!error) return data?.match ?? null
  let code = null
  try { code = (await error.context?.json())?.code } catch { /* not a function response */ }
  if (!code && error.context?.status === 404) code = 'not_configured' // not deployed
  throw new Error(MESSAGES[code] || 'Could not identify the song. Check your connection and try again.')
}

/** Recording titles carry extras a chord sheet won't: "Way Maker (Live) [feat. X]". */
export function coreTitle(title) {
  const text = String(title || '')
  const core = text
    .replace(/\s*[([].*?[)\]]/g, ' ')
    .replace(/\s+(?:feat|ft)\.?\s.*$/i, '')
    .replace(/\s+-\s+(?:live|acoustic|radio|studio|remaster|remix|single|extended|instrumental).*$/i, '')
  return normalizeText(core) || normalizeText(text)
}

/** Library songs that look like the match, best first. Same artist breaks ties. */
export function matchLibrary(songs, match) {
  const want = coreTitle(match?.title)
  if (!want) return []
  const words = want.split(' ')
  const artist = normalizeText(match.artist || '')
  return (songs || [])
    .map((song) => {
      const have = coreTitle(song.title)
      const haveWords = have.split(' ')
      let score = 0
      if (have === want) score = 10
      else if (have) {
        // Most words of the longer title must appear in the other.
        const hits = words.filter((w) => haveWords.some((h) => wordMatches(w, h))).length
        const ratio = hits / Math.max(words.length, haveWords.length)
        if (ratio >= 0.7) score = ratio * 8
      }
      if (score && artist && song.artist) {
        const theirs = normalizeText(song.artist)
        if (theirs.includes(artist) || artist.includes(theirs)) score += 1
      }
      return { song, score }
    })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.song)
}
