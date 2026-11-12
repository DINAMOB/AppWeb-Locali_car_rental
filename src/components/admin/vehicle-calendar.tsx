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

      {/* Seven columns down to phone width: day cells shrink, entries keep a short label. */}
      <div className="grid grid-cols-7 border-t border-l text-xs">
        {weeks[0].map((d) => (
          <div key={d.day} className={`${LABEL} text-muted border-r border-b px-1 py-2`}>
            {weekday(d.day)}
          </div>
        ))}
        {weeks.flat().map((d) => {
          const dayBookings = bookings.filter((b) => b.status !== "CANCELLED" && coversDay(b, d));
          const dayAppointments = appointments.filter((a) => coversDay(a, d));
          const isToday = d.day === today;
          return (
            <div
              key={d.day}
              className={`min-h-20 space-y-1 border-r border-b p-1 ${d.inMonth ? "" : "bg-surface text-muted"}`}
            >
              <p
                className={`tabular-nums ${isToday ? "bg-selected text-selected-foreground inline-block rounded px-1 font-semibold" : ""}`}
                aria-current={isToday ? "date" : undefined}
              >
                {Number(d.day.slice(8))}
              </p>
              {dayAppointments.map((a) => (
                <p
                  key={a.id}
                  className={`truncate rounded px-1 ${APPOINTMENT_STYLE}`}
                  title={`${t(`kind.${a.kind}`)} · ${t("period", { start: when(a.startAt), end: when(a.endAt) })}`}
                >
                  {t(`kind.${a.kind}`)}
                </p>
              ))}
              {dayBookings.map((b) => (
                <Link
                  key={b.id}
                  href={`/admin/bookings/${b.id}`}
                  className={`block truncate rounded px-1 font-mono ${BOOKING_STYLE[b.status]}`}
                  title={`${b.reference} · ${b.user.name} · ${tacc(`status.${b.status}`)} · ${t("period", { start: when(b.startAt), end: when(b.endAt) })}`}
                >
                  {b.reference}
                </Link>
              ))}
            </div>
          );
        })}
      </div>

      <ul className="text-muted flex flex-wrap gap-x-5 gap-y-2 text-xs">
        <li className="flex items-center gap-2">
          <span className={`inline-block size-3 rounded ${BOOKING_STYLE.CONFIRMED}`} />
          {t("legend.booking")}
        </li>
        <li className="flex items-center gap-2">
          <span className={`inline-block size-3 rounded ${BOOKING_STYLE.PENDING}`} />
          {t("legend.pending")}
        </li>
        <li className="flex items-center gap-2">
          <span className={`inline-block size-3 rounded ${BOOKING_STYLE.COMPLETED}`} />
          {t("legend.completed")}
        </li>
        <li className="flex items-center gap-2">
          <span className={`inline-block size-3 rounded ${APPOINTMENT_STYLE}`} />
          {t("legend.appointment")}
        </li>
      </ul>
    </div>
  );
}
