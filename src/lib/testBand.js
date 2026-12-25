// A small synthetic band for the detector tests: bass, pad, strummed rhythm and a
// picked lead with dotted-eighth delay. Not used by the app.
const hz = (m) => 440 * 2 ** ((m - 69) / 12)

export function makeBand({
  rate = 22050, bpm = 72, chords = [], lead = [], leadGain = 0.3, padGain = 0.05, strumGain = 0.05,
  bassGain = 0.12, echo = 0.4, noise = 0.004, cents = 0, tail = 0.6,
}) {
  const beat = 60 / bpm
  const leadEnd = lead.reduce((t, [, d]) => t + d, 0)
  const total = (Math.max(chords.length * 4, leadEnd) * beat + tail) * rate
  const out = new Float32Array(Math.ceil(total))
  const add = (start, dur, midi, gain, { harmonics, decay, attack }) => {
    const f = hz(midi + cents / 100)
    const s = Math.floor(start * rate), n = Math.floor(dur * rate)
    for (let i = 0; i < n && s + i < out.length; i++) {
      const t = i / rate
      const env = Math.min(1, t / attack) * Math.exp(-decay * t) * Math.min(1, (dur - t) / 0.03)
      let v = 0
      for (let h = 1; h <= harmonics; h++) v += Math.sin(2 * Math.PI * f * h * t + h * 1.7) / h ** 1.3
      out[s + i] += v * gain * env
    }
  }
  chords.forEach((notes, c) => {
    const t = c * 4 * beat
    add(t, 4 * beat, notes[0] - 24, bassGain, { harmonics: 4, decay: 0.5, attack: 0.02 })
    for (const m of notes) add(t, 4 * beat, m, padGain, { harmonics: 6, decay: 0, attack: 0.4 })
    for (let b = 0; b < 8; b++) for (const m of notes) add(t + (b * beat) / 2, beat / 2, m - 12, strumGain, { harmonics: 8, decay: 5, attack: 0.005 })
  })
  const truth = []
  let t = 0
  for (const [midi, beats] of lead) {
    if (midi != null) {
      truth.push(midi)
      for (let r = 0, g = leadGain; r < 4 && g > 0.01; r++, g *= echo) {
        add(t + r * 0.75 * beat, beats * beat * 1.05, midi, g, { harmonics: 9, decay: 1.6, attack: 0.006 })
      }
    }
    t += beats * beat
  }
  let seed = 7
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647
    out[i] += noise * (seed / 1073741823.5 - 1)
  }
  return { samples: out, rate, truth }
}

/** Share of the true notes found in order (longest common subsequence), and extras. */
export function compare(truth, heard) {
  const t = Array.from({ length: truth.length + 1 }, () => new Array(heard.length + 1).fill(0))
  for (let i = 1; i <= truth.length; i++) {
    for (let j = 1; j <= heard.length; j++) {
      t[i][j] = truth[i - 1] === heard[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1])
    }
  }
  const hit = t[truth.length][heard.length]
  return { found: hit / truth.length, extra: heard.length - hit }
}
