"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { getPathname } from "@/i18n/navigation";
import {
  BUTTON_PRIMARY_SMALL,
  FIELD,
  FIELD_CONTROL,
  FIELD_LABEL,
  FIELD_PICKER,
} from "@/components/ui";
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
    // The hero form is looked up each time, never kept: the Suspense fallback form is replaced
    // by the prefilled one after this effect may have run, and a kept node would be detached.
    const heroForm = () => {
      const form = document.getElementById(formId);
      return form instanceof HTMLFormElement ? form : null;
    };
    const read = () => {
      const form = heroForm();
      if (!form) return;
      const get = (name: string) =>
        (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";
      setValues({
        start: get("start"),
        startTime: get("startTime"),
        end: get("end"),
        endTime: get("endTime"),
      });
    };
    const onChange = (e: Event) => {
      if ((e.target as HTMLInputElement | null)?.form?.id === formId) read();
    };
    // Shown once the panel is above the header (60px); hidden again when it comes back. On a
    // phone it stays down to the end of the page: the footer leaves room for it (site-footer.tsx).
    let wasShown = false;
    const place = () => {
      const form = heroForm();
      const now = form !== null && form.getBoundingClientRect().bottom < 60;
      // Take the hero's latest dates as the bar comes in (the prefilled form may be new).
      if (now && !wasShown) read();
      wasShown = now;
      setShown(now);
    };
    read();
    place();
    document.addEventListener("change", onChange);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("change", onChange);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [formId]);

  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));

  /** A framed box per moment, its name written inside: the date, and the time beside it. */
  const moment = (prefix: "start" | "end", label: string) => (
    <fieldset
      className={`${FIELD} flex min-h-0 min-w-0 flex-1 items-end gap-2 py-1 sm:w-64 sm:flex-none`}
    >
      <legend className="sr-only">{label}</legend>
      <label className="min-w-0 flex-1">
        <span className={FIELD_LABEL}>{label}</span>
        <DateField
          name={prefix}
          required
          min={prefix === "end" ? values.start || "today" : "today"}
          after={prefix === "end" ? "start" : undefined}
          value={values[prefix]}
          onChange={(day) => set({ [prefix]: day })}
          className={`${FIELD_PICKER} text-sm`}
        />
      </label>
      <input
        type="time"
        name={`${prefix}Time`}
        aria-label={`${label} (h)`}
        value={values[`${prefix}Time`]}
        onChange={(e) => set({ [`${prefix}Time`]: e.target.value })}
        className={`${FIELD_CONTROL} w-20 shrink-0 text-sm tabular-nums max-sm:hidden`}
      />
    </fieldset>
  );

  return (
    <div
      // inert: off screen, its fields must not be reachable with the keyboard either.
      inert={!shown}
      aria-hidden={!shown}
      // The footer reads it to leave room for the bar on a phone (site-footer.tsx).
      data-sticky-search
      // Its own surface and an orange rule: it must not read as part of the header above it.
      // Phone: at the foot of the screen, just above the tab bar (mobile-tab-bar.tsx, 3.5rem + its
      // border), within thumb reach (owner request); it slides up from behind the tab bar.
      // Tablet and up: under the header, sliding down from behind it.
      className={`bg-surface shadow-raised border-accent fixed inset-x-0 z-30 motion-safe:transition-transform motion-safe:duration-200 max-md:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] max-md:border-t-2 md:top-15 md:border-b-2 print:hidden ${shown ? "translate-y-0" : "max-md:translate-y-[calc(100%+5rem)] md:-translate-y-[calc(100%+4rem)]"}`}
    >
      <form
        action={action}
        method="get"
        aria-label={labels.title}
        className="wrap flex flex-wrap items-center gap-x-3 gap-y-2 py-2 sm:flex-nowrap"
      >
        <span className="max-sm:hidden">
          <CalendarIcon />
        </span>
        {moment("start", labels.pickup)}
        <span aria-hidden="true" className="text-muted max-sm:hidden">
          →
        </span>
        {moment("end", labels.return)}
        <button
          type="submit"
          className={`${BUTTON_PRIMARY_SMALL} shrink-0 justify-center self-stretch max-sm:w-full sm:ml-auto`}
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
