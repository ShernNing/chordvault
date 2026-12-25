import { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload } from "lucide-react";
import { useRecorder } from "../../lib/useRecorder";
import { decodeMono, detectNotes, midisToLick } from "../../lib/pitchTab";
import { Button } from "../ui";

const MAX_SECONDS = 20;

/**
 * Play or upload a single-note line and get a draft in the lick editor.
 * Audio never leaves the device.
 */
export default function LickRecorder({ onNotes }) {
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const fileRef = useRef(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const read = async (blob) => {
    if (!blob?.size) return;
    setWorking(true);
    setMessage("");
    try {
      const { samples, sampleRate } = await decodeMono(blob, MAX_SECONDS);
      // Let "Listening back…" paint before the maths blocks the thread.
      await new Promise((r) => setTimeout(r, 30));
      const notes = midisToLick(detectNotes(samples, sampleRate).map((n) => n.midi));
      if (!alive.current) return;
      if (!notes.length) {
        setMessage("No clear single notes heard. Try closer to the amp, one note at a time.");
        return;
      }
      onNotes(notes);
      setMessage(`Added ${notes.length} notes as a draft. Check strings and frets; slides and bends aren't detected.`);
    } catch (e) {
      if (alive.current) setMessage(`Couldn't read that audio: ${e?.message || e}`);
    } finally {
      if (alive.current) setWorking(false);
    }
  };

  const rec = useRecorder({ maxSeconds: MAX_SECONDS, onDone: read, onError: setMessage });

  return (
    <div className='space-y-1'>
      <div className='flex flex-wrap items-center gap-1'>
        <Button
          variant={rec.recording ? "primary" : "secondary"}
          size='sm'
          type='button'
          disabled={working}
          onClick={rec.recording ? rec.stop : rec.start}
        >
          {rec.recording ? <Square size={12} /> : <Mic size={12} />}
          {rec.recording ? `Stop (${rec.seconds}s)` : "Record it"}
        </Button>
        <Button
          variant='ghost'
          size='sm'
          type='button'
          disabled={working || rec.recording}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={12} /> From file
        </Button>
        <input
          ref={fileRef}
          type='file'
          accept='audio/*'
          className='hidden'
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            read(f);
          }}
        />
      </div>
      <p className='text-[11px] text-[var(--color-ink-muted)]' role='status'>
        {working ? "Listening back…" : message || "Guitar alone, one note at a time, up to 20 seconds."}
      </p>
    </div>
  );
}
