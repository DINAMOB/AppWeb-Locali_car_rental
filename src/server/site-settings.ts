import "server-only";
import { prisma } from "@/lib/prisma";
import type { AuditActor } from "./audit";
import { logAudit } from "./audit";

export type MaintenanceState = { on: boolean; since: Date | null; byName: string | null };

/** Current state, read fresh (the proxy keeps its own short memo). */
export async function getMaintenance(): Promise<MaintenanceState> {
  const row = await prisma.siteSettings.findUnique({ where: { id: 1 } });
  return {
    on: row?.maintenance ?? false,
    since: row?.maintenanceSince ?? null,
    byName: row?.updatedByName ?? null,
  };
}

/** Developer only (the caller ran requireDeveloper(), /developer). Audited. */
export async function setMaintenance(actor: AuditActor, on: boolean, now: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const data = { maintenance: on, maintenanceSince: on ? now : null, updatedByName: actor.name };
    await tx.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await logAudit(actor, { action: "site.maintenance", targetType: "site", details: { on } }, tx);
  });
}

export type AgencySignature = { drawing: string; byName: string | null; at: Date | null };

/** Locali's signature for the agency, drawn once by the owner; null until then. */
export async function getAgencySignature(): Promise<AgencySignature | null> {
  const row = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { agencySignature: true, agencySignatureByName: true, agencySignatureAt: true },
  });
  if (!row?.agencySignature) return null;
  return {
    drawing: row.agencySignature,
    byName: row.agencySignatureByName,
    at: row.agencySignatureAt,
  };
}

/**
 * Owner only (the caller ran requireOwner()), drawing already checked (parseDrawing). Audited.
 * Contracts already signed keep the signature they were signed with.
 */
export async function setAgencySignature(
  actor: AuditActor,
  drawing: string,
  now: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const data = {
      agencySignature: drawing,
      agencySignatureByName: actor.name,
      agencySignatureAt: now,
    };
    await tx.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await logAudit(actor, { action: "site.agencySignature", targetType: "site" }, tx);
  });
}
