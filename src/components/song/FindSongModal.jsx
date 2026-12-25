import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Mic, Search, Square } from "lucide-react";
import { buildLyricIndex, findByLyrics } from "../../lib/findSong";
import { speechSupported, useSpeech } from "../../lib/useSpeech";
import { searchRecordings } from "../../lib/musicbrainz";
import { useLocalStorage } from "../../lib/hooks";
import { Badge, Button, Modal } from "../ui";

const LANGUAGES = [
  ["en-US", "English"],
  ["ms-MY", "Bahasa Melayu"],
  ["id-ID", "Bahasa Indonesia"],
  ["zh-CN", "中文"],
  ["ta-IN", "தமிழ்"],
];

/** Find a song from a line someone sings, says or types. */
export default function FindSongModal({ isOpen, onClose, songs, canAddSongs }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title='Find a song by its words'>
      {isOpen && <FindSong songs={songs} canAddSongs={canAddSongs} onClose={onClose} />}
    </Modal>
  );
}

function FindSong({ songs, canAddSongs, onClose }) {
  const [text, setText] = useState("");
  const [lang, setLang] = useLocalStorage(
    "cv-speech-lang",
    LANGUAGES.find(([id]) => id.slice(0, 2) === navigator.language?.slice(0, 2))?.[0] || "en-US",
  );
  const speech = useSpeech({ lang, onText: setText });
  const canSpeak = speechSupported();

  const index = useMemo(() => buildLyricIndex(songs), [songs]);
  const found = useMemo(() => findByLyrics(index, text), [index, text]);
  const enough = text.trim().split(/\s+/).length > 2 || text.trim().length > 12;

  return (
    <div className='space-y-4 text-sm text-[var(--color-ink)]'>
      {canSpeak && (
        <div className='flex flex-col items-center gap-3 py-2'>
          <button
            type='button'
            onClick={speech.listening ? speech.stop : speech.start}
            aria-label={speech.listening ? "Stop listening" : "Start listening"}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-colors ${
              speech.listening
                ? "bg-red-600 text-white motion-safe:animate-pulse"
                : "bg-[var(--color-ink)] text-[var(--color-bg)] hover:opacity-85"
            }`}
          >
            {speech.listening ? <Square size={24} /> : <Mic size={28} />}
          </button>
          <div className='flex items-center gap-2 text-[var(--color-ink-soft)]'>
            <span role='status'>{speech.listening ? "Listening. Sing or say a line." : "Sing or say a line in"}</span>
            {!speech.listening && (
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                aria-label='Language being sung'
                className='h-7 px-1.5 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)]'
              >
                {LANGUAGES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}
      {speech.error && <p className='text-[var(--color-ink-soft)]'>{speech.error}</p>}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        aria-label='Words from the song'
        placeholder={canSpeak ? "…or type the words you remember" : "Type the words you remember"}
        className='w-full px-3 py-2 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] placeholder-[var(--color-ink-muted)] focus:outline-none focus:border-[var(--color-ink)] resize-none'
      />

      {found.length > 0 && (
        <ul className='space-y-1.5'>
          {found.map(({ song, line, sure }) => (
            <li key={song.id}>
              <Link
                to={`/songs/${song.id}`}
                onClick={onClose}
                className={`flex items-center justify-between gap-3 p-3 rounded-lg border hover:bg-[var(--color-bg-warm)] ${
                  sure ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]" : "border-[var(--color-border)]"
                }`}
              >
                <span className='min-w-0'>
                  <span className='block font-medium truncate'>{song.title}</span>
                  {line && (
                    <span className='block text-xs text-[var(--color-ink-soft)] truncate'>{line}</span>
                  )}
                </span>
                {song.original_key && <Badge variant='key'>{song.original_key}</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {enough && !found.length && !speech.listening && (
        <NotFound text={text} canAddSongs={canAddSongs} onClose={onClose} />
      )}

      {canSpeak && (
        <p className='text-xs text-[var(--color-ink-muted)]'>
          Free, and matched against your own library. Your browser may send the sound to its maker (Google or
          Apple) to turn it into words. ChordVault doesn't keep it.
        </p>
      )}
    </div>
  );
}

// Not in the library: look the title up in MusicBrainz, a free public database.
function NotFound({ text, canAddSongs, onClose }) {
  const [title, setTitle] = useState("");
  const [state, setState] = useState({ step: "idle", list: [] });
  const search = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setState({ step: "working", list: [] });
    try {
      setState({ step: "done", list: await searchRecordings(title) });
    } catch {
      setState({ step: "error", list: [] });
    }
  };
  return (
    <div className='space-y-2 border-t border-[var(--color-border)] pt-3'>
      <p>No song in your library has these words.</p>
      {canAddSongs && (
        <>
          <form onSubmit={search} className='flex gap-2'>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label='Song title'
              placeholder='Know the title? Look it up to add it'
              className='flex-1 min-w-0 h-8 px-2.5 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] placeholder-[var(--color-ink-muted)]'
            />
            <Button type='submit' variant='secondary' loading={state.step === "working"} disabled={!title.trim()}>
              <Search size={13} /> Look up
            </Button>
          </form>
          <a
            href={`https://www.google.com/search?q=${encodeURIComponent(`"${text.trim()}" lyrics`)}`}
            target='_blank'
            rel='noreferrer'
            className='inline-block text-[var(--color-accent-text)] underline'
          >
            Search the web for these words
          </a>
        </>
      )}
      {state.step === "error" && <p className='text-[var(--color-ink-soft)]'>Lookup failed. Check your connection.</p>}
      {state.step === "done" && !state.list.length && (
        <p className='text-[var(--color-ink-soft)]'>No recording with that title.</p>
      )}
      <ul className='space-y-1'>
        {state.list.map((r) => (
          <li key={`${r.title}|${r.artist}`}>
            <Link
              to={`/songs/new?${new URLSearchParams({ title: r.title, artist: r.artist, from: "find" })}`}
              onClick={onClose}
              className='block p-2 rounded hover:bg-[var(--color-bg-warm)]'
            >
              {r.title} <span className='text-[var(--color-ink-muted)]'>· {r.artist}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
