import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

// Container healthcheck (docker-compose.prod.yml) and external uptime monitor (docs/deploy-ovh.md
// §7 bis): "ok" once the database answers, 503 otherwise. No data, no error text (nothing about
// the stack leaks to whoever calls it), so the route needs no session.

/** Longer than this, the database counts as down: the monitor gets its answer quickly. */
const DATABASE_TIMEOUT_MS = 3000;

const headers = { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" };

export async function GET() {
  await connection();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), DATABASE_TIMEOUT_MS);
      }),
    ]);
    return new Response("ok", { headers });
  } catch (e) {
    console.error("[health] database check failed:", e instanceof Error ? e.message : e);
    return new Response("unavailable", { status: 503, headers });
  } finally {
    clearTimeout(timer);
  }
}
