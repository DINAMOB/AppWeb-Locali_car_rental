"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { CANCEL_REASONS, parseReason, type AdminActionState } from "@/lib/admin-action";
import { parseEurosToCents } from "@/lib/fleet-care";
import { formatCsvAmount } from "@/lib/invoice";
import { isCounterPaymentMethod } from "@/lib/payment";
import { logAudit } from "@/server/audit";
import type { ExtensionFormState } from "@/components/extension-form";
import { parseNewEnd } from "@/lib/extension";
import { requireAdmin } from "@/server/auth";
import { prisma } from "@/lib/prisma";
import { verifyLicense } from "@/server/users";
import {
  decideExtension,
  extendByStaff,
  extensionCustomer,
  recordExtensionPayment,
} from "@/server/extensions";
import { cancelBooking, recordCounterPayment } from "@/server/bookings";
import { allowOnSiteDeposit, captureDeposit, releaseDeposit } from "@/server/deposits";
import { sendEmailAfterResponse } from "@/server/email";
import { customerInvoiceEmail, emailLocale, extensionDecidedEmail } from "@/server/email-templates";
import { toLocale } from "@/i18n/routing";
import { sendPartnerInvoice } from "@/server/booking-documents";
import { readNewDailyRate } from "@/lib/booking-change";
import { hasRealEmail } from "@/lib/client-email";
import type { RescheduleFormState } from "@/components/admin/reschedule-form";
import { agencyDateTime } from "@/lib/rental-search";
import { changeBookingVehicle, correctInvoice, rescheduleBooking } from "@/server/booking-changes";
import type { VehicleChangeFormState } from "@/components/admin/vehicle-change-form";

// Admin only: each action checks the role itself, the buttons being shown only to admins is
// not a protection.

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to a booking in the page: the full amount, taken when the customer collects the car. */
export async function recordPaymentAction(
  bookingId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const method = formData.get("method");
  if (!isId(bookingId) || !isCounterPaymentMethod(method)) return { error: "invalidForm" };
  const result = await recordCounterPayment(
    bookingId,
    { method, recordedById: admin.id, recordedByName: admin.name },
    new Date(),
  );
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "booking.payment",
    targetType: "booking",
    targetId: bookingId,
    details: { reference: result.reference, method },
  });
  await sendInvoiceToCustomer(bookingId);
  refresh();
  return {};
}

/** The invoice just issued, with the contract, to the customer's address (if they have one). */
async function sendInvoiceToCustomer(bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      reference: true,
      billedToPartner: true,
      user: { select: { email: true, name: true, locale: true, deletedAt: true } },
      invoices: {
        where: { kind: "INVOICE", extensionId: null, voidedAt: null },
        select: { id: true, number: true, totalCents: true },
      },
    },
  });
  const invoice = booking?.invoices[0];
  if (!booking || !invoice || booking.billedToPartner || booking.user.deletedAt) return;
  if (!hasRealEmail(booking.user.email)) return;
  sendEmailAfterResponse(
    customerInvoiceEmail(booking.user.email, emailLocale(booking.user.locale), booking.user.name, {
      invoice,
      bookingId,
      reference: booking.reference,
    }),
  );
}

/** Bound in the page: the customer may leave the deposit at the counter. Confirms the booking. */
export async function allowOnSiteDepositAction(bookingId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  if (!(await allowOnSiteDeposit(bookingId))) return { error: "statusChanged" };
  await logAudit(admin, {
    action: "booking.depositOnSite",
    targetType: "booking",
    targetId: bookingId,
  });
  refresh();
  return {};
}

/** Bound in the page: gives the card hold back. */
export async function releaseDepositAction(bookingId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  const result = await releaseDeposit(bookingId);
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "booking.depositRelease",
    targetType: "booking",
    targetId: bookingId,
    details: { reference: result.reference },
  });
  refresh();
  return {};
}

/** Bound in the page: keeps part of the card hold (damage…). */
export async function captureDepositAction(
  bookingId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const amount = formData.get("amount");
  const cents = typeof amount === "string" ? parseEurosToCents(amount) : null;
  if (!isId(bookingId) || cents === null) return { error: "invalidAmount" };
  const result = await captureDeposit(bookingId, cents);
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "booking.depositCapture",
    targetType: "booking",
    targetId: bookingId,
    details: { reference: result.reference, amount: formatCsvAmount(cents) },
  });
  refresh();
  return {};
}

/** Bound to a booking in the page; the reason (and note) come from the form. */
export async function cancelBookingAction(
  bookingId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  const why = parseReason(formData, CANCEL_REASONS);
  if (!why.ok) return { error: why.error };
  return cancelAndNotify(admin, bookingId, { reason: why.reason, note: why.note });
}

/**
 * The customer asked to cancel in time (CGL art. 11): a right, so staff records it, never refuses.
 * The usual cancellation, reason "customerRequest" (credit note if invoiced, deposit released,
 * email). Any refund is done by the agency itself.
 */
export async function acceptCancellationRequestAction(
  bookingId: string,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  return cancelAndNotify(admin, bookingId, { reason: "customerRequest", note: null });
}

async function cancelAndNotify(
  admin: { id: string; name: string },
  bookingId: string,
  why: { reason: (typeof CANCEL_REASONS)[number]; note: string | null },
): Promise<AdminActionState> {
  const result = await cancelBooking(
    bookingId,
    { reason: why.reason, note: why.note },
    new Date(),
    admin.name,
  );
  if (!result.ok) return { error: result.error };
  // The hold has no reason to stay. If Stripe fails, staff still sees it held and can retry.
  await releaseDeposit(bookingId);
  const { reference } = result.booking;
  // The reason key only: the free-text note may hold personal details.
  await logAudit(admin, {
    action: "booking.cancel",
    targetType: "booking",
    targetId: bookingId,
    details: { reference, reason: why.reason },
  });
  // No email (D32): the agency tells the customer itself, most bookings are made at the counter.
  refresh();
  return {};
}

/** The customer hears about every decision on their rental's length. */
async function notifyExtension(bookingId: string, approved: boolean) {
  const { newEndAt, extraCents, booking } = await extensionCustomer(bookingId);
  if (booking.user.deletedAt) return;
  sendEmailAfterResponse(
    extensionDecidedEmail(
      booking.user.email,
      emailLocale(booking.user.locale),
      booking.user.name,
      approved,
      {
        reference: booking.reference,
        bookingId: booking.id,
        newEndAt,
        extraCents,
      },
    ),
  );
}

/** Bound in the page: staff extends at once (phone, counter, late return). */
export async function extendBookingAction(
  bookingId: string,
  _prev: ExtensionFormState,
  formData: FormData,
): Promise<ExtensionFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const newEnd = parseNewEnd(formData);
  if (!isId(bookingId) || !newEnd) return { error: "extensionInvalidDate" };
  const result = await extendByStaff(bookingId, newEnd, admin.name, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(admin, { action: "extension.create", targetType: "booking", targetId: bookingId });
  await notifyExtension(bookingId, true);
  refresh();
  return {};
}

/** Bound to a request in the page: accepting moves the return at the price the customer saw. */
export async function decideExtensionAction(
  extensionId: string,
  approve: boolean,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(extensionId)) return { error: "invalidForm" };
  const result = await decideExtension(extensionId, approve, admin.name, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: approve ? "extension.approve" : "extension.reject",
    targetType: "booking",
    targetId: result.bookingId,
  });
  await notifyExtension(result.bookingId!, approve);
  refresh();
  return {};
}

/** Bound to an extension in the page: its extra amount, taken on site. */
export async function recordExtensionPaymentAction(
  extensionId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const method = formData.get("method");
  if (!isId(extensionId) || !isCounterPaymentMethod(method)) return { error: "invalidForm" };
  const result = await recordExtensionPayment(
    extensionId,
    { method, recordedById: admin.id, recordedByName: admin.name },
    new Date(),
  );
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "extension.payment",
    targetType: "booking",
    targetId: result.bookingId,
    details: { reference: result.reference, method },
  });
  refresh();
  return {};
}

/**
 * Bound to a booking in the page: staff saw the customer's original licence at the counter and
 * it matches the number on file (D32). Same record as the old verification page.
 */
export async function verifyBookingLicenseAction(bookingId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { userId: true },
  });
  if (!booking) return { error: "invalidForm" };
  const result = await verifyLicense(admin, booking.userId, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "license.verify",
    targetType: "user",
    targetId: booking.userId,
  });
  refresh();
  return {};
}

/**
 * Bound in the page: new dates or a new daily rate before the keys go out (customer mistake,
 * flight moved, a price agreed with the customer: D36, owner request).
 */
export async function rescheduleBookingAction(
  bookingId: string,
  pageLocale: string,
  _prev: RescheduleFormState,
  formData: FormData,
): Promise<RescheduleFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const value = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : "";
  };
  const start = agencyDateTime(value("startDate"), value("startTime"));
  const end = agencyDateTime(value("endDate"), value("endTime"));
  if (!isId(bookingId) || !start || !end) return { error: "rescheduleInvalid" };
  const current = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { dailyRateCents: true },
  });
  if (!current) return { error: "statusChanged" };
  const rate = readNewDailyRate(value("rate"), value("rateNote"), current.dailyRateCents);
  if (!rate.ok) return { error: rate.error };
  const result = await rescheduleBooking(
    bookingId,
    { start, end },
    { id: admin.id, name: admin.name },
    new Date(),
    rate.value,
  );
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "booking.reschedule",
    targetType: "booking",
    targetId: bookingId,
    details: {
      reference: result.reference,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      previousTotalCents: result.previousTotalCents,
      totalCents: result.totalCents,
      ...(rate.value && { dailyRateCents: rate.value.dailyRateCents }),
    },
  });
  if (result.partnerInvoiceCorrected) await sendPartnerInvoice(bookingId, toLocale(pageLocale));
  refresh();
  return { done: true };
}

/** Bound in the page: another car before the keys go out, price kept or at its rate (owner). */
export async function changeBookingVehicleAction(
  bookingId: string,
  pageLocale: string,
  _prev: VehicleChangeFormState,
  formData: FormData,
): Promise<VehicleChangeFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const vehicleId = formData.get("vehicleId");
  if (!isId(bookingId) || typeof vehicleId !== "string" || !isId(vehicleId)) {
    return { error: "vehicleChangeUnavailable" };
  }
  const result = await changeBookingVehicle(
    bookingId,
    vehicleId,
    formData.get("reprice") === "1",
    { id: admin.id, name: admin.name },
    new Date(),
  );
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "booking.changeVehicle",
    targetType: "booking",
    targetId: bookingId,
    details: {
      reference: result.reference,
      previousVehicleId: result.previousVehicleId,
      vehicleId,
      previousTotalCents: result.previousTotalCents,
      totalCents: result.totalCents,
    },
  });
  if (result.partnerInvoiceCorrected) await sendPartnerInvoice(bookingId, toLocale(pageLocale));
  refresh();
  return { done: true };
}

/** Bound in the page: credit note for the invoice, then a new one from the booking as it is. */
export async function correctInvoiceAction(
  bookingId: string,
  pageLocale: string,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("PAYMENTS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  const result = await correctInvoice(bookingId, new Date());
  if (!result) return { error: "statusChanged" };
  const partnerBooking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { billedToPartner: true },
  });
  if (partnerBooking?.billedToPartner) await sendPartnerInvoice(bookingId, toLocale(pageLocale));
  await logAudit(admin, {
    action: "invoice.correct",
    targetType: "booking",
    targetId: bookingId,
    details: {
      cancelled: result.previous.number,
      creditNote: result.creditNote.number,
      invoice: result.invoice.number,
    },
  });
  refresh();
  return {};
}
