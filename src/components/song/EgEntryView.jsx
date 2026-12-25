// Read-only drawing of electric guitar entries, shared by the editor panel and
// the stage view.
import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import FretboardDiagram from "../voicings/FretboardDiagram";
import { STRING_LABELS, entryType, lickTimes } from "../../lib/egLicks";
import { playLine } from "../../lib/voicings/audio";
import { Button } from "../ui";

/**
 * One chord shape or lick, already transposed for display. `stacked` puts the
 * label under the diagram, for narrow columns.
 */
export function EntryBody({ entry, stacked = false }) {
  const label = entry.label && (
    <p className='text-xs text-[var(--color-ink-soft)] mt-1 break-words'>
      {entry.label}
    </p>
  );
  if (entryType(entry) === "lick") {
    return (
      <>
        <LickTabStrip notes={entry.notes || []} times={lickTimes(entry)} />
        {label}
      </>
    );
  }
  return (
    <div className={stacked ? "" : "flex items-start gap-2"}>
      <div className='shrink-0' style={{ width: 120 }}>
        <FretboardDiagram
          frets={entry.frets}
          width={120}
          highlightRoot
          chordName={entry.chord}
        />
      </div>
      <div className='flex-1 min-w-0'>
        <div className='font-mono text-[11px] font-medium text-[var(--color-ink-soft)]'>
          {entry.frets.map((f) => (f == null ? "x" : f)).join(" ")}
        </div>
        {label}
      </div>
    </div>
  );
}

/** Tone tags and note for a section ("Drive · Delay — build into bar 3"). */
export function ToneNote({ note }) {
  if (!note || (!note.tags?.length && !note.text)) return null;
  return (
    <div className='flex flex-wrap items-center gap-1 px-1'>
      {(note.tags || []).map((t) => (
        <span
          key={t}
          className='text-[10px] px-1.5 py-0.5 rounded-full border border-[var(--color-border)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
        >
          {t}
        </span>
      ))}
      {note.text && (
        <span className='text-xs text-[var(--color-ink-soft)] break-words'>
          {note.text}
        </span>
      )}
    </div>
  );
}

/** Hear a line as written, with its own timing when it came from a recording. */
export function PlayLineButton({ entry, bpm = null, label = "Hear it", size = "sm" }) {
  const [on, setOn] = useState(false);
  const run = useRef(0); // which press is current
  const stopRef = useRef(null);
  const stop = () => {
    run.current++;
    stopRef.current?.();
    stopRef.current = null;
  };
  useEffect(() => stop, []);

  const press = async () => {
    const was = on;
    stop();
    setOn(!was);
    if (was) return;
    const mine = run.current;
    try {
      const halt = await playLine(entry.notes, {
        times: lickTimes(entry),
        bpm: bpm || 90,
        onEnd: () => mine === run.current && setOn(false),
      });
      if (mine === run.current) stopRef.current = halt;
      else halt(); // stopped while the sound was still loading
    } catch (e) {
      console.warn("Line playback failed", e);
      if (mine === run.current) setOn(false);
    }
  };

  return (
    <Button variant='secondary' size={size} onClick={press} aria-pressed={on}>
      {on ? <Square size={11} /> : <Play size={12} />} {on ? "Stop" : label}
    </Button>
  );
}

/** Lead lines for one section, under its heading on the chart. */
export function ChartLeads({ leads }) {
  return (
    <div className='section-lead no-print'>
      {leads.map(({ entry, part, note, bpm, playable }) => (
        <div key={entry.id}>
          <div className='section-lead-head'>
            <span>
              <b>Lead line</b> · {part}
              {note ? ` · ${note}` : ""}
            </span>
            {playable && <PlayLineButton entry={entry} bpm={bpm} size='xs' />}
          </div>
          <LickTabStrip notes={entry.notes} times={lickTimes(entry)} />
          {entry.label && <p>{entry.label}</p>}
        </div>
      ))}
    </div>
  );
}

// How wide each note's slot is, so the tab breathes like the rhythm: a held note
// gets more room than a quick one. Even when the timing isn't known.
function slotWeights(notes, times) {
  if (!times) return notes.map(() => 1);
  const steps = times.map((t, i) => (times[i + 1] ? times[i + 1][0] - t[0] : t[1]));
  const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 3)] || 0.3;
  return steps.map((s) => Math.min(2.2, Math.max(0.85, s / usual)));
}

// Horizontal tab strip, 6 horizontal lines, notes plotted left→right.
// Long licks wrap onto multiple staves so notes stay big & legible.
// Reflows to the available width (panel resize aware) via ResizeObserver.
export function LickTabStrip({ notes, times = null }) {
  const wrapRef = useRef(null);
  const [boxW, setBoxW] = useState(0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w) setBoxW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const labelText = (n) => {
    if (n.slideTo != null)
      return `${n.fret}${n.slideTo > n.fret ? "/" : "\\"}${n.slideTo}`;
    if (n.bend != null)
      return `${n.fret}b${n.bend === 1 ? "½" : n.bend === 2 ? "" : n.bend}`;
    return String(n.fret);
  };

  if (!notes || notes.length === 0) {
    return (
      <div
        ref={wrapRef}
        className='text-xs text-[var(--color-ink-soft)] italic'
      >
        No notes
      </div>
    );
  }

  const labelW = 20;
  const padX = 8;
  const padY = 16;
  const stringSpacing = 16;
  const minSlot = 34; // min px per note → stays readable
  const staffH = padY * 2 + stringSpacing * 5;
  const rowGap = 16;

  // 420 fallback ≈ default panel content width (avoids first-paint flash before ResizeObserver fires)
  const avail = Math.max(boxW || 420, minSlot + labelW + padX * 2);
  const usable = avail - labelW - padX * 2;
  const weights = slotWeights(notes, times);
  const rows = [];
  let wide = Infinity;
  notes.forEach((n, i) => {
    if ((wide + weights[i]) * minSlot > usable) {
      rows.push([]);
      wide = 0;
    }
    rows[rows.length - 1].push({ n, at: wide, w: weights[i] });
    wide += weights[i];
  });
  // Every row uses the same scale; one short row doesn't stretch out thin.
  const widest = Math.max(...rows.map((r) => r[r.length - 1].at + r[r.length - 1].w));
  const slot = Math.min(usable / widest, minSlot * 2.2);

  const totalW = avail;
  const totalH = rows.length * staffH + (rows.length - 1) * rowGap;

  return (
    <div ref={wrapRef} style={{ width: "100%" }}>
      <svg
        viewBox={`0 0 ${totalW} ${totalH}`}
        width='100%'
        height={totalH}
        style={{ display: "block", overflow: "visible" }}
      >
        {rows.map((rowNotes, rowIdx) => {
          const baseY = rowIdx * (staffH + rowGap);
          return (
            <g key={`row-${rowIdx}`}>
              {STRING_LABELS.map((label, i) => {
                const y = baseY + padY + (5 - i) * stringSpacing;
                return (
                  <g key={`s-${rowIdx}-${i}`}>
                    <line
                      x1={labelW}
                      y1={y}
                      x2={totalW - padX}
                      y2={y}
                      stroke='var(--color-ink-soft)'
                      strokeWidth={0.6}
                    />
                    <text
                      x={2}
                      y={y + 3.5}
                      fontSize={10}
                      fill='var(--color-ink-soft)'
                      fontFamily='ui-monospace, monospace'
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
              {rowNotes.map(({ n, at, w: room }, col) => {
                const x = labelW + padX + (at + Math.min(room, 1) / 2) * slot;
                const y = baseY + padY + (5 - n.string) * stringSpacing;
                const text = labelText(n);
                const w = Math.max(18, text.length * 7 + 8);
                const isBend = n.bend != null;
                return (
                  <g key={`n-${rowIdx}-${col}`}>
                    <rect
                      x={x - w / 2}
                      y={y - 7}
                      width={w}
                      height={14}
                      rx={2}
                      fill='var(--color-bg)'
                      stroke={isBend ? "#d97706" : "var(--color-accent)"}
                      strokeWidth={1}
                    />
                    <text
                      x={x}
                      y={y + 4}
                      textAnchor='middle'
                      fontSize={10.5}
                      fontFamily='ui-monospace, monospace'
                      fill='var(--color-ink)'
                      fontWeight='700'
                    >
                      {text}
                    </text>
                    {isBend && (
                      <text
                        x={x + w / 2 + 2}
                        y={y - 4}
                        fontSize={8}
                        fill='#d97706'
                        fontFamily='ui-monospace, monospace'
                      >
                        ↑
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
