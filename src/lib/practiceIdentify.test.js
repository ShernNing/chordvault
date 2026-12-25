import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { cleanUrl, loopTarget, clockText } from './practice'
import { recordingChoices } from './musicbrainz'
import { coreTitle, matchLibrary } from './identify'
import { getSongBpm } from './songDuration'

describe('practice', () => {
  it('accepts web links only', () => {
    expect(cleanUrl('youtube.com/watch?v=1')).toBe('https://youtube.com/watch?v=1')
    expect(cleanUrl(' http://a.co/x ')).toBe('http://a.co/x')
    for (const bad of ['', null, 'javascript:alert(1)', 'data:text/html,x', 'hello world', 'nope', 'https://']) {
      expect(cleanUrl(bad), String(bad)).toBeNull()
    }
  })
  it('loops back only past the end of a real loop', () => {
    expect(loopTarget(5, { a: 2, b: 5 })).toBe(2)
    expect(loopTarget(4.9, { a: 2, b: 5 })).toBeNull()
    expect(loopTarget(9, { a: 2, b: null })).toBeNull()
    expect(loopTarget(9, { a: 5, b: 5 })).toBeNull()
    expect(clockText(65.9)).toBe('1:05')
    expect(clockText(61.57, 1)).toBe('1:01.5')
    expect(clockText(59.99)).toBe('0:59')
  })
  it('band tempo beats the device tempo', () => {
    expect(getSongBpm({ id: 'x', bpm: 72 })).toBe(72)
    expect(getSongBpm({ id: 'x', bpm: null })).toBe(100)
  })
})

describe('song lookup', () => {
  const lib = [
    { id: 1, title: 'Way Maker', artist: 'Sinach' },
    { id: 2, title: 'Way Maker', artist: 'Leeland' },
    { id: 3, title: 'Goodness of God' },
    { id: 4, title: 'God' },
    { id: 5, title: '' },
  ]
  const ids = (m) => matchLibrary(lib, m).map((s) => s.id)
  it('strips recording extras', () => {
    expect(coreTitle('Way Maker (Live) [Deluxe]')).toBe(coreTitle('way maker'))
    expect(coreTitle('Praise feat. Someone')).toBe('praise')
    expect(coreTitle('Way Maker - Live from X')).toBe('way maker')
    expect(coreTitle('(Untitled)')).toBe('untitled')
  })
  it('finds the right song, preferring the artist', () => {
    expect(ids({ title: 'Way Maker (Live)', artist: 'Leeland' })).toEqual([2, 1])
    expect(ids({ title: 'Goodness Of God', artist: 'Bethel Music' })).toEqual([3])
    expect(ids({ title: 'Something Else' })).toEqual([])
    expect(ids(null)).toEqual([])
  })
  it('lists distinct recordings with full artist credits', () => {
    const credit = (...n) => n.map((name, i) => ({ name, joinphrase: i < n.length - 1 ? ' & ' : '' }))
    expect(recordingChoices([
      { title: 'A', 'artist-credit': credit('X', 'Y') },
      { title: 'a', 'artist-credit': credit('X', 'Y') },
      { title: 'A' },
      { title: 'A', 'artist-credit': credit('Z') },
    ])).toEqual([{ title: 'A', artist: 'X & Y' }, { title: 'A', artist: 'Z' }])
  })
  it('the site may use the microphone (blocked before)', () => {
    const vercel = readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')
    expect(vercel).toContain('microphone=(self)')
  })
})
