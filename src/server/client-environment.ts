import "server-only";
import { prisma } from "@/lib/prisma";
import type { SiteMessageToneName, SiteThemeName } from "@/lib/client-environment";
import { type AuditActor, logAudit } from "./audit";

/** What the customer pages show (message, theme), as set in /admin/site (D66). */
export async function getClientEnvironment() {
  const row = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: {
      siteMessageFr: true,
      siteMessageEn: true,
      siteMessageTone: true,
      siteMessageUntil: true,
      siteTheme: true,
    },
  });
  return (
    row ?? {
      siteMessageFr: null,
      siteMessageEn: null,
      siteMessageTone: "INFO" as const,
      siteMessageUntil: null,
      siteTheme: "NONE" as const,
    }
  );
}

/** The message on top of the customer pages; both texts empty = none. Audited. */
export async function setSiteMessage(
  actor: AuditActor,
  input: { fr: string; en: string; tone: SiteMessageToneName; until: Date | null },
): Promise<void> {
  const data = {
    siteMessageFr: input.fr || null,
    siteMessageEn: input.en || null,
    siteMessageTone: input.tone,
    siteMessageUntil: input.until,
    updatedByName: actor.name,
  };
  await prisma.$transaction(async (tx) => {
    await tx.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await logAudit(
      actor,
      {
        action: "site.message",
        targetType: "site",
        details: { shown: !!(input.fr || input.en), until: input.until?.toISOString() ?? null },
      },
      tx,
    );
  });
}

/** The seasonal theme of the customer pages. Audited. */
export async function setSiteTheme(actor: AuditActor, theme: SiteThemeName): Promise<void> {
  const data = { siteTheme: theme, updatedByName: actor.name };
  await prisma.$transaction(async (tx) => {
    await tx.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await logAudit(actor, { action: "site.theme", targetType: "site", details: { theme } }, tx);
  });
}

/** The fleet as the site shows it: each car in the fleet, shown on the site or not. */
export function listSiteFleet() {
  return prisma.vehicle.findMany({
    where: { retiredAt: null },
    select: { id: true, brand: true, model: true, plate: true, active: true, inService: true },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
  });
}
