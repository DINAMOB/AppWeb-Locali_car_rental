"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { isScanKind, SCAN_PERMISSION, SCAN_TARGET, type ScanKind } from "@/lib/document-scan";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { deleteScan, getScan, saveScan, type ScanError } from "@/server/scans";

export type ScanActionState = { error?: ScanError | "invalidForm"; saved?: number };

const isId = (v: unknown): v is string => z.uuid().safeParse(v).success;

/**
 * Bound to the kind and to the customer, booking or vehicle of the page. The PDF comes from
 * DocumentScanner (field "file"); the optional label from the form.
 */
export async function saveScanAction(
  kind: ScanKind,
  targetId: string,
  prev: ScanActionState,
  formData: FormData,
): Promise<ScanActionState> {
  if (!isScanKind(kind)) return { error: "invalidForm" };
  const { user } = await requireAdmin(SCAN_PERMISSION[kind]);
  const file = formData.get("file");
  if (!isId(targetId) || !(file instanceof File)) return { error: "invalidForm" };
  const label = formData.get("label");

  const result = await saveScan(
    user,
    {
      kind,
      targetId,
      label: typeof label === "string" ? label : null,
      pdf: new Uint8Array(await file.arrayBuffer()),
    },
    new Date(),
  );
  if (!result.ok) return { error: result.error };
  // The kind only: never the label (a supplier name is fine, but the rule stays simple).
  await logAudit(user, {
    action: "scan.create",
    targetType: SCAN_TARGET[kind],
    targetId,
    details: { kind },
  });
  refresh();
  return { saved: (prev.saved ?? 0) + 1 };
}

/** A scan made by mistake (wrong page, wrong customer). */
export async function deleteScanAction(scanId: string): Promise<ScanActionState> {
  if (!isId(scanId)) return { error: "invalidForm" };
  const scan = await getScan(scanId);
  if (!scan) return { error: "notFound" };
  const { user } = await requireAdmin(SCAN_PERMISSION[scan.kind]);
  const result = await deleteScan(scanId);
  if (!result.ok) return { error: result.error };
  await logAudit(user, {
    action: "scan.delete",
    targetType: SCAN_TARGET[result.kind],
    targetId: result.target,
    details: { kind: result.kind },
  });
  refresh();
  return {};
}
