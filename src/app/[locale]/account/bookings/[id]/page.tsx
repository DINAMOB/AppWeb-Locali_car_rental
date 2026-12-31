import { getLegalInfo } from "@/server/legal-documents";
import { PhaseBadge } from "@/components/status-badge";
import { BookingProgress } from "@/components/booking-progress";
import { customerSteps } from "@/lib/booking-steps";
import { getCustomerBookingProgress } from "@/server/booking-progress";
import { ClearOnlineDraft } from "@/components/online-draft";
import { phaseOf } from "@/lib/booking-status";
import { AgencyLocation } from "@/components/agency-location";
import { AGENCY } from "@/lib/agency";
import { SubmitButton } from "@/components/submit-button";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ContractCard } from "@/components/contract-document";
import { ExtensionForm } from "@/components/extension-form";
import { ReportSignForm } from "@/components/fleet-care/report-sign-form";
import { InspectionView } from "@/components/fleet-care/views";
import { InvoiceLinks } from "@/components/invoice-links";
import { PhoneBar } from "@/components/phone-bar";
import { Loading } from "@/components/loading";
import { DISCLOSURE, FIELD_CONTROL, LABEL, SECTION_TITLE } from "@/components/ui";
import { Field } from "@/components/field";
import { formatDateTime, formatDateTimeRange } from "@/lib/date-format";
import { agencyParts, isExtendable } from "@/lib/extension";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { canHoldDepositOnline, depositHoldOpensAt, needsDeposit } from "@/lib/deposit";
import { requireUser } from "@/server/auth";
import { getCustomerContract, getRentalPlaces } from "@/server/contracts";
import { RentalPlaces } from "@/components/rental-places";
import { listBookingExtensions } from "@/server/extensions";
import { isStripeConfigured } from "@/server/stripe";
import { getBookingOfferState } from "@/server/discount-requests";
import { getCancellationState } from "@/server/cancellation-requests";
import { CANCELLATION_MESSAGE_MAX, cancellationDeadline } from "@/lib/cancellation-request";
import { getCustomerBookingFile } from "@/server/fleet-care";
import { reportSignature } from "@/server/inspection-signatures";
import { inspectionCovers } from "@/lib/maintenance";
import { agencyToday } from "@/lib/fleet-care";
import {
  holdDepositAction,
  payExtensionAction,
  requestCancellationAction,
  requestDiscountAction,
  requestExtensionAction,
  signReportAction,
} from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("bookingPageTitle") };
}

export default function AccountBookingPage({
  params,
  searchParams,
}: PageProps<"/[locale]/account/bookings/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <BookingReports params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** A report not signed is pointed out at the top of the page for a week; the form stays below. */
const SIGN_NOTICE_MS = 7 * 86_400_000;

/** The customer's copy of the condition reports of one of their bookings. */
async function BookingReports({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/account/bookings/[id]">, "params" | "searchParams">) {
  const { user } = await requireUser();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const [t, ta, tb, tsearch, format, booking, offers, cancellation] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Account"),
    getTranslations("Booking"),
    getTranslations("Search"),
    getFormatter(),
    // Filtered by the session's user id: someone else's booking is a 404.
    getCustomerBookingFile(user.id, id),
    getBookingOfferState(user.id, id, new Date()),
    getCancellationState(user.id, id, new Date()),
  ]);
  if (!booking) notFound();
  // After the ownership check above (getCustomerBookingFile): this customer's booking only.
  const [contract, locale, places, progress] = await Promise.all([
    getCustomerContract(user.id, id),
    getLocale(),
    getRentalPlaces(id),
    getCustomerBookingProgress(user.id, user.email, id),
  ]);
  const now = new Date();
  const [tp, tc] = await Promise.all([getTranslations("BookingPhase"), getTranslations("Common")]);
  const depositAmount = formatCents(format, booking.depositCents);
  const [tsum, tcharge, legal] = await Promise.all([
    getTranslations("BookingSummary"),
    getTranslations("ReturnCharges"),
    getLegalInfo(),
  ]);
  const phase = phaseOf(booking, now);
  const before = phase === "pending" || phase === "upcoming" || phase === "pickupToday";
  const extensions = await listBookingExtensions(booking.id);
  const reports = booking.inspections.map((inspection) => ({
    inspection,
    signature: reportSignature(inspection, booking),
  }));
  // Not signed on the agency's device (D68): said at the top, the report itself is further down.
  const toSign = reports.findLast(
    (r) => r.signature.canSign && now.getTime() - r.inspection.createdAt.getTime() < SIGN_NOTICE_MS,
  );
  const returned = booking.inspections.some((i) => i.kind === "RETURN");
  // Where the booking stands (D84). The signed contract's email counts only for this version.
  const signatures = contract?.contract?.content ? contract.signatures : null;
  const signedAt = Math.max(
    signatures?.customer?.signedAt.getTime() ?? 0,
    signatures?.agency?.signedAt.getTime() ?? 0,
  );
  const signedEmail = progress.sent.contractSigned;
  const bothSigned = !!signatures?.customer && !!signatures.agency;
  const steps = customerSteps({
    phase,
    pending: booking.status === "PENDING",
    needsApproval: booking.needsApproval,
    billedToPartner: booking.billedToPartner,
    openEnd: booking.endAt === null,
    contract: signatures && {
      canSign: contract!.canSign,
      customer: !!signatures.customer,
      agency: !!signatures.agency,
    },
    paid: progress.invoiceId !== null,
    pickedUp: booking.inspections.some((i) => i.kind === "PICKUP"),
    returned,
  });
  // The car's technical inspection runs out before the return: the agency has it done first.
  const inspectionDue =
    before &&
    !booking.inspections.some((i) => i.kind === "PICKUP") &&
    !inspectionCovers(
      booking.vehicle.technicalInspectionDueOn,
      agencyToday(booking.endAt ?? booking.startAt),
    );
  // A courtesy car (SAV) is extended by the agency only: the partner pays the days (D34).
  const canAskExtension =
    !booking.billedToPartner &&
    isExtendable({ status: booking.status, returned }) &&
    booking.endAt !== null &&
    now < booking.endAt &&
    !extensions.some((e) => e.status === "REQUESTED");
  const extensionErrors = Object.fromEntries(
    (
      [
        "extensionInvalidDate",
        "extensionNotLater",
        "extensionTooLong",
        "extensionClosed",
        "extensionPending",
        "extensionUnavailable",
        "extensionTooManyAttempts",
        "statusChanged",
      ] as const
    ).map((k) => [k, tb(`extension.errors.${k}`)]),
  );
  // Set by the booking Server Action right after the order, which confirms it at once (D32).
  const justBooked =
    query.booked === "1" && (booking.status === "PENDING" || booking.status === "CONFIRMED");
  // Night pick-up or return, not accepted by the agency yet (D62).
  const waitsForStaff = booking.status === "PENDING" && booking.needsApproval;
  const offerValues = (r: { percent: number; totalCents: number; previousTotalCents: number }) => ({
    percent: r.percent,
    total: formatCents(format, r.totalCents),
    previous: formatCents(format, r.previousTotalCents),
  });

  const atAgency = places.pickup === AGENCY.address && places.dropoff === AGENCY.address;

  return (
    <article className="space-y-8 md:space-y-10">
      <PhoneBar title={`${booking.vehicle.brand} ${booking.vehicle.model}`} back="/account" />
      {/* Just ordered online: the draft kept in this browser (D56) has done its job. */}
      {justBooked && <ClearOnlineDraft />}
      <header className="space-y-3 xl:max-w-[calc(100%-42rem)]">
        {/* The plate on its own line: glued to the title, it broke. */}
        <h1 className="font-display text-[clamp(2.5rem,1.7rem+2.6vw,4.25rem)] max-md:sr-only">
          {booking.vehicle.brand} {booking.vehicle.model}
        </h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PhaseBadge phase={phase} label={tp(phase)} />
          <span className="font-mono text-[0.9375rem] tracking-wide">
            {ta("reference", { reference: booking.reference })}
          </span>
          {booking.vehicle.plate && (
            <span className="text-muted font-mono text-[0.9375rem] tracking-wide">
              {booking.vehicle.plate}
            </span>
          )}
        </p>
        <p className="text-lg font-semibold tabular-nums">
          {formatDateTimeRange(format, booking.startAt, booking.endAt ?? tc("openEnd"))}
        </p>
        {/* At the agency both ways, the agency card below says where (with the route links). */}
        {!atAgency && (
          <div>
            <RentalPlaces places={places} />
          </div>
        )}
        <p className="text-muted text-sm">
          {ta("bookingIssuedOn", { date: formatDateTime(format, booking.createdAt) })}
        </p>
        {inspectionDue && (
          <p role="status" className="border-accent bg-surface rounded-card border-l-4 p-4 text-sm">
            {ta("inspectionPending")}
          </p>
        )}
        {toSign && (
          <p role="status" className="border-accent bg-surface rounded-card border-l-4 p-4 text-sm">
            {t(`signature.notice.${toSign.inspection.kind}`)}{" "}
            <a
              href={`#report-${toSign.inspection.kind}`}
              className="text-link inline-flex min-h-11 items-center font-medium underline underline-offset-2"
            >
              {t("signature.noticeLink")}
            </a>
          </p>
        )}
        <InvoiceLinks bookingId={booking.id} customerId={user.id} />
      </header>
      {justBooked && (
        <section
          role="status"
          className="bg-surface border-accent rounded-card space-y-2 border-l-4 p-4"
        >
          <p className="font-semibold">{tb("booked.title")}</p>
          <p>
            {tb(waitsForStaff ? "booked.textNight" : "booked.text", {
              reference: booking.reference,
            })}
          </p>
          <p className="text-sm">{tb("booked.next")}</p>
        </section>
      )}

      <BookingProgress
        phase={phase}
        steps={steps}
        email={user.email}
        startAt={booking.startAt}
        endAt={booking.endAt}
        extra={{
          booking: { sent: progress.sent.bookingReceived },
          contract: {
            href: `/account/bookings/${booking.id}/contract`,
            sent: bothSigned
              ? signedEmail && signedEmail.getTime() >= signedAt
                ? signedEmail
                : undefined
              : progress.sent.contractToSign,
          },
          payment: progress.invoiceId
            ? {
                href: `/account/invoices/${progress.invoiceId}`,
                sent: progress.sent.customerInvoice,
              }
            : undefined,
        }}
      />

      {/* What it costs, whom to call, what to bring: the questions of the day of departure. No price,
          deposit nor invoice for a courtesy car: its customer has the contract only (SAV, D76). */}
      <section
        aria-labelledby="summary"
        className="rounded-panel bg-surface grid gap-6 p-5 sm:grid-cols-3 sm:p-6"
      >
        <h2 id="summary" className="sr-only">
          {tsum("title")}
        </h2>
        {!booking.billedToPartner && (
          <>
            <div>
              <p className={`${LABEL} text-muted mb-1`}>{tsum("total")}</p>
              <p className="font-display text-4xl tabular-nums">
                {formatCents(format, booking.totalCents)}
              </p>
              {booking.discountCents > 0 && (
                <p className="text-sm">
                  {tsum("discount", {
                    percent: booking.discountPercent ?? 0,
                    amount: formatCents(format, booking.discountCents),
                  })}
                </p>
              )}
              {booking.options.length > 0 && (
                <p className="text-sm">
                  {tsum("options", {
                    names: format.list(booking.options.map((o) => o.name)),
                  })}
                </p>
              )}
              {/* Return fees (D59): charged by the agency at the return, on the invoice too. */}
              {booking.charges.map((c) => (
                <p key={c.kind} className="text-sm">
                  {tcharge(`line.${c.kind}`, {
                    units: c.quantity,
                    amount: formatCents(format, c.amountCents),
                  })}
                </p>
              ))}
              <p className="text-muted text-sm">{tsum("paidAt")}</p>
            </div>
            <div>
              <p className={`${LABEL} text-muted mb-1`}>{tsum("deposit")}</p>
              <p className="font-display text-4xl tabular-nums">{depositAmount}</p>
              <p className="text-muted text-sm">{tsum("depositNote")}</p>
            </div>
          </>
        )}
        <div>
          <p className={`${LABEL} text-muted mb-1`}>{tsum("agency")}</p>
          {legal.phone ? (
            <a
              href={`tel:${legal.phone.replace(/\s+/g, "")}`}
              className="text-link font-display inline-flex min-h-11 items-center text-4xl whitespace-nowrap underline-offset-2 hover:underline"
            >
              {legal.phone}
            </a>
          ) : (
            <p className="text-muted">—</p>
          )}
          <p className="text-muted text-sm">
            {tsum("agencyNote", { reference: booking.reference })}
          </p>
        </div>
        {before && (
          <p className="border-accent border-t pt-4 text-sm sm:col-span-3">
            <span className="font-medium">{tsum("bringTitle")} </span>
            {tsum("bringList")}
          </p>
        )}
      </section>

      {/* Right under the title: signing is the customer's main task before the pick-up. */}
      <ContractCard
        href={`/account/bookings/${booking.id}/contract`}
        file={contract}
        side="customer"
      />

      {(places.pickup === AGENCY.address || places.dropoff === AGENCY.address) && (
        <AgencyLocation variant="compact" />
      )}

      {!booking.billedToPartner && (
        <section className="bg-surface rounded-card space-y-3 p-5 sm:p-6">
          <h2 className={SECTION_TITLE}>{tb("depositHold.title", { amount: depositAmount })}</h2>
          {query.deposit === "done" && booking.depositStatus !== "HELD" && (
            <p role="status">{tb("depositHold.processing")}</p>
          )}
          {query.deposit === "error" && (
            <p role="alert" className="text-danger">
              {tb("depositHold.failed")}
            </p>
          )}
          {booking.depositStatus === "HELD" && <p>{tb("depositHold.held")}</p>}
          {booking.depositStatus === "ON_SITE" && <p>{tb("depositHold.onSite")}</p>}
          {booking.depositStatus === "CAPTURED" && (
            <p>
              {tb("depositHold.captured", {
                amount: formatCents(format, booking.depositCapturedCents ?? 0),
              })}
            </p>
          )}
          {booking.depositStatus === "RELEASED" && !needsDeposit(booking) && (
            <p>{tb("depositHold.released")}</p>
          )}
          {needsDeposit(booking) &&
            (!isStripeConfigured() ? (
              <p>{tb("depositHold.counterOnly")}</p>
            ) : canHoldDepositOnline(booking, now) ? (
              <>
                <p className="text-sm">{tb("depositHold.explain")}</p>
                <form action={holdDepositAction.bind(null, booking.id, locale)}>
                  <SubmitButton>{tb("depositHold.submit")}</SubmitButton>
                </form>
              </>
            ) : (
              <p>
                {tb("depositHold.later", {
                  date: formatDateTime(format, depositHoldOpensAt(booking)),
                })}
              </p>
            ))}
        </section>
      )}

      {!booking.billedToPartner && (canAskExtension || extensions.length > 0) && (
        <section
          id="extension"
          className="bg-surface rounded-card scroll-mt-24 space-y-3 p-5 sm:p-6"
        >
          <h2 className={SECTION_TITLE}>{tb("extension.title")}</h2>
          {query.payment === "done" && <p role="status">{tb("extension.paymentProcessing")}</p>}
          {query.payment === "error" && (
            <p role="alert" className="text-danger">
              {tb("extension.paymentFailed")}
            </p>
          )}
          {extensions.map((e) => (
            <div key={e.id} className="space-y-2">
              <p>
                {tb(`extension.status.${e.status}`, {
                  to: formatDateTime(format, e.newEndAt),
                  extra: formatCents(format, e.extraCents),
                })}
              </p>
              {e.status === "APPROVED" &&
                e.billedSeparately &&
                (e.invoice ? (
                  <p className="text-sm">{tb("extension.paid")}</p>
                ) : isStripeConfigured() && booking.status === "CONFIRMED" ? (
                  <form action={payExtensionAction.bind(null, booking.id, e.id, locale)}>
                    <SubmitButton>
                      {tb("extension.payOnline", { amount: formatCents(format, e.extraCents) })}
                    </SubmitButton>
                  </form>
                ) : (
                  <p className="text-sm">{tb("extension.payAtAgency")}</p>
                ))}
            </div>
          ))}
          {canAskExtension && booking.endAt && (
            <>
              <p className="text-sm">
                {tb("extension.explain", {
                  rate: formatCents(format, booking.dailyRateCents),
                  maxDays: RENTAL_POLICY.maxOnlineRentalDays,
                })}
              </p>
              <ExtensionForm
                action={requestExtensionAction.bind(null, booking.id)}
                defaults={agencyParts(new Date(booking.endAt.getTime() + 86_400_000))}
                picker={{
                  minDay: agencyParts(booking.endAt).date,
                  labels: {
                    legend: tb("extension.date"),
                    choose: tsearch("chooseDate"),
                    date: tsearch("date"),
                    time: tsearch("time"),
                    hours: tsearch("hours"),
                    minutes: tsearch("minutes"),
                    previousMonth: tsearch("previousMonth"),
                    nextMonth: tsearch("nextMonth"),
                    confirm: tsearch("confirm"),
                  },
                }}
                labels={{
                  date: tb("extension.date"),
                  time: tb("extension.time"),
                  submit: tb("extension.submit"),
                  sent: tb(
                    RENTAL_POLICY.autoApproveExtensions ? "extension.done" : "extension.sent",
                  ),
                  errors: { ...extensionErrors, default: tb("extension.errors.statusChanged") },
                }}
              />
            </>
          )}
        </section>
      )}

      {offers?.offer && (
        <section className="bg-surface border-accent rounded-card space-y-3 border-l-4 p-5 sm:p-6">
          <h2 className={SECTION_TITLE}>{tb("offerRequest.title")}</h2>
          <p>
            {tb("offerRequest.text", {
              percent: offers.offer.discount.percent,
              total: formatCents(format, offers.offer.totalCents),
              previous: formatCents(format, offers.totalCents),
              date: formatDateTime(format, offers.offer.deadline),
            })}
          </p>
          <p className="text-muted text-sm">{tb("offerRequest.note")}</p>
          <form action={requestDiscountAction.bind(null, booking.id)}>
            <SubmitButton>{tb("offerRequest.submit")}</SubmitButton>
          </form>
        </section>
      )}
      {offers?.latest?.status === "PENDING" && booking.status === "PENDING" && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {tb("offerRequest.pending", offerValues(offers.latest))}
        </p>
      )}
      {offers?.latest?.status === "APPROVED" && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {tb("offerRequest.approved", offerValues(offers.latest))}
        </p>
      )}
      {offers?.latest?.status === "REJECTED" && !offers.offer && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {tb("offerRequest.rejected", offerValues(offers.latest))}
        </p>
      )}

      {cancellation?.latest?.status === "PENDING" && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {tb("cancelRequest.pending", {
            date: formatDateTime(format, cancellation.latest.createdAt),
          })}
        </p>
      )}
      {cancellation?.latest?.status === "REJECTED" && cancellation.latest.decidedAt && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {tb("cancelRequest.rejected", {
            date: formatDateTime(format, cancellation.latest.decidedAt),
          })}
        </p>
      )}
      {cancellation?.availability === "tooLate" && (
        <p className="bg-surface rounded-card text-muted p-4 text-sm">
          {tb("cancelRequest.tooLate")}
        </p>
      )}
      {cancellation?.canRequest && (
        <details
          id="cancel"
          open={query.cancel === "1"}
          className="rounded-card scroll-mt-24 border px-4 py-2 sm:px-5"
        >
          <summary className={DISCLOSURE}>{tb("cancelRequest.title")}</summary>
          <form
            action={requestCancellationAction.bind(null, booking.id)}
            className="mt-4 max-w-prose space-y-3"
          >
            {!booking.billedToPartner && (
              <p>
                {tb("cancelRequest.fee", {
                  percent: RENTAL_POLICY.cancellationFeePercent,
                  fee: formatCents(format, cancellation.feeCents),
                  deadline: formatDateTime(format, cancellationDeadline(booking.startAt)),
                })}
              </p>
            )}
            <p className="text-muted text-sm">{tb("cancelRequest.intro")}</p>
            <Field label={tb("cancelRequest.message")}>
              <textarea
                name="message"
                rows={3}
                maxLength={CANCELLATION_MESSAGE_MAX}
                className={FIELD_CONTROL}
              />
            </Field>
            <SubmitButton>{tb("cancelRequest.submit")}</SubmitButton>
          </form>
        </details>
      )}

      {booking.inspections.length === 0 ? (
        <p className="bg-surface rounded-card text-muted p-4 text-sm">{t("noReportYet")}</p>
      ) : (
        <>
          {/* What these reports are for, next to them rather than under the title. */}
          <p className="text-muted max-w-prose text-sm">{t("customerIntro")}</p>
          {reports.map(({ inspection, signature }) => (
            <div key={inspection.id} id={`report-${inspection.kind}`} className="scroll-mt-24">
              <InspectionView
                inspection={inspection}
                signature={signature}
                signForm={
                  <ReportSignForm
                    action={signReportAction.bind(
                      null,
                      booking.id,
                      inspection.id,
                      signature.digest,
                    )}
                    signer={user.name}
                  />
                }
              />
            </div>
          ))}
        </>
      )}
    </article>
  );
}
