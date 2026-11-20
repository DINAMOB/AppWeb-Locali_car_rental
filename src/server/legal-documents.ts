import "server-only";
import { cache } from "react";
import { z } from "zod";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { LEGAL_FIELDS, LEGAL_INFO, type LegalInfo } from "@/lib/legal-info";
import { prisma } from "@/lib/prisma";
import {
  isLaterVersion,
  TERMS,
  termsFromMessages,
  type TermsSection,
  type TermsText,
} from "@/lib/terms";
import { logAudit, type AuditActor } from "./audit";

// Legal documents staff edit from /admin/legal (LEGAL right): the publisher details and the
// rental terms. Contracts and invoices copy them when issued, so an edit never changes a
// document already given to a customer.

const sectionSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  paragraphs: z.array(z.string().min(1)).min(1),
});
const contentSchema = z.object({
  fr: z.array(sectionSchema).min(1),
  en: z.array(sectionSchema).min(1),
});

/** Text of the terms before any publication from the back office (messages/<locale>.json). */
function builtInTerms(): TermsText {
  return {
    ...TERMS,
    sections: { fr: termsFromMessages(fr), en: termsFromMessages(en) },
  };
}

/** YYYY-MM-DD of an instant, in agency time (Réunion, UTC+4). */
const agencyDay = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion" }).format(at);

/** The terms in force: the newest published version, or the built-in text. One query per request. */
export const getCurrentTerms = cache(async (): Promise<TermsText> => {
  const row = await prisma.termsVersion.findFirst({
    orderBy: { publishedAt: "desc" },
    select: { version: true, draft: true, content: true, publishedAt: true },
  });
  if (!row) return builtInTerms();
  const content = contentSchema.safeParse(row.content);
  // Written by publishTerms only; an unreadable row must not take the terms page down.
  if (!content.success) return builtInTerms();
  return {
    version: row.version,
    date: agencyDay(row.publishedAt),
    draft: row.draft,
    sections: content.data,
  };
});

/** Every published version, newest first, for the back office history. */
export function listTermsVersions() {
  return prisma.termsVersion.findMany({
    orderBy: { publishedAt: "desc" },
    select: { id: true, version: true, draft: true, publishedAt: true, publishedByName: true },
  });
}

export type PublishTermsError = "versionNotLater" | "versionTaken";

/**
 * Publishes a new version: from now on, new bookings accept it and their contracts copy it.
 * The version must come after the one in force. Audit line in the same transaction.
 */
export async function publishTerms(
  actor: AuditActor,
  input: { version: string; draft: boolean; sections: { fr: TermsSection[]; en: TermsSection[] } },
): Promise<{ ok: true } | { ok: false; error: PublishTermsError }> {
  const current = await getCurrentTerms();
  if (!isLaterVersion(input.version, current.version)) {
    return { ok: false, error: "versionNotLater" };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const created = await tx.termsVersion.create({
        data: {
          version: input.version,
          draft: input.draft,
          content: input.sections,
          publishedById: actor.id,
          publishedByName: actor.name,
        },
        select: { id: true },
      });
      await logAudit(
        actor,
        {
          action: "terms.publish",
          targetType: "terms",
          targetId: created.id,
          details: { from: current.version, to: input.version, draft: input.draft },
        },
        tx,
      );
    });
  } catch (e) {
    // Two staff publishing the same number at once: the unique index decides.
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "versionTaken" };
    throw e;
  }
  return { ok: true };
}

/** Publisher details in force: the saved row, or LEGAL_INFO before the first save. */
export const getLegalInfo = cache(async (): Promise<LegalInfo> => {
  const row = await prisma.legalSettings.findUnique({ where: { id: 1 } });
  if (!row) return { ...LEGAL_INFO };
  return Object.fromEntries(LEGAL_FIELDS.map((f) => [f, row[f]])) as LegalInfo;
});

/** Replaces the publisher details; empty fields become "to be completed". Audited. */
export async function saveLegalInfo(actor: AuditActor, info: LegalInfo): Promise<void> {
  const before = await getLegalInfo();
  const changed = LEGAL_FIELDS.filter((f) => before[f] !== info[f]);
  if (changed.length === 0) return;
  await prisma.$transaction(async (tx) => {
    await tx.legalSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...info, updatedByName: actor.name },
      update: { ...info, updatedByName: actor.name },
    });
    await logAudit(
      actor,
      { action: "legal.update", targetType: "legal", details: { fields: changed } },
      tx,
    );
  });
}
