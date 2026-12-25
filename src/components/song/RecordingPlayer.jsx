import { useState } from "react";
import { ArrowRight, Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { clockText } from "../../lib/practice";
import { MAX_SHIFT, MAX_SHIFT_SECONDS, clampShift } from "../../lib/shift";
import { loopReady, NO_LOOP } from "../../lib/useRecordingPlayer";
import { Button, Input } from "../ui";

const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
const ROUNDS = [1, 2, 4];

/** Move a recording a semitone at a time. */
export function SemitoneStepper({ value, onChange, disabled = false }) {
  const step = (by) => onChange(clampShift(value + by));
  return (
    <span className='inline-flex items-center gap-1' role='group' aria-label='Semitones'>
      <Button
        variant='secondary'
        size='icon-sm'
        hitArea
        aria-label='Down a semitone'
        disabled={disabled || value <= -MAX_SHIFT}
        onClick={() => step(-1)}
      >
        <Minus size={12} />
      </Button>
      <span className='min-w-[6.5rem] text-center text-sm tabular-nums' aria-live='polite'>
        {value > 0 ? `+${value}` : value} semitone{Math.abs(value) === 1 ? "" : "s"}
      </span>
      <Button
        variant='secondary'
        size='icon-sm'
        hitArea
        aria-label='Up a semitone'
        disabled={disabled || value >= MAX_SHIFT}
        onClick={() => step(1)}
      >
        <Plus size={12} />
      </Button>
    </span>
  );
}

/**
 * The recording's own key (heard, or corrected in the list) next to the key it
 * plays in now. `note` goes after it; `onRefresh` starts the recording over.
 */
export function KeyReadout({ player, original, choices, unheard, heard, note, onOriginal, onRefresh }) {
  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[var(--color-ink-soft)]'>
      <label className='flex items-center gap-2'>
        Original key
        <select
          value={original || ""}
          onChange={(e) => onOriginal(e.target.value)}
          className='h-9 px-2 text-sm border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]'
        >
          {!original && <option value=''>{unheard || player.tooLong ? "Choose its key" : "Listening…"}</option>}
          {choices.map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {heard && (
        <span className='inline-flex items-center gap-3'>
          <ArrowRight size={14} className='shrink-0' aria-hidden='true' />
          <span role='status'>
            {player.shifting ? "Changing to" : "Now in"}{" "}
            <strong className='text-lg font-semibold text-[var(--color-ink)]'>{heard}</strong>
            {note && `, ${note}`}
          </span>
        </span>
      )}
      {!heard && player.shifting && <span role='status'>Changing key…</span>}
      <Button
        variant='ghost'
        size='sm'
        hitArea
        title='Load it again, listen for its key again and go back to the original key'
        onClick={onRefresh}
      >
        <RotateCcw size={12} /> Refresh
      </Button>
    </div>
  );
}

/**
 * Controls for a `useRecordingPlayer`. `children` (key controls) sit under the
 * position bar. Leave out `onLoopsChange` to hide named loops.
 */
export default function RecordingPlayer({ player, loops = [], onLoopsChange, children }) {
  const { playing, time, length, speed, loop, faster, round, tooLong } = player;
  const { toggle, seek, setSpeed, setLoop, setFaster } = player;
  const [loopName, setLoopName] = useState("");
  const ready = loopReady(loop);

  return (
    <>
      <div className='flex items-center gap-2'>
        <Button
          variant='primary'
          size='icon-sm'
          hitArea
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </Button>
        <input
          type='range'
          min={0}
          max={length || 0}
          step={0.1}
          value={Math.min(time, length || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          className='flex-1 min-w-0 accent-[var(--color-accent)]'
          aria-label='Position'
          aria-valuetext={clockText(time)}
        />
        <span className='font-mono text-xs text-[var(--color-ink-soft)] tabular-nums'>
          {clockText(time)} / {clockText(length)}
        </span>
      </div>

      {children}
      {tooLong && (
        <p className='text-sm text-[var(--color-ink-soft)]'>
          Changing key works up to {MAX_SHIFT_SECONDS / 60} minutes.
        </p>
      )}

      <div className='flex flex-wrap items-center gap-1' role='group' aria-label='Speed'>
        {SPEEDS.map((s) => (
          <Button
            key={s}
            variant={speed === s ? "primary" : "secondary"}
            size='sm'
            aria-pressed={speed === s}
            onClick={() => setSpeed(s)}
          >
            {Math.round(s * 100)}%
          </Button>
        ))}
        {!SPEEDS.includes(speed) && (
          <span className='text-xs tabular-nums text-[var(--color-ink)] ml-1'>
            Now {Math.round(speed * 100)}%
          </span>
        )}
      </div>

      <div className='flex flex-wrap items-center gap-1'>
        <Button variant='secondary' size='sm' onClick={() => setLoop({ a: time, b: null })}>
          Loop start{loop.a != null ? ` ${clockText(loop.a, 1)}` : ""}
        </Button>
        <Button
          variant='secondary'
          size='sm'
          disabled={loop.a == null || time - loop.a < 0.2}
          onClick={() => setLoop((l) => ({ ...l, b: time }))}
        >
          Loop end{loop.b != null ? ` ${clockText(loop.b, 1)}` : ""}
        </Button>
        {loop.a != null && (
          <Button variant='ghost' size='sm' onClick={() => setLoop(NO_LOOP)}>
            Clear loop
          </Button>
        )}
      </div>

      {ready && (
        <div className='flex flex-wrap items-center gap-2 text-sm text-[var(--color-ink-soft)]'>
          <label className='flex items-center gap-2'>
            Speed up
            <select
              value={faster}
              onChange={(e) => {
                const every = Number(e.target.value);
                setFaster(every);
                // Full speed has nowhere to go, so start slow.
                if (every && speed >= 1) setSpeed(0.6);
              }}
              className='h-8 px-2 text-sm border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]'
            >
              <option value={0}>Off</option>
              {ROUNDS.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "every time round" : `every ${n} times round`}
                </option>
              ))}
            </select>
          </label>
          {faster > 0 && (
            <span className='tabular-nums'>
              {speed >= 1
                ? "Full speed. Well done."
                : `${Math.round(speed * 100)}%, round ${round + 1}. Goes up 5% at a time.`}
            </span>
          )}
        </div>
      )}

      {ready && onLoopsChange && (
        <form
          className='flex flex-wrap gap-2'
          onSubmit={(e) => {
            e.preventDefault();
            const name = loopName.trim();
            if (!name) return;
            onLoopsChange((ls) => [...ls.filter((l) => l.name !== name), { name, ...loop }]);
            setLoopName("");
          }}
        >
          <Input
            value={loopName}
            onChange={(e) => setLoopName(e.target.value)}
            placeholder='Name this loop, e.g. Bridge lead'
            aria-label='Loop name'
            className='h-7 text-xs'
            containerClassName='w-56'
          />
          <Button type='submit' variant='secondary' size='sm' disabled={!loopName.trim()}>
            Save loop
          </Button>
        </form>
      )}
      {onLoopsChange && loops.length > 0 && (
        <div className='flex flex-wrap gap-1'>
          {loops.map((l) => (
            <span key={l.name} className='inline-flex items-center'>
              <Button
                variant='secondary'
                size='sm'
                onClick={() => {
                  setLoop({ a: l.a, b: l.b });
                  seek(l.a);
                }}
              >
                {l.name}
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={`Delete loop ${l.name}`}
                onClick={() => onLoopsChange((ls) => ls.filter((x) => x.name !== l.name))}
              >
                ×
              </Button>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
