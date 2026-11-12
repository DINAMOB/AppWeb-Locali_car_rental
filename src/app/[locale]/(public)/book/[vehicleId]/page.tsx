import { AgencyLocation } from "@/components/agency-location";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BookingForm } from "@/components/booking-form";
import { legalTags } from "@/components/legal-page";
import { Loading } from "@/components/loading";
import { TermsCheckbox } from "@/components/terms-checkbox";
import { ACTION_LINK, LABEL } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { periodQuery } from "@/lib/booking-link";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { checkDriverEligibility, driverDepositCents, driverLimits } from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { quoteRental } from "@/lib/rental-quote";
import { parseRentalSearch } from "@/lib/rental-search";
import { getSession, requireUser } from "@/server/auth";
import { getDriverProfile } from "@/server/bookings";
import { listVehicleDiscounts } from "@/server/discounts";
import { getActiveVehicle } from "@/server/vehicles";
import { createBookingAction, type BookingFormError } from "./actions";

type Props = PageProps<"/[locale]/book/[vehicleId]">;

export default function BookPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <PreBooking params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const BOOKING_FORM_ERRORS = [
  "invalidForm",
  "termsRequired",
  "vehicleNotFound",
  "invalidDates",
  "startInPast",
  "unavailable",
  "priceChanged",
  "profileIncomplete",
  "tooYoung",
  "licenseTooRecent",
  "licenseExpired",
] as const satisfies readonly BookingFormError[];

/**
 * Pre-contract summary (code de la consommation, L111-1 and L221-5), then the order. Shown
 * before any commitment: price all taxes included, deposit, payment, cancellation and the
 * absence of a withdrawal right (L221-28 12°). The order button names the obligation to pay
 * (L221-14).
 */
async function PreBooking({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ vehicleId }, query, locale] = await Promise.all([params, searchParams, getLocale()]);
  const period = periodQuery(query);
  const qs = new URLSearchParams(period).toString();
  const here = `/${locale}/book/${encodeURIComponent(vehicleId)}${qs ? `?${qs}` : ""}`;
  // Signed out: to sign-in, then back here with the same dates (the proxy only covers
  // /account and /admin, and would drop the query).
  if (!(await getSession()))
    redirect({ href: { pathname: "/sign-in", query: { next: here } }, locale });
  const { user } = await requireUser();

  await connection(); // request-time work: "now" below must not be frozen at prerender
  const search = parseRentalSearch(query, new Date());
  const [t, ts, format, vehicle] = await Promise.all([
    getTranslations("Booking"),
    getTranslations("Search"),
    getFormatter(),
    getActiveVehicle(vehicleId),
  ]);
  if (!vehicle) notFound();
  const vehicleHref = { pathname: `/cars/${vehicle.id}`, query: period };

  const header = (
    <header className="space-y-3">
      <Link href={vehicleHref} className={ACTION_LINK}>
        <span aria-hidden="true">←</span>
        {t("back")}
      </Link>
      <h1 className="text-3xl">{t("title")}</h1>
    </header>
  );

  if (search.kind !== "valid") {
    return (
      <article className="max-w-2xl space-y-6">
        {header}
        <p role="alert" className={search.kind === "invalid" ? "text-danger" : undefined}>
          {search.kind === "invalid" ? ts(`errors.${search.error}`) : t("chooseDates")}
        </p>
        <p>
          {/* The vehicle page has the date picker. */}
          <Link href={{ pathname: `/cars/${vehicleId}`, query: period }} className={ACTION_LINK}>
            {t("chooseDatesLink")}
          </Link>
        </p>
      </article>
    );
  }

  const discounts = await listVehicleDiscounts(vehicle, user.id, new Date());
  const quote = quoteRental(vehicle, search, discounts);
  const driver = await getDriverProfile(user.id);
  const driverError = checkDriverEligibility(driver, search, vehicle);
  const depositCents = driverDepositCents(vehicle, driver, search.start);
  const date = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  const errorParams = driverLimits(vehicle);
  const errorText = (key: BookingFormError) => t(`errors.${key}`, errorParams);

  const rows = [
    { term: t("vehicle"), value: `${vehicle.brand} ${vehicle.model}` },
    { term: t("pickup"), value: date(search.start) },
    { term: t("return"), value: date(search.end), note: t("timeZone") },
    { term: t("daysBilled"), value: t("days", { days: search.days }), note: t("daysRule") },
    { term: t("dailyRate"), value: formatCents(format, vehicle.dailyRateCents) },
    ...(quote.discount
      ? [
          {
            term: t("discount", { percent: quote.discount.percent }),
            value: formatCents(format, -quote.discount.amountCents),
          },
        ]
      : []),
  ];

  return (
    <article className="max-w-2xl space-y-10">
      {header}
      <p className="text-muted">{t("intro")}</p>

      <section aria-labelledby="summary" className="space-y-6">
        <h2 id="summary" className={`${LABEL} text-muted`}>
          {t("summary")}
        </h2>
        <dl className="border-t">
          {rows.map((r) => (
            <div key={r.term} className="flex flex-wrap justify-between gap-x-5 border-b py-3">
              <dt className={`${LABEL} text-muted`}>{r.term}</dt>
              <dd className="text-right text-sm">
                {r.value}
                {r.note && <span className="text-muted block text-xs">{r.note}</span>}
              </dd>
            </div>
          ))}
          <div className="flex flex-wrap items-baseline justify-between gap-x-5 border-b py-4">
            <dt className={LABEL}>{t("total")}</dt>
            <dd className="text-3xl tracking-tight tabular-nums">
              {formatCents(format, quote.totalCents)}
            </dd>
          </div>
        </dl>
        <p className="text-muted text-sm">{t("totalNote")}</p>

        <dl className="space-y-4 text-sm">
          <div>
            <dt className="font-semibold">
              {t("deposit")} · {formatCents(format, depositCents)}
            </dt>
            <dd>{t("depositNote")}</dd>
          </div>
          <div>
            <dt className="font-semibold">{t("payment")}</dt>
            <dd>{t("paymentNote")}</dd>
          </div>
          <div>
            <dt className="font-semibold">{t("cancellation")}</dt>
            <dd>{t.rich("cancellationNote", legalTags)}</dd>
          </div>
        </dl>
        <p className="border-accent border-l-4 pl-4 text-sm">{t("noWithdrawal")}</p>
      </section>

      <AgencyLocation variant="compact" />

      <section aria-labelledby="driver" className="space-y-5 border-t pt-6">
        <h2 id="driver" className={`${LABEL} text-muted`}>
          {t("driver")}
        </h2>
        {driverError ? (
          <div className="space-y-3">
            <p role="alert" className="text-danger">
              {errorText(driverError)}
            </p>
            <Link
              href={{ pathname: "/account/documents", query: { next: here } }}
              className={ACTION_LINK}
            >
              {t("driverFix")}
            </Link>
          </div>
        ) : (
          <>
            <p className="text-sm">{t("driverOk")}</p>
            <BookingForm
              action={createBookingAction.bind(null, vehicle.id, locale)}
              period={period}
              expectedTotalCents={quote.totalCents}
              labels={{ submit: t("submit"), submitting: t("submitting") }}
              errors={
                Object.fromEntries(BOOKING_FORM_ERRORS.map((k) => [k, errorText(k)])) as Record<
                  BookingFormError,
                  string
                >
              }
            >
              <TermsCheckbox />
            </BookingForm>
            <p className="text-muted text-xs">{t("afterSubmit")}</p>
          </>
        )}
      </section>
    </article>
  );
}
