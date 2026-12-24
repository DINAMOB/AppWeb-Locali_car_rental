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

/**
 * Form field of the partner's repair-order number (OR), read like the order number (readOrderNumber,
 * findOrderDetails):
 * with the number and the plate, needed to confirm the booking (D40).
 */
export const REPAIR_ORDER_FIELD = "partnerRepairOrder";

/** Field of the order form photo, kept with the booking as a one-page PDF (SERVICE_ORDER, D40). */
export const ORDER_SCAN_FIELD = "orderScan";

/** Form field of the plate of the customer's own car, in repair at the partner (D40). */
export const PLATE_FIELD = "partnerVehiclePlate";

/**
 * A plate as typed or read: upper case, spaces and dashes tidied. Current plates (AB-123-CD) get
 * their dashes back; an older one (123 ABC 974) keeps its spaces. Else null.
 */
export function readPlate(raw: string | undefined): string | null {
  const value = (raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  const compact = value.replace(/ /g, "");
  const siv = /^([A-Z]{2})(\d{3})([A-Z]{2})$/.exec(compact);
  if (siv) return `${siv[1]}-${siv[2]}-${siv[3]}`;
  return compact.length >= 4 && compact.length <= 12 && /\d/.test(compact) ? value : null;
}

/** Labels of the order number ("Bon de commande", "BC", "Dossier") and of the repair order ("OR"). */
const ORDER_LABEL = String.raw`(?:COMMANDE|\bB\.?C\b\.?|DOSSIER)`;
const REPAIR_ORDER_LABEL = String.raw`(?:ORDRE(?: DE)? R[EÉ]PARATION|\bO\.?R\b\.?)`;

/** The number written after one of these labels: "N° de commande : 123456", "OR n° 45-7788". */
function numberAfter(upper: string, label: string, plate: string | null): string | null {
  const found = new RegExp(
    `${label}[^A-Z0-9\\n]{0,12}(?:N[°O]?\\.?\\s*)?[:#]?\\s*([A-Z0-9][A-Z0-9/-]{3,})`,
  ).exec(upper);
  const candidate = found?.[1]?.replace(/[-/]+$/, "");
  return candidate && /\d/.test(candidate) && readPlate(candidate) !== plate
    ? readOrderNumber(candidate)
    : null;
}

/** Characters the text recognition takes for a digit: O for 0, I or L for 1, S for 5, B for 8. */
const DIGITISH = "[0-9OQDIL|SB]";
const asDigits = (s: string) =>
  s.replace(/[OQD]/g, "0").replace(/[IL|]/g, "1").replace(/S/g, "5").replace(/B/g, "8");

/**
 * The Citroën subcontracting order form (CFAO, owner request 2026-12-24): "Numéro de sous
 * traitance" CAP + 5 digits, "N° d'OR" OR + 6 digits followed by the plate of the customer's car
 * ("OR352660 - HL-598-RV"). Read by their shape, wherever the labels landed in the text.
 */
const CAP_NUMBER = new RegExp(String.raw`\bC[A4]P ?(${DIGITISH}{5})(?![0-9A-Z])`);
const OR_NUMBER = new RegExp(String.raw`\b[O0]R ?(${DIGITISH}{6})(?![0-9A-Z])`);
const PLATE_AFTER_OR = /^\s*[-–—:]?\s*([A-Z]{2})[ -]?(\d{3})[ -]?([A-Z]{2})\b/;

/**
 * Order number, plate and repair-order number found in the text read from a photo of the partner's
 * order form (OCR, in the browser). A guess for staff to check, never saved without them: any may
 * be null. The CFAO shapes (CAP00000, OR000000 - plate) first, then the numbers after their labels.
 */
export function findOrderDetails(text: string): {
  orderNumber: string | null;
  plate: string | null;
  repairOrder: string | null;
} {
  const upper = text.toUpperCase();
  const cap = CAP_NUMBER.exec(upper);
  const or = OR_NUMBER.exec(upper);
  const besideOr = or && PLATE_AFTER_OR.exec(upper.slice(or.index + or[0].length));
  const siv = /\b([A-Z]{2})[ -]?(\d{3})[ -]?([A-Z]{2})\b/.exec(upper);
  const old = /\b(\d{1,4}) ?([A-Z]{2,3}) ?(97[1-6]|\d{2})\b/.exec(upper);
  const plate = besideOr
    ? readPlate(besideOr.slice(1).join(""))
    : siv
      ? readPlate(siv[0])
      : old
        ? readPlate(old[0])
        : null;
  return {
    orderNumber: cap ? `CAP${asDigits(cap[1]!)}` : numberAfter(upper, ORDER_LABEL, plate),
    plate,
    repairOrder: or ? `OR${asDigits(or[1]!)}` : numberAfter(upper, REPAIR_ORDER_LABEL, plate),
  };
}
