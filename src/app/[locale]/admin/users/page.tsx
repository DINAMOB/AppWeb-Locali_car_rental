import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { requireAdmin } from "@/server/auth";
import { listUsers } from "@/server/users";
import { setUserRoleAction } from "./actions";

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
  const { user: me } = await requireAdmin();
  const [t, users] = await Promise.all([getTranslations("Admin"), listUsers()]);
  return (
    <DataTable
      headers={[t("columns.name"), t("columns.email"), t("columns.role"), ""]}
      rows={users.map((u) => {
        const next = u.role === "ADMIN" ? "CLIENT" : "ADMIN";
        return [
          u.name,
          u.email,
          t(`role.${u.role}`),
          // No button on one's own row: an admin cannot demote themself (src/server/roles.ts).
          u.id === me.id ? (
            <span key="me" className="text-muted text-sm">
              {t("roleChange.you")}
            </span>
          ) : (
            <ActionButton
              key="role"
              variant={next === "ADMIN" ? "secondary" : "danger"}
              label={t(next === "ADMIN" ? "roleChange.makeAdmin" : "roleChange.makeClient")}
              confirm={t(
                next === "ADMIN" ? "roleChange.makeAdminConfirm" : "roleChange.makeClientConfirm",
                {
                  name: u.name,
                },
              )}
              action={setUserRoleAction.bind(null, u.id, next)}
            />
          ),
        ];
      })}
    />
  );
}
