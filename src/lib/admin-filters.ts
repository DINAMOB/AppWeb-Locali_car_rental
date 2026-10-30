// Filters of the back office lists, read from the URL (GET forms). Pure: tested. Anything
// unknown is ignored rather than refused, so an old link still shows a list.

import { agencyDateTime } from "./rental-search";

export type Query = Record<string, string | string[] | undefined>;

/** One trimmed value; repeated parameters (?q=a&q=b) count as absent. */
export const one = (query: Query, key: string) => {
  const v = query[key];
  return typeof v === "string" ? v.trim() : "";
};

export const pick = <T extends string>(list: readonly T[], v: string): T | undefined =>
  (list as readonly string[]).includes(v) ? (v as T) : undefined;

/** Free text search, length-capped. */
export const searchText = (query: Query) => one(query, "q").slice(0, 60) || undefined;

/**
 * "ga 123", "GA123AA", "ga-123" → the stored plate spelling ("GA-123", "GA-123-AA"), so a
 * plate typed any way matches. Null when the text cannot be part of a plate.
 */
export function platePattern(q: string): string | null {
  const compact = q.toUpperCase().replace(/[\s-]+/g, "");
  if (!/^[A-Z0-9]{2,12}$/.test(compact)) return null;
  // Words without a digit are a make or model ("Clio"), except a plate's first two letters.
  if (compact.length > 2 && !/\d/.test(compact)) return null;
  // French SIV layout AA-123-AA, possibly cut short: insert the dashes where they go.
  const siv = /^([A-Z]{2})(\d{1,3})?([A-Z]{1,2})?$/.exec(compact);
  if (siv && (siv[3] === undefined || siv[2]?.length === 3)) {
    return [siv[1], siv[2], siv[3]].filter(Boolean).join("-");
  }
  return compact;
}

/** YYYY-MM-DD agency days → [from, to) instants; `to` includes that whole day. */
export function dayRange(query: Query): { from?: Date; to?: Date } {
  const from = agencyDateTime(one(query, "from"), "00:00") ?? undefined;
  const toDay = agencyDateTime(one(query, "to"), "00:00");
  const to = toDay ? new Date(toDay.getTime() + 86_400_000) : undefined;
  return { from, to };
}

/** The raw YYYY-MM-DD values, to refill the date inputs. */
export const dayValues = (query: Query) => ({
  from: agencyDateTime(one(query, "from"), "00:00") ? one(query, "from") : "",
  to: agencyDateTime(one(query, "to"), "00:00") ? one(query, "to") : "",
});

export const BOOKING_STATUSES = ["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED"] as const;
export const ROLES = ["CLIENT", "ADMIN"] as const;
export const INVOICE_KINDS = ["INVOICE", "CREDIT_NOTE"] as const;

export type BookingFilter = {
  q?: string;
  status?: (typeof BOOKING_STATUSES)[number];
  /** Bookings whose period overlaps [from, to). */
  from?: Date;
  to?: Date;
};

export function parseBookingFilter(query: Query): BookingFilter {
  return {
    q: searchText(query),
    status: pick(BOOKING_STATUSES, one(query, "status")),
    ...dayRange(query),
  };
}

export type UserFilter = { q?: string; role?: (typeof ROLES)[number] };

export function parseUserFilter(query: Query): UserFilter {
  return { q: searchText(query), role: pick(ROLES, one(query, "role")) };
}

export type InvoiceFilter = {
  q?: string;
  kind?: (typeof INVOICE_KINDS)[number];
  from?: Date;
  to?: Date;
};

export function parseInvoiceFilter(query: Query): InvoiceFilter {
  return {
    q: searchText(query),
    kind: pick(INVOICE_KINDS, one(query, "kind")),
    ...dayRange(query),
  };
}

/** Whether any filter narrows the list (to show the "reset" link). */
export const isFiltered = (filter: object) =>
  Object.entries(filter).some(([k, v]) => (k === "status" ? v && v !== "all" : Boolean(v)));
