"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { LineIcon } from "./line-icon";
import { Loading } from "./loading";
import { Sheet } from "./sheet";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "./ui";
import { Link, useRouter } from "@/i18n/navigation";
import type { FleetOption } from "@/lib/rental-search";

const FORM_ID = "fleet-search";
const FILTERS = ["category", "fuel", "transmission"] as const;
type FilterKey = (typeof FILTERS)[number];
type Picked = Record<FilterKey, string>;
const NONE: Picked = { category: "", fuel: "", transmission: "" };

export type FleetSearchLabels = {
  dates: string;
  chooseDates: string;
  editDates: string;
  confirmDates: string;
  filter: string;
  filters: string;
  close: string;
  clear: string;
  clearAll: string;
  update: string;
  loading: string;
  noMatchTitle: string;
  noMatchText: string;
  noMatchShort: string;
  /** Texts by number of cars (index), written by the server: plurals follow the language. */
  counts: string[];
  see: string[];
};

type Ctx = {
  picked: Picked;
  pick: (key: FilterKey, value: string) => void;
  clear: () => void;
  shown: (o: FleetOption) => boolean;
  count: number;
  pending: boolean;
  labels: FleetSearchLabels;
  sheet: "dates" | "filters" | null;
  setSheet: (s: "dates" | "filters" | null) => void;
  form: React.RefObject<HTMLFormElement | null>;
};
const FleetContext = createContext<Ctx | null>(null);
const useFleet = () => useContext(FleetContext)!;

/**
 * The fleet list's search. The server sends every car free on the dates, with the filters of the
 * URL as a start; a filter then sorts them here, at once, and the URL follows. New dates ask the
 * server again. The whole works as a plain GET form without JavaScript.
 */
export function FleetSearch({
  cars,
  initial,
  labels,
  children,
}: {
  cars: FleetOption[];
  initial: Picked;
  labels: FleetSearchLabels;
  children: ReactNode;
}) {
  const [picked, setPicked] = useState(initial);
  const [sheet, setSheet] = useState<Ctx["sheet"]>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  const shown = (o: FleetOption) => FILTERS.every((k) => !picked[k] || o[k] === picked[k]);

  function apply(next: Picked) {
    setPicked(next);
    const url = new URL(window.location.href);
    for (const k of FILTERS) {
      if (next[k]) url.searchParams.set(k, next[k]);
      else url.searchParams.delete(k);
    }
    window.history.replaceState(null, "", url);
  }

  // New dates: asked of the server once the date panel closes, so choosing the day then the time
  // is one search. Native events: the date picker writes hidden inputs (date-time-field.tsx).
  const go = useRef<() => void>(undefined);
  useEffect(() => {
    go.current = () => {
      const el = form.current;
      if (!el) return;
      const query = Object.fromEntries(
        [...new FormData(el).entries()].filter(([, v]) => typeof v === "string" && v),
      ) as Record<string, string>;
      // One date only is a step, not a search.
      if (!!query.start !== !!query.end) return;
      start(() => router.push({ pathname: "/cars", query }, { scroll: false }));
    };
  });
  useEffect(() => {
    const el = form.current;
    let dirty = false;
    const onChange = (e: Event) => {
      const name = (e.target as HTMLInputElement).name;
      if (/^(start|end)/.test(name)) dirty = true;
    };
    const onClose = () => {
      if (!dirty) return;
      dirty = false;
      go.current?.();
    };
    el?.addEventListener("change", onChange);
    el?.addEventListener("datepanelclose", onClose);
    return () => {
      el?.removeEventListener("change", onChange);
      el?.removeEventListener("datepanelclose", onClose);
    };
  }, []);

  return (
    <FleetContext.Provider
      value={{
        picked,
        pick: (key, value) => apply({ ...picked, [key]: value }),
        clear: () => apply(NONE),
        shown,
        count: cars.filter(shown).length,
        pending,
        labels,
        sheet,
        setSheet,
        form,
      }}
    >
      {children}
    </FleetContext.Provider>
  );
}

/** The same search on other dates: the filters chosen here stay, in the list and in the URL. */
export function FleetPeriodLink({
  period,
  className,
  children,
}: {
  period: Record<string, string>;
  className: string;
  children: ReactNode;
}) {
  const { picked } = useFleet();
  const filters = Object.fromEntries(Object.entries(picked).filter(([, v]) => v));
  return (
    <Link href={{ pathname: "/cars", query: { ...filters, ...period } }} className={className}>
      {children}
    </Link>
  );
}

/** The dates: fields in the page head from lg up, a sheet on a phone. The form itself. */
export function FleetDates({ action, children }: { action: string; children: ReactNode }) {
  const { labels, sheet, setSheet, form } = useFleet();
  return (
    <Sheet
      open={sheet === "dates"}
      onClose={() => setSheet(null)}
      title={labels.dates}
      closeLabel={labels.close}
      submitLabel={labels.confirmDates}
      className="lg:w-full lg:max-w-[45rem]"
    >
      <form id={FORM_ID} ref={form} action={action} method="get">
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">{children}</div>
        <noscript>
          <button type="submit" className={`${BUTTON_PRIMARY} mt-4`}>
            {labels.update}
          </button>
        </noscript>
      </form>
    </Sheet>
  );
}

/** Phones: the chosen period and the filters, two buttons that open their sheet. */
export function FleetBar({ period }: { period: [string, string] | null }) {
  const { labels, setSheet, sheet, picked } = useFleet();
  const active = FILTERS.filter((k) => picked[k]).length;
  return (
    <div className="bg-background sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 mx-[calc(50%-50vw)] flex gap-2 border-b px-[calc(50vw-50%)] py-3 md:top-[calc(3.75rem+1px)] lg:hidden print:hidden">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={sheet === "dates"}
        onClick={() => setSheet("dates")}
        className="rounded-control border-field bg-field-background hover:border-foreground flex min-h-14 min-w-0 flex-1 items-center gap-2.5 border px-3 py-1.5 text-left transition-colors"
      >
        <LineIcon name="calendar" className="text-link size-5.5" />
        <span className="min-w-0 text-[0.9375rem] leading-snug font-semibold tabular-nums">
          {period ? (
            <>
              <span className="block truncate">{period[0]}</span>
              <span className="block truncate">{period[1]}</span>
            </>
          ) : (
            labels.chooseDates
          )}
          <span className="sr-only">, {labels.editDates}</span>
        </span>
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={sheet === "filters"}
        onClick={() => setSheet("filters")}
        className={`${BUTTON_SECONDARY} min-h-14 shrink-0`}
      >
        <LineIcon name="sliders" className="size-5" />
        {active > 0 ? `${labels.filters} (${active})` : labels.filter}
      </button>
    </div>
  );
}

/** The filters, as chips: a column on the left from lg up, a sheet on a phone. */
export function FleetFilters({
  groups,
}: {
  groups: { key: FilterKey; legend: string; all: string; values: [string, string][] }[];
}) {
  const { labels, sheet, setSheet, picked, pick, clear, count } = useFleet();
  const active = FILTERS.some((k) => picked[k]);
  return (
    <Sheet
      open={sheet === "filters"}
      onClose={() => setSheet(null)}
      title={labels.filters}
      closeLabel={labels.close}
      submitLabel={count > 0 ? labels.see[count] : labels.noMatchShort}
      extra={
        <button
          type="button"
          onClick={clear}
          className="text-link min-h-11 text-[0.9375rem] font-semibold"
        >
          {labels.clearAll}
        </button>
      }
      className="lg:sticky lg:top-24 lg:space-y-6 lg:self-start"
    >
      {groups.map((g) => (
        <fieldset key={g.key}>
          <legend className="mb-2.5 text-[0.9375rem] font-semibold">{g.legend}</legend>
          <div className="flex flex-wrap gap-2">
            {([["", g.all], ...g.values] as [string, string][]).map(([value, label]) => (
              <label key={value}>
                <input
                  form={FORM_ID}
                  type="radio"
                  name={g.key}
                  value={value}
                  checked={picked[g.key] === value}
                  onChange={() => pick(g.key, value)}
                  className="peer sr-only"
                />
                <span className="peer-checked:bg-selected peer-checked:border-selected peer-checked:text-selected-foreground border-field bg-field-background rounded-control peer-focus-visible:outline-accent hover:border-foreground flex min-h-11 cursor-pointer items-center border px-3.5 text-[0.9375rem] font-medium transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {active && (
        <button type="button" onClick={clear} className={`${BUTTON_SECONDARY} max-lg:hidden`}>
          <LineIcon name="close" className="size-4.5" />
          {labels.clear}
        </button>
      )}
    </Sheet>
  );
}

/** The cards that match, their number, and what to do when nothing matches. */
export function FleetResults({
  cars,
}: {
  cars: { id: string; option: FleetOption; card: ReactNode }[];
}) {
  const { labels, shown, count, pending, clear } = useFleet();
  if (pending) {
    return (
      <>
        <p role="status" className="font-semibold sm:text-lg">
          {labels.loading}
        </p>
        <Loading variant="cards" />
      </>
    );
  }
  return (
    <>
      {/* Nothing with these filters: the block below says it, only heard here. */}
      <p role="status" className={count > 0 ? "font-semibold sm:text-lg" : "sr-only"}>
        {count > 0 ? labels.counts[count] : labels.noMatchShort}
      </p>
      {count > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(min(16.5rem,100%),1fr))] sm:gap-5">
          {cars.map((c) => (
            <li key={c.id} hidden={!shown(c.option)}>
              {c.card}
            </li>
          ))}
        </ul>
      ) : (
        <section className="bg-surface rounded-panel flex flex-col items-start gap-4 px-5 py-6 sm:p-10">
          <h2 className="font-display text-3xl sm:text-4xl">{labels.noMatchTitle}</h2>
          <p>{labels.noMatchText}</p>
          <button type="button" onClick={clear} className={BUTTON_PRIMARY}>
            {labels.clear}
          </button>
        </section>
      )}
    </>
  );
}
