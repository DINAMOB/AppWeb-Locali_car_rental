"use client";

import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent } from "react";

// Time picked on two wheels, like a phone's clock (owner request 2026-12-10): hours, then
// minutes by the quarter. The row under the middle band is the value; a value already gone
// (before `isTooEarly`) is greyed out and the wheel slides back to the first one still open.

/** Height of a row, in px; the wheel shows five rows, the middle one being the value. */
const ROW = 40;
const VISIBLE = 5;
/** Wait after the last scroll event before reading the row (no "scrollend" everywhere). */
const SETTLE_MS = 120;

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const QUARTERS = ["00", "15", "30", "45"];

export function TimeWheel({
  value,
  onChange,
  isTooEarly,
  hourLabel,
  minuteLabel,
  wheelRef,
}: {
  /** "HH:MM" */
  value: string;
  onChange: (time: string) => void;
  /** True for a time that can no longer be picked. */
  isTooEarly: (time: string) => boolean;
  hourLabel: string;
  minuteLabel: string;
  /** The hour wheel, to move the focus to it once a day is picked. */
  wheelRef?: React.Ref<HTMLDivElement>;
}) {
  const [hour, minute] = value.split(":");
  // A time off the quarter ("14:23") keeps its minute in the list.
  const minutes = QUARTERS.includes(minute) ? QUARTERS : [...QUARTERS, minute].sort();
  // An hour is greyed out once even its last minute is gone.
  const hourGone = (h: string) => minutes.every((m) => isTooEarly(`${h}:${m}`));

  /** Hour changed: a minute already gone moves to the first one still open in that hour. */
  function setHour(h: string) {
    const m = isTooEarly(`${h}:${minute}`)
      ? (minutes.find((x) => !isTooEarly(`${h}:${x}`)) ?? minute)
      : minute;
    if (`${h}:${m}` !== value) onChange(`${h}:${m}`);
  }

  return (
    <div className="relative flex justify-center gap-1 tabular-nums">
      {/* The middle band, behind the rows: where the value is read. */}
      <div
        aria-hidden="true"
        className="bg-surface rounded-control pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
        style={{ height: ROW }}
      />
      <Wheel
        ref={wheelRef}
        label={hourLabel}
        items={HOURS}
        value={hour}
        disabled={hourGone}
        onPick={setHour}
      />
      <span aria-hidden="true" className="relative self-center text-xl font-semibold">
        :
      </span>
      <Wheel
        label={minuteLabel}
        items={minutes}
        value={minute}
        disabled={(m) => isTooEarly(`${hour}:${m}`)}
        onPick={(m) => `${hour}:${m}` !== value && onChange(`${hour}:${m}`)}
      />
    </div>
  );
}

function Wheel({
  ref,
  label,
  items,
  value,
  disabled,
  onPick,
}: {
  ref?: React.Ref<HTMLDivElement>;
  label: string;
  items: string[];
  value: string;
  disabled: (item: string) => boolean;
  onPick: (item: string) => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const index = Math.max(0, items.indexOf(value));

  /** Nearest row still open from `i`, looking down first (later times), then up. */
  function nearestOpen(i: number) {
    for (let d = 0; d < items.length; d++) {
      if (items[i + d] !== undefined && !disabled(items[i + d])) return i + d;
      if (items[i - d] !== undefined && !disabled(items[i - d])) return i - d;
    }
    return i;
  }

  function scrollTo(i: number, smooth: boolean) {
    box.current?.scrollTo({ top: i * ROW, behavior: smooth ? "smooth" : "instant" });
  }

  // The value set from outside (opening, another wheel, a picked day) shows in the band.
  useLayoutEffect(() => {
    const el = box.current;
    if (el && Math.round(el.scrollTop / ROW) !== index) scrollTo(index, false);
  }, [index]);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Scrolling stopped: the row in the band is the value; a greyed one slides to an open one. */
  function onScroll() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = box.current;
      if (!el) return;
      const i = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / ROW)));
      const open = nearestOpen(i);
      if (open !== i) scrollTo(open, true);
      if (items[open] !== value) onPick(items[open]);
    }, SETTLE_MS);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const step: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 4, PageUp: -4 };
    let i = index;
    if (e.key in step) i = index + step[e.key];
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = items.length - 1;
    else return;
    e.preventDefault();
    i = Math.min(items.length - 1, Math.max(0, i));
    // Skip greyed rows in the direction of the key.
    const dir = i >= index ? 1 : -1;
    while (items[i] !== undefined && disabled(items[i])) i += dir;
    if (items[i] === undefined) return;
    scrollTo(i, true);
    onPick(items[i]);
  }

  return (
    <div
      ref={(el) => {
        box.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-${index}`}
      onScroll={onScroll}
      onKeyDown={onKey}
      // Rows snap to the band; the top and bottom ones fade out, like a drum seen from the front.
      className="rounded-control relative w-16 snap-y snap-mandatory [scrollbar-width:none] overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-scrollbar]:hidden"
      style={{
        height: ROW * VISIBLE,
        paddingBlock: ROW * Math.floor(VISIBLE / 2),
        maskImage: "linear-gradient(transparent, #000 35%, #000 65%, transparent)",
      }}
    >
      {items.map((item, i) => {
        const gone = disabled(item);
        return (
          <div
            key={item}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === index}
            aria-disabled={gone || undefined}
            onClick={() => {
              if (gone) return;
              scrollTo(i, true);
              onPick(item);
            }}
            className={`grid snap-center place-items-center text-lg ${gone ? "text-muted cursor-not-allowed line-through" : "cursor-pointer"} ${i === index ? "text-xl font-semibold" : ""}`}
            style={{ height: ROW }}
          >
            {item}
          </div>
        );
      })}
    </div>
  );
}
