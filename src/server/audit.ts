import "server-only";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import type { AuditAction, AuditDetails, AuditFilter, AuditTargetType } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

// Who did or looked at what (docs/legal.md sections 3 and 4). Append-only; the retention job
// purges old lines. Details never hold a licence number or other sensitive value.

export type AuditActor = { id: string; name: string };

export type AuditEntry = {
  action: AuditAction;
  targetType: AuditTargetType;
  targetId?: string;
  details?: AuditDetails;
};

/**
 * Writes one line. Pass `tx` to commit it with the change it describes; otherwise call it
 * once the change has succeeded.
 */
export async function logAudit(
  actor: AuditActor,
  entry: AuditEntry,
  tx: Prisma.TransactionClient = prisma,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      // Copy of the name: the line still says who it was once the account is deleted.
      actorName: actor.name,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      details: entry.details,
    },
  });
}

/**
 * Consultation logged from a page Server Component, after the page is sent: the write does
 * not delay rendering. Call it in the dynamic part, after requireAdmin(), with values already
 * read (no request API inside after()).
 */
export function logAuditAfterResponse(actor: AuditActor, entry: AuditEntry): void {
  after(() => logAudit(actor, entry));
}

/** Current role of an account, read before a role change so the line can say from → to. */
export async function roleBeforeChange(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  return user?.role ?? null;
}

export const AUDIT_PAGE_SIZE = 50;

/** Newest first, AUDIT_PAGE_SIZE per page; `nextCursor` is the id to pass for the next page. */
export async function listAuditLog(filter: AuditFilter) {
  const where: Prisma.AuditLogWhereInput = {
    ...((filter.from || filter.to) && { createdAt: { gte: filter.from, lt: filter.to } }),
    ...(filter.action && { action: filter.action }),
    ...(filter.actorId && { actorId: filter.actorId }),
  };
  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AUDIT_PAGE_SIZE + 1,
    ...(filter.cursor && { cursor: { id: filter.cursor }, skip: 1 }),
  });
  const page = rows.slice(0, AUDIT_PAGE_SIZE);
  return {
    rows: page,
    labels: await targetLabels(page),
    nextCursor: rows.length > AUDIT_PAGE_SIZE ? page.at(-1)!.id : null,
  };
}

/** Readable name of each target (customer name, booking reference, plate, invoice number). */
async function targetLabels(rows: { targetType: string; targetId: string | null }[]) {
  const ids = (type: string) => [
    ...new Set(rows.filter((r) => r.targetType === type && r.targetId).map((r) => r.targetId!)),
  ];
  const [users, bookings, vehicles, invoices, discounts] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids("user") } }, select: { id: true, name: true } }),
    prisma.booking.findMany({
      where: { id: { in: ids("booking") } },
      select: { id: true, reference: true },
    }),
    prisma.vehicle.findMany({
      where: { id: { in: ids("vehicle") } },
      select: { id: true, plate: true },
    }),
    prisma.invoice.findMany({
      where: { id: { in: ids("invoice") } },
      select: { id: true, number: true },
    }),
    prisma.discount.findMany({
      where: { id: { in: ids("discount") } },
      select: { id: true, name: true },
    }),
  ]);
  return new Map<string, string>([
    ...users.map((u) => [u.id, u.name] as const),
    ...bookings.map((b) => [b.id, b.reference] as const),
    ...vehicles.map((v) => [v.id, v.plate] as const),
    ...invoices.map((i) => [i.id, i.number] as const),
    ...discounts.map((d) => [d.id, d.name] as const),
  ]);
}

/** Staff who appear in the log, for the actor filter (former admins included). */
export async function listAuditActors() {
  const actors = await prisma.auditLog.groupBy({
    by: ["actorId", "actorName"],
    where: { actorId: { not: null } },
    orderBy: { actorName: "asc" },
  });
  return actors.map((a) => ({ id: a.actorId!, name: a.actorName }));
}
