import { useRef } from "react";

export const PANEL_WIDTH = 380;
const MIN = 280;
const CHART_MIN = 320; // what the chart keeps, its section list included

/**
 * The bar between the chart and the side panel: drag it to resize the panel, or
 * double-click to go back to the usual width. The panel is resized directly while
 * dragging and `onChange(width)` is called once, on letting go, so the chart isn't
 * redrawn at every step. It needs to be right after this one in the same row.
 */
export default function PanelResizer({ width, onChange, label }) {
  const drag = useRef(null); // { startX, startWidth, now }

  const fit = (el, wanted) =>
    Math.round(Math.max(MIN, Math.min(el.parentElement.clientWidth - CHART_MIN, wanted)));

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startWidth = el.nextElementSibling.offsetWidth;
    drag.current = { startX: e.clientX, startWidth, now: null };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const el = e.currentTarget;
    const { startX, startWidth } = drag.current;
    drag.current.now = fit(el, startWidth + startX - e.clientX);
    el.nextElementSibling.style.setProperty("--panel-w", `${drag.current.now}px`);
  };
  const onPointerEnd = (e) => {
    const now = drag.current?.now;
    drag.current = null;
    if (now) onChange(now);
    e.currentTarget.blur(); // or a page pedal would resize it
  };
  const onKeyDown = (e) => {
    const by = { ArrowLeft: 24, ArrowRight: -24 }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation(); // these keys also turn the page
    onChange(fit(e.currentTarget, e.currentTarget.nextElementSibling.offsetWidth + by));
  };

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
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onDoubleClick={() => onChange(PANEL_WIDTH)}
      onKeyDown={onKeyDown}
      className="group relative z-10 hidden md:flex w-2.5 shrink-0 items-center justify-center cursor-col-resize touch-none select-none border-l border-[var(--color-border)] bg-[var(--color-bg-warm)] after:absolute after:inset-y-0 after:left-0 after:w-5 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
    >
      <span className='h-10 w-1 rounded-full bg-[var(--color-ink-muted)] group-hover:bg-[var(--color-accent)] group-active:bg-[var(--color-accent)]' />
    </div>
  );
}
