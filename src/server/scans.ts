import "server-only";
import { randomUUID } from "node:crypto";
import {
  MAX_SCAN_BYTES,
  MAX_SCAN_LABEL,
  MAX_SCAN_PAGES,
  SCAN_KINDS,
  SCAN_TARGET,
  type ScanKind,
} from "@/lib/document-scan";
import { prisma } from "@/lib/prisma";
import { sniffUploadType } from "@/lib/uploads";
import type { AuditActor } from "./audit";
import { deleteObjects, deleteObjectsOrThrow, putObject, StorageUnavailableError } from "./storage";

// Paper documents of a vehicle (D35) or a courtesy booking's order form (D40; docs/storage.md): one PDF
// per document in private storage, built in the browser by DocumentScanner. Callers have run
// requireAdmin(SCAN_PERMISSION[kind]).

export type ScanError =
  "invalidFile" | "tooLarge" | "tooManyPages" | "unknownTarget" | "storageUnavailable" | "notFound";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ScanError };

/** Pages of a PDF: each page object says "/Type /Page" (the tree says "/Pages"). */
export function countPdfPages(text: string): number {
  return text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
}

/**
 * What a PDF must not contain to be stored and shown inline to staff: scripts, actions run on
 * opening, launched programs, attached files. The scanner never writes any of these.
 */
const ACTIVE_CONTENT = /\/(JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|RichMedia|XFA)\b/;

/** Checks the file is a plain PDF of image pages; returns its page count. */
export function checkScanPdf(bytes: Uint8Array): Result<{ pages: number }> {
  if (bytes.length === 0 || sniffUploadType(bytes.subarray(0, 8)) !== "application/pdf") {
    return { ok: false, error: "invalidFile" };
  }
  if (bytes.length > MAX_SCAN_BYTES) return { ok: false, error: "tooLarge" };
  const text = new TextDecoder("latin1").decode(bytes);
  if (ACTIVE_CONTENT.test(text)) return { ok: false, error: "invalidFile" };
  const pages = countPdfPages(text);
  if (pages === 0) return { ok: false, error: "invalidFile" };
  if (pages > MAX_SCAN_PAGES) return { ok: false, error: "tooManyPages" };
  return { ok: true, pages };
}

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

export type ScanListItem = Awaited<ReturnType<typeof listScans>>[number];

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
