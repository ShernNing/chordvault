// Time signatures. Tempo always counts the bottom number, so in 6/8 the bpm is
// the quick count of six, and the click, bar length and tempo-synced scrolling
// all follow from `beats`.
export const METERS = [
  { id: '4/4', beats: 4 },
  { id: '3/4', beats: 3 },
  { id: '6/8', beats: 6 },
]
export const DEFAULT_METER = '4/4'
const isMeter = (id) => METERS.some((m) => m.id === id)

/** Beats in a bar. */
export const beatsIn = (meter) => METERS.find((m) => m.id === meter)?.beats || 4

/** How strongly to stress a beat: 2 = bar start, 1 = second pulse of 6/8, 0 = plain. */
export function beatStress(beat, beatsPerBar) {
  if (beat === 0) return 2
  return beatsPerBar === 6 && beat === 3 ? 1 : 0
}

const localKey = (songId) => `cv-meter-${songId}`

/** A song's time signature: the band's when set, else this device's, else 4/4. */
export function getSongMeter(song) {
  if (isMeter(song?.meter)) return song.meter
  try {
    const own = song?.id && localStorage.getItem(localKey(song.id))
    return isMeter(own) ? own : DEFAULT_METER
  } catch {
    return DEFAULT_METER
  }
}

export function saveLocalMeter(songId, meter) {
  try { localStorage.setItem(localKey(songId), meter) } catch { /* quota */ }
}
