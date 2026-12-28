import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Pause, Play, Upload, X } from "lucide-react";
import { useLocalStorage, useOnlineStatus } from "../../lib/hooks";
import { cleanUrl, clockText } from "../../lib/practice";
import { recordingKeys } from "../../lib/setlistKey";
import { keyChoices } from "../../lib/shift";
import { youTubeId } from "../../lib/youtube";
import { useHelperEnabled } from "../../lib/youtubeHelper";
import { Button } from "../ui";
import GetYouTubeAudio from "../song/GetYouTubeAudio";
import RecordingPlayer, { OriginalKey } from "../song/RecordingPlayer";
import YouTubePractice from "../song/YouTubePractice";

/**
 * The recording of the song on stage, in the setlist's key unless another is picked
 * for it here: `ownKey`, changed with `onOwnKey(key, base)`, where picking `base`
 * (the chart's key) goes back to following the chart. `audio` comes from
 * useSongAudio in SetlistPerformer, which keeps one player for the whole set.
 * `onClose` puts it away, which stops it. Give this a `key` per setlist entry.
 */
export default function SetAudioBar({ song, chartKey, ownKey, onOwnKey, audio, playOn, onPlayOnChange, onClose }) {
  const { track, checked, unheard, tune, setTune, player } = audio;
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

  // What it is heard in: the chart's key unless another was picked just for it.
  const base = chartKey || tune.key;
  const songKey = ownKey || chartKey;
  const keys = recordingKeys(base);
  const heard = ownKey || base;
  const canChange = !!tune.key && !player.tooLong && !audio.stuck;
  const stepKey = (by) => onOwnKey(keys[(keys.indexOf(heard) + by + 12) % 12], base);

  let status = "";
  if (player.shifting) status = songKey ? `Changing to ${songKey}…` : "Changing key…";
  else if (player.tooLong) status = "Too long to change key";
  else if (!tune.key) status = unheard ? "Choose the recording's key under More" : "Listening for its key…";
  else if (audio.stuck) status = `In ${tune.key}, as recorded`;
  else {
    const chart = !chartKey ? "The chart has no key set." : ownKey ? `The chart is in ${chartKey}.` : "Same key as the chart.";
    status = `${chart} Recorded in ${tune.key}.`;
  }

  const closeButton = (
    <Button variant='ghost' size='icon-sm' hitArea className='shrink-0' aria-label='Close the player' title='Close the player' onClick={onClose}>
      <X size={15} />
    </Button>
  );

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
          <span className='ml-auto'>{closeButton}</span>
        </div>
        {video && videoId && <YouTubePractice videoId={videoId} link={link} />}
      </Bar>
    );
  }

  const originals = keyChoices(/m$/.test(songKey || tune.key || "")).map((key) => ({ key, label: key }));
  const moreButton = (
    <Button variant='ghost' size='sm' hitArea aria-expanded={more} onClick={() => setMore((m) => !m)}>
      {more ? "Less" : "More"} {more ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
    </Button>
  );
  const keyControl = (
    <>
      <div className='flex items-center gap-1 shrink-0' role='group' aria-label='Recording key'>
        <Button variant='secondary' size='icon-sm' hitArea aria-label='Recording key down' disabled={!canChange} onClick={() => stepKey(-1)}>
          −
        </Button>
        <select
          aria-label='Recording key'
          value={canChange ? heard : ""}
          disabled={!canChange}
          onChange={(e) => {
            onOwnKey(e.target.value, base);
            e.target.blur(); // or a page pedal would change it
          }}
          className='h-8 px-1.5 text-sm font-semibold rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
        >
          {!canChange && <option value=''>Key</option>}
          {keys.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </select>
        <Button variant='secondary' size='icon-sm' hitArea aria-label='Recording key up' disabled={!canChange} onClick={() => stepKey(1)}>
          +
        </Button>
      </div>
      <span role='status' className='min-w-0 text-xs text-[var(--color-ink-soft)]'>
        {status}
      </span>
      {ownKey && chartKey && (
        <Button variant='secondary' size='sm' hitArea className='shrink-0' onClick={() => onOwnKey(chartKey, base)}>
          Match chart
        </Button>
      )}
    </>
  );

  if (more) {
    return (
      <Bar>
        <div className='flex items-start gap-3'>
          <div className='flex flex-1 min-w-0 items-center gap-2'>{keyControl}</div>
          {moreButton}
          {closeButton}
        </div>
        <RecordingPlayer player={player} loops={loops} onLoopsChange={setLoops}>
          <OriginalKey
            player={player}
            value={tune.key}
            choices={originals}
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
      <div className='flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2'>
        <Button
          variant='primary'
          size='icon'
          hitArea
          onClick={player.toggle}
          aria-label={player.playing ? "Pause the recording" : "Play the recording"}
        >
          {player.playing ? <Pause size={15} /> : <Play size={15} />}
        </Button>
        {/* A row of its own on phones, beside the play button elsewhere. */}
        <div className='order-last sm:order-none basis-full sm:basis-auto sm:max-w-[50%] flex items-center gap-2'>
          {keyControl}
        </div>
        <input
          type='range'
          min={0}
          max={player.length || 0}
          step={0.1}
          value={Math.min(player.time, player.length || 0)}
          onChange={(e) => player.seek(Number(e.target.value))}
          className='flex-1 min-w-0 accent-[var(--color-accent)]'
          aria-label='Position'
          aria-valuetext={clockText(player.time)}
        />
        <span className='font-mono text-xs text-[var(--color-ink-soft)] tabular-nums shrink-0'>
          {clockText(player.time)} / {clockText(player.length)}
        </span>
        {moreButton}
        {closeButton}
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
