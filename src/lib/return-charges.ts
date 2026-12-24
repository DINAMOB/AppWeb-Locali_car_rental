// Fees charged at the return (D59): late return and missing fuel. Pure: proposes an amount from
// the owner's settings (SiteSettings, src/server/return-charges.ts); staff decides, as with
// suggestDailyRate: accepts it, types another amount (with a reason) or charges nothing.

import { z } from "zod";
import { parseEurosToCents } from "./fleet-care";

export const RETURN_CHARGE_KINDS = ["LATE_RETURN", "FUEL"] as const;
export type ReturnChargeKind = (typeof RETURN_CHARGE_KINDS)[number];

/** The owner's scale. A null amount: that fee is off, nothing is proposed. */
export type ReturnChargeSettings = {
  /** Free delay after the planned end, in minutes. */
  lateReturnGraceMinutes: number;
  /** Per started hour late; capped at the booking's daily rate per started day (D59). */
  lateReturnHourCents: number | null;
  /** Per eighth of the gauge missing compared with the handover (fuel or battery). */
  fuelEighthCents: number | null;
  /** Added once to a fuel fee (the trip to the pump); null or 0: none. */
  fuelServiceFeeCents: number | null;
};

export const NO_RETURN_CHARGES: ReturnChargeSettings = {
  lateReturnGraceMinutes: 0,
  lateReturnHourCents: null,
  fuelEighthCents: null,
  fuelServiceFeeCents: null,
};

/** Bounds of the settings page: anything above is a typo. */
export const MAX_GRACE_MINUTES = 24 * 60;
export const MAX_LATE_HOUR_CENTS = 20_000;
export const MAX_FUEL_EIGHTH_CENTS = 10_000;
export const MAX_FUEL_SERVICE_CENTS = 20_000;
/** Bound of an amount typed by staff on a booking. */
export const MAX_CHARGE_CENTS = 1_000_000;
export const CHARGE_NOTE_MAX = 500;

export type ChargeProposal = {
  kind: ReturnChargeKind;
  /** Started hours late, or eighths missing. */
  quantity: number;
  amountCents: number;
};

const HOUR_MS = 3_600_000;

/**
 * Late return: nothing within the grace period; past it, every started hour since the planned
 * end, each day of 24 started hours capped at the daily rate (never more than renting the car
 * one more day). Instants are absolute (UTC): the agency's time zone changes nothing to a delay.
 */
export function proposeLateReturn(
  b: { endAt: Date; returnedAt: Date; dailyRateCents: number },
  s: ReturnChargeSettings,
): ChargeProposal | null {
  if (s.lateReturnHourCents === null) return null;
  const lateMs = b.returnedAt.getTime() - b.endAt.getTime();
  if (lateMs <= 0 || lateMs <= s.lateReturnGraceMinutes * 60_000) return null;
  const hours = Math.ceil(lateMs / HOUR_MS);
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  const amountCents =
    days * b.dailyRateCents + Math.min(rest * s.lateReturnHourCents, b.dailyRateCents);
  return amountCents > 0 ? { kind: "LATE_RETURN", quantity: hours, amountCents } : null;
}

/** Missing fuel: the eighths below the handover's gauge, plus the service fee once. */
export function proposeFuel(
  levels: { pickupEighths: number; returnEighths: number },
  s: ReturnChargeSettings,
): ChargeProposal | null {
  if (s.fuelEighthCents === null) return null;
  const missing = levels.pickupEighths - levels.returnEighths;
  if (missing <= 0) return null;
  return {
    kind: "FUEL",
    quantity: missing,
    amountCents: missing * s.fuelEighthCents + (s.fuelServiceFeeCents ?? 0),
  };
}

/**
 * Both proposals of a returned booking. `endAt` is the agreed end (moved by an extension); an
 * early return (plannedEndAt set) is never late. The return instant is the return report's
 * `createdAt`: saved at the counter when the car comes back, dated of the return for a paper
 * rental (D28). A report typed long after is only a proposal: staff change the amount, with a reason.
 */
export function proposeReturnCharges(
  b: {
    endAt: Date | null;
    plannedEndAt: Date | null;
    dailyRateCents: number;
    /** A gauge not typed (null, D28) proposes no fuel fee. */
    pickup: { fuelEighths: number | null } | null;
    returned: { fuelEighths: number | null; createdAt: Date } | null;
  },
  s: ReturnChargeSettings,
): ChargeProposal[] {
  if (!b.returned) return [];
  const late =
    b.endAt && !b.plannedEndAt
      ? proposeLateReturn(
          { endAt: b.endAt, returnedAt: b.returned.createdAt, dailyRateCents: b.dailyRateCents },
          s,
        )
      : null;
  const [pickupEighths, returnEighths] = [b.pickup?.fuelEighths ?? null, b.returned.fuelEighths];
  const fuel =
    pickupEighths !== null && returnEighths !== null
      ? proposeFuel({ pickupEighths, returnEighths }, s)
      : null;
  return [late, fuel].filter((p): p is ChargeProposal => p !== null);
}

export const chargesTotalCents = (charges: readonly { amountCents: number }[]) =>
  charges.reduce((sum, c) => sum + c.amountCents, 0);

export type ChargeFormError = "invalidAmount" | "noteRequired" | "invalidForm";

/**
 * What staff decided for one fee: the amount (euros, prefilled with the proposal) and, when it
 * differs from the proposal, why. The proposal itself is computed again by the server.
 */
export function parseChargeForm(
  formData: FormData,
  proposedCents: number | null,
): { ok: true; amountCents: number; note: string | null } | { ok: false; error: ChargeFormError } {
  const raw = formData.get("amount");
  const cents = typeof raw === "string" ? parseEurosToCents(raw) : null;
  if (cents === null || cents <= 0 || cents > MAX_CHARGE_CENTS) {
    return { ok: false, error: "invalidAmount" };
  }
  const note = z
    .string()
    .trim()
    .max(CHARGE_NOTE_MAX)
    .safeParse(formData.get("note") ?? "");
  if (!note.success) return { ok: false, error: "invalidForm" };
  if (cents !== proposedCents && note.data === "") return { ok: false, error: "noteRequired" };
  return { ok: true, amountCents: cents, note: note.data || null };
}

/** An optional amount of the settings page: empty = off (null), else euros within `max`. */
function optionalEuros(raw: unknown, max: number): number | null | "invalid" {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return null;
  const cents = parseEurosToCents(text);
  return cents === null || cents > max ? "invalid" : cents;
}

/** The owner's settings form. A zero rate means "off" too: stored as null. */
export function parseReturnChargeSettings(
  formData: FormData,
): { ok: true; value: ReturnChargeSettings } | { ok: false } {
  const graceRaw = formData.get("graceMinutes");
  const graceText = typeof graceRaw === "string" ? graceRaw.trim() : "";
  const grace = graceText === "" ? 0 : /^\d+$/.test(graceText) ? Number(graceText) : -1;
  const hour = optionalEuros(formData.get("lateHour"), MAX_LATE_HOUR_CENTS);
  const eighth = optionalEuros(formData.get("fuelEighth"), MAX_FUEL_EIGHTH_CENTS);
  const service = optionalEuros(formData.get("fuelService"), MAX_FUEL_SERVICE_CENTS);
  if (
    grace < 0 ||
    grace > MAX_GRACE_MINUTES ||
    hour === "invalid" ||
    eighth === "invalid" ||
    service === "invalid"
  ) {
    return { ok: false };
  }
  return {
    ok: true,
    value: {
      lateReturnGraceMinutes: grace,
      lateReturnHourCents: hour || null,
      fuelEighthCents: eighth || null,
      fuelServiceFeeCents: service || null,
    },
  };
}
