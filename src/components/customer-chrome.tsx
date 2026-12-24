import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { activeSiteMessage, VIEW_AS_COOKIE } from "@/lib/client-environment";
import { getSession } from "@/server/auth";
import { getClientEnvironment } from "@/server/client-environment";
import { isAdmin } from "@/server/roles";
import { CustomerChromeView } from "./customer-chrome-view";

/**
 * Under the header of the customer pages (D66): the "view as a customer" bar of a team member
 * previewing the site and the team's message (the seasonal theme: season-decor.tsx). Hidden in the back office
 * (CustomerChromeView reads the path). Rendered inside Suspense (session, cookie, database).
 */
export async function CustomerChrome() {
  await connection();
  const [env, session, jar, locale, t] = await Promise.all([
    getClientEnvironment(),
    getSession(),
    cookies(),
    getLocale(),
    getTranslations("ClientEnvironment.site"),
  ]);
  const previewing =
    !!session && isAdmin(session.user) && jar.get(VIEW_AS_COOKIE)?.value === "customer";
  const message = activeSiteMessage(env, locale, new Date());
  if (!previewing && !message) return null;
  return (
    <CustomerChromeView
      preview={
        previewing
          ? {
              text: t("previewing"),
              back: t("backToConsole"),
              locale,
            }
          : null
      }
      message={message}
    />
  );
}
