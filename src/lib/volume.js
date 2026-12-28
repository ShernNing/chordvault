// How loud recordings play on this device: { level: 0 to 1, muted }.
export const FULL_VOLUME = { level: 1, muted: false }

/** What to play at. Full volume when what was stored makes no sense. */
export function heardVolume(volume) {
  if (volume?.muted) return 0
  return volume?.level >= 0 && volume.level <= 1 ? volume.level : 1
}

/** Silence it, or bring back the level it had. */
export const toggleMute = (volume) =>
  heardVolume(volume) > 0
    ? { level: heardVolume(volume), muted: true }
    : { level: volume.level || 1, muted: false }
