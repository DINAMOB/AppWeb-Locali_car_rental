// A rental agreed on paper and typed in afterwards by the agency (/admin/bookings/new, "paper
// contract"): it already started, maybe already ended. Pure rules, shared by the page, the Server
// Action, createBooking and the tests (decision D28).

/** Older than this, a paper rental is archive work, not something to type in by mistake. */
export const PAPER_MAX_AGE_DAYS = 365;

/** An odometer beyond this is a typing mistake. */
const MAX_KM = 2_000_000;

export type PaperError =
  | "paperNotStarted"
  | "paperTooOld"
  | "paperMileage"
  | "paperFuel"
  | "paperReturnMileage"
  | "paperLicenseNotChecked";

/** Still out (return to come in the site) or already back. */
export type PaperStage = "ongoing" | "finished";

/**
 * A paper rental has started (a future one is an ordinary agency booking) and is less than a
 * year old. The end may be past: the rental is then recorded as finished.
 */
export function checkPaperPeriod(
  start: Date,
  end: Date,
  now: Date,
): { ok: true; stage: PaperStage } | { ok: false; error: PaperError } {
  if (start >= now) return { ok: false, error: "paperNotStarted" };
  if (start.getTime() < now.getTime() - PAPER_MAX_AGE_DAYS * 86_400_000) {
    return { ok: false, error: "paperTooOld" };
  }
  return { ok: true, stage: end <= now ? "finished" : "ongoing" };
}

/** URL and form field that switch the agency booking page to a paper rental. */
export const PAPER_PARAM = "paper";

/** Readings copied from the paper condition report. */
export type PaperReadings = {
  pickup: { mileageKm: number; fuelEighths: number; licenseChecked: true };
  /** Only when the rental is finished. */
  dropoff: { mileageKm: number; fuelEighths: number } | null;
};

/** Form names of the paper fields (BookingForm children on the summary). */
export const PAPER_FIELDS = {
  pickupKm: "paperPickupKm",
  pickupFuel: "paperPickupFuel",
  licenseChecked: "paperLicenseChecked",
  returnKm: "paperReturnKm",
  returnFuel: "paperReturnFuel",
} as const;

const wholeNumber = (v: FormDataEntryValue | null, max: number) => {
  if (typeof v !== "string" || !/^\d+$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return n <= max ? n : null;
};

export function parsePaperReadings(
  form: FormData,
  stage: PaperStage,
): { ok: true; value: PaperReadings } | { ok: false; error: PaperError } {
  const pickupKm = wholeNumber(form.get(PAPER_FIELDS.pickupKm), MAX_KM);
  const pickupFuel = wholeNumber(form.get(PAPER_FIELDS.pickupFuel), 8);
  if (pickupKm === null) return { ok: false, error: "paperMileage" };
  if (pickupFuel === null) return { ok: false, error: "paperFuel" };
  // The handover on paper included the licence check, as in the site (docs/legal.md section 5).
  if (form.get(PAPER_FIELDS.licenseChecked) !== "on") {
    return { ok: false, error: "paperLicenseNotChecked" };
  }
  const pickup = { mileageKm: pickupKm, fuelEighths: pickupFuel, licenseChecked: true as const };
  if (stage === "ongoing") return { ok: true, value: { pickup, dropoff: null } };

  const returnKm = wholeNumber(form.get(PAPER_FIELDS.returnKm), MAX_KM);
  const returnFuel = wholeNumber(form.get(PAPER_FIELDS.returnFuel), 8);
  if (returnKm === null) return { ok: false, error: "paperMileage" };
  if (returnFuel === null) return { ok: false, error: "paperFuel" };
  if (returnKm < pickupKm) return { ok: false, error: "paperReturnMileage" };
  return { ok: true, value: { pickup, dropoff: { mileageKm: returnKm, fuelEighths: returnFuel } } };
}
