// Driver details form of the customer account. Pure: usable in Server Actions and tests.
// Error values are translation keys (messages/*.json, Driver.errors).
// Who may drive (age, licence held long enough) is decided later by checkDriverEligibility:
// here we only refuse values that cannot be true.

import { z } from "zod";
import { calendarDay, fullYears, parseCalendarDay } from "./driver";

export type DriverFormError =
  | "invalidPhone"
  | "invalidBirthDate"
  | "invalidAddress"
  | "invalidPostalCode"
  | "invalidCity"
  | "invalidCountry"
  | "invalidLicenseNumber"
  | "invalidIdNumber"
  | "invalidIssueDate"
  | "invalidExpiryDate";

/** The field behind each error, to bring it back in red (lib/form-errors.ts). */
export const DRIVER_ERROR_FIELDS: Record<DriverFormError, string> = {
  invalidPhone: "phone",
  invalidBirthDate: "birthDate",
  invalidAddress: "addressLine",
  invalidPostalCode: "postalCode",
  invalidCity: "city",
  invalidCountry: "country",
  invalidLicenseNumber: "licenseNumber",
  invalidIdNumber: "idDocumentNumber",
  invalidIssueDate: "licenseIssuedOn",
  invalidExpiryDate: "licenseExpiresOn",
};

export type DriverInput = {
  phone: string;
  birthDate: Date;
  addressLine: string;
  postalCode: string;
  city: string;
  country: string;
  /** Optional: read off the originals at the counter when left empty. */
  licenseNumber: string | null;
  idDocumentNumber: string | null;
  licenseIssuedOn: Date;
  /** Null for licences without expiry (French pink licences issued before 2013). */
  licenseExpiresOn: Date | null;
};

/** Ages outside this range are typos (wrong year), not customers. */
const MIN_AGE = 16;
const MAX_AGE = 110;
/** Youngest age at which a car licence can be issued (AAC, supervised driving). */
const MIN_LICENSE_AGE = 16;

/** Loose on purpose: "+262 692 12 34 56", "0692.12.34.56", "06-92-12-34-56". */
const PHONE = /^\+?[\d\s.-]+$/;

/** At least 6 and at most 20 digits, in any of the notations above. */
export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "").length;
  return PHONE.test(phone) && digits >= 6 && digits <= 20;
}

/** Browser-side hint of PHONE, for the `pattern` attribute (the server decides). */
export const PHONE_PATTERN = String.raw`\s*\+?[0-9 .\-]{6,30}`;

/** France, Réunion or the other overseas departments: postcodes of five digits. */
const FRANCE = /^(france|fr|la r[ée]union|r[ée]union|guadeloupe|martinique|guyane|mayotte)$/i;

/** "974 00" -> "97400" in France; elsewhere any short code ("SW1A 1AA") as typed. */
export function normalizePostalCode(postalCode: string, country: string): string | null {
  const value = postalCode.trim().replace(/\s+/g, " ");
  if (!value || value.length > 12) return null;
  if (!FRANCE.test(country.trim())) return value;
  const compact = value.replace(/\s/g, "");
  return /^\d{5}$/.test(compact) ? compact : null;
}

/** Browser-side hint of a licence or identity number, for `pattern` (the server decides). */
export const DOCUMENT_NUMBER_PATTERN = String.raw`[A-Za-z0-9 \-]{5,30}`;

/** "ab 12 34 56 c" -> "AB123456C": letters and digits only, as printed on the licence. */
export function normalizeLicenseNumber(input: string): string | null {
  const compact = input.toUpperCase().replace(/\s/g, "");
  return /^[A-Z0-9]{6,20}$/.test(compact) ? compact : null;
}

/** Identity card or passport number: letters and digits only, as printed ("12AB34567"). */
export function normalizeIdNumber(input: string): string | null {
  const compact = input.toUpperCase().replace(/[\s-]/g, "");
  return /^[A-Z0-9]{5,20}$/.test(compact) ? compact : null;
}

const field = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
};

const text = (max: number) => z.string().trim().min(1).max(max);

type Parsed<T> = { ok: true; value: T } | { ok: false; error: DriverFormError };

export type LicenseInput = Pick<
  DriverInput,
  "licenseNumber" | "licenseIssuedOn" | "licenseExpiresOn"
>;
export type IdentityInput = Omit<DriverInput, keyof LicenseInput>;

/**
 * Contact details, birth date and identity number (first step of an agency booking).
 * `today` is the agency calendar day (agencyDay(new Date())), as YYYY-MM-DD.
 */
export function parseIdentityForm(formData: FormData, today: string): Parsed<IdentityInput> {
  const phone = field(formData, "phone").trim().replace(/\s+/g, " ");
  if (!isValidPhone(phone)) return { ok: false, error: "invalidPhone" };

  const birthDate = parseCalendarDay(field(formData, "birthDate"));
  if (!birthDate) return { ok: false, error: "invalidBirthDate" };
  const birth = calendarDay(birthDate);
  const age = fullYears(birth, today);
  if (birth >= today || age < MIN_AGE || age > MAX_AGE) {
    return { ok: false, error: "invalidBirthDate" };
  }

  const addressLine = text(200).safeParse(field(formData, "addressLine"));
  if (!addressLine.success) return { ok: false, error: "invalidAddress" };
  const city = text(100).safeParse(field(formData, "city"));
  if (!city.success) return { ok: false, error: "invalidCity" };
  // Absent field (older form, script): the agency's customers mostly live in France.
  const country = text(60).safeParse(
    formData.get("country") === null ? "France" : field(formData, "country"),
  );
  if (!country.success) return { ok: false, error: "invalidCountry" };
  const postalCode = normalizePostalCode(field(formData, "postalCode"), country.data);
  if (!postalCode) return { ok: false, error: "invalidPostalCode" };

  // Empty = given at the counter; typed = must look like a real number.
  const idRaw = field(formData, "idDocumentNumber").trim();
  const idDocumentNumber = idRaw ? normalizeIdNumber(idRaw) : null;
  if (idRaw && !idDocumentNumber) return { ok: false, error: "invalidIdNumber" };

  return {
    ok: true,
    value: {
      phone,
      birthDate,
      addressLine: addressLine.data,
      postalCode,
      city: city.data,
      country: country.data,
      idDocumentNumber,
    },
  };
}

/** The licence alone (second step of an agency booking), of a driver born on `birthDate`. */
export function parseLicenseForm(
  formData: FormData,
  birthDate: Date,
  today: string,
): Parsed<LicenseInput> {
  const licenseRaw = field(formData, "licenseNumber").trim();
  const licenseNumber = licenseRaw ? normalizeLicenseNumber(licenseRaw) : null;
  if (licenseRaw && !licenseNumber) return { ok: false, error: "invalidLicenseNumber" };

  const licenseIssuedOn = parseCalendarDay(field(formData, "licenseIssuedOn"));
  if (!licenseIssuedOn) return { ok: false, error: "invalidIssueDate" };
  const issued = calendarDay(licenseIssuedOn);
  if (issued > today || fullYears(calendarDay(birthDate), issued) < MIN_LICENSE_AGE) {
    return { ok: false, error: "invalidIssueDate" };
  }

  const expiryRaw = field(formData, "licenseExpiresOn").trim();
  const licenseExpiresOn = expiryRaw ? parseCalendarDay(expiryRaw) : null;
  if (expiryRaw && (!licenseExpiresOn || calendarDay(licenseExpiresOn) <= issued)) {
    return { ok: false, error: "invalidExpiryDate" };
  }
  return { ok: true, value: { licenseNumber, licenseIssuedOn, licenseExpiresOn } };
}

/** Both at once: the customer's own form, a booking without an account. */
export function parseDriverForm(formData: FormData, today: string): Parsed<DriverInput> {
  const identity = parseIdentityForm(formData, today);
  if (!identity.ok) return identity;
  const license = parseLicenseForm(formData, identity.value.birthDate, today);
  if (!license.ok) return license;
  return { ok: true, value: { ...identity.value, ...license.value } };
}
