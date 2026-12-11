// Extending a rental: when it is possible and what it costs. Pure: pages, actions and tests.
// Error values are translation keys (messages/*.json, Booking.extension.errors and Admin.errors).

import { discountAmountCents } from "./discount";
import { optionsDailyCents, type OptionUnit } from "./rental-options";
import { agencyDateTime, rentalDays } from "./rental-search";

/** Beyond this, it is a new booking rather than an extension. */
export const MAX_EXTENSION_DAYS = 90;

const DAY_MS = 86_400_000;

export type ExtensionError =
  | "extensionInvalidDate"
  | "extensionNotLater"
  | "extensionTooLong"
  | "extensionClosed"
  | "extensionPending"
  | "extensionUnavailable";

export type ExtendableBooking = {
  status: string;
  startAt: Date;
  endAt: Date;
  dailyRateCents: number;
  discountPercent: number | null;
  totalCents: number;
  returned: boolean;
  /** Options taken (D47): each added day bills them too, never discounted. */
  options?: readonly { dailyRateCents: number; unit?: OptionUnit }[];
};

/** Still running or to come, the car not back yet. */
export const isExtendable = (b: Pick<ExtendableBooking, "status" | "returned">) =>
  (b.status === "PENDING" || b.status === "CONFIRMED") && !b.returned;

/**
 * Date and time typed in agency time (La Réunion): "end"/"endTime" from the brand calendar
 * (customer), "date"/"time" from the plain inputs (agency).
 */
export function parseNewEnd(formData: FormData): Date | null {
  const value = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : "";
  };
  return formData.has("end")
    ? agencyDateTime(value("end"), value("endTime"))
    : agencyDateTime(value("date"), value("time"));
}

export function checkNewEnd(b: ExtendableBooking, newEnd: Date, now: Date): ExtensionError | null {
  if (newEnd <= b.endAt || newEnd <= now) return "extensionNotLater";
  if (newEnd.getTime() - b.endAt.getTime() > MAX_EXTENSION_DAYS * DAY_MS) return "extensionTooLong";
  return null;
}

/**
 * The days added (every started 24 h of the whole rental counts, so a few hours may add none),
 * at the booking's frozen rate and discount: an extension never reprices the days already booked.
 */
export function extensionPrice(b: ExtendableBooking, newEnd: Date) {
  const extraDays = rentalDays(b.startAt, newEnd) - rentalDays(b.startAt, b.endAt);
  const grossCents = extraDays * b.dailyRateCents;
  const discountCents = b.discountPercent ? discountAmountCents(grossCents, b.discountPercent) : 0;
  const extraCents = grossCents - discountCents + extraDays * optionsDailyCents(b.options ?? []);
  return { extraDays, discountCents, extraCents, totalCents: b.totalCents + extraCents };
}

/** "YYYY-MM-DD" and "HH:MM" of an instant at the agency, for the form defaults. */
export function agencyParts(instant: Date) {
  const iso = new Date(instant.getTime() + 4 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
