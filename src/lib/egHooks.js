// React hooks for electric guitar parts, setlist players and band tempo.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createResource, onCacheReset } from './cache'
import { egPartOps, setlistPlayerOps, isMissingSchema, PartConflictError } from './egOps'
import { activeParts, chartLeads, legacyPart, nextPartName, nextPosition, partSemitones, LEGACY_PART_ID } from './egParts'
import { displayEntry } from './egLicks'
import { updateSongRecord, patchSongFields } from './hooks'
import { supabaseSongOps } from './supabaseOps'
import { getSongBpm } from './songDuration'
import { getSongMeter, saveLocalMeter } from './meter'

// ─── Parts ──────────────────────────────────────────────────────────────────
// One cached resource per song, mirrored to localStorage so parts still open on
// stage without a connection.
const _parts = new Map()
function partsResource(songId) {
  if (!_parts.has(songId)) {
    _parts.set(songId, createResource({
      fetcher: () => egPartOps.list([songId]),
      storageKey: `cv-eg-cache-${songId}`,
      storageGroup: 'eg',
      storageCap: 80,
    }))
  }
  return _parts.get(songId)
}
onCacheReset(() => _parts.clear())

const noopSubscribe = () => () => {}
const nullSnapshot = () => null

/**
 * Parts for one song. `status`:
 *   loading | ready | legacy (table missing: old single list, read/add/edit only) | error
 * With cached data an offline error still reports `ready`.
 */
export function useEgParts(song) {
  const songId = song?.id
  const res = songId ? partsResource(songId) : null
  const all = useSyncExternalStore(res ? res.subscribe : noopSubscribe, res ? res.getSnapshot : nullSnapshot)
  const [state, setState] = useState({ legacy: false, error: null })

  const load = useCallback((force = false) => {
    if (!songId) return Promise.resolve()
    return partsResource(songId).ensure(force)
      .then(() => setState({ legacy: false, error: null }))
      .catch((e) => setState({ legacy: isMissingSchema(e), error: e?.message || 'Could not load parts' }))
  }, [songId])
  useEffect(() => {
    setState({ legacy: false, error: null })
    load()
  }, [load])

  const status = state.legacy ? 'legacy' : all ? 'ready' : state.error ? 'error' : 'loading'
  const allParts = useMemo(
    () => (status === 'legacy' ? [legacyPart(song)] : all || []),
    [status, song, all],
  )
  const parts = useMemo(() => activeParts(allParts), [allParts])

  const replace = useCallback((part) => {
    const r = partsResource(songId)
    const list = r.getSnapshot() || []
    r.set(list.some((p) => p.id === part.id)
      ? list.map((p) => (p.id === part.id ? part : p))
      : [...list, part])
  }, [songId])

  /**
   * Apply `change(part) → partial row`. If someone else saved in between, it is
   * re-applied to their version, so both people's licks are kept.
   */
  const mutatePart = useCallback(async (partId, change) => {
    if (partId === LEGACY_PART_ID) {
      const { entries } = change(legacyPart(song))
      if (entries) await updateSongRecord(songId, { electric_guitar_notes: entries })
      return
    }
    let part = (partsResource(songId).getSnapshot() || []).find((p) => p.id === partId)
    if (!part) throw new Error('That part is no longer loaded. Reload and try again.')
    for (let attempt = 0; ; attempt++) {
      try {
        replace(await egPartOps.update(part, change(part)))
        return
      } catch (e) {
        if (!(e instanceof PartConflictError) || attempt >= 2) throw e
        part = e.latest
      }
    }
  }, [song, songId, replace])

  const createPart = useCallback(async (fields = {}) => {
    const list = partsResource(songId).getSnapshot() || []
    const part = await egPartOps.create({
      song_id: songId,
      name: nextPartName(list),
      position: nextPosition(list),
      base_shift: song?.eg_shift || 0,
      ...fields,
    })
    replace(part)
    return part
  }, [song, songId, replace])

  return { status, error: state.error, parts, allParts, mutatePart, createPart, reload: () => load(true) }
}

/**
 * Lead lines to draw on the chart, or null when there are none. `semitones` and
 * `displayKey` are the sounding key: electric players ignore the acoustic's capo.
 */
export function useChartLeads(song, parts, { semitones = 0, displayKey = null, capo = 0, bpm = null, playable = true } = {}) {
  return useMemo(() => {
    const leads = chartLeads(parts, song?.parsed_content, (e, part) =>
      displayEntry(e, partSemitones(song, part, semitones), displayKey))
    if (!leads.size) return null
    // The chords beside it are capo shapes, so say which key the line is in.
    const note = capo && displayKey ? `no capo, in ${displayKey}` : ''
    for (const [k, list] of leads) leads.set(k, list.map((l) => ({ ...l, note, bpm, playable })))
    return leads
  }, [song, parts, semitones, displayKey, capo, bpm, playable])
}

/** Load parts for a whole setlist in one request (also primes useEgParts). */
export function useSetlistEgParts(songs) {
  const ids = useMemo(() => [...new Set((songs || []).map((s) => s?.id).filter(Boolean))], [songs])
  const key = ids.join(',')
  const [bySong, setBySong] = useState({})
  const [status, setStatus] = useState('loading')

  const load = useCallback(async () => {
    const list = key ? key.split(',') : []
    const cached = () => Object.fromEntries(list.map((id) => [id, partsResource(id).getSnapshot() || []]))
    try {
      const rows = await egPartOps.list(list)
      const next = Object.fromEntries(list.map((id) => [id, rows.filter((r) => r.song_id === id)]))
      for (const id of list) partsResource(id).set(next[id])
      setBySong(next)
      setStatus('ready')
      return next
    } catch (e) {
      const next = cached()
      setBySong(next)
      setStatus(isMissingSchema(e) ? 'legacy' : 'error')
      return next
    }
  }, [key])
  useEffect(() => { load() }, [load])

  return { bySong, status, reload: load }
}

// ─── Setlist players ────────────────────────────────────────────────────────
const _players = new Map()
function playersResource(setlistId) {
  if (!_players.has(setlistId)) {
    _players.set(setlistId, createResource({
      fetcher: () => setlistPlayerOps.list(setlistId),
      storageKey: `cv-players-cache-${setlistId}`,
      storageGroup: 'players',
      storageCap: 20,
    }))
  }
  return _players.get(setlistId)
}
onCacheReset(() => _players.clear())

export function useSetlistPlayers(setlistId) {
  const res = setlistId ? playersResource(setlistId) : null
  const players = useSyncExternalStore(res ? res.subscribe : noopSubscribe, res ? res.getSnapshot : nullSnapshot)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (!setlistId) return
    let alive = true
    playersResource(setlistId).ensure().catch((e) => { if (alive) setMissing(isMissingSchema(e)) })
    return () => { alive = false }
  }, [setlistId])

  const run = useCallback(async (op) => {
    await op()
    await playersResource(setlistId).ensure(true)
  }, [setlistId])

  return {
    players: players || [],
    missing,
    add: (name, partName) => run(() => setlistPlayerOps.add(setlistId, name, partName)),
    update: (id, changes) => run(() => setlistPlayerOps.update(id, changes)),
    remove: (id) => run(() => setlistPlayerOps.remove(id)),
  }
}

// ─── Band tempo ─────────────────────────────────────────────────────────────
const writeLocalBpm = (songId, bpm) => {
  try { localStorage.setItem(`cv-bpm-${songId}`, JSON.stringify(bpm)) } catch { /* quota */ }
}

/**
 * Tempo for a song. The band tempo (songs.bpm) wins; without one, this device's
 * own. Changes always save on this device, and shortly after also as the band
 * tempo when `canEdit`. Everyone else's changes last until the song is reopened.
 */
export function useSongBpm(song, canEdit, onError) {
  const songId = song?.id
  const saved = song?.bpm ?? null
  const shared = !!song && 'bpm' in song // column exists
  const [bpm, setBpmState] = useState(() => getSongBpm(song))
  const pending = useRef(null) // { songId, bpm, timer }
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  const flush = useCallback(() => {
    const p = pending.current
    if (!p) return
    pending.current = null
    clearTimeout(p.timer)
    supabaseSongOps.setTiming(p.songId, { bpm: p.bpm })
      .then(() => patchSongFields(p.songId, { bpm: p.bpm }))
      .catch((e) => {
        console.warn('Band tempo not saved:', e)
        onErrorRef.current?.(e)
      })
  }, [])

  // New song, or the band tempo changed elsewhere (but don't fight a tap-in-progress).
  const songRef = useRef(song)
  songRef.current = song
  useEffect(() => {
    if (pending.current?.songId === songId) return
    setBpmState(getSongBpm(songRef.current))
  }, [songId, saved])
  useEffect(() => flush, [songId, flush]) // leaving the song: save now

  const bpmRef = useRef(bpm)
  bpmRef.current = bpm
  const setBpm = useCallback((next) => {
    const value = Math.round(typeof next === 'function' ? next(bpmRef.current) : next)
    bpmRef.current = value
    setBpmState(value)
    if (!songId) return
    writeLocalBpm(songId, value)
    if (!canEdit || !shared) return
    clearTimeout(pending.current?.timer)
    pending.current = { songId, bpm: value, timer: setTimeout(flush, 1500) }
  }, [songId, canEdit, shared, flush])

  return [bpm, setBpm]
}

/** Time signature for a song. Same rules as useSongBpm: the band's wins, editors save it for everyone. */
export function useSongMeter(song, canEdit, onError) {
  const songId = song?.id
  const saved = song?.meter ?? null
  const [meter, setMeterState] = useState(() => getSongMeter(song))
  const songRef = useRef(song)
  songRef.current = song
  useEffect(() => { setMeterState(getSongMeter(songRef.current)) }, [songId, saved])

  const setMeter = useCallback((next) => {
    setMeterState(next)
    if (!songId) return
    saveLocalMeter(songId, next)
    if (!canEdit || !('meter' in songRef.current)) return
    supabaseSongOps.setTiming(songId, { meter: next })
      .then(() => patchSongFields(songId, { meter: next }))
      .catch((e) => {
        console.warn('Time signature not saved:', e)
        onError?.(e)
      })
  }, [songId, canEdit, onError])

  return [meter, setMeter]
}
