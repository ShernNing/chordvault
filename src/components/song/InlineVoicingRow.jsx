import { ChevronLeft, ChevronRight } from 'lucide-react'
import FretboardDiagram from '../voicings/FretboardDiagram'
import { CHORD_RE } from '../../lib/voicings/inlineVoicings'

/**
 * Screen-only row of compact fretboard diagrams, one per chord token on a chord
 * line, rendered directly beneath that chord line when the Voicings toggle is on.
 * Tap a shape to choose another; the arrows step through them in place.
 *
 * Props:
 *   line       the chord_line object ({ tokens: [{ text, ... }] })
 *   lineIndex  index of this line within the rendered content array
 *   lookup     (key) => voicing object | null   (key = `${lineIndex}:${tokenIndex}`)
 *   onStep     (key, dir) => void               (dir = 1 | -1), no arrows without it
 *   onOpen     (key) => void                    opens the chooser, optional
 */
export default function InlineVoicingRow({ line, lineIndex, lookup, onStep = null, onOpen = null }) {
  if (!line?.tokens) return null

  const chips = []
  line.tokens.forEach((tok, ti) => {
    const name = (tok?.text || '').trim()
    if (!name || !CHORD_RE.test(name)) return
    chips.push({ key: `${lineIndex}:${ti}`, name })
  })
  if (!chips.length) return null

  return (
    <div className='inline-voicing-row no-print flex flex-wrap gap-4 mt-2 mb-3'>
      {chips.map(({ key, name }) => {
        const v = lookup(key)
        return (
          <div key={key} className='flex flex-col items-center gap-1 w-[130px]' title={v?.move || undefined}>
            <span className='text-sm font-semibold text-[var(--color-ink)] leading-none'>
              {v?.name || name}
            </span>
            {v?.frets ? (
              <button
                type='button'
                onClick={() => onOpen?.(key)}
                aria-label={`Change the shape for ${name}`}
                className={`w-full rounded transition-colors hover:bg-[var(--color-bg-warm)] ${v.picked ? 'ring-1 ring-[var(--color-accent)]' : ''}`}
              >
                <FretboardDiagram
                  frets={v.frets}
                  width={130}
                  highlightRoot
                  chordName={name}
                />
              </button>
            ) : (
              <span className='text-xs text-[var(--color-ink-muted)] py-4'>
                no shape
              </span>
            )}
            {v?.tones && (
              <span className='text-[11px] leading-none text-[var(--color-ink-soft)]'>{v.tones}</span>
            )}
            {v?.frets && onStep && (
              <div className='flex items-center gap-3'>
                <button
                  type='button'
                  aria-label={`Previous shape for ${name}`}
                  onClick={() => onStep(key, -1)}
                  className='hit-area-sm text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type='button'
                  aria-label={`Next shape for ${name}`}
                  onClick={() => onStep(key, 1)}
                  className='hit-area-sm text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
