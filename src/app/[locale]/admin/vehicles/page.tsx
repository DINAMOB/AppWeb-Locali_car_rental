import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { listAllVehicles } from "@/server/vehicles";

export default async function AdminVehiclesPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("vehicles")}</h1>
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
      ]}
      rows={vehicles.map((v) => [
        `${v.brand} ${v.model} (${v.year})`,
        v.plate,
        formatCents(format, v.dailyRateCents),
        t(v.active ? "yes" : "no"),
      ])}
    />
  );
}
