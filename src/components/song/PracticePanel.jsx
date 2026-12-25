import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Pause, Play, Trash2, Upload } from "lucide-react";
import {
  cleanUrl,
  clockText,
  loadPracticeAudio,
  loopTarget,
  nextSpeed,
  removePracticeAudio,
  savePracticeAudio,
} from "../../lib/practice";
import { pitchRatio, shiftRecording } from "../../lib/pitchAudio";
import { decodeAudio, keyMove, keysOfRecording } from "../../lib/leadLine";
import { transposeKey } from "../../lib/transposition";
import { useLocalStorage } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import { Button, Input } from "../ui";
import { Segmented } from "../ui/Menu";

const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
const ROUNDS = [1, 2, 4];
const KEY_STEPS = Array.from({ length: 12 }, (_, i) => i);

/**
 * Reference link, plus a local audio player: slow it down, loop a section (speeding
 * up as you get it), and hear it in the key on the chart. `songKey` is that key.
 */
export default function PracticePanel({ song, songKey = null, onSaveReference }) {
  const toast = useToast();
  const songId = song.id;
  const link = cleanUrl(song.reference_url);
  const [editingLink, setEditingLink] = useState(false);
  const [linkText, setLinkText] = useState(song.reference_url || "");
  const [savingLink, setSavingLink] = useState(false);

  const [track, setTrack] = useState(null); // { blob, url, name }
  // Key of the recording (heard, or corrected by hand) and whether to match the
  // chart. Kept with the audio, on this device.
  const [tune, setTune] = useLocalStorage(`cv-practice-key-${songId}`, { key: null, match: false });
  const [shifted, setShifted] = useState(null); // { url, semitones, from: track }
  const [tuning, setTuning] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState({ a: null, b: null });
  const [loops, setLoops] = useLocalStorage(`cv-loops-${songId}`, []);
  const [loopName, setLoopName] = useState("");
  const audioRef = useRef(null);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const [faster, setFaster] = useState(0); // speed up every n rounds; 0 = off
  const [round, setRound] = useState(0);
  const roundRef = useRef(0);
  const fasterRef = useRef(faster);
  fasterRef.current = faster;

  const move = tune.match && tune.key && songKey ? keyMove(tune.key, songKey) : 0;
  const ready = shifted && shifted.from === track && shifted.semitones === move ? shifted : null;
  const loaded = move ? ready : track; // what the player should have loaded
  const src = (loaded || track)?.url;
  // Everything here is in song time; only the player itself runs on its own clock.
  const ratio = loaded && move ? pitchRatio(move) : 1;
  const ratioRef = useRef(ratio);
  const timeRef = useRef(0);
  const resume = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    let alive = true;
    loadPracticeAudio(songId)
      .then((saved) => {
        if (alive && saved) setTrack({ blob: saved.blob, url: URL.createObjectURL(saved.blob), name: saved.name });
      })
      .catch(() => {}); // storage blocked: the picker still works
    return () => {
      alive = false;
    };
  }, [songId]);
  useEffect(() => () => track && URL.revokeObjectURL(track.url), [track]);

  useEffect(() => () => shifted && URL.revokeObjectURL(shifted.url), [shifted]);

  // Work out the recording's key once per file.
  useEffect(() => {
    if (!track || tune.key) return undefined;
    let alive = true;
    (async () => {
      const { samples, sampleRate } = await decodeAudio(track.blob);
      const [best] = await keysOfRecording(samples, sampleRate, songKey);
      if (alive && best) setTune((t) => ({ ...t, key: t.key || best.key }));
    })().catch(() => {}); // unknown key: it can still be chosen by hand
    return () => {
      alive = false;
    };
    // songKey only breaks ties, so changing key must not listen again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, tune.key]);

  useEffect(() => {
    if (!track || !move) {
      setTuning(false);
      return undefined;
    }
    if (shifted?.from === track && shifted.semitones === move) {
      setTuning(false);
      return undefined;
    }
    let alive = true;
    setTuning(true);
    shiftRecording(track.blob, move)
      .then((blob) => {
        if (alive) setShifted({ url: URL.createObjectURL(blob), semitones: move, from: track });
      })
      .catch(() => {
        if (!alive) return;
        toast.error("Couldn't change the key of this recording on this device");
        setTune((t) => ({ ...t, match: false }));
      })
      .finally(() => alive && setTuning(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, move]);

  // Swapping key swaps the file: carry on from the same place in the song.
  useEffect(() => {
    ratioRef.current = ratio;
    // The element pauses itself as soon as its file changes, so go by our own state.
    resume.current = playingRef.current;
  }, [src, ratio]);

  const setRate = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    el.preservesPitch = true;
    el.webkitPreservesPitch = true;
    el.playbackRate = speed / ratioRef.current;
  }, [speed]);
  useEffect(setRate, [setRate, src]);

  // One more time round: maybe a little faster.
  const nextRound = () => {
    roundRef.current++;
    setRound(roundRef.current);
    if (fasterRef.current) setSpeed((s) => nextSpeed(s, roundRef.current, fasterRef.current));
  };
  const freshRounds = () => {
    roundRef.current = 0;
    setRound(0);
  };
  useEffect(freshRounds, [loop, faster]);

  // timeupdate fires only ~4×/s, too coarse for a tight loop, so check per frame.
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    const tick = () => {
      const el = audioRef.current;
      if (el) {
        let at = el.currentTime * ratioRef.current;
        const back = loopTarget(at, loopRef.current);
        if (back != null) {
          el.currentTime = back / ratioRef.current;
          at = back;
          nextRound();
        }
        timeRef.current = at;
        setTime(at);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const resetTransport = () => {
    resume.current = false;
    timeRef.current = 0;
    setPlaying(false);
    setTime(0);
    setLength(0);
    setLoop({ a: null, b: null });
  };

  const pickFile = async (file) => {
    if (!file) return;
    resetTransport();
    setTune((t) => ({ ...t, key: null }));
    setTrack({ blob: file, url: URL.createObjectURL(file), name: file.name });
    try {
      await savePracticeAudio(songId, file);
    } catch {
      toast.info("Loaded for now, but this device has no room to keep it");
    }
  };

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) el.pause();
    else el.play().catch(() => toast.error("This browser can't play that file"));
  };

  const seek = (t) => {
    if (audioRef.current) audioRef.current.currentTime = t / ratioRef.current;
    timeRef.current = t;
    setTime(t);
  };

  const saveLink = async (value) => {
    const url = value.trim() ? cleanUrl(value) : null;
    if (value.trim() && !url) {
      toast.error("That doesn't look like a web link");
      return;
    }
    setSavingLink(true);
    try {
      await onSaveReference(url);
      setEditingLink(false);
    } catch (e) {
      const msg = e?.message || String(e);
      toast.error(
        msg.includes("reference_url")
          ? "Links need a database update: run supabase/migrations/20261225010000_song_tempo_reference_players.sql"
          : msg,
      );
    } finally {
      setSavingLink(false);
    }
  };

  const loopReady = loop.a != null && loop.b != null && loop.b - loop.a >= 0.2;

  return (
    <section
      aria-label='Practice'
      className='no-print p-3 space-y-3 bg-[var(--color-bg-warm)] border border-[var(--color-border)] rounded-lg'
    >
      <div className='flex flex-wrap items-center gap-2 text-sm'>
        {link && !editingLink && (
          <a
            href={link}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex items-center gap-1 text-[var(--color-accent-text)] underline min-w-0'
          >
            <ExternalLink size={13} className='shrink-0' />
            <span className='truncate'>Reference on {new URL(link).hostname.replace(/^www\./, "")}</span>
          </a>
        )}
        {!link && !editingLink && (
          <span className='text-xs text-[var(--color-ink-muted)]'>No reference link yet.</span>
        )}
        {onSaveReference && !editingLink && (
          <Button
            variant='ghost'
            size='sm'
            onClick={() => {
              setLinkText(song.reference_url || "");
              setEditingLink(true);
            }}
          >
            {link ? "Change link" : "Add link"}
          </Button>
        )}
        {editingLink && (
          <form
            className='flex flex-wrap gap-2 w-full'
            onSubmit={(e) => {
              e.preventDefault();
              saveLink(linkText);
            }}
          >
            <Input
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder='YouTube or Spotify link (empty to remove)'
              aria-label='Reference link'
              containerClassName='flex-1 min-w-[12rem]'
              className='h-7 text-xs'
              autoFocus
            />
            <Button type='submit' variant='primary' size='sm' loading={savingLink}>
              Save
            </Button>
            <Button variant='ghost' size='sm' onClick={() => setEditingLink(false)}>
              Cancel
            </Button>
          </form>
        )}
      </div>

      <div className='flex flex-wrap items-center gap-2'>
        <label className='inline-flex items-center gap-1 h-7 px-3 text-xs rounded border border-[var(--color-border)] text-[var(--color-ink)] cursor-pointer hover:border-[var(--color-ink)] focus-within:ring-2'>
          <Upload size={12} /> {track ? "Change audio" : "Load audio file"}
          <input
            type='file'
            accept='audio/*'
            className='sr-only'
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              pickFile(f);
            }}
          />
        </label>
        <span className='text-xs text-[var(--color-ink-muted)] min-w-0 truncate'>
          {track ? track.name : "To slow down and loop. Stays on this device."}
        </span>
        {track && (
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Remove audio from this device'
            title='Remove audio from this device'
            onClick={() => {
              resetTransport();
              setTrack(null);
              setTune({ key: null, match: false });
              removePracticeAudio(songId).catch(() => {});
            }}
          >
            <Trash2 size={12} />
          </Button>
        )}
      </div>

      {track && (
        <>
          <audio
            ref={audioRef}
            src={src}
            preload='metadata'
            onLoadedMetadata={(e) => {
              const el = e.target;
              setLength(Number.isFinite(el.duration) ? el.duration * ratioRef.current : 0);
              setRate();
              if (timeRef.current) el.currentTime = timeRef.current / ratioRef.current;
              if (resume.current) el.play().catch(() => setPlaying(false));
              resume.current = false;
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              // A loop ending exactly at the end of the file.
              if (loopReady) {
                nextRound();
                seek(loop.a);
                audioRef.current?.play().catch(() => {});
              }
            }}
          />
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

          {songKey && (
            <div className='flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[var(--color-ink-soft)]'>
              <label className='flex items-center gap-2'>
                Recording is in
                <select
                  value={tune.key || ""}
                  onChange={(e) => setTune((t) => ({ ...t, key: e.target.value }))}
                  className='h-8 px-2 text-sm border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]'
                >
                  {!tune.key && <option value=''>Listening…</option>}
                  {KEY_STEPS.map((n) => transposeKey(/m$/.test(songKey) ? "Cm" : "C", n)).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              {tune.key && keyMove(tune.key, songKey) !== 0 && (
                <Segmented
                  label='Key to hear it in'
                  options={[
                    { id: "as", label: `Play in ${tune.key}` },
                    { id: "chart", label: `Play in ${songKey}, like the chart` },
                  ]}
                  value={tune.match ? "chart" : "as"}
                  onChange={(v) => setTune((t) => ({ ...t, match: v === "chart" }))}
                />
              )}
              {tune.key && keyMove(tune.key, songKey) === 0 && <span>Same as the chart.</span>}
              {tuning && !ready && <span role='status'>Changing key…</span>}
            </div>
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
              <Button variant='ghost' size='sm' onClick={() => setLoop({ a: null, b: null })}>
                Clear loop
              </Button>
            )}
          </div>

          {loopReady && (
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

          {loopReady && (
            <form
              className='flex flex-wrap gap-2'
              onSubmit={(e) => {
                e.preventDefault();
                const name = loopName.trim();
                if (!name) return;
                setLoops((ls) => [...ls.filter((l) => l.name !== name), { name, ...loop }]);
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
          {loops.length > 0 && (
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
                    onClick={() => setLoops((ls) => ls.filter((x) => x.name !== l.name))}
                  >
                    ×
                  </Button>
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
