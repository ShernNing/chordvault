// The choices a player is offered: other complete sets of shapes for a section,
// and other shapes for one chord, smoothest first.
import { ADG, DGB, GBE, lowTriads, octaves, openFifths, wideTriads } from './families.js'
import {
  areaId, chordTones, describeMove, fretKey, keyTonic, moveCost, noteRoles, sectionSetup,
  shapeCost, shapesFor, soundingName, styleById, toSteps, voiceSection,
} from './worship.js'

const strings = (frets) => frets.flatMap((f, i) => (f == null ? [] : [i]))
const LOW_SETS = [[0, 1, 2], [1, 2, 3]]
const CENTRES = [3, 5, 7, 9, 11]
const MAX_SETS = 6
const STRING_NAMES = { '3,4,5': 'top strings', '2,3,4': 'middle strings', '1,2,3': 'low strings', '0,1,2': 'lowest strings' }

/** "top strings" when every shape sits on the same three strings, else ''. */
export const stringsName = (shapes) => {
  const sets = new Set(shapes.filter(Boolean).map((f) => strings(f).join()))
  return (sets.size === 1 && STRING_NAMES[[...sets][0]]) || ''
}

const spanOf = (path) => {
  const all = path.flatMap((c) => c.frets.filter((f) => f != null))
  return { lo: Math.min(...all), hi: Math.max(...all) }
}

/**
 * Complete sets for a section, each already connected: [{ area, lo, hi, shapes }].
 * The first (area null) is the suggestion; the rest run from low on the neck to
 * high. Every group of strings the whole section fits on gets at least one.
 */
export function sectionSets(label, chords, { style: styleId, key = null, plan = null } = {}) {
  const setup = sectionSetup(label, styleId, plan)
  const { style } = setup
  const { steps } = toSteps(chords)
  const make = (area) => {
    const path = voiceSection(steps, { ...setup, key, area }).filter(Boolean)
    if (!path.length) return null
    let work = 0
    for (let i = 1; i < path.length; i++) work += moveCost(path[i - 1].frets, path[i].frets)
    return { area, ...spanOf(path), shapes: path.map((c) => c.frets), work: work / Math.max(1, path.length - 1) }
  }
  const first = make(null)
  if (!first) return []
  const seen = new Set([first.shapes.map(fretKey).join()])
  const others = []
  for (const set of style.power ? LOW_SETS : style.sets) {
    const names = new Set(chords)
    const fits = [...names].filter((c) => shapesFor(c, style.id, key).some((s) => strings(s.frets).join() === set.join()))
    if (fits.length < names.size) continue // some chord would have to leave these strings
    for (const fret of CENTRES) {
      const s = make(areaId(set, fret))
      const id = s?.shapes.map(fretKey).join()
      if (!s || seen.has(id)) continue
      seen.add(id)
      others.push(s)
    }
  }
  others.sort((a, b) => a.work - b.work)
  const had = new Set([stringsName(first.shapes)])
  const leads = others.filter((s) => {
    const on = stringsName(s.shapes)
    return !had.has(on) && had.add(on)
  })
  return [first, ...[...leads, ...others.filter((s) => !leads.includes(s))].slice(0, MAX_SETS - 1).sort((a, b) => a.lo + a.hi - b.lo - b.hi)]
}

const unique = (list) => {
  const seen = new Set()
  return list.filter((c) => !seen.has(fretKey(c.frets)) && seen.add(fretKey(c.frets)))
}

// What may lead for each play style. A two-note shape always looks like less
// work than a chord, so it is only compared with its own kind.
const LEADS = {
  best: ['ring', 'open', 'full'],
  ambient: ['ambient'],
  rhythm: ['rhythm', 'open'],
  open: ['open', 'full', 'ring'],
  high: ['open', 'full', 'ring'],
  flow: ['full', 'open', 'wide'],
  ring: ['ring', 'full', 'open'],
}

/**
 * Shapes to swap in for one chord: { best, groups }. `prev` and `next` are the
 * shapes either side; with them every list runs smoothest first.
 */
export function shapeOptions(chordName, { style: styleId = 'ring', key = null, prev = null, next = null, current = null, zone = 69 } = {}) {
  const chord = chordTones(chordName)
  if (!chord) return { best: [], groups: [] }
  const style = styleById(styleId)
  const tonic = keyTonic(key)
  const flow = styleById('flow')
  const score = (c, st) => {
    const own = shapeCost(c, { style: st, zone, tonic, bass: chord.bass })
    if (!prev && !next) return own
    return (prev ? moveCost(prev, c.frets) : 0) + (next ? moveCost(c.frets, next) : 0) + own * 0.25
  }
  const list = (shapes, st, max) => unique(shapes)
    .map((c) => ({
      ...c,
      name: soundingName(chordName, c.colour),
      tones: strings(c.frets).length === 2 && c.colour !== 'octave' ? noteRoles(chordName, c.frets) : '',
      move: describeMove(prev, c.frets),
      score: score(c, st),
    }))
    .sort((a, b) => a.score - b.score)
    .slice(0, max)

  const fifths = openFifths(chord, tonic)
  const fifthsOn = (id, name, set) => ({
    id, kind: 'open', label: `Open fifths, ${name}`, hint: chord.need.some((n) => n > 9) ? 'No 3rd or 7th' : 'No 3rd',
    items: list(fifths.filter((c) => strings(c.frets).join() === set.join()), styleById(style.open ? style.id : 'open'), 6),
  })
  const groups = [
    fifthsOn('open', 'middle strings', DGB),
    fifthsOn('open-top', 'top strings', GBE),
    fifthsOn('open-low', 'low strings', ADG),
    { id: 'ring', label: key ? `Colours that ring in ${key}` : 'Colours', hint: '', items: list(shapesFor(chordName, 'ring', key).filter((c) => c.colour), styleById('ring'), 6) },
    { id: 'full', label: 'Full chord', hint: 'As written', items: list([...shapesFor(chordName, 'flow'), ...(chord.plain ? lowTriads(chord) : [])], flow, 9) },
    { id: 'wide', label: 'Wide', hint: 'One string skipped', items: list(chord.plain ? wideTriads(chord) : [], flow, 6) },
    { id: 'ambient', label: 'Two notes', hint: 'For swells', items: list(shapesFor(chordName, 'ambient', key), styleById('ambient'), 6) },
    { id: 'octave', label: 'Octaves', hint: 'The root alone', items: list(octaves(chord), flow, 3) },
    { id: 'rhythm', label: 'Low rhythm', hint: 'Under another guitar', items: list(shapesFor(chordName, 'rhythm'), styleById('rhythm'), 4) },
  ].filter((g) => g.items.length)

  const lead = LEADS[style.id]
  const best = []
  if (prev || next) {
    const pool = unique(groups.filter((g) => lead.includes(g.kind || g.id)).flatMap((g) => g.items.map((c) => ({ ...c, from: g.kind || g.id }))))
      .filter((c) => fretKey(c.frets) !== fretKey(current))
      .sort((a, b) => a.score - b.score)
    for (const c of pool) if (best.length < 3 && best.filter((b) => b.from === c.from).length < 2) best.push(c)
  }
  // The style being played comes first.
  const rank = (g) => (style.id === 'high' && g.id === 'open-top' ? -1 : (g.kind || g.id) === lead[0] ? 0 : 1)
  return { best, groups: groups.map((g, i) => [g, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([g]) => g) }
}
