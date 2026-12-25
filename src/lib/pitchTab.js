// Pitch of a guitar playing single notes with nothing behind it. Sharper than
// lib/melody.js on timing and repeated notes, but no use on a full mix. Chords,
// slides and bends are not recognised. Pure maths; runs on the device.

const MIN_HZ = 75 // just under low E
const MAX_HZ = 1400 // just over fret 24 on the high e
const WINDOW = 1024
const HOP = 512
const CLARITY = 0.18 // YIN threshold: lower = stricter
const MIN_FRAMES = 3
// The same note again, but quieter than this share of the first pick, is taken for
// a delay repeat. Worship leads nearly always run delay, so lean that way.
const REPEAT = 0.8

/** Average groups of samples to bring the rate near 22 kHz. */
export function downsample(samples, sampleRate) {
  const factor = Math.max(1, Math.round(sampleRate / 22050))
  if (factor === 1) return { samples, sampleRate }
  const out = new Float32Array(Math.floor(samples.length / factor))
  for (let i = 0; i < out.length; i++) {
    let sum = 0
    for (let k = 0; k < factor; k++) sum += samples[i * factor + k]
    out[i] = sum / factor
  }
  return { samples: out, sampleRate: sampleRate / factor }
}

/** Fundamental in Hz at `start`, or null when unclear (YIN). */
function pitchAt(x, start, sampleRate, diff) {
  const tauMax = diff.length - 1
  const tauMin = Math.max(2, Math.floor(sampleRate / MAX_HZ))
  let running = 0
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0
    for (let i = start; i < start + WINDOW; i++) {
      const d = x[i] - x[i + tau]
      sum += d * d
    }
    running += sum
    diff[tau] = running ? (sum * tau) / running : 1
  }
  for (let tau = tauMin; tau < tauMax; tau++) {
    if (diff[tau] >= CLARITY) continue
    while (tau + 1 < tauMax && diff[tau + 1] < diff[tau]) tau++
    const a = diff[tau - 1], b = diff[tau], c = diff[tau + 1]
    const curve = a - 2 * b + c
    return sampleRate / (tau + (curve ? (a - c) / (2 * curve) : 0))
  }
  return null
}

/** [{ midi, start, end }] in seconds. */
export function detectNotes(input, inputRate) {
  const { samples: x, sampleRate } = downsample(input, inputRate)
  const diff = new Float32Array(Math.ceil(sampleRate / MIN_HZ) + 1)
  const frames = []
  let peak = 0
  for (let s = 0; s + WINDOW + diff.length < x.length; s += HOP) {
    let e = 0
    for (let i = s; i < s + WINDOW; i++) e += x[i] * x[i]
    const rms = Math.sqrt(e / WINDOW)
    if (rms > peak) peak = rms
    frames.push({ s, rms })
  }
  const gate = Math.max(0.003, peak * 0.06)
  const notes = []
  let cur = null
  const close = () => {
    if (cur && cur.count >= MIN_FRAMES) {
      const last = notes[notes.length - 1]
      // A quieter copy soon after is the delay, even if other sound came between.
      if (last?.midi === cur.midi && cur.start - last.end < 0.25 && cur.peak < last.peak * REPEAT) last.end = cur.end
      else notes.push({ midi: cur.midi, start: cur.start, end: cur.end, peak: cur.peak })
    }
    cur = null
  }
  for (const f of frames) {
    const hz = f.rms > gate ? pitchAt(x, f.s, sampleRate, diff) : null
    const midi = hz ? Math.round(69 + 12 * Math.log2(hz / 440)) : null
    const t = f.s / sampleRate
    if (cur && midi === cur.midi) {
      // Same pitch getting clearly louder again = picked again. Well below the
      // first pick it is a delay repeat, which belongs to the note it copies.
      if (f.rms > cur.low * 1.6 && f.rms > cur.peak * REPEAT && cur.count >= MIN_FRAMES) {
        close()
        cur = { midi, start: t, end: t, count: 0, low: f.rms, peak: f.rms, gap: 0 }
      }
      cur.count++
      cur.peak = Math.max(cur.peak, f.rms)
      cur.end = t + HOP / sampleRate
      // A new note's attack still rises for a frame or two: only track decay after it.
      cur.low = cur.count <= 2 ? f.rms : Math.min(cur.low, f.rms)
      cur.gap = 0
    } else if (cur && cur.count >= MIN_FRAMES && cur.gap < 1) {
      cur.gap++ // tolerate one odd frame inside a note
    } else {
      close()
      if (midi != null) cur = { midi, start: t, end: t + HOP / sampleRate, count: 1, low: f.rms, peak: f.rms, gap: 0 }
    }
  }
  close()
  return notes.map(({ midi, start, end }) => ({ midi, start, end }))
}
