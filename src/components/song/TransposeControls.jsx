import { ChevronDown, ChevronUp, Guitar, Hash, Music2, RotateCcw } from "lucide-react";
import { transposeKey, getCapoDisplay } from "../../lib/transposition";
import { normalizeNashville } from "../../lib/nashville";
import { STYLES, styleById } from "../../lib/voicings/worship";
import { Button, Tooltip } from "../ui";
import { Segmented } from "../ui/Menu";

const NUMBERS_LABEL = { off: "Numbers", numbers: "Numbers", both: "Numbers + chords" };

const NOTES_IN = [
  { id: "chart", label: "In the chart" },
  { id: "side", label: "Beside it" },
  { id: "off", label: "Off" },
];

/**
 * Key and capo first, then how to play it. `play` is the shared style choice
 * (see lib/usePlayStyle); leave it out where there is no guitar guide.
 */
export default function TransposeControls({
  originalKey,
  semitones = 0,
  capo = 0,
  onChange,
  nashville = false,
  onToggleNashville = null,
  play = null,
  onPlay = null,
  onOpenVoicings = null,
  hasLeads = false,
}) {
  const displayKey = originalKey ? transposeKey(originalKey, semitones) : null;
  const capoDisplay =
    displayKey && capo > 0 ? getCapoDisplay(displayKey, capo) : null;
  const mode = normalizeNashville(nashville);

  const shift = (n) => onChange(Math.max(-12, Math.min(12, n)), capo);
  const setCapo = (n) => onChange(semitones, Math.max(0, Math.min(12, n)));

  // Every key within reach, nearest first in each direction, named the way the
  // song spells it (so minor keys stay minor).
  const keys = originalKey
    ? Array.from({ length: 12 }, (_, i) => i - 5).map((n) => ({
        n,
        name: transposeKey(originalKey, n),
      }))
    : [];
  const current = ((((semitones + 5) % 12) + 12) % 12) - 5;

  return (
    <div className='flex flex-wrap items-center gap-x-5 gap-y-3 py-3 border-y border-[var(--color-border)] no-print'>
      <Stepper
        label='Key'
        onDown={() => shift(semitones - 1)}
        onUp={() => shift(semitones + 1)}
        downDisabled={semitones <= -12}
        upDisabled={semitones >= 12}
      >
        {originalKey ? (
          <select
            value={current}
            onChange={(e) => onChange(Number(e.target.value), capo)}
            aria-label='Key'
            className='h-8 min-w-[3.5rem] px-1 text-center text-sm font-semibold rounded bg-transparent text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)] cursor-pointer'
          >
            {keys.map(({ n, name }) => (
              <option key={n} value={n}>
                {name}
                {n === 0 ? " (original)" : ""}
              </option>
            ))}
          </select>
        ) : (
          <span className='w-10 text-center text-sm font-semibold tabular-nums'>
            {semitones > 0 ? `+${semitones}` : semitones}
          </span>
        )}
      </Stepper>

      <Stepper
        label='Capo'
        onDown={() => setCapo(capo - 1)}
        onUp={() => setCapo(capo + 1)}
        downDisabled={capo <= 0}
        upDisabled={capo >= 12}
      >
        <span className='w-7 text-center text-sm font-semibold tabular-nums'>
          {capo || "–"}
        </span>
      </Stepper>
      {capoDisplay && (
        <span className='text-xs text-[var(--color-ink-soft)] -ml-2'>
          {capoDisplay}
        </span>
      )}

      {(semitones !== 0 || capo !== 0) && (
        <Button variant='ghost' size='sm' onClick={() => onChange(0, 0)}>
          <RotateCcw size={13} /> Reset
        </Button>
      )}

      <div className='flex flex-wrap items-center gap-2 sm:ml-auto'>
        {play && hasLeads && (
          <Button
            variant={play.leads ? "primary" : "secondary"}
            size='md'
            className='px-3'
            aria-pressed={play.leads}
            onClick={() => onPlay({ leads: !play.leads })}
          >
            <Music2 size={14} /> Lead lines
          </Button>
        )}
        {play && (
          <Button
            variant={play.on ? "primary" : "secondary"}
            size='md'
            className='px-3'
            aria-expanded={play.on}
            onClick={() => onPlay({ on: !play.on })}
          >
            <Guitar size={14} /> Play style
          </Button>
        )}
        {onToggleNashville && (
          <Tooltip
            content={
              originalKey
                ? "Nashville numbers: off, numbers, both"
                : "Set the song's key to use numbers"
            }
          >
            <Button
              variant={mode !== "off" ? "primary" : "secondary"}
              size='md'
              className='px-3'
              onClick={onToggleNashville}
              disabled={!originalKey}
            >
              <Hash size={14} /> {NUMBERS_LABEL[mode]}
            </Button>
          </Tooltip>
        )}
      </div>

      {play?.on && (
        <div className='w-full flex flex-wrap items-center gap-x-5 gap-y-3'>
          <div className='max-w-full overflow-x-auto'>
            <Segmented
              label='Play style'
              options={STYLES}
              value={play.style}
              onChange={(style) => onPlay({ style })}
            />
          </div>
          <label className='flex items-center gap-2 text-sm text-[var(--color-ink-soft)] cursor-pointer'>
            <input
              type='checkbox'
              checked={play.shapes}
              onChange={(e) => onPlay({ shapes: e.target.checked })}
              className='w-4 h-4 accent-[var(--color-ink)]'
            />
            Shapes
          </label>
          <div className='flex items-center gap-2 text-sm text-[var(--color-ink-soft)]'>
            Notes
            <Segmented
              label='Where to show style notes'
              options={NOTES_IN}
              value={play.notes}
              onChange={(notes) => onPlay({ notes })}
            />
          </div>
          {onOpenVoicings && (
            <Button variant='ghost' size='md' className='px-2' onClick={onOpenVoicings}>
              Shapes by section
            </Button>
          )}
          {play.notes !== "side" && (
            <p className='w-full text-xs text-[var(--color-ink-soft)]'>
              {styleById(play.style).hint}.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Stepper({ label, onDown, onUp, downDisabled, upDisabled, children }) {
  return (
    <div className='flex items-center gap-2'>
      <span className='text-sm text-[var(--color-ink-soft)]'>{label}</span>
      <div className='flex items-center rounded-md border border-[var(--color-border)]'>
        <Button
          variant='ghost'
          size='icon'
          hitArea
          aria-label={`${label} down`}
          onClick={onDown}
          disabled={downDisabled}
        >
          <ChevronDown size={15} />
        </Button>
        {children}
        <Button
          variant='ghost'
          size='icon'
          hitArea
          aria-label={`${label} up`}
          onClick={onUp}
          disabled={upDisabled}
        >
          <ChevronUp size={15} />
        </Button>
      </div>
    </div>
  );
}
