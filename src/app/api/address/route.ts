import type { NextRequest } from "next/server";
import { ADDRESS_SEARCH_URL, addressQuery, parseAddressResults } from "@/lib/address-search";

/**
 * Address suggestions for the driver form, from the national address base. Open to visitors too:
 * a booking without an account (D37) fills the same form. Caddy limits the request rate. Only the typed address leaves for the IGN service, never who typed it.
 * Any failure gives an empty list: the check helps, it never blocks a form.
 */
export async function GET(request: NextRequest) {
  const q = addressQuery(request.nextUrl.searchParams.get("q"));
  if (!q) return Response.json([]);
  try {
    const url = new URL(ADDRESS_SEARCH_URL);
    url.searchParams.set("q", q);
    url.searchParams.set("limit", "5");
    url.searchParams.set("index", "address");
    const res = await fetch(url, { signal: AbortSignal.timeout(3000), cache: "no-store" });
    if (!res.ok) return Response.json([]);
    return Response.json(parseAddressResults(await res.json()), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json([]);
  }
}
