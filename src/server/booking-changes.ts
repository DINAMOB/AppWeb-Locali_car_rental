import "server-only";
import { isBookingOverlap } from "@/lib/booking-errors";
import { checkReschedule, repriceBooking, type BookingChangeError } from "@/lib/booking-change";
import { prisma } from "@/lib/prisma";
import { hasAppointmentOverlap, lockVehicle } from "./appointments";
import { addAmendment } from "./contracts";
import { reissueInvoice } from "./invoices";

// Staff changes to a booking already taken (D36, src/lib/booking-change.ts). As for a new
// booking, the database decides availability (Booking_no_overlap, 23P01) and the vehicle row
// lock covers appointments, which live in another table.

type Actor = { id: string; name: string };

/**
 * New dates before the keys go out: price at the agreed rate and discount percent, contract
 * amendment (the signed version stays as it was; the customer signs the new one), and, when
 * already invoiced (courtesy car billed to the partner), the invoice corrected.
 */
type RescheduleResult =
  | {
      ok: true;
      reference: string;
      previousTotalCents: number;
      totalCents: number;
      /** A courtesy car's invoice was corrected: the partner must get the new one. */
      partnerInvoiceCorrected: boolean;
    }
  | { ok: false; error: BookingChangeError };

export async function rescheduleBooking(
  bookingId: string,
  period: { start: Date; end: Date },
  actor: Actor,
  now: Date,
): Promise<RescheduleResult> {
  // A manual amendment saved at the same instant may take the same number (P2002): once more.
  for (let attempt = 0; ; attempt++) {
    try {
      return await reschedule(bookingId, period, actor, now);
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt === 1) throw e;
    }
  }
}

async function reschedule(
  bookingId: string,
  period: { start: Date; end: Date },
  actor: Actor,
  now: Date,
): Promise<RescheduleResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const b = await tx.booking.findUnique({
        where: { id: bookingId },
        select: {
          reference: true,
          status: true,
          startAt: true,
          endAt: true,
          vehicleId: true,
          dailyRateCents: true,
          deliveryFeeCents: true,
          depositCents: true,
          discountPercent: true,
          totalCents: true,
          billedToPartner: true,
          inspections: { select: { kind: true } },
          extensions: { select: { id: true } },
        },
      });
      if (!b) return { ok: false as const, error: "rescheduleClosed" as const };
      const error = checkReschedule(
        {
          status: b.status,
          pickedUp: b.inspections.some((i) => i.kind === "PICKUP"),
          extended: b.extensions.length > 0,
          startAt: b.startAt,
          endAt: b.endAt,
        },
        period,
      );
      if (error) return { ok: false as const, error };

      await lockVehicle(tx, b.vehicleId);
      if (await hasAppointmentOverlap(tx, b.vehicleId, period.start, period.end)) {
        return { ok: false as const, error: "rescheduleUnavailable" as const };
      }
      const price = repriceBooking(b, period);
      await tx.booking.update({
        where: { id: bookingId },
        data: {
          startAt: period.start,
          endAt: period.end,
          totalCents: price.totalCents,
          discountCents: price.discountCents,
        },
      });
      await addAmendment(tx, bookingId, actor, {
        additionalDriver: null,
        pickupPlace: null,
        returnPlace: null,
        clause: null,
        schedule: {
          startAt: period.start.toISOString(),
          endAt: period.end.toISOString(),
          days: price.days,
          totalCents: price.totalCents,
          previousTotalCents: b.totalCents,
        },
      });
      const corrected = await reissueInvoice(tx, bookingId, now); // null: not invoiced yet
      return {
        ok: true as const,
        reference: b.reference,
        previousTotalCents: b.totalCents,
        totalCents: price.totalCents,
        partnerInvoiceCorrected: corrected !== null && b.billedToPartner,
      };
    });
  } catch (e) {
    if (isBookingOverlap(e)) return { ok: false, error: "rescheduleUnavailable" };
    throw e;
  }
}

/**
 * Corrects the booking's invoice: credit note, then a new invoice from the booking as it is now
 * (driver details, dates, price). Money already taken is not touched: the page shows what was
 * paid against the new total, the agency settles the difference at the counter.
 */
export async function correctInvoice(bookingId: string, now: Date) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    return reissueInvoice(tx, bookingId, now);
  });
}
