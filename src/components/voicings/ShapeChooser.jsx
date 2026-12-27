import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Undo2, Volume2, X } from 'lucide-react'
import FretboardDiagram from './FretboardDiagram'
import { playVoicing } from '../../lib/voicings/audio'
import { RETIRED, voicingsFor } from '../../lib/voicings/catalog'
import { shapeOptions } from '../../lib/voicings/switching'
import { colourText, fretKey } from '../../lib/voicings/worship'
import { formatFrets } from '../../lib/voicings/notes'
import { useFavorites } from '../../lib/voicings/favorites'
import { useUserVoicings } from '../../lib/voicings/userVoicings'
import { useDialogA11y } from '../../lib/useDialogA11y'
import { Button } from '../ui'
import { Segmented } from '../ui/Menu'

/**
 * Swap the shape for one chord, with the chords either side in view and the
 * smoothest choices first. Stays open after a choice, so shapes can be tried.
 * Mount it with a key per chord: the lists are ordered for the shapes that were
 * either side when it opened, and must not shuffle under the player's finger.
 *
 * before/after: { name, frets, onGo } | null. scope: { options, value, onChange }
 * | null. onPick({ frets, colour, name }).
 */
export default function ShapeChooser({
  chord, where = '', songKey = null, style = null, current = null, before = null, after = null,
  scope = null, note = '', onUndo = null, onReset = null, onPick, onClose, children = null,
}) {
  const dialogRef = useDialogA11y({ onClose })
  const { has: isFav } = useFavorites()
  const { list: userVoicings } = useUserVoicings()
  const [opened] = useState(() => ({ prev: before?.frets ?? null, next: after?.frets ?? null, current: current?.frets ?? null }))

  const groups = useMemo(() => {
    const { best, groups: families } = shapeOptions(chord, { style, key: songKey, ...opened })
    const yours = [
      ...userVoicings.filter((v) => v.rootChord === chord),
      ...[...voicingsFor(chord), ...RETIRED.filter((v) => v.rootChord === chord)].filter((v) => isFav(v.id)),
    ].map((v) => ({ frets: v.frets, name: v.displayName, colour: null }))
    return [
      { id: 'best', label: 'Flows best here', hint: 'Least movement', items: best },
      { id: 'yours', label: 'Yours', hint: 'Favourites and shapes you made', items: yours },
      ...families,
    ].filter((g) => g.items.length)
  }, [chord, style, songKey, opened, userVoicings, isFav])

  const now = fretKey(current?.frets)

  return (
    <>
      <div className='fixed inset-0 z-[55] bg-black/30 no-print' onClick={onClose} aria-hidden='true' />
      <aside
        ref={dialogRef}
        role='dialog'
        aria-modal='true'
        aria-label={`Shapes for ${chord}${where ? ` in ${where}` : ''}`}
        className='fixed z-[56] no-print flex flex-col bg-[var(--color-bg)] border-[var(--color-border)] shadow-2xl safe-bottom inset-x-0 bottom-0 max-h-[82vh] rounded-t-xl border-t sm:inset-x-auto sm:top-0 sm:right-0 sm:max-h-none sm:w-[440px] sm:rounded-none sm:border-t-0 sm:border-l'
      >
        <header className='shrink-0 border-b border-[var(--color-border)] px-4 pt-3 pb-3 space-y-3'>
          <div className='flex items-center justify-between gap-3'>
            <h2 className='text-base font-semibold text-[var(--color-ink)] truncate'>
              {chord}
              {where && <span className='font-normal text-[var(--color-ink-soft)]'> in {where}</span>}
            </h2>
            <Button variant='ghost' size='icon-sm' hitArea onClick={onClose} aria-label='Close'>
              <X size={16} />
            </Button>
          </div>

          <div className='grid grid-cols-[1fr_1.25fr_1fr] items-end gap-2'>
            <Neighbour side='before' shape={before} />
            <div className='text-center' aria-live='polite'>
              <p className='text-sm font-semibold text-[var(--color-ink)]'>{current?.name || chord}</p>
              {current?.frets
                ? <FretboardDiagram frets={current.frets} width={124} highlightRoot chordName={chord} compareFrets={before?.frets} />
                : <p className='py-8 text-xs text-[var(--color-ink-soft)]'>No shape yet</p>}
              <p className='text-xs font-mono text-[var(--color-ink-soft)]'>{current?.frets ? formatFrets(current.frets) : ''}</p>
            </div>
            <Neighbour side='after' shape={after} />
          </div>

          {scope && <Segmented label='Where to change it' options={scope.options} value={scope.value} onChange={scope.onChange} className='max-w-full overflow-x-auto' />}
          {children}
          {/* Always there, so the list below doesn't jump when a choice adds a note. */}
          <div className='flex items-center gap-2 min-h-[32px] text-xs text-[var(--color-ink-soft)]'>
            <span className='min-w-0 flex-1' role='status'>{note || 'Tap a shape to hear it and use it.'}</span>
            {onReset && <Button variant='ghost' size='sm' onClick={onReset}>Use suggestion</Button>}
            {onUndo && <Button variant='secondary' size='sm' onClick={onUndo}><Undo2 size={12} /> Undo</Button>}
          </div>
        </header>

        <div className='flex-1 min-h-0 overflow-y-auto p-4 space-y-6'>
          {!groups.length && (
            <p className='py-8 text-center text-sm text-[var(--color-ink-soft)]'>Can&rsquo;t read &ldquo;{chord}&rdquo; as a chord.</p>
          )}
          {groups.map((g) => (
            <section key={g.id}>
              <h3 className='mb-2 text-sm font-semibold text-[var(--color-ink)]'>
                {g.label}
                {g.hint && <span className='font-normal text-[var(--color-ink-soft)]'> · {g.hint}</span>}
              </h3>
              <div className='grid grid-cols-3 gap-2'>
                {g.items.map((c) => (
                  <Option key={fretKey(c.frets)} shape={c} chord={chord} plain={g.kind === 'open'} on={fretKey(c.frets) === now} onPick={onPick} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </aside>
    </>
  )
}

function Neighbour({ side, shape }) {
  if (!shape?.frets) return <span />
  const Arrow = side === 'before' ? ChevronLeft : ChevronRight
  return (
    <button
      type='button'
      onClick={shape.onGo}
      disabled={!shape.onGo}
      aria-label={`${side === 'before' ? 'Before' : 'After'}: ${shape.name}, ${formatFrets(shape.frets)}. Change this one`}
      className='rounded p-1 text-center enabled:hover:bg-[var(--color-bg-warm)] transition-colors'
    >
      <span className='flex items-center justify-center gap-0.5 text-xs text-[var(--color-ink-soft)]'>
        {side === 'before' && shape.onGo && <Arrow size={12} />}
        {shape.name}
        {side === 'after' && shape.onGo && <Arrow size={12} />}
      </span>
      <FretboardDiagram frets={shape.frets} width={92} />
    </button>
  )
}

function Option({ shape, chord, plain, on, onPick }) {
  // The open fifths heading already says there is no 3rd.
  const about = shape.tones || (plain && shape.colour === 'five' ? '' : colourText(shape.colour, chord))
  return (
    <div className={`relative rounded border ${on ? 'border-[var(--color-ink)] bg-[var(--color-bg-warm)]' : 'border-[var(--color-border)]'}`}>
      <button
        type='button'
        aria-pressed={on}
        aria-label={`${shape.name}, ${formatFrets(shape.frets)}${on ? ', in use' : ''}`}
        onClick={() => {
          playVoicing(shape.frets)
          onPick(shape)
        }}
        className='flex h-full w-full flex-col items-center gap-0.5 rounded p-1.5 pb-2 text-center hover:bg-[var(--color-bg-warm)] transition-colors'
      >
        <span className='text-sm font-semibold text-[var(--color-ink)]'>{shape.name}</span>
        <FretboardDiagram frets={shape.frets} width={112} highlightRoot chordName={chord} />
        {about && <span className='text-[11px] leading-snug text-[var(--color-ink-soft)]'>{about}</span>}
      </button>
      <span className='absolute right-1.5 top-2 leading-none'>
        <button
          type='button'
          onClick={() => playVoicing(shape.frets)}
          aria-label={`Hear ${shape.name}, ${formatFrets(shape.frets)}`}
          className='text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
        >
          <Volume2 size={14} />
        </button>
      </span>
    </div>
  )
}
