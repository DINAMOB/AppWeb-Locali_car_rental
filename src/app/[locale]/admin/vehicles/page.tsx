import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { listAllVehicles } from "@/server/vehicles";

export default async function AdminVehiclesPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("vehicles")}</h1>
        <Link href="/admin/vehicles/new" className={BUTTON_PRIMARY}>
          {t("vehicleForm.newTitle")}
        </Link>
      </div>
      <Suspense fallback={<Loading />}>
        <VehicleTable />
      </Suspense>
    </section>
  );
}

async function VehicleTable() {
  await requireAdmin();
  const [t, format, vehicles] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    listAllVehicles(),
  ]);
  return (
    <DataTable
      headers={[
        t("columns.vehicle"),
        t("columns.plate"),
        t("columns.dailyRate"),
        t("columns.active"),
        t("columns.openDamages"),
      ]}
      rows={vehicles.map((v) => [
        <Link key="file" href={`/admin/vehicles/${v.id}`} className="text-link underline">
          {v.brand} {v.model} ({v.year})
        </Link>,
        v.plate,
        formatCents(format, v.dailyRateCents),
        t(v.active ? "yes" : "no"),
        <span
          key="damages"
          className={`tabular-nums ${v._count.damages > 0 ? "text-danger font-semibold" : ""}`}
        >
          {v._count.damages}
        </span>,
      ])}
    />
  );
}
