"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { getPathname } from "@/i18n/navigation";
import { BUTTON_PRIMARY_SMALL } from "@/components/ui";
import { DateField } from "@/components/date-field";

type Values = { start: string; startTime: string; end: string; endTime: string };

/**
 * Home page: once the booking panel of the hero has scrolled away, a bar stays under the header
 * where the dates can be changed in place: its own small search form (same GET target as the
 * hero form), prefilled with the hero's dates and following them while they change up there.
 */
export function StickySearchBar({
  formId,
  labels,
}: {
  formId: string;
  labels: { title: string; edit: string; submit: string; pickup: string; return: string };
}) {
  const [shown, setShown] = useState(false);
  const [values, setValues] = useState<Values>({ start: "", startTime: "", end: "", endTime: "" });
  // Same target as the hero form (rental-search-form.tsx): the fleet list, in this language.
  const action = getPathname({ href: "/cars", locale: useLocale() });

  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;
    const read = () => {
      const get = (name: string) =>
        (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";
      setValues({
        start: get("start"),
        startTime: get("startTime"),
        end: get("end"),
        endTime: get("endTime"),
      });
    };
    read();
    form.addEventListener("change", read);
    // Shown once the panel is above the screen; hidden again when it comes back.
    const observer = new IntersectionObserver(
      ([entry]) => setShown(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: "-60px 0px 0px 0px" },
    );
    observer.observe(form);
    return () => {
      form.removeEventListener("change", read);
      observer.disconnect();
    };
  }, [formId]);

  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));
  const field =
    "border-field bg-field-background rounded-control min-h-10 min-w-0 border px-2 text-sm tabular-nums";

  return (
    <div
      // inert: off screen, its fields must not be reachable with the keyboard either.
      inert={!shown}
      aria-hidden={!shown}
      // Its own surface and an orange rule: it must not read as part of the header above it.
      className={`bg-surface shadow-raised border-accent fixed inset-x-0 top-15 z-30 border-b-2 motion-safe:transition-transform motion-safe:duration-200 print:hidden ${shown ? "translate-y-0" : "-translate-y-[calc(100%+4rem)]"}`}
    >
      <form
        action={action}
        method="get"
        aria-label={labels.title}
        className="wrap flex flex-wrap items-end gap-x-3 gap-y-2 py-2 sm:flex-nowrap"
      >
        <span className="max-sm:hidden sm:self-center">
          <CalendarIcon />
        </span>
        <fieldset className="flex min-w-0 flex-1 items-end gap-2 sm:flex-none">
          <legend className="sr-only">{labels.pickup}</legend>
          <label className="flex min-w-0 flex-1 flex-col gap-0.5 sm:max-w-44">
            <span className="text-muted text-xs">{labels.pickup}</span>
            <DateField
              name="start"
              required
              min="today"
              value={values.start}
              onChange={(start) => set({ start })}
              className={`${field} flex items-center justify-between gap-2 text-left tabular-nums`}
            />
          </label>
          <input
            type="time"
            name="startTime"
            aria-label={`${labels.pickup} (h)`}
            value={values.startTime}
            onChange={(e) => set({ startTime: e.target.value })}
            className={`${field} w-24 max-sm:hidden`}
          />
        </fieldset>
        <span aria-hidden="true" className="text-muted pb-2 max-sm:hidden">
          →
        </span>
        <fieldset className="flex min-w-0 flex-1 items-end gap-2 sm:flex-none">
          <legend className="sr-only">{labels.return}</legend>
          <label className="flex min-w-0 flex-1 flex-col gap-0.5 sm:max-w-44">
            <span className="text-muted text-xs">{labels.return}</span>
            <DateField
              name="end"
              required
              min={values.start || "today"}
              value={values.end}
              onChange={(end) => set({ end })}
              className={`${field} flex items-center justify-between gap-2 text-left tabular-nums`}
            />
          </label>
          <input
            type="time"
            name="endTime"
            aria-label={`${labels.return} (h)`}
            value={values.endTime}
            onChange={(e) => set({ endTime: e.target.value })}
            className={`${field} w-24 max-sm:hidden`}
          />
        </fieldset>
        <button
          type="submit"
          className={`${BUTTON_PRIMARY_SMALL} shrink-0 justify-center max-sm:w-full sm:ml-auto`}
        >
          {labels.submit}
        </button>
      </form>
    </div>
  );
}

/** Orange calendar mark: says "your dates" before the text is read. */
function CalendarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="text-accent size-6 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}
