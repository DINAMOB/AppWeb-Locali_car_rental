"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { CalendarIcon, MonthButton } from "@/components/date-time-field";
import {
  addDays,
  isDay,
  monthOf,
  monthWeeks,
  resolveDay,
  sameDayIn,
  shiftMonth,
  toDate,
  yearList,
  type Day,
  type DayBound,
} from "@/lib/calendar";
import { agencyDayAndTime } from "@/lib/rental-search";
import { BUTTON_PRIMARY_SMALL } from "@/components/ui";

// A date, in the brand's colours, everywhere a form asks for one: the browser's own picker
// looks different on each device and is unreadable in dark mode on Windows. One button opens a
// month calendar with month and year lists (a birth date is decades back). The value travels
// in a hidden input named like the old field, so forms and Server Actions read it unchanged,
// and a native "change" event is sent for the forms that listen to it (AutoSubmitForm).

const PANEL_WIDTH = 340;
const PANEL_HEIGHT = 420;
const PANEL_MARGIN = 12;

export function DateField({
  name,
  value,
  defaultValue,
  onChange,
  required = false,
  min,
  max,
  openAt,
  openYearsBack,
  after,
  afterStrict = false,
  afterMessage,
  className,
  ...aria
}: {
  /** Form field name; leave out for a field only read through onChange. */
  name?: string;
  /** Controlled value, "YYYY-MM-DD" or "" (with onChange). */
  value?: string;
  defaultValue?: string;
  onChange?: (day: string) => void;
  required?: boolean;
  /**
   * First and last day that can be picked: "YYYY-MM-DD", or relative to today, read in the
   * browser at the agency ("today", "today-16y", "today+20y"). Without them the year list
   * spans 100 years back and 30 ahead (a licence or an inspection runs for years).
   */
  min?: DayBound;
  max?: DayBound;
  /** Month shown while empty. Today by default. */
  openAt?: string;
  /** While empty, open this many years back (a birth date: 18). */
  openYearsBack?: number;
  /**
   * Name of the date field this one cannot come before, in the same form (an end after its
   * start, an expiry after the issue). Followed live: earlier days cannot be picked, and a value
   * already before it is refused, in red, until one of the two changes.
   */
  after?: string;
  /** Strictly after (an expiry on the day of issue is refused). */
  afterStrict?: boolean;
  /**
   * For two dates that are not a period (birth, then licence): the message shown when this one is
   * before `after`. Earlier days then stay pickable, since the mistake may be in the other field
   * (a birth year left on the calendar's opening year would hide every older licence year).
   */
  afterMessage?: string;
  /** Classes of the button; the site's field look by default. */
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const t = useTranslations("Common.datePicker");
  const locale = useLocale();
  const id = useId();
  const [own, setOwn] = useState<string>(isDay(defaultValue) ? defaultValue : "");
  const date = value !== undefined ? value : own;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const [focused, setFocused] = useState<Day>("");
  const [place, setPlace] = useState<CSSProperties | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const changed = useRef(false);
  const keepFocus = useRef(false);

  const fmt = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
  // Read when the panel opens, never while rendering (the page may be prerendered).
  const [today, setToday] = useState("");
  // The other field's day, read from the form now and on each of its changes.
  const [linked, setLinked] = useState("");
  useEffect(() => {
    if (!after) return;
    const form = root.current?.closest("form");
    if (!form) return;
    const read = () => {
      const other = form.elements.namedItem(after);
      setLinked(other instanceof HTMLInputElement ? other.value : "");
    };
    read();
    form.addEventListener("change", read);
    return () => form.removeEventListener("change", read);
  }, [after]);
  const linkedMin = isDay(linked) ? (afterStrict ? addDays(linked, 1) : linked) : undefined;
  const minFor = (day: Day) => {
    const own = resolveDay(min, day);
    return linkedMin && !afterMessage && (!own || linkedMin > own) ? linkedMin : own;
  };
  const tooEarly = Boolean(linkedMin && isDay(date) && date < linkedMin);
  const tooEarlyMessage = afterMessage ?? t("beforeLinked");
  const copy = useRef<HTMLInputElement>(null);
  useEffect(() => {
    copy.current?.setCustomValidity(tooEarly ? tooEarlyMessage : "");
  }, [tooEarly, tooEarlyMessage]);
  const minDay = minFor(today);
  const maxDay = resolveDay(max, today);
  const allowed = (day: Day) => (!minDay || day >= minDay) && (!maxDay || day <= maxDay);

  // Tell the form once the new value is in the DOM (AutoSubmitForm, the return following…).
  useEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    hidden.current?.dispatchEvent(new Event("change", { bubbles: true }));
  }, [date]);

  function choose(day: string) {
    changed.current = true;
    if (value === undefined) setOwn(day);
    onChange?.(day);
  }

  function openPanel() {
    const today = agencyDayAndTime(new Date()).day;
    setToday(today);
    const minDay = minFor(today);
    const maxDay = resolveDay(max, today);
    const back = openYearsBack ? resolveDay(`today-${openYearsBack}y`, today) : undefined;
    let target = isDay(date) ? date : isDay(openAt) ? openAt : (back ?? today);
    if (minDay && target < minDay) target = minDay;
    if (maxDay && target > maxDay) target = maxDay;
    setPlace(panelPlace());
    setMonth(monthOf(target));
    setFocused(target);
    setOpen(true);
  }

  /**
   * A date already chosen, then another month or year: "Done" keeps the day in the month shown,
   * instead of silently going back to the old date. Still empty: nothing is guessed.
   */
  function confirm() {
    if (isDay(date) && focused !== date && allowed(focused)) choose(focused);
    close();
  }

  function panelPlace(): CSSProperties | undefined {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect || window.matchMedia("(max-width: 39.99rem)").matches) return undefined;
    const width = Math.min(PANEL_WIDTH, window.innerWidth - 2 * PANEL_MARGIN);
    const left = Math.min(
      Math.max(PANEL_MARGIN, rect.left),
      window.innerWidth - width - PANEL_MARGIN,
    );
    const below = window.innerHeight - rect.bottom;
    return below >= PANEL_HEIGHT || below >= rect.top
      ? { left, width, top: rect.bottom + 8 }
      : { left, width, bottom: window.innerHeight - rect.top + 8 };
  }

  useEffect(() => {
    if (!open) return;
    const follow = () => setPlace(panelPlace());
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
  }, [open]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  useEffect(() => {
    if (!open || !focused) return;
    if (keepFocus.current) {
      keepFocus.current = false;
      return;
    }
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [open, focused, month]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function showMonth(next: string, keep = true) {
    keepFocus.current = keep;
    setMonth(next);
    setFocused(sameDayIn(focused || `${next}-01`, next));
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
      PageUp: () => sameDayIn(day, shiftMonth(monthOf(day), e.shiftKey ? -12 : -1)),
      PageDown: () => sameDayIn(day, shiftMonth(monthOf(day), e.shiftKey ? 12 : 1)),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    const next = move();
    setFocused(next);
    if (monthOf(next) !== month) setMonth(monthOf(next));
  }

  const years = yearList(today, month, minDay, maxDay);
  const monthNames = Array.from({ length: 12 }, (_, i) =>
    fmt({ month: "long" }).format(new Date(Date.UTC(2026, i, 15))),
  );
  const weekdays = monthWeeks("2026-06")[1].map((d) =>
    fmt({ weekday: "narrow" }).format(toDate(d!)),
  );
  const shown = isDay(date)
    ? fmt({ day: "numeric", month: "long", year: "numeric" }).format(toDate(date))
    : null;
  const panelId = `${id}-panel`;

  return (
    <div ref={root} data-invalid={tooEarly || undefined} className="relative min-w-0">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={aria["aria-describedby"]}
        onClick={() => (open ? close() : openPanel())}
        className={
          className ??
          "rounded-control border-field bg-field-background hover:border-foreground flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-2 border px-3 py-2 text-left tabular-nums transition-colors"
        }
      >
        {/* Named by its visible text, the field's label first (said, not shown). */}
        {aria["aria-label"] && <span className="sr-only">{aria["aria-label"]}, </span>}
        <span className={`truncate ${shown ? "" : "text-muted"}`}>{shown ?? t("choose")}</span>
        <CalendarIcon />
      </button>
      {tooEarly && (
        <span role="alert" className="text-danger block pt-1 text-sm">
          {tooEarlyMessage}
        </span>
      )}
      <input ref={hidden} type="hidden" name={name} value={date} />
      {/* Required: the browser checks this copy (a hidden input is never checked) and shows its
          message under the button. Out of the tab order and of the accessibility tree. */}
      {(required || after) && (
        <input
          ref={copy}
          tabIndex={-1}
          aria-hidden="true"
          required={required}
          value={date}
          onChange={() => {}}
          onFocus={() => trigger.current?.focus()}
          className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0"
        />
      )}

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={aria["aria-label"] ?? t("choose")}
          // Inside a <label>, a click on an empty spot would "click" the field button and close
          // the panel: cancel that label activation (buttons and lists keep working).
          onClick={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              close();
            }
          }}
          style={place}
          className="bg-background text-foreground rounded-panel shadow-raised fixed z-[60] max-h-[calc(100vh-1.5rem)] overflow-y-auto overscroll-contain border p-4 max-sm:inset-x-3 max-sm:bottom-3"
        >
          <div ref={grid}>
            <div className="mb-3 flex items-center gap-1">
              <MonthButton
                label={t("previousMonth")}
                disabled={!!minDay && month <= monthOf(minDay)}
                onClick={() => showMonth(shiftMonth(month, -1))}
                path="M15 6l-6 6 6 6"
              />
              <select
                aria-label={t("month")}
                value={Number(month.slice(5)) - 1}
                onChange={(e) =>
                  showMonth(
                    `${month.slice(0, 4)}-${String(Number(e.target.value) + 1).padStart(2, "0")}`,
                  )
                }
                className="rounded-control border-field bg-field-background min-h-9 min-w-0 flex-1 border px-2 text-sm capitalize"
              >
                {monthNames.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("year")}
                value={Number(month.slice(0, 4))}
                onChange={(e) => showMonth(`${e.target.value}-${month.slice(5)}`)}
                className="rounded-control border-field bg-field-background min-h-9 border px-2 text-sm tabular-nums"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <MonthButton
                label={t("nextMonth")}
                disabled={!!maxDay && month >= monthOf(maxDay)}
                onClick={() => showMonth(shiftMonth(month, 1))}
                path="M9 6l6 6-6 6"
              />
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
                            disabled={!allowed(day)}
                            aria-label={fmt({ dateStyle: "full" }).format(toDate(day))}
                            aria-pressed={day === date}
                            aria-current={day === today ? "date" : undefined}
                            onKeyDown={(e) => onGridKey(e, day)}
                            onClick={() => {
                              choose(day);
                              close();
                            }}
                            className="rounded-control hover:bg-surface aria-pressed:bg-selected aria-pressed:text-selected-foreground aria-[current=date]:border-accent disabled:text-muted mx-auto grid size-10 place-items-center border border-transparent tabular-nums transition-colors disabled:cursor-not-allowed disabled:line-through disabled:hover:bg-transparent aria-pressed:font-semibold"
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
          <div className="mt-3 flex flex-wrap justify-between gap-2 border-t pt-3">
            <div className="flex gap-2">
              {allowed(today) && (
                <button
                  type="button"
                  onClick={() => {
                    choose(today);
                    close();
                  }}
                  className="rounded-control hover:bg-surface min-h-10 px-3 text-sm font-medium"
                >
                  {t("today")}
                </button>
              )}
              {!required && date && (
                <button
                  type="button"
                  onClick={() => {
                    choose("");
                    close();
                  }}
                  className="rounded-control hover:bg-surface min-h-10 px-3 text-sm font-medium"
                >
                  {t("clear")}
                </button>
              )}
            </div>
            <button type="button" onClick={confirm} className={BUTTON_PRIMARY_SMALL}>
              {t("confirm")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
