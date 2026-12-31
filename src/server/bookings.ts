import "server-only";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import {
  hasAppointmentOverlap,
  isVehicleOperational,
  lockVehicle,
  openEndHold,
} from "./appointments";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/routing";
import type { CANCEL_REASONS } from "@/lib/admin-action";
import { isBookingOverlap, isReferenceTaken } from "@/lib/booking-errors";
import { generateBookingReference } from "@/lib/booking-reference";
import {
  ALLOWED_FROM,
  checkAdminTransition,
  type BookingStatus,
  type BookingStatusError,
} from "@/lib/booking-status";
import { endsAfter } from "@/lib/open-end";
import {
  checkDriverEligibility,
  driverDepositCents,
  formatAddress,
  isYoungDriver,
  type DriverError,
  type DriverProfile,
} from "@/lib/driver";
import type { CounterPaymentMethod } from "@/lib/payment";
import { prisma } from "@/lib/prisma";
import { platePattern, type BookingFilter } from "@/lib/admin-filters";
import { lapseCutoff } from "@/lib/booking-lapse";
import {
  checkPaperPeriod,
  type PaperError,
  type PaperReadings,
  type PaperStage,
} from "@/lib/paper-booking";
import { pickOptions } from "@/lib/rental-options";
import { needsNightApproval, nightApprovalDue } from "@/lib/night-hours";
import { onlinePeriodError } from "@/lib/online-booking-limits";
import { agencyEarliestStart } from "@/lib/rental-search";
import { quoteRental } from "@/lib/rental-quote";
import { createContract } from "./contracts";
import { listVehicleDiscounts } from "./discounts";
import { listVehicleOptions } from "./rental-options";
import { sendEmailAfterResponse } from "./email";
import { emailLocale, nightBookingDeclinedEmail } from "./email-templates";
import { issueCreditNote, issueInvoice } from "./invoices";

/**
 * A visitor who books without an account confirms their email within this time (the link sent
 * to them, which also sets their password), or the booking is released: an address typed by
 * anyone cannot hold a car for long. Never past the pick-up itself.
 */
export const GUEST_CONFIRMATION_MINUTES = 20;

export function guestBookingExpiry(now: Date, start: Date): Date {
  const limit = new Date(now.getTime() + GUEST_CONFIRMATION_MINUTES * 60_000);
  return limit < start ? limit : start;
}

/**
 * Releases the bookings that no longer hold their car, so an expired PENDING never blocks a slot.
 * Called before every availability search, booking insert, planning and dashboard.
 * - Confirmation window over (expiresAt, bookings made without an account; online payment will
 *   reuse it): CANCELLED with reason "notConfirmed". The address was never confirmed: no email.
 * - Lapsed (src/lib/booking-lapse.ts): still PENDING an hour after the planned pick-up (CGL
 *   art. 11). Cancelled like staff would (credit note, open requests closed), reason "lapsed",
 *   without any email (D32). Never a courtesy car waiting for the partner's order form (D40):
 *   the agency answers for it and cancels it by hand (same rule in periodRules, vehicles.ts).
 * - Night booking nobody accepted (needsApproval, D62): cancelled the same way once its hour is
 *   over (approvalDueAt), reason "notApproved". The customer is told by email (cancelBooking).
 * Returns how many bookings were released.
 */
export async function expireStaleBookings(now: Date): Promise<number> {
  const { count } = await prisma.booking.updateMany({
    where: { status: "PENDING", expiresAt: { lt: now } },
    data: {
      status: "CANCELLED",
      cancelledAt: now,
      cancelReason: "notConfirmed" satisfies (typeof CANCEL_REASONS)[number],
    },
  });
  const lapsed = await prisma.booking.findMany({
    where: {
      status: "PENDING",
      billedToPartner: false,
      OR: [
        { startAt: { lt: lapseCutoff(now) } },
        { needsApproval: true, expiresAt: null, approvalDueAt: { lte: now } },
      ],
    },
    select: { id: true, needsApproval: true },
    orderBy: { startAt: "asc" },
    take: 50, // the rest goes on the next call
  });
  let cancelled = 0;
  for (const { id, needsApproval } of lapsed) {
    const reason: (typeof CANCEL_REASONS)[number] = needsApproval ? "notApproved" : "lapsed";
    // Conditional update inside: two requests at once cancel only once. No email (D32), except
    // for a night booking (cancelBooking).
    const result = await cancelBooking(id, { reason, note: null }, now, null, ["PENDING"]);
    if (result.ok) cancelled++;
  }
  return count + cancelled;
}

const driverProfileFields = {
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
} as const satisfies Record<keyof DriverProfile, true>;

/** Driver details of one user (id from requireUser()), as checkDriverEligibility() needs them. */
export function getDriverProfile(userId: string): Promise<DriverProfile> {
  return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: driverProfileFields });
}

/** Error values are translation keys (messages/*.json, Booking.errors). */
export type BookingError =
  | "vehicleNotFound"
  | "invalidDates"
  | "startInPast"
  | "startTooSoon"
  | "unavailable"
  | "priceChanged"
  | "tooManyPending"
  | "tooManyUpcoming"
  | "tooLong"
  | "tooFarAhead"
  | "paperOverlap"
  | PaperError
  | DriverError
  | "partnerMissing";

/** What the confirmation email and the redirect need. */
const bookingReceipt = {
  id: true,
  reference: true,
  startAt: true,
  endAt: true,
  totalCents: true,
  depositCents: true,
  discountCents: true,
  discountPercent: true,
  termsVersion: true,
  termsAcceptedAt: true,
  status: true,
  expiresAt: true,
  needsApproval: true,
  vehicle: { select: { brand: true, model: true } },
  user: { select: { email: true, name: true, locale: true } },
} as const;

export type CreateBookingResult =
  | { ok: true; booking: Prisma.BookingGetPayload<{ select: typeof bookingReceipt }> }
  | { ok: false; error: BookingError };

const MAX_REFERENCE_ATTEMPTS = 3;

/**
 * Online orders one customer may have at once (audit 2026-12-16, "fleet blocking"). Since D32 an
 * online booking is CONFIRMED at once and never lapses: the quota counts the online bookings to
 * come, not only the PENDING ones. Bookings taken by the agency never count.
 * - Guest bookings still waiting for their link (expiresAt) are left out of a signed-in order's
 *   count: anyone may type a customer's address, that must not lock the customer out (they are
 *   released within GUEST_CONFIRMATION_MINUTES anyway).
 * - A guest order (`guest`) waits while another guest booking of that address waits for its
 *   link: one at a time, so a stranger cannot pile bookings on someone else's account.
 * Read once before the work (quick refusal), then again inside the insert's transaction under a
 * lock on the customer (lockCustomerOrders): two orders sent at once cannot both pass.
 */
async function onlineQuotaError(
  db: Prisma.TransactionClient,
  userId: string,
  guest: boolean,
  now: Date,
): Promise<"tooManyPending" | "tooManyUpcoming" | null> {
  // One mailbox, one quota: marie+1@ and marie+2@ reach the same person (guest orders, D37).
  const { email } = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });
  const domain = email.slice(email.lastIndexOf("@"));
  const box = email.slice(0, -domain.length).split("+")[0];
  const user = {
    OR: [
      { email: box + domain },
      // "_" and "%" are wildcards in the LIKE behind startsWith.
      { email: { startsWith: `${box.replace(/[\\%_]/g, "\\$&")}+`, endsWith: domain } },
    ],
  };
  if (guest) {
    const waiting = await db.booking.count({
      where: { user, status: "PENDING", expiresAt: { gte: now } },
    });
    if (waiting > 0) return "tooManyPending";
  }
  const upcoming = await db.booking.count({
    where: {
      user,
      createdByStaffName: null,
      // Not over and never collected: a no-show keeps its car (D32), so it keeps its place too.
      endAt: { gt: now },
      inspections: { none: { kind: "PICKUP" } },
      OR: [{ status: "CONFIRMED" }, { status: "PENDING", expiresAt: null }],
    },
  });
  return upcoming >= RENTAL_POLICY.maxUpcomingOnlineBookings ? "tooManyUpcoming" : null;
}

/** One online order of this mailbox at a time, until the transaction ends (quota above). */
async function lockCustomerOrders(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtext('locali-orders:' || regexp_replace(email, '[+][^@]*@', '@')))::text
    FROM "User" WHERE id = ${userId}`;
}

/**
 * A customer books a vehicle: PENDING until paid. Payment is taken at the counter for now and
 * staff confirms the booking in the back office (setBookingStatus).
 * Everything that matters is decided here, never by the browser: price (quoteRental, with the
 * vehicle's current rate and discounts), driver eligibility, and availability, which the database decides
 * (Booking_no_overlap, error 23P01): no read-then-insert race between two customers.
 * `newReference` is only replaced by tests (reference collision).
 */
export async function createBooking(
  userId: string,
  vehicleId: string,
  /** end null: a courtesy car lent without a known return (SAV, terms.partner only). */
  period: { start: Date; end: Date | null },
  /** The total the summary showed to the customer. */
  expectedTotalCents: number,
  /** Terms acceptance, plus `expiresAt` for a booking still to be confirmed (guest booking). */
  terms: {
    termsVersion: string;
    /** Null: taken by the agency, the customer accepts them by signing the contract (D85). */
    termsAcceptedAt: Date | null;
    createdByStaffName?: string;
    expiresAt?: Date;
    /** Promo code typed on the booking page (normalizeDiscountCode), to price like the summary. */
    promoCode?: string | null;
    /** Optional, typed by the customer (parseBookingExtras): arrival flight, note for the agency. */
    flightNumber?: string | null;
    customerNote?: string | null;
    /**
     * Rental agreed on paper, typed in afterwards by staff (D28): it started already, the deposit
     * was taken at the counter, the paper condition report gives the readings. Staff only.
     */
    paper?: { readings: PaperReadings; staffId: string };
    /**
     * Daily rate agreed by staff for this booking, with why (agency booking only). Replaces the
     * vehicle's rate, and no discount applies on top: the agreed rate is the deal.
     */
    negotiatedRate?: { dailyRateCents: number; note: string };
    /**
     * Courtesy car for the after-sales partner (D34), staff only: priced at the partner's daily
     * rate read here (never sent by the browser), no discount, no deposit, invoiced to the
     * partner at once with its order number.
     */
    /**
     * Courtesy car (D34). Order number and plate may come later (D40): PENDING until then. The
     * repair-order number is optional and confirms nothing.
     */
    partner?: { orderNumber: string | null; plate: string | null; repairOrder: string | null };
    /** Delivery / collection place typed by staff (null: the agency). Frozen on the contract. */
    places?: { pickup: string | null; dropoff: string | null };
    /**
     * Guest booking on an existing account (D37): the driver details the visitor typed, used and
     * frozen on this booking instead of the account's profile, which a visitor never changes.
     * Only with expiresAt (the booking waits for the emailed link).
     */
    driver?: DriverProfile;
    /** Staff only (D38): delivery fee for those places (quotePlaces, or the amount agreed). */
    delivery?: { feeCents: number; km: number | null; unverified: boolean };
    /**
     * Options ticked on the booking page (D47): ids only, the price is read here among those the
     * car offers now (listVehicleOptions). One not offered any more refuses as a price change.
     */
    optionIds?: string[];
  },
  /** Language of the frozen rental contract (RentalContract.locale). */
  locale: Locale,
  now: Date,
  newReference: () => string = generateBookingReference,
): Promise<CreateBookingResult> {
  const { start, end } = period;
  // Open end: only a courtesy car (also one already out, typed afterwards: owner request
  // 2026-12-24), never online.
  if (end === null && !terms.partner) return { ok: false, error: "invalidDates" };
  if (end !== null && !(end > start)) return { ok: false, error: "invalidDates" };
  // A paper rental started already (and may be over); anything else starts in the future.
  const paperPeriod = terms.paper ? checkPaperPeriod(start, end, now) : null;
  if (paperPeriod && !paperPeriod.ok) return { ok: false, error: paperPeriod.error };
  // The agency may type the time the car actually left, up to 10 minutes ago (owner request).
  const earliest = terms.createdByStaffName ? agencyEarliestStart(now) : now;
  if (!paperPeriod && start < earliest) return { ok: false, error: "startInPast" };
  // Online: time to prepare the car (ONLINE_MIN_LEAD_MINUTES), and no rental so long or so far
  // ahead that one account could hold the fleet (RENTAL_POLICY). The agency is never limited.
  if (!terms.createdByStaffName) {
    if (end === null) return { ok: false, error: "invalidDates" };
    const limit = onlinePeriodError({ start, end }, now);
    if (limit) return { ok: false, error: limit };
  }
  const paperStage = paperPeriod?.ok ? paperPeriod.stage : null;
  if (!z.uuid().safeParse(vehicleId).success) return { ok: false, error: "vehicleNotFound" };

  await expireStaleBookings(now);
  // Online orders only: the agency may take several bookings for one customer at the counter.
  if (!terms.createdByStaffName) {
    const limit = await onlineQuotaError(prisma, userId, !!terms.expiresAt, now);
    if (limit) return { ok: false, error: limit };
  }
  const [vehicle, driver] = await Promise.all([
    prisma.vehicle.findFirst({
      where: { id: vehicleId, active: true },
      select: {
        id: true,
        category: true,
        dailyRateCents: true,
        depositCents: true,
        youngDriverDepositCents: true,
      },
    }),
    terms.driver && terms.expiresAt ? terms.driver : getDriverProfile(userId),
  ]);
  if (!vehicle) return { ok: false, error: "vehicleNotFound" };
  // Open end: the licence must at least be valid when the car leaves.
  // At the agency, a driver under the age is only told (owner request 2026-12-10).
  // A paper rental already under way (D28) was checked on paper: no driver detail is required
  // to type it in (owner request 2026-12-10); what is on file is still copied.
  const driverError = terms.paper
    ? null
    : checkDriverEligibility(driver, { start, end: end ?? start }, vehicle, {
        agency: !!terms.createdByStaffName,
      });
  if (driverError) return { ok: false, error: driverError };

  const {
    promoCode = null,
    paper,
    negotiatedRate,
    partner,
    places,
    delivery,
    driver: typedDriver,
    optionIds = [],
    ...bookingTerms
  } = terms;
  // Never on a courtesy car (the partner's rate is the deal, D34).
  if (optionIds.length > 0 && partner) return { ok: false, error: "priceChanged" };
  const picked = pickOptions(
    optionIds.length > 0 ? await listVehicleOptions(vehicle.id) : [],
    optionIds,
  );
  if (!picked.ok) return { ok: false, error: "priceChanged" };
  const options = picked.options;
  if (delivery && !bookingTerms.createdByStaffName)
    throw new Error("Delivery set outside the agency");
  const deliveryFeeCents = delivery?.feeCents ?? 0;
  // Typed driver details only replace the profile on a booking still waiting for its link (D37).
  if (typedDriver && !bookingTerms.expiresAt)
    throw new Error("Driver typed outside a guest booking");
  if (places && !bookingTerms.createdByStaffName) throw new Error("Places set outside the agency");
  if (!bookingTerms.termsAcceptedAt && !bookingTerms.createdByStaffName)
    throw new Error("Terms not accepted outside the agency");
  // Staff only: an online order never sets its own price nor bills someone else.
  if ((negotiatedRate || partner) && !bookingTerms.createdByStaffName)
    throw new Error("Rate set outside the agency");
  const partnerRate = partner
    ? (await prisma.servicePartner.findUnique({ where: { id: 1 } }))?.dailyRateCents
    : undefined;
  if (partner && !partnerRate) return { ok: false, error: "partnerMissing" };
  const agreedRate = partnerRate ?? negotiatedRate?.dailyRateCents;
  // Open end (SAV): no days yet, the reception prices them at the partner rate (fleet-care.ts).
  const quote =
    end === null
      ? { totalCents: 0, dailyRateCents: agreedRate!, discount: null }
      : agreedRate
        ? quoteRental({ ...vehicle, dailyRateCents: agreedRate }, { start, end }, [], options)
        : quoteRental(
            vehicle,
            { start, end },
            // A visitor booking without an account (expiresAt) has not proved the address: never
            // the account's own discounts, priced like the summary they saw (userId null).
            await listVehicleDiscounts(
              vehicle,
              bookingTerms.expiresAt ? null : userId,
              now,
              promoCode,
            ),
            options,
          );
  // The customer orders at the price the summary showed (L221-14): a rate or discount changed
  // since must be seen again, not silently charged.
  // The delivery (D38) is on top of the rental, never discounted. A rental already under way
  // (D28) is recorded with its car and dates only, no price shown: priced by the scale.
  if (!paper && quote.totalCents + deliveryFeeCents !== expectedTotalCents) {
    return { ok: false, error: "priceChanged" };
  }

  // Ordered online for the night: staff accepts it first (D62). Never an agency booking.
  const needsApproval =
    !bookingTerms.createdByStaffName && end !== null && needsNightApproval({ start, end });

  const data = {
    vehicleId: vehicle.id,
    userId,
    startAt: start,
    endAt: end,
    // Everything at the counter (D32): deposit and payment are taken there, so a booking is
    // confirmed at once. Only a guest booking waits for its link (terms.expiresAt), PENDING.
    // A courtesy car waits for the partner's order form (number, plate and repair order, D40).
    status:
      bookingTerms.expiresAt ||
      needsApproval ||
      (partner && !(partner.orderNumber && partner.plate && partner.repairOrder))
        ? ("PENDING" as const)
        : ("CONFIRMED" as const),
    needsApproval,
    // The hour staff has to answer starts now, or at the click on the link (guest booking).
    approvalDueAt: needsApproval && !bookingTerms.expiresAt ? nightApprovalDue(now) : null,
    depositStatus: "ON_SITE" as const,
    totalCents: quote.totalCents + deliveryFeeCents,
    deliveryFeeCents,
    options: {
      create: options.map((o) => ({
        optionId: o.id,
        name: o.name,
        description: o.description,
        dailyRateCents: o.dailyRateCents,
        unit: o.unit,
      })),
    },
    deliveryKm: delivery?.km ?? null,
    deliveryUnverified: delivery?.unverified ?? false,
    dailyRateCents: quote.dailyRateCents,
    dailyRateNote: partner ? null : (negotiatedRate?.note ?? null),
    // The partner answers for the car (D34): no deposit from the end customer.
    depositCents: partner ? 0 : driverDepositCents(vehicle, driver, start),
    billedToPartner: !!partner,
    serviceOrderNumber: partner?.orderNumber ?? null,
    partnerVehiclePlate: partner?.plate ?? null,
    partnerRepairOrder: partner?.repairOrder ?? null,
    youngDriver: isYoungDriver(driver, start),
    discountCents: quote.discount?.amountCents ?? 0,
    discountPercent: quote.discount?.percent ?? null,
    discountId: quote.discount?.id ?? null,
    driverName: driver.name,
    driverBirthDate: driver.birthDate,
    driverAddress: formatAddress(driver),
    driverLicenseNumber: driver.licenseNumber,
    driverIdNumber: driver.idDocumentNumber,
    // No automatic expiry by default: the deposit is held closer to the pick-up, staff confirms
    // or cancels. A guest booking brings its own (terms.expiresAt), released if not confirmed.
    expiresAt: null,
    ...bookingTerms,
  };

  for (let attempt = 1; ; attempt++) {
    try {
      // One transaction: a booking never exists without its frozen contract. An error inside
      // (23P01, duplicate reference) rolls back and is rethrown as is, caught below.
      const booking = await prisma.$transaction(async (tx) => {
        if (!terms.createdByStaffName) {
          await lockCustomerOrders(tx, userId);
          const limit = await onlineQuotaError(tx, userId, !!terms.expiresAt, now);
          if (limit) return limit;
        }
        // Appointments (technical inspection, garage…) block the car too, from another table:
        // lock the vehicle row so a concurrent createAppointment cannot slip in between.
        await lockVehicle(tx, vehicle.id);
        // An open end (SAV) needs its start free only, then holds the car until the next booking
        // or appointment (holdUntil), which Booking_no_overlap checks with the bookings.
        const until = end ?? new Date(start.getTime() + 1);
        if (await hasAppointmentOverlap(tx, vehicle.id, start, until)) return null;
        const holdUntil = end ? null : await openEndHold(tx, vehicle.id, start);
        // Not back from its last rental, or with major damage: no new booking. A paper rental
        // already over is history: the car's state today does not matter (the overlap still does).
        if (paperStage !== "finished" && !(await isVehicleOperational(tx, vehicle.id))) {
          return null;
        }
        // Booking_no_overlap only covers PENDING and CONFIRMED: a paper rental typed afterwards
        // must not cross a rental already over either (one car, one driver at a time).
        if (paper && (await hasCompletedOverlap(tx, vehicle.id, start, end ?? now))) {
          return "paperOverlap" as const;
        }
        const created = await tx.booking.create({
          data: { ...data, holdUntil, reference: newReference() },
          select: bookingReceipt,
        });
        await createContract(tx, created.id, locale, places);
        if (paper && paperStage) {
          await recordPaperInspections(tx, created.id, { start, end }, paper, paperStage);
          // Over already: closed here, without the usual "back, not ready yet" step of a return.
          // A courtesy car without its order form keeps waiting for it (confirmPartnerOrder); with
          // it, the partner is invoiced as at a reception (D40).
          if (paperStage === "finished" && data.status === "CONFIRMED") {
            await tx.booking.update({ where: { id: created.id }, data: { status: "COMPLETED" } });
            if (partner) await issueInvoice(tx, created.id, now);
          }
        }
        return created;
      });
      if (!booking) return { ok: false, error: "unavailable" };
      if (typeof booking === "string") return { ok: false, error: booking };
      return { ok: true, booking };
    } catch (e) {
      if (isBookingOverlap(e)) return { ok: false, error: "unavailable" };
      // References are random: a collision is rare, another draw fixes it.
      if (isReferenceTaken(e) && attempt < MAX_REFERENCE_ATTEMPTS) continue;
      throw e;
    }
  }
}

/** Whether a rental already over (COMPLETED) of this car crosses [start, end). */
async function hasCompletedOverlap(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  start: Date,
  end: Date,
) {
  const found = await tx.booking.count({
    where: { vehicleId, status: "COMPLETED", startAt: { lt: end }, ...endsAfter(start) },
  });
  return found > 0;
}

/** Bookings of one user. Callers pass the id from requireUser(), never from user input. */
export function listUserBookings(userId: string) {
  return prisma.booking.findMany({
    where: { userId },
    include: {
      vehicle: { select: { brand: true, model: true, imageUrl: true, category: true } },
      rating: { select: { stars: true } },
      _count: { select: { inspections: true } },
      inspections: { select: { kind: true } },
      // The booking's invoice in force: a voided one has been replaced (D36).
      invoices: { where: { kind: "INVOICE", voidedAt: null }, select: { id: true }, take: 1 },
      // Paid is what was cashed against the total, never "an invoice exists": the price may have
      // changed since, or only an extension have been billed.
      payments: { select: { amountCents: true } },
    },
    orderBy: { startAt: "desc" },
  });
}

/** Shown at most in the back office list; filters narrow it down. */
export const BOOKING_LIST_LIMIT = 100;

/**
 * Back office list, newest first. `q` matches the reference, the customer (name, email),
 * the vehicle (make, model, plate typed any way); from/to keep bookings overlapping the days.
 */
export function listAllBookings(filter: BookingFilter = {}) {
  const { q, status, from, to } = filter;
  const plate = q ? platePattern(q) : null;
  const text: Prisma.BookingWhereInput | null = q
    ? {
        OR: [
          { reference: { contains: q, mode: "insensitive" } },
          { user: { name: { contains: q, mode: "insensitive" } } },
          { user: { email: { contains: q, mode: "insensitive" } } },
          { vehicle: { brand: { contains: q, mode: "insensitive" } } },
          { vehicle: { model: { contains: q, mode: "insensitive" } } },
          ...(plate ? [{ vehicle: { plate: { contains: plate } } }] : []),
        ],
      }
    : null;
  return prisma.booking.findMany({
    where: {
      status,
      ...(to && { startAt: { lt: to } }),
      // Under AND: endsAfter and the text search are both an OR, one would replace the other.
      AND: [...(from ? [endsAfter(from)] : []), ...(text ? [text] : [])],
    },
    include: {
      vehicle: { select: { brand: true, model: true, plate: true } },
      // phone and licenseNumber: the "To complete" pill of the list (bookingGaps).
      user: { select: { name: true, email: true, phone: true, licenseNumber: true } },
      inspections: { select: { kind: true } },
    },
    orderBy: { startAt: "desc" },
    take: BOOKING_LIST_LIMIT,
  });
}

export type Cancellation = { reason: string; note: string | null };

/** Staff took the payment on site: how, and who recorded it. */
export type CounterPayment = {
  method: CounterPaymentMethod;
  recordedById: string;
  recordedByName: string;
};

/** Who to tell about a status change: the customer, in their language. */
const customerOf = {
  reference: true,
  startAt: true,
  endAt: true,
  user: { select: { email: true, name: true, locale: true, deletedAt: true } },
} as const;

/**
 * Staff cancels a booking, always with a reason. The update is conditional on the status read, so
 * a concurrent change (another admin, the handover report) makes it fail instead of overwriting.
 * Cancelling frees the slot: Booking_no_overlap only covers PENDING and CONFIRMED. Returns the
 * customer to notify.
 * No email (D32) but one: a night booking the agency refused, or let pass (D62). The customer was
 * waiting for that answer. Not sent when they asked to cancel themselves.
 */
export async function cancelBooking(
  bookingId: string,
  why: Cancellation,
  now: Date,
  /** Staff member who cancels; none for an automatic release (lapsed booking). */
  staffName: string | null = null,
  /** An automatic release passes PENDING only: never a booking staff has just confirmed. */
  from: BookingStatus[] = ALLOWED_FROM.CANCELLED,
) {
  const target = "CANCELLED";
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { status: true, inspections: { where: { kind: "PICKUP" }, select: { id: true } } },
  });
  if (!booking) return { ok: false as const, error: "statusChanged" as BookingStatusError };
  const error = checkAdminTransition(
    { status: booking.status, pickedUp: booking.inspections.length > 0 },
    target,
  );
  if (error) return { ok: false as const, error };

  // Status change and credit note commit together: a cancelled invoiced booking always has one.
  const changed = await prisma.$transaction(async (tx) => {
    // Read under a lock: an approval at the same moment decides which of the two emails is true.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const nightRequest = await tx.booking.count({
      where: { id: bookingId, status: "PENDING", needsApproval: true, expiresAt: null },
    });
    const { count } = await tx.booking.updateMany({
      where: {
        id: bookingId,
        status: { in: from },
        // Re-checked here: the handover report may have been saved since the read.
        inspections: { none: { kind: "PICKUP" } },
      },
      data: { status: target, cancelledAt: now, cancelReason: why.reason, cancelNote: why.note },
    });
    if (count !== 1) return null;
    await issueCreditNote(tx, bookingId, now); // no-op if it was never invoiced
    // Nothing left to answer on a cancelled booking.
    await tx.discountRequest.updateMany({
      where: { bookingId, status: "PENDING" },
      data: { status: "REJECTED", decidedAt: now },
    });
    // The customer asked to cancel: it is done, whatever reason staff picked.
    const asked = await tx.cancellationRequest.updateMany({
      where: { bookingId, status: "PENDING" },
      data: { status: "APPROVED", decidedAt: now, decidedByName: staffName },
    });
    const byCustomer = asked.count > 0 || why.reason === "customerRequest";
    return { nightDeclined: nightRequest === 1 && !byCustomer };
  });
  if (!changed) return { ok: false as const, error: "statusChanged" as BookingStatusError };
  const customer = await prisma.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: customerOf,
  });
  const { user, ...dates } = customer;
  if (changed.nightDeclined && !user.deletedAt) {
    sendEmailAfterResponse({
      ...nightBookingDeclinedEmail(user.email, emailLocale(user.locale), user.name, dates),
      bookingId,
    });
  }
  return { ok: true as const, booking: customer };
}

/**
 * Staff accepts a night booking (D62): confirmed. Only while it waits for that and nothing else:
 * its address proven (no expiresAt left) and its pick-up still to come. The update is conditional, so a
 * double click or a cancellation in between changes nothing. Returns the customer to notify.
 */
export async function approveNightBooking(bookingId: string, now: Date) {
  const { count } = await prisma.booking.updateMany({
    where: {
      id: bookingId,
      status: "PENDING",
      needsApproval: true,
      expiresAt: null,
      approvalDueAt: { gt: now },
    },
    data: { status: "CONFIRMED" },
  });
  if (count !== 1) return { ok: false as const, error: "statusChanged" as BookingStatusError };
  const booking = await prisma.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: customerOf,
  });
  return { ok: true as const, booking };
}

export type RecordPaymentError = BookingStatusError | "paymentNotDue" | "balanceChanged";

/**
 * Staff took the full amount when the customer collects the car: payment, then invoice, in one
 * transaction. The row lock makes a double click wait, then find the invoice and stop. The
 * amount is read here: an accepted discount request may have changed it since the page loaded.
 */
export async function recordCounterPayment(
  bookingId: string,
  payment: CounterPayment,
  now: Date,
  /** The total the page showed: a different one now (an online extension meanwhile) is refused. */
  expectedCents?: number,
): Promise<{ ok: true; reference: string } | { ok: false; error: RecordPaymentError }> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        reference: true,
        totalCents: true,
        billedToPartner: true,
        invoices: {
          where: { kind: "INVOICE", extensionId: null, voidedAt: null },
          select: { id: true },
        },
        discountRequests: { where: { status: "PENDING" }, select: { id: true } },
      },
    });
    // A SAV courtesy car is never paid at the counter: the partner is invoiced at the reception
    // (D40, recordInspection).
    if (
      !booking ||
      booking.status !== "CONFIRMED" ||
      booking.billedToPartner ||
      booking.invoices.length > 0
    ) {
      return { ok: false as const, error: "paymentNotDue" as const };
    }
    // Answer the customer first, or they pay the old price.
    if (booking.discountRequests.length > 0) {
      return { ok: false as const, error: "discountRequestPending" as const };
    }
    if (expectedCents !== undefined && expectedCents !== booking.totalCents) {
      return { ok: false as const, error: "balanceChanged" as const };
    }
    await tx.payment.create({
      data: { ...payment, bookingId, amountCents: booking.totalCents, paidAt: now },
    });
    await issueInvoice(tx, bookingId, now, payment.method);
    return { ok: true as const, reference: booking.reference };
  });
}

/**
 * The paper condition reports of a rental typed in afterwards (D28), dated when they happened so
 * the vehicle's history and maintenance alerts read them in order. An ongoing one keeps its return
 * for the site, done like any other.
 */
async function recordPaperInspections(
  tx: Prisma.TransactionClient,
  bookingId: string,
  period: { start: Date; end: Date | null },
  paper: { readings: PaperReadings; staffId: string },
  stage: PaperStage,
) {
  const { pickup, dropoff } = paper.readings;
  await tx.inspection.create({
    data: {
      bookingId,
      kind: "PICKUP",
      ...pickup,
      createdById: paper.staffId,
      createdAt: period.start,
    },
  });
  if (stage !== "finished" || !period.end) return;
  if (!dropoff) throw new Error("A finished paper rental needs its return readings");
  await tx.inspection.create({
    data: {
      bookingId,
      kind: "RETURN",
      ...dropoff,
      createdById: paper.staffId,
      createdAt: period.end,
    },
  });
}
