import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DeliverySettingsForm } from "@/components/admin/delivery-settings-form";
import { Loading } from "@/components/loading";
import { PAGE_TITLE } from "@/components/ui";
import { quoteDelivery } from "@/lib/delivery-fee";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { getDeliverySettings } from "@/server/delivery";
import { saveDeliverySettingsAction } from "./actions";
import { RENTAL_POLICY } from "@/lib/rental-policy";

export async function generateMetadata() {
  const t = await getTranslations("Delivery");
  return { title: t("title") };
}

// Delivery prices (D38): road distance there and back × rate per km (IK), plus a flat fee per trip.
export default async function AdminDeliveryPage() {
  const t = await getTranslations("Delivery");
  return (
    <section className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
      </header>
      <Suspense fallback={<Loading />}>
        <Form />
      </Suspense>
    </section>
  );
}

async function Form() {
  await requireAdmin("PAYMENTS");
  const [settings, { Delivery }, t, format] = await Promise.all([
    getDeliverySettings(),
    getMessages(),
    getTranslations("Delivery"),
    getFormatter(),
  ]);
  const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  // A worked example with the prices in force: Saint-Denis → Saint-Paul, about 28 km one way.
  const example = quoteDelivery([{ km: 28 }], settings);
  const nightExample = quoteDelivery([{ km: 28, night: true }], settings);
  return (
    <NextIntlClientProvider messages={{ Delivery }}>
      <DeliverySettingsForm
        action={saveDeliverySettingsAction}
        values={{
          ratePerKm: euros(settings.ratePerKmCents),
          flatFee: euros(settings.flatFeeCents),
          nightRatePerKm: euros(settings.nightRatePerKmCents),
          nightFlatFee: euros(settings.nightFlatFeeCents),
        }}
        example={t("example", {
          km: example.km ?? 0,
          price: formatCents(format, example.feeCents),
        })}
        nightExample={t("nightExample", {
          km: nightExample.km ?? 0,
          price: formatCents(format, nightExample.feeCents),
          from: RENTAL_POLICY.nightStartHour,
          to: RENTAL_POLICY.nightEndHour,
        })}
      />
    </NextIntlClientProvider>
  );
}
