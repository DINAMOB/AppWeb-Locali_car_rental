import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { SiteMessageForm, SiteThemeForm } from "@/components/admin/client-environment-forms";
import { PANEL_BODY } from "@/components/admin/console-panel";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { agencyDayAndTime } from "@/lib/rental-search";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { getClientEnvironment, listSiteFleet } from "@/server/client-environment";
import { saveSiteMessageAction, saveSiteThemeAction, setVehicleOnSiteAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("ClientEnvironment");
  return { title: t("title") };
}

/**
 * The customer environment (D66): see the site as a customer, the team's message on top of the
 * customer pages, the seasonal theme, and which cars the site shows. Marketing right.
 */
export default async function ClientEnvironmentPage() {
  const t = await getTranslations("ClientEnvironment");
  return (
    <section className="max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Sections />
      </Suspense>
    </section>
  );
}

async function Sections() {
  await requireAdmin("MARKETING");
  const [t, { can }, env, fleet, locale, { ClientEnvironment, Common, Admin }] = await Promise.all([
    getTranslations("ClientEnvironment"),
    getAdminAccess(),
    getClientEnvironment(),
    listSiteFleet(),
    getLocale(),
    getMessages(),
  ]);
  const fleetRight = can("FLEET");
  // The end typed is the last day shown (the message goes at midnight after it, agency time).
  const until = env.siteMessageUntil
    ? agencyDayAndTime(new Date(env.siteMessageUntil.getTime() - 60_000)).day
    : "";
  return (
    <NextIntlClientProvider messages={{ ClientEnvironment, Common, Admin }}>
      <section aria-labelledby="view-as" className={`${PANEL_BODY} space-y-3`}>
        <h2 id="view-as" className={SECTION_TITLE}>
          {t("viewAs.title")}
        </h2>
        <p className="text-muted text-sm">{t("viewAs.text")}</p>
        {/* A plain post: the customer page then loads afresh (api/view-as). */}
        <form method="post" action="/api/view-as">
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className={BUTTON_PRIMARY}>
            {t("viewAs.button")}
          </button>
        </form>
      </section>

      <section aria-labelledby="message" className={`${PANEL_BODY} space-y-3`}>
        <h2 id="message" className={SECTION_TITLE}>
          {t("message.title")}
        </h2>
        <p className="text-muted text-sm">{t("message.text")}</p>
        <SiteMessageForm
          action={saveSiteMessageAction}
          values={{
            fr: env.siteMessageFr ?? "",
            en: env.siteMessageEn ?? "",
            tone: env.siteMessageTone,
            until,
          }}
        />
      </section>

      <section aria-labelledby="theme" className={`${PANEL_BODY} space-y-3`}>
        <h2 id="theme" className={SECTION_TITLE}>
          {t("theme.title")}
        </h2>
        <p className="text-muted text-sm">{t("theme.text")}</p>
        <SiteThemeForm action={saveSiteThemeAction} current={env.siteTheme} />
      </section>

      <section aria-labelledby="fleet" className={`${PANEL_BODY} space-y-3`}>
        <h2 id="fleet" className={SECTION_TITLE}>
          {t("fleet.title")}
        </h2>
        <p className="text-muted text-sm">{t("fleet.text")}</p>
        <ul className="divide-y border-t">
          {fleet.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
              {fleetRight ? (
                <Link href={`/admin/vehicles/${v.id}`} className="text-link font-medium underline">
                  {v.brand} {v.model}
                </Link>
              ) : (
                <span className="font-medium">
                  {v.brand} {v.model}
                </span>
              )}
              <span className="font-mono">{v.plate}</span>
              <span className={v.active ? "text-success" : "text-muted"}>
                {t(v.active ? "fleet.shown" : "fleet.hidden")}
              </span>
              {v.active && !v.inService && (
                <span className="text-muted">{t("fleet.notOffered")}</span>
              )}
              {fleetRight && (
                <span className="ml-auto">
                  <ActionButton
                    label={t(v.active ? "fleet.hide" : "fleet.show")}
                    action={setVehicleOnSiteAction.bind(null, v.id, !v.active)}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </NextIntlClientProvider>
  );
}
