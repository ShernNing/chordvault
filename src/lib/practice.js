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

// ── Recordings, in IndexedDB on this device only (never uploaded) ──
// `audio`: one file per song. `recent`: what was opened on the Transpose page.
export function upgradeStores(db) {
  if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio')
  if (!db.objectStoreNames.contains('recent')) db.createObjectStore('recent', { keyPath: 'id' })
}

function withStore(name, mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('chordvault-practice', 2)
    open.onupgradeneeded = () => upgradeStores(open.result)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(name, mode)
      const req = fn(tx.objectStore(name))
      tx.oncomplete = () => { db.close(); resolve(req.result) }
      // Not onerror: Safari hasn't said why yet at that point.
      tx.onabort = () => { db.close(); reject(tx.error) }
    }
  })
}
export const loadPracticeAudio = (songId) => withStore('audio', 'readonly', (s) => s.get(songId))
export const savePracticeAudio = (songId, file) =>
  withStore('audio', 'readwrite', (s) => s.put({ blob: file, name: file.name }, songId))
export const removePracticeAudio = (songId) => withStore('audio', 'readwrite', (s) => s.delete(songId))

/**
 * Save a recording as a song's audio, asking first if it already has one.
 * `confirm` gets what is there now. False when they said no.
 */
export async function keepAudio(
  songId,
  file,
  { load = loadPracticeAudio, save = savePracticeAudio, confirm },
) {
  const existing = await load(songId)
  if (existing && !(await confirm(existing))) return false
  await save(songId, file)
  return true
}

const newestFirst = (items) => [...items].sort((a, b) => b.at - a.at)

/** Ids to delete so that only the newest `limit` are kept. */
export const trimRecent = (items, limit = 10) => newestFirst(items).slice(limit).map((r) => r.id)

/** Recordings opened lately, newest first: { id, name, blob, key, semitones, at }. */
export const loadRecent = async () =>
  newestFirst(await withStore('recent', 'readonly', (s) => s.getAll()))
export const removeRecent = (id) => withStore('recent', 'readwrite', (s) => s.delete(id))

const recentStore = {
  list: loadRecent,
  // One transaction, so if the new one doesn't fit, the dropped ones come back.
  replace: (item, drop) =>
    withStore('recent', 'readwrite', (s) => {
      drop.forEach((id) => s.delete(id))
      return s.put(item)
    }),
}

/** Keep a recording, dropping the oldest ones past the limit or when the device is full. */
export async function saveRecent(item, store = recentStore) {
  const others = (await store.list()).filter((r) => r.id !== item.id)
  for (let keep = Math.min(9, others.length); ; keep--) {
    try {
      await store.replace(item, trimRecent(others, keep))
      return
    } catch (e) {
      if (e?.name !== 'QuotaExceededError' || keep === 0) throw e
    }
  }
}
