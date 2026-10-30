"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { CANCEL_REASONS, parseReason, type AdminActionState } from "@/lib/admin-action";
import { requireAdmin } from "@/server/auth";
import { setBookingStatus } from "@/server/bookings";
import { sendEmailAfterResponse } from "@/server/email";
import { bookingCancelledEmail, emailLocale } from "@/server/email-templates";

// Admin only: each action checks the role itself, the buttons being shown only to admins is
// not a protection.

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to a booking in the page: payment received at the counter, until Stripe exists. */
export async function confirmBookingAction(bookingId: string): Promise<AdminActionState> {
  await requireAdmin();
  if (!isId(bookingId)) return { error: "invalidForm" };
  const result = await setBookingStatus(bookingId, { target: "CONFIRMED" }, new Date());
  if (!result.ok) return { error: result.error };
  refresh();
  return {};
}

/** Bound to a booking in the page; the reason (and note) come from the form. */
export async function cancelBookingAction(
  bookingId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireAdmin();
  if (!isId(bookingId)) return { error: "invalidForm" };
  const why = parseReason(formData, CANCEL_REASONS);
  if (!why.ok) return { error: why.error };

  const result = await setBookingStatus(
    bookingId,
    { target: "CANCELLED", reason: why.reason, note: why.note },
    new Date(),
  );
  if (!result.ok) return { error: result.error };
  const { reference, user } = result.booking;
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
