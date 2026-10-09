import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { requireAdmin } from "@/server/auth";

export default async function AdminPaymentsPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("payments")}</h1>
      <Suspense fallback={<Loading />}>
        <Placeholder />
      </Suspense>
    </section>
  );
}

// Stripe payments list comes with the checkout feature.
async function Placeholder() {
  await requireAdmin();
  const t = await getTranslations("Common");
  return <p className="text-muted text-sm">{t("comingSoon")}</p>;
}
