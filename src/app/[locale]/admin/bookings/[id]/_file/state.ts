// Where a booking stands, read once for every block of its file (page.tsx). Pure: no session, no
// translation, the same rules as the server checks (checkInspectable, checkAdminTransition).
import { checkAdminTransition, phaseOf } from "@/lib/booking-status";
import { isDepositSecured } from "@/lib/deposit";
import { isExtendable, rentalWithoutSeparateExtensions } from "@/lib/extension";
import {
  agencyToday,
  checkInspectable,
  licenseVerifiedFor,
  type InspectionKind,
} from "@/lib/fleet-care";
import { inspectionCovers } from "@/lib/maintenance";
import { isPaperRental } from "@/lib/paper-booking";
import { chargesTotalCents } from "@/lib/return-charges";
import type { listBookingExtensions } from "@/server/extensions";
import type { getBookingInspections } from "@/server/fleet-care";

export type BookingFileData = NonNullable<Awaited<ReturnType<typeof getBookingInspections>>>;
export type BookingExtensions = Awaited<ReturnType<typeof listBookingExtensions>>;

export function bookingState(booking: BookingFileData, extensions: BookingExtensions, now: Date) {
  const licenseVerified = licenseVerifiedFor(booking);
  const pickedUp = booking.inspections.some((i) => i.kind === "PICKUP");
  const returned = booking.inspections.some((i) => i.kind === "RETURN");
  const paid = booking.invoices.length > 0;
  // Rental payments only (an extension billed apart has its own payment and invoice), against
  // the rental's own total: the booking's, less those extensions, plus the return fees (D59).
  const paidCents = booking.payments
    .filter((p) => p.extensionId === null)
    .reduce((sum, p) => sum + p.amountCents, 0);
  const rentalTotalCents =
    rentalWithoutSeparateExtensions(booking, extensions).totalCents +
    chargesTotalCents(booking.charges);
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
        paid: (paid && paidCents >= rentalTotalCents) || booking.billedToPartner,
        extensionsPaid,
        vehicleInService: booking.vehicle.inService,
        majorDamage: booking.vehicle._count.damages > 0,
        vehicleOut: booking.vehicle.bookings.length > 0,
        inspectionValid,
      },
      kind,
    );

  /** Keys given, contract not signed by both yet: signing is then the next step (D70). */
  const signAfterPickup = (signatures: { agency: unknown; customer: unknown } | undefined) =>
    pickedUp &&
    !returned &&
    booking.status === "CONFIRMED" &&
    // Signed on paper (D28).
    !isPaperRental(booking) &&
    !!signatures &&
    !(signatures.agency && signatures.customer);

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
    paidCents,
    rentalTotalCents,
    // New dates on a booking never extended (D36), or a courtesy car (D80, checkReschedule
    // decides); once the car is out, only its return moves.
    reschedulable:
      (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
      !returned &&
      (booking.billedToPartner || extensions.every((e) => e.status === "REJECTED")),
    // Another car until the keys go out (D46).
    vehicleChangeable:
      (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
      !pickedUp &&
      extensions.every((e) => e.status === "REJECTED"),
    active: booking.status === "CONFIRMED" || booking.status === "PENDING",
    cancellable: checkAdminTransition({ status: booking.status, pickedUp }, "CANCELLED") === null,
    phase: phaseOf(booking, now),
    inspectionValid,
    // Open major damage or the previous rental still out: not ready either (checkInspectable).
    vehicleReady:
      booking.vehicle.inService &&
      inspectionValid &&
      booking.vehicle._count.damages === 0 &&
      booking.vehicle.bookings.length === 0,
    handoverBlocker,
    signAfterPickup,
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

/**
 * The car came back without its odometer read: never a reason to keep it out, but still to do
 * (owner request 2026-12-28). Nothing is asked of a rental on paper (D28).
 */
export const returnMileageMissing = (booking: BookingFileData) =>
  !isPaperRental(booking) &&
  booking.inspections.some((i) => i.kind === "RETURN" && i.mileageKm === null);

/** Until the keys go out, the deposit and the payment are steps of the checklist. */
export const depositInSteps = (booking: BookingFileData, state: BookingState) =>
  state.active && !state.pickedUp && !booking.billedToPartner;

/** A block of the booking file: white panel on the console ground. */
export const PANEL_CLASS = "bg-background rounded-card shadow-card border p-4 sm:p-5";
