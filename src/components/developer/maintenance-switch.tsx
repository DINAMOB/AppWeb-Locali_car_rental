import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { setMaintenanceAction } from "@/app/[locale]/developer/actions";
import { InfoList } from "@/components/info-list";
import { BUTTON_DANGER_SOLID, BUTTON_PRIMARY, DESCRIPTION, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { getMaintenance } from "@/server/site-settings";
import { PANEL } from "@/components/admin/console-panel";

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
      // D42: red while the site is closed to customers, green when open.
      <span
        key="state"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${state.on ? "border-danger text-danger bg-danger/10" : "border-success text-success bg-success/10"}`}
      >
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {t(state.on ? "on" : "off")}
      </span>,
    ],
  ];
  if (state.on && state.since) {
    rows.push([t("since"), formatDateTime(format, state.since)]);
    rows.push([t("by"), state.byName ?? "—"]);
  }
  return (
    <section
      aria-labelledby="maintenance"
      className={`${PANEL} space-y-4 p-4 sm:p-5 ${state.on ? "border-l-danger border-l-4" : ""}`}
    >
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
