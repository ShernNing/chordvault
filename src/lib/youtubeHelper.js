// The YouTube helper: a small program on the owner's computer (see helper/README.md).
// Contacted only on a click, because Chrome asks permission the first time.
import { useLocalStorage } from './hooks'

export const HELPER_URL = 'http://127.0.0.1:47822'

/** Whether this computer has the helper. Set in Profile, kept on this device. */
export const useHelperEnabled = () => useLocalStorage('cv-youtube-helper', false)

/** The sound of a YouTube video as a File. Errors carry a message to show. */
export async function fetchYouTubeAudio(id, { signal, fetch = window.fetch.bind(window) } = {}) {
  let res
  let sound
  try {
    res = await fetch(`${HELPER_URL}/audio?v=${id}`, { signal })
    if (res.ok) sound = await res.blob()
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    throw new Error(
      "The YouTube helper isn't running, or Chrome was not allowed to reach it. Start it with: npm run helper",
    )
  }
  if (!sound) {
    const { hint } = await res.json().catch(() => ({}))
    throw new Error(hint || "The YouTube helper couldn't fetch that video.")
  }
  const title = decodeURIComponent(res.headers.get('X-Title') || '').replaceAll('/', '-').trim()
  return new File([sound], `${title || 'YouTube audio'}.m4a`, { type: 'audio/mp4' })
}
