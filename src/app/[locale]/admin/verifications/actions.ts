"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { LICENSE_REJECT_REASONS, parseReason, type AdminActionState } from "@/lib/admin-action";
import { requireAdmin } from "@/server/auth";
import { sendEmailAfterResponse } from "@/server/email";
import { emailLocale, licenseRejectedEmail } from "@/server/email-templates";
import { rejectLicense, verifyLicense } from "@/server/users";

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to the customer id in the page. The verifier is the signed-in admin. */
export async function verifyLicenseAction(userId: string): Promise<AdminActionState> {
  const { user } = await requireAdmin();
  if (!isId(userId)) return { error: "invalidForm" };
  const result = await verifyLicense(user, userId, new Date());
  if (!result.ok) return { error: result.error };
  refresh();
  return {};
}

/** Bound to the customer id in the page; the reason (and note) come from the form. */
export async function rejectLicenseAction(
  userId: string,
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireAdmin();
  if (!isId(userId)) return { error: "invalidForm" };
  const why = parseReason(formData, LICENSE_REJECT_REASONS);
  if (!why.ok) return { error: why.error };

  const result = await rejectLicense(userId);
  if (!result.ok) return { error: result.error };
  const { email, locale, name } = result.customer;
  sendEmailAfterResponse(
    licenseRejectedEmail(email, emailLocale(locale), name, why.reason, why.note),
  );
  refresh();
  return {};
}
