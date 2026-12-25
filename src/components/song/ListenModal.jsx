import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Mic, Square } from "lucide-react";
import { useRecorder } from "../../lib/useRecorder";
import { identifySong, matchLibrary } from "../../lib/identify";
import { Badge, Button, Modal } from "../ui";

const MAX_SECONDS = 10;

/** Listen to a playing recording, name it, and open it from the library. */
export default function ListenModal({ isOpen, onClose, songs, canAddSongs }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title='What song is this?'>
      {isOpen && <Listen songs={songs} canAddSongs={canAddSongs} onClose={onClose} />}
    </Modal>
  );
}

function Listen({ songs, canAddSongs, onClose }) {
  const [state, setState] = useState({ step: "idle" }); // idle | working | error | none | found
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const rec = useRecorder({
    maxSeconds: MAX_SECONDS,
    onError: (message) => setState({ step: "error", message }),
    onDone: async (clip) => {
      setState({ step: "working" });
      try {
        const match = await identifySong(clip);
        if (alive.current) setState(match ? { step: "found", match } : { step: "none" });
      } catch (e) {
        if (alive.current) setState({ step: "error", message: e.message });
      }
    },
  });

  const { step, match } = state;
  const owned = match ? matchLibrary(songs, match) : [];

  return (
    <div className='space-y-4 text-sm text-[var(--color-ink)]'>
      <p className='text-[var(--color-ink-soft)]' role='status'>
        {rec.recording
          ? `Listening… ${rec.seconds}s of ${MAX_SECONDS}s`
          : step === "working"
            ? "Looking it up…"
            : step === "error"
              ? state.message
              : step === "none"
                ? "No match. Try a louder part of the original recording. Live bands and covers often aren't recognised."
                : step === "found"
                  ? null
                  : "Play the recording near this device. The clip is sent to AudD, a song recognition service."}
      </p>

      {step === "found" && !rec.recording && (
        <div className='space-y-3'>
          <p>
            <strong>{match.title}</strong>
            {match.artist && <span className='text-[var(--color-ink-soft)]'> by {match.artist}</span>}
          </p>
          {owned.length > 0 ? (
            <ul className='space-y-1'>
              {owned.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/songs/${s.id}`}
                    onClick={onClose}
                    className='flex items-center justify-between gap-2 p-2 rounded border border-[var(--color-border)] hover:bg-[var(--color-bg-warm)]'
                  >
                    <span className='min-w-0 truncate'>
                      {s.title}
                      {s.artist && <span className='text-[var(--color-ink-muted)]'> · {s.artist}</span>}
                    </span>
                    {s.original_key && <Badge variant='key'>{s.original_key}</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className='text-[var(--color-ink-soft)]'>Not in your library.</p>
          )}
          {canAddSongs && (
            <Link
              to={`/songs/new?${new URLSearchParams({ title: match.title, artist: match.artist || "", from: "listen" })}`}
              onClick={onClose}
              className='inline-block text-[var(--color-accent-text)] underline'
            >
              Add it as a new song
            </Link>
          )}
        </div>
      )}

      <Button
        variant={rec.recording ? "secondary" : "primary"}
        size='lg'
        disabled={step === "working"}
        onClick={rec.recording ? rec.stop : rec.start}
      >
        {rec.recording ? <Square size={14} /> : <Mic size={14} />}
        {rec.recording ? "Stop and identify" : step === "idle" ? "Listen" : "Listen again"}
      </Button>
    </div>
  );
}
