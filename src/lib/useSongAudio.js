import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { decodeAudio, keysOfRecording } from './leadLine'
import { keepAudio, loadPracticeAudio, removePracticeAudio, savePracticeAudio } from './practice'
import { followMove } from './setlistKey'
import { shiftFor } from './shift'
import { useToast } from './toast'
import { useRecordingPlayer } from './useRecordingPlayer'

// Key of the recording (heard, or corrected by hand), and whether to match the
// chart or move by a fixed amount. Kept with the audio, on this device.
const UNTUNED = { key: null, match: false, shift: 0 }
const tuneKey = (songId) => `cv-practice-key-${songId}`
function readTune(songId) {
  try {
    return { ...UNTUNED, ...JSON.parse(localStorage.getItem(tuneKey(songId)) || 'null') }
  } catch {
    return UNTUNED
  }
}

/**
 * The recording saved on this device for a song, and a player for it. `songKey` is
 * the key on the chart; with `follow` the recording is always heard in that key.
 *
 * The song may change while this is mounted (a setlist does that), and one player
 * then serves them all: iPads only let a player start by itself once a tap has
 * started it. `visit` tells apart two entries of the same song. No `songId`: silent.
 */
export function useSongAudio(songId, songKey = null, { visit = '', follow = false, onEnded } = {}) {
  const toast = useToast()
  const at = `${songId || ''}|${visit}`
  const now = useRef(at)
  now.current = at
  // Each of these says which song it is about, so none can leak into the next.
  const [found, setFound] = useState(null) // { at, track }: track is null when nothing is saved
  const [unheardAt, setUnheardAt] = useState(null) // its key couldn't be worked out
  const [stuckAt, setStuckAt] = useState(null) // this device couldn't change its key
  const [tunes, setTunes] = useState({})

  const checked = !!songId && found?.at === at
  const track = checked ? found.track : null // { blob, name }
  const unheard = unheardAt === at
  const tune = useMemo(() => tunes[songId] ?? readTune(songId), [tunes, songId])
  const setTune = useCallback(
    (change) =>
      setTunes((all) => {
        const next = change(all[songId] ?? readTune(songId))
        try {
          localStorage.setItem(tuneKey(songId), JSON.stringify(next))
        } catch {
          /* storage blocked: it lasts until reload */
        }
        return { ...all, [songId]: next }
      }),
    [songId],
  )

  const wanted = follow ? (stuckAt === at ? 0 : followMove(tune.key, songKey)) : shiftFor(tune, songKey)
  const player = useRecordingPlayer(track?.blob ?? null, wanted, {
    onEnded,
    onShiftError: () => {
      toast.error("Couldn't change the key of this recording on this device")
      if (follow) setStuckAt(at)
      else setTune((t) => ({ ...t, match: false, shift: 0 }))
    },
  })
  const move = player.tooLong ? 0 : wanted

  useEffect(() => {
    if (!songId) return undefined
    let alive = true
    loadPracticeAudio(songId)
      .catch(() => null) // storage blocked: the picker still works
      .then((saved) => alive && setFound({ at, track: saved ? { blob: saved.blob, name: saved.name } : null }))
    return () => {
      alive = false
    }
  }, [songId, at])

  useEffect(() => {
    if (player.error) toast.error("This browser can't play that file")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.error])

  // Work out the recording's key once per file, unless it is too long to change.
  useEffect(() => {
    if (!track || !player.loaded || player.tooLong || tune.key) return undefined
    let alive = true
    ;(async () => {
      const { samples, sampleRate } = await decodeAudio(track.blob)
      const [best] = await keysOfRecording(samples, sampleRate, songKey)
      if (!alive) return
      if (best) setTune((t) => ({ ...t, key: t.key || best.key }))
      else setUnheardAt(at)
    })().catch(() => alive && setUnheardAt(at)) // it can still be chosen by hand
    return () => {
      alive = false
    }
    // songKey only breaks ties, so changing key must not listen again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, player.loaded, player.tooLong, tune.key])

  // Asked to carry on playing into the next song: start it once it is in key.
  const carry = useRef(false)
  const settled = player.tooLong || !!tune.key || unheard
  const { playIn, loaded, error } = player
  useEffect(() => {
    if (!songId) carry.current = false
    if (!carry.current || !checked) return
    if (track && !error && !(loaded && settled)) return
    carry.current = false
    if (track && !error) playIn(move)
  }, [songId, checked, track, error, loaded, settled, move, playIn])

  const openFile = (file) => {
    if (now.current !== at) return // the setlist has moved on meanwhile
    setUnheardAt(null)
    setStuckAt(null)
    setTune((t) => ({ ...t, key: null, shift: 0 }))
    setFound({ at, track: { blob: file, name: file.name } })
  }
  const noRoom = () => toast.info('Loaded for now, but this device has no room to keep it')

  return {
    track, checked, unheard, tune, setTune, player, move,
    stuck: stuckAt === at,
    /** Open a file chosen on this device and keep it with the song. */
    pickFile: async (file) => {
      if (!file) return
      openFile(file)
      await savePracticeAudio(songId, file).catch(noRoom)
    },
    /** Same for a fetched one, asking before it replaces another. False when they said no. */
    keepFetched: async (file, confirm) => {
      try {
        if (!(await keepAudio(songId, file, { confirm }))) return false
      } catch {
        noRoom()
      }
      openFile(file)
      return true
    },
    forget: () => {
      setFound({ at, track: null })
      setTune(() => UNTUNED)
      removePracticeAudio(songId).catch(() => {})
    },
    /** Load it again, listen for its key again and go back to that key. */
    startOver: () => {
      setUnheardAt(null)
      setStuckAt(null)
      setTune(() => UNTUNED)
      player.reload()
    },
    /** Call just before changing song: the next one starts as soon as it is ready. */
    carryOn: () => {
      carry.current = true
    },
  }
}
