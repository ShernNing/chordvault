import { useState } from 'react'
import ShapeChooser from './ShapeChooser'
import { fretKey, planKey } from '../../lib/voicings/worship'

/** ShapeChooser for the chord at `slot` of a song, fed by useSongShapes. */
export default function SongShapeChooser({ shapes, slot, onSlot, onClose }) {
  const [scope, setScope] = useState('all')
  const item = shapes.lookup(slot)
  const section = shapes.sectionAt(slot)
  if (!item) return null

  const all = shapes.voiced.flatMap((s) => s.items)
  const at = all.findIndex((i) => i.slot === slot)
  const differs = (i) => i.frets && (i.chord !== item.chord || fretKey(i.frets) !== fretKey(item.frets))
  const side = (i) => i && { name: i.name, frets: i.frets, onGo: () => onSlot(i.slot) }

  const where = section.label || 'this song'
  const count = shapes.voiced.filter((s) => planKey(s.label) === planKey(section.label))
    .reduce((n, s) => n + s.items.filter((i) => i.chord === item.chord).length, 0)
  const everywhere = count < 2 || scope === 'all'
  const moved = shapes.moved.filter((c) => c !== item.chord)

  return (
    <ShapeChooser
      key={slot}
      chord={item.chord}
      where={section.label}
      songKey={shapes.songKey}
      style={section.style}
      current={item}
      before={side(all.slice(0, at).reverse().find(differs))}
      after={side(all.slice(at + 1).find(differs))}
      scope={count > 1 ? {
        value: scope,
        onChange: setScope,
        options: [{ id: 'all', label: `Every ${item.chord} in ${where}` }, { id: 'one', label: 'Just this one' }],
      } : null}
      note={moved.length ? `Moved to stay close: ${moved.join(', ')}` : ''}
      onUndo={shapes.undo}
      onReset={item.picked ? () => shapes.unpick(slot, everywhere) : null}
      onPick={(shape) => shapes.pick(slot, shape, everywhere)}
      onClose={onClose}
    />
  )
}
