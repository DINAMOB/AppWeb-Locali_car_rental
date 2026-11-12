import { getFormatter, getTranslations } from "next-intl/server";
import { ACTION_LINK, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { AgendaTask } from "@/lib/agenda";
import { calendarFeedToken } from "@/lib/calendar-token";
import { env } from "@/lib/env";
import { getAgenda, listMaintenance } from "@/server/agenda";
import { listPendingExtensions } from "@/server/extensions";

/** Staff to-do list of the dashboard. The page has run requireAdmin(). */
export async function AdminAgenda({ now }: { now: Date }) {
  const [t, tKind, format, agenda, fleet, extensionRequests] = await Promise.all([
    getTranslations("Agenda"),
    getTranslations("Appointments.kind"),
    getFormatter(),
    getAgenda(now),
    listMaintenance(now),
    listPendingExtensions(),
  ]);
  const time = (d: Date) => format.dateTime(d, { timeStyle: "short", hourCycle: "h23" });
  const longDay = (d: Date | string) =>
    format.dateTime(new Date(d), { dateStyle: "full", timeZone: "UTC" });
  const shortDate = (d: Date) => format.dateTime(d, { dateStyle: "medium" });

  const task = (item: AgendaTask, showDate = false) => {
    const moment = showDate ? shortDate(item.at) : time(item.at);
    if (item.kind === "appointment") {
      const { appointment: a } = item;
      return (
        <li key={item.key} className="flex flex-wrap items-baseline gap-x-3 border-b py-3 text-sm">
          <span className="w-12 tabular-nums">{moment}</span>
          <Link
            href={`/admin/vehicles/${a.vehicle.id}#calendar`}
            className="hover:text-link font-medium"
          >
            {tKind(a.kind as never)}
          </Link>
          <span>
            {a.vehicle.brand} {a.vehicle.model} <span className="font-mono">{a.vehicle.plate}</span>
          </span>
        </li>
      );
    }
    const { booking: b } = item;
    return (
      <li key={item.key} className="flex flex-wrap items-baseline gap-x-3 border-b py-3 text-sm">
        <span className={`${showDate ? "" : "w-12"} tabular-nums`}>{moment}</span>
        <Link href={`/admin/bookings/${b.id}`} className="hover:text-link font-medium">
          {t(`task.${item.kind}`)}
        </Link>
        <span>
          {b.vehicle.brand} {b.vehicle.model} <span className="font-mono">{b.vehicle.plate}</span>
        </span>
        <span className="text-muted">
          {b.customer.name}
          {b.customer.phone && (
            <>
              {" · "}
              <a href={`tel:${b.customer.phone}`} className="underline">
                {b.customer.phone}
              </a>
            </>
          )}
        </span>
        {item.done && <span className="font-medium">{t("done")}</span>}
      </li>
    );
  };

  const alerts = fleet.flatMap((m) => m.alerts.map((alert) => ({ ...m, alert })));
  const open = agenda.today.filter((i) => !i.done).length;
  const feed = env.CALENDAR_FEED_SECRET
    ? `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/api/calendar/${calendarFeedToken(env.CALENDAR_FEED_SECRET)}.ics`
    : null;

  return (
    <div className="space-y-10">
      {extensionRequests.length > 0 && (
        <section className="space-y-2">
          <h2 className={`${LABEL} text-link`}>{t("extensionRequests")}</h2>
          <ul className="border-t">
            {extensionRequests.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-baseline gap-x-3 border-b py-3 text-sm"
              >
                <Link
                  href={`/admin/bookings/${e.booking.id}`}
                  className="hover:text-link font-medium"
                >
                  {e.booking.reference}
                </Link>
                <span>
                  {e.booking.vehicle.brand} {e.booking.vehicle.model}{" "}
                  <span className="font-mono">{e.booking.vehicle.plate}</span>
                </span>
                <span className="text-muted">
                  {t("extensionRequest", {
                    name: e.booking.user.name,
                    to: format.dateTime(e.newEndAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      hourCycle: "h23",
                    }),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {agenda.late.length > 0 && (
        <section className="space-y-2">
          <h2 className={`${LABEL} text-danger`}>{t("late")}</h2>
          <ul className="border-t">{agenda.late.map((i) => task(i, true))}</ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">{t("today", { count: open })}</h2>
        {agenda.today.length === 0 ? (
          <p className="text-muted text-sm">{t("nothingToday")}</p>
        ) : (
          <ul className="border-t">{agenda.today.map((i) => task(i))}</ul>
        )}
      </section>

      {fleet.some((m) => !m.inService) && (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold">{t("toRelease")}</h2>
          <ul className="border-t">
            {fleet
              .filter((m) => !m.inService)
              .map(({ vehicle, outOfServiceSince }) => (
                <li
                  key={vehicle.id}
                  className="flex flex-wrap items-baseline gap-x-3 border-b py-3 text-sm"
                >
                  <Link
                    href={`/admin/vehicles/${vehicle.id}`}
                    className="hover:text-link font-medium"
                  >
                    {vehicle.brand} {vehicle.model}{" "}
                    <span className="font-mono">{vehicle.plate}</span>
                  </Link>
                  {outOfServiceSince && (
                    <span className="text-muted">
                      {t("toReleaseSince", { date: shortDate(outOfServiceSince) })}
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      {alerts.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold">{t("maintenance")}</h2>
          <ul className="border-t">
            {alerts.map(({ vehicle, alert }) => (
              <li
                key={`${vehicle.id}-${alert.kind}`}
                className="flex flex-wrap items-baseline gap-x-3 border-b py-3 text-sm"
              >
                <Link
                  href={`/admin/vehicles/${vehicle.id}/edit`}
                  className="hover:text-link font-medium"
                >
                  {vehicle.brand} {vehicle.model} <span className="font-mono">{vehicle.plate}</span>
                </Link>
                <span className={alert.overdue ? "text-danger" : undefined}>
                  {alert.kind === "inspection"
                    ? t(alert.overdue ? "inspectionOverdue" : "inspectionDue", {
                        date: format.dateTime(new Date(alert.dueOn), {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        }),
                      })
                    : alert.kind === "insurance"
                      ? alert.expiresOn === null
                        ? t("insuranceMissing")
                        : t(alert.overdue ? "insuranceExpired" : "insuranceDue", {
                            date: format.dateTime(new Date(alert.expiresOn), {
                              dateStyle: "medium",
                              timeZone: "UTC",
                            }),
                          })
                      : t(alert.overdue ? "serviceOverdue" : "serviceDue", {
                          due: format.number(alert.dueKm),
                          km: format.number(alert.currentKm),
                        })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {agenda.upcoming.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{t("upcoming")}</h2>
          {agenda.upcoming.map(({ day, tasks }) => (
            <div key={day} className="space-y-2">
              <h3 className={`${LABEL} text-muted`}>{longDay(day)}</h3>
              <ul className="border-t">{tasks.map((i) => task(i))}</ul>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">{t("calendarTitle")}</h2>
        {feed ? (
          <>
            <p className="text-sm">{t("calendarHelp")}</p>
            <p className="bg-surface rounded-card overflow-x-auto p-3 font-mono text-xs whitespace-nowrap">
              {feed}
            </p>
            <p className="text-muted text-xs">{t("calendarSecret")}</p>
          </>
        ) : (
          <p className="text-muted text-sm">{t("calendarOff")}</p>
        )}
        <p>
          <Link href="/admin/planning" className={ACTION_LINK}>
            {t("openPlanning")}
          </Link>
        </p>
      </section>
    </div>
  );
}
