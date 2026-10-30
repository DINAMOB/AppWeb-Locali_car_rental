import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ContractLink } from "@/components/contract-document";
import { InspectionView } from "@/components/fleet-care/views";
import { InvoiceLinks } from "@/components/invoice-links";
import { Loading } from "@/components/loading";
import { ACTION_LINK, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { requireUser } from "@/server/auth";
import { getCustomerBookingFile } from "@/server/fleet-care";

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

/** The customer's copy of the condition reports of one of their bookings. */
async function BookingReports({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/account/bookings/[id]">, "params" | "searchParams">) {
  const { user } = await requireUser();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const [t, ta, tb, format, booking] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Account"),
    getTranslations("Booking"),
    getFormatter(),
    // Filtered by the session's user id: someone else's booking is a 404.
    getCustomerBookingFile(user.id, id),
  ]);
  if (!booking) notFound();
  // Set by the booking Server Action right after the order.
  const justBooked = query.booked === "1" && booking.status === "PENDING";

  return (
    <article className="space-y-10">
      {justBooked && (
        <section
          role="status"
          className="bg-surface border-accent rounded-card space-y-2 border-l-4 p-4"
        >
          <h2 className="font-semibold">{tb("booked.title")}</h2>
          <p>{tb("booked.text", { reference: booking.reference })}</p>
          <p className="text-sm">{tb("booked.next")}</p>
        </section>
      )}
      <header className="space-y-3">
        <Link href="/account/bookings" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {ta("bookings")}
        </Link>
        <p className={`${LABEL} text-muted font-mono`}>{booking.reference}</p>
        <h1 className="text-3xl">
          {booking.vehicle.brand} {booking.vehicle.model}{" "}
          <span className="text-muted font-mono text-base">{booking.vehicle.plate}</span>
        </h1>
        <p className="text-sm">
          {format.dateTimeRange(booking.startAt, booking.endAt, DATE_TIME_FORMAT)} ·{" "}
          {ta(`status.${booking.status}`)}
        </p>
        <InvoiceLinks bookingId={booking.id} customerId={user.id} />
        <p className="text-muted max-w-prose text-sm">{t("customerIntro")}</p>
        <ContractLink href={`/account/bookings/${booking.id}/contract`} />
      </header>

      {booking.inspections.length === 0 ? (
        <p>{t("noReportYet")}</p>
      ) : (
        booking.inspections.map((i) => <InspectionView key={i.id} inspection={i} />)
      )}
    </article>
  );
}
