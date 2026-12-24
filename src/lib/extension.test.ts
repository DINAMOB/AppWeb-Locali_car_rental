import { describe, expect, it } from "vitest";
import {
  agencyParts,
  checkNewEnd,
  extensionPrice,
  extensionWithinOnlineLimits,
  isExtendable,
  parseNewEnd,
  rentalWithoutSeparateExtensions,
} from "./extension";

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

describe("checkNewEnd for staff (late return)", () => {
  it("accepts a new end already past, later than the planned one", () => {
    const late = new Date("2026-12-14T05:00:00Z");
    const backAt = new Date("2026-12-14T04:00:00Z");
    expect(checkNewEnd(booking, backAt, late)).toBe("extensionNotLater");
    expect(checkNewEnd(booking, backAt, late, { allowPast: true })).toBeNull();
    expect(checkNewEnd(booking, booking.endAt, late, { allowPast: true })).toBe(
      "extensionNotLater",
    );
  });
});

describe("rentalWithoutSeparateExtensions", () => {
  const ext = (over: Partial<Parameters<typeof rentalWithoutSeparateExtensions>[1][number]>) => ({
    status: "APPROVED",
    billedSeparately: true,
    extraCents: 5600,
    discountCents: 0,
    previousEndAt: new Date("2026-12-13T05:00:00Z"),
    ...over,
  });
  it("takes off the extensions invoiced apart, back to the first previous end", () => {
    const result = rentalWithoutSeparateExtensions({ totalCents: 20_000, discountCents: 900 }, [
      ext({ discountCents: 400 }),
      ext({ extraCents: 2800, previousEndAt: new Date("2026-12-15T05:00:00Z") }),
      ext({ billedSeparately: false, extraCents: 1000 }),
      ext({ status: "REJECTED", extraCents: 1000 }),
    ]);
    expect(result).toEqual({
      totalCents: 20_000 - 5600 - 2800,
      discountCents: 500,
      endAt: new Date("2026-12-13T05:00:00Z"),
    });
  });
  it("leaves the booking as it is without one", () => {
    expect(rentalWithoutSeparateExtensions({ totalCents: 8400 }, [])).toEqual({
      totalCents: 8400,
      discountCents: 0,
      endAt: null,
    });
  });
});

describe("extensionWithinOnlineLimits", () => {
  const DAY = 86_400_000;
  const days = (n: number) => new Date(booking.startAt.getTime() + n * DAY);
  it("accepts a rental that stays within the longest online rental", () => {
    expect(extensionWithinOnlineLimits(booking, days(60), NOW)).toBe(true);
  });
  it("refuses a rental made longer than the longest online rental", () => {
    expect(extensionWithinOnlineLimits(booking, new Date(days(60).getTime() + 60_000), NOW)).toBe(
      false,
    );
  });
  it("leaves a return at night to the agency (D62)", () => {
    // 19:00, then 18:59 at La Réunion.
    expect(extensionWithinOnlineLimits(booking, new Date("2026-12-14T15:00:00Z"), NOW)).toBe(false);
    expect(extensionWithinOnlineLimits(booking, new Date("2026-12-14T14:59:00Z"), NOW)).toBe(true);
  });
  it("refuses a return beyond the online horizon", () => {
    // A booking taken far ahead by the agency: short, but past what an online order could reach.
    const far = { startAt: new Date("2028-03-01T05:00:00Z") };
    expect(extensionWithinOnlineLimits(far, new Date("2028-03-05T05:00:00Z"), NOW)).toBe(false);
  });
});
