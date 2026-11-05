import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { VehicleForm } from "@/components/admin/vehicle-form";
import { Loading } from "@/components/loading";
import { ACTION_LINK } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/server/auth";

export default async function NewVehiclePage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-6">
      <Link href="/admin/vehicles" className={ACTION_LINK}>
        <span aria-hidden="true">←</span>
        {t("vehicles")}
      </Link>
      <h1 className="text-3xl">{t("vehicleForm.newTitle")}</h1>
      <Suspense fallback={<Loading />}>
        <NewVehicle />
      </Suspense>
    </section>
  );
}

async function NewVehicle() {
  await requireAdmin();
  await connection(); // "this year" for the suggested rate
  return <VehicleForm thisYear={new Date().getFullYear()} />;
}
