import { parseEurosToCents } from "./fleet-care";

// Daily rate agreed by staff for one agency booking (a regular customer, a long rental…). The
// vehicle's rate does not change; the booking keeps the agreed one and why (Booking.dailyRateNote).

/** URL parameter of the rate typed on /admin/bookings/new, in euros ("39,50"). */
export const RATE_PARAM = "rate";
/** Form field of the reason, required when the rate differs from the vehicle's. */
export const RATE_NOTE_FIELD = "rateNote";
export const MAX_RATE_NOTE_LENGTH = 300;
/** 10 000 € a day: past that, a typo. */
export const MAX_DAILY_RATE_CENTS = 1_000_000;

export type AgencyRateError = "invalidRate" | "rateNoteRequired";

/**
 * The rate typed by staff, in cents. Empty, or the vehicle's own rate: null (the usual price,
 * discounts included). Anything else must be a positive amount in euros.
 */
export function readAgencyRate(
  raw: string | undefined,
  vehicleRateCents: number,
): { ok: true; cents: number | null } | { ok: false; error: "invalidRate" } {
  if (!raw?.trim()) return { ok: true, cents: null };
  const cents = parseEurosToCents(raw);
  if (cents === null || cents === 0 || cents > MAX_DAILY_RATE_CENTS) {
    return { ok: false, error: "invalidRate" };
  }
  return { ok: true, cents: cents === vehicleRateCents ? null : cents };
}

/** The agreed rate and its reason, for createBooking. Null: the vehicle's rate. */
export function readNegotiatedRate(
  raw: string | undefined,
  note: string | undefined,
  vehicleRateCents: number,
):
  | { ok: true; value: { dailyRateCents: number; note: string } | null }
  | { ok: false; error: AgencyRateError } {
  const rate = readAgencyRate(raw, vehicleRateCents);
  if (!rate.ok) return rate;
  if (rate.cents === null) return { ok: true, value: null };
  const reason = note?.trim() ?? "";
  if (!reason) return { ok: false, error: "rateNoteRequired" };
  return {
    ok: true,
    value: { dailyRateCents: rate.cents, note: reason.slice(0, MAX_RATE_NOTE_LENGTH) },
  };
}
