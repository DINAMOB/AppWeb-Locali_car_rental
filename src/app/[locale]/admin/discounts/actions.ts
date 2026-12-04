"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminActionState } from "@/lib/admin-action";
import { parseDiscountForm, type DiscountError } from "@/lib/discount";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { applyAgencyOffer, decideDiscountRequest } from "@/server/discount-requests";
import { createDiscount, setDiscountActive } from "@/server/discounts";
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

/** Bound to a customer's request in the page. */
export async function decideDiscountRequestAction(
  requestId: string,
  approve: boolean,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("MARKETING");
  if (!z.uuid().safeParse(requestId).success) return { error: "invalidForm" };
  const decided = await decideDiscountRequest(requestId, approve, admin.name, new Date());
  if (!decided) return { error: "statusChanged" };
  const { booking, percent } = decided;
  await logAudit(admin, {
    action: approve ? "discount.approve" : "discount.reject",
    targetType: "booking",
    targetId: booking.id,
    details: { reference: booking.reference, percent },
  });
  // No email (D32): the new price shows on the customer's booking page.
  refresh();
  return {};
}

/** Bound in the booking file: staff grants the discount available on this booking. */
export async function applyAgencyOfferAction(bookingId: string): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("MARKETING");
  if (!z.uuid().safeParse(bookingId).success) return { error: "invalidForm" };
  const applied = await applyAgencyOffer(bookingId, admin.name, new Date());
  if (!applied) return { error: "statusChanged" };
  await logAudit(admin, {
    action: "discount.approve",
    targetType: "booking",
    targetId: bookingId,
    details: { percent: applied.discount.percent, totalCents: applied.totalCents },
  });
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
