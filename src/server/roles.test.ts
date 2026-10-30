import { describe, expect, it } from "vitest";
import { checkRoleChange, isAdmin } from "./roles";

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

describe("checkRoleChange", () => {
  const user = { id: "u1", deletedAt: null };
  it("lets an admin change someone else", () => {
    expect(checkRoleChange("admin", user)).toBeNull();
  });
  it("refuses one's own role, unknown and deleted accounts", () => {
    expect(checkRoleChange("u1", user)).toBe("self");
    expect(checkRoleChange("admin", null)).toBe("unknownUser");
    expect(checkRoleChange("admin", { id: "u1", deletedAt: new Date() })).toBe("unknownUser");
  });
});
