// Pick the lead line out of a full recording: the loudest moving tune on top of
// bass, pads and rhythm. Runs on the device with no model to download.
//
//   1. Spectrum, 43 times a second.
//   2. Take away what has been sounding steadily for a couple of seconds. Pads and
//      held chords mostly vanish; picked notes stay.
//   3. Score every note from G3 to E6 by how well its overtones line up.
//   4. Follow the best-scoring tune through time, preferring to stay put over
//      jumping about, with silence as an option.
//   5. Drop delay repeats and blips.
//
// It hears one note at a time, so the result is a draft to check by ear.

const SIZE = 4096
const HOP = 512
export const MELODY_RATE = 22050
const TOP_HZ = 5200
const LOW = 55 // G3
const HIGH = 88 // E6
const NOTES = HIGH - LOW + 1
const HARMONICS = 8
const FRAME_SEC = HOP / MELODY_RATE

const hzOf = (midi) => 440 * 2 ** ((midi - 69) / 12)

// In-place radix-2 FFT.
const COS = new Float32Array(SIZE / 2)
const SIN = new Float32Array(SIZE / 2)
const WINDOW = new Float32Array(SIZE)
for (let i = 0; i < SIZE / 2; i++) {
  COS[i] = Math.cos((2 * Math.PI * i) / SIZE)
  SIN[i] = Math.sin((2 * Math.PI * i) / SIZE)
}
for (let i = 0; i < SIZE; i++) WINDOW[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE)

function fft(re, im) {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const r = re[i]; re[i] = re[j]; re[j] = r
      const m = im[i]; im[i] = im[j]; im[j] = m
    }
  }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1
    const step = SIZE / len
    for (let i = 0; i < SIZE; i += len) {
      for (let k = 0; k < half; k++) {
        const c = COS[k * step], s = SIN[k * step]
        const a = i + k, b = a + half
        const r = re[b] * c + im[b] * s
        const m = im[b] * c - re[b] * s
        re[b] = re[a] - r; im[b] = im[a] - m
        re[a] += r; im[a] += m
      }
    }
  }
}

const pause = () => new Promise((r) => setTimeout(r, 0))

/** Magnitude spectra, one Float32Array per frame. Yields so the page stays alive. */
export async function spectra(x, onProgress) {
  const bins = Math.ceil((TOP_HZ * SIZE) / MELODY_RATE)
  const count = Math.max(0, Math.floor((x.length - 1) / HOP))
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE)
  const out = []
  for (let f = 0; f < count; f++) {
    const start = f * HOP - SIZE / 2
    for (let i = 0; i < SIZE; i++) re[i] = (x[start + i] || 0) * WINDOW[i]
    im.fill(0)
    fft(re, im)
    const mag = new Float32Array(bins)
    for (let b = 1; b < bins; b++) mag[b] = Math.hypot(re[b], im[b])
    out.push(mag)
    if (f % 64 === 63) {
      onProgress?.(f / count)
      await pause()
    }
  }
  return out
}

/** How far off concert pitch the recording is, in semitones (-0.5 to 0.5). */
export function tuningOf(frames) {
  let sx = 0, sy = 0
  for (let f = 0; f < frames.length; f += 4) {
    const m = frames[f]
    for (let b = 30; b < Math.min(m.length - 1, 400); b++) {
      if (m[b] <= m[b - 1] || m[b] <= m[b + 1] || !m[b]) continue
      const d = m[b - 1] - 2 * m[b] + m[b + 1]
      const at = b + (d ? (0.5 * (m[b - 1] - m[b + 1])) / d : 0)
      const midi = 69 + 12 * Math.log2((at * MELODY_RATE) / SIZE / 440)
      const angle = 2 * Math.PI * (midi - Math.round(midi))
      sx += Math.cos(angle) * m[b]
      sy += Math.sin(angle) * m[b]
    }
  }
  return sx || sy ? Math.atan2(sy, sx) / (2 * Math.PI) : 0
}

/** Loudness of each of the 12 note names across the frames (C first). */
export function chromaOf(frames, tuning = 0) {
  const out = new Array(12).fill(0)
  for (const m of frames) {
    for (let b = 16; b < Math.min(m.length - 1, 380); b++) {
      if (m[b] <= m[b - 1] || m[b] <= m[b + 1]) continue
      const midi = 69 + 12 * Math.log2((b * MELODY_RATE) / SIZE / 440) - tuning
      out[((Math.round(midi) % 12) + 12) % 12] += Math.sqrt(m[b])
    }
  }
  return out
}

/** Remove what sounds steadily: per bin, the median of about two seconds around it. */
function withoutPads(frames) {
  const step = 6
  const reach = 8 // samples each side: 8 × 6 frames ≈ 1.1 s
  const bins = frames[0].length
  const marks = []
  for (let f = 0; f < frames.length; f += step) marks.push(f)
  const beds = marks.map(() => new Float32Array(bins))
  const pool = []
  for (let b = 0; b < bins; b++) {
    for (let k = 0; k < marks.length; k++) {
      pool.length = 0
      for (let j = Math.max(0, k - reach); j <= Math.min(marks.length - 1, k + reach); j++) pool.push(frames[marks[j]][b])
      pool.sort((p, q) => p - q)
      beds[k][b] = pool[pool.length >> 1]
    }
  }
  return frames.map((m, f) => {
    const bed = beds[Math.min(beds.length - 1, Math.round(f / step))]
    const out = new Float32Array(bins)
    for (let b = 1; b < bins - 1; b++) {
      // Only peaks: the skirts of a loud note are not notes.
      if (m[b] > m[b - 1] && m[b] >= m[b + 1]) out[b] = Math.max(0, m[b] - 0.9 * bed[b])
    }
    return out
  })
}

function salience(frames, tuning) {
  const slots = Array.from({ length: NOTES }, (_, n) => {
    const f0 = hzOf(LOW + n + tuning)
    return Array.from({ length: HARMONICS }, (_, h) => {
      const bin = (f0 * (h + 1) * SIZE) / MELODY_RATE
      const wide = Math.max(1, bin * 0.022) // a bit over a third of a semitone
      return [Math.max(1, Math.round(bin - wide)), Math.round(bin + wide), 0.82 ** h]
    })
  })
  return frames.map((m) => {
    const s = new Float32Array(NOTES)
    for (let n = 0; n < NOTES; n++) {
      let sum = 0, first = 0
      for (let h = 0; h < HARMONICS; h++) {
        const [lo, hi, w] = slots[n][h]
        let peak = 0
        for (let b = lo; b <= hi && b < m.length; b++) if (m[b] > peak) peak = m[b]
        const v = Math.sqrt(peak)
        if (h < 2) first = Math.max(first, v)
        sum += w * v
      }
      // Overtones with no fundamental are some other note's, usually the octave.
      const base = slots[n][0]
      let f0 = 0
      for (let b = base[0]; b <= base[1] && b < m.length; b++) if (m[b] > f0) f0 = m[b]
      s[n] = sum * (0.35 + 0.65 * Math.min(1, (2.2 * Math.sqrt(f0)) / (first || 1))) * (1 + 0.006 * n)
    }
    return s
  })
}

const percentile = (values, p) => {
  const v = [...values].sort((a, b) => a - b)
  return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : 0
}

/** Best path through the notes; -1 is silence. */
function follow(sal) {
  const tops = sal.map((s) => Math.max(...s))
  const loud = percentile(tops, 0.85)
  if (!loud) return { path: sal.map(() => -1), loud }
  const quiet = 0.42 // silence scores this much of a loud note
  const CHANGE = 0.9
  let score = new Float64Array(NOTES + 1)
  const back = []
  for (const s of sal) {
    let best = 0
    for (let i = 1; i <= NOTES; i++) if (score[i] > score[best]) best = i
    const next = new Float64Array(NOTES + 1)
    const from = new Int16Array(NOTES + 1)
    for (let i = 0; i <= NOTES; i++) {
      const gain = i === NOTES ? quiet : Math.min(1.3, s[i] / loud)
      const jump = i === NOTES || best === NOTES ? CHANGE * 0.5 : CHANGE + 0.02 * Math.abs(i - best)
      const stay = score[i] >= score[best] - jump
      next[i] = (stay ? score[i] : score[best] - jump) + gain
      from[i] = stay ? i : best
    }
    score = next
    back.push(from)
  }
  let at = 0
  for (let i = 1; i <= NOTES; i++) if (score[i] > score[at]) at = i
  const path = new Array(sal.length)
  for (let f = sal.length - 1; f >= 0; f--) {
    path[f] = at === NOTES ? -1 : at
    at = back[f][at]
  }
  return { path, loud }
}

// A delay repeat is quieter than the note it copies; picking again is about as
// loud. (Levels here are square roots, so 0.82 is roughly two thirds as loud.)
const REPEAT = 0.82

/** Path → notes with a level, splitting where the same note is picked again. */
function toNotes(path, sal) {
  const notes = []
  let cur = null
  const close = () => {
    if (cur && cur.end - cur.start >= 4) notes.push(cur)
    cur = null
  }
  path.forEach((n, f) => {
    const v = n < 0 ? 0 : sal[f][n]
    if (cur && n === cur.n) {
      const again = f - cur.start > 6 && v > cur.low * 1.35 && v > cur.level * REPEAT
      if (again) {
        close()
        cur = { n, start: f, end: f, level: v, low: v }
      }
      cur.level = Math.max(cur.level, v)
      // The attack takes a few frames to arrive; watch for a dip only after it.
      cur.low = f - cur.start < 6 ? cur.level : Math.min(cur.low, v)
      cur.end = f + 1
    } else {
      close()
      if (n >= 0) cur = { n, start: f, end: f + 1, level: v, low: v }
    }
  })
  close()
  return notes
}

/** Drop quiet copies of a note heard within the last second or so (delay repeats). */
function withoutEchoes(notes) {
  const kept = []
  for (const n of notes) {
    const source = kept.findLast((k) => k.n === n.n && n.start - k.start < 1.3 / FRAME_SEC)
    if (source && n.level < source.level * REPEAT) continue
    kept.push(n)
  }
  return kept
}

/**
 * Notes of the lead line: { notes: [{ midi, start, end }], clear } with times in
 * seconds. `clear` (0 to 1) is how far the line stood out from everything else.
 */
export function leadFrom(frames, tuning = 0) {
  if (frames.length < 8) return { notes: [], clear: 0 }
  const sal = salience(withoutPads(frames), tuning)
  const { path } = follow(sal)
  const notes = withoutEchoes(toNotes(path, sal))
  let clear = 0, total = 0
  for (const n of notes) {
    for (let f = n.start; f < n.end; f++) {
      let rival = 0
      for (let i = 0; i < NOTES; i++) {
        // Octaves and fifths share overtones, so they are not real rivals.
        const apart = Math.abs(i - n.n)
        if (apart < 2 || [7, 12, 19, 24].includes(apart)) continue
        if (sal[f][i] > rival) rival = sal[f][i]
      }
      clear += Math.max(0, 1 - rival / (sal[f][n.n] || 1))
      total++
    }
  }
  return {
    notes: notes.map((n) => ({ midi: LOW + n.n, start: n.start * FRAME_SEC, end: n.end * FRAME_SEC })),
    clear: total ? clear / total : 0,
  }
}
