import { describe, expect, it } from 'vitest'
import { glide } from './glide'

/** Frames that come only when the test asks for them, 16 ms apart. */
function setup(from, to) {
  let next = null
  let now = 1000
  const seen = []
  let done = 0
  const stop = glide({
    from,
    to,
    set: (at) => seen.push(at),
    onDone: () => done++,
    frame: (fn) => { next = fn; return 1 },
    cancel: () => { next = null },
  })
  const run = (ms) => {
    for (const end = now + ms; now < end && next;) {
      const fn = next
      next = null
      now += 16
      fn(now)
    }
  }
  return { seen, run, stop, finished: () => done }
}

describe('gliding to a section', () => {
  it('ends exactly on the target, once', () => {
    const g = setup(100, 733)
    g.run(2000)
    expect(g.seen.at(-1)).toBe(733)
    expect(g.finished()).toBe(1)
  })
  it('only ever moves towards the target, up or down', () => {
    for (const [from, to] of [[0, 900], [900, 0]]) {
      const g = setup(from, to)
      g.run(2000)
      const sorted = [...g.seen].sort((a, b) => (to > from ? a - b : b - a))
      expect(g.seen).toEqual(sorted)
      expect(g.seen.length).toBeGreaterThan(10)
    }
  })
  it('takes no more than half a second, however long the song', () => {
    const g = setup(0, 50_000)
    g.run(530) // the clock starts on the first frame
    expect(g.finished()).toBe(1)
  })
  it('stays where it was when stopped', () => {
    const g = setup(0, 1000)
    g.run(150)
    const at = g.seen.length
    g.stop()
    g.run(2000)
    expect(g.seen).toHaveLength(at)
    expect(g.finished()).toBe(0)
  })
})
