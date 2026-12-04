"use client";

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Horizontal row of vehicle cards. Scrolling is native (overflow + scroll-snap): touch, wheel
 * and keyboard work without this script, which only drives the arrows and the progress bar.
 * A fraction of the next card always shows at the edge: it says "there is more" without a word.
 */
export function FleetCarousel({
  header,
  labels,
  children,
}: {
  /** Section title, laid out on the left of the arrows (SectionHead with ruled={false}). */
  header: ReactNode;
  labels: { previous: string; next: string };
  children: ReactNode;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [progress, setProgress] = useState(0); // 0 = start, 1 = end
  const [scrollable, setScrollable] = useState(true);

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setScrollable(max > 1);
    setProgress(max > 1 ? el.scrollLeft / max : 1);
  }, []);

  // Also on load and resize: with few cars on a wide screen, nothing scrolls.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // One card per click; the browser's scroll-snap then aligns it exactly.
  const step = (direction: 1 | -1) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (el && card) el.scrollBy({ left: direction * (card.offsetWidth + 24) });
  };

  const arrow =
    "grid size-12 place-items-center rounded-full border-2 border-foreground transition-colors hover:bg-foreground hover:text-background disabled:cursor-default disabled:border-line disabled:text-muted disabled:hover:bg-transparent disabled:hover:text-muted";

  return (
    <>
      {/* Title and arrows on one line: they read as one header. */}
      <div className="grid items-end gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
        {header}
        <div className="flex gap-3">
          <button
            type="button"
            className={arrow}
            onClick={() => step(-1)}
            disabled={!scrollable || progress <= 0.01}
            aria-label={labels.previous}
          >
            <ArrowIcon flip />
          </button>
          <button
            type="button"
            className={arrow}
            onClick={() => step(1)}
            disabled={!scrollable || progress >= 0.99}
            aria-label={labels.next}
          >
            <ArrowIcon />
          </button>
        </div>
      </div>

      <ul
        ref={track}
        onScroll={measure}
        className="mt-8 grid snap-x snap-mandatory scrollbar-none auto-cols-[calc(100%/1.15-1.5rem)] grid-flow-col gap-6 overflow-x-auto overscroll-x-contain motion-safe:scroll-smooth sm:auto-cols-[calc((100%-3rem)/2.12)] lg:auto-cols-[calc((100%-4.5rem)/3.12)] 2xl:auto-cols-[calc((100%-6rem)/4.12)] [&::-webkit-scrollbar]:hidden"
      >
        {Children.map(children, (child) => (
          <li className="snap-start">{child}</li>
        ))}
      </ul>

      <div className="bg-line mt-6 h-0.5" aria-hidden="true">
        <span
          className="bg-primary ease-brand block h-full origin-left transition-transform duration-300"
          style={{ transform: `scaleX(${Math.max(progress, 0.08)})` }}
        />
      </div>
    </>
  );
}

function ArrowIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`size-4 ${flip ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path d="M2 8h12M9 3l5 5-5 5" />
    </svg>
  );
}
