import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { FIRST_NAME_FIELD, LAST_NAME_FIELD } from "@/lib/person-name";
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
  FIELD_CONTROL,
  DISCLOSURE,
  FIELD_PICKER,
  INFO_TERM,
  INFO_VALUE,
  LABEL,
  PAGE_TITLE,
  SECTION_TITLE,
  SUBSECTION_TITLE,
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
import { PHONE_PATTERN } from "@/lib/driver-form";
import { resolveDelivery } from "@/server/delivery";
import { PARTNER_PARAM } from "@/lib/service-partner";
import { OrderScanFields } from "@/components/admin/order-scan-fields";
import { getServicePartner } from "@/server/service-partner";
import { hasRealEmail } from "@/lib/client-email";
import { formatDateTimeRange } from "@/lib/date-format";
import {
  calendarDay,
  checkDriverEligibility,
  driverDepositCents,
  isProfileComplete,
} from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { checkPaperPeriod, PAPER_FIELDS, PAPER_PARAM, type PaperStage } from "@/lib/paper-booking";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { OPTION_FIELD, readOptionIds } from "@/lib/rental-options";
import { quoteRental } from "@/lib/rental-quote";
import {
  DEFAULT_PICKUP_TIME,
  DEFAULT_RETURN_TIME,
  parseOpenStart,
  parseRentalSearch,
  TIME_SLOTS,
} from "@/lib/rental-search";
import { TERMS_FIELD } from "@/lib/terms";
import { getCurrentTerms } from "@/server/legal-documents";
import { findClientByEmail, findClients, getClient } from "@/server/agency-clients";
import { requireAdmin } from "@/server/auth";
import { listVehicleDiscounts } from "@/server/discounts";
import { listVehicleOptions, type OfferedOption } from "@/server/rental-options";
import {
  getActiveVehicle,
  isVehicleFree,
  listAvailableVehicles,
  listBookableVehicles,
} from "@/server/vehicles";
import type { BookingFormError } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { createAgencyBookingAction, createClientAction, saveClientDriverAction } from "./actions";
import { DateField } from "@/components/date-field";
import { OpenEndToggle } from "@/components/admin/open-end-toggle";
import { ClearFormButton } from "@/components/admin/clear-form-button";
import { AddressField } from "@/components/address-field";
import { Field } from "@/components/field";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("newBooking") };
}

type Props = PageProps<"/[locale]/admin/bookings/new">;
type Client = NonNullable<Awaited<ReturnType<typeof getClient>>>;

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
  number,
  title,
  active,
  nav,
  children,
}: {
  /** Place of the step, in a round badge before its title. */
  number: StepNumber;
  title: string;
  active: boolean;
  nav: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={`bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-6 ${active ? "" : "max-sm:hidden"}`}
    >
      <h2 className={`${SECTION_TITLE} flex items-center gap-3`}>
        <span
          aria-hidden="true"
          className="bg-selected text-selected-foreground grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums"
        >
          {number}
        </span>
        {title}
      </h2>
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
  const [t, tb, tc, tcommon, format, locale, { Driver, Common }, allVehicles, found, matches] =
    await Promise.all([
      getTranslations("AgencyBooking"),
      getTranslations("Booking"),
      getTranslations("Cars"),
      getTranslations("Common"),
      getFormatter(),
      getLocale(),
      getMessages(),
      paperVehicles(paper),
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
  // Courtesy car with no return date typed: open-ended until its reception (meeting 2026-12-04).
  const openEnded = sav && !!first(query.start) && !first(query.end);
  const search = client
    ? openEnded
      ? parseOpenStart(query, now)
      : parseRentalSearch(query, paper ? new Date(0) : now)
    : null;
  const paperPeriod =
    paper && search?.kind === "valid" ? checkPaperPeriod(search.start, search.end, now) : null;
  // Only the cars that can be booked (owner request): free on the dates once typed, fit to go
  // out before. A paper rental (in the past) lists the whole fleet: today's state says nothing
  // about it, isVehicleFree checks its period.
  const vehicles =
    allVehicles ??
    (await listBookableVehicles(
      search?.kind === "valid"
        ? { start: search.start, end: search.end }
        : search?.kind === "open"
          ? { start: search.start, end: null }
          : null,
    ));
  const vehicle = client && vehicleId ? await getActiveVehicle(vehicleId) : null;
  // Options of the car (D47), never on a courtesy car. Ids of another car (changed meanwhile)
  // are simply left out: only what this car offers is ticked and priced.
  const offeredOptions = vehicle && !sav ? await listVehicleOptions(vehicle.id) : [];
  const optionIds = readOptionIds(query[OPTION_FIELD]);
  const chosenOptions = offeredOptions.filter((o) => optionIds.includes(o.id));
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
    (search?.kind === "valid" || search?.kind === "open") &&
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
      labels={{ previous: tcommon("stepPrevious"), next: tcommon("stepNext") }}
    />
  );

  const timeSelect = (name: string, fallback: string, side: string) => (
    <Field label={t("time")}>
      <select
        name={name}
        defaultValue={first(query[name]) ?? fallback}
        aria-label={`${side}, ${t("time")}`}
        className={FIELD_CONTROL}
      >
        {TIME_SLOTS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <article className="max-w-3xl space-y-4 md:space-y-6">
      <header className="space-y-3">
        <Link href="/admin/bookings" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </Link>
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
      </header>

      <Step number={1} title={t("clientStep")} active={shown === 1} nav={nav(1)}>
        <h3 className={SUBSECTION_TITLE}>{t("searchClient")}</h3>
        <form
          action={action}
          method="get"
          data-tour="client-search"
          className="flex flex-wrap items-end gap-3"
        >
          <Field label={t("email")} className="min-w-64 flex-1 sm:max-w-md">
            <input
              type="search"
              name="q"
              required
              minLength={2}
              defaultValue={client ? "" : q}
              autoComplete="off"
              aria-describedby="client-search-hint"
              className={FIELD_CONTROL}
            />
          </Field>
          <button type="submit" className={BUTTON_PRIMARY}>
            {t("search")}
          </button>
          <p id="client-search-hint" className="text-muted w-full text-sm">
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
            <ul className="rounded-card divide-y overflow-hidden border">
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
            <h3 className={SUBSECTION_TITLE}>{t("newClient")}</h3>
            <input type="hidden" name="q" value={q} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("firstName")}>
                <input
                  name={FIRST_NAME_FIELD}
                  required
                  maxLength={50}
                  autoComplete="off"
                  className={FIELD_CONTROL}
                />
              </Field>
              {/* The name searched for, when nothing was found: usually the last name. */}
              <Field label={t("lastName")}>
                <input
                  name={LAST_NAME_FIELD}
                  required
                  maxLength={50}
                  autoComplete="off"
                  defaultValue={byEmail || matches.length > 0 ? "" : q}
                  className={FIELD_CONTROL}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("emailOptional")}>
                <input
                  type="email"
                  name="email"
                  defaultValue={byEmail ? q : ""}
                  autoComplete="off"
                  className={FIELD_CONTROL}
                />
              </Field>
              <Field label={t("phoneOptional")}>
                <input
                  type="tel"
                  name="phone"
                  maxLength={30}
                  pattern={PHONE_PATTERN}
                  className={FIELD_CONTROL}
                />
              </Field>
            </div>
            <p className="text-muted text-sm">{t("noAccountNote")}</p>
            <p className="text-muted text-sm">{t("noEmailNote")}</p>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className={BUTTON_PRIMARY}>
                {t("createClient")}
              </button>
              {/* Starts again from an empty form (typed fields, search and its results). */}
              <ClearFormButton href="/admin/bookings/new" className={BUTTON_SECONDARY}>
                {t("clearClient")}
              </ClearFormButton>
            </div>
          </form>
        )}

        {client && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="font-medium">
                {client.name} · {hasRealEmail(client.email) ? client.email : t("noEmail")}
              </p>
              {/* Wrong customer picked: back to the empty search, nothing is saved yet. */}
              <Link href="/admin/bookings/new" className={BUTTON_SECONDARY}>
                {t("changeClient")}
              </Link>
            </div>
            {/* Open when something is missing: no booking is possible until it is filled in. */}
            <details open={!isProfileComplete(client)} className="bg-surface rounded-card p-4">
              <summary className={DISCLOSURE}>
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
        <Step number={2} title={t("rentalStep")} active={shown === 2} nav={nav(2)}>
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
            <Field label={t("vehicle")}>
              <select name="vehicle" required defaultValue={vehicleId} className={FIELD_CONTROL}>
                <option value="">{t("chooseVehicle")}</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.brand} {v.model} · {v.plate} · {tc(`category.${v.category}`)} ·{" "}
                    {tc("perDay", { price: formatCents(format, v.dailyRateCents) })}
                  </option>
                ))}
              </select>
            </Field>
            {/* Date and time in two frames each: "Pickup" + "Time", "Return" + "Time". */}
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <legend className="sr-only">{t("pickup")}</legend>
                <Field label={t("pickup")}>
                  <DateField
                    name="start"
                    required
                    aria-label={`${t("pickup")}, ${t("date")}`}
                    defaultValue={first(query.start)}
                    className={FIELD_PICKER}
                  />
                </Field>
                {timeSelect("startTime", DEFAULT_PICKUP_TIME, t("pickup"))}
              </fieldset>
              {/* SAV ticked: the return may stay empty (D42); OpenEndToggle follows the box live. */}
              <fieldset id="end-field" className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <legend className="sr-only">{t("return")}</legend>
                <Field label={t("return")}>
                  <DateField
                    name="end"
                    required={!sav}
                    after="start"
                    aria-label={`${t("return")}, ${t("date")}`}
                    defaultValue={first(query.end)}
                    className={FIELD_PICKER}
                  />
                </Field>
                {timeSelect("endTime", DEFAULT_RETURN_TIME, t("return"))}
                <p id="end-hint" hidden={!sav} className="text-muted col-span-2 text-sm">
                  {t("openEndHint")}
                </p>
              </fieldset>
              <OpenEndToggle
                checkboxName={PARTNER_PARAM}
                fieldId="end-field"
                hintId="end-hint"
                exclusiveWith={PAPER_PARAM}
              />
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
                <Field key={side} label={t(`places.${side}`)}>
                  <AddressField
                    name={PLACE_FIELDS[side]}
                    required={false}
                    fillForm={false}
                    maxLength={MAX_PLACE_LENGTH}
                    defaultValue={first(query[PLACE_FIELDS[side]]) ?? ""}
                    placeholder={AGENCY.address ?? t("places.agency")}
                    className={FIELD_CONTROL}
                  />
                </Field>
              ))}
              <p className="text-muted text-sm sm:col-span-2">{t("places.hint")}</p>
              {places && (
                <Field
                  label={t("delivery.fee")}
                  hint={t("delivery.feeHint")}
                  hintId="delivery-fee-hint"
                  className="max-w-40 sm:col-span-2"
                >
                  <input
                    name={DELIVERY_FEE_FIELD}
                    inputMode="decimal"
                    defaultValue={feeRaw}
                    placeholder={delivery?.ok ? euros(delivery.quotedCents) : ""}
                    aria-describedby="delivery-fee-hint"
                    className={`${FIELD_CONTROL} tabular-nums`}
                  />
                </Field>
              )}
            </fieldset>
            {vehicle && !sav && (
              <Field
                label={t("rate")}
                hint={t("rateHint", { price: formatCents(format, vehicle.dailyRateCents) })}
                hintId="rate-hint"
              >
                <input
                  name={RATE_PARAM}
                  inputMode="decimal"
                  defaultValue={rateRaw}
                  placeholder={euros(vehicle.dailyRateCents)}
                  aria-describedby="rate-hint"
                  className={`${FIELD_CONTROL} tabular-nums`}
                />
              </Field>
            )}
            {offeredOptions.length > 0 && (
              <fieldset className="space-y-2">
                <legend className={`${LABEL} text-muted mb-2`}>{tb("options.legend")}</legend>
                {offeredOptions.map((o) => (
                  <label key={o.id} className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      name={OPTION_FIELD}
                      value={o.id}
                      defaultChecked={chosenOptions.includes(o)}
                      className="accent-link mt-0.5 size-6 shrink-0"
                    />
                    <span>
                      {o.name} ·{" "}
                      {tb("options.price", { amount: formatCents(format, o.dailyRateCents) })}
                      {o.description && (
                        <span className="text-muted block text-sm">{o.description}</span>
                      )}
                    </span>
                  </label>
                ))}
              </fieldset>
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
        (search?.kind === "valid" || search?.kind === "open") &&
        rate?.ok &&
        (!delivery || delivery.ok) &&
        (!sav || partner) &&
        (!paper || (paperPeriod?.ok ?? false)) && (
          <Step number={3} title={t("summaryStep")} active={shown === 3} nav={nav(3)}>
            <AgencySummary
              client={client}
              vehicle={vehicle}
              search={{ start: search.start, end: search.kind === "open" ? null : search.end }}
              negotiatedRateCents={rate.cents}
              partner={partner}
              delivery={delivery?.ok ? delivery : null}
              options={chosenOptions}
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
  options,
  period,
  paperStage,
  locale,
  errorText,
}: {
  /** Options ticked (D47): per day on top of the rental, never discounted. */
  options: OfferedOption[];
  /** Delivery and collection (D38): the fee, and each place with its distance (null: not checked). */
  delivery: {
    delivery: { feeCents: number; km: number | null; unverified: boolean } | null;
    checks: { place: string; km: number | null }[];
  } | null;
  client: Client;
  vehicle: NonNullable<Awaited<ReturnType<typeof getActiveVehicle>>>;
  /** end null: courtesy car lent without an end (SAV), priced at its reception. */
  search: { start: Date; end: Date | null };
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
  const [t, tb, tcommon, format, free, discounts, terms] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getTranslations("Common"),
    getFormatter(),
    isVehicleFree(vehicle.id, search, undefined, { history: paperStage === "finished" }),
    listVehicleDiscounts(vehicle, client.id, new Date()),
    getCurrentTerms(),
  ]);
  // An agreed rate is the deal: no discount on top (createBooking prices it the same way).
  const agreedRate = partner?.dailyRateCents ?? negotiatedRateCents;
  // Open end (SAV): no days yet, the reception prices them (createBooking does the same).
  const dates = search.end ? { start: search.start, end: search.end } : null;
  const quote = !dates
    ? null
    : agreedRate === null
      ? quoteRental(vehicle, dates, discounts, options)
      : quoteRental({ ...vehicle, dailyRateCents: agreedRate }, dates, [], options);
  const driverError = checkDriverEligibility(
    client,
    dates ?? { start: search.start, end: search.start },
    vehicle,
  );
  // The delivery is on top of the rental, never discounted (createBooking adds it the same way).
  const total = (quote?.totalCents ?? 0) + (delivery?.delivery?.feeCents ?? 0);
  const rows = [
    { term: tb("vehicle"), value: `${vehicle.brand} ${vehicle.model} (${vehicle.plate})` },
    {
      term: t("period"),
      value: formatDateTimeRange(format, search.start, search.end ?? tcommon("openEnd")),
    },
    {
      term: tb("daysBilled"),
      value: quote ? tb("days", { days: quote.days }) : t("daysAtReturn"),
    },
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
    ...(quote?.discount
      ? [
          {
            term: tb("discount", { percent: quote.discount.percent }),
            value: formatCents(format, -quote.discount.amountCents),
          },
        ]
      : []),
    ...(quote?.options ?? []).map((o) => ({
      term: o.name,
      value: `${formatCents(format, o.totalCents)} (${tb("options.perDay", {
        days: quote?.days ?? 0,
        amount: formatCents(format, o.dailyRateCents),
      })})`,
    })),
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
    <Field label={label}>
      <input
        name={name}
        required
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={7}
        className={FIELD_CONTROL}
      />
    </Field>
  );
  const fuel = (name: string, label: string) => (
    <Field label={label}>
      <select name={name} required defaultValue="" className={FIELD_CONTROL}>
        <option value="" disabled />
        {[8, 7, 6, 5, 4, 3, 2, 1, 0].map((n) => (
          <option key={n} value={n}>
            {t("fuelEighths", { n })}
          </option>
        ))}
      </select>
    </Field>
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
          optionIds={options.map((o) => o.id)}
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
            <div className="space-y-2">
              <p className="text-sm">{t("orderNumberHint", { partner: partner.companyName })}</p>
              <SavOrderFields />
            </div>
          )}
          {negotiatedRateCents !== null && !partner && (
            <Field label={t("rateNote")} hint={t("rateNoteHint")} hintId="rate-note-hint">
              <textarea
                name={RATE_NOTE_FIELD}
                required
                rows={2}
                maxLength={MAX_RATE_NOTE_LENGTH}
                aria-describedby="rate-note-hint"
                className={FIELD_CONTROL}
              />
            </Field>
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

/** The partner's order form (D40): number and plate typed or read from a photo, or later. */
async function SavOrderFields() {
  const t = await getTranslations("Sav.fields");
  return (
    <OrderScanFields
      labels={{
        orderNumber: t("orderNumber"),
        plate: t("plate"),
        scan: t("scan"),
        reading: t("reading"),
        read: t("read"),
        readFailed: t("readFailed"),
      }}
    />
  );
}

/** Paper rental: the whole active fleet; otherwise null, the bookable cars are read later. */
function paperVehicles(paper: boolean) {
  return paper ? listAvailableVehicles({}) : Promise.resolve(null);
}
