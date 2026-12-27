// Changing shapes in a written electric part: swap one chord's shape, and if the
// player wants, re-fit the others in its section so the part still connects.
// Works on entries as shown on screen (see displayEntry in egLicks).
import { STYLES, colourText, describeMove, fretKey, shapesFor, soundingName, voiceSong } from './voicings/worship'
import { sectionName } from './egParts'
import { CHORD_RE } from './voicings/inlineVoicings'
import { entryType } from './egLicks'

const COLOURS = ['five', 'sus2', 'add9', 'm7', 'sus4', 'octave']

/** Map<section name in lower case, [chords]> for the song as shown. */
export function sectionChords(content) {
  const out = new Map()
  let name = ''
  for (const line of Array.isArray(content) ? content : []) {
    if (line?.type === 'section_header') name = sectionName(line.text).toLowerCase()
    if (line?.type !== 'chord_line') continue
    const list = out.get(name) || []
    for (const { text } of line.tokens || []) {
      const chord = String(text || '').trim()
      if (CHORD_RE.test(chord) && !list.includes(chord)) list.push(chord)
    }
    out.set(name, list)
  }
  return out
}

/**
 * The chart's chord behind an entry. A suggested part is named for what is
 * played ("G5"), but the choices should be for what is written ("G").
 */
export function writtenChord(entryChord, chords = []) {
  if (chords.includes(entryChord)) return entryChord
  return chords.find((c) => COLOURS.some((k) => soundingName(c, k) === entryChord)) || entryChord
}

/**
 * The play style these entries were most likely made in: the one that explains the
 * most of them, and on a tie the one with fewer shapes to its name (every full
 * chord is also in Ringing). `fallback` when none explains any.
 */
export function likelyStyle(entries, chords, key, fallback) {
  const scored = STYLES.map(({ id }) => {
    const lists = entries.map((e) => shapesFor(writtenChord(e.chord, chords), id, key))
    return {
      id,
      fits: lists.filter((list, i) => list.some((s) => fretKey(s.frets) === fretKey(entries[i].frets))).length,
      size: lists.reduce((n, list) => n + list.length, 0),
    }
  }).sort((a, b) => b.fits - a.fits || a.size - b.size)
  return scored[0].fits ? scored[0].id : fallback
}

const AUTO = /^(same shape|(hold|move|jump to) strings? |slide the whole shape )/i
const ROLES = /^(root|(flat |sharp )?\d(th|rd))((, | and )(root|(flat |sharp )?\d(th|rd)))*$/i
const COLOUR_NOTES = new Set([...COLOURS.map((c) => colourText(c)), colourText('five', 'G7')].map((t) => t.toLowerCase()))

/** True for a label the app wrote itself. A player's own note is left alone. */
export const isAutoLabel = (label) => !label || label.split('. ').every((p) => AUTO.test(p) || ROLES.test(p) || COLOUR_NOTES.has(p.toLowerCase()))

const labelFor = ({ tones, move, colour, chord }) => {
  const why = [tones, move, colourText(colour, chord)].filter(Boolean).join('. ')
  return why.charAt(0).toUpperCase() + why.slice(1)
}

/**
 * The entries of one section after giving entry `id` a new shape: only the ones
 * that changed. With `fit`, chords the player has not picked by hand move to
 * stay close. Picked entries carry `picked`, so later changes leave them be.
 */
export function changeShape(entries, id, shape, { chords = [], style, key = null, section = '', fit = false }) {
  const list = entries.filter((e) => entryType(e) === 'chord')
  const target = list.find((e) => e.id === id)
  if (!target) return []
  const written = list.map((e) => writtenChord(e.chord, chords))
  const at = list.indexOf(target)
  const pinOf = (e, i) => {
    if (i === at) return { name: written[i], frets: shape.frets, colour: shape.colour ?? null, displayedName: shape.name }
    return e.picked || !fit ? { name: written[i], frets: e.frets, colour: null, displayedName: e.chord } : null
  }
  const [{ items }] = voiceSong([{ label: section, chords: written, pins: list.map(pinOf) }], { style, key })
  return list.flatMap((e, i) => {
    const it = items[i]
    if (!it.frets) return []
    const next = { ...e, chord: it.name, frets: it.frets }
    if (i === at) next.picked = true
    if (isAutoLabel(e.label)) {
      // Without a colour to go by, keep the fragment that named it.
      const kept = i !== at && it.picked ? (e.label || '').split('. ').filter((p) => p && !AUTO.test(p)).join('. ') : null
      next.label = kept == null ? labelFor(it) : labelFor({ move: describeMove(it.prevFrets, it.frets), tones: kept })
    }
    const same = next.chord === e.chord && fretKey(next.frets) === fretKey(e.frets) && next.label === e.label
    return same && i !== at ? [] : [next]
  })
}
