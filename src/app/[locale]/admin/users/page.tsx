import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { FilterForm, ResultCount, SearchField, SelectField } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { isFiltered, parseUserFilter, ROLES } from "@/lib/admin-filters";
import { requireAdmin } from "@/server/auth";
import { listUsers, USER_LIST_LIMIT } from "@/server/users";
import { setUserRoleAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("users") };
}

export default async function AdminUsersPage({ searchParams }: PageProps<"/[locale]/admin/users">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("users")}</h1>
      <Suspense fallback={<Loading />}>
        <UserTable searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function UserTable({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/users">["searchParams"];
}) {
  const { user: me } = await requireAdmin();
  const filter = parseUserFilter(await searchParams);
  const [t, users] = await Promise.all([getTranslations("Admin"), listUsers(filter)]);
  return (
    <div className="space-y-4">
      <FilterForm resetHref="/admin/users" filtered={isFiltered(filter)}>
        <SearchField value={filter.q} placeholder={t("filters.placeholders.users")} />
        <SelectField
          name="role"
          label={t("columns.role")}
          value={filter.role}
          options={ROLES.map((r) => ({ value: r, label: t(`role.${r}`) }))}
        />
      </FilterForm>
      <ResultCount count={users.length} capped={USER_LIST_LIMIT} />
      {users.length === 0 ? (
        <p>{t("filters.empty")}</p>
      ) : (
        <DataTable
          headers={[
            t("columns.name"),
            { label: t("columns.email"), hideBelow: "sm" },
            t("columns.role"),
            { label: t("columns.actions"), srOnly: true },
          ]}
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
                    next === "ADMIN"
                      ? "roleChange.makeAdminConfirm"
                      : "roleChange.makeClientConfirm",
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
      )}
    </div>
  );
}
