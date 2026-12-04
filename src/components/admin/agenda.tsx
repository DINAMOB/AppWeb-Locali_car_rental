import { formatDateTime } from "@/lib/date-format";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { AgendaTask } from "@/lib/agenda";
import { calendarFeedToken } from "@/lib/calendar-token";
import { env } from "@/lib/env";
import { getAgenda, listMaintenance } from "@/server/agenda";
import { googleCalendarConfigured, googleCalendarStatus } from "@/server/google-calendar";
import { listPendingCancellationRequests } from "@/server/cancellation-requests";
import { listPendingExtensions } from "@/server/extensions";
import { listPendingDiscountRequests } from "@/server/discount-requests";
import { formatCents } from "@/lib/money";

/** Row action: outlined so it reads as a button, quieter than the page's main action. */
const ROW_ACTION =
  "rounded-control border-field bg-field-background hover:border-foreground inline-flex min-h-10 items-center gap-2 border px-3 text-sm font-medium whitespace-nowrap transition-colors";
/** Same shape, filled: what is late is the first thing to do. */
const ROW_ACTION_URGENT =
  "rounded-control bg-primary text-primary-foreground shadow-card inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium whitespace-nowrap";
/** A visible link inside a row (phone, vehicle file). */
const ROW_LINK = "text-link underline underline-offset-2 hover:no-underline";

/**
 * Staff dashboard: what is late, today's movements on a day ruler, the fleet's alerts and the
 * coming days. Every row ends with a real button to the page where the task is done.
 * The page has run requireAdmin("BOOKINGS").
 */
/** How many rows a block of the overview tab shows before "see all". */
const SUMMARY_ITEMS = 3;

/** Which part of the dashboard a tab shows (admin/page.tsx). */
export type AgendaPart = "today" | "priority" | "summary";

/** How many cases wait in the "To handle" tab: its badge. */
export async function countPriorities(now: Date) {
  const [agenda, extensions, cancellations, discounts] = await Promise.all([
    getAgenda(now),
    listPendingExtensions(),
    listPendingCancellationRequests(),
    listPendingDiscountRequests(),
  ]);
  return agenda.late.length + extensions.length + cancellations.length + discounts.length;
}

export async function AdminAgenda({ now, part }: { now: Date; part: AgendaPart }) {
  const [t, tKind, format, agenda, extensionRequests, cancelRequests, discountRequests] =
    await Promise.all([
      getTranslations("Agenda"),
      getTranslations("Appointments.kind"),
      getFormatter(),
      getAgenda(now),
      listPendingExtensions(),
      listPendingCancellationRequests(),
      listPendingDiscountRequests(),
    ]);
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
    // One line per task only when the list itself is wide enough (a container query, not the
    // screen): beside the side menu, a 800 px screen squeezed the car and customer column.
    return (
      <li
        key={item.key}
        className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-b py-3 @2xl:grid-cols-[4.5rem_10rem_minmax(0,1fr)_auto]"
      >
        <span className={`tabular-nums ${item.done ? "text-muted" : "font-medium"}`}>{moment}</span>
        <KindTag kind={item.kind} done={item.done}>
          {kindLabel(item)}
        </KindTag>
        <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 @2xl:col-start-auto">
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
        <div className="col-start-2 @2xl:col-start-auto">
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

  const open = agenda.today.filter((i) => !i.done).length;
  const urgent =
    agenda.late.length + extensionRequests.length + cancelRequests.length + discountRequests.length;
  const dateTime = (d: Date) => formatDateTime(format, d);
  /** "il y a 2 jours", "il y a 3 heures": how late, the first thing staff needs. */
  const since = (d: Date) => format.relativeTime(d, now);

  // Worst first: a car not back (the customer may be gone with it), a customer who did not
  // come, then the customers waiting for an answer, oldest request first.
  const lateReturns = agenda.late.filter((i) => i.kind === "lateReturn");
  const lateDepartures = agenda.late.filter((i) => i.kind === "lateDeparture");
  const lateRow = (i: AgendaTask): Priority | null =>
    i.kind === "appointment"
      ? null
      : {
          key: i.key,
          label: t(i.kind === "lateReturn" ? "priority.lateReturn" : "priority.lateDeparture"),
          when: t(
            i.kind === "lateReturn" ? "priority.lateReturnWhen" : "priority.lateDepartureWhen",
            {
              date: dateTime(i.at),
              since: since(i.at),
            },
          ),
          vehicle: i.booking.vehicle,
          reference: i.booking.reference,
          customer: i.booking.customer,
          note: i.kind === "lateDeparture" && i.booking.depositMissing ? t("depositMissing") : null,
          href: `/admin/bookings/${i.booking.id}`,
          action: t(i.kind === "lateReturn" ? "action.return" : "priority.openBooking"),
        };
  const priorities: Priority[] = [
    ...[...lateReturns, ...lateDepartures].map(lateRow).filter((p) => p !== null),
    ...cancelRequests.map((c) => ({
      key: `cancel-${c.id}`,
      label: t("cancelRequestTitle"),
      when: t("priority.cancelWhen", {
        start: shortDate(c.booking.startAt),
        since: since(c.createdAt),
      }),
      vehicle: c.booking.vehicle,
      reference: c.booking.reference,
      customer: c.booking.user,
      note: null,
      href: `/admin/bookings/${c.booking.id}`,
      // Asked in time (CGL art. 11): a right, to record, not to decide.
      action: t("priority.recordCancel"),
    })),
    ...extensionRequests.map((e) => ({
      key: `extension-${e.id}`,
      label: t("extensionRequestTitle"),
      when: t("priority.extensionWhen", {
        from: dateTime(e.previousEndAt),
        to: dateTime(e.newEndAt),
        days: e.extraDays,
      }),
      vehicle: e.booking.vehicle,
      reference: e.booking.reference,
      customer: e.booking.user,
      note: null,
      href: `/admin/bookings/${e.booking.id}`,
      action: t("priority.decide"),
    })),
    // A customer asks for an offer that came out after their order: answered on Discounts.
    ...discountRequests.map((r) => ({
      key: `discount-${r.id}`,
      label: t("priority.discountTitle"),
      when: t("priority.discountWhen", {
        percent: r.percent,
        total: formatCents(format, r.totalCents),
        previous: formatCents(format, r.previousTotalCents),
      }),
      vehicle: r.booking.vehicle,
      reference: r.booking.reference,
      customer: r.booking.user,
      note: null,
      href: "/admin/discounts",
      action: t("priority.decide"),
    })),
  ];

  // The "Today" tab: one column per kind of work.
  const columns = [
    {
      key: "departure",
      title: t("columns.departures"),
      icon: <KeyIcon />,
      tasks: agenda.today.filter((i) => i.kind === "departure"),
    },
    {
      key: "return",
      title: t("columns.returns"),
      icon: <ReturnIcon />,
      tasks: agenda.today.filter((i) => i.kind === "return"),
    },
    {
      key: "appointment",
      title: t("columns.appointments"),
      icon: <WrenchIcon />,
      tasks: agenda.today.filter((i) => i.kind === "appointment"),
    },
  ];

  const feed = env.CALENDAR_FEED_SECRET
    ? `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/api/calendar/${calendarFeedToken(env.CALENDAR_FEED_SECRET)}.ics`
    : null;

  const synced = googleCalendarConfigured() ? googleCalendarStatus() : null;

  return (
    <div className="space-y-6 md:space-y-8">
      {/* Today: a reminder line towards the "To handle" tab, never the full list twice. */}
      {part === "today" && urgent > 0 && (
        <p className="border-danger bg-background rounded-card shadow-card flex flex-wrap items-center justify-between gap-3 border border-l-4 p-3 sm:px-4">
          <span className="text-danger flex items-center gap-2 font-semibold">
            <AlertIcon />
            {t("toHandle", { count: urgent })}
          </span>
          <Link href="/admin?tab=priority" className={ROW_ACTION_URGENT}>
            {t("seePriorities")}
          </Link>
        </p>
      )}
      {part === "summary" && (
        <div className="grid items-start gap-8 2xl:grid-cols-2">
          <section
            aria-labelledby="summary-priority"
            className={`bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5 ${urgent > 0 ? "border-danger" : ""}`}
          >
            <h2
              id="summary-priority"
              className={`${SECTION_TITLE} flex items-center gap-2 ${urgent > 0 ? "text-danger" : ""}`}
            >
              {urgent > 0 ? <AlertIcon /> : <CheckIcon />}
              {urgent > 0 ? t("toHandle", { count: urgent }) : t("nothingUrgent")}
            </h2>
            {urgent > 0 && (
              <ul className="border-t">
                {priorities.slice(0, SUMMARY_ITEMS).map((p) => (
                  <PriorityRow {...p} key={p.key} />
                ))}
              </ul>
            )}
            {urgent > SUMMARY_ITEMS && (
              <Link href="/admin?tab=priority" className={ACTION_LINK}>
                {t("seeAll", { count: urgent })}
              </Link>
            )}
          </section>
          <section
            aria-labelledby="summary-today"
            className="bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5"
          >
            <h2 id="summary-today" className={SECTION_TITLE}>
              {t("today", { count: open })}
            </h2>
            {agenda.today.length === 0 ? (
              <p className="text-muted">{t("nothingToday")}</p>
            ) : (
              <ul className="@container border-t">
                {agenda.today
                  .filter((i) => !i.done)
                  .slice(0, SUMMARY_ITEMS)
                  .map((i) => row(i))}
              </ul>
            )}
            <Link href="/admin?tab=today" className={ACTION_LINK}>
              {t("seeDay")}
            </Link>
          </section>
        </div>
      )}
      {part === "priority" && urgent === 0 && (
        <p className="text-muted inline-flex items-center gap-2">
          <CheckIcon />
          {t("nothingUrgent")}
        </p>
      )}
      {part === "priority" && urgent > 0 && (
        <section
          aria-labelledby="to-handle"
          className="border-danger bg-background rounded-card shadow-card space-y-3 border border-l-4 p-4 sm:p-5"
        >
          <h2 id="to-handle" className={`${SECTION_TITLE} text-danger flex items-center gap-2`}>
            <AlertIcon />
            {t("toHandle", { count: urgent })}
          </h2>
          <ul className="border-t">
            {priorities.map((p) => (
              <PriorityRow {...p} key={p.key} />
            ))}
          </ul>
        </section>
      )}

      {part === "today" && (
        <section
          aria-labelledby="today"
          className="bg-background rounded-card shadow-card border-l-accent space-y-5 border border-l-4 p-4 sm:p-5"
        >
          <h2 id="today" className={`${SECTION_TITLE} flex flex-wrap items-baseline gap-x-3`}>
            {t("today", { count: open })}
            <span className="text-muted text-base font-normal first-letter:uppercase">
              {format.dateTime(now, { dateStyle: "full" })}
            </span>
          </h2>
          {agenda.today.length === 0 ? (
            <p className="text-muted">{t("nothingToday")}</p>
          ) : (
            // One column per kind of work, each task a card: time, state, car, customer, action.
            // Still to do first, done ones greyed at the bottom of their column.
            <div className="grid items-start gap-6 lg:grid-cols-3">
              {columns.map((col) => {
                const doneCount = col.tasks.filter((i) => i.done).length;
                return (
                  <section
                    key={col.key}
                    aria-labelledby={`col-${col.key}`}
                    className="bg-surface rounded-card space-y-3 border p-3 sm:p-4"
                  >
                    <h3
                      id={`col-${col.key}`}
                      className="flex items-baseline justify-between gap-3 font-semibold"
                    >
                      <span className="flex items-center gap-2">
                        {col.icon}
                        {col.title}
                      </span>
                      <span className="text-muted text-sm font-normal tabular-nums">
                        {col.key === "appointment"
                          ? t("planned", { count: col.tasks.length })
                          : t("doneOf", { done: doneCount, total: col.tasks.length })}
                      </span>
                    </h3>
                    {col.tasks.length === 0 ? (
                      <p className="text-muted text-sm">{t("noneInColumn")}</p>
                    ) : (
                      <ul className="space-y-2">
                        {[...col.tasks]
                          .sort((a, b) => Number(a.done) - Number(b.done))
                          .map((item) => (
                            <TodayCard
                              key={item.key}
                              item={item}
                              time={time(item.at)}
                              labels={{
                                done: t("done"),
                                todo: t("todo"),
                                depositMissing: t("depositMissing"),
                                action:
                                  item.kind === "appointment"
                                    ? t("action.appointment")
                                    : item.kind === "departure"
                                      ? t("action.departure")
                                      : t("action.return"),
                                kind:
                                  item.kind === "appointment"
                                    ? tKind(item.appointment.kind as never)
                                    : null,
                              }}
                            />
                          ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </section>
      )}

      {part === "today" && agenda.upcoming.length > 0 && (
        <section
          aria-labelledby="upcoming"
          className="bg-background rounded-card shadow-card space-y-5 border p-4 sm:p-5"
        >
          <h2 id="upcoming" className={SECTION_TITLE}>
            {t("upcoming")}
          </h2>
          {agenda.upcoming.map(({ day, tasks }) => (
            <div key={day} className="space-y-1">
              {/* Each day opens with a tinted band: where one day ends and the next starts. */}
              <h3 className="bg-surface rounded-control flex items-baseline justify-between gap-3 px-3 py-2 font-semibold">
                <span className="first-letter:uppercase">{longDay(day)}</span>
                <span className="text-muted text-sm font-normal tabular-nums">
                  {t("tasksCount", { count: tasks.length })}
                </span>
              </h3>
              <ul className="@container">{tasks.map((i) => row(i))}</ul>
            </div>
          ))}
          <p>
            <Link href="/admin/planning" className={ACTION_LINK}>
              {t("openPlanning")}
            </Link>
          </p>
        </section>
      )}

      {part === "today" && (
        // Opened by itself when the sync fails: an alert never stays folded away.
        <details open={!!synced?.failing} className="group border-t pt-4">
          <summary className="hover:text-link cursor-pointer py-2.5 font-medium">
            {t("calendarTitle")}
          </summary>
          <div className="mt-3 space-y-2">
            {/* Written by the API (src/server/google-calendar.ts): the feed address would only duplicate it. */}
            {synced ? (
              <>
                <p className="text-sm">{t("calendarSynced")}</p>
                {synced.failing ? (
                  <p role="alert" className="text-danger text-sm">
                    {t("calendarSyncFailing")}
                  </p>
                ) : (
                  synced.lastSyncAt && (
                    <p className="text-muted text-sm">
                      {t("calendarLastSync", { when: format.relativeTime(synced.lastSyncAt, now) })}
                    </p>
                  )
                )}
              </>
            ) : feed ? (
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
      )}
    </div>
  );
}

type Priority = {
  key: string;
  /** What happened, in rental words ("Car not returned"). */
  label: string;
  /** When, and how late or since when. */
  when: string;
  vehicle: { brand: string; model: string; plate: string };
  reference: string;
  customer: { name: string; phone: string | null };
  /** Extra warning (no deposit). */
  note: string | null;
  href: string;
  action: string;
};

/**
 * One urgent case, same layout whatever the case: what and when on the first line, the car and
 * the customer (phone to call at once) on the second, the action on the right.
 */
function PriorityRow({ label, when, vehicle, reference, customer, note, href, action }: Priority) {
  return (
    <li className="grid gap-x-4 gap-y-2 border-b py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-danger font-semibold">{label}</span>
          <span className="text-muted text-sm">{when}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-medium">
            {vehicle.brand} {vehicle.model}
          </span>
          <Plate>{vehicle.plate}</Plate>
          <span className="text-muted font-mono text-xs">{reference}</span>
          <span>{customer.name}</span>
          {customer.phone && (
            <a
              href={`tel:${customer.phone}`}
              className={`${ROW_LINK} inline-flex items-center gap-1`}
            >
              <PhoneIcon />
              {customer.phone}
            </a>
          )}
        </p>
        {note && <p className="text-danger text-sm font-medium">{note}</p>}
      </div>
      <Link href={href} className={`${ROW_ACTION_URGENT} justify-self-start`}>
        {action}
      </Link>
    </li>
  );
}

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
  const [t, format, fleet] = await Promise.all([
    getTranslations("Agenda"),
    getFormatter(),
    listMaintenance(now),
  ]);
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
        text: t("toRelease"),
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
        href: `/admin/vehicles/${m.vehicle.id}`,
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
  const [t, format, fleet] = await Promise.all([
    getTranslations("Agenda"),
    getFormatter(),
    listMaintenance(now),
  ]);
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
            {releaseShown.map(({ vehicle, outOfServiceSince }) => (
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

/** One task of the day in the "Today" tab: big time and state, then the car, the customer, the action. */
function TodayCard({
  item,
  time,
  labels,
}: {
  item: AgendaTask;
  time: string;
  labels: {
    done: string;
    todo: string;
    depositMissing: string;
    action: string;
    /** Appointment kind (garage, inspection…), null for a booking. */
    kind: string | null;
  };
}) {
  const vehicle = item.kind === "appointment" ? item.appointment.vehicle : item.booking.vehicle;
  const href =
    item.kind === "appointment"
      ? `/admin/vehicles/${vehicle.id}#calendar`
      : `/admin/bookings/${item.booking.id}`;
  const noDeposit = item.kind === "departure" && !item.done && item.booking.depositMissing;
  return (
    <li
      className={`bg-background rounded-card space-y-2 border p-3 ${item.done ? "text-muted" : ""} ${noDeposit ? "border-danger" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-2xl font-semibold tabular-nums ${item.done ? "line-through" : ""}`}>
          {time}
        </span>
        {item.done ? (
          <span className="inline-flex items-center gap-1 text-sm font-medium">
            <CheckIcon />
            {labels.done}
          </span>
        ) : noDeposit ? (
          <span className="border-danger text-danger rounded-full border px-2 py-0.5 text-xs font-medium">
            {labels.depositMissing}
          </span>
        ) : (
          <span className="border-accent rounded-full border px-2 py-0.5 text-xs font-medium">
            {labels.todo}
          </span>
        )}
      </div>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {vehicle.brand} {vehicle.model}
        </span>
        <Plate>{vehicle.plate}</Plate>
        {item.kind !== "appointment" && (
          <span className="text-muted font-mono text-xs">{item.booking.reference}</span>
        )}
      </p>
      {labels.kind && <p className="text-sm">{labels.kind}</p>}
      {item.kind !== "appointment" && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm">
          <span>{item.booking.customer.name}</span>
          {item.booking.customer.phone && (
            <a
              href={`tel:${item.booking.customer.phone}`}
              className={`${ROW_LINK} inline-flex items-center gap-1`}
            >
              <PhoneIcon />
              {item.booking.customer.phone}
            </a>
          )}
        </p>
      )}
      {!item.done && (
        <Link href={href} className={`${ROW_ACTION} w-full justify-center`}>
          {labels.action}
        </Link>
      )}
    </li>
  );
}
