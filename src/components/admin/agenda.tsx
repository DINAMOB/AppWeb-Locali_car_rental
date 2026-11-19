import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { RULER_HOURS, rulerPosition, type AgendaTask } from "@/lib/agenda";
import { calendarFeedToken } from "@/lib/calendar-token";
import { env } from "@/lib/env";
import { agencyToday } from "@/lib/fleet-care";
import { agencyDateTime } from "@/lib/rental-search";
import { getAgenda, listMaintenance } from "@/server/agenda";
import { listPendingCancellationRequests } from "@/server/cancellation-requests";
import { listPendingExtensions } from "@/server/extensions";

/** Row action: outlined so it reads as a button, quieter than the page's main action. */
const ROW_ACTION =
  "rounded-control border-field bg-field-background hover:border-foreground inline-flex min-h-10 items-center gap-2 border px-3 text-sm font-medium whitespace-nowrap transition-colors";
/** Same shape, filled: what is late is the first thing to do. */
const ROW_ACTION_URGENT =
  "rounded-control bg-primary bg-brand-gradient text-primary-foreground shadow-card inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium whitespace-nowrap";
/** A visible link inside a row (phone, vehicle file). */
const ROW_LINK = "text-link underline underline-offset-2 hover:no-underline";

/**
 * Staff dashboard: what is late, today's movements on a day ruler, the fleet's alerts and the
 * coming days. Every row ends with a real button to the page where the task is done.
 * The page has run requireAdmin("BOOKINGS").
 */
export async function AdminAgenda({ now }: { now: Date }) {
  const [t, tKind, format, agenda, fleet, extensionRequests, cancelRequests] = await Promise.all([
    getTranslations("Agenda"),
    getTranslations("Appointments.kind"),
    getFormatter(),
    getAgenda(now),
    listMaintenance(now),
    listPendingExtensions(),
    listPendingCancellationRequests(),
  ]);
  const today = agencyToday(now);
  const time = (d: Date) => format.dateTime(d, { timeStyle: "short", hourCycle: "h23" });
  const longDay = (d: Date | string) =>
    format.dateTime(new Date(d), { dateStyle: "full", timeZone: "UTC" });
  const shortDate = (d: Date) => format.dateTime(d, { dateStyle: "medium" });
  /** "10 nov.": a late task is days old at most, the year would only wrap the column. */
  const dayMonth = (d: Date) => format.dateTime(d, { day: "numeric", month: "short" });

  const kindLabel = (item: AgendaTask) =>
    item.kind === "appointment" ? tKind(item.appointment.kind as never) : t(`task.${item.kind}`);

  const row = (item: AgendaTask, showDate = false) => {
    const moment = showDate ? dayMonth(item.at) : time(item.at);
    const late = item.kind === "lateDeparture" || item.kind === "lateReturn";
    const vehicle = item.kind === "appointment" ? item.appointment.vehicle : item.booking.vehicle;
    const href =
      item.kind === "appointment"
        ? `/admin/vehicles/${vehicle.id}#calendar`
        : `/admin/bookings/${item.booking.id}`;
    const action =
      item.kind === "appointment"
        ? t("action.appointment")
        : item.kind === "departure" || item.kind === "lateDeparture"
          ? t("action.departure")
          : t("action.return");
    return (
      <li
        key={item.key}
        className="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-2 border-b py-3 sm:grid-cols-[4.5rem_10rem_1fr_auto]"
      >
        <span className={`tabular-nums ${item.done ? "text-muted" : "font-medium"}`}>{moment}</span>
        <KindTag kind={item.kind} done={item.done}>
          {kindLabel(item)}
        </KindTag>
        <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-start-auto">
          <span className="font-medium">
            {vehicle.brand} {vehicle.model}
          </span>
          <Plate>{vehicle.plate}</Plate>
          {item.kind !== "appointment" && (
            <span className="text-muted flex flex-wrap items-center gap-x-3 text-sm">
              {item.booking.customer.name}
              {item.booking.customer.phone && (
                <a
                  href={`tel:${item.booking.customer.phone}`}
                  className={`${ROW_LINK} inline-flex items-center gap-1`}
                >
                  <PhoneIcon />
                  {item.booking.customer.phone}
                </a>
              )}
            </span>
          )}
          {/* No deposit yet: without one the booking lapses (src/lib/booking-lapse.ts). */}
          {(item.kind === "departure" || item.kind === "lateDeparture") &&
            !item.done &&
            item.booking.depositMissing && (
              <span className="text-danger text-sm font-medium">{t("depositMissing")}</span>
            )}
        </div>
        <div className="col-start-2 sm:col-start-auto">
          {item.done ? (
            <span className="text-muted inline-flex items-center gap-1 text-sm font-medium">
              <CheckIcon />
              {t("done")}
            </span>
          ) : (
            <Link href={href} className={late ? ROW_ACTION_URGENT : ROW_ACTION}>
              {action}
            </Link>
          )}
        </div>
      </li>
    );
  };

  const alerts = fleet.flatMap((m) => m.alerts.map((alert) => ({ ...m, alert })));
  const toRelease = fleet.filter((m) => !m.inService);
  const open = agenda.today.filter((i) => !i.done).length;
  const urgent = agenda.late.length + extensionRequests.length + cancelRequests.length;
  const feed = env.CALENDAR_FEED_SECRET
    ? `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/api/calendar/${calendarFeedToken(env.CALENDAR_FEED_SECRET)}.ics`
    : null;

  return (
    <div className="space-y-12">
      {urgent > 0 && (
        <section
          aria-labelledby="to-handle"
          className="border-danger bg-surface rounded-card space-y-3 border-l-4 p-4 sm:p-5"
        >
          <h2 id="to-handle" className="text-danger flex items-center gap-2 text-xl font-semibold">
            <AlertIcon />
            {t("toHandle", { count: urgent })}
          </h2>
          {agenda.late.length > 0 && (
            <ul className="border-t">{agenda.late.map((i) => row(i, true))}</ul>
          )}
          {cancelRequests.length > 0 && (
            <ul className="border-t">
              {cancelRequests.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-danger font-medium">{t("cancelRequestTitle")}</span>
                    <span>
                      {c.booking.vehicle.brand} {c.booking.vehicle.model}
                    </span>
                    <Plate>{c.booking.vehicle.plate}</Plate>
                    <span className="text-muted text-sm">
                      {t("cancelRequest", {
                        name: c.booking.user.name,
                        reference: c.booking.reference,
                        start: shortDate(c.booking.startAt),
                      })}
                    </span>
                  </div>
                  <Link href={`/admin/bookings/${c.booking.id}`} className={ROW_ACTION_URGENT}>
                    {t("action.cancelRequest")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {extensionRequests.length > 0 && (
            <ul className="border-t">
              {extensionRequests.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">{t("extensionRequestTitle")}</span>
                    <span>
                      {e.booking.vehicle.brand} {e.booking.vehicle.model}
                    </span>
                    <Plate>{e.booking.vehicle.plate}</Plate>
                    <span className="text-muted text-sm">
                      {t("extensionRequest", {
                        name: e.booking.user.name,
                        to: format.dateTime(e.newEndAt, {
                          dateStyle: "medium",
                          timeStyle: "short",
                          hourCycle: "h23",
                        }),
                      })}
                    </span>
                  </div>
                  <Link href={`/admin/bookings/${e.booking.id}`} className={ROW_ACTION_URGENT}>
                    {t("action.extension")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="today" className="space-y-4">
        <h2 id="today" className={SECTION_TITLE}>
          {t("today", { count: open })}
        </h2>
        {agenda.today.length > 0 && (
          <DayRuler
            day={today}
            now={now}
            tasks={agenda.today}
            hourLabel={(h) => time(agencyDateTime(today, `${String(h).padStart(2, "0")}:00`)!)}
            nowLabel={t("now")}
            legend={{
              departure: t("task.departure"),
              return: t("task.return"),
              appointment: t("legendAppointment"),
            }}
          />
        )}
        {agenda.today.length === 0 ? (
          <p className="text-muted">{t("nothingToday")}</p>
        ) : (
          <ul className="border-t">{agenda.today.map((i) => row(i))}</ul>
        )}
      </section>

      {(toRelease.length > 0 || alerts.length > 0) && (
        <section aria-labelledby="fleet" className="space-y-4">
          <h2 id="fleet" className={SECTION_TITLE}>
            {t("maintenance")}
          </h2>
          <ul className="border-t">
            {toRelease.map(({ vehicle, outOfServiceSince }) => (
              <FleetRow
                key={`release-${vehicle.id}`}
                vehicle={vehicle}
                tone="neutral"
                text={t("toRelease")}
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
            {alerts.map(({ vehicle, alert }) => (
              <FleetRow
                key={`${vehicle.id}-${alert.kind}`}
                vehicle={vehicle}
                tone={alert.overdue || alert.kind === "insurance" ? "danger" : "neutral"}
                text={
                  alert.kind === "inspection"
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
        </section>
      )}

      {agenda.upcoming.length > 0 && (
        <section aria-labelledby="upcoming" className="space-y-6">
          <h2 id="upcoming" className={SECTION_TITLE}>
            {t("upcoming")}
          </h2>
          {agenda.upcoming.map(({ day, tasks }) => (
            <div key={day} className="space-y-2">
              <h3 className="font-medium first-letter:uppercase">{longDay(day)}</h3>
              <ul className="border-t">{tasks.map((i) => row(i))}</ul>
            </div>
          ))}
          <p>
            <Link href="/admin/planning" className={ACTION_LINK}>
              {t("openPlanning")}
            </Link>
          </p>
        </section>
      )}

      <details className="group border-t pt-4">
        <summary className="hover:text-link cursor-pointer font-medium">
          {t("calendarTitle")}
        </summary>
        <div className="mt-3 space-y-2">
          {feed ? (
            <>
              <p className="text-sm">{t("calendarHelp")}</p>
              <p className="bg-surface rounded-card overflow-x-auto p-3 font-mono text-xs whitespace-nowrap">
                {feed}
              </p>
              <p className="text-muted text-sm">{t("calendarSecret")}</p>
            </>
          ) : (
            <p className="text-muted text-sm">{t("calendarOff")}</p>
          )}
        </div>
      </details>
    </div>
  );
}

/**
 * Today from 7:00 to 20:00: departures above the line (filled), returns below (outlined),
 * appointments as squares, and a "now" mark. A picture of the day's load; the list below it
 * holds the same tasks for screen readers.
 */
function DayRuler({
  day,
  now,
  tasks,
  hourLabel,
  nowLabel,
  legend,
}: {
  day: string;
  now: Date;
  tasks: AgendaTask[];
  hourLabel: (hour: number) => string;
  nowLabel: string;
  legend: { departure: string; return: string; appointment: string };
}) {
  const hours = Array.from(
    { length: (RULER_HOURS.to - RULER_HOURS.from) / 2 + 1 },
    (_, i) => RULER_HOURS.from + i * 2,
  );
  const span = RULER_HOURS.to - RULER_HOURS.from;
  const nowAt = rulerPosition(now, day);
  const nowVisible = nowAt > 0 && nowAt < 1;
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
  return (
    <div aria-hidden="true" className="bg-surface rounded-card px-4 pt-3 pb-2 sm:px-6">
      <div className="relative h-20">
        {/* The line of the day */}
        <div className="bg-line absolute inset-x-0 top-1/2 h-px" />
        {hours.map((h) => (
          <div
            key={h}
            className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-current"
            style={{ left: pct((h - RULER_HOURS.from) / span) }}
          />
        ))}
        {nowVisible && (
          <div className="absolute inset-y-0" style={{ left: pct(nowAt) }}>
            <div className="bg-accent absolute inset-y-1 w-0.5 -translate-x-1/2" />
            <span className="text-link absolute -top-0.5 left-1.5 text-xs font-medium whitespace-nowrap">
              {nowLabel}
            </span>
          </div>
        )}
        {tasks.map((task) => {
          const left = pct(rulerPosition(task.at, day));
          const isReturn = task.kind === "return" || task.kind === "lateReturn";
          const shape =
            task.kind === "appointment"
              ? "rounded-[2px] border-2 border-foreground bg-background top-1/2 -translate-y-1/2"
              : isReturn
                ? "rounded-full border-2 border-accent bg-background top-[calc(50%+0.5rem)]"
                : "rounded-full bg-accent top-[calc(50%-1.5rem)]";
          return (
            <span
              key={task.key}
              className={`absolute size-4 -translate-x-1/2 ${shape} ${task.done ? "grayscale" : ""}`}
              style={{ left }}
            />
          );
        })}
      </div>
      <div className="text-muted relative h-5 text-xs tabular-nums">
        {hours.map((h, i) => (
          <span
            key={h}
            // One label in two on a phone: they would run into each other.
            className={`absolute ${i % 2 === 1 ? "max-sm:hidden" : ""} ${i === 0 ? "" : i === hours.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
            style={{ left: pct((h - RULER_HOURS.from) / span) }}
          >
            {hourLabel(h)}
          </span>
        ))}
      </div>
      <div className="text-muted mt-1 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="bg-accent size-2.5 rounded-full" />
          {legend.departure}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="border-accent size-2.5 rounded-full border-2" />
          {legend.return}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="border-foreground size-2.5 rounded-[2px] border-2" />
          {legend.appointment}
        </span>
      </div>
    </div>
  );
}

/** Kind of task, as a word with its sign: never colour alone. */
function KindTag({
  kind,
  done,
  children,
}: {
  kind: AgendaTask["kind"];
  done: boolean;
  children: ReactNode;
}) {
  const late = kind === "lateDeparture" || kind === "lateReturn";
  const icon =
    kind === "appointment" ? (
      <WrenchIcon />
    ) : kind === "departure" || kind === "lateDeparture" ? (
      <KeyIcon />
    ) : (
      <ReturnIcon />
    );
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm font-medium ${
        late ? "text-danger" : done ? "text-muted" : ""
      }`}
    >
      {icon}
      {children}
    </span>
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

/** Registration plate drawn as one: framed, with the band on the left. */
function Plate({ children }: { children: ReactNode }) {
  return (
    <span className="border-foreground bg-background inline-flex items-stretch overflow-hidden rounded-[4px] border font-mono text-xs leading-none font-medium tracking-wide">
      <span className="bg-selected w-1.5" />
      <span className="px-1.5 py-1">{children}</span>
    </span>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  className: "size-4 shrink-0",
} as const;

function KeyIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="8" cy="15" r="4" />
      <path d="m10.85 12.15 8.65-8.65M18 5l2 2M15 8l2 2" />
    </svg>
  );
}

function ReturnIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function WrenchIcon() {
  return (
    <svg {...iconProps}>
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg {...iconProps}>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg {...iconProps}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg {...iconProps} className="size-5 shrink-0">
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}
