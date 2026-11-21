import { getSessionCookie } from "better-auth/cookies";
import { hasLocale } from "next-intl";
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { closedForMaintenance, MAINTENANCE_CHECK_MS } from "@/lib/site-maintenance";
import { getMaintenance } from "@/server/site-settings";
import { isVpnRequest } from "@/server/vpn";

const intl = createIntlMiddleware(routing);
const PROTECTED_SECTIONS = new Set(["account", "admin", "developer"]);

let maintenanceMemo = { on: false, checkedAt: 0 };

/** Maintenance switch, read at most every MAINTENANCE_CHECK_MS. Database down: stays open. */
async function maintenanceOn(): Promise<boolean> {
  const now = Date.now();
  if (now - maintenanceMemo.checkedAt < MAINTENANCE_CHECK_MS) return maintenanceMemo.on;
  try {
    maintenanceMemo = { on: (await getMaintenance()).on, checkedAt: now };
  } catch (e) {
    // Fails open (the site stays up), but loudly: a switch that silently does nothing is worse.
    console.error(
      "[maintenance] state not read, site left open:",
      e instanceof Error ? e.message : e,
    );
    maintenanceMemo = { on: false, checkedAt: now };
  }
  return maintenanceMemo.on;
}

export default async function proxy(request: NextRequest) {
  const [, maybeLocale, section, page] = request.nextUrl.pathname.split("/");
  // Through the developer VPN (src/server/vpn.ts): the developer sees the real site during
  // maintenance, and is signed in without a password.
  const vpn = isVpnRequest(request.headers);

  // Maintenance (src/lib/site-maintenance.ts): the page is replaced, its URL kept, with a 503 so
  // search engines come back later. Forms posted meanwhile (Server Actions) are refused too.
  if (
    hasLocale(routing.locales, maybeLocale) &&
    closedForMaintenance(section, page) &&
    !vpn &&
    (await maintenanceOn())
  ) {
    return NextResponse.rewrite(new URL(`/${maybeLocale}/maintenance`, request.url), {
      status: 503,
      headers: { "Retry-After": "3600", "Cache-Control": "no-store" },
    });
  }

  // Optimistic check only: the cookie may be expired or forged. Real checks are
  // requireUser()/requireAdmin() in src/server/auth.ts, called by every page and action.
  if (PROTECTED_SECTIONS.has(section) && !getSessionCookie(request)) {
    if (vpn && (section === "developer" || section === "admin")) {
      const url = new URL("/api/auth/vpn-sign-in", request.url);
      url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
      return NextResponse.redirect(url);
    }
    const locale = hasLocale(routing.locales, maybeLocale) ? maybeLocale : routing.defaultLocale;
    const url = new URL(`/${locale}/sign-in`, request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  return intl(request);
}

export const config = {
  // Everything except API routes, Next internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
