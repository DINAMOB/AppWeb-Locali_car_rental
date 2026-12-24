"use client";

import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

/**
 * A box that scrolls sideways (wide table, planning), with a second scrollbar above it kept in
 * step with the one below: no need to go down to the end of a long table to move it. The top bar
 * only shows when the content is wider than the box. Props go to the scrolling box itself.
 */
export function ScrollX({
  children,
  className = "",
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  const top = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // How far the box scrolls sideways; 0 when everything fits.
  const [range, setRange] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const extra = el.scrollWidth - el.clientWidth;
      setRange(extra > 1 ? extra : 0);
    };
    // The box and every direct child (the wide one is not always the first), observed again
    // when the content changes; late web fonts widen text without resizing anything observed.
    const resize = new ResizeObserver(measure);
    const watch = () => {
      resize.disconnect();
      resize.observe(el);
      for (const child of el.children) resize.observe(child);
      measure();
    };
    const mutation = new MutationObserver(watch);
    mutation.observe(el, { childList: true });
    watch();
    void document.fonts?.ready.then(measure);
    return () => {
      resize.disconnect();
      mutation.disconnect();
    };
  }, []);

  // The top bar starts where the box already is (planning scrolled to today).
  useEffect(() => {
    if (top.current && box.current) top.current.scrollLeft = box.current.scrollLeft;
  }, [range]);

  // Each bar moves the other. The echo stops by itself: once both are at the same place there is
  // nothing to copy. (A flag skipping "the next event" could swallow a real scroll when the copy
  // fired no event, and the two bars then drifted apart.)
  const follow = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (from && to && Math.abs(to.scrollLeft - from.scrollLeft) >= 1) {
      to.scrollLeft = from.scrollLeft;
    }
  };

  return (
    <div className="space-y-1">
      {range > 0 && (
        <div
          ref={top}
          aria-hidden="true"
          className="overflow-x-auto overflow-y-hidden print:hidden"
          onScroll={() => follow(top.current, box.current)}
        >
          {/* As much wider than the bar as the content is than the box (borders may differ). */}
          <div style={{ width: `calc(100% + ${range}px)`, height: 1 }} />
        </div>
      )}
      <div
        ref={box}
        {...rest}
        className={`relative overflow-x-auto ${className}`}
        onScroll={() => follow(box.current, top.current)}
      >
        {children}
      </div>
    </div>
  );
}
