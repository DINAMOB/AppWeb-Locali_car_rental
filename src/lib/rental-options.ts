// Options a customer may take with a car (D47): a car's own options (the Duster's roof tent) and
// the global ones of the catalogue switched on for it (a baby seat). Billed per rental day on top
// of the rental, never discounted. Packages ("forfaits", D54): global options billed once per
// rental whatever its length (a child seat 15 €), offered with every car. Pure: the booking
// pages, createBooking and the tests.

/** Mirrors the Prisma enum OptionUnit: per rental day, or once for the whole rental. */
export const OPTION_UNITS = ["DAY", "RENTAL"] as const;
export type OptionUnit = (typeof OPTION_UNITS)[number];

/** An option as offered, or as frozen on a booking (BookingOption: no id once it is gone). */
export type RentalOptionPrice = {
  id?: string | null;
  name: string;
  description?: string;
  /** Per day for DAY (the default, also for copies made before D54); whole price for RENTAL. */
  dailyRateCents: number;
  unit?: OptionUnit;
};

/** What one option costs over a rental of `days` billed days. */
export const optionTotalCents = (o: { dailyRateCents: number; unit?: OptionUnit }, days: number) =>
  o.unit === "RENTAL" ? o.dailyRateCents : days * o.dailyRateCents;

/** Query string / form field carrying the chosen option ids (repeated). */
export const OPTION_FIELD = "option";

/** Per-day amount of the options, for an extension (days × this): packages are billed once only. */
export const optionsDailyCents = (
  options: readonly { dailyRateCents: number; unit?: OptionUnit }[],
) => options.reduce((sum, o) => sum + (o.unit === "RENTAL" ? 0 : o.dailyRateCents), 0);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** At most this many ids are read: a car never offers more. */
const MAX_OPTIONS = 20;

/** Ids from the query string or a form (one value or several): ids only, no duplicates. */
export function readOptionIds(raw: string | string[] | undefined | null): string[] {
  const values = raw == null ? [] : Array.isArray(raw) ? raw : [raw];
  const ids = values.map((v) => v.trim().toLowerCase()).filter((v) => UUID.test(v));
  return [...new Set(ids)].slice(0, MAX_OPTIONS);
}

/**
 * The chosen options among those this car offers right now (its own and the enabled global ones,
 * all active): an id not in that set (another car's, switched off, typed by hand) refuses the
 * whole choice, never silently drops it, so the price stays the one the customer saw.
 */
export function pickOptions<T extends { id: string }>(
  available: readonly T[],
  ids: readonly string[],
): { ok: true; options: T[] } | { ok: false } {
  const picked: T[] = [];
  for (const id of new Set(ids)) {
    const option = available.find((o) => o.id === id);
    if (!option) return { ok: false };
    picked.push(option);
  }
  return { ok: true, options: picked };
}

/** Price per day typed by the agency, in euros ("15", "12,50"): cents, or null when invalid. */
export function readOptionRate(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents > 0 ? cents : null;
}

export const MAX_OPTION_NAME_LENGTH = 80;
export const MAX_OPTION_DESCRIPTION_LENGTH = 300;
