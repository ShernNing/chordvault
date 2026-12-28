import { describe, expect, it } from 'vitest'
import { heardVolume, toggleMute } from './volume'

describe('muting', () => {
  it('goes silent and comes back at the same level', () => {
    const muted = toggleMute({ level: 0.4, muted: false })
    expect(heardVolume(muted)).toBe(0)
    expect(heardVolume(toggleMute(muted))).toBe(0.4)
  })
  it('comes back at full volume when the slider was all the way down', () => {
    expect(heardVolume(toggleMute({ level: 0, muted: false }))).toBe(1)
  })
  it('plays at full volume when what was stored makes no sense', () => {
    for (const bad of [null, {}, { level: 'loud' }, { level: 7 }, { level: -1 }]) expect(heardVolume(bad)).toBe(1)
  })
})
