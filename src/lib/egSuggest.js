// Suggested electric parts built from a song's own chords. These are playable
// ideas, not a transcription of the recording, and are always labelled as such.
import { chordSequenceFromParsedContent, pickVoicingPath, PRESETS } from './voicings/flow'
import { pitchClassIndex } from './voicings/transpose'
import { genId } from './egLicks'
import { sectionName } from './egParts'

const preset = (id) => PRESETS.find((p) => p.id === id)

/** Root + fifth + octave, low on the neck, rooted on whichever string sits lower. */
export function powerChord(chord) {
  const pc = pitchClassIndex(chord)
  if (pc == null) return null
  const onE = (pc - 4 + 12) % 12
  const onA = (pc - 9 + 12) % 12
  const fifth = /dim|°|b5/i.test(chord) ? 1 : /aug|\+/.test(chord) ? 3 : 2
  return onE <= onA
    ? [onE, onE + fifth, onE + 2, null, null, null]
    : [null, onA, onA + fifth, onA + 2, null, null]
}

const triadPath = (chords) => pickVoicingPath(chords, preset('set-gbe')).map((p) => p.frets)

export const SUGGEST_STYLES = [
  {
    id: 'triads',
    label: 'High triads',
    hint: 'Small shapes on the top three strings, smooth changes',
    frets: triadPath,
    tone: (section) => (/chorus|bridge/i.test(section) ? ['Drive', 'Delay'] : ['Clean', 'Delay']),
  },
  {
    id: 'power',
    label: 'Low rhythm',
    hint: 'Power chords that leave room above',
    frets: (chords) => chords.map(powerChord),
    tone: (section) => (/chorus|bridge/i.test(section) ? ['Drive'] : ['Drive', 'Palm mute']),
  },
  {
    id: 'ambient',
    label: 'Ambient two-note',
    hint: 'Top two notes of each chord, for swells and pads',
    frets: (chords) => triadPath(chords).map((f) => f && [null, null, null, null, f[4], f[5]]),
    tone: () => ['Swells', 'Reverb'],
  },
]

/**
 * { entries, section_notes } for a new part, in the song's stored key.
 * One voicing per distinct chord per section; a repeated section appears once.
 */
export function suggestPart(parsedContent, styleId) {
  const style = SUGGEST_STYLES.find((s) => s.id === styleId)
  const entries = []
  const section_notes = {}
  const seen = new Set()
  for (const { label, chords } of chordSequenceFromParsedContent(parsedContent)) {
    const section = sectionName(label)
    const frets = style.frets(chords)
    chords.forEach((chord, i) => {
      const key = `${section.toLowerCase()}|${chord}`
      if (seen.has(key) || !frets[i]?.some((f) => f != null)) return
      seen.add(key)
      entries.push({ id: genId(), type: 'chord', chord, frets: frets[i], label: '', section })
      if (section) section_notes[section] = { tags: style.tone(section), text: '' }
    })
  }
  return { entries, section_notes }
}
