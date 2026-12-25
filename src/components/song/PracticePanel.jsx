import { useEffect, useRef, useState } from "react";
import { ExternalLink, Pause, Play, Trash2, Upload } from "lucide-react";
import {
  cleanUrl,
  clockText,
  loadPracticeAudio,
  loopTarget,
  removePracticeAudio,
  savePracticeAudio,
} from "../../lib/practice";
import { useLocalStorage } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import { Button, Input } from "../ui";

const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];

/** Reference link, plus a local audio player with slow-down and section loops. */
export default function PracticePanel({ song, onSaveReference }) {
  const toast = useToast();
  const songId = song.id;
  const link = cleanUrl(song.reference_url);
  const [editingLink, setEditingLink] = useState(false);
  const [linkText, setLinkText] = useState(song.reference_url || "");
  const [savingLink, setSavingLink] = useState(false);

  const [track, setTrack] = useState(null); // { url, name }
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

  useEffect(() => {
    let alive = true;
    loadPracticeAudio(songId)
      .then((saved) => {
        if (alive && saved) setTrack({ url: URL.createObjectURL(saved.blob), name: saved.name });
      })
      .catch(() => {}); // storage blocked: the picker still works
    return () => {
      alive = false;
    };
  }, [songId]);
  useEffect(() => () => track && URL.revokeObjectURL(track.url), [track]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed, track]);

  // timeupdate fires only ~4×/s, too coarse for a tight loop, so check per frame.
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    const tick = () => {
      const el = audioRef.current;
      if (el) {
        const back = loopTarget(el.currentTime, loopRef.current);
        if (back != null) el.currentTime = back;
        setTime(el.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const resetTransport = () => {
    setPlaying(false);
    setTime(0);
    setLength(0);
    setLoop({ a: null, b: null });
  };

  const pickFile = async (file) => {
    if (!file) return;
    resetTransport();
    setTrack({ url: URL.createObjectURL(file), name: file.name });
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
    if (audioRef.current) audioRef.current.currentTime = t;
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
            src={track.url}
            preload='metadata'
            onLoadedMetadata={(e) => {
              setLength(Number.isFinite(e.target.duration) ? e.target.duration : 0);
              e.target.playbackRate = speed;
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              // A loop ending exactly at the end of the file.
              if (loopReady) {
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
