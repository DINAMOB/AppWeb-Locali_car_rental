"use server";

import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireOwner } from "@/server/auth";
import { setMaintenance } from "@/server/site-settings";

/** Owner only: puts the public site in maintenance, or opens it again. */
export async function setMaintenanceAction(pageLocale: string, formData: FormData): Promise<void> {
  const { user } = await requireOwner();
  const on = formData.get("on") === "true";
  await setMaintenance(user, on, new Date());
  redirect({ href: "/admin/maintenance", locale: toLocale(pageLocale) });
}
