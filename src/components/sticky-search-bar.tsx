"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { BUTTON_PRIMARY_SMALL } from "@/components/ui";

type Values = { start: string; startTime: string; end: string; endTime: string };

/**
 * Home page: once the booking panel of the hero has scrolled away, a slim bar stays under the
 * header with the chosen dates. It drives the hero form itself (button `form=`, scroll back to
 * edit), so the dates can never differ between the two.
 */
export function StickySearchBar({
  formId,
  labels,
}: {
  formId: string;
  labels: { title: string; edit: string; submit: string; pickup: string; return: string };
}) {
  const locale = useLocale();
  const [shown, setShown] = useState(false);
  const [values, setValues] = useState<Values | null>(null);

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

  const moment = (day: string, time: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "—";
    // No weekday: date and time must fit on a phone.
    const date = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${day}T12:00:00Z`));
    return `${date}, ${time}`;
  };

  const edit = () => {
    const form = document.getElementById(formId);
    form?.scrollIntoView({ behavior: "smooth", block: "center" });
    form?.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")?.focus({
      preventScroll: true,
    });
  };

  return (
    <div
      // inert: off screen, its buttons must not be reachable with the keyboard either.
      inert={!shown}
      aria-hidden={!shown}
      className={`bg-background shadow-card fixed inset-x-0 top-15 z-30 border-b motion-safe:transition-transform motion-safe:duration-200 print:hidden ${shown ? "translate-y-0" : "-translate-y-[calc(100%+4rem)]"}`}
    >
      <div className="wrap flex min-h-14 items-center gap-3 py-2">
        {/* The dates themselves lead back to the panel: on a phone there is no room for more. */}
        <button type="button" onClick={edit} className="min-h-11 min-w-0 flex-1 text-left text-sm">
          <span className="sr-only">{labels.edit} </span>
          <span className="block truncate font-medium sm:inline">
            <span className="text-muted max-sm:hidden">{labels.pickup} </span>
            {values ? moment(values.start, values.startTime) : "—"}
          </span>
          <span aria-hidden="true" className="text-muted mx-2 max-sm:hidden">
            →
          </span>
          <span className="block truncate font-medium sm:inline">
            <span className="text-muted max-sm:hidden">{labels.return} </span>
            {values ? moment(values.end, values.endTime) : "—"}
          </span>
        </button>
        <button
          type="button"
          onClick={edit}
          className="text-link min-h-10 shrink-0 px-2 text-sm font-medium underline underline-offset-2 max-sm:hidden"
        >
          {labels.edit}
        </button>
        <button type="submit" form={formId} className={`${BUTTON_PRIMARY_SMALL} shrink-0`}>
          {labels.submit}
        </button>
      </div>
    </div>
  );
}
