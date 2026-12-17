import { describe, expect, it } from "vitest";
import { agencyOfferForBooking, offerForBooking, offerRequestDeadline } from "./discount-request";

const BOOKING = {
  status: "PENDING" as const,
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
  it("closes 14 days before pick-up", () => {
    expect(offerRequestDeadline(BOOKING).toISOString()).toBe("2027-02-24T05:00:00.000Z");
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
    expect(offerForBooking(BOOKING, [RULE], new Date("2027-02-24T05:00:00Z"))).toBeNull();
    expect(offerForBooking(BOOKING, [RULE], new Date("2027-02-24T04:59:59Z"))).not.toBeNull();
  });
  it("offers nothing on a booking made less than 14 days before pick-up", () => {
    const lastMinute = { ...BOOKING, startAt: new Date("2027-01-10T05:00:00Z") };
    expect(offerForBooking(lastMinute, [RULE], SOON)).toBeNull();
  });
  it("offers nothing on a booking already paid or over", () => {
    for (const status of ["CONFIRMED", "CANCELLED", "COMPLETED"] as const) {
      expect(offerForBooking({ ...BOOKING, status }, [RULE], SOON)).toBeNull();
    }
  });
  it("offers nothing on a courtesy car nor on a rate agreed at the counter (D34, D31)", () => {
    expect(offerForBooking({ ...BOOKING, billedToPartner: true }, [RULE], SOON)).toBeNull();
    expect(offerForBooking({ ...BOOKING, agreedRate: true }, [RULE], SOON)).toBeNull();
    expect(
      offerForBooking({ ...BOOKING, billedToPartner: false, agreedRate: false }, [RULE], SOON),
    ).not.toBeNull();
  });
  it("offers nothing that is not better than what the booking already has", () => {
    const already = { ...BOOKING, totalCents: 7560 };
    expect(offerForBooking(already, [RULE], SOON)).toBeNull();
    expect(offerForBooking(already, [{ ...RULE, percent: 15 }], SOON)?.totalCents).toBe(7140);
  });
});

describe("agencyOfferForBooking", () => {
  const open = {
    ...BOOKING,
    status: "CONFIRMED" as const,
    pickedUp: false,
    invoiced: false,
    billedToPartner: false,
    agreedRate: false,
  };

  it("lets the agency grant a better price on a confirmed booking", () => {
    expect(agencyOfferForBooking(open, [RULE])).toMatchObject({
      discount: { percent: 10 },
      totalCents: 7560,
    });
  });

  it("offers nothing once the car is out or invoiced, nor on a SAV or agreed rate", () => {
    expect(agencyOfferForBooking({ ...open, pickedUp: true }, [RULE])).toBeNull();
    expect(agencyOfferForBooking({ ...open, invoiced: true }, [RULE])).toBeNull();
    expect(agencyOfferForBooking({ ...open, billedToPartner: true }, [RULE])).toBeNull();
    expect(agencyOfferForBooking({ ...open, agreedRate: true }, [RULE])).toBeNull();
    expect(agencyOfferForBooking({ ...open, status: "CANCELLED" }, [RULE])).toBeNull();
  });

  it("offers nothing when the booking already has that price", () => {
    expect(agencyOfferForBooking({ ...open, totalCents: 7560 }, [RULE])).toBeNull();
  });
});
