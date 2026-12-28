import { useDragWidth } from "../../lib/useDragWidth";

export const PANEL_WIDTH = 380;
const MIN = 280;
const CHART_MIN = 320; // what the chart keeps, its section list included

const panelOf = (bar) => bar.nextElementSibling;
const fit = (bar, wanted) =>
  Math.round(Math.max(MIN, Math.min(bar.parentElement.clientWidth - CHART_MIN, wanted)));

/**
 * The bar between the chart and the side panel: drag it to resize the panel, or
 * double-click to go back to the usual width. The panel needs to be right after
 * this one in the same row.
 */
export default function PanelResizer({ width, onChange, label }) {
  const handlers = useDragWidth({ panelOf, side: "left", fit, onChange });

  return (
    // The touch area reaches into the panel's margin, not over the chart's scrollbar.
    <div
      role='separator'
      aria-orientation='vertical'
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={MIN}
      tabIndex={0}
      title='Drag to resize, double-click to reset'
      {...handlers}
      onDoubleClick={() => onChange(PANEL_WIDTH)}
      className="group relative z-10 hidden md:flex w-2.5 shrink-0 items-center justify-center cursor-col-resize touch-none select-none border-l border-[var(--color-border)] bg-[var(--color-bg-warm)] after:absolute after:inset-y-0 after:left-0 after:w-5 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
    >
      <span className='h-10 w-1 rounded-full bg-[var(--color-ink-muted)] group-hover:bg-[var(--color-accent)] group-active:bg-[var(--color-accent)]' />
    </div>
  );
}
