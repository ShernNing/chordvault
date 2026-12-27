import VoicingCard from './VoicingCard'
import { Reveal } from '../../lib/motion'

/** Grid of shape cards at their own names (nothing is transposed). Display props pass through to VoicingCard. */
export default function VoicingGrid({ voicings, displayKey, ...card }) {
  return (
    <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))]">
      {voicings.map((v, i) => (
        <Reveal key={v.id} delay={Math.min(i, 16) * 0.03} className="h-full">
          <VoicingCard voicing={v} displayedFrets={v.frets} displayKey={displayKey} absolute {...card} />
        </Reveal>
      ))}
    </div>
  )
}
