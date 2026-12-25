import { useEffect, useMemo } from 'react'
import { X } from 'lucide-react'
import ShapeCard from './ShapeCard'
import { VOICINGS_BY_CHORD } from '../../lib/voicings/catalog'
import { fretKey, noteRoles, rankShapes, soundingName } from '../../lib/voicings/worship'
import { useFavorites } from '../../lib/voicings/favorites'
import { useUserVoicings } from '../../lib/voicings/userVoicings'
import { useDialogA11y } from '../../lib/useDialogA11y'
import { Button } from '../ui'

const PER_GROUP = 6

/**
 * Shapes for one tapped chord, best first. `songKey` decides which colours fit;
 * the player's current play `style` leads.
 */
export default function VoicingDrawer({ chord, songKey = null, style = null, onClose }) {
  const open = !!chord
  const dialogRef = useDialogA11y({ open, onClose })
  const { has: isFav } = useFavorites()
  const { list: userVoicings } = useUserVoicings()

  useEffect(() => {
    if (!open) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  const groups = useMemo(() => {
    if (!chord) return []
    const seen = new Set()
    const take = (list) => list.filter((c) => !seen.has(fretKey(c.frets)) && seen.add(fretKey(c.frets))).slice(0, PER_GROUP)
    const ranked = (style) => rankShapes(chord, { style, key: songKey })
    const yours = [
      ...userVoicings.filter((v) => v.rootChord === chord),
      ...(VOICINGS_BY_CHORD[chord] || []).filter((v) => isFav(v.id)),
    ].map((v) => ({ frets: v.frets, name: v.displayName }))
    return [
      { label: 'Yours', items: take(yours) },
      ...[
        { id: 'ambient', label: 'Ambient, two notes', items: ranked('ambient').map((c) => ({ ...c, tones: noteRoles(chord, c.frets) })) },
        { id: 'ring', label: `Colours that ring in ${songKey}`, items: ranked('ring').filter((c) => c.colour) },
        { id: 'flow', label: 'Full chord', items: ranked('flow') },
        { id: 'rhythm', label: 'Low rhythm', items: ranked('rhythm') },
      ]
        .sort((a, b) => (b.id === style) - (a.id === style))
        .map((g) => ({ ...g, items: take(g.items) })),
    ].filter((g) => g.items.length)
  }, [chord, songKey, style, userVoicings, isFav])

  return (
    <>
      <div
        className={`fixed inset-0 z-[45] bg-black/30 transition-opacity duration-200 no-print ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
        aria-hidden='true'
      />
      {/* Always mounted (it slides): when closed it must be out of the tab
          order and the accessibility tree, not an off-screen modal. */}
      <aside
        className={`fixed top-0 right-0 bottom-0 z-50 safe-top safe-bottom w-[min(440px,94vw)] bg-[var(--color-bg)] border-l border-[var(--color-border)] shadow-xl no-print transition-transform duration-200 ease-out flex flex-col ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        ref={dialogRef}
        role='dialog'
        aria-modal={open ? 'true' : undefined}
        aria-hidden={open ? undefined : 'true'}
        inert={open ? undefined : ''}
        aria-label={`Shapes for ${chord || ''}`}
      >
        <header className='flex items-center justify-between gap-3 px-4 h-14 border-b border-[var(--color-border)] shrink-0'>
          <h2 className='text-lg font-semibold text-[var(--color-ink)]'>{chord || ''}</h2>
          <Button variant='ghost' size='icon-sm' hitArea onClick={onClose} aria-label='Close'>
            <X size={16} />
          </Button>
        </header>
        <div className='flex-1 overflow-y-auto p-4 space-y-6'>
          {open && !groups.length && (
            <p className='text-sm text-[var(--color-ink-muted)] py-8 text-center'>Can't read "{chord}" as a chord.</p>
          )}
          {groups.map((g) => (
            <section key={g.label}>
              <h3 className='text-sm font-semibold text-[var(--color-ink)] mb-3'>{g.label}</h3>
              <div className='grid grid-cols-3 gap-x-2 gap-y-4 justify-items-center'>
                {g.items.map((c) => (
                  <ShapeCard
                    key={fretKey(c.frets)}
                    name={c.name || soundingName(chord, c.colour)}
                    written={c.name ? null : chord}
                    frets={c.frets}
                    colour={c.colour}
                    tones={c.tones}
                    width={118}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </aside>
    </>
  )
}
