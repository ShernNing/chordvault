/**
 * Sub-pixel-safe auto-scroll accumulator.
 *
 * Browsers round scroll positions to (device) pixels, so applying
 * `speed * dt` directly each frame loses everything below a pixel — at slow
 * speeds (6 px/s at 120 Hz ≈ 0.05 px/frame) the page never moves. This keeps
 * the fractional remainder in a float and only hands back whole pixels.
 *
 * If the scroll position moved by something other than our own step (the user
 * dragged/wheeled), the remainder is dropped and we resync to the new spot.
 *
 *   const acc = createScrollAccumulator()
 *   // per frame:
 *   const px = acc.step(currentScrollTop, speed * dt)
 *   if (px) el.scrollTop += px
 */
export function createScrollAccumulator() {
  let remainder = 0
  let expected = null // where we expect the scroll position to be next frame

  return {
    step(current, delta) {
      if (expected != null && Math.abs(current - expected) >= 1) {
        // Manual scroll (or clamping) since last frame — resync.
        remainder = 0
      }
      remainder += Number.isFinite(delta) ? delta : 0
      const whole = Math.trunc(remainder)
      remainder -= whole
      expected = current + whole
      return whole
    },
    reset() {
      remainder = 0
      expected = null
    },
  }
}

const PAGE = 0.8 // of the view, so the last lines read stay on screen
const NEAR = 8

/**
 * Where a foot pedal press should scroll to, or null when that end of the chart
 * is already showing and the press should change song instead.
 *   top   current scroll position      view  height you can see
 *   end   where the chart ends         dir   1 forward, -1 back
 */
export function pageStep({ top, view, end, dir }) {
  const last = Math.max(0, end - view)
  if (dir > 0) return top >= last - NEAR ? null : Math.round(Math.min(last, top + view * PAGE))
  return top <= NEAR ? null : Math.round(Math.max(0, top - view * PAGE))
}

const GLIDE_MS = 1500 // longest a smooth scroll should take, slow tablets included

/**
 * pageStep for presses that can land while the last one is still gliding: they
 * count from where it is heading, so none is lost. `now` is in ms. Call reset()
 * when something else moves the chart.
 */
export function createPager() {
  let target = null // { top, until }
  return {
    press({ top, now, ...box }) {
      const from = target && now < target.until ? target.top : top
      const next = pageStep({ top: from, ...box })
      target = next == null ? null : { top: next, until: now + GLIDE_MS }
      return next
    },
    reset() { target = null },
  }
}
