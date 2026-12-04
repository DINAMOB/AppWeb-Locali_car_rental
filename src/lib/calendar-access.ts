import { z } from "zod";

// Form values of the calendar access page (D42). Pure: tested without Google.

export const CALENDAR_ROLES = ["reader", "writer"] as const;
export type CalendarRoleValue = (typeof CALENDAR_ROLES)[number];

/** A Google account's address, trimmed and lower-cased; null if it is not an email. */
export function readCalendarEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && z.email().safeParse(email).success ? email : null;
}

/** "reader" (sees the events) unless "writer" (may add their own) is asked for. */
export function readCalendarRole(value: unknown): CalendarRoleValue {
  return value === "writer" ? "writer" : "reader";
}
