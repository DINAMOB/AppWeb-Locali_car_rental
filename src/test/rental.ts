// A rental from the order to the return, for the database tests: what the pages would send.
import type { InspectionInput } from "@/lib/fleet-care";
import { agencyParts } from "@/lib/extension";
import { prisma } from "@/lib/prisma";
import { TERMS, TERMS_FIELD } from "@/lib/terms";
import type { Role } from "@/generated/prisma/client";
import { makeCustomer, type makeVehicle, summaryTotal } from "./db";

export type Car = Awaited<ReturnType<typeof makeVehicle>>;
export type Staff = { id: string; name: string };

export const terms = () => ({ termsVersion: TERMS.version, termsAcceptedAt: new Date() });

/** An inspection where all is well; `over` changes what the test is about. */
export const report = (over: Partial<InspectionInput> = {}): InspectionInput => ({
  mileageKm: 10_000,
  fuelEighths: 8,
  licenseChecked: true,
  pickupMileageWrong: false,
  repriceEarly: false,
  afterReturn: null,
  ...over,
});

export const makeStaff = (role: Role = "ADMIN") =>
  prisma.user.create({
    data: { name: `Staff ${role}`, email: `${role.toLowerCase()}@agency.test`, role },
    select: { id: true, name: true },
  });

/** A customer whose licence the agency has already checked. */
export async function makeVerifiedCustomer() {
  const { id } = await makeCustomer();
  return prisma.user.update({ where: { id }, data: { licenseVerifiedAt: new Date() } });
}

export const byCard = (staff: Staff) => ({
  method: "CARD" as const,
  recordedById: staff.id,
  recordedByName: staff.name,
});

export function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** The two dates of a form, at the agency's time. */
export function datesForm(start: Date, end: Date, more: Record<string, string> = {}): FormData {
  const [from, to] = [agencyParts(start), agencyParts(end)];
  return form({
    startDate: from.date,
    startTime: from.time,
    endDate: to.date,
    endTime: to.time,
    ...more,
  });
}

/** What the customer's order form posts. */
export function orderForm(car: Car, start: Date, end: Date, more: Record<string, string> = {}) {
  const [from, to] = [agencyParts(start), agencyParts(end)];
  return form({
    start: from.date,
    startTime: from.time,
    end: to.date,
    endTime: to.time,
    [TERMS_FIELD]: TERMS.version,
    expectedTotalCents: String(summaryTotal(car, { start, end })),
    ...more,
  });
}

/** What the customer's extension form posts. */
export function extensionForm(end: Date): FormData {
  const to = agencyParts(end);
  return form({ end: to.date, endTime: to.time });
}

/** A driver of 45 who has held a licence for 25 years. */
export const driverDetails = {
  phone: "+262692112233",
  birthDate: new Date("1980-01-01T00:00:00Z"),
  addressLine: "2 rue du Visiteur",
  postalCode: "97410",
  city: "Saint-Pierre",
  country: "FR",
  licenseNumber: "VISITOR1" as string | null,
  idDocumentNumber: null,
  licenseIssuedOn: new Date("2000-01-01T00:00:00Z"),
  licenseExpiresOn: null,
};

/** An order made without an account (createGuestBooking). */
export const guestOrder = (car: Car, email: string, period: { start: Date; end: Date }) => ({
  name: "Marie Visiteur",
  email,
  createAccount: false,
  driver: driverDetails,
  vehicleId: car.id,
  period,
  expectedTotalCents: summaryTotal(car, period),
  terms: terms(),
});

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs two requests at once, the second a little later each time. Any exception fails the test. */
export const together = <A, B>(
  first: () => Promise<A>,
  second: () => Promise<B>,
  delayMs: number,
) => Promise.all([first(), wait(delayMs).then(second)]);
