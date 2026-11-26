import { describe, expect, it } from "vitest";
import { checkCronAuthorization, retentionCutoffs, yearsBefore } from "./retention";

const NOW = new Date("2026-10-30T03:00:00Z");

describe("yearsBefore", () => {
  it("keeps the same instant, n calendar years earlier", () => {
    expect(yearsBefore(NOW, 3)).toEqual(new Date("2023-10-30T03:00:00Z"));
  });

  it("moves 29 February back to 28 February, never forward", () => {
    expect(yearsBefore(new Date("2028-02-29T10:00:00Z"), 1)).toEqual(
      new Date("2027-02-28T10:00:00Z"),
    );
  });
});

describe("retentionCutoffs", () => {
  const c = retentionCutoffs(NOW);

  it("dates each rule from now", () => {
    expect(c.expired).toEqual(NOW);
    expect(c.auditLog).toEqual(new Date("2025-10-30T03:00:00Z"));
    expect(c.license).toEqual(new Date("2025-10-30T03:00:00Z"));
    expect(c.licenseScans).toEqual(new Date(NOW.getTime() - 7 * 86_400_000));
    expect(c.inactiveAccount).toEqual(new Date("2023-10-30T03:00:00Z"));
    expect(c.conditionReports).toEqual(new Date("2021-10-30T03:00:00Z"));
    expect(c.contracts).toEqual(new Date("2016-10-30T03:00:00Z"));
  });

  it("keeps invoices until the end of the 10th year after their financial year", () => {
    // Issued in 2015: kept until 31 December 2025, agency time.
    expect(c.invoices).toEqual(new Date("2016-01-01T00:00:00+04:00"));
  });

  it("uses the agency calendar year for invoices", () => {
    // 31 Dec 21:00 UTC is already 1 January at the agency (UTC+4).
    expect(retentionCutoffs(new Date("2026-12-31T21:00:00Z")).invoices).toEqual(
      new Date("2017-01-01T00:00:00+04:00"),
    );
    expect(retentionCutoffs(new Date("2026-12-31T19:00:00Z")).invoices).toEqual(
      new Date("2016-01-01T00:00:00+04:00"),
    );
  });
});

describe("checkCronAuthorization", () => {
  const SECRET = "s".repeat(40);

  it("refuses everything when no secret is configured", () => {
    expect(checkCronAuthorization(`Bearer ${SECRET}`, undefined)).toBe("unconfigured");
    expect(checkCronAuthorization(null, "")).toBe("unconfigured");
  });

  it("accepts the exact bearer token", () => {
    expect(checkCronAuthorization(`Bearer ${SECRET}`, SECRET)).toBe("ok");
  });

  it("refuses a missing, malformed or wrong token", () => {
    expect(checkCronAuthorization(null, SECRET)).toBe("unauthorized");
    expect(checkCronAuthorization(SECRET, SECRET)).toBe("unauthorized");
    expect(checkCronAuthorization(`Basic ${SECRET}`, SECRET)).toBe("unauthorized");
    expect(checkCronAuthorization(`Bearer ${SECRET}x`, SECRET)).toBe("unauthorized");
    expect(checkCronAuthorization(`Bearer ${SECRET.slice(1)}`, SECRET)).toBe("unauthorized");
    expect(checkCronAuthorization("Bearer ", SECRET)).toBe("unauthorized");
  });
});
