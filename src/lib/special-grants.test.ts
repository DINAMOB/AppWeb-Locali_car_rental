import { describe, expect, it } from "vitest";
import { holdsGrant } from "./special-grants";

describe("holdsGrant", () => {
  it("the developer holds every grant; staff only those given; nobody else any", () => {
    expect(holdsGrant({ role: "DEVELOPER", specialGrants: [] }, "DELETE_BOOKINGS")).toBe(true);
    expect(
      holdsGrant({ role: "ADMIN", specialGrants: ["DELETE_BOOKINGS"] }, "DELETE_BOOKINGS"),
    ).toBe(true);
    expect(holdsGrant({ role: "OWNER", specialGrants: [] }, "DELETE_BOOKINGS")).toBe(false);
    expect(
      holdsGrant({ role: "CLIENT", specialGrants: ["DELETE_BOOKINGS"] }, "DELETE_BOOKINGS"),
    ).toBe(false);
  });
});
