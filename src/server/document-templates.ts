import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import {
  templateInForce,
  type DocumentTemplateContent,
  type TemplateInForce,
} from "@/lib/document-template";
import { prisma } from "@/lib/prisma";
import { logAudit, type AuditActor } from "./audit";

// Versions of the look and wording of the PDF documents (D61, src/lib/document-template.ts).
// Append-only: publishing writes a new version, a document renders with the one in force at its
// own date.

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * The version in force at `at` (a contract's createdAt, an invoice's issuedAt), or the default.
 * Takes `tx` so createContract reads it inside the booking transaction.
 */
export async function getDocumentTemplateAt(at: Date, db: Db = prisma): Promise<TemplateInForce> {
  // The newest few before `at`: one unreadable row (written by a newer app) falls back to the
  // previous one rather than to the default.
  const rows = await db.documentTemplate.findMany({
    where: { publishedAt: { lte: at } },
    orderBy: [{ publishedAt: "desc" }, { version: "desc" }],
    take: 5,
    select: { version: true, publishedAt: true, content: true },
  });
  return templateInForce(rows, at);
}

/** The version in force now: one query per request. */
export const getCurrentDocumentTemplate = cache(() => getDocumentTemplateAt(new Date()));

/** The last 50 versions, newest first (back office history). */
export function listDocumentTemplates() {
  return prisma.documentTemplate.findMany({
    orderBy: { version: "desc" },
    take: 50,
    select: { id: true, version: true, note: true, publishedAt: true, publishedByName: true },
  });
}

/** One version, for the preview of an old one (back office history). */
export async function getDocumentTemplateVersion(version: number) {
  return prisma.documentTemplate.findUnique({
    where: { version },
    select: { version: true, publishedAt: true, content: true },
  });
}

/**
 * Publishes a new version: from now on, new documents use it (and new contracts copy its texts
 * and clauses). Numbered after the last one; two staff publishing at once hit the unique
 * version, the second retries once. Audit line in the same transaction.
 */
export async function publishDocumentTemplate(
  actor: AuditActor,
  content: DocumentTemplateContent,
  note: string | null,
): Promise<{ ok: true; version: number }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const last = await tx.documentTemplate.aggregate({ _max: { version: true } });
        const version = (last._max.version ?? 0) + 1;
        const created = await tx.documentTemplate.create({
          data: {
            version,
            content,
            note,
            publishedById: actor.id,
            publishedByName: actor.name,
          },
          select: { id: true },
        });
        await logAudit(
          actor,
          {
            action: "documents.publish",
            targetType: "documentTemplate",
            targetId: created.id,
            details: { version },
          },
          tx,
        );
        return { ok: true as const, version };
      });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt >= 1) throw e;
    }
  }
}
