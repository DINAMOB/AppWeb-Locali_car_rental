import type { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { SCAN_PERMISSION } from "@/lib/document-scan";
import { staffRouteAllowed } from "@/server/auth";
import { getScan } from "@/server/scans";
import { getObject, StorageUnavailableError } from "@/server/storage";

/**
 * Serves a scanned document (PDF) to staff holding the right for its kind (SCAN_PERMISSION).
 * The partner order form also opens with its signed link (?t=, "partner-order"), sent to the
 * partner with its invoice. Anyone else, and an unknown id, gets a plain 404 (D35).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/scans/[id]">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return notFound();
  const token = request.nextUrl.searchParams.get("t") ?? undefined;
  const byLink = isValidDocumentToken("partner-order", id, token, env.BETTER_AUTH_SECRET);
  const scan = await getScan(id);
  if (!scan) return notFound();
  if (byLink) {
    if (scan.kind !== "SERVICE_ORDER") return notFound();
  } else {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !(await staffRouteAllowed(session, [SCAN_PERMISSION[scan.kind]]))) {
      return notFound();
    }
  }

  try {
    const object = await getObject(scan.storageKey);
    if (!object) return notFound();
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
