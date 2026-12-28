import { getTranslations } from "next-intl/server";
import { IncidentForm, IncidentStatusForm } from "@/components/admin/incident-form";
import { FileFold } from "@/components/admin/file-fold";
import { incidentNextStatuses } from "@/lib/incident";
import { agencyDayAndTime } from "@/lib/rental-search";
import { listBookingIncidents } from "@/server/incidents";
import { reportIncidentAction, setIncidentStatusAction } from "../actions";
import type { BookingFileData } from "./state";
import { getWhen } from "./when";

/** Colour cue of a status (D42); the word always says it. */
const STATUS_STYLE = {
  OPEN: "text-danger",
  IN_PROGRESS: "text-warning",
  CLOSED: "text-success",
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
  const open = incidents.find((i) => i.status !== "CLOSED");
  return (
    <FileFold
      id="incidents"
      title={t("title")}
      aside={open ? t(`statuses.${open.status}`) : incidents.length || undefined}
      tone={open ? "warning" : "plain"}
      open={!!open}
    >
      {incidents.map((i) => (
        <article key={i.id} className="space-y-2 border-t pt-3 text-sm first-of-type:border-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{t(`kinds.${i.kind}`)}</h3>
            <span className={`text-sm font-semibold ${STATUS_STYLE[i.status]}`}>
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
    </FileFold>
  );
}
