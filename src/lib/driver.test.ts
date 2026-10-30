import { describe, expect, it } from "vitest";
import {
  agencyDay,
  checkDriverEligibility,
  fullYears,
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
  licenseIssuedOn: day("2015-01-01"),
  licenseExpiresOn: day("2030-01-01"),
};
// 09:00 Réunion time = 05:00 UTC.
const rental = (start: string, end: string) => ({
  start: new Date(`${start}T05:00:00Z`),
  end: new Date(`${end}T05:00:00Z`),
});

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
