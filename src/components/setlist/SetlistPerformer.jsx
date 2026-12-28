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
  Headphones,
  ChevronDown,
  ChevronsDown,
} from "lucide-react";
import { createPortal } from "react-dom";
import { getCapoDisplay } from "../../lib/transposition";
import { ownKey, slotDisplay, slotKeys, triedKey } from "../../lib/setlistKey";
import { supabaseSongOps } from "../../lib/supabaseOps";
import { tapsToBpm } from "../../lib/metronome";
import { useMetronome } from "../../lib/useMetronome";
import { createPager, createScrollAccumulator } from "../../lib/autoScroll";
import {
  ROW_MARGIN,
  askedColumns,
  columnsThatFit,
  createRowPager,
  lastPage,
  readAt,
  readingLength,
  rowOn,
  rowWith,
  scrollFor,
  STAGE_WIDEST,
} from "../../lib/stageColumns";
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
import { useSongAudio } from "../../lib/useSongAudio";
import { useSongShapes } from "../../lib/useSongShapes";
import { STYLES, styleIn } from "../../lib/voicings/worship";
import { chartNotes } from "../../lib/playStyles";
import { useAuth } from "../../lib/AuthContext";
import { useChartLeads, useEgParts, useSetlistEgParts, useSetlistPlayers, useSongBpm, useSongMeter } from "../../lib/egHooks";
import { Button, Tooltip } from "../ui";
import BestColumns from "../song/BestColumns";
import ColumnPicker from "../song/ColumnPicker";
import PanelResizer, { PANEL_WIDTH } from "./PanelResizer";
import SectionRail from "../song/SectionRail";
import SetAudioBar from "./SetAudioBar";


// Title, controls, recording and tempo bars, one row each.
const BARS = 250;

const SELECT =
  "h-8 px-1.5 text-sm rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] cursor-pointer";

/**
 * SetlistPerformer, full-screen, hands-free performance flow for a whole setlist.
 * Prev/next buttons change song; arrow keys or a Bluetooth page pedal scroll the
 * chart first and change song at its end,
 * carries each slot's key + capo, auto-scrolls, and has a built-in metronome.
 *
 * `practice` opens it with the recordings showing. Everything heard and shown is in
 * the setlist's key; another one can be tried here, and `onSaveKey(slotId, key)`
 * (resolves false when it failed) makes it the setlist's.
 */
export default function SetlistPerformer({ setlist, slots, practice = false, onSaveKey, onClose }) {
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

  // Columns, a section at a time, as many as asked for where the chart has room.
  const [wantColumns, setWantColumns] = useLocalStorage("cv-stage-columns", "auto");
  const [area, setArea] = useState({ view: 0, room: 1, width: 0, screen: 0 });
  const [best, setBest] = useState(0); // place in `layouts`
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(() => {
      const view = el.clientHeight - ROW_MARGIN;
      const room = columnsThatFit(el.offsetWidth, fontSize);
      const { paddingLeft, paddingRight } = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      // For "auto": less all the bars there can be, so opening one doesn't move the song.
      const screen = document.documentElement.clientHeight - BARS;
      const next = { view, room, width, screen };
      setArea((now) => (Object.keys(next).every((k) => now[k] === next[k]) ? now : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fontSize]);
  // 0 is a plain chart.
  const asked = askedColumns(wantColumns);
  const layouts = STAGE_WIDEST.slice(1, area.room + 1).map((most, i) => ({
    count: i + 1,
    width: Math.min(most, area.width),
  }));
  const wanted = Math.min(asked === "auto" ? best + 1 : asked, area.room);
  const columns = wanted > 1 ? wanted : 0;
  // The rows of columns: from their own top, and as scroll positions.
  const rowsRef = useRef([]);
  const scrollRows = useCallback(() => {
    const el = scrollRef.current;
    const box = chartRef.current?.querySelector("[data-stage-columns]");
    if (!el || !box) return [];
    const from = box.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - ROW_MARGIN;
    return rowsRef.current.map((r) => ({ ...r, top: r.top ? r.top + from : 0 }));
  }, []);
  // The line at the top of the screen. A new layout (more shapes, bigger text, the
  // audio bar opening) goes to wherever that has moved. Infinity: the last screen.
  const headRef = useRef(0);
  const keepRows = useCallback(
    (laidOut) => {
      rowsRef.current = laidOut;
      const rows = scrollRows();
      const row = rowWith(rows, headRef.current);
      if (row) scrollRef.current.scrollTop = headRef.current === Infinity ? lastPage(rows, area.view) : row.top;
    },
    [scrollRows, area.view],
  );
  const noteHead = () => {
    if (!columns) {
      headRef.current = 0; // or columns would go back to where they were last left
      return;
    }
    const row = rowOn(scrollRows(), scrollRef.current.scrollTop, area.view);
    if (row) headRef.current = row.first;
  };

  // Keys tried here, by slot: only for this visit unless saved.
  const [tried, setTried] = useState({});
  const [savingKey, setSavingKey] = useState(false);
  const { displayKey, capo, semitones, shapeSemitones, shapeKey } = slotDisplay(slot, tried[slot?.id]);
  const keys = slotKeys(slot, displayKey);
  // A key for the recording alone. Without one it is heard in the key on the chart,
  // which it goes back to whenever that changes.
  const [heardIn, setHeardIn] = useState({});
  const audioKey = heardIn[slot?.id] || null;
  const tryKey = (key) => {
    setTried((all) => ({ ...all, [slot.id]: triedKey(slot, key) }));
    setHeardIn((all) => ({ ...all, [slot.id]: null }));
  };
  const stepKey = (by) => tryKey(keys[(keys.indexOf(displayKey) + by + 12) % 12]);
  const saveKey = async () => {
    setSavingKey(true);
    if ((await onSaveKey(slot.id, displayKey)) !== false)
      setTried((all) => ({ ...all, [slot.id]: null }));
    setSavingKey(false);
  };

  // Electric parts: load the whole set up front, so later songs don't depend on
  // the venue's wifi. An assigned player starts on their own part.
  const { userId, canEditSong } = useAuth();
  const [egOpen, setEgOpen] = useLocalStorage("cv-eg-stage", false);
  const [egWidth, setEgWidth] = useLocalStorage("cv-eg-width", PANEL_WIDTH);
  const setSongs = useMemo(() => (slots || []).map((s) => s.song), [slots]);
  useSetlistEgParts(setSongs);
  const { players } = useSetlistPlayers(setlist?.id);
  const assignedPart =
    players.find((p) => userId && p.user_id === userId)?.part_name || null;

  // The play style, its shapes and its notes are the ones used on the song page.
  const [play, setPlay] = usePlayStyle();
  const shapesShown = play.on && play.shapes;
  const rearranged = !!slot?.fullSong && slot.fullSong !== song;
  const shapes = useSongShapes({
    song,
    semitones: shapeSemitones,
    targetKey: shapeKey,
    style: play.style,
    enabled: shapesShown,
    rearranged,
  });
  const { plan } = shapes;
  // Choose by section here; changing single chords belongs on the song page.
  const stageShapes = {
    ...shapes,
    step: null,
    setSection: rearranged ? null : shapes.setSection,
    customised: !!shapes.undo && shapes.customised,
    canReset: false,
  };
  const sectionNotes = useMemo(
    () =>
      play.on && play.notes === "chart"
        ? chartNotes(song?.parsed_content, styleIn(plan, play.style))
        : null,
    [play, song?.parsed_content, plan],
  );
  const { parts } = useEgParts(song);
  const leads = useChartLeads(song, parts, { semitones, displayKey, capo, playable: false });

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
    const scrollable = columns ? readingLength(rowsRef.current) : el.scrollHeight - el.clientHeight;
    if (scrollable > 0 && durationSec > 0) setBpmSpeed(scrollable / durationSec);
  }, [durationSec, columns]);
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

  // Recordings. Changing song while one plays carries on with the next one's.
  const [audioOpen, setAudioOpen] = useState(practice);
  const [playOn, setPlayOn] = useLocalStorage("cv-set-play-on", false);
  const audio = useSongAudio(audioOpen ? song?.id : null, audioKey || displayKey, {
    visit: slot?.id,
    follow: true,
    onEnded: () => {
      if (!playOn || index >= playable.length - 1) return;
      audio.carryOn();
      goTo(index + 1);
    },
  });
  const moveTo = (next) => {
    if (next < 0 || next >= playable.length || next === index) return;
    if (audio.player.playing) audio.carryOn();
    goTo(next);
  };
  const onNext = () => moveTo(index + 1);
  const onPrev = () => moveTo(index - 1);
  const toggleScroll = useCallback(() => {
    if (bpmSync) recomputeBpmSpeed();
    setScrolling((s) => !s);
  }, [bpmSync, recomputeBpmSpeed]);

  // Foot pedal: page through the chart, and change song only from its end (or,
  // going back, from its top, landing on the end of the song before).
  const [linePager] = useState(createPager);
  const [rowPager] = useState(createRowPager);
  const pager = columns ? rowPager : linePager;
  const landAtEndRef = useRef(false);
  const chartEnd = () => {
    const el = scrollRef.current;
    const bottom = chartRef.current?.getBoundingClientRect().bottom ?? 0;
    return bottom - el.getBoundingClientRect().top + el.scrollTop + 24;
  };
  const page = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    const press = { top: el.scrollTop, now: performance.now(), dir };
    const top = columns
      ? pager.press({ ...press, rows: scrollRows(), view: area.view })
      : pager.press({ ...press, view: el.clientHeight, end: chartEnd() });
    if (top == null) {
      landAtEndRef.current = dir < 0 && index > 0;
      moveTo(index + dir);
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

  const lastPlace = useRef(null);
  lastPlace.current = () => {
    const el = scrollRef.current;
    if (!columns) return Math.max(0, chartEnd() - el.clientHeight);
    return lastPage(scrollRows(), area.view);
  };

  // Reset scroll when the song changes; mark it played. Keyed on the id: saving
  // a tempo replaces the song object and must not jump the chart to the top.
  const songId = song?.id;
  useEffect(() => {
    if (!songId) return;
    tapsRef.current = [];
    linePager.reset();
    rowPager.reset();
    scrollRef.current?.scrollTo({ top: 0 });
    headRef.current = landAtEndRef.current ? Infinity : 0;
    if (landAtEndRef.current) {
      // A frame later: columns are only placed once their lines are measured.
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: lastPlace.current() }));
    }
    landAtEndRef.current = false;
    setScrolling(false);
    // Practising a song isn't playing it.
    if (!practice) supabaseSongOps.markPlayed(songId).catch(() => {});
  }, [index, songId, linePager, rowPager, practice]);

  // Auto-scroll the content container.
  useEffect(() => {
    if (!scrolling) return undefined;
    let raf;
    let last = null;
    // Float accumulator: scrollTop rounds to device pixels, so slow speeds
    // would otherwise never move.
    const acc = createScrollAccumulator();
    // In columns: how much has been read, and where that left the chart.
    let read = 0;
    let at = null;
    const step = (ts) => {
      if (last == null) last = ts;
      const dt = (ts - last) / 1000;
      last = ts;
      const el = scrollRef.current;
      if (el && columns) {
        const rows = scrollRows();
        if (at == null || Math.abs(el.scrollTop - at) > 2) read = readAt(rows, el.scrollTop, area.view);
        read += speedRef.current * dt;
        if (read >= readingLength(rows)) {
          setScrolling(false);
          return;
        }
        const to = scrollFor(rows, read, area.view, el.scrollTop);
        if (to !== el.scrollTop) el.scrollTop = to;
        at = el.scrollTop;
      } else if (el) {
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
  }, [scrolling, columns, area.view, scrollRows]);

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
        {/* The title opens the song list: a picker lies over it. */}
        <div className='relative min-w-0 flex-1 rounded focus-within:ring-2 focus-within:ring-[var(--color-accent)]'>
          <div className='flex items-center gap-1'>
            <h2 className='font-mono text-sm font-bold text-[var(--color-ink)] truncate'>
              {song.title}
            </h2>
            <ChevronDown size={14} className='shrink-0 text-[var(--color-ink-soft)]' />
          </div>
          <select
            aria-label='Go to song'
            value={index}
            onChange={(e) => {
              moveTo(Number(e.target.value));
              e.target.blur(); // or a page pedal would change it
            }}
            className='absolute inset-0 w-full h-full opacity-0 cursor-pointer'
          >
            {playable.map((s, i) => {
              const { displayKey: inKey } = slotDisplay(s, tried[s.id]);
              return (
                <option key={s.id} value={i}>
                  {i + 1}. {s.song.title}{inKey ? ` (${inKey})` : ""}
                </option>
              );
            })}
          </select>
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

      {/* ── Key, notes, recording ───────────────────────────────── */}
      <div className='flex flex-wrap items-center gap-x-2 sm:gap-x-4 gap-y-2 px-3 sm:px-4 py-1.5 border-b border-[var(--color-border)] shrink-0 safe-x'>
        {keys.length > 0 ? (
          <div className='flex items-center gap-1' role='group' aria-label='Key'>
            <span className='hidden sm:inline text-sm text-[var(--color-ink-soft)] mr-1'>Key</span>
            <Button variant='secondary' size='icon-sm' hitArea aria-label='Key down' onClick={() => stepKey(-1)}>
              −
            </Button>
            <select
              aria-label='Key'
              value={displayKey}
              onChange={(e) => {
                tryKey(e.target.value);
                e.target.blur();
              }}
              className={`${SELECT} font-semibold`}
            >
              {keys.map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </select>
            <Button variant='secondary' size='icon-sm' hitArea aria-label='Key up' onClick={() => stepKey(1)}>
              +
            </Button>
          </div>
        ) : (
          <span className='text-sm text-[var(--color-ink-soft)]'>
            {displayKey ? `Key ${displayKey}` : "No key set"}
          </span>
        )}
        <label className='flex items-center gap-2 text-sm text-[var(--color-ink-soft)]'>
          <span className='hidden sm:inline'>Notes</span>
          <select
            aria-label='Notes to show'
            value={play.on ? play.style : "off"}
            onChange={(e) => {
              const style = e.target.value;
              setPlay(style === "off" ? { on: false } : { on: true, shapes: true, style });
              e.target.blur();
            }}
            className={SELECT}
          >
            <option value='off'>Chords only</option>
            {STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <ColumnPicker value={asked} onChange={setWantColumns} room={area.room} shown={columns || 1} />
        <Button
          variant={audioOpen ? "primary" : "secondary"}
          size='md'
          className='px-2.5 sm:px-3 ml-auto'
          aria-pressed={audioOpen}
          onClick={() => setAudioOpen((o) => !o)}
        >
          <Headphones size={14} className='hidden sm:block' /> Audio
        </Button>
        {tried[slot.id] && (
          <div className='w-full flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-soft)]'>
            Trying {displayKey}. The setlist says {slotDisplay(slot).displayKey}.
            <Button variant='secondary' size='sm' loading={savingKey} onClick={saveKey}>
              Save {displayKey} to the setlist
            </Button>
            <Button variant='ghost' size='sm' onClick={() => tryKey(slotDisplay(slot).displayKey)}>
              Back to {slotDisplay(slot).displayKey}
            </Button>
          </div>
        )}
      </div>

      {capoHint && (
        <div className='px-4 py-1 text-[10px] text-[var(--color-ink-muted)] font-mono border-b border-[var(--color-border)] shrink-0 safe-x'>
          {capoHint}
        </div>
      )}

      {asked === "auto" && area.room > 1 && (
        <BestColumns
          key={slot.id}
          layouts={layouts}
          view={area.screen}
          onBest={setBest}
          parsedContent={song.parsed_content}
          semitones={shapeSemitones}
          targetKey={shapeKey}
          nashville={nashville}
          sectionNotes={sectionNotes}
          sectionLeads={play.leads ? leads : null}
          voicings={shapesShown}
          shapes={stageShapes}
        />
      )}

      {/* ── Scrollable chart ────────────────────────────────────── */}
      <div className='flex-1 min-h-0 flex flex-col md:flex-row'>
      <div className='flex-1 min-h-0 min-w-0 flex'>
      <SectionRail
        key={slot.id}
        content={song.parsed_content}
        scrollRef={scrollRef}
        chartRef={chartRef}
        columns={columns}
        scrolling={scrolling}
        onJump={pager.reset}
      />
      <div ref={scrollRef} onScroll={noteHead} onWheel={pager.reset} onTouchMove={pager.reset} className={`flex-1 min-w-0 overflow-y-auto px-3 sm:px-5 pt-6 safe-x ${columns ? "" : "pb-6"}`}>
        <div className='mx-auto' style={{ maxWidth: STAGE_WIDEST[columns] }}>
          {/* One column sits in the middle as a block: its lines still start together. */}
          <div ref={chartRef} className={columns ? "" : "w-fit max-w-full mx-auto"}>
          <SongRenderer
            key={slot.id}
            parsedContent={song.parsed_content}
            semitones={shapeSemitones}
            targetKey={shapeKey}
            nashville={nashville}
            sectionNotes={sectionNotes}
            sectionLeads={play.leads ? leads : null}
            columns={columns || 1}
            stageView={columns ? area.view : null}
            onStageLayout={keepRows}
            voicings={shapesShown}
            shapes={stageShapes}
          />
          </div>
          {/* tail space so the last lines can scroll up into view; columns bring their own */}
          {!columns && <div className='h-[40vh]' />}
        </div>
      </div>
      </div>
      {egOpen && (
        <PanelResizer width={egWidth} onChange={setEgWidth} label='Width of the electric guitar panel' />
      )}
      {egOpen && (
        <aside
          className='h-[42%] md:h-auto md:w-[var(--panel-w)] md:max-w-[calc(100%-20rem)] shrink-0 border-t md:border-t-0 border-[var(--color-border)]'
          style={{ "--panel-w": `${egWidth}px` }}
        >
          <EgStagePanel
            key={slot.id}
            song={song}
            semitones={semitones}
            displayKey={displayKey}
            assignedPart={assignedPart}
            bpm={song.bpm}
          />
        </aside>
      )}
      </div>

      {audioOpen && (
        <SetAudioBar
          key={slot.id}
          song={song}
          chartKey={displayKey}
          ownKey={audioKey}
          onOwnKey={(key, base) => setHeardIn((all) => ({ ...all, [slot.id]: ownKey(base, key) }))}
          audio={audio}
          playOn={playOn}
          onPlayOnChange={setPlayOn}
          onClose={() => setAudioOpen(false)}
        />
      )}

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
                {/* Beside the recording's own play button, a second one would confuse. */}
                {scrolling ? <Pause size={14} /> : audioOpen ? <ChevronsDown size={14} /> : <Play size={14} />}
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
