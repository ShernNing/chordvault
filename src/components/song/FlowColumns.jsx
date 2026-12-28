import { useLayoutEffect, useRef, useState } from "react";
import { COLUMN_GAP, FLOW_NARROWEST } from "../../lib/stageColumns";
import ColumnTurns from "./ColumnTurns";

/**
 * Up to `count` columns, filled by the browser: fewer where they would be too narrow.
 * `children` are pieces that must not be cut. Looks at where they ended up to show how
 * reading goes on from one column to the next.
 */
export default function FlowColumns({ count, children }) {
  const ref = useRef(null);
  const [turns, setTurns] = useState([]);

  useLayoutEffect(() => {
    const flow = ref.current;
    const measure = () => {
      const box = flow.getBoundingClientRect();
      const columns = []; // { left, top, bottom }
      for (const piece of flow.children) {
        const { left, top, bottom } = piece.getBoundingClientRect();
        const last = columns[columns.length - 1];
        if (last && Math.abs(last.left - left) < 2) last.bottom = bottom;
        else columns.push({ left, top, bottom });
      }
      const next = columns.slice(1).map((column, i) => ({
        left: Math.round(column.left - box.left - COLUMN_GAP),
        from: Math.round(columns[i].bottom - box.top),
        to: Math.round(column.top - box.top),
      }));
      setTurns((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    [flow, ...flow.children].forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [children]);

  return (
    <div className='relative'>
      <ColumnTurns turns={turns} />
      <div ref={ref} style={{ columns: `${count} ${FLOW_NARROWEST}px`, columnGap: COLUMN_GAP }}>
        {children}
      </div>
    </div>
  );
}
