// Recording → draft lick. Single notes only (one string at a time, no backing):
// chords, slides and bends are not recognised, so the result is always opened in
// the editor to check. Pure maths; runs on the device.
import { positionsForMidi } from './voicings/lickTranspose'

const MIN_HZ = 75 // just under low E
const MAX_HZ = 1400 // just over fret 24 on the high e
const WINDOW = 1024
const HOP = 512
const CLARITY = 0.18 // YIN threshold: lower = stricter
const MIN_FRAMES = 3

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
    if (cur && cur.count >= MIN_FRAMES) notes.push({ midi: cur.midi, start: cur.start, end: cur.end })
    cur = null
  }
  for (const f of frames) {
    const hz = f.rms > gate ? pitchAt(x, f.s, sampleRate, diff) : null
    const midi = hz ? Math.round(69 + 12 * Math.log2(hz / 440)) : null
    const t = f.s / sampleRate
    if (cur && midi === cur.midi) {
      // Same pitch getting clearly louder again = picked again.
      if (f.rms > cur.low * 1.6 && cur.count >= MIN_FRAMES) {
        close()
        cur = { midi, start: t, end: t, count: 0, low: f.rms, gap: 0 }
      }
      cur.count++
      cur.end = t + HOP / sampleRate
      // A new note's attack still rises for a frame or two: only track decay after it.
      cur.low = cur.count <= 2 ? f.rms : Math.min(cur.low, f.rms)
      cur.gap = 0
    } else if (cur && cur.count >= MIN_FRAMES && cur.gap < 1) {
      cur.gap++ // tolerate one odd frame inside a note
    } else {
      close()
      if (midi != null) cur = { midi, start: t, end: t + HOP / sampleRate, count: 1, low: f.rms, gap: 0 }
    }
  }
  close()
  return notes
}

// Fingering: the hand sits at a fret and covers it plus three above. Any note
// under the hand is nearly free; moving the hand is what costs. (Costing note to
// note instead lets a line creep up one string in small steps.)
const HAND_SPAN = 3
const START_FRET = 5
const HANDS = Array.from({ length: 21 }, (_, i) => i + 1)

/** Pitches → playable [{ string, fret }], staying in one area of the neck. */
export function midisToLick(midis) {
  const layers = midis.map((m) => positionsForMidi(m)).filter((l) => l.length)
  let paths = HANDS.map((hand) => ({ hand, cost: Math.abs(hand - START_FRET) * 0.5, notes: [] }))
  for (const layer of layers) {
    paths = HANDS.map((hand) => {
      let best = null
      for (const q of paths) {
        const last = q.notes[q.notes.length - 1]
        const shift = Math.abs(q.hand - hand)
        for (const p of layer) {
          const under = p.fret >= hand && p.fret <= hand + HAND_SPAN
          if (!under && p.fret !== 0) continue
          const cost = q.cost + (shift ? 1 + shift : 0) + (under ? 0 : 1) +
            (last ? Math.abs(last.string - p.string) * 0.1 : 0)
          if (!best || cost < best.cost) best = { hand, cost, notes: [...q.notes, p] }
        }
      }
      return best || { hand, cost: Infinity, notes: [] }
    }).filter((p) => p.cost < Infinity)
  }
  return paths.reduce((a, b) => (b.cost < a.cost ? b : a)).notes
}

/** Decode an audio Blob/File to mono samples (at most `maxSeconds`). */
export async function decodeMono(blob, maxSeconds = 20) {
  const Ctx = window.AudioContext || window.webkitAudioContext
  const ctx = new Ctx()
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer())
    const len = Math.min(buf.length, Math.floor(maxSeconds * buf.sampleRate))
    const out = new Float32Array(len)
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const data = buf.getChannelData(ch)
      for (let i = 0; i < len; i++) out[i] += data[i] / buf.numberOfChannels
    }
    return { samples: out, sampleRate: buf.sampleRate }
  } finally {
    ctx.close?.()
  }
}
