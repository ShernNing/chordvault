import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chartSections, sectionAt } from "../../lib/sectionNav";
import { ROW_MARGIN } from "../../lib/stageColumns";

const GAP = 12; // left above a heading that was jumped to

// The sections with a line on screen, in columns.
function onScreen(el, chart) {
  const { top, bottom } = el.getBoundingClientRect();
  const margin = (bottom - top) * 0.1; // a line cut off at the edge doesn't count
  const seen = new Set();
  for (const block of chart.querySelectorAll("[data-stage-section]")) {
    const box = block.getBoundingClientRect();
    if (box.top < bottom - margin && box.bottom > top + margin) seen.add(Number(block.dataset.stageSection));
  }
  seen.delete(-1); // lines before the first heading
  return [...seen];
}

/**
 * The sections of the chart, down its side: tap one to go there. Short names on
 * phones, full ones where there is room. Keeps its own state so that following
 * the scroll doesn't redraw the chart. In two `columns` every section on screen is
 * lit, as there is no telling which is being read. Give it a `key` per setlist entry.
 */
export default function SectionRail({ content, scrollRef, chartRef, columns = false, onJump }) {
  const sections = useMemo(() => chartSections(content), [content]);
  const [current, setCurrent] = useState([0]);
  const railRef = useRef(null);
  // The section tapped stays lit until the chart is scrolled away from it.
  const tappedTop = useRef(null);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    const from = el.getBoundingClientRect().top;
    return {
      el,
      end: el.scrollHeight - el.clientHeight,
      heads: [...chartRef.current.querySelectorAll(".section-header")].map((h) => {
        const block = h.closest("[data-stage-row]");
        return {
          top: h.getBoundingClientRect().top - from,
          rowTop: block && block.parentElement.getBoundingClientRect().top - from + Number(block.dataset.stageRow),
        };
      }),
    };
  }, [scrollRef, chartRef]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;
    let frame = 0;
    const follow = () => {
      frame = 0;
      if (!scrollRef.current || !chartRef.current) return;
      const { el, end, heads } = measure();
      if (tappedTop.current != null) {
        if (Math.abs(el.scrollTop - tappedTop.current) <= 2) return;
        tappedTop.current = null;
      }
      const view = el.clientHeight;
      const next = columns
        ? onScreen(el, chartRef.current)
        : [sectionAt(heads.map((h) => h.top), view, end > 0 && el.scrollTop >= end - 2)];
      setCurrent((now) => (now.join() === next.join() ? now : next));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(follow);
    };
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [measure, scrollRef, chartRef, columns]);

  // Long songs: keep the lit name in view, without moving anything but the list.
  useEffect(() => {
    const rail = railRef.current;
    const item = rail?.querySelector("[aria-current]");
    if (item) rail.scrollTo({ top: item.offsetTop - (rail.clientHeight - item.offsetHeight) / 2 });
  }, [current]);

  const go = (index) => {
    const { el, end, heads } = measure();
    const head = heads[index];
    if (!head) return;
    // In columns, show the whole row it is in, unless it would be off the screen.
    const wholeRow = head.rowTop != null && head.top - head.rowTop < el.clientHeight * 0.6;
    const to = wholeRow ? head.rowTop - ROW_MARGIN : head.top - GAP;
    const top = Math.max(0, Math.min(end, Math.round(el.scrollTop + to)));
    tappedTop.current = top;
    setCurrent([index]);
    onJump?.();
    el.scrollTo({ top }); // no gliding: a long song would take seconds
  };

  // Changing between one and two columns moves everything: stay with the same section.
  const place = useRef({ columns, go: null, at: 0 });
  useEffect(() => {
    place.current.go = go;
    place.current.at = current[0] ?? 0;
  });
  useEffect(() => {
    if (place.current.columns === columns) return undefined;
    place.current.columns = columns;
    const { at } = place.current;
    const frame = requestAnimationFrame(() => at > 0 && place.current.go(at));
    return () => cancelAnimationFrame(frame);
  }, [columns]);

  if (sections.length < 2) return null;

  return (
    <nav
      ref={railRef}
      aria-label='Sections'
      className='relative shrink-0 overflow-y-auto overscroll-contain py-2 border-r border-[var(--color-border)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      style={{ paddingLeft: "env(safe-area-inset-left, 0px)" }}
    >
      <ul className='w-12 lg:w-36 px-1 lg:px-2 space-y-0.5'>
        {sections.map((section, i) => (
          <li key={i}>
            <button
              type='button'
              aria-label={`Go to ${section.name}${section.nth > 1 ? `, time ${section.nth}` : ""}`}
              aria-current={current.includes(i) ? "location" : undefined}
              onClick={() => go(i)}
              className={`w-full min-h-10 lg:min-h-9 px-1 lg:px-2.5 rounded text-center lg:text-left text-xs lg:text-sm font-medium break-words transition-colors ${
                !current.includes(i)
                  ? "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)]"
                  : current.length > 1
                    ? "bg-[var(--color-bg-warm)] text-[var(--color-ink)]"
                    : "bg-[var(--color-ink)] text-[var(--color-bg)]"
              }`}
            >
              <span className='lg:hidden'>{section.short}</span>
              <span className='hidden lg:inline'>{section.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
