// Worship voicing engine: works out real chord tones, builds playable shapes,
// and picks the path through a song that a thoughtful electric player would.
//
// What it weighs (and why):
//  - Voice leading: hold common notes, move the rest by step, keep a singable
//    top note. That is what makes changes sound connected.
//  - The key: the "ring" style keeps the key's 1 and 5 sounding over the changes, which
//    turns IV into add9 and vi into m7.
//  - The section: verses stay lower and sparser, choruses and bridges lift.
//  - Ambient: only two notes, up high, usually with one of them held still. The
//    band supplies the rest of the chord.
//  - Memory: a chord gets the same shape every time it returns in a section.
// Extra colour is only ever added in the "ring" and "open" styles, and is always
// named. So is a missing 3rd: a G with no 3rd is shown as "G5 for G".

import { STRING_OPEN_MIDI, voicingPosition } from './notes.js'
import { pitchClassIndex } from './transpose.js'
import { lowFifths, openFifths } from './families.js'
import { fingersNeeded, reachMm, MAX_REACH_MM } from './playability.js'

const mod12 = (n) => ((n % 12) + 12) % 12
const played = (frets) => frets.flatMap((f, i) => (f == null ? [] : [i]))
const midisOf = (frets) => played(frets).map((i) => STRING_OPEN_MIDI[i] + frets[i])
/** "x-x-5-7-8-x", '' for no shape. */
export const fretKey = (frets) => (frets ? frets.map((f) => (f == null ? 'x' : f)).join('-') : '')

// ─── Chord names → tones ────────────────────────────────────────────────────
/**
 * { root, bass, need, may, third, plain } as intervals above the root, or null.
 * `need` must be in the shape; `may` can fill it out. The root is optional on
 * chords with extensions, because the bass player has it.
 */
export function chordTones(name) {
  const m = String(name ?? '').trim().match(/^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/)
  if (!m) return null
  const root = pitchClassIndex(m[1])
  const bass = m[3] ? pitchClassIndex(m[3]) : null
  if (root == null) return null
  const q = m[2].replace(/[()\s]/g, '').replace(/major|Maj|MAJ|Δ/g, 'maj').replace(/^M(?=7|9|$)/, 'maj').replace(/minor|min|^-/, 'm')
  if (!/^(maj|m|dim|aug|sus|add|no|°|ø|o|\+|[#b]?(?:13|11|2|4|5|6|7|9)|\/9)*$/.test(q)) return null

  if (/^5|no3/.test(q)) return { root, bass, need: [0, 7], may: [], third: null, plain: false }

  const half = /ø|m7b5/.test(q)
  const dim = !half && /dim|°|^o/.test(q)
  const minor = half || dim || /^m(?!aj)/.test(q)
  const fifth = half || dim || /b5/.test(q) ? 6 : /aug|\+|#5/.test(q) ? 8 : 7
  const sus4 = /sus(?!2)|^4$/.test(q)
  const sus2 = /sus2/.test(q)
  const third = sus4 || sus2 ? null : minor ? 3 : 4
  // "add9" is not a 9 chord: strip added notes before looking for a 7th.
  const rest = q.replace(/add[#b]?\d+/g, '').replace(/sus[24]?/g, '').replace(/[#b]5/g, '')
  const seventh = dim ? (/7/.test(rest) ? 9 : null)
    : /maj(7|9|11|13)/.test(rest) ? 11
      : /7|9(?<!6\/9|69)|11|13/.test(rest) && !/6/.test(rest) ? 10 : null
  const ninth = /add[29]|^2$|9/.test(q) && !/[#b]9/.test(q)
  const fourth = /add(4|11)|11/.test(q)
  const sixth = /6/.test(rest) || /13/.test(rest)

  const need = []
  if (third != null) need.push(third)
  if (sus4) need.push(5)
  if (sus2 || ninth) need.push(2)
  if (fourth && !sus4) need.push(5)
  if (seventh != null) need.push(seventh)
  if (sixth) need.push(9)
  if (fifth !== 7) need.push(fifth)
  const plain = need.length <= 1 && third != null && fifth === 7 && !dim
  return { root, bass, need: [...new Set(need)], may: [0, fifth], third, plain }
}

/** Major-key tonic pitch class for a key name; minor keys use their relative major. */
export function keyTonic(key) {
  const pc = pitchClassIndex(key)
  if (pc == null) return null
  return /m(?!aj)/.test(String(key).slice(1)) ? mod12(pc + 3) : pc
}

// Colour that belongs on each degree when the 1 and 5 of the key ring through.
// `swap` replaces the third (a sus chord); the others are added notes.
const COLOUR = {
  0: { minor: false, add: 2 },   // I    → add9
  5: { minor: false, add: 2 },   // IV   → add9 (its 9th is the key's 5)
  7: { minor: false, swap: 5 },  // V    → sus4 (its 4th is the key's 1)
  9: { minor: true, add: 10 },   // vi   → m7   (its 7th is the key's 5)
  2: { minor: true, add: 10 },   // ii   → m7   (its 7th is the key's 1)
  4: { minor: true, add: 10 },   // iii  → m7
}

/** The colour variants a plain triad may take in this key: [] when none fit. */
function colourOptions(chord, tonic) {
  if (!chord.plain || tonic == null) return []
  const c = COLOUR[mod12(chord.root - tonic)]
  if (!c || c.minor !== (chord.third === 3)) return []
  // The bass is already playing the 3rd (D/F#): a sus would grind against it.
  if (c.swap != null && chord.bass === mod12(chord.root + chord.third)) return []
  return [c.swap != null
    ? { ...chord, need: [c.swap], third: null, colour: 'sus4', plain: false }
    : { ...chord, need: c.add === 2 ? [2] : [3, 10], may: [0, chord.third, 7], colour: c.add === 2 ? 'add9' : 'm7', plain: false }]
}

// ─── Shapes ─────────────────────────────────────────────────────────────────
const TOP3 = [3, 4, 5]
const MID3 = [2, 3, 4]
const TOP4 = [2, 3, 4, 5]
const LOW3 = [1, 2, 3]

const PAIRS = [[2, 3], [3, 4], [4, 5], [3, 5]]

/**
 * Play styles, in menu order. How to play each one is in lib/playStyles.js.
 * `mix`: takes the shapes of these styles and scores them together.
 * `follow`: whose shapes the other chords may use to stay close to a hand-picked one.
 */
export const STYLES = [
  { id: 'best', label: 'Best mix', hint: 'Mixes triads, ringing colours and open fifths, whichever sound and join up best in each section', sets: [TOP3, MID3], colour: true, mix: ['ring', 'open'] },
  { id: 'ambient', label: 'Ambient', hint: 'Two high notes per chord, swelled in and left to ring', sets: PAIRS, pairs: true, lift: 6 },
  { id: 'ring', label: 'Ringing', hint: 'The 1 and 5 of the key keep ringing while the chords change under them', sets: [TOP3, MID3, TOP4], colour: true },
  { id: 'flow', label: 'Full chords', hint: 'Exactly the chords on the chart, with the smoothest path between them', sets: [TOP3, MID3, TOP4] },
  { id: 'open', label: 'Open fifths', hint: 'Root, 5th and octave with no 3rd: big, clear and movable, and it fits major or minor', sets: [LOW3, MID3, TOP3], open: true },
  { id: 'high', label: 'High fifths', hint: 'Open fifths on the top three strings: bright, for lifting a chorus or bridge', sets: [TOP3], open: true, follow: 'open' },
  { id: 'rhythm', label: 'Low rhythm', hint: 'Root and fifth down low, leaving the top free for a second guitar', power: true },
]
export const DEFAULT_STYLE = 'ring'
export const styleById = (id) => STYLES.find((s) => s.id === id) || STYLES.find((s) => s.id === DEFAULT_STYLE)

const MAX_FRET = 15

function shapesOnStrings(strings, chord) {
  const tones = [...new Set([...chord.need, ...chord.may])]
  const out = []
  const options = strings.map((s) => {
    const list = []
    for (let f = 1; f <= MAX_FRET; f++) {
      if (tones.includes(mod12(STRING_OPEN_MIDI[s] + f - chord.root))) list.push(f)
    }
    return list
  })
  const walk = (k, frets, lo, hi) => {
    if (k === strings.length) {
      const pcs = midisOf(frets).map((m) => mod12(m - chord.root))
      if (chord.need.every((n) => pcs.includes(n)) && new Set(pcs).size >= Math.min(3, tones.length)) out.push(frets)
      return
    }
    for (const f of options[k]) {
      const nlo = Math.min(lo, f)
      const nhi = Math.max(hi, f)
      // Frets get narrower up the neck, so a wider stretch is fine there.
      if (nhi - nlo > (nlo >= 7 ? 4 : 3)) continue
      const next = frets.slice()
      next[strings[k]] = f
      // Keep pitches rising across the strings; crossed voices sound muddled.
      if (k && STRING_OPEN_MIDI[strings[k]] + f <= STRING_OPEN_MIDI[strings[k - 1]] + frets[strings[k - 1]]) continue
      walk(k + 1, next, nlo, nhi)
    }
  }
  walk(0, Array(6).fill(null), Infinity, -Infinity)
  return out
}

/**
 * Two-note shapes. One note must say which chord it is (root, 3rd, sus or slash
 * bass); the other can be the fifth, or the key's 1 or 5 held over the change.
 */
function pairShapes(chord, tonic, sets) {
  const own = new Set([...chord.need, ...chord.may.slice(0, 1)])
  if (chord.bass != null) own.add(mod12(chord.bass - chord.root))
  if (!own.size) own.add(0)
  const free = new Set([...own, ...chord.may])
  // Held notes come from the same colours the ringing style uses, so they are
  // always ones that suit the chord.
  const held = tonic == null ? [] : [tonic, mod12(tonic + 7)].map((p) => mod12(p - chord.root))
  for (const c of colourOptions(chord, tonic)) for (const n of c.need) if (held.includes(n)) free.add(n)
  const out = []
  for (const [a, b] of sets) {
    for (let f = 1; f <= MAX_FRET; f++) {
      for (let g = Math.max(1, f - 4); g <= Math.min(MAX_FRET, f + 4); g++) {
        const gap = STRING_OPEN_MIDI[b] + g - STRING_OPEN_MIDI[a] - f
        // Closer than a minor 3rd beats under long reverb; wider than an octave thins out.
        if (gap < 3 || gap > 12) continue
        const notes = [STRING_OPEN_MIDI[a] + f, STRING_OPEN_MIDI[b] + g].map((m) => mod12(m - chord.root))
        if (!notes.every((n) => free.has(n)) || !notes.some((n) => own.has(n))) continue
        const frets = Array(6).fill(null)
        frets[a] = f
        frets[b] = g
        if (reachMm(frets) > MAX_REACH_MM) continue
        out.push({ frets, colour: null, root: chord.root, rooted: notes.includes(0), hangs: chord.third != null && notes.includes(5) && !own.has(5) })
      }
    }
  }
  return out
}

const cache = new Map()
/** Every playable candidate for a chord: [{ frets, colour }]. */
export function shapesFor(name, styleId = 'ring', key = null) {
  const style = styleById(styleId)
  const tonic = style.colour || style.pairs || style.open ? keyTonic(key) : null
  const id = `${style.id}|${tonic}|${name}`
  if (cache.has(id)) return cache.get(id)
  const chord = chordTones(name)
  let out = []
  if (style.mix) {
    out = style.mix.flatMap((id) => shapesFor(name, id, key)).filter((c) => style.sets.some((s) => String(s) === String(played(c.frets))))
    if (!out.length) out = shapesFor(name, 'flow', key)
  } else if (chord && style.power) {
    out = lowFifths(chord)
  } else if (chord && style.pairs) {
    out = pairShapes(chord, tonic, style.sets)
  } else if (chord && style.open) {
    const on = style.sets.map(String)
    out = openFifths(chord, tonic).filter((c) => on.includes(String(played(c.frets))))
  }
  // Open fifths leave out chords with an altered 5th: those get their full shape.
  if (chord && !style.power && !style.pairs && !style.mix && !out.length) {
    // Three strings can't hold more than three notes; four strings suit 7ths.
    const from = (c, sets) => sets
      .filter((s) => c.need.length <= s.length && (s.length === 3 || c.need.length > 1))
      .flatMap((s) => shapesOnStrings(s, c))
      .map((frets) => {
        // An added 9th with no 3rd in the shape is really a sus2; say so.
        const open = c.colour === 'add9' && !midisOf(frets).some((m) => mod12(m - c.root) === c.third)
        return { frets, colour: open ? 'sus2' : c.colour || null, root: c.root }
      })
    const sets = style.open ? style.sets.filter((s) => s !== LOW3) : style.sets
    const colours = style.colour ? colourOptions(chord, tonic) : []
    out = [chord, ...colours].flatMap((c) => from(c, sets))
    if (!out.length) out = from(chord, [LOW3])
  }
  const seen = new Set()
  out = out.filter((c) => !seen.has(fretKey(c.frets)) && seen.add(fretKey(c.frets)))
  if (cache.size > 2000) cache.clear()
  cache.set(id, out)
  return out
}

// ─── Sections ───────────────────────────────────────────────────────────────
const KINDS = [
  ['prechorus', /pre[\s-]*(chorus|korus|reff?)|channel|lift|climb/i],
  ['chorus', /chorus|refrain|\breff?\b|korus|\bch?\s*\d*$|hook/i],
  ['bridge', /bridge|vamp|jambatan|\bbr?\s*\d*$/i],
  ['instrumental', /instrumental|interlude|solo|turnaround|\bturn\b|riff|break|musik/i],
  ['intro', /intro|opening/i],
  ['outro', /outro|ending|\bend\b|tag|coda/i],
  ['verse', /verse|\bv\s*\d*$|bait|rangkap|ayat/i],
]
export const sectionKind = (label) => KINDS.find(([, re]) => re.test(String(label || '').replace(/[[\]:]/g, '').trim()))?.[0] || 'verse'

// Where the top note should sit (MIDI; 67 is the G above middle C) as the song
// lifts. Pitch, not fret: the same fret on another string is another register.
const ZONE = { intro: 71, verse: 66, prechorus: 69, chorus: 72, bridge: 74, instrumental: 74, outro: 66 }

// Ambient sits above the band, but past about the 13th fret two notes get thin.
const zoneFor = (style, zone) => (style.lift ? Math.min(zone + style.lift, 77) : zone)

const FULL_BAND = new Set(['chorus', 'bridge', 'instrumental'])

// ─── Scoring ────────────────────────────────────────────────────────────────
export function shapeCost(cand, { style, zone, tonic, bass, kind }) {
  const { frets } = cand
  const strings = played(frets)
  const midis = midisOf(frets)
  const fretted = strings.map((s) => frets[s])
  // The root at the bottom is the stronger shape, so its partner needs a reason.
  // Home most of all, unless there is only one set of strings to find it on.
  const roams = style.open && style.sets.length > 1
  const home = tonic != null && mod12(midis[1]) === tonic
  const turned = cand.inverted && mod12(midis[0]) !== bass ? (roams && home ? 6 : 0.8) : 0
  if (style.power) return Math.abs(voicingPosition(frets) - 4) * 0.4 + turned

  let cost = turned + Math.abs(midis[midis.length - 1] - zone) * 0.7
  cost += Math.max(0, voicingPosition(frets) - 10) * 0.6
  cost += Math.max(0, Math.max(...fretted) - Math.min(...fretted) - 2) * 1.2 // stretch
  // Close intervals low down turn to mud, worse with drive.
  if (midis[1] - midis[0] <= 4 && midis[0] < 55) cost += 2
  // Two of the same note wastes a string on a small shape.
  const pcs = midis.map(mod12)
  cost += (pcs.length - new Set(pcs).size) * 1.2
  // Slash chord: put the written bass note at the bottom of the shape.
  if (bass != null) cost += pcs[0] === bass ? -3 : 2

  // The middle strings are where open fifths sing: clear of the bass, warmer than the top.
  if (roams && strings[0] !== MID3[0]) cost += 9
  // Past the 12th fret they get thin, and there is little neck left to move on.
  if (style.open) cost += Math.max(0, Math.max(...frets) - 12) * 1.5

  if (style.pairs) {
    // Root and fifth is the neutral sound; without the root it needs a reason.
    if (!cand.rooted) cost += 1.5
    // A 4th held through a plain chord rubs if the vocal is on the 3rd.
    if (cand.hangs) cost += 3.5
    if (tonic != null) cost -= pcs.filter((p) => p === tonic || p === mod12(tonic + 7)).length * 1.6
  }
  if (style.colour && tonic != null) {
    // Reward the 1 and 5 of the key ringing on the top two strings of the shape.
    const pedal = pcs.slice(-2).filter((p) => p === tonic || p === mod12(tonic + 7)).length
    cost -= pedal * 2.4
    // A sus on V has lost its leading note, so it needs a clear reason.
    if (cand.colour === 'sus4') cost += 0.8
    // Home should sound like home: keep the 3rd on the 1 chord.
    if (cand.colour === 'sus2' && cand.root === tonic) cost += 3
  }
  if (style.mix) {
    // No 3rd: strong and clear with the band in, a little bare without it.
    const big = FULL_BAND.has(kind)
    if (cand.colour === 'five') cost += big ? -3.5 : 1.5
    // A chorus wants width; under a verse vocal, close shapes stay out of the way.
    if (big) cost -= Math.min(12, midis[midis.length - 1] - midis[0]) * 0.6
    // The middle strings have the body for a chorus. A bridge can go up and over.
    if (kind === 'chorus' && strings[0] !== MID3[0]) cost += 3
    // Without its root a shape could be another chord, and two chords in a row may look the same.
    if (cand.root != null && !pcs.includes(cand.root)) cost += 20
    cost += Math.max(0, Math.max(...frets) - 12) * 1.5
    // Comfort: a stretch, or a finger for every note, costs something all night.
    cost += Math.max(0, reachMm(frets) - 60) * 0.05 + (fingersNeeded(frets) - 1) * 0.4
  }
  return cost
}

/** How much work, and how much of a jolt, it is to go from one shape to another. */
export function moveCost(a, b, { climb = 0, jump = 1.2, leap = 0, still = 0 } = {}) {
  if (fretKey(a) === fretKey(b)) return still // `still`: the price of a chord change nobody hears
  const ma = midisOf(a)
  const mb = midisOf(b)
  let cost = 0
  // Compare voices from the top down: the top note is the one people hear.
  const n = Math.min(ma.length, mb.length)
  const deltas = []
  for (let i = 1; i <= n; i++) {
    const d = mb[mb.length - i] - ma[ma.length - i]
    deltas.push(d)
    cost += Math.abs(d) * (i === 1 ? 1.1 : 0.7)
  }
  if (Math.abs(deltas[0]) > 4) cost += 2
  cost += Math.max(0, -deltas[0]) * climb // a build should not sink on top
  // Same shape shoved along the neck: every voice moves together, nothing leads.
  if (n > 1 && deltas[0] !== 0 && deltas.every((d) => d === deltas[0])) cost += 1.5
  const along = Math.abs(voicingPosition(a) - voicingPosition(b))
  cost += Math.max(0, along - 1) * 0.9 + Math.max(0, along - 4) * leap
  // Changing string group means the picking hand has to relocate too.
  if (played(a)[0] !== played(b)[0] || played(a).length !== played(b).length) cost += jump
  for (let i = 0; i < 6; i++) if (a[i] != null && a[i] === b[i]) cost -= 1.3
  return cost
}

/** Cheapest path through layers of { frets, cost }. `enter` = frets coming in. */
function solve(layers, enter, feel, move = (a, b) => moveCost(a, b, feel)) {
  let totals = layers[0].map((c) => c.cost + (enter ? moveCost(enter, c.frets, { jump: feel.jump }) * 0.15 : 0))
  const backs = []
  for (let i = 1; i < layers.length; i++) {
    const back = []
    const next = layers[i].map((c) => {
      let best = Infinity
      let from = 0
      layers[i - 1].forEach((p, j) => {
        const t = totals[j] + move(p.frets, c.frets)
        if (t < best) { best = t; from = j }
      })
      back.push(from)
      return best + c.cost
    })
    backs.push(back)
    totals = next
  }
  let k = totals.indexOf(Math.min(...totals))
  const path = [k]
  for (let i = backs.length - 1; i >= 0; i--) path.unshift((k = backs[i][k]))
  return path.map((j, i) => layers[i][j])
}

/**
 * Cheapest shapes for a part that comes round again: the way back to the first
 * chord counts too, and every time round is played the same. Open fifths need
 * this. They are one movable shape, so they would otherwise climb the neck and
 * start each line somewhere new.
 */
function loopPath(layers, names, enter, feel) {
  let n = 1
  while (n < names.length && !names.every((name, i) => name === names[i % n])) n++
  const loop = layers.slice(0, n)
  // Every way round asks about the same moves, so work each one out once.
  const known = new Map()
  const move = (a, b) => {
    if (!known.has(a)) known.set(a, new Map())
    const from = known.get(a)
    if (!from.has(b)) from.set(b, moveCost(a, b, feel))
    return from.get(b)
  }
  let best = null
  let least = Infinity
  for (const first of loop[0]) {
    // Ends where it began, so the last chord is chosen with the way back in mind.
    const path = solve([[first], ...loop.slice(1), [{ ...first, cost: 0 }]], null, feel, move)
    const total = path.reduce((sum, c, i) => sum + c.cost + (i ? move(path[i - 1].frets, c.frets) : 0), 0)
      + (enter ? moveCost(enter, first.frets, { jump: feel.jump }) * 0.15 : 0)
    if (total < least) {
      least = total
      best = path
    }
  }
  return layers.map((_, i) => best[i % n])
}

// Trying every way round a loop is slow, so only shapes with a real chance go in.
const shortlist = (layer) => (layer.length > 20 ? [...layer].sort((a, b) => a.cost - b.cost).slice(0, 20) : layer)

/** "[Chorus]" and "chorus:" are one section, and so are both choruses of a song. */
export const planKey = (label) => String(label || '').replace(/[[\]:]/g, '').trim().toLowerCase()

// An area is a set of strings and a fret to centre on: "2,3,4@7".
export const areaId = (strings, fret) => `${strings.join()}@${fret}`
function readArea(id) {
  const m = String(id ?? '').match(/^([\d,]+)@(\d+)$/)
  return m ? { strings: m[1], fret: Number(m[2]) } : null
}

const topOf = (frets) => midisOf(frets).pop()
const STAY = 3 // how much a chord away from the picks would rather keep the shape it had
const PICK_JUMP = 4 // chords beside a pick follow it onto its strings

/**
 * Voice one section. steps: [{ chord, pin }]; a pin is a hand-picked shape and
 * is never changed: the rest is solved around it. Returns a candidate or null per step.
 */
export function voiceSection(steps, { style, key, zone, kind, enter = null, climb = 0, area = null }) {
  // Open fifths are all one shape, so staying on the same strings matters most.
  const feel = style.open ? { climb, jump: 9, leap: 5 } : style.mix ? { climb, jump: 5, leap: 2, still: 8 } : { climb }
  const tonic = keyTonic(key)
  const place = readArea(area)
  const known = steps.map(({ chord, pin }) => {
    const all = shapesFor(chord, style.id, key)
    const here = place ? all.filter((s) => played(s.frets).join() === place.strings) : all
    return { name: chord, pin, tones: chordTones(chord), all, shapes: here.length ? here : all }
  })
  const out = Array(steps.length).fill(null)
  const idx = known.flatMap((c, i) => (c.shapes.length || c.pin ? [i] : []))
  if (!idx.length) return out
  const costOf = (s, i, z) => shapeCost(s, { style, zone: z, tonic, kind, bass: known[i].tones?.bass ?? null })

  // Lean each chord toward the shape it already uses most in this section, so a
  // repeated loop is one thing to learn, not four.
  const settle = (layers, how = feel) => {
    const names = idx.map((i) => `${known[i].name}=${fretKey(known[i].pin?.frets)}`)
    if (style.open) return loopPath(layers, names, enter, how)
    const join = style.mix ? (l) => loopPath(l.map(shortlist), names, enter, how) : (l) => solve(l, enter, how)
    let path = join(layers)
    for (let pass = 0; pass < 2; pass++) {
      const votes = new Map()
      path.forEach((c, k) => {
        if (c.picked) return
        const name = known[idx[k]].name
        if (!votes.has(name)) votes.set(name, new Map())
        const v = votes.get(name)
        v.set(fretKey(c.frets), (v.get(fretKey(c.frets)) || 0) + 1)
      })
      const home = new Map([...votes].map(([name, v]) => [name, [...v].reduce((a, b) => (b[1] > a[1] ? b : a))[0]]))
      path = join(layers.map((layer, k) => layer.map((c) => ({
        ...c,
        cost: c.cost - (fretKey(c.frets) === home.get(known[idx[k]].name) ? 6 : 0),
      }))))
    }
    return path
  }

  const pinned = (i) => ({ ...known[i].pin, picked: true, cost: 0 })
  let path = settle(idx.map((i) => (known[i].shapes.length
    ? known[i].shapes.map((s) => ({
        ...s,
        cost: place ? costOf(s, i, topOf(s.frets)) + Math.abs(voicingPosition(s.frets) - place.fret) * 1.2 : costOf(s, i, zone),
      }))
    : [pinned(i)])))

  const pins = idx.filter((i) => known[i].pin)
  if (pins.length) {
    // Solve again around the picks. Chords beside a pick move into its register;
    // the rest stay where they were unless moving joins up better.
    const before = path
    const usual = before.reduce((sum, c) => sum + topOf(c.frets), 0) / before.length
    path = settle(idx.map((i, k) => {
      if (known[i].pin) return [pinned(i)]
      const near = pins.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a))
      const pull = [1, 1, 0.5][Math.abs(near - i)] ?? 0
      const z = topOf(known[near].pin.frets) * pull + usual * (1 - pull)
      const stay = Math.abs(near - i) > 2 ? STAY : 0
      const was = fretKey(before[k].frets)
      const around = style.follow ? shapesFor(known[i].name, style.follow, key) : known[i].all
      return around.map((s) => ({ ...s, cost: costOf(s, i, z) - (fretKey(s.frets) === was ? stay : 0) }))
    }), { ...feel, jump: (feel.jump ?? 1.2) + PICK_JUMP })
  }
  path.forEach((c, k) => { out[idx[k]] = c })
  return out
}

/** label => play style, for songs where a section may have its own. */
export const styleIn = (plan, style) => (label) => plan?.[planKey(label)]?.style || style

/** How a section is set up: its kind, style, area and register, from the song's plan. */
export function sectionSetup(label, styleId, plan) {
  const own = plan?.[planKey(label)] || {}
  const style = styleById(own.style || styleId)
  const kind = sectionKind(label)
  return { kind, style, area: own.area || null, zone: zoneFor(style, ZONE[kind]), climb: kind === 'prechorus' ? 3 : 0 }
}

/** A chord written twice in a row is one shape held, not a new decision. */
export function toSteps(chords, pins = []) {
  const at = []
  const steps = []
  chords.forEach((chord, i) => {
    const pin = pins[i] || null
    const last = steps[steps.length - 1]
    if (!last || last.chord !== chord || fretKey(last.pin?.frets) !== fretKey(pin?.frets)) steps.push({ chord, pin })
    at.push(steps.length - 1)
  })
  return { steps, at }
}

/**
 * Voice a whole song. sections: [{ label, chords: [name], pins?: [pick] }].
 * `plan` sets a style or area per section: { [planKey(label)]: { style, area } }.
 * Returns the same sections with { kind, style, area, items }, where an item is
 * { chord, name, frets, colour, move, prevFrets, tones, picked }.
 * `name` is what the shape really is (C played as Cadd9); `move` says, in guitar
 * terms, how to get there from the chord before.
 */
export function voiceSong(sections, { style: styleId = 'ring', key = null, plan = null } = {}) {
  const done = new Map() // same kind + same chords → same shapes (Verse 1 = Verse 2)
  const solved = (setup, steps) => {
    const id = [setup.kind, setup.style.id, setup.area, ...steps.map((s) => `${s.chord}=${fretKey(s.pin?.frets)}`)].join('|')
    if (!done.has(id)) done.set(id, voiceSection(steps, { ...setup, key, enter }))
    return done.get(id)
  }
  let enter = null
  return (sections || []).map(({ label, chords, pins }) => {
    const setup = sectionSetup(label, styleId, plan)
    const { style } = setup
    const { steps, at } = toSteps(chords, pins)
    const picks = solved(setup, steps)
    let prev = null
    const items = chords.map((chord, i) => {
      const c = picks[at[i]]
      const item = {
        chord,
        name: c?.displayedName || soundingName(chord, c?.colour),
        frets: c?.frets ?? null,
        colour: c?.colour ?? null,
        prevFrets: prev,
        tones: c && (style.pairs || c.picked) && played(c.frets).length === 2 && c.colour !== 'octave' ? noteRoles(chord, c.frets) : '',
        move: c ? describeMove(prev, c.frets) : '',
        picked: !!c?.picked,
      }
      if (c) prev = c.frets
      return item
    })
    // The next section follows this one's own suggestion, not the player's changes,
    // so changing the chorus never moves the bridge.
    const usual = solved(sectionSetup(label, styleId, null), toSteps(chords).steps).filter(Boolean).pop()
    if (usual) enter = usual.frets
    return { label, kind: setup.kind, style: style.id, area: setup.area, items }
  })
}

const CHORD_START = /^[A-G][b#]?/

/**
 * Voice a song's parsed_content. Each item also carries `slot`
 * ("lineIndex:tokenIndex"), so the chart and the panel show the same shapes, and
 * each section the `line` of its heading (null without one). opts.picks holds
 * hand-picked shapes by slot; one made for another chord is ignored.
 */
export function voiceContent(content, { picks = null, ...opts } = {}) {
  const sections = []
  let current = null
  const lines = Array.isArray(content) ? content : []
  lines.forEach((line, li) => {
    if (line?.type === 'section_header') {
      current = { label: String(line.text || '').replace(/^\s*\[|\]\s*$/g, '').trim(), line: li, chords: [], slots: [] }
      sections.push(current)
    } else if (line?.type === 'chord_line') {
      const tokens = line.tokens || []
      tokens.forEach((tok, ti) => {
        const name = String(tok?.text || '').trim()
        if (!CHORD_START.test(name)) return
        if (!current) sections.push((current = { label: '', line: null, chords: [], slots: [] }))
        current.chords.push(name)
        current.slots.push(`${li}:${ti}`)
      })
    }
  })
  const used = sections.filter((s) => s.chords.length).map((s) => ({
    ...s,
    pins: s.slots.map((slot, i) => (picks?.[slot]?.name === s.chords[i] && picks[slot].frets ? picks[slot] : null)),
  }))
  return voiceSong(used, opts).map((s, k) => ({
    ...s,
    line: used[k].line,
    items: s.items.map((it, i) => ({ ...it, slot: used[k].slots[i] })),
  }))
}

/** Ranked shapes for one chord, best first: for browsing and swapping. */
export function rankShapes(name, { style: styleId = 'ring', key = null, near = null, zone = 69 } = {}) {
  const style = styleById(styleId)
  const tones = chordTones(name)
  if (!tones) return []
  const ctx = { style, zone: zoneFor(style, zone), tonic: keyTonic(key), bass: tones.bass }
  return shapesFor(name, style.id, key)
    .map((c) => ({ ...c, cost: shapeCost(c, ctx) + (near ? moveCost(near, c.frets) : 0) }))
    .sort((a, b) => a.cost - b.cost)
}

// ─── Explaining it ──────────────────────────────────────────────────────────
const COLOUR_TEXT = {
  add9: 'adds the 9th',
  sus2: 'open sound: the 9th in place of the 3rd',
  m7: 'adds the 7th',
  five: 'root and 5th only: no 3rd, so it fits major or minor',
  octave: 'the root in octaves, for lines and big bridges',
  sus4: 'suspended, so play the plain chord if the vocal sits on its 3rd',
}
/** What a colour does, in words. `written` is the chart's chord, when that matters. */
export function colourText(colour, written = null) {
  const need = colour === 'five' && written ? chordTones(written)?.need || [] : []
  if (need.includes(10) || need.includes(11)) return 'root and 5th only: leaves out the 3rd and 7th'
  return COLOUR_TEXT[colour] || ''
}

const ROLE = ['root', 'flat 9th', '9th', '3rd', '3rd', '4th', 'flat 5th', '5th', 'sharp 5th', '6th', '7th', '7th']
/** Which notes of the chord a small shape holds: "Root and 5th". */
export function noteRoles(name, frets) {
  const chord = chordTones(name)
  if (!chord || !frets) return ''
  const text = listText([...new Set(midisOf(frets).map((m) => ROLE[mod12(m - chord.root)]))])
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** What a coloured shape is really called: C + add9 → Cadd9, Em + m7 → Em7. */
export function soundingName(chord, colour) {
  if (!colour) return chord
  const [body, bass] = chord.split('/')
  const root = body.match(CHORD_START)?.[0] ?? body
  // These hold only the notes in their name, so the written bass and extras go.
  if (colour === 'five') return `${root}5`
  if (colour === 'octave') return `${root} octaves`
  return (colour === 'add9' ? body : root) + colour + (bass ? `/${bass}` : '')
}

const listText = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)

/**
 * How to move between two shapes. Uses string numbers and frets, not note
 * names, so it stays true when the song is transposed.
 */
export function describeMove(from, to) {
  if (!from || !to) return ''
  if (fretKey(from) === fretKey(to)) return 'Same shape'
  const num = (i) => 6 - i
  const both = [0, 1, 2, 3, 4, 5].filter((i) => from[i] != null && to[i] != null)
  const held = both.filter((i) => from[i] === to[i]).map(num).sort()
  const moved = both.filter((i) => from[i] !== to[i])
  const same = both.length === played(from).length && both.length === played(to).length
  const by = (i) => to[i] - from[i]
  const step = (d) => `${d > 0 ? 'up' : 'down'} ${Math.abs(d)}`
  const strings = (list) => `string${list.length > 1 ? 's' : ''} ${listText(list)}`
  if (!same && !held.length) return `Jump to ${strings(played(to).map(num))}`
  if (same && !held.length && moved.every((i) => by(i) === by(moved[0]))) return `Slide the whole shape ${step(by(moved[0]))}`
  const hold = held.length ? `Hold ${strings(held)}` : ''
  if (!same) return hold
  const moves = moved.sort((a, b) => b - a).map((i) => `string ${num(i)} ${step(by(i))}`).join(', ')
  return hold ? `${hold}; move ${moves}` : `Move ${moves}`
}

/**
 * One line on a voiced section: where the hand sits and what never moves.
 * Read off the shapes themselves, so it is always true of what is shown.
 */
export function sectionSummary(items) {
  const shapes = [...new Map(items.filter((i) => i.frets).map((i) => [fretKey(i.frets), i.frets])).values()]
  if (!shapes.length) return ''
  const all = shapes.flatMap((f) => f.filter((x) => x != null))
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const where = `Frets ${lo} to ${hi}`
  if (shapes.length === 1) return `${where}, one shape`
  const still = [0, 1, 2, 3, 4, 5].filter((i) => shapes.every((f) => f[i] != null && f[i] === shapes[0][i])).map((i) => 6 - i).sort()
  return still.length
    ? `${where}. String${still.length > 1 ? 's' : ''} ${listText(still)} never move${still.length > 1 ? '' : 's'}`
    : `${where}, ${shapes.length} shapes`
}
