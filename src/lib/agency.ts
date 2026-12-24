/**
 * Where customers collect and return the cars: shown on the home page, the booking pages and
 * the map (src/components/agency-location.tsx). Not the registered office (src/lib/legal-info.ts),
 * which can be elsewhere. `null` = not known yet: the address shows "to be completed" in red and
 * the map stays hidden. Coordinates: right-click the place in any online map, "What's here?".
 */
export const AGENCY = {
  /** Postal address, as printed, e.g. "12 rue du Port, 97434 Saint-Gilles-les-Bains". */
  // From the agency's rental terms (CGL LOCALI, first page). Postal code to confirm.
  address: "5 allée des Serpentines, Saint-Denis" as string | null,
  /** Decimal degrees (WGS 84), e.g. -21.0547 and 55.2236. */
  latitude: null as number | null,
  longitude: null as number | null,
};

export type AgencyPlace = { latitude: number; longitude: number };

/** The map and the route links need both coordinates. */
export function agencyPlace(agency: typeof AGENCY = AGENCY): AgencyPlace | null {
  return agency.latitude === null || agency.longitude === null
    ? null
    : { latitude: agency.latitude, longitude: agency.longitude };
}

/** Half-width of the area shown around the agency, in degrees (~600 m at Réunion's latitude). */
const SPAN = 0.006;

/** OpenStreetMap embed (no account, no cookie), centred on the agency with a marker. */
export function mapEmbedUrl({ latitude: lat, longitude: lon }: AgencyPlace): string {
  const bbox = [lon - SPAN, lat - SPAN * 0.7, lon + SPAN, lat + SPAN * 0.7].map((n) =>
    n.toFixed(5),
  );
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox.join("%2C")}&layer=mapnik&marker=${lat}%2C${lon}`;
}

/** Directions to the agency: its coordinates when known, else its address. Null: neither yet. */
export function directionsLink(agency: typeof AGENCY = AGENCY): string | null {
  const place = agencyPlace(agency);
  if (place) return routeLinks(place).googleMaps;
  if (!agency.address) return null;
  const destination = encodeURIComponent(`${agency.address}, La Réunion`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

/** Route from where the customer is, in the app they use. */
export function routeLinks({ latitude: lat, longitude: lon }: AgencyPlace) {
  return {
    googleMaps: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
    waze: `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`,
    openStreetMap: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
  };
}
