// Amendment ("avenant") to an issued rental contract: what the agency changes after the order,
// without rewriting the frozen contract (docs/legal.md section 4). Pure: the staff form, the
// contract page and tests. A change of vehicle before the keys go out is one (`vehicle`, owner
// request, written by changeBookingVehicle), with the price kept or set at the new car's rate. The price
// changes only with new dates or a new daily rate set by the agency before the keys go out
// (`schedule`, D36, written by rescheduleBooking from the dates and the rate typed): otherwise an extension or a discount.

import { z } from "zod";
import { normalizeIdNumber, normalizeLicenseNumber } from "./driver-form";

export type AmendmentContent = {
  /** Driver added to the contract, with the documents checked at the counter. */
  additionalDriver: { name: string; licenseNumber: string; idNumber: string } | null;
  /** New place of pick-up / return (agency address, delivery address…). */
  pickupPlace: string | null;
  returnPlace: string | null;
  /** Any other agreed change, in the parties' words. */
  clause: string | null;
  /** New dates and price (D36); absent from amendments written before. */
  schedule?: {
    startAt: string;
    /** Null: return not known, the reception sets it and the price (SAV, D77). */
    endAt: string | null;
    days: number;
    totalCents: number;
    previousTotalCents: number;
    /** New daily rate agreed with the dates (owner request), the previous one; absent before. */
    dailyRateCents?: number;
    previousDailyRateCents?: number;
  } | null;
  /** Another car before the keys go out (owner request); absent from amendments written before. */
  vehicle?: {
    name: string;
    plate: string;
    previousName: string;
    previousPlate: string;
    dailyRateCents: number;
    totalCents: number;
    previousTotalCents: number;
    depositCents: number;
  } | null;
  /** Driver of the contract corrected before the keys go out (D72); absent before. */
  driver?: (ContractDriver & { previous: ContractDriver; depositCents: number }) | null;
};

/** A driver as an amendment writes them. Birth date: "YYYY-MM-DD". */
export type ContractDriver = {
  name: string;
  birthDate: string | null;
  address: string | null;
  licenseNumber: string | null;
  idNumber: string | null;
};

export type AmendmentFormError =
  "amendmentEmpty" | "driverIncomplete" | "driverLicenseInvalid" | "driverIdInvalid";

const MAX = { short: 120, place: 300, clause: 2000 } as const;

const text = (formData: FormData, name: string, max: number) =>
  String(formData.get(name) ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, max);

/**
 * Reads the staff form. A driver is added only with name, licence and identity numbers (the CGL
 * require the documents of every named driver). At least one change is required.
 */
export function parseAmendmentForm(
  formData: FormData,
): { content: AmendmentContent } | { error: AmendmentFormError } {
  const driver = {
    name: text(formData, "driverName", MAX.short),
    licenseNumber: text(formData, "driverLicenseNumber", MAX.short),
    idNumber: text(formData, "driverIdNumber", MAX.short),
  };
  const filled = Object.values(driver).filter(Boolean).length;
  if (filled > 0 && filled < 3) return { error: "driverIncomplete" };
  // Same formats as the customer's own driver details (lib/driver-form.ts).
  if (filled === 3) {
    const licenseNumber = normalizeLicenseNumber(driver.licenseNumber);
    if (!licenseNumber) return { error: "driverLicenseInvalid" };
    const idNumber = normalizeIdNumber(driver.idNumber);
    if (!idNumber) return { error: "driverIdInvalid" };
    driver.licenseNumber = licenseNumber;
    driver.idNumber = idNumber;
  }
  const content: AmendmentContent = {
    additionalDriver: filled === 3 ? driver : null,
    pickupPlace: text(formData, "pickupPlace", MAX.place) || null,
    returnPlace: text(formData, "returnPlace", MAX.place) || null,
    // Line breaks kept in a clause: it may be a short list.
    clause:
      String(formData.get("clause") ?? "")
        .replace(/\r\n?/g, "\n")
        .trim()
        .slice(0, MAX.clause) || null,
  };
  const empty =
    !content.additionalDriver && !content.pickupPlace && !content.returnPlace && !content.clause;
  return empty ? { error: "amendmentEmpty" } : { content };
}

const driverSchema = z.object({
  name: z.string(),
  birthDate: z.string().nullable(),
  address: z.string().nullable(),
  licenseNumber: z.string().nullable(),
  idNumber: z.string().nullable(),
});

const contentSchema = z.object({
  additionalDriver: z
    .object({ name: z.string(), licenseNumber: z.string(), idNumber: z.string() })
    .nullable(),
  pickupPlace: z.string().nullable(),
  returnPlace: z.string().nullable(),
  clause: z.string().nullable(),
  schedule: z
    .object({
      startAt: z.string(),
      endAt: z.string().nullable(),
      days: z.number(),
      totalCents: z.number(),
      previousTotalCents: z.number(),
      dailyRateCents: z.number().optional(),
      previousDailyRateCents: z.number().optional(),
    })
    .nullable()
    .optional(),
  vehicle: z
    .object({
      name: z.string(),
      plate: z.string(),
      previousName: z.string(),
      previousPlate: z.string(),
      dailyRateCents: z.number(),
      totalCents: z.number(),
      previousTotalCents: z.number(),
      depositCents: z.number(),
    })
    .nullable()
    .optional(),
  driver: driverSchema
    .extend({ previous: driverSchema, depositCents: z.number() })
    .nullable()
    .optional(),
});

/** ContractAmendment.content back from the database; null if unreadable. */
export function parseAmendmentContent(json: unknown): AmendmentContent | null {
  const parsed = contentSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
