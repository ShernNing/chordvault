import { useCallback, useSyncExternalStore } from 'react'
import { DEFAULT_STYLE, STYLES } from './voicings/worship'

// The player's style choices, one per device. A tiny shared store rather than
// useLocalStorage, because the chart, the guide, the EG panel and the stage view
// are on screen together and must change together.
const KEY = 'cv-play-style'
const NOTES = ['chart', 'side', 'off']
const DEFAULTS = { on: false, style: DEFAULT_STYLE, shapes: true, notes: 'chart', leads: true }

function clean(v) {
  const s = { ...DEFAULTS, ...(v && typeof v === 'object' ? v : {}) }
  if (!STYLES.some((x) => x.id === s.style)) s.style = DEFAULT_STYLE
  if (!NOTES.includes(s.notes)) s.notes = DEFAULTS.notes
  return s
}

function load() {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return clean(JSON.parse(saved))
    // First run after the update: keep shapes on for whoever had them on.
    return clean({ on: JSON.parse(localStorage.getItem('cv-voicings-inline') || 'false') === true })
  } catch {
    return DEFAULTS
  }
}

let state = null
const listeners = new Set()
const read = () => (state ??= load())
function subscribe(fn) {
  const onStorage = (e) => {
    if (e.key === KEY) {
      state = load()
      fn()
    }
  }
  listeners.add(fn)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

/** [{ on, style, shapes, notes: 'chart' | 'side' | 'off', leads }, set(patch)]. `leads` works without `on`. */
export function usePlayStyle() {
  const value = useSyncExternalStore(subscribe, read, () => DEFAULTS)
  const set = useCallback((patch) => {
    state = clean({ ...read(), ...patch })
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
    listeners.forEach((fn) => fn())
  }, [])
  return [value, set]
}
