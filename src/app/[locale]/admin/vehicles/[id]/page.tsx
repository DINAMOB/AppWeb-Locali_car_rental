import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { DamageForm, RepairForm } from "@/components/fleet-care/forms";
import { DamageItem, FuelGauge, PhotoGrid } from "@/components/fleet-care/views";
import { Loading } from "@/components/loading";
import { ACTION_LINK, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { agencyToday } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { getVehicleFile } from "@/server/fleet-care";
import { isStorageConfigured } from "@/server/storage";

export default function AdminVehiclePage({ params }: PageProps<"/[locale]/admin/vehicles/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <VehicleFile params={params} />
    </Suspense>
  );
}

const DAY = { dateStyle: "medium" } as const;

async function VehicleFile({ params }: Pick<PageProps<"/[locale]/admin/vehicles/[id]">, "params">) {
  await requireAdmin();
  const { id } = await params;
  // A malformed id would make Postgres throw.
  if (!z.uuid().safeParse(id).success) notFound();
  await connection(); // "today" for the repair form
  const [t, ta, tp, format, vehicle] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("Planning"),
    getFormatter(),
    getVehicleFile(id),
  ]);
  if (!vehicle) notFound();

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
        <h1 className="text-3xl">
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
        {!isStorageConfigured() && (
          <p role="note" className="border-danger text-danger border-l-4 py-2 pl-4 text-sm">
            {t("errors.storageUnavailable")}
          </p>
        )}
      </header>

      <section className="space-y-6">
        <h2 className="text-2xl">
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
        <h2 className="text-2xl">{t("repairs")}</h2>
        <details className="group">
          <summary className={`${ACTION_LINK} cursor-pointer list-none`}>{t("addRepair")}</summary>
          <div className="mt-4">
            <RepairForm
              vehicleId={vehicle.id}
              today={agencyToday(new Date())}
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
          <h2 className="text-2xl">{t("damageHistory")}</h2>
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
        <h2 className="text-2xl">{t("inspections")}</h2>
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
