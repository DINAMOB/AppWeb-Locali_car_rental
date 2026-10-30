// Pure role helpers: no Next or DB imports, so they are unit-testable.
export type Role = "CLIENT" | "ADMIN";

export function isAdmin(user: { role?: string | null }): boolean {
  return user.role === "ADMIN";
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
