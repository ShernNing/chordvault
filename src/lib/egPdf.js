// Electric part sheets as PDF. Drawn as text on a canvas, separate from the
// chord-sheet pipeline (see "PDF export invariants" in CLAUDE.md), so it can't
// affect setlist packing. Canvas (not jsPDF text) keeps non-Latin titles intact.
import jsPDF from 'jspdf'
import { paginateBlocks, partBlocks } from './egTab'

const W = 794
const H = 1123
const MARGIN = 48
const SCALE = 2
const GAP = 14
const STYLES = {
  title: { font: 'bold 20px Arial, sans-serif', h: 26, color: '#111' },
  sub: { font: '12px Arial, sans-serif', h: 18, color: '#555' },
  section: { font: 'bold 13px Arial, sans-serif', h: 20, color: '#111' },
  tone: { font: 'italic 12px Arial, sans-serif', h: 17, color: '#555' },
  note: { font: '12px Arial, sans-serif', h: 17, color: '#333' },
  mono: { font: '14px "Courier New", Courier, monospace', h: 16, color: '#111' },
}

// Break prose that is wider than the page; tab lines are already sized to fit.
function wrapLines(ctx, blocks) {
  const max = W - MARGIN * 2
  return blocks.map((block) => block.flatMap((l) => {
    ctx.font = STYLES[l.style].font
    if (l.style === 'mono' || ctx.measureText(l.text).width <= max) return [l]
    const out = []
    let cur = ''
    for (const word of l.text.split(' ')) {
      const next = cur ? `${cur} ${word}` : word
      if (cur && ctx.measureText(next).width > max) { out.push(cur); cur = word } else cur = next
    }
    return [...out, cur].map((text) => ({ ...l, text }))
  }))
}

/**
 * sheets: [{ song, part, semitones, displayKey }]. Each starts on a new page.
 */
export function exportEgPartsPdf(sheets, filename) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: 'a4', hotfixes: ['px_scaling'] })
  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = H * SCALE
  const ctx = canvas.getContext('2d')
  ctx.scale(SCALE, SCALE)
  ctx.textBaseline = 'top'
  let first = true
  for (const { song, part, semitones, displayKey } of sheets) {
    const blocks = wrapLines(ctx, partBlocks(song, part, { semitones, displayKey }))
    for (const page of paginateBlocks(blocks, H - MARGIN * 2, (l) => STYLES[l.style].h, GAP)) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, W, H)
      let y = MARGIN
      for (const block of page) {
        for (const l of block) {
          const st = STYLES[l.style]
          ctx.font = st.font
          ctx.fillStyle = st.color
          ctx.fillText(l.text, MARGIN, y)
          y += st.h
        }
        y += GAP
      }
      if (!first) pdf.addPage()
      first = false
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight())
    }
  }
  pdf.save(`${filename.replace(/[/\\:*?"<>|]/g, '_')}.pdf`)
}
