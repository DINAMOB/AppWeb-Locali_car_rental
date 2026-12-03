import { prisma } from "@/lib/prisma";

// Live updates (src/components/live-updates.tsx). `v` moves whenever a row the pages show is
// written (sequence "live_version", migration 20261119200000_live_version). Nothing else: no
// data, so the route needs no session.

export async function GET() {
  const [row] = await prisma.$queryRaw<{ last_value: bigint }[]>`
    SELECT last_value FROM "live_version"`;
  return Response.json(
    { v: String(row?.last_value ?? 0) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
