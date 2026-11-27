import { describe, expect, it } from "vitest";
import { landingPath } from "./landing";

describe("landingPath", () => {
  const admin = { role: "ADMIN" };
  const owner = { role: "OWNER" };
  const client = { role: "CLIENT" };
  it("sends staff to the back office, whatever public page they came from", () => {
    expect(landingPath("/fr", "fr", admin)).toBe("/fr/admin");
    expect(landingPath("/fr/cars?start=2026-12-01", "fr", owner)).toBe("/fr/admin");
    expect(landingPath("", "fr", admin)).toBe("/fr/admin");
  });
  it("keeps a back-office page asked for", () => {
    expect(landingPath("/fr/admin/bookings/new", "fr", admin)).toBe("/fr/admin/bookings/new");
    expect(landingPath("/en/admin?tab=today", "en", owner)).toBe("/en/admin?tab=today");
  });
  it("sends the developer to their space", () => {
    expect(landingPath("/fr", "fr", { role: "DEVELOPER" })).toBe("/fr/developer");
  });
  it("brings customers back where they were", () => {
    expect(landingPath("/fr/cars", "fr", client)).toBe("/fr/cars");
    expect(landingPath("", "fr", client)).toBe("/fr/account");
  });
});
