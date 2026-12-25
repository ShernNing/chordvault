import { describe, it, expect } from 'vitest'
import { createPager, createScrollAccumulator, pageStep } from './autoScroll'

describe('createScrollAccumulator', () => {
  it('accumulates sub-pixel steps into whole pixels', () => {
    const acc = createScrollAccumulator()
    let pos = 0
    // 6 px/s at 120 Hz = 0.05 px per frame; one second should move ~6 px.
    for (let i = 0; i < 120; i++) pos += acc.step(pos, 6 / 120)
    expect(pos).toBeGreaterThanOrEqual(5)
    expect(pos).toBeLessThanOrEqual(6)
  })

  it('never returns fractional pixels', () => {
    const acc = createScrollAccumulator()
    let pos = 0
    for (let i = 0; i < 50; i++) {
      const px = acc.step(pos, 0.37)
      expect(Number.isInteger(px)).toBe(true)
      pos += px
    }
  })

  it('drops the remainder when the user scrolls manually', () => {
    const acc = createScrollAccumulator()
    expect(acc.step(0, 0.9)).toBe(0)
    // User jumped to 500; the 0.9 carry is discarded.
    expect(acc.step(500, 0.5)).toBe(0)
    expect(acc.step(500, 0.6)).toBe(1)
  })
})

describe('pageStep (foot pedal)', () => {
  it('pages through a long chart, then hands over to the next song', () => {
    const seen = []
    for (let top = 0; top != null; top = pageStep({ top, view: 500, end: 1300, dir: 1 })) seen.push(top)
    expect(seen).toEqual([0, 400, 800])
  })
  it('pages back to the top before going to the previous song', () => {
    const seen = []
    for (let top = 800; top != null; top = pageStep({ top, view: 500, end: 1300, dir: -1 })) seen.push(top)
    expect(seen).toEqual([800, 400, 0])
  })
  it('goes straight to the next song when the chart fits', () => {
    expect(pageStep({ top: 0, view: 900, end: 600, dir: 1 })).toBeNull()
    expect(pageStep({ top: 0, view: 900, end: 600, dir: -1 })).toBeNull()
  })
  it('counts the empty space after a chart as the end', () => {
    expect(pageStep({ top: 1000, view: 500, end: 1300, dir: 1 })).toBeNull()
  })
})

describe('createPager', () => {
  const box = { view: 500, end: 1300, dir: 1 }
  it('does not lose a press made while the page is still gliding', () => {
    const p = createPager()
    expect(p.press({ ...box, top: 0, now: 0 })).toBe(400)
    expect(p.press({ ...box, top: 30, now: 100 })).toBe(800)
    expect(p.press({ ...box, top: 90, now: 200 })).toBeNull()
  })
  it('goes by the real position after a pause or a hand scroll', () => {
    const p = createPager()
    p.press({ ...box, top: 0, now: 0 })
    expect(p.press({ ...box, top: 100, now: 5000 })).toBe(500)
    p.reset()
    expect(p.press({ ...box, top: 0, now: 5001 })).toBe(400)
  })
})
