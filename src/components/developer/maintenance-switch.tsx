import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { setMaintenanceAction } from "@/app/[locale]/developer/actions";
import { InfoList } from "@/components/info-list";
import { BUTTON_DANGER_SOLID, BUTTON_PRIMARY, DESCRIPTION, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { getMaintenance } from "@/server/site-settings";

// Maintenance switch, in the developer space only: a deployment or a fix is the developer's call,
// not the agency's. While on, visitors and customers see /maintenance and cannot book; staff keep
// the back office. A deployment that stops the server shows the web server's fallback page
// instead (deploy/maintenance/index.html, docs/deploy-ovh.md). The caller checks requireDeveloper().
export async function MaintenanceSwitch() {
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
    <section aria-labelledby="maintenance" className="rounded-card space-y-4 border p-4">
      <h2 id="maintenance" className={SECTION_TITLE}>
        {t("title")}
      </h2>
      <p className={DESCRIPTION}>{t("intro")}</p>
      <InfoList rows={rows} />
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
    </section>
  );
}
