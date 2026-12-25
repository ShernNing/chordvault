// YouTube's own player, for reference videos. Its script loads only when a video opens.
import { cleanUrl } from './practice'

const HOSTS = /^(www\.|m\.|music\.)?youtube\.com$/

/** The video a YouTube link points at, or null for anything else. */
export function youTubeId(link) {
  const clean = cleanUrl(link)
  if (!clean) return null
  const url = new URL(clean)
  const [, first, second] = url.pathname.split('/')
  let id = null
  if (url.hostname === 'youtu.be') id = first
  else if (HOSTS.test(url.hostname)) {
    id = first === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(first) ? second : null
  }
  return /^[\w-]{11}$/.test(id || '') ? id : null
}

/** What the player's error numbers mean to the person watching. */
export function youTubeErrorText(code) {
  if (code === 100) return 'This video is private or was removed.'
  if (code === 101 || code === 150) return "This video can't be played inside other sites."
  return "YouTube couldn't play this video here."
}

let api = null
/** YouTube's player library, added to the page once. */
export function loadYouTubeApi() {
  api ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) {
      resolve(window.YT)
      return
    }
    window.onYouTubeIframeAPIReady = () => resolve(window.YT)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      script.remove()
      api = null // let the next try start again
      reject(new Error("Couldn't reach YouTube."))
    }
    document.head.append(script)
  })
  return api
}
