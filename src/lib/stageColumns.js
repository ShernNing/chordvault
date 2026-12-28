// Two to four columns on stage, a section at a time: its lines go down the first, then
// down the next, and the next section starts below them all. A section too long to show at once is
// cut into screenfuls, so reading only ever moves down the chart.

// Between rows, and above one at the top of the view: the chart's own padding, so the row
// before it is just out of sight.
export const ROW_MARGIN = 24
const PAGE = 0.8 // of the view, for a row too tall to show at once
const NEAR = 8
const GLIDE_MS = 1500 // longest a smooth scroll should take, slow tablets included
const LEAD = 60 // px read before a row ends at which the next one is brought up

export const COLUMN_GAP = 40 // room for the line that shows where reading goes next
const PADDING = 40 // of the chart, both sides
const NARROWEST = 256 // a column of less is too narrow for a line
const NARROWEST_EM = 18.5 // the same, by text size

export const MOST_COLUMNS = 4

/** How many columns a chart `width` px wide has room for. */
export function columnsThatFit(width, fontSize) {
  const each = Math.max(NARROWEST, NARROWEST_EM * fontSize)
  for (let n = MOST_COLUMNS; n > 2; n--) {
    if (width >= n * each + (n - 1) * COLUMN_GAP + PADDING) return n
  }
  return width >= 600 ? 2 : 1
}

// How wide the chart gets on stage, by its number of columns (0: a plain chart).
export const STAGE_WIDEST = [768, 768, 1536, 2304, 3072]

export const FLOW_NARROWEST = 240 // of a column on the song page

/** The same for the song page, where the browser lays the columns out (FlowColumns). */
export const flowColumnsThatFit = (width) =>
  Math.max(1, Math.min(MOST_COLUMNS, Math.floor((width + COLUMN_GAP) / (FLOW_NARROWEST + COLUMN_GAP))))

/** A saved choice of columns: 'auto' or a number. It used to be on or off, for two. */
export const askedColumns = (saved) =>
  saved === 'auto' ? 'auto' : saved === true ? 2 : Number(saved) || 1

const sum = (list) => list.reduce((a, b) => a + b, 0)

/**
 * `units` are the pieces that must not be cut, in order: `[{ height, head }]`, where
 * `head` marks a section's heading, which goes across all `count` columns. Gives where each
 * goes, `[{ col, top }]` (col null: across), the total `height`, and the `rows`:
 * `[{ top, height, first, columns }]`, `first` being the unit a row begins with and
 * `columns` the heights to read in it.
 */
export function layoutColumns(units, view, count = 2) {
  const tall = (a, b) => sum(units.slice(a, b).map((u) => u.height))
  // Fills the columns in turn, none taller than `room` unless one piece is. Gives where
  // each ends.
  const fill = (from, end, room) => {
    const ends = []
    let at = from
    for (let c = 0; c < count; c++) {
      let to = Math.min(at + 1, end)
      while (to < end && tall(at, to + 1) <= room) to++
      ends.push((at = to))
    }
    return ends
  }
  const share = (from, end, room) => {
    // The least height that takes everything: grow by the smallest step that lets
    // some column have one more piece.
    let least = Math.max(...units.slice(from, end).map((u) => u.height))
    let ends = fill(from, end, least)
    while (ends[count - 1] < end) {
      least = Math.min(...ends.map((to, c) => tall(c ? ends[c - 1] : from, to + 1)))
      ends = fill(from, end, least)
    }
    if (least <= room) return ends
    const some = fill(from, end, room)
    return some[count - 1] === end ? ends : some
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
      const ends = share(at, end, view - head)
      const stop = ends[count - 1]
      const starts = [at, ...ends.slice(0, -1)]
      for (let col = 0; col < count; col++) {
        let y = top + head
        for (let i = starts[col]; i < ends[col]; i++) {
          places.push({ col, top: y })
          y += units[i].height
        }
      }
      const columns = ends.map((to, c) => tall(starts[c], to))
      const height = head + Math.max(...columns)
      rows.push({ top, height, first, columns })
      // The rest of a long section stays off this screen: it has no heading, so under
      // the first column it would be read before the next one.
      top += (stop < end ? Math.max(view, height) : height) + ROW_MARGIN
      at = first = stop
      head = 0
    }
  }
  const last = rows[rows.length - 1]
  // Room below for the last section to come to the top.
  return { places, rows, height: last ? last.top + Math.max(view, last.height) : 0 }
}

/**
 * The one of `charts` that is best to read on a screen `view` px tall. Each is the same
 * song, `{ count, units }`, tried in `count` columns. First the fewest sections too long
 * to see whole, then the fewest screens to scroll through, then the earliest in the list.
 */
export function bestColumns(charts, view) {
  let best = null
  let least = [Infinity, Infinity]
  for (const chart of charts) {
    const { rows } = layoutColumns(chart.units, Infinity, chart.count)
    const cut = rows.filter((r) => r.height > view).length
    let screens = 0
    let end = -Infinity // of the screen being filled
    for (const row of rows) {
      if (row.top + row.height <= end) continue
      const more = Math.max(1, Math.ceil(row.height / view))
      screens += more
      end = row.top + more * view
    }
    if (cut < least[0] || (cut === least[0] && screens < least[1])) {
      best = chart
      least = [cut, screens]
    }
  }
  return best
}

/**
 * Where reading goes from the foot of one column up to the top of the next:
 * `[{ after, from, to }]`, `after` being the column it leaves.
 */
export function columnTurns(units, rows) {
  return rows.flatMap((row) => {
    const to = row.top + (units[row.first].head ? units[row.first].height : 0)
    return row.columns.slice(1).flatMap((next, after) =>
      next > 0 ? [{ after, from: to + row.columns[after], to }] : [],
    )
  })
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
