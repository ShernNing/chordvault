import { describe, it, expect } from 'vitest'
import { buildInlineVoicings, comboKey, cycleVoicing, savedPicks, shiftStore, withPicks } from './inlineVoicings'
import { fretKey } from './worship'

const content = [
  { type: 'chord_line', tokens: [{ text: 'G' }, { text: 'C' }] },
  { type: 'lyric_line', text: 'hello there' },
  { type: 'chord_line', tokens: [{ text: 'lol' }, { text: 'C' }] },
]
const opts = { style: 'flow', key: 'G' }

describe('buildInlineVoicings', () => {
  it('gives every chord on the chart a shape, by position', () => {
    const map = buildInlineVoicings(content, opts)
    expect([...map.keys()]).toEqual(['0:0', '0:1', '2:1'])
    expect(map.get('0:0').name).toBe('G')
    for (const v of map.values()) expect(v.frets).toHaveLength(6)
  })
})

describe('cycleVoicing', () => {
  it('visits different shapes, wraps, and reverses', () => {
    const start = buildInlineVoicings(content, opts).get('0:0')
    const next = cycleVoicing(start, 'G', opts, 1)
    expect(fretKey(next.frets)).not.toBe(fretKey(start.frets))
    expect(next.name).toBe('G')
    const seen = new Set()
    let v = next
    while (!seen.has(fretKey(v.frets))) {
      seen.add(fretKey(v.frets))
      v = cycleVoicing(v, 'G', opts, 1)
    }
    expect(seen.size).toBeGreaterThan(3)
    expect(cycleVoicing(cycleVoicing(next, 'G', opts, 1), 'G', opts, -1)).toEqual(next)
  })
  it('leaves an unreadable chord alone', () => {
    expect(cycleVoicing(null, '???', opts, 1)).toBeNull()
  })
})

describe('saved picks', () => {
  const pick = (name) => ({ name, frets: [null, null, null, 4, 3, 3] })
  const old = { '1:0': { '0:0': pick('G') }, '3:0': { '0:1': pick('C') }, '1:2': { '0:0': pick('A') } }

  it('still shows picks saved under the old preset numbers', () => {
    expect(savedPicks(old, 'flow', 0)).toEqual({ '0:0': pick('G'), '0:1': pick('C') })
    expect(savedPicks(old, 'ring', 2)).toEqual({ '0:0': pick('A') })
    // Old picks are full chords: not shown as two-note ambient, and not lost.
    expect(savedPicks(old, 'ambient', 2)).toEqual({})
    expect(withPicks(old, 'ambient', 2, { '0:0': pick('A') })).toMatchObject(old)
    expect(savedPicks(old, 'flow', 5)).toEqual({})
    expect(savedPicks(null, 'flow', 0)).toEqual({})
  })
  it('saving and resetting never delete older picks', () => {
    const saved = withPicks(old, 'flow', 0, { '0:0': pick('G') })
    expect(saved).toMatchObject(old)
    expect(savedPicks(saved, 'flow', 0)).toEqual({ '0:0': pick('G') })
    const reset = withPicks(saved, 'flow', 0, {})
    expect(reset).toMatchObject(old)
    expect(savedPicks(reset, 'flow', 0)).toEqual({})
    expect(withPicks({ 'flow:0': {} }, 'flow', 0, {})).toEqual({})
  })
  it('follows the song when its key is saved', () => {
    const moved = shiftStore({ ...old, 'flow:2': { '0:0': pick('A') } }, 2)
    expect(moved[comboKey('flow', 0)]).toEqual({ '0:0': pick('A') })
    expect(moved['1:0']).toEqual(old['1:2'])
    expect(Object.keys(moved)).toHaveLength(4)
  })
})
