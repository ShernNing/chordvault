// Scrolling that takes about as long for a whole song as for one section. The
// browser's own smooth scrolling can take seconds over a long chart.
const SHORTEST = 260
const LONGEST = 500

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

/**
 * Calls `set(position)` every frame on the way from `from` to `to`, then `onDone`.
 * Gives back a function that stops it where it is, without `onDone`.
 */
export function glide({
  from,
  to,
  set,
  onDone = () => {},
  frame = (fn) => requestAnimationFrame(fn),
  cancel = (id) => cancelAnimationFrame(id),
}) {
  const lasts = Math.min(LONGEST, SHORTEST + Math.abs(to - from) * 0.15)
  let start = null
  let id = frame(function step(now) {
    start ??= now
    const t = Math.min(1, (now - start) / lasts)
    set(t < 1 ? from + (to - from) * ease(t) : to)
    if (t < 1) id = frame(step)
    else onDone()
  })
  return () => cancel(id)
}
