"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminFormState } from "@/lib/admin-action";
import { SITE_MESSAGE_MAX, SITE_MESSAGE_TONES, SITE_THEMES } from "@/lib/client-environment";
import { agencyDateTime } from "@/lib/rental-search";
import { requireAdmin } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { setSiteMessage, setSiteTheme } from "@/server/client-environment";
import { setVehicleVisible } from "@/server/vehicles";

const messageForm = z.object({
  fr: z.string().trim().max(SITE_MESSAGE_MAX),
  en: z.string().trim().max(SITE_MESSAGE_MAX),
  tone: z.enum(SITE_MESSAGE_TONES),
  until: z.union([z.literal(""), z.iso.date()]),
});

/** The message on top of the customer pages (D66): Marketing right. Until a day, included. */
export async function saveSiteMessageAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("MARKETING");
  const parsed = messageForm.safeParse({
    fr: formData.get("fr") ?? "",
    en: formData.get("en") ?? "",
    tone: formData.get("tone"),
    until: formData.get("until") ?? "",
  });
  if (!parsed.success) return { error: "invalidForm" };
  const { fr, en, tone, until } = parsed.data;
  // The whole last day, at the agency: up to 23:59 there.
  const lastMinute = until ? agencyDateTime(until, "23:59") : null;
  await setSiteMessage(user, {
    fr,
    en,
    tone,
    until: lastMinute && new Date(lastMinute.getTime() + 60_000),
  });
  refresh();
  return { done: true };
}

/** Takes the message off at once. */
export async function clearSiteMessageAction(): Promise<AdminFormState> {
  const { user } = await requireAdmin("MARKETING");
  await setSiteMessage(user, { fr: "", en: "", tone: "INFO", until: null });
  refresh();
  return { done: true };
}

/** The seasonal theme (Christmas, Halloween…) of the customer pages. */
export async function saveSiteThemeAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("MARKETING");
  const theme = z.enum(SITE_THEMES).safeParse(formData.get("theme"));
  if (!theme.success) return { error: "invalidForm" };
  await setSiteTheme(user, theme.data);
  refresh();
  return { done: true };
}

/** Shows or hides a car on the site, from the fleet list of this page: the Fleet right. */
export async function setVehicleOnSiteAction(
  vehicleId: string,
  visible: boolean,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("FLEET");
  if (!z.uuid().safeParse(vehicleId).success) return { error: "invalidForm" };
  if (!(await setVehicleVisible(vehicleId, visible))) return { error: "statusChanged" };
  await logAudit(user, {
    action: "vehicle.update",
    targetType: "vehicle",
    targetId: vehicleId,
    details: { fields: ["active"], active: visible },
  });
  refresh();
  return { done: true };
}
