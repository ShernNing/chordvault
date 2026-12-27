import FretboardDiagram from './FretboardDiagram'
import { playVoicing } from '../../lib/voicings/audio'
import { colourText } from '../../lib/voicings/worship'

/**
 * One chord shape: tap to hear it. `written` is the chart's chord when the
 * shape is a coloured version of it; `prevFrets` rings the notes that stay put.
 * `onChange` adds a way to swap the shape.
 */
export default function ShapeCard({ name, written = null, frets, colour = null, tones = '', move = '', prevFrets = null, width = 128, onChange = null }) {
  if (!frets) {
    return (
      <div style={{ width }} className='min-h-[80px] flex items-center justify-center text-xs text-[var(--color-ink-muted)] border border-dashed border-[var(--color-border)] rounded p-2 text-center'>
        {name}: can't read this chord
      </div>
    )
  }
  const coloured = written && written !== name
  return (
    <div style={{ width }} className='flex flex-col items-center gap-1 text-center'>
      <span className='text-sm font-semibold text-[var(--color-ink)]'>
        {name}
        {coloured && <span className='font-normal text-[var(--color-ink-muted)]'> for {written}</span>}
      </span>
      <button
        type='button'
        onClick={() => playVoicing(frets)}
        aria-label={`Hear ${name}`}
        title='Tap to hear'
        className='w-full rounded hover:bg-[var(--color-bg-warm)] transition-colors'
      >
        <FretboardDiagram frets={frets} width={width} highlightRoot chordName={written || name} compareFrets={prevFrets} />
      </button>
      {tones && <span className='text-[11px] leading-snug text-[var(--color-ink)]'>{tones}</span>}
      {move && <span className='text-[11px] leading-snug text-[var(--color-ink-soft)]'>{move}</span>}
      {colour && <span className='text-[11px] leading-snug text-[var(--color-accent-text)]'>{colourText(colour, written)}</span>}
      {onChange && (
        <button type='button' onClick={onChange} aria-label={`Change the shape for ${written || name}`}
          className='no-print hit-area-sm text-xs text-[var(--color-ink-soft)] underline underline-offset-2 hover:text-[var(--color-ink)]'>
          Change
        </button>
      )}
    </div>
  )
}
