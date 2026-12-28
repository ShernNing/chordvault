import { describe, expect, it } from 'vitest'
import { forgetLink, loadLinks, rememberLink } from './youtubeLinks'

function fakeStorage(start = null) {
  let value = start
  return { getItem: () => value, setItem: (_, v) => { value = v } }
}
const id = (n) => `video${String(n).padStart(6, '0')}`

describe('remembered YouTube links', () => {
  it('lists links newest first, with their titles', () => {
    const storage = fakeStorage()
    rememberLink(id(1), 'First', storage)
    rememberLink(id(2), 'Second', storage)
    expect(loadLinks(storage)).toEqual([
      { id: id(2), title: 'Second' },
      { id: id(1), title: 'First' },
    ])
  })
  it('keeps every link, however many there are', () => {
    const storage = fakeStorage()
    for (let n = 0; n < 300; n++) rememberLink(id(n), `Song ${n}`, storage)
    expect(loadLinks(storage)).toHaveLength(300)
  })
  it('moves a link used again to the top instead of listing it twice', () => {
    const storage = fakeStorage()
    rememberLink(id(1), 'First', storage)
    rememberLink(id(2), 'Second', storage)
    expect(rememberLink(id(1), 'First', storage).map((l) => l.id)).toEqual([id(1), id(2)])
  })
  it('forgets only the link that was removed', () => {
    const storage = fakeStorage()
    rememberLink(id(1), 'First', storage)
    rememberLink(id(2), 'Second', storage)
    forgetLink(id(2), storage)
    expect(loadLinks(storage).map((l) => l.id)).toEqual([id(1)])
  })
  it('starts empty when what is stored cannot be read', () => {
    expect(loadLinks(fakeStorage('not json'))).toEqual([])
    expect(loadLinks(fakeStorage('{"id":1}'))).toEqual([])
  })
  it('does not fail when storage is full', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') } }
    expect(rememberLink(id(1), 'First', storage)).toEqual([{ id: id(1), title: 'First' }])
  })
})
