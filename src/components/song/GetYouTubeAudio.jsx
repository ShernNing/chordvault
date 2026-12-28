import { useEffect, useRef, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { youTubeId } from "../../lib/youtube";
import { fetchYouTubeAudio } from "../../lib/youtubeHelper";
import { forgetLink, loadLinks, rememberLink } from "../../lib/youtubeLinks";
import { Button, Input } from "../ui";

/**
 * Get a video's sound through the helper on this computer. Without a `videoId` it
 * asks for a link, and lists every link used before.
 * `openKept(id)` opens a recording already on this device; true when there was one.
 */
export default function GetYouTubeAudio({ videoId = null, onFile, openKept = () => false }) {
  const [link, setLink] = useState("");
  const [links, setLinks] = useState(() => loadLinks());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current?.abort(), []);

  const get = async (id) => {
    if (!id) {
      setError("That isn't a link to a YouTube video.");
      return;
    }
    if (openKept(id)) {
      setError(null);
      setLink("");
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
      setLinks(rememberLink(id, file.name.replace(/\.m4a$/, "")));
      onFile(file, id);
    } catch (err) {
      if (!stop.signal.aborted) setError(err.message);
    } finally {
      if (stopRef.current === stop) setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        get(videoId || youTubeId(link));
      }}
      className='space-y-1.5 min-w-0'
    >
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
      {!videoId && links.length > 0 && (
        <details className='text-sm'>
          <summary className='py-3 cursor-pointer text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'>
            YouTube links used before ({links.length})
          </summary>
          <ul className='max-h-72 overflow-y-auto overflow-x-hidden pr-2 divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]'>
            {links.map((l) => (
              <li key={l.id} className='flex items-center gap-2'>
                <button
                  type='button'
                  disabled={busy}
                  onClick={() => get(l.id)}
                  className='flex-1 min-w-0 min-h-[44px] truncate text-left text-[var(--color-ink)] hover:text-[var(--color-ink-soft)] disabled:opacity-50'
                >
                  {l.title}
                </button>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  hitArea
                  aria-label={`Forget the link to ${l.title}`}
                  onClick={() => setLinks(forgetLink(l.id))}
                >
                  <Trash2 size={13} />
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </form>
  );
}
