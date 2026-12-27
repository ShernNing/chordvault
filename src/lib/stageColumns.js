// Two columns on stage, a section at a time: its lines go down the left, then down
// the right, and the next section starts below. A section too long to show at once is
// cut into screenfuls, so reading only ever moves down the chart.

// Between rows, and above one at the top of the view: the chart's own padding, so the row
// before it is just out of sight.
export const ROW_MARGIN = 24
const PAGE = 0.8 // of the view, for a row too tall to show at once
const NEAR = 8
const GLIDE_MS = 1500 // longest a smooth scroll should take, slow tablets included
const LEAD = 60 // px read before a row ends at which the next one is brought up

const sum = (list) => list.reduce((a, b) => a + b, 0)

/**
 * `units` are the pieces that must not be cut, in order: `[{ height, head }]`, where
 * `head` marks a section's heading, which goes across both columns. Gives where each
 * goes, `[{ col, top }]` (col null: across), the total `height`, and the `rows`:
 * `[{ top, height, first, columns }]`, `first` being the unit a row begins with and
 * `columns` the heights to read in it.
 */
export function layoutColumns(units, view) {
  const tall = (a, b) => sum(units.slice(a, b).map((u) => u.height))
  const fit = (from, end, room) => {
    let to = from + 1
    while (to < end && tall(from, to + 1) <= room) to++
    return Math.min(to, end)
  }
  // Where the left column ends, and the right one.
  const share = (from, end, room) => {
    let split = end
    let best = Infinity
    for (let at = from + 1; at <= end; at++) {
      const tallest = Math.max(tall(from, at), tall(at, end))
      if (tallest <= best) [split, best] = [at, tallest]
    }
    if (best <= room) return [split, end]
    const left = fit(from, end, room)
    const right = fit(left, end, room)
    return right === end ? [split, end] : [left, right]
  }

  const places = []
  const rows = []
  let top = 0
  let at = 0
  while (at < units.length) {
    let first = at
    let head = 0
    if (units[at].head) {
      places.push({ col: null, top })
      head = units[at++].height
    }
    const next = units.findIndex((u, i) => i >= at && u.head)
    const end = next < 0 ? units.length : next
    if (at === end) {
      rows.push({ top, height: head, first, columns: [head] })
      top += head + ROW_MARGIN
    }
    while (at < end) {
      const [split, stop] = share(at, end, view - head)
      for (const [col, a, b] of [[0, at, split], [1, split, stop]]) {
        let y = top + head
        for (let i = a; i < b; i++) {
          places.push({ col, top: y })
          y += units[i].height
        }
      }
      const columns = [tall(at, split), tall(split, stop)]
      const height = head + Math.max(...columns)
      rows.push({ top, height, first, columns })
      // The rest of a long section stays off this screen: it has no heading, so under
      // the left column it would be read before the right one.
      top += (stop < end ? Math.max(view, height) : height) + ROW_MARGIN
      at = first = stop
      head = 0
    }
  }
  const last = rows[rows.length - 1]
  // Room below for the last section to come to the top.
  return { places, rows, height: last ? last.top + Math.max(view, last.height) : 0 }
}

const bottom = (row) => row.top + row.height
const slack = (row, view) => Math.max(0, row.height - view)

/** How much there is to read, in px, as if it were one column. */
export const readingLength = (rows) => sum(rows.flatMap((r) => r.columns))

/**
 * Where to be scrolled to after reading `read` px, from `now`: still while the row is on
 * screen, then with the next one at the top.
 */
export function scrollFor(rows, read, view, now) {
  let left = Math.min(read + LEAD, readingLength(rows) - 1)
  for (const row of rows) {
    const length = sum(row.columns)
    if (left < length) {
      if (row.height > view) return row.top + slack(row, view) * Math.max(0, left / length)
      const shown = row.top >= now - NEAR && bottom(row) <= now + view + NEAR
      return shown ? now : row.top
    }
    left -= length
  }
  return now
}

/** The first row wholly on screen, or being scrolled through. */
export const rowOn = (rows, scrollTop, view) =>
  rows.find((r) => scrollTop <= r.top + slack(r, view) + NEAR) ?? rows[rows.length - 1]

/** The row a unit is in, after a new layout has moved it. */
export const rowWith = (rows, unit) => rows.filter((r) => r.first <= unit).pop()

/** scrollFor the other way round, for someone who scrolled by hand. */
export function readAt(rows, scrollTop, view) {
  const on = rowOn(rows, scrollTop, view)
  if (!on) return 0
  const room = slack(on, view)
  const part = room ? Math.max(0, Math.min(1, (scrollTop - on.top) / room)) : 0
  return readingLength(rows.slice(0, rows.indexOf(on))) + sum(on.columns) * part
}

// The highest place, starting on a row, from which `edge` can still be seen.
const startShowing = (rows, edge, view) => rows.find((r) => edge - r.top <= view + NEAR)?.top

/** Where the last screen of the song starts. */
export function lastPage(rows, view) {
  if (!rows.length) return 0
  const end = bottom(rows[rows.length - 1])
  return startShowing(rows, end, view) ?? end - view
}

/** Where a page pedal press goes, or null when it should change song. */
export function turnPage({ rows, top, view, dir }) {
  if (dir > 0) {
    const next = rows.find((r) => bottom(r) > top + view + NEAR)
    if (!next) return null
    return next.top > top + NEAR ? next.top : Math.round(Math.min(top + view * PAGE, bottom(next) - view))
  }
  const before = rows.filter((r) => r.top < top - NEAR).pop()
  if (!before || top <= NEAR) return null
  const to = startShowing(rows, bottom(before), view)
  return to != null && to < top ? to : Math.round(Math.max(before.top, top - view * PAGE))
}

/** createPager (autoScroll.js) for rows: presses during a glide count from its end. */
export function createRowPager() {
  let target = null // { top, until }
  return {
    press({ rows, top, now, view, dir }) {
      const from = target && now < target.until ? target.top : top
      const next = turnPage({ rows, top: from, view, dir })
      target = next == null ? null : { top: next, until: now + GLIDE_MS }
      return next
    },
    reset() {
      target = null
    },
  }
}
