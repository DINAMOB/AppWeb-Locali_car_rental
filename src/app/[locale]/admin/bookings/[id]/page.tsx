import { notFound } from "next/navigation";
import { ScanSection } from "@/components/admin/scan-section";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { AmendmentForm } from "@/components/admin/amendment-form";
import { amendContractAction } from "./contract/actions";
import { DepositCaptureForm } from "@/components/admin/deposit-capture-form";
import { PaymentForm } from "@/components/admin/payment-form";
import { ExtensionForm } from "@/components/extension-form";
import { ReasonForm } from "@/components/admin/reason-form";
import { ContractCard } from "@/components/contract-document";
import { DamageForm, InspectionForm } from "@/components/fleet-care/forms";
import { InspectionView } from "@/components/fleet-care/views";
import { InvoiceLinks } from "@/components/invoice-links";
import { Loading } from "@/components/loading";
import { ACTION_LINK, DISCLOSURE, LABEL, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { CANCEL_REASONS } from "@/lib/admin-action";
import { formatDateTime } from "@/lib/date-format";
import { checkAdminTransition, phaseOf } from "@/lib/booking-status";
import { PhaseBadge } from "@/components/status-badge";
import { agencyToday, checkInspectable, type InspectionKind } from "@/lib/fleet-care";
import { inspectionCovers } from "@/lib/maintenance";
import { isDepositSecured, needsDeposit } from "@/lib/deposit";
import { agencyParts, isExtendable } from "@/lib/extension";
import { earlyReturnEnd } from "@/lib/booking-change";
import { formatCents } from "@/lib/money";
import { cancellationFeeCents } from "@/lib/cancellation-request";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { RescheduleForm } from "@/components/admin/reschedule-form";
import { VehicleChangeForm } from "@/components/admin/vehicle-change-form";
import { findAgencyOffer } from "@/server/discount-requests";
import {
  applyAgencyOfferAction,
  decideDiscountRequestAction,
} from "@/app/[locale]/admin/discounts/actions";
import { listReplacementVehicles } from "@/server/vehicles";
import { getPendingCancellation } from "@/server/cancellation-requests";
import { getContract, getRentalPlaces } from "@/server/contracts";
import { listBookingExtensions } from "@/server/extensions";
import { getBookingInspections } from "@/server/fleet-care";
import {
  acceptCancellationRequestAction,
  allowOnSiteDepositAction,
  cancelBookingAction,
  captureDepositAction,
  decideExtensionAction,
  extendBookingAction,
  recordExtensionPaymentAction,
  recordPaymentAction,
  releaseDepositAction,
  verifyBookingLicenseAction,
  correctInvoiceAction,
  rescheduleBookingAction,
  changeBookingVehicleAction,
} from "./actions";
import { ClientEmail } from "@/components/admin/client-email";
import { RentalPlaces } from "@/components/rental-places";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("bookingPageTitle") };
}

export default function AdminBookingPage({ params }: PageProps<"/[locale]/admin/bookings/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <BookingFile params={params} />
    </Suspense>
  );
}

const KINDS: InspectionKind[] = ["PICKUP", "RETURN"];

/** A block of the booking file: white panel on the console ground. */
const PANEL_CLASS = "bg-background rounded-card shadow-card border p-4 sm:p-5";

async function BookingFile({ params }: Pick<PageProps<"/[locale]/admin/bookings/[id]">, "params">) {
  await requireAdmin("BOOKINGS");
  const { id, locale } = await params;
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const [{ can: allowed }, t, ta, tr, tc, format, booking, places] = await Promise.all([
    getAdminAccess(),
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getTranslations("Common"),
    getFormatter(),
    getBookingInspections(id),
    getRentalPlaces(id),
  ]);
  if (!booking) notFound();
  const licenseVerified = booking.user.licenseVerifiedAt !== null;
  const pickedUp = booking.inspections.some((i) => i.kind === "PICKUP");
  const returned = booking.inspections.some((i) => i.kind === "RETURN");
  const paid = booking.invoices.length > 0;
  // SAV courtesy car: the partner is invoiced at the reception, nothing is cashed here (D40).
  const payable = booking.status === "CONFIRMED" && !paid && !booking.billedToPartner;
  const [contract, extensions, cancellationRequest] = await Promise.all([
    getContract(booking.id),
    listBookingExtensions(booking.id),
    getPendingCancellation(booking.id),
  ]);
  const extensionsPaid = !extensions.some(
    (e) => e.status === "APPROVED" && e.billedSeparately && !e.invoice,
  );
  // A courtesy car lent without an end (SAV) is closed by its reception, never extended.
  const canExtend =
    booking.endAt !== null &&
    isExtendable({ status: booking.status, returned }) &&
    !extensions.some((e) => e.status === "REQUESTED");
  const when = (d: Date | null) => formatDateTime(format, d ?? tc("openEnd"));
  // Rental payments only (an extension billed apart has its own), against the current total.
  const paidCents = booking.payments
    .filter((p) => p.extensionId === null)
    .reduce((sum, p) => sum + p.amountCents, 0);
  // New dates until the keys go out, on a booking never extended (D36).
  const reschedulable =
    (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
    !pickedUp &&
    extensions.length === 0;
  // A discount the agency could grant now (owner request), read with the booking's customer.
  const agencyOffer = await findAgencyOffer(booking.id, new Date());
  // Another car until the keys go out (owner request): the free ones on the booking's period.
  const replacements = reschedulable
    ? await listReplacementVehicles(
        { start: booking.startAt, end: booking.endAt },
        booking.vehicle.id,
      )
    : [];
  const extensionErrors = Object.fromEntries(
    (
      [
        "extensionInvalidDate",
        "extensionNotLater",
        "extensionTooLong",
        "extensionClosed",
        "extensionPending",
        "extensionUnavailable",
        "statusChanged",
      ] as const
    ).map((k) => [k, ta(`errors.${k}`)]),
  );
  const can = (target: "CONFIRMED" | "CANCELLED") =>
    checkAdminTransition({ status: booking.status, pickedUp }, target) === null;
  await connection(); // "now": what is going on with the booking
  const now = new Date();
  const phase = phaseOf(booking, now);
  const tphase = await getTranslations("BookingPhase");
  const tdocs = await getTranslations("Scans.driverPapers");
  // Technical inspection valid until the planned return (inspectionCovers), else no keys.
  const inspectionValid = inspectionCovers(
    booking.vehicle.technicalInspectionDueOn,
    agencyToday(booking.endAt ?? booking.startAt),
  );
  const vehicleReady = booking.vehicle.inService && inspectionValid;
  // The day's checklist, same conditions as checkInspectable: nothing hidden at the counter.
  const steps: {
    key: string;
    label: string;
    done: boolean;
    href?: string;
    /** A button doing the step right there, instead of a link. */
    action?: ReactNode;
  }[] =
    booking.status !== "CONFIRMED" && booking.status !== "PENDING"
      ? []
      : !pickedUp
        ? [
            {
              key: "license",
              label: licenseVerified
                ? ta("bookingFile.licenseOk")
                : booking.user.licenseNumber
                  ? ta("bookingFile.stepLicenseNumber", { number: booking.user.licenseNumber })
                  : ta("bookingFile.stepLicense"),
              done: licenseVerified,
              // Checked at the counter (D32): one button, against the original licence.
              ...(booking.user.licenseNumber
                ? {
                    action: (
                      <ActionButton
                        variant="primary"
                        label={ta("bookingFile.licenseVerify")}
                        action={verifyBookingLicenseAction.bind(null, booking.id)}
                      />
                    ),
                  }
                : { href: `../users/${booking.user.id}` }),
            },
            // SAV courtesy car: no deposit, the partner pays at the reception (D34, D40), as
            // checkInspectable counts it: neither step is asked.
            ...(booking.billedToPartner
              ? []
              : [
                  {
                    key: "deposit",
                    label: ta("bookingFile.stepDeposit"),
                    done: isDepositSecured(booking.depositStatus),
                    // Taken at the counter (D32): the button right in the step (owner request).
                    ...(needsDeposit(booking)
                      ? {
                          action: (
                            <ActionButton
                              variant="primary"
                              label={ta("deposit.allowOnSite")}
                              confirm={ta("deposit.allowOnSiteConfirm")}
                              action={allowOnSiteDepositAction.bind(null, booking.id)}
                            />
                          ),
                        }
                      : { href: "#deposit" }),
                  },
                  {
                    key: "payment",
                    label: ta("bookingFile.stepPayment"),
                    done: paid,
                    href: "#payment",
                  },
                ]),
            {
              key: "vehicle",
              label: ta("bookingFile.stepVehicle"),
              done: vehicleReady,
              href: `../vehicles/${booking.vehicle.id}`,
            },
            // Signing comes last, once everything else is ready (owner request).
            {
              key: "contract",
              label:
                contract?.signatures.agency && !contract.signatures.customer
                  ? ta("bookingFile.stepContractAgency", {
                      name: contract.signatures.agency.signerName,
                    })
                  : ta("bookingFile.stepContract"),
              done: !!(contract?.signatures.agency && contract?.signatures.customer),
              href: `${booking.id}/contract`,
            },
            {
              key: "pickup",
              label: ta("bookingFile.stepPickup"),
              done: false,
              href: "#inspection-PICKUP",
            },
          ]
        : !returned
          ? [
              { key: "out", label: ta("bookingFile.stepOut"), done: true },
              {
                key: "extensions",
                label: ta("bookingFile.stepExtensions"),
                done: extensionsPaid,
                href: "#payment",
              },
              {
                key: "return",
                label: ta("bookingFile.stepReturn", { date: when(booking.endAt) }),
                done: false,
                href: "#inspection-RETURN",
              },
            ]
          : [];

  // What is wrong with this booking, said first, each line opening the place where it is fixed
  // (owner request). Same conditions as the blocks further down, which stay where they are.
  const active = booking.status === "CONFIRMED" || booking.status === "PENDING";
  const problems: { key: string; label: string; href: string }[] = [];
  if (phase === "overdue") {
    problems.push({ key: "overdue", label: tphase("overdue"), href: "#inspection-RETURN" });
  }
  if (phase === "noShow")
    problems.push({ key: "noShow", label: tphase("noShow"), href: "#cancel" });
  if (active && !pickedUp && !inspectionValid && booking.vehicle.technicalInspectionDueOn) {
    problems.push({
      key: "inspection",
      label: ta("bookingFile.inspectionBlocked", {
        date: format.dateTime(booking.vehicle.technicalInspectionDueOn, {
          dateStyle: "long",
          timeZone: "UTC",
        }),
      }),
      href: `/admin/vehicles/${booking.vehicle.id}`,
    });
  } else if (active && !pickedUp && !booking.vehicle.inService) {
    problems.push({
      key: "vehicle",
      label: ta("bookingFile.stepVehicle"),
      href: `/admin/vehicles/${booking.vehicle.id}`,
    });
  }
  if (booking.billedToPartner && !booking.serviceOrderNumber) {
    problems.push({
      key: "order",
      label: ta("bookingFile.partnerWaiting"),
      href: "#partner-order",
    });
  }
  if (cancellationRequest) {
    problems.push({ key: "cancel", label: ta("cancelRequest.title"), href: "#cancel-request" });
  }
  if (booking.discountRequests[0]) {
    problems.push({
      key: "discount",
      label: ta("bookingActions.discountRequest", {
        percent: booking.discountRequests[0].percent,
        total: formatCents(format, booking.discountRequests[0].totalCents),
      }),
      href: "#discount-request",
    });
  }
  // What stops the next key handover, from the day before the pick-up on (owner request: seen at
  // first glance, not only in the check at the bottom). Same rule as the check itself.
  const nextKind = !pickedUp ? ("PICKUP" as const) : !returned ? ("RETURN" as const) : null;
  const blocker =
    booking.status === "CONFIRMED" &&
    nextKind &&
    (nextKind === "RETURN" || booking.startAt.getTime() - now.getTime() < 86_400_000)
      ? checkInspectable(
          {
            ...booking,
            licenseVerified,
            depositSecured: isDepositSecured(booking.depositStatus),
            paid: paid || booking.billedToPartner,
            extensionsPaid,
            vehicleInService: booking.vehicle.inService,
            inspectionValid,
          },
          nextKind,
        )
      : null;
  const blockerHref: Partial<Record<NonNullable<typeof blocker>, string>> = {
    licenseNotVerified: "#steps",
    depositMissing: "#deposit",
    paymentMissing: `#inspection-${nextKind}`,
    extensionUnpaid: "#extensions",
  };
  if (blocker && blockerHref[blocker]) {
    problems.push({ key: "handover", label: t(`errors.${blocker}`), href: blockerHref[blocker] });
  }

  return (
    <article className="space-y-6 md:space-y-8">
      {/* Phones: the title, then the next step of the day, then the facts (order classes). */}
      <header className="flex flex-col gap-4 md:gap-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 max-md:-order-2">
          <div className="space-y-1">
            {/* "Booking" over the reference in mono: the word the customer reads on his papers. */}
            <h1 className={PAGE_TITLE}>
              <span className={`${LABEL} text-muted block`}>
                {ta("bookingFile.title", { reference: "" }).trim()}
              </span>
              <span className="font-mono tracking-normal">{booking.reference}</span>
            </h1>
            <p className="text-muted text-sm">
              {ta("bookingFile.issuedOn", { date: when(booking.createdAt) })}
            </p>
          </div>
          <PhaseBadge phase={phase} label={tphase(phase)} />
        </div>
        {problems.length > 0 && (
          <section
            aria-labelledby="problems"
            className="border-danger bg-background rounded-card shadow-card border border-l-4 p-4 max-md:-order-2 sm:p-5"
          >
            <h2 id="problems" className="text-danger flex items-center gap-2 font-semibold">
              <span aria-hidden="true">⚠</span>
              {ta("bookingFile.problems")}
            </h2>
            <ul className="mt-2 divide-y">
              {problems.map((p) => (
                <li key={p.key}>
                  {/* Anchors jump within the page; the vehicle page is another page. */}
                  {p.href.startsWith("#") ? (
                    <a
                      href={p.href}
                      className="hover:text-link flex min-h-11 items-center justify-between gap-3 py-2 font-medium"
                    >
                      {p.label}
                      <span aria-hidden="true">→</span>
                    </a>
                  ) : (
                    <Link
                      href={p.href}
                      className="hover:text-link flex min-h-11 items-center justify-between gap-3 py-2 font-medium"
                    >
                      {p.label}
                      <span aria-hidden="true">→</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {/* Who, when, which car, how much: one grid, each fact under its label. */}
        <dl
          className={`bg-background rounded-card shadow-card grid gap-x-6 gap-y-4 border p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4 lg:divide-x lg:[&>div:not(:first-child)]:pl-6`}
        >
          <div className="min-w-0">
            <dt className={`${LABEL} text-muted mb-1`}>{ta("bookingFile.customer")}</dt>
            <dd className="font-medium">
              <Link
                href={`/admin/users/${booking.user.id}`}
                className="text-link inline-block py-0.5 underline-offset-2 hover:underline"
              >
                {booking.user.name}
              </Link>
            </dd>
            {booking.user.phone && (
              <dd>
                <a
                  href={`tel:${booking.user.phone.replace(/\s+/g, "")}`}
                  className="text-link inline-block py-1 text-sm underline"
                >
                  {booking.user.phone}
                </a>
              </dd>
            )}
            <dd className="text-muted text-sm break-all">
              <ClientEmail email={booking.user.email} />
            </dd>
          </div>
          <div>
            <dt className={`${LABEL} text-muted mb-1`}>{ta("bookingFile.dates")}</dt>
            {/* Departure and return on two aligned rows: same label column, same date column. */}
            <dd className="grid grid-cols-[auto_1fr] gap-x-2 font-medium tabular-nums">
              <span className="text-muted text-sm font-normal">{ta("bookingFile.departure")}</span>
              <span>{when(booking.startAt)}</span>
              <span className="text-muted text-sm font-normal">{ta("bookingFile.return")}</span>
              <span>{when(booking.endAt)}</span>
            </dd>
            {booking.plannedEndAt && (
              <dd className="text-muted text-sm">
                {ta("bookingFile.plannedEnd", { date: when(booking.plannedEndAt) })}
              </dd>
            )}
            <RentalPlaces places={places} as="dd" />
          </div>
          <div>
            <dt className={`${LABEL} text-muted mb-1`}>{ta("bookingFile.vehicle")}</dt>
            <dd className="font-medium">
              <Link
                href={`/admin/vehicles/${booking.vehicle.id}`}
                className="text-link inline-block py-0.5 underline-offset-2 hover:underline"
              >
                {booking.vehicle.brand} {booking.vehicle.model}
              </Link>
            </dd>
            <dd>
              <span className="border-foreground mt-1 inline-block rounded-[4px] border-2 px-1.5 font-mono text-xs font-semibold">
                {booking.vehicle.plate}
              </span>
            </dd>
          </div>
          <div>
            <dt className={`${LABEL} text-muted mb-1`}>{ta("bookingFile.amounts")}</dt>
            <dd className="text-2xl font-bold tracking-tight tabular-nums">
              {formatCents(format, booking.totalCents)}
            </dd>
            <dd className="text-muted text-sm tabular-nums">
              {ta("bookingFile.rateAndDeposit", {
                rate: formatCents(format, booking.dailyRateCents),
                deposit: formatCents(format, booking.depositCents),
              })}
            </dd>
            {booking.dailyRateNote && (
              <dd className="text-sm">
                {ta("bookingFile.negotiatedRate", { note: booking.dailyRateNote })}
              </dd>
            )}
            {booking.options.map((o) => (
              <dd key={o.name} className="text-sm">
                {ta("bookingFile.option", {
                  name: o.name,
                  amount: formatCents(format, o.dailyRateCents),
                })}
              </dd>
            ))}
            {booking.deliveryFeeCents > 0 && (
              <dd className="text-sm">
                {ta("bookingFile.delivery", {
                  amount: formatCents(format, booking.deliveryFeeCents),
                })}
                {booking.deliveryUnverified && (
                  <span className="text-muted block text-xs">
                    {ta("bookingFile.deliveryUnverified")}
                  </span>
                )}
              </dd>
            )}
            {booking.discountPercent !== null && (
              <dd className="text-sm">
                {ta("bookingActions.discount", {
                  percent: booking.discountPercent,
                  amount: formatCents(format, booking.discountCents),
                })}
              </dd>
            )}
          </div>
        </dl>
        {booking.billedToPartner && (
          // Order form in: confirmed (blue); still awaited: pending (amber), D42.
          <div
            id="partner-order"
            className={`bg-background rounded-card shadow-card scroll-mt-24 space-y-2 border border-l-4 p-4 sm:p-5 ${
              booking.serviceOrderNumber ? "border-l-info" : "border-l-warning"
            }`}
          >
            <p className="text-sm font-medium">
              {booking.serviceOrderNumber
                ? ta("bookingFile.partnerBooking", {
                    order: booking.serviceOrderNumber,
                    plate: booking.partnerVehiclePlate ?? "",
                  })
                : ta("bookingFile.partnerWaiting")}
            </p>
            {/* The partner's order form, scanned with the booking (D40). */}
            <ScanSection kind="SERVICE_ORDER" targetId={booking.id} level={3} collapsible />
          </div>
        )}
        {(booking.flightNumber || booking.customerNote) && (
          <dl className="bg-background rounded-card shadow-card space-y-2 border p-3 text-sm sm:px-4">
            {booking.flightNumber && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted">{ta("bookingFile.flightNumber")}</dt>
                <dd className="font-mono font-semibold">{booking.flightNumber}</dd>
              </div>
            )}
            {booking.customerNote && (
              <div>
                <dt className="text-muted">{ta("bookingFile.customerNote")}</dt>
                <dd className="whitespace-pre-line">{booking.customerNote}</dd>
              </div>
            )}
          </dl>
        )}
        {booking.createdByStaffName && (
          <p className="text-muted text-sm">
            {ta("bookingActions.createdByStaff", { name: booking.createdByStaffName })}
          </p>
        )}
        {booking.cancelledAt && booking.cancelReason && (
          <p role="note" className="border-danger border-l-4 py-2 pl-4 text-sm">
            {ta("bookingActions.cancelledOn", {
              date: formatDateTime(format, booking.cancelledAt),
              reason: tr(`cancel.${booking.cancelReason as (typeof CANCEL_REASONS)[number]}`),
            })}
            {booking.cancelNote && (
              <span className="block whitespace-pre-line">{booking.cancelNote}</span>
            )}
          </p>
        )}

        {/* The steps of the day, in order: done ones ticked, the next one points to where it is done. */}
        {steps.length > 0 && (
          <section
            aria-labelledby="steps"
            className={`bg-background rounded-card shadow-card border-t-accent space-y-3 border border-t-4 p-4 max-md:-order-1 sm:p-5`}
          >
            <h2 id="steps" className={SECTION_TITLE}>
              {ta(pickedUp ? "bookingFile.stepsReturn" : "bookingFile.stepsPickup")}
            </h2>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {steps.map((s, i) => {
                const isNext = !s.done && steps.findIndex((x) => !x.done) === i;
                return (
                  <li
                    key={s.key}
                    className={`rounded-control flex items-start gap-2 border p-2.5 text-sm ${
                      isNext
                        ? "border-accent bg-surface font-semibold"
                        : s.done
                          ? "text-muted max-md:hidden"
                          : ""
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        s.done ? "bg-selected text-selected-foreground" : "border"
                      }`}
                    >
                      {s.done ? "✓" : i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block">{s.label}</span>
                      {!s.done && s.action && (
                        <span data-tour={`${s.key}-seen`} className="mt-1 block">
                          {s.action}
                        </span>
                      )}
                      {isNext && s.href && (
                        <a
                          href={s.href}
                          className="text-link inline-flex min-h-11 items-center text-sm font-medium underline"
                        >
                          {ta("bookingFile.doIt")}
                        </a>
                      )}
                    </span>
                    <span className="sr-only">
                      {s.done
                        ? ta("bookingFile.stepDone")
                        : isNext
                          ? ta("bookingFile.stepNext")
                          : ""}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Another driver during the rental (owner request): one click from the booking, an
            amendment underneath, then both sides sign again. */}
        {contract?.canSign && !returned && (
          <AmendmentForm driverOnly action={amendContractAction.bind(null, booking.id)} />
        )}

        {/* The customer asked to cancel: first thing staff sees on the booking. */}
        {cancellationRequest && (
          <section
            id="cancel-request"
            aria-labelledby="cancel-request-title"
            className="border-l-danger bg-background rounded-card shadow-card scroll-mt-24 space-y-3 border border-l-4 p-4 sm:p-5"
          >
            <h2 id="cancel-request-title" className={SECTION_TITLE}>
              {ta("cancelRequest.title")}
            </h2>
            <p>
              {ta("cancelRequest.asked", {
                name: booking.user.name,
                date: formatDateTime(format, cancellationRequest.createdAt),
              })}
            </p>
            {cancellationRequest.message && (
              <blockquote className="border-l-2 pl-3 whitespace-pre-line">
                {cancellationRequest.message}
              </blockquote>
            )}
            <p className="font-medium">
              {ta("cancelRequest.fee", {
                percent: RENTAL_POLICY.cancellationFeePercent,
                fee: formatCents(
                  format,
                  cancellationFeeCents(cancellationRequest.booking.totalCents),
                ),
              })}
            </p>
            <p className="text-muted text-sm">{ta("cancelRequest.refundNote")}</p>
            {/* Asked in time (CGL art. 11): a right, recorded by staff, never refused. */}
            <div className="flex flex-wrap gap-3">
              <ActionButton
                variant="danger"
                label={ta("cancelRequest.accept")}
                confirm={ta("cancelRequest.acceptConfirm")}
                action={acceptCancellationRequestAction.bind(null, booking.id)}
              />
            </div>
          </section>
        )}
        {/* A customer's discount request: answered right here (owner request), whatever the
            booking's status: payment waits for the answer. */}
        {booking.discountRequests[0] && (
          <section
            id="discount-request"
            aria-labelledby="discount-request-title"
            className="border-l-warning bg-background rounded-card shadow-card scroll-mt-24 space-y-3 border border-l-4 p-4 sm:p-5"
          >
            <h2 id="discount-request-title" className={SECTION_TITLE}>
              {ta("bookingActions.discountRequestTitle")}
            </h2>
            <p className="text-sm">
              {ta("bookingActions.discountRequest", {
                percent: booking.discountRequests[0].percent,
                total: formatCents(format, booking.discountRequests[0].totalCents),
              })}
            </p>
            {allowed("MARKETING") ? (
              <div className="flex flex-wrap gap-3">
                <ActionButton
                  variant="primary"
                  label={ta("bookingActions.discountAccept")}
                  confirm={ta("bookingActions.discountAcceptConfirm")}
                  action={decideDiscountRequestAction.bind(
                    null,
                    booking.discountRequests[0].id,
                    true,
                  )}
                />
                <ActionButton
                  label={ta("bookingActions.discountReject")}
                  confirm={ta("bookingActions.discountRejectConfirm")}
                  action={decideDiscountRequestAction.bind(
                    null,
                    booking.discountRequests[0].id,
                    false,
                  )}
                />
              </div>
            ) : (
              <Link href="/admin/discounts" className="text-link text-sm underline">
                {ta("bookingActions.discountRequestLink")}
              </Link>
            )}
          </section>
        )}
        {/* A discount the booking could get now: the agency may grant it (owner request). */}
        {agencyOffer && !booking.discountRequests[0] && allowed("MARKETING") && (
          <section
            id="discount-offer"
            aria-labelledby="discount-offer-title"
            className="border-l-info bg-background rounded-card shadow-card scroll-mt-24 space-y-3 border border-l-4 p-4 sm:p-5"
          >
            <h2 id="discount-offer-title" className={SECTION_TITLE}>
              {ta("bookingActions.offerTitle")}
            </h2>
            <p className="text-sm">
              {ta("bookingActions.offerLine", {
                percent: agencyOffer.discount.percent,
                total: formatCents(format, agencyOffer.totalCents),
                previous: formatCents(format, agencyOffer.previousTotalCents),
              })}
            </p>
            <ActionButton
              variant="primary"
              label={ta("bookingActions.offerApply")}
              confirm={ta("bookingActions.offerApplyConfirm")}
              action={applyAgencyOfferAction.bind(null, booking.id)}
            />
          </section>
        )}
        <div className={`bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-5`}>
          <div id="deposit" className="scroll-mt-24 space-y-3 text-sm">
            <h2 className={SECTION_TITLE}>{ta("bookingFile.depositTitle")}</h2>
            <p>
              {ta(`deposit.status.${booking.depositStatus}`, {
                amount: formatCents(format, booking.depositCents),
                kept: formatCents(format, booking.depositCapturedCents ?? 0),
              })}
              {booking.youngDriver && <> {ta("deposit.youngDriver")}</>}
            </p>
            {booking.depositStatus === "HELD" && booking.depositHeldUntil && (
              <p
                className={
                  booking.depositHeldUntil < endOrOpen(booking.endAt) ? "text-danger" : undefined
                }
              >
                {ta(
                  booking.depositHeldUntil < endOrOpen(booking.endAt)
                    ? "deposit.holdEndsEarly"
                    : "deposit.holdEnds",
                  { date: formatDateTime(format, booking.depositHeldUntil) },
                )}
              </p>
            )}
            <div className="flex flex-wrap items-end gap-4">
              {needsDeposit(booking) && !pickedUp && (
                <ActionButton
                  label={ta("deposit.allowOnSite")}
                  confirm={ta("deposit.allowOnSiteConfirm")}
                  action={allowOnSiteDepositAction.bind(null, booking.id)}
                />
              )}
              {booking.depositStatus === "HELD" && (!pickedUp || returned) && (
                <ActionButton
                  label={ta("deposit.release")}
                  confirm={ta("deposit.releaseConfirm")}
                  action={releaseDepositAction.bind(null, booking.id)}
                />
              )}
              {booking.depositStatus === "HELD" && pickedUp && (
                <DepositCaptureForm action={captureDepositAction.bind(null, booking.id)} />
              )}
            </div>
          </div>
          {payable && (
            <div id="payment" className="scroll-mt-24 space-y-2 border-t pt-4">
              <h2 className={SECTION_TITLE}>{ta("bookingFile.paymentTitle")}</h2>
              <PaymentForm
                total={formatCents(format, booking.totalCents)}
                action={recordPaymentAction.bind(null, booking.id)}
              />
            </div>
          )}
          {(canExtend || extensions.length > 0) && (
            // Folded while nothing is asked: the day's steps stay the first thing in view.
            <details
              id="extensions"
              open={extensions.length > 0}
              className="scroll-mt-24 space-y-3 border-t pt-4 text-sm"
            >
              <summary className={`${DISCLOSURE} text-base`}>{ta("extension.title")}</summary>
              {extensions.map((e) => (
                <div key={e.id} className="space-y-2">
                  <p>
                    {ta(`extension.line.${e.status}`, {
                      from: when(e.previousEndAt),
                      to: when(e.newEndAt),
                      days: e.extraDays,
                      extra: formatCents(format, e.extraCents),
                    })}
                    {e.decidedByName ? (
                      <> {ta("extension.decidedBy", { name: e.decidedByName })}</>
                    ) : (
                      e.status === "APPROVED" && <> {ta("extension.automatic")}</>
                    )}
                  </p>
                  {e.status === "REQUESTED" && (
                    <div className="flex flex-wrap gap-3">
                      <ActionButton
                        variant="primary"
                        label={ta("extension.approve")}
                        confirm={ta("extension.approveConfirm")}
                        action={decideExtensionAction.bind(null, e.id, true)}
                      />
                      <ActionButton
                        variant="danger"
                        label={ta("extension.reject")}
                        confirm={ta("extension.rejectConfirm")}
                        action={decideExtensionAction.bind(null, e.id, false)}
                      />
                    </div>
                  )}
                  {e.status === "APPROVED" &&
                    e.billedSeparately &&
                    (e.invoice ? (
                      <p>{ta("extension.paid")}</p>
                    ) : (
                      <PaymentForm
                        total={formatCents(format, e.extraCents)}
                        label={ta("extension.pay", { total: formatCents(format, e.extraCents) })}
                        action={recordExtensionPaymentAction.bind(null, e.id)}
                      />
                    ))}
                </div>
              ))}
              {canExtend && booking.endAt && (
                <ExtensionForm
                  action={extendBookingAction.bind(null, booking.id)}
                  defaults={agencyParts(new Date(booking.endAt.getTime() + 86_400_000))}
                  labels={{
                    date: ta("extension.date"),
                    time: ta("extension.time"),
                    submit: ta("extension.submit"),
                    errors: { ...extensionErrors, default: ta("errors.statusChanged") },
                  }}
                />
              )}
            </details>
          )}
          {booking.payments.map((p) => (
            <p key={p.id} className="text-sm">
              {p.method === "ONLINE"
                ? ta("payment.recordedOnline", {
                    date: formatDateTime(format, p.paidAt),
                    amount: formatCents(format, p.amountCents),
                  })
                : ta("payment.recorded", {
                    date: formatDateTime(format, p.paidAt),
                    amount: formatCents(format, p.amountCents),
                    method: ta(`payment.method.${p.method}`),
                    name: p.recordedByName,
                  })}
            </p>
          ))}
          {paid && paidCents !== booking.totalCents && paidCents > 0 && (
            // Dates or price changed after payment: what the counter still has to settle.
            <p role="note" className="border-danger border-l-4 py-2 pl-4 text-sm">
              {ta(
                paidCents < booking.totalCents
                  ? "bookingFile.balanceDue"
                  : "bookingFile.balanceRefund",
                {
                  paid: formatCents(format, paidCents),
                  total: formatCents(format, booking.totalCents),
                  diff: formatCents(format, Math.abs(booking.totalCents - paidCents)),
                },
              )}
            </p>
          )}
          <InvoiceLinks bookingId={booking.id} />
          {paid && allowed("PAYMENTS") && (
            <details className="space-y-3 border-t pt-4 text-sm">
              <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                {ta("bookingFile.correctInvoice")}
              </summary>
              <p className="text-muted">{ta("bookingFile.correctInvoiceHint")}</p>
              <ActionButton
                label={ta("bookingFile.correctInvoice")}
                confirm={ta("bookingFile.correctInvoiceConfirm")}
                action={correctInvoiceAction.bind(null, booking.id, locale)}
              />
            </details>
          )}
          {reschedulable && (
            <details id="reschedule" className="scroll-mt-24 space-y-3 border-t pt-4 text-sm">
              <summary className={`${DISCLOSURE} text-base`}>
                {ta("bookingFile.rescheduleTitle")}
              </summary>
              <p className="text-muted">
                {ta("bookingFile.rescheduleHint", {
                  rate: formatCents(format, booking.dailyRateCents),
                })}
              </p>
              <RescheduleForm
                action={rescheduleBookingAction.bind(null, booking.id, locale)}
                defaults={{
                  start: agencyParts(booking.startAt),
                  end: agencyParts(
                    booking.endAt ?? new Date(booking.startAt.getTime() + 86_400_000),
                  ),
                  rate: format.number(booking.dailyRateCents / 100, {
                    minimumFractionDigits: 2,
                    useGrouping: false,
                  }),
                }}
                labels={{
                  departure: ta("bookingFile.departure"),
                  return: ta("bookingFile.return"),
                  date: ta("extension.date"),
                  time: ta("extension.time"),
                  rate: ta("bookingFile.rescheduleRate"),
                  rateNote: ta("bookingFile.rescheduleRateNote"),
                  submit: ta("bookingFile.rescheduleSubmit"),
                  confirm: ta("bookingFile.rescheduleConfirm"),
                  done: ta("bookingFile.rescheduleDone"),
                  errors: Object.fromEntries(
                    (
                      [
                        "rescheduleInvalid",
                        "rescheduleSame",
                        "rescheduleClosed",
                        "rescheduleExtended",
                        "rescheduleUnavailable",
                        "invalidRate",
                        "rateNoteRequired",
                        "statusChanged",
                      ] as const
                    ).map((k) => [k, ta(`errors.${k}`)]),
                  ),
                }}
              />
            </details>
          )}
          {reschedulable && (
            <details id="change-vehicle" className="scroll-mt-24 space-y-3 border-t pt-4 text-sm">
              <summary className={`${DISCLOSURE} text-base`}>
                {ta("bookingFile.changeVehicleTitle")}
              </summary>
              <p className="text-muted">{ta("bookingFile.changeVehicleHint")}</p>
              <VehicleChangeForm
                action={changeBookingVehicleAction.bind(null, booking.id, locale)}
                vehicles={replacements.map((v) => ({
                  id: v.id,
                  label: ta("bookingFile.changeVehicleOption", {
                    name: `${v.brand} ${v.model}`,
                    plate: v.plate,
                    rate: formatCents(format, v.dailyRateCents),
                  }),
                }))}
                canReprice={!booking.billedToPartner && booking.endAt !== null}
                labels={{
                  vehicle: ta("bookingFile.changeVehicleField"),
                  none: ta("bookingFile.changeVehicleNone"),
                  reprice: ta("bookingFile.changeVehicleReprice"),
                  repriceHint: ta("bookingFile.changeVehicleRepriceHint", {
                    total: formatCents(format, booking.totalCents),
                  }),
                  submit: ta("bookingFile.changeVehicleSubmit"),
                  confirm: ta("bookingFile.changeVehicleConfirm"),
                  done: ta("bookingFile.changeVehicleDone"),
                  errors: Object.fromEntries(
                    (
                      [
                        "vehicleChangeSame",
                        "vehicleChangeUnavailable",
                        "vehicleChangeYoungDriver",
                        "rescheduleClosed",
                        "rescheduleExtended",
                        "statusChanged",
                      ] as const
                    ).map((k) => [k, ta(`errors.${k}`)]),
                  ),
                }}
              />
            </details>
          )}
        </div>
      </header>

      {/* Driver's licence and identity photos (optional, kept a year after the rental, D41). */}
      <section
        aria-labelledby="driver-papers"
        className={`bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5 print:hidden`}
      >
        <h2 id="driver-papers" className={SECTION_TITLE}>
          {tdocs("title")}
        </h2>
        {/* Both open, each with its scan button in sight (owner: adding a photo must be obvious). */}
        <div className="grid gap-3 md:grid-cols-2">
          {(["DRIVER_LICENSE", "IDENTITY_DOCUMENT"] as const).map((kind) => (
            <div key={kind} className="bg-surface rounded-card p-4">
              <ScanSection kind={kind} targetId={booking.id} level={3} />
            </div>
          ))}
        </div>
      </section>

      {/* Who has signed the current version, and the agency's own signature one click away. */}
      <ContractCard href={`/admin/bookings/${booking.id}/contract`} file={contract} side="agency" />

      {KINDS.map((kind) => {
        const done = booking.inspections.find((i) => i.kind === kind);
        if (done) {
          return (
            <InspectionView key={kind} inspection={done}>
              {/* Damage noticed at return is tied to this report: the customer sees it too. */}
              {kind === "RETURN" && (
                <details>
                  <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                    {t("addDamageFound")}
                  </summary>
                  <div className="mt-4">
                    <DamageForm vehicleId={booking.vehicle.id} inspectionId={done.id} />
                  </div>
                </details>
              )}
            </InspectionView>
          );
        }
        const blocked = checkInspectable(
          {
            ...booking,
            licenseVerified,
            depositSecured: isDepositSecured(booking.depositStatus),
            // A courtesy car is paid by the partner at the reception (same rule as the server).
            paid: paid || booking.billedToPartner,
            extensionsPaid,
            vehicleInService: booking.vehicle.inService,
            inspectionValid,
          },
          kind,
        );
        return (
          <section
            key={kind}
            id={`inspection-${kind}`}
            className={`${PANEL_CLASS} scroll-mt-24 space-y-4`}
          >
            <h2 className={SECTION_TITLE}>{t(`kind.${kind}`)}</h2>
            {blocked ? (
              // What stops the handover, said plainly: it is the next thing to fix.
              <>
                <p role="note" className="border-danger text-danger border-l-4 py-2 pl-4">
                  {t(`errors.${blocked}`)}
                </p>
                {/* Not paid yet: cashed right here, then the handover opens (owner request). */}
                {blocked === "paymentMissing" && payable && (
                  <PaymentForm
                    total={formatCents(format, booking.totalCents)}
                    action={recordPaymentAction.bind(null, booking.id)}
                  />
                )}
              </>
            ) : (
              <InspectionForm
                bookingId={booking.id}
                kind={kind}
                // Back before the planned end: said on the form, with the repricing option.
                plannedEnd={
                  kind === "RETURN" &&
                  booking.endAt &&
                  earlyReturnEnd({ startAt: booking.startAt, endAt: booking.endAt }, now)
                    ? when(booking.endAt)
                    : undefined
                }
              />
            )}
          </section>
        );
      })}
      {can("CANCELLED") && (
        <section
          aria-labelledby="cancel"
          className="border-danger bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5"
        >
          <h2 id="cancel" className={`${SECTION_TITLE} text-danger scroll-mt-24`}>
            {ta("bookingFile.cancelTitle")}
          </h2>
          <p className="text-muted text-sm">{ta("bookingFile.cancelHint")}</p>
          <ReasonForm
            label={ta("bookingActions.cancel")}
            submit={ta("bookingActions.cancelSubmit")}
            reasons={CANCEL_REASONS.map((r) => ({ value: r, label: tr(`cancel.${r}`) }))}
            action={cancelBookingAction.bind(null, booking.id)}
          />
        </section>
      )}
    </article>
  );
}
