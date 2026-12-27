// Shape families that say less than the whole chord, or spread it out: open
// fifths, octaves, wide triads and low triads. Each builder takes the tones from
// chordTones() and returns [{ frets, colour }].
//
// Open fifths hold the root and 5th only. With no 3rd they are neither major nor
// minor, so they sit under either, and under any singer. They must never stand in
// for a chord whose 5th is altered, because the 5th would be a wrong note.
import { STRING_OPEN_MIDI } from './notes.js'
import { MAX_REACH_MM, WIDE_REACH_MM, isPlayable } from './playability.js'

const mod12 = (n) => ((n % 12) + 12) % 12
const MAX_FRET = 15

export const EAD = [0, 1, 2]
export const ADG = [1, 2, 3]
export const DGB = [2, 3, 4]
export const GBE = [3, 4, 5]
const OPEN_SETS = [ADG, DGB, GBE]

/** Every way to play `intervals` (low to high, above `root`) on these strings, each voice within an octave of the last. */
export function stack(strings, intervals, root, maxMm = MAX_REACH_MM) {
  const out = []
  const walk = (k, frets, prev) => {
    if (k === strings.length) {
      if (isPlayable(frets, maxMm)) out.push(frets)
      return
    }
    const s = strings[k]
    for (let f = 1; f <= MAX_FRET; f++) {
      const midi = STRING_OPEN_MIDI[s] + f
      if (mod12(midi - root) !== mod12(intervals[k]) || (k && (midi <= prev || midi - prev > 12))) continue
      const next = frets.slice()
      next[s] = f
      walk(k + 1, next, midi)
    }
  }
  walk(0, Array(6).fill(null), -Infinity)
  return out
}

const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
const anyOrder = (strings, tones, root) => ORDERS.flatMap((o) => stack(strings, o.map((i) => tones[i]), root))

/** True when the chord has a plain 5th, so root and 5th are both right notes. */
export const holdsFifth = (chord) => chord.need.includes(7) || chord.may.includes(7)

/** Root-5th-octave, and 5th-root-5th: the same two notes, hand in the same place for the chord a 4th away. */
const fifthsOn = (sets, root, colour) => sets.flatMap((s) => [
  ...stack(s, [0, 7, 0], root).map((frets) => ({ frets, colour })),
  ...stack(s, [7, 0, 7], root).map((frets) => ({ frets, colour, inverted: true })),
])

/**
 * Open fifths for a chord, [] when its 5th is altered. `tonic` is the key's 1:
 * on the 1 and 4 chords the 9th may join in, since it belongs to the key.
 */
export function openFifths(chord, tonic = null) {
  if (!holdsFifth(chord)) return []
  const { root, need, third, plain } = chord
  // Written colours are kept: they have no 3rd to lose (sus), or read well without it (add9).
  if (third == null && need.includes(5)) {
    return OPEN_SETS.flatMap((s) => anyOrder(s, [0, 5, 7], root)).map((frets) => ({ frets, colour: need.length > 1 ? 'sus4' : null }))
  }
  if (need.includes(2) && need.every((n) => n === 2 || n === third)) {
    return OPEN_SETS.flatMap((s) => anyOrder(s, [0, 2, 7], root)).map((frets) => ({ frets, colour: third == null ? null : 'sus2' }))
  }
  const out = fifthsOn(OPEN_SETS, root, need.includes(7) ? null : 'five')
  const degree = tonic == null ? null : mod12(root - tonic)
  if (plain && third === 4 && (degree === 0 || degree === 5)) {
    for (const s of OPEN_SETS) for (const frets of stack(s, [0, 7, 2], root)) out.push({ frets, colour: 'sus2' })
  }
  return out
}

/** Open fifths on the low strings, for rhythm. A flat or sharp 5th is respected. */
export function lowFifths(chord) {
  const fifth = holdsFifth(chord) ? 7 : chord.may[1] ?? 7
  const colour = fifth !== 7 || chord.need.includes(7) ? null : 'five'
  return [EAD, ADG].flatMap((s) => [
    ...stack(s, [0, fifth, 0], chord.root).map((frets) => ({ frets, colour })),
    ...(fifth === 7 ? stack(s, [7, 0, 7], chord.root).map((frets) => ({ frets, colour, inverted: true })) : []),
  ]).filter(({ frets }) => Math.min(...frets.filter((f) => f != null)) <= 12)
}

const triadOf = (chord) => (chord.third == null ? null : [0, chord.third, chord.may[1] ?? 7])

/** Triads spread past an octave with one string skipped. x x 5 7 x 7 is x x 5 7 8 x with the 3rd on top. */
export function wideTriads(chord) {
  const t = triadOf(chord)
  if (!t) return []
  return [[2, 3, 5], [2, 4, 5], [1, 2, 4], [1, 3, 4]].flatMap((s) =>
    [[t[0], t[2], t[1]], [t[1], t[0], t[2]], [t[2], t[1], t[0]]].flatMap((order) => stack(s, order, chord.root, WIDE_REACH_MM)))
    .filter((frets) => {
      const midis = frets.flatMap((f, i) => (f == null ? [] : [STRING_OPEN_MIDI[i] + f]))
      return midis[2] - midis[0] > 12
    })
    .map((frets) => ({ frets, colour: null }))
}

/** Close triads on A-D-G: warm, for verses under a singer. */
export function lowTriads(chord) {
  const t = triadOf(chord)
  if (!t) return []
  return [[0, 1, 2], [1, 2, 0], [2, 0, 1]].flatMap((o) => stack(ADG, o.map((i) => t[i]), chord.root, WIDE_REACH_MM))
    .map((frets) => ({ frets, colour: null }))
}

/** The root in octaves with a muted string between. */
export const octaves = (chord) =>
  [[1, 3], [2, 4], [3, 5]].flatMap((s) => stack(s, [0, 0], chord.root)).map((frets) => ({ frets, colour: 'octave' }))
