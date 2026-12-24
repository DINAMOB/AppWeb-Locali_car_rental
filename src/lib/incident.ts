// Rental incidents (D63): accident, breakdown, theft or vandalism, declared by staff on a booking
// and followed until closed. Pure: the form, the server and the tests.

import { z } from "zod";
import { agencyDateTime } from "./rental-search";

/** Mirrors the Prisma enum IncidentKind. THEFT covers vandalism too. */
export const INCIDENT_KINDS = ["ACCIDENT", "BREAKDOWN", "THEFT"] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];

/** Mirrors the Prisma enum IncidentStatus, in the order an incident goes through them. */
export const INCIDENT_STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_TEXT_MAX = 2000;
export const INCIDENT_FIELD_MAX = 300;

export type IncidentInput = {
  kind: IncidentKind;
  occurredAt: Date;
  place: string | null;
  description: string;
  thirdParty: string | null;
  policeReport: string | null;
  towed: boolean;
  /** Take the car out of service now (state "Out of order", D49). */
  holdVehicle: boolean;
};

export type IncidentFormError = "invalidForm" | "invalidDate" | "descriptionRequired";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

/**
 * The declaration form. Date and time are typed at the agency's time (La Réunion), never in the
 * future (one minute of leeway). Fields that do not fit the kind are dropped.
 */
export function parseIncidentForm(
  formData: FormData,
  now: Date,
): { ok: true; value: IncidentInput } | { ok: false; error: IncidentFormError } {
  const text = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : "";
  };
  const kind = z.enum(INCIDENT_KINDS).safeParse(text("kind"));
  if (!kind.success) return { ok: false, error: "invalidForm" };
  const occurredAt = agencyDateTime(text("date"), text("time"));
  if (!occurredAt || occurredAt.getTime() > now.getTime() + 60_000) {
    return { ok: false, error: "invalidDate" };
  }
  const description = text("description").trim().slice(0, INCIDENT_TEXT_MAX);
  if (!description) return { ok: false, error: "descriptionRequired" };
  const place = optional(INCIDENT_FIELD_MAX).safeParse(text("place"));
  const thirdParty = optional(INCIDENT_FIELD_MAX).safeParse(text("thirdParty"));
  const policeReport = optional(INCIDENT_FIELD_MAX).safeParse(text("policeReport"));
  if (!place.success || !thirdParty.success || !policeReport.success) {
    return { ok: false, error: "invalidForm" };
  }
  return {
    ok: true,
    value: {
      kind: kind.data,
      occurredAt,
      place: place.data,
      description,
      thirdParty: kind.data === "ACCIDENT" ? thirdParty.data : null,
      policeReport: kind.data === "THEFT" ? policeReport.data : null,
      towed: kind.data === "BREAKDOWN" && formData.get("towed") === "on",
      holdVehicle: formData.get("holdVehicle") === "on",
    },
  };
}

/** Where an incident may go from `from`: forward only, and back from closed if reopened. */
export function incidentNextStatuses(from: IncidentStatus): IncidentStatus[] {
  if (from === "OPEN") return ["IN_PROGRESS", "CLOSED"];
  if (from === "IN_PROGRESS") return ["CLOSED"];
  return ["IN_PROGRESS"];
}
