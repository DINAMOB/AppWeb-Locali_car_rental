"use server";

import { refresh } from "next/cache";
import { parseReturnChargeSettings } from "@/lib/return-charges";
import { requireOwner } from "@/server/auth";
import { saveReturnChargeSettings } from "@/server/return-charges";

export type ReturnFeesState = { error?: "invalid"; saved?: boolean };

/** The return fee scale (D59): the owner only. Bookings already charged keep their amounts. */
export async function saveReturnFeesAction(
  _prev: ReturnFeesState,
  formData: FormData,
): Promise<ReturnFeesState> {
  const { user } = await requireOwner();
  const parsed = parseReturnChargeSettings(formData);
  if (!parsed.ok) return { error: "invalid" };
  await saveReturnChargeSettings(user, parsed.value);
  refresh();
  return { saved: true };
}
