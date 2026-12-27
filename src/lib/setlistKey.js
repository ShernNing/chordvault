// The key a setlist entry is played in. The chart, the shapes, the electric part
// and the recording all start from here, so they can't disagree.
import { keyMove } from './leadLine'
import { semitonesFromKeyToKey, transposeKey } from './transposition'

/** `tried`: a key being tried out for this visit, in place of the setlist's own. */
export function slotDisplay(slot, tried = null) {
  const original = slot?.song?.original_key || null
  const chosen = tried || slot?.chosen_key || null
  const semitones = chosen && original ? semitonesFromKeyToKey(original, chosen) : 0
  const displayKey = chosen || original
  const capo = slot?.capo || 0
  return {
    displayKey,
    capo,
    semitones,
    shapeSemitones: semitones - capo,
    shapeKey: capo > 0 && displayKey ? transposeKey(displayKey, -capo) : displayKey,
  }
}

const sameKey = (a, b) => !!a && !!b && keyMove(a, b) === 0

/** The twelve keys to try, going up from the song's own, with the current one spelled as it is shown. */
export function slotKeys(slot, displayKey) {
  const original = slot?.song?.original_key
  if (!original) return []
  return Array.from({ length: 12 }, (_, n) => transposeKey(original, n - 5))
    .map((key) => (sameKey(key, displayKey) ? displayKey : key))
}

/** What to remember when `key` is picked: nothing when that is the setlist's key anyway. */
export const triedKey = (slot, key) => (sameKey(key, slotDisplay(slot).displayKey) ? null : key)

/** The twelve keys a recording can be heard in, around the one it starts from. */
export const recordingKeys = (base) =>
  base ? Array.from({ length: 12 }, (_, n) => transposeKey(base, n - 5)) : []

/** What to remember when a key is picked for the recording alone: nothing when it is `base`. */
export const ownKey = (base, key) => (sameKey(key, base) ? null : key)

/** Semitones to move a recording so that it sounds in the setlist's key. */
export const followMove = (recordingKey, displayKey) =>
  recordingKey && displayKey ? keyMove(recordingKey, displayKey) : 0
