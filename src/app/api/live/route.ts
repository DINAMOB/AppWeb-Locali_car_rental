import { readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";

// Live updates (src/components/live-updates.tsx). `v` moves whenever a row the pages show is
// written (sequence "live_version", migration 20261119200000_live_version); `build` changes
// with each deployment. Nothing else: no data, so the route needs no session.

/** Id of the running build; null in development, where every save rebuilds anyway. */
const BUILD = (() => {
  if (env.NODE_ENV !== "production") return null;
  try {
    return readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    return null;
  }
})();

export async function GET() {
  const [row] = await prisma.$queryRaw<{ last_value: bigint }[]>`
    SELECT last_value FROM "live_version"`;
  return Response.json(
    { v: String(row?.last_value ?? 0), build: BUILD },
    { headers: { "Cache-Control": "no-store" } },
  );
}
