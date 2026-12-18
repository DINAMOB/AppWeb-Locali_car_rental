import { getFormatter, getTranslations } from "next-intl/server";
import { ClientEmail } from "@/components/admin/client-email";
import { ScanSection } from "@/components/admin/scan-section";
import { VehicleImage } from "@/components/vehicle-image";
import { RentalPlaces } from "@/components/rental-places";
import { LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { CANCEL_REASONS } from "@/lib/admin-action";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import type { getRentalPlaces } from "@/server/contracts";
import type { BookingFileData } from "./state";
import { getWhen } from "./when";

/** Who, when, which car, how much; then the partner's order, the customer's note, who cancelled. */
export async function BookingFacts({
  booking,
  places,
  fleet,
}: {
  booking: BookingFileData;
  places: Awaited<ReturnType<typeof getRentalPlaces>>;
  /** May open the vehicle page (FLEET): else the car's name without a link (no 404). */
  fleet: boolean;
}) {
  const [ta, tr, format, when] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getFormatter(),
    getWhen(),
  ]);
  return (
    <>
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
          <dd className="mb-2 w-40">
            <VehicleImage
              src={booking.vehicle.imageUrl}
              sizes="10rem"
              kind={booking.vehicle.category}
            />
          </dd>
          <dd className="font-medium">
            {fleet ? (
              <Link
                href={`/admin/vehicles/${booking.vehicle.id}`}
                className="text-link inline-block py-0.5 underline-offset-2 hover:underline"
              >
                {booking.vehicle.brand} {booking.vehicle.model}
              </Link>
            ) : (
              <span className="inline-block py-0.5">
                {booking.vehicle.brand} {booking.vehicle.model}
              </span>
            )}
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
              {ta(o.unit === "RENTAL" ? "bookingFile.package" : "bookingFile.option", {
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
          {booking.partnerRepairOrder && (
            <p className="text-sm">
              {ta("bookingFile.partnerRepairOrder", { number: booking.partnerRepairOrder })}
            </p>
          )}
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
    </>
  );
}
