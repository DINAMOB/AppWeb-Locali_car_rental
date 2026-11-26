// Address check while typing (owner request: "vérifier si l'adresse existe"): the national address
// base (BAN), served by the IGN geocoding service, free and without a key. Suggestions only: an
// address it does not know (new street, abroad) can still be typed. Pure: the route fetches.

/** IGN geocoding (Géoplateforme), successor of api-adresse.data.gouv.fr, same answer format. */
export const ADDRESS_SEARCH_URL = "https://data.geopf.fr/geocodage/search";
export const MIN_ADDRESS_QUERY = 4;
export const MAX_ADDRESS_QUERY = 200;
export const ADDRESS_RESULTS = 5;

export type AddressSuggestion = {
  /** Whole address as shown: "5 Allée des Serpentines 97400 Saint-Denis". */
  label: string;
  /** Street line: "5 Allée des Serpentines". */
  line: string;
  postcode: string;
  city: string;
};

/** The suggestions in a geocoding answer (GeoJSON); anything unexpected is dropped. */
export function parseAddressResults(json: unknown): AddressSuggestion[] {
  const features = (json as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const out: AddressSuggestion[] = [];
  for (const f of features) {
    const p = (f as { properties?: Record<string, unknown> })?.properties;
    if (!p) continue;
    const { label, name, postcode, city } = p;
    if ([label, name, postcode, city].every((v) => typeof v === "string" && v.length > 0)) {
      out.push({
        label: label as string,
        line: name as string,
        postcode: postcode as string,
        city: city as string,
      });
    }
  }
  return out.slice(0, ADDRESS_RESULTS);
}

/** The typed address as a query, or null when too short or too long to look up. */
export function addressQuery(raw: string | null): string | null {
  const q = raw?.trim().replace(/\s+/g, " ") ?? "";
  return q.length >= MIN_ADDRESS_QUERY && q.length <= MAX_ADDRESS_QUERY ? q : null;
}
