import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { redirect } from "@/i18n/navigation";
import { VIEW_AS_COOKIE } from "@/lib/client-environment";
import { getSession } from "@/server/auth";
import { isAdmin } from "@/server/roles";

/**
 * Two separate environments (owner request 2026-12-24): a signed-in team member (admin, owner,
 * developer) is sent to the back office from any customer page. To see the site as a customer,
 * sign out or use a private window. Their own profile and security pages stay open
 * (account/profile, account/security: two-factor set-up), and the links sent by e-mail
 * (documents, signing, unsubscribing) and legal pages too. Not a protection: only a way.
 * "View as a customer" (/admin/site, D66) lifts it for a while: a cookie set by that button.
 */
export function StaffToConsole() {
  return (
    // The session read stays inside Suspense (cacheComponents).
    <Suspense fallback={null}>
      <SendStaffToConsole />
    </Suspense>
  );
}

async function SendStaffToConsole() {
  const [session, jar] = await Promise.all([getSession(), cookies()]);
  if (session && isAdmin(session.user) && jar.get(VIEW_AS_COOKIE)?.value !== "customer") {
    redirect({ href: "/admin", locale: await getLocale() });
  }
  return null;
}
