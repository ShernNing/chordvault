import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chartSections, sectionAt } from "../../lib/sectionNav";

const GAP = 12; // left above a heading that was jumped to

/**
 * The sections of the chart, down its side: tap one to go there. Short names on
 * phones, full ones where there is room (never when `compact`). Keeps its own state so
 * that following the scroll doesn't redraw the chart. Give it a `key` per song.
 *
 * `scrollRef` is what scrolls the chart. Without it that is the page, and the list
 * stays put below the app's top bar and above the perform bar.
 */
export default function SectionRail({ content, scrollRef = null, chartRef, columns = false, compact = false, onJump }) {
  const sections = useMemo(() => chartSections(content), [content]);
  const [current, setCurrent] = useState(0);
  const railRef = useRef(null);
  // The section tapped stays lit until the chart is scrolled away from it.
  const tappedTop = useRef(null);
  const onPage = !scrollRef;

  const measure = useCallback(() => {
    const el = scrollRef ? scrollRef.current : document.documentElement;
    // Where the visible part starts: on the page, where this list sticks.
    const from = scrollRef
      ? el.getBoundingClientRect().top
      : (railRef.current && parseFloat(getComputedStyle(railRef.current).top)) || 0;
    return {
      at: scrollRef ? el.scrollTop : window.scrollY,
      view: el.clientHeight - (scrollRef ? 0 : from),
      end: el.scrollHeight - el.clientHeight,
      tops: [...chartRef.current.querySelectorAll(".section-header")].map(
        (h) => h.getBoundingClientRect().top - from,
      ),
    };
  }, [scrollRef, chartRef]);

  useEffect(() => {
    const scroller = scrollRef ? scrollRef.current : window;
    if (!scroller) return undefined;
    let frame = 0;
    const follow = () => {
      frame = 0;
      if (!chartRef.current || (scrollRef && !scrollRef.current)) return;
      const { at, view, end, tops } = measure();
      if (tappedTop.current != null) {
        if (Math.abs(at - tappedTop.current) <= 2) return;
        tappedTop.current = null;
      }
      setCurrent(Math.max(0, sectionAt(tops, view, end > 0 && at >= end - 2)));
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
    const { at, end, tops } = measure();
    if (tops[index] == null) return;
    const top = Math.max(0, Math.min(end, Math.round(at + tops[index] - GAP)));
    tappedTop.current = top;
    setCurrent(index);
    onJump?.();
    (scrollRef?.current ?? window).scrollTo({ top }); // no gliding: a long song would take seconds
  };

  // Changing between one and two columns moves everything: stay with the same section.
  const place = useRef({ columns, go: null, at: 0 });
  useEffect(() => {
    place.current.go = go;
    place.current.at = current;
  });
  useEffect(() => {
    if (place.current.columns === columns) return undefined;
    place.current.columns = columns;
    const { at } = place.current;
    const frame = requestAnimationFrame(() => at > 0 && place.current.go(at));
    return () => cancelAnimationFrame(frame);
  }, [columns]);

  if (sections.length < 2) return null;

  const full = compact ? "hidden" : "hidden lg:inline";
  return (
    <nav
      ref={railRef}
      aria-label='Sections'
      className={`no-print shrink-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
        onPage
          ? "sticky self-start top-[calc(3.5rem+env(safe-area-inset-top,0px))] max-h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px)-var(--perform-bar-h,0px))]"
          : "relative py-2 border-r border-[var(--color-border)]"
      }`}
      style={onPage ? undefined : { paddingLeft: "env(safe-area-inset-left, 0px)" }}
    >
      <ul className={`space-y-0.5 px-1 ${compact ? "w-12" : "w-12 lg:w-36 lg:px-2"}`}>
        {sections.map((section, i) => (
          <li key={i}>
            <button
              type='button'
              aria-label={`Go to ${section.name}${section.nth > 1 ? `, time ${section.nth}` : ""}`}
              aria-current={i === current ? "location" : undefined}
              onClick={() => go(i)}
              className={`w-full min-h-10 px-1 rounded text-xs font-medium break-words transition-colors ${
                compact ? "" : "lg:min-h-9 lg:px-2.5 lg:text-left lg:text-sm"
              } ${
                i === current
                  ? "bg-[var(--color-ink)] text-[var(--color-bg)]"
                  : "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)]"
              }`}
            >
              <span className={compact ? "" : "lg:hidden"}>{section.short}</span>
              <span className={full}>{section.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
