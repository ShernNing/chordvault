import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { mergeStores, readShapes } from './voicings/songShapes'

// Shape choices kept on this device, one entry per song, for people who can't
// change the song itself. A shared store, because the chart, the stage view and
// the electric panel read them at the same time.
const keyFor = (songId) => `cv-shapes-${songId}`
const cache = new Map()
const listeners = new Set()

function read(songId) {
  if (!songId) return null
  if (!cache.has(songId)) {
    let v = null
    try {
      v = JSON.parse(localStorage.getItem(keyFor(songId)) || 'null')
    } catch {
      /* unreadable or blocked: nothing saved here */
    }
    cache.set(songId, v && typeof v === 'object' && !Array.isArray(v) ? v : null)
  }
  return cache.get(songId)
}

function subscribe(fn) {
  const onStorage = (e) => {
    if (!e.key?.startsWith('cv-shapes-')) return
    cache.delete(e.key.slice('cv-shapes-'.length))
    fn()
  }
  listeners.add(fn)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

/** [store | null, set(store | null)] for one song. */
export function useOwnShapes(songId) {
  const own = useSyncExternalStore(subscribe, () => read(songId), () => null)
  const set = useCallback((next) => {
    cache.set(songId, next)
    try {
      if (next) localStorage.setItem(keyFor(songId), JSON.stringify(next))
      else localStorage.removeItem(keyFor(songId))
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
    listeners.forEach((fn) => fn())
  }, [songId])
  return [own, set]
}

/** The saved { picks, plan } to play a song with: the song's own, under this device's. */
export function useSavedShapes(song, style, semitones = 0) {
  const [own] = useOwnShapes(song?.id)
  return useMemo(() => readShapes(mergeStores(song?.inline_voicings, own), style, semitones), [song?.inline_voicings, own, style, semitones])
}
