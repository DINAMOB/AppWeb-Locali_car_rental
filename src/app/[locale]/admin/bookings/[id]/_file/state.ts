// Where a booking stands, read once for every block of its file (page.tsx). Pure: no session, no
// translation, the same rules as the server checks (checkInspectable, checkAdminTransition).
import { checkAdminTransition, phaseOf } from "@/lib/booking-status";
import { isDepositSecured } from "@/lib/deposit";
import { isExtendable } from "@/lib/extension";
import { agencyToday, checkInspectable, type InspectionKind } from "@/lib/fleet-care";
import { inspectionCovers } from "@/lib/maintenance";
import type { listBookingExtensions } from "@/server/extensions";
import type { getBookingInspections } from "@/server/fleet-care";

export type BookingFileData = NonNullable<Awaited<ReturnType<typeof getBookingInspections>>>;
export type BookingExtensions = Awaited<ReturnType<typeof listBookingExtensions>>;

export function bookingState(booking: BookingFileData, extensions: BookingExtensions, now: Date) {
  const licenseVerified = booking.user.licenseVerifiedAt !== null;
  const pickedUp = booking.inspections.some((i) => i.kind === "PICKUP");
  const returned = booking.inspections.some((i) => i.kind === "RETURN");
  const paid = booking.invoices.length > 0;
  const extensionsPaid = !extensions.some(
    (e) => e.status === "APPROVED" && e.billedSeparately && !e.invoice,
  );
  // Technical inspection valid until the planned return (inspectionCovers), else no keys.
  const inspectionValid = inspectionCovers(
    booking.vehicle.technicalInspectionDueOn,
    agencyToday(booking.endAt ?? booking.startAt),
  );

  /** What stops this key handover, null when it may go ahead (same rule as the server). */
  const handoverBlocker = (kind: InspectionKind) =>
    checkInspectable(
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

  const nextKind = !pickedUp ? ("PICKUP" as const) : !returned ? ("RETURN" as const) : null;

  return {
    licenseVerified,
    pickedUp,
    returned,
    paid,
    // SAV courtesy car: the partner is invoiced at the reception, nothing is cashed here (D40).
    payable: booking.status === "CONFIRMED" && !paid && !booking.billedToPartner,
    extensionsPaid,
    // A courtesy car lent without an end (SAV) is closed by its reception, never extended.
    canExtend:
      booking.endAt !== null &&
      isExtendable({ status: booking.status, returned }) &&
      !extensions.some((e) => e.status === "REQUESTED"),
    // Rental payments only (an extension billed apart has its own), against the current total.
    paidCents: booking.payments
      .filter((p) => p.extensionId === null)
      .reduce((sum, p) => sum + p.amountCents, 0),
    // New dates on a booking never extended (D36); once the car is out, only its return moves.
    reschedulable:
      (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
      !returned &&
      extensions.length === 0,
    // Another car until the keys go out (D46).
    vehicleChangeable:
      (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
      !pickedUp &&
      extensions.length === 0,
    active: booking.status === "CONFIRMED" || booking.status === "PENDING",
    cancellable: checkAdminTransition({ status: booking.status, pickedUp }, "CANCELLED") === null,
    phase: phaseOf(booking, now),
    inspectionValid,
    vehicleReady: booking.vehicle.inService && inspectionValid,
    handoverBlocker,
    nextKind,
    // What stops the next key handover, from the day before the pick-up on (owner request: seen
    // at first glance, not only in the check at the bottom).
    nextBlocker:
      booking.status === "CONFIRMED" &&
      nextKind &&
      (nextKind === "RETURN" || booking.startAt.getTime() - now.getTime() < 86_400_000)
        ? handoverBlocker(nextKind)
        : null,
  };
}

export type BookingState = ReturnType<typeof bookingState>;

/** A block of the booking file: white panel on the console ground. */
export const PANEL_CLASS = "bg-background rounded-card shadow-card border p-4 sm:p-5";
