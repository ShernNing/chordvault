// Mark which strings of `b` share a fret with `a` (returns boolean[6])
export function sharedStringMask(a, b) {
  const out = [false, false, false, false, false, false]
  if (!a || !b) return out
  for (let i = 0; i < 6; i++) if (a[i] != null && b[i] != null && a[i] === b[i]) out[i] = true
  return out
}
