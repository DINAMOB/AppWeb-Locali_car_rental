import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

// Container healthcheck (docker-compose.prod.yml): answers only once the database does. No data,
// so the route needs no session.

export async function GET() {
  await connection();
  await prisma.$queryRaw`SELECT 1`;
  return new Response("ok", { headers: { "Cache-Control": "no-store" } });
}
