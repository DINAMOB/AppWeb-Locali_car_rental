import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { OpenOnHash } from "@/components/admin/open-on-hash";
import { VehicleForm } from "@/components/admin/vehicle-form";
import { Loading } from "@/components/loading";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/server/auth";
import { getVehicle } from "@/server/vehicles";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("vehicles") };
}

export default function EditVehiclePage({
  params,
}: PageProps<"/[locale]/admin/vehicles/[id]/edit">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditVehicle params={params} />
    </Suspense>
  );
}

async function EditVehicle({
  params,
}: Pick<PageProps<"/[locale]/admin/vehicles/[id]/edit">, "params">) {
  await requireAdmin("FLEET");
  const { id } = await params;
  await connection(); // "this year" for the suggested rate
  const [t, vehicle] = await Promise.all([getTranslations("Admin"), getVehicle(id)]);
  if (!vehicle) notFound();
  return (
    <section className="max-w-4xl space-y-5">
      {/* The vehicle file points at the detail to fill in (#gap-…, VehicleGap). */}
      <OpenOnHash />
      <Link href={`/admin/vehicles/${vehicle.id}`} className={ACTION_LINK}>
        <span aria-hidden="true">←</span>
        {vehicle.brand} {vehicle.model}
      </Link>
      <h1 className={PAGE_TITLE}>{t("vehicleForm.editTitle")}</h1>
      <VehicleForm vehicleId={vehicle.id} values={vehicle} thisYear={new Date().getFullYear()} />
    </section>
  );
}
