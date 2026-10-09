// Pure role helpers: no Next or DB imports, so they are unit-testable.
export type Role = "CLIENT" | "ADMIN";

export function isAdmin(user: { role?: string | null }): boolean {
  return user.role === "ADMIN";
}
