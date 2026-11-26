"use server";

import { refresh } from "next/cache";
import { parseServicePartnerForm, type ServicePartnerError } from "@/lib/service-partner";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { saveServicePartner } from "@/server/service-partner";

export type ServicePartnerState = { error?: ServicePartnerError; saved?: boolean };

/** The after-sales partner (D34): the PAYMENTS right, since it decides who is billed and how much. */
export async function saveServicePartnerAction(
  _prev: ServicePartnerState,
  formData: FormData,
): Promise<ServicePartnerState> {
  const { user } = await requireAdmin("PAYMENTS");
  const input = parseServicePartnerForm(formData);
  if (!input.ok) return { error: input.error };
  await saveServicePartner(user, input.value);
  await logAudit(user, {
    action: "partner.update",
    targetType: "partner",
    details: { dailyRateCents: input.value.dailyRateCents },
  });
  refresh();
  return { saved: true };
}
