import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { PANEL_BODY } from "@/components/admin/console-panel";
import { BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DRAFT_RETENTION_DAYS, draftHref } from "@/lib/booking-draft";
import { formatDateTime } from "@/lib/date-format";
import { agencyDateTime } from "@/lib/rental-search";
import { listBookingDrafts } from "@/server/booking-drafts";
import { deleteBookingDraftAction, saveBookingDraftAction } from "../actions";

/**
 * Bookings started and left (D55), above the first step while no customer is chosen: the
 * customer, the car and the dates if picked, who saved it and when; take up or throw away.
 */
export async function DraftList() {
  await connection();
  const [t, format, drafts] = await Promise.all([
    getTranslations("AgencyBooking.drafts"),
    getFormatter(),
    listBookingDrafts(new Date()),
  ]);
  if (drafts.length === 0) return null;
  const at = (date: string | null, time: string | null) =>
    date ? agencyDateTime(date, time ?? "00:00") : null;
  return (
    <section aria-labelledby="drafts" className={`${PANEL_BODY} space-y-3`}>
      <div className="space-y-1">
        <h2 id="drafts" className={SECTION_TITLE}>
          {t("title")} <span className="text-muted text-base font-normal">({drafts.length})</span>
        </h2>
        <p className="text-muted text-sm">{t("intro", { days: DRAFT_RETENTION_DAYS })}</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {drafts.map((d) => {
          const q = new URLSearchParams(d.query);
          const start = at(q.get("start"), q.get("startTime"));
          const end = at(q.get("end"), q.get("endTime"));
          return (
            <li key={d.id} className="rounded-card space-y-2 border p-3">
              <div>
                <p className="font-semibold">{d.customer.name}</p>
                <p className="text-sm">
                  {d.vehicle
                    ? `${d.vehicle.brand} ${d.vehicle.model} · ${d.vehicle.plate}`
                    : t("noVehicle")}
                </p>
                {start && (
                  <p className="text-sm tabular-nums">
                    {end
                      ? t("dates", {
                          start: formatDateTime(format, start),
                          end: formatDateTime(format, end),
                        })
                      : t("from", { start: formatDateTime(format, start) })}
                  </p>
                )}
                <p className="text-muted text-xs">
                  {t("savedBy", { name: d.savedByName, date: formatDateTime(format, d.updatedAt) })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={draftHref(d.query)} className={`${BUTTON_SECONDARY} min-h-10! px-3!`}>
                  {t("resume")}
                </Link>
                <ActionButton
                  small
                  variant="danger"
                  label={t("delete")}
                  confirm={t("deleteConfirm", { name: d.customer.name })}
                  action={deleteBookingDraftAction.bind(null, d.id)}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Once a customer is chosen: keep the steps as a draft, to finish later or on another device. */
export async function SaveDraftButton({ query }: { query: string }) {
  const t = await getTranslations("AgencyBooking.drafts");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ActionButton
        small
        label={t("save")}
        doneLabel={t("saved")}
        action={saveBookingDraftAction.bind(null, query)}
      />
      <span className="text-muted text-xs">{t("saveHint")}</span>
    </div>
  );
}
