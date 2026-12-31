"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { OptionRow } from "@/components/options-picker";
import { Sheet } from "@/components/sheet";
import { ACTION_LINK, BUTTON_PRIMARY, DISCLOSURE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { PERIOD_PARAMS, periodQuery } from "@/lib/booking-link";
import { discountDaysText, durationKind, type DiscountRule } from "@/lib/discount";
import { formatCents } from "@/lib/money";
import { onlinePeriodError, type OnlinePeriodError } from "@/lib/online-booking-limits";
import { OPTION_FIELD, type OptionUnit, optionTotalCents } from "@/lib/rental-options";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { quoteRental } from "@/lib/rental-quote";
import { agencyDayAndTime, parseRentalSearch, type RentalSearch } from "@/lib/rental-search";

type QuoteOption = {
  id: string;
  name: string;
  description: string;
  dailyRateCents: number;
  unit: OptionUnit;
};

type Availability = "checking" | "free" | "taken" | "unknown";

/** Pause after the last change before asking the server: typing a date fires several changes. */
const CHECK_DELAY_MS = 300;

/**
 * Live simulation on the vehicle page: as soon as a date or time changes, the price is computed
 * here (same rule as createBooking, quoteRental) and availability is asked of the server. The
 * URL follows, so a reload, a shared link and the booking page keep the dates.
 * The page's layout is here too, because the options sit under the car and the price beside it.
 * `children` is the date form. Without JavaScript it submits and the server renders the first
 * state below with the new dates, so this works as a plain page too.
 */
export function VehicleQuote(props: QuoteProps) {
  // Next keeps a page left aside with its state and shows it again: opened with other dates, it
  // must start over from them. `shown` follows the dates picked here (they only rewrite the URL).
  const shown = useRef(periodKey(props.period));
  const [round, setRound] = useState(0);
  useEffect(() => {
    // Runs again each time the kept page is shown.
    const asked = periodKey(
      periodQuery(Object.fromEntries(new URLSearchParams(window.location.search))),
    );
    if (asked === shown.current) return;
    shown.current = asked;
    setRound((n) => n + 1);
  }, []);
  return (
    <LiveQuote
      key={`${periodKey(props.period)}#${round}`}
      {...props}
      onPeriod={(period) => {
        shown.current = periodKey(period);
      }}
    />
  );
}

const periodKey = (period: Record<string, string>) =>
  PERIOD_PARAMS.map((name) => period[name] ?? "").join("/");

type QuoteProps = {
  vehicle: {
    id: string;
    dailyRateCents: number;
    depositCents: number;
    youngDriverDepositCents: number | null;
  };
  /** Discounts of this vehicle (discountsForVehicle). */
  discounts: DiscountRule[];
  period: Record<string, string>;
  search: RentalSearch;
  /** Server answer for `search`; null when it has no valid dates. */
  free: boolean | null;
  /** Online limit the server found for `search` (onlinePeriodError): no booking button then. */
  limit: OnlinePeriodError | null;
  /** Options offered with this car (D47): ticked here, they follow to the booking page. */
  options: QuoteOption[];
  /** The car on its floor, then under it: its characteristics and its deposit. */
  media: ReactNode;
  specs: ReactNode;
  deposit: ReactNode;
  children: ReactNode;
};

function LiveQuote({
  vehicle,
  discounts,
  period,
  search: initialSearch,
  free,
  limit: initialLimit,
  options,
  media,
  specs,
  deposit,
  children,
  onPeriod,
}: QuoteProps & { onPeriod: (period: Record<string, string>) => void }) {
  const t = useTranslations("Quote");
  const format = useFormatter();
  const [query, setQuery] = useState(period);
  const [search, setSearch] = useState(initialSearch);
  const [limit, setLimit] = useState(initialLimit);
  const [ticked, setTicked] = useState<string[]>([]);
  const [sheet, setSheet] = useState(false);
  const [availability, setAvailability] = useState<Availability>(free ? "free" : "taken");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inFlight = useRef<AbortController>(undefined);

  // A native listener, not React's onChange: the date picker writes hidden inputs and
  // announces it with a native "change" event, which React's onChange does not relay.
  const box = useRef<HTMLDivElement>(null);
  const handler = useRef<(e: Event) => void>(undefined);
  useEffect(() => {
    const el = box.current;
    const listen = (e: Event) => handler.current?.(e);
    el?.addEventListener("change", listen);
    return () => el?.removeEventListener("change", listen);
  }, []);

  function onChange(e: Event) {
    const form = (e.target as HTMLInputElement).form;
    if (!form) return;
    const data = new FormData(form);
    const next = periodQuery(
      Object.fromEntries(PERIOD_PARAMS.map((key) => [key, String(data.get(key) ?? "")])),
    );
    const nextSearch = parseRentalSearch(next, new Date());
    const qs = new URLSearchParams(next).toString();
    setQuery(next);
    onPeriod(next);
    setSearch(nextSearch);
    setLimit(nextSearch.kind === "valid" ? onlinePeriodError(nextSearch, new Date()) : null);
    window.history.replaceState(null, "", `?${qs}`);

    // Only the answer to the latest dates may be shown.
    clearTimeout(timer.current);
    inFlight.current?.abort();
    if (nextSearch.kind !== "valid") return;
    setAvailability("checking");
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      inFlight.current = controller;
      try {
        const res = await fetch(`/api/vehicles/${vehicle.id}/availability?${qs}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`availability: ${res.status}`);
        const answer: { free: boolean } = await res.json();
        setAvailability(answer.free ? "free" : "taken");
      } catch {
        if (!controller.signal.aborted) setAvailability("unknown");
      }
    }, CHECK_DELAY_MS);
  }

  // Latest handler for the native listener (it reads the current state).
  useEffect(() => {
    handler.current = onChange;
  });

  const chosen = options.filter((o) => ticked.includes(o.id));
  const quote = search.kind === "valid" ? quoteRental(vehicle, search, discounts, chosen) : null;
  // Bookable online: valid dates within the online limits (createBooking checks them again).
  const bookable = !!quote && !limit && (availability === "free" || availability === "unknown");
  // One price, never "car + option" (owner, 2026-12-11): the per-day options are in the rate.
  const optionsPerDay = (list: QuoteOption[]) =>
    list.reduce((sum, o) => sum + (o.unit === "DAY" ? o.dailyRateCents : 0), 0);
  const dailyCents = vehicle.dailyRateCents + optionsPerDay(chosen);
  const daily = formatCents(format, dailyCents);
  const bookHref = {
    pathname: `/book/${vehicle.id}`,
    query: ticked.length > 0 ? { ...query, [OPTION_FIELD]: ticked } : query,
  };

  /** What the rental comes to with this option, the others kept. */
  function priceWith(o: QuoteOption) {
    const others = chosen.filter((c) => c.id !== o.id);
    if (search.kind === "valid") {
      return t("totalWith", {
        amount: formatCents(
          format,
          quoteRental(vehicle, search, discounts, [...others, o]).totalCents,
        ),
      });
    }
    if (o.unit !== "DAY") return t("optionWithDates");
    return t("dayWith", {
      amount: formatCents(format, vehicle.dailyRateCents + optionsPerDay([...others, o])),
    });
  }

  /** "-10 % from 7 days, for a pick-up from … to …": the rule stated before any date is chosen. */
  function offerText(d: DiscountRule) {
    const day = (date: Date) => format.dateTime(date, { dateStyle: "long" });
    // endsAt is exclusive: the last day is the one before that midnight.
    const until = d.endsAt && day(new Date(d.endsAt.getTime() - 1));
    const from = d.startsAt && day(d.startsAt);
    const when =
      from && until
        ? t("offerBetween", { from, until })
        : until
          ? t("offerUntil", { until })
          : from
            ? t("offerFrom", { from })
            : "";
    const kind = durationKind(d.minDays, d.maxDays);
    const length =
      kind === "any" ? "" : t(`duration.${kind}`, { min: d.minDays, max: d.maxDays ?? 0 });
    const personal = d.userId ? t("offerPersonal") : "";
    const on = discountDaysText(
      d,
      (dt, o) => format.dateTime(dt, o),
      (l, o) => format.list(l, o),
    )
      .map((days) => t("offerOn", { days }))
      .join("");
    // A list of days replaces the window: the window only frames it.
    return `${t("offer", { percent: d.percent })}${length}${d.days?.length ? "" : when}${on}${personal}`;
  }

  const moment = (d: Date) =>
    `${format.dateTime(d, { weekday: "short", day: "numeric", month: "short" })}, ${agencyDayAndTime(d).time}`;

  const flatCents = (quote?.options ?? [])
    .filter((o) => o.unit !== "DAY")
    .reduce((sum, o) => sum + optionTotalCents(o, 1), 0);
  const lines = quote && (
    <dl className="space-y-2 text-[0.9375rem]">
      {/* A flat option (a package) is billed once: with one inside, no daily price would multiply
          up to the amount. */}
      <Line
        term={
          flatCents > 0
            ? t("rateLineFlat", { days: quote.days })
            : t("rateLine", { days: quote.days, price: daily })
        }
      >
        {formatCents(format, quote.days * dailyCents + flatCents)}
      </Line>
      {quote.options
        .filter((o) => o.unit !== "DAY")
        .map((o) => (
          <Line key={o.id} term={o.name}>
            {t("included")}
          </Line>
        ))}
      {quote.discount && (
        <Line term={t("discount", { percent: quote.discount.percent })}>
          {formatCents(format, -quote.discount.amountCents)}
        </Line>
      )}
      {RENTAL_POLICY.bookingFeeCents > 0 && (
        <Line term={t("bookingFee")}>{formatCents(format, RENTAL_POLICY.bookingFeeCents)}</Line>
      )}
      {RENTAL_POLICY.unlimitedMileage && <Line term={t("mileage")}>{t("included")}</Line>}
    </dl>
  );

  return (
    <div
      ref={box}
      className="grid items-start gap-x-10 gap-y-7 max-lg:pb-24 lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr] lg:gap-y-12"
    >
      <div className="min-w-0 lg:col-start-1">{media}</div>

      {/* Dates, availability, price and the booking button read as a single object. Above the
          photo when a date picker opens (z-30). Below lg: the dates only, the price and the
          button are in the bar at the foot of the screen. */}
      <div className="lg:bg-background lg:rounded-panel lg:shadow-raised min-w-0 space-y-4 lg:sticky lg:top-20 lg:z-30 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border lg:p-7">
        <p className="flex items-baseline gap-2.5 max-lg:hidden">
          <span className="font-display text-[3.75rem] leading-[0.85] tabular-nums">{daily}</span>
          <span className="text-muted">{t("dayUnit")}</span>
        </p>
        {discounts.length > 0 && (
          <ul className="border-accent space-y-1 border-l-4 pl-4 text-[0.9375rem]">
            {discounts.map((d) => (
              <li key={d.id}>{offerText(d)}</li>
            ))}
          </ul>
        )}

        {/* Phones: the period in one button, the two fields in a sheet. */}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={sheet}
          onClick={() => setSheet(true)}
          className="rounded-control border-field bg-field-background hover:border-foreground flex min-h-16 w-full items-center gap-3 border px-3.5 py-2 text-left transition-colors lg:hidden"
        >
          <LineIcon name="calendar" className="text-link size-6" />
          <span className="min-w-0 flex-1 leading-snug font-semibold tabular-nums">
            {search.kind === "valid" ? (
              <>
                <span className="block">{moment(search.start)}</span>
                <span className="block">{moment(search.end)}</span>
              </>
            ) : (
              t("myDates")
            )}
          </span>
          <span className="text-link text-[0.9375rem] font-semibold">
            {t(search.kind === "valid" ? "change" : "choose")}
          </span>
        </button>
        <Sheet
          open={sheet}
          onClose={() => setSheet(false)}
          title={t("myDates")}
          closeLabel={t("close")}
          submitLabel={t("confirmDates")}
        >
          {children}
        </Sheet>

        {/* One date so far is a step, not a mistake. */}
        {(search.kind === "none" ||
          (search.kind === "invalid" && search.error === "invalidDates")) && (
          <p className="text-muted text-[0.9375rem]">{t("chooseDates")}</p>
        )}
        {search.kind === "invalid" && search.error !== "invalidDates" && (
          <p role="alert" className="text-danger font-medium">
            {t(`errors.${search.error}`)}
          </p>
        )}
        {limit && (
          <p role="alert" className="text-danger font-medium">
            {t(`errors.${limit}`, {
              days: RENTAL_POLICY.maxOnlineRentalDays,
              months: RENTAL_POLICY.onlineHorizonMonths,
            })}
          </p>
        )}

        {quote && (
          <>
            <div aria-live="polite" className="text-[0.9375rem]">
              {availability === "checking" && <p className="text-muted">{t("checking")}</p>}
              {availability === "free" && (
                <p className="text-success flex items-center gap-2 font-semibold">
                  <LineIcon name="check" className="size-5" />
                  {t("available")}
                </p>
              )}
              {availability === "unknown" && <p className="text-muted">{t("unknown")}</p>}
              {availability === "taken" && (
                <div className="border-danger rounded-control space-y-2 border-2 p-4">
                  <p className="text-danger flex items-start gap-2 font-semibold">
                    <LineIcon name="alert" className="size-5.5" />
                    {t("unavailable")}
                  </p>
                  <Link href={{ pathname: "/cars", query }} className={ACTION_LINK}>
                    {t("seeOthers")}
                  </Link>
                </div>
              )}
            </div>

            <div className="border-t pt-4 max-lg:hidden">
              {lines}
              <p className="text-muted mt-2.5 text-sm">{t("dayRule")}</p>
            </div>
            <div
              aria-live="polite"
              aria-atomic="true"
              className="border-foreground flex items-end justify-between gap-4 border-t-2 pt-4 max-lg:hidden"
            >
              <p>
                <span className="block font-semibold">{t("total")}</span>
                <span className="text-muted block text-sm">
                  {t("forDays", { days: quote.days })}
                </span>
              </p>
              <p className="font-display text-[3.25rem] leading-[0.85] tabular-nums">
                {formatCents(format, quote.totalCents)}
              </p>
            </div>
            {/* Unknown: the customer may go on, the booking itself is checked by the database.
                Phones: only the fixed bar below books (owner request), not a second button here. */}
            {bookable && (
              <Link
                href={bookHref}
                className={`${BUTTON_PRIMARY} min-h-14 w-full text-lg max-lg:hidden`}
              >
                {t("book")}
              </Link>
            )}
            <p className="text-muted flex items-start gap-3 text-sm max-lg:hidden">
              <LineIcon name="wallet" className="text-foreground size-5" />
              {t("nothingOnline")}
            </p>
            <details className="border-t text-[0.9375rem]">
              <summary className={DISCLOSURE}>{t("details")}</summary>
              <div className="text-muted space-y-2 pb-2 text-sm">
                <div className="text-foreground lg:hidden">{lines}</div>
                <p>
                  {t("vat", {
                    rate: format.number(quote.vatRateBp / 10_000, {
                      style: "percent",
                      maximumFractionDigits: 1,
                    }),
                    amount: formatCents(format, quote.vatCents),
                  })}
                </p>
                <p>{t("depositNote")}</p>
                {vehicle.youngDriverDepositCents !== null && (
                  <p>
                    {t("youngDriverDeposit", {
                      age: RENTAL_POLICY.minDriverAge,
                      years: RENTAL_POLICY.minLicenseYears,
                      amount: formatCents(format, vehicle.youngDriverDepositCents),
                    })}
                  </p>
                )}
                <p>{t("notes")}</p>
              </div>
            </details>
          </>
        )}
      </div>

      <div className="min-w-0 space-y-10 lg:col-start-1 lg:space-y-14">
        {options.length > 0 && (
          <fieldset className="min-w-0">
            <legend className="font-display text-[2rem] sm:text-[2.5rem]">{t("options")}</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {options.map((o) => (
                <OptionRow
                  key={o.id}
                  name={o.name}
                  description={o.description}
                  price={priceWith(o)}
                  checked={ticked.includes(o.id)}
                  onChange={(on) =>
                    setTicked((ids) => (on ? [...ids, o.id] : ids.filter((id) => id !== o.id)))
                  }
                />
              ))}
            </div>
          </fieldset>
        )}
        {specs}
        {deposit}
      </div>

      {/* Phones and tablets: the price and the booking button always in view (owner request),
          above the tab bar; the only booking button there. Dates missing: it opens them. */}
      <div className="bg-background shadow-raised fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-4 border-t px-5 py-2.5 md:bottom-0 md:px-[6vw] lg:hidden print:hidden">
        <div className="min-w-0" aria-live="polite" aria-atomic="true">
          <p className="font-display text-[2rem] leading-none tabular-nums">
            {quote ? formatCents(format, quote.totalCents) : daily}
          </p>
          <p className="text-muted mt-0.5 text-sm leading-tight">
            {quote ? t("daysAtAgency", { days: quote.days }) : t("dayUnit")}
          </p>
        </div>
        {bookable ? (
          <Link href={bookHref} className={`${BUTTON_PRIMARY} min-h-13 shrink-0`}>
            {t("book")}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setSheet(true)}
            className={`${BUTTON_PRIMARY} min-h-13 shrink-0`}
          >
            {t(availability === "taken" && quote ? "otherDates" : "myDates")}
          </button>
        )}
      </div>
    </div>
  );
}

function Line({ term, children }: { term: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-5">
      <dt>{term}</dt>
      <dd className="whitespace-nowrap tabular-nums">{children}</dd>
    </div>
  );
}
