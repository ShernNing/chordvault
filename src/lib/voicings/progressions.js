// Common chord progressions, expressed as scale degrees + quality.
// At render time, each degree is resolved against the chosen key.

// Major-key degrees: I ii iii IV V vi viiø
// Minor-key degrees: i iiø III iv v VI VII

const MAJOR_DEGREE_SEMITONES = [0, 2, 4, 5, 7, 9, 11]   // C major: C D E F G A B
const MAJOR_DEGREE_QUALITY = ['', 'm', 'm', '', '', 'm', 'dim']  // I ii iii IV V vi vii°

const MINOR_DEGREE_SEMITONES = [0, 2, 3, 5, 7, 8, 10]   // A minor: A B C D E F G
const MINOR_DEGREE_QUALITY = ['m', 'dim', '', 'm', 'm', '', '']  // i iiø III iv v VI VII

const PC_LIST = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const PC_LIST_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const PC_INDEX = { C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11 }
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm'])

function noteAt(rootPC, semitones, preferFlats) {
  const idx = ((rootPC + semitones) % 12 + 12) % 12
  return (preferFlats ? PC_LIST_FLAT : PC_LIST)[idx]
}

// Resolve a degree symbol like "I", "ii", "IV", "V7", "vi" into a chord name in given key.
// Numerals can carry a chord-suffix override after them, e.g. "V7" or "ii7".
function resolveDegree(deg, keyName) {
  const m = deg.match(/^([ivIV]+|[1-7])(.*)$/)
  if (!m) return deg
  const sym = m[1]
  const suffixOverride = m[2]

  const isMinorKey = /m$/i.test(keyName) && !keyName.includes('Maj')
  const keyRoot = keyName.replace(/m$/, '').replace(/M$/, '')
  const rootPC = PC_INDEX[keyRoot]
  if (rootPC == null) return deg
  const preferFlats = FLAT_KEYS.has(keyName) || FLAT_KEYS.has(keyRoot)

  const degIndex = parseRoman(sym)
  if (degIndex == null) return deg

  const semitones = isMinorKey ? MINOR_DEGREE_SEMITONES[degIndex] : MAJOR_DEGREE_SEMITONES[degIndex]
  const quality = isMinorKey ? MINOR_DEGREE_QUALITY[degIndex] : MAJOR_DEGREE_QUALITY[degIndex]
  const root = noteAt(rootPC, semitones, preferFlats)
  const finalQual = suffixOverride || quality
  return root + finalQual
}

function parseRoman(s) {
  if (/^[1-7]$/.test(s)) return parseInt(s, 10) - 1
  const map = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 }
  return map[s.toLowerCase()] ?? null
}

// The moves worship songs lean on, and where each one tends to sit. A slash is
// a bass note by scale degree: V/7 in G is D/F#.
export const PROGRESSIONS = [
  { id: 'pop', mode: 'major', label: '1 5 6 4', description: 'The everyday chorus loop. Strong and easy to sing over.', degrees: ['I', 'V', 'vi', 'IV'] },
  { id: 'pop2', mode: 'major', label: '6 4 1 5', description: 'Same chords starting on the minor. Suits a verse or a building bridge.', degrees: ['vi', 'IV', 'I', 'V'] },
  { id: 'four-start', mode: 'major', label: '4 1 5 6', description: 'Starts away from home, so it keeps moving. Good for a bridge that repeats.', degrees: ['IV', 'I', 'V', 'vi'] },
  { id: 'four-five-six', mode: 'major', label: '4 5 6 1/3', description: 'Climbs step by step. A natural lift into a chorus.', degrees: ['IV', 'V', 'vi', 'I/3'] },
  { id: 'walkdown', mode: 'major', label: '1 5/7 6 4', description: 'The bass walks down under a held top note. Gentle verses.', degrees: ['I', 'V/7', 'vi', 'IV'] },
  { id: 'prayer', mode: 'major', label: '1 4', description: 'Two chords, back and forth. Under prayer, a reading or free worship.', degrees: ['I', 'IV'] },
  { id: 'free', mode: 'major', label: '6 5/7 1 4', description: 'Turns slowly without landing hard. Room to sing freely over.', degrees: ['vi', 'V/7', 'I', 'IV'] },
  { id: 'two-start', mode: 'major', label: '2 4 1 5', description: 'Soft and open. Works for a reflective pre-chorus.', degrees: ['ii', 'IV', 'I', 'V'] },
  { id: 'doowop', mode: 'major', label: '1 6 4 5', description: 'A classic ballad shape that always wants to come home.', degrees: ['I', 'vi', 'IV', 'V'] },
  { id: 'canon', mode: 'major', label: '1 5 6 3 4 1 4 5', description: 'A long hymn-like line. Practise keeping the top note smooth.', degrees: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'] },
  { id: 'ending', mode: 'major', label: '4 5sus 5 1', description: 'The ending: hold the sus, let it fall, then rest.', degrees: ['IV', 'Vsus4', 'V', 'I'] },
  { id: 'minor-pop', mode: 'minor', label: '1 7 6 7', description: 'Steady and driving. Declaration songs in a minor key.', degrees: ['i', 'VII', 'VI', 'VII'] },
  { id: 'minor-lift', mode: 'minor', label: '1 6 3 7', description: 'Minor start that opens into the major. Big bridges.', degrees: ['i', 'VI', 'III', 'VII'] },
  { id: 'minor-soft', mode: 'minor', label: '1 4 6 7', description: 'Darker and slower. Lament and confession.', degrees: ['i', 'iv', 'VI', 'VII'] },
]

// For a progression + key, return the array of resolved chord names.
export function resolveProgression(progression, keyName) {
  if (!progression || !keyName) return []
  return progression.degrees.map(d => {
    const [deg, bass] = d.replace('ø', 'm7b5').split('/')
    const chord = resolveDegree(deg, keyName)
    return bass ? `${chord}/${resolveDegree(bass, keyName).match(/^[A-G][b#]?/)[0]}` : chord
  })
}
