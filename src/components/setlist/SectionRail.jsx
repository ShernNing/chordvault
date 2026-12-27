import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chartSections, sectionAt } from "../../lib/sectionNav";

const GAP = 12; // left above a heading that was jumped to

/**
 * The sections of the chart, down its side: tap one to go there. Short names on
 * phones, full ones where there is room. Keeps its own state so that following
 * the scroll doesn't redraw the chart. Give it a `key` per setlist entry.
 */
export default function SectionRail({ content, scrollRef, chartRef, onJump }) {
  const sections = useMemo(() => chartSections(content), [content]);
  const [current, setCurrent] = useState(0);
  const railRef = useRef(null);
  // The section tapped stays lit until the chart is scrolled away from it.
  const tappedTop = useRef(null);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    const from = el.getBoundingClientRect().top;
    return {
      el,
      end: el.scrollHeight - el.clientHeight,
      tops: [...chartRef.current.querySelectorAll(".section-header")].map(
        (h) => h.getBoundingClientRect().top - from,
      ),
    };
  }, [scrollRef, chartRef]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;
    let frame = 0;
    const follow = () => {
      frame = 0;
      if (!scrollRef.current || !chartRef.current) return;
      const { el, end, tops } = measure();
      if (tappedTop.current != null) {
        if (Math.abs(el.scrollTop - tappedTop.current) <= 2) return;
        tappedTop.current = null;
      }
      setCurrent(sectionAt(tops, el.clientHeight, end > 0 && el.scrollTop >= end - 2));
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
  }, [measure, scrollRef, chartRef]);

  // Long songs: keep the lit name in view, without moving anything but the list.
  useEffect(() => {
    const rail = railRef.current;
    const item = rail?.querySelector("[aria-current]");
    if (item) rail.scrollTo({ top: item.offsetTop - (rail.clientHeight - item.offsetHeight) / 2 });
  }, [current]);

  if (sections.length < 2) return null;

  const go = (index) => {
    const { el, end, tops } = measure();
    if (tops[index] == null) return;
    const top = Math.max(0, Math.min(end, el.scrollTop + tops[index] - GAP));
    tappedTop.current = top;
    setCurrent(index);
    onJump?.();
    el.scrollTo({ top }); // no gliding: a long song would take seconds
  };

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
              aria-current={i === current ? "location" : undefined}
              onClick={() => go(i)}
              className={`w-full min-h-10 lg:min-h-9 px-1 lg:px-2.5 rounded text-center lg:text-left text-xs lg:text-sm font-medium break-words transition-colors ${
                i === current
                  ? "bg-[var(--color-ink)] text-[var(--color-bg)]"
                  : "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)]"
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
