// Postcode and city suggestions of the driver form (owner request): the official list of communes
// (geo.api.gouv.fr, free, without a key). The address geocoder only matches whole postcodes and
// names, so a partial "974" or "Le Tam" goes here. Suggestions only: anything can still be typed.
// Pure: the route fetches.

export const COMMUNE_SEARCH_URL = "https://geo.api.gouv.fr";
export const COMMUNE_RESULTS = 8;
/** The agency's department: its communes come first (Saint-Pierre 974 before Saint-Piat 28). */
export const HOME_DEPARTMENT = "974";

export type CommuneKind = "postcode" | "city";

export type CommuneSuggestion = {
  /** As shown: "97410 Saint-Pierre". */
  label: string;
  postcode: string;
  city: string;
};

export type CommuneLookup =
  { kind: "postcode"; prefix: string; department: string } | { kind: "city"; name: string };

/**
 * What to ask for the typed text, or null when there is nothing to ask yet.
 * Postcode: 3 digits at least, enough to know the department (974 overseas, 2 digits elsewhere,
 * Corsica's 20 covering 2A and 2B). City: 2 letters at least.
 */
export function communeLookup(kind: string | null, raw: string | null): CommuneLookup | null {
  const q = raw?.trim().replace(/\s+/g, " ") ?? "";
  if (kind === "postcode") {
    const digits = q.replace(/\s/g, "");
    if (!/^\d{3,5}$/.test(digits)) return null;
    const department = digits.startsWith("97")
      ? digits.slice(0, 3)
      : digits.startsWith("20")
        ? "2A,2B"
        : digits.slice(0, 2);
    return { kind: "postcode", prefix: digits, department };
  }
  if (kind === "city") {
    if (q.length < 2 || q.length > 100) return null;
    return { kind: "city", name: q };
  }
  return null;
}

/** The URLs to ask (Corsica: one per department). */
export function communeUrls(lookup: CommuneLookup): URL[] {
  const fields = "nom,codesPostaux";
  if (lookup.kind === "postcode") {
    return lookup.department.split(",").map((dep) => {
      const url = new URL(`/departements/${dep}/communes`, COMMUNE_SEARCH_URL);
      url.searchParams.set("fields", fields);
      return url;
    });
  }
  const url = new URL("/communes", COMMUNE_SEARCH_URL);
  url.searchParams.set("nom", lookup.name);
  url.searchParams.set("fields", fields);
  url.searchParams.set("boost", "population");
  url.searchParams.set("limit", "15");
  return [url];
}

/**
 * One suggestion per (postcode, commune) pair: Le Tampon has 97418 and 97430. Postcode search keeps
 * the codes starting with the typed digits, in order; city search keeps the answer's order (best
 * match first) with the agency's department first. Anything unexpected is dropped.
 */
export function parseCommunes(json: unknown, lookup: CommuneLookup): CommuneSuggestion[] {
  if (!Array.isArray(json)) return [];
  const out: CommuneSuggestion[] = [];
  for (const c of json) {
    const { nom, codesPostaux } = (c ?? {}) as { nom?: unknown; codesPostaux?: unknown };
    if (typeof nom !== "string" || !nom || !Array.isArray(codesPostaux)) continue;
    for (const postcode of codesPostaux) {
      if (typeof postcode !== "string" || !/^\d{5}$/.test(postcode)) continue;
      if (lookup.kind === "postcode" && !postcode.startsWith(lookup.prefix)) continue;
      out.push({ label: `${postcode} ${nom}`, postcode, city: nom });
    }
  }
  if (lookup.kind === "postcode") {
    out.sort((a, b) => a.postcode.localeCompare(b.postcode) || a.city.localeCompare(b.city, "fr"));
  } else {
    // Stable sort: the answer's order stays within each group.
    out.sort(
      (a, b) =>
        Number(!a.postcode.startsWith(HOME_DEPARTMENT)) -
        Number(!b.postcode.startsWith(HOME_DEPARTMENT)),
    );
  }
  return out.slice(0, COMMUNE_RESULTS);
}
