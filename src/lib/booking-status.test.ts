import { describe, expect, it } from "vitest";
import { bookingPhase, checkAdminTransition } from "./booking-status";

describe("checkAdminTransition", () => {
  it("confirms pending bookings only", () => {
    expect(checkAdminTransition({ status: "PENDING", pickedUp: false }, "CONFIRMED")).toBeNull();
    for (const status of ["CONFIRMED", "CANCELLED", "COMPLETED"] as const)
      expect(checkAdminTransition({ status, pickedUp: false }, "CONFIRMED")).toBe("statusChanged");
  });
  it("cancels pending and confirmed bookings before the handover", () => {
    expect(checkAdminTransition({ status: "PENDING", pickedUp: false }, "CANCELLED")).toBeNull();
    expect(checkAdminTransition({ status: "CONFIRMED", pickedUp: false }, "CANCELLED")).toBeNull();
    expect(checkAdminTransition({ status: "CONFIRMED", pickedUp: true }, "CANCELLED")).toBe(
      "alreadyPickedUp",
    );
  });
  it("never reopens or re-cancels a closed booking", () => {
    expect(checkAdminTransition({ status: "CANCELLED", pickedUp: false }, "CANCELLED")).toBe(
      "statusChanged",
    );
    expect(checkAdminTransition({ status: "COMPLETED", pickedUp: true }, "CANCELLED")).toBe(
      "statusChanged",
    );
  });
});

describe("bookingPhase", () => {
  const dayOf = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
  const now = new Date("2026-11-20T10:00:00Z"); // 14:00 in Réunion
  const base = {
    status: "CONFIRMED" as const,
    startAt: new Date("2026-11-25T05:00:00Z"),
    endAt: new Date("2026-11-28T05:00:00Z"),
    pickedUp: false,
    returned: false,
  };
  it("tells what is going on from the status, the dates and the condition reports", () => {
    expect(bookingPhase(base, now, dayOf)).toBe("upcoming");
    expect(bookingPhase({ ...base, startAt: new Date("2026-11-20T11:00:00Z") }, now, dayOf)).toBe(
      "pickupToday",
    );
    expect(bookingPhase({ ...base, startAt: new Date("2026-11-19T05:00:00Z") }, now, dayOf)).toBe(
      "noShow",
    );
    const out = { ...base, startAt: new Date("2026-11-17T05:00:00Z"), pickedUp: true };
    expect(bookingPhase(out, now, dayOf)).toBe("ongoing");
    expect(bookingPhase({ ...out, endAt: new Date("2026-11-20T14:00:00Z") }, now, dayOf)).toBe(
      "returnToday",
    );
    expect(bookingPhase({ ...out, endAt: new Date("2026-11-19T05:00:00Z") }, now, dayOf)).toBe(
      "overdue",
    );
    expect(bookingPhase({ ...base, status: "PENDING" }, now, dayOf)).toBe("pending");
    expect(bookingPhase({ ...out, returned: true }, now, dayOf)).toBe("completed");
  });
});
