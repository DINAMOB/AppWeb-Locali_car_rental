import type { NextRequest } from "next/server";
import { checkUnsubscribeLink, unsubscribe } from "@/server/newsletter";

/**
 * One-click unsubscribe from a mail client (List-Unsubscribe-Post, RFC 8058). POST only: mail
 * scanners follow GET links, which must not unsubscribe anyone. People go through /unsubscribe.
 */
export async function POST(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const userId = searchParams.get("u");
  if (!checkUnsubscribeLink(userId, searchParams.get("t"))) {
    return new Response(null, { status: 404 });
  }
  await unsubscribe(userId);
  return new Response(null, { status: 200 });
}
