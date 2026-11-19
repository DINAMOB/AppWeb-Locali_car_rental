import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { AppointmentForm } from "@/components/admin/appointment-form";
import { VehicleCalendar } from "@/components/admin/vehicle-calendar";
import { DamageForm, RepairForm } from "@/components/fleet-care/forms";
import { DamageItem, FuelGauge, PhotoGrid } from "@/components/fleet-care/views";
import { Loading } from "@/components/loading";
import { ACTION_LINK, LABEL, PAGE_TITLE, SECTION_TITLE, SUBSECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { agencyMonth, monthGrid, parseMonth } from "@/lib/appointments";
import { agencyToday } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { listMaintenance } from "@/server/agenda";
import { requireAdmin } from "@/server/auth";
import { getVehicleCalendar } from "@/server/appointments";
import { getVehicleFile } from "@/server/fleet-care";
import { isStorageConfigured } from "@/server/storage";
import { deleteAppointmentAction, setVehicleInServiceAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("vehicles") };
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
  const [t, ta, tp, tap, tag, format, vehicle, calendar, [maintenance]] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("Planning"),
    getTranslations("Appointments"),
    getTranslations("Agenda"),
    getFormatter(),
    getVehicleFile(id),
    getVehicleCalendar(id, grid.from, grid.to, now),
    listMaintenance(now, id),
  ]);
  if (!vehicle) notFound();
  const today = agencyToday(now);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short" });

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
    <article className="space-y-12">
      <header className="space-y-3">
        <Link href="/admin/vehicles" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {ta("vehicles")}
        </Link>
        <h1 className={PAGE_TITLE}>
          {vehicle.brand} {vehicle.model}
        </h1>
        <p className="text-muted font-mono text-sm">
          {vehicle.plate} · {vehicle.year}
        </p>
        <p className="flex flex-wrap items-center gap-4 text-sm">
          <span>
            {formatCents(format, vehicle.dailyRateCents)} {ta("vehicleForm.perDay")} ·{" "}
            {ta(vehicle.active ? "vehicleForm.isActive" : "vehicleForm.isInactive")}
          </span>
          <Link href={`/admin/vehicles/${vehicle.id}/edit`} className="text-link underline">
            {ta("vehicleForm.edit")}
          </Link>
          <Link href="/admin/planning" className="text-link underline">
            {tp("openPlanning")}
          </Link>
        </p>
        {maintenance && (
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span className={maintenance.inService ? undefined : "text-danger"}>
              {maintenance.inService
                ? tag("inService")
                : tag("outOfService", {
                    date: maintenance.outOfServiceSince
                      ? format.dateTime(maintenance.outOfServiceSince, DATE_TIME_FORMAT)
                      : "",
                  })}
            </span>
            <ActionButton
              variant={maintenance.inService ? "secondary" : "primary"}
              label={tag(maintenance.inService ? "takeOutOfService" : "putInService")}
              confirm={tag(
                maintenance.inService ? "takeOutOfServiceConfirm" : "putInServiceConfirm",
              )}
              action={setVehicleInServiceAction.bind(null, vehicle.id, !maintenance.inService)}
            />
          </div>
        )}
        {maintenance && (
          <p className="text-sm tabular-nums">
            {tag("vehicleLine", {
              inspection: maintenance.technicalInspectionDueOn
                ? format.dateTime(maintenance.technicalInspectionDueOn, {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  })
                : tag("notFilled"),
              km:
                maintenance.currentKm === null
                  ? tag("notFilled")
                  : format.number(maintenance.currentKm),
              next: format.number(maintenance.nextServiceKm),
            })}
          </p>
        )}
        {maintenance && (
          <p
            className={`text-sm tabular-nums ${maintenance.alerts.some((a) => a.kind === "insurance" && a.overdue) ? "text-danger" : ""}`}
          >
            {tag("insuranceLine", {
              insurer: maintenance.insurance.insurerName ?? tag("notFilled"),
              policy: maintenance.insurance.policyNumber ?? tag("notFilled"),
              excess:
                maintenance.insurance.excessCents === null
                  ? tag("notFilled")
                  : formatCents(format, maintenance.insurance.excessCents),
              until: maintenance.insurance.expiresOn
                ? format.dateTime(maintenance.insurance.expiresOn, {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  })
                : tag("notFilled"),
            })}
          </p>
        )}
        {!isStorageConfigured() && (
          <p role="note" className="border-danger text-danger border-l-4 py-2 pl-4 text-sm">
            {t("errors.storageUnavailable")}
          </p>
        )}
      </header>

      <section id="calendar" className="scroll-mt-20 space-y-6">
        <div className="space-y-2">
          <h2 className={SECTION_TITLE}>{tap("title")}</h2>
          <p className="text-muted max-w-prose text-sm">{tap("intro")}</p>
        </div>
        <VehicleCalendar
          vehicleId={vehicle.id}
          month={month}
          today={today}
          bookings={calendar.bookings}
          appointments={calendar.appointments}
        />
        <div className="space-y-3">
          <h3 className={SUBSECTION_TITLE}>{tap("upcoming")}</h3>
          {calendar.upcoming.length === 0 ? (
            <p className="text-muted text-sm">{tap("noUpcoming")}</p>
          ) : (
            <ul className="divide-y border-y">
              {calendar.upcoming.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm">
                  <span className="text-danger font-medium">{tap(`kind.${a.kind}`)}</span>
                  <span>{tap("period", { start: when(a.startAt), end: when(a.endAt) })}</span>
                  {a.notes && <span className="text-muted">{a.notes}</span>}
                  {a.createdBy && (
                    <span className="text-muted text-xs">
                      {tap("createdBy", { name: a.createdBy.name })}
                    </span>
                  )}
                  <span className="ml-auto">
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
        <details className="group">
          <summary className={`${ACTION_LINK} cursor-pointer list-none`}>{tap("add")}</summary>
          <div className="mt-4">
            <AppointmentForm vehicleId={vehicle.id} today={today} />
          </div>
        </details>
      </section>

      <section className="space-y-6">
        <h2 className={SECTION_TITLE}>
          {t("openDamages")} <span className="text-muted tabular-nums">({open.length})</span>
        </h2>
        {open.length === 0 ? (
          <p className="text-muted">{t("noOpenDamage")}</p>
        ) : (
          open.map((d) => <DamageItem key={d.id} damage={d} meta={source(d)} />)
        )}
        <details className="group">
          <summary className={`${ACTION_LINK} cursor-pointer list-none`}>{t("addDamage")}</summary>
          <div className="mt-4">
            <DamageForm vehicleId={vehicle.id} />
          </div>
        </details>
      </section>

      <section className="space-y-6">
        <h2 className={SECTION_TITLE}>{t("repairs")}</h2>
        <details className="group">
          <summary className={`${ACTION_LINK} cursor-pointer list-none`}>{t("addRepair")}</summary>
          <div className="mt-4">
            <RepairForm
              vehicleId={vehicle.id}
              today={today}
              openDamages={open.map((d) => ({
                id: d.id,
                label: `${d.location} — ${d.description}`,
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
                    {t("fixed")} {r.damages.map((d) => d.location).join(", ")}
                  </p>
                )}
                {r.createdBy && (
                  <p className="text-muted text-xs">{t("loggedBy", { name: r.createdBy.name })}</p>
                )}
                <PhotoGrid photos={r.photos} />
              </li>
            ))}
          </ol>
        )}
      </section>

      {fixed.length > 0 && (
        <section className="space-y-6">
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

      <section className="space-y-6">
        <h2 className={SECTION_TITLE}>{t("inspections")}</h2>
        {vehicle.bookings.length === 0 ? (
          <p className="text-muted">{t("noInspection")}</p>
        ) : (
          <ul className="divide-y border-y">
            {vehicle.bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm">
                <Link href={`/admin/bookings/${b.id}`} className="text-link font-mono underline">
                  {b.reference}
                </Link>
                {b.inspections.map((i) => (
                  <span key={i.kind} className="inline-flex flex-wrap items-center gap-2">
                    <span className={`${LABEL} text-muted`}>{t(`kind.${i.kind}`)}</span>
                    <span className="tabular-nums">
                      {t("km", { km: format.number(i.mileageKm) })}
                    </span>
                    <FuelGauge eighths={i.fuelEighths} />
                  </span>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
