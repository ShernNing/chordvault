// Read-only drawing of electric guitar entries, shared by the editor panel and
// the stage view.
import { useEffect, useRef, useState } from "react";
import FretboardDiagram from "../voicings/FretboardDiagram";
import { STRING_LABELS, entryType } from "../../lib/egLicks";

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
        <LickTabStrip notes={entry.notes || []} />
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

// Horizontal tab strip, 6 horizontal lines, notes plotted left→right.
// Long licks wrap onto multiple staves so notes stay big & legible.
// Reflows to the available width (panel resize aware) via ResizeObserver.
export function LickTabStrip({ notes }) {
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
  const perRow = Math.max(
    1,
    Math.min(notes.length, Math.floor(usable / minSlot)),
  );
  const slot = usable / perRow;

  const rows = [];
  for (let i = 0; i < notes.length; i += perRow)
    rows.push(notes.slice(i, i + perRow));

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
              {rowNotes.map((n, col) => {
                const x = labelW + padX + col * slot + slot / 2;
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
