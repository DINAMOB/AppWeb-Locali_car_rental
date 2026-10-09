import { useTranslations } from "next-intl";
import { connection } from "next/server";
import { Suspense } from "react";
import { RentalSearchForm } from "@/components/rental-search-form";
import { listFleetOptions } from "@/server/vehicles";

export default function HomePage() {
  const t = useTranslations("Home");
  return (
    <section className="space-y-8 py-8 text-center sm:py-12">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold">{t("title")}</h1>
        <p className="text-muted text-lg">{t("subtitle")}</p>
      </div>
      {/* Fallback keeps the panel's height so the page does not jump. */}
      <Suspense fallback={<div className="mx-auto h-80 max-w-xl rounded-lg border" />}>
        <QuickBooking />
      </Suspense>
    </section>
  );
}

async function QuickBooking() {
  await connection(); // fleet fuels and categories come from the DB at request time
  const options = await listFleetOptions();
  return <RentalSearchForm variant="express" options={options} />;
}
