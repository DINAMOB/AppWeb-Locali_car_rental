import { describe, expect, it } from "vitest";
import { closedForMaintenance } from "./site-maintenance";

describe("closedForMaintenance", () => {
  it("closes the public site and the customer area", () => {
    for (const s of [undefined, "", "cars", "book", "account", "sign-up", "terms"]) {
      expect(closedForMaintenance(s)).toBe(true);
    }
  });

  it("keeps the account security page open, not the rest of the account", () => {
    expect(closedForMaintenance("account", "security")).toBe(false);
    expect(closedForMaintenance("account", "bookings")).toBe(true);
    expect(closedForMaintenance("account")).toBe(true);
  });

  it("keeps the back office and staff sign-in open", () => {
    for (const s of [
      "admin",
      "developer",
      "sign-in",
      "two-factor",
      "reset-password",
      "maintenance",
    ]) {
      expect(closedForMaintenance(s)).toBe(false);
    }
  });
});
