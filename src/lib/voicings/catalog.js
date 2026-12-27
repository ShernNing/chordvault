// The shapes on the Guitar shapes page: every chord root, grouped by family.
//
// frets: [lowE, A, D, G, B, highE], null = muted string, N = fret N. Every shape
// is movable (no open strings), so it works in all 12 keys.
//
// Built from the same shape builders the songs use (worship.js, families.js), so
// the page and the chart can't drift apart. scripts/verify-voicings.mjs checks
// every shape on both.

import { isMovable, voicingPosition } from './notes.js'
import { pitchClassIndex } from './transpose.js'
import { chordTones } from './worship.js'
import { ADG, DGB, GBE, lowTriads, octaves, openFifths, stack, wideTriads } from './families.js'
import { isPlayable, reachMm } from './playability.js'

const MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
const DIM = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** Families in the order they are shown. */
export const FAMILIES = [
  { id: 'open', label: 'Open fifths', hint: 'Root and 5th, no 3rd. Fits major or minor.' },
  { id: 'triad', label: 'Triads', hint: 'The whole chord in three or four strings.' },
  { id: 'wide', label: 'Wide', hint: 'The whole chord spread out, one string skipped.' },
  { id: 'colour', label: 'Sus and add9', hint: 'Open colours for holding and building.' },
  { id: 'seventh', label: '7ths', hint: 'Softer and richer.' },
  { id: 'octave', label: 'Octaves', hint: 'The root alone, for lines and big bridges.' },
]

export const CHORD_ROOTS = [...MAJOR, ...MINOR.map((r) => `${r}m`), ...DIM.map((r) => `${r}dim`), 'Bm7b5']

const LETTERS = ['E', 'A', 'D', 'G', 'B', 'e']
const played = (f) => f.flatMap((v, i) => (v == null ? [] : [i]))
const sig = (f) => f.map((v) => (v == null ? 'x' : v)).join('-')
const rootOf = (chord) => chord.match(/^[A-G][b#]?/)[0]

const frets = (list) => list.map((s) => s.frets)
const TOP4 = [2, 3, 4, 5]
const orders = (tones) => (tones.length < 2 ? [tones] : tones.flatMap((t, i) => orders(tones.filter((_, k) => k !== i)).map((rest) => [t, ...rest])))
const fifthOf = (t) => t.may[1] ?? 7
const closeShapes = (name) => {
  const t = chordTones(name)
  return [ADG, DGB, GBE].flatMap((s) => orders([0, t.third, fifthOf(t)]).flatMap((o) => stack(s, o, t.root)))
}
// Four strings, four different notes: nothing left out and nothing doubled.
const fourTones = (name) => {
  const t = chordTones(name)
  const tones = [...new Set([0, ...t.need, fifthOf(t)])]
  return orders(tones).flatMap((o) => stack(TOP4, o, t.root))
}
const triads = (name) => [...frets(lowTriads(chordTones(name))), ...closeShapes(name), ...doubled(name)]

// The triad with one note doubled, on the top four strings.
function doubled(name) {
  const t = chordTones(name)
  const [r, third, fifth] = [0, t.third, fifthOf(t)]
  return [[r, third, fifth, r], [third, fifth, r, third], [fifth, r, third, fifth]].flatMap((o) => stack(TOP4, o, t.root))
}

/** [family, suffix to show, shapes] for one chord root. */
function shapesOf(rootChord) {
  const r = rootOf(rootChord)
  const quality = rootChord.slice(r.length)
  const t = chordTones(rootChord)
  const seventh = (q) => ['seventh', q, fourTones(r + q)]
  if (quality === 'm7b5') return [seventh('m7b5')]
  if (quality === 'dim') return [['triad', 'dim', triads(rootChord)], ['wide', 'dim', frets(wideTriads(t))], seventh('dim7'), seventh('m7b5')]
  const colours = quality === 'm'
    ? [['colour', 'madd9', fourTones(`${r}madd9`)]]
    : [
        ['colour', 'sus2', frets(openFifths(chordTones(`${r}sus2`)))],
        ['colour', 'sus4', frets(openFifths(chordTones(`${r}sus4`)))],
        ['colour', 'add9', fourTones(`${r}add9`)],
      ]
  return [
    ['open', '5', frets(openFifths(t))],
    ['triad', quality, triads(rootChord)],
    ['wide', quality, frets(wideTriads(t))],
    ...colours,
    ...(quality === 'm' ? [seventh('m7')] : [seventh('maj7'), seventh('7')]),
    ['octave', ' octaves', frets(octaves(t))],
  ]
}

const INVERSION = { 0: null, 2: '1st', 3: '1st', 4: '1st', 5: '1st', 6: '2nd', 7: '2nd', 8: '2nd', 9: '3rd', 10: '3rd', 11: '3rd' }
const BOTTOM = { null: 'root at the bottom', '1st': '1st inversion', '2nd': '5th at the bottom', '3rd': '7th at the bottom' }
const OPEN_MIDI = [40, 45, 50, 55, 59, 64]

function record(rootChord, family, suffix, f) {
  const root = rootOf(rootChord)
  const strings = played(f)
  const low = (OPEN_MIDI[strings[0]] + f[strings[0]] - pitchClassIndex(root) + 120) % 12
  const inversion = INVERSION[low] ?? null
  const on = strings.map((i) => LETTERS[i]).join('-')
  const displayName = root + suffix
  return {
    id: `${rootChord.replace(/[^A-Za-z0-9]/g, '')}-${sig(f)}`,
    rootChord,
    displayName,
    frets: f,
    sourceKey: 'G',
    family,
    movable: isMovable(f),
    position: voicingPosition(f),
    shape: on,
    inversion,
    tags: [family, on],
    description: family === 'octave' ? `Mute the string between.` : `${BOTTOM[inversion]}.`.replace(/^./, (c) => c.toUpperCase()),
  }
}

// Middle strings first, then the top three, then the rest; low on the neck before high.
const PLACES = { 'D-G-B': 0, 'G-B-E': 1 }
const place = (v) => PLACES[v.shape] ?? 2
const byPlace = (a, b) => place(a) - place(b) || a.position - b.position || reachMm(a.frets) - reachMm(b.frets)
const order = new Map(FAMILIES.map((f, i) => [f.id, i]))

function build() {
  return CHORD_ROOTS.flatMap((rootChord) => {
    const seen = new Set()
    return shapesOf(rootChord).flatMap(([family, suffix, list]) => list
      .filter((f) => isPlayable(f) && !seen.has(sig(f)) && seen.add(sig(f)))
      .map((f) => record(rootChord, family, suffix, f))
      .sort(byPlace))
  }).map((v, i) => [v, i])
    .sort(([a, i], [b, j]) => (a.rootChord === b.rootChord ? order.get(a.family) - order.get(b.family) : 0) || i - j)
    .map(([v]) => v)
}

export const VOICINGS = build()

// Taken off the page because they ask for too long a stretch (or sit too high),
// but still shown to anyone who had starred them.
export const RETIRED = [
  ['G', '7', [null, null, 5, 4, 3, 1]],
  ['Gm', 'm7', [null, null, 5, 3, 3, 1]],
  ['A', '7', [null, null, 7, 6, 5, 3]],
  ['Am', 'm7', [null, null, 7, 5, 5, 3]],
  ['F#m', 'm7', [null, null, 16, 14, 14, 12]],
].map(([chord, suffix, f]) => ({ ...record(chord, 'seventh', suffix, f), retired: true }))

export const VOICINGS_BY_CHORD = VOICINGS.reduce((acc, v) => {
  (acc[v.rootChord] = acc[v.rootChord] || []).push(v)
  return acc
}, {})

/** Shapes for a chord however its root is spelled: Gb finds F#. */
export function voicingsFor(chord) {
  if (VOICINGS_BY_CHORD[chord]) return VOICINGS_BY_CHORD[chord]
  const root = String(chord ?? '').match(/^[A-G][b#]?/)?.[0]
  if (!root) return []
  const same = CHORD_ROOTS.find((c) => pitchClassIndex(c) === pitchClassIndex(root) && c.slice(rootOf(c).length) === chord.slice(root.length))
  return (same && VOICINGS_BY_CHORD[same]) || []
}
