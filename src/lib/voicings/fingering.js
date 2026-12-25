// Where to play a single-note line, and how to move one to another key.
//
// The fretting hand sits at a fret and covers four. Notes under it are nearly
// free; moving the hand is what costs, less so when there is a rest to move in.
// Scoring whole lines this way (rather than note by note) keeps a run in one
// area of the neck instead of creeping along a string.
//
// Moving a line to another key compares every sensible way to play it: the same
// shape slid along the neck, or fresh positions, in this octave or the next. The
// familiar shape wins unless it really plays worse, which is what happens when it
// falls off the neck, climbs too high, or used open strings.
//
// Pure. Notes are { string, fret, slideTo?, bend? }; string 0 = low E … 5 = high e.
import { STRING_OPEN_MIDI, fretToMidi } from './notes'

const MAX_FRET = 24
const HIGH = 17 // above this, frets get tight and the tone thins out
const HANDS = Array.from({ length: 20 }, (_, i) => i + 1)
const SAME_SHAPE = 0.6 // how much worse per note the old shape may be
const AS_HEARD = 0.1 // per semitone: a line from a recording stays in its octave
const OCTAVE = 0.04 // per semitone moved: between equals, stay near the original

/** Every { string, fret } that sounds `midi`, up to the 24th fret. */
export function positionsForMidi(midi) {
  return STRING_OPEN_MIDI.flatMap((open, string) =>
    midi - open >= 0 && midi - open <= MAX_FRET ? [{ string, fret: midi - open }] : [])
}

const withArt = (p, n) => {
  const out = { string: p.string, fret: p.fret }
  if (n.slide) out.slideTo = p.fret + n.slide
  if (n.bend != null) out.bend = n.bend
  return out
}

/** Cost of playing a position with the hand at `hand`, or Infinity. */
function reach(p, hand, high) {
  if (p.fret === 0) return hand <= 4 ? 0.6 : 2
  const over = p.fret - hand
  let cost
  if (over >= 0 && over <= 3) cost = 0
  else if (over === 4 && hand >= 5) cost = 0.8 // a stretch, fine higher up
  else return Infinity
  const top = Math.max(p.fret, p.slideTo ?? 0)
  if (top > high) cost += (top - high) * 0.8
  if (top > 22) cost += 8 // many electrics stop at 22
  if (p.string < 2) cost += 0.3 // wound low strings: dark for a lead
  if (p.bend != null) {
    if (p.fret < 4) cost += 1.5 // too stiff near the nut
    if (p.string < 3) cost += 0.5
  }
  return cost
}

/** Cheapest hand path through layers of candidate positions. */
function bestPath(layers, gaps, high, home) {
  let prev = HANDS.map((hand) => ({ hand, cost: Math.abs(hand - home) * 0.12, pos: null, from: null }))
  const all = []
  layers.forEach((layer, i) => {
    const rest = i > 0 && gaps?.[i] > 0.6 ? 0.4 : 1
    const next = HANDS.map((hand) => {
      let best = { cost: Infinity }
      for (const pos of layer) {
        const r = reach(pos, hand, high)
        if (r === Infinity) continue
        for (const q of prev) {
          if (q.cost + r >= best.cost) continue
          // A slide carries the hand along with it.
          const at = q.pos?.slideTo != null ? q.hand + q.pos.slideTo - q.pos.fret : q.hand
          const shift = Math.abs(at - hand)
          const cross = q.pos ? Math.abs(q.pos.string - pos.string) : 0
          const cost = q.cost + r + (shift ? (0.8 + shift * 0.5) * rest : 0) + cross * 0.1 + Math.max(0, cross - 1) * 0.25
          if (cost < best.cost) best = { hand, cost, pos, from: q }
        }
      }
      return best
    }).filter((s) => s.cost < Infinity)
    prev = next
    all.push(next)
  })
  if (!prev.length) return null
  let end = prev.reduce((a, b) => (b.cost < a.cost ? b : a))
  const cost = end.cost / layers.length
  const notes = []
  for (; end.pos; end = end.from) notes.unshift(end.pos)
  return { notes, cost }
}

// A slide needs both ends on one string, on the neck.
const placesFor = (n, shift) =>
  positionsForMidi(n.midi + shift)
    .map((p) => withArt(p, n))
    .filter((p) => p.slideTo == null || (p.slideTo >= 1 && p.slideTo <= MAX_FRET && p.fret >= 1))

function refinger(line, shift, gaps, high, home) {
  const layers = line.map((n) => placesFor(n, shift))
  return layers.every((l) => l.length) ? bestPath(layers, gaps, high, home) : null
}

const gapsFrom = (times) => times?.map((t, i) => (i ? t[0] - (times[i - 1][0] + times[i - 1][1]) : 0))

/**
 * Pitches → positions for a new lead line. `line` is [{ midi, slide?, bend? }],
 * `times` optional [[start, seconds]]. Settles around the middle of the neck.
 * Notes off the guitar move by octaves together with the rest of the line.
 */
export function fingerLine(line, { times = null, octave = 0 } = {}) {
  if (!line.length) return []
  const options = [0, -12, 12, -24, 24].flatMap((o) => {
    const path = refinger(line, o + octave, gapsFrom(times), HIGH, 7)
    return path ? [{ notes: path.notes, cost: path.cost + Math.abs(o) * AS_HEARD }] : []
  })
  if (options.length) return options.reduce((a, b) => (b.cost < a.cost ? b : a)).notes
  // Wider than the guitar: fold the stray notes in by octaves.
  return fingerLine(line.map((n) => {
    let midi = n.midi
    while (midi > 84) midi -= 12
    while (midi < 45) midi += 12
    return { ...n, midi, slide: undefined }
  }), { times })
}

/** The same shape slid along the neck, or null when it doesn't fit. */
function slideShape(notes, shift) {
  const out = notes.map((n) => {
    const p = { ...n, fret: n.fret + shift }
    if (n.slideTo != null) p.slideTo = n.slideTo + shift
    return p
  })
  const ok = (f) => f >= 0 && f <= MAX_FRET
  return out.every((p) => ok(p.fret) && (p.slideTo == null || ok(p.slideTo))) ? out : null
}

/**
 * A line moved by `semitones`, played the way a guitarist would move it. Every
 * note moves by the same amount, so the tune is always intact; if the whole line
 * reads better an octave over, it all goes. Never changes `notes`.
 */
export function moveLine(notes, semitones, { times = null } = {}) {
  const list = notes || []
  if (!semitones || !list.length) return list.map((n) => ({ ...n }))
  const line = list.map((n) => ({
    midi: fretToMidi(n.string, n.fret),
    slide: n.slideTo != null ? n.slideTo - n.fret : 0,
    bend: n.bend,
  }))
  const gaps = gapsFrom(times)
  // A line written high on purpose may stay about that high.
  const top = Math.max(...list.map((n) => Math.max(n.fret, n.slideTo ?? 0)))
  const high = Math.max(HIGH, Math.min(top, 19))
  const fretted = list.filter((n) => n.fret > 0).map((n) => n.fret)
  const home = Math.min(20, Math.max(1, fretted.length ? Math.min(...fretted) : 5))

  let best = null
  const offer = (o, extra) => {
    if (o && (!best || o.cost + extra < best.cost)) best = { notes: o.notes, cost: o.cost + extra }
  }
  for (const shift of [semitones, semitones - 12, semitones + 12]) {
    if (Math.abs(shift) > 14) continue
    const far = Math.abs(shift) * OCTAVE
    const near = Math.min(20, Math.max(1, home + shift))
    const shape = slideShape(list, shift)
    if (shape) offer(bestPath(shape.map((p) => [p]), gaps, high, near), far - SAME_SHAPE)
    offer(refinger(line, shift, gaps, high, home), far)
  }
  if (best) return best.notes.map((p, i) => ({ ...list[i], ...p }))
  return fingerLine(line.map((n) => ({ ...n, midi: n.midi + semitones })), { times }).map((p) => ({ ...p }))
}
