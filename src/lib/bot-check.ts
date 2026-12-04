/**
 * Light robot filter for public forms (security review 2026-12-04), shared by the form
 * (BookingForm, which sends the fields) and the Server Action (which reads them).
 */

/** Hidden field of the booking form (BookingForm): people never see it, form-filling robots do. */
export const HONEYPOT_FIELD = "hp_field";
/** Time the form was open, in ms, sent by BookingForm. */
export const ELAPSED_FIELD = "elapsedMs";
/** Nobody reads the summary, fills a driver and ticks the terms in under 3 seconds. */
const MIN_FILL_MS = 3000;

export function isLikelyBot(formData: FormData): boolean {
  const trap = formData.get(HONEYPOT_FIELD);
  if (typeof trap === "string" && trap !== "") return true;
  const elapsed = Number(formData.get(ELAPSED_FIELD));
  return !Number.isFinite(elapsed) || elapsed < MIN_FILL_MS;
}
