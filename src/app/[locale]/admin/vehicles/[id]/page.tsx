import { formatDateTime } from "@/lib/date-format";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { endOrOpen, knownEnd } from "@/lib/open-end";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { AppointmentDialog } from "@/components/admin/appointment-dialog";
import { VehicleCalendar } from "@/components/admin/vehicle-calendar";
import { DamageForm, RepairForm } from "@/components/fleet-care/forms";
import { DamageItem, DamageList, PhotoGrid } from "@/components/fleet-care/views";
import { Loading } from "@/components/loading";
import { pickTab, TabLinks } from "@/components/tab-links";
import { Tip } from "@/components/tip";
import {
  ACTION_LINK,
  BUTTON_SECONDARY,
  LABEL,
  PAGE_TITLE,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { PANEL, PANEL_BODY } from "@/components/admin/console-panel";
import { VehicleStateBadge } from "@/components/admin/vehicle-state-badge";
import { VehicleImage } from "@/components/vehicle-image";
import { VEHICLE_HOLDS, holdState, vehicleState } from "@/lib/vehicle-state";
import { LineIcon } from "@/components/line-icon";
import { Link } from "@/i18n/navigation";
import { agencyMonth, monthGrid, parseMonth } from "@/lib/appointments";
import type { CarPart } from "@/lib/damage-plan";
import { agencyToday } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { listMaintenance } from "@/server/agenda";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { listAllDiscounts } from "@/server/discounts";
import { DiscountForm } from "@/components/admin/discount-form";
import { DailyRateForm } from "@/components/admin/daily-rate-form";
import { OptionForm } from "@/components/admin/option-form";
import { getVehicleOptionsAdmin } from "@/server/rental-options";
import { saveOptionAction, toggleVehicleOptionAction } from "../options/actions";
import { ScanSection } from "@/components/admin/scan-section";
import type { VehicleCategory } from "@/lib/rental-search";
import { getAppointment, getVehicleCalendar } from "@/server/appointments";
import { AppointmentEditDialog } from "@/components/admin/appointment-edit-dialog";
import { agencyDayAndTime } from "@/lib/rental-search";
import { getVehicleFile, listKnownGarages } from "@/server/fleet-care";
import { isStorageConfigured } from "@/server/storage";
import { vehicleRemovalKind } from "@/server/vehicle-removal";
import { vehicleGaps } from "@/lib/missing-info";
import {
  deleteAppointmentAction,
  deleteAppointmentFromDialogAction,
  deleteVehicleAction,
  restoreVehicleAction,
  setDailyRateAction,
  setVehicleHoldAction,
} from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("FleetCare");
  return { title: t("pageTitle") };
}

export default function AdminVehiclePage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/vehicles/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <VehicleFile params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const DAY = { dateStyle: "medium" } as const;
const DAY_MONTH = { day: "2-digit", month: "2-digit" } as const;
const TABS = ["overview", "calendar", "damages", "offer", "bookings", "papers"] as const;

async function VehicleFile({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/admin/vehicles/[id]">, "params" | "searchParams">) {
  await requireAdmin("FLEET");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // A malformed id would make Postgres throw.
  if (!z.uuid().safeParse(id).success) notFound();
  await connection(); // "today" for the repair form and the calendar
  const now = new Date();
  const month = parseMonth(query.month) ?? agencyMonth(now);
  const grid = monthGrid(month);
  const [{ can }, t, ta, tap, tag, tt, tacc, format, vehicle, calendar, [maintenance]] =
    await Promise.all([
      getAdminAccess(),
      getTranslations("FleetCare"),
      getTranslations("Admin"),
      getTranslations("Appointments"),
      getTranslations("Agenda"),
      getTranslations("FleetCare.tiles"),
      getTranslations("Account"),
      getFormatter(),
      getVehicleFile(id),
      getVehicleCalendar(id, grid.from, grid.to, now),
      listMaintenance(now, id),
    ]);
  if (!vehicle) notFound();
  const bookingsRight = can("BOOKINGS");
  const [removal, tr, th, locale, garages] = await Promise.all([
    vehicleRemovalKind(id),
    getTranslations("Admin.vehicleRemoval"),
    getTranslations("Hints.vehicleState"),
    getLocale(),
    listKnownGarages(),
  ]);
  const today = agencyToday(now);
  // Who has the car right now (a confirmed booking under way), for the state badge.
  // From the bookings not over yet, not the displayed month: same reason as `running` below.
  // A car not brought back yet is still with its last customer, not with the next one.
  const current =
    calendar.out ??
    calendar.upcomingBookings.find(
      (b) => b.status === "CONFIRMED" && b.startAt <= now && endOrOpen(b.endAt) > now,
    );
  const when = (d: Date) => formatDateTime(format, d);
  const gaps = vehicle.retiredAt ? [] : vehicleGaps(vehicle);
  const gapsLabel = ta("missingInfo.label", {
    items: format.list(gaps.map((g) => ta(`missingInfo.vehicle.${g}`))),
  });
  const tab = pickTab(
    query.tab ?? (query.block === "1" || query.month ? "calendar" : undefined),
    TABS,
  );
  // The calendar of the month shown, and the appointment opened from it (?appointment=…).
  const calendarHref = `/admin/vehicles/${id}?tab=calendar&month=${month}`;
  const appointmentId = typeof query.appointment === "string" ? query.appointment : "";
  const editing =
    tab === "calendar" && z.uuid().safeParse(appointmentId).success
      ? await getAppointment(appointmentId, id)
      : null;
  const tc = await getTranslations("Cars");
  const tcommon = await getTranslations("Common");
  // What the car is doing now, same badge as the fleet list.
  const hold = maintenance?.holdReason ?? vehicle.holdReason;
  // From the list of what is not over yet, not the displayed month: on another month the
  // running appointment was missed and the badge disagreed with the list.
  const running = calendar.upcoming.find((a) => a.startAt <= now);
  const state = vehicleState({
    active: vehicle.active,
    hold,
    out: !!current,
    appointment: running?.kind,
    blocker: maintenance?.majorDamage
      ? "majorDamage"
      : maintenance?.alerts.some((a) => a.kind === "inspection" && a.overdue)
        ? "inspectionOverdue"
        : null,
  });

  // The state dialog, opened by the badge (not once retired).
  const holdChange = vehicle.retiredAt
    ? undefined
    : {
        current: hold ?? "IN_SERVICE",
        visible: vehicle.active,
        running: running && {
          id: running.id,
          text: knownEnd(running.endAt)
            ? ta("vehicleState.backOn", {
                kind: tap(`kind.${running.kind}`),
                date: when(running.endAt),
              })
            : ta("vehicleState.backOpen", { kind: tap(`kind.${running.kind}`) }),
        },
        rented:
          current &&
          ta("vehicleHold.rented", {
            reference: current.reference,
            date: current.endAt ? when(current.endAt) : tcommon("openEnd"),
          }),
        action: setVehicleHoldAction.bind(null, vehicle.id),
        choices: (["IN_SERVICE", ...VEHICLE_HOLDS] as const).map((value) => {
          const s = value === "IN_SERVICE" ? "available" : holdState(value);
          return { value, state: s, label: ta(`vehicleState.${s}`), hint: th(s) };
        }),
      };

  const place = (d: { part: CarPart | null; location: string }) =>
    [d.part && t(`parts.${d.part}`), d.location].filter(Boolean).join(" · ");
  const open = vehicle.damages.filter((d) => !d.repair);
  const fixed = vehicle.damages.filter((d) => d.repair);
  const source = (d: (typeof vehicle.damages)[number]) =>
    [
      t("reportedOn", { date: format.dateTime(d.reportedAt, DAY) }),
      d.reportedBy?.name,
      d.inspection &&
        t("foundAt", {
          kind: t(`kind.${d.inspection.kind}`),
          reference: d.inspection.booking.reference,
        }),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <article className="space-y-5">
      <header className="space-y-4">
        <Link href="/admin/vehicles" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </Link>
        {/* The car: photo, name, plate and what it is doing now, the dates of the rental under way. */}
        <div
          // Phones (owner request 2026-12-11): a thumbnail beside the name, so the tabs
          // and the overview come on the first screen, as in a console.
          className={`${PANEL} grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3 p-3 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] sm:gap-6 sm:p-4`}
        >
          <div>
            <VehicleImage
              src={vehicle.imageUrl}
              kind={vehicle.category}
              sizes="(min-width: 640px) 16rem, 6rem"
              priority
            />
          </div>
          <div className="min-w-0 space-y-1 sm:space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 pt-2.5">
                <span className={`${LABEL} text-muted`}>{tc(`category.${vehicle.category}`)}</span>
                {/* Dates of the rental under way, in red, day and month only: read at a glance. */}
                {current && (
                  <span className="text-danger font-semibold tabular-nums">
                    <span className="sr-only">{tap("currentBooking")} </span>
                    {/* Not dateTimeRange: over New Year it adds the years, too long here. */}
                    {[
                      format.dateTime(current.startAt, DAY_MONTH),
                      current.endAt
                        ? format.dateTime(current.endAt, DAY_MONTH)
                        : tcommon("openEnd"),
                    ].join(" – ")}
                  </span>
                )}
              </p>
              {/* Details missing from the record: a sign that opens the first one to fill in. */}
              {gaps[0] && (
                <Link
                  href={`/admin/vehicles/${vehicle.id}/edit#gap-${gaps[0]}`}
                  aria-label={gapsLabel}
                  title={gapsLabel}
                  className="rounded-control hover:bg-surface text-warning -mr-2 grid size-11 shrink-0 place-items-center"
                >
                  <LineIcon name="alert" className="size-5" />
                </Link>
              )}
              <Link
                href={`/admin/vehicles/${vehicle.id}/edit`}
                aria-label={ta("vehicleForm.edit")}
                title={ta("vehicleForm.edit")}
                className="rounded-control hover:bg-surface grid size-11 shrink-0 place-items-center"
              >
                <LineIcon name="pencil" className="size-5" />
              </Link>
            </div>
            <h1 className={`${PAGE_TITLE} max-sm:!text-xl`}>
              {vehicle.brand} {vehicle.model}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <span className="border-foreground rounded-control border-2 px-2 font-mono font-semibold tracking-wide">
                {vehicle.plate}
              </span>
              <span className="text-muted tabular-nums">{vehicle.year}</span>
              <VehicleStateBadge
                state={state}
                label={ta(`vehicleState.${state}`)}
                change={holdChange}
              />
            </div>
          </div>
        </div>
        {vehicle.retiredAt && (
          <div
            role="status"
            className={`${PANEL} border-l-danger flex flex-wrap items-center justify-between gap-3 border-l-4 p-4`}
          >
            <p className="font-medium">
              {tr("retiredOn", { date: format.dateTime(vehicle.retiredAt, DAY) })}
            </p>
            <ActionButton
              variant="primary"
              label={tr("restore")}
              confirm={tr("restoreConfirm")}
              action={restoreVehicleAction.bind(null, vehicle.id)}
            />
          </div>
        )}
        {!isStorageConfigured() && (
          <p
            role="note"
            className={`${PANEL} border-l-danger text-danger border-l-4 px-4 py-3 text-sm`}
          >
            {t("errors.storageUnavailable")}
          </p>
        )}
      </header>

      {/* One task per tab (owner request, D52): the file used to be one long scroll. Each tab
          has its own address (?tab=), so the planning and the dashboard link straight to it. */}
      <TabLinks
        tour="vehicle-tabs"
        label={t("tabs.label")}
        current={tab}
        tabs={TABS.map((k) => ({
          key: k,
          label: t(`tabs.${k}`),
          href:
            k === "overview"
              ? `/admin/vehicles/${vehicle.id}`
              : `/admin/vehicles/${vehicle.id}?tab=${k}`,
          count:
            k === "damages" ? open.length : k === "calendar" ? calendar.upcoming.length : undefined,
        }))}
      />

      {tab === "overview" && (
        <>
          {/* Who has the car now (or, if nobody, who takes it next), opening the booking. */}
          {(() => {
            const shown =
              current ??
              calendar.upcomingBookings.find((b) => b.startAt <= now) ??
              calendar.upcomingBookings[0];
            const isCurrent = !!shown && shown.startAt <= now;
            return (
              <section aria-labelledby="current-booking" className={`${PANEL_BODY} space-y-3`}>
                <h2 id="current-booking" className={SECTION_TITLE}>
                  {tap(isCurrent || !shown ? "currentBooking" : "nextBooking")}
                </h2>
                {shown ? (
                  <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                    {bookingsRight ? (
                      <Link
                        href={`/admin/bookings/${shown.id}`}
                        className="text-link font-mono underline"
                      >
                        {shown.reference}
                      </Link>
                    ) : (
                      <span className="font-mono">{shown.reference}</span>
                    )}
                    <span className="font-medium">{shown.user.name}</span>
                    <span>
                      {shown.endAt
                        ? tap("period", { start: when(shown.startAt), end: when(shown.endAt) })
                        : tap("periodOpen", { start: when(shown.startAt) })}
                    </span>
                    <span className="text-muted">{tacc(`status.${shown.status}`)}</span>
                  </p>
                ) : (
                  <p className="text-muted text-sm">{tap("noCurrentBooking")}</p>
                )}
              </section>
            );
          })()}
          {/* The car at a glance: two tiles, red when something needs doing. */}
          {maintenance && (
            <ul className="grid gap-4 sm:grid-cols-2">
              <Tile title={tt("maintenance")} warn={maintenance.alerts.some((a) => a.overdue)}>
                <dl className="space-y-1 text-sm">
                  {[
                    [
                      tt("inspection"),
                      maintenance.technicalInspectionDueOn
                        ? format.dateTime(maintenance.technicalInspectionDueOn, {
                            dateStyle: "medium",
                            timeZone: "UTC",
                          })
                        : tag("notFilled"),
                    ],
                    [
                      tt("odometer"),
                      maintenance.currentKm === null
                        ? tag("notFilled")
                        : t("km", { km: format.number(maintenance.currentKm) }),
                    ],
                    [tt("nextService"), t("km", { km: format.number(maintenance.nextServiceKm) })],
                  ].map(([term, value]) => (
                    <div key={term} className="flex justify-between gap-3">
                      <dt className="text-muted">{term}</dt>
                      <dd className="text-right font-medium tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Tile>
              <Tile title={tt("insurance")}>
                <dl className="space-y-1 text-sm">
                  {[
                    [tt("insurer"), maintenance.insurance.insurerName ?? tag("notFilled")],
                    [tt("policy"), maintenance.insurance.policyNumber ?? tag("notFilled")],
                    [
                      tt("excess"),
                      maintenance.insurance.excessCents === null
                        ? tag("notFilled")
                        : formatCents(format, maintenance.insurance.excessCents),
                    ],
                  ].map(([term, value]) => (
                    <div key={term} className="flex justify-between gap-3">
                      <dt className="text-muted">{term}</dt>
                      <dd className="min-w-0 text-right font-medium break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Tile>
            </ul>
          )}
          {/* Last in the overview, out of the daily work: taking the car out of the fleet for good. */}
          {(removal === "delete" || removal === "retire") && (
            <section
              aria-labelledby="removal"
              className={`${PANEL_BODY} border-l-danger space-y-3 border-l-4`}
            >
              <h2 id="removal" className={SECTION_TITLE}>
                {tr("deleteTitle")}
              </h2>
              <p className="text-muted max-w-prose text-sm">
                {tr(removal === "delete" ? "deleteText" : "retireText")}
              </p>
              <ActionButton
                variant="danger"
                label={tr("delete")}
                confirm={tr(removal === "delete" ? "deleteConfirm" : "retireConfirm", {
                  plate: vehicle.plate,
                })}
                action={deleteVehicleAction.bind(null, vehicle.id, locale)}
              />
            </section>
          )}
        </>
      )}

      {tab === "calendar" && (
        <section id="calendar" className={`${PANEL_BODY} scroll-mt-20 space-y-5`}>
          {/* The title and, beside it, the button that opens the appointment popup. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={SECTION_TITLE}>{tap("title")}</h2>
            {/* id "block": the planning's "block dates" link lands here (?block=1). */}
            <div id="block" className="scroll-mt-20">
              <AppointmentDialog
                vehicleId={vehicle.id}
                today={today}
                openAtFirst={query.block === "1"}
              />
            </div>
          </div>
          {editing && (
            <AppointmentEditDialog
              key={editing.id}
              vehicleId={vehicle.id}
              today={today}
              back={calendarHref}
              values={{
                id: editing.id,
                kind: editing.kind,
                startDate: agencyDayAndTime(editing.startAt).day,
                startTime: agencyDayAndTime(editing.startAt).time,
                ...(knownEnd(editing.endAt)
                  ? {
                      endDate: agencyDayAndTime(editing.endAt).day,
                      endTime: agencyDayAndTime(editing.endAt).time,
                      openEnd: false,
                    }
                  : { endDate: "", endTime: "18:00", openEnd: true }),
                notes: editing.notes,
              }}
              deleteAction={deleteAppointmentFromDialogAction.bind(
                null,
                editing.id,
                calendarHref,
                locale,
              )}
            />
          )}
          <VehicleCalendar
            vehicleId={vehicle.id}
            month={month}
            today={today}
            bookings={calendar.bookings}
            appointments={calendar.appointments}
          />
          {/* The bookings of this car still to come or under way, each opening its file. */}
          <div className="space-y-3">
            <h3 className={SUBSECTION_TITLE}>{tap("upcomingBookings")}</h3>
            {calendar.upcomingBookings.length === 0 ? (
              <p className="text-muted text-sm">{tap("noUpcomingBookings")}</p>
            ) : (
              <ul className="divide-y border-t">
                {calendar.upcomingBookings.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm"
                  >
                    {bookingsRight ? (
                      <Link
                        href={`/admin/bookings/${b.id}`}
                        className="text-link font-mono underline"
                      >
                        {b.reference}
                      </Link>
                    ) : (
                      <span className="font-mono">{b.reference}</span>
                    )}
                    <span>{b.user.name}</span>
                    <span>
                      {b.endAt
                        ? tap("period", { start: when(b.startAt), end: when(b.endAt) })
                        : tap("periodOpen", { start: when(b.startAt) })}
                    </span>
                    <span className="text-muted">{tacc(`status.${b.status}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-3">
            <h3 className={SUBSECTION_TITLE}>{tap("upcoming")}</h3>
            {calendar.upcoming.length === 0 ? (
              <p className="text-muted text-sm">{tap("noUpcoming")}</p>
            ) : (
              <ul className="divide-y border-t">
                {calendar.upcoming.map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm"
                  >
                    <span className="text-danger font-medium">{tap(`kind.${a.kind}`)}</span>
                    <span>
                      {knownEnd(a.endAt)
                        ? tap("period", { start: when(a.startAt), end: when(a.endAt) })
                        : tap("periodOpen", { start: when(a.startAt) })}
                    </span>
                    {a.notes && <span className="text-muted">{a.notes}</span>}
                    {a.createdBy && (
                      <span className="text-muted text-sm">
                        {tap("createdBy", { name: a.createdBy.name })}
                      </span>
                    )}
                    <span className="ml-auto flex flex-wrap items-center gap-3">
                      <Link
                        href={`${calendarHref}&appointment=${a.id}`}
                        scroll={false}
                        className={ACTION_LINK}
                      >
                        {tap("edit")}
                      </Link>
                      <ActionButton
                        variant="danger"
                        label={tap("delete")}
                        confirm={tap("deleteConfirm")}
                        action={deleteAppointmentAction.bind(null, a.id)}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {tab === "damages" && (
        <>
          <section data-tour="damages" className={`${PANEL_BODY} space-y-5`}>
            <h2 className={SECTION_TITLE}>
              {t("openDamages")}{" "}
              <span className={`tabular-nums ${open.length > 0 ? "text-danger" : "text-muted"}`}>
                ({open.length})
              </span>
            </h2>
            {open.length === 0 ? (
              <p className="text-muted">{t("noOpenDamage")}</p>
            ) : (
              <DamageList damages={open} meta={source} />
            )}
            <details className="group">
              <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                {t("addDamage")}
              </summary>
              <div className="mt-4">
                <DamageForm vehicleId={vehicle.id} />
              </div>
            </details>
          </section>

          <section className={`${PANEL_BODY} space-y-5`}>
            <h2 className={SECTION_TITLE}>{t("repairs")}</h2>
            <details className="group">
              <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                {t("addRepair")}
              </summary>
              <div className="mt-4">
                <RepairForm
                  vehicleId={vehicle.id}
                  today={today}
                  garages={garages}
                  openDamages={open.map((d) => ({
                    id: d.id,
                    label: `${place(d)} — ${d.description}`,
                  }))}
                />
              </div>
            </details>
            {vehicle.repairs.length === 0 ? (
              <p className="text-muted">{t("noRepair")}</p>
            ) : (
              <ol className="space-y-6">
                {vehicle.repairs.map((r) => (
                  <li key={r.id} className="space-y-3 border-t pt-4">
                    <p className={`${LABEL} text-muted`}>
                      {[
                        format.dateTime(r.performedAt, DAY),
                        r.garage,
                        r.mileageKm !== null && t("km", { km: format.number(r.mileageKm) }),
                        r.costCents !== null && formatCents(format, r.costCents),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="whitespace-pre-line">{r.description}</p>
                    {r.damages.length > 0 && (
                      <p className="text-sm">
                        {t("fixed")} {r.damages.map(place).join(", ")}
                      </p>
                    )}
                    {r.createdBy && (
                      <p className="text-muted text-sm">
                        {t("loggedBy", { name: r.createdBy.name })}
                      </p>
                    )}
                    <PhotoGrid photos={r.photos} />
                  </li>
                ))}
              </ol>
            )}
          </section>
          {fixed.length > 0 && (
            <section className={`${PANEL_BODY} space-y-5`}>
              <h2 className={SECTION_TITLE}>{t("damageHistory")}</h2>
              {fixed.map((d) => (
                <DamageItem
                  key={d.id}
                  damage={d}
                  meta={`${source(d)} · ${t("repairedOn", { date: format.dateTime(d.repair!.performedAt, DAY) })}`}
                />
              ))}
            </section>
          )}
        </>
      )}

      {tab === "offer" && maintenance && (
        <>
          <ul className="grid gap-4 sm:grid-cols-2">
            <Tile title={tt("price")}>
              <p className="text-2xl font-semibold tabular-nums">
                {formatCents(format, vehicle.dailyRateCents)}
                <span className="text-muted text-sm font-normal"> {ta("vehicleForm.perDay")}</span>
              </p>
              <p className="text-sm">
                {ta(vehicle.active ? "vehicleForm.isActive" : "vehicleForm.isInactive")}
              </p>
              <DailyRateForm
                action={setDailyRateAction.bind(null, vehicle.id)}
                current={(vehicle.dailyRateCents / 100).toFixed(2).replace(".", ",")}
              />
            </Tile>
          </ul>
          <VehicleDiscounts vehicle={vehicle} now={now} />
          <VehicleOptions vehicleId={vehicle.id} />
        </>
      )}

      {/* Every booking of the car, newest first, each opening its file (owner request 2026-12-24:
          this tab listed only the inspections). */}
      {tab === "bookings" && (
        <section className={`${PANEL_BODY} space-y-5`}>
          <h2 className={SECTION_TITLE}>{t("tabs.bookings")}</h2>
          {vehicle.bookings.length === 0 ? (
            <p className="text-muted">{t("noBooking")}</p>
          ) : (
            <ul className="divide-y border-t">
              {vehicle.bookings.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm">
                  {bookingsRight ? (
                    <Link
                      href={`/admin/bookings/${b.id}`}
                      className="text-link font-mono underline"
                    >
                      {b.reference}
                    </Link>
                  ) : (
                    <span className="font-mono">{b.reference}</span>
                  )}
                  <span className="font-medium">{b.user.name}</span>
                  <span>
                    {b.endAt
                      ? tap("period", { start: when(b.startAt), end: when(b.endAt) })
                      : tap("periodOpen", { start: when(b.startAt) })}
                  </span>
                  <span className="text-muted">{tacc(`status.${b.status}`)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Papers of the car (D35): registration, inspection report, insurance; supplier invoices. */}
      {tab === "papers" && (
        <section className={`${PANEL_BODY} space-y-8`}>
          <ScanSection kind="VEHICLE_DOCUMENT" targetId={vehicle.id} level={2} />
          <ScanSection kind="SUPPLIER_INVOICE" targetId={vehicle.id} level={2} />
        </section>
      )}
    </article>
  );
}

/** One fact tile of the vehicle header. `warn`: something to do, red edge. */
function Tile({
  title,
  warn = false,
  children,
}: {
  title: string;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className={`${PANEL} space-y-2 p-4 ${warn ? "border-l-danger border-l-4" : ""}`}>
      <p className={`${LABEL} ${warn ? "text-danger" : "text-muted"}`}>{title}</p>
      {children}
    </li>
  );
}

/**
 * Discounts this car gets (fleet-wide, its category or itself), running ones only, and a form
 * to create one for this car alone. Marketing right only: the page checks FLEET, this checks
 * MARKETING (the Server Action checks it again).
 */
async function VehicleDiscounts({
  vehicle,
  now,
}: {
  vehicle: { id: string; brand: string; model: string; plate: string; category: VehicleCategory };
  now: Date;
}) {
  const { can } = await getAdminAccess();
  if (!can("MARKETING")) return null;
  const [t, tc, format, all] = await Promise.all([
    getTranslations("Discounts"),
    getTranslations("Cars"),
    getFormatter(),
    listAllDiscounts(),
  ]);
  const running = all.filter(
    (d) =>
      d.active &&
      !(d.endsAt && d.endsAt <= now) &&
      (d.vehicleId ? d.vehicleId === vehicle.id : !d.category || d.category === vehicle.category),
  );
  const day = (date: Date) => format.dateTime(date, { dateStyle: "medium" });
  const scope = (d: (typeof running)[number]) =>
    d.vehicleId ? t("vehicleOnly") : d.category ? tc(`category.${d.category}`) : t("scopeAll");
  const label = `${vehicle.brand} ${vehicle.model} (${vehicle.plate})`;
  return (
    <section id="discounts" className={`${PANEL_BODY} scroll-mt-20 space-y-4`}>
      <h2 className={SECTION_TITLE}>
        {t("vehicleTitle")}{" "}
        <span className="text-muted text-base font-normal">({running.length})</span>
      </h2>
      {running.length === 0 ? (
        <p className="text-muted text-sm">{t("vehicleNone")}</p>
      ) : (
        <ul className="divide-y border-t">
          {running.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="bg-primary text-primary-foreground rounded-control px-2 py-1 font-semibold tabular-nums">
                −{d.percent} %
              </span>
              <span className="font-medium">{d.name}</span>
              <span className="text-muted text-sm">{scope(d)}</span>
              {d.code && (
                <span className="rounded-control border px-2 py-0.5 font-mono text-sm">
                  {d.code}
                </span>
              )}
              {d.user && (
                <span className="rounded-control border px-2 py-0.5 text-sm">
                  {t("cardPersonal", { name: d.user.name })}
                </span>
              )}
              {d.endsAt && (
                <span className="text-muted text-sm">
                  {t("periodUntil", { until: day(new Date(d.endsAt.getTime() - 1)) })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/admin/discounts" className="text-link inline-block py-1 text-sm underline">
          {t("allDiscounts")}
        </Link>
      </div>
      <details className="group">
        <summary className={`${BUTTON_SECONDARY} cursor-pointer list-none`}>
          <span aria-hidden="true">+</span> {t("createForVehicle")}
        </summary>
        <div className="mt-4">
          <DiscountForm
            categories={[]}
            vehicles={[{ value: `vehicle:${vehicle.id}`, label }]}
            lockedScope={{ value: `vehicle:${vehicle.id}`, label }}
          />
        </div>
      </details>
    </section>
  );
}

/**
 * Options of this car (D47): its own (the roof tent of this Duster), edited here, and those of
 * the catalogue, switched on or off for it. Billed per day on top of the rental, never discounted.
 */
async function VehicleOptions({ vehicleId }: { vehicleId: string }) {
  const [t, format, { own, catalogue }] = await Promise.all([
    getTranslations("Admin.options"),
    getFormatter(),
    getVehicleOptionsAdmin(vehicleId),
  ]);
  const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  const perDay = (cents: number) => t("perDay", { amount: formatCents(format, cents) });
  return (
    <section id="options" className={`${PANEL_BODY} scroll-mt-20 space-y-5`}>
      <h2 className={`${SECTION_TITLE} flex items-center gap-2`}>
        {t("vehicleTitle")}
        <Tip text={t("vehicleIntro")} focusable>
          <InfoIcon />
        </Tip>
      </h2>
      <div className="space-y-3">
        <h3 className="font-semibold">{t("ownTitle")}</h3>
        {own.length === 0 ? (
          <p className="text-muted text-sm">{t("ownEmpty")}</p>
        ) : (
          <ul className="divide-y border-t">
            {own.map((o) => (
              <li key={o.id} className="space-y-2 py-3">
                <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="font-medium">{o.name}</span>
                  <span className="tabular-nums">{perDay(o.dailyRateCents)}</span>
                  {!o.active && (
                    <span className="rounded-control border px-2 py-0.5 text-sm">
                      {t("inactive")}
                    </span>
                  )}
                </p>
                {o.description && <p className="text-muted text-sm">{o.description}</p>}
                <OptionForm
                  action={saveOptionAction.bind(null, vehicleId, o.id)}
                  current={{
                    name: o.name,
                    description: o.description,
                    price: euros(o.dailyRateCents),
                    active: o.active,
                  }}
                  openLabel={t("edit")}
                />
              </li>
            ))}
          </ul>
        )}
        <OptionForm action={saveOptionAction.bind(null, vehicleId, null)} openLabel={t("addOwn")} />
      </div>
      <div className="space-y-3">
        <h3 className="font-semibold">{t("catalogueOnVehicle")}</h3>
        {catalogue.length === 0 ? (
          <p className="text-muted text-sm">{t("catalogueEmpty")}</p>
        ) : (
          <ul className="divide-y border-t">
            {catalogue.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="font-medium">{o.name}</span>{" "}
                  <span className="tabular-nums">· {perDay(o.dailyRateCents)}</span>
                  <span className="text-muted block text-sm">
                    {!o.active ? t("inactive") : o.enabled ? t("offered") : t("notOffered")}
                  </span>
                </span>
                <ActionButton
                  action={toggleVehicleOptionAction.bind(null, vehicleId, o.id, !o.enabled)}
                  label={o.enabled ? t("disable") : t("enable")}
                />
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin/vehicles/options" className="text-link inline-block text-sm underline">
          {t("manageCatalogue")}
        </Link>
      </div>
    </section>
  );
}

/** The "i" of an info bubble (Tip): the explanation opens on hover, tap or keyboard focus. */
function InfoIcon() {
  return (
    <span
      aria-hidden="true"
      className="text-muted grid size-5 place-items-center rounded-full border text-sm font-semibold"
    >
      i
    </span>
  );
}
