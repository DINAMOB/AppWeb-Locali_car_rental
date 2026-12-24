"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminActionState, AdminFormState } from "@/lib/admin-action";
import { logAudit, roleBeforeChange } from "@/server/audit";
import { requireDeveloper, requireOwner } from "@/server/auth";
import { withdrawFormerMemberCalendar } from "@/server/calendar-access";
import { parsePermissions, parseStaffRoleName } from "@/server/roles";
import {
  cancelAccountDeletion,
  deleteUnverifiedAccount,
  deleteVerifiedAccountNow,
  scheduleAccountDeletion,
} from "@/server/account-deletion";
import {
  resetTwoFactor,
  revokeAllSessions,
  setSpecialGrant,
  setTwoFactorOptional,
  sendPasswordResetLink,
  updateAccountIdentity,
} from "@/server/staff-accounts";
import { SPECIAL_GRANTS, type SpecialGrant } from "@/lib/special-grants";
import { createStaffRole, deleteStaffRole, updateStaffRole } from "@/server/staff-roles";
import { setAdminPermissions, setUserRole } from "@/server/users";

/**
 * Bound to a user and the new grade in the page: into the team (ADMIN, no right yet) or back to
 * CLIENT; OWNER and changes to the owner by the developer only (setUserRole). Besides the seed and
 * the console scripts, the only way to name staff (role is input: false in src/lib/auth.ts).
 * Takes effect on the next request.
 */
export async function setUserRoleAction(
  userId: string,
  role: "ADMIN" | "CLIENT" | "OWNER",
): Promise<AdminActionState> {
  const { user } = await requireOwner();
  if (!z.uuid().safeParse(userId).success || !["ADMIN", "CLIENT", "OWNER"].includes(role)) {
    return { error: "invalidForm" };
  }
  const from = await roleBeforeChange(userId);
  const result = await setUserRole(user, userId, role);
  if (!result.ok) return { error: result.error };
  if (role === "CLIENT") await withdrawFormerMemberCalendar(user, userId);
  await logAudit(user, {
    action: "user.role",
    targetType: "user",
    targetId: userId,
    details: { from, to: role },
  });
  for (const id of result.demoted) {
    await logAudit(user, {
      action: "user.role",
      targetType: "user",
      targetId: id,
      details: { from: "OWNER", to: "ADMIN" },
    });
  }
  refresh();
  return {};
}

const identityForm = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().trim().toLowerCase(),
});

/** Name and email of a team member, corrected by the developer. */
export async function updateIdentityAction(
  userId: string,
  _state: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  const parsed = identityForm.safeParse({
    name: formData.get("name"),
    email: String(formData.get("email") ?? "").trim(),
  });
  if (!z.uuid().safeParse(userId).success || !parsed.success) return { error: "invalidForm" };
  const result = await updateAccountIdentity(user.id, userId, parsed.data.name, parsed.data.email);
  if (!result.ok) return { error: result.error };
  if (result.fields.length > 0) {
    await logAudit(user, {
      action: "user.identity",
      targetType: "user",
      targetId: userId,
      details: { fields: result.fields },
    });
  }
  refresh();
  return { done: true };
}

/** Developer only: one click on someone else's account (password link, 2FA off, sign-out). */
async function accountAction(
  userId: string,
  run: (
    actorId: string,
    userId: string,
  ) => Promise<{ ok: true } | { ok: false; error: AdminFormState["error"] }>,
  action: "user.passwordReset" | "user.twoFactorReset" | "user.sessionsRevoked",
): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (!z.uuid().safeParse(userId).success) return { error: "invalidForm" };
  const result = await run(user.id, userId);
  if (!result.ok) return { error: result.error };
  await logAudit(user, { action, targetType: "user", targetId: userId });
  refresh();
  return { done: true };
}

export async function sendPasswordResetAction(userId: string): Promise<AdminFormState> {
  return accountAction(userId, sendPasswordResetLink, "user.passwordReset");
}

export async function resetTwoFactorAction(userId: string): Promise<AdminFormState> {
  return accountAction(userId, resetTwoFactor, "user.twoFactorReset");
}

/** Developer only: the second factor optional (true) or required again (false) for an admin. */
export async function setTwoFactorOptionalAction(
  userId: string,
  optional: boolean,
): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (!z.uuid().safeParse(userId).success || typeof optional !== "boolean") {
    return { error: "invalidForm" };
  }
  const result = await setTwoFactorOptional(user.id, userId, optional);
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "user.twoFactorOptional",
    targetType: "user",
    targetId: userId,
    details: { optional },
  });
  refresh();
  return { done: true };
}

export async function revokeSessionsAction(userId: string): Promise<AdminFormState> {
  return accountAction(userId, revokeAllSessions, "user.sessionsRevoked");
}

/**
 * Form of one admin's rights: a staff role, or "custom" and the ticked boxes, which replace the
 * previous rights. The owner only.
 */
export async function setPermissionsAction(
  userId: string,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireOwner();
  if (!z.uuid().safeParse(userId).success) return { error: "invalidForm" };
  const roleId = String(formData.get("staffRoleId") ?? "");
  const staffRoleId = z.uuid().safeParse(roleId).success ? roleId : null;
  const permissions = parsePermissions(formData.getAll("permission"));
  const result = await setAdminPermissions(user.id, userId, permissions, staffRoleId);
  // Said, never silent: back to customer in another tab meanwhile, role deleted, owner…
  if (!result.ok) {
    return { error: result.error === "notStaff" ? "statusChanged" : result.error };
  }
  await logAudit(user, {
    action: "user.permissions",
    targetType: "user",
    targetId: userId,
    details: { from: result.from, to: result.to, role: result.roleName },
  });
  refresh();
  return { done: true };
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

/** Developer only: a customer whose email was never verified, deleted now. */
export async function deleteUnverifiedAction(userId: string): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (!z.uuid().safeParse(userId).success) return { error: "invalidForm" };
  const result = await deleteUnverifiedAccount(userId, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "user.delete",
    targetType: "user",
    targetId: userId,
    details: { unverified: true },
  });
  refresh();
  return { done: true };
}

/** Developer only: a verified customer, deleted in 48 h; warned by email now. */
export async function scheduleDeletionAction(userId: string): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (!z.uuid().safeParse(userId).success) return { error: "invalidForm" };
  const result = await scheduleAccountDeletion(userId, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "user.deletionScheduled",
    targetType: "user",
    targetId: userId,
    details: { at: result.at.toISOString() },
  });
  refresh();
  return { done: true };
}

/** Developer only: a verified customer deleted now, without the 48 h; told by email once done. */
export async function deleteVerifiedNowAction(userId: string): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (!z.uuid().safeParse(userId).success) return { error: "invalidForm" };
  const result = await deleteVerifiedAccountNow(userId, new Date());
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "user.delete",
    targetType: "user",
    targetId: userId,
    details: { immediate: true },
  });
  refresh();
  return { done: true };
}

/** Developer only: the planned deletion is called off. */
export async function cancelDeletionAction(userId: string): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (!z.uuid().safeParse(userId).success) return { error: "invalidForm" };
  const result = await cancelAccountDeletion(userId);
  if (!result.ok) return { error: result.error };
  await logAudit(user, { action: "user.deletionCancelled", targetType: "user", targetId: userId });
  refresh();
  return { done: true };
}

/** Developer only: gives (on) or takes back a special right of a team member (D64). */
export async function setSpecialGrantAction(
  userId: string,
  grant: SpecialGrant,
  on: boolean,
): Promise<AdminFormState> {
  const { user } = await requireDeveloper();
  if (
    !z.uuid().safeParse(userId).success ||
    !(SPECIAL_GRANTS as readonly string[]).includes(grant) ||
    typeof on !== "boolean"
  ) {
    return { error: "invalidForm" };
  }
  const result = await setSpecialGrant(user.id, userId, grant, on);
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "user.specialGrant",
    targetType: "user",
    targetId: userId,
    details: { grant, on },
  });
  refresh();
  return { done: true };
}
