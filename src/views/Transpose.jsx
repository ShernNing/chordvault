import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { decodeAudio, keysOfRecording } from "../lib/leadLine";
import { loadRecent, removeRecent, saveRecent } from "../lib/practice";
import { saveFile } from "../lib/saveFile";
import { clampShift, keyChoices, keyLabel, movedKey, shiftFor } from "../lib/shift";
import { useToast } from "../lib/toast";
import { useRecordingPlayer } from "../lib/useRecordingPlayer";
import { useHelperEnabled } from "../lib/youtubeHelper";
import { Button } from "../components/ui";
import { Segmented } from "../components/ui/Menu";
import GetYouTubeAudio from "../components/song/GetYouTubeAudio";
import KeepWithSong from "../components/song/KeepWithSong";
import KeyPicker from "../components/song/KeyPicker";
import RecordingPlayer, { OriginalKey, SemitoneStepper } from "../components/song/RecordingPlayer";

const signed = (n) => (n > 0 ? `+${n}` : String(n));

/** Hear any recording in another key. Everything stays on this device. */
export default function Transpose() {
  const toast = useToast();
  const { isLoggedIn } = useAuth();
  const [hasHelper] = useHelperEnabled();
  const [recording, setRecording] = useState(null); // { id, name, blob, key, semitones, at, videoId? }
  const [original, setOriginal] = useState(false); // comparing with the untouched recording
  const [unheard, setUnheard] = useState(false); // its key couldn't be worked out
  const [recent, setRecent] = useState([]);
  const [keeping, setKeeping] = useState(false);

  const semitones = recording?.semitones ?? 0;
  const change = useCallback((patch) => setRecording((r) => r && { ...r, ...patch }), []);
  const move = (n) => {
    setOriginal(false);
    player.playIn(clampShift(n));
    change({ semitones: clampShift(n) });
  };
  const player = useRecordingPlayer(recording?.blob ?? null, original ? 0 : semitones, {
    onShiftError: () => {
      toast.error("Couldn't change the key of this recording on this device");
      change({ semitones: 0 });
    },
  });

  const open = useCallback((item) => {
    setOriginal(false);
    setUnheard(false);
    setRecording({ ...item, at: Date.now() });
  }, []);
  const openRecording = useCallback(
    (file, videoId) =>
      open({ id: crypto.randomUUID(), name: file.name, blob: file, key: null, semitones: 0, videoId }),
    [open],
  );
  const openKept = (videoId) => {
    if (recording?.videoId === videoId && !player.error) return true;
    const kept = recent.find((item) => item.videoId === videoId);
    if (kept) open(kept);
    return !!kept;
  };

  const refresh = useCallback(() => loadRecent().then(setRecent).catch(() => {}), []); // storage blocked: no list
  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (player.error) toast.error("This browser can't read that file.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.error]);

  // Work out the key once per recording. Not for long ones: it would fill the memory
  // for a key that can't be changed anyway.
  const { id, blob, key } = recording ?? {};
  useEffect(() => {
    if (!player.loaded || player.tooLong || key) return undefined;
    let alive = true;
    (async () => {
      const { samples, sampleRate } = await decodeAudio(blob);
      const [best] = await keysOfRecording(samples, sampleRate);
      if (!alive) return;
      if (best) setRecording((r) => (r && !r.key ? { ...r, key: best.key } : r));
      else setUnheard(true);
    })().catch(() => alive && setUnheard(true));
    return () => {
      alive = false;
    };
  }, [player.loaded, player.tooLong, blob, key]);

  // Keep it in Recent once it has proved playable, and again when its key changes.
  // Saving rewrites the whole recording, so wait for the tapping to stop.
  const unsaved = useRef(null);
  const saving = useRef(Promise.resolve());
  const warned = useRef(null);
  const save = useCallback(() => {
    const item = unsaved.current;
    if (!item) return;
    unsaved.current = null;
    saving.current = saving.current
      .then(() => saveRecent(item))
      .then(refresh)
      .catch(() => {
        if (warned.current === item.id) return;
        warned.current = item.id;
        toast.info("Loaded for now, but this device has no room to keep it.");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);
  useEffect(() => {
    if (!player.loaded || !recording) return undefined;
    if (unsaved.current && unsaved.current.id !== recording.id) save();
    unsaved.current = recording;
    const timer = setTimeout(save, 600);
    return () => clearTimeout(timer);
  }, [player.loaded, recording, save]);
  useEffect(() => save, [save]); // leaving the page

  const remove = async (item) => {
    if (item.id === id) {
      unsaved.current = null;
      setRecording(null);
    }
    await saving.current;
    await removeRecent(item.id).catch(() => {});
    refresh();
  };

  const newKey = key ? movedKey(key, semitones) : null;
  const startOver = () => {
    setOriginal(false);
    setUnheard(false);
    change({ key: null, semitones: 0 });
    player.reload();
  };
  const locked = !player.loaded || player.tooLong;

  return (
    <div className='max-w-2xl mx-auto space-y-6'>
      <div>
        <h1 className='font-display text-2xl text-[var(--color-ink)]'>Transpose</h1>
        <p className='text-sm text-[var(--color-ink-soft)] mt-0.5'>
          Hear a recording in any key, slow it down or loop a part. It stays on this device.
        </p>
      </div>

      <label className='inline-flex items-center gap-2 h-11 px-4 rounded border border-[var(--color-border)] text-sm font-medium text-[var(--color-ink)] cursor-pointer hover:border-[var(--color-ink)] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-ink)]'>
        <Upload size={14} />
        Choose a file
        <input
          type='file'
          accept='audio/*'
          className='sr-only'
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) openRecording(file);
          }}
        />
      </label>
      {hasHelper && <GetYouTubeAudio onFile={openRecording} openKept={openKept} />}

      {recording && (player.loaded || !player.error) && (
        <section
          aria-label={recording.name}
          className='space-y-4 p-4 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-warm)]'
        >
          <h2 className='text-sm font-semibold text-[var(--color-ink)] break-words'>{recording.name}</h2>
          <RecordingPlayer player={player}>
            <div className='space-y-3'>
              <OriginalKey
                player={player}
                value={key}
                choices={keyChoices().map((k) => ({ key: k, label: keyLabel(k) }))}
                unheard={unheard}
                onCorrect={(k) => change({ key: k })}
                onRefresh={startOver}
              />
              <div className='space-y-1.5'>
                <p className='text-sm text-[var(--color-ink-soft)]'>Play in</p>
                <KeyPicker
                  value={newKey}
                  disabled={locked || !key}
                  onChange={(k) => move(shiftFor({ key, match: true }, k))}
                />
              </div>
              <div className='flex flex-wrap items-center gap-3'>
                <SemitoneStepper value={semitones} onChange={move} disabled={locked} />
                {semitones !== 0 && !player.tooLong && (
                  <Segmented
                    label='Listen to'
                    options={[
                      { id: "original", label: key ? `Original, ${key}` : "Original" },
                      { id: "new", label: key ? `New key, ${newKey}` : "New key" },
                    ]}
                    value={original ? "original" : "new"}
                    onChange={(v) => {
                      player.playIn(v === "original" ? 0 : semitones);
                      setOriginal(v === "original");
                    }}
                  />
                )}
              </div>
            </div>
          </RecordingPlayer>
          {player.loaded && (
            <div className='flex flex-wrap gap-2'>
              {isLoggedIn && (
                <Button variant='secondary' size='sm' onClick={() => setKeeping(true)}>
                  Keep with a song…
                </Button>
              )}
              <Button variant='secondary' size='sm' onClick={() => saveFile(recording.blob, recording.name)}>
                <Download size={12} /> Save file
              </Button>
            </div>
          )}
        </section>
      )}

      {recent.length > 0 && (
        <section className='space-y-2' aria-label='Recent'>
          <h2 className='text-sm font-semibold text-[var(--color-ink)]'>Recent</h2>
          <ul className='divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]'>
            {recent.map((item) => (
              <li key={item.id} className='flex items-center gap-2'>
                <button
                  type='button'
                  aria-current={item.id === id || undefined}
                  onClick={() => item.id !== id && open(item)}
                  className='flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-3 text-left text-sm text-[var(--color-ink)] hover:text-[var(--color-ink-soft)]'
                >
                  <span className={`truncate ${item.id === id ? "font-semibold" : ""}`}>{item.name}</span>
                  <span className='shrink-0 text-xs tabular-nums text-[var(--color-ink-soft)]'>
                    {item.key ? `${movedKey(item.key, item.semitones)} (${signed(item.semitones)})` : signed(item.semitones)}
                  </span>
                </button>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  hitArea
                  aria-label={`Remove ${item.name} from this device`}
                  onClick={() => remove(item)}
                >
                  <Trash2 size={13} />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <KeepWithSong isOpen={keeping} onClose={() => setKeeping(false)} recording={recording} />
    </div>
  );
}
