import { describe, expect, it } from "vitest";
import { isAdmin } from "./roles";

describe("isAdmin", () => {
  it("accepts ADMIN only", () => {
    expect(isAdmin({ role: "ADMIN" })).toBe(true);
    expect(isAdmin({ role: "CLIENT" })).toBe(false);
  });

  it("rejects missing or unexpected roles", () => {
    expect(isAdmin({})).toBe(false);
    expect(isAdmin({ role: null })).toBe(false);
    expect(isAdmin({ role: "admin" })).toBe(false);
  });
});
