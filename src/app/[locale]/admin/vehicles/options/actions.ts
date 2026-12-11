"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminFormState } from "@/lib/admin-action";
import {
  MAX_OPTION_DESCRIPTION_LENGTH,
  MAX_OPTION_NAME_LENGTH,
  readOptionRate,
  type OptionUnit,
} from "@/lib/rental-options";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import {
  createRentalOption,
  setGlobalOptionOnVehicle,
  updateRentalOption,
} from "@/server/rental-options";

// Rental options (D47): a car's own (vehicle page) and the global catalogue
// (/admin/vehicles/options). Fleet right, checked here again.

const isId = (v: unknown): v is string => z.uuid().safeParse(v).success;

const optionForm = z.object({
  name: z.string().trim().min(1).max(MAX_OPTION_NAME_LENGTH),
  description: z.string().trim().max(MAX_OPTION_DESCRIPTION_LENGTH),
  price: z.string(),
});

function readOption(formData: FormData) {
  const field = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : "";
  };
  const parsed = optionForm.safeParse({
    name: field("name"),
    description: field("description"),
    price: field("price"),
  });
  if (!parsed.success) return { error: "invalidForm" as const };
  const dailyRateCents = readOptionRate(parsed.data.price);
  if (dailyRateCents === null) return { error: "invalidAmount" as const };
  return {
    value: { name: parsed.data.name, description: parsed.data.description, dailyRateCents },
  };
}

/**
 * Creates (optionId null) or edits an option. Bound in the page: vehicleId null for the
 * catalogue, a car's id for its own options (an option of another car is never reached).
 */
export async function saveOptionAction(
  vehicleId: string | null,
  optionId: string | null,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  return saveOption(vehicleId, optionId, "DAY", formData);
}

/** Creates (packageId null) or edits a package (D54): global, billed once per rental. */
export async function savePackageAction(
  packageId: string | null,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  return saveOption(null, packageId, "RENTAL", formData);
}

async function saveOption(
  vehicleId: string | null,
  optionId: string | null,
  unit: OptionUnit,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("FLEET");
  if ((vehicleId !== null && !isId(vehicleId)) || (optionId !== null && !isId(optionId))) {
    return { error: "invalidForm" };
  }
  const input = readOption(formData);
  if ("error" in input) return { error: input.error };
  let id = optionId;
  if (optionId === null) {
    try {
      ({ id } = await createRentalOption(vehicleId, input.value, unit));
    } catch {
      return { error: "unknownVehicle" }; // the car was deleted meanwhile
    }
  } else {
    const active = formData.get("active") === "on";
    if (!(await updateRentalOption(optionId, vehicleId, { ...input.value, active }, unit))) {
      return { error: "invalidForm" };
    }
  }
  await logAudit(user, {
    action: optionId === null ? "option.create" : "option.update",
    targetType: vehicleId ? "vehicle" : "option",
    targetId: vehicleId ?? id ?? undefined,
    details: { dailyRateCents: input.value.dailyRateCents, unit },
  });
  refresh();
  return { done: true };
}

/** Switches a catalogue option on or off for one car (its vehicle page). */
export async function toggleVehicleOptionAction(
  vehicleId: string,
  optionId: string,
  on: boolean,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("FLEET");
  if (!isId(vehicleId) || !isId(optionId)) return { error: "invalidForm" };
  try {
    if (!(await setGlobalOptionOnVehicle(vehicleId, optionId, on))) {
      return { error: "invalidForm" };
    }
  } catch {
    return { error: "unknownVehicle" };
  }
  await logAudit(user, {
    action: on ? "option.enable" : "option.disable",
    targetType: "vehicle",
    targetId: vehicleId,
    details: { optionId },
  });
  refresh();
  return { done: true };
}
