import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { VehicleForm } from "@/components/admin/vehicle-form";
import { Loading } from "@/components/loading";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/server/auth";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("vehicles") };
}

export default async function NewVehiclePage() {
  const t = await getTranslations("Admin");
  return (
    <section className="max-w-4xl space-y-5">
      <Link href="/admin/vehicles" className={ACTION_LINK}>
        <span aria-hidden="true">←</span>
        {t("vehicles")}
      </Link>
      <h1 className={PAGE_TITLE}>{t("vehicleForm.newTitle")}</h1>
      <Suspense fallback={<Loading />}>
        <NewVehicle />
      </Suspense>
    </section>
  );
}

async function NewVehicle() {
  await requireAdmin("FLEET");
  await connection(); // "this year" for the suggested rate
  return <VehicleForm thisYear={new Date().getFullYear()} />;
}
