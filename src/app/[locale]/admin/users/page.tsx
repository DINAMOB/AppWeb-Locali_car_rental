import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { requireAdmin } from "@/server/auth";
import { listUsers } from "@/server/users";

export default async function AdminUsersPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("users")}</h1>
      <Suspense fallback={<Loading />}>
        <UserTable />
      </Suspense>
    </section>
  );
}

async function UserTable() {
  await requireAdmin();
  const [t, users] = await Promise.all([getTranslations("Admin"), listUsers()]);
  return (
    <DataTable
      headers={[t("columns.name"), t("columns.email"), t("columns.role")]}
      rows={users.map((u) => [u.name, u.email, t(`role.${u.role}`)])}
    />
  );
}
