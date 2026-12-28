import { describe, it, expect } from 'vitest'
import { recordNavigation, placeLabel } from './backNav'

const at = (key, pathname, search = '') => ({ key, pathname, search })

// Replays a visit and returns what each history entry remembers.
const visit = (start, ...steps) => {
  let origins = {}
  let here = start
  for (const [action, next] of steps) {
    origins = recordNavigation(origins, here, next, action)
    here = next
  }
  return origins
}

describe('where a page was opened from', () => {
  const library = at('default', '/')
  const lists = at('l', '/setlists')
  const list = at('sl', '/setlists/9')
  const song = at('so', '/songs/1', '?key=A&capo=2')

  it('a song opened from a setlist remembers the setlist', () => {
    const origins = visit(library, ['PUSH', lists], ['PUSH', list], ['PUSH', song])
    expect(origins.so).toBe('/setlists/9')
    expect(origins.sl).toBe('/setlists')
  })

  it('a song opened from the library remembers the library', () => {
    expect(visit(library, ['PUSH', song]).so).toBe('/')
  })

  it('keeps the setlist key and capo when going back to a song', () => {
    expect(visit(song, ['PUSH', at('s2', '/songs/2')]).s2).toBe('/songs/1?key=A&capo=2')
  })

  it('going back does not rewrite where the setlist was opened from', () => {
    const origins = visit(library, ['PUSH', lists], ['PUSH', list], ['PUSH', song], ['POP', list])
    expect(origins.sl).toBe('/setlists')
  })

  it('a page that replaces the add-song form takes over its origin', () => {
    const origins = visit(library, ['PUSH', at('n', '/songs/new')], ['REPLACE', song])
    expect(origins.so).toBe('/')
  })

  it('a page opened directly has no origin', () => {
    expect(visit(song, ['REPLACE', at('x', '/')])).toEqual({})
  })
})

describe('back link label', () => {
  it.each([
    ['/', 'Library'],
    ['/setlists', 'Setlists'],
    ['/setlists/9', 'Setlist'],
    ['/songs/1?key=A&capo=2', 'Song'],
    ['/stats', 'Stats'],
    ['/profile', 'Profile'],
    ['/voicings', 'Back'],
  ])('%s → %s', (path, label) => expect(placeLabel(path)).toBe(label))
})
