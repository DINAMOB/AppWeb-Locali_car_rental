"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { CANCEL_REASONS, parseReason, type AdminActionState } from "@/lib/admin-action";
import { parseEurosToCents } from "@/lib/fleet-care";
import { formatCsvAmount } from "@/lib/invoice";
import { isCounterPaymentMethod } from "@/lib/payment";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { cancelBooking, recordCounterPayment } from "@/server/bookings";
import { allowOnSiteDeposit, captureDeposit, releaseDeposit } from "@/server/deposits";
import { sendEmailAfterResponse } from "@/server/email";
import { bookingCancelledEmail, emailLocale } from "@/server/email-templates";

// Admin only: each action checks the role itself, the buttons being shown only to admins is
// not a protection.

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to a booking in the page: the full amount, taken when the customer collects the car. */
export async function recordPaymentAction(
  bookingId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin();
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
  refresh();
  return {};
}

/** Bound in the page: the customer may leave the deposit at the counter. Confirms the booking. */
export async function allowOnSiteDepositAction(bookingId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin();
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
  const { user: admin } = await requireAdmin();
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
  const { user: admin } = await requireAdmin();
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
  const { user: admin } = await requireAdmin();
  if (!isId(bookingId)) return { error: "invalidForm" };
  const why = parseReason(formData, CANCEL_REASONS);
  if (!why.ok) return { error: why.error };

  const result = await cancelBooking(bookingId, { reason: why.reason, note: why.note }, new Date());
  if (!result.ok) return { error: result.error };
  // The hold has no reason to stay. If Stripe fails, staff still sees it held and can retry.
  await releaseDeposit(bookingId);
  const { reference, user } = result.booking;
  // The reason key only: the free-text note may hold personal details.
  await logAudit(admin, {
    action: "booking.cancel",
    targetType: "booking",
    targetId: bookingId,
    details: { reference, reason: why.reason },
  });
  // Archived accounts have no address left (deleted-…@deleted.invalid).
  if (!user.deletedAt) {
    sendEmailAfterResponse(
      bookingCancelledEmail(
        user.email,
        emailLocale(user.locale),
        user.name,
        reference,
        why.reason,
        why.note,
      ),
    );
  }
  refresh();
  return {};
}
