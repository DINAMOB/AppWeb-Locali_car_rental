import { RATE_PARAM } from "@/lib/agency-rate";
import { PERIOD_PARAMS } from "@/lib/booking-link";
import { DELIVERY_FEE_FIELD } from "@/lib/delivery-fee";
import { PAPER_PARAM } from "@/lib/paper-booking";
import { OPTION_FIELD } from "@/lib/rental-options";
import { PLACE_FIELDS } from "@/lib/rental-places";
import { PARTNER_PARAM } from "@/lib/service-partner";

/**
 * Drafts of agency bookings (D55): the steps of /admin/bookings/new kept as their URL. Only the
 * parameters of a booking are kept, so a draft reopens the steps and nothing else; the page reads
 * and checks them again as for any link (dates in the past, car taken meanwhile…).
 */
const KEPT = new Set<string>([
  "client",
  "vehicle",
  ...PERIOD_PARAMS,
  PLACE_FIELDS.pickup,
  PLACE_FIELDS.dropoff,
  DELIVERY_FEE_FIELD,
  RATE_PARAM,
  OPTION_FIELD,
  PAPER_PARAM,
  PARTNER_PARAM,
]);

/** Longest query kept: far above a real booking, a bound against anything else. */
export const MAX_DRAFT_QUERY_LENGTH = 2000;

/** How long a draft is kept without being saved again (purged by /api/cron/bookings). */
export const DRAFT_RETENTION_DAYS = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DraftQuery = { query: string; clientId: string; vehicleId: string | null };

/**
 * The query of a draft from the page's URL: booking parameters only, a customer required.
 * Null when there is nothing to keep or the text is not one of this page's queries.
 */
export function readDraftQuery(raw: string): DraftQuery | null {
  if (raw.length > MAX_DRAFT_QUERY_LENGTH) return null;
  const input = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const kept = new URLSearchParams();
  for (const [key, value] of input) if (KEPT.has(key)) kept.append(key, value);
  const clientId = kept.get("client") ?? "";
  if (!UUID.test(clientId)) return null;
  const vehicle = kept.get("vehicle") ?? "";
  const vehicleId = UUID.test(vehicle) ? vehicle : null;
  if (!vehicleId) kept.delete("vehicle");
  return { query: kept.toString(), clientId, vehicleId };
}

/** The address that takes a draft up again: the page opens on the furthest step ready. */
export function draftHref(query: string): string {
  return `/admin/bookings/new?${query}`;
}

/** Date before which a draft not saved again is removed. */
export function draftCutoff(now: Date): Date {
  return new Date(now.getTime() - DRAFT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}
