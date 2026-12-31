// Outcome of the back office actions (confirm a booking, verify a licence, change a role…),
// and the reasons staff pick when refusing or cancelling. Error values and reason keys are
// translation keys (messages/*.json, Admin.errors and Reasons).

import { z } from "zod";
import type { BookingStatusError } from "./booking-status";
import type { ExtensionError } from "./extension";

export type AdminActionError =
  | "invalidForm"
  | BookingStatusError
  | "notPending"
  | "self"
  | "unknownUser"
  | "owner"
  | "developer"
  | "unverifiedStaff"
  | "emailTaken"
  | "activeBooking"
  | "admin"
  | "verified"
  | "notVerified"
  | "deletionEmailFailed"
  | "unknownVehicle"
  | "hasBookings"
  | "hasHistory"
  | "hasDiscounts"
  | "openBookings"
  | "upcomingAppointments"
  | "noteRequired"
  | "invalidDate"
  | "forbidden"
  | "descriptionRequired"
  | "paymentNotDue"
  | "balanceChanged"
  | "depositNotHeld"
  | "depositUnavailable"
  | "depositVehicleOut"
  | "invalidAmount"
  | "chargeNotAllowed"
  | "chargeExists"
  | "nameTaken"
  | "roleInUse"
  | "unknownRole"
  | "invalidEmail"
  | "invalidCopies"
  | "calendarOff"
  | "calendarForbidden"
  | "calendarFailed"
  | "noEmail"
  | "nothingToSend"
  | "driverDetailsMissing"
  | "driverLicenseExpired"
  | ExtensionError;

/** Outcome of a form that stays on the page: an error, or done (shown as a confirmation). */
export type AdminFormState = { error?: AdminActionError; done?: boolean };

export type AdminActionState = { error?: AdminActionError };

/** Why staff cancels a booking. Sent to the customer, kept on the booking. */
export const CANCEL_REASONS = [
  "customerRequest",
  "paymentMissing",
  "notConfirmed",
  "lapsed",
  "notApproved",
  "noShow",
  "vehicleUnavailable",
  "licenseInvalid",
  "other",
] as const;

/** Why staff refuses a driving licence. Sent to the customer only (the number is erased). */
export const LICENSE_REJECT_REASONS = [
  "unreadable",
  "expired",
  "wrongCategory",
  "tooRecent",
  "nameMismatch",
  "other",
] as const;

/** Longest staff note: it ends up in an email, keep it to a few sentences. */
export const MAX_NOTE_LENGTH = 500;

/**
 * Reason picked in a list plus an optional note, required with "other" so the customer is
 * never told "other" alone.
 */
export function parseReason<const R extends readonly string[]>(
  formData: FormData,
  reasons: R,
): { ok: true; reason: R[number]; note: string | null } | { ok: false; error: AdminActionError } {
  const parsed = z
    .object({
      reason: z.enum(reasons as unknown as [string, ...string[]]),
      note: z.string().trim().max(MAX_NOTE_LENGTH),
    })
    .safeParse({ reason: formData.get("reason"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { ok: false, error: "invalidForm" };
  const { reason, note } = parsed.data;
  if (reason === "other" && !note) return { ok: false, error: "noteRequired" };
  return { ok: true, reason: reason as R[number], note: note || null };
}
