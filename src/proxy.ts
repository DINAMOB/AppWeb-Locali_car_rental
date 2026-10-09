import { getSessionCookie } from "better-auth/cookies";
import { hasLocale } from "next-intl";
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";

const intl = createIntlMiddleware(routing);
const PROTECTED_SECTIONS = new Set(["account", "admin"]);

export default function proxy(request: NextRequest) {
  const [, maybeLocale, section] = request.nextUrl.pathname.split("/");

  // Optimistic check only: the cookie may be expired or forged. Real checks are
  // requireUser()/requireAdmin() in src/server/auth.ts, called by every page and action.
  if (PROTECTED_SECTIONS.has(section) && !getSessionCookie(request)) {
    const locale = hasLocale(routing.locales, maybeLocale) ? maybeLocale : routing.defaultLocale;
    const url = new URL(`/${locale}/sign-in`, request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return intl(request);
}

export const config = {
  // Everything except API routes, Next internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
