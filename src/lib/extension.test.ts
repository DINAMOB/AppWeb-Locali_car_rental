import { describe, expect, it } from "vitest";
import { agencyParts, checkNewEnd, extensionPrice, isExtendable, parseNewEnd } from "./extension";

const booking = {
  status: "CONFIRMED",
  // 3 days, 09:00 to 09:00 at the agency.
  startAt: new Date("2026-12-10T05:00:00Z"),
  endAt: new Date("2026-12-13T05:00:00Z"),
  dailyRateCents: 2800,
  discountPercent: null,
  totalCents: 8400,
  returned: false,
};
const NOW = new Date("2026-12-11T05:00:00Z");

describe("extensionPrice", () => {
  it("bills the added days at the booking's rate", () => {
    expect(extensionPrice(booking, new Date("2026-12-15T05:00:00Z"))).toEqual({
      extraDays: 2,
      discountCents: 0,
      extraCents: 5600,
      totalCents: 14_000,
    });
  });
  it("counts started days over the whole rental", () => {
    // 09:00 -> 12:00 on the last day: a fourth day starts.
    expect(extensionPrice(booking, new Date("2026-12-13T08:00:00Z")).extraDays).toBe(1);
  });
  it("keeps the booking's discount on the added days", () => {
    const discounted = { ...booking, discountPercent: 10, totalCents: 7560 };
    expect(extensionPrice(discounted, new Date("2026-12-15T05:00:00Z"))).toEqual({
      extraDays: 2,
      discountCents: 560,
      extraCents: 5040,
      totalCents: 12_600,
    });
  });
});

describe("extensionPrice with options (D47)", () => {
  it("bills the options on each added day, outside the discount", () => {
    const withTent = {
      ...booking,
      discountPercent: 10,
      totalCents: 7560 + 3 * 1500,
      options: [{ dailyRateCents: 1500 }],
    };
    expect(extensionPrice(withTent, new Date("2026-12-15T05:00:00Z"))).toEqual({
      extraDays: 2,
      discountCents: 560,
      extraCents: 5040 + 3000,
      totalCents: 12_060 + 5040 + 3000,
    });
  });
});

describe("checkNewEnd", () => {
  it("only moves the return later, and in the future", () => {
    expect(checkNewEnd(booking, booking.endAt, NOW)).toBe("extensionNotLater");
    expect(checkNewEnd(booking, new Date("2026-12-12T05:00:00Z"), NOW)).toBe("extensionNotLater");
    expect(checkNewEnd(booking, new Date("2026-12-14T05:00:00Z"), NOW)).toBeNull();
  });
  it("refuses more than 90 days more", () => {
    expect(checkNewEnd(booking, new Date("2027-03-14T05:00:00Z"), NOW)).toBe("extensionTooLong");
  });
});

describe("isExtendable", () => {
  it("is closed once the car is back or the booking cancelled", () => {
    expect(isExtendable(booking)).toBe(true);
    expect(isExtendable({ ...booking, returned: true })).toBe(false);
    expect(isExtendable({ ...booking, status: "CANCELLED" })).toBe(false);
  });
});

describe("agencyParts", () => {
  it("reads the date and time at the agency", () => {
    expect(agencyParts(new Date("2026-12-13T20:30:00Z"))).toEqual({
      date: "2026-12-14",
      time: "00:30",
    });
  });
});

describe("parseNewEnd", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };

  it("reads the brand calendar fields (customer) in agency time", () => {
    expect(parseNewEnd(form({ end: "2026-12-14", endTime: "10:00" }))).toEqual(
      new Date("2026-12-14T06:00:00Z"),
    );
  });

  it("reads the plain fields (agency) in agency time", () => {
    expect(parseNewEnd(form({ date: "2026-12-14", time: "10:00" }))).toEqual(
      new Date("2026-12-14T06:00:00Z"),
    );
  });

  it("returns null for an empty date", () => {
    expect(parseNewEnd(form({ end: "", endTime: "10:00" }))).toBeNull();
  });
});
