import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { cleanUrl, loopTarget, clockText } from './practice'
import { recordingChoices } from './musicbrainz'
import { buildLyricIndex, findByLyrics, words } from './findSong'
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
  const song = (id, title, ...lines) => ({ id, title, parsed_content: lines.map((text) => ({ type: 'lyric_line', text })) })
  const index = buildLyricIndex([
    song(1, 'River Song', 'Down by the river I will wait for you', "You're the morning and the evening light"),
    song(2, 'Mountain Song', 'High on the mountain I will sing to you', 'Every valley hears the sound'),
    song(3, 'Quiet Night', 'You are the one I wait for in the night'),
    song(4, '安静', '我在河边等你', '早晨的光'),
    { id: 5, title: 'Empty' },
  ])
  const ids = (heard) => findByLyrics(index, heard).map((r) => r.song.id)

  it('finds the song and shows the line that matched', () => {
    const [first] = findByLyrics(index, 'down by the river i will wait')
    expect(first).toMatchObject({ song: { id: 1 }, line: 'Down by the river I will wait for you', sure: true })
  })
  it('copes with misheard words, line breaks and missing apostrophes', () => {
    expect(ids('high on a mountin i will sing')[0]).toBe(2)
    expect(ids('wait for you youre the morning')[0]).toBe(1)
  })
  it('works in scripts without spaces', () => {
    expect(ids('河边等你')[0]).toBe(4)
    expect(words('我在 the')).toEqual(['我', '在', 'the'])
  })
  it('says nothing rather than guess', () => {
    expect(ids('completely unrelated breakfast cereal words')).toEqual([])
    expect(ids('river')).toEqual([])
    expect(ids('')).toEqual([])
    expect(findByLyrics(index, 'you the i')[0]?.sure ?? false).toBe(false)
    expect(findByLyrics(buildLyricIndex([]), 'any words here')).toEqual([])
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
