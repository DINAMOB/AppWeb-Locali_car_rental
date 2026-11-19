import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { DepositCaptureForm } from "@/components/admin/deposit-capture-form";
import { PaymentForm } from "@/components/admin/payment-form";
import { ExtensionForm } from "@/components/extension-form";
import { ReasonForm } from "@/components/admin/reason-form";
import { ContractCard } from "@/components/contract-document";
import { DamageForm, InspectionForm } from "@/components/fleet-care/forms";
import { InspectionView } from "@/components/fleet-care/views";
import { InvoiceLinks } from "@/components/invoice-links";
import { Loading } from "@/components/loading";
import { ACTION_LINK, LABEL, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { CANCEL_REASONS } from "@/lib/admin-action";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { checkAdminTransition } from "@/lib/booking-status";
import { agencyToday, checkInspectable, type InspectionKind } from "@/lib/fleet-care";
import { insuranceCovers } from "@/lib/maintenance";
import { isDepositSecured, needsDeposit } from "@/lib/deposit";
import { agencyParts, isExtendable } from "@/lib/extension";
import { formatCents } from "@/lib/money";
import { cancellationFeeCents } from "@/lib/cancellation-request";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { requireAdmin } from "@/server/auth";
import { getPendingCancellation } from "@/server/cancellation-requests";
import { getContract } from "@/server/contracts";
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
  rejectCancellationRequestAction,
  releaseDepositAction,
} from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("bookings") };
}

export default function AdminBookingPage({ params }: PageProps<"/[locale]/admin/bookings/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <BookingFile params={params} />
    </Suspense>
  );
}

const KINDS: InspectionKind[] = ["PICKUP", "RETURN"];

async function BookingFile({ params }: Pick<PageProps<"/[locale]/admin/bookings/[id]">, "params">) {
  await requireAdmin("BOOKINGS");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const [t, ta, tacc, tr, format, booking] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("Account"),
    getTranslations("Reasons"),
    getFormatter(),
    getBookingInspections(id),
  ]);
  if (!booking) notFound();
  const licenseVerified = booking.user.licenseVerifiedAt !== null;
  const pickedUp = booking.inspections.some((i) => i.kind === "PICKUP");
  const returned = booking.inspections.some((i) => i.kind === "RETURN");
  const paid = booking.invoices.length > 0;
  const payable = booking.status === "CONFIRMED" && !paid;
  const [contract, extensions, cancellationRequest] = await Promise.all([
    getContract(booking.id),
    listBookingExtensions(booking.id),
    getPendingCancellation(booking.id),
  ]);
  const extensionsPaid = !extensions.some(
    (e) => e.status === "APPROVED" && e.billedSeparately && !e.invoice,
  );
  const canExtend =
    isExtendable({ status: booking.status, returned }) &&
    !extensions.some((e) => e.status === "REQUESTED");
  const when = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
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

  return (
    <article className="space-y-10">
      <header className="space-y-3">
        <Link href="/admin/bookings" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {ta("bookings")}
        </Link>
        <p className={`${LABEL} text-muted font-mono`}>{booking.reference}</p>
        <h1 className={PAGE_TITLE}>
          <Link href={`/admin/vehicles/${booking.vehicle.id}`} className="hover:text-link">
            {booking.vehicle.brand} {booking.vehicle.model}
          </Link>{" "}
          <span className="text-muted font-mono text-base">{booking.vehicle.plate}</span>
        </h1>
        <p className="text-sm">
          {booking.user.name} ·{" "}
          {format.dateTimeRange(booking.startAt, booking.endAt, DATE_TIME_FORMAT)} ·{" "}
          {tacc(`status.${booking.status}`)}
        </p>
        {/* Amounts frozen at booking time: editing the vehicle does not change them. */}
        <p className="text-sm tabular-nums">
          {ta("bookingActions.amounts", {
            rate: formatCents(format, booking.dailyRateCents),
            deposit: formatCents(format, booking.depositCents),
            total: formatCents(format, booking.totalCents),
          })}
          {booking.discountPercent !== null && (
            <>
              {" · "}
              {ta("bookingActions.discount", {
                percent: booking.discountPercent,
                amount: formatCents(format, booking.discountCents),
              })}
            </>
          )}
        </p>
        {booking.createdByStaffName && (
          <p className="text-muted text-sm">
            {ta("bookingActions.createdByStaff", { name: booking.createdByStaffName })}
          </p>
        )}
        {booking.cancelledAt && booking.cancelReason && (
          <p role="note" className="border-danger border-l-4 py-2 pl-4 text-sm">
            {ta("bookingActions.cancelledOn", {
              date: format.dateTime(booking.cancelledAt, DATE_TIME_FORMAT),
              reason: tr(`cancel.${booking.cancelReason as (typeof CANCEL_REASONS)[number]}`),
            })}
            {booking.cancelNote && (
              <span className="block whitespace-pre-line">{booking.cancelNote}</span>
            )}
          </p>
        )}
        <p className="text-sm">
          {booking.user.email} · {ta("fieldLabel", { label: tacc("license") })}{" "}
          <span className={licenseVerified ? undefined : "text-danger"}>
            {tacc(licenseVerified ? "licenseVerified" : "licenseNotVerified")}
          </span>{" "}
          {!licenseVerified && (
            <Link href="/admin/verifications" className="text-link underline">
              {ta("verifications")}
            </Link>
          )}
        </p>
        {/* The customer asked to cancel: first thing staff sees on the booking. */}
        {cancellationRequest && (
          <section
            aria-labelledby="cancel-request"
            className="border-danger bg-surface rounded-card space-y-3 border-l-4 p-4"
          >
            <h2 id="cancel-request" className={SECTION_TITLE}>
              {ta("cancelRequest.title")}
            </h2>
            <p>
              {ta("cancelRequest.asked", {
                name: booking.user.name,
                date: format.dateTime(cancellationRequest.createdAt, DATE_TIME_FORMAT),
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
            <div className="flex flex-wrap gap-3">
              <ActionButton
                variant="danger"
                label={ta("cancelRequest.accept")}
                confirm={ta("cancelRequest.acceptConfirm")}
                action={acceptCancellationRequestAction.bind(null, booking.id)}
              />
              <ActionButton
                variant="secondary"
                label={ta("cancelRequest.reject")}
                confirm={ta("cancelRequest.rejectConfirm")}
                action={rejectCancellationRequestAction.bind(null, booking.id)}
              />
            </div>
          </section>
        )}
        {booking.status === "PENDING" && booking.discountRequests[0] && (
          <div role="note" className="border-accent space-y-2 border-l-4 py-2 pl-4 text-sm">
            <p>
              {ta("bookingActions.discountRequest", {
                percent: booking.discountRequests[0].percent,
                total: formatCents(format, booking.discountRequests[0].totalCents),
              })}
            </p>
            <Link href="/admin/discounts" className="text-link underline">
              {ta("bookingActions.discountRequestLink")}
            </Link>
          </div>
        )}
        <div className="space-y-3 border-t pt-3 text-sm">
          <p>
            {ta(`deposit.status.${booking.depositStatus}`, {
              amount: formatCents(format, booking.depositCents),
              kept: formatCents(format, booking.depositCapturedCents ?? 0),
            })}
            {booking.youngDriver && <> {ta("deposit.youngDriver")}</>}
          </p>
          {booking.depositStatus === "HELD" && booking.depositHeldUntil && (
            <p className={booking.depositHeldUntil < booking.endAt ? "text-danger" : undefined}>
              {ta(
                booking.depositHeldUntil < booking.endAt
                  ? "deposit.holdEndsEarly"
                  : "deposit.holdEnds",
                { date: format.dateTime(booking.depositHeldUntil, DATE_TIME_FORMAT) },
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
        {(payable || can("CANCELLED")) && (
          <div className="flex flex-wrap gap-4 pt-2">
            {payable && (
              <PaymentForm
                total={formatCents(format, booking.totalCents)}
                action={recordPaymentAction.bind(null, booking.id)}
              />
            )}
            {can("CANCELLED") && (
              <ReasonForm
                label={ta("bookingActions.cancel")}
                submit={ta("bookingActions.cancelSubmit")}
                reasons={CANCEL_REASONS.map((r) => ({ value: r, label: tr(`cancel.${r}`) }))}
                action={cancelBookingAction.bind(null, booking.id)}
              />
            )}
          </div>
        )}
        {(canExtend || extensions.length > 0) && (
          <section className="space-y-3 border-t pt-3 text-sm">
            <h2 className={SECTION_TITLE}>{ta("extension.title")}</h2>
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
            {canExtend && (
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
          </section>
        )}
        {booking.payments.map((p) => (
          <p key={p.id} className="text-sm">
            {p.method === "ONLINE"
              ? ta("payment.recordedOnline", {
                  date: format.dateTime(p.paidAt, DATE_TIME_FORMAT),
                  amount: formatCents(format, p.amountCents),
                })
              : ta("payment.recorded", {
                  date: format.dateTime(p.paidAt, DATE_TIME_FORMAT),
                  amount: formatCents(format, p.amountCents),
                  method: ta(`payment.method.${p.method}`),
                  name: p.recordedByName,
                })}
          </p>
        ))}
        <InvoiceLinks bookingId={booking.id} />
      </header>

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
            paid,
            extensionsPaid,
            vehicleInService: booking.vehicle.inService,
            insuranceValid: insuranceCovers(
              booking.vehicle.insuranceExpiresOn,
              agencyToday(booking.endAt),
            ),
          },
          kind,
        );
        return (
          <section key={kind} className="space-y-4">
            <h2 className={SECTION_TITLE}>{t(`kind.${kind}`)}</h2>
            {blocked ? (
              // What stops the handover, said plainly: it is the next thing to fix.
              <p role="note" className="border-danger text-danger border-l-4 py-2 pl-4">
                {t(`errors.${blocked}`)}
              </p>
            ) : (
              <InspectionForm bookingId={booking.id} kind={kind} />
            )}
          </section>
        );
      })}
    </article>
  );
}
