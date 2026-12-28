import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { glide } from "../../lib/glide";
import { useLocalStorage } from "../../lib/hooks";
import { chartSections, sectionAt } from "../../lib/sectionNav";
import { useDragWidth } from "../../lib/useDragWidth";

const GAP = 12; // left above a heading that was jumped to
const MIN = 44;
const MAX = 240;

const listOf = (bar) => bar.parentElement;
// Never more than a third of the row, so the chart stays readable on a phone.
const fit = (bar, wanted) =>
  Math.round(Math.max(MIN, Math.min(MAX, bar.parentElement.parentElement.clientWidth / 3, wanted)));
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// What a person does to take over from a glide.
const TAKEOVER = ["wheel", "touchmove", "pointerdown", "keydown"];

/**
 * The sections of the chart, down its side: tap one to go there. Drag its edge to
 * resize it, double-click the edge to reset, or fold it away; both are kept on this
 * device. Names shorten when it is narrow, which it always is when `compact`. Keeps its
 * own state so that following the scroll doesn't redraw the chart. Give it a `key` per song.
 *
 * `scrollRef` is what scrolls the chart. Without it that is the page, and the list
 * stays put below the app's top bar and above the perform bar. `scrolling` is whether
 * the chart is moving by itself; jumps are then instant, as two scrolls would fight.
 */
export default function SectionRail({ content, scrollRef = null, chartRef, columns = false, compact = false, scrolling = false, onJump }) {
  const sections = useMemo(() => chartSections(content), [content]);
  const [current, setCurrent] = useState(0);
  const [width, setWidth] = useLocalStorage("cv-sections-width", null); // null: the usual one
  const [open, setOpen] = useLocalStorage("cv-sections-open", true);
  const resize = useDragWidth({ panelOf: listOf, side: "right", fit, onChange: setWidth });
  const railRef = useRef(null);
  const listRef = useRef(null);
  const stopGlide = useRef(null); // set while gliding to a section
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
      if (stopGlide.current) return; // passing other sections on the way
      if (!chartRef.current || (scrollRef && !scrollRef.current)) return;
      const { at, view, end, tops } = measure();
      if (tappedTop.current != null) {
        if (Math.abs(at - tappedTop.current) <= 2) return;
        tappedTop.current = null;
      }
      setCurrent(Math.max(0, sectionAt(tops, view, { atStart: scrollRef && at <= 2, atEnd: end > 0 && at >= end - 2 })));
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
    const list = listRef.current;
    const item = list?.querySelector("[aria-current]");
    if (!item) return;
    list.scrollTo({
      top: item.offsetTop - (list.clientHeight - item.offsetHeight) / 2,
      behavior: calm() ? "auto" : "smooth",
    });
  }, [current, open]);

  // Touching anything stops the glide there.
  useEffect(() => {
    const takeOver = () => {
      if (!stopGlide.current) return;
      stopGlide.current();
      stopGlide.current = null;
      tappedTop.current = null;
    };
    TAKEOVER.forEach((name) => window.addEventListener(name, takeOver, { capture: true, passive: true }));
    return () => {
      takeOver();
      TAKEOVER.forEach((name) => window.removeEventListener(name, takeOver, { capture: true }));
    };
  }, []);

  const go = (index, { instant = scrolling || calm() } = {}) => {
    const { at, end, tops } = measure();
    if (tops[index] == null) return;
    const top = Math.max(0, Math.min(end, Math.round(at + tops[index] - GAP)));
    tappedTop.current = top;
    setCurrent(index);
    onJump?.();
    const scroller = scrollRef?.current ?? window;
    stopGlide.current?.();
    stopGlide.current = null;
    if (instant) {
      scroller.scrollTo({ top });
      return;
    }
    stopGlide.current = glide({
      from: at,
      to: top,
      set: (y) => scroller.scrollTo({ top: y }),
      onDone: () => {
        stopGlide.current = null;
      },
    });
  };

  // Changing the number of columns moves everything: stay with the same section.
  const place = useRef({ columns, go: null, at: 0 });
  useEffect(() => {
    place.current.go = go;
    place.current.at = current;
  });
  useEffect(() => {
    if (place.current.columns === columns) return undefined;
    place.current.columns = columns;
    const { at } = place.current;
    const frame = requestAnimationFrame(() => at > 0 && place.current.go(at, { instant: true }));
    return () => cancelAnimationFrame(frame);
  }, [columns]);

  if (sections.length < 2) return null;

  const Fold = open ? PanelLeftClose : PanelLeftOpen;
  const sized = open && !compact;
  return (
    <nav
      ref={railRef}
      aria-label='Sections'
      className={`no-print shrink-0 flex flex-col ${
        !open ? "w-7" : compact ? "w-11" : "w-[var(--panel-w,2.75rem)] lg:w-[var(--panel-w,6.25rem)] max-w-[33%]"
      } ${
        onPage
          ? "sticky self-start top-[calc(3.5rem+env(safe-area-inset-top,0px))] max-h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px)-var(--perform-bar-h,0px)-var(--practice-bar-h,0px))]"
          : "relative box-content border-r border-[var(--color-border)]"
      }`}
      style={{
        "--panel-w": sized && width ? `${width}px` : undefined,
        paddingLeft: onPage ? undefined : "env(safe-area-inset-left, 0px)",
      }}
    >
      <button
        type='button'
        aria-expanded={open}
        aria-label={open ? "Hide sections" : "Show sections"}
        title={open ? "Hide sections" : "Show sections"}
        onClick={() => setOpen((o) => !o)}
        className='shrink-0 h-10 w-full flex items-center justify-center rounded text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)]'
      >
        <Fold size={15} />
      </button>
      {open && (
        <ul
          ref={listRef}
          className='relative min-h-0 overflow-y-auto overscroll-contain space-y-0.5 px-1 pb-2 [container-type:inline-size] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
        >
          {sections.map((section, i) => (
            <li key={i}>
              <button
                type='button'
                aria-label={`Go to ${section.name}${section.nth > 1 ? `, time ${section.nth}` : ""}`}
                aria-current={i === current ? "location" : undefined}
                onClick={() => go(i)}
                className={`w-full min-h-10 lg:min-h-8 px-1 rounded text-xs font-medium break-words transition-colors duration-200 [@container(min-width:4.75rem)]:px-1.5 [@container(min-width:4.75rem)]:text-left ${
                  i === current
                    ? "bg-[var(--color-ink)] text-[var(--color-bg)]"
                    : "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)]"
                }`}
              >
                <span className='[@container(min-width:4.75rem)]:hidden'>{section.short}</span>
                <span className='hidden [@container(min-width:4.75rem)]:inline'>{section.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sized && (
        <div
          role='separator'
          aria-orientation='vertical'
          aria-label='Width of the section list'
          aria-valuenow={width ?? undefined}
          aria-valuemin={MIN}
          aria-valuemax={MAX}
          tabIndex={0}
          title='Drag to resize, double-click to reset'
          {...resize}
          onDoubleClick={() => setWidth(null)}
          className='group absolute z-10 inset-y-0 -right-1.5 w-3 flex items-center justify-center cursor-col-resize touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]'
        >
          <span className='h-8 w-1 rounded-full bg-[var(--color-border)] transition-colors group-hover:bg-[var(--color-accent)] group-active:bg-[var(--color-accent)]' />
        </div>
      )}
    </nav>
  );
}
