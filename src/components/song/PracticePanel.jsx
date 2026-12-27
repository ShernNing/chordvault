import { useState } from "react";
import { ExternalLink, Trash2, Upload } from "lucide-react";
import { cleanUrl } from "../../lib/practice";
import { keyMove } from "../../lib/leadLine";
import { keyChoices, movedKey } from "../../lib/shift";
import { useSongAudio } from "../../lib/useSongAudio";
import { useLocalStorage, useOnlineStatus } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import { youTubeId } from "../../lib/youtube";
import { useHelperEnabled } from "../../lib/youtubeHelper";
import { Button, Input, Modal } from "../ui";
import { Segmented } from "../ui/Menu";
import GetYouTubeAudio from "./GetYouTubeAudio";
import RecordingPlayer, { OriginalKey, PlayInSelect, SemitoneStepper } from "./RecordingPlayer";
import YouTubePractice from "./YouTubePractice";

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

  const audio = useSongAudio(songId, songKey);
  const { track, checked, unheard, tune, setTune, player, move: heardMove } = audio;
  const [watching, setWatching] = useState(false); // the video, when there is audio too
  const [replacing, setReplacing] = useState(null); // answers "replace the saved audio?"
  const [hasHelper] = useHelperEnabled();
  const online = useOnlineStatus();
  const videoId = online ? youTubeId(link) : null;
  const showVideo = !!videoId && checked && (watching || !track);
  const [loops, setLoops] = useLocalStorage(`cv-loops-${songId}`, []);

  const pickFile = (file) => {
    if (file) setWatching(false);
    audio.pickFile(file);
  };
  const keepFetched = async (file) => {
    const confirm = () => new Promise((answer) => setReplacing(() => answer));
    if (await audio.keepFetched(file, confirm).finally(() => setReplacing(null)))
      setWatching(false);
  };

  const chartMove = songKey && tune.key ? keyMove(tune.key, songKey) : null;
  const keys = keyChoices(/m$/.test(songKey || tune.key || "")).map((key) => ({ key, label: key }));
  const inList = (key) => keys.find((k) => keyMove(k.key, key) === 0)?.key ?? null;
  // Every way of picking a key plays it as soon as it's ready.
  const hearIn = (shift, match = false) => {
    player.playIn(match ? chartMove : shift);
    setTune((t) => ({ ...t, match, shift }));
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
            onClick={audio.forget}
          >
            <Trash2 size={12} />
          </Button>
        )}
      </div>

      {hasHelper && videoId && <GetYouTubeAudio videoId={videoId} onFile={keepFetched} />}
      <Modal isOpen={!!replacing} onClose={() => replacing?.(false)} title='Replace the audio?'>
        <div className='space-y-4 text-sm text-[var(--color-ink)]'>
          <p>Replace the audio saved for {song.title}?</p>
          <div className='flex gap-2'>
            <Button variant='primary' size='sm' onClick={() => replacing?.(true)}>
              Replace
            </Button>
            <Button variant='secondary' size='sm' onClick={() => replacing?.(false)}>
              Keep the old one
            </Button>
          </div>
        </div>
      </Modal>

      {track && videoId && (
        <Segmented
          label='Practise with'
          options={[
            { id: "audio", label: "Audio" },
            { id: "video", label: "Video" },
          ]}
          value={showVideo ? "video" : "audio"}
          onChange={(v) => {
            if (player.playing) player.toggle();
            setWatching(v === "video");
          }}
        />
      )}
      {showVideo && <YouTubePractice videoId={videoId} link={link} />}
      {track && !showVideo && (
        <RecordingPlayer player={player} loops={loops} onLoopsChange={setLoops}>
          <OriginalKey
            player={player}
            value={tune.key}
            choices={keys}
            unheard={unheard}
            onCorrect={(key) => setTune((t) => ({ ...t, key }))}
            onRefresh={audio.startOver}
          >
            <PlayInSelect
              value={tune.key ? inList(movedKey(tune.key, heardMove)) : null}
              original={tune.key ? inList(tune.key) : null}
              chart={songKey ? inList(songKey) : null}
              choices={keys}
              disabled={!tune.key || player.tooLong}
              onChange={(key) => hearIn(keyMove(tune.key, key))}
            />
          </OriginalKey>
          <div className='flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[var(--color-ink-soft)]'>
            {tune.key && !player.tooLong && (
              <Segmented
                label='Key to hear it in'
                options={[
                  { id: "as", label: `Original, ${tune.key}` },
                  ...(chartMove ? [{ id: "chart", label: `Like the chart, ${songKey}` }] : []),
                ]}
                value={heardMove === 0 ? "as" : tune.match || heardMove === chartMove ? "chart" : null}
                onChange={(v) => hearIn(0, v === "chart")}
              />
            )}
            <SemitoneStepper value={heardMove} disabled={player.tooLong} onChange={(shift) => hearIn(shift)} />
          </div>
        </RecordingPlayer>
      )}
    </section>
  );
}
