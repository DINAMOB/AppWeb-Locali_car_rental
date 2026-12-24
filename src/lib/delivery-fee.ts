// Delivery and collection price (D38, owner request): the agency drives the car to the customer's
// address and back, paid like mileage allowances (IK) plus a flat fee per trip. Pure: the server
// measures the road distance (src/server/delivery.ts), this only prices it.

/**
 * Day prices, and the night ones (owner request 2026-12-24) for a trip made between 19:00 and 07:00
 * at the agency (same hours as D62, src/lib/night-hours.ts).
 */
export type DeliverySettings = {
  ratePerKmCents: number;
  flatFeeCents: number;
  nightRatePerKmCents: number;
  nightFlatFeeCents: number;
};

/**
 * One trip per place away from the agency (delivery at the start, collection at the end).
 * `km`: road distance agency → place, one way; null when the address could not be checked by
 * the address API (allowed, D38): that trip costs the flat fee only and staff adjusts the amount.
 */
export type DeliveryTrip = {
  km: number | null;
  /** At night: the night prices. */ night?: boolean;
};

export type DeliveryQuote = {
  feeCents: number;
  /** Kilometres billed (there and back, every trip); null if one trip could not be measured. */
  km: number | null;
  unverified: boolean;
};

export function quoteDelivery(trips: DeliveryTrip[], s: DeliverySettings): DeliveryQuote {
  let feeCents = 0;
  let km = 0;
  let unverified = false;
  for (const trip of trips) {
    const flat = trip.night ? s.nightFlatFeeCents : s.flatFeeCents;
    const rate = trip.night ? s.nightRatePerKmCents : s.ratePerKmCents;
    feeCents += flat;
    if (trip.km === null) {
      unverified = true;
      continue;
    }
    const driven = Math.round(trip.km * 2);
    km += driven;
    feeCents += driven * rate;
  }
  return { feeCents, km: unverified ? null : km, unverified };
}

/** Field of the agency form where staff types another amount (euros); empty = the quote. */
export const DELIVERY_FEE_FIELD = "deliveryFee";
/** Hidden field of the agency summary: the fee it quoted, in cents (keptQuotedFee). */
export const DELIVERY_QUOTED_FIELD = "deliveryQuoted";
/** Upper bound of a typed amount: a typo, not a delivery. */
export const MAX_DELIVERY_FEE_CENTS = 100_000;
/** Bounds of the settings page. */
export const MAX_RATE_PER_KM_CENTS = 500;
export const MAX_FLAT_FEE_CENTS = 20_000;

/**
 * The amount staff typed instead of the quote (euros, "48,60"), or null when empty. "invalid"
 * for anything else: a negative or absurd amount is a typo.
 */
export function readDeliveryFee(raw: string | undefined): number | null | "invalid" {
  const text = raw?.trim() ?? "";
  if (!text) return null;
  const s = text.replace(/[\s  €]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return "invalid";
  const [whole, fraction = ""] = s.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents <= MAX_DELIVERY_FEE_CENTS ? cents : "invalid";
}

/**
 * The fee the agency summary quoted (`raw`, hidden field), kept at the order when the road
 * distance cannot be measured again (IGN late or down, another server instance without its
 * cache): otherwise staff got "price changed" without changing anything (audit prix-08). Only
 * when the new quote is unverified, never below it (flat fees alone) and never above what staff
 * could type themselves (MAX_DELIVERY_FEE_CENTS). Null: the new quote stands.
 */
export function keptQuotedFee(raw: string | undefined, quote: DeliveryQuote): number | null {
  if (!quote.unverified || !raw || !/^\d{1,9}$/.test(raw)) return null;
  const cents = Number(raw);
  return cents >= quote.feeCents && cents <= MAX_DELIVERY_FEE_CENTS ? cents : null;
}
