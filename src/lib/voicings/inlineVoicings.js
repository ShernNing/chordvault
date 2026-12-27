// Stepping through shapes for a chord on the chart, plus the rules for keeping a
// player's own picks (songs.inline_voicings).
//
// Pure module (no React) so it is testable without rendering. Consumed by
// songShapes and useSongShapes.

import { fretKey, rankShapes, soundingName } from './worship.js'

export const CHORD_RE = /^[A-G][b#]?/

/**
 * Next/previous shape for one chord: the play style's own, best first, then open
 * fifths, then low rhythm. The order never depends on the chords around it, so
 * stepping through visits every shape once. Returns `current` when there is
 * nothing else to offer.
 */
export function cycleVoicing(current, name, { style, key } = {}, dir = 1) {
  const cands = rankShapes(name, { style, key }).slice(0, 16)
  for (const c of [...rankShapes(name, { style: 'open', key }).slice(0, 8), ...rankShapes(name, { style: 'rhythm' })]) {
    if (!cands.some((x) => fretKey(x.frets) === fretKey(c.frets))) cands.push(c)
  }
  if (cands.length < 2) return current
  const at = cands.findIndex((c) => fretKey(c.frets) === fretKey(current?.frets))
  const next = cands[at < 0 ? 0 : (at + dir + cands.length) % cands.length]
  return { name, frets: next.frets, displayedName: soundingName(name, next.colour), colour: next.colour ?? null }
}

// ─── Saved picks ────────────────────────────────────────────────────────────
// Stored as { "<style>:<semitones>": { slot: pick } }. Older saves used a preset
// number 0-7 in place of the style. Those are full chord shapes, so they show in
// the two full-chord styles until a pick is made over them, and stay out of the
// two-note and low styles. They are never deleted by reading or saving.
// `plan` sits beside them: { [style]: { [section]: { style, area } } }. It names
// strings and a place on the neck, not frets, so it is the same in every key.
const LEGACY_COMBO = /^[0-7]:(-?\d+)$/

const OLD_PICKS_IN = new Set(['ring', 'flow'])

export const comboKey = (style, semitones) => `${style}:${semitones}`

/** The picks to show for a style and transposition. */
export function savedPicks(store, style, semitones) {
  const own = store?.[comboKey(style, semitones)]
  // Once this style has its own saved set, that set is the player's latest word.
  if (own) return own
  const out = {}
  if (!OLD_PICKS_IN.has(style)) return out
  for (const [combo, picks] of Object.entries(store || {})) {
    if (Number(combo.match(LEGACY_COMBO)?.[1] ?? NaN) === semitones) Object.assign(out, picks)
  }
  return out
}

/**
 * The store after saving `picks` for a style. An empty set is kept (not removed)
 * when older picks exist, so "Reset" shows the suggestions without deleting them.
 */
export function withPicks(store, style, semitones, picks) {
  const next = { ...(store || {}) }
  const older = OLD_PICKS_IN.has(style) && Object.keys(next).some((c) => Number(c.match(LEGACY_COMBO)?.[1] ?? NaN) === semitones)
  if (Object.keys(picks).length || older) next[comboKey(style, semitones)] = picks
  else delete next[comboKey(style, semitones)]
  return next
}

/** After "Save key" moves the song by n, what was "+n" is now "0". */
export function shiftStore(store, n) {
  return Object.fromEntries(Object.entries(store || {}).map(([combo, picks]) => {
    if (combo === 'plan') return [combo, picks]
    const [style, semitones] = combo.split(':')
    return [`${style}:${Number(semitones) - n}`, picks]
  }))
}
