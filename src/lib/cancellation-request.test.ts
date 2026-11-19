import { describe, expect, it } from "vitest";
import {
  cancellationAvailability,
  cancellationFeeCents,
  parseCancellationMessage,
} from "./cancellation-request";

const startAt = new Date("2026-12-10T05:00:00Z");
const now = new Date("2026-12-01T00:00:00Z");
const open = (over: { status?: string; pickedUp?: boolean } = {}) => ({
  status: "PENDING",
  pickedUp: false,
  startAt,
  ...over,
});

describe("cancellationAvailability", () => {
  it("is open on an open booking, keys not handed over, before the deadline", () => {
    expect(cancellationAvailability(open(), false, now)).toBe("open");
    expect(cancellationAvailability(open({ status: "CONFIRMED" }), false, now)).toBe("open");
  });

  it("closes 24 hours before the pick-up (CGL art. 11)", () => {
    expect(cancellationAvailability(open(), false, new Date("2026-12-09T04:59:00Z"))).toBe("open");
    expect(cancellationAvailability(open(), false, new Date("2026-12-09T05:00:00Z"))).toBe(
      "tooLate",
    );
  });

  it("is closed once the car is out, the booking closed or a request waiting", () => {
    expect(cancellationAvailability(open({ pickedUp: true }), false, now)).toBe("closed");
    expect(cancellationAvailability(open({ status: "CANCELLED" }), false, now)).toBe("closed");
    expect(cancellationAvailability(open(), true, now)).toBe("closed");
  });
});

describe("cancellationFeeCents", () => {
  it("is 30 % of the total, to the cent", () => {
    expect(cancellationFeeCents(8700)).toBe(2610);
    expect(cancellationFeeCents(1001)).toBe(300);
  });
});

describe("parseCancellationMessage", () => {
  it("keeps line breaks, trims and caps", () => {
    expect(parseCancellationMessage("  Vol annulé.\r\nMerci  ")).toBe("Vol annulé.\nMerci");
    expect(parseCancellationMessage("   ")).toBeNull();
    expect(parseCancellationMessage("x".repeat(600))).toHaveLength(500);
  });
});
