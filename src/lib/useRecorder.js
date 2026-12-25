import { useCallback, useEffect, useRef, useState } from 'react'

const MIC_ERRORS = {
  NotAllowedError: 'Microphone is blocked. Allow it for this site in your browser settings.',
  NotFoundError: 'No microphone found.',
  NotReadableError: 'Another app is using the microphone.',
}

/**
 * Microphone clip recorder. onDone(blob) fires once per finished recording;
 * unmounting stops the mic and discards the clip. Speech filters are off: noise
 * suppression treats music as noise.
 */
export function useRecorder({ maxSeconds, onDone, onError }) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const session = useRef(null) // { recorder, stream, timer, discard }
  const starting = useRef(false)
  const mounted = useRef(true)
  const cb = useRef({})
  cb.current = { onDone, onError }

  const release = useCallback(() => {
    const s = session.current
    if (!s) return
    session.current = null
    clearInterval(s.timer)
    s.stream.getTracks().forEach((t) => t.stop())
    if (mounted.current) setRecording(false)
  }, [])

  const stop = useCallback(() => {
    const r = session.current?.recorder
    if (r && r.state !== 'inactive') r.stop()
  }, [])

  const start = useCallback(async () => {
    if (session.current || starting.current) return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      cb.current.onError?.("This browser can't record audio.")
      return
    }
    starting.current = true
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      if (!mounted.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const recorder = new MediaRecorder(stream)
      const chunks = []
      const s = { recorder, stream, timer: null, discard: false }
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      recorder.onstop = () => {
        release()
        if (!s.discard) cb.current.onDone?.(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
      }
      session.current = s
      recorder.start()
      const began = Date.now()
      setSeconds(0)
      setRecording(true)
      s.timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - began) / 1000)
        setSeconds(elapsed)
        if (elapsed >= maxSeconds) stop()
      }, 250)
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop())
      session.current = null
      cb.current.onError?.(MIC_ERRORS[e?.name] || `Couldn't start recording: ${e?.message || e}`)
    } finally {
      starting.current = false
    }
  }, [maxSeconds, stop, release])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (session.current) {
        session.current.discard = true
        stop()
        release()
      }
    }
  }, [stop, release])

  return { recording, seconds, start, stop }
}
