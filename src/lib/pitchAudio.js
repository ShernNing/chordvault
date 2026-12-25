// Play a recording in another key without changing its tempo, using nothing but
// the browser. The file is re-rendered once at a different speed, which moves its
// pitch; the player then runs at the opposite speed with "preserve pitch" on,
// which puts the tempo back. Runs on the device.
//
// So the player's clock runs `ratio` times off the song's: song time = player
// time × ratio, and player rate = wanted speed ÷ ratio.

/** Speed change that moves pitch by `semitones`. */
export const pitchRatio = (semitones) => 2 ** (semitones / 12)

/** 16-bit WAV from channel arrays. */
export function encodeWav(channels, sampleRate) {
  const frames = channels[0].length
  const width = channels.length * 2
  const out = new DataView(new ArrayBuffer(44 + frames * width))
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)) }
  text(0, 'RIFF')
  out.setUint32(4, 36 + frames * width, true)
  text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, channels.length, true)
  out.setUint32(24, sampleRate, true)
  out.setUint32(28, sampleRate * width, true)
  out.setUint16(32, width, true)
  out.setUint16(34, 16, true)
  text(36, 'data')
  out.setUint32(40, frames * width, true)
  const pcm = new Int16Array(out.buffer, 44)
  channels.forEach((data, c) => {
    for (let i = 0; i < frames; i++) {
      pcm[i * channels.length + c] = Math.max(-1, Math.min(1, data[i])) * 32767
    }
  })
  return new Blob([out.buffer], { type: 'audio/wav' })
}

/** The recording moved by `semitones`, to be played at speed ÷ pitchRatio. */
export async function shiftRecording(blob, semitones) {
  const Ctx = window.AudioContext || window.webkitAudioContext
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext
  const ctx = new Ctx()
  let source
  try {
    source = await ctx.decodeAudioData(await blob.arrayBuffer())
  } finally {
    ctx.close?.()
  }
  const ratio = pitchRatio(semitones)
  const channels = Math.min(2, source.numberOfChannels)
  const offline = new Offline(channels, Math.ceil(source.length / ratio), source.sampleRate)
  const node = offline.createBufferSource()
  node.buffer = source
  node.playbackRate.value = ratio
  node.connect(offline.destination)
  node.start()
  const done = await offline.startRendering()
  return encodeWav(Array.from({ length: channels }, (_, c) => done.getChannelData(c)), done.sampleRate)
}
