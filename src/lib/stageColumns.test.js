import { describe, it, expect } from 'vitest'
import {
  askedColumns, bestColumns, columnsThatFit, columnTurns, createRowPager, flowColumnsThatFit, lastPage, layoutColumns, readAt, readingLength, rowOn, rowWith, scrollFor, turnPage,
} from './stageColumns'

const head = (height = 40) => ({ height, head: true })
const lines = (n, height = 100) => Array.from({ length: n }, () => ({ height, head: false }))
const cols = (units, view) => layoutColumns(units, view).places.map((p) => p.col ?? '-').join('')

describe('two columns on stage', () => {
  it('spreads each section over both columns, with the next one below', () => {
    const { places, rows } = layoutColumns([head(), ...lines(4), head(), ...lines(3)], 600)
    expect(places.map((p) => [p.col, p.top])).toEqual([
      [null, 0], [0, 40], [0, 140], [1, 40], [1, 140],
      [null, 264], [0, 304], [0, 404], [1, 304],
    ])
    expect(rows).toEqual([
      { top: 0, height: 240, first: 0, columns: [200, 200] },
      { top: 264, height: 240, first: 5, columns: [200, 100] },
    ])
  })
  it('manages lines before any heading, single lines and headings alone', () => {
    expect(cols([...lines(2), head(), ...lines(1), head(), head(), ...lines(2)], 600)).toBe('01-0--01')
    expect(layoutColumns([], 600)).toEqual({ places: [], rows: [], height: 0 })
  })
  it('cuts a section too long for the screen into screenfuls, the rest out of sight', () => {
    const { rows } = layoutColumns([head(), ...lines(14), head(), ...lines(2)], 540)
    expect(rows.map((r) => [r.top, r.columns])).toEqual([[0, [500, 500]], [564, [200, 200]], [788, [100, 100]]])
  })
  it('leaves room for the last section to come to the top', () => {
    const { rows, height } = layoutColumns([head(), ...lines(4), head(), ...lines(1)], 600)
    expect(height - rows.at(-1).top).toBe(600)
  })
})

describe('three columns on stage', () => {
  it('spreads a section over all three, fullest first', () => {
    const { places, rows } = layoutColumns([head(), ...lines(8)], 600, 3)
    expect(places.map((p) => p.col ?? '-').join('')).toBe('-00011122')
    expect(rows).toEqual([{ top: 0, height: 340, first: 0, columns: [300, 300, 200] }])
  })
  it('keeps the tallest column as short as it can be', () => {
    const units = [90, 10, 60, 40, 80, 20].map((height) => ({ height, head: false }))
    expect(layoutColumns(units, 600, 3).rows[0].columns).toEqual([100, 100, 100])
  })
  it('cuts a long section into screenfuls of three columns', () => {
    const { rows } = layoutColumns([head(), ...lines(20)], 540, 3)
    expect(rows.map((r) => r.columns)).toEqual([[500, 500, 500], [200, 200, 100]])
  })
  it('does the same with four', () => {
    const { rows } = layoutColumns([head(), ...lines(8)], 600, 4)
    expect(rows.map((r) => r.columns)).toEqual([[200, 200, 200, 200]])
  })
})

describe('how many columns there is room for', () => {
  it('goes by the width of the chart', () => {
    expect([500, 700, 1000, 1200].map((width) => columnsThatFit(width, 14))).toEqual([1, 2, 3, 4])
  })
  it('gives up the third when the text is big', () => {
    expect(columnsThatFit(1000, 22)).toBe(2)
    expect(columnsThatFit(1500, 22)).toBe(3)
    expect(columnsThatFit(1800, 22)).toBe(4)
  })
  it('on the song page is what the browser would lay out, up to four', () => {
    // n columns of 240 with gaps of 40 between them
    expect([200, 519, 520, 799, 800, 1079, 1080, 5000].map(flowColumnsThatFit)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })
})

describe('auto: the best number of columns', () => {
  // The same song tried in 1 to `room` columns, on a screen of `view`.
  const best = (units, view, room = 4) =>
    bestColumns(Array.from({ length: room }, (_, i) => ({ count: i + 1, units })), view).count
  const song = (...sections) => sections.flatMap((n) => [head(), ...lines(n, 40)])

  it('stays in one when the song fits the screen as it is', () => {
    expect(best(song(4, 4), 700)).toBe(1)
  })
  it('adds columns until each section is whole on the screen', () => {
    expect(best(song(20), 700)).toBe(2) // 840 tall in one
    expect(best(song(40), 600)).toBe(3)
  })
  it('adds columns to save scrolling, but no more than that takes', () => {
    expect(best(song(8, 8, 8, 8), 720)).toBe(3) // all on one screen; in two it isn't
    expect(best(song(8, 8, 8, 8), 900)).toBe(2)
    expect(best(song(1, 1, 1, 1, 1, 1, 1, 1, 1, 1), 500)).toBe(1) // more would not help
  })
  it('only uses the ones there is room for', () => {
    expect(best(song(40), 600, 2)).toBe(2)
    expect(best(song(40), 600, 1)).toBe(1)
    expect(bestColumns([], 600)).toBeNull()
  })
  it('takes the first of two that come to the same', () => {
    const units = song(20)
    const charts = [{ count: 2, units, wide: false }, { count: 2, units, wide: true }]
    expect(bestColumns(charts, 700).wide).toBe(false)
  })
})

describe('the saved choice of columns', () => {
  it('reads the old on/off values as two and one', () => {
    expect(['auto', true, false, 1, 3, 4].map(askedColumns)).toEqual(['auto', 2, 1, 1, 3, 4])
  })
})

describe('where reading goes up to the next column', () => {
  it('is from the foot of each column to the top of the next, below the heading', () => {
    const units = [head(), ...lines(8)]
    expect(columnTurns(units, layoutColumns(units, 600, 3).rows)).toEqual([
      { after: 0, from: 340, to: 40 },
      { after: 1, from: 340, to: 40 },
    ])
  })
  it('is nowhere for a single line or a heading alone', () => {
    const units = [head(), ...lines(1), head()]
    expect(columnTurns(units, layoutColumns(units, 600, 3).rows)).toEqual([])
  })
})

// Songs of every kind, for rules that must always hold.
const songs = (count = 300) => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: count }, (_, run) => {
    const view = Math.round(300 + random() * 700)
    const units = Array.from({ length: 1 + Math.floor(random() * 40) }, () => ({
      height: Math.round(30 + random() * (run % 4 ? 250 : 900)), head: random() < 0.2,
    }))
    const count = 2 + (run % 3)
    return { units, view, count, ...layoutColumns(units, view, count) }
  })
}

describe('any song', () => {
  it('keeps every line, in reading order, without overlaps', () => {
    for (const { units, count, places, rows } of songs()) {
      expect(places).toHaveLength(units.length)
      const end = Array(count).fill(0)
      places.forEach((p, i) => {
        for (const c of p.col == null ? end.keys() : [p.col]) {
          expect(p.top).toBeGreaterThanOrEqual(end[c])
          end[c] = p.top + units[i].height
        }
      })
      rows.forEach((r, i) => i && expect(r.top).toBeGreaterThanOrEqual(rows[i - 1].top + rows[i - 1].height))
    }
  })
  it('is only taller than the screen where a single line and its heading are', () => {
    for (const { units, view, rows } of songs()) for (const r of rows) {
      if (r.height <= view) continue
      const at = r.first + (units[r.first].head && r.columns[0] !== units[r.first].height ? 1 : 0)
      expect(Math.max(...r.columns)).toBeLessThanOrEqual(Math.max(...units.slice(at).map((u) => u.height)))
    }
  })
  it('is shown whole by the pedal, forwards and backwards', () => {
    for (const { view, rows } of songs()) {
      const seen = [0]
      for (let top = 0; (top = turnPage({ rows, top, view, dir: 1 })) != null;) {
        expect(top).toBeGreaterThan(seen.at(-1))
        seen.push(top)
      }
      for (const r of rows) {
        const whole = seen.some((t) => r.top >= t - 8 && r.top + r.height <= t + view + 8)
        expect(whole || r.height > view).toBe(true)
      }
      let top = lastPage(rows, view)
      for (let presses = 0; top != null && presses < 500; presses++) {
        const back = turnPage({ rows, top, view, dir: -1 })
        if (back == null) expect(top).toBeLessThanOrEqual(8)
        else expect(back).toBeLessThan(top)
        top = back
      }
      expect(top).toBeNull()
    }
  })
  it('is scrolled down only, never back up, with the row being read on screen', () => {
    for (const { view, rows } of songs(80)) {
      let now = 0
      for (let read = 0; read < readingLength(rows); read += 20) {
        const next = scrollFor(rows, read, view, now)
        expect(next).toBeGreaterThanOrEqual(now - 0.001)
        now = next
      }
    }
  })
})

describe('auto-scroll in two columns', () => {
  const { rows } = layoutColumns([head(), ...lines(4), head(), ...lines(4), head(), ...lines(4)], 500)
  it('holds while a row is on screen, then turns to the next a little early', () => {
    expect(scrollFor(rows, 0, 500, 0)).toBe(0)
    expect(scrollFor(rows, 700, 500, 0)).toBe(0)
    expect(scrollFor(rows, 745, 500, 0)).toBe(528)
    expect(scrollFor(rows, 5000, 500, 528)).toBe(528)
  })
  it('picks up from the section someone went to', () => {
    expect(readAt(rows, 264, 500)).toBe(400)
    expect(scrollFor(rows, 400, 500, 264)).toBe(264)
  })
})

describe('page pedal in two columns', () => {
  const { rows } = layoutColumns([head(), ...lines(4), head(), ...lines(4), head(), ...lines(4)], 500)
  it('goes to the first section not wholly shown, then changes song', () => {
    const pager = createRowPager()
    expect(pager.press({ rows, top: 0, now: 0, view: 500, dir: 1 })).toBe(528)
    expect(pager.press({ rows, top: 30, now: 100, view: 500, dir: 1 })).toBeNull()
    expect(pager.press({ rows, top: 528, now: 9000, view: 500, dir: -1 })).toBe(0)
    expect(pager.press({ rows, top: 0, now: 20000, view: 500, dir: -1 })).toBeNull()
  })
  it('skips nothing after a jump to a section', () => {
    expect(turnPage({ rows, top: 264, view: 500, dir: 1 })).toBeNull() // the last one is showing
    expect(turnPage({ rows, top: 264, view: 300, dir: 1 })).toBe(528)
  })
})

describe('staying on the same line when the layout changes', () => {
  it('finds the row a line has moved to', () => {
    const units = [head(), ...lines(12)]
    const roomy = layoutColumns(units, 340).rows
    const { first } = rowOn(roomy, roomy[1].top, 340)
    expect(first).toBe(7)
    const shorter = layoutColumns(units, 240).rows
    expect(rowWith(shorter, first).first).toBeLessThanOrEqual(7)
    expect(rowWith(shorter, Infinity)).toBe(shorter.at(-1))
    expect(rowWith([], 3)).toBeUndefined()
    expect(rowOn([], 0, 300)).toBeUndefined()
    expect(lastPage([], 300)).toBe(0)
  })
})
