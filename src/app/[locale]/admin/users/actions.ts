"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminActionState } from "@/lib/admin-action";
import type { Role } from "@/server/roles";
import { logAudit, roleBeforeChange } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { setUserRole } from "@/server/users";

/**
 * Bound to a user and the new role in the page. The only way to grant ADMIN besides the seed
 * (role is input: false in src/lib/auth.ts). Takes effect on the next request: the session
 * reads the role from the database.
 */
export async function setUserRoleAction(userId: string, role: Role): Promise<AdminActionState> {
  const { user } = await requireAdmin();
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
