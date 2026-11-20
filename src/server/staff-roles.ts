import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { AuditActor } from "./audit";
import { logAudit } from "./audit";
import type { AdminPermission } from "./roles";

// Staff roles: named sets of rights the owner makes and gives to admins (/admin/users). The
// caller ran requireOwner(). Every change is audited.

export type StaffRoleError = "nameTaken" | "roleInUse" | "unknownRole";

/** All roles, by name, with how many admins have each. */
export function listStaffRoles() {
  return prisma.staffRole.findMany({
    select: { id: true, name: true, permissions: true, _count: { select: { users: true } } },
    orderBy: { name: "asc" },
  });
}

const isNameTaken = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createStaffRole(
  actor: AuditActor,
  name: string,
  permissions: AdminPermission[],
): Promise<{ ok: true } | { ok: false; error: StaffRoleError }> {
  try {
    await prisma.$transaction(async (tx) => {
      const role = await tx.staffRole.create({ data: { name, permissions } });
      await logAudit(
        actor,
        {
          action: "staffRole.create",
          targetType: "staffRole",
          targetId: role.id,
          details: { name, to: permissions },
        },
        tx,
      );
    });
    return { ok: true };
  } catch (e) {
    if (isNameTaken(e)) return { ok: false, error: "nameTaken" };
    throw e;
  }
}

/** New name and rights; every admin who has the role gets them on their next request. */
export async function updateStaffRole(
  actor: AuditActor,
  id: string,
  name: string,
  permissions: AdminPermission[],
): Promise<{ ok: true } | { ok: false; error: StaffRoleError }> {
  const before = await prisma.staffRole.findUnique({ where: { id } });
  if (!before) return { ok: false, error: "unknownRole" };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.staffRole.update({ where: { id }, data: { name, permissions } });
      await logAudit(
        actor,
        {
          action: "staffRole.update",
          targetType: "staffRole",
          targetId: id,
          details: { name, from: before.permissions, to: permissions },
        },
        tx,
      );
    });
    return { ok: true };
  } catch (e) {
    if (isNameTaken(e)) return { ok: false, error: "nameTaken" };
    throw e;
  }
}

/** Refused while an admin still has it: nobody loses rights without the owner choosing new ones. */
export async function deleteStaffRole(
  actor: AuditActor,
  id: string,
): Promise<{ ok: true } | { ok: false; error: StaffRoleError }> {
  const role = await prisma.staffRole.findUnique({
    where: { id },
    select: { name: true, _count: { select: { users: true } } },
  });
  if (!role) return { ok: false, error: "unknownRole" };
  if (role._count.users > 0) return { ok: false, error: "roleInUse" };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.staffRole.delete({ where: { id } });
      await logAudit(
        actor,
        {
          action: "staffRole.delete",
          targetType: "staffRole",
          targetId: id,
          details: { name: role.name },
        },
        tx,
      );
    });
  } catch (e) {
    // Given to someone between the check and the delete (onDelete: Restrict).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") {
      return { ok: false, error: "roleInUse" };
    }
    throw e;
  }
  return { ok: true };
}
