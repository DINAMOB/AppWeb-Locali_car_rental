"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminActionState } from "@/lib/admin-action";
import { parseDiscountForm, type DiscountError } from "@/lib/discount";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { decideDiscountRequest } from "@/server/discount-requests";
import { createDiscount, setDiscountActive } from "@/server/discounts";
import { sendEmailAfterResponse } from "@/server/email";
import { discountRequestEmail, emailLocale } from "@/server/email-templates";
import { announceDiscount } from "@/server/newsletter";

/** `savedAt` changes on every creation: the form starts afresh (its key). */
export type DiscountState = { error?: DiscountError; saved?: boolean; savedAt?: number };

export async function createDiscountAction(
  _prev: DiscountState,
  formData: FormData,
): Promise<DiscountState> {
  const { user: admin } = await requireAdmin("MARKETING");
  const parsed = parseDiscountForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const created = await createDiscount(admin.id, parsed.value);
  if (!created.ok) return { error: created.error };
  // Not the name (free text, like the other staff notes) nor the customer's address.
  const { percent, minDays, maxDays, clientEmail } = parsed.value;
  await logAudit(admin, {
    action: "discount.create",
    targetType: "discount",
    targetId: created.id,
    details: { percent, minDays, maxDays, personal: clientEmail !== null },
  });
  refresh();
  return { saved: true, savedAt: Date.now() };
}

/** Bound to a customer's request in the page. The customer is told either way. */
export async function decideDiscountRequestAction(
  requestId: string,
  approve: boolean,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("MARKETING");
  if (!z.uuid().safeParse(requestId).success) return { error: "invalidForm" };
  const decided = await decideDiscountRequest(requestId, approve, admin.name, new Date());
  if (!decided) return { error: "statusChanged" };
  const { booking, percent, totalCents } = decided;
  await logAudit(admin, {
    action: approve ? "discount.approve" : "discount.reject",
    targetType: "booking",
    targetId: booking.id,
    details: { reference: booking.reference, percent },
  });
  const { user } = booking;
  // Archived accounts have no address left (deleted-…@deleted.invalid).
  if (!user.deletedAt) {
    sendEmailAfterResponse(
      discountRequestEmail(
        approve,
        user.email,
        emailLocale(user.locale),
        user.name,
        booking,
        percent,
        totalCents,
      ),
    );
  }
  refresh();
  return {};
}

/** Bound to a discount in the page: emails the subscribers, once (announceDiscount). */
export async function announceDiscountAction(discountId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("MARKETING");
  if (!z.uuid().safeParse(discountId).success) return { error: "invalidForm" };
  const sent = await announceDiscount(discountId, new Date());
  if (!sent) return { error: "statusChanged" };
  await logAudit(admin, {
    action: "discount.announce",
    targetType: "discount",
    targetId: discountId,
    details: { recipients: sent.recipients },
  });
  refresh();
  return {};
}

/** Bound to a discount in the page. New bookings stop (or start) getting it at once. */
export async function setDiscountActiveAction(
  discountId: string,
  active: boolean,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("MARKETING");
  if (!z.uuid().safeParse(discountId).success) return { error: "invalidForm" };
  if (!(await setDiscountActive(discountId, active))) return { error: "invalidForm" };
  await logAudit(admin, {
    action: "discount.update",
    targetType: "discount",
    targetId: discountId,
    details: { active },
  });
  refresh();
  return {};
}
