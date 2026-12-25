// Arrangement editor core: split a song's parsed_content into sections, then
// re-assemble them in a chosen order with repeats — without hand-editing text.
// Pure (no React) so it unit-tests and is reused by the panel + any export.

import { sectionKey, sectionName } from './egParts'

/**
 * Split parsed_content into sections. A section starts at each section_header;
 * any lines before the first header become a leading (unlabeled) section.
 * Returns [{ id, label, lines }] where `lines` includes the header line itself.
 */
export function splitSections(parsedContent) {
  const segs = []
  let cur = null
  for (const line of parsedContent || []) {
    if (line?.type === 'section_header') {
      if (cur) segs.push(cur)
      cur = { label: (line.text || 'Section').trim() || 'Section', lines: [line] }
    } else {
      if (!cur) cur = { label: null, lines: [] }
      cur.lines.push(line)
    }
  }
  if (cur) segs.push(cur)
  // Trim trailing blank lines inside each section so repeats join cleanly.
  return segs.map((s, i) => {
    const lines = s.lines.slice()
    while (lines.length && lines[lines.length - 1]?.type === 'blank') lines.pop()
    return { id: i, label: s.label || (i === 0 ? 'Intro' : `Section ${i + 1}`), lines }
  }).filter((s) => s.lines.length > 0)
}

/**
 * A default plan mirroring the original order, each section once.
 *   [{ index, repeat }]
 */
export function defaultPlan(parsedContent) {
  return splitSections(parsedContent).map((s) => ({ index: s.id, repeat: 1 }))
}

/**
 * Expand a plan into a fresh parsed_content array. Sections join with a single
 * blank line; a section with repeat N is emitted N times. Unknown indices are
 * skipped. An empty/absent plan returns the original content unchanged.
 */
export function applyArrangement(parsedContent, plan) {
  if (!Array.isArray(plan) || plan.length === 0) return parsedContent
  const segs = splitSections(parsedContent)
  const byId = new Map(segs.map((s) => [s.id, s]))
  const out = []
  for (const step of plan) {
    const seg = byId.get(step.index)
    if (!seg) continue
    const reps = Math.max(1, Math.floor(step.repeat) || 1)
    for (let r = 0; r < reps; r++) {
      if (out.length) out.push({ type: 'blank' })
      for (const line of seg.lines) out.push({ ...line })
    }
  }
  return out.length ? out : parsedContent
}

// ── Per-setlist arrangements ────────────────────────────────────────────────
// A setlist slot keeps a plan, not a copy of the chart: [{ section, nth, repeat }],
// where nth tells apart sections that share a name. Lyric and key edits to the
// song therefore still reach the setlist, and the song itself is never touched.

const withNth = (parsedContent) => {
  const count = new Map()
  return splitSections(parsedContent).map((s) => {
    const key = sectionKey(s.label)
    const nth = count.get(key) || 0
    count.set(key, nth + 1)
    return { ...s, key, nth }
  })
}

const reps = (step) => Math.max(1, Math.floor(step.repeat) || 1)

/** Editor plan → what the slot stores. Null when it is just the song as written. */
export function packPlan(parsedContent, plan) {
  const segs = withNth(parsedContent)
  const asWritten = plan.length === segs.length &&
    plan.every((step, i) => step.index === segs[i].id && reps(step) === 1)
  if (asWritten) return null
  return plan.flatMap((step) => {
    const seg = segs.find((s) => s.id === step.index)
    return seg ? [{ section: sectionName(seg.label), nth: seg.nth, repeat: reps(step) }] : []
  })
}

/**
 * Stored plan → editor plan for the song as it is now. Sections the song no
 * longer has are skipped; null when none are left (or nothing was stored).
 */
export function unpackPlan(parsedContent, stored) {
  if (!Array.isArray(stored) || !stored.length) return null
  const segs = withNth(parsedContent)
  const plan = stored.flatMap((step) => {
    const same = segs.filter((s) => s.key === sectionKey(step?.section))
    const seg = same[step?.nth] || same[same.length - 1]
    return seg ? [{ index: seg.id, repeat: reps(step) }] : []
  })
  return plan.length ? plan : null
}

/** A setlist slot with its arrangement applied. `fullSong` keeps the song as written. */
export function arrangeSlot(slot) {
  if (!slot?.song) return slot
  const plan = unpackPlan(slot.song.parsed_content, slot.arrangement)
  if (!plan) return { ...slot, fullSong: slot.song }
  return {
    ...slot,
    fullSong: slot.song,
    song: { ...slot.song, parsed_content: applyArrangement(slot.song.parsed_content, plan) },
  }
}

/** "Verse 1, Chorus ×2, Bridge", or null when played as written. */
export function planText(slot) {
  const content = slot?.fullSong?.parsed_content
  const plan = unpackPlan(content, slot?.arrangement)
  if (!plan) return null
  const segs = splitSections(content)
  return plan
    .map(({ index, repeat }) => {
      const name = sectionName(segs.find((s) => s.id === index).label)
      return repeat > 1 ? `${name} ×${repeat}` : name
    })
    .join(', ')
}
