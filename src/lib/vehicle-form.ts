// Vehicle create / edit form of the back office. Pure: usable in Server Actions and tests.
// Error values are translation keys (messages/*.json, AdminVehicle.errors).

import { z } from "zod";
import { parseCalendarDay } from "./driver";
import { MAX_DAILY_RATE_CENTS } from "./agency-rate";
import { parseEurosToCents } from "./fleet-care";
import { DEFAULT_SERVICE_INTERVAL_KM } from "./maintenance";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "./rental-search";

export type VehicleFormError =
  | "invalidForm"
  | "invalidYear"
  | "invalidPlate"
  | "invalidSeats"
  | "invalidRate"
  | "invalidDeposit"
  | "invalidYoungDeposit"
  | "invalidImage"
  | "invalidInspectionDate"
  | "invalidServiceInterval"
  | "invalidServiceKm"
  | "invalidInsurance"
  | "invalidExcess"
  | "photoUnavailable"
  | "plateTaken";

export type VehicleInput = {
  brand: string;
  model: string;
  year: number;
  /** Year shown on the public pages (D37); staff and the contract always show it. */
  showYear: boolean;
  plate: string;
  category: (typeof VEHICLE_CATEGORIES)[number];
  fuel: (typeof FUEL_TYPES)[number];
  transmission: (typeof TRANSMISSIONS)[number];
  seats: number;
  dailyRateCents: number;
  depositCents: number;
  youngDriverDepositCents: number | null;
  imageUrl: string | null;
  active: boolean;
  technicalInspectionDueOn: Date | null;
  serviceIntervalKm: number;
  lastServiceKm: number | null;
  insurerName: string | null;
  insurancePolicyNumber: string | null;
  insuranceExcessCents: number | null;
};

/** Oldest model year accepted: anything before is a typo. */
const MIN_YEAR = 1990;

const MIN_SERVICE_INTERVAL_KM = 1_000;
const MAX_SERVICE_INTERVAL_KM = 100_000;
const MAX_ODOMETER_KM = 2_000_000;
/** 1 000 000 € for a deposit or an excess: past that, a typo (and beyond a 32-bit Int column). */
const MAX_DEPOSIT_CENTS = 100_000_000;

/** Where uploaded fleet photos are served from (src/server/vehicle-photos.ts). */
export const VEHICLE_PHOTO_PATH = "/api/vehicle-photos";

/**
 * Uploaded photos, or files under public/vehicles/. Nothing else: next/image only accepts these
 * (images.localPatterns in next.config.ts).
 */
const IMAGE_PATH =
  /^(\/vehicles\/[\w.-]+\.(jpe?g|png|webp|avif)|\/api\/vehicle-photos\/[0-9a-f-]{36}\.(jpg|png|webp))$/i;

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
  if (dailyRateCents === null || dailyRateCents === 0 || dailyRateCents > MAX_DAILY_RATE_CENTS) {
    return { ok: false, error: "invalidRate" };
  }
  const depositCents = parseEurosToCents(field(formData, "deposit"));
  if (depositCents === null || depositCents > MAX_DEPOSIT_CENTS) {
    return { ok: false, error: "invalidDeposit" };
  }

  // Empty: young drivers are refused on this car. Otherwise a raised deposit, by definition.
  const youngText = field(formData, "youngDriverDeposit").trim();
  const youngDriverDepositCents = youngText ? parseEurosToCents(youngText) : null;
  if (
    youngText &&
    (youngDriverDepositCents === null ||
      youngDriverDepositCents < depositCents ||
      youngDriverDepositCents > MAX_DEPOSIT_CENTS)
  ) {
    return { ok: false, error: "invalidYoungDeposit" };
  }

  const image = field(formData, "imageUrl").trim();
  if (image && !IMAGE_PATH.test(image)) return { ok: false, error: "invalidImage" };

  const dueText = field(formData, "technicalInspectionDueOn").trim();
  const technicalInspectionDueOn = dueText ? parseCalendarDay(dueText) : null;
  if (dueText && !technicalInspectionDueOn) return { ok: false, error: "invalidInspectionDate" };

  const intervalText = field(formData, "serviceIntervalKm").trim();
  const serviceIntervalKm = intervalText ? Number(intervalText) : DEFAULT_SERVICE_INTERVAL_KM;
  if (
    !Number.isInteger(serviceIntervalKm) ||
    serviceIntervalKm < MIN_SERVICE_INTERVAL_KM ||
    serviceIntervalKm > MAX_SERVICE_INTERVAL_KM
  ) {
    return { ok: false, error: "invalidServiceInterval" };
  }

  const lastServiceText = field(formData, "lastServiceKm").trim();
  const lastServiceKm = lastServiceText ? Number(lastServiceText) : null;
  if (
    lastServiceKm !== null &&
    (!Number.isInteger(lastServiceKm) || lastServiceKm < 0 || lastServiceKm > MAX_ODOMETER_KM)
  ) {
    return { ok: false, error: "invalidServiceKm" };
  }

  // Insurance: every field optional (the dashboard asks for the missing ones).
  const insurerName = field(formData, "insurerName").trim();
  const insurancePolicyNumber = field(formData, "insurancePolicyNumber").trim();
  if (insurerName.length > 80 || insurancePolicyNumber.length > 40) {
    return { ok: false, error: "invalidInsurance" };
  }
  const excessText = field(formData, "insuranceExcess").trim();
  const insuranceExcessCents = excessText ? parseEurosToCents(excessText) : null;
  if (excessText && (insuranceExcessCents === null || insuranceExcessCents > MAX_DEPOSIT_CENTS)) {
    return { ok: false, error: "invalidExcess" };
  }

  return {
    ok: true,
    value: {
      ...base.data,
      technicalInspectionDueOn,
      serviceIntervalKm,
      lastServiceKm,
      insurerName: insurerName || null,
      insurancePolicyNumber: insurancePolicyNumber || null,
      insuranceExcessCents,
      year,
      showYear: formData.get("showYear") === "on",
      plate,
      seats,
      dailyRateCents,
      depositCents,
      youngDriverDepositCents,
      imageUrl: image || null,
      active: formData.get("active") === "on",
    },
  };
}
