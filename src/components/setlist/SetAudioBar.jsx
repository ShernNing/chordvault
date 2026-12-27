import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Pause, Play, Upload } from "lucide-react";
import { useLocalStorage, useOnlineStatus } from "../../lib/hooks";
import { cleanUrl, clockText } from "../../lib/practice";
import { keyChoices } from "../../lib/shift";
import { youTubeId } from "../../lib/youtube";
import { useHelperEnabled } from "../../lib/youtubeHelper";
import { Button } from "../ui";
import GetYouTubeAudio from "../song/GetYouTubeAudio";
import RecordingPlayer, { OriginalKey } from "../song/RecordingPlayer";
import YouTubePractice from "../song/YouTubePractice";

/**
 * The recording of the song on stage, always in the setlist's key. `audio` comes
 * from useSongAudio in SetlistPerformer, which keeps one player for the whole set.
 * Give this a `key` per setlist entry.
 */
export default function SetAudioBar({ song, songKey, audio, playOn, onPlayOnChange }) {
  const { track, checked, unheard, tune, setTune, player, move } = audio;
  const [more, setMore] = useState(false);
  const [video, setVideo] = useState(false);
  const [loops, setLoops] = useLocalStorage(`cv-loops-${song.id}`, []);
  const [hasHelper] = useHelperEnabled();
  const online = useOnlineStatus();
  const link = cleanUrl(song.reference_url);
  const videoId = online ? youTubeId(link) : null;

  // Slowing one song down should not slow the next.
  const { setSpeed } = player;
  useEffect(() => setSpeed(1), [setSpeed]);

  let status = "";
  if (player.shifting) status = songKey ? `Changing to ${songKey}…` : "Changing key…";
  else if (player.tooLong) status = "Too long to change key";
  else if (!songKey) status = "This song has no key set, so the recording is as it was made";
  else if (!tune.key) status = unheard ? "Choose the recording's key under More" : "Listening for its key…";
  else if (audio.stuck) status = `In ${tune.key}, as recorded`;
  else status = move ? `In ${songKey}, recorded in ${tune.key}` : `In ${songKey}, as recorded`;

  if (!checked) {
    return <Bar><p className='text-sm text-[var(--color-ink-soft)]'>Looking for the audio…</p></Bar>;
  }

  if (!track) {
    return (
      <Bar>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
          <p className='text-sm text-[var(--color-ink-soft)]'>
            No audio for this song on this device yet.
          </p>
          <label className='inline-flex items-center gap-1 h-8 px-3 text-xs rounded border border-[var(--color-border)] text-[var(--color-ink)] cursor-pointer hover:border-[var(--color-ink)] focus-within:ring-2'>
            <Upload size={12} /> Load audio file
            <input
              type='file'
              accept='audio/*'
              className='sr-only'
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                audio.pickFile(file);
              }}
            />
          </label>
          {hasHelper && videoId && (
            // Nothing is saved for this song, so there is nothing to replace.
            <GetYouTubeAudio videoId={videoId} onFile={(file) => audio.keepFetched(file, async () => true)} />
          )}
          {videoId && (
            <Button variant={video ? "primary" : "secondary"} size='sm' aria-pressed={video} onClick={() => setVideo((v) => !v)}>
              Video
            </Button>
          )}
        </div>
        {video && videoId && <YouTubePractice videoId={videoId} link={link} />}
      </Bar>
    );
  }

  const keys = keyChoices(/m$/.test(songKey || tune.key || "")).map((key) => ({ key, label: key }));
  const moreButton = (
    <Button variant='ghost' size='sm' hitArea aria-expanded={more} onClick={() => setMore((m) => !m)}>
      {more ? "Less" : "More"} {more ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
    </Button>
  );
  const statusText = (
    <span role='status' className='text-xs text-[var(--color-ink-soft)]'>
      {status}
    </span>
  );

  if (more) {
    return (
      <Bar>
        <div className='flex items-center justify-between gap-3'>
          {statusText}
          {moreButton}
        </div>
        <RecordingPlayer player={player} loops={loops} onLoopsChange={setLoops}>
          <OriginalKey
            player={player}
            value={tune.key}
            choices={keys}
            unheard={unheard}
            onCorrect={(key) => setTune((t) => ({ ...t, key }))}
            onRefresh={audio.startOver}
          />
        </RecordingPlayer>
        <label className='flex items-center gap-2 text-sm text-[var(--color-ink-soft)] cursor-pointer'>
          <input
            type='checkbox'
            checked={playOn}
            onChange={(e) => onPlayOnChange(e.target.checked)}
            className='w-4 h-4 accent-[var(--color-ink)]'
          />
          Go to the next song when this one ends
        </label>
      </Bar>
    );
  }

  return (
    <Bar>
      <div className='flex items-center gap-3'>
        <Button
          variant='primary'
          size='icon'
          hitArea
          onClick={player.toggle}
          aria-label={player.playing ? "Pause the recording" : "Play the recording"}
        >
          {player.playing ? <Pause size={15} /> : <Play size={15} />}
        </Button>
        <div className='flex-1 min-w-0'>
          <input
            type='range'
            min={0}
            max={player.length || 0}
            step={0.1}
            value={Math.min(player.time, player.length || 0)}
            onChange={(e) => player.seek(Number(e.target.value))}
            className='block w-full accent-[var(--color-accent)]'
            aria-label='Position'
            aria-valuetext={clockText(player.time)}
          />
          <div className='flex items-baseline justify-between gap-3'>
            {statusText}
            <span className='font-mono text-xs text-[var(--color-ink-soft)] tabular-nums shrink-0'>
              {clockText(player.time)} / {clockText(player.length)}
            </span>
          </div>
        </div>
        {moreButton}
      </div>
    </Bar>
  );
}

function Bar({ children }) {
  return (
    <section
      aria-label='Recording'
      className='shrink-0 max-h-[45vh] overflow-y-auto px-3 sm:px-4 py-2 space-y-3 border-t border-[var(--color-border)] bg-[var(--color-bg)] safe-x'
    >
      {children}
    </section>
  );
}
