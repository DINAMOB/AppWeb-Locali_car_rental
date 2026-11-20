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
  const [width, setWidth] = useState(0);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.scrollWidth);
      setOverflows(el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  // Each bar moves the other; the guard stops the echo of the programmatic scroll.
  const syncing = useRef(false);
  const follow = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (!from || !to) return;
    if (syncing.current) {
      syncing.current = false;
      return;
    }
    if (to.scrollLeft !== from.scrollLeft) {
      syncing.current = true;
      to.scrollLeft = from.scrollLeft;
    }
  };

  return (
    <div className="space-y-1">
      {overflows && (
        <div
          ref={top}
          aria-hidden="true"
          className="overflow-x-auto overflow-y-hidden print:hidden"
          onScroll={() => follow(top.current, box.current)}
        >
          <div style={{ width, height: 1 }} />
        </div>
      )}
      <div
        ref={box}
        {...rest}
        className={`overflow-x-auto ${className}`}
        onScroll={() => follow(box.current, top.current)}
      >
        {children}
      </div>
    </div>
  );
}
