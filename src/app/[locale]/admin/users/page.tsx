import { getTranslations } from "next-intl/server";
import { StaffRoleForm } from "@/components/admin/staff-role-form";
import {
  BUTTON_SECONDARY,
  DESCRIPTION,
  INFO_TERM,
  PAGE_TITLE,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { FilterForm, ResultCount, SearchField } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { isFiltered, parseUserFilter } from "@/lib/admin-filters";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { ADMIN_PERMISSIONS, effectivePermissions, isOwner } from "@/server/roles";
import { listStaffRoles } from "@/server/staff-roles";
import { listCustomers, listStaff, USER_LIST_LIMIT } from "@/server/users";
import {
  createStaffRoleAction,
  deleteStaffRoleAction,
  setPermissionsAction,
  setUserRoleAction,
  updateStaffRoleAction,
} from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("users") };
}

// Staff and customers apart. Every staff member sees the team; only the owner changes it.
// The customer list needs the CUSTOMERS right.
export default async function AdminUsersPage({ searchParams }: PageProps<"/[locale]/admin/users">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-10">
      <h1 className={PAGE_TITLE}>{t("users")}</h1>
      <Suspense fallback={<Loading />}>
        <Team />
      </Suspense>
      <Suspense fallback={<Loading />}>
        <StaffRoles />
      </Suspense>
      <Suspense fallback={<Loading />}>
        <Customers searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Team() {
  const { user: me } = await requireAdmin();
  const owner = isOwner(me);
  const [t, staff, roles] = await Promise.all([
    getTranslations("Admin"),
    listStaff(),
    listStaffRoles(),
  ]);
  return (
    <div className="space-y-4">
      <h2 className={SECTION_TITLE}>{t("team.title")}</h2>
      <p className="text-muted max-w-prose text-sm">
        {t(owner ? "team.intro" : "team.introReadOnly")}
      </p>
      <DataTable
        headers={[
          t("columns.name"),
          { label: t("columns.email"), hideBelow: "sm" },
          t("columns.role"),
          t("team.rights"),
          { label: t("columns.actions"), srOnly: true },
        ]}
        rows={staff.map((u) => {
          const editable = owner && u.role === "ADMIN" && u.id !== me.id;
          const rights = effectivePermissions(u);
          return [
            u.name,
            u.email,
            t(`role.${u.role}`),
            u.role === "OWNER" ? (
              t("team.all")
            ) : editable ? (
              <form
                // New key once saved: the fields show the saved choice, not the old one.
                key={`rights-${u.staffRole?.id ?? "custom"}-${rights.join(",")}`}
                action={setPermissionsAction.bind(null, u.id)}
                className="space-y-2"
              >
                <p className="text-sm">
                  {u.staffRole && <span className="font-medium">{u.staffRole.name} · </span>}
                  {rights.length > 0
                    ? rights.map((p) => t(`permission.${p}`)).join(", ")
                    : t("team.none")}
                </p>
                <label className="block space-y-1">
                  <span className={INFO_TERM}>{t("staffRoles.roleOf", { name: u.name })}</span>
                  <select
                    name="staffRoleId"
                    defaultValue={u.staffRole?.id ?? ""}
                    className="border-field bg-field-background rounded-card w-full border px-2 py-1.5"
                  >
                    <option value="">{t("staffRoles.custom")}</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset className="space-y-1">
                  <legend className={`${INFO_TERM} pt-1`}>{t("staffRoles.customRights")}</legend>
                  {ADMIN_PERMISSIONS.map((p) => (
                    <label key={p} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="permission"
                        value={p}
                        defaultChecked={u.adminPermissions.includes(p)}
                        className="size-4"
                      />
                      {t(`permission.${p}`)}
                    </label>
                  ))}
                </fieldset>
                <button type="submit" className={`${BUTTON_SECONDARY} text-sm`}>
                  {t("team.save")}
                </button>
              </form>
            ) : rights.length > 0 ? (
              <span key="rights">
                {u.staffRole && <span className="font-medium">{u.staffRole.name} · </span>}
                {rights.map((p) => t(`permission.${p}`)).join(", ")}
              </span>
            ) : (
              t("team.none")
            ),
            u.id === me.id ? (
              <span key="me" className="text-muted text-sm">
                {t("roleChange.you")}
              </span>
            ) : editable ? (
              <ActionButton
                key="remove"
                variant="danger"
                label={t("team.remove")}
                confirm={t("team.removeConfirm", { name: u.name })}
                action={setUserRoleAction.bind(null, u.id, "CLIENT")}
              />
            ) : null,
          ];
        })}
      />
    </div>
  );
}

/** Named sets of rights the owner gives to admins. The owner only (others see the team list). */
async function StaffRoles() {
  const { user: me } = await requireAdmin();
  if (!isOwner(me)) return null;
  const [t, roles] = await Promise.all([getTranslations("Admin"), listStaffRoles()]);
  return (
    <section aria-labelledby="staff-roles" className="space-y-6">
      <header className="space-y-2">
        <h2 id="staff-roles" className={SECTION_TITLE}>
          {t("staffRoles.title")}
        </h2>
        <p className={DESCRIPTION}>{t("staffRoles.intro")}</p>
      </header>
      <ul className="space-y-4">
        {roles.map((r) => (
          <li key={r.id} className="rounded-card space-y-4 border p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className={SUBSECTION_TITLE}>{r.name}</h3>
              <span className="text-muted text-sm">
                {t("staffRoles.members", { count: r._count.users })}
              </span>
            </div>
            <StaffRoleForm
              action={updateStaffRoleAction.bind(null, r.id)}
              role={{ name: r.name, permissions: r.permissions }}
            />
            {r._count.users === 0 && (
              <ActionButton
                variant="danger"
                label={t("staffRoles.delete")}
                confirm={t("staffRoles.deleteConfirm", { name: r.name })}
                action={deleteStaffRoleAction.bind(null, r.id)}
              />
            )}
          </li>
        ))}
      </ul>
      <div className="bg-surface rounded-card space-y-4 p-4 sm:p-5">
        <h3 className={SUBSECTION_TITLE}>{t("staffRoles.new")}</h3>
        <StaffRoleForm action={createStaffRoleAction} />
      </div>
    </section>
  );
}

async function Customers({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/users">["searchParams"];
}) {
  const { owner, can } = await getAdminAccess();
  const t = await getTranslations("Admin");
  if (!can("CUSTOMERS")) {
    return <p className="text-muted text-sm">{t("customers.hidden")}</p>;
  }
  const filter = parseUserFilter(await searchParams);
  const users = await listCustomers(filter);
  return (
    <div className="space-y-4">
      <h2 className={SECTION_TITLE}>{t("customers.title")}</h2>
      <FilterForm resetHref="/admin/users" filtered={isFiltered(filter)}>
        <SearchField value={filter.q} placeholder={t("filters.placeholders.users")} />
      </FilterForm>
      <ResultCount count={users.length} capped={USER_LIST_LIMIT} />
      {users.length === 0 ? (
        <p>{t("filters.empty")}</p>
      ) : (
        <DataTable
          headers={[
            t("columns.name"),
            { label: t("columns.email"), hideBelow: "sm" },
            ...(owner ? [{ label: t("columns.actions"), srOnly: true }] : []),
          ]}
          rows={users.map((u) => [
            u.name,
            u.email,
            ...(owner
              ? [
                  <ActionButton
                    key="team"
                    variant="secondary"
                    label={t("customers.addToTeam")}
                    confirm={t("customers.addToTeamConfirm", { name: u.name })}
                    action={setUserRoleAction.bind(null, u.id, "ADMIN")}
                  />,
                ]
              : []),
          ])}
        />
      )}
    </div>
  );
}
