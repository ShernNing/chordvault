import { describe, it, expect, vi } from 'vitest'
import { createRecordingEngine } from './recordingEngine'

// Behaves like an <audio> element: a new file pauses it, rewinds it, and
// reports its length a moment later.
class FakeMedia extends EventTarget {
  paused = true
  currentTime = 0
  playbackRate = 1
  volume = 1
  duration = NaN
  #src = ''
  lengths = new Map()
  get src() { return this.#src }
  set src(url) {
    this.#src = url
    this.paused = true
    this.currentTime = 0
    this.duration = NaN
    this.playbackRate = 1
    queueMicrotask(() => {
      if (this.#src !== url) return
      this.duration = 60
      this.dispatchEvent(new Event(this.broken ? 'error' : 'loadedmetadata'))
    })
  }
  async play() { this.paused = false; this.dispatchEvent(new Event('play')) }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')) }
  removeAttribute() { this.#src = '' }
}

const song = new Blob(['song'])

/** An engine whose key changes finish only when the test says so. */
async function setup({ load = true } = {}) {
  const media = new FakeMedia()
  const waiting = {}
  const shift = vi.fn((_blob, n) => new Promise((resolve, reject) => {
    waiting[n] = { done: () => resolve(new Blob([`moved ${n}`])), fail: () => reject(new Error('no memory')) }
  }))
  const engine = createRecordingEngine({ media, shift })
  if (load) await engine.load(song)
  const heard = async () => (await fetch(media.src)).text()
  return { engine, media, shift, waiting, heard }
}

describe('playing a recording in another key', () => {
  it('loads only the last of several fast key taps, without working out the ones between', async () => {
    const { engine, shift, waiting, heard } = await setup()
    const first = engine.setSemitones(1)
    await vi.waitFor(() => expect(waiting[1]).toBeTruthy())
    const taps = [first, engine.setSemitones(2), engine.setSemitones(3)]
    // Each one holds the whole song in memory, so never two at once.
    expect(shift).toHaveBeenCalledTimes(1)
    waiting[1].done()
    await vi.waitFor(() => expect(waiting[3]).toBeTruthy())
    waiting[3].done()
    expect(await Promise.all(taps)).toEqual([false, false, true])
    expect(shift.mock.calls.map(([, n]) => n)).toEqual([1, 3])
    expect(await heard()).toBe('moved 3')
  })

  it('switches between the original and the new key without working it out again', async () => {
    const { engine, shift, waiting, heard } = await setup()
    const change = engine.setSemitones(4)
    await vi.waitFor(() => waiting[4].done())
    await change
    await engine.setSemitones(0)
    expect(await heard()).toBe('song')
    await engine.setSemitones(4)
    expect(await heard()).toBe('moved 4')
    expect(shift).toHaveBeenCalledTimes(1)
  })

  it('carries on after a key change that failed', async () => {
    const { engine, waiting, heard } = await setup()
    const bad = engine.setSemitones(5)
    await vi.waitFor(() => waiting[5].fail())
    await expect(bad).rejects.toThrow('no memory')
    expect(engine.playing).toBe(false)
    const good = engine.setSemitones(2)
    await vi.waitFor(() => waiting[2].done())
    expect(await good).toBe(true)
    expect(await heard()).toBe('moved 2')
  })

  it('keeps its place and tempo when the key changes', async () => {
    const { engine, media, waiting } = await setup()
    engine.seek(30)
    await engine.play()
    const change = engine.setSemitones(12)
    await vi.waitFor(() => waiting[12].done())
    await change
    expect(media.currentTime).toBe(15)
    expect(engine.time).toBe(30)
    expect(media.playbackRate).toBe(0.5)
    expect(media.preservesPitch).toBe(true)
    expect(media.paused).toBe(false)
  })

  it('keeps the chosen speed when the key changes', async () => {
    const { engine, media, waiting } = await setup()
    engine.setSpeed(0.8)
    const change = engine.setSemitones(-12)
    await vi.waitFor(() => waiting[-12].done())
    await change
    expect(media.playbackRate).toBe(1.6)
  })

  it('stays paused when it was paused', async () => {
    const { engine, media, waiting } = await setup()
    const change = engine.setSemitones(2)
    await vi.waitFor(() => waiting[2].done())
    await change
    expect(media.paused).toBe(true)
  })

  it('stays in the old key when a change fails', async () => {
    const { engine, media, waiting, heard } = await setup()
    await engine.play()
    const change = engine.setSemitones(5)
    await vi.waitFor(() => waiting[5].fail())
    await expect(change).rejects.toThrow('no memory')
    expect(await heard()).toBe('song')
    expect(media.paused).toBe(false)
  })

  it('drops a key change meant for the previous recording', async () => {
    const { engine, waiting, heard } = await setup()
    const late = engine.setSemitones(3)
    await vi.waitFor(() => expect(waiting[3]).toBeTruthy())
    await engine.load(new Blob(['another song']))
    await vi.waitFor(() => waiting[3].done())
    expect(await late).toBe(false)
    expect(await heard()).toBe('another song')
  })

  it('reports a file the browser cannot read', async () => {
    const { engine, media } = await setup({ load: false })
    media.broken = true
    await expect(engine.load(song)).rejects.toThrow()
  })

  it('stops showing as playing when the sound breaks off, and loading again brings it back', async () => {
    const { engine, media } = await setup()
    await engine.play()
    media.dispatchEvent(new Event('error'))
    expect(engine.playing).toBe(false)
    await engine.load(song)
    await engine.play()
    expect(engine.playing).toBe(true)
  })

  it('starts playing the new key once it is ready, from the same place', async () => {
    const { engine, media, waiting, heard } = await setup()
    engine.seek(20)
    engine.playIn(4)
    const change = engine.setSemitones(4)
    await vi.waitFor(() => expect(waiting[4]).toBeTruthy())
    expect(media.paused).toBe(true) // not the old key in the meantime
    waiting[4].done()
    await change
    expect(await heard()).toBe('moved 4')
    expect([engine.playing, media.paused]).toEqual([true, false])
    expect(engine.time).toBeCloseTo(20)
  })

  it('plays straight away when that key is already loaded', async () => {
    const { engine } = await setup()
    engine.playIn(0)
    expect(engine.playing).toBe(true)
  })

  it('plays the original when tapped back to before the new key was ready', async () => {
    const { engine, waiting, heard } = await setup()
    engine.playIn(2)
    engine.setSemitones(2)
    await vi.waitFor(() => expect(waiting[2]).toBeTruthy())
    engine.playIn(0)
    await engine.setSemitones(0)
    expect(engine.playing).toBe(true)
    expect(await heard()).toBe('song')
  })

  it('stays quiet if paused while the new key is being worked out', async () => {
    const { engine, waiting } = await setup()
    await engine.play()
    engine.playIn(3)
    const change = engine.setSemitones(3)
    await vi.waitFor(() => expect(waiting[3]).toBeTruthy())
    engine.pause()
    waiting[3].done()
    await change
    expect(engine.playing).toBe(false)
  })
})

describe('volume', () => {
  it('stays where it was set when the key changes', async () => {
    const { engine, media, waiting } = await setup()
    engine.setVolume(0.3)
    const change = engine.setSemitones(2)
    await vi.waitFor(() => waiting[2].done())
    await change
    expect(media.volume).toBe(0.3)
  })
  it('knows whether this device lets a page set it, without changing it', () => {
    const media = new FakeMedia()
    expect(createRecordingEngine({ media }).canSetVolume).toBe(true)
    expect(media.volume).toBe(1)
    // iPhones and iPads ignore it: only the side buttons work.
    const fixed = Object.defineProperty(new FakeMedia(), 'volume', { get: () => 1, set: () => {} })
    expect(createRecordingEngine({ media: fixed }).canSetVolume).toBe(false)
  })
})
