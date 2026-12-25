import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useSearch, useSongs } from "../../lib/hooks";
import { keepAudio } from "../../lib/practice";
import { keyForSong } from "../../lib/shift";
import { Badge, Button, Input, Modal } from "../ui";

/** Save a recording ({ blob, name, key, semitones }) as a song's Practice audio. */
export default function KeepWithSong({ isOpen, onClose, recording }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title='Keep with a song'>
      {isOpen && recording && <ChooseSong recording={recording} />}
    </Modal>
  );
}

function ChooseSong({ recording }) {
  const { songs, loading, error, reload } = useSongs();
  const { query, setQuery, results } = useSearch(songs);
  const [asking, setAsking] = useState(null); // { song, answer }
  const [kept, setKept] = useState(null);
  const [failed, setFailed] = useState(false);

  // Closing the dialog while it is asking means no.
  const answerRef = useRef(null);
  useEffect(() => () => answerRef.current?.(false), []);

  const choose = async (song) => {
    setFailed(false);
    try {
      const saved = await keepAudio(song.id, new File([recording.blob], recording.name, { type: recording.blob.type }), {
        confirm: () =>
          new Promise((answer) => {
            answerRef.current = answer;
            setAsking({ song, answer });
          }),
      });
      if (!saved) return;
      localStorage.setItem(
        `cv-practice-key-${song.id}`,
        JSON.stringify({ key: keyForSong(recording.key, song.original_key), match: false, shift: recording.semitones }),
      );
      setKept(song);
    } catch {
      setFailed(true);
    } finally {
      answerRef.current = null;
      setAsking(null);
    }
  };

  if (kept) {
    return (
      <div className='space-y-3 text-sm text-[var(--color-ink)]' role='status'>
        <p>Saved to {kept.title} on this device.</p>
        <Link to={`/songs/${kept.id}`} className='underline underline-offset-2'>
          Open {kept.title}
        </Link>
      </div>
    );
  }
  if (asking) {
    return (
      <div className='space-y-4 text-sm text-[var(--color-ink)]'>
        <p>Replace the audio saved for {asking.song.title}?</p>
        <div className='flex gap-2'>
          <Button variant='primary' size='sm' onClick={() => asking.answer(true)}>
            Replace
          </Button>
          <Button variant='secondary' size='sm' onClick={() => asking.answer(false)}>
            Keep the old one
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className='space-y-3 text-sm text-[var(--color-ink)]'>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder='Search your songs'
        aria-label='Search your songs'
      />
      {failed && <p role='alert'>This device has no room to keep it.</p>}
      {error && (
        <p role='alert' className='flex items-center gap-2'>
          Couldn&apos;t load your songs.
          <Button variant='ghost' size='sm' onClick={reload}>
            Try again
          </Button>
        </p>
      )}
      {loading && <p className='text-[var(--color-ink-soft)]'>Loading…</p>}
      {!loading && !error && results.length === 0 && (
        <p className='text-[var(--color-ink-soft)]'>No songs found.</p>
      )}
      <ul className='max-h-72 overflow-y-auto space-y-1'>
        {results.map((song) => (
          <li key={song.id}>
            <button
              type='button'
              onClick={() => choose(song)}
              className='w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 rounded text-left hover:bg-[var(--color-bg-warm)]'
            >
              <span className='min-w-0'>
                <span className='block font-medium truncate'>{song.title}</span>
                {song.artist && (
                  <span className='block text-xs text-[var(--color-ink-soft)] truncate'>{song.artist}</span>
                )}
              </span>
              {song.original_key && <Badge variant='key'>{song.original_key}</Badge>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
