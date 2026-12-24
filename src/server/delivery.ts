import "server-only";
import { ADDRESS_SEARCH_URL } from "@/lib/address-search";
import { AGENCY } from "@/lib/agency";
import {
  keptQuotedFee,
  quoteDelivery,
  readDeliveryFee,
  type DeliveryQuote,
  type DeliverySettings,
  type DeliveryTrip,
} from "@/lib/delivery-fee";
import { isNightTime } from "@/lib/night-hours";
import { prisma } from "@/lib/prisma";

/** IGN road routing (Géoplateforme), free and without a key, like the address search. */
const ROUTE_URL = "https://data.geopf.fr/navigation/itineraire";
/** Below this score the geocoder is guessing: the address counts as not checked. */
const MIN_SCORE = 0.5;
const TIMEOUT_MS = 4000;

type Point = { lon: number; lat: number };

// Same address, same answer: kept for the life of the server (the agency types few addresses).
const points = new Map<string, Point | null>();
const routes = new Map<string, number | null>();

async function locate(address: string): Promise<Point | null> {
  const key = address.trim().toLowerCase();
  if (points.has(key)) return points.get(key)!;
  let point: Point | null = null;
  try {
    const url = new URL(ADDRESS_SEARCH_URL);
    url.searchParams.set("q", address);
    url.searchParams.set("limit", "1");
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (res.ok) {
      const f = ((await res.json()) as { features?: unknown[] }).features?.[0] as
        { geometry?: { coordinates?: unknown }; properties?: { score?: unknown } } | undefined;
      const [lon, lat] = (f?.geometry?.coordinates ?? []) as unknown[];
      const score = f?.properties?.score;
      if (typeof lon === "number" && typeof lat === "number" && typeof score === "number") {
        point = score >= MIN_SCORE ? { lon, lat } : null;
      }
    }
  } catch {
    return null; // Network trouble: not remembered, tried again next time.
  }
  points.set(key, point);
  return point;
}

async function roadKm(from: Point, to: Point): Promise<number | null> {
  const key = `${from.lon},${from.lat}>${to.lon},${to.lat}`;
  if (routes.has(key)) return routes.get(key)!;
  try {
    const url = new URL(ROUTE_URL);
    url.searchParams.set("resource", "bdtopo-osrm");
    url.searchParams.set("profile", "car");
    url.searchParams.set("optimization", "fastest");
    url.searchParams.set("start", `${from.lon},${from.lat}`);
    url.searchParams.set("end", `${to.lon},${to.lat}`);
    url.searchParams.set("distanceUnit", "kilometer");
    url.searchParams.set("getSteps", "false");
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) return null;
    const distance = ((await res.json()) as { distance?: unknown }).distance;
    const km = typeof distance === "number" && distance >= 0 ? distance : null;
    routes.set(key, km);
    return km;
  } catch {
    return null;
  }
}

/**
 * Road distance agency → address, one way, in km. Null when the address (or the agency's) is not
 * found by the national address base or the service does not answer: the address stays allowed,
 * only "not checked" (D38). Only the typed address leaves for the IGN service.
 */
export async function distanceFromAgencyKm(address: string): Promise<number | null> {
  if (!AGENCY.address) return null;
  const [agency, place] = await Promise.all([locate(AGENCY.address), locate(address)]);
  return agency && place ? roadKm(agency, place) : null;
}

export async function getDeliverySettings(): Promise<DeliverySettings> {
  const s = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: {
      deliveryRatePerKmCents: true,
      deliveryFlatFeeCents: true,
      deliveryNightRatePerKmCents: true,
      deliveryNightFlatFeeCents: true,
    },
  });
  return {
    ratePerKmCents: s?.deliveryRatePerKmCents ?? 60,
    flatFeeCents: s?.deliveryFlatFeeCents ?? 1500,
    nightRatePerKmCents: s?.deliveryNightRatePerKmCents ?? 60,
    nightFlatFeeCents: s?.deliveryNightFlatFeeCents ?? 1500,
  };
}

/** updatedByName stays the maintenance switch's: the audit log says who changed the prices. */
export async function saveDeliverySettings(s: DeliverySettings) {
  await prisma.siteSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...columns(s) },
    update: columns(s),
  });
}

const columns = (s: DeliverySettings) => ({
  deliveryRatePerKmCents: s.ratePerKmCents,
  deliveryFlatFeeCents: s.flatFeeCents,
  deliveryNightRatePerKmCents: s.nightRatePerKmCents,
  deliveryNightFlatFeeCents: s.nightFlatFeeCents,
});

/** Each place typed (delivery, collection) is one trip; empty = at the agency, free. */
export type PlaceCheck = { place: string; km: number | null };

/**
 * `period`: when the trips are made, the delivery at the start and the collection at the end. A
 * trip at night is priced at the night rates; an unknown end (SAV loan) counts as by day.
 */
export async function quotePlaces(
  places: { pickup: string | null; dropoff: string | null } | null,
  period?: { start: Date; end: Date | null },
): Promise<{ quote: DeliveryQuote; checks: PlaceCheck[] }> {
  const typed = [
    { place: places?.pickup, at: period?.start ?? null },
    { place: places?.dropoff, at: period?.end ?? null },
  ].filter((p): p is { place: string; at: Date | null } => !!p.place);
  const [settings, measured] = await Promise.all([
    getDeliverySettings(),
    Promise.all(
      typed.map(async ({ place, at }) => ({ place, at, km: await distanceFromAgencyKm(place) })),
    ),
  ]);
  const checks: PlaceCheck[] = measured.map(({ place, km }) => ({ place, km }));
  const trips: DeliveryTrip[] = measured.map(({ km, at }) => ({
    km,
    night: at !== null && isNightTime(at),
  }));
  return { quote: quoteDelivery(trips, settings), checks };
}

/**
 * The delivery of an agency booking (D38): the quote for the places typed, or the amount staff
 * typed instead (`typedFee`, euros). Null without any place: at the agency, nothing to pay.
 * `quotedFee`: what the summary quoted (cents), kept if the distance cannot be measured now.
 */
export async function resolveDelivery(
  places: { pickup: string | null; dropoff: string | null } | null,
  typedFee: string | undefined,
  quotedFee?: string,
  period?: { start: Date; end: Date | null },
): Promise<
  | {
      ok: true;
      delivery: { feeCents: number; km: number | null; unverified: boolean } | null;
      checks: PlaceCheck[];
      quotedCents: number;
    }
  | { ok: false }
> {
  if (!places) return { ok: true, delivery: null, checks: [], quotedCents: 0 };
  const typed = readDeliveryFee(typedFee);
  if (typed === "invalid") return { ok: false };
  const { quote, checks } = await quotePlaces(places, period);
  return {
    ok: true,
    delivery: {
      feeCents: typed ?? keptQuotedFee(quotedFee, quote) ?? quote.feeCents,
      km: quote.km,
      unverified: quote.unverified,
    },
    checks,
    quotedCents: quote.feeCents,
  };
}
