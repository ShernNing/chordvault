// Which page each history entry was opened from, keyed by the router's
// `location.key`. The key belongs to the entry (it survives refresh, and going
// back finds the same one), so the answer stays right however you move around.

/** `origins` after moving from `prev` to `next`. */
export function recordNavigation(origins, prev, next, action) {
  if (action === 'PUSH') {
    return { ...origins, [next.key]: prev.pathname + prev.search }
  }
  // A replaced page sits on top of whatever the old one was opened from.
  if (action === 'REPLACE' && origins[prev.key]) {
    return { ...origins, [next.key]: origins[prev.key] }
  }
  return origins
}

const LABELS = [
  [/^\/$/, 'Library'],
  [/^\/setlists$/, 'Setlists'],
  [/^\/setlists\/[^/]+$/, 'Setlist'],
  [/^\/songs\/(?!new$)[^/]+$/, 'Song'],
  [/^\/stats$/, 'Stats'],
  [/^\/profile$/, 'Profile'],
]

/** What a back link to `path` is called. */
export function placeLabel(path) {
  const pathname = path.split('?')[0]
  return LABELS.find(([re]) => re.test(pathname))?.[1] ?? 'Back'
}
