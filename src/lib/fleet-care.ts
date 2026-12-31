// Rules of the vehicle file: condition reports (inspections), damage and repairs.
// Pure functions: usable in Server Actions and tests. Error values are translation keys
// (messages/*.json, FleetCare.errors).

import { z } from "zod";
import { CAR_PARTS, DAMAGE_PLAN_HEIGHT, DAMAGE_PLAN_WIDTH, type CarPart } from "./damage-plan";
import { agencyDateTime } from "./rental-search";
import { VEHICLE_HOLDS, type VehicleHold } from "@/lib/vehicle-state";

/** Fuel gauge in eighths: 0 = empty, 8 = full. Same scale for an electric car's battery. */
export const FUEL_EIGHTHS_MAX = 8;

/** Beyond this an odometer reading is a typo (an extra zero). */
const MAX_MILEAGE_KM = 2_000_000;

export const DAMAGE_SEVERITIES = ["MINOR", "MODERATE", "MAJOR"] as const;
export type DamageSeverity = (typeof DAMAGE_SEVERITIES)[number];

export type InspectionKind = "PICKUP" | "RETURN";

/** The page where staff fills in the report: `/admin/bookings/<id>/inspection/pickup|return`. */
export const inspectionHref = (bookingId: string, kind: InspectionKind) =>
  `/admin/bookings/${bookingId}/inspection/${kind === "PICKUP" ? "pickup" : "return"}`;

export type FleetCareError =
  | "invalidForm"
  | "damagePlaceMissing"
  | "invalidMileage"
  | "mileageBelowPickup"
  | "invalidCost"
  | "notInspectable"
  | "alreadyDone"
  | "pickupMissing"
  | "licenseNotVerified"
  | "depositMissing"
  | "paymentMissing"
  | "extensionUnpaid"
  | "partnerMissing"
  | "vehicleNotReady"
  | "vehicleDamaged"
  | "vehicleStillOut"
  | "vehiclePromised"
  | "inspectionExpired"
  | "tooManyPhotos"
  | "invalidPhoto"
  | "storageUnavailable";

/**
 * Euro amount typed by staff ("120", "120,5", "1 234,56", "89.90") to cents.
 * Null for anything else, negative amounts or more than two decimals.
 */
export function parseEurosToCents(input: string): number | null {
  const s = input.replace(/[\s  €]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);
// Digits only: z.coerce would read "" as 0 km.
const mileage = z
  .string()
  .trim()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().max(MAX_MILEAGE_KM));

/** An odometer reading typed alone (return completed afterwards); null: not a reading. */
export const parseMileage = (value: unknown): number | null =>
  mileage.safeParse(value).data ?? null;

const field = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === "string" ? v : undefined;
};

export type InspectionInput = {
  /** Null: not read at the return (owner request 2026-12-28), never a reason to keep a car out. */
  mileageKm: number | null;
  fuelEighths: number;
  notes?: string;
  /** Staff saw the original licence of the driver: required at handover. */
  licenseChecked: boolean;
  /** Return only: staff confirmed the handover reading was wrong (return lower than it). */
  pickupMileageWrong: boolean;
  /** Early return only: price the real days and correct the invoice (D36). */
  repriceEarly: boolean;
  /**
   * Return only: the state the car is left in (D53). null = available at once, the default;
   * otherwise a hold (waiting for cleaning, garage, out of order…).
   */
  afterReturn: VehicleHold | null;
};

/**
 * At handover the original licence must be checked by staff (docs/legal.md section 5):
 * the online verification does not replace it (expired since, withdrawn, someone else).
 */
export function parseInspectionForm(
  formData: FormData,
  kind: InspectionKind,
): { ok: true; value: InspectionInput } | { ok: false; error: FleetCareError } {
  const typed = field(formData, "mileageKm")?.trim();
  const mileageKm = kind === "RETURN" && !typed ? null : mileage.safeParse(typed);
  if (mileageKm && !mileageKm.success) return { ok: false, error: "invalidMileage" };
  const rest = z
    .object({
      fuelEighths: z.coerce.number().int().min(0).max(FUEL_EIGHTHS_MAX),
      notes: optionalText(2000),
    })
    .safeParse({ fuelEighths: field(formData, "fuelEighths"), notes: field(formData, "notes") });
  if (!rest.success) return { ok: false, error: "invalidForm" };
  // At handover the licence was seen already: "Verify" on the booking is required
  // before the keys go out (checkInspectable, D32). The report records it, no box to tick again.
  const licenseChecked = kind === "PICKUP";
  const pickupMileageWrong = kind === "RETURN" && formData.get("pickupMileageWrong") === "on";
  const repriceEarly = kind === "RETURN" && formData.get("repriceEarly") === "on";
  const chosen = formData.get("afterReturn");
  const afterReturn =
    kind === "RETURN" && VEHICLE_HOLDS.includes(chosen as VehicleHold)
      ? (chosen as VehicleHold)
      : null;
  return {
    ok: true,
    value: {
      mileageKm: mileageKm?.data ?? null,
      ...rest.data,
      licenseChecked,
      pickupMileageWrong,
      repriceEarly,
      afterReturn,
    },
  };
}

export type DamageInput = {
  part: CarPart | null;
  markX: number | null;
  markY: number | null;
  /** Detail in words; required only when no part is picked. */
  location: string;
  description: string;
  severity: DamageSeverity;
};

const planCoordinate = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.coerce.number().int().min(0).max(max).nullable(),
  );

/**
 * A part of the car (picked on the plan or in the list) or a place in words, or both. A spot
 * on the plan needs a part, and both coordinates: a half point is dropped.
 */
export function parseDamageForm(
  formData: FormData,
): { ok: true; value: DamageInput } | { ok: false; error: FleetCareError } {
  const parsed = z
    .object({
      part: z.preprocess((v) => (v === "" ? null : v), z.enum(CAR_PARTS).nullable()),
      markX: planCoordinate(DAMAGE_PLAN_WIDTH),
      markY: planCoordinate(DAMAGE_PLAN_HEIGHT),
      location: z.string().trim().max(120),
      description: text(2000),
      severity: z.enum(DAMAGE_SEVERITIES),
    })
    .safeParse({
      part: field(formData, "part") ?? null,
      markX: field(formData, "markX"),
      markY: field(formData, "markY"),
      location: field(formData, "location") ?? "",
      description: field(formData, "description"),
      severity: field(formData, "severity"),
    });
  if (!parsed.success) return { ok: false, error: "invalidForm" };
  const v = parsed.data;
  if (!v.part && !v.location) return { ok: false, error: "damagePlaceMissing" };
  const marked = v.part !== null && v.part !== "INTERIOR" && v.markX !== null && v.markY !== null;
  return {
    ok: true,
    value: { ...v, markX: marked ? v.markX : null, markY: marked ? v.markY : null },
  };
}

/** Beyond this a report is no longer a walk round the car. */
const MAX_REPORT_DAMAGES = 20;

/**
 * New damage noted while walking round the car, sent with the report as one JSON field: each one
 * goes through the same checks as the damage form.
 */
export function parseReportDamages(
  formData: FormData,
): { ok: true; value: DamageInput[] } | { ok: false; error: FleetCareError } {
  const raw = field(formData, "damages");
  if (!raw) return { ok: true, value: [] };
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return { ok: false, error: "invalidForm" };
  }
  if (!Array.isArray(list) || list.length > MAX_REPORT_DAMAGES) {
    return { ok: false, error: "invalidForm" };
  }
  const value: DamageInput[] = [];
  for (const item of list) {
    if (typeof item !== "object" || item === null) return { ok: false, error: "invalidForm" };
    const form = new FormData();
    for (const [k, v] of Object.entries(item)) if (v !== null) form.set(k, String(v));
    const damage = parseDamageForm(form);
    if (!damage.ok) return damage;
    value.push(damage.value);
  }
  return { ok: true, value };
}

export type RepairInput = {
  performedAt: Date;
  description: string;
  garage?: string;
  costCents?: number;
  mileageKm?: number;
  /** Open damage this work fixed. */
  damageIds: string[];
};

export function parseRepairForm(
  formData: FormData,
): { ok: true; value: RepairInput } | { ok: false; error: FleetCareError } {
  // A day, read at noon agency time: stays on the same calendar day in every time zone shown.
  const performedAt = agencyDateTime(field(formData, "performedOn") ?? "", "12:00");
  const base = z
    .object({ description: text(2000), garage: optionalText(120) })
    .safeParse({ description: field(formData, "description"), garage: field(formData, "garage") });
  const damageIds = z.array(z.uuid()).safeParse(formData.getAll("damageIds"));
  if (!performedAt || !base.success || !damageIds.success)
    return { ok: false, error: "invalidForm" };

  const costText = field(formData, "cost")?.trim();
  const costCents = costText ? parseEurosToCents(costText) : undefined;
  if (costCents === null) return { ok: false, error: "invalidCost" };

  const mileageText = field(formData, "mileageKm")?.trim();
  const mileageKm = mileageText ? mileage.safeParse(mileageText) : undefined;
  if (mileageKm && !mileageKm.success) return { ok: false, error: "invalidMileage" };

  return {
    ok: true,
    value: {
      performedAt,
      ...base.data,
      costCents,
      mileageKm: mileageKm?.data,
      damageIds: damageIds.data,
    },
  };
}

const sameTime = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();

/**
 * Whether the driver frozen on the booking is the one on the customer's file (D37: a booking made
 * without signing in may name another one). The licence number is optional when booking, so the
 * birth date is compared too. A detail the booking does not have proves nothing against it.
 */
export function isAccountDriver(booking: {
  driverLicenseNumber: string | null;
  driverBirthDate: Date | null;
  user: { licenseNumber: string | null; birthDate: Date | null };
}): boolean {
  const { driverLicenseNumber: number, driverBirthDate: birth, user } = booking;
  return (
    (number === null || number === user.licenseNumber) &&
    (birth === null || sameTime(birth, user.birthDate))
  );
}

/** The account's licence check speaks only for the driver of the contract (isAccountDriver). */
export function licenseVerifiedFor(
  booking: Parameters<typeof isAccountDriver>[0] & { user: { licenseVerifiedAt: Date | null } },
): boolean {
  return booking.user.licenseVerifiedAt !== null && isAccountDriver(booking);
}

/**
 * Whether a condition report of this kind can be recorded now. Handover: a confirmed
 * booking without one yet, whose customer has a verified licence (docs/legal.md section 5), with
 * the deposit secured, the full amount paid and the car insured until the return: the keys go
 * out last.
 * Return: after the handover report, once per booking.
 */
export function checkInspectable(
  booking: {
    status: string;
    /** Courtesy car (SAV): it may come back before its order form, still PENDING (D40). */
    billedToPartner?: boolean;
    licenseVerified: boolean;
    depositSecured: boolean;
    paid: boolean;
    /** No extension billed apart is waiting for its payment. */
    extensionsPaid: boolean;
    /** Put back in service by staff since its last return. */
    vehicleInService: boolean;
    /** The technical inspection is valid until the planned return (inspectionCovers). */
    inspectionValid: boolean;
    /** Open major damage on the car (D53: it always keeps the car in). */
    majorDamage?: boolean;
    /** Another rental of the car was picked up and never brought back. */
    vehicleOut?: boolean;
    inspections: { kind: InspectionKind }[];
  },
  kind: InspectionKind,
): FleetCareError | null {
  const done = new Set(booking.inspections.map((i) => i.kind));
  if (done.has(kind)) return "alreadyDone";
  const backBeforeOrder =
    kind === "RETURN" &&
    booking.status === "PENDING" &&
    booking.billedToPartner === true &&
    done.has("PICKUP");
  if (booking.status !== "CONFIRMED" && !backBeforeOrder) return "notInspectable";
  if (kind === "RETURN" && !done.has("PICKUP")) return "pickupMissing";
  if (!booking.extensionsPaid) return "extensionUnpaid";
  if (kind === "PICKUP" && !booking.licenseVerified) return "licenseNotVerified";
  if (kind === "PICKUP" && !booking.depositSecured) return "depositMissing";
  if (kind === "PICKUP" && !booking.paid) return "paymentMissing";
  if (kind === "PICKUP" && !booking.vehicleInService) return "vehicleNotReady";
  if (kind === "PICKUP" && booking.majorDamage) return "vehicleDamaged";
  if (kind === "PICKUP" && booking.vehicleOut) return "vehicleStillOut";
  if (kind === "PICKUP" && !booking.inspectionValid) return "inspectionExpired";
  return null;
}

/** Calendar day at the agency (UTC+4, no daylight saving) as YYYY-MM-DD, for date inputs. */
export function agencyToday(now: Date): string {
  return new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * The odometer cannot go backwards during a rental: a lower return reading is a typo, at
 * return or at handover. Staff confirms which one (handover wrong) to go on; never a dead end.
 */
export function checkReturnMileage(
  /** Null: not typed at the departure (D28), nothing to compare with. */
  pickupKm: number | null,
  /** Null: not read at the return, nothing to compare either. */
  returnKm: number | null,
  pickupWrong = false,
): FleetCareError | null {
  return pickupKm !== null && returnKm !== null && returnKm < pickupKm && !pickupWrong
    ? "mileageBelowPickup"
    : null;
}
