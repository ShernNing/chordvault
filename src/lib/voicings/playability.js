// Can a hand play this? Measured, not counted in frets: four frets at the nut
// are a far bigger stretch than four frets at the 9th.

const SCALE_MM = 648 // a 25.5 inch scale
const fretMm = (f) => SCALE_MM * (1 - 2 ** (-f / 12))

/** The widest stretch any shape may ask for. */
export const MAX_REACH_MM = 105
/** Shapes that skip a string leave less room to reach. */
export const WIDE_REACH_MM = 80

/** Distance between the lowest and highest fretted notes, in millimetres. */
export function reachMm(frets) {
  const held = frets.filter((f) => f > 0)
  return held.length ? fretMm(Math.max(...held)) - fretMm(Math.min(...held)) : 0
}

/** Fewest fingers needed. Notes on one fret share a finger unless a lower fret sits between them. */
export function fingersNeeded(frets) {
  const byFret = new Map()
  frets.forEach((f, i) => { if (f > 0) byFret.set(f, [...(byFret.get(f) || []), i]) })
  let n = 0
  for (const [fret, strings] of byFret) {
    n += 1
    for (let k = 1; k < strings.length; k++) {
      const between = frets.slice(strings[k - 1] + 1, strings[k])
      if (between.some((f) => f != null && f < fret)) n += 1
    }
  }
  return n
}

/** Four fingers, a reach the hand has, and never past the finger-per-fret hand plus one. */
export function isPlayable(frets, maxMm = MAX_REACH_MM) {
  const held = frets.filter((f) => f > 0)
  return reachMm(frets) <= maxMm && fingersNeeded(frets) <= 4 && (!held.length || Math.max(...held) - Math.min(...held) <= 4)
}
