// How to play each style, section by section. One table feeds the notes on the
// chart, the guide beside it, the stage view and suggested EG parts, so they
// always agree. The matching chord shapes live in voicings/worship.js under the
// same ids.
//
// What the ambient notes rest on: two or three strings held high, few changes
// (worshipartistry.com, 3 keys to playing ambient guitar); fade before the chord
// changes and leave silence between swells (theworshipmusician.com, pads and
// swells); delay, reverb and pedal order (sandymusiclab.com, ambient worship
// sound). Pre-chorus and bridge advice, and the 6/8 delay, are our own arranging
// sense.
import { DEFAULT_STYLE, sectionKind } from './voicings/worship'
import { pitchClassIndex } from './voicings/transpose'
import { transposeKey } from './transposition'
import { DEFAULT_METER } from './meter'

const delayText = (d) => `${d.name}${d.ms ? `, ${d.ms} ms` : ''}`

const GUIDE = {
  best: {
    touch: [
      'Keep your fingers down on the notes that do not change. The shapes are chosen to share them.',
      'Let each shape ring right up to the next one.',
      'Verse shapes are small and chorus shapes are wide, so let your picking hand follow.',
    ],
    setup: (d) => [
      ['Delay', `${delayText(d)}. 3 repeats, quieter than the note you pick`],
      ['Reverb', 'Medium'],
      ['Drive', 'Barely on for verses, a step up for choruses'],
    ],
    sections: {
      intro: [['Clean', 'Delay'], 'Pick each shape low to high and let it ring into the next.'],
      verse: [['Clean', 'Reverb'], 'One soft strum per chord, or sit out until halfway. The vocal leads here.'],
      verseLater: [['Clean', 'Delay'], 'Light picking, a little more movement than the first verse.'],
      prechorus: [['Clean', 'Delay'], 'One strum per chord, then steady eighths in the last bar to build.'],
      chorus: [['Drive', 'Delay', 'Let ring'], 'The shapes open up. Hit each change and let the held notes carry over.'],
      bridge: [['Delay', 'Let ring'], 'Start with one shape per chord, then pick eighths as it builds.'],
      instrumental: [['Lead', 'Delay'], 'Pick through the shapes and bring out the top note.'],
      outro: [['Clean', 'Reverb'], 'Back to one soft shape per chord. Let the last one ring.'],
    },
  },
  ambient: {
    touch: [
      'Volume off, pick both notes, then roll up over one or two beats.',
      'Fade out before the chord changes, and move your hand while it is silent.',
      'Pick with the side of your thumb for a softer start to the note.',
      'If keys are already holding a pad, play higher or leave the space.',
    ],
    setup: (d) => [
      ['Volume', 'Pedal before delay and reverb, so the tail carries on when you fade'],
      ['Delay', `${delayText(d)}. 3 to 5 repeats, a little under half wet`],
      ['Reverb', 'Long, 4 to 7 seconds. About half wet alone, a third with the full band'],
      ['Drive', 'Barely past clean, or off'],
    ],
    sections: {
      intro: [['Swells', 'Reverb'], 'Swell the first chord in from nothing. One swell per bar.'],
      verse: [['Swells', 'Reverb'], 'One swell every two bars. The gaps leave room for the words.'],
      verseLater: [['Swells', 'Reverb'], 'One swell per chord. Stay on the same strings.'],
      prechorus: [['Swells', 'Delay'], 'Bring the swells closer together, each a little louder than the last.'],
      chorus: [['Delay', 'Let ring'], 'Stay behind the band. Pick the two notes once per chord and let the delay fill. Less reverb here.'],
      bridge: [['Swells', 'Delay'], 'If it drops, swells alone. If it builds, tremolo-pick the two notes and grow.'],
      instrumental: [['Swells', 'Delay'], 'Hold the top note over the changes. Few notes, long tails.'],
      outro: [['Swells', 'Reverb'], 'One last swell. Let it ring under the prayer or into the next song.'],
    },
  },
  ring: {
    touch: [
      'Pick one string at a time and let each note ring into the next.',
      'Keep your fingers down on the notes that do not change.',
      'Play straight eighths and let the delay fill in the gaps.',
    ],
    setup: (d) => [
      ['Delay', `${delayText(d)}. 3 or 4 repeats, quieter than the note you pick`],
      ['Reverb', 'Medium, lower than the delay'],
      ['Drive', 'Light. Add a little for choruses'],
    ],
    sections: {
      intro: [['Clean', 'Delay'], 'Carry the picked line. Let each note ring into the next chord.'],
      verse: [['Swells', 'Reverb'], 'One soft swell per chord, or sit out until halfway. The vocal leads here.'],
      verseLater: [['Clean', 'Delay'], 'Light picking, a little more movement than the first verse.'],
      prechorus: [['Clean', 'Delay'], 'One strum per chord, then steady eighths in the last bar to build.'],
      chorus: [['Drive', 'Delay', 'Let ring'], 'Strum on each chord change and let it ring. Leave gaps for the vocal.'],
      bridge: [['Delay', 'Let ring'], 'Start with the top two strings only. Add a string each time round, drive on for the last.'],
      instrumental: [['Lead', 'Delay'], 'No vocal, so the picked line comes to the front.'],
      outro: [['Swells', 'Reverb'], 'Bring it down. Swell the last chord and let it fade.'],
    },
  },
  flow: {
    touch: [
      'Small shapes, light strums. You are adding to the acoustic, not doubling it.',
      'Mute the strings you are not playing with the side of a finger.',
    ],
    setup: () => [
      ['Tone', 'Clean, or just breaking up when you dig in'],
      ['Reverb', 'Short to medium'],
      ['Delay', 'Low or off, so the strums stay clear'],
    ],
    sections: {
      intro: [['Clean', 'Let ring'], 'One strum per chord. Let the acoustic or keys set the feel.'],
      verse: [['Clean'], 'One light strum per chord, or sit out until halfway.'],
      verseLater: [['Clean'], 'Short offbeat strums to add some movement.'],
      prechorus: [['Clean'], 'Steady strums, growing into the chorus.'],
      chorus: [['Drive', 'Let ring'], 'Full strums on the changes. Leave the fast strumming to the acoustic.'],
      bridge: [['Drive', 'Let ring'], 'Start with one strum per bar and build to every beat.'],
      instrumental: [['Drive', 'Let ring'], 'Strum the changes and let the lead sit on top.'],
      outro: [['Clean', 'Let ring'], 'Back to one strum per chord. Let the last one ring.'],
    },
  },
  open: {
    touch: [
      'Three fingers on three strings. Mute the rest with the side of your hand.',
      'Hit all three together, or pick them low to high and let them ring.',
      'Slide between shapes on the same strings, so the notes join up.',
    ],
    setup: (d) => [
      ['Drive', 'Light to medium. With no 3rd in the shape it stays clear when you push it'],
      ['Delay', `${delayText(d)}. 2 or 3 repeats, tucked under`],
      ['Reverb', 'Medium'],
    ],
    sections: {
      intro: [['Drive', 'Let ring'], 'One shape per chord, held. It leaves the big notes to the band.'],
      verse: [['Clean', 'Let ring'], 'Pick the three notes low to high, once per chord. Or sit out until halfway.'],
      verseLater: [['Clean', 'Delay'], 'Pick steady eighths across the shape, quietly.'],
      prechorus: [['Drive'], 'One hit per chord, then eighths in the last bar to build.'],
      chorus: [['Drive', 'Let ring'], 'Hit each change and let it ring wide under the vocal.'],
      bridge: [['Drive', 'Delay'], 'Start low and quiet. Move to a higher set each time round.'],
      instrumental: [['Drive', 'Delay'], 'Push the top note of each shape: it is the tune.'],
      outro: [['Clean', 'Let ring'], 'Back to one soft shape per chord. Hold the last one.'],
    },
  },
  high: {
    touch: [
      'Three fingers on the top three strings. Mute the rest with the side of your hand.',
      'Let the shape ring, or pick it low to high so each note is heard.',
      'Leave space. Up here every note is easy to hear.',
    ],
    setup: (d) => [
      ['Drive', 'Light. Roll the tone back a little if it gets sharp'],
      ['Delay', `${delayText(d)}. 3 or 4 repeats, quieter than the note you pick`],
      ['Reverb', 'Medium to long'],
    ],
    sections: {
      intro: [['Clean', 'Delay'], 'Pick the three notes low to high and let them ring over the band.'],
      verse: [['Sit out'], 'Sit out, or pick one soft shape per chord. This is close to where the vocal sits.'],
      verseLater: [['Clean', 'Delay'], 'One picked shape per chord, quietly.'],
      prechorus: [['Clean', 'Delay'], 'One shape per chord, then steady eighths in the last bar to build.'],
      chorus: [['Drive', 'Delay', 'Let ring'], 'Hit each change once and let it ring above the band.'],
      bridge: [['Delay', 'Let ring'], 'Start with one shape per chord. Pick eighths as it builds.'],
      instrumental: [['Lead', 'Delay'], 'Push the top note of each shape: it is the tune.'],
      outro: [['Clean', 'Reverb'], 'One soft shape per chord. Let the last one fade.'],
    },
  },
  rhythm: {
    touch: [
      'Rest your palm by the bridge for the muted parts, and lift it to open up.',
      'Lock in with the kick drum and bass.',
      'Low and simple, so the high part and the vocal stay clear.',
    ],
    setup: () => [
      ['Drive', 'Medium. Less than you think once the band is in'],
      ['Reverb', 'Short'],
      ['Delay', 'Off'],
    ],
    sections: {
      intro: [['Sit out'], 'Leave the intro to the high part.'],
      verse: [['Sit out'], 'Sit out, or one held low chord per bar.'],
      verseLater: [['Drive', 'Palm mute'], 'Palm-muted eighths, quiet and even.'],
      prechorus: [['Drive', 'Palm mute'], 'Start muted, open up gradually into the chorus.'],
      chorus: [['Drive', 'Let ring'], 'Big and simple: one hit per chord, let it ring.'],
      bridge: [['Drive'], 'Hold whole notes while it builds, then drive eighths on the last time.'],
      instrumental: [['Drive', 'Let ring'], 'Hold the chords under the lead line.'],
      outro: [['Sit out'], 'Drop out and leave the ending to the high part.'],
    },
  },
}
const guideFor = (id) => GUIDE[id] || GUIDE[DEFAULT_STYLE]

/**
 * Delay repeat for a tempo: { name, ms }, ms null without a usable tempo. Dotted
 * eighth is the usual worship repeat. In 6/8 that splits each group of three in
 * two and fights the feel, so repeat on the eighth, which is what the bpm counts.
 */
export function delayTime(bpm, meter = DEFAULT_METER) {
  const n = Number(bpm)
  const [name, beats] = meter === '6/8' ? ['Eighth note', 1] : ['Dotted eighth', 0.75]
  return { name, ms: n >= 30 && n <= 300 ? Math.round((60000 * beats) / n) : null }
}

/** What to do in one kind of section: { tags, text }. */
export function sectionPlay(styleId, kind) {
  const [tags, text] = guideFor(styleId).sections[kind] || guideFor(styleId).sections.verse
  return { tags: [...tags], text }
}

/**
 * Notes for a list of section labels, in order. The first verse and later
 * verses differ, so this needs the whole song, not one label. `styleId` may be a
 * function of the label, for songs where a section has a style of its own.
 */
export function playNotes(labels, styleId) {
  const styleOf = typeof styleId === 'function' ? styleId : () => styleId
  const first = { name: null }
  return labels.map((label) => {
    let kind = sectionKind(label)
    if (kind === 'verse') {
      const name = String(label || '').toLowerCase()
      first.name ??= name
      if (name !== first.name) kind = 'verseLater'
    }
    return { label, kind, ...sectionPlay(styleOf(label), kind) }
  })
}

/** Map<line index of the section header, { tags, text }> for the chart. */
export function chartNotes(parsedContent, styleId) {
  const at = (Array.isArray(parsedContent) ? parsedContent : []).flatMap((l, i) => (l?.type === 'section_header' ? [i] : []))
  const notes = playNotes(at.map((i) => String(parsedContent[i].text || '').replace(/[[\]:]/g, '').trim()), styleId)
  return new Map(at.map((line, k) => [line, notes[k]]))
}

/** { touch: [text], setup: [[what, setting]], under } for the guide panel. */
export function styleGuide(styleId, { bpm = null, key = null, meter = DEFAULT_METER } = {}) {
  const g = guideFor(styleId)
  let under = null
  if (styleId === 'ambient' && pitchClassIndex(key) != null) {
    const root = String(key).match(/^[A-G][b#]?/)[0]
    // The 1 and 5 belong to every common chord in the key, so nothing clashes
    // whatever the keys or the leader do.
    under = `Under a prayer or reading, swell only ${root} and ${transposeKey(root, 7)}. They sit under most chords in the key.`
  }
  return { touch: g.touch, setup: g.setup(delayTime(bpm, meter)), under }
}
