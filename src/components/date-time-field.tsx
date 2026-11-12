"use client";

import { useLocale } from "next-intl";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { agencyDayAndTime, defaultSearchPeriod, TIME_SLOTS } from "@/lib/rental-search";

// Date and time of a pick-up or a return, in the brand's colours: one button opens a panel
// with a month calendar and the time slots. Replaces the browser's own date picker and time
// list (unreadable in dark mode on Windows, and foreign to the site). The values travel in
// hidden inputs named like the old fields, so the GET form, the server and VehicleQuote read
// them unchanged. Without JavaScript the native inputs in <noscript> are used instead.

export type DateTimeFieldLabels = {
  /** "Départ", "Retour" */
  legend: string;
  /** Shown before a date is chosen. */
  choose: string;
  date: string;
  time: string;
  previousMonth: string;
  nextMonth: string;
  close: string;
};

type Day = string; // "YYYY-MM-DD", agency calendar day

const toDate = (day: Day) => new Date(`${day}T12:00:00Z`);
const addDays = (day: Day, n: number): Day =>
  new Date(toDate(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const monthOf = (day: Day) => day.slice(0, 7);
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
/** Same day of the month, clamped to the target month's length. */
const sameDayIn = (day: Day, month: string): Day => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(Number(day.slice(8)), last)).padStart(2, "0")}`;
};
const isDay = (v: string | undefined): v is Day => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Weeks of the month, Monday first; null pads the first and last week. */
function monthWeeks(month: string): (Day | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (Day | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export function DateTimeField({
  name,
  defaultDate,
  defaultTime,
  minDay,
  labels,
  look,
}: {
  name: "start" | "end";
  defaultDate?: string;
  defaultTime: string;
  /** Agency day before which nothing can be picked (today by default). */
  minDay?: string;
  labels: DateTimeFieldLabels;
  /** tile: home panel; field: outlined input of the fleet sidebar and the vehicle page. */
  look: "tile" | "field";
}) {
  const locale = useLocale();
  const id = useId();
  const [date, setDate] = useState<Day | null>(isDay(defaultDate) ? defaultDate : null);
  const [time, setTime] = useState(defaultTime);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const [focused, setFocused] = useState<Day>("");
  const [min, setMin] = useState<Day>(minDay ?? "");
  const [alignRight, setAlignRight] = useState(false);
  /** Pick-up only: first slot of today (two hours ahead), earlier ones are greyed out. */
  const [earliest, setEarliest] = useState<{ day: Day; time: string } | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const times = useRef<HTMLDivElement>(null);
  const changed = useRef(false);

  const fmt = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });

  // Tell the form (VehicleQuote listens to native "change") once the new value is in the DOM.
  useEffect(() => {
    if (!changed.current) return;
    dateInput.current?.dispatchEvent(new Event("change", { bubbles: true }));
  }, [date, time]);

  const choose = (nextDate: Day | null, nextTime: string) => {
    changed.current = true;
    setDate(nextDate);
    setTime(nextTime);
  };

  // The return follows the pick-up: never before it (a later return stays as chosen).
  useEffect(() => {
    if (name !== "end") return;
    const form = dateInput.current?.form;
    const onChange = (e: Event) => {
      const target = e.target as HTMLInputElement;
      if (target.name !== "start" || !isDay(target.value)) return;
      const start = target.value;
      if (!date || date <= start) choose(addDays(start, 1), time);
    };
    form?.addEventListener("change", onChange);
    return () => form?.removeEventListener("change", onChange);
  });

  function openPanel() {
    // Earliest day: today at the agency, and for the return, the pick-up day.
    const now = new Date();
    const today = agencyDayAndTime(now).day;
    if (name === "start") {
      const first = defaultSearchPeriod(now);
      setEarliest({ day: first.start, time: first.startTime });
    }
    let floor: Day = minDay && minDay > today ? minDay : today;
    if (name === "end") {
      const start = (dateInput.current?.form?.elements.namedItem("start") as HTMLInputElement)
        ?.value;
      if (isDay(start) && start > floor) floor = start;
    }
    const target = date && date >= floor ? date : floor;
    // Opens towards the side with room (25rem panel), whatever column the field sits in.
    const rect = trigger.current?.getBoundingClientRect();
    setAlignRight(!!rect && rect.left + 400 > window.innerWidth);
    setMin(floor);
    setMonth(monthOf(target));
    setFocused(target);
    setOpen(true);
  }

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  // Focus follows the keyboard in the grid; on opening, the chosen day.
  useEffect(() => {
    if (!open || !focused) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [open, focused, month]);

  // Chosen time visible in its scrolling list.
  useEffect(() => {
    if (!open) return;
    times.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({
      block: "center",
    });
  }, [open]);

  // A click outside closes the panel.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function moveFocus(day: Day) {
    if (day < min) return;
    setFocused(day);
    if (monthOf(day) !== month) setMonth(monthOf(day));
  }

  function onGridKey(e: KeyboardEvent<HTMLButtonElement>, day: Day) {
    const weekday = (toDate(day).getUTCDay() + 6) % 7;
    const moves: Record<string, () => Day> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      Home: () => addDays(day, -weekday),
      End: () => addDays(day, 6 - weekday),
      PageUp: () => sameDayIn(day, shiftMonth(monthOf(day), -1)),
      PageDown: () => sameDayIn(day, shiftMonth(monthOf(day), 1)),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    moveFocus(move());
  }

  const tooEarly = (day: Day | null, slot: string) =>
    !!earliest && day === earliest.day && slot < earliest.time;

  function pickDay(day: Day) {
    setFocused(day);
    // Today with a time already gone: move to the first possible slot.
    choose(day, tooEarly(day, time) && earliest ? earliest.time : time);
    // Next step: the time.
    requestAnimationFrame(() =>
      times.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus(),
    );
  }

  const shownDate = date
    ? fmt(
        look === "tile"
          ? { weekday: "short", day: "numeric", month: "short" }
          : { weekday: "short", day: "numeric", month: "short", year: "numeric" },
      ).format(toDate(date))
    : null;
  const fullDate = (day: Day) => fmt({ dateStyle: "full" }).format(toDate(day));
  const weekdays = monthWeeks("2026-06")[1].map((d) =>
    fmt({ weekday: "narrow" }).format(toDate(d!)),
  );
  const panelId = `${id}-panel`;

  return (
    <div ref={root} className="relative min-w-0">
      {/* The native fields work without JavaScript; with it, <noscript> is not even parsed. */}
      <noscript>
        <style>{`.js-picker{display:none!important}`}</style>
        <span className="flex gap-2">
          <input
            type="date"
            name={name}
            defaultValue={defaultDate}
            min={minDay}
            aria-label={`${labels.legend}, ${labels.date}`}
            className="border-field bg-field-background rounded-control w-full border px-3 py-2"
          />
          <select
            name={`${name}Time`}
            defaultValue={defaultTime}
            aria-label={`${labels.legend}, ${labels.time}`}
            className="border-field bg-field-background rounded-control border px-3 py-2"
          >
            {TIME_SLOTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </span>
      </noscript>
      <input ref={dateInput} type="hidden" name={name} value={date ?? ""} />
      <input type="hidden" name={`${name}Time`} value={time} />

      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${labels.legend}, ${date ? `${fullDate(date)}, ${time}` : labels.choose}`}
        onClick={() => (open ? close() : openPanel())}
        className={
          look === "tile"
            ? "js-picker group w-full min-w-0 cursor-pointer text-left"
            : "js-picker rounded-control border-field bg-field-background hover:border-foreground flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-2 border px-3 py-2 text-left tabular-nums transition-colors"
        }
      >
        {look === "tile" ? (
          <>
            <span
              className={`block truncate text-base font-medium sm:text-xl ${date ? "" : "text-muted"}`}
            >
              {shownDate ?? labels.choose}
            </span>
            <span className="mt-2 block border-t pt-2 text-sm font-medium tabular-nums sm:text-lg">
              {time}
            </span>
          </>
        ) : (
          <>
            <span className={`truncate ${date ? "" : "text-muted"}`}>
              {shownDate ? `${shownDate}, ${time}` : labels.choose}
            </span>
            <CalendarIcon />
          </>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={labels.legend}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              close();
            }
          }}
          // Phones: a sheet at the bottom of the screen, above the tab bar (z-50).
          className={`bg-background text-foreground rounded-panel shadow-raised z-[60] border p-4 max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 sm:absolute sm:top-full sm:mt-2 sm:w-[25rem] ${alignRight ? "sm:right-0" : "sm:left-0"}`}
        >
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_5.5rem]">
            <div ref={grid}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="font-semibold capitalize" aria-live="polite">
                  {fmt({ month: "long", year: "numeric" }).format(toDate(`${month}-15`))}
                </p>
                <div className="flex gap-1">
                  <MonthButton
                    label={labels.previousMonth}
                    disabled={month <= monthOf(min)}
                    onClick={() => setMonth(shiftMonth(month, -1))}
                    path="M15 6l-6 6 6 6"
                  />
                  <MonthButton
                    label={labels.nextMonth}
                    onClick={() => setMonth(shiftMonth(month, 1))}
                    path="M9 6l6 6-6 6"
                  />
                </div>
              </div>
              <table className="w-full table-fixed border-collapse text-center text-sm">
                <thead>
                  <tr>
                    {weekdays.map((w, i) => (
                      <th
                        key={i}
                        scope="col"
                        aria-hidden="true"
                        className="text-muted pb-1 font-normal"
                      >
                        {w}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthWeeks(month).map((week, w) => (
                    <tr key={w}>
                      {week.map((day, i) => (
                        <td key={i} className="p-0.5">
                          {day && (
                            <button
                              type="button"
                              data-day={day}
                              tabIndex={day === focused ? 0 : -1}
                              disabled={day < min}
                              aria-label={fullDate(day)}
                              aria-pressed={day === date}
                              aria-current={day === min ? "date" : undefined}
                              onKeyDown={(e) => onGridKey(e, day)}
                              onClick={() => pickDay(day)}
                              className="rounded-control hover:bg-surface aria-pressed:bg-selected aria-pressed:text-selected-foreground aria-[current=date]:border-accent disabled:text-muted mx-auto grid size-9 place-items-center border border-transparent tabular-nums transition-colors disabled:cursor-not-allowed disabled:line-through disabled:hover:bg-transparent aria-pressed:font-semibold"
                            >
                              {Number(day.slice(8))}
                            </button>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <p className="mb-2 font-semibold">{labels.time}</p>
              <div
                ref={times}
                role="group"
                aria-label={labels.time}
                className="grid max-h-40 grid-cols-4 gap-1 overflow-y-auto overscroll-contain pr-1 sm:max-h-[16.5rem] sm:grid-cols-1"
              >
                {TIME_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={slot === time}
                    disabled={tooEarly(date, slot)}
                    onClick={() => {
                      choose(date, slot);
                      if (date) close();
                    }}
                    className="rounded-control hover:bg-surface aria-pressed:bg-selected aria-pressed:text-selected-foreground disabled:text-muted min-h-9 px-2 text-sm tabular-nums transition-colors disabled:cursor-not-allowed disabled:line-through disabled:hover:bg-transparent aria-pressed:font-semibold"
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-3 flex justify-end border-t pt-3">
            <button
              type="button"
              onClick={() => close()}
              className="rounded-control hover:bg-surface min-h-10 px-4 text-sm font-medium"
            >
              {labels.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MonthButton({
  label,
  path,
  onClick,
  disabled,
}: {
  label: string;
  path: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-control hover:bg-surface disabled:text-muted grid size-9 place-items-center transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={path} />
      </svg>
    </button>
  );
}

function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="text-muted size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />
    </svg>
  );
}
