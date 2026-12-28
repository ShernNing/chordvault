import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { COLUMN_GAP, columnTurns, layoutColumns } from "../../lib/stageColumns";
import ColumnTurns from "./ColumnTurns";

/**
 * A chart in `columns` columns, each section spread over them, for a `view` px tall
 * screen. `units` are its pieces, `[{ node, head }]`: a heading, or a line with its
 * chords and shapes. They are placed from their real heights and moved without being
 * drawn again, so shapes appearing or a wider side panel just settles.
 * `onLayout(rows)` gives the rows, measured from the top of this box.
 */
export default function StageColumns({ units, columns, view, onLayout }) {
  const boxRef = useRef(null);
  const [heights, setHeights] = useState([]);
  const count = units.length;
  const heads = units.map((u) => (u.head ? 1 : 0)).join("");

  useLayoutEffect(() => {
    const blocks = [...boxRef.current.children];
    const measure = () => {
      const next = blocks.map((b) => Math.ceil(b.getBoundingClientRect().height));
      setHeights((now) => (now.length === next.length && now.every((h, i) => h === next[i]) ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    blocks.forEach((b) => observer.observe(b));
    return () => observer.disconnect();
  }, [count]);

  const { places, rows, height, turns } = useMemo(() => {
    const pieces = heights.map((h, i) => ({ height: h, head: heads[i] === "1" }));
    const layout = layoutColumns(pieces, view, columns);
    return { ...layout, turns: columnTurns(pieces, layout.rows) };
  }, [heights, heads, view, columns]);
  // Where a column starts, and the gap before it.
  const startOf = (col) => `calc((100% + ${COLUMN_GAP}px) * ${col / columns})`;
  const gapBefore = (col) => `calc((100% + ${COLUMN_GAP}px) * ${col / columns} - ${COLUMN_GAP}px)`;
  useLayoutEffect(() => onLayout?.(rows), [rows, onLayout]);

  return (
    <div data-stage-columns='' className='relative' style={{ height }}>
      <ColumnTurns turns={turns.map(({ after, from, to }) => ({ left: gapBefore(after + 1), from, to }))} />
      <div ref={boxRef}>
        {units.map((unit, i) => (
          <div
            key={i}
            className='absolute flow-root'
            style={{
              width: unit.head ? "100%" : gapBefore(1),
              top: places[i]?.top ?? 0,
              left: startOf(places[i]?.col ?? 0),
            }}
          >
            {unit.node}
          </div>
        ))}
      </div>
    </div>
  );
}
