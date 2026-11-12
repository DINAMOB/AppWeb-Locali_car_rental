import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { exportUserData } from "@/server/data-export";

/**
 * The signed-in customer's own data as JSON (GDPR access and portability), linked from
 * /account/profile. The user id comes from the session only. Never cached.
 */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });

  const now = new Date();
  const data = await exportUserData(session.user.id, now);
  if (!data) return new Response(null, { status: 404 });

  const name = `locali-data-${now.toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
