import { parseAmendmentContent } from "./contract-amendment";

// Where a rental starts and ends: the agency, unless a contract amendment set another place
// (delivery to a hotel, return at the airport…). The latest amendment that sets one wins.

export type RentalPlaces = { pickup: string | null; dropoff: string | null };

export function rentalPlaces(
  amendments: { number: number; content: unknown }[],
  agencyAddress: string | null,
): RentalPlaces {
  const places: RentalPlaces = { pickup: agencyAddress, dropoff: agencyAddress };
  for (const a of [...amendments].sort((x, y) => x.number - y.number)) {
    const content = parseAmendmentContent(a.content);
    if (content?.pickupPlace) places.pickup = content.pickupPlace;
    if (content?.returnPlace) places.dropoff = content.returnPlace;
  }
  return places;
}
