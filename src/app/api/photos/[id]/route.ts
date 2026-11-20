import type { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { findViewablePhoto } from "@/server/fleet-care";
import { staffRouteAllowed } from "@/server/auth";
import { getObject, StorageUnavailableError } from "@/server/storage";

/**
 * Serves a photo of the private bucket after an access check (findViewablePhoto): staff see
 * all photos, a customer those of their own bookings' condition reports. Anything else,
 * including a photo that exists but is not theirs, is a plain 404.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/photos/[id]">) {
  const { id } = await ctx.params;
  const session = await auth.api.getSession({ headers: request.headers });
  // A malformed id would make Postgres throw.
  if (!session || !z.uuid().safeParse(id).success) return notFound();

  // Every photo: staff of the bookings or the fleet, two-factor done. Anyone else: their own.
  const staff = await staffRouteAllowed(session, ["BOOKINGS", "FLEET"]);
  const photo = await findViewablePhoto({ id: session.user.id, isAdmin: staff }, id);
  if (!photo) return notFound();

  try {
    const object = await getObject(photo.storageKey);
    if (!object) return notFound();
    return new Response(object.body, {
      headers: {
        "Content-Type": photo.contentType,
        ...(object.size !== undefined && { "Content-Length": String(object.size) }),
        // Private: never in a shared cache. A photo never changes once stored.
        "Cache-Control": "private, max-age=86400, immutable",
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
