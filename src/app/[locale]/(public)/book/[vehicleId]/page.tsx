import Form from "next/form";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getLocale, getMessages, getTranslations } from "next-intl/server";
import { Fragment, Suspense, type ReactNode } from "react";
import { BookingFlow } from "@/components/booking-flow";
import { Field } from "@/components/field";
import {
  GuestContactFields,
  GuestLicenseFields,
  KeptExtrasFields,
} from "@/components/guest-fields";
import { legalTags } from "@/components/legal-page";
import { LineIcon } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { SaveOnlineDraft } from "@/components/online-draft";
import { OptionsPicker } from "@/components/options-picker";
import { PhoneBar } from "@/components/phone-bar";
import { ResendVerification } from "@/components/resend-verification";
import { TermsCheckbox } from "@/components/terms-checkbox";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL, PHONE_BACK } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { getPathname, Link } from "@/i18n/navigation";
import { AGENCY } from "@/lib/agency";
import { periodQuery } from "@/lib/booking-link";
import { POLICY_VALUES } from "@/lib/contract";
import { discountsForVehicle, normalizeDiscountCode } from "@/lib/discount";
import {
  checkDriverEligibility,
  driverDepositCents,
  driverLimits,
  missingProfileParts,
} from "@/lib/driver";
import { DRIVER_ERROR_FIELDS } from "@/lib/driver-form";
import { formatCents } from "@/lib/money";
import { needsNightApproval } from "@/lib/night-hours";
import { onlinePeriodError } from "@/lib/online-booking-limits";
import { OPTION_FIELD, optionTotalCents, readOptionIds } from "@/lib/rental-options";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { quoteRental } from "@/lib/rental-quote";
import { agencyDayAndTime, parseRentalSearch } from "@/lib/rental-search";
import { TERMS_FIELD } from "@/lib/terms";
import { getSession } from "@/server/auth";
import { getDriverProfile, GUEST_CONFIRMATION_MINUTES } from "@/server/bookings";
import { listActiveDiscounts, listVehicleDiscounts } from "@/server/discounts";
import { getCurrentTerms, getLegalInfo } from "@/server/legal-documents";
import { allowAttempt, clientIp, isRateLimited } from "@/server/rate-limit";
import { listVehicleOptions } from "@/server/rental-options";
import { getActiveVehicle, isVehicleFree, listAvailableVehicles } from "@/server/vehicles";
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
  const [t, ts, format, vehicle, { Driver, Account, Common, Booking }, terms, seller] =
    await Promise.all([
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

  // Before the form can show: the same top bar and title, then what is in the way.
  const frame = (content: ReactNode) => (
    <article>
      <PhoneBar
        title={t("title")}
        backLink={
          <Link href={vehicleHref} aria-label={t("back")} className={PHONE_BACK}>
            <LineIcon name="arrowLeft" />
          </Link>
        }
      />
      <PageHead back={vehicleHref} backLabel={t("back")} title={t("title")} />
      <div className="max-w-3xl space-y-6 max-md:pt-6 md:pt-6">{content}</div>
    </article>
  );

  // Online limits (preparation time, length, how far ahead): said now, not after the whole form.
  const limit = search.kind === "valid" ? onlinePeriodError(search, new Date()) : null;
  if (search.kind !== "valid" || limit) {
    return frame(
      <>
        <p
          role="alert"
          className={`rounded-card flex items-start gap-3 border-2 p-4 font-medium ${search.kind === "invalid" || limit ? "border-danger text-danger" : "border-line"}`}
        >
          <LineIcon name={search.kind === "none" ? "calendar" : "alert"} />
          {search.kind === "invalid"
            ? ts(`errors.${search.error}`)
            : limit
              ? t(`errors.${limit}`, onlineLimitParams)
              : t("chooseDates")}
        </p>
        <p>
          {/* The vehicle page has the date picker. */}
          <Link
            href={{ pathname: `/cars/${vehicleId}`, query: period }}
            className={`${BUTTON_PRIMARY} max-sm:w-full`}
          >
            {t("chooseDatesLink")}
          </Link>
        </p>
      </>,
    );
  }

  // Taken meanwhile (old link, back button, or someone faster): other cars on the same dates.
  const taken = <TakenNotice vehicle={vehicle} search={search} period={period} />;

  // Said before the customer fills the form. Only a hint: the order itself is still decided by
  // the database (Booking_no_overlap).
  if (!(await isVehicleFree(vehicle.id, search, undefined, { readOnly: true }))) {
    return frame(<div role="alert">{taken}</div>);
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
  const errorParams = {
    ...driverLimits(vehicle),
    ...onlineLimitParams,
    minutes: GUEST_CONFIRMATION_MINUTES,
  };
  const tdrv = await getTranslations("Driver");
  const errorText = (key: BookingFormError) => t(`errors.${key}`, errorParams);

  // The customer sees one price, never "car + option" (porteur, 11/12/2026): the per-day options
  // ticked are folded into the daily rate, the flat ones into the total. The contract and the
  // invoice still itemise them (D47, D54).
  const dailyCents =
    vehicle.dailyRateCents +
    quote.options.filter((o) => o.unit === "DAY").reduce((sum, o) => sum + o.dailyRateCents, 0);
  const flatCents = quote.options
    .filter((o) => o.unit !== "DAY")
    .reduce((sum, o) => sum + optionTotalCents(o, search.days), 0);
  const lines: [string, string][] = [
    [
      // With a flat option inside, no daily price would multiply up to the amount.
      flatCents > 0
        ? t("rentalLineFlat", { days: search.days })
        : t("rentalLine", { days: search.days, price: formatCents(format, dailyCents) }),
      formatCents(format, dailyCents * search.days + flatCents),
    ],
    ...(quote.discount
      ? ([
          [
            t("discount", { percent: quote.discount.percent }),
            formatCents(format, -quote.discount.amountCents),
          ],
        ] as [string, string][])
      : []),
    ...quote.options.map((o): [string, string] => [o.name, t("included")]),
    [t("mileage"), t("included")],
    [t("bookingFee"), formatCents(format, RENTAL_POLICY.bookingFeeCents)],
  ];

  const total = formatCents(format, quote.totalCents);
  const name = `${vehicle.brand} ${vehicle.model}`;
  const day = (d: Date) =>
    format.dateTime(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const self = getPathname({ href: `/book/${vehicle.id}`, locale });
  const canOrder = !user || (user.emailVerified && !driverError);

  const nothingOnline = (
    <ul className="bg-surface rounded-card grid gap-x-8 gap-y-3 p-4 text-[0.9375rem] sm:grid-cols-2 sm:p-6">
      <li className="flex items-start gap-3">
        <LineIcon name="wallet" className="text-link size-5.5" />
        <span>{t.rich("nothingOnline", { b: strong })}</span>
      </li>
      <li className="flex items-start gap-3">
        <LineIcon name="card" className="text-link size-5.5" />
        <span>
          {t.rich("depositOnline", { b: strong, amount: formatCents(format, depositCents) })}
        </span>
      </li>
    </ul>
  );

  /** What the customer must have read before ordering (L111-1, L221-5), then the box to tick. */
  const conditions = (
    <section aria-labelledby="conditions" className="space-y-5">
      <h2 id="conditions" className="font-display text-[2rem]">
        {t("conditions")}
      </h2>
      <dl className="divide-line divide-y border-y text-[0.9375rem]">
        <Condition term={t("deposit")} value={formatCents(format, depositCents)}>
          {t("depositNote")}
        </Condition>
        {vehicle.insuranceExcessCents !== null && (
          <Condition term={t("excess")} value={formatCents(format, vehicle.insuranceExcessCents)}>
            {t("excessNote")}
          </Condition>
        )}
        <Condition term={t("payment")}>{t("paymentNote")}</Condition>
        <Condition term={t("cancellation")}>
          {t.rich("cancellationNote", { ...legalTags, ...POLICY_VALUES })}
        </Condition>
        <Condition term={t("withdrawal")}>{t("noWithdrawal")}</Condition>
        {/* The seller (L221-5): who the customer contracts with, and the mediator. */}
        <Condition term={t("seller")}>
          {[seller.companyName, seller.phone].filter(Boolean).join(", ")}
          {seller.mediatorName && (
            <span className="block">
              {t("mediator", {
                mediator: [seller.mediatorName, seller.mediatorWebsite].filter(Boolean).join(", "),
              })}
            </span>
          )}
          <Link href="/legal" className="text-link block py-1 underline underline-offset-4">
            {t("legalNotice")}
          </Link>
        </Condition>
      </dl>
      <TermsCheckbox version={terms.version} />
      <p className="text-muted text-[0.9375rem]">{t(user ? "afterSubmit" : "guest.confirmNote")}</p>
    </section>
  );

  const extras = (
    <section aria-labelledby="extras" className="space-y-4">
      <h2 id="extras" className="font-display text-[2rem]">
        {t("extrasTitle")}
      </h2>
      <NextIntlClientProvider messages={{ Booking: { extras: Booking.extras } }}>
        <KeptExtrasFields />
      </NextIntlClientProvider>
    </section>
  );

  const guestSteps = [
    {
      title: t("steps.details"),
      content: (
        <>
          <section aria-labelledby="driver" className="space-y-4">
            <h2 id="driver" className="font-display text-[2rem]">
              {t("details")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="border-foreground rounded-control flex min-h-16 items-center gap-3 border-2 px-4 py-2">
                <LineIcon name="check" className="text-success" />
                <p>
                  <span className="block font-semibold">{t("guest.title")}</span>
                  <span className="text-muted block text-sm">{t("guest.titleNote")}</span>
                </p>
              </div>
              <Link
                href={{ pathname: "/sign-in", query: { next: here } }}
                className="border-field hover:border-foreground rounded-control flex min-h-16 items-center gap-3 border px-4 py-2 transition-colors"
              >
                <LineIcon name="user" />
                <span className="flex-1">
                  <span className="block font-semibold">{t("guest.signIn")}</span>
                  <span className="text-muted block text-sm">{t("guest.signInNote")}</span>
                </span>
                <LineIcon name="chevronRight" className="text-muted size-5" />
              </Link>
            </div>
            {/* The root layout sends no "Driver" texts: the fields are the only client part. */}
            <NextIntlClientProvider messages={{ Driver, Common }}>
              <GuestContactFields
                labels={{
                  firstName: t("guest.firstName"),
                  lastName: t("guest.lastName"),
                  email: t("guest.email"),
                  emailHint: t("guest.emailHint"),
                }}
              />
            </NextIntlClientProvider>
            <label className="flex min-h-11 items-center gap-3 text-[0.9375rem] font-medium">
              <input
                type="checkbox"
                name="createAccount"
                className="accent-selected size-6 shrink-0"
              />
              {t("guest.createAccount")}
            </label>
            <p className="text-[0.9375rem]">
              <Link href="/help" className="text-link underline underline-offset-4">
                {t("guest.help")}
              </Link>
            </p>
          </section>
          {extras}
        </>
      ),
    },
    {
      title: t("steps.license"),
      content: (
        <>
          <section className="space-y-4">
            <NextIntlClientProvider messages={{ Driver, Common }}>
              <GuestLicenseFields />
            </NextIntlClientProvider>
            <p className="text-muted text-[0.9375rem]">
              {t("licenseChecked")}{" "}
              {t("guest.youngDriverNote", {
                age: RENTAL_POLICY.minDriverAge,
                years: RENTAL_POLICY.minLicenseYears,
              })}
            </p>
          </section>
          {conditions}
        </>
      ),
    },
  ];

  const customerSteps = user
    ? [
        {
          title: t("steps.conditions"),
          content: (
            <>
              <section aria-labelledby="driver" className="space-y-4">
                <h2 id="driver" className="font-display text-[2rem]">
                  {t("driver")}
                </h2>
                {!user.emailVerified ? (
                  <>
                    <p role="alert" className="text-danger font-medium">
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
                  </>
                ) : driverError ? (
                  <>
                    <p role="alert" className="text-danger font-medium">
                      {errorText(driverError)}
                      {driverError === "profileIncomplete" && driver && (
                        <span className="block">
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
                      className={BUTTON_SECONDARY}
                    >
                      {t("driverFix")}
                    </Link>
                  </>
                ) : (
                  <div className="border-foreground rounded-control flex items-start gap-3 border-2 px-4 py-3">
                    <LineIcon name="check" className="text-success" />
                    <p>
                      <span className="block font-semibold">{user.name}</span>
                      <span className="text-muted block text-[0.9375rem]">{t("driverOk")}</span>
                    </p>
                  </div>
                )}
              </section>
              {canOrder && (
                <>
                  {extras}
                  {conditions}
                </>
              )}
            </>
          ),
        },
      ]
    : [];
  const steps = user ? customerSteps : guestSteps;
  const rentalTitle = t("steps.rental");

  return (
    <article>
      {/* Remembered in this browser as the booking to finish (D56), until it is ordered. */}
      <SaveOnlineDraft
        draft={{
          path: `/book/${vehicle.id}${qs ? `?${qs}` : ""}`,
          vehicle: name,
          start: search.start.toISOString(),
          end: search.end.toISOString(),
        }}
      />
      <PageHead back={vehicleHref} backLabel={t("back")} title={t("title")} />
      <BookingFlow
        // Other dates are another order: a refusal ("car taken") does not outlive them.
        key={`${search.start.toISOString()}/${search.end.toISOString()}`}
        action={
          user
            ? createBookingAction.bind(null, vehicle.id, locale)
            : createGuestBookingAction.bind(null, vehicle.id, locale)
        }
        period={order}
        optionIds={chosen.map((o) => o.id)}
        expectedTotalCents={quote.totalCents}
        title={t("title")}
        backHref={vehicleHref}
        total={total}
        canOrder={canOrder}
        taken={taken}
        labels={{
          progress: [rentalTitle, ...steps.map((s) => s.title)].map((title, i) =>
            t("steps.progress", { step: i + 1, count: steps.length + 1, title }),
          ),
          back: t("back"),
          previous: t("steps.previous"),
          next: t("steps.next"),
          total: t("totalAtAgency"),
          payAtAgency: t("payAtAgency"),
          payAtCounter: t("payAtCounter"),
          submit: t("submit"),
          submitting: t("submitting"),
        }}
        errors={Object.fromEntries(
          (user ? BOOKING_FORM_ERRORS : GUEST_FORM_ERRORS).map((k) => [k, errorText(k)]),
        )}
        errorFields={user ? { termsRequired: TERMS_FIELD } : GUEST_ERROR_FIELDS}
        rental={{
          title: rentalTitle,
          content: (
            <>
              <div className="space-y-4">
                {nothingOnline}
                {/* Night pick-up or return (D62): said before the order, staff accepts it first. */}
                {needsNightApproval(search) && (
                  <p
                    role="status"
                    className="border-accent rounded-card flex items-start gap-3 border-2 p-4 text-[0.9375rem]"
                  >
                    <LineIcon name="clock" className="text-link size-5.5" />
                    {t("nightNote", {
                      from: RENTAL_POLICY.nightStartHour,
                      to: RENTAL_POLICY.nightEndHour,
                    })}
                  </p>
                )}
              </div>
              {offered.length > 0 && (
                <Form action={self} scroll={false} replace>
                  {Object.entries(order).map(([name, value]) => (
                    <input key={name} type="hidden" name={name} value={value} />
                  ))}
                  <OptionsPicker
                    legend={t("options.title")}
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
                </Form>
              )}
            </>
          ),
        }}
        steps={steps}
        recap={{
          car: (
            <div className="space-y-4">
              <div className="bg-surface rounded-card px-4 pt-3.5 pb-1.5">
                <h2 className="font-display text-[2rem]">{name}</h2>
                <VehicleImage
                  src={vehicle.imageUrl}
                  sizes="(min-width: 1024px) 22rem, 90vw"
                  kind={vehicle.category}
                  bare
                />
              </div>
              <dl className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                {(
                  [
                    ["pickup", search.start],
                    ["return", search.end],
                  ] as const
                ).map(([key, at], i) => (
                  <Fragment key={key}>
                    {i > 0 && <LineIcon name="arrowRight" className="text-muted size-5" />}
                    <div>
                      <dt className="text-muted text-sm">{t(key)}</dt>
                      <dd className="leading-snug font-semibold tabular-nums">
                        {day(at)}
                        <br />
                        {agencyDayAndTime(at).time}
                      </dd>
                    </div>
                  </Fragment>
                ))}
              </dl>
              {AGENCY.address && (
                <p className="text-muted flex items-start gap-2 text-sm">
                  <LineIcon name="pin" className="size-5" />
                  <span>
                    {AGENCY.address}. {t("timeZone")}
                  </span>
                </p>
              )}
            </div>
          ),
          price: (
            <section aria-labelledby="summary" className="lg:border-t lg:pt-4">
              <h2 id="summary" className="font-display mb-3 text-[2rem] lg:sr-only">
                {t("summary")}
              </h2>
              <dl className="space-y-2 text-[0.9375rem]">
                {lines.map(([term, value]) => (
                  <div key={term} className="flex justify-between gap-5">
                    <dt>{term}</dt>
                    <dd className="whitespace-nowrap tabular-nums">{value}</dd>
                  </div>
                ))}
                <div className="border-foreground mt-4 flex items-end justify-between gap-4 border-t-2 pt-4">
                  <dt>
                    <span className="block text-base font-semibold">{t("total")}</span>
                    <span className="text-muted block text-sm">{t("atPickup")}</span>
                  </dt>
                  <dd className="font-display text-[2.75rem] leading-[0.85] tabular-nums">
                    {total}
                  </dd>
                </div>
              </dl>
              <p className="text-muted mt-3 text-sm">{t("daysRule")}</p>
            </section>
          ),
          promo: (
            <Form action={self} scroll={false} replace className="space-y-2 lg:border-t lg:pt-5">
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
            </Form>
          ),
        }}
      />
    </article>
  );
}

const strong = (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>;

/** The back link and the title, from md up: phones have them in their top bar. */
function PageHead({
  back,
  backLabel,
  title,
}: {
  back: { pathname: string; query: Record<string, string> };
  backLabel: string;
  title: string;
}) {
  return (
    <header className="space-y-3">
      <Link
        href={back}
        className="text-link inline-flex min-h-11 items-center gap-2 font-semibold hover:underline max-md:hidden"
      >
        <LineIcon name="arrowLeft" className="size-5" />
        {backLabel}
      </Link>
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4.25rem)] max-md:sr-only">{title}</h1>
    </header>
  );
}

function Condition({
  term,
  value,
  children,
}: {
  term: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <div className="gap-x-5 py-3 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="font-semibold">
        {term}
        {value && <span className="ml-2 tabular-nums sm:ml-0 sm:block">{value}</span>}
      </dt>
      <dd className="text-muted">{children}</dd>
    </div>
  );
}

/** The car was taken: up to three others free on the same dates, the nearest in price first. */
async function TakenNotice({
  vehicle,
  search,
  period,
}: {
  vehicle: NonNullable<Awaited<ReturnType<typeof getActiveVehicle>>>;
  search: { start: Date; end: Date };
  period: Record<string, string>;
}) {
  const [t, format, session, free] = await Promise.all([
    getTranslations("Booking.taken"),
    getFormatter(),
    getSession(),
    listAvailableVehicles({ period: { start: search.start, end: search.end } }),
  ]);
  const discounts = await listActiveDiscounts(session?.user.id ?? null, new Date());
  const gap = (v: { dailyRateCents: number }) =>
    Math.abs(v.dailyRateCents - vehicle.dailyRateCents);
  const others = free
    .filter((v) => v.id !== vehicle.id)
    .sort((a, b) => gap(a) - gap(b))
    .slice(0, 3);
  return (
    <section className="border-danger rounded-panel space-y-4 border-2 p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <LineIcon name="alert" className="text-danger size-7" />
        <div>
          <h2 className="text-xl font-semibold">{t("title", { model: vehicle.model })}</h2>
          <p className="text-muted mt-1">{t(others.length > 0 ? "text" : "nothingLeft")}</p>
        </div>
      </div>
      {others.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-3">
          {others.map((v) => (
            <li key={v.id}>
              <Link
                href={{ pathname: `/book/${v.id}`, query: period }}
                className="rounded-control border-field hover:border-foreground grid h-full grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-x-3 border p-3 transition-colors sm:grid-cols-1 sm:content-between sm:gap-y-2"
              >
                <VehicleImage src={v.imageUrl} kind={v.category} sizes="12rem" bare />
                <span>
                  <span className="font-display block text-2xl">
                    {v.brand} {v.model}
                  </span>
                  <span className="text-muted mt-1 block text-sm">
                    {t("total", {
                      amount: formatCents(
                        format,
                        quoteRental(v, search, discountsForVehicle(discounts, v)).totalCents,
                      ),
                    })}
                  </span>
                </span>
                <span className="text-link font-semibold">{t("choose")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={{ pathname: "/cars", query: period }}
        className="text-link inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        {t("seeAll")}
      </Link>
    </section>
  );
}
