import { useMemo, useState } from 'react'
import ShapeCard from './ShapeCard'
import { PROGRESSIONS, resolveProgression } from '../../lib/voicings/progressions'
import { STYLES, sectionSummary, styleById, voiceSong } from '../../lib/voicings/worship'
import { usePlayStyle } from '../../lib/usePlayStyle'
import { Select } from '../ui'
import { Segmented } from '../ui/Menu'

const KEYS = {
  major: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  minor: ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'],
}
const REGISTER = [
  { id: 'Verse', label: 'Lower, for a verse' },
  { id: 'Chorus', label: 'Higher, for a chorus' },
]

/** Pick a key and a progression; see the best shapes and how they connect. */
export default function ProgressionsLibrary() {
  const [play, setPlay] = usePlayStyle()
  const [register, setRegister] = useState('Verse')
  const [mode, setMode] = useState('major')
  const [key, setKey] = useState('G')
  const [progId, setProgId] = useState(PROGRESSIONS[0].id)
  const progs = PROGRESSIONS.filter((p) => p.mode === mode)
  const prog = progs.find((p) => p.id === progId) || progs[0]
  const style = styleById(play.style)

  const items = useMemo(
    () => (prog ? voiceSong([{ label: register, chords: resolveProgression(prog, key) }], { style: style.id, key })[0].items : []),
    [prog, key, style.id, register],
  )

  return (
    <div className='flex flex-col gap-5'>
      <div className='flex flex-wrap items-center gap-3'>
        <Segmented
          label='Major or minor'
          options={[{ id: 'major', label: 'Major' }, { id: 'minor', label: 'Minor' }]}
          value={mode}
          onChange={(m) => { setMode(m); setKey(m === 'major' ? 'G' : 'Em') }}
        />
        <Select aria-label='Key' className='w-20' value={key} onChange={(e) => setKey(e.target.value)}>
          {KEYS[mode].map((k) => <option key={k}>{k}</option>)}
        </Select>
        <Select aria-label='Progression' className='w-64 max-w-full' value={prog?.id} onChange={(e) => setProgId(e.target.value)}>
          {progs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
        <div className='max-w-full overflow-x-auto'>
          <Segmented label='Play style' options={STYLES} value={style.id} onChange={(id) => setPlay({ style: id })} />
        </div>
        {!style.power && <Segmented label='Register' options={REGISTER} value={register} onChange={setRegister} />}
      </div>
      <p className='text-sm text-[var(--color-ink-soft)] max-w-[70ch]'>
        {prog?.description} {style.hint}. {sectionSummary(items)}.
      </p>
      <div className='flex flex-wrap gap-x-5 gap-y-6'>
        {items.map((it, i) => <ShapeCard key={i} {...it} written={it.chord} width={140} />)}
      </div>
    </div>
  )
}
