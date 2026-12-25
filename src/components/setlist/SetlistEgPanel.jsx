import { useMemo, useState } from "react";
import { FileDown, UserCheck, X } from "lucide-react";
import { useSetlistEgParts, useSetlistPlayers } from "../../lib/egHooks";
import { useLocalStorage } from "../../lib/hooks";
import { activeParts, findPartByName, legacyPart, partNames } from "../../lib/egParts";
import { semitonesFromKeyToKey } from "../../lib/transposition";
import { useAuth } from "../../lib/AuthContext";
import { useToast } from "../../lib/toast";
import { Button, Input } from "../ui";

const DEFAULT_NAMES = ["EG 1", "EG 2"];

/** Who plays which electric part in this setlist, plus part-sheet export. */
export default function SetlistEgPanel({ setlist, slots }) {
  const { userId } = useAuth();
  const toast = useToast();
  const songs = useMemo(() => slots.map((s) => s.song).filter(Boolean), [slots]);
  const { bySong, status } = useSetlistEgParts(songs);
  const { players, missing, add, update, remove } = useSetlistPlayers(setlist.id);
  const [, setMyPart] = useLocalStorage("cv-eg-my-part", "EG 1");

  const partsOf = (song) =>
    status === "legacy"
      ? song.electric_guitar_notes?.length ? [legacyPart(song)] : []
      : activeParts(bySong[song.id]);
  const existing = partNames(songs.map(partsOf));
  const choices = [
    ...new Set([...existing, ...players.map((p) => p.part_name), ...DEFAULT_NAMES]),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const [name, setName] = useState("");
  const [part, setPart] = useState("EG 1");
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    if (busy) return false;
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      toast.error(e?.message || "Could not save");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const claim = (player) =>
    run(async () => {
      // One "me" per setlist.
      for (const p of players)
        if (p.user_id === userId && p.id !== player.id) await update(p.id, { user_id: null });
      await update(player.id, { user_id: player.user_id === userId ? null : userId });
      setMyPart(player.part_name);
    });

  const exportSheets = (partName) =>
    run(async () => {
      const sheets = slots
        .filter((s) => s.song)
        .map((s) => {
          const displayKey = s.chosen_key || s.song.original_key || null;
          return {
            song: s.song,
            part: findPartByName(partsOf(s.song), partName),
            displayKey,
            semitones: semitonesFromKeyToKey(s.song.original_key, displayKey),
          };
        })
        .filter((s) => s.part);
      const { exportEgPartsPdf } = await import("../../lib/egPdf");
      exportEgPartsPdf(sheets, `${setlist.name}-${partName}`);
      if (sheets.length < songs.length)
        toast.info(`${songs.length - sheets.length} of ${songs.length} songs have no ${partName}`);
    });

  return (
    <section className='p-3 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-warm)] space-y-3'>
      <h2 className='text-sm font-semibold text-[var(--color-ink)]'>Electric guitar</h2>

      {missing ? (
        <p className='text-xs text-[var(--color-ink-soft)] break-words'>
          Assigning players needs a database update: run{" "}
          <code>supabase/migrations/20261225010000_song_tempo_reference_players.sql</code>.
        </p>
      ) : (
        <>
          {players.length > 0 && (
            <ul className='space-y-1'>
              {players.map((p) => (
                <li key={p.id} className='flex flex-wrap items-center gap-2 text-sm text-[var(--color-ink)]'>
                  <span className='min-w-0 truncate'>{p.name}</span>
                  <select
                    value={p.part_name}
                    disabled={busy}
                    onChange={(e) => {
                      const part_name = e.target.value;
                      run(() => update(p.id, { part_name }));
                    }}
                    aria-label={`Part for ${p.name}`}
                    className='h-7 px-2 text-xs border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]'
                  >
                    {choices.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  {(!p.user_id || p.user_id === userId) && userId && (
                    <Button
                      variant={p.user_id === userId ? "primary" : "ghost"}
                      size='sm'
                      disabled={busy}
                      aria-pressed={p.user_id === userId}
                      onClick={() => claim(p)}
                      title='Open this part for me in Perform'
                    >
                      <UserCheck size={12} /> {p.user_id === userId ? "Me" : "That's me"}
                    </Button>
                  )}
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    disabled={busy}
                    onClick={() => run(() => remove(p.id))}
                    aria-label={`Remove ${p.name}`}
                  >
                    <X size={12} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <form
            className='flex flex-wrap items-center gap-2'
            onSubmit={async (e) => {
              e.preventDefault();
              if (name.trim() && (await run(() => add(name.trim(), part)))) setName("");
            }}
          >
            <Input
              placeholder='Player name'
              aria-label='Player name'
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              className='h-7 text-xs'
              containerClassName='w-40'
            />
            <select
              value={part}
              onChange={(e) => setPart(e.target.value)}
              aria-label='Part'
              className='h-7 px-2 text-xs border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]'
            >
              {choices.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <Button type='submit' variant='secondary' size='sm' disabled={busy || !name.trim()}>
              Add player
            </Button>
          </form>
        </>
      )}

      <div className='flex flex-wrap items-center gap-2'>
        {existing.length === 0 ? (
          <p className='text-xs text-[var(--color-ink-muted)]'>
            {status === "loading"
              ? "Loading parts…"
              : status === "error"
                ? "Could not load parts. Check your connection."
                : "No song in this setlist has an electric part yet."}
          </p>
        ) : (
          existing.map((n) => (
            <Button key={n} variant='secondary' size='sm' disabled={busy} onClick={() => exportSheets(n)}>
              <FileDown size={12} /> {n} PDF
            </Button>
          ))
        )}
      </div>
    </section>
  );
}
