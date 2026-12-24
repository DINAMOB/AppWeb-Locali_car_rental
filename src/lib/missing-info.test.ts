import { describe, expect, it } from "vitest";
import { bookingGaps, isRegularPlate, vehicleGaps } from "./missing-info";

const complete = {
  imageUrl: "/vehicles/c3.webp",
  plate: "HN-819-PY",
  technicalInspectionDueOn: new Date("2027-05-01"),
  lastServiceKm: 42_000,
};

describe("isRegularPlate", () => {
  it("accepts SIV and older French plates", () => {
    expect(isRegularPlate("AB-123-CD")).toBe(true);
    expect(isRegularPlate("123 ABC 974")).toBe(true);
    expect(isRegularPlate("1234AB974")).toBe(true);
  });
  it("flags the rest", () => {
    expect(isRegularPlate("1111111")).toBe(false);
    expect(isRegularPlate("AE56733")).toBe(false);
    expect(isRegularPlate("FJ551BF2")).toBe(false);
  });
});

describe("vehicleGaps", () => {
  it("is empty for a complete car", () => {
    expect(vehicleGaps(complete)).toEqual([]);
  });
  it("lists what is missing, in a fixed order", () => {
    expect(
      vehicleGaps({
        imageUrl: null,
        plate: "1111111",
        technicalInspectionDueOn: null,
        lastServiceKm: null,
      }),
    ).toEqual(["photo", "plate", "technicalInspection", "mileage"]);
  });
  it("keeps a mileage of zero", () => {
    expect(vehicleGaps({ ...complete, lastServiceKm: 0 })).toEqual([]);
  });
});

describe("bookingGaps", () => {
  // Booked a week before its start.
  const when = {
    startAt: new Date("2026-12-20T06:00:00Z"),
    createdAt: new Date("2026-12-13T06:00:00Z"),
  };
  const user = { phone: "0692 00 00 00", email: "a@b.re", licenseNumber: "123456" };
  it("is empty for a complete customer", () => {
    expect(bookingGaps({ status: "CONFIRMED", ...when, user })).toEqual([]);
  });
  it("lists the missing details", () => {
    expect(
      bookingGaps({
        status: "PENDING",
        ...when,
        user: { phone: " ", email: "client-x@sans-email.invalid", licenseNumber: null },
      }),
    ).toEqual(["phone", "email", "license"]);
  });
  it("asks no driver detail of a rental typed in on paper after it began (D28)", () => {
    const bare = { phone: null, email: "client-x@sans-email.invalid", licenseNumber: null };
    const startAt = new Date("2026-12-20T06:00:00Z");
    expect(
      bookingGaps({
        status: "CONFIRMED",
        startAt,
        createdAt: new Date("2026-12-24T06:00:00Z"),
        user: bare,
      }),
    ).toEqual(["email"]);
    // Typed in at the counter a few minutes after the car left: an ordinary agency booking.
    expect(
      bookingGaps({
        status: "CONFIRMED",
        startAt,
        createdAt: new Date("2026-12-20T06:05:00Z"),
        user: bare,
      }),
    ).toEqual(["phone", "email", "license"]);
  });
  it("leaves finished and cancelled bookings alone", () => {
    const bare = { phone: null, email: "x@deleted.invalid", licenseNumber: null };
    expect(bookingGaps({ status: "COMPLETED", ...when, user: bare })).toEqual([]);
    expect(bookingGaps({ status: "CANCELLED", ...when, user: bare })).toEqual([]);
  });
});
