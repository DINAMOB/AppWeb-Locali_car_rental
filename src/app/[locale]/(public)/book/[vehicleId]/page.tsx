import { AgencyLocation } from "@/components/agency-location";
import { VehicleImage } from "@/components/vehicle-image";
import { SaveOnlineDraft } from "@/components/online-draft";
import { FIRST_NAME_FIELD, LAST_NAME_FIELD } from "@/lib/person-name";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getLocale, getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { BookingForm } from "@/components/booking-form";
import { DriverFields } from "@/components/driver-form";
import { Field } from "@/components/field";
import { legalTags } from "@/components/legal-page";
import { Loading } from "@/components/loading";
import { ResendVerification } from "@/components/resend-verification";
import { BookingExtrasFields } from "@/components/booking-extras-fields";
import { TermsCheckbox } from "@/components/terms-checkbox";
import {
  ACTION_LINK,
  BUTTON_PILL,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  FIELD_CONTROL,
  INFO_TERM,
  INFO_VALUE,
  LABEL,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { periodQuery } from "@/lib/booking-link";
import { POLICY_VALUES } from "@/lib/contract";
import { DRIVER_ERROR_FIELDS } from "@/lib/driver-form";
import { TERMS_FIELD } from "@/lib/terms";
import { formatDateTime } from "@/lib/date-format";
import { normalizeDiscountCode } from "@/lib/discount";
import {
  checkDriverEligibility,
  driverDepositCents,
  driverLimits,
  missingProfileParts,
} from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { needsNightApproval } from "@/lib/night-hours";
import { onlinePeriodError } from "@/lib/online-booking-limits";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { OPTION_FIELD, readOptionIds } from "@/lib/rental-options";
import { quoteRental } from "@/lib/rental-quote";
import { parseRentalSearch } from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { getCurrentTerms, getLegalInfo } from "@/server/legal-documents";
import { getDriverProfile, GUEST_CONFIRMATION_MINUTES } from "@/server/bookings";
import { allowAttempt, clientIp, isRateLimited } from "@/server/rate-limit";
import { listVehicleDiscounts } from "@/server/discounts";
import { listVehicleOptions } from "@/server/rental-options";
import { OptionsPicker } from "@/components/options-picker";
import { getActiveVehicle, isVehicleFree } from "@/server/vehicles";
import { createBookingAction, createGuestBookingAction, type BookingFormError } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Booking");
  return { title: t("title") };
}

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
  "invalidExtras",
  "vehicleNotFound",
  "invalidDates",
  "startInPast",
  "startTooSoon",
  "unavailable",
  "priceChanged",
  "tooManyPending",
  "tooManyUpcoming",
  "tooLong",
  "tooFarAhead",
  "tooManyOrders",
  "emailNotVerified",
  "profileIncomplete",
  "tooYoung",
  "licenseTooRecent",
  "licenseExpired",
] as const satisfies readonly BookingFormError[];

/** A visitor's form also checks their contact and driver fields. */
const GUEST_FORM_ERRORS = [
  ...BOOKING_FORM_ERRORS,
  "invalidContact",
  "emailTaken",
  "signInToBook",
  "accountBeingDeleted",
  "invalidPhone",
  "invalidBirthDate",
  "invalidAddress",
  "invalidPostalCode",
  "invalidCity",
  "invalidCountry",
  "invalidLicenseNumber",
  "invalidIssueDate",
  "invalidExpiryDate",
  "tooManyAttempts",
] as const satisfies readonly BookingFormError[];

/** The field behind each error of the visitor's form, brought back in red (lib/form-errors.ts). */
const GUEST_ERROR_FIELDS: Partial<Record<BookingFormError, string>> = {
  ...DRIVER_ERROR_FIELDS,
  invalidContact: "email",
  emailTaken: "email",
  signInToBook: "email",
  accountBeingDeleted: "email",
  invalidExtras: "flightNumber",
  termsRequired: TERMS_FIELD,
};

/**
 * Promo codes that did not apply, per connection and hour, before codes are no longer checked:
 * the page tells whether a code exists, a robot must not try them all (audit 2026-12-16). Far
 * above what a customer types; a code that applies is never counted.
 */
const PROMO_MISSES_PER_IP = 20;
const HOUR_MS = 60 * 60_000;

/** Figures the online-limit messages quote (Booking.errors.tooLong, tooFarAhead, tooManyUpcoming). */
const onlineLimitParams = {
  max: RENTAL_POLICY.maxUpcomingOnlineBookings,
  days: RENTAL_POLICY.maxOnlineRentalDays,
  months: RENTAL_POLICY.onlineHorizonMonths,
};

/**
 * Pre-contract summary (code de la consommation, L111-1 and L221-5), then the order. Shown
 * before any commitment: price all taxes included, deposit, insurance excess, payment,
 * cancellation, the absence of a withdrawal right (L221-28 12°), the seller and the mediator. The order button names the obligation to pay
 * (L221-14).
 */
async function PreBooking({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ vehicleId }, query, locale] = await Promise.all([params, searchParams, getLocale()]);
  // A promo code typed below (GET form): it rides along with the dates, up to the order.
  const typedCode = typeof query.code === "string" ? query.code.trim().slice(0, 30) : "";
  // A customer may try codes freely (owner request, 2026-12-04); only a connection that keeps
  // missing is stopped (PROMO_MISSES_PER_IP): its codes are no longer checked for an hour.
  // Without an address to trust ("unknown": no proxy configured) every visitor would share one
  // counter, and 20 misses would block the codes of the whole site: no limit then.
  const ip = clientIp(await headers());
  const missKey = ip === "unknown" ? null : `promo-miss:ip:${ip}`;
  const codeBlocked =
    !!typedCode && !!missKey && isRateLimited(missKey, PROMO_MISSES_PER_IP, HOUR_MS);
  const code = codeBlocked ? null : normalizeDiscountCode(typedCode);
  const period = periodQuery(query);
  const order = code ? { ...period, code } : period;
  // Options ticked in the summary (D47): repeated "option" in the address, like the code.
  const optionIds = readOptionIds(query[OPTION_FIELD]);
  const orderParams = new URLSearchParams(order);
  for (const id of optionIds) orderParams.append(OPTION_FIELD, id);
  const qs = orderParams.toString();
  const here = `/${locale}/book/${encodeURIComponent(vehicleId)}${qs ? `?${qs}` : ""}`;
  // Signed out: the same summary, with a form to book without an account (or sign in, back
  // here with the same dates).
  const user = (await getSession())?.user ?? null;

  await connection(); // request-time work: "now" below must not be frozen at prerender
  const search = parseRentalSearch(query, new Date());
  const [t, ts, format, vehicle, { Driver, Account, Common }, terms, seller] = await Promise.all([
    getTranslations("Booking"),
    getTranslations("Search"),
    getFormatter(),
    getActiveVehicle(vehicleId),
    getMessages(),
    getCurrentTerms(),
    getLegalInfo(),
  ]);
  if (!vehicle) notFound();
  const vehicleHref = { pathname: `/cars/${vehicle.id}`, query: period };

  const header = (
    <header className="space-y-4">
      <Link href={vehicleHref} className={ACTION_LINK}>
        <span aria-hidden="true">←</span>
        {t("back")}
      </Link>
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("title")}</h1>
    </header>
  );

  // Online limits (preparation time, length, how far ahead): said now, not after the whole form.
  const limit = search.kind === "valid" ? onlinePeriodError(search, new Date()) : null;
  if (search.kind !== "valid" || limit) {
    return (
      <article className="max-w-2xl space-y-6">
        {header}
        <p
          role="alert"
          className={`bg-surface rounded-card border-l-4 px-4 py-3 ${search.kind === "invalid" || limit ? "border-danger text-danger" : "border-accent"}`}
        >
          {search.kind === "invalid"
            ? ts(`errors.${search.error}`)
            : limit
              ? t(`errors.${limit}`, onlineLimitParams)
              : t("chooseDates")}
        </p>
        <p>
          {/* The vehicle page has the date picker. */}
          <Link href={{ pathname: `/cars/${vehicleId}`, query: period }} className={BUTTON_PRIMARY}>
            {t("chooseDatesLink")}
          </Link>
        </p>
      </article>
    );
  }

  // Taken meanwhile (old link, back button): say so before the customer fills the form. Only a
  // hint: the order itself is still decided by the database (Booking_no_overlap).
  if (!(await isVehicleFree(vehicle.id, search, undefined, { readOnly: true }))) {
    return (
      <article className="max-w-2xl space-y-6">
        {header}
        <p
          role="alert"
          className="bg-surface rounded-card border-danger text-danger border-l-4 px-4 py-3"
        >
          {t("errors.unavailable")}
        </p>
        <p>
          <Link href={{ pathname: "/cars", query: period }} className={BUTTON_PRIMARY}>
            {t("seeFreeCars")}
          </Link>
        </p>
      </article>
    );
  }

  const discounts = await listVehicleDiscounts(vehicle, user?.id ?? null, new Date(), code);
  // Accepted: a discount of this code exists for this car. Applied: it is the one priced (the
  // best one wins, never cumulated: another offer may beat the code).
  const codeKnown = !!code && discounts.some((d) => d.code === code);
  const offered = await listVehicleOptions(vehicle.id);
  const chosen = offered.filter((o) => optionIds.includes(o.id));
  const quote = quoteRental(vehicle, search, discounts, chosen);
  const codeApplied =
    codeKnown &&
    !!quote.discount &&
    discounts.find((d) => d.id === quote.discount?.id)?.code === code;
  // A code typed that does not apply (unknown, out of its conditions or beaten) is a miss,
  // counted once per code: showing the page again (reload, prefetch) does not count it again.
  if (code && !codeApplied && missKey && allowAttempt(`${missKey}:${code}`, 1, HOUR_MS)) {
    allowAttempt(missKey, PROMO_MISSES_PER_IP, HOUR_MS);
  }
  const driver = user && (await getDriverProfile(user.id));
  const driverError = driver && checkDriverEligibility(driver, search, vehicle);
  // A visitor sees the usual deposit; a young driver's is decided when the booking is made.
  const depositCents = driver
    ? driverDepositCents(vehicle, driver, search.start)
    : vehicle.depositCents;
  const date = (d: Date) => formatDateTime(format, d);
  const errorParams = {
    ...driverLimits(vehicle),
    ...onlineLimitParams,
    minutes: GUEST_CONFIRMATION_MINUTES,
  };
  const tdrv = await getTranslations("Driver");
  const errorText = (key: BookingFormError) => t(`errors.${key}`, errorParams);

  const rows = [
    { term: t("vehicle"), value: `${vehicle.brand} ${vehicle.model}` },
    { term: t("pickup"), value: date(search.start) },
    { term: t("return"), value: date(search.end), note: t("timeZone") },
    { term: t("daysBilled"), value: t("days", { days: search.days }), note: t("daysRule") },
    // The customer sees one price, never "car + option" (porteur, 11/12/2026): the per-day options
    // ticked are folded into the daily rate, the flat ones into the total. The contract and the
    // invoice still itemise them (D47, D54).
    {
      term: t("dailyRate"),
      value: formatCents(
        format,
        vehicle.dailyRateCents +
          quote.options
            .filter((o) => o.unit === "DAY")
            .reduce((sum, o) => sum + o.dailyRateCents, 0),
      ),
    },
    ...(quote.discount
      ? [
          {
            term: t("discount", { percent: quote.discount.percent }),
            value: formatCents(format, -quote.discount.amountCents),
          },
        ]
      : []),
    // Options (D47, D54): named, their price already in the rate and the total above.
    ...(quote.options.length > 0
      ? [
          {
            term: t("options.included"),
            value: format.list(quote.options.map((o) => o.name)),
          },
        ]
      : []),
  ];

  const total = formatCents(format, quote.totalCents);

  return (
    <article className="space-y-8 md:space-y-10">
      {/* Remembered in this browser as the booking to finish (D56), until it is ordered. */}
      <SaveOnlineDraft
        draft={{
          path: `/book/${vehicle.id}${qs ? `?${qs}` : ""}`,
          vehicle: `${vehicle.brand} ${vehicle.model}`,
          start: search.start.toISOString(),
          end: search.end.toISOString(),
        }}
      />
      <div className="max-w-2xl space-y-3">
        {header}
        <p className="text-muted">{t("intro")}</p>
        {/* Night pick-up or return (D62): said before the order, staff accepts it first. */}
        {needsNightApproval(search) && (
          <p role="status" className="border-accent bg-surface rounded-card border-l-4 px-4 py-3">
            {t("nightNote", {
              from: RENTAL_POLICY.nightStartHour,
              to: RENTAL_POLICY.nightEndHour,
            })}
          </p>
        )}
      </div>

      {/* Laptop: what is being bought on the right, in view while the left column (conditions,
          driver, order) scrolls. Phone: the recap comes first, then the steps in order, the
          order button last; the total stays in a bar at the foot of the screen. */}
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-14">
        <section
          aria-labelledby="summary"
          className="bg-surface rounded-panel space-y-5 p-5 sm:p-7 lg:sticky lg:top-20 lg:order-last"
        >
          <h2 id="summary" className={SECTION_TITLE}>
            {t("summary")}
          </h2>
          <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-4 sm:grid-cols-1">
            <VehicleImage src={vehicle.imageUrl} sizes="(min-width: 640px) 25rem, 30vw" />
            <p className="font-display text-3xl sm:text-4xl">
              {vehicle.brand} {vehicle.model}
            </p>
          </div>
          <dl className="border-t">
            {rows.map((r) => (
              // Label left, value right on one row even at 320 px; a note stays under its value.
              <div key={r.term} className="grid grid-cols-[auto_1fr] gap-x-5 border-b py-3">
                <dt className={INFO_TERM}>{r.term}</dt>
                <dd className={`${INFO_VALUE} text-right`}>
                  {r.value}
                  {r.note && (
                    <span className="text-muted block text-xs font-normal text-balance">
                      {r.note}
                    </span>
                  )}
                </dd>
              </div>
            ))}
            <div className="flex flex-wrap items-baseline justify-between gap-x-5 py-4">
              <dt className={LABEL}>{t("total")}</dt>
              <dd className="font-display text-5xl tabular-nums">{total}</dd>
            </div>
          </dl>
          <p className="text-muted text-sm">{t("totalNote")}</p>
          {offered.length > 0 && (
            <form method="get" className="border-t pt-5">
              {Object.entries(order).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <OptionsPicker
                legend={t("options.legend")}
                options={offered.map((o) => ({
                  id: o.id,
                  name: o.name,
                  description: o.description,
                  // The total the rental would come to with this option, never its own price.
                  price: t("options.totalWith", {
                    amount: formatCents(
                      format,
                      quoteRental(vehicle, search, discounts, [
                        ...chosen.filter((c) => c.id !== o.id),
                        o,
                      ]).totalCents,
                    ),
                  }),
                }))}
                chosen={chosen.map((o) => o.id)}
                submitLabel={t("options.apply")}
              />
            </form>
          )}
          <form method="get" className="space-y-2 border-t pt-5">
            {Object.entries(period).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            {chosen.map((o) => (
              <input key={o.id} type="hidden" name={OPTION_FIELD} value={o.id} />
            ))}
            <div className="flex items-stretch gap-2">
              <Field label={t("promo.label")} className="flex-1">
                <input
                  id="promo-code"
                  name="code"
                  defaultValue={typedCode}
                  maxLength={30}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className={`${FIELD_CONTROL} font-mono uppercase`}
                />
              </Field>
              <button type="submit" className={BUTTON_SECONDARY}>
                {t("promo.apply")}
              </button>
            </div>
            {typedCode && (
              <p
                role={codeKnown ? "status" : "alert"}
                className={codeKnown ? "text-sm" : "text-danger text-sm"}
              >
                {codeBlocked
                  ? t("promo.tooManyTries")
                  : !codeKnown
                    ? t("promo.invalid")
                    : codeApplied
                      ? t("promo.applied")
                      : // Another offer wins, or the code's own conditions (length, days) are not met.
                        t(quote.discount ? "promo.notBest" : "promo.notEligible")}
              </p>
            )}
          </form>
          {/* Phone: the conditions come next and are long; the form is one tap away. They stay
              shown in full (pre-contract information), only skipping them is offered. */}
          <p className="lg:hidden">
            <a href="#driver" className={ACTION_LINK}>
              {t("toDriverForm")}
              <span aria-hidden="true">↓</span>
            </a>
          </p>
        </section>

        <div className="min-w-0 space-y-10">
          <section aria-labelledby="conditions" className="space-y-5">
            <StepTitle step={1} id="conditions">
              {t("conditions")}
            </StepTitle>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-card border p-4">
                <dt className="font-semibold">
                  {t("deposit")} · {formatCents(format, depositCents)}
                </dt>
                <dd className="text-muted mt-1">{t("depositNote")}</dd>
              </div>
              {vehicle.insuranceExcessCents !== null && (
                <div className="rounded-card border p-4">
                  <dt className="font-semibold">
                    {t("excess")} · {formatCents(format, vehicle.insuranceExcessCents)}
                  </dt>
                  <dd className="text-muted mt-1">{t("excessNote")}</dd>
                </div>
              )}
              <div className="rounded-card border p-4">
                <dt className="font-semibold">{t("payment")}</dt>
                <dd className="text-muted mt-1">{t("paymentNote")}</dd>
              </div>
              <div className="rounded-card border p-4">
                <dt className="font-semibold">{t("cancellation")}</dt>
                <dd className="text-muted mt-1">
                  {t.rich("cancellationNote", { ...legalTags, ...POLICY_VALUES })}
                </dd>
              </div>
            </dl>
            <p className="border-accent bg-surface rounded-card border-l-4 px-4 py-3 text-sm">
              {t("noWithdrawal")}
            </p>
            {/* The seller (L221-5): who the customer contracts with, and the mediator. */}
            <div className="space-y-1 border-t pt-4 text-sm">
              <p>
                <span className="font-semibold">{t("seller")}</span>{" "}
                {[seller.companyName, seller.phone].filter(Boolean).join(" · ")}
              </p>
              {seller.mediatorName && (
                <p className="text-muted">
                  {t("mediator", {
                    mediator: [seller.mediatorName, seller.mediatorWebsite]
                      .filter(Boolean)
                      .join(" · "),
                  })}
                </p>
              )}
              <p>
                <Link href="/legal" className="text-link inline-block py-1 underline">
                  {t("legalNotice")}
                </Link>
              </p>
            </div>
            <AgencyLocation variant="compact" />
          </section>

          <section aria-labelledby="driver" className="space-y-5 border-t pt-8">
            <StepTitle step={2} id="driver">
              {t("driver")}
            </StepTitle>
            {!user ? (
              <div className="space-y-5">
                <div className="bg-surface rounded-card space-y-2 p-4">
                  <h3 className={SUBSECTION_TITLE}>{t("guest.title")}</h3>
                  <p className="text-sm">
                    {t("guest.haveAccount")}{" "}
                    <Link
                      href={{ pathname: "/sign-in", query: { next: here } }}
                      className="text-link font-medium underline"
                    >
                      {t("guest.signIn")}
                    </Link>
                    {" · "}
                    <Link href="/help" className="text-link underline">
                      {t("guest.help")}
                    </Link>
                  </p>
                </div>
                <BookingForm
                  action={createGuestBookingAction.bind(null, vehicle.id, locale)}
                  period={order}
                  optionIds={chosen.map((o) => o.id)}
                  expectedTotalCents={quote.totalCents}
                  labels={{ submit: t("submit"), submitting: t("submitting") }}
                  errors={Object.fromEntries(GUEST_FORM_ERRORS.map((k) => [k, errorText(k)]))}
                  errorFields={GUEST_ERROR_FIELDS}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t("guest.firstName")}>
                      <input
                        name={FIRST_NAME_FIELD}
                        required
                        maxLength={50}
                        autoComplete="given-name"
                        className={FIELD_CONTROL}
                      />
                    </Field>
                    <Field label={t("guest.lastName")}>
                      <input
                        name={LAST_NAME_FIELD}
                        required
                        maxLength={50}
                        autoComplete="family-name"
                        className={FIELD_CONTROL}
                      />
                    </Field>
                    <Field label={t("guest.email")} hint={t("guest.emailHint")}>
                      <input
                        name="email"
                        type="email"
                        required
                        maxLength={200}
                        autoComplete="email"
                        className={FIELD_CONTROL}
                      />
                    </Field>
                  </div>
                  {/* The root layout sends no "Driver" texts: the fields are the only client part. */}
                  <NextIntlClientProvider messages={{ Driver, Common }}>
                    <DriverFields values={{}} />
                  </NextIntlClientProvider>
                  <p className="text-muted text-sm">
                    {t("guest.youngDriverNote", {
                      age: RENTAL_POLICY.minDriverAge,
                      years: RENTAL_POLICY.minLicenseYears,
                    })}
                  </p>
                  <BookingExtrasFields />
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      name="createAccount"
                      className="accent-link mt-0.5 size-6 shrink-0"
                    />
                    <span>
                      <span className="font-medium">{t("guest.createAccount")}</span>
                    </span>
                  </label>
                  <TermsCheckbox version={terms.version} />
                  <p className="border-accent border-l-4 pl-4 text-sm">{t("guest.confirmNote")}</p>
                </BookingForm>
              </div>
            ) : !user.emailVerified ? (
              <div className="space-y-3">
                <p role="alert" className="text-danger">
                  {errorText("emailNotVerified")}
                </p>
                {/* Only the button's texts go to the browser. */}
                <NextIntlClientProvider
                  messages={{
                    Account: {
                      verificationSent: Account.verificationSent,
                      resendVerification: Account.resendVerification,
                      verificationFailed: Account.verificationFailed,
                    },
                  }}
                >
                  <ResendVerification email={user.email} />
                </NextIntlClientProvider>
              </div>
            ) : driverError ? (
              <div className="space-y-3">
                <p role="alert" className="text-danger">
                  {errorText(driverError)}
                  {driverError === "profileIncomplete" && driver && (
                    <span className="block font-medium">
                      {tdrv("missing", {
                        parts: format.list(
                          missingProfileParts(driver).map((p) => tdrv(`parts.${p}`)),
                        ),
                      })}
                    </span>
                  )}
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
                <p className="border-accent bg-surface rounded-card border-l-4 px-4 py-3 text-sm">
                  {t("driverOk")}
                </p>
                <BookingForm
                  action={createBookingAction.bind(null, vehicle.id, locale)}
                  period={order}
                  optionIds={chosen.map((o) => o.id)}
                  expectedTotalCents={quote.totalCents}
                  labels={{ submit: t("submit"), submitting: t("submitting") }}
                  errors={
                    Object.fromEntries(BOOKING_FORM_ERRORS.map((k) => [k, errorText(k)])) as Record<
                      BookingFormError,
                      string
                    >
                  }
                >
                  <BookingExtrasFields />
                  <TermsCheckbox version={terms.version} />
                </BookingForm>
                <p className="text-muted text-sm">{t("afterSubmit")}</p>
              </>
            )}
          </section>
        </div>
      </div>

      {/* Phones and tablets: the total stays at the foot of the screen (above the tab bar on
          phones), with a shortcut to the driver step; room is kept under the page's last line. */}
      <div aria-hidden="true" className="h-16 lg:hidden" />
      <div className="bg-background shadow-raised fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-4 border-t px-4 py-2.5 md:bottom-0 md:px-8 lg:hidden print:hidden">
        <p className="min-w-0">
          <span className={`${LABEL} text-muted block`}>{t("total")}</span>
          <span className="font-display block text-3xl tabular-nums">{total}</span>
        </p>
        <a href="#driver" className={`${BUTTON_PILL} shrink-0`}>
          {t("toDriverForm")}
          <span aria-hidden="true">↓</span>
        </a>
      </div>
    </article>
  );
}

/** A step of the booking page: its number in a slanted badge (the list order is in the text). */
function StepTitle({ step, id, children }: { step: number; id: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <span
        aria-hidden="true"
        className="badge-slant font-display text-link inline-block shrink-0 px-3 py-1 text-2xl"
      >
        {String(step).padStart(2, "0")}
      </span>
      <h2 id={id} className={`${SECTION_TITLE} scroll-mt-24`}>
        {children}
      </h2>
    </div>
  );
}
