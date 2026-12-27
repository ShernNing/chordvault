import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutColumns } from "../../lib/stageColumns";

const HALF = "calc(50% - 16px)";

/**
 * A chart in two columns, a screenful (`view` px) at a time. `units` are its pieces,
 * `[{ node, section, start }]`: a line with its chords and shapes, the first of a
 * section together with the heading. They are placed from their real heights and
 * moved without being drawn again, so shapes appearing or a wider side panel just
 * settles. `onLayout(strips)` gives the columns in reading order, measured from the
 * top of this box.
 */
export default function StageColumns({ units, view, onLayout }) {
  const boxRef = useRef(null);
  const [heights, setHeights] = useState([]);
  const count = units.length;
  const starts = units.map((u) => (u.start ? 1 : 0)).join("");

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

  const { places, strips, height } = useMemo(
    () => layoutColumns(heights.map((h, i) => ({ height: h, start: starts[i] === "1" })), view),
    [heights, starts, view],
  );
  useLayoutEffect(() => onLayout?.(strips), [strips, onLayout]);

  return (
    <div ref={boxRef} data-stage-columns='' className='relative' style={{ height }}>
      {units.map((unit, i) => (
        <div
          key={i}
          data-stage-row={places[i]?.rowTop ?? 0}
          data-stage-section={unit.section}
          className='absolute flow-root'
          style={{ width: HALF, top: places[i]?.top ?? 0, [places[i]?.col ? "right" : "left"]: 0 }}
        >
          {unit.node}
        </div>
      ))}
    </div>
  );
}
