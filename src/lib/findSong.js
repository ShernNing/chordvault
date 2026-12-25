// "Which song is this?" from a sung, spoken or half-remembered line, matched
// against the lyrics already in the library. Runs on the device, free, and
// works for live singing. It cannot name a song the library doesn't have.
import { normalizeText, wordMatches } from './fuzzySearch'

// Scripts written without spaces: one character is one "word".
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu

export const words = (text) =>
  normalizeText(String(text ?? '').replace(/['’`]/g, '')).replace(UNSPACED, ' $& ').split(/\s+/).filter(Boolean)

const pairs = (list) => list.slice(1).map((w, i) => `${list[i]} ${w}`)

/** Word counts per song, plus how rare each word is across the library. */
export function buildLyricIndex(songs) {
  const seenIn = new Map()
  const docs = (songs || []).map((song) => {
    const lines = (song.parsed_content || [])
      .filter((l) => l?.type === 'lyric_line' && l.text)
      .map((l) => l.text.trim())
    const title = words(song.title)
    const all = lines.map(words)
    const set = new Set([...title, ...all.flat()])
    for (const w of set) seenIn.set(w, (seenIn.get(w) || 0) + 1)
    // Joined across line breaks: singers don't pause where the sheet does.
    return { song, lines, lineWords: all, set, pairs: new Set([...pairs(title), ...pairs(all.flat())]) }
  })
  const n = docs.length
  return { docs, vocab: [...seenIn.keys()], weight: (w) => Math.log(1 + n / (seenIn.get(w) || n)) }
}

/**
 * Best matches for what was heard: [{ song, line, sure }]. Rare words and words
 * in the right order count most, so common ones ("the", "you") can't win alone.
 */
export function findByLyrics(index, heard, limit = 5) {
  const said = words(heard)
  if (said.length < 2) return []
  // A misheard word may stand for a near spelling, at a discount.
  const near = new Map()
  for (const w of new Set(said)) {
    near.set(w, w.length < 4 ? [] : index.vocab.filter((v) => v !== w && v.length > 3 && wordMatches(w, v)))
  }
  const best = (w, set) => {
    if (set.has(w)) return index.weight(w)
    return near.get(w).reduce((m, v) => (set.has(v) ? Math.max(m, index.weight(v) * 0.6) : m), 0)
  }
  const saidPairs = pairs(said)
  const uniq = [...new Set(said)]
  const full =
    uniq.reduce((t, w) => t + index.weight(w), 0) +
    saidPairs.reduce((t, p) => t + p.split(' ').reduce((a, w) => a + index.weight(w), 0), 0)

  const scored = index.docs.map((d) => {
    const single = uniq.reduce((t, w) => t + best(w, d.set), 0)
    const ordered = saidPairs.reduce(
      (t, p) => t + (d.pairs.has(p) ? p.split(' ').reduce((a, w) => a + index.weight(w), 0) : 0), 0)
    return { d, score: (single + ordered) / full }
  })
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  return scored.map(({ d, score }, i) => {
    let line = ''
    let top = 0
    d.lineWords.forEach((lw, k) => {
      const set = new Set(lw)
      const s = uniq.reduce((t, w) => t + best(w, set), 0)
      if (s > top) { top = s; line = d.lines[k] }
    })
    // "Sure" needs a strong match that nothing else comes close to.
    const next = scored[i + 1]?.score ?? 0
    return { song: d.song, line, sure: i === 0 && score >= 0.6 && score - next >= 0.15 }
  })
}
