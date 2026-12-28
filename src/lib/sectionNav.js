// Names for the list of sections beside a chart, and which one is being played.
import { sectionKey, sectionName } from './egParts'

const SHORT = {
  'pre chorus': 'PC', prechorus: 'PC', 'post chorus': 'Post', verse: 'V', chorus: 'C', bridge: 'B',
  intro: 'In', outro: 'Out', interlude: 'Int', instrumental: 'Inst', ending: 'End', refrain: 'Ref',
  turnaround: 'Turn', breakdown: 'Brk',
}
const REPEATS = /\s*[([]?\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*[)\]]?\s*$/i

/** "Verse 2" → "V2", "Pre-Chorus" → "PC": fits a narrow list on a phone. */
export function shortName(name) {
  const key = sectionKey(name).replace(REPEATS, '')
  const known = Object.keys(SHORT).find((word) => new RegExp(`^${word}(?![a-z])`).test(key))
  if (!known) return sectionName(name).split(/\s+/)[0].slice(0, 4)
  return SHORT[known] + (key.slice(known.length).match(/\d+[a-z]?/)?.[0] ?? '')
}

/** One entry per heading in the chart, in the order they are drawn. */
export function chartSections(parsedContent) {
  const seen = new Map()
  return (parsedContent || [])
    .filter((line) => line?.type === 'section_header')
    .map((line) => {
      const name = sectionName(line.text) || 'Section'
      const nth = (seen.get(name) || 0) + 1
      seen.set(name, nth)
      return { name, short: shortName(name), nth }
    })
}

/**
 * Which heading is being read: the last one above a line a fifth of the way down.
 * `tops` are measured from the top of the view. At the very start it is the first one,
 * which may be so short that the next is above that line too, and at the end the last
 * one, which may be too short to ever reach it. -1 before the first.
 */
export function sectionAt(tops, view, { atStart = false, atEnd = false } = {}) {
  if (atStart) return tops.length ? 0 : -1
  if (atEnd) return tops.length - 1
  return tops.reduce((at, top, i) => (top <= view * 0.2 ? i : at), -1)
}
