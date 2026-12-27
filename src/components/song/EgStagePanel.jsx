import { useState } from "react";
import { X } from "lucide-react";
import { useEgParts } from "../../lib/egHooks";
import { useLocalStorage } from "../../lib/hooks";
import { displayEntry, entryType } from "../../lib/egLicks";
import { UNSECTIONED, partSections, partSemitones, findPartByName } from "../../lib/egParts";
import { pickPart } from "../../lib/egTab";
import { EntryBody, ToneNote } from "./EgEntryView";
import PlayStyleGuide from "./PlayStyleGuide";
import { STYLES } from "../../lib/voicings/worship";
import { usePlayStyle } from "../../lib/usePlayStyle";
import { useSavedShapes } from "../../lib/useOwnShapes";
import { Button } from "../ui";
import { Segmented } from "../ui/Menu";

const STYLE_TAB = "play-style";

/**
 * Read-only electric part for performing, with the play style guide as the last
 * tab (and the first thing shown when a song has no part yet). Opens on the player's assigned part
 * when there is one, else the part this device last used. Electric players read
 * the sounding key, so `semitones` must not include the acoustic capo.
 */
export default function EgStagePanel({
  song,
  semitones = 0,
  displayKey = null,
  assignedPart = null,
  bpm = null,
  onClose,
}) {
  const { parts, status, error } = useEgParts(song);
  const [myPart, setMyPart] = useLocalStorage("cv-eg-my-part", "EG 1");
  const [pickedId, setPickedId] = useState(null);

  const wanted = assignedPart || myPart;
  const [play, setPlay] = usePlayStyle();
  const { picks, plan } = useSavedShapes(song, play.style, semitones);
  const showStyle =
    pickedId === STYLE_TAB || (!parts.length && status !== "loading");
  const part = showStyle
    ? null
    : parts.find((p) => p.id === pickedId) || pickPart(parts, wanted);
  const shift = part ? partSemitones(song, part, semitones) : 0;
  const missingMine =
    part && assignedPart && !pickedId && !findPartByName(parts, assignedPart);

  return (
    <div className='h-full flex flex-col' aria-label='Electric guitar part' role='region'>
      <div className='flex items-center gap-1 px-3 py-2 border-b border-[var(--color-border)] shrink-0 overflow-x-auto'>
        {parts.map((p) => (
          <Button
            key={p.id}
            variant={p.id === part?.id ? "primary" : "secondary"}
            size='sm'
            className='shrink-0'
            aria-pressed={p.id === part?.id}
            onClick={() => {
              setPickedId(p.id);
              // An assignment is for this setlist only; don't let it change the
              // part this device opens elsewhere.
              if (!assignedPart) setMyPart(p.name);
            }}
          >
            {p.name}
          </Button>
        ))}
        <Button
          variant={showStyle ? "primary" : "secondary"}
          size='sm'
          className='shrink-0'
          aria-pressed={showStyle}
          onClick={() => setPickedId(STYLE_TAB)}
        >
          Play style
        </Button>
        {onClose && (
          <Button
            variant='ghost'
            size='icon-sm'
            className='ml-auto shrink-0'
            onClick={onClose}
            aria-label='Hide electric part'
          >
            <X size={14} />
          </Button>
        )}
      </div>
      <div className='flex-1 min-h-0 overflow-y-auto p-3 space-y-4'>
        {missingMine && (
          <p className='text-xs text-[var(--color-ink-soft)]'>
            No {assignedPart} for this song. Showing {part.name}.
          </p>
        )}
        {part?.source === "suggested" && (
          <p className='text-xs text-[var(--color-ink-soft)]'>
            Suggested from the chords, not the recorded part.
          </p>
        )}
        {status === "loading" && !part && (
          <p className='text-sm text-[var(--color-ink-muted)] text-center py-6'>
            Loading parts…
          </p>
        )}
        {status === "error" && (
          <p className='text-sm text-[var(--color-ink-soft)]'>
            Could not load parts: {error}
          </p>
        )}
        {showStyle && (
          <>
            <div className='overflow-x-auto'>
              <Segmented
                label='Play style'
                options={STYLES}
                value={play.style}
                onChange={(style) => setPlay({ style })}
              />
            </div>
            <PlayStyleGuide
              song={song}
              styleId={play.style}
              semitones={semitones}
              targetKey={displayKey}
              bpm={bpm}
              picks={picks}
              plan={plan}
              showShapes
            />
          </>
        )}
        {part && partSections(part, song.parsed_content).map(({ section, entries, note }) => (
          <section key={section} className='space-y-2'>
            <h3 className='text-xs font-bold uppercase tracking-wider text-[var(--color-accent-text)]'>
              {section === UNSECTIONED ? "Anywhere" : section}
            </h3>
            <ToneNote note={note} />
            {/* Shapes sit side by side to fit more on screen; licks take a row. */}
            <div className='flex flex-wrap gap-x-3 gap-y-2'>
            {entries.map((raw) => {
              const entry = displayEntry(raw, shift, displayKey);
              return (
                <div
                  key={entry.id}
                  className={entryType(entry) === "lick" ? "w-full" : "w-[120px]"}
                >
                  {entry.chord && (
                    <span className='font-mono text-sm font-bold text-[var(--color-ink)]'>
                      {entry.chord}
                    </span>
                  )}
                  <EntryBody entry={entry} stacked />
                </div>
              );
            })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
