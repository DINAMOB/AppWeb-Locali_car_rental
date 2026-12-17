"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACTION_LINK, BUTTON_PRIMARY, DISCLOSURE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { PERIOD_PARAMS, periodQuery } from "@/lib/booking-link";
import { discountDaysText, durationKind, type DiscountRule } from "@/lib/discount";
import { formatCents } from "@/lib/money";
import { onlinePeriodError, type OnlinePeriodError } from "@/lib/online-booking-limits";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { quoteRental } from "@/lib/rental-quote";
import { parseRentalSearch, type RentalSearch } from "@/lib/rental-search";

type Availability = "checking" | "free" | "taken" | "unknown";

/** Pause after the last change before asking the server: typing a date fires several changes. */
const CHECK_DELAY_MS = 300;

/**
 * Live simulation on the vehicle page: as soon as a date or time changes, the price is computed
 * here (same rule as createBooking, quoteRental) and availability is asked of the server. The
 * URL follows, so a reload, a shared link and the booking page keep the dates.
 * `children` is the date form. Without JavaScript it submits and the server renders the first
 * state below with the new dates, so this works as a plain page too.
 */
export function VehicleQuote({
  vehicle,
  discounts,
  period,
  search: initialSearch,
  free,
  limit: initialLimit,
  children,
}: {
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
  children: ReactNode;
}) {
  const t = useTranslations("Quote");
  const format = useFormatter();
  const [query, setQuery] = useState(period);
  const [search, setSearch] = useState(initialSearch);
  const [limit, setLimit] = useState(initialLimit);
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

  const quote = search.kind === "valid" ? quoteRental(vehicle, search, discounts) : null;
  // Bookable online: valid dates within the online limits (createBooking checks them again).
  const bookable = !!quote && !limit && (availability === "free" || availability === "unknown");
  const daily = formatCents(format, vehicle.dailyRateCents);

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

  return (
    // One panel: price, dates and the booking button read as a single object.
    <div ref={box} className="bg-surface rounded-panel scroll-mt-24 p-5 max-md:mb-20 sm:p-7">
      {/* Dates chosen: the total first, in showroom capitals, the daily rate under it. Phones:
          the fixed bar below already shows it, the panel opens on the dates (less to scroll). */}
      <div aria-live="polite" aria-atomic="true" className="max-md:hidden">
        <p className="font-display text-[clamp(3rem,2.2rem+2.4vw,4.5rem)] tabular-nums">
          {formatCents(format, quote ? quote.totalCents : vehicle.dailyRateCents)}
        </p>
        <p className="text-muted mt-2 text-sm">
          {quote
            ? `${t("forDays", { days: quote.days })} · ${t("perDay", { price: daily })}`
            : t("dayUnit")}
        </p>
      </div>

      <div className="space-y-5 md:mt-6 md:border-t md:pt-6">
        {discounts.length > 0 && (
          <ul className="border-accent space-y-1 border-l-4 pl-4 text-sm">
            {discounts.map((d) => (
              <li key={d.id}>{offerText(d)}</li>
            ))}
          </ul>
        )}
        {children}

        {search.kind === "none" && <p className="text-muted text-sm">{t("chooseDates")}</p>}
        {/* One date so far is a step, not a mistake. */}
        {search.kind === "invalid" && search.error === "invalidDates" && (
          <p className="text-muted text-sm">{t("chooseDates")}</p>
        )}
        {search.kind === "invalid" && search.error !== "invalidDates" && (
          <p role="alert" className="text-danger text-sm">
            {t(`errors.${search.error}`)}
          </p>
        )}

        {limit && (
          <p role="alert" className="text-danger text-sm">
            {t(`errors.${limit}`, {
              days: RENTAL_POLICY.maxOnlineRentalDays,
              months: RENTAL_POLICY.onlineHorizonMonths,
            })}
          </p>
        )}

        {quote && (
          <>
            <section aria-labelledby="quote-title">
              <h2 id="quote-title" className={`${SECTION_TITLE} mb-3`}>
                {t("title")}
              </h2>
              <dl className="border-t text-sm">
                <div className="flex justify-between gap-5 border-b py-2">
                  <dt>{t("rateLine", { days: quote.days, price: daily })}</dt>
                  <dd className="tabular-nums">{formatCents(format, quote.grossCents)}</dd>
                </div>
                {quote.discount && (
                  <div className="flex justify-between gap-5 border-b py-2 font-medium">
                    <dt>{t("discount", { percent: quote.discount.percent })}</dt>
                    <dd className="tabular-nums">
                      {formatCents(format, -quote.discount.amountCents)}
                    </dd>
                  </div>
                )}
                {RENTAL_POLICY.bookingFeeCents > 0 && (
                  <div className="flex justify-between gap-5 border-b py-2">
                    <dt>{t("bookingFee")}</dt>
                    <dd className="tabular-nums">
                      {formatCents(format, RENTAL_POLICY.bookingFeeCents)}
                    </dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-5 py-3">
                  <dt className="font-semibold">{t("total")}</dt>
                  <dd className="text-xl font-semibold tabular-nums">
                    {formatCents(format, quote.totalCents)}
                  </dd>
                </div>
              </dl>
              {/* At a glance (owner request): what is included and the deposit in one line each;
                  the fine print (VAT, how the deposit works, billing rule) folded below. */}
              <ul className="space-y-1 text-sm">
                {RENTAL_POLICY.unlimitedMileage && (
                  <li>
                    <span aria-hidden="true">✓ </span>
                    {t("mileage")}
                  </li>
                )}
                <li>
                  <span aria-hidden="true">✓ </span>
                  {t("deposit", { amount: formatCents(format, quote.depositCents) })}
                </li>
              </ul>
              <details className="mt-3 border-t pt-1 text-sm">
                <summary className={`${DISCLOSURE} text-sm`}>{t("details")}</summary>
                <div className="text-muted space-y-2 pb-2 text-xs">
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
            </section>

            <div aria-live="polite" className="space-y-4">
              {availability === "checking" && <p className="text-muted text-sm">{t("checking")}</p>}
              {availability === "free" && <p className="text-sm font-medium">{t("available")}</p>}
              {availability === "unknown" && <p className="text-muted text-sm">{t("unknown")}</p>}
              {availability === "taken" && (
                <>
                  <p className="text-danger text-sm font-medium">{t("unavailable")}</p>
                  <Link href={{ pathname: "/cars", query }} className={ACTION_LINK}>
                    {t("seeOthers")}
                  </Link>
                </>
              )}
            </div>
            {/* Unknown: the customer may go on, the booking itself is checked by the database.
                Phones: only the fixed bar below books (owner request), not a second button here. */}
            {bookable && (
              <Link
                href={{ pathname: `/book/${vehicle.id}`, query }}
                className={`${BUTTON_PRIMARY} min-h-14 w-full text-base max-md:hidden`}
              >
                {t("book")}
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </>
        )}
      </div>

      {/* Phones: the price and the booking button always in view (owner request), above the tab
          bar; the only booking button on a phone. Dates missing: it leads to the date fields. */}
      <div className="bg-background shadow-raised fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-4 border-t px-4 py-3 md:hidden print:hidden">
        <div className="min-w-0">
          <p className="font-display text-3xl tabular-nums">
            {formatCents(format, quote ? quote.totalCents : vehicle.dailyRateCents)}
          </p>
          <p className="text-muted mt-1 truncate text-xs">
            {quote ? t("forDays", { days: quote.days }) : t("dayUnit")}
            {availability === "taken" && ` · ${t("unavailableShort")}`}
          </p>
        </div>
        {bookable ? (
          <Link href={{ pathname: `/book/${vehicle.id}`, query }} className={BUTTON_PRIMARY}>
            {t("book")}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => box.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={BUTTON_PRIMARY}
          >
            {t(availability === "taken" && quote ? "otherDates" : "myDates")}
          </button>
        )}
      </div>
    </div>
  );
}
