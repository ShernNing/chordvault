// Suggested electric parts, worked out from a song's own chords and sections in
// one of the play styles. These are arrangement ideas, not a transcription of
// the recording, and are always labelled as such.
import { colourText, styleIn, voiceContent } from './voicings/worship'
import { delayTime, playNotes } from './playStyles'
import { genId } from './egLicks'
import { sectionName } from './egParts'

/** The parts on offer. `roles` are play styles, each made into its own part. */
export const SUGGEST_PLANS = [
  { id: 'best', label: 'Best mix', hint: 'Close shapes for verses, wider ones for choruses, joined up as smoothly as possible. Start here if unsure', roles: ['best'] },
  { id: 'ambient', label: 'Ambient', hint: 'Two high notes per chord, for swells and pads', roles: ['ambient'] },
  { id: 'ring', label: 'Ringing', hint: 'Picked, chiming shapes and a line to play. Good if you are the only electric', roles: ['ring'] },
  { id: 'duo', label: 'Two electrics', hint: 'Ringing up high and low rhythm underneath, out of each other’s way', roles: ['ring', 'rhythm'] },
  { id: 'flow', label: 'Full chords', hint: 'The chords as written, in small shapes', roles: ['flow'] },
  { id: 'open', label: 'Open fifths', hint: 'Root, 5th and octave, no 3rd. Big and clear, and safe under any singer', roles: ['open'] },
  { id: 'high', label: 'High fifths', hint: 'Open fifths on the top three strings. Bright, for lifting a chorus or bridge', roles: ['high'] },
  { id: 'rhythm', label: 'Low rhythm', hint: 'To sit under a part you already have', roles: ['rhythm'] },
]

/**
 * A picked line over the first few chords: low, high, middle, high on each
 * shape. The shapes already share notes, so the line connects by itself.
 */
export function pickedLine(shapes) {
  return shapes.flatMap((frets) => {
    const s = frets.flatMap((f, i) => (f == null ? [] : [i])).slice(-3)
    const order = s.length === 3 ? [s[0], s[2], s[1], s[2]] : s
    return order.map((string) => ({ string, fret: frets[string] }))
  })
}

const LINE_SECTIONS = new Set(['intro', 'instrumental'])
const LINE_CHORDS = 4

/**
 * { entries, section_notes } for one play style, in the song's stored key. One shape
 * per distinct chord per section; a repeated section appears once. `picks` and
 * `plan` are the choices saved for the song (see voicings/songShapes).
 */
export function suggestPart(parsedContent, style, { key = null, bpm = null, meter, picks = null, plan = null } = {}) {
  const entries = []
  const section_notes = {}
  const seen = new Set()
  const delay = delayTime(bpm, meter)
  const voiced = voiceContent(parsedContent, { style, key, picks, plan })
  const notes = playNotes(voiced.map((s) => sectionName(s.label)), styleIn(plan, style))
  const hasLineSection = voiced.some((s) => LINE_SECTIONS.has(s.kind))

  voiced.forEach(({ label, kind, items, style: own }, k) => {
    const section = sectionName(label)
    const id = section.toLowerCase()
    if (seen.has(id)) return
    seen.add(id)

    const shown = new Set()
    for (const it of items) {
      if (!it.frets || shown.has(it.chord)) continue
      shown.add(it.chord)
      const why = [it.tones, it.move, colourText(it.colour, it.chord)].filter(Boolean).join('. ')
      entries.push({
        id: genId(), type: 'chord', chord: it.name, frets: it.frets, section,
        label: why.charAt(0).toUpperCase() + why.slice(1),
      })
    }

    // With no intro or instrumental written out, the chorus carries the line.
    const wantsLine = (own === 'ring' || own === 'best') && (LINE_SECTIONS.has(kind) || (!hasLineSection && kind === 'chorus'))
    if (wantsLine) {
      const run = []
      for (const it of items) {
        if (it.frets && it.move !== 'Same shape' && run.length < LINE_CHORDS) run.push(it)
      }
      if (run.length > 1) {
        entries.push({
          id: genId(), type: 'lick', notes: pickedLine(run.map((r) => r.frets)), section,
          label: 'Picked line in eighths: low, high, middle, high on each shape',
        })
      }
    }

    if (section) {
      const { tags, text } = notes[k]
      const ms = delay.ms && tags.includes('Delay') ? ` ${delay.name} delay: ${delay.ms} ms.` : ''
      section_notes[section] = { tags, text: text + ms }
    }
  })
  return { entries, section_notes }
}
