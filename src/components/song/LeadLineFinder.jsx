import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Pause, Play, Plus, Square, Mic, Upload, X } from "lucide-react";
import { useRecorder } from "../../lib/useRecorder";
import { useLocalStorage } from "../../lib/hooks";
import { MAX_LINE_SECONDS, decodeAudio, hearLine, placeLine } from "../../lib/leadLine";
import { clockText, loadPracticeAudio } from "../../lib/practice";
import { ALL_KEYS, transposeKey } from "../../lib/transposition";
import { pitchClassIndex } from "../../lib/voicings/transpose";
import { sectionKind } from "../../lib/voicings/worship";
import { LickTabStrip, PlayLineButton } from "./EgEntryView";
import { Button } from "../ui";

const LENGTHS = [5, 10, 15, 20, 30, MAX_LINE_SECONDS];
const EXTRA_SECTIONS = ["Intro", "Interlude", "Instrumental", "Solo", "Outro"];
const LEAD_KINDS = ["intro", "instrumental", "outro"];
const NO_LEAD = 0.3;
const ROUGH = 0.45;

const field =
  "h-8 px-2 text-sm border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]";

/**
 * Find a lead line in a recording (or play one in), move it to the song's key and
 * add it to a part. Audio never leaves the device. `onAdd(fields, where)` gets
 * { notes, times, heard, section } in the key on screen; where = 'part' | 'new'.
 */
export default function LeadLineFinder({
  songId,
  songKey = null,
  sections = [],
  partName = null,
  bpm = null,
  saving = false,
  onAdd,
  onClose,
}) {
  const [audio, setAudio] = useState(null); // { samples, sampleRate, seconds, url, name }
  const [practice, setPractice] = useState(null); // this song's audio from Practice
  const [loops] = useLocalStorage(`cv-loops-${songId}`, []);
  const [from, setFrom] = useState(0);
  const [length, setLength] = useState(20);
  const [progress, setProgress] = useState(null); // null = idle, else 0..1
  const [message, setMessage] = useState("");
  const [heard, setHeard] = useState(null);
  const [lineKey, setLineKey] = useState(null);
  const [octave, setOctave] = useState(0);
  const choices = useMemo(() => {
    const have = new Set(sections.map((s) => s.toLowerCase()));
    return [...sections, ...EXTRA_SECTIONS.filter((s) => !have.has(s.toLowerCase()))];
  }, [sections]);
  const [section, setSection] = useState(
    () =>
      LEAD_KINDS.map((k) => choices.find((s) => sectionKind(s) === k)).find(Boolean) || "Intro",
  );

  const fileRef = useRef(null);
  const playerRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => () => audio && URL.revokeObjectURL(audio.url), [audio]);
  useEffect(() => {
    let on = true;
    loadPracticeAudio(songId)
      .then((saved) => on && saved && setPractice(saved))
      .catch(() => {}); // storage blocked: choosing a file still works
    return () => {
      on = false;
    };
  }, [songId]);

  const busy = progress != null;
  const to = audio ? Math.min(audio.seconds, from + length) : 0;

  const listen = async (source, start, end) => {
    setProgress(0);
    setMessage("");
    setHeard(null);
    try {
      const found = await hearLine(source.samples, source.sampleRate, {
        from: start,
        to: end,
        songKey,
        onProgress: (p) => alive.current && setProgress(p),
      });
      if (!alive.current) return;
      if (!found.notes.length || found.clear < NO_LEAD) {
        setMessage(
          "No clear lead line in this part. Try a stretch where one instrument is on top and nobody is singing, or play the line in yourself.",
        );
        return;
      }
      setHeard(found);
      setLineKey(found.keys[0]?.key || null);
      setOctave(0);
    } catch (e) {
      if (alive.current) setMessage(`Couldn't read that audio: ${e?.message || e}`);
    } finally {
      if (alive.current) setProgress(null);
    }
  };

  const open = async (blob, name, straightAway = false) => {
    if (!blob?.size) return;
    playerRef.current?.pause();
    setHeard(null);
    setMessage("");
    setProgress(0);
    try {
      const decoded = await decodeAudio(blob);
      if (!alive.current) return;
      const next = { ...decoded, url: URL.createObjectURL(blob), name };
      setAudio(next);
      setFrom(0);
      setProgress(null);
      if (straightAway) await listen(next, 0, next.seconds);
    } catch {
      if (!alive.current) return;
      setProgress(null);
      setMessage("This browser can't open that file. MP3, M4A and WAV usually work.");
    }
  };

  const rec = useRecorder({
    maxSeconds: MAX_LINE_SECONDS,
    onDone: (blob) => {
      setLength(MAX_LINE_SECONDS);
      open(blob, "Your recording", true);
    },
    onError: setMessage,
  });

  const placed = useMemo(
    () => (heard ? placeLine(heard.notes, { from: lineKey, to: songKey, octave }) : null),
    [heard, lineKey, songKey, octave],
  );

  const togglePlay = () => {
    const el = playerRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    el.currentTime = from;
    el.play().catch(() => setMessage("This browser can't play that file."));
  };

  const minor = /m$/.test(songKey || "");
  const keyNames = ALL_KEYS.map((k) => transposeKey(minor ? "Cm" : "C", pitchClassIndex(k)));
  const others = (heard?.keys || []).filter((k) => k.fit > 0.72 && k.key !== lineKey).slice(0, 3);
  const onChart = sections.some((s) => s.toLowerCase() === section.toLowerCase());
  const moved = placed?.moved || 0;

  const add = (where) =>
    onAdd(
      { notes: placed.notes, times: placed.times, heard: lineKey, section },
      where,
    );

  return (
    <section
      aria-label='Find a lead line'
      className='p-3 space-y-3 border border-[var(--color-border)] rounded-lg'
    >
      <div className='flex items-start justify-between gap-2'>
        <div>
          <h3 className='text-sm font-semibold text-[var(--color-ink)]'>Find a lead line</h3>
          <p className='text-xs text-[var(--color-ink-soft)]'>
            Play it in, or use a recording where the lead is on top.
            {songKey ? ` It gets moved to ${songKey} for you.` : ""}
          </p>
        </div>
        <Button variant='ghost' size='icon-sm' aria-label='Close lead line finder' onClick={onClose}>
          <X size={14} />
        </Button>
      </div>

      <div className='flex flex-wrap gap-2'>
        <Button
          variant={rec.recording ? "primary" : "secondary"}
          size='sm'
          disabled={busy}
          onClick={rec.recording ? rec.stop : rec.start}
        >
          {rec.recording ? <Square size={12} /> : <Mic size={13} />}
          {rec.recording ? `Stop (${rec.seconds}s)` : "Play it in"}
        </Button>
        {practice && (
          <Button
            variant='secondary'
            size='sm'
            disabled={busy || rec.recording}
            onClick={() => open(practice.blob, practice.name)}
          >
            Use the Practice audio
          </Button>
        )}
        <Button
          variant='secondary'
          size='sm'
          disabled={busy || rec.recording}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={13} /> Choose a recording
        </Button>
        <input
          ref={fileRef}
          type='file'
          accept='audio/*'
          className='hidden'
          aria-label='Recording file'
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) open(f, f.name);
          }}
        />
      </div>

      {audio && (
        <div className='space-y-2'>
          <audio
            ref={playerRef}
            src={audio.url}
            preload='auto'
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => e.target.currentTime >= to && e.target.pause()}
          />
          <p className='text-xs text-[var(--color-ink-soft)] truncate'>{audio.name}</p>
          <div className='flex items-center gap-2'>
            <Button
              variant='secondary'
              size='icon-sm'
              hitArea
              onClick={togglePlay}
              aria-label={playing ? "Pause" : "Play this part of the recording"}
            >
              {playing ? <Pause size={13} /> : <Play size={13} />}
            </Button>
            <input
              type='range'
              min={0}
              max={Math.max(0, Math.floor(audio.seconds - 2))}
              step={0.5}
              value={from}
              onChange={(e) => {
                playerRef.current?.pause();
                setFrom(Number(e.target.value));
              }}
              aria-label='Where the line starts'
              aria-valuetext={clockText(from)}
              className='flex-1 min-w-0 accent-[var(--color-ink)]'
            />
            <span className='text-xs tabular-nums text-[var(--color-ink-soft)]'>
              {clockText(from)} to {clockText(to)}
            </span>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <label className='flex items-center gap-2 text-xs text-[var(--color-ink-soft)]'>
              Length
              <select value={length} onChange={(e) => setLength(Number(e.target.value))} className={field}>
                {LENGTHS.map((s) => (
                  <option key={s} value={s}>
                    {s} seconds
                  </option>
                ))}
              </select>
            </label>
            {practice && audio.name === practice.name &&
              loops.map((l) => (
                <Button
                  key={l.name}
                  variant='ghost'
                  size='sm'
                  onClick={() => {
                    setFrom(l.a);
                    setLength(LENGTHS.find((s) => s >= l.b - l.a) || MAX_LINE_SECONDS);
                  }}
                >
                  {l.name}
                </Button>
              ))}
            <Button
              variant={heard ? "secondary" : "primary"}
              size='sm'
              className='ml-auto'
              disabled={busy}
              onClick={() => listen(audio, from, to)}
            >
              {heard ? "Listen again" : "Find the line"}
            </Button>
          </div>
        </div>
      )}

      <p role='status' className={`text-xs text-[var(--color-ink-soft)] ${busy || message ? "" : "sr-only"}`}>
        {busy ? `Listening… ${Math.round(progress * 100)}%` : message}
      </p>

      {placed && (
        <div className='space-y-3 pt-3 border-t border-[var(--color-border)]'>
          <div className='flex flex-wrap items-center gap-2 text-sm text-[var(--color-ink)]'>
            <label className='flex items-center gap-2'>
              Recording is in
              <select value={lineKey || ""} onChange={(e) => setLineKey(e.target.value)} className={field}>
                {keyNames.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <span className='text-[var(--color-ink-soft)]'>
              {!songKey
                ? "Set the song's key to have it moved to match."
                : moved
                  ? `Moved ${moved > 0 ? "up" : "down"} ${Math.abs(moved)} to ${songKey}.`
                  : `Same as the song, so nothing moved.`}
            </span>
          </div>
          {others.length > 0 && (
            <div className='flex flex-wrap items-center gap-1 text-xs text-[var(--color-ink-soft)]'>
              Sounds wrong? It could also be in
              {others.map((k) => (
                <Button key={k.key} variant='secondary' size='xs' onClick={() => setLineKey(k.key)}>
                  {k.key}
                </Button>
              ))}
            </div>
          )}
          {!heard.solo && heard.clear < ROUGH && (
            <p className='text-xs text-[var(--color-ink-soft)]'>
              The lead was close in volume to the rest, so expect a few wrong notes.
            </p>
          )}

          <LickTabStrip notes={placed.notes} times={placed.times} />

          <div className='flex flex-wrap items-center gap-2'>
            <PlayLineButton
              entry={{ notes: placed.notes, times: placed.times }}
              bpm={bpm}
              label={songKey ? `Hear it in ${songKey}` : "Hear it"}
            />
            <span className='flex items-center gap-1 text-xs text-[var(--color-ink-soft)]'>
              Octave
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label='Octave down'
                disabled={octave <= -1}
                onClick={() => setOctave((o) => o - 1)}
              >
                <Minus size={12} />
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label='Octave up'
                disabled={octave >= 1}
                onClick={() => setOctave((o) => o + 1)}
              >
                <Plus size={12} />
              </Button>
            </span>
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <label className='flex items-center gap-2 text-sm text-[var(--color-ink)]'>
              For
              <select value={section} onChange={(e) => setSection(e.target.value)} className={field}>
                {choices.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            {partName && (
              <Button variant='primary' size='md' className='px-3' loading={saving} onClick={() => add("part")}>
                Add to {partName}
              </Button>
            )}
            <Button
              variant={partName ? "ghost" : "primary"}
              size='md'
              className='px-3'
              disabled={saving}
              onClick={() => add("new")}
            >
              Add as a new part
            </Button>
          </div>
          <p className='text-xs text-[var(--color-ink-soft)]'>
            {onChart
              ? `Shows under ${section} on the chart. `
              : `The chart has no ${section} heading, so this shows here and on stage only. `}
            It's a draft: slides and bends aren't heard, so check it by ear.
          </p>
        </div>
      )}
    </section>
  );
}
