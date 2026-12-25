// Electric parts as plain-text tab, used by the PDF sheet and "Copy as text".
import { STRING_LABELS, entryType, displayEntry, noteValueText } from './egLicks'
import { UNSECTIONED, activeParts, partSections, partSemitones } from './egParts'

/** Six tab lines (high e first) per row; wraps so no line exceeds `width`. */
export function lickToTab(notes, width = 72) {
  const rows = []
  let row = null
  for (const n of notes || []) {
    const text = noteValueText(n)
    if (!row || row[0].length + text.length + 3 > width) {
      row = [5, 4, 3, 2, 1, 0].map((s) => `${STRING_LABELS[s]}|-`)
      rows.push(row)
    }
    row.forEach((_, i) => {
      row[i] += (5 - i === n.string ? text : '-'.repeat(text.length)) + '-'
    })
  }
  return rows.map((r) => r.map((l) => l + '|'))
}

const chordText = (e) => `${e.chord.padEnd(10)} ${e.frets.map((f) => (f == null ? 'x' : f)).join(' ')}`

/**
 * A part as blocks of { text, style } lines. A block should not be split across
 * pages. Styles: title | sub | section | tone | note | mono.
 */
export function partBlocks(song, part, { semitones = 0, displayKey = null, width = 72 } = {}) {
  const shift = partSemitones(song, part, semitones)
  const line = (style, text) => ({ style, text })
  const header = [
    line('title', `${song.title}${displayKey ? ` (${displayKey})` : ''}`),
    line('sub', [part.name, song.artist, song.bpm && `${song.bpm} bpm`, song.meter, part.source === 'suggested' && 'suggested from the chords, not the recorded part']
      .filter(Boolean).join(' · ')),
  ]
  const blocks = [header]
  for (const { section, entries, note } of partSections(part, song.parsed_content)) {
    // The heading is glued to the first thing under it.
    let block = [line('section', section === UNSECTIONED ? 'Other' : section)]
    const tone = [note?.tags?.join(', '), note?.text].filter(Boolean).join('. ')
    if (tone) block.push(line('tone', tone))
    for (const raw of entries) {
      const e = displayEntry(raw, shift, displayKey)
      if (entryType(e) === 'chord') {
        block.push(line('mono', chordText(e)))
        if (e.label) block.push(line('note', e.label))
        continue
      }
      if (e.label) block.push(line('note', e.label))
      for (const rows of lickToTab(e.notes, width)) {
        block.push(...rows.map((t) => line('mono', t)))
        blocks.push(block)
        block = []
      }
    }
    if (block.length) blocks.push(block)
  }
  return blocks
}

export const blocksToText = (blocks) => blocks.map((b) => b.map((l) => l.text).join('\n')).join('\n\n')

/** Pack blocks into pages by height. A block taller than a page gets its own. */
export function paginateBlocks(blocks, pageHeight, heightOf, gap) {
  const pages = []
  let used = Infinity
  for (const b of blocks) {
    const h = b.reduce((sum, l) => sum + heightOf(l), 0)
    if (used + gap + h > pageHeight) {
      pages.push([])
      used = -gap
    }
    pages[pages.length - 1].push(b)
    used += gap + h
  }
  return pages
}

/** Which part a song should show for a preferred name, else its first part. */
export function pickPart(parts, preferred) {
  const list = activeParts(parts)
  const want = String(preferred || '').trim().toLowerCase()
  return list.find((p) => p.name.trim().toLowerCase() === want) || list[0] || null
}
