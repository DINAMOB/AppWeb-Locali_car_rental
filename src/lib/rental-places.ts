import { parseAmendmentContent } from "./contract-amendment";

// Where a rental starts and ends: the agency, unless a contract amendment set another place
// (delivery to a hotel, return at the airport…). The latest amendment that sets one wins.

export type RentalPlaces = { pickup: string | null; dropoff: string | null };

export function rentalPlaces(
  amendments: { number: number; content: unknown }[],
  /** The agency address, or the places frozen on the contract at creation. */
  start: string | null | RentalPlaces,
): RentalPlaces {
  const places: RentalPlaces =
    typeof start === "object" && start !== null ? { ...start } : { pickup: start, dropoff: start };
  for (const a of [...amendments].sort((x, y) => x.number - y.number)) {
    const content = parseAmendmentContent(a.content);
    if (content?.pickupPlace) places.pickup = content.pickupPlace;
    if (content?.returnPlace) places.dropoff = content.returnPlace;
  }
  return places;
}

/** Form fields of the agency booking: where the car is delivered and collected. */
export const PLACE_FIELDS = { pickup: "pickupPlace", dropoff: "returnPlace" } as const;
export const MAX_PLACE_LENGTH = 200;

/**
 * The places typed by staff, trimmed; empty means the agency. Null when both are empty: the
 * contract then says the agency for both, as for an online booking.
 */
export function readPlaces(
  pickup: string | undefined,
  dropoff: string | undefined,
): RentalPlaces | null {
  const clean = (v: string | undefined) => v?.trim().slice(0, MAX_PLACE_LENGTH) || null;
  const places = { pickup: clean(pickup), dropoff: clean(dropoff) };
  return places.pickup || places.dropoff ? places : null;
}
