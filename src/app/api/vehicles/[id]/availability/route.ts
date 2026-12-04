import type { NextRequest } from "next/server";
import { parseRentalSearch } from "@/lib/rental-search";
import { getActiveVehicle, isVehicleFree } from "@/server/vehicles";

/**
 * Is this vehicle free on ?start=&startTime=&end=&endTime=? Called by the vehicle page while
 * the customer picks dates. Public, like the page: only a yes or no, nothing about who booked.
 * Indicative: the database still decides when the booking is created (Booking_no_overlap).
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/vehicles/[id]/availability">,
) {
  const { id } = await ctx.params;
  const search = parseRentalSearch(Object.fromEntries(request.nextUrl.searchParams), new Date());
  if (search.kind !== "valid") return new Response(null, { status: 400 });
  // Also rejects a malformed id, which would make Postgres throw.
  if (!(await getActiveVehicle(id))) return new Response(null, { status: 404 });

  return Response.json(
    { free: await isVehicleFree(id, search, undefined, { readOnly: true }) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
