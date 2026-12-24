import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { VIEW_AS_COOKIE, VIEW_AS_SECONDS } from "@/lib/client-environment";
import { env } from "@/lib/env";
import { staffRouteAllowed } from "@/server/auth";

/**
 * "View as a customer" (/admin/site, D66): a plain form posted here, so the browser loads the
 * customer page afresh (a Server Action redirect reused the cached home page, which had sent the
 * team member back to the back office). `stop` ends the preview. Same-origin posts only. Redirects
 * from the public address: behind the proxy, request.url is the container's own (0.0.0.0:3000).
 */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(env.BETTER_AUTH_URL).origin) {
    return new Response(null, { status: 403 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response(null, { status: 400 });
  }
  const asked = form.get("locale");
  const locale = hasLocale(routing.locales, asked) ? asked : routing.defaultLocale;
  if (form.get("stop") === "1") {
    const back = NextResponse.redirect(new URL(`/${locale}/admin/site`, env.BETTER_AUTH_URL), 303);
    back.cookies.delete(VIEW_AS_COOKIE);
    return back;
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!(await staffRouteAllowed(session, ["MARKETING"])))
    return new Response(null, { status: 404 });
  const go = NextResponse.redirect(new URL(`/${locale}`, env.BETTER_AUTH_URL), 303);
  go.cookies.set(VIEW_AS_COOKIE, "customer", {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: VIEW_AS_SECONDS,
  });
  return go;
}
