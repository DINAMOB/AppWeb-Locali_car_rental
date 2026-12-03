import { describe, expect, it } from "vitest";
import {
  agencyDay,
  checkDriverEligibility as eligibility,
  driverDepositCents,
  isProfileComplete,
  isYoungDriver,
  fullYears,
  missingProfileParts,
  parseCalendarDay,
  type DriverProfile,
} from "./driver";

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const driver: DriverProfile = {
  name: "Camille Test",
  phone: "+262 692 00 00 00",
  birthDate: day("1990-05-10"),
  addressLine: "1 rue de Paris",
  postalCode: "97400",
  city: "Saint-Denis",
  country: "France",
  licenseNumber: "123456789012",
  idDocumentNumber: "X4RTBPFW4",
  licenseIssuedOn: day("2015-01-01"),
  licenseExpiresOn: day("2030-01-01"),
};
// 09:00 Réunion time = 05:00 UTC.
const rental = (start: string, end: string) => ({
  start: new Date(`${start}T05:00:00Z`),
  end: new Date(`${end}T05:00:00Z`),
});

const NORMAL_CAR = { youngDriverDepositCents: null };
const checkDriverEligibility = (p: DriverProfile, r: { start: Date; end: Date }) =>
  eligibility(p, r, NORMAL_CAR);

describe("calendar helpers", () => {
  it("reads only real YYYY-MM-DD days", () => {
    expect(parseCalendarDay("2026-02-28")).toEqual(day("2026-02-28"));
    expect(parseCalendarDay("2026-02-30")).toBeNull();
    expect(parseCalendarDay("28/02/2026")).toBeNull();
  });
  it("counts whole years, birthday included", () => {
    expect(fullYears("2004-11-01", "2026-10-31")).toBe(21);
    expect(fullYears("2004-11-01", "2026-11-01")).toBe(22);
  });
  it("takes the agency day, not the UTC day", () => {
    expect(agencyDay(new Date("2026-10-31T20:30:00Z"))).toBe("2026-11-01");
  });
});

describe("checkDriverEligibility", () => {
  it("accepts a complete, experienced driver", () => {
    expect(checkDriverEligibility(driver, rental("2026-12-01", "2026-12-05"))).toBeNull();
  });
  it("needs every detail, old licences may have no expiry", () => {
    expect(
      checkDriverEligibility({ ...driver, city: null }, rental("2026-12-01", "2026-12-05")),
    ).toBe("profileIncomplete");
    expect(
      checkDriverEligibility(
        { ...driver, licenseExpiresOn: null },
        rental("2026-12-01", "2026-12-05"),
      ),
    ).toBeNull();
  });
  it("checks age and licence seniority on the first day", () => {
    const young = { ...driver, birthDate: day("2004-12-02") };
    expect(checkDriverEligibility(young, rental("2026-12-01", "2026-12-05"))).toBe("tooYoung");
    expect(checkDriverEligibility(young, rental("2026-12-02", "2026-12-05"))).toBeNull();
    const recent = { ...driver, licenseIssuedOn: day("2024-01-10") };
    expect(checkDriverEligibility(recent, rental("2026-12-01", "2026-12-05"))).toBe(
      "licenseTooRecent",
    );
  });
  it("needs the licence valid until the last day", () => {
    const expiring = { ...driver, licenseExpiresOn: day("2026-12-03") };
    expect(checkDriverEligibility(expiring, rental("2026-12-01", "2026-12-05"))).toBe(
      "licenseExpired",
    );
  });
});

describe("young drivers", () => {
  const start = new Date("2026-12-01T05:00:00Z");
  const end = new Date("2026-12-05T05:00:00Z");
  const base = {
    name: "Camille",
    phone: "0692000000",
    birthDate: new Date("1990-01-01T00:00:00Z"),
    addressLine: "1 rue",
    postalCode: "97400",
    city: "Saint-Denis",
    country: "FR",
    licenseNumber: "123456789012",
    idDocumentNumber: "X4RTBPFW4",
    licenseIssuedOn: new Date("2015-01-01T00:00:00Z"),
    licenseExpiresOn: null,
  };
  const young = { ...base, birthDate: new Date("2005-06-01T00:00:00Z") }; // 21
  const recent = { ...base, licenseIssuedOn: new Date("2025-06-01T00:00:00Z") }; // 1 year
  const car = { depositCents: 70_000, youngDriverDepositCents: 120_000 };

  it("counts age or licence, either one is enough", () => {
    expect(isYoungDriver(base, start)).toBe(false);
    expect(isYoungDriver(young, start)).toBe(true);
    expect(isYoungDriver(recent, start)).toBe(true);
  });
  it("refuses them on a car without a young driver deposit", () => {
    expect(eligibility(young, { start, end }, NORMAL_CAR)).toBe("tooYoung");
    expect(eligibility(recent, { start, end }, NORMAL_CAR)).toBe("licenseTooRecent");
  });
  it("accepts them on a car with one, at the raised deposit", () => {
    expect(eligibility(young, { start, end }, car)).toBeNull();
    expect(eligibility(recent, { start, end }, car)).toBeNull();
    expect(driverDepositCents(car, young, start)).toBe(120_000);
    expect(driverDepositCents(car, base, start)).toBe(70_000);
  });
  it("still refuses below the absolute limits", () => {
    const tooYoung = { ...base, birthDate: new Date("2006-06-01T00:00:00Z") }; // 20
    const tooRecent = { ...base, licenseIssuedOn: new Date("2026-06-01T00:00:00Z") }; // 0 year
    expect(eligibility(tooYoung, { start, end }, car)).toBe("tooYoung");
    expect(eligibility(tooRecent, { start, end }, car)).toBe("licenseTooRecent");
  });
});

describe("missingProfileParts", () => {
  it("names what is still empty", () => {
    expect(missingProfileParts(driver)).toEqual([]);
    expect(missingProfileParts({ ...driver, licenseIssuedOn: null, city: null })).toEqual([
      "address",
      "license",
    ]);
  });

  it("does not ask for the licence and identity numbers (read at the counter)", () => {
    const noNumbers = { ...driver, licenseNumber: null, idDocumentNumber: null };
    expect(missingProfileParts(noNumbers)).toEqual([]);
    expect(isProfileComplete(noNumbers)).toBe(true);
  });
});
