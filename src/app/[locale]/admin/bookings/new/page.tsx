import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getLocale, getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { AutoSubmitForm } from "@/components/admin/auto-submit-form";
import { BookingForm } from "@/components/booking-form";
import { DriverForm } from "@/components/driver-form";
import { Loading } from "@/components/loading";
import {
  ACTION_LINK,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  INFO_TERM,
  INFO_VALUE,
  LABEL,
  PAGE_TITLE,
  SECTION_TITLE,
} from "@/components/ui";
import { getPathname, Link } from "@/i18n/navigation";
import {
  MAX_RATE_NOTE_LENGTH,
  RATE_NOTE_FIELD,
  RATE_PARAM,
  readAgencyRate,
} from "@/lib/agency-rate";
import { periodQuery } from "@/lib/booking-link";
import { AGENCY } from "@/lib/agency";
import { MAX_PLACE_LENGTH, PLACE_FIELDS, readPlaces } from "@/lib/rental-places";
import { DELIVERY_FEE_FIELD } from "@/lib/delivery-fee";
import { resolveDelivery } from "@/server/delivery";
import { MAX_ORDER_NUMBER_LENGTH, ORDER_NUMBER_FIELD, PARTNER_PARAM } from "@/lib/service-partner";
import { getServicePartner } from "@/server/service-partner";
import { hasRealEmail } from "@/lib/client-email";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import {
  calendarDay,
  checkDriverEligibility,
  driverDepositCents,
  isProfileComplete,
} from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { checkPaperPeriod, PAPER_FIELDS, PAPER_PARAM, type PaperStage } from "@/lib/paper-booking";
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
import { findClientByEmail, findClients, getClient } from "@/server/agency-clients";
import { requireAdmin } from "@/server/auth";
import { listVehicleDiscounts } from "@/server/discounts";
import { getActiveVehicle, isVehicleFree, listAvailableVehicles } from "@/server/vehicles";
import type { BookingFormError } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { createAgencyBookingAction, createClientAction, saveClientDriverAction } from "./actions";
import { DateField } from "@/components/date-field";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("newBooking") };
}

type Props = PageProps<"/[locale]/admin/bookings/new">;
type Client = NonNullable<Awaited<ReturnType<typeof getClient>>>;

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

const BOOKING_FORM_ERRORS = [
  "invalidDeliveryFee",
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
  "paperNotStarted",
  "paperTooOld",
  "paperMileage",
  "paperFuel",
  "paperReturnMileage",
  "invalidRate",
  "rateNoteRequired",
  "partnerMissing",
  "orderNumberRequired",
] as const satisfies readonly BookingFormError[];

export default function NewAgencyBookingPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <NewAgencyBooking searchParams={searchParams} />
    </Suspense>
  );
}

/** URL parameter of the step shown on a phone (owner request: one step per screen, no scrolling). */
const STEP_PARAM = "step";
type StepNumber = 1 | 2 | 3;

/**
 * On a phone, only the active step is shown, with its Previous / Next links; on a wider screen,
 * all the steps reached stay on one page as before.
 */
function Step({
  title,
  active,
  nav,
  children,
}: {
  title: string;
  active: boolean;
  nav: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`space-y-4 border-t pt-6 ${active ? "" : "max-sm:hidden"}`}>
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children}
      {nav}
    </section>
  );
}

function StepNav({
  previous,
  next,
  labels,
}: {
  previous: string | null;
  next: string | null;
  labels: { previous: string; next: string };
}) {
  if (!previous && !next) return null;
  return (
    <nav className="flex items-center justify-between gap-3 border-t pt-4 sm:hidden">
      {previous ? (
        <Link href={previous} className={BUTTON_SECONDARY}>
          <span aria-hidden="true">←</span> {labels.previous}
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link href={next} className={BUTTON_PRIMARY}>
          {labels.next} <span aria-hidden="true">→</span>
        </Link>
      )}
    </nav>
  );
}

/**
 * Three steps on one page, each brought by the URL (plain GET forms): the customer, then the
 * vehicle and dates, then the summary and the order. Nothing is written before the last button,
 * except a new customer account or their driver details, which staff asks for explicitly.
 * The customer is found by email, or by name or phone (customers without an email, D28); a
 * rental signed on paper (`paper=1`) may have started already, or be over.
 */
async function NewAgencyBooking({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin("BOOKINGS");
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const query = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  // `email` kept for links made before the search took names and phones.
  const q = (first(query.q) ?? first(query.email))?.trim() ?? "";
  const clientId = first(query.client) ?? "";
  const vehicleId = first(query.vehicle) ?? "";
  const paper = first(query[PAPER_PARAM]) === "1";
  // Courtesy car for the after-sales partner (D34); not a paper rental.
  const sav = !paper && first(query[PARTNER_PARAM]) === "1";
  const byEmail = q.includes("@");
  const [t, tb, tc, format, locale, { Driver, Common }, vehicles, found, matches] =
    await Promise.all([
      getTranslations("AgencyBooking"),
      getTranslations("Booking"),
      getTranslations("Cars"),
      getFormatter(),
      getLocale(),
      getMessages(),
      listAvailableVehicles({}),
      /^[0-9a-f-]{36}$/i.test(clientId)
        ? getClient(clientId)
        : byEmail
          ? findClientByEmail(q)
          : null,
      !clientId && q && !byEmail ? findClients(q) : [],
    ]);
  const client: Client | null = found;
  const action = getPathname({ href: "/admin/bookings/new", locale });
  const day = (d: Date | null) => (d ? calendarDay(d) : null);
  const errorText = (key: BookingFormError) =>
    tb(`errors.${key}`, {
      age: RENTAL_POLICY.minDriverAge,
      years: RENTAL_POLICY.minLicenseYears,
    });

  const now = new Date();
  // A paper rental is read without the "not in the past" rule, then checked for what it is.
  const search = client ? parseRentalSearch(query, paper ? new Date(0) : now) : null;
  const paperPeriod =
    paper && search?.kind === "valid" ? checkPaperPeriod(search.start, search.end, now) : null;
  const vehicle = client && vehicleId ? await getActiveVehicle(vehicleId) : null;
  const rateRaw = first(query[RATE_PARAM]) ?? "";
  // Rate agreed for this booking (null: the vehicle's own). Read against the car chosen.
  const rate = vehicle ? readAgencyRate(sav ? "" : rateRaw, vehicle.dailyRateCents) : null;
  const partner = sav ? await getServicePartner() : null;
  // Delivery / collection places and their price (D38), read with the rest of the rental.
  const places = client
    ? readPlaces(first(query[PLACE_FIELDS.pickup]), first(query[PLACE_FIELDS.dropoff]))
    : null;
  const feeRaw = first(query[DELIVERY_FEE_FIELD]) ?? "";
  const delivery = places ? await resolveDelivery(places, feeRaw) : null;
  const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  const clientLink = (id: string) => `/admin/bookings/new?client=${id}`;

  const summaryReady = Boolean(
    client &&
    vehicle &&
    search?.kind === "valid" &&
    rate?.ok &&
    (!delivery || delivery.ok) &&
    (!sav || partner) &&
    (!paper || (paperPeriod?.ok ?? false)),
  );
  // Phone: the furthest step open, unless one is asked by its Previous / Next link.
  const lastStep: StepNumber = !client ? 1 : summaryReady ? 3 : 2;
  const firstOpen: StepNumber = client && !isProfileComplete(client) ? 1 : lastStep;
  const askedStep = Number(first(query[STEP_PARAM]));
  const shown: StepNumber =
    askedStep === 1 || askedStep === 2 || askedStep === 3
      ? (Math.min(askedStep, lastStep) as StepNumber)
      : firstOpen;
  const stepHref = (step: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === STEP_PARAM || value === undefined) continue;
      for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
    }
    params.set(STEP_PARAM, String(step));
    return `/admin/bookings/new?${params.toString()}`;
  };
  const nav = (step: StepNumber) => (
    <StepNav
      previous={step > 1 ? stepHref(step - 1) : null}
      next={step < lastStep ? stepHref(step + 1) : null}
      labels={{ previous: t("stepPrevious"), next: t("stepNext") }}
    />
  );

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

      <Step title={t("clientStep")} active={shown === 1} nav={nav(1)}>
        <h3 className="font-medium">{t("searchClient")}</h3>
        <form
          action={action}
          method="get"
          data-tour="client-search"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="min-w-64 flex-1 sm:max-w-md">
            <span className={`${LABEL} text-muted mb-1 block`}>{t("email")}</span>
            <input
              type="search"
              name="q"
              required
              minLength={2}
              defaultValue={client ? "" : q}
              autoComplete="off"
              aria-describedby="client-search-hint"
              className={INPUT}
            />
          </label>
          <button type="submit" className={BUTTON_PRIMARY}>
            {t("search")}
          </button>
          <p id="client-search-hint" className="text-muted w-full text-xs">
            {t("searchHint")}
          </p>
        </form>

        {first(query.invalid) && (
          <p role="alert" className="text-danger text-sm">
            {t("invalidClient")}
          </p>
        )}

        {matches.length > 0 && (
          <section aria-labelledby="client-matches" className="space-y-2">
            <h3 id="client-matches" className="font-medium">
              {t("matches")}
            </h3>
            <ul className="rounded-card divide-y border">
              {matches.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="min-w-0">
                    <span className="font-medium">{m.name}</span>
                    <span className="text-muted block text-sm break-all">
                      {[hasRealEmail(m.email) ? m.email : t("noEmail"), m.phone]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <Link href={clientLink(m.id)} className={BUTTON_SECONDARY}>
                    {t("choose")}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Second part, open from the start: a new customer is typed in without searching first. */}
        {!client && (
          <form
            action={createClientAction.bind(null, locale)}
            className="bg-surface rounded-card space-y-4 p-4"
          >
            <h3 className="font-medium">{t("newClient")}</h3>
            <input type="hidden" name="q" value={q} />
            <label className="block">
              <span className={`${LABEL} text-muted mb-1 block`}>{t("name")}</span>
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={byEmail || matches.length > 0 ? "" : q}
                className={INPUT}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={`${LABEL} text-muted mb-1 block`}>{t("emailOptional")}</span>
                <input
                  type="email"
                  name="email"
                  defaultValue={byEmail ? q : ""}
                  autoComplete="off"
                  className={INPUT}
                />
              </label>
              <label className="block">
                <span className={`${LABEL} text-muted mb-1 block`}>{t("phoneOptional")}</span>
                <input type="tel" name="phone" maxLength={30} className={INPUT} />
              </label>
            </div>
            <p className="text-muted text-sm">{t("noAccountNote")}</p>
            <p className="text-muted text-sm">{t("noEmailNote")}</p>
            <button type="submit" className={BUTTON_PRIMARY}>
              {t("createClient")}
            </button>
          </form>
        )}

        {client && (
          <div className="space-y-3">
            <p role="status" className="font-medium">
              {client.name} · {hasRealEmail(client.email) ? client.email : t("noEmail")}
            </p>
            {/* Open when something is missing: no booking is possible until it is filled in. */}
            <details open={!isProfileComplete(client)} className="bg-surface rounded-card p-4">
              <summary className="cursor-pointer py-2.5 font-medium">
                {t(isProfileComplete(client) ? "driverComplete" : "driverIncomplete")}
              </summary>
              <div className="pt-4">
                <NextIntlClientProvider messages={{ Driver, Common }}>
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
        <Step title={t("rentalStep")} active={shown === 2} nav={nav(2)}>
          {/* Sent as soon as the car and both dates are filled in: the price follows each change. */}
          <AutoSubmitForm
            action={action}
            reset={{ vehicle: [RATE_PARAM] }}
            fallback={
              <button type="submit" className={BUTTON_PRIMARY}>
                {t("seePrice")}
              </button>
            }
            className="space-y-4"
          >
            <input type="hidden" name="client" value={client.id} />
            {/* A phone stays on this step while it is filled in; Next leads to the summary. */}
            <input type="hidden" name={STEP_PARAM} value="2" />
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
                <DateField
                  name="start"
                  required
                  aria-label={`${t("pickup")}, ${t("date")}`}
                  defaultValue={first(query.start)}
                />
                {timeSelect("startTime", DEFAULT_PICKUP_TIME)}
              </fieldset>
              <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <legend className={`${LABEL} text-muted mb-1`}>{t("return")}</legend>
                <DateField
                  name="end"
                  required
                  aria-label={`${t("return")}, ${t("date")}`}
                  defaultValue={first(query.end)}
                />
                {timeSelect("endTime", DEFAULT_RETURN_TIME)}
              </fieldset>
            </div>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                name={PARTNER_PARAM}
                value="1"
                defaultChecked={sav}
                aria-describedby="sav-hint"
                className="accent-link mt-0.5 size-6 shrink-0"
              />
              <span>
                {t("sav")}
                <span id="sav-hint" className="text-muted block text-sm">
                  {t("savHint")}
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                name={PAPER_PARAM}
                value="1"
                defaultChecked={paper}
                aria-describedby="paper-hint"
                className="accent-link mt-0.5 size-6 shrink-0"
              />
              <span>
                {t("paper")}
                <span id="paper-hint" className="text-muted block text-sm">
                  {t("paperHint")}
                </span>
              </span>
            </label>
            {/* Delivery and collection (owner request): empty = at the agency. Priced (D38). */}
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className={`${LABEL} text-muted mb-2`}>{t("placesTitle")}</legend>
              {(["pickup", "dropoff"] as const).map((side) => (
                <label key={side} className="block">
                  <span className="mb-1 block text-sm">{t(`places.${side}`)}</span>
                  <input
                    name={PLACE_FIELDS[side]}
                    maxLength={MAX_PLACE_LENGTH}
                    autoComplete="off"
                    defaultValue={first(query[PLACE_FIELDS[side]]) ?? ""}
                    placeholder={AGENCY.address ?? t("places.agency")}
                    className={INPUT}
                  />
                </label>
              ))}
              <p className="text-muted text-xs sm:col-span-2">{t("places.hint")}</p>
              {places && (
                <label className="block sm:col-span-2">
                  <span className={`${LABEL} text-muted mb-1 block`}>{t("delivery.fee")}</span>
                  <input
                    name={DELIVERY_FEE_FIELD}
                    inputMode="decimal"
                    defaultValue={feeRaw}
                    placeholder={delivery?.ok ? euros(delivery.quotedCents) : ""}
                    aria-describedby="delivery-fee-hint"
                    className={`${INPUT} max-w-40 tabular-nums`}
                  />
                  <span id="delivery-fee-hint" className="text-muted mt-1 block text-xs">
                    {t("delivery.feeHint")}
                  </span>
                </label>
              )}
            </fieldset>
            {vehicle && !sav && (
              <label className="block">
                <span className={`${LABEL} text-muted mb-1 block`}>{t("rate")}</span>
                <input
                  name={RATE_PARAM}
                  inputMode="decimal"
                  defaultValue={rateRaw}
                  placeholder={euros(vehicle.dailyRateCents)}
                  aria-describedby="rate-hint"
                  className={`${INPUT} max-w-40 tabular-nums`}
                />
                <span id="rate-hint" className="text-muted mt-1 block text-xs">
                  {t("rateHint", { price: formatCents(format, vehicle.dailyRateCents) })}
                </span>
              </label>
            )}
          </AutoSubmitForm>
          {delivery && !delivery.ok && (
            <p role="alert" className="text-danger text-sm">
              {errorText("invalidDeliveryFee")}
            </p>
          )}
          {rate && !rate.ok && (
            <p role="alert" className="text-danger text-sm">
              {errorText("invalidRate")}
            </p>
          )}
          {sav && !partner && (
            <p role="alert" className="text-danger text-sm">
              <Link href="/admin/partner" className="underline">
                {errorText("partnerMissing")}
              </Link>
            </p>
          )}
          {search?.kind === "invalid" && (
            <p role="alert" className="text-danger text-sm">
              {tb(search.error === "startInPast" ? "errors.startInPast" : "errors.invalidDates")}
            </p>
          )}
          {paperPeriod && !paperPeriod.ok && (
            <p role="alert" className="text-danger text-sm">
              {errorText(paperPeriod.error)}
            </p>
          )}
        </Step>
      )}

      {client &&
        vehicle &&
        search?.kind === "valid" &&
        rate?.ok &&
        (!delivery || delivery.ok) &&
        (!sav || partner) &&
        (!paper || (paperPeriod?.ok ?? false)) && (
          <Step title={t("summaryStep")} active={shown === 3} nav={nav(3)}>
            <AgencySummary
              client={client}
              vehicle={vehicle}
              search={search}
              negotiatedRateCents={rate.cents}
              partner={partner}
              delivery={delivery?.ok ? delivery : null}
              period={{
                ...periodQuery(query),
                ...(places?.pickup && { [PLACE_FIELDS.pickup]: places.pickup }),
                ...(places?.dropoff && { [PLACE_FIELDS.dropoff]: places.dropoff }),
                ...(places && feeRaw && { [DELIVERY_FEE_FIELD]: feeRaw }),
                ...(paper && { [PAPER_PARAM]: "1" }),
                ...(partner && { [PARTNER_PARAM]: "1" }),
                ...(rate.cents !== null && { [RATE_PARAM]: rateRaw }),
              }}
              paperStage={paperPeriod?.ok ? paperPeriod.stage : null}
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
  negotiatedRateCents,
  partner,
  delivery,
  period,
  paperStage,
  locale,
  errorText,
}: {
  /** Delivery and collection (D38): the fee, and each place with its distance (null: not checked). */
  delivery: {
    delivery: { feeCents: number; km: number | null; unverified: boolean } | null;
    checks: { place: string; km: number | null }[];
  } | null;
  client: Client;
  vehicle: NonNullable<Awaited<ReturnType<typeof getActiveVehicle>>>;
  search: { start: Date; end: Date; days: number };
  /** Rate agreed for this booking; null: the vehicle's rate and its discounts. */
  negotiatedRateCents: number | null;
  /** After-sales courtesy car (D34): the partner's rate, no discount, no deposit. */
  partner: { companyName: string; dailyRateCents: number } | null;
  period: Record<string, string>;
  /** Paper rental: still out, or already back. Null for an ordinary agency booking. */
  paperStage: PaperStage | null;
  locale: string;
  errorText: (key: BookingFormError) => string;
}) {
  const [t, tb, format, free, discounts, terms] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getFormatter(),
    isVehicleFree(vehicle.id, search, undefined, { history: paperStage === "finished" }),
    listVehicleDiscounts(vehicle, client.id, new Date()),
    getCurrentTerms(),
  ]);
  // An agreed rate is the deal: no discount on top (createBooking prices it the same way).
  const agreedRate = partner?.dailyRateCents ?? negotiatedRateCents;
  const quote =
    agreedRate === null
      ? quoteRental(vehicle, search, discounts)
      : quoteRental({ ...vehicle, dailyRateCents: agreedRate }, search);
  const driverError = checkDriverEligibility(client, search, vehicle);
  // The delivery is on top of the rental, never discounted (createBooking adds it the same way).
  const total = quote.totalCents + (delivery?.delivery?.feeCents ?? 0);
  const rows = [
    { term: tb("vehicle"), value: `${vehicle.brand} ${vehicle.model} (${vehicle.plate})` },
    {
      term: t("period"),
      value: format.dateTimeRange(search.start, search.end, DATE_TIME_FORMAT),
    },
    { term: tb("daysBilled"), value: tb("days", { days: quote.days }) },
    {
      term: tb("dailyRate"),
      value: partner
        ? t("savRate", {
            price: formatCents(format, partner.dailyRateCents),
            partner: partner.companyName,
          })
        : negotiatedRateCents === null
          ? formatCents(format, vehicle.dailyRateCents)
          : t("negotiatedRate", {
              price: formatCents(format, negotiatedRateCents),
              usual: formatCents(format, vehicle.dailyRateCents),
            }),
    },
    ...(quote.discount
      ? [
          {
            term: tb("discount", { percent: quote.discount.percent }),
            value: formatCents(format, -quote.discount.amountCents),
          },
        ]
      : []),
    ...(delivery?.delivery
      ? [
          {
            term: t("delivery.row"),
            value: formatCents(format, delivery.delivery.feeCents),
          },
        ]
      : []),
    {
      term: tb("deposit"),
      value: partner
        ? t("savNoDeposit")
        : formatCents(format, driverDepositCents(vehicle, client, search.start)),
    },
  ];
  const number = (name: string, label: string) => (
    <label className="block">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      <input
        name={name}
        required
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={7}
        className={INPUT}
      />
    </label>
  );
  const fuel = (name: string, label: string) => (
    <label className="block">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      <select name={name} required defaultValue="" className={INPUT}>
        <option value="" disabled />
        {[8, 7, 6, 5, 4, 3, 2, 1, 0].map((n) => (
          <option key={n} value={n}>
            {t("fuelEighths", { n })}
          </option>
        ))}
      </select>
    </label>
  );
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
          <dd className="text-3xl tracking-tight tabular-nums">{formatCents(format, total)}</dd>
        </div>
      </dl>
      {delivery && delivery.checks.length > 0 && (
        <ul className="space-y-1 text-sm">
          {delivery.checks.map((c) => (
            <li key={c.place} className={c.km === null ? "text-danger" : "text-muted"}>
              {c.km === null
                ? t("delivery.unverified", { place: c.place })
                : t("delivery.distance", {
                    place: c.place,
                    km: format.number(Math.round(c.km * 10) / 10),
                  })}
            </li>
          ))}
        </ul>
      )}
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
          expectedTotalCents={total}
          labels={{
            submit: paperStage ? t("submitPaper") : t("submit"),
            submitting: tb("submitting"),
          }}
          errors={
            Object.fromEntries(BOOKING_FORM_ERRORS.map((k) => [k, errorText(k)])) as Record<
              BookingFormError,
              string
            >
          }
        >
          {paperStage && (
            <fieldset className="bg-surface rounded-card space-y-4 p-4">
              <legend className="font-semibold">{t("paperTitle")}</legend>
              <p className="text-sm">
                {paperStage === "finished" ? t("paperNoteFinished") : t("paperNoteOngoing")}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {number(PAPER_FIELDS.pickupKm, t("pickupKm"))}
                {fuel(PAPER_FIELDS.pickupFuel, t("pickupFuel"))}
                {paperStage === "finished" && (
                  <>
                    {number(PAPER_FIELDS.returnKm, t("returnKm"))}
                    {fuel(PAPER_FIELDS.returnFuel, t("returnFuel"))}
                  </>
                )}
              </div>
            </fieldset>
          )}
          {partner && (
            <label className="block">
              <span className={`${LABEL} text-muted mb-1 block`}>{t("orderNumber")}</span>
              <input
                name={ORDER_NUMBER_FIELD}
                required
                maxLength={MAX_ORDER_NUMBER_LENGTH}
                autoComplete="off"
                aria-describedby="order-hint"
                className={`${INPUT} max-w-xs`}
              />
              <span id="order-hint" className="text-muted mt-1 block text-xs">
                {t("orderNumberHint", { partner: partner.companyName })}
              </span>
            </label>
          )}
          {negotiatedRateCents !== null && !partner && (
            <label className="block">
              <span className={`${LABEL} text-muted mb-1 block`}>{t("rateNote")}</span>
              <textarea
                name={RATE_NOTE_FIELD}
                required
                rows={2}
                maxLength={MAX_RATE_NOTE_LENGTH}
                aria-describedby="rate-note-hint"
                className={INPUT}
              />
              <span id="rate-note-hint" className="text-muted mt-1 block text-xs">
                {t("rateNoteHint")}
              </span>
            </label>
          )}
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              name={TERMS_FIELD}
              value={terms.version}
              required
              className="accent-link mt-0.5 size-6 shrink-0"
            />
            <span>{t("termsAccepted", { version: terms.version })}</span>
          </label>
        </BookingForm>
      )}
      <p className="text-muted text-sm">{paperStage ? t("afterPaper") : t("afterSubmit")}</p>
    </div>
  );
}
