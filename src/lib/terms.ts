/**
 * Current version of the rental terms (CGL, /terms). The version the customer accepts is
 * stored on each booking (Booking.termsVersion / termsAcceptedAt), see docs/legal.md section 2.
 *
 * Publishing new terms: change the text in messages/<locale>.json (Terms), bump `version`
 * and `date`, and archive the previous text (it must stay available for past bookings).
 * `draft` shows the "provisional text" banner; set it to false once a lawyer has validated it.
 */
export const TERMS = { version: "0.1", date: "2026-10-09", draft: true } as const;

/** Name of the checkbox; its value is the version displayed when the customer ticked it. */
export const TERMS_FIELD = "acceptTerms";

/**
 * Reads the acceptance from a booking form. Rejected when unticked, or when the page showed
 * an older version than the current one (terms changed while the page was open).
 * The future booking Server Action stores the result on the Booking.
 */
export function readTermsAcceptance(
  formData: FormData,
  now: Date,
): { termsVersion: string; termsAcceptedAt: Date } | null {
  const accepted = formData.get(TERMS_FIELD);
  if (accepted !== TERMS.version) return null;
  return { termsVersion: TERMS.version, termsAcceptedAt: now };
}
