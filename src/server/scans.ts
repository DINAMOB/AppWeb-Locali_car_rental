import "server-only";
import { randomUUID } from "node:crypto";
import {
  checkScanPdf,
  MAX_SCAN_LABEL,
  SCAN_KINDS,
  SCAN_TARGET,
  type ScanKind,
} from "@/lib/document-scan";
import { prisma } from "@/lib/prisma";
import type { AuditActor } from "./audit";
import { deleteObjects, deleteObjectsOrThrow, putObject, StorageUnavailableError } from "./storage";

// Paper documents of a vehicle (D35) or a courtesy booking's order form (D40; docs/storage.md): one PDF
// per document in private storage, built in the browser by DocumentScanner. Callers have run
// requireAdmin(SCAN_PERMISSION[kind]).

export type ScanError =
  "invalidFile" | "tooLarge" | "tooManyPages" | "unknownTarget" | "storageUnavailable" | "notFound";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ScanError };

/**
 * Vehicle papers belong to a vehicle (D35); a partner's order form to its courtesy booking (D40);
 * the driver's licence and identity photos to any booking (D41).
 */
async function targetExists(kind: ScanKind, id: string): Promise<boolean> {
  if (SCAN_TARGET[kind] === "vehicle") return (await prisma.vehicle.count({ where: { id } })) === 1;
  const partnerOnly = kind === "SERVICE_ORDER";
  return (
    (await prisma.booking.count({
      where: { id, ...(partnerOnly && { billedToPartner: true }) },
    })) === 1
  );
}

/** Stores the PDF, then its row; the object is removed again if the row cannot be written. */
export async function saveScan(
  actor: AuditActor,
  input: { kind: ScanKind; targetId: string; label: string | null; pdf: Uint8Array },
  now: Date,
): Promise<Result<{ id: string }>> {
  const check = checkScanPdf(input.pdf);
  if (!check.ok) return check;
  if (!(await targetExists(input.kind, input.targetId))) {
    return { ok: false, error: "unknownTarget" };
  }

  const storageKey = `scans/${now.toISOString().slice(0, 7)}/${randomUUID()}.pdf`;
  try {
    await putObject(storageKey, input.pdf, "application/pdf");
  } catch (e) {
    if (e instanceof StorageUnavailableError) return { ok: false, error: "storageUnavailable" };
    throw e;
  }
  try {
    const row = await prisma.scannedDocument.create({
      data: {
        kind: input.kind,
        storageKey,
        pageCount: check.pages,
        sizeBytes: input.pdf.length,
        label: input.label?.trim().slice(0, MAX_SCAN_LABEL) || null,
        createdById: actor.id,
        createdByName: actor.name,
        createdAt: now,
        ...(SCAN_TARGET[input.kind] === "booking"
          ? { bookingId: input.targetId }
          : { vehicleId: input.targetId }),
      },
      select: { id: true },
    });
    return { ok: true, id: row.id };
  } catch (e) {
    await deleteObjects([storageKey]);
    throw e;
  }
}

const listed = {
  id: true,
  kind: true,
  pageCount: true,
  sizeBytes: true,
  label: true,
  createdAt: true,
  createdByName: true,
} as const;

/** Scans of one vehicle or booking, newest first, limited to the kinds asked for. */
export function listScans(
  target: { vehicleId: string } | { bookingId: string },
  kinds: ScanKind[],
) {
  return prisma.scannedDocument.findMany({
    where: { ...target, kind: { in: kinds } },
    orderBy: { createdAt: "desc" },
    select: listed,
  });
}

/**
 * What the file route needs; the caller checks the right for `kind`. Only the kinds still in use
 * (D35): an older licence or contract scan, waiting for the purge, is never served.
 */
export async function getScan(id: string) {
  const scan = await prisma.scannedDocument.findFirst({
    where: { id, kind: { in: [...SCAN_KINDS] } },
    select: { id: true, kind: true, storageKey: true, vehicleId: true, bookingId: true },
  });
  return scan && { ...scan, kind: scan.kind as ScanKind };
}

/** Removes a scan made by mistake: the file first, so a storage failure keeps the row. */
export async function deleteScan(id: string): Promise<Result<{ kind: ScanKind; target: string }>> {
  const scan = await getScan(id);
  if (!scan) return { ok: false, error: "notFound" };
  try {
    await deleteObjectsOrThrow([scan.storageKey]);
  } catch (e) {
    console.error("[scans] file not deleted:", e instanceof Error ? e.message : e);
    return { ok: false, error: "storageUnavailable" };
  }
  await prisma.scannedDocument.delete({ where: { id } });
  return {
    ok: true,
    kind: scan.kind,
    target: (scan.vehicleId ?? scan.bookingId)!,
  };
}
