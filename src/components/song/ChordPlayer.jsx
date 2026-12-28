import { useEffect, useRef, useState } from "react";
import { Play, Pause, X, Music4, Repeat, Timer } from "lucide-react";
import { createProgressionPlayer } from "../../lib/voicings/audio";
import { Button, Tooltip, Select } from "../ui";

/**
 * ChordPlayer, sticky bar that strums the song's chord progression at tempo
 * through the Tone.js synth. A practice backing track: hear the changes,
 * play along. Uses the sounding chords (post-transpose), not the capo shapes.
 *
 * Props:
 *   chords   string[]   , ordered chord names to play
 *   sections [{label,start,end}] , optional ranges for section looping
 *   bpm      number     , tempo (shared with the perform bar)
 *   beatsPerBar number   , from the song's time signature; a chord lasts one bar
 *   raised   boolean    , lift above the perform bar when both are open
 *                          (stacks on the bar's measured height, which the
 *                          PerformBar publishes as --perform-bar-h)
 *   onClose  () => void
 */
export default function ChordPlayer({
  chords = [],
  sections = [],
  bpm = 100,
  beatsPerBar = 4,
  raised = false,
  onClose,
}) {
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [count, setCount] = useState(0); // count-in ticks remaining (0 = not counting)
  const [beatsPerChord, setBeatsPerChord] = useState(beatsPerBar);
  const [loop, setLoop] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [sectionIdx, setSectionIdx] = useState(-1); // -1 = whole song
  const playerRef = useRef(null);
  const loopRef = useRef(loop);
  loopRef.current = loop;

  const stop = () => {
    playerRef.current?.stop();
    playerRef.current = null;
    setPlaying(false);
    setCurrent(-1);
    setCount(0);
  };

  // Tear down on unmount or when the inputs that define the progression change.
  useEffect(() => stop, []);
  useEffect(() => {
    if (playing) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart is intentional only on progression/tempo change
  }, [chords, bpm, beatsPerBar, beatsPerChord, sectionIdx]);
  useEffect(() => setBeatsPerChord(beatsPerBar), [beatsPerBar]);

  const start = () => {
    if (!chords.length) return;
    const sec = sectionIdx >= 0 ? sections[sectionIdx] : null;
    const player = createProgressionPlayer({
      chords,
      bpm,
      beatsPerChord,
      beatsPerBar,
      countInBeats: countIn ? beatsPerBar : 0,
      startIndex: sec ? sec.start : 0,
      endIndex: sec ? sec.end : null,
      onStep: (i) => {
        setCount(0);
        setCurrent(i);
      },
      onCount: (n) => setCount(n),
      onEnd: () => {
        if (loopRef.current) {
          start();
        } else {
          setPlaying(false);
          setCurrent(-1);
          setCount(0);
        }
      },
    });
    playerRef.current = player;
    player.start();
    setPlaying(true);
  };

  const toggle = () => (playing ? stop() : start());

  const currentChord = current >= 0 ? chords[current] : null;
  const nextChord =
    current >= 0 && current + 1 < chords.length ? chords[current + 1] : null;

  if (!chords.length) return null;

  return (
    <div
      className='no-print fixed inset-x-0 z-30 flex justify-center px-3 pointer-events-none safe-x'
      style={{
        bottom: `calc(${raised ? "var(--perform-bar-h, 3.75rem)" : "0px"} + var(--practice-bar-h, 0px))`,
        // The perform bar below already clears the home indicator.
        paddingBottom: raised
          ? "0.75rem"
          : "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
      }}
    >
      {/* Wraps onto two rows on narrow phones so Loop/Close never fall off-screen. */}
      <div className='pointer-events-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-2 px-3 sm:px-4 py-2.5 rounded-xl bg-[var(--color-bg-warm)] border border-[var(--color-border)] shadow-lg max-w-full'>
        <Tooltip content={playing ? "Stop" : "Play chords"}>
          <Button
            variant={playing ? "primary" : "secondary"}
            size='icon-sm'
            hitArea
            onClick={toggle}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </Button>
        </Tooltip>

        <Music4 size={13} className='text-[var(--color-ink-muted)] shrink-0' />

        {/* Current chord + upcoming strip */}
        <div className='flex items-center gap-1.5 overflow-hidden'>
          {count > 0 ? (
            <span className='font-mono text-base font-bold text-[var(--color-ink)] min-w-[2.5rem]'>
              {count}…
            </span>
          ) : playing && currentChord ? (
            <>
              <span className='font-mono text-base font-bold text-[var(--color-accent-text)] min-w-[2.5rem]'>
                {currentChord}
              </span>
              {nextChord && (
                <span className='font-mono text-xs text-[var(--color-ink-muted)] hidden sm:inline'>
                  → {nextChord}
                </span>
              )}
            </>
          ) : (
            <span className='text-xs text-[var(--color-ink-muted)] whitespace-nowrap'>
              {chords.length} chords · {bpm} bpm
            </span>
          )}
        </div>

        <div className='w-px h-6 bg-[var(--color-border)] hidden sm:block' />

        {/* Beats per chord */}
        <div className='flex items-center gap-1.5'>
          <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide hidden sm:inline'>
            Beats
          </span>
          <Select
            value={beatsPerChord}
            onChange={(e) => setBeatsPerChord(Number(e.target.value))}
            className='h-7 w-14 text-xs py-0'
            aria-label='Beats per chord'
          >
            {[1, 2, 3, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </div>

        <Tooltip content={countIn ? "Count-in on" : "Count-in (1 bar)"}>
          <Button
            variant={countIn ? "primary" : "secondary"}
            size='icon-sm'
            aria-pressed={countIn}
            onClick={() => setCountIn((c) => !c)}
          >
            <Timer size={13} />
          </Button>
        </Tooltip>

        {sections.length > 0 && (
          <Select
            value={sectionIdx}
            onChange={(e) => setSectionIdx(Number(e.target.value))}
            className='h-7 w-24 sm:w-28 text-xs py-0'
            title='Loop a section'
            aria-label='Loop a section'
          >
            <option value={-1}>Whole song</option>
            {sections.map((s, i) => (
              <option key={i} value={i}>
                {s.label}
              </option>
            ))}
          </Select>
        )}

        <Tooltip content={loop ? "Looping" : "Loop"}>
          <Button
            variant={loop ? "primary" : "secondary"}
            size='icon-sm'
            aria-pressed={loop}
            onClick={() => setLoop((l) => !l)}
          >
            <Repeat size={13} />
          </Button>
        </Tooltip>

        {onClose && (
          <>
            <div className='w-px h-6 bg-[var(--color-border)] hidden sm:block' />
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={onClose}
              title='Close chord player'
              aria-label='Close chord player'
            >
              <X size={14} />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
