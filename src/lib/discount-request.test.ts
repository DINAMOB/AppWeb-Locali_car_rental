import { describe, expect, it } from "vitest";
import { offerForBooking, offerRequestDeadline } from "./discount-request";

const BOOKING = {
  status: "PENDING" as const,
  createdAt: new Date("2027-01-01T06:00:00Z"),
  startAt: new Date("2027-03-10T05:00:00Z"),
  endAt: new Date("2027-03-13T05:00:00Z"), // 3 days
  dailyRateCents: 2800,
  depositCents: 70000,
  totalCents: 8400,
};
const RULE = {
  id: "offer",
  percent: 10,
  minDays: 1,
  maxDays: null,
  userId: null,
  vehicleId: null,
  category: null,
  startsAt: null,
  endsAt: null,
};
const SOON = new Date("2027-01-05T06:00:00Z");

describe("offerRequestDeadline", () => {
  it("closes 14 days after the order", () => {
    expect(offerRequestDeadline(BOOKING).toISOString()).toBe("2027-01-15T06:00:00.000Z");
  });
  it("closes at pick-up if that comes first", () => {
    const startAt = new Date("2027-01-03T05:00:00Z");
    expect(offerRequestDeadline({ ...BOOKING, startAt })).toEqual(startAt);
  });
});

describe("offerForBooking", () => {
  it("gives the better price on the booking's frozen rate", () => {
    expect(offerForBooking(BOOKING, [RULE], SOON)).toMatchObject({
      discount: { id: "offer", percent: 10, amountCents: 840 },
      totalCents: 7560,
    });
  });
  it("offers nothing without a rule that applies", () => {
    expect(offerForBooking(BOOKING, [], SOON)).toBeNull();
    expect(offerForBooking(BOOKING, [{ ...RULE, minDays: 7 }], SOON)).toBeNull();
  });
  it("offers nothing once the window is over", () => {
    expect(offerForBooking(BOOKING, [RULE], new Date("2027-01-15T06:00:00Z"))).toBeNull();
    expect(offerForBooking(BOOKING, [RULE], new Date("2027-01-15T05:59:59Z"))).not.toBeNull();
  });
  it("offers nothing on a booking already paid or over", () => {
    for (const status of ["CONFIRMED", "CANCELLED", "COMPLETED"] as const) {
      expect(offerForBooking({ ...BOOKING, status }, [RULE], SOON)).toBeNull();
    }
  });
  it("offers nothing that is not better than what the booking already has", () => {
    const already = { ...BOOKING, totalCents: 7560 };
    expect(offerForBooking(already, [RULE], SOON)).toBeNull();
    expect(offerForBooking(already, [{ ...RULE, percent: 15 }], SOON)?.totalCents).toBe(7140);
  });
});
