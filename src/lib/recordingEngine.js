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
  let shifted = null // the last changed key, { n, url }, kept for quick comparing
  let working = Promise.resolve() // one key change at a time: each holds the whole song
  let ratio = 1
  let semitones = 0
  let speed = 1
  let wantPlay = false
  let target = 0 // the key last asked for, which may still be being worked out
  let playNext = false // start playing when that key is ready
  let latest = 0 // newest load or key change; older ones are dropped
  let swap = null // file being put in: { at, resolve, reject }

  // iPhones and iPads leave the volume to the side buttons and ignore this.
  const before = media.volume
  media.volume = 0.5
  const canSetVolume = media.volume === 0.5
  media.volume = before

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
    const failed = swap
    swap = null
    wantPlay = false
    onChange()
    failed?.reject(new Error("This browser can't play that file"))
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
    if (shifted) URL.revokeObjectURL(shifted.url)
    shifted = null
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
      playNext = false
      media.pause()
      dropAll()
      semitones = 0
      target = 0
      original = { blob, url: URL.createObjectURL(blob) }
      return put(original.url, 1, 0)
    },
    /** False when a newer key or recording took over before this one was ready. */
    async setSemitones(n) {
      const mine = ++latest
      target = n
      if (!original) return true
      if (n === semitones) {
        if (playNext) engine.play().catch(() => {})
        return true
      }
      if (n !== 0 && shifted?.n !== n) {
        const { blob } = original
        // Skipped if a newer key was asked for while this one waited its turn.
        const turn = working.then(() => (mine === latest ? shift(blob, n) : null))
        working = turn.catch(() => {})
        const file = await turn.catch((e) => {
          if (mine === latest) playNext = false
          throw e
        })
        if (mine !== latest) return false
        dropShifted()
        shifted = { n, url: URL.createObjectURL(file) }
      }
      const at = engine.time
      semitones = n
      if (playNext) wantPlay = true
      playNext = false
      return put(n === 0 ? original.url : shifted.url, pitchRatio(n), at)
    },
    /** Call in the tap that picks a key: `setSemitones(n)` then plays it when ready. */
    playIn(n) {
      if (n === target && n === semitones) {
        engine.play().catch(() => {})
        return
      }
      playNext = true
      // iPads only allow sound from a tap, and the new key comes later than that.
      if (!swap && media.paused) {
        media.play().catch(() => {})
        media.pause()
      }
    },
    play() {
      playNext = false
      wantPlay = true
      return swap ? Promise.resolve() : startMedia()
    },
    pause() {
      playNext = false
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
    /** 0 to 1. The audio element keeps it when its file changes. */
    setVolume(level) {
      media.volume = level
    },
    canSetVolume,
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
