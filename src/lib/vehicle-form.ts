// Vehicle create / edit form of the back office. Pure: usable in Server Actions and tests.
// Error values are translation keys (messages/*.json, AdminVehicle.errors).

import { z } from "zod";
import { parseEurosToCents } from "./fleet-care";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "./rental-search";

export type VehicleFormError =
  | "invalidForm"
  | "invalidYear"
  | "invalidPlate"
  | "invalidSeats"
  | "invalidRate"
  | "invalidDeposit"
  | "invalidImage"
  | "plateTaken";

export type VehicleInput = {
  brand: string;
  model: string;
  year: number;
  plate: string;
  category: (typeof VEHICLE_CATEGORIES)[number];
  fuel: (typeof FUEL_TYPES)[number];
  transmission: (typeof TRANSMISSIONS)[number];
  seats: number;
  dailyRateCents: number;
  depositCents: number;
  imageUrl: string | null;
  active: boolean;
};

/** Oldest model year accepted: anything before is a typo. */
const MIN_YEAR = 1990;

/** Local photos only: next/image accepts /vehicles/ files (images.localPatterns in next.config.ts). */
const IMAGE_PATH = /^\/vehicles\/[\w.-]+\.(jpe?g|png|webp|avif)$/i;

/** "ab 123 cd" -> "AB-123-CD". French SIV plates, or any short letters/digits plate (import, W garage). */
export function normalizePlate(input: string): string | null {
  const compact = input.toUpperCase().replace(/[\s-]/g, "");
  const siv = /^([A-Z]{2})(\d{3})([A-Z]{2})$/.exec(compact);
  if (siv) return `${siv[1]}-${siv[2]}-${siv[3]}`;
  return /^[A-Z0-9]{2,12}$/.test(compact) ? compact : null;
}

const field = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
};

export function parseVehicleForm(
  formData: FormData,
  thisYear: number,
): { ok: true; value: VehicleInput } | { ok: false; error: VehicleFormError } {
  const base = z
    .object({
      brand: z.string().trim().min(1).max(60),
      model: z.string().trim().min(1).max(60),
      category: z.enum(VEHICLE_CATEGORIES),
      fuel: z.enum(FUEL_TYPES),
      transmission: z.enum(TRANSMISSIONS),
    })
    .safeParse({
      brand: field(formData, "brand"),
      model: field(formData, "model"),
      category: field(formData, "category"),
      fuel: field(formData, "fuel"),
      transmission: field(formData, "transmission"),
    });
  if (!base.success) return { ok: false, error: "invalidForm" };

  const year = Number(field(formData, "year"));
  if (!Number.isInteger(year) || year < MIN_YEAR || year > thisYear + 1) {
    return { ok: false, error: "invalidYear" };
  }
  const plate = normalizePlate(field(formData, "plate"));
  if (!plate) return { ok: false, error: "invalidPlate" };
  const seats = Number(field(formData, "seats"));
  if (!Number.isInteger(seats) || seats < 1 || seats > 9)
    return { ok: false, error: "invalidSeats" };

  const dailyRateCents = parseEurosToCents(field(formData, "dailyRate"));
  if (dailyRateCents === null || dailyRateCents === 0) return { ok: false, error: "invalidRate" };
  const depositCents = parseEurosToCents(field(formData, "deposit"));
  if (depositCents === null) return { ok: false, error: "invalidDeposit" };

  const image = field(formData, "imageUrl").trim();
  if (image && !IMAGE_PATH.test(image)) return { ok: false, error: "invalidImage" };

  return {
    ok: true,
    value: {
      ...base.data,
      year,
      plate,
      seats,
      dailyRateCents,
      depositCents,
      imageUrl: image || null,
      active: formData.get("active") === "on",
    },
  };
}
