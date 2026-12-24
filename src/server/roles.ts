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

/**
 * Back-office access: ADMIN, OWNER and the developer. Everything that was "admin only" before
 * grades existed. The developer's sessions only count through the VPN (src/server/auth.ts).
 */
export function isAdmin(user: RoleHolder): boolean {
  return user.role === "ADMIN" || user.role === "OWNER" || user.role === "DEVELOPER";
}

/**
 * The site's developer (the person who runs the server): every right of the owner plus
 * /developer (maintenance, problem reports). Usable through the VPN only, signed in by it
 * (src/lib/vpn-sign-in.ts). Named from the server console, never from the site.
 */
export function isDeveloper(user: RoleHolder): boolean {
  return user.role === "DEVELOPER";
}

/** The highest grade: every right, and the only one who manages staff. */
export function isOwner(user: RoleHolder): boolean {
  return user.role === "OWNER";
}

/** Every right, managing staff included: the owner and the developer. */
export function hasAllRights(user: RoleHolder): boolean {
  return isOwner(user) || isDeveloper(user);
}

/** Whether a staff member may use an area. OWNER, DEVELOPER: always. ADMIN: when granted. */
export function hasPermission(
  user: RoleHolder & { adminPermissions?: readonly string[] | null },
  permission: AdminPermission,
): boolean {
  if (hasAllRights(user)) return true;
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
  user: {
    role?: string | null;
    twoFactorEnabled?: boolean | null;
    twoFactorOptional?: boolean | null;
  },
  isProduction: boolean,
  passkeySignIn = false,
): boolean {
  return (
    isProduction &&
    isAdmin(user) &&
    !isDeveloper(user) && // the VPN key stands for the second factor (developerAccessAllowed)
    user.twoFactorEnabled !== true &&
    user.twoFactorOptional !== true && // excused by the developer (D29)
    !passkeySignIn
  );
}

/**
 * Whether a developer session may be used. With the VPN configured: a session opened by the VPN
 * sign-in and a request coming through the VPN (a stolen cookie is useless outside it). Without
 * it: development only (local test account), never in production.
 */
export function developerAccessAllowed(o: {
  vpnConfigured: boolean;
  vpnRequest: boolean;
  vpnSession: boolean;
  isProduction: boolean;
}): boolean {
  return o.vpnConfigured ? o.vpnRequest && o.vpnSession : !o.isProduction;
}

export type RoleChangeError = "self" | "unknownUser" | "owner" | "developer" | "unverifiedStaff";

/**
 * Whether the owner may change `target`'s grade, rights or account. Never one's own (the owner
 * cannot lock themself out), never a developer account (scripts/make-developer.ts only).
 * The owner's account: the developer only (`actorIsDeveloper`), else scripts/make-owner.ts.
 * Deleted (archived) accounts keep their role frozen.
 */
export function checkRoleChange(
  actorId: string,
  target: { id: string; deletedAt: Date | null; role?: string | null } | null,
  actorIsDeveloper = false,
): RoleChangeError | null {
  if (!target || target.deletedAt) return "unknownUser";
  if (target.id === actorId) return "self";
  if (isDeveloper(target)) return "developer"; // scripts/make-developer.ts only
  return isOwner(target) && !actorIsDeveloper ? "owner" : null;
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
