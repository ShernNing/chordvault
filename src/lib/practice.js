// Practice helpers: reference links, A-B loops, and per-device audio storage.

/** A safe http(s) link, or null. Adds https:// when the scheme is missing. */
export function cleanUrl(input) {
  const text = String(input || '').trim()
  if (!text || /\s/.test(text)) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

/** Where playback should jump back to, or null to carry on. */
export function loopTarget(time, loop) {
  if (!loop || loop.a == null || loop.b == null || loop.b - loop.a < 0.2) return null
  return time >= loop.b ? loop.a : null
}

export const SPEED_STEP = 0.05
/**
 * Speed for the next time round a loop: up a step after every `every` rounds,
 * until full speed. `round` is how many rounds have been played.
 */
export function nextSpeed(speed, round, every) {
  if (!every || round % every !== 0) return speed
  return Math.min(Math.max(1, speed), Math.round((speed + SPEED_STEP) * 100) / 100)
}

/** m:ss, or m:ss.t with one decimal. Truncates, so 59.99 never shows as 60. */
export const clockText = (sec, decimals = 0) => {
  const rest = Math.floor((sec % 60) * 10 ** decimals) / 10 ** decimals
  return `${Math.floor(sec / 60)}:${rest.toFixed(decimals).padStart(decimals ? 3 + decimals : 2, '0')}`
}

// ── Audio file per song, in IndexedDB on this device only (never uploaded) ──
const STORE = 'audio'
function withStore(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('chordvault-practice', 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => { db.close(); resolve(req.result) }
      tx.onabort = tx.onerror = () => { db.close(); reject(tx.error) }
    }
  })
}
export const loadPracticeAudio = (songId) => withStore('readonly', (s) => s.get(songId))
export const savePracticeAudio = (songId, file) =>
  withStore('readwrite', (s) => s.put({ blob: file, name: file.name }, songId))
export const removePracticeAudio = (songId) => withStore('readwrite', (s) => s.delete(songId))
