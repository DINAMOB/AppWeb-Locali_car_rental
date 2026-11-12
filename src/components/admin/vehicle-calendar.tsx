import { getFormatter, getTranslations } from "next-intl/server";
import { ACTION_LINK, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { coversDay, monthGrid, shiftMonth, type AppointmentKind } from "@/lib/appointments";

// Month calendar of one vehicle: who has it (bookings) and when staff takes it away
// (appointments). Server Component, plain links for navigation, no client JavaScript.

type CalendarBooking = {
  id: string;
  reference: string;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  startAt: Date;
  endAt: Date;
  user: { name: string };
};
type CalendarAppointment = { id: string; kind: AppointmentKind; startAt: Date; endAt: Date };

/** Semantic tokens only (docs/charte-graphique.md): solid for confirmed, outlined for pending. */
const BOOKING_STYLE: Record<CalendarBooking["status"], string> = {
  CONFIRMED: "bg-selected text-selected-foreground",
  PENDING: "bg-background text-foreground border border-dashed border-accent",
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
  const days = weeks.flat();
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short" });
  const href = (target: string) => `/admin/vehicles/${vehicleId}?month=${target}#calendar`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h3 className="text-xl capitalize">{title}</h3>
        <nav className="flex flex-wrap gap-4 text-sm">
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

      {/* Seven columns down to phone width: day cells shrink, entries keep a short label.
          Screen readers get each day as a full date with its entries spelled out; a booking
          is a link once per week (where it starts or where the week starts), not every day. */}
      <div className="grid grid-cols-7 border-t border-l text-xs">
        {weeks[0].map((d) => (
          <div
            key={d.day}
            aria-hidden="true"
            className={`${LABEL} text-muted border-r border-b px-1 py-2`}
          >
            {weekday(d.day)}
          </div>
        ))}
        {days.map((d, i) => {
          const dayBookings = bookings.filter((b) => b.status !== "CANCELLED" && coversDay(b, d));
          const dayAppointments = appointments.filter((a) => coversDay(a, d));
          const isToday = d.day === today;
          const prev = i % 7 === 0 ? null : days[i - 1];
          return (
            <div
              key={d.day}
              className={`min-h-20 space-y-1 border-r border-b p-1 ${d.inMonth ? "" : "bg-surface text-muted"}`}
            >
              <p
                className={`tabular-nums ${isToday ? "bg-selected text-selected-foreground inline-block rounded px-1 font-semibold" : ""}`}
                aria-current={isToday ? "date" : undefined}
              >
                <span aria-hidden="true">{Number(d.day.slice(8))}</span>
                <span className="sr-only">{fullDay(d.day)}</span>
              </p>
              {dayAppointments.map((a) => (
                <p
                  key={a.id}
                  className={`truncate rounded px-1 py-0.5 ${APPOINTMENT_STYLE}`}
                  title={`${t(`kind.${a.kind}`)} · ${t("period", { start: when(a.startAt), end: when(a.endAt) })}`}
                >
                  {t(`kind.${a.kind}`)}
                  <span className="sr-only">
                    {", "}
                    {t("period", { start: when(a.startAt), end: when(a.endAt) })}
                  </span>
                </p>
              ))}
              {dayBookings.map((b) => {
                const label = `${b.reference} · ${b.user.name} · ${tacc(`status.${b.status}`)} · ${t("period", { start: when(b.startAt), end: when(b.endAt) })}`;
                const style = `block truncate rounded px-1 py-0.5 font-mono ${BOOKING_STYLE[b.status]}`;
                // Continues from the day before in the same week: drawn, but not repeated as
                // a link (one tab stop and one reading per booking and week).
                return prev && coversDay(b, prev) ? (
                  <span key={b.id} aria-hidden="true" className={style} title={label}>
                    {b.reference}
                  </span>
                ) : (
                  <Link
                    key={b.id}
                    href={`/admin/bookings/${b.id}`}
                    translate="no"
                    className={style}
                    title={label}
                  >
                    {b.reference}
                    <span className="sr-only">
                      {", "}
                      {b.user.name}, {tacc(`status.${b.status}`)},{" "}
                      {t("period", { start: when(b.startAt), end: when(b.endAt) })}
                    </span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>

      <ul className="text-muted flex flex-wrap gap-x-5 gap-y-2 text-xs">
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
