import { describe, it, expect, vi } from 'vitest'
import { keepAudio, saveRecent, trimRecent, upgradeStores } from './practice'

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

  it('makes room when storage is full, then gives up', async () => {
    const full = Object.assign(new Error(), { name: 'QuotaExceededError' })
    const kept = [{ id: 'newer', at: 2 }, { id: 'old', at: 1 }]
    const store = {
      list: async () => [...kept],
      put: vi.fn().mockRejectedValueOnce(full).mockResolvedValue(),
      remove: vi.fn(async (id) => { kept.splice(kept.findIndex((r) => r.id === id), 1) }),
    }
    await saveRecent({ id: 'new', at: 3 }, store)
    expect(store.remove.mock.calls).toEqual([['old']])
    const packed = { list: async () => [], put: async () => { throw full }, remove: vi.fn() }
    await expect(saveRecent({ id: 'new', at: 3 }, packed)).rejects.toBe(full)
  })

  it('never throws away the recording being saved to make room for itself', async () => {
    const full = Object.assign(new Error(), { name: 'QuotaExceededError' })
    const store = { list: async () => [{ id: 'me', at: 1 }], put: async () => { throw full }, remove: vi.fn() }
    await expect(saveRecent({ id: 'me', at: 1 }, store)).rejects.toBe(full)
    expect(store.remove).not.toHaveBeenCalled()
  })
})
