// Voicings shown under each chord on the chart, keyed "lineIndex:tokenIndex",
// plus the rules for keeping a player's own picks (songs.inline_voicings).
//
// Pure module (no React) so it is testable without rendering. Consumed by
// SongRenderer + InlineVoicingRow.

import { fretKey, noteRoles, rankShapes, soundingName, styleById, voiceContent } from './worship'

export const CHORD_RE = /^[A-G][b#]?/

/** Map<slot, { name, frets, displayedName, colour, tones, move }> for the whole song. */
export function buildInlineVoicings(content, { style, key } = {}) {
  const map = new Map()
  for (const section of voiceContent(content, { style, key })) {
    for (const it of section.items) {
      map.set(it.slot, { name: it.chord, frets: it.frets, displayedName: it.name, colour: it.colour, tones: it.tones, move: it.move })
    }
  }
  return map
}

/**
 * Next/previous shape for one chord, best-ranked first, with the low rhythm
 * shapes at the end. Returns `current` when there is nothing else to offer.
 */
export function cycleVoicing(current, name, { style, key } = {}, dir = 1) {
  const cands = rankShapes(name, { style, key }).slice(0, 16)
  for (const c of rankShapes(name, { style: 'rhythm' })) {
    if (!cands.some((x) => fretKey(x.frets) === fretKey(c.frets))) cands.push(c)
  }
  if (cands.length < 2) return current
  const at = cands.findIndex((c) => fretKey(c.frets) === fretKey(current?.frets))
  const next = cands[at < 0 ? 0 : (at + dir + cands.length) % cands.length]
  return {
    name,
    frets: next.frets,
    displayedName: soundingName(name, next.colour),
    colour: next.colour ?? null,
    tones: styleById(style).pairs ? noteRoles(name, next.frets) : '',
  }
}

// ─── Saved picks ────────────────────────────────────────────────────────────
// Stored as { "<style>:<semitones>": { slot: pick } }. Older saves used a preset
// number 0-7 in place of the style. Those are full chord shapes, so they show in
// the two full-chord styles until a pick is made over them, and stay out of the
// two-note and low styles. They are never deleted by reading or saving.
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
    const [style, semitones] = combo.split(':')
    return [`${style}:${Number(semitones) - n}`, picks]
  }))
}
