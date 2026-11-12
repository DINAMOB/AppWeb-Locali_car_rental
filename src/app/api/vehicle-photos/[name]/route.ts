import { getObject, StorageUnavailableError } from "@/server/storage";
import { vehiclePhotoKey } from "@/server/vehicle-photos";

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * Public photo of a vehicle. The name is checked against the exact form saveVehiclePhoto gives,
 * so nothing outside the vehicles/ prefix of the private bucket can be asked for.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/vehicle-photos/[name]">) {
  const { name } = await ctx.params;
  const match = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$/.exec(name);
  if (!match) return new Response(null, { status: 404 });
  try {
    const object = await getObject(vehiclePhotoKey(name));
    if (!object) return new Response(null, { status: 404 });
    return new Response(object.body, {
      headers: {
        "Content-Type": CONTENT_TYPES[match[1]],
        ...(object.size !== undefined && { "Content-Length": String(object.size) }),
        // A replaced photo gets a new name: this one never changes.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (e) {
    if (e instanceof StorageUnavailableError) return new Response(null, { status: 503 });
    throw e;
  }
}
