// Who may drive: rules of RENTAL_POLICY applied to the customer's driver details.
// Pure: used by the driver details form, the booking Server Action and tests.
// Error values are translation keys (messages/*.json, Driver.errors).

import { RENTAL_POLICY } from "./rental-policy";

export type DriverError = "profileIncomplete" | "tooYoung" | "licenseTooRecent" | "licenseExpired";

/** Customer fields the rules need. Dates are calendar days (@db.Date: midnight UTC). */
export type DriverProfile = {
  name: string;
  phone: string | null;
  birthDate: Date | null;
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
  country: string | null;
  licenseNumber: string | null;
  /** Identity card or passport (CGL art. 1). */
  idDocumentNumber: string | null;
  licenseIssuedOn: Date | null;
  licenseExpiresOn: Date | null;
};

/** Calendar day at the agency (UTC+4, no daylight saving) of an instant, as YYYY-MM-DD. */
export function agencyDay(instant: Date): string {
  return new Date(instant.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
}

/** A @db.Date value (midnight UTC) as YYYY-MM-DD. */
export const calendarDay = (date: Date) => date.toISOString().slice(0, 10);

/** "YYYY-MM-DD" from a date input to a @db.Date value; null for anything else. */
export function parseCalendarDay(input: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) return null;
  const date = new Date(`${input}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || calendarDay(date) !== input ? null : date;
}

/** Whole years from `from` to `to`, both YYYY-MM-DD (birthday rule: 29 Feb counts on 1 Mar). */
export function fullYears(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0);
}

/** Groups of driver details, as the customer sees them on the form. */
export const PROFILE_PARTS = ["phone", "birthDate", "address", "license", "idDocument"] as const;
export type ProfilePart = (typeof PROFILE_PARTS)[number];

/** Which parts are still empty, so the booking page can say exactly what to fill in. */
export function missingProfileParts(p: DriverProfile): ProfilePart[] {
  const empty: Record<ProfilePart, boolean> = {
    phone: !p.phone,
    birthDate: !p.birthDate,
    address: !p.addressLine || !p.postalCode || !p.city || !p.country,
    license: !p.licenseNumber || !p.licenseIssuedOn,
    idDocument: !p.idDocumentNumber,
  };
  return PROFILE_PARTS.filter((part) => empty[part]);
}

/** Everything needed to rent and to designate the driver (ANTAI) is filled in. */
export function isProfileComplete(p: DriverProfile): boolean {
  return Boolean(
    p.phone &&
    p.birthDate &&
    p.addressLine &&
    p.postalCode &&
    p.city &&
    p.country &&
    p.licenseNumber &&
    p.idDocumentNumber &&
    p.licenseIssuedOn,
  );
}

type YoungDriverVehicle = { youngDriverDepositCents: number | null };

/** Age and years of licence asked for on this car: lower when it takes young drivers. */
export const driverLimits = (vehicle: YoungDriverVehicle) =>
  vehicle.youngDriverDepositCents === null
    ? { age: RENTAL_POLICY.minDriverAge, years: RENTAL_POLICY.minLicenseYears }
    : { age: RENTAL_POLICY.youngDriverMinAge, years: RENTAL_POLICY.youngDriverMinLicenseYears };

/** Younger than the normal age, or licence more recent than the normal seniority. */
export function isYoungDriver(p: DriverProfile, start: Date): boolean {
  if (!p.birthDate || !p.licenseIssuedOn) return false;
  const first = agencyDay(start);
  return (
    fullYears(calendarDay(p.birthDate), first) < RENTAL_POLICY.minDriverAge ||
    fullYears(calendarDay(p.licenseIssuedOn), first) < RENTAL_POLICY.minLicenseYears
  );
}

/** The deposit this driver pays on this car. */
export const driverDepositCents = (
  vehicle: YoungDriverVehicle & { depositCents: number },
  p: DriverProfile,
  start: Date,
) =>
  isYoungDriver(p, start) && vehicle.youngDriverDepositCents !== null
    ? vehicle.youngDriverDepositCents
    : vehicle.depositCents;

/**
 * Whether this customer may drive for a rental from `start` to `end`: complete details, old
 * enough and licence held long enough on the first day, licence still valid on the last day.
 * Staff still checks the original licence at handover (docs/legal.md section 5).
 */
export function checkDriverEligibility(
  p: DriverProfile,
  rental: { start: Date; end: Date },
  vehicle: YoungDriverVehicle,
): DriverError | null {
  if (!isProfileComplete(p)) return "profileIncomplete";
  const first = agencyDay(rental.start);
  const limits = driverLimits(vehicle);
  if (fullYears(calendarDay(p.birthDate!), first) < limits.age) return "tooYoung";
  if (fullYears(calendarDay(p.licenseIssuedOn!), first) < limits.years) {
    return "licenseTooRecent";
  }
  if (p.licenseExpiresOn && calendarDay(p.licenseExpiresOn) < agencyDay(rental.end)) {
    return "licenseExpired";
  }
  return null;
}

/** One-line postal address, as copied on the booking (Booking.driverAddress). */
export const formatAddress = (p: DriverProfile) =>
  [p.addressLine, [p.postalCode, p.city].filter(Boolean).join(" "), p.country]
    .filter(Boolean)
    .join(", ");
