import { describe, expect, it } from "vitest";
import { checkRoleChange, isAdmin, mustSetUpTwoFactor } from "./roles";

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

describe("mustSetUpTwoFactor", () => {
  const admin = { role: "ADMIN", twoFactorEnabled: false };
  it("blocks an admin without 2FA in production", () => {
    expect(mustSetUpTwoFactor(admin, true)).toBe(true);
    expect(mustSetUpTwoFactor({ role: "ADMIN" }, true)).toBe(true);
    expect(mustSetUpTwoFactor({ role: "ADMIN", twoFactorEnabled: null }, true)).toBe(true);
  });
  it("lets an admin with 2FA through", () => {
    expect(mustSetUpTwoFactor({ role: "ADMIN", twoFactorEnabled: true }, true)).toBe(false);
    // Signed in with a passkey: strong already, no code asked on top.
    expect(mustSetUpTwoFactor({ role: "ADMIN", twoFactorEnabled: false }, true, true)).toBe(false);
  });
  it("does not enforce outside production", () => {
    expect(mustSetUpTwoFactor(admin, false)).toBe(false);
  });
  it("never forces customers", () => {
    expect(mustSetUpTwoFactor({ role: "CLIENT", twoFactorEnabled: false }, true)).toBe(false);
  });
});
