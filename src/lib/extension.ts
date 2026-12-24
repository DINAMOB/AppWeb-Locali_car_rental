// Extending a rental: when it is possible and what it costs. Pure: pages, actions and tests.
// Error values are translation keys (messages/*.json, Booking.extension.errors and Admin.errors).

import { discountAmountCents } from "./discount";
import { isNightTime } from "./night-hours";
import { onlineLatestStart } from "./online-booking-limits";
import { optionsDailyCents, type OptionUnit } from "./rental-options";
import { RENTAL_POLICY } from "./rental-policy";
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

/**
 * `allowPast`: staff regularising a late return may set a new end already past (the car came
 * back at 9:00, the planned end was yesterday): only later than the planned end is required.
 */
export function checkNewEnd(
  b: ExtendableBooking,
  newEnd: Date,
  now: Date,
  { allowPast = false }: { allowPast?: boolean } = {},
): ExtensionError | null {
  if (newEnd <= b.endAt || (!allowPast && newEnd <= now)) return "extensionNotLater";
  if (newEnd.getTime() - b.endAt.getTime() > MAX_EXTENSION_DAYS * DAY_MS) return "extensionTooLong";
  return null;
}

/**
 * Whether a customer's extension stays within what an online order may take (audit 2026-12-16,
 * securite-2): the whole rental at most RENTAL_POLICY.maxOnlineRentalDays, and a return no later
 * than the latest an online order could have (horizon plus longest rental), and not at night (D62,
 * like an online order). Otherwise the extension is not accepted on its own: staff answers the
 * request. Staff extending is never limited.
 */
export function extensionWithinOnlineLimits(
  b: Pick<ExtendableBooking, "startAt">,
  newEnd: Date,
  now: Date,
): boolean {
  const maxMs = RENTAL_POLICY.maxOnlineRentalDays * DAY_MS;
  if (newEnd.getTime() - b.startAt.getTime() > maxMs) return false;
  if (isNightTime(newEnd)) return false;
  return newEnd.getTime() <= onlineLatestStart(now).getTime() + maxMs;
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

type SeparateExtension = {
  status: string;
  billedSeparately: boolean;
  extraCents: number;
  discountCents?: number;
  previousEndAt: Date;
};

/**
 * The rental as its own invoice bills it: the extensions decided after it was invoiced have
 * their own invoice and payment (billedSeparately), so they are taken off the booking's total,
 * discount and end. `endAt` is null when no extension was billed apart (the booking's end holds).
 */
export function rentalWithoutSeparateExtensions(
  booking: { totalCents: number; discountCents?: number },
  extensions: readonly SeparateExtension[],
) {
  const apart = extensions.filter((e) => e.status === "APPROVED" && e.billedSeparately);
  const sum = (pick: (e: SeparateExtension) => number) =>
    apart.reduce((total, e) => total + pick(e), 0);
  const first = apart.reduce<Date | null>(
    (min, e) => (min === null || e.previousEndAt < min ? e.previousEndAt : min),
    null,
  );
  return {
    totalCents: booking.totalCents - sum((e) => e.extraCents),
    discountCents: (booking.discountCents ?? 0) - sum((e) => e.discountCents ?? 0),
    endAt: first,
  };
}
