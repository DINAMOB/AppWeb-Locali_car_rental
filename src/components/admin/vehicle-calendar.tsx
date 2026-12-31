import { formatDateTime } from "@/lib/date-format";
import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen, knownEnd } from "@/lib/open-end";
import { ACTION_LINK, LABEL, SUBSECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { monthGrid, shiftMonth, type AppointmentKind } from "@/lib/appointments";
import { weekBars } from "@/lib/calendar-lanes";

// Month calendar of one vehicle: who has it (bookings) and when staff takes it away
// (appointments). Server Component, plain links for navigation, no client JavaScript.

type CalendarBooking = {
  id: string;
  reference: string;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  startAt: Date;
  /** Null: courtesy car lent without an end (SAV), drawn to the edge of the month. */
  endAt: Date | null;
  user: { name: string };
};
type CalendarAppointment = { id: string; kind: AppointmentKind; startAt: Date; endAt: Date };

/** Semantic tokens only (docs/charte-graphique.md): solid for confirmed, outlined for pending. */
const BOOKING_STYLE: Record<CalendarBooking["status"], string> = {
  CONFIRMED: "bg-info text-info-foreground",
  PENDING: "bg-background text-warning border border-dashed border-warning",
  COMPLETED: "bg-line text-foreground",
  CANCELLED: "hidden",
};
const APPOINTMENT_STYLE = "bg-background text-danger border border-danger";

export async function VehicleCalendar({
  vehicleId,
  month,
  today,
  bookings,
  appointments,
}: {
  vehicleId: string;
  /** "2026-11" */
  month: string;
  /** Agency day "2026-11-03", to highlight it. */
  today: string;
  bookings: CalendarBooking[];
  appointments: CalendarAppointment[];
}) {
  const [t, tacc, format] = await Promise.all([
    getTranslations("Appointments"),
    getTranslations("Account"),
    getFormatter(),
  ]);
  const { weeks } = monthGrid(month);
  const [y, m] = month.split("-").map(Number);
  const title = format.dateTime(new Date(Date.UTC(y, m - 1, 15)), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const weekday = (day: string) =>
    format.dateTime(new Date(`${day}T12:00:00Z`), { weekday: "short", timeZone: "UTC" });
  const fullDay = (day: string) =>
    format.dateTime(new Date(`${day}T12:00:00Z`), { dateStyle: "full", timeZone: "UTC" });
  const when = (d: Date) => formatDateTime(format, d);
  const time = (d: Date) => format.dateTime(d, { timeStyle: "short", hourCycle: "h23" });
  // Bookings (cancelled ones left out) and appointments, laid out together week by week.
  const events = [
    ...bookings
      .filter((b) => b.status !== "CANCELLED")
      .map((b) => ({
        kind: "booking" as const,
        id: b.id,
        startAt: b.startAt,
        endAt: endOrOpen(b.endAt),
        status: b.status,
        reference: b.reference,
        name: b.user.name,
      })),
    ...appointments.map((a) => ({
      kind: "appointment" as const,
      id: a.id,
      startAt: a.startAt,
      endAt: a.endAt,
      appointmentKind: a.kind,
    })),
  ];
  const href = (target: string) => `/admin/vehicles/${vehicleId}?tab=calendar&month=${target}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h3 className={`${SUBSECTION_TITLE} capitalize`}>{title}</h3>
        <nav aria-label={t("monthNav")} className="flex flex-wrap gap-4 text-sm">
          <Link href={href(shiftMonth(month, -1))} className={ACTION_LINK}>
            <span aria-hidden="true">←</span> {t("previous")}
          </Link>
          <Link href={href(today.slice(0, 7))} className={ACTION_LINK}>
            {t("today")}
          </Link>
          <Link href={href(shiftMonth(month, 1))} className={ACTION_LINK}>
            {t("next")} <span aria-hidden="true">→</span>
          </Link>
        </nav>
      </div>

      {/* One row per week: the day numbers, then each booking or appointment as one bar across
          the days it covers (its own lane when several overlap). A bar shows the start time
          where it begins and the return time where it ends; screen readers get it spelled out. */}
      <div className="bg-background rounded-control overflow-hidden border-t border-l text-sm">
        <div className="grid grid-cols-7" aria-hidden="true">
          {weeks[0].map((d) => (
            <div key={d.day} className={`${LABEL} text-muted border-r border-b px-1 py-2`}>
              {weekday(d.day)}
            </div>
          ))}
        </div>
        {weeks.map((week) => {
          const { bars, lanes } = weekBars(week, events);
          return (
            <div
              key={week[0].day}
              className="grid grid-cols-7 border-b"
              style={{
                gridTemplateRows: `1.75rem repeat(${lanes}, 1.75rem) minmax(1rem, 1fr)`,
                minHeight: "5.5rem",
              }}
            >
              {week.map((d, i) => {
                const isToday = d.day === today;
                return (
                  <div
                    key={d.day}
                    className={`border-r p-1 ${d.inMonth ? "" : "bg-surface text-muted"} ${isToday ? "bg-selected/10" : ""}`}
                    style={{ gridColumn: i + 1, gridRow: `1 / span ${lanes + 2}` }}
                  >
                    <p
                      className={`tabular-nums ${isToday ? "bg-selected text-selected-foreground inline-block rounded px-1 font-semibold" : ""}`}
                      aria-current={isToday ? "date" : undefined}
                    >
                      <span aria-hidden="true">{Number(d.day.slice(8))}</span>
                      <span className="sr-only">{fullDay(d.day)}</span>
                    </p>
                  </div>
                );
              })}
              {bars.map(({ event: e, from, to, starts, ends, lane }) => {
                const shape = `${starts ? "rounded-l ml-1" : "-ml-px"} ${ends ? "rounded-r mr-1" : "-mr-px"}`;
                const place = { gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 2 };
                const style = `relative z-10 my-0.5 flex min-w-0 items-center gap-1 overflow-hidden px-1.5 whitespace-nowrap ${shape} ${
                  e.kind === "booking" ? BOOKING_STYLE[e.status] : APPOINTMENT_STYLE
                }`;
                const begin = starts ? time(e.startAt) : "←";
                const finish = ends ? time(e.endAt) : "→";
                const period = knownEnd(e.endAt)
                  ? t("period", { start: when(e.startAt), end: when(e.endAt) })
                  : t("periodOpen", { start: when(e.startAt) });
                return e.kind === "booking" ? (
                  <Link
                    key={`${e.id}-${week[0].day}`}
                    href={`/admin/bookings/${e.id}`}
                    translate="no"
                    className={`${style} cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-1`}
                    style={place}
                    title={`${e.reference} · ${e.name} · ${tacc(`status.${e.status}`)} · ${period}`}
                  >
                    <span className="tabular-nums">{begin}</span>
                    <span className="truncate font-medium">
                      {e.name} · <span className="font-mono">{e.reference}</span>
                    </span>
                    <span className="ml-auto pl-1 tabular-nums">{finish}</span>
                    <span className="sr-only">
                      {", "}
                      {tacc(`status.${e.status}`)}, {period}
                    </span>
                  </Link>
                ) : (
                  // A click opens it to change or delete (owner request 2026-12-24).
                  <Link
                    key={`${e.id}-${week[0].day}`}
                    href={`${href(month)}&appointment=${e.id}`}
                    scroll={false}
                    className={`${style} cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-1`}
                    style={place}
                    title={`${t(`kind.${e.appointmentKind}`)} · ${period}`}
                  >
                    <span className="tabular-nums">{begin}</span>
                    <span className="truncate font-medium">{t(`kind.${e.appointmentKind}`)}</span>
                    <span className="ml-auto pl-1 tabular-nums">{finish}</span>
                    <span className="sr-only">
                      {", "}
                      {period}
                    </span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>

      <ul className="text-muted flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block size-3 rounded ${BOOKING_STYLE.CONFIRMED}`}
          />
          {t("legend.booking")}
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block size-3 rounded ${BOOKING_STYLE.PENDING}`}
          />
          {t("legend.pending")}
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block size-3 rounded ${BOOKING_STYLE.COMPLETED}`}
          />
          {t("legend.completed")}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className={`inline-block size-3 rounded ${APPOINTMENT_STYLE}`} />
          {t("legend.appointment")}
        </li>
      </ul>
    </div>
  );
}
