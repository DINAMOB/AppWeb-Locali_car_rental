import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { InfoList } from "@/components/info-list";
import { Loading } from "@/components/loading";
import {
  BUTTON_DANGER_SOLID,
  BUTTON_PRIMARY,
  DESCRIPTION,
  PAGE_TITLE,
  SECTION_TITLE,
} from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { requireOwner } from "@/server/auth";
import { getMaintenance } from "@/server/site-settings";
import { setMaintenanceAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("MaintenanceAdmin");
  return { title: t("title") };
}

// Maintenance switch (owner only). While on, visitors and customers see /maintenance and cannot
// book; staff keep the back office. A deployment that stops the server shows the fallback page
// of the web server instead (deploy/maintenance/index.html, docs/deploy-ovh.md).
export default async function MaintenanceAdminPage() {
  const t = await getTranslations("MaintenanceAdmin");
  return (
    <section className="max-w-3xl space-y-8">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className={DESCRIPTION}>{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Switch />
      </Suspense>
    </section>
  );
}

async function Switch() {
  await requireOwner();
  const [t, format, locale, state] = await Promise.all([
    getTranslations("MaintenanceAdmin"),
    getFormatter(),
    getLocale(),
    getMaintenance(),
  ]);
  const rows: [string, React.ReactNode][] = [
    [
      t("state"),
      <span key="state" className={state.on ? "text-danger" : undefined}>
        {t(state.on ? "on" : "off")}
      </span>,
    ],
  ];
  if (state.on && state.since) {
    rows.push([t("since"), format.dateTime(state.since, DATE_TIME_FORMAT)]);
    rows.push([t("by"), state.byName ?? "—"]);
  }
  return (
    <div className="space-y-6">
      <section aria-labelledby="state" className="space-y-4">
        <h2 id="state" className={SECTION_TITLE}>
          {t("stateTitle")}
        </h2>
        <InfoList rows={rows} />
      </section>
      <form action={setMaintenanceAction.bind(null, locale)} className="space-y-3">
        <input type="hidden" name="on" value={state.on ? "false" : "true"} />
        <p className={DESCRIPTION}>{t(state.on ? "offHint" : "onHint")}</p>
        <button type="submit" className={state.on ? BUTTON_PRIMARY : BUTTON_DANGER_SOLID}>
          {t(state.on ? "turnOff" : "turnOn")}
        </button>
      </form>
      <p className="text-sm">
        <Link href="/maintenance" className="text-link underline">
          {t("preview")}
        </Link>
      </p>
    </div>
  );
}
