import { useCallback, useEffect, useRef, useState } from 'react'
import { createRecordingEngine } from './recordingEngine'
import { loopTarget, nextSpeed } from './practice'
import { canShift } from './shift'
import { useLocalStorage } from './hooks'
import { FULL_VOLUME, heardVolume } from './volume'

export const NO_LOOP = { a: null, b: null }
export const loopReady = (loop) => loop.a != null && loop.b != null && loop.b - loop.a >= 0.2

/**
 * One recording (`blob`, or null) heard `semitones` away from its own key.
 * `onShiftError` runs when this device can't change its key; it plays on as it was.
 * `onEnded` runs at the end of the recording, unless a loop goes round again.
 */
export function useRecordingPlayer(blob, semitones = 0, { onShiftError, onEnded } = {}) {
  const engineRef = useRef(null)
  const [attempt, setAttempt] = useState(0) // goes up to load the same recording again
  const [ready, setReady] = useState(null) // the { blob, attempt } that loaded
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [volume, setVolume] = useLocalStorage('cv-recording-volume', FULL_VOLUME)
  const [canSetVolume, setCanSetVolume] = useState(false)
  const [loop, setLoop] = useState(NO_LOOP)
  const [faster, setFaster] = useState(0) // speed up every n rounds; 0 = off
  const [round, setRound] = useState(0)
  const [shifting, setShifting] = useState(false)
  const [error, setError] = useState(null)

  // The frame loop and the engine's callbacks outlive a render.
  const live = useRef({})
  live.current = { loop, faster, onShiftError, onEnded }
  const roundRef = useRef(0)

  // One more time round: maybe a little faster.
  const nextRound = useCallback(() => {
    const n = ++roundRef.current
    setRound(n)
    if (live.current.faster) setSpeed((s) => nextSpeed(s, n, live.current.faster))
  }, [])

  useEffect(() => {
    const engine = createRecordingEngine({
      onChange: () => {
        setPlaying(engine.playing)
        setLength((was) => engine.length || was)
      },
      onEnded: () => {
        // A loop ending exactly at the end of the file.
        const { loop } = live.current
        if (!loopReady(loop)) {
          live.current.onEnded?.()
          return
        }
        nextRound()
        engine.seek(loop.a)
        engine.play().catch(() => {})
      },
    })
    engineRef.current = engine
    setCanSetVolume(engine.canSetVolume)
    return () => {
      engineRef.current = null
      engine.destroy()
    }
  }, [nextRound])

  useEffect(() => {
    setPlaying(false)
    setTime(0)
    setLength(0)
    setLoop(NO_LOOP)
    setError(null)
    if (!blob) {
      engineRef.current.pause()
      return undefined
    }
    let alive = true
    engineRef.current
      .load(blob)
      .then((ok) => alive && ok && setReady({ blob, attempt }))
      .catch((e) => alive && setError(e))
    return () => {
      alive = false
    }
  }, [blob, attempt])

  const tooLong = !canShift(length)
  const loaded = !!blob && ready?.blob === blob && ready.attempt === attempt
  const wanted = tooLong ? 0 : semitones
  useEffect(() => {
    if (!loaded) return undefined
    let alive = true
    setShifting(true)
    engineRef.current
      .setSemitones(wanted)
      .catch(() => alive && live.current.onShiftError?.())
      .finally(() => alive && setShifting(false))
    return () => {
      alive = false
    }
  }, [loaded, wanted])

  useEffect(() => engineRef.current.setSpeed(speed), [speed])
  useEffect(() => engineRef.current.setVolume(heardVolume(volume)), [volume])

  useEffect(() => {
    roundRef.current = 0
    setRound(0)
  }, [loop, faster])

  // timeupdate fires only ~4×/s, too coarse for a tight loop, so check per frame.
  useEffect(() => {
    if (!playing) return undefined
    let raf
    const tick = () => {
      const engine = engineRef.current
      if (engine) {
        const back = loopTarget(engine.time, live.current.loop)
        if (back != null) {
          engine.seek(back)
          nextRound()
        }
        setTime(back ?? engine.time)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, nextRound])

  const seek = useCallback((t) => {
    engineRef.current?.seek(t)
    setTime(t)
  }, [])
  /** Load the recording afresh, from the start. Speed stays as it is. */
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  /** Call when a key is picked, along with changing `semitones`: it plays as soon as it's ready. */
  const playIn = useCallback((n) => engineRef.current?.playIn(n), [])
  const toggle = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.playing) engine.pause()
    else engine.play().catch(setError)
  }, [])

  return {
    loaded, playing, time, length, speed, loop, faster, round, shifting, tooLong, error, volume, canSetVolume,
    toggle, seek, reload, playIn, setSpeed, setVolume, setLoop, setFaster,
  }
}
