import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Gauge,
  Music2,
  Timer,
  Hash,
  Type,
  Guitar,
} from "lucide-react";
import { createPortal } from "react-dom";
import {
  semitonesFromKeyToKey,
  transposeKey,
  getCapoDisplay,
} from "../../lib/transposition";
import { supabaseSongOps } from "../../lib/supabaseOps";
import { tapsToBpm } from "../../lib/metronome";
import { useMetronome } from "../../lib/useMetronome";
import { createPager, createScrollAccumulator } from "../../lib/autoScroll";
import { useWakeLock } from "../../lib/wakeLock";
import { usePerformSurface } from "../../lib/stageChrome";
import { beatsIn } from "../../lib/meter";
import BeatIndicator from "../song/BeatIndicator";
import MeterSelect from "../song/MeterSelect";
import {
  useKeyboardControls,
  useDisplaySettings,
  useLocalStorage,
} from "../../lib/hooks";
import { cycleNashville, normalizeNashville } from "../../lib/nashville";
import { estimateSongSeconds, formatDuration } from "../../lib/songDuration";
import SongRenderer from "../song/SongRenderer";
import EgStagePanel from "../song/EgStagePanel";
import { usePlayStyle } from "../../lib/usePlayStyle";
import { useSavedShapes } from "../../lib/useOwnShapes";
import { styleIn } from "../../lib/voicings/worship";
import { chartNotes } from "../../lib/playStyles";
import { useAuth } from "../../lib/AuthContext";
import { useChartLeads, useEgParts, useSetlistEgParts, useSetlistPlayers, useSongBpm, useSongMeter } from "../../lib/egHooks";
import { Button, Tooltip, Badge } from "../ui";

function slotDisplay(slot) {
  const song = slot.song;
  const semitones =
    slot.chosen_key && song?.original_key
      ? semitonesFromKeyToKey(song.original_key, slot.chosen_key)
      : 0;
  const displayKey = slot.chosen_key || song?.original_key || null;
  const capo = slot.capo || 0;
  const shapeSemitones = semitones - capo;
  const shapeKey =
    capo > 0 && displayKey ? transposeKey(displayKey, -capo) : displayKey;
  return { displayKey, capo, shapeSemitones, shapeKey };
}

/**
 * SetlistPerformer, full-screen, hands-free performance flow for a whole setlist.
 * Prev/next buttons change song; arrow keys or a Bluetooth page pedal scroll the
 * chart first and change song at its end,
 * carries each slot's key + capo, auto-scrolls, and has a built-in metronome.
 */
export default function SetlistPerformer({ setlist, slots, onClose }) {
  const { fontSize, setFontSize } = useDisplaySettings();
  const playable = (slots || []).filter((s) => s.song);
  const [index, setIndex] = useState(0);
  const [nashville, setNashville] = useState(false);

  const scrollRef = useRef(null);
  const chartRef = useRef(null);
  const [scrolling, setScrolling] = useState(false);
  const [manualSpeed, setManualSpeed] = useState(28);
  const [bpmSync, setBpmSync] = useState(false);
  const [bpmSpeed, setBpmSpeed] = useState(28);
  const speedRef = useRef(28);

  const slot = playable[index];
  const song = slot?.song;

  // Electric parts: load the whole set up front, so later songs don't depend on
  // the venue's wifi. An assigned player starts on their own part.
  const { userId, canEditSong } = useAuth();
  const [egOpen, setEgOpen] = useLocalStorage("cv-eg-stage", false);
  const setSongs = useMemo(() => (slots || []).map((s) => s.song), [slots]);
  useSetlistEgParts(setSongs);
  const { players } = useSetlistPlayers(setlist?.id);
  const assignedPart =
    players.find((p) => userId && p.user_id === userId)?.part_name || null;

  // Style notes chosen for the chart carry over to the stage.
  const [play] = usePlayStyle();
  const { plan } = useSavedShapes(song, play.style);
  const sectionNotes = useMemo(
    () =>
      play.on && play.notes === "chart"
        ? chartNotes(song?.parsed_content, styleIn(plan, play.style))
        : null,
    [play, song?.parsed_content, plan],
  );
  const { parts } = useEgParts(song);
  const slotKey = slot ? slotDisplay(slot) : {};
  const leads = useChartLeads(song, parts, {
    semitones: (slotKey.shapeSemitones || 0) + (slotKey.capo || 0),
    displayKey: slotKey.displayKey,
    capo: slotKey.capo,
    playable: false,
  });

  // Keep the screen awake for the whole set; hide floating app chrome.
  useWakeLock(true);
  usePerformSurface(true);

  // Metronome
  const tapsRef = useRef([]);
  const [meter, setMeter] = useSongMeter(song, canEditSong(song));
  const beatsPerBar = beatsIn(meter);
  // Band tempo when set; edits persist (see useSongBpm).
  const [bpm, setBpm] = useSongBpm(song, canEditSong(song));
  const {
    metroOn,
    toggle: toggleMetro,
    subscribeBeat,
  } = useMetronome({ bpm, beatsPerBar });

  // BPM-synced scroll: derive px/s so the chart scrolls over the song's
  // estimated single-pass length at the current tempo.
  const durationSec = song ? estimateSongSeconds(song, bpm, beatsPerBar) : 0;
  const recomputeBpmSpeed = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const scrollable = el.scrollHeight - el.clientHeight;
    if (scrollable > 0 && durationSec > 0) setBpmSpeed(scrollable / durationSec);
  }, [durationSec]);
  const activeSpeed = bpmSync ? bpmSpeed : manualSpeed;
  speedRef.current = activeSpeed;

  // Refresh derived speed when synced, on tempo change, or on song change.
  useEffect(() => {
    if (bpmSync) recomputeBpmSpeed();
  }, [bpmSync, recomputeBpmSpeed, index]);

  const goTo = useCallback(
    (next) => {
      setIndex(Math.max(0, Math.min(playable.length - 1, next)));
    },
    [playable.length],
  );

  const onNext = useCallback(() => goTo(index + 1), [goTo, index]);
  const onPrev = useCallback(() => goTo(index - 1), [goTo, index]);
  const toggleScroll = useCallback(() => {
    if (bpmSync) recomputeBpmSpeed();
    setScrolling((s) => !s);
  }, [bpmSync, recomputeBpmSpeed]);

  // Foot pedal: page through the chart, and change song only from its end (or,
  // going back, from its top, landing on the end of the song before).
  const [pager] = useState(createPager);
  const landAtEndRef = useRef(false);
  const chartEnd = () => {
    const el = scrollRef.current;
    const bottom = chartRef.current?.getBoundingClientRect().bottom ?? 0;
    return bottom - el.getBoundingClientRect().top + el.scrollTop + 24;
  };
  const page = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    const top = pager.press({
      top: el.scrollTop,
      now: performance.now(),
      view: el.clientHeight,
      end: chartEnd(),
      dir,
    });
    if (top == null) {
      landAtEndRef.current = dir < 0 && index > 0;
      goTo(index + dir);
      return;
    }
    const jump =
      scrolling || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (jump) pager.reset(); // already there
    el.scrollTo({ top, behavior: jump ? "auto" : "smooth" });
  };

  useKeyboardControls({
    onNext: () => page(1),
    onPrev: () => page(-1),
    onToggle: toggleScroll,
    enabled: true,
  });

  // Esc closes
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Reset scroll when the song changes; mark it played. Keyed on the id: saving
  // a tempo replaces the song object and must not jump the chart to the top.
  const songId = song?.id;
  useEffect(() => {
    if (!songId) return;
    tapsRef.current = [];
    pager.reset();
    const el = scrollRef.current;
    el?.scrollTo({ top: landAtEndRef.current ? Math.max(0, chartEnd() - el.clientHeight) : 0 });
    landAtEndRef.current = false;
    setScrolling(false);
    supabaseSongOps.markPlayed(songId).catch(() => {});
  }, [index, songId, pager]);

  // Auto-scroll the content container.
  useEffect(() => {
    if (!scrolling) return undefined;
    let raf;
    let last = null;
    // Float accumulator: scrollTop rounds to device pixels, so slow speeds
    // would otherwise never move.
    const acc = createScrollAccumulator();
    const step = (ts) => {
      if (last == null) last = ts;
      const dt = (ts - last) / 1000;
      last = ts;
      const el = scrollRef.current;
      if (el) {
        const px = acc.step(el.scrollTop, speedRef.current * dt);
        if (px) el.scrollTop += px;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
          setScrolling(false);
          return;
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [scrolling]);

  const nudgeBpm = (d) => setBpm((b) => Math.max(30, Math.min(300, b + d)));
  const tap = () => {
    const now = performance.now();
    const taps = tapsRef.current;
    if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(now);
    const next = tapsToBpm(taps);
    if (next) setBpm(next);
  };

  if (!song) return null;
  const { displayKey, capo, shapeSemitones, shapeKey } = slotDisplay(slot);
  const capoHint =
    displayKey && capo > 0 ? getCapoDisplay(displayKey, capo) : null;

  return createPortal(
    <div
      className='fixed inset-0 z-[60] bg-[var(--color-bg)] flex flex-col'
      role='dialog'
      aria-modal='true'
      aria-label={`Performing ${song.title}`}
    >
      {/* ── Top bar ─────────────────────────────────────────────── */}
      {/* Safe-area padding keeps Exit clear of the notch / status bar. */}
      <div
        className='flex items-center gap-3 px-4 border-b border-[var(--color-border)] shrink-0 safe-top safe-x'
        style={{ height: "calc(3rem + env(safe-area-inset-top, 0px))" }}
      >
        <span className='text-xs font-mono text-[var(--color-ink-muted)] tabular-nums shrink-0'>
          {index + 1}/{playable.length}
        </span>
        <div className='min-w-0 flex-1'>
          <div className='flex items-baseline gap-2'>
            <h2 className='font-mono text-sm font-bold text-[var(--color-ink)] truncate'>
              {song.title}
            </h2>
            {displayKey && (
              <Badge variant='key'>
                {displayKey}
                {capo > 0 ? ` · capo ${capo}` : ""}
              </Badge>
            )}
          </div>
          {song.artist && (
            <p className='text-[10px] text-[var(--color-ink-muted)] truncate'>
              {song.artist}
            </p>
          )}
        </div>

        {/* Font size */}
        <div className='hidden sm:flex items-center gap-1'>
          <Type size={12} className='text-[var(--color-ink-muted)]' />
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Smaller text'
            onClick={() => setFontSize((s) => Math.max(10, s - 1))}
            disabled={fontSize <= 10}
          >
            −
          </Button>
          <span className='w-8 text-center font-mono text-[11px]'>
            {fontSize}px
          </span>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Larger text'
            onClick={() => setFontSize((s) => Math.min(28, s + 1))}
            disabled={fontSize >= 28}
          >
            +
          </Button>
        </div>

        <Tooltip
          content={
            !song.original_key
              ? "Set a key to use Nashville"
              : normalizeNashville(nashville) === "off"
                ? "Nashville numbers"
                : normalizeNashville(nashville) === "numbers"
                  ? "Numbers above chords"
                  : "Hide Nashville numbers"
          }
        >
          <Button
            variant={
              normalizeNashville(nashville) !== "off" ? "primary" : "ghost"
            }
            size='icon-sm'
            hitArea
            onClick={() => setNashville(cycleNashville)}
            disabled={!displayKey}
          >
            <Hash size={14} />
            {normalizeNashville(nashville) === "both" && (
              <span className='text-[9px] font-bold leading-none ml-0.5'>
                +
              </span>
            )}
          </Button>
        </Tooltip>

        <Tooltip content={egOpen ? "Hide electric guitar" : "Show electric part and play style"}>
          <Button
            variant={egOpen ? "primary" : "ghost"}
            size='icon-sm'
            hitArea
            aria-pressed={egOpen}
            aria-label='Electric guitar part'
            onClick={() => setEgOpen((v) => !v)}
          >
            <Guitar size={14} />
          </Button>
        </Tooltip>

        <Button
          variant='ghost'
          size='icon-sm'
          hitArea
          onClick={onClose}
          title='Exit (Esc)'
          aria-label='Exit performance'
        >
          <X size={16} />
        </Button>
      </div>

      {capoHint && (
        <div className='px-4 py-1 text-[10px] text-[var(--color-ink-muted)] font-mono border-b border-[var(--color-border)] shrink-0 safe-x'>
          {capoHint}
        </div>
      )}

      {/* ── Scrollable chart ────────────────────────────────────── */}
      <div className='flex-1 min-h-0 flex flex-col md:flex-row'>
      <div ref={scrollRef} onWheel={pager.reset} onTouchMove={pager.reset} className='flex-1 min-h-0 overflow-y-auto px-5 py-6 safe-x'>
        <div className='max-w-3xl mx-auto'>
          <div ref={chartRef}>
          <SongRenderer
            key={slot.id}
            parsedContent={song.parsed_content}
            semitones={shapeSemitones}
            targetKey={shapeKey}
            fontSize={fontSize}
            nashville={nashville}
            sectionNotes={sectionNotes}
            sectionLeads={play.leads ? leads : null}
          />
          </div>
          {/* tail space so the last lines can scroll up into view */}
          <div className='h-[40vh]' />
        </div>
      </div>
      {egOpen && (
        <aside className='h-[42%] md:h-auto md:w-[380px] shrink-0 border-t md:border-t-0 md:border-l border-[var(--color-border)]'>
          <EgStagePanel
            key={slot.id}
            song={song}
            semitones={
              displayKey && song.original_key
                ? semitonesFromKeyToKey(song.original_key, displayKey)
                : 0
            }
            displayKey={displayKey}
            assignedPart={assignedPart}
            bpm={song.bpm}
          />
        </aside>
      )}
      </div>

      {/* ── Bottom control bar ──────────────────────────────────── */}
      <div
        className='flex items-center justify-between gap-3 px-3 sm:px-4 border-t border-[var(--color-border)] bg-[var(--color-bg-warm)] shrink-0 safe-bottom safe-x'
        style={{ height: "calc(4rem + env(safe-area-inset-bottom, 0px))" }}
      >
        {/* Prev */}
        <Button
          variant='secondary'
          size='md'
          hitArea
          aria-label='Previous song'
          onClick={onPrev}
          disabled={index <= 0}
        >
          <ChevronLeft size={16} />{" "}
          <span className='hidden sm:inline'>Prev</span>
        </Button>

        {/* Center cluster: scroll + metronome */}
        <div className='flex items-center gap-3 sm:gap-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
          <div className='flex items-center gap-1.5 shrink-0'>
            <Tooltip
              content={
                scrolling ? "Pause scroll (space)" : "Auto-scroll (space)"
              }
            >
              <Button
                variant={scrolling ? "primary" : "secondary"}
                size='icon-sm'
                hitArea
                aria-pressed={scrolling}
                onClick={toggleScroll}
              >
                {scrolling ? <Pause size={14} /> : <Play size={14} />}
              </Button>
            </Tooltip>
            <Tooltip
              content={
                bpmSync ? "Synced to tempo" : "Sync scroll speed to tempo"
              }
            >
              <Button
                variant={bpmSync ? "primary" : "secondary"}
                size='icon-sm'
                hitArea
                aria-pressed={bpmSync}
                onClick={() => setBpmSync((v) => !v)}
              >
                <Timer size={14} />
              </Button>
            </Tooltip>
            {bpmSync ? (
              <span className='text-[11px] font-mono text-[var(--color-ink-soft)] tabular-nums whitespace-nowrap'>
                ~{formatDuration(durationSec)}
              </span>
            ) : (
              <>
                <Gauge size={13} className='text-[var(--color-ink-muted)]' />
                <input
                  type='range'
                  min={6}
                  max={120}
                  step={2}
                  value={manualSpeed}
                  onChange={(e) => setManualSpeed(Number(e.target.value))}
                  className='w-16 sm:w-24 accent-[var(--color-accent)]'
                  title={`Scroll ${manualSpeed}px/s`}
                  aria-label='Scroll speed'
                  aria-valuetext={`${manualSpeed} pixels per second`}
                />
              </>
            )}
          </div>

          <div className='w-px h-6 bg-[var(--color-border)] shrink-0' />

          <div className='flex items-center gap-1.5 shrink-0'>
            <Tooltip content={metroOn ? "Stop metronome" : "Start metronome"}>
              <Button
                variant={metroOn ? "primary" : "secondary"}
                size='icon-sm'
                hitArea
                aria-pressed={metroOn}
                onClick={toggleMetro}
              >
                <Music2 size={14} />
              </Button>
            </Tooltip>
            <Button
              variant='ghost'
              size='icon-sm'
              hitArea
              aria-label='Decrease tempo'
              onClick={() => nudgeBpm(-1)}
              disabled={bpm <= 30}
            >
              −
            </Button>
            <span
              className='w-12 text-center font-mono text-sm font-semibold tabular-nums'
              aria-live='polite'
            >
              {bpm}
              <span className='text-[9px] text-[var(--color-ink-muted)] ml-0.5'>
                bpm
              </span>
            </span>
            <Button
              variant='ghost'
              size='icon-sm'
              hitArea
              aria-label='Increase tempo'
              onClick={() => nudgeBpm(1)}
              disabled={bpm >= 300}
            >
              +
            </Button>
            <Button
              variant='secondary'
              size='sm'
              hitArea
              aria-label='Tap tempo'
              onClick={tap}
            >
              Tap
            </Button>
            <MeterSelect value={meter} onChange={setMeter} />
            {/* Owns its own beat state so the chart doesn't re-render per beat. */}
            <BeatIndicator
              subscribe={subscribeBeat}
              beatsPerBar={beatsPerBar}
              active={metroOn}
              className='hidden sm:flex ml-1'
            />
          </div>
        </div>

        {/* Next */}
        <Button
          variant='secondary'
          size='md'
          hitArea
          aria-label='Next song'
          onClick={onNext}
          disabled={index >= playable.length - 1}
        >
          <span className='hidden sm:inline'>Next</span>{" "}
          <ChevronRight size={16} />
        </Button>
      </div>
    </div>,
    document.body,
  );
}
