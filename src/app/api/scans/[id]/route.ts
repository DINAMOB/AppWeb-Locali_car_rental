import type { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { SCAN_PERMISSION } from "@/lib/document-scan";
import { logAudit } from "@/server/audit";
import { staffRouteAllowed } from "@/server/auth";
import { getScan } from "@/server/scans";
import { getObject, StorageUnavailableError } from "@/server/storage";

/**
 * Serves a scanned document (PDF) to staff holding the right for its kind (SCAN_PERMISSION).
 * Anyone else, and an unknown id, gets a plain 404. Opening a licence scan is logged, like
 * reading a licence number (license.view).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/scans/[id]">) {
  const { id } = await ctx.params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !z.uuid().safeParse(id).success) return notFound();
  const scan = await getScan(id);
  if (!scan || !(await staffRouteAllowed(session, [SCAN_PERMISSION[scan.kind]]))) {
    return notFound();
  }

  try {
    const object = await getObject(scan.storageKey);
    if (!object) return notFound();
    if (scan.kind === "LICENSE") {
      await logAudit(
        { id: session.user.id, name: session.user.name },
        { action: "license.view", targetType: "user", targetId: scan.userId! },
      );
    }
    return new Response(object.body, {
      headers: {
        "Content-Type": "application/pdf",
        ...(object.size !== undefined && { "Content-Length": String(object.size) }),
        "Content-Disposition": `inline; filename="${scan.kind.toLowerCase()}-${scan.id.slice(0, 8)}.pdf"`,
        // Personal documents: never kept by a cache, not even the browser's.
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof StorageUnavailableError) return new Response(null, { status: 503 });
    throw e;
  }
}

function notFound() {
  return new Response(null, { status: 404 });
}
