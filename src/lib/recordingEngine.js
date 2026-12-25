// Plays one recording at any key and speed. Everything here is in song time; only
// the audio element runs on its own clock (see pitchAudio.js for why).
import { pitchRatio, shiftRecording } from './pitchAudio'

/**
 * `onChange` fires when playing, paused or loaded; `onEnded` at the end of the file.
 * Changing key swaps the file underneath and carries on from the same place.
 */
export function createRecordingEngine({
  onChange = () => {},
  onEnded = () => {},
  shift = shiftRecording,
  media = new Audio(),
} = {}) {
  let original = null // { blob, url }
  let shiftedUrl = null
  let ratio = 1
  let semitones = 0
  let speed = 1
  let wantPlay = false
  let latest = 0 // newest load or key change; older ones are dropped
  let swap = null // file being put in: { at, resolve, reject }

  const applyRate = () => {
    media.preservesPitch = true
    media.webkitPreservesPitch = true
    media.playbackRate = speed / ratio
  }
  const startMedia = () =>
    media.play().catch((e) => {
      // A newer file interrupts the old one's start; that is not a failure.
      if (e?.name === 'AbortError') return
      wantPlay = false
      onChange()
      throw e
    })

  const onReady = () => {
    if (!swap) return
    const { at, resolve } = swap
    swap = null
    applyRate()
    if (at) media.currentTime = at / ratio
    if (wantPlay) startMedia().catch(() => {})
    onChange()
    resolve(true)
  }
  const onError = () => {
    if (!swap) return
    const { reject } = swap
    swap = null
    wantPlay = false
    onChange()
    reject(new Error("This browser can't play that file"))
  }
  const onPlayState = () => {
    if (swap) return // the element pauses itself when its file changes
    wantPlay = !media.paused
    onChange()
  }
  const listeners = { loadedmetadata: onReady, error: onError, play: onPlayState, pause: onPlayState, ended: onEnded }
  for (const [name, fn] of Object.entries(listeners)) media.addEventListener(name, fn)

  const put = (url, nextRatio, at) => {
    swap?.resolve(false)
    return new Promise((resolve, reject) => {
      swap = { at, resolve, reject }
      ratio = nextRatio
      media.src = url
    })
  }
  const dropShifted = () => {
    if (shiftedUrl) URL.revokeObjectURL(shiftedUrl)
    shiftedUrl = null
  }
  const dropAll = () => {
    dropShifted()
    if (original) URL.revokeObjectURL(original.url)
    original = null
  }

  const engine = {
    async load(blob) {
      latest++
      wantPlay = false
      media.pause()
      dropAll()
      semitones = 0
      original = { blob, url: URL.createObjectURL(blob) }
      return put(original.url, 1, 0)
    },
    /** False when a newer key or recording took over before this one was ready. */
    async setSemitones(n) {
      const mine = ++latest
      if (!original || n === semitones) return true
      let url = original.url
      if (n !== 0) {
        const file = await shift(original.blob, n)
        if (mine !== latest) return false
        url = URL.createObjectURL(file)
      }
      const at = engine.time
      dropShifted()
      if (n !== 0) shiftedUrl = url
      semitones = n
      return put(url, pitchRatio(n), at)
    },
    play() {
      wantPlay = true
      return swap ? Promise.resolve() : startMedia()
    },
    pause() {
      wantPlay = false
      if (swap) onChange()
      else media.pause()
    },
    seek(sec) {
      if (swap) swap.at = sec
      else media.currentTime = sec / ratio
    },
    setSpeed(rate) {
      speed = rate
      if (!swap) applyRate()
    },
    destroy() {
      latest++
      swap?.resolve(false)
      swap = null
      for (const [name, fn] of Object.entries(listeners)) media.removeEventListener(name, fn)
      media.pause()
      media.removeAttribute('src')
      dropAll()
    },
    get time() { return swap ? swap.at : media.currentTime * ratio },
    get length() { return Number.isFinite(media.duration) ? media.duration * ratio : 0 },
    get playing() { return wantPlay },
  }
  return engine
}
