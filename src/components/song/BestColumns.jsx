import { memo, useLayoutEffect, useRef } from "react";
import { bestColumns, COLUMN_GAP } from "../../lib/stageColumns";
import SongRenderer from "./SongRenderer";

const noop = () => {};

// The recording's clock redraws the page many times a second, and `shapes` is new each
// time. Only the shapes themselves change how tall the chart is.
const Mirror = memo(SongRenderer, (a, b) =>
  Object.keys({ ...a, ...b }).every((k) =>
    k === "shapes" ? !b.voicings || a.shapes?.voiced === b.shapes?.voiced : a[k] === b[k],
  ),
);

/**
 * Works out which layout suits a chart best and calls `onBest(index)` with its place in
 * `layouts`, `[{ count, width }]`: columns, and how wide the chart is then, the ones to
 * prefer first. Tries each on an unseen copy, so what is on screen has no say in it and it
 * can't go back and forth. `view` is the height of the screen. The rest goes to SongRenderer.
 */
export default function BestColumns({ layouts, view, onBest, tappable = false, ...chart }) {
  const ref = useRef(null);
  const tries = JSON.stringify(layouts);

  useLayoutEffect(() => {
    const box = ref.current;
    const measure = () => {
      const units = [...box.querySelectorAll("[data-unit]")];
      // Chords over words must not wrap, or they no longer line up.
      const range = document.createRange();
      const widest = Math.max(
        0,
        ...[...box.querySelectorAll(".chord-line, .chord-lyric-pair > .lyric-line")].map((line) => {
          range.selectNodeContents(line);
          return range.getBoundingClientRect().width;
        }),
      );
      const charts = [];
      JSON.parse(tries).forEach(({ count, width }, index) => {
        const column = (width - (count - 1) * COLUMN_GAP) / count;
        if (count > 1 && column < widest) return;
        for (const unit of units) unit.style.width = `${unit.dataset.unit === "head" ? width : column}px`;
        charts.push({
          index,
          count,
          units: units.map((unit) => ({
            height: Math.ceil(unit.getBoundingClientRect().height),
            head: unit.dataset.unit === "head",
          })),
        });
      });
      for (const unit of units) unit.style.width = "";
      onBest(bestColumns(charts, view)?.index ?? 0);
    };
    measure();
    // As wide as its longest line, so new text, chords, shapes or fonts change its size.
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [tries, view, onBest]);

  return (
    <div aria-hidden='true' className='no-print absolute top-0 left-0 w-0 h-0 overflow-hidden invisible pointer-events-none'>
      <div ref={ref} className='w-max [&_.chord-lyric-pair>.lyric-line]:!whitespace-pre'>
        <Mirror {...chart} onChordClick={tappable ? noop : null} measure />
      </div>
    </div>
  );
}
