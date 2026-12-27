// Independent check of every shape the app can show: right notes for the name on
// it, playable by one hand, strings in order, nothing listed twice. Used by
// scripts/verify-voicings.mjs and shapeCheck.test.js. The chord spellings here are
// written out on purpose, not taken from chordTones(), so a mistake there shows.
import { fingersNeeded, MAX_REACH_MM, reachMm } from './playability.js'

const OPEN_MIDI = [40, 45, 50, 55, 59, 64] // E2 A2 D3 G3 B3 E4
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 }
const SPELL = {
  '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7], ' octaves': [0], sus2: [0, 2, 7], sus4: [0, 5, 7], 2: [0, 2, 4, 7],
  add9: [0, 2, 4, 7], madd9: [0, 2, 3, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10], '7sus4': [0, 5, 7, 10], 9: [0, 2, 4, 7, 10], maj9: [0, 2, 4, 7, 11], m9: [0, 2, 3, 7, 10],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8],
}

/** Pitch classes in a chord name, or null when the name isn't in the table. */
export function spelling(name) {
  const m = String(name).match(/^([A-G][b#]?)(.*)$/)
  const tones = m && SPELL[m[2]]
  return tones ? new Set(tones.map((t) => (PC[m[1]] + t) % 12)) : null
}

/**
 * What is wrong with one shape, as plain sentences; [] when nothing is.
 * `exact`: every note of the name must be there, as on the shapes page.
 * `also`: extra pitch classes that are allowed (a note of the key held through).
 */
export function checkShape({ name, frets, exact = false, also = [] }) {
  const wrong = []
  const want = spelling(name)
  if (!want) return [`no spelling for ${name}`]
  if (!Array.isArray(frets) || frets.length !== 6) return ['needs six strings']
  const on = frets.flatMap((f, i) => (f == null ? [] : [i]))
  if (on.length < 2) wrong.push('fewer than two notes')
  if (on.some((i) => !Number.isInteger(frets[i]) || frets[i] < 1 || frets[i] > 15)) wrong.push('a fret outside 1 to 15')
  const midis = on.map((i) => OPEN_MIDI[i] + frets[i])
  const have = new Set(midis.map((m) => m % 12))
  if ([...have].some((p) => !want.has(p) && !also.includes(p))) wrong.push(`a note that is not in ${name}`)
  if (exact && [...want].some((p) => !have.has(p))) wrong.push(`a note of ${name} is missing`)
  if (midis.some((m, i) => i && m <= midis[i - 1])) wrong.push('pitches cross between strings')
  if (reachMm(frets) > MAX_REACH_MM) wrong.push(`a ${Math.round(reachMm(frets))} mm stretch`)
  if (fingersNeeded(frets) > 4) wrong.push('more than four fingers')
  return wrong
}
