"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import {
  parseDamageForm,
  parseInspectionForm,
  parseRepairForm,
  type FleetCareError,
  type InspectionKind,
} from "@/lib/fleet-care";
import { requireAdmin } from "@/server/auth";
import { logRepair, recordInspection, reportDamage } from "@/server/fleet-care";

// Vehicle file actions (condition reports, damage, repairs). Admin only: each one checks the
// role itself, the forms being shown only to admins is not a protection.

export type FleetCareState = { error?: FleetCareError; saved?: boolean };

const isId = (v: unknown): v is string => z.uuid().safeParse(v).success;
const photosOf = (formData: FormData) =>
  formData.getAll("photos").filter((f): f is File => f instanceof File);

/** Bound to a booking and a kind in the page. */
export async function recordInspectionAction(
  bookingId: string,
  kind: InspectionKind,
  _prev: FleetCareState,
  formData: FormData,
): Promise<FleetCareState> {
  const { user } = await requireAdmin();
  if (!isId(bookingId) || (kind !== "PICKUP" && kind !== "RETURN")) return { error: "invalidForm" };
  const input = parseInspectionForm(formData, kind);
  if (!input.ok) return { error: input.error };

  const result = await recordInspection(user.id, bookingId, kind, input.value, photosOf(formData));
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: true };
}

/** Bound to a vehicle, and to the inspection when the damage was found during one. */
export async function reportDamageAction(
  vehicleId: string,
  inspectionId: string | null,
  _prev: FleetCareState,
  formData: FormData,
): Promise<FleetCareState> {
  const { user } = await requireAdmin();
  if (!isId(vehicleId) || (inspectionId !== null && !isId(inspectionId))) {
    return { error: "invalidForm" };
  }
  const input = parseDamageForm(formData);
  if (!input.ok) return { error: input.error };

  const result = await reportDamage(
    user.id,
    vehicleId,
    input.value,
    photosOf(formData),
    inspectionId ?? undefined,
  );
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: true };
}

/** Bound to a vehicle in the page. */
export async function logRepairAction(
  vehicleId: string,
  _prev: FleetCareState,
  formData: FormData,
): Promise<FleetCareState> {
  const { user } = await requireAdmin();
  if (!isId(vehicleId)) return { error: "invalidForm" };
  const input = parseRepairForm(formData);
  if (!input.ok) return { error: input.error };

  const result = await logRepair(user.id, vehicleId, input.value, photosOf(formData));
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: true };
}
