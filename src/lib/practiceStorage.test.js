import { afterEach, describe, it, expect, vi } from 'vitest'
import { keepAudio, savePracticeAudio, saveRecent, trimRecent, upgradeStores } from './practice'

afterEach(() => vi.unstubAllGlobals())

describe('recordings kept on this device', () => {
  it('keeps the audio store when upgrading', () => {
    const made = []
    upgradeStores({
      objectStoreNames: { contains: (n) => n === 'audio' },
      createObjectStore: (n) => made.push(n),
    })
    expect(made).toEqual(['recent'])
  })

  it("asks before replacing a song's audio", async () => {
    const save = vi.fn()
    const args = { load: async () => ({ name: 'old' }), save }
    expect(await keepAudio('s1', 'new', { ...args, confirm: async () => false })).toBe(false)
    expect(save).not.toHaveBeenCalled()
    expect(await keepAudio('s1', 'new', { ...args, confirm: async () => true })).toBe(true)
    expect(save).toHaveBeenCalledWith('s1', 'new')
  })

  it('does not ask when the song has no audio', async () => {
    const confirm = vi.fn()
    const save = vi.fn()
    await keepAudio('s1', 'new', { load: async () => undefined, save, confirm })
    expect(confirm).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledWith('s1', 'new')
  })

  it('drops the oldest recents past the limit', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, at: i }))
    expect(trimRecent(items).sort()).toEqual(['r0', 'r1'])
    expect(trimRecent(items.slice(0, 10))).toEqual([])
  })

  // Like the browser: what a failed save removed comes back.
  const device = (kept, room) => ({
    list: async () => [...kept],
    replace: vi.fn(async (item, drop) => {
      const left = kept.filter((r) => !drop.includes(r.id) && r.id !== item.id)
      if (left.length + 1 > room) throw Object.assign(new Error(), { name: 'QuotaExceededError' })
      kept.splice(0, kept.length, ...left, item)
    }),
  })

  it('makes room by dropping the oldest when storage is full', async () => {
    const kept = [{ id: 'newer', at: 2 }, { id: 'old', at: 1 }]
    await saveRecent({ id: 'new', at: 3 }, device(kept, 2))
    expect(kept.map((r) => r.id)).toEqual(['newer', 'new'])
  })

  it('keeps ten', async () => {
    const kept = Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, at: i }))
    await saveRecent({ id: 'new', at: 99 }, device(kept, 99))
    expect(kept.length).toBe(10)
    expect(kept.some((r) => r.id === 'r0')).toBe(false)
  })

  it('loses nothing when a recording can never fit', async () => {
    const kept = [{ id: 'newer', at: 2 }, { id: 'old', at: 1 }]
    await expect(saveRecent({ id: 'huge', at: 3 }, device(kept, 0))).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(kept.map((r) => r.id)).toEqual(['newer', 'old'])
  })

  it('says storage is full the way Safari reports it', async () => {
    // Safari knows the reason only once the transaction has been undone.
    const tx = { error: null, objectStore: () => ({ put: () => ({}) }) }
    const db = { transaction: () => tx, close: () => {} }
    vi.stubGlobal('indexedDB', {
      open: () => {
        const open = { result: db }
        queueMicrotask(() => {
          open.onsuccess()
          tx.onerror?.()
          tx.error = Object.assign(new Error(), { name: 'QuotaExceededError' })
          tx.onabort()
        })
        return open
      },
    })
    await expect(savePracticeAudio('s1', new File(['x'], 'x.mp3'))).rejects.toMatchObject({ name: 'QuotaExceededError' })
  })
})
