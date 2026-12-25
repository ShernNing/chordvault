// From audio to a lead line in the song's key.
//
//   hear    → notes, from a guitar on its own or from inside a full recording
//   key     → what key the recording is in, best guess first
//   place   → moved to the song's key and fingered so it plays well
//
// The key is never decided silently. Many lines fit two or three keys (a
// pentatonic line fits three), so callers show the guess, the runners-up and let
// people listen.
import { detectNotes, downsample } from './pitchTab'
import { MELODY_RATE, chromaOf, leadFrom, spectra, tuningOf } from './melody'
import { fingerLine } from './voicings/fingering'
import { pitchClassIndex } from './voicings/transpose'
import { transposeKey } from './transposition'

export const MAX_LINE_SECONDS = 40
const KEY_SECONDS = 60 // how much of the recording to judge the key from

const isMinor = (key) => /m$/.test(String(key || ''))
const mod12 = (n) => ((n % 12) + 12) % 12

// How strongly each step of a major key tends to be heard, home note first. Notes
// outside the key count against it.
const MAJOR = [1, -0.9, 0.55, -0.9, 0.72, 0.42, -0.8, 0.82, -0.9, 0.55, -0.5, 0.35]
// The same seven notes with home on the 6th: a minor key.
const MINOR = [0.75, -0.9, 0.5, -0.9, 0.78, 0.5, -0.8, 0.6, -0.6, 1, -0.5, 0.35]

/**
 * Keys that fit twelve weights (C first), best first: [{ key, fit }], fit 0 to 1.
 * Named like `songKey`: minor for a minor song, since Em and G share their notes
 * and the line moves by the same amount either way. A near-tie goes to the song's
 * own key.
 */
export function rankKeys(weights, songKey = null) {
  const total = weights.reduce((a, b) => a + b, 0)
  if (!total) return []
  const minor = isMinor(songKey)
  const profile = minor ? MINOR : MAJOR
  const home = pitchClassIndex(songKey)
  const scored = Array.from({ length: 12 }, (_, root) => {
    let score = 0
    weights.forEach((w, pc) => { score += (w / total) * profile[mod12(pc - root)] })
    const tonic = mod12(root + (minor ? 9 : 0))
    return { tonic, score: score + (tonic === home ? 0.03 : 0) }
  }).sort((a, b) => b.score - a.score)
  const best = scored[0].score
  return scored.map(({ tonic, score }) => ({
    key: transposeKey(minor ? 'Cm' : 'C', tonic),
    fit: best > 0 ? Math.max(0, score / best) : 0,
  }))
}

/** Weights from the line alone: long notes and the last note count for more. */
export function lineWeights(notes) {
  const w = new Array(12).fill(0)
  notes.forEach((n, i) => {
    const long = Math.min(2, Math.max(0.1, n.end - n.start))
    w[mod12(n.midi)] += long * (i === notes.length - 1 ? 2 : i === 0 ? 1.3 : 1)
  })
  return w
}

/** Semitones from one key to another by the shortest way (-5 to 6). */
export function keyMove(from, to) {
  const a = pitchClassIndex(from), b = pitchClassIndex(to)
  if (a == null || b == null) return 0
  // A minor key and its relative major hold the same notes, so mixing them must
  // not move the line by a third.
  const rel = (pc, key) => (isMinor(key) ? mod12(pc + 3) : pc)
  const d = mod12(rel(b, to) - rel(a, from))
  return d > 6 ? d - 12 : d
}

/**
 * Listen to `samples` (mono). `from`/`to` are seconds. The key is judged from the
 * recording around the line, not just the line, when there is a band to hear.
 * → { notes: [{ midi, start, end }], keys: [{ key, fit }], solo, clear }
 */
export async function hearLine(input, inputRate, { from = 0, to = null, songKey = null, onProgress = null } = {}) {
  const { samples, sampleRate } = toMelodyRate(input, inputRate)
  const at = (sec) => Math.max(0, Math.min(samples.length, Math.round(sec * sampleRate)))
  const end = to == null ? samples.length / sampleRate : to
  const clip = samples.subarray(at(from), at(Math.min(end, from + MAX_LINE_SECONDS)))

  // A guitar on its own: the single-note detector is sharper on timing and repeats.
  const alone = detectNotes(clip, sampleRate)
  const loud = loudSeconds(clip, sampleRate)
  const heard = alone.reduce((t, n) => t + n.end - n.start, 0)
  if (loud > 0.2 && heard / loud > 0.75) {
    onProgress?.(1)
    const notes = withoutStrays(alone)
    return { notes, keys: rankKeys(lineWeights(notes), songKey), solo: true, clear: 1 }
  }

  const frames = await spectra(clip, (p) => onProgress?.(p * 0.7))
  const tuning = tuningOf(frames)
  const lead = leadFrom(frames, tuning)
  const notes = withoutStrays(lead.notes)
  const spare = (KEY_SECONDS - clip.length / sampleRate) / 2
  const around = spare > 2 && samples.length > clip.length
    ? await spectra(samples.subarray(at(from - spare), at(end + spare)), (p) => onProgress?.(0.7 + p * 0.3))
    : frames
  const chroma = chromaOf(around, tuning)
  onProgress?.(1)
  return { notes, keys: rankKeys(withoutFloor(chroma), songKey), solo: false, clear: lead.clear }
}

/** Drop lone notes more than an octave from everything near them: mishearings. */
export function withoutStrays(notes) {
  return notes.filter((n, i) => {
    const near = notes.slice(Math.max(0, i - 3), i + 4).filter((m) => m !== n)
    return near.length < 3 || near.some((m) => Math.abs(m.midi - n.midi) <= 12)
  })
}

/** Likely keys of a whole recording, best first, judged from a minute in its middle. */
export async function keysOfRecording(input, inputRate, songKey = null) {
  const { samples, sampleRate } = toMelodyRate(input, inputRate)
  const want = Math.min(samples.length, KEY_SECONDS * sampleRate)
  const start = Math.floor((samples.length - want) / 2)
  const frames = await spectra(samples.subarray(start, start + want))
  return rankKeys(withoutFloor(chromaOf(frames, tuningOf(frames))), songKey)
}

// Reverb and drums put a little of everything in the mix; judge what stands out.
const withoutFloor = (w) => {
  const floor = [...w].sort((a, b) => a - b)[2]
  return w.map((v) => Math.max(0, v - floor))
}

function toMelodyRate(input, rate) {
  const down = downsample(input, rate)
  if (Math.abs(down.sampleRate - MELODY_RATE) < 1) return down
  // 48 kHz halves to 24 kHz: resample the rest of the way.
  const step = down.sampleRate / MELODY_RATE
  const out = new Float32Array(Math.floor((down.samples.length - 1) / step))
  for (let i = 0; i < out.length; i++) {
    const x = i * step, k = Math.floor(x), f = x - k
    out[i] = down.samples[k] * (1 - f) + down.samples[k + 1] * f
  }
  return { samples: out, sampleRate: MELODY_RATE }
}

function loudSeconds(x, rate) {
  const size = 512
  const levels = []
  for (let s = 0; s + size <= x.length; s += size) {
    let e = 0
    for (let i = s; i < s + size; i++) e += x[i] * x[i]
    levels.push(Math.sqrt(e / size))
  }
  const peak = levels.reduce((a, b) => Math.max(a, b), 0)
  return (levels.filter((l) => l > Math.max(0.003, peak * 0.1)).length * size) / rate
}

/**
 * Heard notes → a lick in the song's key: { notes, times, moved }. `octave` nudges
 * the whole line up or down (in octaves).
 */
export function placeLine(heard, { from = null, to = null, octave = 0 } = {}) {
  const moved = from && to ? keyMove(from, to) : 0
  if (!heard.length) return { notes: [], times: [], moved }
  const t0 = heard[0].start
  const round = (v) => Math.round(v * 100) / 100
  const times = heard.map((n) => [round(n.start - t0), round(n.end - n.start)])
  const notes = fingerLine(heard.map((n) => ({ midi: n.midi + moved })), { times, octave: octave * 12 })
  return { notes, times, moved }
}

/** Audio Blob/File → mono samples for the whole recording. */
export async function decodeAudio(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext
  const ctx = new Ctx()
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer())
    const samples = new Float32Array(buf.length)
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const data = buf.getChannelData(ch)
      for (let i = 0; i < data.length; i++) samples[i] += data[i] / buf.numberOfChannels
    }
    return { samples, sampleRate: buf.sampleRate, seconds: buf.duration }
  } finally {
    ctx.close?.()
  }
}
