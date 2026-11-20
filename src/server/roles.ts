// Pure role helpers: no Next or DB imports, so they are unit-testable.
export type Role = "CLIENT" | "ADMIN" | "OWNER" | "DEVELOPER";

/** Back-office areas an ADMIN may be granted (AdminPermission in prisma/schema.prisma). */
export const ADMIN_PERMISSIONS = [
  "BOOKINGS",
  "FLEET",
  "PAYMENTS",
  "CUSTOMERS",
  "MARKETING",
  "LEGAL",
  "AUDIT",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

type RoleHolder = { role?: string | null };

/** Staff: ADMIN or OWNER. Everything that was "admin only" before grades existed. */
export function isAdmin(user: RoleHolder): boolean {
  return user.role === "ADMIN" || user.role === "OWNER";
}

/**
 * The site's developer: not staff. No back office page, no customer, vehicle or booking data;
 * only the team's problem reports (/developer). Named from the server console, never by the owner.
 */
export function isDeveloper(user: RoleHolder): boolean {
  return user.role === "DEVELOPER";
}

/** The highest grade: every right, and the only one who manages staff. */
export function isOwner(user: RoleHolder): boolean {
  return user.role === "OWNER";
}

/** Whether a staff member may use an area. OWNER: always. ADMIN: when granted. */
export function hasPermission(
  user: RoleHolder & { adminPermissions?: readonly string[] | null },
  permission: AdminPermission,
): boolean {
  if (isOwner(user)) return true;
  return user.role === "ADMIN" && (user.adminPermissions ?? []).includes(permission);
}

/** Keeps known rights only, each once, in the canonical order (form input from the browser). */
export function parsePermissions(values: readonly unknown[]): AdminPermission[] {
  return ADMIN_PERMISSIONS.filter((p) => values.includes(p));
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
  return (
    isProduction &&
    (isAdmin(user) || isDeveloper(user)) &&
    user.twoFactorEnabled !== true &&
    !passkeySignIn
  );
}

export type RoleChangeError = "self" | "unknownUser" | "owner" | "developer";

/**
 * Whether the owner may change `target`'s grade or rights. Never one's own (the owner cannot
 * lock themself out), never the owner's (handed over with scripts/make-owner.ts only).
 * Deleted (archived) accounts keep their role frozen.
 */
export function checkRoleChange(
  actorId: string,
  target: { id: string; deletedAt: Date | null; role?: string | null } | null,
): RoleChangeError | null {
  if (!target || target.deletedAt) return "unknownUser";
  if (target.id === actorId) return "self";
  if (isDeveloper(target)) return "developer"; // scripts/make-developer.ts only
  return isOwner(target) ? "owner" : null;
}

/**
 * Rights an admin actually has: those of their StaffRole when they have one (editing the role
 * changes everyone who has it), else the boxes ticked for them alone.
 */
export function effectivePermissions(user: {
  adminPermissions: readonly AdminPermission[];
  staffRole?: { permissions: readonly AdminPermission[] } | null;
}): AdminPermission[] {
  return [...(user.staffRole ? user.staffRole.permissions : user.adminPermissions)];
}

export const STAFF_ROLE_NAME_MAX = 40;

/** Name of a staff role from the owner's form: trimmed, single spaces. Null: empty or too long. */
export function parseStaffRoleName(value: unknown): string | null {
  const name = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  return name && name.length <= STAFF_ROLE_NAME_MAX ? name : null;
}
