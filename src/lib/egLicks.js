// Electric guitar entry maths: lick text parsing and moving entries between the
// stored frame (the key they were written in) and the displayed frame.
// Pure (no React) so the round trip can be unit-tested.
//
//   chord: { id, type:'chord', chord, frets:[6], label, section }
//   lick:  { id, type:'lick', notes:[{ string, fret, slideTo?, bend? }], label, section,
//            at?, times?, lead?, heard? }
//     string 0 = low E … 5 = high e; bend in semitones (2 = full)
//     at: transpose it was written at; times: [[start, seconds]] per note
//     lead: show it on the chart; heard: key of the recording it came from

import { transposeChord } from './transposition'
import { bestTransposeFrets } from './voicings/transpose'
import { moveLine } from './voicings/fingering'

export const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e']
export const MAX_FRET_INPUT = 24

// E/e are case-sensitive (low vs high); other letters are not.
const STRING_INDEX = { E: 0, A: 1, a: 1, D: 2, d: 2, G: 3, g: 3, B: 4, b: 4, e: 5 }
const STRING_LETTER_RE = '[EeADGBadgb]'
const VALUE_RE = /^(\d+)(?:([/\\])(\d+)|b(\d*))?$/

export const entryType = (e) => e?.type || 'chord'

export const genId = () => Math.random().toString(36).slice(2, 10)

// ─── Lick text ⇄ notes ──────────────────────────────────────────────────────

function parseValuePart(s) {
  const m = s.match(VALUE_RE)
  if (!m) return null
  const fret = parseInt(m[1], 10)
  if (fret < 0 || fret > MAX_FRET_INPUT) return null
  if (m[2]) {
    const to = parseInt(m[3], 10)
    if (to < 0 || to > MAX_FRET_INPUT || to === fret) return { fret }
    return { fret, slideTo: to }
  }
  if (m[4] !== undefined) {
    const bend = m[4] === '' ? 2 : parseInt(m[4], 10)
    if (bend < 1 || bend > 4) return null
    return { fret, bend }
  }
  return { fret }
}

export function parseLickText(text) {
  if (!text) return []
  const notes = []
  let currentString = 5 // default high e
  const tokens = text.replace(/[,;]/g, ' ').split(/\s+/).filter(Boolean)
  const pairRe = new RegExp(`^(${STRING_LETTER_RE}):?(.+)$`)
  const letterRe = new RegExp(`^${STRING_LETTER_RE}$`)
  for (const tok of tokens) {
    if (letterRe.test(tok)) {
      currentString = STRING_INDEX[tok]
      continue
    }
    let s = currentString
    let val = tok
    const pm = tok.match(pairRe)
    if (pm && STRING_INDEX[pm[1]] != null && /^\d/.test(pm[2])) {
      s = STRING_INDEX[pm[1]]
      val = pm[2]
      currentString = s
    }
    const parsed = parseValuePart(val)
    if (parsed) notes.push({ string: s, ...parsed })
  }
  return notes
}

/** "7", "5/7" (slide), "5b" (full bend), "5b1" (half bend). */
export function noteValueText(n) {
  if (n.slideTo != null) return `${n.fret}${n.slideTo > n.fret ? '/' : '\\'}${n.slideTo}`
  if (n.bend != null) return `${n.fret}b${n.bend === 2 ? '' : n.bend}`
  return String(n.fret)
}

export function notesToText(notes) {
  let out = ''
  let prevString = null
  for (const n of notes || []) {
    if (n.string !== prevString) {
      out += (out ? ' ' : '') + STRING_LABELS[n.string]
      prevString = n.string
    }
    out += ' ' + noteValueText(n)
  }
  return out
}

// ─── Frames ─────────────────────────────────────────────────────────────────

// A lick is saved exactly as played, with `at`: how far the part was transposed
// when it was written (absent = not at all). Showing it moves it by the
// difference, so nothing saved is ever recalculated and what you type in one key
// is what you see again in that key.
const lickShift = (e, semitones) => {
  let s = semitones - (e.at || 0)
  while (s > 12) s -= 12
  while (s < -12) s += 12
  return s
}

/** [[start, seconds]] per note when known and still matching the notes. */
export const lickTimes = (e) =>
  Array.isArray(e?.times) && e.times.length === e.notes?.length ? e.times : null

function shiftChordEntry(e, semitones, displayKey) {
  return {
    ...e,
    chord: transposeChord(e.chord, semitones, displayKey),
    frets: bestTransposeFrets(e.frets, semitones) || e.frets,
  }
}

/** Permanently shift an entry (used only for the pre-migration Save key path). */
export function shiftEntry(e, semitones, displayKey) {
  if (!semitones) return e
  return entryType(e) === 'lick'
    ? { ...e, at: (e.at || 0) - semitones }
    : shiftChordEntry(e, semitones, displayKey)
}

/** An entry as shown at this transpose. Lines are re-fingered when that plays better. */
export function displayEntry(e, semitones, displayKey) {
  if (entryType(e) !== 'lick') return semitones ? shiftChordEntry(e, semitones, displayKey) : e
  const s = lickShift(e, semitones)
  return s ? { ...e, notes: moveLine(e.notes, s, { times: lickTimes(e) }) } : e
}

/** Editor seed for an entry: exactly what is on screen. toStoredEntry() saves it. */
export function draftFromEntry(e, semitones, displayKey) {
  const live = displayEntry(e, semitones, displayKey)
  return entryType(live) === 'lick'
    ? { ...live, notes: (live.notes || []).map((n) => ({ ...n })), lickText: notesToText(live.notes) }
    : { ...live, frets: live.frets.slice(), _displayKey: displayKey }
}

/**
 * Editor draft → entry to save, or null when it has no content.
 * `original` is the stored entry being edited (null when new).
 */
export function toStoredEntry(draft, original, semitones, storedKey) {
  const base = {
    // Unknown fields on the saved entry survive an edit.
    ...(original || {}),
    id: original?.id ?? genId(),
    label: (draft.label || '').trim(),
    section: (draft.section || '').trim(),
  }
  if (entryType(draft) === 'lick') {
    const notes = parseLickText(draft.lickText || '')
    if (!notes.length) return null
    const out = { ...base, type: 'lick' }
    if (draft.lead) out.lead = true
    else delete out.lead
    if (draft.heard) out.heard = draft.heard
    // Only the label, section or chart setting changed: leave the notes alone.
    if (original && notesToText(displayEntry(original, semitones).notes) === notesToText(notes)) return out
    out.notes = notes
    if (semitones) out.at = semitones
    else delete out.at
    // Timing belongs to the notes it was heard with.
    if (draft.times?.length === notes.length) out.times = draft.times
    else delete out.times
    return out
  }
  const chord = (draft.chord || '').trim()
  if (!chord) return null
  if (!semitones) return { ...base, type: 'chord', chord, frets: draft.frets }
  const seed = original ? shiftChordEntry(original, semitones, draft._displayKey) : null
  const sameFrets = seed && seed.frets.every((f, i) => f === draft.frets[i])
  return {
    ...base,
    type: 'chord',
    chord: seed && seed.chord === chord ? original.chord : transposeChord(chord, -semitones, storedKey),
    frets: sameFrets ? original.frets : bestTransposeFrets(draft.frets, -semitones) || draft.frets,
  }
}
