import type { NextRequest } from "next/server";
import { communeLookup, communeUrls, parseCommunes } from "@/lib/commune-search";
import { auth } from "@/lib/auth";

/**
 * Postcode and city suggestions for the driver form (signed-in users, like /api/address).
 * Only the typed postcode or city leaves for geo.api.gouv.fr, never who typed it.
 * Any failure gives an empty list: the help never blocks a form.
 */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json([], { status: 401 });
  const params = request.nextUrl.searchParams;
  const lookup = communeLookup(params.get("kind"), params.get("q"));
  if (!lookup) return Response.json([]);
  try {
    const answers = await Promise.all(
      communeUrls(lookup).map(async (url) => {
        const res = await fetch(url, { signal: AbortSignal.timeout(3000), cache: "no-store" });
        return res.ok ? ((await res.json()) as unknown[]) : [];
      }),
    );
    return Response.json(parseCommunes(answers.flat(), lookup), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json([]);
  }
}
