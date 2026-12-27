import { useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { sectionSets, stringsName } from '../../lib/voicings/switching'
import { STYLES, planKey } from '../../lib/voicings/worship'

/**
 * Under a section heading: its play style, and arrows through complete sets of
 * shapes that already connect. `section` is one of shapes.voiced. Nothing is
 * shown when `shapes` can't be changed (no setSection).
 */
export default function SectionShapes({ section, shapes }) {
  const { label, style, area } = section
  const chords = section.items.map((i) => i.chord).join('|')
  const sets = useMemo(
    () => sectionSets(label, chords.split('|'), { style, key: shapes.songKey, plan: { [planKey(label)]: { style } } }),
    [label, chords, style, shapes.songKey],
  )
  if (!sets.length || !shapes.setSection) return null

  const picked = section.items.some((i) => i.picked)
  const at = Math.max(0, sets.findIndex((s) => s.area === area))
  const go = (dir) => shapes.setSection(label, { area: sets[(at + dir + sets.length) % sets.length].area })
  const held = section.items.flatMap((i) => (i.frets || []).filter((f) => f != null))
  const on = stringsName(section.items.map((i) => i.frets))
  const name = label || 'this song'
  const arrow = 'hit-area-sm flex h-7 w-7 items-center justify-center rounded border border-[var(--color-border)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:border-[var(--color-ink-muted)]'

  return (
    <div className='section-shapes no-print flex flex-wrap items-center gap-x-3 gap-y-2 mb-3 text-xs text-[var(--color-ink-soft)]'>
      <select
        value={style}
        onChange={(e) => shapes.setSection(label, { style: e.target.value })}
        aria-label={`Play style for ${name}`}
        className='h-7 max-w-full rounded border border-[var(--color-border)] bg-[var(--color-bg)] px-2 text-xs text-[var(--color-ink)]'
      >
        {STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      {sets.length > 1 && (
        <div role='group' aria-label={`Set of shapes for ${name}`} className='flex items-center gap-3'>
          <button type='button' className={arrow} onClick={() => go(-1)} aria-label={`Previous set for ${name}`}><ChevronLeft size={15} /></button>
          <span aria-live='polite'>
            {picked ? 'Your shapes' : `Set ${at + 1} of ${sets.length}`}, {on && `${on}, `}frets {Math.min(...held)} to {Math.max(...held)}
          </span>
          <button type='button' className={arrow} onClick={() => go(1)} aria-label={`Next set for ${name}`}><ChevronRight size={15} /></button>
        </div>
      )}
    </div>
  )
}
