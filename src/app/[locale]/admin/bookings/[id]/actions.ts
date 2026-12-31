"use server";

import { refresh } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { hasSpecialGrant } from "@/server/staff-accounts";
import { deleteBookingForGood } from "@/server/test-data";
import { INCIDENT_STATUSES, parseIncidentForm, type IncidentStatus } from "@/lib/incident";
import { reportIncident, setIncidentStatus } from "@/server/incidents";
import { z } from "zod";
import {
  CANCEL_REASONS,
  parseReason,
  type AdminActionState,
  type AdminFormState,
} from "@/lib/admin-action";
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
  withdrawExtension,
} from "@/server/extensions";
import { approveNightBooking, cancelBooking, recordCounterPayment } from "@/server/bookings";
import { allowOnSiteDeposit, captureDeposit, releaseDeposit } from "@/server/deposits";
import { sendEmailAfterResponse } from "@/server/email";
import {
  emailLocale,
  extensionDecidedEmail,
  nightBookingApprovedEmail,
} from "@/server/email-templates";
import { toLocale } from "@/i18n/routing";
import { parseEmailCopies } from "@/lib/email-copies";
import {
  sendInvoiceCopies,
  sendInvoiceToCustomer,
  sendPartnerInvoice,
} from "@/server/booking-documents";
import { readNewDailyRate } from "@/lib/booking-change";
import type { RescheduleFormState } from "@/components/admin/reschedule-form";
import { agencyDateTime } from "@/lib/rental-search";
import {
  changeBookingVehicle,
  correctBookingDriver,
  correctInvoice,
  rescheduleBooking,
  settleBalance,
} from "@/server/booking-changes";
import type { VehicleChangeFormState } from "@/components/admin/vehicle-change-form";
import { RETURN_CHARGE_KINDS, parseChargeForm, type ReturnChargeKind } from "@/lib/return-charges";
import {
  addBookingCharge,
  proposedChargeCents,
  removeBookingCharge,
} from "@/server/return-charges";

// Admin only: each action checks the role itself, the buttons being shown only to admins is
// not a protection.

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to a booking in the page: the full amount, taken when the customer collects the car. */
export async function recordPaymentAction(
  bookingId: string,
  expectedCents: number,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const method = formData.get("method");
  if (!isId(bookingId) || !Number.isSafeInteger(expectedCents) || !isCounterPaymentMethod(method)) {
    return { error: "invalidForm" };
  }
  const result = await recordCounterPayment(
    bookingId,
    { method, recordedById: admin.id, recordedByName: admin.name },
    new Date(),
    expectedCents,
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

/**
 * Bound in the page: the balance left once the price changed after payment (D36, D50), taken at
 * the counter, or refunded. The amount is read on the server.
 */
export async function settleBalanceAction(
  bookingId: string,
  expectedCents: number,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const method = formData.get("method");
  if (!isId(bookingId) || !Number.isSafeInteger(expectedCents) || !isCounterPaymentMethod(method)) {
    return { error: "invalidForm" };
  }
  const result = await settleBalance(
    bookingId,
    { method, recordedById: admin.id, recordedByName: admin.name },
    new Date(),
    expectedCents,
  );
  if (!result.ok) return { error: result.error };
  if (result.invoiceReissued) await sendInvoiceToCustomer(bookingId);
  refresh();
  return {};
}

const isChargeKind = (v: unknown): v is ReturnChargeKind =>
  RETURN_CHARGE_KINDS.includes(v as ReturnChargeKind);

/**
 * Bound to a booking and a fee kind in the page (D59): the fee staff decided at the return. The
 * proposal is computed again on the server; the amount typed is bounded, and needs a reason
 * when it differs. The invoice is corrected, the balance is taken with settleBalanceAction.
 */
export async function addReturnChargeAction(
  bookingId: string,
  kind: ReturnChargeKind,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId) || !isChargeKind(kind)) return { error: "invalidForm" };
  const proposal = await proposedChargeCents(bookingId, kind);
  const decision = parseChargeForm(formData, proposal?.amountCents ?? null);
  if (!decision.ok) return { error: decision.error };
  const result = await addBookingCharge(admin, bookingId, kind, decision, new Date());
  if (!result.ok) return { error: result.error };
  refresh();
  return {};
}

/** A fee charged by mistake (D59): withdrawn, the invoice corrected again (audited). */
export async function removeReturnChargeAction(
  bookingId: string,
  kind: ReturnChargeKind,
): Promise<AdminFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId) || !isChargeKind(kind)) return { error: "invalidForm" };
  const result = await removeBookingCharge(admin, bookingId, kind, new Date());
  if (!result.ok) return { error: result.error };
  refresh();
  return { done: true };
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

/** Bound in the page: staff accepts an online booking for the night (D62); the customer is told. */
export async function approveNightBookingAction(bookingId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  const result = await approveNightBooking(bookingId, new Date());
  if (!result.ok) return { error: result.error };
  const { user, ...booking } = result.booking;
  await logAudit(admin, {
    action: "booking.approve",
    targetType: "booking",
    targetId: bookingId,
    details: { reference: booking.reference },
  });
  if (!user.deletedAt) {
    sendEmailAfterResponse({
      ...nightBookingApprovedEmail(user.email, emailLocale(user.locale), user.name, {
        id: bookingId,
        ...booking,
      }),
      bookingId,
    });
  }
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
  // Only a night booking still to accept gets one, sent by cancelBooking (D62).
  refresh();
  return {};
}

/** The customer hears about every decision on their rental's length. */
async function notifyExtension(bookingId: string, approved: boolean) {
  const { newEndAt, extraCents, booking } = await extensionCustomer(bookingId);
  if (booking.user.deletedAt) return;
  sendEmailAfterResponse({
    ...extensionDecidedEmail(
      booking.user.email,
      emailLocale(booking.user.locale),
      booking.user.name,
      approved,
      {
        reference: booking.reference,
        bookingId: booking.id,
        newEndAt,
        extraCents: booking.billedToPartner ? null : extraCents,
      },
    ),
    bookingId: booking.id,
  });
}

/**
 * Courtesy car kept on without a known return (D80): not an extension, which has a date and a
 * price, but its end removed (D77). rescheduleBooking refuses it on any other booking.
 */
async function extendWithoutEnd(
  admin: { id: string; name: string },
  bookingId: string,
): Promise<ExtensionFormState> {
  if (!isId(bookingId)) return { error: "statusChanged" };
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { startAt: true },
  });
  if (!booking) return { error: "statusChanged" };
  const actor = { id: admin.id, name: admin.name };
  const period = { start: booking.startAt, end: null };
  const result = await rescheduleBooking(bookingId, period, actor, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(actor, {
    action: "booking.reschedule",
    targetType: "booking",
    targetId: bookingId,
    details: {
      reference: result.reference,
      startAt: booking.startAt.toISOString(),
      endAt: null,
      previousTotalCents: result.previousTotalCents,
      totalCents: result.totalCents,
    },
  });
  refresh();
  return {};
}

/** Bound in the page: staff extends at once (phone, counter, late return). */
export async function extendBookingAction(
  bookingId: string,
  _prev: ExtensionFormState,
  formData: FormData,
): Promise<ExtensionFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (formData.get("openEnd") === "on") return extendWithoutEnd(admin, bookingId);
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

/** Bound to an extension in the page: billed apart, never paid, withdrawn. */
export async function withdrawExtensionAction(extensionId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(extensionId)) return { error: "invalidForm" };
  const result = await withdrawExtension(extensionId, admin.name, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "extension.reject",
    targetType: "booking",
    targetId: result.bookingId,
  });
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
export async function verifyBookingLicenseAction(
  bookingId: string,
  seenAt: Date,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId) || !(seenAt instanceof Date)) return { error: "invalidForm" };
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { userId: true },
  });
  if (!booking) return { error: "invalidForm" };
  const result = await verifyLicense(admin, booking.userId, new Date(), seenAt);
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
 * Bound in the page: the driver of the contract taken again from the customer's file (D72). The
 * amendment writes the audit line.
 */
export async function correctDriverAction(
  bookingId: string,
  seenAt: Date,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId) || !(seenAt instanceof Date)) return { error: "invalidForm" };
  const actor = { id: admin.id, name: admin.name };
  const result = await correctBookingDriver(bookingId, seenAt, actor);
  if (!result.ok) return { error: result.error };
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
  // Courtesy car whose return is not known (D77): checkReschedule refuses it on any other booking.
  const openEnd = value("openEnd") === "on";
  const end = openEnd ? null : agencyDateTime(value("endDate"), value("endTime"));
  if (!isId(bookingId) || !start || (!end && !openEnd)) return { error: "rescheduleInvalid" };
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
      endAt: end?.toISOString() ?? null,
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
  // The corrected invoice goes to whoever pays it: the partner, or now the customer too, with
  // the new invoice and the credit note attached (D61).
  if (partnerBooking?.billedToPartner) await sendPartnerInvoice(bookingId, toLocale(pageLocale));
  else await sendInvoiceToCustomer(bookingId, { creditNoteId: result.creditNote.id });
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

/** Bound in the page: the current invoice to other addresses. The log says how many, not which. */
export async function sendInvoiceCopiesAction(
  bookingId: string,
  pageLocale: string,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(bookingId)) return { error: "invalidForm" };
  const copies = parseEmailCopies(formData.get("copies"));
  if (!copies) return { error: "invalidCopies" };
  if (!(await sendInvoiceCopies(bookingId, copies, toLocale(pageLocale)))) {
    return { error: "nothingToSend" };
  }
  await logAudit(admin, {
    action: "documents.resend",
    targetType: "booking",
    targetId: bookingId,
    details: { what: "invoiceCopy", count: copies.length },
  });
  return { done: true };
}

/** A rental incident (D63): accident, breakdown, theft or vandalism. Staff only, audited. */
export async function reportIncidentAction(
  bookingId: string,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!z.uuid().safeParse(bookingId).success) return { error: "invalidForm" };
  const input = parseIncidentForm(formData, new Date());
  if (!input.ok) return { error: input.error };
  const result = await reportIncident(admin, bookingId, input.value);
  if (!result.ok)
    return { error: result.error === "unknownBooking" ? "invalidForm" : result.error };
  refresh();
  return { done: true };
}

/** Moves an incident on; closing it needs its outcome (note). */
export async function setIncidentStatusAction(
  bookingId: string,
  incidentId: string,
  to: IncidentStatus,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (
    !z.uuid().safeParse(bookingId).success ||
    !z.uuid().safeParse(incidentId).success ||
    !(INCIDENT_STATUSES as readonly string[]).includes(to)
  ) {
    return { error: "invalidForm" };
  }
  const note = formData.get("note");
  const result = await setIncidentStatus(
    admin,
    bookingId,
    incidentId,
    to,
    typeof note === "string" ? note : null,
    new Date(),
  );
  if (!result.ok)
    return { error: result.error === "unknownBooking" ? "invalidForm" : result.error };
  refresh();
  return { done: true };
}

/**
 * Deletes the booking for good, with its invoices and payments (D64). Only for an account the
 * developer gave the grant to (read in the database), BOOKINGS right as every action here.
 */
export async function deleteBookingAction(
  bookingId: string,
  pageLocale: string,
): Promise<AdminFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!z.uuid().safeParse(bookingId).success) return { error: "invalidForm" };
  if (!(await hasSpecialGrant(admin.id, "DELETE_BOOKINGS"))) return { error: "forbidden" };
  const result = await deleteBookingForGood(admin, bookingId);
  if (!result.ok) return { error: result.error };
  // The page's locale, bound there: next/root-params cannot be read in a Server Action.
  return redirect({ href: "/admin/bookings", locale: toLocale(pageLocale) });
}
