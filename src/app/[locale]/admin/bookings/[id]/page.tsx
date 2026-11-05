import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { PaymentForm } from "@/components/admin/payment-form";
import { ReasonForm } from "@/components/admin/reason-form";
import { ContractLink } from "@/components/contract-document";
import { DamageForm, InspectionForm } from "@/components/fleet-care/forms";
import { InspectionView } from "@/components/fleet-care/views";
import { InvoiceLinks } from "@/components/invoice-links";
import { Loading } from "@/components/loading";
import { ACTION_LINK, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { CANCEL_REASONS } from "@/lib/admin-action";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { checkAdminTransition } from "@/lib/booking-status";
import { checkInspectable, type InspectionKind } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { getBookingInspections } from "@/server/fleet-care";
import { cancelBookingAction, confirmBookingAction } from "./actions";

export default function AdminBookingPage({ params }: PageProps<"/[locale]/admin/bookings/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <BookingFile params={params} />
    </Suspense>
  );
}

const KINDS: InspectionKind[] = ["PICKUP", "RETURN"];

async function BookingFile({ params }: Pick<PageProps<"/[locale]/admin/bookings/[id]">, "params">) {
  await requireAdmin();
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
        <h1 className="text-3xl">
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
          {booking.user.email} · {tacc("license")} :{" "}
          <span className={licenseVerified ? undefined : "text-danger"}>
            {tacc(licenseVerified ? "licenseVerified" : "licenseNotVerified")}
          </span>{" "}
          {!licenseVerified && (
            <Link href="/admin/verifications" className="text-link underline">
              {ta("verifications")}
            </Link>
          )}
        </p>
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
        {(can("CONFIRMED") || can("CANCELLED")) && (
          <div className="flex flex-wrap gap-4 pt-2">
            {can("CONFIRMED") && (
              <PaymentForm
                total={formatCents(format, booking.totalCents)}
                action={confirmBookingAction.bind(null, booking.id)}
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
        {booking.payments.map((p) => (
          <p key={p.id} className="text-sm">
            {ta("payment.recorded", {
              date: format.dateTime(p.paidAt, DATE_TIME_FORMAT),
              amount: formatCents(format, p.amountCents),
              method: ta(`payment.method.${p.method}`),
              name: p.recordedByName,
            })}
          </p>
        ))}
        <ContractLink href={`/admin/bookings/${booking.id}/contract`} />
        <InvoiceLinks bookingId={booking.id} />
      </header>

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
        const blocked = checkInspectable({ ...booking, licenseVerified }, kind);
        return (
          <section key={kind} className="space-y-4">
            <h2 className="text-xl">{t(`kind.${kind}`)}</h2>
            {blocked ? (
              <p className="text-muted">{t(`errors.${blocked}`)}</p>
            ) : (
              <InspectionForm bookingId={booking.id} kind={kind} />
            )}
          </section>
        );
      })}
    </article>
  );
}
