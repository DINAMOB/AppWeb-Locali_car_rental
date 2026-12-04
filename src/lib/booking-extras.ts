// Optional details a customer adds to a booking (D37): the arrival flight, so the agency sees a
// delay, and a free note. Pure: parsed the same way by every booking form.

export const FLIGHT_NUMBER_MAX = 10;
export const CUSTOMER_NOTE_MAX = 500;

/**
 * Airline code (IATA: 2 letters or letter + digit, ICAO: 3 letters), 1 to 4 digits and an
 * optional suffix letter. "af 652", "UU-975" → "AF652", "UU975"; empty → null.
 */
const FLIGHT_NUMBER = /^([A-Z]{2}|[A-Z]\d|\d[A-Z]|[A-Z]{3})\d{1,4}[A-Z]?$/;

/** Browser-side hint of the same format, for the `pattern` attribute (the server decides). */
export const FLIGHT_NUMBER_PATTERN = String.raw`\s*([A-Za-z]{2,3}|[A-Za-z][0-9]|[0-9][A-Za-z])[\s\-]?[0-9]{1,4}[A-Za-z]?\s*`;

export function normalizeFlightNumber(raw: unknown): string | null | "invalid" {
  if (typeof raw !== "string") return null;
  const value = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!value) return null;
  return FLIGHT_NUMBER.test(value) ? value : "invalid";
}

export function parseBookingExtras(
  formData: FormData,
): { flightNumber: string | null; customerNote: string | null } | { error: "invalidExtras" } {
  const flightNumber = normalizeFlightNumber(formData.get("flightNumber"));
  if (flightNumber === "invalid") return { error: "invalidExtras" };
  const note = formData.get("customerNote");
  const customerNote = typeof note === "string" ? note.trim().replace(/\r\n/g, "\n") : "";
  if (customerNote.length > CUSTOMER_NOTE_MAX) return { error: "invalidExtras" };
  return { flightNumber, customerNote: customerNote || null };
}
