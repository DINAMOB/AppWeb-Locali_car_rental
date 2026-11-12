import { describe, expect, it } from "vitest";
import { isBookingOverlap, isReferenceTaken } from "./booking-errors";

// Shapes copied from real errors raised by Prisma 7 + @prisma/adapter-pg (trimmed).
const overlap = {
  code: "P2039",
  meta: {
    modelName: "Booking",
    driverAdapterError: {
      name: "DriverAdapterError",
      cause: {
        originalCode: "23P01",
        kind: "postgres",
        code: "23P01",
        message: 'conflicting key value violates exclusion constraint "Booking_no_overlap"',
      },
    },
  },
};
const duplicateReference = {
  code: "P2002",
  meta: {
    modelName: "Booking",
    driverAdapterError: {
      name: "DriverAdapterError",
      cause: {
        originalCode: "23505",
        kind: "UniqueConstraintViolation",
        constraint: { index: "Booking_reference_key" },
        table: "Booking",
      },
    },
  },
};

describe("isBookingOverlap", () => {
  it("recognises the exclusion violation", () => {
    expect(isBookingOverlap(overlap)).toBe(true);
  });

  it("ignores other errors", () => {
    expect(isBookingOverlap(duplicateReference)).toBe(false);
    expect(isBookingOverlap(new Error("boom"))).toBe(false);
    expect(isBookingOverlap(null)).toBe(false);
    expect(isBookingOverlap("23P01")).toBe(false);
  });
});

describe("isReferenceTaken", () => {
  it("recognises a duplicate reference", () => {
    expect(isReferenceTaken(duplicateReference)).toBe(true);
  });

  it("ignores other unique violations and other errors", () => {
    const otherIndex = structuredClone(duplicateReference);
    otherIndex.meta.driverAdapterError.cause.constraint.index =
      "Booking_stripeCheckoutSessionId_key";
    expect(isReferenceTaken(otherIndex)).toBe(false);
    expect(isReferenceTaken(overlap)).toBe(false);
    expect(isReferenceTaken(undefined)).toBe(false);
  });
});
