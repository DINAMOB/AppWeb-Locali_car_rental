import { SPECIAL_GRANTS } from "@/lib/special-grants";
import { PermissionsForm } from "@/components/admin/permissions-form";
import { getFormatter, getTranslations } from "next-intl/server";
import { StaffRoleForm } from "@/components/admin/staff-role-form";
import {
  BUTTON_SECONDARY,
  DESCRIPTION,
  FIELD_CONTROL,
  INFO_TERM,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { Field } from "@/components/field";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { QuickSearch, ResultCount } from "@/components/admin/filter-form";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { pickTab, TabLinks } from "@/components/tab-links";
import { parseUserFilter } from "@/lib/admin-filters";
import { formatDateTime } from "@/lib/date-format";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { ADMIN_PERMISSIONS, effectivePermissions, hasAllRights, isDeveloper } from "@/server/roles";
import { AccountIdentityForm } from "@/components/admin/account-identity-form";
import { listStaffRoles } from "@/server/staff-roles";
import { listCustomers, listStaff, USER_LIST_LIMIT } from "@/server/users";
import {
  createStaffRoleAction,
  deleteStaffRoleAction,
  setPermissionsAction,
  cancelDeletionAction,
  deleteUnverifiedAction,
  deleteVerifiedNowAction,
  resetTwoFactorAction,
  setSpecialGrantAction,
  setTwoFactorOptionalAction,
  scheduleDeletionAction,
  revokeSessionsAction,
  sendPasswordResetAction,
  setUserRoleAction,
  updateIdentityAction,
  updateStaffRoleAction,
} from "./actions";
import { ClientEmail } from "@/components/admin/client-email";
import { ConsolePageHead, PANEL, PANEL_BODY } from "@/components/admin/console-panel";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("users") };
}

// Two tabs: the team (members, then the roles the owner creates for them) and the customers
// (CUSTOMERS right). Every staff member sees the team; only the owner changes it.
export default async function AdminUsersPage({ searchParams }: PageProps<"/[locale]/admin/users">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("users")} />
      <Suspense fallback={<Loading />}>
        <Tabs searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const TABS = ["team", "customers"] as const;

async function Tabs({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/users">["searchParams"];
}) {
  const { can } = await getAdminAccess();
  const [t, query] = await Promise.all([getTranslations("Admin"), searchParams]);
  const visible = TABS.filter((k) => k === "team" || can("CUSTOMERS"));
  // An old link to the former "roles" tab lands on the team, where the roles now are.
  const tab = pickTab(query.tab, visible);
  return (
    <div className="space-y-5">
      <TabLinks
        look="pills"
        label={t("users")}
        current={tab}
        tabs={visible.map((k) => ({
          key: k,
          label: t(`usersTabs.${k}`),
          href: k === "team" ? "/admin/users" : `/admin/users?tab=${k}`,
        }))}
      />
      {tab === "team" ? (
        <div className="space-y-5">
          <Team />
          <StaffRoles />
        </div>
      ) : (
        <Customers searchParams={searchParams} />
      )}
    </div>
  );
}

/** A fold's title drawn as a small outlined button, so it reads as clickable. */
const SUMMARY_BUTTON =
  "rounded-control border-field hover:border-foreground inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 border px-3 text-sm font-medium transition-colors [&::-webkit-details-marker]:hidden";

/** Small tag for one right ("Bookings and planning"). */
function RightTag({ children }: { children: React.ReactNode }) {
  return <span className="bg-surface rounded-control px-2 py-0.5 text-xs">{children}</span>;
}

/** Initials in a round badge: tells members apart at a glance. */
function Initials({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className="bg-selected text-selected-foreground inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
    >
      {letters}
    </span>
  );
}

async function Team() {
  const { user: me } = await requireAdmin();
  const owner = hasAllRights(me);
  const developer = isDeveloper(me);
  const [t, staff, roles] = await Promise.all([
    getTranslations("Admin"),
    listStaff(),
    listStaffRoles(),
  ]);
  return (
    <section aria-labelledby="team" className={`${PANEL_BODY} space-y-4`}>
      <div className="space-y-1">
        <h2 id="team" className={SECTION_TITLE}>
          {t("team.title")}{" "}
          <span className="text-muted text-base font-normal">({staff.length})</span>
        </h2>
        <p className="text-muted max-w-prose text-sm">
          {t(owner ? "team.introShort" : "team.introReadOnly")}
        </p>
      </div>
      <ul className="grid gap-3 lg:grid-cols-2">
        {staff.map((u) => {
          const editable = owner && u.role === "ADMIN" && u.id !== me.id;
          // The developer also acts on the owner's account (checkRoleChange).
          const removable = editable || (developer && u.role === "OWNER" && u.id !== me.id);
          const manageable = developer && u.id !== me.id;
          const rights = effectivePermissions(u);
          const roleLabel =
            u.role === "OWNER"
              ? t("role.OWNER")
              : u.staffRole
                ? u.staffRole.name
                : t("team.customRole");
          return (
            <li key={u.id} className="rounded-card space-y-3 border p-3 sm:p-4">
              {/* One card per member: who, their role, their rights, then the actions. */}
              <div className="flex items-start gap-3">
                <Initials name={u.name} />
                <div className="min-w-0 flex-1">
                  <p className="leading-snug font-semibold">
                    {u.name}
                    {u.id === me.id && (
                      <span className="text-muted text-sm font-normal">
                        {" "}
                        · {t("roleChange.you")}
                      </span>
                    )}
                  </p>
                  <p className="text-muted text-sm wrap-anywhere">{u.email}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    u.role === "OWNER"
                      ? "bg-selected text-selected-foreground border-transparent"
                      : "border-accent"
                  }`}
                >
                  {roleLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Visible to the whole team: who is excused from the second factor (D29). */}
                {/* Visible to the whole team: who holds a special right (D64). */}
                {u.specialGrants.map((g) => (
                  <span
                    key={g}
                    className="border-danger text-danger bg-danger/10 rounded-full border px-2.5 py-0.5 text-xs font-medium"
                  >
                    {t(`grant.${g}`)}
                  </span>
                ))}
                {u.twoFactorOptional && !u.twoFactorEnabled && (
                  <span className="border-danger text-danger bg-danger/10 rounded-full border px-2.5 py-0.5 text-xs font-medium">
                    {t("account.twoFactorOptionalBadge")}
                  </span>
                )}
                {u.role === "OWNER" ? (
                  <RightTag>{t("team.all")}</RightTag>
                ) : rights.length > 0 ? (
                  rights.map((p) => <RightTag key={p}>{t(`permission.${p}`)}</RightTag>)
                ) : (
                  <span className="text-danger text-sm">{t("team.none")}</span>
                )}
              </div>
              {(editable || manageable || removable) && (
                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  {editable && (
                    <details className="open:basis-full">
                      <summary className={SUMMARY_BUTTON}>{t("team.customize")}</summary>
                      <PermissionsForm
                        // New key once saved: the fields show the saved choice, not the old one.
                        key={`rights-${u.staffRole?.id ?? "custom"}-${rights.join(",")}`}
                        action={setPermissionsAction.bind(null, u.id)}
                        className="bg-surface rounded-card mt-3 max-w-2xl space-y-3 p-4"
                      >
                        <Field
                          label={t("staffRoles.roleOf", { name: u.name })}
                          className="max-w-sm"
                        >
                          <select
                            name="staffRoleId"
                            defaultValue={u.staffRole?.id ?? ""}
                            className={FIELD_CONTROL}
                          >
                            <option value="">{t("staffRoles.custom")}</option>
                            {roles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <fieldset className="space-y-1">
                          <legend className={`${INFO_TERM} pb-1`}>
                            {t("staffRoles.customRights")}
                          </legend>
                          <div className="grid gap-1 sm:grid-cols-2">
                            {ADMIN_PERMISSIONS.map((p) => (
                              <label key={p} className="flex items-center gap-2 text-sm">
                                <input
                                  type="checkbox"
                                  name="permission"
                                  value={p}
                                  defaultChecked={u.adminPermissions.includes(p)}
                                  className="accent-link size-6 shrink-0"
                                />
                                {t(`permission.${p}`)}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        <button type="submit" className={BUTTON_SECONDARY}>
                          {t("team.save")}
                        </button>
                      </PermissionsForm>
                    </details>
                  )}
                  {manageable && (
                    <details className="open:basis-full">
                      <summary className={SUMMARY_BUTTON}>{t("account.manage")}</summary>
                      <div className="bg-surface rounded-card mt-3 max-w-3xl space-y-5 p-4">
                        <p className="text-muted text-sm">{t("account.intro")}</p>
                        <AccountIdentityForm
                          action={updateIdentityAction.bind(null, u.id)}
                          name={u.name}
                          email={u.email}
                        />
                        <div className="space-y-2">
                          <p className={INFO_TERM}>{t("account.grade")}</p>
                          {u.role === "OWNER" ? (
                            <ActionButton
                              label={t("account.makeAdmin")}
                              confirm={t("account.makeAdminConfirm", { name: u.name })}
                              action={setUserRoleAction.bind(null, u.id, "ADMIN")}
                            />
                          ) : (
                            <ActionButton
                              label={t("account.makeOwner")}
                              confirm={t("account.makeOwnerConfirm", { name: u.name })}
                              action={setUserRoleAction.bind(null, u.id, "OWNER")}
                            />
                          )}
                        </div>
                        <div className="flex flex-col items-start gap-3 border-t pt-4">
                          <ActionButton
                            label={t("account.resetPassword")}
                            doneLabel={t("account.resetPasswordDone")}
                            action={sendPasswordResetAction.bind(null, u.id)}
                          />
                          <ActionButton
                            label={t("account.revokeSessions")}
                            confirm={t("account.revokeSessionsConfirm", { name: u.name })}
                            doneLabel={t("account.revokeSessionsDone")}
                            action={revokeSessionsAction.bind(null, u.id)}
                          />
                          {u.twoFactorOptional ? (
                            <ActionButton
                              label={t("account.makeTwoFactorRequired")}
                              doneLabel={t("account.makeTwoFactorRequiredDone")}
                              action={setTwoFactorOptionalAction.bind(null, u.id, false)}
                            />
                          ) : (
                            <ActionButton
                              variant="danger"
                              label={t("account.makeTwoFactorOptional")}
                              confirm={t("account.makeTwoFactorOptionalConfirm", { name: u.name })}
                              doneLabel={t("account.makeTwoFactorOptionalDone")}
                              action={setTwoFactorOptionalAction.bind(null, u.id, true)}
                            />
                          )}
                          {/* Special rights (D64): the developer's call, one switch each. */}
                          {SPECIAL_GRANTS.map((g) =>
                            u.specialGrants.includes(g) ? (
                              <ActionButton
                                key={g}
                                label={t("account.grantRemove", { grant: t(`grant.${g}`) })}
                                doneLabel={t("account.grantRemoved")}
                                action={setSpecialGrantAction.bind(null, u.id, g, false)}
                              />
                            ) : (
                              <ActionButton
                                key={g}
                                variant="danger"
                                label={t("account.grantGive", { grant: t(`grant.${g}`) })}
                                confirm={t("account.grantGiveConfirm", {
                                  name: u.name,
                                  grant: t(`grant.${g}`),
                                })}
                                doneLabel={t("account.grantGiven")}
                                action={setSpecialGrantAction.bind(null, u.id, g, true)}
                              />
                            ),
                          )}
                          <ActionButton
                            variant="danger"
                            label={t("account.resetTwoFactor")}
                            confirm={t("account.resetTwoFactorConfirm", { name: u.name })}
                            doneLabel={t("account.resetTwoFactorDone")}
                            action={resetTwoFactorAction.bind(null, u.id)}
                          />
                        </div>
                      </div>
                    </details>
                  )}
                  {removable && (
                    <div className="ml-auto">
                      <ActionButton
                        small
                        variant="danger"
                        label={t("team.remove")}
                        confirm={t("team.removeConfirm", { name: u.name })}
                        action={setUserRoleAction.bind(null, u.id, "CLIENT")}
                      />
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {owner && (
        <p className="text-sm">
          {t("team.howToAdd")}{" "}
          <Link href="/admin/users?tab=customers" className="text-link underline">
            {t("usersTabs.customers")}
          </Link>
        </p>
      )}
    </section>
  );
}

/** The roles the owner creates (counter, accountant…), inside the team tab. Owner only. */
async function StaffRoles() {
  const { user: me } = await requireAdmin();
  if (!hasAllRights(me)) return null;
  const [t, roles] = await Promise.all([getTranslations("Admin"), listStaffRoles()]);
  return (
    <section aria-labelledby="staff-roles" className={`${PANEL_BODY} space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="staff-roles" className={SECTION_TITLE}>
            {t("staffRoles.title")}{" "}
            <span className="text-muted text-base font-normal">({roles.length})</span>
          </h2>
          <p className={`${DESCRIPTION} text-sm`}>{t("staffRoles.intro")}</p>
        </div>
      </div>
      {roles.length === 0 ? (
        <p className="text-muted text-sm">{t("staffRoles.empty")}</p>
      ) : (
        <ul className="divide-y border-t">
          {roles.map((r) => (
            <li key={r.id} className="space-y-2 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className={SUBSECTION_TITLE}>{r.name}</h3>
                <span className="text-muted text-sm">
                  {t("staffRoles.members", { count: r._count.users })}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.permissions.length > 0 ? (
                  r.permissions.map((p) => <RightTag key={p}>{t(`permission.${p}`)}</RightTag>)
                ) : (
                  <span className="text-danger text-sm">{t("team.none")}</span>
                )}
              </div>
              <details>
                <summary className="text-link cursor-pointer py-1 text-sm font-medium underline underline-offset-2">
                  {t("staffRoles.edit")}
                </summary>
                <div className="bg-surface rounded-card mt-3 space-y-4 p-4">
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
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {/* Creating a role: folded under its button, the list stays the first thing read. */}
      <details className="group">
        <summary className={`${BUTTON_SECONDARY} cursor-pointer list-none`}>
          <span aria-hidden="true">+</span> {t("staffRoles.new")}
        </summary>
        <div className="bg-surface rounded-card mt-3 p-4 sm:p-5">
          <StaffRoleForm action={createStaffRoleAction} />
        </div>
      </details>
    </section>
  );
}

async function Customers({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/users">["searchParams"];
}) {
  const { owner, can } = await getAdminAccess();
  if (!can("CUSTOMERS")) return null; // the tab is not offered without the right
  const { user: me } = await requireAdmin();
  const developer = isDeveloper(me);
  const [t, format] = await Promise.all([getTranslations("Admin"), getFormatter()]);
  const filter = parseUserFilter(await searchParams);
  const users = await listCustomers(filter);
  return (
    <section aria-labelledby="customers" className="space-y-4">
      <h2 id="customers" className="sr-only">
        {t("customers.title")}
      </h2>
      <QuickSearch
        value={filter.q}
        placeholder={t("filters.placeholders.users")}
        resetHref="/admin/users?tab=customers"
        hidden={{ tab: "customers" }}
      />
      <ResultCount count={users.length} capped={USER_LIST_LIMIT} />
      {users.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>{t("filters.empty")}</p>
      ) : (
        <ul className={`${PANEL} divide-y`}>
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
              {/* Phones: the customer on the whole width, the buttons underneath. */}
              <div className="flex min-w-0 basis-full items-center gap-3 sm:flex-1 sm:basis-0">
                <Initials name={u.name} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/admin/users/${u.id}`}
                    className="text-link font-semibold underline-offset-2 hover:underline"
                  >
                    {u.name}
                  </Link>
                  <p className="text-muted text-sm wrap-anywhere">
                    <ClientEmail email={u.email} />
                  </p>
                  {(!u.emailVerified || u.deletionScheduledAt) && (
                    <p className="mt-1 flex flex-wrap gap-2 text-xs">
                      {!u.emailVerified && (
                        <span className="border-warning text-warning bg-warning/10 rounded-full border border-dashed px-2 py-0.5">
                          {t("customers.unverified")}
                        </span>
                      )}
                      {u.deletionScheduledAt && (
                        <span className="border-danger text-danger bg-danger/10 rounded-full border px-2 py-0.5 font-medium">
                          {t("customers.deletionOn", {
                            date: formatDateTime(format, u.deletionScheduledAt),
                          })}
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </div>
              {owner && !u.deletionScheduledAt && (
                <ActionButton
                  variant="secondary"
                  label={t("customers.addToTeam")}
                  confirm={t("customers.addToTeamConfirm", { name: u.name })}
                  action={setUserRoleAction.bind(null, u.id, "ADMIN")}
                />
              )}
              {developer &&
                (u.emailVerified ? (
                  <>
                    {u.deletionScheduledAt ? (
                      <ActionButton
                        label={t("customers.cancelDeletion")}
                        action={cancelDeletionAction.bind(null, u.id)}
                      />
                    ) : (
                      <ActionButton
                        variant="danger"
                        label={t("customers.scheduleDeletion")}
                        confirm={t("customers.scheduleDeletionConfirm", { name: u.name })}
                        action={scheduleDeletionAction.bind(null, u.id)}
                      />
                    )}
                    {/* Without the 48 h (owner request): confirmed, the person told afterwards. */}
                    <ActionButton
                      variant="danger"
                      label={t("customers.deleteVerifiedNow")}
                      confirm={t("customers.deleteVerifiedNowConfirm", { name: u.name })}
                      action={deleteVerifiedNowAction.bind(null, u.id)}
                    />
                  </>
                ) : u.deletionScheduledAt ? (
                  <ActionButton
                    label={t("customers.cancelDeletion")}
                    action={cancelDeletionAction.bind(null, u.id)}
                  />
                ) : (
                  <ActionButton
                    variant="danger"
                    label={t("customers.deleteNow")}
                    confirm={t("customers.deleteNowConfirm", { name: u.name })}
                    action={deleteUnverifiedAction.bind(null, u.id)}
                  />
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
