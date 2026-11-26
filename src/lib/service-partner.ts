import { z } from "zod";
import { MAX_DAILY_RATE_CENTS } from "./agency-rate";
import { parseEurosToCents } from "./fleet-care";

// The after-sales partner (SAV Citroën, D34): the dealer sends its customers, Locali lends a
// courtesy car, the partner pays at a fixed daily rate. Pure: form, page and tests.

/** URL flag of /admin/bookings/new: the booking is a courtesy car billed to the partner. */
export const PARTNER_PARAM = "sav";
/** Form field of the partner's purchase-order / repair-order number. */
export const ORDER_NUMBER_FIELD = "serviceOrderNumber";
export const MAX_ORDER_NUMBER_LENGTH = 40;

export type ServicePartnerInput = {
  companyName: string;
  address: string | null;
  vatNumber: string | null;
  billingEmail: string;
  dailyRateCents: number;
};

export type ServicePartnerError = "invalidName" | "invalidEmail" | "invalidRate";

const text = (v: FormDataEntryValue | null, max: number) =>
  String(v ?? "")
    .trim()
    .slice(0, max);

export function parseServicePartnerForm(
  formData: FormData,
): { ok: true; value: ServicePartnerInput } | { ok: false; error: ServicePartnerError } {
  const companyName = text(formData.get("companyName"), 120);
  if (companyName.length < 2) return { ok: false, error: "invalidName" };
  const email = z.email().safeParse(text(formData.get("billingEmail"), 200).toLowerCase());
  if (!email.success) return { ok: false, error: "invalidEmail" };
  const cents = parseEurosToCents(text(formData.get("dailyRate"), 20));
  if (cents === null || cents === 0 || cents > MAX_DAILY_RATE_CENTS) {
    return { ok: false, error: "invalidRate" };
  }
  return {
    ok: true,
    value: {
      companyName,
      address: text(formData.get("address"), 300) || null,
      vatNumber: text(formData.get("vatNumber"), 40) || null,
      billingEmail: email.data,
      dailyRateCents: cents,
    },
  };
}

/** The partner's order number as typed: trimmed, 1 to 40 characters, else null. */
export function readOrderNumber(raw: string | undefined): string | null {
  const value = raw?.trim() ?? "";
  return value.length > 0 && value.length <= MAX_ORDER_NUMBER_LENGTH ? value : null;
}
