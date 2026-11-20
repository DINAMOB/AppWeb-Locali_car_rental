// Discounts set by staff: which one a rental gets, and the admin form. Pure: runs in the browser
// (live simulation) and on the server (createBooking), so both find the same price. Error values
// are translation keys (messages/*.json, Discounts.errors).

import { z } from "zod";
import { agencyDateTime, VEHICLE_CATEGORIES, type VehicleCategory } from "./rental-search";

export const MAX_DISCOUNT_PERCENT = 90;

/** What pricing needs to know of a discount. Its staff name stays out: it reaches the browser. */
export type DiscountRule = {
  id: string;
  percent: number;
  minDays: number;
  maxDays: number | null;
  /** Set on a discount reserved for one customer: listActiveDiscounts only gives it to them. */
  userId: string | null;
  vehicleId: string | null;
  category: VehicleCategory | null;
  startsAt: Date | null;
  endsAt: Date | null;
  /** Promo code: such a rule is only listed for a customer who typed it (listActiveDiscounts). */
  code?: string | null;
};

/**
 * A promo code as stored and compared: upper case, letters, digits and dashes, 3 to 30 long
 * (CHECK Discount_code_format). Spaces around are ignored. Null: empty or not a code.
 */
export function normalizeDiscountCode(value: unknown): string | null {
  const code = String(value ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9-]{3,30}$/.test(code) ? code : null;
}

/** How a rule's length reads, for the translations (`duration.<kind>`). */
export function durationKind(minDays: number, maxDays: number | null) {
  if (maxDays === null) return minDays > 1 ? ("from" as const) : ("any" as const);
  if (maxDays === minDays) return "exact" as const;
  return minDays > 1 ? ("between" as const) : ("upTo" as const);
}

/** The rules that can concern this vehicle: whole fleet, its category, or itself. */
export function discountsForVehicle(
  rules: DiscountRule[],
  vehicle: { id: string; category: VehicleCategory },
): DiscountRule[] {
  return rules.filter((r) =>
    r.vehicleId ? r.vehicleId === vehicle.id : !r.category || r.category === vehicle.category,
  );
}

/**
 * The best discount for a rental among rules already narrowed to the vehicle: never cumulated.
 * The pick-up date decides, not the day of the order.
 */
export function bestDiscount(
  rules: DiscountRule[],
  rental: { start: Date; days: number },
): DiscountRule | null {
  let best: DiscountRule | null = null;
  for (const r of rules) {
    if (rental.days < r.minDays) continue;
    if (r.maxDays !== null && rental.days > r.maxDays) continue;
    if (r.startsAt && rental.start < r.startsAt) continue;
    if (r.endsAt && rental.start >= r.endsAt) continue;
    if (!best || r.percent > best.percent) best = r;
  }
  return best;
}

/** Amount off, in whole cents, half rounded up. Integers only: no floating point on money. */
export function discountAmountCents(grossCents: number, percent: number): number {
  return Math.floor((grossCents * percent * 2 + 100) / 200);
}

export type DiscountError =
  | "invalidForm"
  | "invalidPercent"
  | "invalidDuration"
  | "invalidDates"
  | "clientNotFound"
  | "invalidCode"
  | "codeTaken";

export type DiscountInput = {
  name: string;
  /** Promo code (normalizeDiscountCode). Null: applies without a code. */
  code: string | null;
  percent: number;
  minDays: number;
  maxDays: number | null;
  /** Lower-cased account address; createDiscount looks the customer up. Null: every customer. */
  clientEmail: string | null;
  vehicleId: string | null;
  category: VehicleCategory | null;
  startsAt: Date | null;
  endsAt: Date | null;
};

/** The form's single "applies to" list: "all", "category:SUV" or "vehicle:<id>". */
function parseScope(value: string): Pick<DiscountInput, "vehicleId" | "category"> | null {
  if (value === "all") return { vehicleId: null, category: null };
  const [kind, target] = value.split(":");
  if (kind === "category") {
    const category = z.enum(VEHICLE_CATEGORIES).safeParse(target);
    return category.success ? { vehicleId: null, category: category.data } : null;
  }
  if (kind === "vehicle" && z.uuid().safeParse(target).success) {
    return { vehicleId: target, category: null };
  }
  return null;
}

const DAY_MS = 86_400_000;

/** Dates typed as agency days, both included: the stored end is the next midnight. */
export function parseDiscountForm(
  formData: FormData,
): { ok: true; value: DiscountInput } | { ok: false; error: DiscountError } {
  const field = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const base = z
    .object({ name: z.string().min(1).max(100), minDays: z.coerce.number().int().min(1).max(365) })
    .safeParse({ name: field("name"), minDays: field("minDays") || "1" });
  const scope = parseScope(field("scope"));
  if (!base.success || !scope) return { ok: false, error: "invalidForm" };

  const percent = z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_DISCOUNT_PERCENT)
    .safeParse(field("percent"));
  if (!percent.success) return { ok: false, error: "invalidPercent" };

  const maxDays = z.coerce
    .number()
    .int()
    .min(base.data.minDays)
    .max(365)
    .safeParse(field("maxDays"));
  if (field("maxDays") && !maxDays.success) return { ok: false, error: "invalidDuration" };

  const code = normalizeDiscountCode(field("code"));
  if (field("code") && !code) return { ok: false, error: "invalidCode" };

  const clientEmail = field("clientEmail").toLowerCase();
  if (clientEmail && !z.email().safeParse(clientEmail).success) {
    return { ok: false, error: "clientNotFound" };
  }

  const from = field("from");
  const to = field("to");
  const startsAt = from ? agencyDateTime(from, "00:00") : null;
  const lastDay = to ? agencyDateTime(to, "00:00") : null;
  if ((from && !startsAt) || (to && !lastDay)) return { ok: false, error: "invalidDates" };
  if (startsAt && lastDay && lastDay < startsAt) return { ok: false, error: "invalidDates" };

  return {
    ok: true,
    value: {
      ...base.data,
      ...scope,
      code,
      percent: percent.data,
      maxDays: field("maxDays") && maxDays.success ? maxDays.data : null,
      clientEmail: clientEmail || null,
      startsAt,
      endsAt: lastDay && new Date(lastDay.getTime() + DAY_MS),
    },
  };
}
