"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import type { ReportSignState } from "@/components/fleet-care/report-sign-form";
import { parseDrawing } from "@/lib/signature-drawing";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { signatureContext } from "@/server/contracts";
import { signInspection } from "@/server/inspection-signatures";

/**
 * The customer signs a saved condition report on the agency's device (D68), handed over by the
 * staff member signed in, kept as the witness. Bound to the report and its fingerprint.
 */
export async function signReportOnSiteAction(
  bookingId: string,
  inspectionId: string,
  shownDigest: string,
  _prev: ReportSignState,
  formData: FormData,
): Promise<ReportSignState> {
  const { user } = await requireAdmin("BOOKINGS");
  const drawing = parseDrawing(formData.get("drawing"));
  if (!z.uuid().safeParse(bookingId).success || !z.uuid().safeParse(inspectionId).success) {
    return { error: "invalid" };
  }
  if (!drawing) return { error: "invalid" };
  const context = signatureContext(await headers());
  const result = await signInspection(
    bookingId,
    inspectionId,
    { drawing, context, witnessName: user.name },
    shownDigest,
    new Date(),
  );
  if (result === "unavailable") return { error: "invalid" };
  if (result === "signed") {
    await logAudit(user, {
      action: "inspection.signOnSite",
      targetType: "booking",
      targetId: bookingId,
    });
  }
  refresh();
  return result === "changed" ? { error: "changed" } : {};
}
