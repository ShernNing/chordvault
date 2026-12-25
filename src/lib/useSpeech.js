import { useCallback, useEffect, useRef, useState } from 'react'

const Recognition = () =>
  typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null

export const speechSupported = () => !!Recognition()

const MESSAGES = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type the words.',
  'service-not-allowed': 'Voice typing is turned off on this device. Type the words instead.',
  'audio-capture': 'No microphone found. Type the words instead.',
  network: 'Voice typing needs a connection. Type the words instead.',
  'language-not-supported': 'This language is not supported here. Try another, or type the words.',
}

/** The browser's own voice typing. onText gets everything heard so far. */
export function useSpeech({ lang, onText }) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const rec = useRef(null)
  const latest = useRef(onText)
  latest.current = onText

  const stop = useCallback(() => rec.current?.stop(), [])

  const start = useCallback(() => {
    const R = Recognition()
    if (!R || rec.current) return
    const r = new R()
    r.lang = lang
    r.continuous = true
    r.interimResults = true
    r.onresult = (e) => latest.current([...e.results].map((x) => x[0].transcript).join(' ').trim())
    r.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') setError(MESSAGES[e.error] || 'Could not hear that. Try again, or type the words.')
      if (e.error === 'no-speech') setError("Didn't catch any words. Sing closer to the microphone.")
    }
    r.onend = () => {
      rec.current = null
      setListening(false)
    }
    setError('')
    try {
      r.start()
      rec.current = r
      setListening(true)
    } catch {
      setError('Could not start the microphone. Type the words instead.')
    }
  }, [lang])

  useEffect(() => () => {
    const r = rec.current
    if (!r) return
    r.onresult = r.onend = r.onerror = null
    r.abort()
  }, [])

  return { listening, error, start, stop }
}
