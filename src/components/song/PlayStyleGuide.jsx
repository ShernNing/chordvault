import { useMemo } from "react";
import { X } from "lucide-react";
import ShapeCard from "../voicings/ShapeCard";
import { ToneNote } from "./EgEntryView";
import { Button } from "../ui";
import { playNotes, styleGuide } from "../../lib/playStyles";
import { styleById, styleIn, voiceContent } from "../../lib/voicings/worship";
import { getSongMeter } from "../../lib/meter";
import { transposeParsedContent } from "../../lib/transposition";

/**
 * How to play this song in the chosen style: each section in order, then touch
 * and tone. `showShapes` adds the chord shapes, for when they are not already on
 * the chart beside it. `picks` and `plan` are the choices saved for the song, so
 * the shapes here are the ones on its chart.
 */
export default function PlayStyleGuide({
  song,
  styleId,
  semitones = 0,
  targetKey = null,
  bpm = null,
  picks = null,
  plan = null,
  showShapes = false,
  onClose = null,
}) {
  const style = styleById(styleId);
  const key = targetKey || song.original_key || null;
  const guide = styleGuide(style.id, { bpm, key, meter: getSongMeter(song) });

  const sections = useMemo(() => {
    const content = semitones
      ? transposeParsedContent(song.parsed_content || [], semitones, targetKey)
      : song.parsed_content;
    const voiced = voiceContent(content, { style: style.id, key, picks, plan });
    const notes = playNotes(voiced.map((s) => s.label), styleIn(plan, style.id));
    const seen = new Set();
    return voiced.flatMap((s, i) => {
      const id = s.label.toLowerCase();
      if (seen.has(id)) return [];
      seen.add(id);
      const shapes = [];
      for (const it of s.items) {
        if (!shapes.some((x) => x.chord === it.chord && String(x.frets) === String(it.frets))) shapes.push(it);
      }
      return [{ ...notes[i], shapes }];
    });
  }, [song.parsed_content, semitones, targetKey, key, style.id, picks, plan]);

  return (
    <div className='space-y-5'>
      <div className='flex items-start justify-between gap-2'>
        <div>
          <h2 className='text-base font-semibold text-[var(--color-ink)]'>{style.label}</h2>
          <p className='text-sm text-[var(--color-ink-soft)]'>{style.hint}.</p>
        </div>
        {onClose && (
          <Button variant='ghost' size='icon-sm' hitArea onClick={onClose} aria-label='Hide style notes'>
            <X size={14} />
          </Button>
        )}
      </div>

      <div className='space-y-4'>
        {sections.map((s) => (
          <section key={s.label || "song"} className='space-y-1.5'>
            <h3 className='text-sm font-semibold text-[var(--color-accent-text)]'>
              {s.label || "Whole song"}
            </h3>
            <ToneNote note={s} />
            {showShapes && (
              <div className='flex flex-wrap gap-x-3 gap-y-3 pt-1'>
                {s.shapes.map((it) => (
                  <ShapeCard key={it.slot} {...it} move='' prevFrets={null} written={it.chord} width={104} />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      {guide.under && (
        <p className='text-sm text-[var(--color-ink)] rounded-md bg-[var(--color-accent-soft)] px-3 py-2'>
          {guide.under}
        </p>
      )}

      <section>
        <h3 className='text-sm font-semibold text-[var(--color-ink)] mb-1.5'>Touch</h3>
        <ul className='space-y-1.5 text-sm text-[var(--color-ink-soft)] list-disc pl-4'>
          {guide.touch.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className='text-sm font-semibold text-[var(--color-ink)] mb-1.5'>Tone</h3>
        <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm'>
          {guide.setup.map(([what, how]) => (
            <div key={what} className='contents'>
              <dt className='text-[var(--color-ink)]'>{what}</dt>
              <dd className='text-[var(--color-ink-soft)]'>{how}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
