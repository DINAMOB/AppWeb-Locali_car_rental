"use server";

import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { changedFields } from "@/lib/audit";
import { parseVehicleForm, type VehicleFormError } from "@/lib/vehicle-form";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { deleteVehiclePhoto, saveVehiclePhoto } from "@/server/vehicle-photos";
import { getVehicle, saveVehicle } from "@/server/vehicles";

export type VehicleFormState = { error?: VehicleFormError };

/** Bound to the vehicle id in the edit page, to null in the new vehicle page. */
export async function saveVehicleAction(
  vehicleId: string | null,
  pageLocale: string,
  _prev: VehicleFormState,
  formData: FormData,
): Promise<VehicleFormState> {
  const { user } = await requireAdmin("FLEET");
  if (vehicleId !== null && !z.uuid().safeParse(vehicleId).success) return { error: "invalidForm" };
  const input = parseVehicleForm(formData, new Date().getFullYear());
  if (!input.ok) return { error: input.error };

  // Read before the update, for the audit line: which fields changed (names only).
  const before = vehicleId ? await getVehicle(vehicleId) : null;

  // A new file wins over the box, the box over the current photo (hidden imageUrl field).
  const file = formData.get("photo");
  let uploaded: string | null = null;
  if (file instanceof File && file.size > 0) {
    const photo = await saveVehiclePhoto(file);
    if (!photo.ok) return { error: photo.error };
    uploaded = photo.imageUrl;
    input.value.imageUrl = uploaded;
  } else if (formData.get("removePhoto") === "on") {
    input.value.imageUrl = null;
  }

  const result = await saveVehicle(input.value, vehicleId ?? undefined);
  if (!result.ok) {
    await deleteVehiclePhoto(uploaded); // plate taken: this file belongs to nothing
    return { error: result.error };
  }
  if (before?.imageUrl !== input.value.imageUrl) await deleteVehiclePhoto(before?.imageUrl);
  await logAudit(user, {
    action: vehicleId ? "vehicle.update" : "vehicle.create",
    targetType: "vehicle",
    targetId: result.id,
    details: {
      plate: input.value.plate,
      ...(vehicleId && { fields: before ? changedFields(before, input.value) : [] }),
    },
  });
  return redirect({ href: `/admin/vehicles/${result.id}`, locale: toLocale(pageLocale) });
}
