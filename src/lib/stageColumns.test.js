import { describe, it, expect } from 'vitest'
import { createStopPager, layoutColumns, pedalStops, readAt, readingLength, scrollFor, stripOn, stripWith } from './stageColumns'

const whole = (heights) => heights.map((height) => ({ height, start: true }))
const cols = (units, view) => layoutColumns(units, view).places.map((p) => p.col).join('')

describe('two columns on stage', () => {
  it('shares a short song between both columns', () => {
    expect(cols(whole([100, 100, 100, 100]), 600)).toBe('0011')
    expect(cols(whole([300, 100, 100, 100]), 600)).toBe('0111')
    expect(cols(whole([100]), 600)).toBe('0')
    expect(layoutColumns([], 600)).toEqual({ places: [], strips: [], height: 0 })
  })
  it('starts a new row when a screenful is full', () => {
    const { places, strips, height } = layoutColumns(whole([300, 300, 300, 300, 200]), 600)
    expect(places.map((p) => [p.col, p.top])).toEqual([[0, 0], [0, 300], [1, 0], [1, 300], [0, 624]])
    expect(strips).toEqual([{ top: 0, height: 600, first: 0 }, { top: 0, height: 600, first: 2 }, { top: 624, height: 200, first: 4 }])
    expect(height).toBe(1224)
  })
  it('keeps a section whole when it fits in a column', () => {
    const units = [...whole([400]), { height: 200, start: true }, { height: 200, start: false }, ...whole([500, 500])]
    expect(cols(units, 600)).toBe('01101')
  })
  it('carries a longer section on at the top of the next column', () => {
    const long = [{ height: 200, start: true }, ...Array.from({ length: 5 }, () => ({ height: 200, start: false }))]
    expect(cols(long, 600)).toBe('000111')
    expect(cols([...whole([300]), ...long], 600)).toBe('0011101')
  })
  it('keeps everything, in order, without overlaps and never taller than the view unless one piece is', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let run = 0; run < 400; run++) {
      const view = Math.round(300 + random() * 700)
      const units = Array.from({ length: 1 + Math.floor(random() * 40) }, (_, i) => ({
        height: Math.round(30 + random() * (run % 4 ? 250 : 900)), start: i === 0 || random() < 0.25,
      }))
      const { places, strips, height } = layoutColumns(units, view)
      expect(places).toHaveLength(units.length)
      expect(readingLength(strips)).toBe(units.reduce((a, u) => a + u.height, 0))
      const end = [0, 0]
      places.forEach((p, i) => {
        expect(p.top).toBeGreaterThanOrEqual(end[p.col])
        end[p.col] = p.top + units[i].height
        const before = places[i - 1]
        if (before) expect(p.rowTop > before.rowTop || p.col > before.col || (p.col === before.col && p.top > before.top)).toBe(true)
      })
      expect(Math.max(...end)).toBeLessThanOrEqual(height)
      expect(height).toBeGreaterThanOrEqual(strips.at(-1).top + view)
      for (const s of strips) if (s.height > view) expect(units.map((u) => u.height)).toContain(s.height)
    }
  })
})

describe('staying on the same line when the layout changes', () => {
  it('finds the row a line has moved to', () => {
    const units = whole(Array.from({ length: 12 }, () => 100))
    const wide = layoutColumns(units, 300).strips
    const { first } = stripOn(wide, wide[2].top, 300)
    expect(first).toBe(6)
    const shorter = layoutColumns(units, 200).strips
    expect(stripWith(shorter, first)).toMatchObject({ first: 6, top: shorter[2].top })
    expect(stripWith(shorter, Infinity)).toBe(shorter.at(-1))
    expect(stripWith([], 3)).toBeUndefined()
    expect(stripOn([], 0, 300)).toBeUndefined()
  })
})

describe('auto-scroll in two columns', () => {
  const fits = [{ top: 0, height: 500 }, { top: 0, height: 500 }, { top: 508, height: 500 }]
  it('holds while a row is read, then turns to the next a little early', () => {
    expect(scrollFor(fits, 0, 600)).toBe(0)
    expect(scrollFor(fits, 900, 600)).toBe(0)
    expect(scrollFor(fits, 960, 600)).toBe(508)
    expect(scrollFor(fits, 5000, 600)).toBe(508)
  })
  it('moves down a column too tall to show, then back up for the other', () => {
    const tall = [{ top: 0, height: 1000 }, { top: 0, height: 1000 }]
    expect(scrollFor(tall, 440, 600)).toBe(200)
    expect(scrollFor(tall, 930, 600)).toBeCloseTo(396)
    expect(scrollFor(tall, 940, 600)).toBe(0)
  })
  it('picks up from where someone scrolled to', () => {
    expect(readAt(fits, 0, 600)).toBe(0)
    expect(readAt(fits, 508, 600)).toBe(1000)
    expect(readAt([{ top: 0, height: 1000 }], 200, 600)).toBe(500)
  })
})

describe('page pedal in two columns', () => {
  it('turns a row at a time, then changes song', () => {
    const stops = pedalStops([{ top: 0, height: 500 }, { top: 0, height: 480 }, { top: 508, height: 500 }], 600, 2000)
    expect(stops).toEqual([0, 508])
    const pager = createStopPager()
    expect(pager.press({ stops, top: 0, now: 0, dir: 1 })).toBe(508)
    expect(pager.press({ stops, top: 508, now: 9000, dir: 1 })).toBeNull()
    expect(pager.press({ stops, top: 508, now: 9000, dir: -1 })).toBe(0)
    expect(pager.press({ stops, top: 0, now: 20000, dir: -1 })).toBeNull()
  })
  it('goes down a tall left column, then to the top of the right one', () => {
    const stops = pedalStops([{ top: 0, height: 1000 }, { top: 0, height: 1000 }], 600, 2000)
    expect(stops).toEqual([0, 400, 0, 400])
    const pager = createStopPager()
    let top = 0
    const seen = []
    for (let now = 0; ; now += 100) {
      top = pager.press({ stops, top, now, dir: 1 })
      seen.push(top)
      if (top == null) break
    }
    expect(seen).toEqual([400, 0, 400, null])
  })
  it('goes to the next stop from in between, and never past the end', () => {
    const stops = [0, 508, 1016]
    expect(createStopPager().press({ stops, top: 300, now: 0, dir: 1 })).toBe(508)
    expect(createStopPager().press({ stops, top: 100, now: 0, dir: 1 })).toBe(508)
    expect(createStopPager().press({ stops, top: 700, now: 0, dir: -1 })).toBe(508)
    expect(pedalStops([{ top: 0, height: 500 }, { top: 508, height: 90 }], 600, 230)).toEqual([0, 230])
  })
})
