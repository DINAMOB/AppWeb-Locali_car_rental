import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getLocale, getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { BookingForm } from "@/components/booking-form";
import { DriverForm } from "@/components/driver-form";
import { Loading } from "@/components/loading";
import {
  ACTION_LINK,
  BUTTON_PRIMARY,
  INFO_TERM,
  INFO_VALUE,
  LABEL,
  PAGE_TITLE,
  SECTION_TITLE,
} from "@/components/ui";
import { getPathname, Link } from "@/i18n/navigation";
import { periodQuery } from "@/lib/booking-link";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import {
  calendarDay,
  checkDriverEligibility,
  driverDepositCents,
  isProfileComplete,
} from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { quoteRental } from "@/lib/rental-quote";
import {
  DEFAULT_PICKUP_TIME,
  DEFAULT_RETURN_TIME,
  parseRentalSearch,
  TIME_SLOTS,
} from "@/lib/rental-search";
import { TERMS_FIELD } from "@/lib/terms";
import { getCurrentTerms } from "@/server/legal-documents";
import { findClientByEmail } from "@/server/agency-clients";
import { requireAdmin } from "@/server/auth";
import { listVehicleDiscounts } from "@/server/discounts";
import { getActiveVehicle, isVehicleFree, listAvailableVehicles } from "@/server/vehicles";
import type { BookingFormError } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { createAgencyBookingAction, createClientAction, saveClientDriverAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("newBooking") };
}

type Props = PageProps<"/[locale]/admin/bookings/new">;

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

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

export default function NewAgencyBookingPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <NewAgencyBooking searchParams={searchParams} />
    </Suspense>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t pt-6">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children}
    </section>
  );
}

/**
 * Three steps on one page, each brought by the URL (plain GET forms): the customer, then the
 * vehicle and dates, then the summary and the order. Nothing is written before the last button,
 * except a new customer account or their driver details, which staff asks for explicitly.
 */
async function NewAgencyBooking({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin("BOOKINGS");
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const query = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const email = first(query.email)?.trim() ?? "";
  const vehicleId = first(query.vehicle) ?? "";
  const [t, tb, tc, format, locale, { Driver }, vehicles, client] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getTranslations("Cars"),
    getFormatter(),
    getLocale(),
    getMessages(),
    listAvailableVehicles({}),
    email ? findClientByEmail(email) : null,
  ]);
  const action = getPathname({ href: "/admin/bookings/new", locale });
  const day = (d: Date | null) => (d ? calendarDay(d) : null);
  const errorText = (key: BookingFormError) =>
    tb(`errors.${key}`, {
      age: RENTAL_POLICY.minDriverAge,
      years: RENTAL_POLICY.minLicenseYears,
    });

  const search = client ? parseRentalSearch(query, new Date()) : null;
  const vehicle = client && vehicleId ? await getActiveVehicle(vehicleId) : null;

  const timeSelect = (name: string, fallback: string) => (
    <select
      name={name}
      defaultValue={first(query[name]) ?? fallback}
      aria-label={t("time")}
      className={INPUT}
    >
      {TIME_SLOTS.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );

  return (
    <article className="max-w-3xl space-y-8">
      <header className="space-y-3">
        <Link href="/admin/bookings" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </Link>
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted text-sm">{t("intro")}</p>
      </header>

      <Step title={t("clientStep")}>
        <form
          action={action}
          method="get"
          data-tour="client-search"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="min-w-64 flex-1 sm:max-w-md">
            <span className={`${LABEL} text-muted mb-1 block`}>{t("email")}</span>
            <input
              type="email"
              name="email"
              required
              defaultValue={email}
              autoComplete="off"
              className={INPUT}
            />
          </label>
          <button type="submit" className={BUTTON_PRIMARY}>
            {t("search")}
          </button>
        </form>

        {first(query.invalid) && (
          <p role="alert" className="text-danger text-sm">
            {t("invalidClient")}
          </p>
        )}

        {email && !client && (
          <form
            action={createClientAction.bind(null, locale)}
            className="bg-surface rounded-card space-y-4 p-4"
          >
            <p>{t("noAccount", { email })}</p>
            <input type="hidden" name="email" value={email} />
            <label className="block">
              <span className={`${LABEL} text-muted mb-1 block`}>{t("name")}</span>
              <input name="name" required maxLength={100} className={INPUT} />
            </label>
            <p className="text-muted text-sm">{t("noAccountNote")}</p>
            <button type="submit" className={BUTTON_PRIMARY}>
              {t("createClient")}
            </button>
          </form>
        )}

        {client && (
          <div className="space-y-3">
            <p role="status" className="font-medium">
              {client.name} · {client.email}
            </p>
            {/* Open when something is missing: no booking is possible until it is filled in. */}
            <details open={!isProfileComplete(client)} className="bg-surface rounded-card p-4">
              <summary className="cursor-pointer py-2.5 font-medium">
                {t(isProfileComplete(client) ? "driverComplete" : "driverIncomplete")}
              </summary>
              <div className="pt-4">
                <NextIntlClientProvider messages={{ Driver }}>
                  <DriverForm
                    next={null}
                    saveAction={saveClientDriverAction.bind(null, client.id)}
                    values={{
                      phone: client.phone,
                      birthDate: day(client.birthDate),
                      addressLine: client.addressLine,
                      postalCode: client.postalCode,
                      city: client.city,
                      country: client.country,
                      licenseNumber: client.licenseNumber,
                      idDocumentNumber: client.idDocumentNumber,
                      licenseIssuedOn: day(client.licenseIssuedOn),
                      licenseExpiresOn: day(client.licenseExpiresOn),
                    }}
                  />
                </NextIntlClientProvider>
              </div>
            </details>
          </div>
        )}
      </Step>

      {client && (
        <Step title={t("rentalStep")}>
          <form action={action} method="get" className="space-y-4">
            <input type="hidden" name="email" value={client.email} />
            <label className="block">
              <span className={`${LABEL} text-muted mb-1 block`}>{t("vehicle")}</span>
              <select name="vehicle" required defaultValue={vehicleId} className={INPUT}>
                <option value="">{t("chooseVehicle")}</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.brand} {v.model} · {v.plate} · {tc(`category.${v.category}`)} ·{" "}
                    {tc("perDay", { price: formatCents(format, v.dailyRateCents) })}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <legend className={`${LABEL} text-muted mb-1`}>{t("pickup")}</legend>
                <input
                  type="date"
                  name="start"
                  required
                  aria-label={t("date")}
                  defaultValue={first(query.start)}
                  className={INPUT}
                />
                {timeSelect("startTime", DEFAULT_PICKUP_TIME)}
              </fieldset>
              <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <legend className={`${LABEL} text-muted mb-1`}>{t("return")}</legend>
                <input
                  type="date"
                  name="end"
                  required
                  aria-label={t("date")}
                  defaultValue={first(query.end)}
                  className={INPUT}
                />
                {timeSelect("endTime", DEFAULT_RETURN_TIME)}
              </fieldset>
            </div>
            <button type="submit" className={BUTTON_PRIMARY}>
              {t("seePrice")}
            </button>
          </form>
          {search?.kind === "invalid" && (
            <p role="alert" className="text-danger text-sm">
              {tb(search.error === "startInPast" ? "errors.startInPast" : "errors.invalidDates")}
            </p>
          )}
        </Step>
      )}

      {client && vehicle && search?.kind === "valid" && (
        <Step title={t("summaryStep")}>
          <AgencySummary
            client={client}
            vehicle={vehicle}
            search={search}
            period={periodQuery(query)}
            locale={locale}
            errorText={errorText}
          />
        </Step>
      )}
    </article>
  );
}

async function AgencySummary({
  client,
  vehicle,
  search,
  period,
  locale,
  errorText,
}: {
  client: NonNullable<Awaited<ReturnType<typeof findClientByEmail>>>;
  vehicle: NonNullable<Awaited<ReturnType<typeof getActiveVehicle>>>;
  search: { start: Date; end: Date; days: number };
  period: Record<string, string>;
  locale: string;
  errorText: (key: BookingFormError) => string;
}) {
  const [t, tb, format, free, discounts, terms] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getFormatter(),
    isVehicleFree(vehicle.id, search),
    listVehicleDiscounts(vehicle, client.id, new Date()),
    getCurrentTerms(),
  ]);
  const quote = quoteRental(vehicle, search, discounts);
  const driverError = checkDriverEligibility(client, search, vehicle);
  const rows = [
    { term: tb("vehicle"), value: `${vehicle.brand} ${vehicle.model} (${vehicle.plate})` },
    {
      term: t("period"),
      value: format.dateTimeRange(search.start, search.end, DATE_TIME_FORMAT),
    },
    { term: tb("daysBilled"), value: tb("days", { days: quote.days }) },
    { term: tb("dailyRate"), value: formatCents(format, vehicle.dailyRateCents) },
    ...(quote.discount
      ? [
          {
            term: tb("discount", { percent: quote.discount.percent }),
            value: formatCents(format, -quote.discount.amountCents),
          },
        ]
      : []),
    {
      term: tb("deposit"),
      value: formatCents(format, driverDepositCents(vehicle, client, search.start)),
    },
  ];
  return (
    <div className="space-y-5">
      <dl className="border-t">
        {rows.map((r) => (
          <div key={r.term} className="flex flex-wrap justify-between gap-x-5 border-b py-3">
            <dt className={INFO_TERM}>{r.term}</dt>
            <dd className={INFO_VALUE}>{r.value}</dd>
          </div>
        ))}
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 border-b py-4">
          <dt className={LABEL}>{tb("total")}</dt>
          <dd className="text-3xl tracking-tight tabular-nums">
            {formatCents(format, quote.totalCents)}
          </dd>
        </div>
      </dl>
      {!free && (
        <p role="alert" className="text-danger font-medium">
          {t("unavailable")}
        </p>
      )}
      {driverError && (
        <p role="alert" className="text-danger">
          {errorText(driverError)}
        </p>
      )}
      {free && !driverError && (
        <BookingForm
          action={createAgencyBookingAction.bind(null, client.id, vehicle.id, locale)}
          period={period}
          expectedTotalCents={quote.totalCents}
          labels={{ submit: t("submit"), submitting: tb("submitting") }}
          errors={
            Object.fromEntries(BOOKING_FORM_ERRORS.map((k) => [k, errorText(k)])) as Record<
              BookingFormError,
              string
            >
          }
        >
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              name={TERMS_FIELD}
              value={terms.version}
              required
              className="accent-link mt-1 size-5 shrink-0"
            />
            <span>{t("termsAccepted", { version: terms.version })}</span>
          </label>
        </BookingForm>
      )}
      <p className="text-muted text-sm">{t("afterSubmit")}</p>
    </div>
  );
}
