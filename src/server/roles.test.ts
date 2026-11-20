import { describe, expect, it } from "vitest";
import {
  checkRoleChange,
  effectivePermissions,
  hasPermission,
  isAdmin,
  isDeveloper,
  isOwner,
  mustSetUpTwoFactor,
  parsePermissions,
  parseStaffRoleName,
} from "./roles";

describe("isAdmin", () => {
  it("accepts staff grades only", () => {
    expect(isAdmin({ role: "ADMIN" })).toBe(true);
    expect(isAdmin({ role: "OWNER" })).toBe(true);
    expect(isAdmin({ role: "CLIENT" })).toBe(false);
    expect(isOwner({ role: "ADMIN" })).toBe(false);
    expect(isOwner({ role: "OWNER" })).toBe(true);
  });

  it("rejects missing or unexpected roles", () => {
    expect(isAdmin({})).toBe(false);
    expect(isAdmin({ role: null })).toBe(false);
    expect(isAdmin({ role: "admin" })).toBe(false);
  });
});

describe("hasPermission", () => {
  it("gives the owner every area", () => {
    expect(hasPermission({ role: "OWNER" }, "LEGAL")).toBe(true);
  });
  it("limits an admin to the areas granted", () => {
    const admin = { role: "ADMIN", adminPermissions: ["BOOKINGS"] };
    expect(hasPermission(admin, "BOOKINGS")).toBe(true);
    expect(hasPermission(admin, "PAYMENTS")).toBe(false);
    expect(hasPermission({ role: "ADMIN" }, "BOOKINGS")).toBe(false);
  });
  it("never gives a customer an area, whatever the column holds", () => {
    expect(hasPermission({ role: "CLIENT", adminPermissions: ["BOOKINGS"] }, "BOOKINGS")).toBe(
      false,
    );
  });
});

describe("parsePermissions", () => {
  it("keeps known rights once, in order", () => {
    expect(parsePermissions(["AUDIT", "BOOKINGS", "AUDIT", "ROOT", 3])).toEqual([
      "BOOKINGS",
      "AUDIT",
    ]);
  });
});

describe("checkRoleChange", () => {
  const user = { id: "u1", deletedAt: null };
  it("lets the owner change someone else", () => {
    expect(checkRoleChange("owner", user)).toBeNull();
  });
  it("refuses one's own role, the owner's, unknown and deleted accounts", () => {
    expect(checkRoleChange("u1", user)).toBe("self");
    expect(checkRoleChange("o2", { ...user, role: "OWNER" })).toBe("owner");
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

describe("staff roles", () => {
  it("takes the rights of the role when there is one", () => {
    const own = ["AUDIT"] as const;
    expect(effectivePermissions({ adminPermissions: [...own] })).toEqual(["AUDIT"]);
    expect(
      effectivePermissions({
        adminPermissions: [...own],
        staffRole: { permissions: ["BOOKINGS", "FLEET"] },
      }),
    ).toEqual(["BOOKINGS", "FLEET"]);
  });

  it("cleans the role name", () => {
    expect(parseStaffRoleName("  Agent   comptoir ")).toBe("Agent comptoir");
    expect(parseStaffRoleName("   ")).toBeNull();
    expect(parseStaffRoleName("x".repeat(41))).toBeNull();
  });
});

describe("developer accounts", () => {
  it("are not staff and cannot be changed from the site", () => {
    const dev = { id: "d", role: "DEVELOPER", deletedAt: null };
    expect(isAdmin(dev)).toBe(false);
    expect(isDeveloper(dev)).toBe(true);
    expect(hasPermission({ ...dev, adminPermissions: ["BOOKINGS"] }, "BOOKINGS")).toBe(false);
    expect(checkRoleChange("owner-id", dev)).toBe("developer");
  });

  it("need two-factor sign-in in production, like staff", () => {
    expect(mustSetUpTwoFactor({ role: "DEVELOPER", twoFactorEnabled: false }, true)).toBe(true);
    expect(mustSetUpTwoFactor({ role: "DEVELOPER", twoFactorEnabled: true }, true)).toBe(false);
  });
});
