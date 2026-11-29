// Optional details a customer adds to a booking (D37): the arrival flight, so the agency sees a
// delay, and a free note. Pure: parsed the same way by every booking form.

export const FLIGHT_NUMBER_MAX = 12;
export const CUSTOMER_NOTE_MAX = 500;

/** "af 652", "AF0652 " → "AF652"-like: letters and digits only, upper case; empty → null. */
export function normalizeFlightNumber(raw: unknown): string | null | "invalid" {
  if (typeof raw !== "string") return null;
  const value = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!value) return null;
  return /^[A-Z0-9]{3,8}$/.test(value) ? value : "invalid";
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
