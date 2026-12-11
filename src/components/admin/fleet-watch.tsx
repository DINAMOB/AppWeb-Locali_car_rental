import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { listMaintenance } from "@/server/agenda";
import { holdState, type VehicleHold } from "@/lib/vehicle-state";
import { ROW_ACTION, ROW_ACTION_URGENT, ROW_LINK, Plate, CheckIcon } from "./agenda-parts";

// The fleet blocks of the dashboard: the "Fleet" tab (FleetWatch) and the cars to service
// (FleetMaintenance). The page has run requireAdmin and checked FLEET.

/** How many cars the "Fleet" tab lists: its badge. */
export async function countFleetWatch(now: Date) {
  const fleet = await listMaintenance(now);
  // Cars concerned (one car may have several alerts), as on the vehicles list.
  return fleet.filter((m) => m.alerts.length > 0 || !m.inService || m.majorDamage).length;
}

type FleetCategory = "release" | "damage" | "inspection" | "service";
const FLEET_CATEGORIES: FleetCategory[] = ["release", "damage", "inspection", "service"];

/**
 * The "Fleet" tab of the dashboard: every car that needs the agency, sorted into its own
 * category (to put back in service, kept in by a damage, inspection, servicing),
 * with a count per category at the top. The page has run requireAdmin and checked FLEET.
 */
export async function FleetWatch({ now }: { now: Date }) {
  const [t, ts, format, fleet] = await Promise.all([
    getTranslations("Agenda"),
    getTranslations("Admin.vehicleState"),
    getFormatter(),
    listMaintenance(now),
  ]);
  /** Waiting after a return: to put back in service; else the reason chosen by staff (D49). */
  const holdText = (hold: VehicleHold | null) =>
    !hold || hold === "WAITING" ? t("toRelease") : ts(holdState(hold));
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeZone: "UTC" });
  type Row = {
    key: string;
    vehicle: (typeof fleet)[number]["vehicle"];
    urgent: boolean;
    text: string;
    detail: string | null;
    href: string;
    action: string;
  };
  const rows: Record<FleetCategory, Row[]> = {
    release: [],
    damage: [],
    inspection: [],
    service: [],
  };
  for (const m of fleet) {
    if (!m.inService) {
      rows.release.push({
        key: `release-${m.vehicle.id}`,
        vehicle: m.vehicle,
        urgent: false,
        text: holdText(m.holdReason),
        detail: m.outOfServiceSince
          ? t("toReleaseSince", {
              date: format.dateTime(m.outOfServiceSince, { dateStyle: "medium" }),
            })
          : null,
        href: `/admin/vehicles/${m.vehicle.id}`,
        action: t("action.release"),
      });
    }
    if (m.majorDamage) {
      rows.damage.push({
        key: `damage-${m.vehicle.id}`,
        vehicle: m.vehicle,
        urgent: true,
        text: t("fleetWatch.damageText"),
        detail: null,
        href: `/admin/vehicles/${m.vehicle.id}?tab=damages`,
        action: t("fleetWatch.damageAction"),
      });
    }
    for (const a of m.alerts) {
      const base = {
        key: `${a.kind}-${m.vehicle.id}`,
        vehicle: m.vehicle,
        detail: null,
        href: `/admin/vehicles/${m.vehicle.id}/edit`,
        action: t("action.update"),
      };
      if (a.kind === "inspection") {
        rows.inspection.push({
          ...base,
          urgent: a.overdue,
          text: t(a.overdue ? "inspectionOverdue" : "inspectionDue", { date: day(a.dueOn) }),
        });
      } else if (a.kind === "service") {
        rows.service.push({
          ...base,
          urgent: a.overdue,
          text: t(a.overdue ? "serviceOverdue" : "serviceDue", {
            due: format.number(a.dueKm),
            km: format.number(a.currentKm),
          }),
        });
      }
    }
  }
  for (const c of FLEET_CATEGORIES) rows[c].sort((a, b) => Number(b.urgent) - Number(a.urgent));

  return (
    <div className="space-y-6">
      {/* One count per category, red when one of its cars is overdue; a click scrolls to it. */}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {FLEET_CATEGORIES.map((c) => {
          const urgent = rows[c].some((r) => r.urgent);
          return (
            <li key={c}>
              <a
                href={`#fleet-${c}`}
                className={`bg-background rounded-card shadow-card hover:shadow-raised block h-full border border-l-4 p-3 transition-shadow sm:p-4 ${
                  urgent ? "border-l-danger" : rows[c].length ? "border-l-warning" : "border-l-line"
                }`}
              >
                <span
                  className={`block text-3xl font-bold tracking-tight tabular-nums ${urgent ? "text-danger" : ""}`}
                >
                  {rows[c].length}
                </span>
                <span className="text-sm">{t(`fleetWatch.categories.${c}`)}</span>
              </a>
            </li>
          );
        })}
      </ul>

      {FLEET_CATEGORIES.map((c) => (
        <section
          key={c}
          id={`fleet-${c}`}
          aria-labelledby={`fleet-${c}-title`}
          className="bg-background rounded-card shadow-card scroll-mt-20 space-y-2 border p-4 sm:p-5"
        >
          <h2 id={`fleet-${c}-title`} className={`${SECTION_TITLE} flex items-baseline gap-2`}>
            {t(`fleetWatch.categories.${c}`)}
            <span className="text-muted text-base font-normal tabular-nums">
              ({rows[c].length})
            </span>
          </h2>
          <p className="text-muted text-sm">{t(`fleetWatch.hints.${c}`)}</p>
          {rows[c].length === 0 ? (
            <p className="text-muted inline-flex items-center gap-2 text-sm">
              <CheckIcon />
              {t("fleetWatch.none")}
            </p>
          ) : (
            <ul className="border-t">
              {rows[c].map((r) => (
                <FleetRow
                  key={r.key}
                  vehicle={r.vehicle}
                  tone={r.urgent ? "danger" : "neutral"}
                  text={r.text}
                  detail={r.detail}
                  action={
                    <Link href={r.href} className={r.urgent ? ROW_ACTION_URGENT : ROW_ACTION}>
                      {r.action}
                    </Link>
                  }
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/**
 * Cars to service, inspect, insure or put back in service, worst first. Shown at the top of the
 * dashboard to staff with the FLEET right (the page checks it).
 */
export async function FleetMaintenance({ now, limit }: { now: Date; limit?: number }) {
  const [t, ts, format, fleet] = await Promise.all([
    getTranslations("Agenda"),
    getTranslations("Admin.vehicleState"),
    getFormatter(),
    listMaintenance(now),
  ]);
  /** Waiting after a return: to put back in service; else the reason chosen by staff (D49). */
  const holdText = (hold: VehicleHold | null) =>
    !hold || hold === "WAITING" ? t("toRelease") : ts(holdState(hold));
  const shortDate = (d: Date) => format.dateTime(d, { dateStyle: "medium" });
  const alerts = fleet
    .flatMap((m) => m.alerts.map((alert) => ({ ...m, alert })))
    .sort((a, b) => Number(b.alert.overdue) - Number(a.alert.overdue));
  const toRelease = fleet.filter((m) => !m.inService);
  const total = toRelease.length + alerts.length;
  // Cars concerned, the figure of the "Fleet" tab (a car may have several alerts).
  const cars = fleet.filter((m) => m.alerts.length > 0 || !m.inService || m.majorDamage).length;
  // Overview tab: the first few only (cars to put back in service first), then "see all".
  const releaseShown = limit === undefined ? toRelease : toRelease.slice(0, limit);
  const alertsShown =
    limit === undefined ? alerts : alerts.slice(0, Math.max(0, limit - releaseShown.length));
  if (toRelease.length === 0 && alerts.length === 0) {
    return (
      <section aria-labelledby="fleet" className="space-y-2">
        <h2 id="fleet" className={SECTION_TITLE}>
          {t("maintenance")}
        </h2>
        <p className="text-muted inline-flex items-center gap-2">
          <CheckIcon />
          {t("maintenanceNone")}
        </p>
      </section>
    );
  }
  const groupTitle = "text-muted border-b pb-1 text-sm font-semibold";
  return (
    <section
      aria-labelledby="fleet"
      className="bg-background rounded-card shadow-card space-y-5 border p-4 sm:p-5"
    >
      <h2 id="fleet" className={SECTION_TITLE}>
        {t("maintenance")}{" "}
        <span className="text-muted text-base font-normal tabular-nums">({cars})</span>
      </h2>
      {releaseShown.length > 0 && (
        <div className="space-y-1">
          <h3 className={groupTitle}>{t("groupRelease", { count: toRelease.length })}</h3>
          <ul>
            {releaseShown.map(({ vehicle, holdReason, outOfServiceSince }) => (
              <FleetRow
                key={`release-${vehicle.id}`}
                vehicle={vehicle}
                tone="neutral"
                text={holdText(holdReason)}
                detail={
                  outOfServiceSince
                    ? t("toReleaseSince", { date: shortDate(outOfServiceSince) })
                    : null
                }
                action={
                  <Link href={`/admin/vehicles/${vehicle.id}`} className={ROW_ACTION}>
                    {t("action.release")}
                  </Link>
                }
              />
            ))}
          </ul>
        </div>
      )}
      {alertsShown.length > 0 && (
        <div className="space-y-1">
          <h3 className={groupTitle}>{t("groupDue", { count: alerts.length })}</h3>
          <ul>
            {alertsShown.map(({ vehicle, alert }) => (
              <FleetRow
                key={`${vehicle.id}-${alert.kind}`}
                vehicle={vehicle}
                tone={alert.overdue ? "danger" : "neutral"}
                text={
                  alert.kind === "inspection"
                    ? t(alert.overdue ? "inspectionOverdue" : "inspectionDue", {
                        date: format.dateTime(new Date(alert.dueOn), {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        }),
                      })
                    : t(alert.overdue ? "serviceOverdue" : "serviceDue", {
                        due: format.number(alert.dueKm),
                        km: format.number(alert.currentKm),
                      })
                }
                detail={null}
                action={
                  <Link href={`/admin/vehicles/${vehicle.id}/edit`} className={ROW_ACTION}>
                    {t("action.update")}
                  </Link>
                }
              />
            ))}
          </ul>
        </div>
      )}
      {limit !== undefined && total > limit && (
        <Link href="/admin?tab=fleet" className={ACTION_LINK}>
          {t("seeFleet", { count: cars })}
        </Link>
      )}
    </section>
  );
}

function FleetRow({
  vehicle,
  tone,
  text,
  detail,
  action,
}: {
  vehicle: { id: string; brand: string; model: string; plate: string };
  tone: "danger" | "neutral";
  text: string;
  detail: string | null;
  action: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/admin/vehicles/${vehicle.id}`} className={`${ROW_LINK} font-medium`}>
          {vehicle.brand} {vehicle.model}
        </Link>
        <Plate>{vehicle.plate}</Plate>
        <span className={`text-sm ${tone === "danger" ? "text-danger font-medium" : ""}`}>
          {text}
        </span>
        {detail && <span className="text-muted text-sm">{detail}</span>}
      </div>
      {action}
    </li>
  );
}
