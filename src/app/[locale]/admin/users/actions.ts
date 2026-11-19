"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminActionState, AdminFormState } from "@/lib/admin-action";
import { logAudit, roleBeforeChange } from "@/server/audit";
import { requireOwner } from "@/server/auth";
import { parsePermissions, parseStaffRoleName } from "@/server/roles";
import { createStaffRole, deleteStaffRole, updateStaffRole } from "@/server/staff-roles";
import { setAdminPermissions, setUserRole } from "@/server/users";

/**
 * Bound to a user and the new grade in the page: into the team (ADMIN, no right yet) or back to
 * CLIENT. The owner only; besides the seed and the console scripts, the only way to name staff
 * (role is input: false in src/lib/auth.ts). Takes effect on the next request.
 */
export async function setUserRoleAction(
  userId: string,
  role: "ADMIN" | "CLIENT",
): Promise<AdminActionState> {
  const { user } = await requireOwner();
  if (!z.uuid().safeParse(userId).success || (role !== "ADMIN" && role !== "CLIENT")) {
    return { error: "invalidForm" };
  }
  const from = await roleBeforeChange(userId);
  const result = await setUserRole(user.id, userId, role);
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "user.role",
    targetType: "user",
    targetId: userId,
    details: { from, to: role },
  });
  refresh();
  return {};
}

/**
 * Form of one admin's rights: a staff role, or "custom" and the ticked boxes, which replace the
 * previous rights. The owner only.
 */
export async function setPermissionsAction(userId: string, formData: FormData): Promise<void> {
  const { user } = await requireOwner();
  if (!z.uuid().safeParse(userId).success) return;
  const roleId = String(formData.get("staffRoleId") ?? "");
  const staffRoleId = z.uuid().safeParse(roleId).success ? roleId : null;
  const permissions = parsePermissions(formData.getAll("permission"));
  const result = await setAdminPermissions(user.id, userId, permissions, staffRoleId);
  if (!result.ok) return;
  await logAudit(user, {
    action: "user.permissions",
    targetType: "user",
    targetId: userId,
    details: { from: result.from, to: result.to, role: result.roleName },
  });
  refresh();
}

/** Reads the role form: a name and the ticked rights. */
function readStaffRole(formData: FormData) {
  const name = parseStaffRoleName(formData.get("name"));
  return name ? { name, permissions: parsePermissions(formData.getAll("permission")) } : null;
}

/** New staff role ("Comptoir": bookings and fleet…). The owner only. */
export async function createStaffRoleAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireOwner();
  const input = readStaffRole(formData);
  if (!input) return { error: "invalidForm" };
  const result = await createStaffRole(user, input.name, input.permissions);
  if (!result.ok) return { error: result.error };
  refresh();
  return { done: true };
}

/** Renames a role or changes its rights, for every admin who has it. The owner only. */
export async function updateStaffRoleAction(
  roleId: string,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireOwner();
  const input = readStaffRole(formData);
  if (!z.uuid().safeParse(roleId).success || !input) return { error: "invalidForm" };
  const result = await updateStaffRole(user, roleId, input.name, input.permissions);
  if (!result.ok) return { error: result.error };
  refresh();
  return { done: true };
}

/** Deletes a role nobody has any more. The owner only. */
export async function deleteStaffRoleAction(roleId: string): Promise<AdminActionState> {
  const { user } = await requireOwner();
  if (!z.uuid().safeParse(roleId).success) return { error: "invalidForm" };
  const result = await deleteStaffRole(user, roleId);
  if (!result.ok) return { error: result.error };
  refresh();
  return {};
}
