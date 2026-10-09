import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { requireAdmin } from "@/server/auth";
import { listPendingLicenseVerifications } from "@/server/users";

export default async function AdminVerificationsPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("verifications")}</h1>
      <Suspense fallback={<Loading />}>
        <PendingList />
      </Suspense>
    </section>
  );
}

async function PendingList() {
  await requireAdmin();
  const [t, pending] = await Promise.all([
    getTranslations("Admin"),
    listPendingLicenseVerifications(),
  ]);
  if (pending.length === 0) return <p>{t("noPendingVerifications")}</p>;
  // Approve / reject actions come with the licence upload feature.
  return (
    <DataTable
      headers={[t("columns.name"), t("columns.email"), t("columns.licenseNumber")]}
      rows={pending.map((u) => [u.name, u.email, u.licenseNumber])}
    />
  );
}
