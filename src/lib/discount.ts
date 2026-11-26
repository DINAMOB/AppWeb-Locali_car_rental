// Discounts set by staff: which one a rental gets, and the admin form. Pure: runs in the browser
// (live simulation) and on the server (createBooking), so both find the same price. Error values
// are translation keys (messages/*.json, Discounts.errors).

import { z } from "zod";
import {
  agencyDateTime,
  agencyDayAndTime,
  VEHICLE_CATEGORIES,
  type VehicleCategory,
} from "./rental-search";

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
  /** Departure weekdays, agency time (ISO: 1 Monday … 7 Sunday). Empty or missing: every day. */
  weekdays?: number[];
  /** Exact departure days, agency calendar ("YYYY-MM-DD"). Empty or missing: no list. */
  days?: string[];
  /** Promo code: such a rule is only listed for a customer who typed it (listActiveDiscounts). */
  code?: string | null;
};

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
/** Most exact days one discount may list: beyond, a period fits better. */
export const MAX_DISCOUNT_DAYS = 60;

/** ISO weekday (1 Monday … 7 Sunday) of an agency calendar day "YYYY-MM-DD". */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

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
    // The departure day at the agency (La Réunion), as staff typed the days.
    const day = agencyDayAndTime(rental.start).day;
    if (r.weekdays?.length && !r.weekdays.includes(isoWeekday(day))) continue;
    if (r.days?.length && !r.days.includes(day)) continue;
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
  | "codeTaken"
  | "invalidDays";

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
  weekdays: number[];
  days: string[];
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

  const weekdays = [...new Set(formData.getAll("weekday").map(String))].map(Number);
  if (weekdays.some((d) => !(WEEKDAYS as readonly number[]).includes(d))) {
    return { ok: false, error: "invalidDays" };
  }
  const days = [
    ...new Set(
      formData
        .getAll("day")
        .map((d) => String(d).trim())
        .filter(Boolean),
    ),
  ];
  if (days.length > MAX_DISCOUNT_DAYS || days.some((d) => !agencyDateTime(d, "00:00"))) {
    return { ok: false, error: "invalidDays" };
  }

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
      weekdays: weekdays.sort((a, b) => a - b),
      days: days.sort(),
    },
  };
}

/** A date that prints as ISO weekday n (1 Monday … 7 Sunday): 30 November 2026 is a Monday. */
export function weekdayDate(n: number): Date {
  return new Date(Date.UTC(2026, 10, 29 + n, 12));
}

/** Noon UTC of a calendar day "YYYY-MM-DD" (or a @db.Date): the same day at the agency. */
export function calendarDayDate(day: string | Date): Date {
  const iso = typeof day === "string" ? day : day.toISOString().slice(0, 10);
  return new Date(`${iso}T12:00:00Z`);
}

/**
 * The departure days of a rule as words, for "for a pick-up on …": its listed days, then its
 * weekdays ("Saturday or Sunday"). Empty when it has neither. Formatting is passed in (next-intl).
 */
export function discountDaysText(
  rule: { weekdays?: number[]; days?: (string | Date)[] },
  date: (d: Date, options: { day?: "numeric"; month?: "long"; weekday?: "long" }) => string,
  list: (items: string[], options: { type: "disjunction" }) => string,
): string[] {
  const out: string[] = [];
  if (rule.days?.length) {
    out.push(
      list(
        rule.days.map((d) => date(calendarDayDate(d), { day: "numeric", month: "long" })),
        { type: "disjunction" },
      ),
    );
  }
  if (rule.weekdays?.length) {
    out.push(
      list(
        rule.weekdays.map((n) => date(weekdayDate(n), { weekday: "long" })),
        { type: "disjunction" },
      ),
    );
  }
  return out;
}
