// Runs shapeCheck over everything: the page's catalogue, and every shape a song
// could be given, for every root, quality, style and key.
import { CHORD_ROOTS, VOICINGS } from './catalog.js'
import { checkShape } from './shapeCheck.js'
import { shapeOptions } from './switching.js'
import { STYLES, chordTones, keyTonic, shapesFor, soundingName } from './worship.js'

const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const QUALITIES = ['', 'm', '5', 'sus2', 'sus4', '2', 'add9', 'madd9', '6', 'm6', '7', 'maj7', 'm7', '7sus4', '9', 'maj9', 'm9', 'dim', 'dim7', 'm7b5', 'aug']

const text = (f) => f.map((v) => v ?? 'x').join(' ')

/** { checked, problems: ['G5 x x 5 7 8 x: ...'] } */
export function auditShapes() {
  const problems = []
  let checked = 0
  const note = (where, name, frets, wrong) => {
    checked += 1
    for (const w of wrong) problems.push(`${where} ${name} ${text(frets)}: ${w}`)
  }

  const seen = new Set()
  for (const v of VOICINGS) {
    const wrong = checkShape({ name: v.displayName, frets: v.frets, exact: true })
    if (seen.has(v.id)) wrong.push('listed twice')
    seen.add(v.id)
    note('page', v.displayName, v.frets, wrong)
  }
  for (const root of CHORD_ROOTS) if (!VOICINGS.some((v) => v.rootChord === root)) problems.push(`page ${root}: no shapes`)

  for (const root of ROOTS) for (const q of QUALITIES) {
    const chord = root + q
    for (const key of ['G', root, ROOTS[(ROOTS.indexOf(root) + 7) % 12]]) {
      const tonic = keyTonic(key)
      for (const style of STYLES) {
        const list = shapesFor(chord, style.id, key)
        if (!list.length) problems.push(`${style.id} ${chord}: no shapes`)
        const once = new Set()
        for (const { frets, colour } of list) {
          const name = soundingName(chord, colour)
          // Ambient may hold the key's 1 or 5 through a plain chord.
          const also = style.pairs && chordTones(chord).plain ? [tonic, (tonic + 7) % 12] : []
          const wrong = checkShape({ name, frets, also })
          if (once.has(text(frets))) wrong.push('listed twice')
          once.add(text(frets))
          note(style.id, name, frets, wrong)
        }
      }
    }
    for (const g of shapeOptions(chord, { key: 'G' }).groups) for (const { frets, colour } of g.items) {
      const also = g.id === 'ambient' && chordTones(chord).plain ? [7, 2] : []
      note(`chooser ${g.id}`, soundingName(chord, colour), frets, checkShape({ name: soundingName(chord, colour), frets, also }))
    }
  }
  return { checked, problems }
}
