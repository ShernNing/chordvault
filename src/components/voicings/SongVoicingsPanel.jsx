import { useMemo, useRef, useState } from 'react'
import { X, FileDown } from 'lucide-react'
import ShapeCard from './ShapeCard'
import SectionShapes from './SectionShapes'
import { STYLES, sectionSummary, styleById, styleIn } from '../../lib/voicings/worship'
import { playNotes } from '../../lib/playStyles'
import { exportSongToPDF, createPrintContainer } from '../../lib/pdf'
import { useToast } from '../../lib/toast'
import { useDialogA11y } from '../../lib/useDialogA11y'
import { Button } from '../ui'
import { Segmented } from '../ui/Menu'

// html2canvas resolves var() from the live page, so pin light values for the
// sheet. Mirrors :root in index.css.
const LIGHT_VARS = {
  '--color-bg': '#ffffff',
  '--color-bg-warm': '#fafaf8',
  '--color-border': '#e5e5e5',
  '--color-ink': '#111111',
  '--color-ink-soft': '#444444',
  '--color-ink-muted': '#666666',
  '--color-accent': '#f59e0b',
  '--color-accent-soft': '#fef3c7',
  '--color-accent-text': '#92400e',
}

/**
 * The whole song as chord shapes, section by section, with how to get from each
 * shape to the next. `shapes` (useSongShapes) is shared with the chart, so both show
 * the same thing. onChange(slot) opens the chooser for one chord.
 */
export default function SongVoicingsPanel({ song, shapes, onStyleChange, onChange, onClose }) {
  const printRef = useRef(null)
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const style = styleById(shapes.style)
  const { voiced, plan, songKey: key } = shapes
  const dialogRef = useDialogA11y({ onClose })

  const sections = useMemo(() => {
    const seen = new Map()
    const notes = playNotes(voiced.map((s) => s.label), styleIn(plan, style.id))
    return voiced.map((s, k) => {
      const items = s.items.filter((it, i) => i === 0 || it.chord !== s.items[i - 1].chord || String(it.frets) !== String(s.items[i - 1].frets))
      // A loop played four times is one thing to learn: show it once.
      const { loop, times } = shortestLoop(items)
      const id = loop.map((i) => i.frets?.join() ?? i.chord).join('|')
      const sameAs = seen.get(id) ?? null
      if (sameAs == null) seen.set(id, s.label || 'the start')
      return { ...s, loop, times, sameAs, advice: s.label ? notes[k].text : '' }
    })
  }, [voiced, plan, style.id])

  const onExport = async () => {
    if (!printRef.current) return
    setExporting(true)
    const container = createPrintContainer()
    try {
      container.innerHTML = printRef.current.innerHTML
      container.querySelectorAll('.no-print').forEach((el) => el.remove())
      for (const [name, value] of Object.entries(LIGHT_VARS)) container.style.setProperty(name, value)
      container.style.color = '#000'
      container.style.background = '#fff'
      await exportSongToPDF(`${song.title || 'song'}-voicings`, key, container)
    } catch (e) {
      console.error('Voicings export failed:', e)
      toast.error('Could not export the shapes')
    } finally {
      container.remove()
      setExporting(false)
    }
  }

  return (
    <>
      <div className='fixed inset-0 z-[45] bg-black/40 no-print' onClick={onClose} aria-hidden='true' />
      <div
        ref={dialogRef}
        role='dialog'
        aria-modal='true'
        aria-labelledby='song-voicings-panel-title'
        className='fixed bottom-0 left-0 right-0 z-50 bg-[var(--color-bg)] border-t border-[var(--color-border)] rounded-t-xl shadow-2xl no-print max-h-[88vh] flex flex-col safe-bottom safe-x'
      >
        <header className='flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 border-b border-[var(--color-border)] shrink-0'>
          <h2 id='song-voicings-panel-title' className='text-base font-semibold text-[var(--color-ink)] truncate min-w-0'>
            How to play {song.title}
          </h2>
          <div className='flex items-center gap-1 ml-auto order-2 sm:order-3'>
            <Button variant='ghost' size='sm' onClick={onExport} loading={exporting}>
              <FileDown size={13} /> PDF
            </Button>
            <Button variant='ghost' size='icon-sm' hitArea onClick={onClose} aria-label='Close'>
              <X size={16} />
            </Button>
          </div>
          <div className='w-full sm:w-auto order-3 sm:order-2 overflow-x-auto'>
            <Segmented label='Play style' options={STYLES} value={style.id} onChange={onStyleChange} />
          </div>
          <p className='w-full order-4 text-xs text-[var(--color-ink-soft)]'>
            {style.hint}
            {style.colour && !key && '. Set the song’s key to get these colours; until then the chords are as written'}
          </p>
        </header>

        <div className='flex-1 overflow-y-auto p-4'>
          <div ref={printRef} className='bg-[var(--color-bg)] flex flex-col gap-7 max-w-5xl mx-auto'>
            {sections.length === 0 && (
              <p className='text-sm text-[var(--color-ink-muted)]'>No chords found in this song.</p>
            )}
            {sections.map((s, si) => (
              <section key={si}>
                <h3 className='text-sm font-semibold text-[var(--color-ink)]'>
                  {s.label || 'Song'}
                  {s.times > 1 && <span className='font-normal text-[var(--color-ink-muted)]'> · loop × {s.times}</span>}
                </h3>
                <p className='text-xs text-[var(--color-ink-soft)] mt-0.5 mb-3 max-w-[70ch]'>
                  {s.sameAs ? `Same shapes as ${s.sameAs}.` : `${sectionSummary(s.loop)}.`}{' '}
                  {s.advice}
                </p>
                <SectionShapes section={s} shapes={shapes} />
                {!s.sameAs && (
                  <div className='flex flex-wrap gap-x-4 gap-y-5'>
                    {s.loop.map((it, i) => (
                      <ShapeCard key={i} {...it} written={it.chord} onChange={() => onChange(it.slot)} />
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

/** [a b c a b c] → { loop: [a b c], times: 2 }. Only whole repeats count. */
function shortestLoop(items) {
  for (let n = 2; n <= items.length / 2; n++) {
    if (items.length % n === 0 && items.every((it, i) => it.chord === items[i % n].chord && String(it.frets) === String(items[i % n].frets))) {
      return { loop: items.slice(0, n), times: items.length / n }
    }
  }
  return { loop: items, times: 1 }
}
