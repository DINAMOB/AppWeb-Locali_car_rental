import "server-only";
import { isBookingOverlap } from "@/lib/booking-errors";
import {
  checkReschedule,
  checkVehicleChange,
  repriceBooking,
  type BookingChangeError,
} from "@/lib/booking-change";
import { isAccountDriver } from "@/lib/fleet-care";
import { rentalWithoutSeparateExtensions } from "@/lib/extension";
import {
  calendarDay,
  checkDriverEligibility,
  driverDepositCents,
  formatAddress,
  isYoungDriver,
} from "@/lib/driver";
import { needsNightApproval } from "@/lib/night-hours";
import { formatCsvAmount, parseInvoiceContent } from "@/lib/invoice";
import { optionTotalCents } from "@/lib/rental-options";
import { chargesTotalCents } from "@/lib/return-charges";
import { rentalDays } from "@/lib/rental-search";
import { prisma } from "@/lib/prisma";
import {
  hasAppointmentOverlap,
  isVehicleOperational,
  lockVehicle,
  openEndHold,
} from "./appointments";
import type { CounterPayment } from "./bookings";
import { logAudit } from "./audit";
import { addAmendment } from "./contracts";
import { reissueInvoice } from "./invoices";
import { listVehicleOptions } from "./rental-options";

// Staff changes to a booking already taken (D36, src/lib/booking-change.ts). As for a new
// booking, the database decides availability (Booking_no_overlap, 23P01) and the vehicle row
// lock covers appointments, which live in another table.

type Actor = { id: string; name: string };

/**
 * New dates, or a new daily rate, before the keys go out: price at the agreed rate and discount
 * percent (or at the new rate, without discount), contract
 * amendment (the signed version stays as it was; the customer signs the new one), and, when
 * already invoiced (courtesy car billed to the partner), the invoice corrected.
 * Without an end (SAV, D77): no price until the reception, which sets both (recordInspection).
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

/** New daily rate with its reason (owner request); null: the agreed rate stays. */
type NewRate = { dailyRateCents: number; note: string } | null;

export async function rescheduleBooking(
  bookingId: string,
  period: { start: Date; end: Date | null },
  actor: Actor,
  now: Date,
  rate: NewRate = null,
): Promise<RescheduleResult> {
  // A manual amendment saved at the same instant may take the same number (P2002): once more.
  for (let attempt = 0; ; attempt++) {
    try {
      return await reschedule(bookingId, period, actor, now, rate);
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt === 1) throw e;
    }
  }
}

async function reschedule(
  bookingId: string,
  period: { start: Date; end: Date | null },
  actor: Actor,
  now: Date,
  rate: NewRate,
): Promise<RescheduleResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const b = await tx.booking.findUnique({
        where: { id: bookingId },
        select: {
          reference: true,
          status: true,
          needsApproval: true,
          expiresAt: true,
          startAt: true,
          endAt: true,
          vehicleId: true,
          dailyRateCents: true,
          deliveryFeeCents: true,
          options: { select: { name: true, description: true, dailyRateCents: true, unit: true } },
          depositCents: true,
          discountPercent: true,
          totalCents: true,
          billedToPartner: true,
          inspections: { select: { kind: true } },
          extensions: { where: { status: { not: "REJECTED" } }, select: { id: true } },
          invoices: {
            where: { kind: "INVOICE", extensionId: null, voidedAt: null },
            select: { id: true },
          },
        },
      });
      if (!b) return { ok: false as const, error: "rescheduleClosed" as const };
      const { start, end } = period;
      const error = checkReschedule(
        {
          status: b.status,
          pickedUp: b.inspections.some((i) => i.kind === "PICKUP"),
          returned: b.inspections.some((i) => i.kind === "RETURN"),
          extended: b.extensions.length > 0,
          startAt: b.startAt,
          endAt: b.endAt,
          billedToPartner: b.billedToPartner,
          invoiced: b.invoices.length > 0,
        },
        period,
        rate !== null && rate.dailyRateCents !== b.dailyRateCents,
      );
      if (error) return { ok: false as const, error };
      // The partner's rate is the one agreed with it (D34, /admin/partner), never typed here.
      if (rate && b.billedToPartner) return { ok: false as const, error: "invalidRate" as const };

      await lockVehicle(tx, b.vehicleId);
      // Without an end, only the start must be free; the car is then held until its next booking
      // or appointment, as createBooking does.
      const until = end ?? new Date(start.getTime() + 1);
      if (await hasAppointmentOverlap(tx, b.vehicleId, start, until)) {
        return { ok: false as const, error: "rescheduleUnavailable" as const };
      }
      const holdUntil = end ? null : await openEndHold(tx, b.vehicleId, start, bookingId);
      // An agreed rate replaces the tariff and the discounts (D31): no discount on top of it.
      const agreed = rate
        ? { ...b, dailyRateCents: rate.dailyRateCents, discountPercent: null }
        : b;
      const price = end
        ? repriceBooking(agreed, { start, end })
        : { days: 0, totalCents: b.deliveryFeeCents, discountCents: 0 };
      await tx.booking.update({
        where: { id: bookingId },
        data: {
          startAt: start,
          endAt: end,
          holdUntil, // null with an end: no hold any more
          // Moved to the day by staff: nothing left to approve (D62), so no automatic release. A
          // booking made without an account still waits for its link.
          ...(b.needsApproval &&
            end &&
            !needsNightApproval({ start, end }) && {
              needsApproval: false,
              approvalDueAt: null,
              ...(b.expiresAt === null && { status: "CONFIRMED" as const }),
            }),
          totalCents: price.totalCents,
          discountCents: price.discountCents,
          ...(rate && {
            dailyRateCents: rate.dailyRateCents,
            dailyRateNote: rate.note,
            discountPercent: null,
            discountId: null,
          }),
        },
      });
      // An offer asked for on the former dates or rate says nothing of these ones. Dropped, not
      // refused: one still valid is offered again (findAgencyOffer leaves answered ones out).
      await tx.discountRequest.deleteMany({ where: { bookingId, status: "PENDING" } });
      await addAmendment(tx, bookingId, actor, {
        additionalDriver: null,
        pickupPlace: null,
        returnPlace: null,
        clause: null,
        schedule: {
          startAt: start.toISOString(),
          endAt: end?.toISOString() ?? null,
          days: price.days,
          totalCents: price.totalCents,
          previousTotalCents: b.totalCents,
          ...(rate && {
            dailyRateCents: rate.dailyRateCents,
            previousDailyRateCents: b.dailyRateCents,
          }),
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

type VehicleChangeResult =
  | {
      ok: true;
      reference: string;
      previousVehicleId: string;
      previousTotalCents: number;
      totalCents: number;
      partnerInvoiceCorrected: boolean;
    }
  | { ok: false; error: BookingChangeError };

/**
 * Another car before the keys go out (owner request: the booked one cannot leave, e.g. its
 * technical inspection is out). The agency chooses the price: kept as agreed, or `reprice` at the
 * new car's rate with the booking's discount percent (a courtesy car stays at the partner rate).
 * The deposit is the new car's, for this driver. Same safety as a booking: both cars locked, the
 * new one fit to go out and free of appointments, Booking_no_overlap decides (23P01). Contract
 * amendment, signatures to renew; invoice corrected when already issued.
 */
export async function changeBookingVehicle(
  bookingId: string,
  vehicleId: string,
  reprice: boolean,
  actor: Actor,
  now: Date,
): Promise<VehicleChangeResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await changeVehicle(bookingId, vehicleId, reprice, actor, now);
    } catch (e) {
      if (isBookingOverlap(e)) return { ok: false, error: "vehicleChangeUnavailable" };
      if ((e as { code?: string }).code !== "P2002" || attempt === 1) throw e;
    }
  }
}

async function changeVehicle(
  bookingId: string,
  vehicleId: string,
  reprice: boolean,
  actor: Actor,
  now: Date,
): Promise<VehicleChangeResult> {
  return prisma.$transaction(async (tx) => {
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
        options: {
          select: {
            id: true,
            optionId: true,
            name: true,
            description: true,
            dailyRateCents: true,
            unit: true,
          },
        },
        depositCents: true,
        discountPercent: true,
        totalCents: true,
        billedToPartner: true,
        youngDriver: true,
        vehicle: { select: { brand: true, model: true, plate: true } },
        inspections: { select: { kind: true } },
        extensions: { where: { status: { not: "REJECTED" } }, select: { id: true } },
      },
    });
    if (!b) return { ok: false as const, error: "rescheduleClosed" as const };
    const vehicle = await tx.vehicle.findFirst({
      where: { id: vehicleId, active: true, retiredAt: null },
      select: {
        id: true,
        brand: true,
        model: true,
        plate: true,
        dailyRateCents: true,
        depositCents: true,
        youngDriverDepositCents: true,
      },
    });
    if (!vehicle) return { ok: false as const, error: "vehicleChangeUnavailable" as const };
    const error = checkVehicleChange(
      {
        status: b.status,
        pickedUp: b.inspections.some((i) => i.kind === "PICKUP"),
        extended: b.extensions.length > 0,
        vehicleId: b.vehicleId,
        youngDriver: b.youngDriver,
      },
      vehicle,
    );
    if (error) return { ok: false as const, error };

    // Both rows, always in the same order: two swaps the other way round cannot deadlock.
    for (const id of [b.vehicleId, vehicle.id].sort()) await lockVehicle(tx, id);
    // A loan without an end (SAV) needs its start free on the new car, held until its next
    // booking or appointment, as createBooking does.
    const until = b.endAt ?? new Date(b.startAt.getTime() + 1);
    if (
      !(await isVehicleOperational(tx, vehicle.id)) ||
      (await hasAppointmentOverlap(tx, vehicle.id, b.startAt, until))
    ) {
      return { ok: false as const, error: "vehicleChangeUnavailable" as const };
    }
    const holdUntil = b.endAt ? null : await openEndHold(tx, vehicle.id, b.startAt, bookingId);

    // Options (D47): those the new car does not offer are dropped, and their price with them.
    const offered = new Set((await listVehicleOptions(vehicle.id, tx)).map((o) => o.id));
    const kept = b.options.filter((o) => o.optionId !== null && offered.has(o.optionId));
    const dropped = b.options.filter((o) => !kept.includes(o));
    const days = b.endAt ? rentalDays(b.startAt, b.endAt) : 0;
    const droppedCents = b.endAt
      ? dropped.reduce((sum, o) => sum + optionTotalCents(o, days), 0)
      : 0;
    // The new car's rate only when asked, never for a courtesy car (partner rate, D34).
    const newRate = reprice && !b.billedToPartner;
    const dailyRateCents = newRate ? vehicle.dailyRateCents : b.dailyRateCents;
    const price =
      b.endAt && newRate
        ? repriceBooking(
            { ...b, dailyRateCents, options: kept },
            { start: b.startAt, end: b.endAt },
          )
        : null;
    const totalCents = price?.totalCents ?? b.totalCents - droppedCents;
    if (dropped.length > 0) {
      await tx.bookingOption.deleteMany({ where: { id: { in: dropped.map((o) => o.id) } } });
    }
    const depositCents = b.billedToPartner
      ? 0
      : b.youngDriver && vehicle.youngDriverDepositCents !== null
        ? vehicle.youngDriverDepositCents
        : vehicle.depositCents;
    await tx.booking.update({
      where: { id: bookingId },
      data: {
        vehicleId: vehicle.id,
        holdUntil,
        depositCents,
        ...(newRate && { dailyRateCents, dailyRateNote: null }),
        ...(price && { discountCents: price.discountCents }),
        ...((price || droppedCents > 0) && { totalCents }),
      },
    });
    await addAmendment(tx, bookingId, actor, {
      additionalDriver: null,
      pickupPlace: null,
      returnPlace: null,
      clause: null,
      vehicle: {
        name: `${vehicle.brand} ${vehicle.model}`,
        plate: vehicle.plate,
        previousName: `${b.vehicle.brand} ${b.vehicle.model}`,
        previousPlate: b.vehicle.plate,
        dailyRateCents,
        totalCents,
        previousTotalCents: b.totalCents,
        depositCents,
      },
    });
    const corrected = await reissueInvoice(tx, bookingId, now);
    return {
      ok: true as const,
      reference: b.reference,
      previousVehicleId: b.vehicleId,
      previousTotalCents: b.totalCents,
      totalCents,
      partnerInvoiceCorrected: corrected !== null && b.billedToPartner,
    };
  });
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

/**
 * The difference left after the price changed once paid (D36, D50: new return date, early
 * return, corrected invoice): the balance taken at the counter, or the refund given back. The
 * amount is read here, never received from the page: the rental's own total (an extension billed
 * apart has its own payment) less the rental payments recorded. A corrected invoice issued before
 * the balance was taken said nothing about payment: it is issued again, paid this time. The audit
 * line (booking.balance, by the staff member recording the payment) is written in the same
 * transaction.
 */
export async function settleBalance(
  bookingId: string,
  payment: CounterPayment,
  now: Date,
  /** The balance the page showed: a different one now (price changed meanwhile) is refused. */
  expectedCents: number,
): Promise<
  | { ok: true; reference: string; amountCents: number; invoiceReissued: boolean }
  | { ok: false; error: "paymentNotDue" | "balanceChanged" }
> {
  return prisma.$transaction(async (tx) => {
    // A double click waits here, then finds nothing left to settle.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const b = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        reference: true,
        status: true,
        totalCents: true,
        billedToPartner: true,
        payments: { where: { extensionId: null }, select: { amountCents: true } },
        charges: { select: { amountCents: true } },
        extensions: {
          select: { status: true, billedSeparately: true, extraCents: true, previousEndAt: true },
        },
        invoices: {
          where: { kind: "INVOICE", extensionId: null, voidedAt: null },
          select: { content: true },
        },
      },
    });
    // Only once paid at the counter (an invoice exists); a courtesy car is the partner's (D40).
    if (
      !b ||
      b.billedToPartner ||
      b.invoices.length === 0 ||
      (b.status !== "CONFIRMED" && b.status !== "COMPLETED")
    ) {
      return { ok: false as const, error: "paymentNotDue" as const };
    }
    const paidCents = b.payments.reduce((sum, p) => sum + p.amountCents, 0);
    // Return fees (D59) are due with the rental: its own total plus them.
    const amountCents =
      rentalWithoutSeparateExtensions(b, b.extensions).totalCents +
      chargesTotalCents(b.charges) -
      paidCents;
    if (amountCents === 0) return { ok: false as const, error: "paymentNotDue" as const };
    if (amountCents !== expectedCents) {
      return { ok: false as const, error: "balanceChanged" as const };
    }
    // A refund is recorded as a negative payment: the rental payments always add up to the total.
    await tx.payment.create({ data: { ...payment, bookingId, amountCents, paidAt: now } });
    const unpaid = parseInvoiceContent(b.invoices[0].content).payment === null;
    const reissued = unpaid ? await reissueInvoice(tx, bookingId, now, payment.method) : null;
    // In the transaction: money taken or given back always leaves its trace (like return fees).
    await logAudit(
      { id: payment.recordedById, name: payment.recordedByName },
      {
        action: "booking.balance",
        targetType: "booking",
        targetId: bookingId,
        details: {
          reference: b.reference,
          method: payment.method,
          amount: formatCsvAmount(amountCents),
        },
      },
      tx,
    );
    return {
      ok: true as const,
      reference: b.reference,
      amountCents,
      invoiceReissued: reissued !== null,
    };
  });
}

export type DriverCorrectionError =
  "statusChanged" | "alreadyPickedUp" | "driverDetailsMissing" | "driverLicenseExpired";

/**
 * The driver of the contract taken again from the customer's file, before the keys go out (D72: a
 * birth date typed wrong when booking kept the licence step closed for good). Staff decides: the
 * contract may name another person on purpose (D37). Young driver and deposit follow, except a
 * deposit already held online; contract amendment, signatures to renew. The licence check is not
 * touched. `seenAt`: User.updatedAt of the page read, so that only details seen are copied.
 */
export async function correctBookingDriver(
  bookingId: string,
  seenAt: Date,
  actor: Actor,
): Promise<{ ok: true } | { ok: false; error: DriverCorrectionError }> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const b = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        startAt: true,
        endAt: true,
        billedToPartner: true,
        depositCents: true,
        depositStatus: true,
        driverName: true,
        driverBirthDate: true,
        driverAddress: true,
        driverLicenseNumber: true,
        driverIdNumber: true,
        inspections: { where: { kind: "PICKUP" }, select: { id: true } },
        vehicle: { select: { depositCents: true, youngDriverDepositCents: true } },
        user: {
          select: {
            name: true,
            phone: true,
            birthDate: true,
            addressLine: true,
            postalCode: true,
            city: true,
            country: true,
            licenseNumber: true,
            idDocumentNumber: true,
            licenseIssuedOn: true,
            licenseExpiresOn: true,
            updatedAt: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!b || (b.status !== "PENDING" && b.status !== "CONFIRMED")) {
      return { ok: false as const, error: "statusChanged" as const };
    }
    if (b.inspections.length > 0) return { ok: false as const, error: "alreadyPickedUp" as const };
    const { user } = b;
    if (
      user.deletedAt ||
      user.updatedAt.getTime() !== seenAt.getTime() ||
      isAccountDriver({ ...b, user })
    ) {
      return { ok: false as const, error: "statusChanged" as const };
    }
    const rental = { start: b.startAt, end: b.endAt ?? b.startAt };
    const refused = checkDriverEligibility(user, rental, b.vehicle, { agency: true });
    if (refused === "licenseExpired") {
      return { ok: false as const, error: "driverLicenseExpired" as const };
    }
    if (refused || !user.licenseNumber) {
      return { ok: false as const, error: "driverDetailsMissing" as const };
    }

    const previousName = b.driverName ?? user.name;
    const driver = {
      driverName: user.name,
      driverBirthDate: user.birthDate,
      driverAddress: formatAddress(user),
      driverLicenseNumber: user.licenseNumber,
      // Read at the counter for this booking, maybe never typed on the file: kept for the same person.
      driverIdNumber:
        user.idDocumentNumber ?? (previousName === user.name ? b.driverIdNumber : null),
    };
    const depositOpen = b.depositStatus === "NONE" || b.depositStatus === "ON_SITE";
    const depositCents =
      b.billedToPartner || !depositOpen
        ? b.depositCents
        : driverDepositCents(b.vehicle, user, b.startAt);
    await tx.booking.update({
      where: { id: bookingId },
      data: { ...driver, youngDriver: isYoungDriver(user, b.startAt), depositCents },
    });
    const day = (d: Date | null) => d && calendarDay(d);
    const amended = await addAmendment(tx, bookingId, actor, {
      additionalDriver: null,
      pickupPlace: null,
      returnPlace: null,
      clause: null,
      driver: {
        name: driver.driverName,
        birthDate: day(driver.driverBirthDate),
        address: driver.driverAddress,
        licenseNumber: driver.driverLicenseNumber,
        idNumber: driver.driverIdNumber,
        previous: {
          name: previousName,
          birthDate: day(b.driverBirthDate),
          address: b.driverAddress,
          licenseNumber: b.driverLicenseNumber,
          idNumber: b.driverIdNumber,
        },
        depositCents,
      },
    });
    // Every booking has its contract since its creation: without one, nothing is changed.
    if (amended !== "amended") throw new Error(`Booking ${bookingId} has no contract to amend`);
    return { ok: true as const };
  });
}
