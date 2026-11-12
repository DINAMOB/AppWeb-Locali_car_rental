import { describe, expect, it } from "vitest";
import { checkAdminTransition } from "./booking-status";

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
