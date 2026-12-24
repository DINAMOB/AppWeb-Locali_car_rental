// Rights beyond the domains of a staff role (D64): given to a team member by the developer only,
// on /admin/users. The developer holds them all. Pure: the pages, the actions and the tests.

/** Mirrors the Prisma enum SpecialGrant. */
export const SPECIAL_GRANTS = ["DELETE_BOOKINGS"] as const;
export type SpecialGrant = (typeof SPECIAL_GRANTS)[number];

export function holdsGrant(
  user: { role?: string | null; specialGrants?: readonly string[] | null },
  grant: SpecialGrant,
): boolean {
  if (user.role === "DEVELOPER") return true;
  // A grant left on an account that is no longer staff opens nothing.
  if (user.role !== "ADMIN" && user.role !== "OWNER") return false;
  return user.specialGrants?.includes(grant) ?? false;
}
