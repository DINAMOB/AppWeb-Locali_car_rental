import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { taskHref } from "@/components/admin/agenda";
import {
  CheckIcon,
  KindTag,
  Plate,
  PhoneIcon,
  ROW_ACTION,
  ROW_ACTION_URGENT,
  ROW_LINK,
} from "@/components/admin/agenda-parts";
import { Loading } from "@/components/loading";
import { TabLinks } from "@/components/tab-links";
import { DISCLOSURE, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { AgendaTask } from "@/lib/agenda";
import { agencyToday } from "@/lib/fleet-care";
import {
  TASK_FILTERS,
  buildTimeline,
  type TaskFilter,
  type TimelineGroup,
} from "@/lib/task-timeline";
import { TASK_LIST_DAYS, getAgenda, listReturnsWithoutMileage } from "@/server/agenda";
import { getAdminAccess, requireAdmin } from "@/server/auth";

/** Headings of a single day: its date is in the heading, only the time on each task. */
const ONE_DAY_GROUPS: TimelineGroup[] = ["late", "today", "tomorrow"];

export async function generateMetadata() {
  const t = await getTranslations("Tasks");
  return { title: t("title") };
}

/**
 * Every task of the counter in time order (owner request 2026-12-24: the phone's "Bookings" tab
 * becomes "Tasks"), under headings like a download list: late, today, tomorrow, later this
 * week… A heading or a filter with nothing in it is not shown.
 */
export default function TasksPage({ searchParams }: PageProps<"/[locale]/admin/tasks">) {
  return (
    <section className="space-y-6 md:space-y-8">
      <Suspense fallback={<Loading />}>
        <Tasks searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Tasks({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/tasks">["searchParams"];
}) {
  await requireAdmin("BOOKINGS");
  await connection(); // "now": what is late, what is today
  const now = new Date();
  const [{ type }, t, ta, tKind, format, agenda, { can }, noMileage] = await Promise.all([
    searchParams,
    getTranslations("Tasks"),
    getTranslations("Agenda"),
    getTranslations("Appointments.kind"),
    getFormatter(),
    getAgenda(now, TASK_LIST_DAYS),
    getAdminAccess(),
    listReturnsWithoutMileage(now),
  ]);
  const asked = (TASK_FILTERS as readonly string[]).includes(String(type))
    ? (type as TaskFilter)
    : null;
  const today = agencyToday(now);
  const all = buildTimeline(agenda, today, now, null);
  // A filter left empty (nothing of that kind any more): the whole list instead.
  const filter = asked && all.counts[asked] > 0 ? asked : null;
  const { counts, groups } = filter ? buildTimeline(agenda, today, now, filter) : all;
  const total = counts.departure + counts.return + counts.appointment;
  const fleet = can("FLEET");

  const time = (d: Date) => format.dateTime(d, { timeStyle: "short", hourCycle: "h23" });
  const dayAndTime = (d: Date) =>
    format.dateTime(d, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });

  const day = (d: Date) => format.dateTime(d, { weekday: "long", day: "numeric", month: "long" });

  const tabs = [
    { key: "all", label: t("filters.all"), href: "/admin/tasks", count: total },
    ...TASK_FILTERS.filter((f) => counts[f] > 0).map((f) => ({
      key: f,
      label: t(`filters.${f}`),
      href: `/admin/tasks?type=${f}`,
      count: counts[f],
    })),
  ];

  // `late`: a task of today whose time has passed (the "Late" heading).
  const row = (item: AgendaTask, withDay: boolean, late: boolean) => {
    const vehicle = item.kind === "appointment" ? item.appointment.vehicle : item.booking.vehicle;
    const action =
      item.kind === "appointment"
        ? ta("action.appointment")
        : item.kind === "departure" || item.kind === "lateDeparture"
          ? ta("action.departure")
          : ta("action.return");
    return (
      <li
        key={item.key}
        className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-t py-3 first:border-0 @2xl:grid-cols-[8rem_11rem_minmax(0,1fr)_auto]"
      >
        <span
          className={`text-sm tabular-nums ${item.done ? "text-muted" : "font-medium"} ${late ? "text-danger" : ""}`}
        >
          {withDay ? dayAndTime(item.at) : time(item.at)}
        </span>
        <KindTag kind={item.kind} done={item.done}>
          {item.kind === "appointment"
            ? tKind(item.appointment.kind as never)
            : ta(`task.${item.kind}`)}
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
                  className={`${ROW_LINK} inline-flex items-center gap-1 max-md:min-h-11`}
                >
                  <PhoneIcon />
                  {item.booking.customer.phone}
                </a>
              )}
            </span>
          )}
          {(item.kind === "departure" || item.kind === "lateDeparture") &&
            !item.done &&
            item.booking.unconfirmed && (
              <span className="text-danger text-sm font-medium">{ta("unconfirmed")}</span>
            )}
        </div>
        <div className="col-start-2 @2xl:col-start-auto">
          {item.done ? (
            <span className="text-muted inline-flex items-center gap-1 text-sm font-medium">
              <CheckIcon />
              {ta("done")}
            </span>
          ) : (
            <Link href={taskHref(item, fleet)} className={late ? ROW_ACTION_URGENT : ROW_ACTION}>
              {action}
            </Link>
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <header className="space-y-1">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted">{t("lead", { days: TASK_LIST_DAYS })}</p>
      </header>
      {total > 0 && <TabLinks tabs={tabs} current={filter ?? "all"} label={t("filters.label")} />}
      {noMileage.length > 0 && (
        <section
          aria-labelledby="mileage-to-fill"
          className="border-warning bg-background rounded-card shadow-card border px-4 py-3 sm:px-5"
        >
          <h2 id="mileage-to-fill" className="text-warning font-semibold">
            {t("mileage")}
          </h2>
          <ul className="divide-y">
            {noMileage.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/admin/bookings/${r.id}#inspection-RETURN`}
                  className="hover:text-link flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2 font-medium"
                >
                  {r.vehicle.brand} {r.vehicle.model}
                  <Plate>{r.vehicle.plate}</Plate>
                  <span className="text-muted ml-auto text-sm font-normal tabular-nums">
                    {dayAndTime(r.returnedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {groups.length === 0 ? (
        <p className="bg-background rounded-card shadow-card text-muted border p-4 sm:p-5">
          {t("empty")}
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            // Each heading folds, like the groups of a download list; all open at first.
            <details
              key={g.key}
              open
              className="bg-background rounded-card shadow-card @container border px-4 sm:px-5"
            >
              {/* Stays at the top while its tasks scroll by (owner request 2026-12-31);
                  the next heading pushes it away. */}
              <summary
                className={`${DISCLOSURE} bg-background rounded-t-card sticky top-[env(safe-area-inset-top)] z-20 -mx-4 px-4 py-2 in-open:border-b sm:-mx-5 sm:px-5 print:static`}
              >
                <span className={g.key === "late" ? "text-danger" : ""}>
                  {t(`groups.${g.key}`)}{" "}
                  {ONE_DAY_GROUPS.includes(g.key) && (
                    <span className="font-normal">· {day(g.tasks[0].at)} </span>
                  )}
                  <span className="text-muted font-normal tabular-nums">({g.tasks.length})</span>
                </span>
              </summary>
              <ul className="pb-1">
                {g.tasks.map((item) =>
                  row(item, !ONE_DAY_GROUPS.includes(g.key), g.key === "late"),
                )}
              </ul>
            </details>
          ))}
        </div>
      )}
    </>
  );
}
