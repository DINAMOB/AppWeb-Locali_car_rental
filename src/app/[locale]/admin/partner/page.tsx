import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { PartnerForm } from "@/components/admin/partner-form";
import { PAGE_TITLE } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { getServicePartner } from "@/server/service-partner";
import { saveServicePartnerAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Partner");
  return { title: t("title") };
}

// The after-sales partner (SAV Citroën, D34): who is billed for courtesy cars, and how much.
export default async function AdminPartnerPage() {
  const t = await getTranslations("Partner");
  return (
    <section className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Form />
      </Suspense>
    </section>
  );
}

async function Form() {
  await requireAdmin("PAYMENTS");
  const [partner, { Partner }] = await Promise.all([getServicePartner(), getMessages()]);
  return (
    <NextIntlClientProvider messages={{ Partner }}>
      <PartnerForm
        action={saveServicePartnerAction}
        values={{
          companyName: partner?.companyName ?? "",
          address: partner?.address ?? "",
          vatNumber: partner?.vatNumber ?? "",
          billingEmail: partner?.billingEmail ?? "",
          dailyRate: partner ? (partner.dailyRateCents / 100).toFixed(2).replace(".", ",") : "",
        }}
      />
    </NextIntlClientProvider>
  );
}
