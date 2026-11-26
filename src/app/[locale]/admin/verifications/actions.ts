"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { LICENSE_REJECT_REASONS, parseReason, type AdminActionState } from "@/lib/admin-action";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { sendEmailAfterResponse } from "@/server/email";
import { emailLocale, licenseRejectedEmail } from "@/server/email-templates";
import { deleteLicenseScans } from "@/server/scans";
import { rejectLicense, verifyLicense } from "@/server/users";

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to the customer id in the page. The verifier is the signed-in admin. */
export async function verifyLicenseAction(userId: string): Promise<AdminActionState> {
  const { user } = await requireAdmin("CUSTOMERS");
  if (!isId(userId)) return { error: "invalidForm" };
  const result = await verifyLicense(user, userId, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(user, { action: "license.verify", targetType: "user", targetId: userId });
  // Checked: the scan has done its job (docs/legal.md section 3).
  await deleteLicenseScans(userId);
  refresh();
  return {};
}

/** Bound to the customer id in the page; the reason (and note) come from the form. */
export async function rejectLicenseAction(
  userId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const { user: admin } = await requireAdmin("CUSTOMERS");
  if (!isId(userId)) return { error: "invalidForm" };
  const why = parseReason(formData, LICENSE_REJECT_REASONS);
  if (!why.ok) return { error: why.error };

  const result = await rejectLicense(userId);
  if (!result.ok) return { error: result.error };
  // The reason key only: never the licence number, nor the free-text note.
  await logAudit(admin, {
    action: "license.reject",
    targetType: "user",
    targetId: userId,
    details: { reason: why.reason },
  });
  await deleteLicenseScans(userId);
  const { email, locale, name } = result.customer;
  sendEmailAfterResponse(
    licenseRejectedEmail(email, emailLocale(locale), name, why.reason, why.note),
  );
  refresh();
  return {};
}
