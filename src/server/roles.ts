// Pure role helpers: no Next or DB imports, so they are unit-testable.
export type Role = "CLIENT" | "ADMIN";

export function isAdmin(user: { role?: string | null }): boolean {
  return user.role === "ADMIN";
}

/**
 * Whether an admin must set up two-factor authentication before reaching the back office.
 * Enforced in production only: in development the one-click test accounts must keep working.
 * Customers are never forced (2FA is optional for them). A session opened with a passkey counts
 * as strong already (device + fingerprint or PIN): no second code on top.
 */
export function mustSetUpTwoFactor(
  user: { role?: string | null; twoFactorEnabled?: boolean | null },
  isProduction: boolean,
  passkeySignIn = false,
): boolean {
  return isProduction && isAdmin(user) && user.twoFactorEnabled !== true && !passkeySignIn;
}

export type RoleChangeError = "self" | "unknownUser";

/**
 * Whether an admin may give `target` the role `role`. Never one's own role: an admin
 * cannot lock themself out, and there is always at least the admin doing the change.
 * Deleted (archived) accounts keep their role frozen.
 */
export function checkRoleChange(
  actorId: string,
  target: { id: string; deletedAt: Date | null } | null,
): RoleChangeError | null {
  if (!target || target.deletedAt) return "unknownUser";
  return target.id === actorId ? "self" : null;
}
