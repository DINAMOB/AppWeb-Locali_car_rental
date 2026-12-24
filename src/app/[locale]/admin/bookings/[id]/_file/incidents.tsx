import { getTranslations } from "next-intl/server";
import { IncidentForm, IncidentStatusForm } from "@/components/admin/incident-form";
import { SECTION_TITLE } from "@/components/ui";
import { incidentNextStatuses } from "@/lib/incident";
import { agencyDayAndTime } from "@/lib/rental-search";
import { listBookingIncidents } from "@/server/incidents";
import { reportIncidentAction, setIncidentStatusAction } from "../actions";
import type { BookingFileData } from "./state";
import { getWhen } from "./when";

/** Colour cue of a status (D42); the word always says it. */
const STATUS_STYLE = {
  OPEN: "border-danger text-danger bg-danger/10",
  IN_PROGRESS: "border-warning text-warning bg-warning/10",
  CLOSED: "border-success text-success bg-success/10",
} as const;

/**
 * Rental incidents (D63): accident, breakdown, theft or vandalism, declared by staff and
 * followed until closed with their outcome. Shown once the car may have left (not on a booking
 * cancelled before its pick-up with nothing declared).
 */
export async function BookingIncidents({ booking, now }: { booking: BookingFileData; now: Date }) {
  const [t, when, incidents] = await Promise.all([
    getTranslations("Admin.incidents"),
    getWhen(),
    listBookingIncidents(booking.id),
  ]);
  if (booking.status === "CANCELLED" && incidents.length === 0) return null;
  const { day, time } = agencyDayAndTime(now);
  return (
    <section
      id="incidents"
      aria-labelledby="incidents-title"
      className="bg-background rounded-card shadow-card scroll-mt-24 space-y-4 border p-4 sm:p-5 print:hidden"
    >
      <h2 id="incidents-title" className={SECTION_TITLE}>
        {t("title")}
      </h2>
      {incidents.length === 0 && <p className="text-muted text-sm">{t("none")}</p>}
      {incidents.map((i) => (
        <article key={i.id} className="space-y-2 border-t pt-3 text-sm first-of-type:border-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{t(`kinds.${i.kind}`)}</h3>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[i.status]}`}
            >
              {t(`statuses.${i.status}`)}
            </span>
            <span className="text-muted">{when(i.occurredAt)}</span>
          </div>
          {i.place && <p>{t("placeLine", { place: i.place })}</p>}
          <p className="whitespace-pre-line">{i.description}</p>
          {i.thirdParty && <p>{t("thirdPartyLine", { value: i.thirdParty })}</p>}
          {i.policeReport && <p>{t("policeReportLine", { value: i.policeReport })}</p>}
          {i.towed && <p>{t("towedLine")}</p>}
          <p className="text-muted">
            {t("reportedBy", { name: i.createdByName, date: when(i.createdAt) })}
          </p>
          {i.status === "CLOSED" && i.closingNote && (
            <p>
              {t("closedLine", {
                note: i.closingNote,
                name: i.closedByName ?? "",
                date: when(i.closedAt),
              })}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            {incidentNextStatuses(i.status).map((to) => (
              <IncidentStatusForm
                key={to}
                closing={to === "CLOSED"}
                label={t(to === "OPEN" ? "reopen" : `to.${to}`)}
                action={setIncidentStatusAction.bind(null, booking.id, i.id, to)}
              />
            ))}
          </div>
        </article>
      ))}
      <IncidentForm
        action={reportIncidentAction.bind(null, booking.id)}
        today={day}
        nowTime={time}
      />
    </section>
  );
}
