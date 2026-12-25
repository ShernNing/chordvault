import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { youTubeId } from "../../lib/youtube";
import { fetchYouTubeAudio } from "../../lib/youtubeHelper";
import { Button, Input } from "../ui";

/** Get a video's sound through the helper on this computer. Without a `videoId` it asks for a link. */
export default function GetYouTubeAudio({ videoId = null, onFile }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current?.abort(), []);

  const get = async (e) => {
    e.preventDefault();
    const id = videoId || youTubeId(link);
    if (!id) {
      setError("That isn't a link to a YouTube video.");
      return;
    }
    const stop = new AbortController();
    stopRef.current = stop;
    setBusy(true);
    setError(null);
    try {
      const file = await fetchYouTubeAudio(id, { signal: stop.signal });
      if (stop.signal.aborted) return;
      setLink("");
      onFile(file);
    } catch (err) {
      if (!stop.signal.aborted) setError(err.message);
    } finally {
      if (stopRef.current === stop) setBusy(false);
    }
  };

  return (
    <form onSubmit={get} className='space-y-1.5 min-w-0'>
      <div className='flex flex-wrap items-center gap-2'>
        {!videoId && (
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder='Paste a YouTube link'
            aria-label='YouTube link'
            containerClassName='flex-1 min-w-[12rem]'
            disabled={busy}
          />
        )}
        <Button type='submit' variant='secondary' size='sm' loading={busy} disabled={!videoId && !link.trim()}>
          <Download size={12} /> Get audio
        </Button>
        {busy && (
          <>
            <span role='status' className='text-sm text-[var(--color-ink-soft)]'>
              Getting the audio…
            </span>
            <Button variant='ghost' size='sm' onClick={() => stopRef.current?.abort()}>
              Cancel
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role='alert' className='text-sm text-[var(--color-ink)]'>
          {error}
        </p>
      )}
    </form>
  );
}
