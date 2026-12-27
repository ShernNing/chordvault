// Two columns on stage, read in screenfuls: down the left, down the right, then on
// to the next row, like turning a page. A section stays whole where it fits in a
// column; a longer one carries on at the top of the next.

export const ROW_MARGIN = 24 // above each row: the chart's own padding
const PAGE = 0.8 // of the view, for a column too tall to show at once
const NEAR = 8
const GLIDE_MS = 1500 // longest a smooth scroll should take, slow tablets included
const LEAD = 60 // px read before a column ends at which the next one is brought up

const sum = (list) => list.reduce((a, b) => a + b, 0)

/**
 * `units` are the pieces that must not be cut, in order: `[{ height, start }]`, where
 * `start` marks the first of a section. Gives where each goes, `[{ col, top, rowTop }]`,
 * the total `height`, and `strips`: the columns in the order they are read, `first`
 * being the unit each begins with.
 */
export function layoutColumns(units, view) {
  const tall = (a, b) => sum(units.slice(a, b).map((u) => u.height))
  const nextStart = (from) => {
    const at = units.findIndex((u, i) => i > from && u.start)
    return at < 0 ? units.length : at
  }
  // Where the column starting at `from` ends.
  const fill = (from) => {
    let end = from
    let used = 0
    while (end < units.length) {
      const next = nextStart(end)
      const whole = tall(end, next)
      if (used + whole <= view) {
        used += whole
        end = next
        continue
      }
      if (whole <= view && end > from) break // it fits in the next column
      while (end < next && (end === from || used + units[end].height <= view)) used += units[end++].height
      break
    }
    return end
  }
  // The end of the song shares its last row out, rather than leaving the right side empty.
  const share = (from, split) => {
    const all = units.map((_, i) => i).slice(from + 1)
    const starts = all.filter((i) => units[i].start)
    let best = Infinity
    for (const at of starts.length ? starts : all) {
      const tallest = Math.max(tall(from, at), tall(at, units.length))
      if (tallest <= best && tallest <= Math.max(view, tall(from, split), tall(split, units.length))) [split, best] = [at, tallest]
    }
    return split
  }

  const places = []
  const strips = []
  let top = 0
  let from = 0
  while (from < units.length) {
    let split = fill(from)
    const end = split < units.length ? fill(split) : split
    if (end === units.length) split = share(from, split)
    for (const [col, a, b] of [[0, from, split], [1, split, end]]) {
      if (a === b) continue
      let y = top
      for (let i = a; i < b; i++) {
        places.push({ col, top: y, rowTop: top })
        y += units[i].height
      }
      strips.push({ top, height: y - top, first: a })
    }
    // A full screen each, or the next row would show under the left column and be read first.
    top += Math.max(view, tall(from, split), tall(split, end)) + ROW_MARGIN
    from = end
  }
  return { places, strips, height: Math.max(0, top - ROW_MARGIN) }
}

const slack = (strip, view) => Math.max(0, strip.height - view)

/** How much there is to read, in px, as if it were one column. */
export const readingLength = (strips) => sum(strips.map((s) => s.height))

/** Where to be scrolled to after reading `read` px: still, unless a column is too tall to show. */
export function scrollFor(strips, read, view) {
  let left = Math.min(read + LEAD, readingLength(strips) - 1)
  for (const strip of strips) {
    if (left < strip.height) return strip.top + slack(strip, view) * Math.max(0, left / strip.height)
    left -= strip.height
  }
  return 0
}

/** The first column that could be being read at this scroll position. */
export const stripOn = (strips, scrollTop, view) =>
  strips.find((s) => scrollTop <= s.top + slack(s, view) + NEAR) ?? strips[strips.length - 1]

/** The column a unit is in, after a new layout has moved it. */
export const stripWith = (strips, unit) => strips.filter((s) => s.first <= unit).pop()

/** scrollFor the other way round, for someone who scrolled by hand. */
export function readAt(strips, scrollTop, view) {
  const on = stripOn(strips, scrollTop, view)
  if (!on) return 0
  const room = slack(on, view)
  const part = room ? Math.max(0, Math.min(1, (scrollTop - on.top) / room)) : 0
  return readingLength(strips.slice(0, strips.indexOf(on))) + on.height * part
}

/** Every place a page pedal stops at, in reading order. `max` is as far as it scrolls. */
export function pedalStops(strips, view, max) {
  const stops = []
  for (const strip of strips) {
    const last = strip.top + slack(strip, view)
    for (let at = strip.top; ; at += view * PAGE) {
      const stop = Math.round(Math.min(at, last, max))
      if (stops[stops.length - 1] !== stop) stops.push(stop)
      if (at >= last) break
    }
  }
  return stops
}

/**
 * createPager (autoScroll.js) for stops. A stop can come up twice, once per column,
 * so it remembers which one it is on; presses during a glide count from its end.
 */
export function createStopPager() {
  let on = null // { index, top, until }
  return {
    /** The next place to scroll to, or null when the press should change song. */
    press({ stops, top, now, dir }) {
      let index = on && stops[on.index] === on.top && (now < on.until || Math.abs(top - on.top) <= NEAR) ? on.index : -1
      if (index < 0) {
        const off = stops.map((stop) => Math.abs(stop - top))
        index = off.indexOf(Math.min(...off))
        // Between two stops: a press goes to the one ahead, not past it.
        if ((stops[index] - top) * dir > NEAR) index -= dir
      }
      const next = stops[index + dir]
      on = next == null ? null : { index: index + dir, top: next, until: now + GLIDE_MS }
      return next ?? null
    },
    reset() {
      on = null
    },
  }
}
