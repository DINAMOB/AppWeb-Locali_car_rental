"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { parseVehicleForm, type VehicleFormError } from "@/lib/vehicle-form";
import { requireAdmin } from "@/server/auth";
import { saveVehicle } from "@/server/vehicles";

export type VehicleFormState = { error?: VehicleFormError };

/** Bound to the vehicle id in the edit page, to null in the new vehicle page. */
export async function saveVehicleAction(
  vehicleId: string | null,
  _prev: VehicleFormState,
  formData: FormData,
): Promise<VehicleFormState> {
  await requireAdmin();
  if (vehicleId !== null && !z.uuid().safeParse(vehicleId).success) return { error: "invalidForm" };
  const input = parseVehicleForm(formData, new Date().getFullYear());
  if (!input.ok) return { error: input.error };

  const result = await saveVehicle(input.value, vehicleId ?? undefined);
  if (!result.ok) return { error: result.error };
  return redirect({ href: `/admin/vehicles/${result.id}`, locale: await getLocale() });
}
