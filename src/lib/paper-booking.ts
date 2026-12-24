// A rental agreed on paper and typed in afterwards by the agency (/admin/bookings/new, "paper
// contract"): it already started, maybe already ended. Pure rules, shared by the page, the Server
// Action, createBooking and the tests (decision D28).

import { AGENCY_PAST_START_MS } from "./rental-search";

/** Older than this, a paper rental is archive work, not something to type in by mistake. */
export const PAPER_MAX_AGE_DAYS = 365;

/** An odometer beyond this is a typing mistake. */
const MAX_KM = 2_000_000;

export type PaperError =
  "paperNotStarted" | "paperTooOld" | "paperMileage" | "paperFuel" | "paperReturnMileage";

/** Still out (return to come in the site) or already back. */
export type PaperStage = "ongoing" | "finished";

/**
 * A paper rental has started (a future one is an ordinary agency booking) and is less than a
 * year old. The end may be past: the rental is then recorded as finished.
 */
export function checkPaperPeriod(
  start: Date,
  /** null: an after-sales courtesy car lent without a known return, still out. */
  end: Date | null,
  now: Date,
): { ok: true; stage: PaperStage } | { ok: false; error: PaperError } {
  if (start >= now) return { ok: false, error: "paperNotStarted" };
  if (start.getTime() < now.getTime() - PAPER_MAX_AGE_DAYS * 86_400_000) {
    return { ok: false, error: "paperTooOld" };
  }
  return { ok: true, stage: end && end <= now ? "finished" : "ongoing" };
}

/**
 * A rental typed in after it began: only a paper rental can be (an agency booking starts at most
 * AGENCY_PAST_START_MS in the past, an online one never). No column marks it; this reads it back.
 */
export function isPaperRental(b: { createdAt: Date; startAt: Date }): boolean {
  return b.createdAt.getTime() - b.startAt.getTime() > AGENCY_PAST_START_MS + 60_000;
}

/** URL and form field that switch the agency booking page to a paper rental. */
export const PAPER_PARAM = "paper";

/**
 * Readings copied from the paper condition report. Each may be left out (null): the rental is
 * recorded with the car and its dates only (owner request 2026-12-24).
 */
export type PaperReadings = {
  pickup: { mileageKm: number | null; fuelEighths: number | null; licenseChecked: true };
  /** Only when the rental is finished. */
  dropoff: { mileageKm: number | null; fuelEighths: number | null } | null;
};

/** Form names of the paper fields (BookingForm children on the summary). */
export const PAPER_FIELDS = {
  pickupKm: "paperPickupKm",
  pickupFuel: "paperPickupFuel",
  returnKm: "paperReturnKm",
  returnFuel: "paperReturnFuel",
} as const;

/** Empty: not typed (null). Anything else must be a whole number up to `max` (else NaN). */
const wholeNumber = (v: FormDataEntryValue | null, max: number) => {
  if (typeof v !== "string" || !v.trim()) return null;
  if (!/^\d+$/.test(v.trim())) return Number.NaN;
  const n = Number(v.trim());
  return n <= max ? n : Number.NaN;
};

export function parsePaperReadings(
  form: FormData,
  stage: PaperStage,
): { ok: true; value: PaperReadings } | { ok: false; error: PaperError } {
  const pickupKm = wholeNumber(form.get(PAPER_FIELDS.pickupKm), MAX_KM);
  const pickupFuel = wholeNumber(form.get(PAPER_FIELDS.pickupFuel), 8);
  if (Number.isNaN(pickupKm)) return { ok: false, error: "paperMileage" };
  if (Number.isNaN(pickupFuel)) return { ok: false, error: "paperFuel" };
  // The licence is checked with the booking's "Verify" button, the only licence check (D32).
  const pickup = { mileageKm: pickupKm, fuelEighths: pickupFuel, licenseChecked: true as const };
  if (stage === "ongoing") return { ok: true, value: { pickup, dropoff: null } };

  const returnKm = wholeNumber(form.get(PAPER_FIELDS.returnKm), MAX_KM);
  const returnFuel = wholeNumber(form.get(PAPER_FIELDS.returnFuel), 8);
  if (Number.isNaN(returnKm)) return { ok: false, error: "paperMileage" };
  if (Number.isNaN(returnFuel)) return { ok: false, error: "paperFuel" };
  if (returnKm !== null && pickupKm !== null && returnKm < pickupKm) {
    return { ok: false, error: "paperReturnMileage" };
  }
  return { ok: true, value: { pickup, dropoff: { mileageKm: returnKm, fuelEighths: returnFuel } } };
}
