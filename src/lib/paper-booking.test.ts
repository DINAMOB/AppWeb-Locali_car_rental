import { describe, expect, it } from "vitest";
import { hasRealEmail, noEmailAddress } from "./client-email";
import { checkPaperPeriod, PAPER_FIELDS, parsePaperReadings } from "./paper-booking";

const NOW = new Date("2026-11-26T08:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

describe("checkPaperPeriod", () => {
  it("records a rental still out as ongoing, one already back as finished", () => {
    expect(checkPaperPeriod(day(-2), day(3), NOW)).toEqual({ ok: true, stage: "ongoing" });
    expect(checkPaperPeriod(day(-10), day(-7), NOW)).toEqual({ ok: true, stage: "finished" });
  });
  it("leaves future rentals to the ordinary agency booking", () => {
    expect(checkPaperPeriod(day(1), day(3), NOW)).toEqual({ ok: false, error: "paperNotStarted" });
  });
  it("refuses a rental more than a year old", () => {
    expect(checkPaperPeriod(day(-400), day(-395), NOW)).toEqual({
      ok: false,
      error: "paperTooOld",
    });
  });
});

describe("parsePaperReadings", () => {
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };
  const pickup = {
    [PAPER_FIELDS.pickupKm]: "45210",
    [PAPER_FIELDS.pickupFuel]: "8",
    [PAPER_FIELDS.licenseChecked]: "on",
  };

  it("needs the departure readings and the licence check", () => {
    expect(parsePaperReadings(form(pickup), "ongoing")).toEqual({
      ok: true,
      value: {
        pickup: { mileageKm: 45210, fuelEighths: 8, licenseChecked: true },
        dropoff: null,
      },
    });
    expect(
      parsePaperReadings(form({ ...pickup, [PAPER_FIELDS.licenseChecked]: "" }), "ongoing"),
    ).toEqual({ ok: false, error: "paperLicenseNotChecked" });
    expect(
      parsePaperReadings(form({ ...pickup, [PAPER_FIELDS.pickupFuel]: "9" }), "ongoing"),
    ).toEqual({ ok: false, error: "paperFuel" });
    expect(
      parsePaperReadings(form({ ...pickup, [PAPER_FIELDS.pickupKm]: "12,5" }), "ongoing"),
    ).toEqual({ ok: false, error: "paperMileage" });
  });

  it("needs the return readings of a finished rental, never below the departure", () => {
    const back = { [PAPER_FIELDS.returnKm]: "45620", [PAPER_FIELDS.returnFuel]: "6" };
    expect(parsePaperReadings(form({ ...pickup, ...back }), "finished")).toMatchObject({
      ok: true,
      value: { dropoff: { mileageKm: 45620, fuelEighths: 6 } },
    });
    expect(parsePaperReadings(form(pickup), "finished")).toEqual({
      ok: false,
      error: "paperMileage",
    });
    expect(
      parsePaperReadings(form({ ...pickup, ...back, [PAPER_FIELDS.returnKm]: "100" }), "finished"),
    ).toEqual({ ok: false, error: "paperReturnMileage" });
  });
});

describe("client without email", () => {
  it("gets a placeholder no mail server accepts", () => {
    const address = noEmailAddress("8bbe9da8-d692-429a-8fdd-942a3fc6e812");
    expect(hasRealEmail(address)).toBe(false);
    expect(hasRealEmail("deleted-x@deleted.invalid")).toBe(false);
    expect(hasRealEmail("marie@example.com")).toBe(true);
  });
});
