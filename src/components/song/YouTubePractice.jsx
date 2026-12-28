import { useCallback, useEffect, useRef, useState } from "react";
import { clockText, loopTarget } from "../../lib/practice";
import { loopReady, NO_LOOP } from "../../lib/useRecordingPlayer";
import { loadYouTubeApi, youTubeErrorText } from "../../lib/youtube";
import { Button } from "../ui";

/**
 * A YouTube reference, with the speeds YouTube offers and an A-B loop. `small` leaves
 * just the video, which plays on, still slowed down and looping.
 */
export default function YouTubePractice({ videoId, link, small = false }) {
  const boxRef = useRef(null);
  const playerRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rates, setRates] = useState([]);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(NO_LOOP);
  const [error, setError] = useState(null);
  const loopRef = useRef(loop);
  loopRef.current = loop;

  const now = () => playerRef.current?.getCurrentTime?.() ?? 0;
  const goBack = useCallback(() => {
    playerRef.current?.seekTo(loopRef.current.a, true);
    playerRef.current?.playVideo();
  }, []);

  useEffect(() => {
    let alive = true;
    let player = null;
    setReady(false);
    setPlaying(false);
    setRate(1);
    setLoop(NO_LOOP);
    setError(null);
    // YouTube replaces this element with its frame, so React must not own it.
    const target = document.createElement("div");
    boxRef.current.replaceChildren(target);
    loadYouTubeApi()
      .then((YT) => {
        if (!alive) return;
        player = new YT.Player(target, {
          host: "https://www.youtube-nocookie.com",
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0 },
          events: {
            onReady: () => {
              if (!alive) return;
              playerRef.current = player;
              setRates(player.getAvailablePlaybackRates());
              setReady(true);
            },
            onStateChange: ({ data }) => {
              if (!alive) return;
              setPlaying(data === YT.PlayerState.PLAYING);
              // A loop ending exactly at the end of the video.
              if (data === YT.PlayerState.ENDED && loopReady(loopRef.current)) goBack();
            },
            onPlaybackRateChange: ({ data }) => alive && setRate(data),
            onError: ({ data }) => alive && setError(youTubeErrorText(data)),
          },
        });
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
      playerRef.current = null;
      player?.destroy?.();
    };
  }, [videoId, goBack]);

  useEffect(() => {
    if (!playing || !loopReady(loop)) return undefined;
    const timer = setInterval(() => {
      if (loopTarget(now(), loop) != null) goBack();
    }, 50);
    return () => clearInterval(timer);
  }, [playing, loop, goBack]);

  return (
    <div className='space-y-3'>
      <div
        ref={boxRef}
        className={`w-full max-w-xl aspect-video rounded overflow-hidden bg-black ${error ? "hidden" : ""}`}
      />
      {error && (
        <p role='alert' className='text-sm text-[var(--color-ink)]'>
          {error}{" "}
          <a href={link} target='_blank' rel='noopener noreferrer' className='underline underline-offset-2'>
            Open it on YouTube
          </a>
        </p>
      )}
      {ready && !error && !small && (
        <>
          <div className='flex flex-wrap items-center gap-1' role='group' aria-label='Speed'>
            {rates.map((r) => (
              <Button
                key={r}
                variant={rate === r ? "primary" : "secondary"}
                size='sm'
                aria-pressed={rate === r}
                onClick={() => playerRef.current?.setPlaybackRate(r)}
              >
                {Math.round(r * 100)}%
              </Button>
            ))}
          </div>
          <div className='flex flex-wrap items-center gap-1'>
            <Button variant='secondary' size='sm' onClick={() => setLoop({ a: now(), b: null })}>
              Loop start{loop.a != null ? ` ${clockText(loop.a, 1)}` : ""}
            </Button>
            <Button
              variant='secondary'
              size='sm'
              disabled={loop.a == null}
              onClick={() => {
                const b = now();
                setLoop((l) => (b - l.a >= 0.2 ? { ...l, b } : l));
              }}
            >
              Loop end{loop.b != null ? ` ${clockText(loop.b, 1)}` : ""}
            </Button>
            {loop.a != null && (
              <Button variant='ghost' size='sm' onClick={() => setLoop(NO_LOOP)}>
                Clear loop
              </Button>
            )}
          </div>
        </>
      )}
      {!small && <p className='text-sm text-[var(--color-ink-soft)]'>To change its key, use saved audio.</p>}
    </div>
  );
}
