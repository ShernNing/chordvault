// Electric guitar entry maths: lick text parsing and moving entries between the
// stored frame (the key they were written in) and the displayed frame.
// Pure (no React) so the round trip can be unit-tested.
//
//   chord: { id, type:'chord', chord, frets:[6], label, section }
//   lick:  { id, type:'lick', notes:[{ string, fret, slideTo?, bend? }], label, section }
//     string 0 = low E … 5 = high e; bend in semitones (2 = full)

import { transposeChord } from './transposition'
import { bestTransposeFrets } from './voicings/transpose'
import { smartTransposeLick } from './voicings/lickTranspose'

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

const inRange = (f) => f >= 0 && f <= MAX_FRET_INPUT

function wrapFret(f) {
  let r = f
  while (r < 0) r += 12
  while (r > MAX_FRET_INPUT) r -= 12
  return r
}

/**
 * Same-string shift by `semitones`, octave-wrapped onto the neck. Keeps bends,
 * and moves both ends of a slide by the same octave so its size is unchanged.
 */
export function shiftNote(n, semitones) {
  const out = { string: n.string }
  const fret = n.fret + semitones
  if (n.slideTo == null) {
    out.fret = wrapFret(fret)
  } else {
    const to = n.slideTo + semitones
    const octave = [0, 12, -12].find((o) => inRange(fret + o) && inRange(to + o))
    out.fret = octave != null ? fret + octave : wrapFret(fret)
    out.slideTo = octave != null ? to + octave : wrapFret(to)
  }
  if (n.bend != null) out.bend = n.bend
  return out
}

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
    ? { ...e, notes: (e.notes || []).map((n) => shiftNote(n, semitones)) }
    : shiftChordEntry(e, semitones, displayKey)
}

/** Read-only view of an entry: off-neck lick notes move to playable positions. */
export function displayEntry(e, semitones, displayKey) {
  if (!semitones) return e
  return entryType(e) === 'lick'
    ? { ...e, notes: smartTransposeLick(e.notes || [], semitones) }
    : shiftChordEntry(e, semitones, displayKey)
}

/** Editor seed for an entry. toStoredEntry() is its inverse. */
export function draftFromEntry(e, semitones, displayKey) {
  const live = shiftEntry(e, semitones, displayKey)
  return entryType(live) === 'lick'
    ? { ...live, notes: (live.notes || []).map((n) => ({ ...n })), lickText: notesToText(live.notes) }
    : { ...live, frets: live.frets.slice(), _displayKey: displayKey }
}

const sameNote = (a, b) =>
  a.string === b.string &&
  a.fret === b.fret &&
  (a.slideTo ?? null) === (b.slideTo ?? null) &&
  (a.bend ?? null) === (b.bend ?? null)

/**
 * Displayed notes → stored notes. Notes the user didn't touch (the matching head
 * and tail) keep their stored value exactly: shifting there and back can wrap an
 * octave, so recomputing them would silently change the lick.
 */
export function toStoredNotes(draftNotes, storedNotes, semitones) {
  if (!semitones) return draftNotes
  const stored = storedNotes || []
  const seed = stored.map((n) => shiftNote(n, semitones))
  const max = Math.min(seed.length, draftNotes.length)
  let head = 0
  while (head < max && sameNote(seed[head], draftNotes[head])) head++
  let tail = 0
  while (
    tail < max - head &&
    sameNote(seed[seed.length - 1 - tail], draftNotes[draftNotes.length - 1 - tail])
  ) tail++
  return draftNotes.map((n, i) => {
    if (i < head) return stored[i]
    const fromEnd = draftNotes.length - i
    if (fromEnd <= tail) return stored[stored.length - fromEnd]
    return shiftNote(n, -semitones)
  })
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
    return { ...base, type: 'lick', notes: toStoredNotes(notes, original?.notes, semitones) }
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
