import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutColumns } from "../../lib/stageColumns";

const HALF = "calc(50% - 16px)";

/**
 * A chart in two columns, each section spread over both, for a `view` px tall
 * screen. `units` are its pieces, `[{ node, head }]`: a heading, or a line with its
 * chords and shapes. They are placed from their real heights and moved without being
 * drawn again, so shapes appearing or a wider side panel just settles.
 * `onLayout(rows)` gives the rows, measured from the top of this box.
 */
export default function StageColumns({ units, view, onLayout }) {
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

  const { places, rows, height } = useMemo(
    () => layoutColumns(heights.map((h, i) => ({ height: h, head: heads[i] === "1" })), view),
    [heights, heads, view],
  );
  useLayoutEffect(() => onLayout?.(rows), [rows, onLayout]);

  return (
    <div ref={boxRef} data-stage-columns='' className='relative' style={{ height }}>
      {units.map((unit, i) => (
        <div
          key={i}
          className='absolute flow-root'
          style={{
            width: unit.head ? "100%" : HALF,
            top: places[i]?.top ?? 0,
            [places[i]?.col ? "right" : "left"]: 0,
          }}
        >
          {unit.node}
        </div>
      ))}
    </div>
  );
}
