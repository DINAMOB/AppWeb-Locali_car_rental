import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ReturnFeesForm } from "@/components/admin/return-fees-form";
import { Loading } from "@/components/loading";
import { DESCRIPTION, PAGE_TITLE } from "@/components/ui";
import { requireOwner } from "@/server/auth";
import { getReturnChargeSettings } from "@/server/return-charges";
import { saveReturnFeesAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("ReturnCharges.settings");
  return { title: t("title") };
}

// Return fees (D59): late return and missing fuel, set by the owner. Empty = off, nothing proposed.
export default async function ReturnFeesPage() {
  const t = await getTranslations("ReturnCharges.settings");
  return (
    <section className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className={DESCRIPTION}>{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Form />
      </Suspense>
    </section>
  );
}

async function Form() {
  await requireOwner();
  const s = await getReturnChargeSettings();
  const euros = (cents: number | null) =>
    cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
  return (
    <ReturnFeesForm
      action={saveReturnFeesAction}
      values={{
        graceMinutes: String(s.lateReturnGraceMinutes),
        lateHour: euros(s.lateReturnHourCents),
        fuelEighth: euros(s.fuelEighthCents),
        fuelService: euros(s.fuelServiceFeeCents),
      }}
    />
  );
}
