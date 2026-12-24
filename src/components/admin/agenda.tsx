import { formatDateTime } from "@/lib/date-format";
import { getFormatter, getTranslations } from "next-intl/server";
import { ACTION_LINK, DISCLOSURE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { AgendaTask } from "@/lib/agenda";
import { calendarFeedToken } from "@/lib/calendar-token";
import { env } from "@/lib/env";
import { getAgenda } from "@/server/agenda";
import { getAdminAccess } from "@/server/auth";
import { googleCalendarConfigured, googleCalendarStatus } from "@/server/google-calendar";
import { listPendingCancellationRequests } from "@/server/cancellation-requests";
import { listPendingExtensions } from "@/server/extensions";
import { listPendingDiscountRequests } from "@/server/discount-requests";
import { formatCents } from "@/lib/money";
import {
  ROW_ACTION,
  ROW_ACTION_URGENT,
  ROW_LINK,
  KindTag,
  Plate,
  KeyIcon,
  ReturnIcon,
  WrenchIcon,
  PhoneIcon,
  CheckIcon,
  AlertIcon,
} from "./agenda-parts";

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
  const [{ can }, t, tKind, format, agenda, extensionRequests, cancelRequests, discountRequests] =
    await Promise.all([
      getAdminAccess(),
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

  const fleet = can("FLEET");

  const kindLabel = (item: AgendaTask) =>
    item.kind === "appointment" ? tKind(item.appointment.kind as never) : t(`task.${item.kind}`);

  const row = (item: AgendaTask, showDate = false) => {
    const moment = showDate ? dayMonth(item.at) : time(item.at);
    const late = item.kind === "lateDeparture" || item.kind === "lateReturn";
    const vehicle = item.kind === "appointment" ? item.appointment.vehicle : item.booking.vehicle;
    const href = taskHref(item, fleet);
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
          {/* Still waiting for the customer's link or the SAV purchase order (D32, D40). */}
          {(item.kind === "departure" || item.kind === "lateDeparture") &&
            !item.done &&
            item.booking.unconfirmed && (
              <span className="text-danger text-sm font-medium">{t("unconfirmed")}</span>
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
          note: i.kind === "lateDeparture" && i.booking.unconfirmed ? t("unconfirmed") : null,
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
              <ul className="space-y-2">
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
          <ul className="space-y-2 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0 2xl:grid-cols-3">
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
                              fleet={fleet}
                              time={time(item.at)}
                              labels={{
                                done: t("done"),
                                todo: t("todo"),
                                unconfirmed: t("unconfirmed"),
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
          <summary className={DISCLOSURE}>{t("calendarTitle")}</summary>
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
  // Each priority its own card (owner request 2026-12-11: the rows ran together): the problem as a
  // red tag, then the car, the customer and the action, each on its line.
  return (
    <li className="bg-surface rounded-card space-y-2 p-3 sm:p-4">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="border-danger text-danger rounded-full border px-2 py-0.5 text-xs font-semibold">
          {label}
        </span>
        <span className="text-muted text-xs">{when}</span>
      </p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">
          {vehicle.brand} {vehicle.model}
        </span>
        <Plate>{vehicle.plate}</Plate>
      </p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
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
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-muted font-mono text-xs">{reference}</span>
        <Link href={href} className={ROW_ACTION_URGENT}>
          {action}
        </Link>
      </div>
    </li>
  );
}
/**
 * Where a task is done: its booking, or the vehicle's calendar for an appointment. Without the
 * fleet right the vehicle page is a 404: the planning shows the appointment instead.
 */
export function taskHref(item: AgendaTask, fleet: boolean) {
  if (item.kind !== "appointment") return `/admin/bookings/${item.booking.id}`;
  return fleet
    ? `/admin/vehicles/${item.appointment.vehicle.id}?tab=calendar`
    : "/admin/planning?view=garage";
}

/** One task of the day in the "Today" tab: big time and state, then the car, the customer, the action. */
function TodayCard({
  item,
  fleet,
  time,
  labels,
}: {
  item: AgendaTask;
  fleet: boolean;
  time: string;
  labels: {
    done: string;
    todo: string;
    unconfirmed: string;
    action: string;
    /** Appointment kind (garage, inspection…), null for a booking. */
    kind: string | null;
  };
}) {
  const vehicle = item.kind === "appointment" ? item.appointment.vehicle : item.booking.vehicle;
  const href = taskHref(item, fleet);
  const unconfirmed = item.kind === "departure" && !item.done && item.booking.unconfirmed;
  return (
    <li
      className={`bg-background rounded-card space-y-2 border p-3 ${item.done ? "text-muted" : ""} ${unconfirmed ? "border-danger" : ""}`}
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
        ) : unconfirmed ? (
          <span className="border-danger text-danger rounded-full border px-2 py-0.5 text-xs font-medium">
            {labels.unconfirmed}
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
