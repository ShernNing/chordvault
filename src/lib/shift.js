// How far a recording is moved, and between which keys.
import { Key } from 'tonal'
import { keyMove } from './leadLine'
import { transposeKey } from './transposition'

export const MAX_SHIFT = 12
export const MAX_SHIFT_SECONDS = 1200

export const clampShift = (n) => Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, n))

/** Changing key holds the whole recording in memory, so long ones only play as they are. */
export const canShift = (seconds) => seconds <= MAX_SHIFT_SECONDS

/** The key with the same notes: E → C#m, Em → G. */
export function relativeKey(key) {
  const root = String(key || '').match(/^[A-G][#b]?/)?.[0]
  if (!root) return null
  if (/m$/.test(key)) return Key.minorKey(root).relativeMajor || null
  const minor = Key.majorKey(root).minorRelative
  return minor ? `${minor}m` : null
}

/** Semitones to move by: to the chart's key when matching it, else a fixed move. */
export function shiftFor({ key, match, shift = 0 }, songKey) {
  if (!match) return clampShift(shift)
  return key && songKey ? keyMove(key, songKey) : 0
}

/** The twelve keys to choose from, spelled the way a heard key is. */
export const keyChoices = (minor = false) =>
  Array.from({ length: 12 }, (_, n) => transposeKey(minor ? 'Cm' : 'C', n))

/** Listening can't tell a major key from the minor with the same notes, so name both. */
export const keyLabel = (key) => `${key} (or ${relativeKey(key)})`

/** The key a recording in `key` is heard in after a move, as one of `keyChoices`. */
export const movedKey = (key, semitones) => {
  const moved = transposeKey(key, semitones)
  return keyChoices(/m$/.test(key)).find((k) => keyMove(k, moved) === 0)
}

/** A heard key, named to match a song: a minor song's recording goes by the minor name. */
export const keyForSong = (key, songKey) => (/m$/.test(songKey || '') ? relativeKey(key) : key)
