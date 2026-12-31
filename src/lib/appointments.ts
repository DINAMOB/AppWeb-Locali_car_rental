// Vehicle appointments (technical inspection, insurance, garage…) and the month calendar of
// one vehicle. Pure: Server Actions, pages and tests. Error values are translation keys
// (messages/*.json, Appointments.errors).

import { z } from "zod";
import { OPEN_END } from "./open-end";
import { agencyDateTime } from "./rental-search";

export const APPOINTMENT_KINDS = [
  "TECHNICAL_INSPECTION",
  "INSURANCE",
  "SERVICE",
  "REPAIR",
  "UNAVAILABLE",
  "OTHER",
] as const;
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];

export type AppointmentError = "invalidForm" | "invalidDates" | "bookingConflict";

export type AppointmentInput = {
  kind: AppointmentKind;
  startAt: Date;
  /** OPEN_END when the end is not known (D73). */
  endAt: Date;
  notes: string | null;
};

const field = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
};

/** Dates and times typed in agency time (La Réunion, UTC+4). */
export function parseAppointmentForm(
  formData: FormData,
): { ok: true; value: AppointmentInput } | { ok: false; error: AppointmentError } {
  const base = z
    .object({ kind: z.enum(APPOINTMENT_KINDS), notes: z.string().max(500) })
    .safeParse({ kind: field(formData, "kind"), notes: field(formData, "notes") });
  if (!base.success) return { ok: false, error: "invalidForm" };
  const startAt = agencyDateTime(field(formData, "startDate"), field(formData, "startTime"));
  const endAt =
    field(formData, "openEnd") === "on"
      ? OPEN_END
      : agencyDateTime(field(formData, "endDate"), field(formData, "endTime"));
  if (!startAt || !endAt || endAt <= startAt) return { ok: false, error: "invalidDates" };
  return {
    ok: true,
    value: { kind: base.data.kind, startAt, endAt, notes: base.data.notes || null },
  };
}

// --- Month calendar ----------------------------------------------------------------------

const DAY_MS = 86_400_000;
const AGENCY_OFFSET_MS = 4 * 3_600_000;

/** "2026-11" of an instant, in agency time. */
export const agencyMonth = (instant: Date) =>
  new Date(instant.getTime() + AGENCY_OFFSET_MS).toISOString().slice(0, 7);

/** "2026-11" from the URL, or null. */
export const parseMonth = (v: unknown) =>
  typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null;

/** "2026-11" ± n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * Weeks (Monday first) covering a month, each day as YYYY-MM-DD with its agency-time span
 * [start, end), and whether it belongs to the month (the rest pads the first/last week).
 */
export function monthGrid(month: string) {
  const [y, m] = month.split("-").map(Number);
  const first = Date.UTC(y, m - 1, 1);
  const lead = (new Date(first).getUTCDay() + 6) % 7; // days before the 1st, Monday = 0
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Math.ceil((lead + daysInMonth) / 7) * 7;
  const days = Array.from({ length: cells }, (_, i) => {
    const utcMidnight = first + (i - lead) * DAY_MS;
    const day = new Date(utcMidnight).toISOString().slice(0, 10);
    const start = new Date(utcMidnight - AGENCY_OFFSET_MS); // 00:00 agency time
    return { day, start, end: new Date(start.getTime() + DAY_MS), inMonth: day.startsWith(month) };
  });
  const weeks = Array.from({ length: cells / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7));
  return { weeks, from: days[0].start, to: days[days.length - 1].end };
}

/** Whether [startAt, endAt) touches the day [start, end). A period ending at 00:00 does not. */
export const coversDay = (
  period: { startAt: Date; endAt: Date },
  day: { start: Date; end: Date },
) => period.startAt < day.end && period.endAt > day.start;
