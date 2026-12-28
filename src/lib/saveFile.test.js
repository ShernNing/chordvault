import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveFile } from './saveFile'

/** A page that notes what each link would download when clicked. */
function fakePage() {
  const saved = []
  return {
    saved,
    createElement: () => ({
      click() {
        saved.push({ name: this.download, url: this.href })
      },
    }),
  }
}

describe('saveFile', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('downloads the file itself under its own name', async () => {
    const page = fakePage()
    saveFile(new Blob(['sound']), 'Goodness of God.m4a', page)
    expect(page.saved).toHaveLength(1)
    expect(page.saved[0].name).toBe('Goodness of God.m4a')
    expect(await (await fetch(page.saved[0].url)).text()).toBe('sound')
  })

  it('replaces characters that Android and Windows refuse in a file name', () => {
    const page = fakePage()
    saveFile(new Blob(['x']), 'Who? "Live" | A/B: 1.m4a', page)
    expect(page.saved[0].name).toBe('Who_ _Live_ _ A_B_ 1.m4a')
  })

  it('keeps the file reachable while a slow download starts, then lets it go', () => {
    vi.useFakeTimers()
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const page = fakePage()
    saveFile(new Blob(['x']), 'a.m4a', page)
    vi.advanceTimersByTime(1000)
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(revoke).toHaveBeenCalledWith(page.saved[0].url)
  })
})
